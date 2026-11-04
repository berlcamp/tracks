# PPMP module — design

Status: draft for approval, 2026-11-04.
Form: GPPB NGPA PPMP form, August 2025
(https://www.gppb.gov.ph/wp-content/uploads/2025/08/NGPA_PPMP.pdf).

## 1. Intent

Once an AIP is approved, each department states what it will procure to carry
out its approved PPAs. Today that lives outside TRACKS, so nothing ties a
procurement line to the PPA that funds it or stops a plan exceeding that PPA's
money.

This module adds the Project Procurement Management Plan (PPMP): departments
encode line items under their own approved PPAs, the head signs, the BAC
Secretariat reviews, and the plan prints as the official GPPB form. A plan starts
as **Indicative** and becomes **Final** against the enacted budget.

A good result: a department head can answer "what are we buying under this PPA,
and does it fit?" from one screen, and the BAC Secretariat receives plans that
already fit their budgets and print on the mandated form.

## 2. Goals, non-goals, anti-goals

**Goals**

- Line items attached to approved PPAs, for annual, supplemental and statutory
  documents alike. The first release is proven on the annual AIP; nothing in the
  model is specific to it.
- Head sign-off, then BAC Secretariat review, as an append-only log.
- Indicative and Final versions, numbered as the form requires, with every issued
  version preserved exactly as issued.
- A stated budget limit per PPA, enforced when the plan is submitted.
- An Excel export of the official form.

**Non-goals (first release)**

- The Annual Procurement Plan. Line items keep mode and schedule as structured
  fields so it can be consolidated from them later.
- Procurement execution: bidding, awards, purchase orders, and any link from a
  line item to an obligation.
- Importing PPMPs that were prepared outside TRACKS before AIP approval.
- Uploading supporting documents. Column 11 records what is attached to the paper.
- PDF export. Excel is what the rest of the application exports.
- Dashboard, deck and monitoring changes.

**Anti-goals: failure even if it works**

- A department can see or submit a line against a heading, an unapproved PPA or
  another office's PPA.
- A TypeScript total that can disagree with the database or the printout.
- A form that differs from the GPPB form beyond the departures listed in §9.
- An issued version that changes after the fact.
- A PPMP feature that loosens the AIP's own locks or rewrites `can_edit_ppa`.
- Calling this output an APP.

## 3. Decisions

### Made by the office

- The form is the GPPB form linked above.
- The Final PPMP follows the enacted budget.
- The form lists line items.
- The other recommendations were accepted: encoding opens at AIP approval, the
  BAC Secretariat reviews, Budget has read access to the plans, the limit is
  MOOE + CO, an adjusted limit per PPA covers an enacted budget that differs,
  drafts are not imported, and the APP comes later.
- BAC Secretariat staff who also work for an office use separate accounts.

### Taken from the form

- **Numbering.** The first submitted version is No. 1. Each later update, or the
  Final, takes the next number.
- **Indicative and Final.** Indicative means the budget is not yet approved. Final
  results from the approved allocation, for an LGU the appropriation ordinance.
- **Column 10** holds the Estimated Budget on an Indicative plan and the Authorized
  Budgetary Allocation on a Final one. It is one column with one stored value.
- **By administration.** The guide's example prints Column 4 as "N/A (To be
  undertaken by Administration)" and Columns 5 to 7 as N/A.
- **General Support Services** prints as "Goods (General Support Services)".
- **Market Scoping Checklist** is mandatory for each procurement project.
- **Lots.** The guide puts each lot on a separate row; see §9 for how line items
  relate to that.
- **Column 12** carries the basis of a change from the previous PPMP.

### Calls made in this design

Marked here so they can be overruled while reading.

1. One `ppmps` row per AIP document, created when encoding opens. This replaces
   the `aips.ppmp_opened_at` idea from the earlier analysis: same effect, and
   `aips` is untouched.
2. City Planning's administrator opens encoding. Budget and the planning
   administrator record the enacted budget.
3. The BAC Secretariat returns lines and does not edit them. City Planning has
   read access only. A department's plan is its own statement to the BAC.
4. Each line stores quantity, unit and unit cost, and Column 10 is generated from
   them. The form has no unit cost column; it stays on screen and off the print.
5. A PPA with no line items is not an error, because many PPAs procure nothing.
6. Procurement modes are a reference table, editable in Settings.
7. The print carries a caption row for each PPA.
8. An update after issue is allowed through an explicit, audited step, since the
   form anticipates updates. Issued versions never change.
