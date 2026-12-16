# TRACKS — LGU Annual Investment Program

Annual Investment Program tracking for the City of Bayugan: departments encode
PPAs, the City Planning Office reviews and consolidates, the paper goes to
LDC / Mayor / City Council, Budget allots and obligates, Accounting disburses,
and the whole thing prints back out as the official AIP form.

Once the AIP is approved, each office plans its procurement under its approved
PPAs, and that prints as the GPPB PPMP form: see "The PPMP" below.

The reference document is `CY 2027 Annual Investment Program_Consolidated v3.xlsx`
— 9 worksheets, 1,268 PPA rows. The exporter must reproduce its sector sheets and
SUMMARY exactly.

## Hard rules — read before touching anything

### The Supabase project is SHARED
Other apps (pta-collections, construction-saas, sms-demo) live in the same
Postgres. `auth.users`, `storage.objects`, the `public` schema and the Google
OAuth config are shared infrastructure. Treat everything outside `tracks` as
third-party.

- **Never run `supabase db push`, `db reset`, or `db diff` against the remote.**
  They operate on the whole database and will propose dropping the other apps'
  objects. Production migrations are applied by hand, in order, via the SQL
  Editor — see `DEPLOY.md`, and `npm run deploy:bundle` for a verified bundle.
- **Never add a trigger to `auth.users`.** A raising trigger there breaks signup
  for every app on the project. Provisioning is lazy, via `tracks.claim_invite()`.
- **Never create anything in `public`.** Schema `tracks` only.
- `tracks` must be listed in Settings → API → Exposed schemas, or PostgREST
  returns 404 for every table.

### Architecture invariants
- Reads go through the RLS-bound user client. Workflow transitions (submit,
  return, resolve, accept, reopen, period status) go through `SECURITY DEFINER`
  RPCs in `tracks`. Never flip `aips.status` from TypeScript.
- Every total comes from a view (`v_aip_totals`, `v_aip_sector_totals`,
  `v_department_sector_totals`, `v_sector_totals`,
  `v_period_totals`, `v_ppa_financials`). Nothing in TypeScript re-adds a column
  of pesos — the printed workbook and the on-screen grid cannot be allowed to
  disagree.
- **A read policy wraps every access helper in a subquery**:
  `using ((select tracks.is_provisioned()))`, never the bare call. STABLE does not
  make Postgres cache it, so a bare one runs once per row (`0034`; the deck took
  1.5s). `16_policy_cost.sql` fails on a bare one. The cost of the rule: a policy
  must not read its own table, even through a view, or Postgres refuses it as
  infinite recursion, which is why `ppas_delete` reads `ppa_reviews`.
- All money is `numeric(16,2)`. Never float. Amounts are stored in **pesos**; the
  source workbook's "(In Thousand Pesos)" caption is wrong and the exporter
  prints the corrected one.
- `ppas.amount_total` is a generated column. `item_no` is **not stored** — it is
  `row_number()` in `v_ppa_rows` over `row_kind = 'ppa'` only, so column (2)
  renumbers itself, sector by sector in printed order, and a heading takes no number and consumes none: the sequence
  reads 37, heading, heading, 38.
- **Nothing may point at a heading.** `ppa_returns`, `allotments`, `obligations`,
  `disbursements`, `ppa_progress` and `continues_ppa_id` reference
  `(id, row_kind)`, so Budget cannot allot against "Support to Tech4ed". A
  `ppas_header_is_caption_only` CHECK keeps a heading free of dates, office and
  money — one holding ₱5m would land in a subtotal while printing as a caption.
- `ppa_revisions` is written by trigger, so a City Planning overwrite of a
  department's figure can never happen off the record. `audit_logs` and
  `ppa_revisions` have no UPDATE or DELETE policy: those operations are denied to
  everyone, planning admin included.

### Review, in two stages
Every PPA row is read twice, by two different people, and the reading is an
append-only log (`ppa_reviews`) rather than a status column — a decision is a
fact about a moment. The current status is the latest entry per (row, stage);
`ppa_reviews` has no UPDATE and no DELETE policy, so an officer who changes
their mind records a second decision rather than editing the first.

| Stage | Who | When |
|---|---|---|
| `department` | the department head, on their own office's rows | while the AIP is `draft` |
| `planning` | the City Planning Sector Officer (`planning_staff`) | once it is `submitted` |

Both may approve or return, and both may attach remarks — an approval carrying
"checked against the PPMP" is the thing a head can point at a year later.
Returning requires a reason; approving does not.

- **An approved row is frozen.** The department cannot edit or delete it. To
  change it the approval is withdrawn first, which is a second entry in the log.
- **The head and City Planning may each approve or return several rows at once**
  (checkboxes on the grid, wherever `canReviewPpa` says yes).
  `reviewPpas` calls `review_ppa` once per row, so every gate and log entry is the
  ordinary one; a refused row does not undo the others. Waiting and approved rows can be
  ticked (`canReviewTogether`), only waiting ones are approved (`canApproveTogether`), and
  a ticked row a filter hides is left alone. A bulk return records one reason on each row.
  City Planning's `returned` stands until they decide again, so a row corrected and sent
  back in is tickable although it reads "For revision".
- **The head cannot submit until every row is approved.** They sign for the
  lines, not the folder.
- **Submitting opens a fresh reading.** The head's approval is not City
  Planning's, so `review_status` returns to `pending` at the planning stage.
- **City Planning hands a submission back with `reopen_aip`**, from the
  **Return AIP to office** button on the AIP screen ("reopen" in the code and here).
  It needs a reason, which goes to the audit log and is shown on the draft to that
  office and to City Planning (`getLastReturnToOffice`), and it returns the AIP to `draft` without erasing a single review — so the head
  resubmits without re-reading what they already passed, and City Planning
  reads it afresh afterwards. It is the only way out of an AIP that was
  accepted before its rows were read.
- **View timeline** on the AIP screen (`canViewTimeline`: the office's head and City
  Planning) is put together from `audit_logs` and `ppa_reviews` by `lib/aip/timeline.ts`;
  nothing is written for it. `finalize_aip_period()` logs the year and not each AIP, and
  scripts log neither, so both are read back from the year's log and the `aips` stamps.
  Decisions follow `ppas_read`, so City Planning reads none of a draft's.
- **Accepting is City Planning's signature on the lines**, as submitting is the
  head's: `accept_aip()` refuses while any row is unread or standing as
  returned (`0015`). It has to, because acceptance freezes the rows and
  `review_ppa()` records nothing further on them — an AIP accepted unread could
  never be finalised and could only be rescued by reopening it, which sends an
  office that did nothing wrong back to a draft.
- **`finalize_aip_period()` is the administrator's one signature.** It accepts
  every submitted department AIP and moves the period to `for_ldc` in one
  transaction, and it refuses while any row is pending or returned, or any
  department has not submitted. After it, nobody edits — City Planning included,
  because `can_edit_ppa` allows only `open` and `consolidating` periods.

`planning_staff` is labelled "City Planning Sector Officer" in the UI. The role
key is unchanged; only `ROLE_LABELS` moved.

## Statutory funds

The 20% CDF, 5% CDRRMF, 5% GAD and 1% LCPC are **separate documents with their
own PPA rows**, filed beside the annual programme and never folded into it.

A fund is **reference data** (`tracks.statutory_funds`, Settings → Statutory
funds), carrying its code, its printed worksheet name and its `percentage`. Four
boolean columns on `departments` would have meant a migration for the fifth
mandated fund; a table means an admin screen. Each fund names the departments
that may file it (`statutory_fund_departments`, many per fund).

A department's filing is an **ordinary `aips` row carrying `fund_id`** — not a
second PPA table. `ppa_reviews`, `ppa_returns`, `ppa_revisions`, `allotments`,
`obligations`, `disbursements` and `ppa_progress` all point at `ppas`; a parallel
table would need every one of them again and would drift from them by the second
release. So the two-stage review, the submission lock, authorship and the
execution ledger all apply unchanged.

