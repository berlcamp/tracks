# PPMP Module Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let departments encode procurement line items under approved PPAs, sign and submit them, have the BAC Secretariat review and issue them, and print each version on the GPPB PPMP form, Indicative then Final against the enacted budget.

**Architecture:** One `ppmps` row per AIP document holds a plan's workflow state, and `ppmp_items` holds the form's rows, tied by composite foreign keys to real PPA rows of that document. Line edits go through the RLS-bound client; every transition goes through a `SECURITY DEFINER` RPC; all totals and limits come from views. The AIP's tables, locks and exporter are untouched.

**Tech Stack:** Postgres (Supabase, schema `tracks`), Next.js 16 App Router, React 19, Tailwind 4, shadcn (radix-nova), Zod, ExcelJS, Vitest, Playwright, plain-SQL test harness.

**Spec:** `docs/superpowers/specs/2026-11-04-ppmp-module-design.md`. Read it first; this plan argues from it and does not repeat its reasoning.

## Global Constraints

- Everything goes in schema `tracks`. Nothing in `public`, no trigger on `auth.users`.
- Never run `supabase db push`, `db reset` or `db diff` against the remote. Migrations are applied by hand per `DEPLOY.md`.
- All money is `numeric(16,2)`. Nothing in TypeScript adds pesos; every total and limit comes from a view or a snapshot.
- `ppmps.status` is never set from TypeScript.
- `lib/auth/permissions.ts` mirrors the database for the UI and is not the enforcement.
- Do not change `tracks.can_edit_ppa`, `can_modify_aip_structure`, `set_period_status`, `review_ppa`, `accept_aip`, or `lib/aip/workbook.ts`.
- Do not call any output an APP.
- Every `<Label>` binds to its control with `htmlFor`.
- This is Next.js 16: read the relevant guide in `node_modules/next/dist/docs/` before writing route or page code. `proxy.ts` is the gate; there is no middleware.
- Column 10 caption, Column 2 labels and the by-administration text are copied verbatim from the form (Task 12).

### Calls this plan adds to the spec

- **New tables use `enable row level security` without `force`.** Older tables use `force`, and the local test database runs as a superuser that bypasses it, so a forced table could pass every test and refuse an RPC in production. Without `force`, the definer RPCs always work and `authenticated` is still governed by grants and policies. Write-through-RPC tables (`ppmps`, `ppmp_item_reviews`, `ppmp_versions`, `budget_enactments`, `ppa_budget_adjustments`) get `grant select` only, so a direct insert is refused, which is stricter than `ppa_reviews`.
- **`ppmp_items.sort_order` is `numeric`.** Adding above or below takes the midpoint of the neighbours, so no other line is rewritten and an approved line is never touched. Ties break on `id`.
- **A closed period stops every PPMP action,** including BAC review and issue, not only department edits. Reading and exporting continue.
- **`ppa_id` on a line cannot change.** To move a line to another PPA, delete and re-add it.

## Review Focus

1. A quantity with decimals, such as 3.333 at ₱33.33, must round the same on screen, in the total and on the printout (Task 2, Task 12).
2. A person with two offices, working as the CHO, saving a line on the CMO's plan must be refused with "Switch back to CMO", not a raw policy error (Task 3, Task 8).
3. Deleting the last line of a returned plan and then resubmitting must be refused with a clear message, not issue an empty plan (Task 5).
4. Reprinting an issued version after a procurement mode is renamed or deactivated must print the original name (Task 5, Task 12).
5. A description beginning with `=` must print as text, because the export contains no formulas, and a multi-line Column 3 must wrap rather than overflow (Task 12).

---

### Task 1: BAC Secretariat role

**Files:**
- Create: `supabase/migrations/0022_bac_secretariat.sql`, `supabase/tests/14_ppmp.sql`
- Modify: `supabase/tests/test.sh`, `types/tracks.ts`, `lib/auth/permissions.ts`, `lib/validations/settings.ts`, `components/settings/users-panel.tsx`, `scripts/dev-users.sh`, `e2e/helpers.ts`, `tests/permissions.test.ts`

**Interfaces:**
- Produces: role key `bac_secretariat`, label `BAC Secretariat`; `BAC_EMAIL = 'bac@tracks.local'` in `e2e/helpers.ts`; a fixture block in `14_ppmp.sql` that later tasks extend.

- [ ] **Step 1: Branch and commit the spec.** You are on `main`. Run `git switch -c feature/ppmp`, then commit `docs/superpowers/specs/2026-11-04-ppmp-module-design.md` and this plan.

- [ ] **Step 2: Write the failing tests.** Add `14_ppmp` to the loop in `test.sh`. In `14_ppmp.sql`, use `\set` constants as `12_departments.sql` does, and create a BAC user: auth id `bbbbbbbb-0000-0000-0000-000000000001`, profile `a0000000-0000-0000-0000-0000000000b1`, `bac@bayugan.gov.ph`.

```sql
select tracks_test.ok(
  (select count(*) = 1 from tracks.user_roles
    where profile_id = 'a0000000-0000-0000-0000-0000000000b1' and role = 'bac_secretariat'),
  'P1a. A city-wide bac_secretariat role can be granted');
select tracks_test.throws(
  $$insert into tracks.user_roles (profile_id, role, department_id)
    values ('a0000000-0000-0000-0000-000000000002', 'bac_secretariat',
            'd0000000-0000-0000-0000-000000000001')$$,
  'P1b. bac_secretariat cannot carry an office');
select tracks_test.throws(
  $$insert into tracks.user_roles (profile_id, role, department_id)
    values ('a0000000-0000-0000-0000-0000000000b1', 'dept_encoder',
            'd0000000-0000-0000-0000-000000000001')$$,
  'P1c. The mixed-capacity rule refuses an office beside bac_secretariat');
```

In `tests/permissions.test.ts`: `expect(ROLE_LABELS.bac_secretariat).toBe('BAC Secretariat')`.

- [ ] **Step 3: Run to verify failure.** `npm run test:db` shows P1a to P1c failing or an error line for the role check; `npm test -- permissions` fails to compile the label.

- [ ] **Step 4: Implement.** Migration drops and recreates four constraints: `user_roles_role_check`, `user_roles_department_matches_role`, `invites_role_check`, `invites_department_matches_role`, adding `bac_secretariat` to the role list and to the city-wide branch. Confirm the generated names with `\d tracks.user_roles` first. Add the role to `UserRole`, `ROLE_LABELS`, both enums in `lib/validations/settings.ts` (lines 45 and 69), and the role selects in `users-panel.tsx`. Add `bac@tracks.local|Bella BAC|bac_secretariat|-` to `dev-users.sh`.

- [ ] **Step 5: Verify.** `npm run test:db`, `npm test`, `npm run typecheck`: no failures.

- [ ] **Step 6: Commit** with message `The BAC Secretariat is a role`.

### Task 2: Tables, line constraints and reset functions

**Files:**
- Create: `supabase/migrations/0023_ppmp_core.sql`
- Modify: `supabase/tests/14_ppmp.sql`