9. The BAC marks lines while reading, then sends the plan back in one action, so
   several faults cost one correction cycle.
10. A head can recall a submitted or returned plan to draft with a reason.
11. An "approved PPA" means an accepted AIP and a row whose latest City Planning
    decision is approved. A plan freezes while its AIP is not accepted.
12. Adjustments belong to an enactment, and later ordinances build on earlier ones.

## 4. How a plan moves

```
AIP accepted + period approved
        │  open_ppmp()  (planning administrator)
        ▼
     draft ──submit_ppmp()──▶ submitted ──issue_ppmp()──▶ issued
       ▲                       │     ▲                     │
       │       return_ppmp()   ▼     │ submit_ppmp()       │
       │◀─ recall_ppmp() ── returned ┘                     │
       ├◀─ recall_ppmp() ── submitted                      │
       └────────────── start_ppmp_update() ────────────────┘
```

| Status | Department can edit | Who acts |
|---|---|---|
| `draft` | everything not approved by the head; may add and remove lines | encoder, head |
| `submitted` | nothing | BAC Secretariat; head may recall |
| `returned` | only lines the BAC returned, which may also be deleted; no adding | encoder, head |
| `issued` | nothing | head starts an update |

Every status also blocks all department edits while the period is `closed`.
Moving a period between other statuses does not close or reopen a plan: once
opened, it follows its own status.

### What counts as an approved PPA

A line may stand only under a PPA where the AIP is `accepted` and the row's latest
City Planning decision is `approved`. The foreign keys prove the row is a real line
of the document; this rule proves it is approved. It is checked by the line insert
policy, `submit_ppmp` and `issue_ppmp`.

**If an opened AIP is reopened,** its plan freezes: line writes, submission and
issue are refused, and the plan shows why. Issued versions stand. When the AIP is
accepted again, work continues. A row added to an accepted AIP has no band until
City Planning has approved it.

### Recalling

`recall_ppmp(ppmp_id, reason)` is the head's, from `submitted` or `returned`. It
returns the plan to `draft`, keeps every review entry and is audited. It is the
route for adding a line after submission, or taking back a plan sent in error.

### Opening

`open_ppmp(aip_id)` and `open_ppmps_for_period(period_id, kind, fund_id)` are for
the planning administrator. Each requires:

- `aips.status = 'accepted'`, and
- the period at `approved` or `closed`, or `is_demo`.

Both conditions are needed because `set_period_status` is free in both directions
and does not check acceptance. Opening is idempotent, audited, and offered beside
the period status control on the Consolidated AIP once the conditions hold.

A statutory document qualifies once accepted through `accept_aip()`. Finalising a
period does not accept it, so it may open later than the annual plan.

**Known limit on supplementals.** A department cannot start a supplemental once
the period is `approved` (`aips_department_insert`), and rows can be added only at
`open` or `consolidating`. A mid-year supplemental therefore still means moving
the period back and forward again. Plans already opened are unaffected by that
move. Changing this is not part of this module.

**Known limit on statutory documents.** `review_ppa` is refused once a period
leaves `consolidating`, and `accept_aip` needs every row read. A statutory document
unread at finalisation therefore also needs the period moved back, the document
read and accepted, and the period moved forward again. That briefly lets City
Planning edit other documents, as any such move does. This is accepted and not
changed here, because the anti-goals rule out loosening the AIP's locks.

### Indicative and Final

- A plan's stage is stamped when it is submitted: `final` if an enactment is
  linked to it at that moment, otherwise `indicative`.
- An enactment linked while a plan is `draft` or `returned` therefore makes the
  next submission Final. One linked during review leaves that version Indicative;
  the BAC issues it and the head starts an update to produce the Final.
- If the budget is already enacted at opening, the plan's first version is Final.
- `submit_ppmp` is refused for a plan with no lines. An office with nothing to
  procure leaves its plan in draft, and the screens count it as "no lines".

### Numbering and updates

- `version_no` starts at 1 and is printed as the PPMP number. Sending a version
  back and resubmitting it does not change the number.
- `start_ppmp_update(ppmp_id, reason)` is for the head, on an `issued` plan. It
  increments `version_no`, returns the plan to `draft`, and is audited.
- Lines keep their approvals. To change one, the head withdraws its approval (§5);
  adding a line needs no withdrawal.