- **`kind` still means "annual or supplemental". `fund_id` says which
  programme.** A mid-year addition to the CDF is `kind='supplemental',
  fund_id=<CDF>` and needs no new concept. One annual per
  (period, department, fund).
- **The uniqueness indexes fold the null.** `aips_one_annual_idx` is on
  `coalesce(fund_id, '000…0'::uuid)` — NULLs do not collide in a unique index,
  so a bare nullable column would have quietly stopped constraining anything and
  let a department open two annual AIPs.
- **Eligibility is an RLS insert policy**, not a check in the form: `createAip`
  writes through the RLS-bound client. Un-listing a department stops it
  *starting* a new document and never touches one already filed — a settings
  edit that deleted an office's encoded rows would be one nobody could safely
  make.
- **A statutory document does not gate `finalize_aip_period()`.** The programme
  the LDC votes on is the annual AIP; a fund is a mandated attachment beside it,
  and a half-encoded 1% LCPC must not hold the whole city. The finalise panel
  says how many are outstanding without blocking on them, and finalising does
  not accept them.
- **Nothing links a statutory row to an annual one.** A project encoded in both
  places is two independent rows and the database does not know they are the
  same road. That is the accepted consequence of filing them as separate
  documents with their own rows.
- **The ceiling is stated, never enforced.** `statutory_fund_periods.base_amount`
  is the year's base, entered by the planning administrator on the consolidated
  fund view — the fund and its percentage are durable facts, the base is a fact
  about CY2027. `v_statutory_fund_totals` reports base, ceiling, programmed and
  remaining. A base not yet stated reports a **null** ceiling, not zero, and the
  screen shows a dash. An overage is reported: a department encoding in
  September cannot be blocked by what another office entered in August.
- **Statutory money is not in the AIP's GRAND TOTAL.** `v_sector_totals` and
  `v_period_totals` group by `fund_id`, so the annual consolidated view must
  filter `fund_id is null` — filtering on `kind` alone would fold the 20% CDF in,
  because a statutory document is `kind = 'annual'` too. The combined statutory
  figure is stated once, beside the programme, as a figure.
- **A fund exports as one worksheet** named from `sheet_name`, with the sector
  bands intact and **no SUMMARY** — SUMMARY is the AIP form's sector roll-up and
  a fund roll-up is not that form. `?fund=<id>` on the consolidated view and its
  export route.
- **Column (7) defaults to the fund's name** on a row added to a statutory
  document, and stays free text — otherwise the same column prints "20% CDF",
  "20%CDF" and "CDF". A row funded "20% CDF / LGU counterpart" still prints
  correctly.

## A draft is private

`0035`, `0040`. While an AIP is a `draft`, `ppas_read` gives an encoder the rows
they wrote and the rows with no author on record, the department head the rows
submitted to them, and **everybody else nothing**: other encoders, other offices, City
Planning, Budget, Accounting, the BAC. Submitted, returned and accepted
documents are read by everyone provisioned, as before. The test is the AIP's
*current* status, so a reopened AIP is private again until it is resubmitted.

- **The office is the one the request acts as** (0020): an author working as
  another office does not read their own draft rows.
- **Totals follow the rows.** The views are `security_invoker`, so an encoder's
  draft total and item numbers are over their own rows, and the Consolidated AIP,
  the dashboard and the deck leave every unsubmitted draft out. The document row
  in `aips` is still readable to everyone, which is how the finalise panel counts
  who has not submitted.
- **The workflow is untouched.** The RPCs are security definer and see every row:
  `submit_aip` still counts the rows the encoder cannot see, `insert_ppa_row`
  still shifts them. `can_edit_ppa` still allows City Planning at `draft`; RLS
  simply gives it no row to edit, and the screen offers no Add on a draft it
  cannot read (`draftReading()` in `lib/auth/permissions.ts`, which also says on
  screen why rows are missing). `ppa_reviews` and `ppa_revisions` are not
  filtered.
- The per-viewer facts come from `hidden_draft_aip_ids()`, wrapped in a subquery
  like every other helper. `17_private_drafts.sql` covers it.

## An encoder submits to the head

`0040`. A row starts as its encoder's private draft. **Submit to Department Head**
sends everything they hold in that document, corrections included, and only then
can the head read, edit, approve or return it.

| Row, in a `draft` AIP | Encoder | Head |
|---|---|---|
| private (`submitted_to_head_at` is null) | edits, deletes | is told whose and how many, never what |
| submitted | reads; may take it back | edits, approves, returns |
| returned | corrects, submits again | reads, edits |
| approved | reads | reads; withdraws by returning it |

- **The set is not a thing of its own.** It is an encoder's rows of one document,
  and the state is one timestamp on `ppas`. A parent between the AIP and its rows
  would have to be carried through every view, total and export.
- **`holds_row()` beside `owns_row()`**: whose hands a draft row is in, and whose row
  it is. Both are asked by `can_edit_ppa`, `can_edit_row` and `ppas_delete`;
  `holdsRow()` mirrors it. Past `draft` it is always true, so a row City Planning
  returned opens to its encoder exactly as before.
- **Submitting again answers a return.** `v_ppa_review_status` reads a `returned`
  older than `submitted_to_head_at` as `pending`, and keeps the remark. An approval is
  never undone this way.
- **Only an encoder's row starts private.** The head's own, City Planning's and a
  script's are stamped on insert, and everything that predates `0040` was.
- **The stamp moves by RPC only** (`submit_ppas_to_head`, `take_back_ppas`), and the
  row's trail says so. Taking everything back leaves out rows with no author; those
  come back one at a time, or one encoder would empty the head's screen of them.
- **`submit_aip` refuses while any row is private**, and locks the AIP against an
  insert already under way. Rows left by somebody who no longer encodes for the
  office are brought in by the head, or one departure would block the office for good.

## An encoder owns what they wrote
A department can have several encoders, and one person can hold several
departments (see "One person, several offices"). Each may edit and delete only
the rows they authored; the **head may edit and delete any row in their own office**, because
they sign for the whole submission. City Planning is unchanged.

Inserting is not editing: an encoder may still add a row above or below anyone
else's. Only Edit and Delete turn on authorship — and, in a draft, reading (see
"A draft is private").

`ppas.created_by` is null on everything seeded or folded in by `0012`, so a row
with **no author on record is open to any encoder of its department** — enforcing
strictly would have frozen every pre-existing row out of reach on the day
`0014` was applied. `v_ppa_rows.author_name` drives the "Encoded by" column,
which like the review column is on screen only and never printed.

## One person, several offices

A person may hold roles in more than one department — an encoder in the CMO and
the head of the CHO — and works as **one office at a time**, chosen from the
switcher at the top of the sidebar. The switcher only appears for someone with
more than one office. `0020` did this without touching a single policy.

- **A request acts as ONE membership.** `current_role_name()` and
  `current_department_id()` still return one value each, so the submission
  lock, the head's review, authorship and statutory eligibility all mean what
  they meant before. Nothing unions a person's offices: working as the CHO,
  the CMO's rows are locked to them exactly as they are to anybody else in the
  CHO, and the role they hold in the CMO does not follow them there.
- **The choice is a cookie, forwarded as the `x-tracks-department` header** by
  the server Supabase client (`lib/supabase/server.ts`), and read in SQL from
  `request.headers` by `tracks.current_membership_id()`. The header is a
  *request*, not a grant: it is honoured only for an active office the person
  holds an active membership in, and anything else — a forged header, an
  office since deactivated, garbage — falls back to the person's **oldest**
  membership. That fallback is also what psql, the SQL Editor, the browser
  client and the storage API get. The cookie is not httpOnly because it is not
  a secret.
