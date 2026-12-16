# Deploying TRACKS to the shared Supabase project

Everything below is **yours to run**. Nothing in this repo has ever touched the
cloud project, and no script here will: `scripts/build-bundle.sh` only writes a
file and tests it against a throwaway local database.

The project is shared with pta-collections, construction-saas and sms-demo.
Treat every schema except `tracks` as somebody else's production system.

---

## 1. Apply the schema

**Never run `supabase db push`, `db reset` or `db diff` against this project.**
They operate on the whole database and will propose dropping the other apps'
objects. Migrations go in by hand.

```bash
npm run deploy:bundle     # regenerates and verifies supabase/deploy/tracks-schema.sql
```

**Stop before you paste:** run the [owner check](#check-who-will-own-the-functions), and do not paste until `rolbypassrls` or `rolsuper` is `t`.

Then: **Dashboard → SQL Editor → New query → paste `supabase/deploy/tracks-schema.sql` → Run.**

The bundle is wrapped in a single `begin; … commit;`. If any statement fails,
Postgres rolls the whole thing back and the other apps are untouched. Verified:
re-running it on a database that already has the schema fails on the first
`create table` and changes nothing.

It creates:

| | |
|---|---|
| Schema | `tracks` only — nothing in `public` |
| Tables | 31, plus 19 views |
| Policies | 67 in `tracks`, plus 6 on `storage.objects`, each scoped to `tracks-documents` or `tracks-progress` |
| Triggers on `auth.users` | **none** — provisioning is lazy, via `tracks.claim_invite()` |

### Check who will own the functions

Workflow RPCs are `SECURITY DEFINER`, so they run as whoever applied them, and
the older tables are `force row level security`. That owner must bypass RLS.

**Before applying**, run this in the same SQL Editor you will paste into:

```sql
select rolname, rolsuper, rolbypassrls from pg_roles where rolname = current_user;
```

`rolbypassrls` (or `rolsuper`) must be `t`. On the local Supabase image, `postgres`
has `rolsuper = f` and `rolbypassrls = t`. The testing of the PPMP branch went no
further than that image and a throwaway Postgres.app database: it never queried the
shared project, so this query is what answers for the shared project.

Without the attribute the application does not partly work. In that branch's test,
on a throwaway database whose owner lacked it, `submit_aip`, `submit_ppmp`,
`issue_ppmp` and `open_ppmp` all refused and wrote nothing, `current_role_name()`
returned null for everybody, and the revision trigger on `ppas` refused every
insert. With the attribute, all four succeeded. The PPMP tables are not forced, but
their RPCs read the forced ones, so the PPMP needs exactly what the AIP has always
needed.

**After applying**, the owner that matters is the one recorded on the function:

```sql
select p.proname, pg_get_userbyid(p.proowner) as owner, r.rolbypassrls
  from pg_proc p join pg_roles r on r.oid = p.proowner
 where p.oid in ('tracks.submit_aip(uuid)'::regprocedure, 'tracks.submit_ppmp(uuid)'::regprocedure);
```

## 2. Expose the schema

**Settings → API → Exposed schemas** — add `tracks`.

Skip this and PostgREST returns 404 for every table. The app will look
comprehensively broken and the logs will not say why.

**Settings → API → Max rows** no longer limits a programme. PostgREST cuts a response
at that number and says nothing about it, so every list that can grow long is read a
page at a time (`readAllPages` in `lib/data/pages.ts`) and comes back whole at any
setting. Raising it only saves round trips. It is project-wide, so leave it alone for
TRACKS' sake; the shared project was set to 5000 on 2026-11-06.

- A new read of `v_ppa_rows`, `v_monitoring` or another list of rows has to go through
  `readAllPages` with a total order, or it brings this exposure back.

## 3. Storage

The `tracks-documents` bucket is created by the bundle as **private**. Confirm
under **Storage** that it is not public. Council resolutions are public
documents, but a permanent URL anyone can guess is not how they should leave the
building — the app serves them through 5-minute signed URLs.

`tracks-progress` holds the photographs on progress reports, is private too, and takes
JPEG files up to 5 MB. Progress screens link to them for an hour at a time.

## 4. Google OAuth

The project already has an OAuth client. Add to it — do not replace:

- **Authorized redirect URI:** `https://<project-ref>.supabase.co/auth/v1/callback`
- **Authorized JavaScript origin:** your production app URL

Then **Authentication → Providers → Google** on the Supabase side, if it is not
already on for this project.

## 5. Seed the reference data

The bundle is schema only. Run `supabase/seed.sql` in the SQL Editor to create
the three sectors, all 28 departments with their SUMMARY code numbers, and the
CY 2027 period. It is written with `on conflict do nothing`, so it is safe to
run twice.

`supabase/seeds/statutory_funds.sql` is the second half, and is run separately
because it needs `0016` applied first. It creates the four statutory funds and
says which office files each one. It matches departments on `code`, never on a
uuid — production's ids are its own — and it aborts rather than half-seeding if
a code does not exist. Safe to run twice.

Which office files which fund is the only part anyone edits: change the pairings
in that file, or tick the boxes in Settings → Statutory funds. Base amounts are
not seeded — what the 20% is 20% *of* is entered per year on the Consolidated
AIP screen.

Edit the bootstrap address first if `berlcamp@gmail.com` is not the account that
should hold the planning-admin role:

```sql
insert into tracks.profiles (email, full_name, global_role)
values ('berlcamp@gmail.com', 'Berl Campomanes', 'super_admin')
```

That row has a null `auth_user_id` on purpose — `tracks.claim_invite()` binds it
on the first Google sign-in from a matching address. There is no password and no
trigger involved.

## 6. Point the app at the cloud

In your hosting environment:

```
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key>
```

Leave `NEXT_PUBLIC_ENABLE_DEV_LOGIN` unset. The password panel is gated on that
flag **and** a localhost Supabase URL, so it cannot appear in production — but
there is no reason to set it.

## 7. Check it before anyone else does

1. Sign in with the bootstrap address → you should land on the dashboard as
   City Planning Administrator.
2. Sign in with **any other Google account** → `/no-access`, with no profile
   created and zero rows readable. That is the system working.
3. Settings → Sectors should list three. If it is empty, step 2 was skipped.
4. Consolidated AIP → Export to Excel should download a workbook.
5. Settings → Procurement modes should list the eleven seeded modes.

## Adding a migration later

Write it as `supabase/migrations/00NN_*.sql`, then:

```bash
npm run test:db          # the SQL suite runs every migration from scratch
npm run deploy:bundle    # regenerate + verify the bundle
```

**Stop before you paste:** run the [owner check](#check-who-will-own-the-functions)
in the same SQL Editor, and do not paste until `rolbypassrls` or `rolsuper` is `t`.
Whoever applies a migration owns the `SECURITY DEFINER` functions in it.

Apply **only the new file** to the cloud project through the SQL Editor. The
bundle is for a first install; it is not idempotent and re-running it will fail
on the first `create table`.

### Pending on the shared project

| Migration | Apply? |
|---|---|
| `0011_group_depth_cascade.sql` | **Skip.** Superseded by 0012, which drops the columns it fixes. Harmless if you already ran it. |
| `0012_flat_rows.sql` | **Apply.** Column C becomes rows. Needs PostgreSQL 15+ and is **one-way**: nested headings flatten to consecutive ones. It verifies every AIP's rendered sequence is unchanged and aborts the transaction if not. |
| `0013_row_review.sql` | **Apply after 0012.** Per-row review at two stages, the frozen-approval rule, and `finalize_aip_period()`. Additive — it creates `ppa_reviews` and rewrites functions and views; no data is dropped. Every existing row starts `pending`, so **a department mid-encoding will find it cannot submit until its head has approved each row.** Tell the offices before applying. |
| `0014_row_authorship.sql` | **Apply after 0013.** An encoder may edit and delete only rows they authored; the head keeps the whole office. Additive. Rows with no `created_by` — everything seeded or folded in by 0012 — stay open to any encoder of their department, so nothing already encoded is stranded. |
| `0015_accept_requires_review.sql` | **Apply after 0014.** `accept_aip()` now refuses an AIP with a row City Planning has not approved — the same question `finalize_aip_period()` asks, asked while the answer can still be acted on. Function replacement only; no data changes. **An AIP already accepted with unread rows stays stuck** — nothing can be finalised until it is reopened (`reopen_aip`), resubmitted by its head, and read row by row. Check for them first:<br>`select a.id, d.name, count(*) from tracks.aips a join tracks.departments d on d.id = a.department_id join tracks.ppas p on p.aip_id = a.id join tracks.v_ppa_review_status rs on rs.ppa_id = p.id where a.status = 'accepted' and p.row_kind = 'ppa' and rs.planning_status <> 'approved' group by 1, 2;` |
| `0016_statutory_funds.sql` | **Apply after 0015.** The 20% CDF, 5% CDRRMF, 5% GAD and 1% LCPC become documents of their own. Additive — it creates three tables, adds a nullable `aips.fund_id`, rebuilds the two `aips` unique indexes over `coalesce(fund_id, ...)` and replaces views and `finalize_aip_period()`. No data is dropped and every existing AIP keeps a null `fund_id`, which is the annual programme. **Two visible changes on the day it lands:** `finalize_aip_period()` stops counting statutory documents, and Budget and Accounting begin seeing **supplemental** PPAs in the worklist — they were hidden by an `aip_kind = 'annual'` filter and could never be allotted against. Then run `supabase/seeds/statutory_funds.sql` (below) — without it no office has a fund to file. |
| `0017_presentation_reports.sql` | **Apply after 0016.** The City Planning presentation deck: `tracks.presentation_deck()` and the views it aggregates. Read-only and additive — it adds no table, writes no row and changes no lock. |
| `0018_row_history.sql` | **Apply after 0017.** The audit trail on a PPA row, completed and made readable. Additive: it adds a nullable `ppa_revisions.changed_role`, replaces the revision trigger function to stamp it, and creates `v_ppa_revisions`. **No lock changes** — City Planning could already edit any office's row while the period is `open` or `consolidating`, and still cannot once it has gone to the LDC. What changes on screen is that the Consolidated AIP now offers Edit on the rows that lock already allowed, and every row on both grids offers History. Revisions recorded before this migration keep a null `changed_role`, and the panel says so rather than guessing from the role the account holds today. |
| `0019_demo_mode.sql` | **Apply after 0018.** Demo mode — Settings → Demo. Additive: `lgu_settings.demo_mode`, `aip_periods.is_demo`, and the functions behind the switch. It seeds nothing on apply; the demo year is built the first time an administrator turns the switch on, and it lands on the newest free year at or below 2025, so **check you have no real period in 2015–2025 you would rather keep free.** It replaces four policies — `aip_periods_read`, `aip_periods_admin_write`, `aips_read`, `aips_planning_write` — adding a visibility predicate to each; with demo mode off (the default) all four behave exactly as before, because `is_demo` is false on every existing period. No demo sign-in is created and no service-role key is needed. |
| `0020_department_memberships.sql` | **Apply after 0019.** One person may hold several offices and switches between them from the top of the sidebar. It drops `user_roles_profile_id_key` and replaces it with two partial unique indexes (one city-wide role per person; one role per person per office), adds a trigger refusing a person who holds both, and rewrites `current_role_name()`, `current_department_id()` and `claim_invite()`. **No policy changes** — every policy still calls the same two functions, which still return one value. With no `x-tracks-department` header a person acts as their oldest membership, which for everyone on the day it is applied is their only one, so nothing changes until an administrator gives somebody a second office. Before applying, confirm no person already holds two active `user_roles` rows (impossible under the old constraint, so this is a formality). **Deploy the application in the same change**: the old app's Access table reads `user_roles` one row per person and its invite dialog says a person belongs to one department. |
| `0021_access_admin.sql` | **Apply after 0020.** Adds `superseded` to the invitation statuses and marks every pending invitation whose address already belongs to a signed-in person as superseded (such an invitation can never be claimed — `claim_invite()` only claims on a first sign-in — and was being listed in Settings as outstanding). `claim_invite()` now does the same whenever a signed-in person signs in again. Adds `delete_programme_data(p_confirm)`, **super administrator only** and requiring the literal `'DELETE'`: it deletes every `aips` row in every period (demo included) with its rows, reviews, money, council legs and statutory bases, sets every period back to `open`, and keeps sectors, departments, funds, periods, profiles, roles, invitations, `audit_logs` and `ppa_revisions`. **Deploy the application in the same change** for the Edit / Delete buttons on Access and the Data tab. |
| `0022_bac_secretariat.sql` | **Apply after 0021.** Adds the city-wide `bac_secretariat` role to the four CHECK constraints on `user_roles` and `invites`. No row changes. Someone who also encodes or heads an office needs a separate account and address for the BAC role, because the mixed-capacity trigger is unchanged. **The PPMP's migrations start here and 0024 onwards create definer functions, so run the [owner check](#check-who-will-own-the-functions) before pasting this one**, and do not go on until `rolbypassrls` or `rolsuper` is `t`. |
| `0023_ppmp_core.sql` | **Apply after 0022.** The PPMP's eight tables, with RLS enabled and not forced. Replaces `delete_programme_data` and `rebuild_demo_data` so both clear plans first. **Seeds `procurement_modes` itself** with the RA 12009 modes, so **review that list against the IRR before release**: fix it in the file before a first install, or afterwards in Settings → Procurement modes. Once lines exist, a PPA with lines under it cannot be deleted (`RESTRICT`), and a PPA can only be deleted from a reopened AIP, which freezes its plan. So the route out is: approve the row and accept the AIP again, recall the plan if it is with the BAC or start an update if it is issued, withdraw the approval on each line and delete it, reopen the AIP, delete the PPA. The screen says so. **A PPA with a `ppa_budget_adjustments` row can never be deleted**, because adjustments are append-only, and the screen says that too. |
| `0024_ppmp_access.sql` | **Apply after 0023.** Opening (`open_ppmp`, `open_ppmps_for_period`), the line policies and `can_edit_ppmp_item`, `insert_ppmp_item`, `v_ppmp_item_status`. Revokes direct writes on the RPC-written tables, which 0001's default privileges had granted. No lock on an AIP changes. |
| `0025_ppmp_views.sql` | **Apply after 0024.** `v_ppmp_ppa_standing`, `v_ppmp_totals`, `v_ppmp_rows`. Read-only and `security_invoker`. The limit formula, MOOE + CO, lives here. |
| `0026_ppmp_workflow.sql` | **Apply after 0025.** Review, withdraw, submit, send back, recall, issue, update. Functions only, all definer: see "Check who will own the functions" above. |
| `0027_ppmp_enactment.sql` | **Apply after 0026.** `record_budget_enactment`, `record_ppa_budget_adjustment`, `link_ppmp_enactment`. Functions only. `ppas` is not touched: an enacted figure stands beside the AIP. |
| `0028_ppmp_demo.sql` | **Apply after 0027.** Plans in the demo year: replaces the `seed_demo_ppmp` placeholder from 0023. It seeds nothing on apply; a demo year built before this has no plans until an administrator rebuilds it from Settings → Demo. |
| `0029_ppmp_enactable.sql` | **Apply after 0028.** `v_enactable_ppas`, the enactments screen's list of PPAs. Read-only. |
| `0030_ppmp_office_totals.sql` | **Apply after 0029.** `v_ppmp_period_totals`, the consolidated PPMP's office and city figures. Read-only. **Deploy the application with 0022–0030**, for the Procurement section of the navigation, the BAC role in Settings → Access and Settings → Procurement modes. Nothing opens by itself: a plan starts when the planning administrator opens encoding on the Consolidated AIP. |
| `0031_ppmp_hardening.sql` | **Apply after 0030, with the file between `begin;` and `commit;`,** so that no reader finds the views missing and a failure leaves nothing behind. Drops and recreates `v_ppmp_period_totals`, `v_ppmp_totals` and `v_ppmp_ppa_standing` so a sum cannot overflow; same columns, same `security_invoker`, same grants. Adds a ceiling of ₱1,000,000,000,000 on a line's amount and on an enacted limit. **It aborts, whole, if a row is already over that**, which no real row should be: check with `select count(*) from tracks.ppmp_items where amount > 1000000000000;` and the same on `tracks.ppa_budget_adjustments` for `enacted_limit`. Replaces `ppmp_items_before_write`, `submit_ppmp` and `issue_ppmp`, and adds `ppmp_recheck_line_write` and `ppmp_plan_version`. **One visible change: `issue_ppmp` refuses a line the head has not approved.** Find any plan that would now stick before applying: `select s.ppmp_id, count(*) from tracks.v_ppmp_item_status s join tracks.ppmps m on m.id = s.ppmp_id where m.status = 'submitted' and s.dept_status <> 'approved' group by 1;` The BAC returns such a line and sends the plan back. **Deploy the application in the same change**, for the BAC's queue, the main Export button and the sentences that replace raw refusals. |
| `0032_ppmp_delete_recheck.sql` | **Apply after 0031.** One new trigger, `ppmp_items_before_delete`, and its function. No row changes and no lock changes on an AIP. A delete begun just before a head's approval committed is now refused rather than removing the signed line. |
| `0033_ppa_category_profile.sql` | **Apply after 0032, with the file between `begin;` and `commit;`.** Adds `ppas.category` and the Project Profile columns (all nullable, so no existing row changes), the `ppa_profile_components` table, `v_ppa_profile_totals`, and appends `category` and `profile_gaps` to `v_ppa_rows`. Replaces `insert_ppa_row` with a version taking `p_category` (the old signature is dropped). **Two new refusals:** approving a Development PPA whose profile is incomplete, and moving an AIP to `submitted` or `accepted` while one of its Development PPAs is incomplete. No existing row is a Development PPA, so nothing standing today is refused. **Deploy the application in the same change**, because the form now sends `p_category` and the old function no longer exists. |
| `0034_policy_initplan.sql` | **Apply after 0033, with the file between `begin;` and `commit;`.** Speed only: the read policies call the access helpers once per query instead of once per row (`presentation_deck()` 1,498 ms to 109 ms at 1,276 rows). `alter policy` and nothing else, on `tracks` tables only; no row, view or function changes and nobody can read or write anything they could not before. Needs no application change and can go before or after one. |
| `0035_private_drafts.sql` | **Apply after 0034, with the file between `begin;` and `commit;`.** Adds `hidden_draft_aip_ids()` and rewrites `ppas_read`: while an AIP is a `draft`, an encoder reads only the rows they wrote (plus rows with no author), the head reads every row of the office, and nobody else reads any, City Planning, Budget, Accounting and the BAC included. Submitted, returned and accepted documents read as before. No row changes. **It changes what City Planning sees the moment it is applied:** every office still in draft drops out of the Consolidated AIP, the dashboard and the deck until its head submits. Count them first: `select count(*) from tracks.aips where status = 'draft';` Deploy the application in the same change, for the notice that says why a draft's rows are missing. |
| `0036_remove_demo_mode.sql` | **Apply after 0035, with the file between `begin;` and `commit;`.** Withdraws demo mode. **Deletes data:** every document in the demo period (`is_demo`) with its rows, reviews, money, plans and enactments, then the period itself, then the `.invalid` demo profiles nothing on the trail names. No real period is touched; `audit_logs` and `ppa_revisions` are kept. Then takes the demo predicate out of six policies (each helper still wrapped in a subquery), makes `open_ppmp` and `open_ppmps_for_period` require an `approved` or `closed` period without exception, drops the eleven demo functions and the columns `aip_periods.is_demo` and `lgu_settings.demo_mode`. Check what it will delete first: `select per.year, count(a.id) from tracks.aip_periods per left join tracks.aips a on a.period_id = per.id where per.is_demo group by 1;` **Deploy the application in the same change**: the old app selects `is_demo` and calls `demo_standing()`. |
| `0037_ppa_sector.sql` | **Apply after 0036, with the file between `begin;` and `commit;`.** A PPA belongs to a sector; a department no longer does. Adds `ppas.sector_id`, required on a PPA and refused on a heading, **drops `departments.sector_id`**, renumbers `departments.sort_order` into one city-wide order, and rebuilds the total views, `insert_ppa_row` and `presentation_deck`. Every existing PPA starts in the sector its office had, so no printed figure or item number moves; the offices and City Planning then reclassify the PPAs that belong elsewhere. Nothing is written to `ppa_revisions` by the backfill. **Deploy the application in the same change:** the old one cannot add a PPA after this, and the new one cannot read without it. |
| `0038_super_admin_act_as.sql` | **Apply after 0037, before the application.** Lets a super administrator test as any role and office from the header. Adds two functions and replaces `is_super_admin`, `current_role_name` and `current_department_id`, which answer as before for everybody else. No table, row or policy changes. |
| `0039_allotment_gate.sql` | **Apply after 0038.** Refuses an allotment unless the year is Approved or Closed and the PPA's document is accepted. One function and one trigger; allotments already recorded are not touched. Deploy the application in the same change, for the notice that replaces the button. Either order is safe. |
| `0040_submit_to_head.sql` | **Apply after 0039, with the file between `begin;` and `commit;`, and deploy the application at once.** An encoder's rows reach the department head only when the encoder submits them. Adds `ppas.submitted_to_head_at`, three triggers and five functions; replaces `v_ppa_review_status`, `v_ppa_rows`, `can_edit_ppa`, `can_edit_row`, `submit_aip` and the read and delete policies on `ppas`. Every row already recorded counts as submitted, so nothing leaves a head's screen. Database first: until the application follows, a new row is private and nothing on screen submits it. |
| `0041_progress_photos.sql` | **Apply after 0040, with the file between `begin;` and `commit;`, before deploying the application**, which reads the new table on every ledger. Adds `ppa_progress_photos`, three functions, the private `tracks-progress` bucket and three policies on `storage.objects` scoped to it. Changes nothing already recorded. |
| `0042_drop_delete_programme_data.sql` | **Apply after 0041.** Drops the function behind Settings → Data, so nothing in the application can empty the programme. Either order with the application is safe. No data changes. |
| `0043_notifications.sql` | **Apply after 0042, with the file between `begin;` and `commit;`, before deploying the application.** The bell in the header. Adds the `notification_reads` table (when each person last looked), three functions and three indexes; `my_notifications` only reads logs already kept. Nothing on record changes. If the application goes first, the bell is there and says notifications could not be read; everything else works. On the first day everybody's bell counts the last 30 days. |
| `0044_demo_switch.sql` | **Apply after 0043.** Adds `lgu_settings.demo_mode`, off by default, for the switch in Settings → Demo. Nothing reads it yet. Either order with the application is safe: until it is applied, the switch is disabled and says the setting could not be read. |
| `supabase/deploy/remove-test-data.sql` | **Whenever testing is done; not a migration, and repeatable.** Deletes rows whose reference code starts `TEST-` or whose description starts with TEST, and everything against them, then the documents that leaves empty. Nothing else. Leaves the year's status alone. |
| `supabase/deploy/2026-12-15-clear-test-data.sql` | **One-off, after 0036 (0037 makes no difference to it). Not a migration.** Deletes production's CY 2027 CHO and CMO test documents and Kean's test ledger on the CMO (an allotment, an OBR and a disbursement), keeping Kean's CIO, CPDSO and Tourism documents. It counts first and refuses, changing nothing, unless it finds exactly what was counted on 2026-12-15: 2 documents, 11 rows, 1 allotment, 1 obligation, 1 disbursement, no plan and no enacted limit. |
| `supabase/deploy/2026-12-15-sample-data-cy2026.sql` | **One-off, after 0037 and the script above, and with the application deployed.** If it was already loaded before 0037, run the removal script and load it again: the loaded rows otherwise keep their office's old sector. Builds a worked CY 2026 programme for demonstrations: an accepted annual AIP for every active office, one document per statutory fund, two supplementals, every reading, the council legs, a year of allotments, OBRs, disbursements and progress, an appropriation ordinance with five enacted limits, and procurement plans in every state (two offices left unopened). **It sets CY 2026 to Approved.** Every reference it writes starts `SAMPLE-`, and the people on it are `(sample)` profiles that cannot sign in. It refuses, changing nothing, if CY 2026 already holds a document. |
| `supabase/deploy/2026-12-15-remove-sample-data.sql` | **When the demonstrations are over.** Deletes every document whose rows are all `SAMPLE-`, with its plans and money, the `SAMPLE-` ordinance and council legs, and the sample profiles; sets CY 2026 back to Open if nothing is left in it. Real documents are untouched. |
| `supabase/deploy/2026-12-15-sample-for-review-cy2027.sql` | **One-off.** CY 2027 annual AIPs of 5 to 10 PPAs for every active office except CPDSO, all submitted and none yet read by City Planning, for demonstrating the sector officers' review. Same `SAMPLE-` marks, and the removal script above takes it out. |