- A line added or changed in an update requires Column 12 (basis of change) before
  submission. `changed_in_version` on the line tracks this.

### Issuing

`issue_ppmp(ppmp_id)` is the BAC Secretariat's. It is refused while any line is not
BAC-approved. In one transaction it re-checks the limits, writes the
`ppmp_versions` snapshot and sets `issued`. If the limit check refuses, the BAC can
return a line it had already approved, since a later decision replaces an earlier
one, and send the plan back.

## 5. Review

`ppmp_item_reviews` is append-only, on the `ppa_reviews` model, with no UPDATE or
DELETE policy. The current status is the latest entry per (line, stage).

| Stage | Who | When |
|---|---|---|
| `department` | the head, on their own office's lines | `draft` |
| `department` | the head, on lines the BAC returned | `returned` |
| `bac` | the BAC Secretariat | `submitted` |

- Decisions are `approved`, `returned` and `withdrawn`. Returning and withdrawing
  require remarks; approving does not.
- `withdrawn` is new compared with `ppa_reviews`, where the log has no such value.
  It reads as pending.
- An approved line is frozen. `withdraw_ppmp_item_approval(item_id, reason)`, the
  head's, adds a `withdrawn` entry at both stages, so the line can be edited and
  both readers see it again. Untouched lines keep their approvals across versions,
  so an update of 3 lines in 200 needs 3 lines read.
- `submit_ppmp` requires every line to be head-approved.
- **The BAC reads the whole plan, then sends it back.** Marking a line `returned`
  leaves the plan `submitted`, so the BAC can keep reading. `return_ppmp(ppmp_id)`,
  which needs at least one returned line, moves the plan to `returned` and adds a
  department-stage `withdrawn` entry on each returned line, which unfreezes it. The
  head corrects, re-approves and resubmits; only lines without a standing BAC
  approval await reading.
- Remarks stay optional on an approval, as they are on a PPA.

`review_ppmp_item(item_id, decision, remarks)` is one entry point, as `review_ppa`
is: the stage follows from the plan's status, not from an argument.

## 6. Budget limit and the enacted budget

```
limit = latest applicable adjustment for the PPA, if the plan is on the enacted basis
        otherwise amount_mooe + amount_co
```

**Which basis a plan is on:**

| Plan status | Basis |
|---|---|
| `draft`, `returned` | enacted if an enactment is linked, since the next submission will be Final |
| `submitted`, `issued` | follows the stamped stage: `final` is enacted, `indicative` is AIP |

So linking an ordinance during review cannot refuse the Indicative version being
read. An issued Indicative plan with a linked enactment shows a prompt to start the
update that produces the Final.

**Which adjustment applies:** among adjustments for that PPA whose enactment is the
linked one or was enacted on or before it in the same period, the one with the
latest `enacted_on`, then the latest `recorded_at`. A later ordinance therefore
builds on earlier ones. An adjustment under an ordinance the plan is not linked to,
and not covered by that rule, has no effect until the plan is re-linked.

- **PS and FE are excluded.** The formula lives in one view,
  `v_ppmp_ppa_standing`, so changing it is one migration if the office decides
  otherwise.
- **While encoding,** the screen states limit, programmed and remaining per PPA. An
  overage is shown and allowed.
- **At submission and at issue,** a PPA over its limit refuses the action, and the
  error names the PPAs and amounts.
- **The approved AIP is never altered.** An enacted figure is recorded beside it,
  and the printed AIP still shows what the Council approved.

### Recording the enactment

`/ppmp/enactments`, for Budget and the planning administrator:

1. Record the ordinance in `budget_enactments`: number, date, period, remarks. A
   period may have several, since a supplemental budget has its own.
2. Record `ppa_budget_adjustments` for each PPA that differs: limit (may be 0) and
   a required reason. Append-only; the latest per PPA stands. A PPA with no entry
   keeps its AIP limit.
3. Link the enactment to documents with `link_ppmp_enactment(enactment_id,
   ppmp_ids[])`, which states that the ordinance covers them. A plan holds one link.
   Linking again to a later ordinance replaces it and is audited, at any status
   while the period is not `closed`.

**A later change can leave an issued plan over its limit.** An adjustment after
issue, or a City Planning edit after a period moves back, does not rewrite the
issued plan. `v_ppmp_ppa_standing` reports the overage, the plan shows a warning
to the office and the BAC, and the next submission must resolve it.

## 7. Data model

All in `tracks`. All money is `numeric(16,2)`.