- **`getSessionContext()` asks the database which membership is current**
  (`rpc('current_membership_id')`) rather than working it out again in
  TypeScript, so the office the page says you are working as is the office
  every policy on the page is judging you as.
- **The choice is per browser, not per tab.** A tab left on the CMO after
  switching to the CHO in another is refused by RLS when it saves.
  `staleOfficeMessage()` turns that refusal into "Switch back to CMO" on the
  PPA, review, submit and create-AIP actions. It runs only after a write has
  already failed.
- **Switching from a document goes to its section list** (`/aip/<id>` →
  `/aip`), because the document belongs to the office being left.
- **Office memberships or one city-wide role, never both.** A trigger refuses
  the mix. City Planning already edits every office, and a Budget officer who
  was also an encoder would be two capacities one request could not tell
  apart. The partial unique indexes allow one city-wide role per person and one
  role per person per office. NULLs do not collide, so a composite
  `(profile_id, department_id)` index alone would have let someone hold budget
  AND accounting.
- **An invitation is claimed only on a FIRST sign-in**, so an office for an
  existing person is added from Settings → Access ("Add office", or inviting
  their address, which adds the office directly). `claim_invite()` still
  *sets* capacity: a city-wide invitation deactivates office memberships and an
  office invitation deactivates a city-wide role. Deactivated, not deleted.

## A super administrator testing as a role

`0038`. A super administrator passes every check, so no lock could be tested from
that account. Two lists in the header, role and department, let one work as any
role in any office.

- **The choice is a session cookie, forwarded as `x-tracks-act-as`** and read by
  `tracks.acting_as()`, honoured only for a profile holding `super_admin`
  (`holds_super_admin()`); forged by anyone else it is nothing.
- **While acting they are that role and nothing more.** `is_super_admin()` answers
  false, and `current_role_name()` and `current_department_id()` answer the test's,
  so every policy and RPC refuses what it would refuse that role. A new check must
  go through those functions, never read `profiles.global_role` or `user_roles`.
- In TypeScript `session.isSuperAdmin` is likewise false while acting. `canActAs` is
  the standing fact and opens the switcher only.
- **It is not a sandbox.** Writes are real and the trail names the person, with the
  role acted in as `changed_role`. The banner on every page says so.
- Settings → Access offers no Deactivate on a super administrator's row, and
  `setUserStatus` refuses it.

## Access administration, and emptying the programme

- **`bac_secretariat` ("BAC Secretariat") is a city-wide role**, like Budget and
  Accounting: it carries no department, reads every plan, reviews and issues, and
  the mixed-capacity trigger holds for it. Somebody who also encodes or heads an
  office's AIP uses a separate account and address for each, which the office
  decided rather than loosening that rule.
- **Settings → Access edits a row, not a person.** Edit changes the role and
  office one `user_roles` row grants, so someone with two offices keeps the
  other untouched; the mixed-capacity trigger still refuses a city-wide role
  beside an active office. An administrator gets no Edit on their own rows —
  demoting yourself mid-request locks you out of the page you are on.
- **An invitation may be revoked (kept on record) or deleted (removed).**
- **An invitation to somebody already signed in is `superseded`.**
  `claim_invite()` returns at step 1 for a bound profile, so such an
  invitation could never be claimed and sat "pending" in Settings forever.
  `0021` retired the stranded ones and `claim_invite()` now supersedes any
  pending invitation for a bound address on every sign-in.