**Interfaces:**
- Produces: tables `procurement_modes`, `budget_enactments`, `ppa_budget_adjustments`, `ppmps`, `ppmp_items`, `ppmp_item_reviews`, `ppmp_item_revisions`, `ppmp_versions`, columns as in spec §7 and the table notes below; `tracks.delete_demo_ppmp_data()`, and `tracks.seed_demo_ppmp(p_period_id uuid)` as a documented no-op until Task 7.

Column details the spec leaves implicit:

- `ppmps.status` default `'draft'`, check in `draft, submitted, returned, issued`; `version_no integer not null default 1`.
- `ppmp_items.procurement_type` check in `goods, goods_gss, infrastructure, consulting`; `ppa_row_kind text not null default 'ppa' check (ppa_row_kind = 'ppa')`; `sort_order numeric not null`; `supporting_documents text[] not null default '{}'`; `market_scoping_attached boolean not null default false`; `quantity` not null; `unit_cost` not null default 0.
- `amount numeric(16,2) generated always as (round(quantity * unit_cost, 2)) stored`.
- `ppmp_item_reviews`: `item_id` FK on delete cascade, `stage` check in `department, bac`, `decision` check in `approved, returned, withdrawn`, `remarks`, `reviewed_by`, `reviewed_at`; CHECK that `returned` and `withdrawn` carry non-blank remarks; index `(item_id, stage, reviewed_at desc)`.
- `ppmp_item_revisions` mirrors `ppa_revisions` after `0018` (`item_id` not an FK, `ppmp_id`, `action`, `changed_fields`, `old_values`, `new_values`, `changed_by`, `changed_role`, `changed_at`).

- [ ] **Step 1: Write the failing tests.** Extend the fixture, inserted while logged out:
  - Period 2036, status `approved`, id `60000000-0000-0000-0000-000000000036`.
  - CMO annual AIP `…0361` and CHO annual AIP `…0362`, both `accepted`, each with a `ppmps` row inserted directly for now.
  - On the CMO AIP: heading `…h1`; PPA A (PS 900000, MOOE 100000, FE 20000, CO 50000, so limit 150000); PPA B (MOOE 30000). On the CHO AIP: PPA C. Each PPA gets a planning-stage `approved` entry in `ppa_reviews`.

Tests, all as direct inserts or checks:

```sql
-- P2a  a line under the CMO plan pointing at PPA C (another document) throws
-- P2b  a line pointing at the heading throws
-- P2c  by_administration = true with a mode_id throws
-- P2d  procurement_start '2036-03-15' throws (not first of month)
-- P2e  procurement_start after procurement_end throws
-- P2f  quantity 0 throws
select tracks_test.eq(
  (select amount from tracks.ppmp_items where id = :LINE_DECIMAL),
  111.09::numeric, 'P2g. 3.333 at 33.33 stores 111.09 in column 10');
-- P2h  deleting PPA A while it has a line throws (RESTRICT)
-- P2i  changing a line's ppa_id throws
-- P2j  an update of remarks sets changed_in_version to the plan's version_no;
--      an update of sort_order alone leaves it unchanged
-- P2k  an update writes ppmp_item_revisions with changed_role; a sort_order-only
--      update is still recorded, as ppa_revisions does
-- P2l  delete_programme_data('DELETE') run as a super admin succeeds with lines,
--      reviews, versions, adjustments present, and leaves procurement_modes and
--      ppmp_item_revisions rows in place
```

Run P2l last in a period-independent way: `13_access_admin.sql` shows how a wipe is tested, and it runs before this suite. Since later tasks need the fixture, wrap P2l at the end of the file; each later task inserts its tests above it.

- [ ] **Step 2: Run to verify failure.** `npm run test:db`: errors on missing tables.

- [ ] **Step 3: Implement the tables and constraints.** Foreign keys as in spec §7, all RESTRICT toward `ppas`. Seed `procurement_modes` with: Competitive Bidding, Limited Source Bidding, Competitive Dialogue, Unsolicited Offer with Bid Matching, Direct Contracting, Direct Acquisition, Repeat Order, Small Value Procurement, Negotiated Procurement, Direct Sales, Direct Procurement for Science, Technology and Innovation. Comment in the migration that this list must be checked against the IRR before release. Triggers: `set_updated_at`; one `BEFORE INSERT OR UPDATE` that sets `changed_in_version` and refuses a change to `ppmp_id`, `aip_id` or `ppa_id`; one revision trigger, `SECURITY DEFINER`, on the model of `ppas_record_revision` after `0018`, excluding `amount`, `updated_at`, `changed_in_version` from the diff.

- [ ] **Step 4: Replace the reset functions.**
  - `delete_programme_data`: copy from `0021_access_admin.sql:180`; delete `ppmp_versions`, `ppmp_item_reviews`, `ppmp_items`, `ppmps`, `ppa_budget_adjustments`, `budget_enactments` before the existing money tables, and add `ppmp_items` to the audit counts.
  - `rebuild_demo_data`: copy from `0019_demo_mode.sql:191`; add `perform tracks.delete_demo_ppmp_data();` before the first delete and `perform tracks.seed_demo_ppmp(v_period);` immediately before `return v_period`.
  - `delete_demo_ppmp_data()` is `SECURITY DEFINER`, and every delete filters through `aip_periods.is_demo`.

- [ ] **Step 5: Verify.** `npm run test:db`: P2a to P2l pass, and suites 03 to 13 are unchanged, including `11_demo`. `npm run deploy:bundle` applies cleanly.

- [ ] **Step 6: Commit** with message `The PPMP has somewhere to live`.

### Task 3: Opening encoding and line access

**Files:**
- Create: `supabase/migrations/0024_ppmp_access.sql`
- Modify: `supabase/tests/14_ppmp.sql`

**Interfaces:**
- Consumes: Task 2 tables.
- Produces:
  - `tracks.ppa_is_approved(p_ppa_id uuid) returns boolean`
  - `tracks.owns_ppmp_item(p_item_id uuid) returns boolean`
  - `tracks.can_edit_ppmp_item(p_item_id uuid) returns boolean`
  - `tracks.can_modify_ppmp_structure(p_ppmp_id uuid) returns boolean`
  - `tracks.open_ppmp(p_aip_id uuid) returns tracks.ppmps`
  - `tracks.open_ppmps_for_period(p_period_id uuid, p_kind text default 'annual', p_fund_id uuid default null) returns integer`
  - `tracks.insert_ppmp_item(p_ppmp_id uuid, p_ppa_id uuid, p_after_id uuid, p_before_id uuid, p_values jsonb) returns tracks.ppmp_items`
  - View `tracks.v_ppmp_item_status` (`item_id`, `ppmp_id`, `dept_status`, `dept_remarks`, `bac_status`, `bac_remarks`; `withdrawn` and no entry both read `pending`)

Rules:

- `ppa_is_approved`: row is `row_kind = 'ppa'`, its AIP is `accepted`, and `v_ppa_review_status.planning_status = 'approved'`.
- `can_edit_ppmp_item`: period not `closed`, AIP `accepted`, role in encoder or head, `ppmp_items.department_id = current_department_id()`, `owns_ppmp_item`, `dept_status <> 'approved'`, and plan `draft`, or plan `returned` with `bac_status = 'returned'`.
- `can_modify_ppmp_structure`: period not `closed`, AIP `accepted`, role in encoder or head, own office, plan `draft`.
- Policy `ppmp_items_insert`: `can_modify_ppmp_structure(ppmp_id) and ppa_is_approved(ppa_id) and created_by = current_profile_id()`.
- Policy `ppmp_items_update`: `can_edit_ppmp_item(id)` for `using` and `check`.
- Policy `ppmp_items_delete`: `can_edit_ppmp_item(id)`.
- Read policies: `ppmps`, `budget_enactments` use `is_provisioned() and period_visible(...)`; `ppmp_items`, `ppmp_item_reviews`, `ppmp_versions`, `ppa_budget_adjustments`, `ppmp_item_revisions` use `is_provisioned()`, relying on views and joins from `aips` to hide the demo. No `FOR ALL` policy anywhere. `procurement_modes`: read `is_provisioned()`; write `is_planning_admin()`, with insert and update only and no delete, since deactivating is the removal.
- `open_ppmp`: `require_role(['planning_admin'])`; refuse unless AIP `accepted` and period is `approved`, `closed` or `is_demo`; `insert ... on conflict (aip_id) do nothing` then return the row; audit `PPMP_OPENED` only when a row was inserted.
- `open_ppmps_for_period`: same check per document, `fund_id` matched with `is not distinct from`, returns the number newly opened.
- `insert_ppmp_item`: `SECURITY INVOKER`, sort order is the midpoint of the two named neighbours (or neighbour ±1, or 1 for the first line of a PPA). `p_values` holds the line columns from spec §7.

- [ ] **Step 1: Write the failing tests.** Remove the direct `ppmps` inserts from the fixture; open through the RPC.

```sql
-- P3a  open_ppmp as planning_staff throws; as planning_admin returns a row
-- P3b  open_ppmp on a draft AIP throws, even with the period approved
-- P3c  open_ppmp on an accepted AIP in a 'consolidating' period throws
-- P3d  open_ppmp on an accepted AIP in the demo period succeeds at 'consolidating'
-- P3e  a second open_ppmp returns the same row and writes no second audit entry
-- P3f  open_ppmps_for_period opens the CMO and CHO annual plans and returns 2
-- P3g  the plan stays open and editable after the period moves back to 'consolidating'
-- P3h  CMO encoder inserts a line under PPA A
-- P3i  CHO head inserts under the CMO plan: refused
-- P3j  encoder 2 edits encoder 1's line: affected() = 0; the head edits it: 1
-- P3k  insert under a PPA whose latest planning decision is 'returned': refused
-- P3l  planning_admin, budget, bac and viewer each insert: refused
-- P3m  bac, budget and viewer can read the line; a direct insert into ppmps
--      and into ppmp_item_reviews by a head both throw
-- P3n  two-office person acting as the CHO updates a CMO line: affected() = 0;
--      acting as the CMO: 1
-- P3o  with the period set to closed: insert and update both refused
-- P3p  the AIP reopened to 'draft': insert and update both refused
-- P3q  insert_ppmp_item between two lines sorts between them without changing
--      either line's sort_order
-- P3r  demo off: ppmps for the demo period read as 0 rows to a planning admin
```

`act_as` and `affected` already exist from `12_departments.sql`. The two-office profile is `a0000000-0000-0000-0000-00000000000a`. `11_demo.sql` leaves demo mode off, so P3d must call `tracks.set_demo_mode(true)` as the planning administrator first and P3r turns it off again.

- [ ] **Step 2: Run to verify failure.** `npm run test:db`: P3 tests fail.

- [ ] **Step 3: Implement** per the rules above. Grant `select, insert, update, delete` on `ppmp_items` and `select` elsewhere, plus `select, insert, update` on `procurement_modes`.

- [ ] **Step 4: Verify.** `npm run test:db`: no failures.

- [ ] **Step 5: Commit** with message `Encoding opens when the AIP is approved`.

### Task 4: Display views and limits

**Files:**
- Create: `supabase/migrations/0025_ppmp_views.sql`
- Modify: `supabase/tests/14_ppmp.sql`

**Interfaces:**
- Produces, all `security_invoker` and starting `from tracks.aips`:
  - `v_ppmp_ppa_standing`: `ppmp_id, aip_id, ppa_id, ref_code, description, ppa_sort_order, limit_amount, limit_source ('aip'|'enacted'), programmed, remaining, over_limit boolean, line_count`
  - `v_ppmp_totals`: `ppmp_id, aip_id, period_id, department_id, kind, fund_id, status, stage, version_no, total, line_count, dept_pending, dept_approved, bac_pending, bac_approved, bac_returned, over_limit_count`
  - `v_ppmp_rows`: every `ppmp_items` column, plus `line_no` (`row_number()` per plan, ordered by PPA sort, line sort, id), `ppa_ref_code`, `ppa_description`, `ppa_sort_order`, `mode_name`, `author_name`, `dept_status`, `bac_status`, `dept_remarks`, `bac_remarks`, `plan_status`, `plan_stage`, `version_no`, `aip_status`, `period_status`
- Consumes: `v_ppmp_item_status`.

`v_ppmp_ppa_standing` includes a PPA when `ppa_is_approved` or it has lines. Implement the limit per spec §6: basis is `enacted` if (status in draft/returned and `enactment_id` not null) or (status in submitted/issued and `stage = 'final'`); then the adjustment with the latest `enacted_on`, then `recorded_at`, among enactments of the same period with `enacted_on` ≤ the linked enactment's. No adjustment found reports `limit_source = 'aip'` and `amount_mooe + amount_co`.

- [ ] **Step 1: Write the failing tests.**

```sql
select tracks_test.eq(
  (select limit_amount from tracks.v_ppmp_ppa_standing where ppa_id = :PPA_A),
  150000.00::numeric, 'P4a. The limit is MOOE + CO; PS and FE are excluded');
-- P4b  a line of 160000 under PPA A: over_limit true, remaining -10000
-- P4c  line_no runs 1..n across PPAs in document order, and a heading takes no number
-- P4d  v_ppmp_totals.total equals the sum of the lines inserted, as a known figure
-- P4e  draft plan, enactment linked, adjustment 120000: limit 120000, source 'enacted'
-- P4f  submitted plan stamped indicative with the same link: limit 150000, source 'aip'
-- P4g  two enactments; plan linked to the earlier: the later's adjustment has no effect;
--      re-linked to the later: it applies
-- P4h  a PPA adjusted under the earlier enactment only, plan linked to the later:
--      the earlier adjustment still applies
-- P4i  adjustment limit 0 reports limit 0, not a fallback to the AIP
-- P4j  demo off: all three views return 0 rows for the demo period
```