### `ppmps`: one per AIP document

`id`, `aip_id` unique, `status`, `stage` (`indicative` | `final`, null until the
first submission), `version_no`,
`enactment_id` null, `opened_at`, `opened_by`, `submitted_at`, `submitted_by`,
`issued_at`, `issued_by`, audit timestamps. `unique (id, aip_id)` is the target
for the composite FK below.

Fiscal Year, End-User Unit, kind and fund are read through `aips`. They are not
copied.

### `ppmp_items`: one form row

| Column | Form | Notes |
|---|---|---|
| `ppmp_id`, `aip_id` | | FK `(ppmp_id, aip_id)` → `ppmps (id, aip_id)` on delete cascade |
| `ppa_id` | | see below |
| `department_id` | | FK `(aip_id, department_id)` → `aips (id, department_id)`, as on `ppas` |
| `description` | 1 | required, non-blank |
| `procurement_type` | 2 | `goods`, `goods_gss`, `infrastructure`, `consulting` |
| `by_administration` | 4–7 | boolean, default false |
| `lot_label` | 3 | optional, e.g. "Lot 1" |
| `quantity`, `unit` | 3 | `numeric(14,3)` > 0; unit required |
| `size_spec` | 3 | text |
| `mode_id` | 4 | FK `procurement_modes` |
| `pre_procurement_conference` | 5 | boolean, null when by administration |
| `procurement_start`, `procurement_end` | 6, 7 | first of month |
| `delivery_start`, `delivery_end` | 8 | first of month; `delivery_end` optional and prints as "06/2026 to 06/2028" |
| `source_of_funds` | 9 | text; defaults from the PPA's column (7) |
| `unit_cost` | | `numeric(16,2)` ≥ 0; not printed |
| `amount` | 10 | generated: `round(quantity * unit_cost, 2)` |
| `supporting_documents` | 11 | `text[]` |
| `market_scoping_attached` | 11 | boolean; prints as "Market Scoping Checklist" |
| `remarks` | 12 | text |
| `changed_in_version` | | set by trigger from `ppmps.version_no` |
| `sort_order`, `created_by`, audit timestamps | | |

**A line can only point at a real line of its own document.** Both FKs use
existing unique keys and are `ON DELETE RESTRICT`:

- `(ppa_id, ppa_row_kind)` → `ppas (id, row_kind)`, with `ppa_row_kind` constant
  `'ppa'`.
- `(ppa_id, aip_id)` → `ppas (id, aip_id)`.

A PPA with lines cannot be deleted, with a plain-language error from the action.

**Enforced by CHECK always:**

- `by_administration` → mode, conference and both procurement dates are null.
- Start ≤ end, and delivery start ≤ delivery end, where both are present.
- Dates are the first of a month.

**Enforced only by `submit_ppmp`,** so encoders can save partial work: on a
procurement line, mode, conference answer, procurement dates and
`market_scoping_attached = true` are all required; on every line, delivery start,
source of funds and a non-zero amount.

### Supporting tables

| Table | Purpose |
|---|---|
| `procurement_modes` | `name`, `active`, `sort_order`; seeded with the RA 12009 modes, and the seed list must be checked against the IRR before release |
| `ppmp_item_reviews` | §5 |
| `ppmp_item_revisions` | field-level trail, written by trigger, with `changed_role`; `item_id` deliberately not an FK; no UPDATE or DELETE policy |
| `ppmp_versions` | `(ppmp_id, version_no)` unique; `stage`, `issued_at`, `issued_by`, `snapshot jsonb` holding the printed rows and total; no UPDATE or DELETE policy for anyone |
| `budget_enactments` | §6; `period_id`, `ordinance_no`, `enacted_on`, `remarks`, `recorded_by` |
| `ppa_budget_adjustments` | §6; append-only; `enactment_id`, `ppa_id` with FK to `(id, row_kind)`, `enacted_limit`, `reason`, `recorded_by`, `recorded_at` |

### Views (`security_invoker`)

- `v_ppmp_item_status`: each line with its latest department and BAC decision.
- `v_ppmp_ppa_standing`: per plan and PPA: limit, limit source, programmed,
  remaining, over-limit flag.
- `v_ppmp_totals`: per plan: total, line count, counts by review status.
- `v_ppmp_rows`: the display and export rows, with the PPA's reference and
  description, the mode name, author name, and a generated line number.