- **The application cannot delete the programme** (`0042` dropped
  `delete_programme_data` and Settings → Data, at the office's request). Do not bring
  it back. Entries are removed by a script run by hand in the SQL Editor:
  `supabase/deploy/remove-test-data.sql` takes out what is marked TEST, as often as
  needed, and nothing else. Neither it nor the older scripts touch `audit_logs`
  or `ppa_revisions`.

## The bell

`0043`. **A notification is a reading of the logs, never a copy.** `my_notifications()`
works out from `audit_logs`, `ppa_reviews` and `ppa_revisions` what concerns the role and
office the request acts as; its header lists who is told what. Nothing is fanned out when
something happens, so it follows a change of role and cannot fail a submission.

- It is `security invoker`, so a draft's rows stay private, and the reader's own actions
  are left out. A new kind of event needs a branch there and words in
  `lib/notifications/model.ts`, which drops a kind it does not know.
- `notification_reads` holds one mark per person **per role and office**. Opening the bell
  moves it to the newest entry shown; what is seen and unseen is grouped apart.
- It is polled from `/api/notifications`, a route and not a server action, because actions
  run one at a time and a save would wait behind the poll.

## City Planning edits, and the trail says so

City Planning has always been able to correct any office's row — `can_edit_ppa`
returns true for `is_planning()` at every AIP status, up to and including
`accepted`, while the period is `open` or `consolidating`. What changed in
`0018` is where that is offered and whether anyone can see what was done.

- **The Consolidated AIP is editable.** It was flatly read-only, on the
  reasoning that an overwrite made there — two thousand rows on screen, no
  submission context — gets noticed a month later. The office consolidates from
  that screen, and correcting a line meant leaving it. The lock is asked **per
  row**, not per screen: each row carries its own AIP's status and its own
  office, so `contextForRow(viewer, row)` hands `canEditPpa` the same three
  facts a submission screen hands it. Budget, Accounting and a viewer get no
  Edit, because the same function says no.
- **Adding and deleting stay on the submission screen.** A row's existence is
  the office's submission; its figures are what City Planning consolidates.
- **The period lock is untouched.** Once the programme has gone to the LDC
  nobody edits, City Planning included.
- **Every change is on the record, and the record is readable.**
  `ppa_revisions` is written by TRIGGER on every insert, update and delete of
  `ppas`, so a change made through a route nobody remembered to instrument is
  in it too. `0018` adds `changed_role` — the capacity the change was made in,
  stamped at the moment of the write rather than joined from `user_roles`
  later, because a role can be reassigned and a trail that re-read it would
  rewrite its own history. Null on anything recorded before `0018`, and the
  panel says so rather than guessing.
- **History is in every row's menu, on both grids, for everyone provisioned.**
  `ppa_revisions_read` is `is_provisioned()`, so the office whose figure was
  overwritten reads who overwrote it, from what, to what. An audit trail only
  the overwriter can see is not one. The trail has no UPDATE and no DELETE
  policy for anybody, planning administrator included, and `ppa_revisions.ppa_id`
  is deliberately **not** a foreign key — the point of the trail is the row that
  is no longer there.
- **`lib/aip/history.ts` turns a revision into a sentence** and is where
  `amount_mooe` becomes "MOOE (9)". A revision whose only changed column is
  `sort_order` reads "Moved in the document": inserting above a row shifts every
  row beneath it, and reporting fourteen of those as "changed" would bury the
  one edit that mattered. Like the review and "Encoded by" columns, the trail is
  on screen only and is never printed.

## The sector is the PPA's

`0037`. `ppas.sector_id` is required on a PPA and null on a heading
(`ppas_sector_by_kind`), and `departments.sector_id` is gone. The encoder chooses
it on the form, by what the PPA is for. Nothing is prefilled: an office has no
sector to default to, and a guess would print. It is not derived from `ref_code`
either, which is free text and doubtful in places.

- **An office prints on every sector sheet its PPAs are in**, with its own band and
  subtotal on each, and SUMMARY lists it under each. That subtotal is
  `v_department_sector_totals` for a period and `v_aip_sector_totals` for one
  document. A department's own export has a sheet per sector.
- **A heading has no sector, so it goes where its rows go.** `inWorksheetOrder()`
  (`lib/aip/document-order.ts`) is the one place that orders rows, for the grid and
  the workbook alike: it prints a heading over each sector that has rows beneath
  it, so one heading may be on the list twice. A grid key therefore carries the
  sector, and a count on screen counts PPAs, not rows.
- **Submissions filters by sector and by department** (`?sector=`, `?department=`).
  A document is not in a sector, so a sector filter keeps the documents with at
  least one such PPA and states that sector's count and money for them, which the
  page says. Department is offered to city-wide roles only. Open carries the sector
  into the document, whose grid (like the Consolidated AIP's) has a sector filter
  of its own.
- **Budget bands by office alone; Monitoring by sector and then office**
  (`groupBySector`), because that report is read beside the printed AIP.
- **The backfill kept every office's old sector**, so no printed figure moved on
  the day. Reclassifying is an ordinary edit, under the ordinary locks, and is in
  the row's history under the sector's name. It is also the only way a PPA filed
  under the wrong sector is ever put right, so it needs somebody to do it.

## PPA category and the Project Profile

Asked for by the City Planning Office: every PPA is **Personal Services, MOOE or
a Development PPA**, and a Development PPA carries a **Project Profile** (their
one-slide form), which replaces the WFP or PPMP an office would otherwise
attach. `0033`.

- **The category is not the expense classes.** A Development PPA can carry MOOE
  and CO alike; `ppas.category` says what kind of PPA it is, columns (8)–(11)
  say how its money splits. It is **screen-only**, like the review column: the
  AIP form has no column for it and `lib/aip/workbook.ts` is untouched. The
  grid filters by it; the filter marks subtotals "(filtered rows only)".
- **Required by the form, not by the database.** 1,268 rows predate it, and
  refusing to approve them would have stopped every office the day `0033` was
  applied. Zod requires a category on every PPA row it saves, so a legacy row
  gets one the first time anybody edits it; the grid says "not set" until then.
  A heading has neither a category nor a profile (`ppas_header_has_no_profile`).
- **The profile's text is columns on `ppas`**, so it inherits the row's lock
  (`can_edit_ppa`), the approval freeze and authorship, and every change goes
  to `ppa_revisions` through the row's own trigger. The Project Title is column
  (2), not stored twice; the City comes from `lgu_settings`, so only Purok and
  Barangay are stored. **The component table is its own table**
  (`ppa_profile_components`), because it is money and money is
  `numeric(16,2)`, never jsonb. Its policies are `can_edit_ppa(ppa_id)`, and its
  trigger writes each change to the PPA's trail as `profile_components`.
- **Year 1 is the AIP's year.** The CY2027 profile reads 2027 / 2028 / 2029;
  the years are the period's and are never stored on a component.
- **"Complete" is defined once**, in `tracks.ppa_profile_gaps()`, returning the
  form's own field names. It arrives on every row as `v_ppa_rows.profile_gaps`;
  `lib/aip/profile.ts` only reads it. Purok is optional, and so is a priced
  second component: one component with money in it is enough.
- **The gate is two triggers, not a rewrite of the workflow.**
  `ppa_reviews_require_profile` refuses an *approval* of an incomplete
  Development PPA at either stage, so every route to "approved" passes it and
  `review_ppa` was not touched. Returning one needs no profile. `aips_require_profiles`
  refuses the move to `submitted` or `accepted`, naming the item numbers,
  which catches a profile City Planning emptied after it was approved —
  through `submit_aip`, `accept_aip` and `finalize_aip_period` alike.
- **A profile may be SAVED half done**, through `tracks.save_ppa_profile`
  (SECURITY INVOKER, one transaction). An office fills it over several
  sittings; completeness gates approval, not saving. A component sent back
  with its id is updated in place, so the trail records an edit and not a
  delete and an insert.
- **The first-year figure is stated beside the AIP amount, never held to it**,
  like a statutory ceiling.
- **It prints from `/aip/<id>/profiles`** (one landscape page per Development
  PPA, `?ppa=` for one), in the `(present)` group so the printer gets the form
  and no shell. Every figure on it is the database's: a component's total is
  generated and the Total row is `v_ppa_profile_totals`. An incomplete profile
  prints with an INCOMPLETE note.
- **Not done yet:** the profile's Barangay is a recorded location, which is
  what the deck's derived barangay slide says it lacks, but
  `barangay_mentions()` has not been switched to read it.

## The submission lock
The rule the whole department workflow turns on, and the one most likely to be
broken by a later change:

| AIP status | Department can edit |
|---|---|
| `draft` | everything, and may add/remove rows |
| `submitted` | nothing |
| `returned` | **only the items with an open return** — 3 returned of 200 does not reopen the other 197. No rows may be added |
| any status | never a row the reviewer has approved — that one is frozen until the approval is withdrawn |
| `accepted` | nothing |

City Planning may edit at any time until the period is `closed`. Enforced by
`tracks.can_edit_ppa()` (per item) and `tracks.can_modify_aip_structure()`
(insert/delete), not by application code. Covered by `04_workflow.sql`.

## Decisions taken from the workbook, not guessed

- **A PPA belongs to a sector; a department does not** (`0037`). The source
  workbook prints each office on one sheet, and the model used to follow it, but
  the workbook's own reference codes put 8 of its 28 offices in several sectors.
  See "The sector is the PPA's".
- **Column C is a caption row, not a tree.** The source workbook nests headings
  1–3 deep conceptually, but `writeGroupRow` only ever printed a name: no indent,
  no weight change, nothing. The nesting was never visible in the artefact the
  tree existed to produce, so `0012` folded it away. A heading is now a `ppas`
  row with `row_kind = 'header'` carrying only a description, and the whole
  document is one `sort_order` line — which is the only model in which "insert a
  row below this one" means the same thing everywhere. Flattening was one-way.
- **The statutory funds are modelled** (20% CDF, 5% CDRRMF, 5% GAD, 1% LCPC) —
  see "Statutory funds" below. This reverses an earlier decision that they were
  out of scope: the office files them every year and was keeping them in a
  spreadsheet beside the one this application prints. **INFRASTRUCTURE CONSO is
  still out of scope**, and so are the mandated GAD Plan and Budget and LDRRMFIP
  forms — a fund exports as the AIP grid, and must not be called by those names.
- **Climate-change columns (13)(14)(15) exist but are never populated** in the
  source. They are nullable and print blank.
- `ref_code` is free text and is **not** derived from the item number, so the two
  can drift. That is accepted behaviour, not a bug.
- **A supplemental AIP only ever ADDS PPAs.** It never amends an existing row's
  amount, so there is no realignment link to model and no before/after to print.
  `ppas.continues_ppa_id` is for something else entirely — the same project
  carried across two AIP *years*.
- **The monitoring report is not a separate mandated form.** It is the AIP layout
  with the execution columns appended.

## The exporter

`lib/aip/workbook.ts` reproduces the official form: the 3-row merged title block,
the two-tier header with its `(1)`–`(15)` numbering, the sector and department
band rows, the group rows in column C, the subtotal rows merged across A:H, the
template column widths and the accounting number format. `tests/aip-template.test.ts`
asserts all of that against `tests/fixtures/template-geometry.json`, which was
extracted from the real workbook — change a width or drop a merge and it fails.

Two deliberate departures from the source, both confirmed with the office:

- the AMOUNT caption reads **"(In Pesos)"**. The source says "(In Thousand Pesos)"
  while holding pesos; the caption is the thing that is wrong.
- **no cell contains a formula.** Every figure is the number the database
  computed. The source SUMMARY sheet has already decayed into `#REF!` in four
  places, including its own GRAND TOTAL.

`lib/aip/assemble.ts` folds the view rows into the nested shape and **never adds
up a column of pesos** — totals come from `v_aip_totals`, `v_sector_totals` and
`v_period_totals`. A total missing from the input is reported as zero rather than
derived, because a wrong number is worse than an obvious one.

## The presentation deck

`/planning/reports` is what the City Planning Office presents from: twelve
reports on the Annual Investment Program, laid out 16:9 for a projector, for the
Mayor, the LDC and the City Council. It reads and never writes.

- **One RPC, one snapshot.** `tracks.presentation_deck()` returns every slide's
  figures as a single `jsonb` document. Not nine endpoints: every slide is then
  aggregated from the same read, so the Executive Summary's grand total and the
  Sector slide's bars cannot drift apart between two round trips while somebody
  is standing in front of a screen. It is `SECURITY INVOKER` over
  `security_invoker` views, so it bypasses nothing.
- **Nothing in TypeScript adds up a peso.** Where a slide states a share, a rate
  or a variance, that number was computed in SQL beside the totals it came from.
  `09_presentation.sql` asserts the deck's grand total against `v_period_totals`,
  its sector figures against `v_sector_totals` and its office figures against
  `v_aip_totals` — the guarantee is the test, not a convention.
- **A drill-down recomputes and says so.** Filtering by sector, office, funding
  source, barangay or status re-aggregates over the visible rows in SQL and sets
  `filtered`, which every slide captions — the rule the grid already follows for
  a subtotal marked "(filtered rows only)".
- **The document is the same triple as the consolidated view**: (period, kind,
  fund). A statutory fund is presented as its own deck and its money is in none
  of the annual programme's figures.
- **Everything is sized in `cqh`** — a percentage of the slide's own height (see
  `.deck-slide`). One set of components typesets as a panel in the app shell, as
  a full-screen slide on a projector and as a landscape page from `?print=all`.
  Recharts is told nothing in pixels either: `ChartContainer`'s `aspect-video`
  and `text-xs` are both overridden, so a chart is as large as the panel it is
  given and its axis type scales with the slide.
- **The chart type follows the figures, not variety** (`components/reports/charts.tsx`,
  on Recharts through shadcn's `ChartContainer`):

  | | |
  |---|---|
  | horizontal bars | a ranking with long names — sectors, offices, barangays, funding sources, the largest PPAs. Names read left to right, so the category axis has to be the vertical one |
  | vertical bars | a small ordered set with short labels: the review checkpoints, the money cascade, a programme against a ceiling |
  | line | time. Years, and the twelve months of the execution year. The slope is the point; a bar chart of months reads as a ranking |
  | donut | a **partition** of one figure already on the slide. Never a ranking — a pie of fourteen offices is unreadable at four metres and on paper |

  A single percentage against a track stays a plain `<Meter>`: a charting
  library adds nothing to it and a gauge would take four times the room.
  `domain={[0, 'dataMax']}` is set explicitly on every measure axis — left to
  choose, Recharts rounds the maximum up to a "nice" number and every bar is
  then drawn at a fraction of the width for no reason a reader can see.
- **The Executive Summary carries the year's execution curve**: cumulative
  obligation against disbursement, January to December, aggregated by the
  `monthly` CTE in `presentation_deck()`. The gap between the two lines is
  money committed and not yet paid, and its shape over the year is the thing a
  table of totals cannot show. Anything dated before the year opens January
  rather than starting the curve at zero — otherwise the chart draws a January
  jump that never happened — so the last point IS the total beside it, which
  `09_presentation.sql` asserts.
- **`components/reports/slides.tsx` is `'use client'`**, and has to be: a
  formatter passed to a chart is a function, and a function cannot cross the
  server/client boundary. Without it the interactive deck worked and
  `?print=all` — reached straight from a server component — returned a 500.
- **The dashboard is its own screen, not the deck in a panel.** It used to
  embed the twelve slides behind a dropdown; it now has its own layout for a
  desk rather than a projector (`app/(app)/dashboard/page.tsx`,
  `components/dashboard/`): four headline tiles, the execution curve, the
  programme-to-payment cascade, the review pipeline, the expense-class split,
  a "needs attention" list, sector and office rankings, the largest PPAs and
  the submissions table. Its charts are sized in pixels and are not the
  deck's; the deck is linked from the foot of the page.
  - **The figures are still the deck's.** One `presentation_deck()` call,
    annual programme, `fund_id` null — so the dashboard, the deck and the
    workbook cannot disagree, and nothing in the page adds up a peso. Rates
    are the ones the RPC states (`allotment_rate` is over the programme;
    `obligation_rate` and `disbursement_rate` are over the allotment).
  - **A department account reads its own office and nothing else.** The
    department id is passed to the RPC on the server. It is not RLS:
    `ppas_read` is `is_provisioned()`. The header says whose figures these
    are, and the city-only panels (sector and office rankings, statutory
    ceilings, offices not started, the submissions table) are not rendered
    inside one. A department user with no office gets no figures at all.
  - **Its multi-series colours are `--viz-cat-1…4`**, the dataviz reference
    palette validated against this app's surfaces (`globals.css` says how).
    The older `--chart-1…5` ramp fails adjacent-pair CVD checks and is not
    used here. Every multi-colour chart prints its figures in text beside it,
    and the execution curve has a table view.
  - The deck's scope machinery (`loadDeckRequest({ scope })`, `slidesFor`,
    `isDrilledDown`, `ScopeNote`) no longer has a caller on screen; it is kept
    and tested for when an office-scoped deck is wanted again.
- **Presentation mode is a ROUTE, not an overlay.** `/planning/reports/present`
  lives in its own `(present)` route group with no shell. An overlay was tried
  first and only ever *covers* the sidebar: the rail keeps its place in the tab
  order and in the accessibility tree behind it, so somebody tabbing
  mid-presentation lands on links nobody can see and a screen reader announces
  a navigation that is not on the screen. Here there is no navigation to hide,
  because none is rendered. Both routes resolve the request through
  `loadDeckRequest()`, so the screen the presentation was set up on and the
  screen behind the Mayor cannot show two different documents. Arrows and
  Page Up/Down move between slides — whoever is presenting is holding a clicker
  that sends nothing else.

### Two things the deck states rather than hides

- **Barangay is DERIVED.** The AIP form has no location column and `ppas` has no
  barangay: `tracks.barangay_mentions()` reads names out of a PPA's description
  and expected output, and the slide says so in as many words. A row naming
  several barangays is attributed to **none** of them — attributing it to each
  would count the same peso twice — and a row naming none is not assigned
  anywhere; both go to their own buckets, which are on screen. A barangay
  breakdown that could be relied on needs a location recorded against the PPA,
  which is a change to the row and to the encoding form, not to this report.
- **The resources slide compares against what is recorded, and nothing else.**
  `aip_periods.nta_amount` and the statutory bases are figures the planning
  administrator entered. TRACKS holds no revenue projection and the deck invents
  none, so the "gap" is a gap against the NTA alone and is labelled that way.

Physical progress that was never reported is never rendered as 0%: it is its own
state, it is left out of the weighted average, and the slide prints how much of
the programme the average speaks for.

## The PPMP

Once an AIP is approved, each office states what it will buy to carry out its
approved PPAs: lines encoded under those PPAs, signed by the head, read by the
BAC Secretariat, printed on the GPPB form (NGPA PPMP, August 2025). The design
is `docs/superpowers/specs/2026-11-04-ppmp-module-design.md`. Never call any of
this an APP: the Annual Procurement Plan is out of scope, and so are procurement
execution and PDF export. The AIP's own locks are unchanged — `can_edit_ppa`,
`can_modify_aip_structure`, `set_period_status`, `review_ppa`, `accept_aip` and
`lib/aip/workbook.ts` were not touched.

- **One `ppmps` row per AIP document**, created when encoding opens, rather than
  a flag on `aips`. Annual, supplemental and statutory documents all get one and
  nothing in the model tells them apart: fiscal year, office, kind and fund are
  read through `aips` and never copied. Only a planning administrator opens
  encoding, and only on an `accepted` AIP in an `approved` or `closed` period.
  Both conditions, because `set_period_status` is free in
  both directions and does not check acceptance.
- **The status of a plan moves by RPC only**: `submit_ppmp`, `return_ppmp`,
  `recall_ppmp`, `issue_ppmp`, `start_ppmp_update`. `ppmps` has no write policy,
  and `authenticated` holds `select` alone on it, on the review log, on the
  versions and on the enactment tables, so a direct write is refused by
  privilege before a policy is asked. Lines go through the RLS-bound client,
  judged by `can_edit_ppmp_item()` and `can_modify_ppmp_structure()`, with the
  authorship rule AIP rows follow.

  | Plan status | Department can edit | Who acts |
  |---|---|---|
  | `draft` | everything the head has not approved; may add and remove lines | encoder, head |
  | `submitted` | nothing | BAC Secretariat; the head may recall |
  | `returned` | only the lines the BAC returned, which may also be deleted; no adding | encoder, head |
  | `issued` | nothing | the head starts an update |
  | any, period `closed` | nothing | |

- **An approved PPA is an accepted AIP and a row whose latest City Planning
  decision is `approved`.** The foreign keys prove a line stands under a real
  row of its own document, never a heading and never another office's, and they
  are `RESTRICT`, so a PPA with lines cannot be deleted. Approval is a different
  fact and is asked by the line insert policy, `submit_ppmp` and `issue_ppmp`.
  **Reopening an AIP freezes its plan**: writes, submission and issue are refused
  and the plan says why, issued versions stand, and work continues when the AIP
  is accepted again. A PPA with no lines is not an error, because many procure
  nothing; `submit_ppmp` refuses a plan with no lines, so it stays in draft.
- **Review is append-only again** (`ppmp_item_reviews`), at stages `department`
  and `bac`, and the status is the latest entry per (line, stage). `withdrawn` is
  new beside `ppa_reviews` and reads as pending. An approved line is frozen until
  the head withdraws the approval. In a draft that writes an entry at both stages,
  so both readers see the line again. On a returned plan it writes the department
  entry alone: the BAC's `returned` is what keeps the line editable. A head
  returning a line the BAC had approved also writes a BAC `withdrawn`, or the edit
  could later pass as BAC-approved, unread. Lines keep their approvals across
  versions, so an update of 3 lines in 200 needs 3 lines read.
- **Sending back is an action, not a side effect of marking a line.** The BAC
  marks lines `returned` while the plan stays `submitted`, reads to the end, and
  `return_ppmp` then sends it back once, with a department `withdrawn` on each
  returned line to unfreeze it. Several faults cost one correction cycle.
  `recall_ppmp` is the head's own way back to draft, with a reason, audited.
- **A submitted plan is in the BAC's queue, whatever its lines read.** `awaitsBac()`
  in `lib/ppmp/model.ts` is `status === 'submitted'`, because only the BAC can issue
  it or send it back. Counting unread lines lost three plans that still needed that:
  an update resubmitted unchanged, whose lines keep their approvals; a plan whose
  only returned line was deleted; and one read to the end and not yet issued. The
  unread figure is shown beside the plan and decides nothing about the queue.
  `ppmpUnreadCount()` adds `bac_pending` and `bac_returned`, because a corrected line
  still reads `returned` until the BAC decides again and `bac_pending` leaves it out.
  Those are counts, never pesos.
- **The stage is stamped at submission**, because that is when the form's box is
  a fact: `final` if an enactment is linked at that moment, otherwise
  `indicative`. An ordinance linked during review leaves that version Indicative;
  the BAC issues it and the head starts the update that produces the Final.
  `version_no` starts at 1 and is printed as the PPMP number. Sending back and
  resubmitting keeps the number; `start_ppmp_update` takes the next one, and a line
  changed in an update needs its basis in Column 12 before it can be submitted.
- **The limit is MOOE + CO, and it has two bases.** `v_ppmp_ppa_standing` is the
  one place that is written down, and PS and FE are out because they are not
  procured. A `draft` or `returned` plan with an enactment linked is held to the
  enacted figure, since its next submission is Final. A `submitted` or `issued`
  plan follows its stamped stage, so linking an ordinance cannot refuse the
  Indicative version being read. On the enacted basis the applicable adjustment
  is the latest among the linked ordinance and those enacted on or before it in
  the period, so a later ordinance builds on earlier ones; a PPA with none keeps
  its AIP limit. An overage is shown and allowed while encoding and refused at
  `submit_ppmp` and `issue_ppmp`, by name and amount. An issued plan a later
  change puts over its limit is not rewritten: it warns, and the next submission
  has to resolve it.
- **Adjustments stand beside the AIP, never over it.** `budget_enactments` records
  the ordinance and `ppa_budget_adjustments` the PPA's figure and why, append-only,
  entered by Budget and the planning administrator. The printed AIP has to go on
  showing what the Council approved; the appropriation ordinance is a later fact,
  so `ppas` is not touched. `link_ppmp_enactment` says which documents an
  ordinance covers, and a plan holds one link.
- **"Latest enacted limit" on `/ppmp/enactments` is period-wide, and a plan is
  judged against its own link.** `v_enactable_ppas` states the latest adjustment
  among all of the period's ordinances, which is what a plan linked to the newest
  would be held to, because that screen is read before anything is linked. A plan
  linked to an earlier ordinance is held to what stood by then, and that figure is
  `v_ppmp_ppa_standing`'s. The two can differ on purpose; hence the label.
- **A write is judged again after it has waited for the plan** (`0031`). The policies'
  stable functions read the statement's snapshot, so an insert begun before
  `submit_ppmp` committed passed on what it saw and landed in the submitted plan, and
  an update begun before a head's approval committed changed the figure being signed.
  `ppmp_items_before_write` now takes FOR SHARE on the plan and asks
  `can_modify_ppmp_structure` and `can_edit_ppmp_item` again, for a write made as
  `authenticated` only; a seed run as the owner passes. That is why the
  trigger function is `security invoker`: inside a definer, `current_user` is always
  the owner. An UPDATE holds the line and then waits on the plan, while the workflow
  holds the plan and touches a line only through a review's FOR KEY SHARE, which does
  not conflict with FOR NO KEY UPDATE, so no cycle forms. **A delete takes no plan lock**
  (`0032`): it holds the line FOR UPDATE, which does conflict, so waiting on the plan
  would deadlock against a head reviewing that line. It re-asks `can_edit_ppmp_item`
  once it holds the row instead, when a committed approval is visible and a later one
  is still waiting behind it, so it cannot remove a line the head just signed.
  `issue_ppmp` also refuses a line whose `dept_status` is not `approved`, naming it.
  `14_ppmp.sql` P16 and P18 run these races in two real sessions through `dblink`.
- **A sum cannot overflow, and one figure has a ceiling.** `programmed`, `remaining`,
  `total` and the period total are plain `numeric`, not `numeric(16,2)`, at two
  decimals because what they add is two decimals and their floor is `0.00`. A cast
  there let two lines raise "numeric field overflow" for every reader of the period,
  which blanked every PPMP screen of the year and hid the lines from whoever had to
  delete them. A line's `amount` and an enacted limit are capped at ₱1,000,000,000,000
  (`ppmp_items_amount_cap`, `ppa_budget_adjustments_limit_cap`), which no LGU's budget
  comes near. Zod states the ceiling on each typed figure and
  `lib/ppmp/refusals.ts` puts the product's refusal into a sentence.
  `listPpmpTotals`, `listPeriodPpmpTotals` and `getPpmpDetail` throw on a read error,
  so a failure is never shown as "no plans"; a malformed id is still not found.
- **A refusal at submission says which line.** The incomplete-lines and
  basis-of-change refusals carry `(line no. 2, 3)`, the numbers the form prints.
- **Deleting a PPA states the real route.** It can only happen on a reopened AIP,
  which freezes the plan, so "remove the lines first" could not be done from there:
  approve the row, accept the AIP again, recall the plan or start an update, withdraw
  and delete the lines, reopen, delete. A PPA with an enacted limit on record cannot be
  deleted at all, because adjustments are append-only, and the screen says so.
- **New tables have RLS enabled without `force`.** A forced table holds its own
  owner to its policies. That is the trap of the older tables: `test:db` runs as a
  superuser and cannot see it. It does not make the new RPCs independent of the
  owner, because they also read `aips`, `ppas`, `aip_periods`, `departments`,
  `user_roles` and `ppa_reviews`, which are all forced. Run under an owner without
  `BYPASSRLS`, `submit_aip`, `submit_ppmp`, `issue_ppmp` and `open_ppmp` all refuse
  and write nothing; `current_role_name()` itself returns null there, and the
  revision trigger on `ppas` refuses every insert. With `BYPASSRLS` all four
  succeed. **So production's function owner needs `BYPASSRLS`, as the AIP has
  always needed**; `postgres` has it on the local Supabase image, the only one
  checked, so `DEPLOY.md` has you confirm it on the shared project. `authenticated`
  is still governed by grants and policies either way.
- **An issued version is a snapshot.** `issue_ppmp` writes `ppmp_versions.snapshot`
  in the same transaction as the status, with no UPDATE or DELETE for anyone.
  Reprinting No. 1 after No. 2 exists gives the original. A plan standing `issued`
  prints from its own snapshot through the main Export button too (`versionToPrint`),
  so the button and the reprint cannot give two documents under one filename. A
  reprint reads only the snapshot, so a mode renamed or a line edited since is not
  in it, with two exceptions that are not plan content: the LGU letterhead comes from
  `lgu_settings` and the office code in the filename from `departments`, because
  the snapshot holds neither. `ppmp_item_revisions` is the field-level trail,
  written by trigger, its `item_id` deliberately not a foreign key.
- **`lib/ppmp/workbook.ts` prints the form**, one landscape worksheet per plan with
  no formulas, and `tests/ppmp-template.test.ts` holds it to a fixture taken from
  the PDF. The printed TOTAL BUDGET comes from `v_ppmp_totals` or the snapshot.
  Column 10 is `round(quantity * unit_cost, 2)`, generated; `unit_cost` is on
  screen and off the print, as the form has no such column. A plan not yet issued
  prints with a DRAFT note outside the form's table, and an update draft prints its
  allocated number with no box ticked, because the number is a fact and the stage
  is not stamped yet. **Signature blocks print the office name and no position:**
  TRACKS holds no positions and an invented title does not belong on a wet-signed
  form. Two departures from the form, for the BAC Secretariat to confirm:
  - a **caption row per PPA**, with its reference code and description and no column
    number, because otherwise nothing on the page ties a line to its PPA;
  - **line items instead of one row per lot**, as the office chose, so a lot with
    two items prints as two rows with the same lot label, each with its own budget.
- **`/ppmp` follows `/aip`** and opens on the current programme, reaching other
  years through the picker. `/ppmp/consolidated` is read-only, banded by office
  with figures from `v_ppmp_period_totals`, and is the BAC's queue.
  A script that deletes a document deletes its plan first, because the `RESTRICT` keys
  would refuse it otherwise. `ppmp_item_revisions` survives it. `procurement_modes` is reference data under Settings; the seed list in
  `0023` is to be checked against the RA 12009 IRR before release.

## The demo year was removed

`0036` withdrew it: the hidden demo year (`aip_periods.is_demo`), its switch
(`lgu_settings.demo_mode`), the RLS predicate (`period_visible()`), the
rebuild and seeding functions, the banner, the `DEMO` badges and Settings →
Demo. Every screen, the dashboard and `/budget` included, opens on the current
programme (`getCurrentPeriod()`), and the PPMP openers ask for an `approved` or
`closed` period with no exception. The migration deleted the demo year's data
and the `.invalid` demo profiles nothing on the record named; `ppa_revisions`
keeps their 'delete' entries like any other.

Demonstrations now use a sample programme in CY 2026, loaded by
`supabase/deploy/2026-12-15-sample-data-cy2026.sql`. It is ordinary data and
nothing hides it; it is marked instead: every reference starts `SAMPLE-` and
the people on it are `(sample)` profiles with no sign-in.
`2026-12-15-remove-sample-data.sql` takes out exactly that, and leaves real
documents alone.

**Settings → Demo is a switch that does nothing yet** (`0044`), put back at the office's
request. It stores `lgu_settings.demo_mode`, which no policy, function or screen reads.

**Which year a screen opens on.** The AIP screens (Submissions, Consolidated
AIP, the deck) open on the latest year, where encoding happens. The execution
and procurement screens (dashboard, Budget, Monitoring, PPMP, Consolidated PPMP,
Enacted budget) open on the year being carried out: the latest Approved or
Closed year, else the latest (`executionPeriodOf` in `lib/aip/periods.ts`). In
2026 the office executes CY 2026 while it encodes CY 2027, and money and plans
only ever exist against an approved year.

`e2e/ppmp.spec.ts` runs on the same sample: `e2e/sample.ts` removes and reloads the
CY 2026 programme straight into the local database, and refuses any other host.

## The app

Next.js 16 App Router, React 19, Tailwind 4, shadcn (radix-nova) — the same
stack and component set as `berlcamp/pta-collections`, so the sidebar, tables and
type scale match.

- `proxy.ts` is the access gate (Next 16 renamed middleware → proxy). It refreshes
  the session, calls `tracks.claim_invite()` for a signed-in account with no
  profile, and bounces the uninvited to `/no-access`.
- `lib/auth/permissions.ts` mirrors the database's rules so the UI can hide what a
  user cannot do. It is **not** the enforcement: RLS and the workflow RPCs are.
  Keep the two in step — `canEditPpa` is `tracks.can_edit_ppa`.
- `lib/aip/grid-model.ts` turns rows into the grid's band/heading/subtotal
  sequence. It is a pure function and it is tested, because this layout has to
  agree with the exported workbook's layout.
- Rows are added the way a spreadsheet adds them: a per-row menu in a leading
  column outside the printed `(1)`–`(15)` numbering, offering add above, add
  below, edit and delete. The add modal asks which kind of row first — a line of
  the programme, or a column-C caption. Inserting goes through
  `tracks.insert_ppa_row`, which is `SECURITY INVOKER`: it bypasses nothing, so
  the same policies still judge it, and the shift plus the insert are one
  transaction. Deleting leaves a gap in `sort_order` on purpose — the document is
  ordered by the sequence, not its values.
- Writes to `ppas` go through the RLS-bound client, not an RPC, so the submission
  lock rejects them in exactly the way psql does. Workflow transitions
  (submit/return/resolve/accept/reopen) go through the RPCs.
- Filtering the grid recomputes the subtotal rows over the visible rows and marks
  them "(filtered rows only)" — a subtotal that silently included hidden rows
  would be worse than no subtotal. A heading survives a filter only if a row
  still stands under it or it matches the search itself, and the exporter applies
  the same rule, or screen and workbook disagree.
- **The year is a URL parameter, not the latest row.** `?period=<id>` on
  Submissions and on the Consolidated AIP, chosen with a picker that appears
  once there is more than one; an id that no longer exists falls back to the
  current programme rather than erroring. Only the current year offers "Start
  AIP" — an older period may still be `open`, and nothing closes it
  automatically. The consolidated page also takes `?kind=supplemental`, which
  consolidates the period's supplementals as **their own document**: they are
  never folded into the annual programme, and the finalise panel belongs to the
  annual view even though the supplementals' rows count towards it.
- **Where the programme has got to is set on the Consolidated AIP page**, not in
  Settings — it is a fact about that document rather than reference data. The
  control is the planning administrator's (`set_period_status`, audited, and
  free in both directions because paper comes back as well as goes out); anyone
  else reads it as a badge. Settings → AIP periods shows the status but no
  longer changes it.
