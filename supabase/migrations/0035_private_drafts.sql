-- 0035_private_drafts.sql
-- A draft is private to whoever wrote it, and to the head who signs for it.
--
-- Until now ppas_read was is_provisioned(): every row of every office's draft
-- was readable by every account on the system, other encoders and City Planning
-- included. Authorship (0014) only ever limited EDIT and DELETE. The office asked
-- for the reading to follow it:
--
--   while the AIP is 'draft'
--     the author           reads the rows they encoded in that office
--     the department head  reads every row of their own office's draft, because
--                          they review and approve each one before submitting
--     a row with no author on record (seeded, or folded in by 0012) is read by
--                          anyone working as that office, as 0014 leaves it
--                          editable by any of them
--     everybody else       reads nothing: other encoders, other offices, City
--                          Planning, Budget, Accounting, the BAC Secretariat
--   at any other status    everyone provisioned reads it, as before
--
-- The test is the AIP's CURRENT status, so an AIP City Planning reopens is a
-- draft again and goes private again until the head resubmits it.
--
-- ONE OFFICE AT A TIME. The author clause also asks for the office the request
-- is working as (0020): someone who encodes for the CMO and heads the CHO does
-- not read their CMO drafts while working as the CHO. Nothing unions offices.
--
-- TOTALS FOLLOW. v_ppa_rows, v_aip_totals, v_sector_totals, v_period_totals and
-- presentation_deck() are security_invoker over ppas, so every figure a reader
-- sees is over the rows that reader can see: an encoder's draft totals are their
-- own rows', and the Consolidated AIP, the dashboard and the deck leave every
-- unsubmitted draft out. Screen and workbook still agree, because both read the
-- same views as the same person.
--
-- WHAT DOES NOT CHANGE. The workflow functions are security definer and read
-- every row whatever the reader sees: submit_aip still refuses while any row is
-- unapproved, insert_ppa_row still shifts the rows beneath, finalize still counts
-- everything. The review log, returns and the revision trail are untouched.
--
-- COST. 0034's rule: the per-viewer facts are computed once per query, in an
-- initplan, and each row is compared against them. hidden_draft_aip_ids()
-- returns the draft AIPs this request may not read in full, as an array.

create or replace function tracks.hidden_draft_aip_ids()
returns uuid[]
language sql
stable
security definer
set search_path = tracks, public
as $$
  select coalesce(array_agg(a.id), '{}'::uuid[])
  from tracks.aips a
  where a.status = 'draft'
    and not (
      coalesce(tracks.current_role_name() = 'dept_head', false)
      and a.department_id = tracks.current_department_id()
    );
$$;

revoke execute on function tracks.hidden_draft_aip_ids() from public;
grant execute on function tracks.hidden_draft_aip_ids() to authenticated;

alter policy ppas_read on tracks.ppas
  using (
    (select tracks.is_provisioned())
    and (
      not (aip_id = any ((select tracks.hidden_draft_aip_ids())::uuid[]))
      or (
        department_id = (select tracks.current_department_id())
        and (created_by is null
             or created_by = (select tracks.current_profile_id()))
      )
    )
  );