No TypeScript adds pesos. The printed TOTAL BUDGET comes from `v_ppmp_totals`, or
from the snapshot for an issued version.

## 8. Access

### New role: `bac_secretariat`

City-wide (`department_id` is null), labelled "BAC Secretariat". Reads every plan,
reviews and issues.

**Consequence of the existing rule:** one person cannot hold a city-wide role and
office memberships at once (`user_roles_no_mixed_capacity`), so a BAC Secretariat
member cannot also encode or head an office's AIP from the same account. The office
has decided this stays: someone doing both jobs uses a separate account and email
address for each.

Adding the role means changing:

- both CHECK pairs on `user_roles` and `invites` (`role in (...)` and the
  department-matches-role constraint);
- `types/tracks.ts`, `lib/auth/permissions.ts` (`ROLE_LABELS`),
  `lib/validations/settings.ts`, `components/settings/users-panel.tsx`, `lib/nav.ts`,
  `lib/auth/session.ts`, `scripts/dev-users.sh`, `tests/permissions.test.ts`;
- `components/execution/ppa-ledger-panel.tsx` and `app/actions/settings.ts`, which
  also name department roles and should be read for anything role-list shaped.

### Who may do what

| | Encoder | Head | BAC Sec. | Budget | Plan. admin | Plan. staff, Accounting, Viewer |
|---|---|---|---|---|---|---|
| Read plans | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Add or edit lines | own lines | any in office | | | | |
| Approve, withdraw, submit, recall, start update | | ✓ | | | | |
| Review, send back, issue | | | ✓ | | | |
| Open encoding | | | | | ✓ | |
| Record enactment, adjustments, links | | | | ✓ | ✓ | |
| Manage procurement modes | | | | | ✓ | |

A super administrator follows `is_planning_admin()` for the planning administrator's
column, as elsewhere. Reads are city-wide because `ppas_read` already is; screens
scope a department account to its own office.

### Enforcement, following the existing architecture

- Workflow transitions are `SECURITY DEFINER` RPCs. `ppmps.status` is never set
  from TypeScript, and `ppmps` has no direct write policy.
- Line writes go through the RLS-bound client, judged by `can_edit_ppmp_item()` and
  `can_modify_ppmp_structure()`. These mirror `can_edit_ppa` and
  `can_modify_aip_structure`, including the same authorship rule and office check
  through `current_department_id()`. `insert_ppmp_item` is `SECURITY INVOKER`, like
  `insert_ppa_row`.
- `lib/auth/permissions.ts` mirrors them for the UI only.
- `staleOfficeMessage()` wraps the PPMP actions, as it does the PPA ones.

### Demo year

- **Read policies on `ppmps` and on enactments carry the demo predicate.** There
  is no `FOR ALL` policy on them to leak it, which is the bug `75a`–`75e` exist to
  catch. The test suite asserts it directly.
- `rebuild_demo_data()` opens plans on the accepted demo documents and seeds them
  so the walk-through shows the workflow: one issued Final, one issued Indicative,
  one returned, one draft, plus an enactment with one adjustment.
- `/ppmp` follows `/aip`: opens on the current programme, reaches the demo through
  the picker, and shows the `DEMO` badge.

### Both reset functions must change

`delete_programme_data` and `rebuild_demo_data` delete in a fixed order, and the
new RESTRICT keys would otherwise break both. The order becomes:

1. `ppmp_versions`, `ppmp_item_reviews`, `ppmp_items`, `ppmps`
2. `ppa_budget_adjustments`, `budget_enactments`
3. the existing money tables, and onward

`ppmp_item_revisions` is never deleted, like `ppa_revisions`. `procurement_modes`
is reference data and stays. `rebuild_demo_data` must filter every delete on
`is_demo`; `11_demo.sql` gains the assertion that a reset moves no real PPMP row.

## 9. The printed form

`lib/ppmp/workbook.ts` is a new exporter using ExcelJS. `lib/aip/workbook.ts` is not
touched. Landscape, one worksheet per plan.

- **Heading:** agency letterhead text (City of Bayugan), "PROJECT PROCUREMENT
  MANAGEMENT PLAN (PPMP) NO. n", Indicative and Final boxes with the stage ticked,
  Fiscal Year, End-User or Implementing Unit.
- **Header:** the two tiers as printed, PROCUREMENT PROJECT DETAILS, PROJECTED
  TIMELINE (MM/YYYY), FUNDING DETAILS, then the 12 column captions and "Column 1"
  to "Column 12".