- A department's annual AIP and its supplementals are shown **side by side and
  never merged**. Each is a document with its own status, its own council leg and
  its own printout; a merged view would invent a combined programme no office
  ever approved. The combined figure is stated once, as a figure — and it spans
  **one programme only**, because a figure combining the annual AIP with the 20%
  CDF would be a total nobody approved.
- `/aip` is **two tables**: the annual programme with its supplementals, and the
  statutory funds beneath it. "Start a document" is a menu — a supplemental, or
  a fund this office is listed against and has not filed — rather than a row of
  buttons that empties itself one at a time as each is used.
- Monitoring measures utilisation against the **allotment**, not the programmed
  amount, and shows a dash rather than 0% when nothing has been allotted yet.
  Both figures are on screen together because they differ.
- **`getMonitoring()` no longer filters `aip_kind = 'annual'`.** It used to, which
  silently hid every supplemental PPA from Budget and Accounting: the rows were
  encoded, reviewed and accepted, then could never be allotted against because
  they never reached the worklist. `/monitoring` takes a document picker
  (`?fund=`) because a report is read as the programme it belongs to; `/budget`
  stays **one list across every document** with a fund column, because a clerk
  wants every outstanding OBR in one place. **Both are banded by office**,
  through the one `groupByDepartment()`, each band closing with that office's
  subtotal over the rows on screen and marked "(filtered rows only)" when a
  filter is on — the same rule the AIP grid follows. Those are the execution
  columns, which no view totals per office and which are never printed; each
  row's figures still come from `v_ppa_financials` unchanged. A subtotal's
  obligation rate is `obligationRate()`, obligated over allotted with a dash
  where nothing is allotted, because that is what the view states per row and a
  subtotal has to be the same measure as the column above it. **Physical % is
  left blank on a subtotal**, never averaged: progress that was never reported
  is its own state, and counting it as 0% would flatter every office that
  reports nothing.
