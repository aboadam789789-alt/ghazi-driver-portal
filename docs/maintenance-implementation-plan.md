# EL-GHAZY ERP — Maintenance module implementation plan

**Status:** design proposal only; not applied to Supabase or production.
**Target:** Supabase project `csogzlzqinczlxdotfmb`, PostgreSQL 17.11.
**UI branch:** `feature/odoo-oxmaint-workspace`.

## Existing foundations verified
- Reuse `equipment`, `equipment_types`, `projects`, `suppliers`, and `equipment_expenses`.
- Existing application roles: `owner`, `system_admin`, `equipment_manager`, `driver`.
- Existing authorization helper: `private.current_app_role()`.
- Existing equipment status values include `available`, `working`, `maintenance`, `stopped`.
- Existing `equipment_expenses` already references equipment, project, supplier, amount, date, creator and receipt reference.

## Proposed data model
| Object | Purpose | Access |
|---|---|---|
| `maintenance_work_orders` | Fault reports, diagnosis, assignment, priority, repair lifecycle and downtime | Driver creates and reads own reports; managers review/update |
| `maintenance_plans` | Preventive maintenance by calendar interval and/or meter hours | Managers only |
| `maintenance_parts` | Spare-parts catalog and minimum stock | Managers only |
| `maintenance_part_movements` | Append-only receipt/issue/return/adjustment ledger | Managers read/insert; corrections by reversal |
| `maintenance_part_stock` | Read-only stock balance derived from ledger | Authenticated, protected by invoker RLS |
| `equipment_expenses.maintenance_work_order_id` | Link existing finance expense rows to repair order | Existing expense policies remain in force |

## Business rules
1. A driver can only submit a fault report for their own profile. Submission does not approve or assign the work order.
2. Only `owner`, `system_admin`, and `equipment_manager` can approve, assign, diagnose, close, manage preventive plans, catalog parts, or record stock movements.
3. Stock is calculated from immutable movements. Do not store a second mutable stock counter.
4. Financial cost is recorded once in `equipment_expenses`; the optional work-order foreign key provides traceability without double-counting.
5. Closing an order should require a completed corrective action and capture final meter reading, completion time, and downtime.
6. Preventive plans may be due by date, meter hours, or both. Due status should be calculated from the latest verified meter reading and plan thresholds.
7. Do not automatically change equipment status when a report is submitted. A manager-approved workflow should set equipment to `maintenance` or restore it to `available`/ `working`.

## Security notes
- RLS is enabled on all proposed tables.
- No `anon` access is granted.
- Explicit `authenticated` grants are included because Supabase's October 30, 2026 Data API change no longer guarantees automatic exposure of newly created public tables.
- Stock movements have no UPDATE/DELETE grant; use compensating movements.
- The stock view uses PostgreSQL 15+ `security_invoker = true`.
- The SQL is a review artifact, not a production migration. Validate grants, policies, function privileges, and Data API settings before applying.
- Existing Supabase security findings to review separately: leaked-password protection disabled; three public SECURITY DEFINER driver RPC functions are executable by authenticated users. Their bodies were inspected and they contain authentication/driver ownership checks, but function EXECUTE grants should still be tightened to the intended callers.

## Delivery sequence
### Phase 1 — Database and permissions
- Review this SQL with the project owner.
- Apply to a non-production branch/database first.
- Test driver report isolation, manager review permissions, append-only stock movements, and finance linkage.
- Run Supabase security/performance advisors after DDL.

### Phase 2 — UI integration
- Replace preview placeholders with live KPIs and lists.
- Build create/review work-order flows and equipment maintenance history.
- Add preventive plans and due alerts.
- Add parts catalog and movement ledger.
- Show costs from `equipment_expenses` only.

### Phase 3 — Operational validation
- Test on representative equipment (Loader 36/66, forklift, water truck).
- Validate meter-hour thresholds and Cairo timezone display.
- Test mobile layout, Arabic validation messages, file/photo attachments, and role restrictions.
- Release only after approval and production smoke tests.