- **Rows:** one per line. Column 3 prints the lot label, then
  "Quantity: 14,000 pcs", then "Size: ...".
- **TOTAL BUDGET** from the view or snapshot. No formulas, matching the AIP exporter.
- **Signature blocks:** Prepared by and Submitted by, with Position/Designation and
  Date left blank for signing. TRACKS has no positions and the form is wet-signed.

**Departures from the form, for the BAC Secretariat to confirm:**

1. A **caption row per PPA**, with reference code and description, above its lines.
   It takes no column number. Without it nothing on the page ties a line to its
   PPA, and the guide already asks Column 1 to state the program supported.
2. **Line items instead of one row per lot.** The office chose line items, while
   the guide speaks of each lot as a row. A lot with two items prints as two rows
   with the same lot label, each with its own budget.

An issued version exports from its snapshot, so reprinting No. 1 gives the original
even after No. 2 exists. A plan not yet issued prints with a "DRAFT" note outside
the form's table.

`tests/ppmp-template.test.ts` asserts the captions, merges and column count against
a fixture taken from page 1 of the PDF, as `aip-template.test.ts` does.

## 10. Screens

- **`/ppmp`** (nav: a new "Procurement" section with PPMP; roles as in §8): period
  picker and one table per document. A department sees its own; others see all
  offices. Before opening it explains that encoding opens when the AIP is approved.
- **`/ppmp/[id]`:** the workspace. Banded by PPA, each band stating limit, programmed
  and remaining, then its lines, and a per-row menu of add above, add below, edit,
  delete, review, history. A new line copies mode, dates, source of funds and
  supporting documents from the line before it, because several lines under one
  project would otherwise repeat them all. The header holds status, stage, number,
  and the submit, issue and update actions, plus version history with an export for
  each. Every approved PPA of the document appears, so one with no lines can be
  started from its band.
- **`/ppmp/consolidated`:** `?period=`, `?kind=` and `?fund=`, read-only, banded by
  office with subtotals from the views. It is the BAC's queue, filtering to plans
  awaiting review. It is labelled as a list of plans, not an APP.
- **`/ppmp/enactments`:** §6.
- **Consolidated AIP:** gains the Open PPMP encoding control. No other AIP screen
  changes.
- **Settings:** a Procurement modes tab.

## 11. Delivery

Each phase is usable and tested before the next.

1. **Foundation:** `bac_secretariat`, `procurement_modes`, core tables and views,
   open and line RLS, both reset functions, `/ppmp` and encoding with limits on
   screen, history.
2. **Sign-off:** reviews, submit, return, issue, versions, snapshot, updates.
3. **Enacted budget:** enactments, adjustments, links, stage switching to Final.
4. **Outputs:** exporter and template test, consolidated view, demo seed.

**Migrations** from `0022`, in `tracks` only, applied by hand per `DEPLOY.md`, with
`npm run deploy:bundle` to verify. No trigger on `auth.users`, nothing in `public`,
no `supabase db push`.

**Tests**

- `supabase/tests/14_ppmp.sql`: the lock table, every role in §8, opening
  conditions, headings and other documents' PPAs refused by the FKs, limit refusals
  at submit and issue, snapshot immutability, enactment switching a limit, an issued
  plan reported over its limit, both reset functions, the demo predicate.
- Vitest: permissions mirror, exporter and template, the view-to-grid model.
- Playwright: encoder to head to BAC to issued, then enactment to Final, as the
  smallest real path.
- `CLAUDE.md` gains a PPMP section and updated test counts.

## 12. Risks

| Risk | Handling |
|---|---|
| The BAC Secretariat also encodes for an office | Decided by the office: the mixed-capacity rule stays, and anyone doing both jobs uses a separate account and email address for each |
| The limit formula is wrong for some PPAs | One view; reported clearly on refusal, with the amounts |
| Many lines per project are tedious | Copying from the line before; no bulk upload in the first release |
| An AIP is reopened after a plan is opened | The plan freezes until the AIP is accepted again; RESTRICT protects the PPA's existence and the limit check catches a reduced amount |
| The GPPB revises the form | Exporter and fixture are one file each; snapshots keep their data |

## 13. Left to the builder

- Function and index names not stated here; the exact form of the view columns.
- Component structure, reusing the AIP grid's patterns where they fit.
- How the exact-month inputs are presented, as long as first-of-month is stored.
- The precise wording of errors, in the style of the existing ones.