- **Monitoring's fund tabs follow filed documents, not eligibility.** A
  department sees a tab for each fund *its own office has filed*
  (`listFiledFunds`), not the four that exist and not the ones it is merely
  listed against in Settings — a report tab that opens on nothing is worse than
  no tab, and the tab appears the day the document does. A `?fund=` for a
  document the reader has none of falls back to the annual programme, the same
  way a stale `?period=` does. The Consolidated AIP is the exception and lists
  **every** fund: the planning administrator has to reach a fund to state its
  base before anybody files against it.
- **Money is entered in one place.** `/budget` is Budget and Accounting's
  workspace — a single-column worklist of every PPA with the one thing
  outstanding on it (`lib/execution/worklist.ts`, tested), opening into the
  ledger at `/budget/<ppaId>`. `/monitoring` is the report and reads the same
  ledger with the money buttons withheld (`canRecordMoney={false}`), because a
  report that also takes entries is a report people edit by accident. This is
  placement, not permission: the officer records the same OBR from the
  workspace and RLS would allow either. Physical progress is not money and is
  still reported from the monitoring side, by the office doing the work.
- **A progress report may carry photos** (`0041`), up to 10 at a time, each with an
  optional caption. The browser shrinks each to a JPEG, which drops its GPS position,
  and sends it straight to the private `tracks-progress` bucket by an address the
  **server** client signs, because the browser client does not say which office the
  person works as. `record_progress` then saves the report and its photos in one
  transaction. `can_report_progress()` is the one rule for the report, the photo and the
  file. Photos open in a modal and are never edited, only removed; deleting a report or
  the programme leaves their files in storage.