- [ ] **Step 2: Run to verify failure.** `npm run test:db`: views missing.

- [ ] **Step 3: Implement** the views and `grant select` to `authenticated`.

- [ ] **Step 4: Verify.** `npm run test:db`: no failures.

- [ ] **Step 5: Commit** with message `The limit is one view`.

### Task 5: Review and workflow RPCs

**Files:**
- Create: `supabase/migrations/0026_ppmp_workflow.sql`
- Modify: `supabase/tests/14_ppmp.sql`

**Interfaces:**
- Consumes: Tasks 3 and 4.
- Produces, all `SECURITY DEFINER`, `search_path = tracks, public`, execute granted to `authenticated`:

| Function | Who | From | Result | Audit |
|---|---|---|---|---|
| `review_ppmp_item(p_item_id uuid, p_decision text, p_remarks text default null)` | stage's reviewer | see below | appends entry | `PPMP_ITEM_APPROVED`, `PPMP_ITEM_RETURNED` |
| `withdraw_ppmp_item_approval(p_item_id uuid, p_reason text)` | head | `draft`, or `returned` on a BAC-returned line | entries at both stages | `PPMP_ITEM_WITHDRAWN` |
| `submit_ppmp(p_ppmp_id uuid)` | head | `draft`, `returned` | `submitted`, stage stamped | `PPMP_SUBMITTED` |
| `return_ppmp(p_ppmp_id uuid)` | BAC | `submitted` | `returned`, department `withdrawn` on returned lines | `PPMP_RETURNED` |
| `recall_ppmp(p_ppmp_id uuid, p_reason text)` | head | `submitted`, `returned` | `draft` | `PPMP_RECALLED` |
| `issue_ppmp(p_ppmp_id uuid)` | BAC | `submitted` | snapshot, `issued` | `PPMP_ISSUED` |
| `start_ppmp_update(p_ppmp_id uuid, p_reason text)` | head | `issued` | `draft`, `version_no + 1`, stage null | `PPMP_UPDATE_STARTED` |

Rules:

- All refuse when the period is `closed`. Submit and issue refuse when the AIP is not `accepted`. Lock the plan with `select ... for update` first.
- `review_ppmp_item` stage: `department` in `draft` and `returned`, `bac` in `submitted`. In `returned`, the head may review only lines with `bac_status = 'returned'`. `p_decision` only `approved` or `returned`. A head returning a line is allowed, requires remarks, and leaves it `returned` at the department stage. A BAC-stage decision may replace an earlier BAC decision.
- `submit_ppmp` refuses, naming the count or PPA: no lines; any line not head-approved; any line under a PPA not `ppa_is_approved`; any `over_limit`; any incomplete line per spec §7; on `version_no > 1`, any line with `changed_in_version = version_no` and blank `remarks`. Stamps `stage = case when enactment_id is not null then 'final' else 'indicative' end`.
- `issue_ppmp` refuses on any line not `bac_status = 'approved'`, any `over_limit`, or any PPA not approved. Snapshot shape:

```json
{ "fiscal_year": 2036, "department": "City Mayor's Office (CMO)", "stage": "final",
  "version_no": 2, "total": "150000.00", "rows": [ /* v_ppmp_rows printed fields, with mode_name */ ] }
```

`department` is `departments.display_name`. Write money as strings with `::text`, so JSON cannot lose precision.

- [ ] **Step 1: Write the failing tests.** Each in order on a fresh plan in the fixture year, inserted above P2l.

```sql
-- P5a  encoder review throws; head approves; approved line is frozen (affected = 0)
-- P5b  returned with no remarks throws; approved with no remarks succeeds
-- P5c  withdraw makes the line editable; v_ppmp_item_status reads pending at both stages
-- P5d  submit with no lines throws; by an encoder throws; with an unapproved line throws
-- P5e  submit with an over-limit PPA throws and the message contains the PPA reference
-- P5f  submit on an incomplete procurement line throws; the same line marked
--      by_administration, with mode, conference and procurement dates null, and no
--      market scoping tick, passes
-- P5g  submit with no enactment stamps indicative; version_no stays 1
-- P5h  head edits while submitted: affected = 0; head withdraws while submitted: throws
-- P5i  BAC returns two lines, plan stays 'submitted'; return_ppmp moves to 'returned';
--      both are department-pending and editable; a third, BAC-approved line is not (0)
-- P5j  in 'returned', adding a line is refused; deleting a BAC-returned line succeeds
-- P5k  deleting every line in 'returned', then submit: throws 'no lines' message
-- P5l  resubmit, BAC approves the two; the third keeps its approval and is not re-read
-- P5m  return_ppmp with no returned line throws
-- P5n  issue with a line unread throws; by a head throws
-- P5o  issue when limit reduced after review throws; BAC re-returns an approved line
--      and return_ppmp succeeds
-- P5p  issue writes ppmp_versions; UPDATE and DELETE on it as planning_admin throw or
--      affect 0; the snapshot total equals v_ppmp_totals.total
-- P5q  rename a mode after issue: the snapshot keeps the old name; a deactivated mode
--      still reads on v_ppmp_rows
-- P5r  head edits while issued: 0; start_ppmp_update takes version to 2, stage null,
--      draft; an untouched line stays approved at both stages
-- P5s  withdraw, edit and re-approve a line on version 2: submit with blank remarks
--      throws, with remarks passes, and BAC sees only that line as unread
-- P5t  recall from 'submitted' with no reason throws; with one returns 'draft' and keeps
--      all ppmp_item_reviews rows
-- P5u  AIP reopened: submit and issue both throw; the issued snapshot is unchanged
-- P5v  period closed: every function in the table throws
```

- [ ] **Step 2: Run to verify failure.** `npm run test:db`: functions missing.

- [ ] **Step 3: Implement** per the table and rules. Use `errcode` as the existing RPCs do: `42501` for refusals of role, `23514` for rule failures, `P0002` for not found.

- [ ] **Step 4: Verify.** `npm run test:db`: no failures.

- [ ] **Step 5: Commit** with message `Two readings, then it is issued`.

### Task 6: Enactment RPCs

**Files:**
- Create: `supabase/migrations/0027_ppmp_enactment.sql`
- Modify: `supabase/tests/14_ppmp.sql`

**Interfaces:**
- Produces:
  - `tracks.record_budget_enactment(p_period_id uuid, p_ordinance_no text, p_enacted_on date, p_remarks text default null) returns tracks.budget_enactments`
  - `tracks.record_ppa_budget_adjustment(p_enactment_id uuid, p_ppa_id uuid, p_enacted_limit numeric, p_reason text) returns tracks.ppa_budget_adjustments`
  - `tracks.link_ppmp_enactment(p_enactment_id uuid, p_ppmp_ids uuid[]) returns integer`

