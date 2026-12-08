alter table public.maintenance_work_orders add column if not exists downtime_hours numeric(10,2) check (downtime_hours is null or downtime_hours >= 0);
comment on column public.maintenance_work_orders.downtime_hours is 'Actual equipment downtime in hours, recorded when a maintenance work order is completed.';