- **An allotment needs an approved year and an accepted document** (`0039`).
  `allotments_require_approval` refuses an insert, or a change of PPA or amount,
  unless the period is `approved` or `closed` and the PPA's AIP is `accepted`: both,
  for the reason PPMP encoding asks both. It judges only writes made as
  `authenticated`, and never a delete. `allotmentBlockedReason()` mirrors it, and the
  ledger says why instead of offering the button. **Obligations and disbursements are
  not gated**, so an OBR can still be recorded against a PPA with no allotment.
- **A list of rows is read a page at a time.** PostgREST cuts a response at the
  project's Max rows and says nothing, and the project is shared, so TRACKS does not
  depend on that setting: `readAllPages` (`lib/data/pages.ts`) serves `v_ppa_rows`,
  `v_monitoring` and the plan's lines. It stops on an empty page, because a short one
  proves nothing when Max rows is below the page size, and every query carries a total
  order, or a row could move between pages. So every such read takes one request more
  than it has pages. A failed page throws, because the worst case is the printed AIP:
  its totals come from the views, so rows could go missing under a correct grand total.
- **Loading.** Every section has a `loading.tsx` skeleton (`components/layout/
  page-skeletons.tsx`), and `components/layout/loading-bar.tsx` runs the bar at the
  top: for a clicked link, for a skeleton on screen, and for a `router.push` wrapped
  in a transition with `useLoadingWhile(pending)`. Changing only the query string
  shows no skeleton, so a picker that skips that hook shows nothing at all. A missing
  document answers 200 with the not-found page, because the skeleton has already been
  sent. A link in a table row is `prefetch={false}`, or a list prefetches every row.