All are `SECURITY DEFINER`, `require_role(['budget', 'planning_admin'])`, refuse on a closed period, and audit `BUDGET_ENACTMENT_RECORDED`, `PPA_BUDGET_ADJUSTED`, `PPMP_ENACTMENT_LINKED`. Linking refuses a plan in another period. Replacing a link records the old enactment in the audit entry. An adjustment requires a non-blank reason and `p_enacted_limit >= 0`.

- [ ] **Step 1: Write the failing tests.**

```sql
-- P6a  a head and bac recording an enactment both throw; budget and planning_admin succeed
-- P6b  adjustment with a blank reason throws; negative limit throws; on a heading throws
-- P6c  adjustment entries are append-only: UPDATE and DELETE by planning_admin throw or affect 0
-- P6d  link into a plan of another period throws
-- P6e  link while 'draft' then submit stamps 'final' and the limit is the enacted one
-- P6f  link while 'submitted': issued version is 'indicative'; start_ppmp_update then
--      submit stamps 'final'
-- P6g  re-link writes an audit entry holding the old and new enactment
-- P6h  PPA A adjusted down to 100000 after issue: the plan stays issued and
--      v_ppmp_ppa_standing reports over_limit = true on a Final plan
-- P6i  the AIP's own figures do not change when an adjustment is recorded
```

- [ ] **Step 2: Run to verify failure.** `npm run test:db`: functions missing.

- [ ] **Step 3: Implement** per the signatures.

- [ ] **Step 4: Verify.** `npm run test:db`: no failures.

- [ ] **Step 5: Commit** with message `The enacted budget stands beside the AIP`.

### Task 7: Demo seed

**Files:**
- Create: `supabase/migrations/0028_ppmp_demo.sql`
- Modify: `supabase/tests/11_demo.sql`

**Interfaces:**
- Consumes: `tracks.seed_demo_ppmp(p_period_id uuid)` no-op from Task 2, replaced here; demo cast through `tracks.demo_profile(...)`.

Seed, using direct inserts inside the definer function (no RPC, since no role is logged in), on the accepted demo documents, in sort order by department: one issued Final at version 2, with an enactment and one adjustment; one issued Indicative at version 1; one `returned` with a BAC remark; one `draft`. Add a `bac` demo profile. Each plan gets 3 to 6 realistic lines across procurement types, including one by administration. Every line fits its limit. Leave at least one accepted demo document unopened, because Task 9's e2e opens it; if the demo year has too few accepted documents for that, drop the draft plan from the seed and open it from that test instead.

- [ ] **Step 1: Write the failing tests** in `11_demo.sql`, numbered from the file's last test:

```sql
-- demo year holds one plan in each of: issued final, issued indicative, returned, draft
-- no plan is over its limit after a rebuild
-- a reset after a demo plan is edited restores the seeded totals
-- the baseline comparison at the top of the file gains real ppmps and ppmp_items counts,
-- and a rebuild moves neither
```

- [ ] **Step 2: Run to verify failure.** `npm run test:db`: the new demo tests fail.

- [ ] **Step 3: Implement** the seed. `demo_standing()` is unchanged.

- [ ] **Step 4: Verify.** `npm run test:db`: no failures, and `npm run db:reset` still seeds locally.

- [ ] **Step 5: Commit** with message `The demo year has procurement plans`.

### Task 8: TypeScript foundation

**Files:**
- Create: `lib/ppmp/model.ts`, `lib/ppmp/format.ts`, `lib/validations/ppmp.ts`, `lib/data/ppmp.ts`, `app/actions/ppmp.ts`, `tests/ppmp-model.test.ts`, `tests/ppmp-permissions.test.ts`
- Modify: `types/tracks.ts`, `lib/auth/permissions.ts`, `lib/routes.ts`

**Interfaces:**
- Consumes: the view and RPC names from Tasks 3 to 6.
- Produces:
  - Types: `PpmpStatus`, `PpmpStage`, `ProcurementType`, `Ppmp`, `PpmpRow`, `PpmpPpaStanding`, `PpmpTotals`, `ProcurementMode`, `BudgetEnactment`, `PpmpVersion`.
  - `lib/auth/permissions.ts`: `PpmpContext { role, isSuperAdmin, profileId, departmentId, plan: { status, departmentId }, aipStatus, periodStatus }`; `canEditPpmpItem(ctx, row)`, `canAddPpmpItem(ctx)`, `canReviewPpmpItem(ctx, row)`, `canWithdrawPpmpApproval(ctx, row)`, `canSubmitPpmp(ctx)`, `canRecallPpmp(ctx)`, `canStartPpmpUpdate(ctx)`, `canBacAct(ctx)`, `canOpenPpmp(role, isSuperAdmin)`, `canRecordEnactment(role, isSuperAdmin)`, `PPMP_STATUS_LABELS`, `PPMP_TYPE_LABELS`.
  - `lib/ppmp/model.ts`: `bandByPpa(standing: PpmpPpaStanding[], rows: PpmpRow[]): PpmpBand[]`, where `PpmpBand = { standing, rows }`, in PPA order, keeping PPAs with no lines.
  - `lib/ppmp/format.ts`: `formatMonth(date: string | null): string` as `MM/YYYY`; `formatDelivery(row)`; `formatQuantityAndSize(row): string`; `formatMode(row)`; `formatConference(row)`; `formatSupportingDocuments(row)`. Screen and export share these.
  - `lib/data/ppmp.ts`: `listPpmpTotals(periodId, opts?: { departmentId?; kind?; fundId?; status? })`, `getPpmpDetail(id)`, `getPpmpVersion(id, versionNo)`, `listProcurementModes()`, `listEnactments(periodId)`, `listEnactmentPlans(periodId)`.
  - `app/actions/ppmp.ts`, each returning `ActionResult`: `addPpmpItem`, `updatePpmpItem`, `deletePpmpItem`, `reviewPpmpItem`, `withdrawPpmpApproval`, `submitPpmp`, `returnPpmp`, `recallPpmp`, `issuePpmp`, `startPpmpUpdate`, `openPpmp`, `openPpmpsForPeriod`, `recordEnactment`, `recordAdjustment`, `linkEnactment`, `saveProcurementMode`.
  - `routes`: `ppmps`, `ppmpsFor(periodId)`, `ppmp(id)`, `ppmpExport(id, versionNo?)`, `ppmpConsolidated`, `ppmpConsolidatedFor(periodId, kind, fundId)`, `ppmpEnactments`, `ppmpEnactmentsFor(periodId)`.

- [ ] **Step 1: Write the failing tests.**

