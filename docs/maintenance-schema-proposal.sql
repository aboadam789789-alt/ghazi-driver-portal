-- EL-GHAZY ERP - Maintenance module schema proposal
-- STATUS: DESIGN REVIEW ONLY. DO NOT RUN AGAINST PRODUCTION UNTIL APPROVED.
-- Target project: csogzlzqinczlxdotfmb (PostgreSQL 17)
-- Existing equipment, projects, suppliers and equipment_expenses tables are reused.

create table if not exists public.maintenance_work_orders (
  id uuid primary key default gen_random_uuid(),
  equipment_id uuid not null references public.equipment(id),
  project_id uuid references public.projects(id),
  reported_by uuid not null default auth.uid() references public.profiles(id),
  assigned_to uuid references public.profiles(id),
  title text not null check (length(trim(title)) between 3 and 180),
  fault_description text not null,
  diagnosis text,
  corrective_action text,
  priority text not null default 'medium'
    check (priority in ('low','medium','high','critical')),
  status text not null default 'reported'
    check (status in ('reported','approved','in_progress','waiting_parts','completed','cancelled')),
  meter_reading numeric(14,2) check (meter_reading is null or meter_reading >= 0),
  reported_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  downtime_minutes integer check (downtime_minutes is null or downtime_minutes >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (completed_at is null or started_at is not null)
);

create index if not exists maintenance_work_orders_equipment_idx
  on public.maintenance_work_orders(equipment_id, reported_at desc);
create index if not exists maintenance_work_orders_status_idx
  on public.maintenance_work_orders(status, priority);
create index if not exists maintenance_work_orders_project_idx
  on public.maintenance_work_orders(project_id);

create table if not exists public.maintenance_plans (
  id uuid primary key default gen_random_uuid(),
  equipment_id uuid not null references public.equipment(id),
  plan_name text not null check (length(trim(plan_name)) between 3 and 160),
  description text,
  interval_days integer check (interval_days is null or interval_days > 0),
  interval_hours numeric(12,2) check (interval_hours is null or interval_hours > 0),
  last_service_at timestamptz,
  last_service_meter numeric(14,2) check (last_service_meter is null or last_service_meter >= 0),
  next_due_at timestamptz,
  next_due_meter numeric(14,2) check (next_due_meter is null or next_due_meter >= 0),
  is_active boolean not null default true,
  created_by uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (interval_days is not null or interval_hours is not null)
);
create index if not exists maintenance_plans_equipment_active_idx
  on public.maintenance_plans(equipment_id, is_active);
create index if not exists maintenance_plans_due_date_idx
  on public.maintenance_plans(next_due_at) where is_active;

create table if not exists public.maintenance_parts (
  id uuid primary key default gen_random_uuid(),
  part_code text not null unique,
  part_name text not null,
  unit text not null default 'قطعة',
  minimum_stock numeric(14,3) not null default 0 check (minimum_stock >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Append-only stock ledger. Correct mistakes with a reversing movement, not UPDATE/DELETE.
create table if not exists public.maintenance_part_movements (
  id uuid primary key default gen_random_uuid(),
  part_id uuid not null references public.maintenance_parts(id),
  movement_type text not null
    check (movement_type in ('receipt','issue','return','adjustment_in','adjustment_out')),
  quantity numeric(14,3) not null check (quantity > 0),
  unit_cost numeric(14,2) not null default 0 check (unit_cost >= 0),
  equipment_id uuid references public.equipment(id),
  project_id uuid references public.projects(id),
  work_order_id uuid references public.maintenance_work_orders(id),
  supplier_id uuid references public.suppliers(id),
  reference text,
  notes text,
  created_by uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now(),
  check (movement_type <> 'issue' or work_order_id is not null)
);
create index if not exists maintenance_part_movements_part_date_idx
  on public.maintenance_part_movements(part_id, created_at desc);
create index if not exists maintenance_part_movements_work_order_idx
  on public.maintenance_part_movements(work_order_id) where work_order_id is not null;

-- Link financial expense rows to a maintenance order without duplicating money records.
alter table public.equipment_expenses
  add column if not exists maintenance_work_order_id uuid
  references public.maintenance_work_orders(id);
create index if not exists equipment_expenses_maintenance_order_idx
  on public.equipment_expenses(maintenance_work_order_id)
  where maintenance_work_order_id is not null;

-- Update timestamps for editable maintenance master/transaction records.
create or replace function private.maintenance_set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists maintenance_work_orders_set_updated_at on public.maintenance_work_orders;
create trigger maintenance_work_orders_set_updated_at
before update on public.maintenance_work_orders
for each row execute function private.maintenance_set_updated_at();

drop trigger if exists maintenance_plans_set_updated_at on public.maintenance_plans;
create trigger maintenance_plans_set_updated_at
before update on public.maintenance_plans
for each row execute function private.maintenance_set_updated_at();

drop trigger if exists maintenance_parts_set_updated_at on public.maintenance_parts;
create trigger maintenance_parts_set_updated_at
before update on public.maintenance_parts
for each row execute function private.maintenance_set_updated_at();

-- Stock on hand is derived from the append-only ledger, never stored as a mutable counter.
create or replace view public.maintenance_part_stock
with (security_invoker = true)
as
select
  p.id as part_id,
  p.part_code,
  p.part_name,
  p.unit,
  p.minimum_stock,
  coalesce(sum(
    case
      when m.movement_type in ('receipt','return','adjustment_in') then m.quantity
      when m.movement_type in ('issue','adjustment_out') then -m.quantity
      else 0
    end
  ), 0)::numeric(14,3) as quantity_on_hand
from public.maintenance_parts p
left join public.maintenance_part_movements m on m.part_id = p.id
group by p.id, p.part_code, p.part_name, p.unit, p.minimum_stock;

-- RLS: drivers can submit a fault report and read only their own reports.
-- Management roles can review/update orders and manage plans/catalog.
alter table public.maintenance_work_orders enable row level security;
alter table public.maintenance_plans enable row level security;
alter table public.maintenance_parts enable row level security;
alter table public.maintenance_part_movements enable row level security;

drop policy if exists maintenance_orders_management on public.maintenance_work_orders;
create policy maintenance_orders_management
on public.maintenance_work_orders for all to authenticated
using ((select private.current_app_role()) in ('owner','system_admin','equipment_manager'))
with check ((select private.current_app_role()) in ('owner','system_admin','equipment_manager'));

drop policy if exists maintenance_orders_driver_read_own on public.maintenance_work_orders;
create policy maintenance_orders_driver_read_own
on public.maintenance_work_orders for select to authenticated
using (reported_by = (select auth.uid()));

drop policy if exists maintenance_orders_driver_report on public.maintenance_work_orders;
create policy maintenance_orders_driver_report
on public.maintenance_work_orders for insert to authenticated
with check (
  (select private.current_app_role()) = 'driver'
  and reported_by = (select auth.uid())
  and status = 'reported'
  and assigned_to is null
  and started_at is null
  and completed_at is null
);

drop policy if exists maintenance_plans_management on public.maintenance_plans;
create policy maintenance_plans_management
on public.maintenance_plans for all to authenticated
using ((select private.current_app_role()) in ('owner','system_admin','equipment_manager'))
with check ((select private.current_app_role()) in ('owner','system_admin','equipment_manager'));

drop policy if exists maintenance_parts_management on public.maintenance_parts;
create policy maintenance_parts_management
on public.maintenance_parts for all to authenticated
using ((select private.current_app_role()) in ('owner','system_admin','equipment_manager'))
with check ((select private.current_app_role()) in ('owner','system_admin','equipment_manager'));

drop policy if exists maintenance_movements_management_read on public.maintenance_part_movements;
create policy maintenance_movements_management_read
on public.maintenance_part_movements for select to authenticated
using ((select private.current_app_role()) in ('owner','system_admin','equipment_manager'));

drop policy if exists maintenance_movements_management_insert on public.maintenance_part_movements;
create policy maintenance_movements_management_insert
on public.maintenance_part_movements for insert to authenticated
with check (
  (select private.current_app_role()) in ('owner','system_admin','equipment_manager')
  and created_by = (select auth.uid())
);

-- Explicit Data API access. RLS above remains the row-level security boundary.
grant select, insert, update on public.maintenance_work_orders to authenticated;
grant select, insert, update on public.maintenance_plans to authenticated;
grant select, insert, update on public.maintenance_parts to authenticated;
grant select, insert on public.maintenance_part_movements to authenticated;
grant select on public.maintenance_part_stock to authenticated;
-- Existing equipment_expenses grants and RLS policies remain in force.