- **An edited row is shown before the page catches up.** A server action answers before the
  page it revalidates has re-rendered, which takes seconds. `updatePpa` returns the row as
  stored, and `useSavedRows` shows it until the page's copy has an `updated_at` as new
  (`lib/aip/saved-rows.ts`, tested). It matters beyond looks: reopening a stale row would
  save the old figures back. Rows decided on together show the decision the same way, for as
  long as the page they were decided on is the one on screen. Adding, deleting and a single
  review still wait for the page.
- **Reads that repeat in a request are `cache()`d** (`getSessionContext`,
  `getPeriods`), which is per request and never across two. A page starts its
  independent reads together. Turning a slide changes the URL with `pushState` and
  asks the server for nothing, because every slide's figures are already there.
- **A figure is `tabular-nums`, and that class sets the typeface** (Inter,
  `globals.css`). DM Sans has no equal-width digits and no ₱, so an amount in the UI
  face does not line up. Never `font-mono` for money; that is for reference codes. In
  a table, `<Amount>` sets the centavos back without changing the text.
- **A button in a wide table is pinned** (`globals.css`): `.pin-actions` on the box
  around a table holds its last column, `.pin-menu` on a leading menu cell holds that
  one, and `.page-bar` keeps a document's title and buttons under the app header.
  A new table with a row action uses these, or the action is off screen.
- Every `<Label>` binds to its control with `htmlFor`. A label that is only text
  above a box announces nothing to a screen reader and does not focus on click.

## Commands
```
npm run db:start     # local Supabase on 548xx
npm run db:reset     # wipe local DB, re-apply migrations + seed
npm run db:users     # create the local sign-ins (localhost only), incl. a two-office one
npm test             # 384 unit tests — exporter, template fidelity, grid, permissions, deck, history, PPMP, profile
npm run test:db      # 830 SQL tests against a throwaway Postgres.app database
npm run typecheck
npm run export:demo  # build a real .xlsx from the local database
npm run test:e2e     # 96 Playwright tests against the local stack (2 skip themselves on a fresh stack)
npm run dev          # localhost:3000
npm run build
```

`test:db` is independent of Docker — it runs whether or not `db:start` is up.

Run the full e2e suite after `db:reset`, because `row-history` and `row-ownership`
do not survive a re-used stack. On a loaded machine run it against `npm run build`
and `npm start` with `E2E_BASE_URL=http://localhost:3000`, which skips the dev
server; `NEXT_PUBLIC_` values inline at build. The password panel still appears
under `next start`, because `.env.local` sets the flag and the URL is localhost.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