```ts
// tests/ppmp-permissions.test.ts: one case per row of the rule, mirroring can_edit_ppmp_item
it('freezes a head-approved line in a draft', () => {
  expect(canEditPpmpItem(ctx(), row({ dept_status: 'approved' }))).toBe(false)
})
it('opens only a BAC-returned line once the plan is returned', () => {
  const returned = ctx({ plan: { status: 'returned', departmentId: 'dep-cmo' } })
  expect(canEditPpmpItem(returned, row({ bac_status: 'returned' }))).toBe(true)
  expect(canEditPpmpItem(returned, row({ bac_status: 'approved' }))).toBe(false)
})
it('blocks every edit while the AIP is not accepted', () => {
  expect(canEditPpmpItem(ctx({ aipStatus: 'draft' }), row())).toBe(false)
})
it('blocks every edit in a closed period', () => {
  expect(canEditPpmpItem(ctx({ periodStatus: 'closed' }), row())).toBe(false)
})
it('gives an encoder only their own line, and a row with no author to anyone', () => {})
it('gives BAC, Budget and planning no edit', () => {})
it('offers recall to the head alone, from submitted and returned', () => {})
it('offers enactment recording to budget and planning_admin only', () => {})

// tests/ppmp-model.test.ts
it('keeps a PPA with no lines as an empty band', () => {})
it('orders bands by the PPA sort order, not by first line', () => {})
expect(formatMonth('2026-04-01')).toBe('04/2026')
expect(formatDelivery({ delivery_start: '2026-06-01', delivery_end: '2028-06-01' }))
  .toBe('06/2026 to 06/2028')
expect(formatQuantityAndSize({ lot_label: 'Lot 1', quantity: '14000', unit: 'pcs',
  size_spec: 'standard adult size' }))
  .toBe('Lot 1\nQuantity: 14,000 pcs\nSize: standard adult size')
expect(formatMode({ by_administration: true })).toBe('N/A (To be undertaken by Administration)')
expect(formatConference({ by_administration: true })).toBe('N/A')
expect(formatConference({ pre_procurement_conference: true })).toBe('Yes')
expect(formatSupportingDocuments({ market_scoping_attached: true,
  supporting_documents: ['Technical Specifications'] }))
  .toBe('Market Scoping Checklist\nTechnical Specifications')
```

Fill the empty cases with assertions from the rules in Task 3. Do not leave any empty.

- [ ] **Step 2: Run to verify failure.** `npm test -- ppmp`: modules missing.

- [ ] **Step 3: Implement.** Quantity and money stay as strings from PostgREST and are only formatted, never summed. Action errors for office writes use `staleOfficeMessage({ aipId })` as `app/actions/review.ts` does; turn RLS refusals into plain text, and the RESTRICT error on a PPA into "This PPA has procurement lines. Remove them first." in `app/actions/ppa.ts`'s delete path. Revalidate `routes.ppmp(id)` and `routes.ppmps` after each write.

- [ ] **Step 4: Verify.** `npm test`, `npm run typecheck`: no failures.

- [ ] **Step 5: Commit** with message `PPMP rules, reads and actions`.

### Task 9: Plan list, navigation, opening control, modes settings

**Files:**
- Create: `app/(app)/ppmp/page.tsx`, `components/ppmp/ppmp-table.tsx`, `components/ppmp/open-ppmp-control.tsx`, `components/settings/procurement-modes-panel.tsx`, `e2e/ppmp.spec.ts`
- Modify: `lib/nav.ts`, `components/layout/nav-icon.tsx`, `app/(app)/consolidated/page.tsx`, `app/(app)/settings/page.tsx`

**Interfaces:**
- Consumes: Task 8 `listPpmpTotals`, `routes`, `openPpmpsForPeriod`, `saveProcurementMode`.
- Produces: `<OpenPpmpControl periodId kind fundId eligibleCount openCount />`.

Details:

- Nav: a "Procurement" section after "Investment Program", with `PPMP` at `routes.ppmps`, icon key `package`, and no role restriction. Also add `bac_secretariat` to Consolidated AIP and AIP Presentation roles, so the BAC can read what the plans are drawn from.
- `/ppmp`: `?period=` through `resolvePeriod()` with the existing `PeriodPicker`, not `getLandingPeriod()`, with the `DEMO` badge. A department account sees its own office's plans, others see all. Columns: office, document, No., stage, status, lines, total, over-limit count. The empty state reads: "PPMP encoding opens when this year's AIP is approved." Use this wording only if no plan exists for the period.
- `OpenPpmpControl` sits beside `PeriodStatusControl` at `consolidated/page.tsx:128`, shown when `canOpenPpmp` and there are accepted, unopened documents in the (period, kind, fund) on screen and the period qualifies.
- Settings gets a "Procurement modes" tab using `settings-table.tsx`: add, rename, reorder, activate, deactivate; no delete.

- [ ] **Step 1: Write the failing e2e.** In `e2e/ppmp.spec.ts`, using the demo year and `signIn`: `/ppmp` as `DEPARTMENT_EMAIL` shows only CMO plans; as `BUDGET_EMAIL` shows several offices; the planning administrator sees the Open control on a period at `approved` with an accepted unopened document, and using it adds rows to `/ppmp`; a mode added in Settings is listed.

- [ ] **Step 2: Run to verify failure.** `npm run test:e2e -- ppmp`: fails, because the route is a 404.

- [ ] **Step 3: Implement** per the details.

- [ ] **Step 4: Verify.** `npm run test:e2e -- ppmp`, `npm run typecheck`, `npm run lint`: no failures.

- [ ] **Step 5: Commit** with message `Procurement in the sidebar`.

### Task 10: Plan workspace

**Files:**
- Create: `app/(app)/ppmp/[id]/page.tsx`, `components/ppmp/ppmp-workspace.tsx`, `components/ppmp/ppmp-grid.tsx`, `components/ppmp/ppmp-item-dialog.tsx`, `components/ppmp/ppmp-review-dialog.tsx`, `components/ppmp/ppmp-reason-dialog.tsx`, `components/ppmp/ppmp-versions.tsx`, `components/ppmp/ppmp-item-history.tsx`, `lib/ppmp/history.ts`, `tests/ppmp-history.test.ts`
- Modify: `e2e/ppmp.spec.ts`

**Interfaces:**
- Consumes: Task 8, `bandByPpa`, the `format*` functions; patterns in `components/aip/aip-grid.tsx`, `review-dialog.tsx`, `reopen-dialog.tsx`, `row-history.tsx`, `lib/aip/history.ts`.
- Produces: `routes.ppmp(id)` screen; `describePpmpRevision(revision): string` in `lib/ppmp/history.ts`.

Details:

- A page with an unreadable plan is `notFound()`, including a demo plan with demo mode off.
- Grid: band per PPA with reference, description, limit, limit source ("AIP" or "Enacted"), programmed, remaining; over-limit in the destructive colour with the amount. Then lines in the 12 form columns plus on-screen unit cost, review status and "Encoded by". Unit cost, status and author are outside the form's numbering and never printed.
- Row menu: add above, add below, edit, delete, approve/return, withdraw, history, each offered by its `permissions` function.
- Band action: "Add line", when `canAddPpmpItem`.
- Item dialog: type, by-administration toggle (disables mode, conference and procurement months), lot, quantity, unit, size, mode (active modes, plus the line's current one if inactive), conference, four month inputs, source of funds, unit cost, market scoping, documents, remarks. Live amount is display-only and shows the saved value after save. New lines copy `mode_id`, conference, months, `source_of_funds` and `supporting_documents` from the previous line in that PPA; the first line in a PPA takes `source_of_funds` from the PPA's column (7).
- Header: office, FY, kind or fund, No., stage, status, total from `v_ppmp_totals`, and the actions. A frozen-plan notice shows when the AIP is not accepted. An issued Indicative with an enactment linked shows a prompt to start the update. An issued plan with an over-limit PPA shows a warning naming it.
- Reason dialog serves recall, start update and withdraw. Submit and issue confirm in a dialog stating the line count and total.
- `describePpmpRevision` follows `lib/aip/history.ts`: names columns as "Quantity and size (3)", "Estimated budget (10)", and reads a `sort_order`-only change as "Moved in the document".

- [ ] **Step 1: Write the failing tests.**

```ts
// tests/ppmp-history.test.ts
expect(describePpmpRevision(rev({ changed_fields: ['sort_order'] }))).toBe('Moved in the document')
expect(describePpmpRevision(rev({ changed_fields: ['unit_cost'],
  old_values: { unit_cost: '100.00' }, new_values: { unit_cost: '120.00' } })))
  .toContain('Unit cost')
```

```
// e2e/ppmp.spec.ts: the core path
encoder adds a line under a band; the band's programmed figure changes after save
head sees it, approves, submits; the encoder then has no Edit
bac (BAC_EMAIL) returns the line with a remark and sends it back
head sees the remark, corrects, re-approves and resubmits
bac approves and issues; the header reads No. 1, Indicative, Issued
a second tab test: two-office user switched to CHO saves a CMO line and sees "Switch back to CMO"
over-limit line: submit is refused and the message names the PPA
by-administration toggle disables the mode and procurement month inputs
```

- [ ] **Step 2: Run to verify failure.** `npm test -- ppmp-history` and `npm run test:e2e -- ppmp`: fail.

- [ ] **Step 3: Implement** per the details.

- [ ] **Step 4: Verify.** `npm test`, `npm run test:e2e -- ppmp`, `npm run typecheck`, `npm run lint`: no failures.

- [ ] **Step 5: Commit** with message `The plan, line by line`.

### Task 11: Enactments screen

**Files:**
- Create: `app/(app)/ppmp/enactments/page.tsx`, `components/ppmp/enactment-panel.tsx`
- Modify: `e2e/ppmp.spec.ts`, `lib/nav.ts`

**Interfaces:**
- Consumes: Task 8 `recordEnactment`, `recordAdjustment`, `linkEnactment`, `listEnactments`, `listEnactmentPlans`.

Details:

- Gate with `requireRole(['budget', 'planning_admin'])`. Nav item "Enacted budget" under Procurement, for those roles.
- One page per period: list of ordinances; a selected ordinance shows its adjustments and a search over the period's approved PPAs (office, reference, description, AIP limit, current limit), with an inline form for a new limit and required reason.
- Link section: all plans of the period with status and current ordinance, multi-select, "Link to this ordinance". The confirmation says the link makes each draft's next submission Final, and that a plan under review is issued as Indicative first.
- The page never edits an AIP figure and says so in one line.

- [ ] **Step 1: Write the failing e2e.** Budget records an ordinance, sets one PPA to a lower limit with a reason, links a draft plan; the plan's band now shows "Enacted" and the new limit; head submits and the header reads Final. A department account opening `/ppmp/enactments` is redirected as other role-gated pages are.

- [ ] **Step 2: Run to verify failure.** `npm run test:e2e -- ppmp`: fails.

- [ ] **Step 3: Implement** per the details.

- [ ] **Step 4: Verify.** `npm run test:e2e -- ppmp`, `npm run typecheck`: no failures.

- [ ] **Step 5: Commit** with message `Recording what the Council enacted`.

### Task 12: The printed form

**Files:**
- Create: `lib/ppmp/workbook.ts`, `lib/ppmp/export-data.ts`, `app/api/ppmp/[id]/export/route.ts`, `tests/ppmp-template.test.ts`, `tests/fixtures/ppmp-geometry.json`, `tests/helpers/sample-ppmp.ts`
- Modify: `components/ppmp/ppmp-workspace.tsx`, `components/ppmp/ppmp-versions.tsx`, `scripts/export-demo.ts`

**Interfaces:**
- Consumes: `formatQuantityAndSize`, `formatMode`, `formatConference`, `formatMonth`, `formatDelivery`, `formatSupportingDocuments`, `getPpmpDetail`, `getPpmpVersion`.
- Produces:
  - `PpmpExportData = { lguLine, fiscalYear, department, versionNo: number | null, stage: 'indicative' | 'final' | null, isDraft: boolean, total: string, bands: { caption: string, rows: PpmpPrintRow[] }[] }`
  - `buildPpmpWorkbook(data: PpmpExportData): ExcelJS.Workbook`
  - `buildPpmpExportData(id: string, versionNo?: number): Promise<{ data: PpmpExportData; filename: string } | null>`
  - `GET /api/ppmp/[id]/export?version=n`

Geometry, taken from page 1 of the PDF. Columns A to L are the form's 1 to 12. `ppmp-geometry.json` holds:

```json
{
  "merges": ["A1:L1", "A2:L2", "A3:L3", "A5:L5", "A6:L6", "A8:E8", "F8:H8", "I8:J8", "K8:K9", "L8:L9"],
  "groups": { "A8": "PROCUREMENT PROJECT DETAILS", "F8": "PROJECTED TIMELINE (MM/YYYY)",
              "I8": "FUNDING DETAILS", "K8": "ATTACHED SUPPORTING DOCUMENTS", "L8": "REMARKS" },
  "captions": {
    "A9": "General Description and Objective of the Project to be Procured",
    "B9": "Type of the Project to be Procured (whether Goods, Infrastructure and Consulting Services)",
    "C9": "Quantity and Size of the Project to be Procured",
    "D9": "Recommended Mode of Procurement",
    "E9": "Pre-Procurement Conference, if applicable (Yes/No)",
    "F9": "Start of Procurement Activity",
    "G9": "End of Procurement Activity",
    "H9": "Expected Delivery/ Implementation Period",
    "I9": "Source of Funds",
    "J9": "Estimated Budget / Authorized Budgetary Allocation (PhP)"
  },
  "columnNumbersRow": 10
}
```

Rows: 1 letterhead text, 2 `PROJECT PROCUREMENT MANAGEMENT PLAN (PPMP) NO. n` (`___` when `versionNo` is null), 3 `☑ INDICATIVE   ☐ FINAL`, 4 the draft note when `isDraft`, 5 `Fiscal Year : 2027`, 6 `End-User or Implementing Unit: …`, 8 and 9 the header, 10 `Column 1` to `Column 12`, then a caption row per band merged A:L, then lines. After the lines, `TOTAL BUDGET:` in I and the total in J. Below that, Prepared by in column B and Submitted by in column E, with the lines "Signature over Printed Name", "Position/Designation", the unit line and "Date :" as on the form. Landscape, fit to one page wide, header rows repeating, wrap text on data rows, money in the accounting format.

Column 2 text: `Goods`, `Goods (General Support Services)`, `Infrastructure`, `Consulting Services`. On by-administration lines, F and G print `N/A`.

- [ ] **Step 1: Write the failing tests.**

```ts
it('reproduces every merge and caption', () => { /* against ppmp-geometry.json */ })
it('prints Column 1 to Column 12 in row 10', () => {})
it('ticks the stage', () => {
  // final: row 3 contains '☐ INDICATIVE' and '☑ FINAL'
})
it('prints the PPMP number, and blanks when never submitted', () => {})
it('contains no formula anywhere', () => {
  sheet.eachRow((r) => r.eachCell((c) => expect(c.formula).toBeUndefined()))
})
it('writes a description beginning with = as text', () => {
  // sample description '=SUM(A1:A9) supplies': cell.type is ExcelJS.ValueType.String
})
it('wraps a multi-line column 3', () => {
  // value is 'Lot 1\nQuantity: 14,000 pcs\nSize: …' and alignment.wrapText is true
})
it('prints N/A across columns 4 to 7 for a by-administration line', () => {})
it('takes TOTAL BUDGET from the input and never derives it', () => {
  // total '999.99' with rows that sum to something else prints 999.99
})
it('keeps the caption row out of the column numbering', () => {})
it('prints 111.09 for 3.333 at 33.33 from the row value', () => {})
it('prints the snapshot mode name on an issued version', () => {})
it('leaves unit cost, review status and author off the sheet', () => {})
```

Fill the empty bodies from the geometry above. Build `sample-ppmp.ts` with one band of each kind.

- [ ] **Step 2: Run to verify failure.** `npm test -- ppmp-template`: module missing.

- [ ] **Step 3: Implement the exporter and data builder.** Without `versionNo`, read `v_ppmp_rows` and `v_ppmp_totals`, with `isDraft = status <> 'issued'`. With `versionNo`, read only `ppmp_versions.snapshot`, with `isDraft = false`. Bands come from the rows' PPA fields. Caption is `ref_code — description`. Letterhead uses `lgu_settings`.

- [ ] **Step 4: Implement the route.** Copy `app/api/aip/[id]/export/route.ts`: `requireSession`, 404 when the build returns null or nothing to print. Filename `PPMP No {n} {stage} FY{year} {dept code}.xlsx`. Add buttons to the workspace header and each version row. Extend `scripts/export-demo.ts` to write one issued demo plan.

- [ ] **Step 5: Verify.** `npm test`, `npm run typecheck`. Then `npm run export:demo` and open the file to compare it against the PDF by eye, and record the result in the task report.

- [ ] **Step 6: Commit** with message `The PPMP prints as the GPPB form`.

### Task 13: Consolidated view and BAC queue

**Files:**
- Create: `app/(app)/ppmp/consolidated/page.tsx`, `components/ppmp/consolidated-ppmp.tsx`, `supabase/migrations/0029_ppmp_office_totals.sql`
- Modify: `lib/nav.ts`, `lib/data/ppmp.ts`, `e2e/ppmp.spec.ts`, `supabase/tests/14_ppmp.sql`

**Interfaces:**
- Consumes: `v_ppmp_totals`, `v_ppmp_rows`, the document picker pattern from `/monitoring`.
- Produces: view `tracks.v_ppmp_period_totals` (`period_id, kind, fund_id, department_id, total, line_count, plan_count`, and a grouping-set row with `department_id` null as the city figure) so office subtotals and the grand figure are not added in TypeScript. `listPeriodPpmpTotals(periodId, kind, fundId)`.

Details:

- Open to all provisioned roles except department accounts, as Consolidated AIP is. Nav item "Consolidated PPMP". Heading "PPMP — all offices", and the page never uses "APP" or "Annual Procurement Plan".
- `?period=`, `?kind=`, `?fund=`. Bands by office, each closing with the office subtotal from `v_ppmp_period_totals`, and the city figure once at the end. A status filter defaults to "Awaiting BAC review" for `bac_secretariat` and "All" otherwise. A filter recomputes nothing: with a filter on, the office subtotal and city figure are hidden and the page says "Subtotals show on the unfiltered view", because no view totals filtered rows.
- Annual, supplemental and each fund are separate documents and never mixed, per the design and the AIP's rule.
- Each row links to its plan.

- [ ] **Step 1: Write the failing tests.**

```sql
-- P7a  v_ppmp_period_totals office total equals a known figure; city row equals the sum of offices
-- P7b  a statutory plan's money is absent from the annual row for the same period
-- P7c  demo off: returns no demo rows
```

E2E: BAC opens the page and sees only awaiting plans by default; clearing the filter shows all with subtotals; the page text has no "Annual Procurement Plan"; a department account is redirected.

- [ ] **Step 2: Run to verify failure.** `npm run test:db` and `npm run test:e2e -- ppmp`: fail.

- [ ] **Step 3: Implement** per the details.

- [ ] **Step 4: Verify.** `npm run test:db`, `npm run test:e2e -- ppmp`, `npm run typecheck`: no failures.

- [ ] **Step 5: Commit** with message `Every office's plan in one place`.

### Task 14: Documentation and full verification

**Files:**
- Modify: `CLAUDE.md`, `DEPLOY.md`, `LOCAL_DEV.md` if it lists sign-ins, `supabase/deploy/tracks-schema.sql` (generated)

- [ ] **Step 1: Document.** Add a "PPMP" section to `CLAUDE.md` in the file's voice, covering: why one `ppmps` row per document; the stage stamped at submission and the limit's two bases; why adjustments stand beside the AIP; send-back as an action; the approved-PPA rule and freezing; why new tables have no `force`; snapshots; the two printed departures. Also add the role to the access text and update test counts in Commands. In `DEPLOY.md`, add migrations `0022` to `0029` and a reminder to review the procurement modes seed against the IRR.

- [ ] **Step 2: Rebuild the bundle.** Run `npm run deploy:bundle`. Expected: `✓ tracks-schema.sql applies cleanly`.

- [ ] **Step 3: Verify in full.** Run `npm run db:reset`, `npm run db:users`, then `npm test`, `npm run test:db`, `npm run typecheck`, `npm run lint`, `npm run build`, `npm run test:e2e`. Expected: every suite passes, with no regression in the 170 unit, 308 SQL or 62 e2e tests that existed before. Report the new counts from the output.

- [ ] **Step 4: Check the production-only risk.** Run the core RPC path once in a local Postgres session as a non-superuser owner without `BYPASSRLS`, to prove `submit_ppmp` and `issue_ppmp` work when RLS is not bypassed. Report the output. If they fail, fix before merging; the tests alone cannot show this, because they run as a superuser.

- [ ] **Step 5: Commit** with message `The PPMP is documented`.

Do not apply anything to the shared production database as part of this plan. Deployment is a separate step, done by hand, once the branch is approved.
