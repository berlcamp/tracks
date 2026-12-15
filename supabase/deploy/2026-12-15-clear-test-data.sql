-- 2026-12-15-clear-test-data.sql — ONE-OFF, for the shared production project.
--
-- Not a migration: it names production's own documents, and a local database
-- has none of them. Paste it into the SQL Editor once, after 0036.
--
-- Deletes the CY 2027 test documents that are not Kean's:
--   * CHO annual — test rows ("01asdfasdf", …), encoded during development;
--   * CMO annual — 4 rows loaded by SQL at setup on 2026-08-25, no author,
--     with Kean's test ledger of 2026-08-29 against one of them: an allotment
--     (P80,000,000), an OBR (P3,500,000) and its disbursement (P3,500,000).
--     The money is ON DELETE RESTRICT against the row, so it goes with it.
-- Keeps Kean's CIO, CPDSO (annual and supplemental) and Tourism documents, his
-- CY 2027 enactment, every period, every profile, role and invitation, and
-- the trail (audit_logs, ppa_revisions), which nobody deletes.
--
-- It counts before it deletes. If CY 2027's CHO and CMO documents no longer
-- hold exactly the 11 rows and the 1 allotment, 1 obligation and 1
-- disbursement counted on 2026-12-15, or carry a plan or an enacted limit, it
-- raises and the transaction changes nothing: somebody has worked on them
-- since, and that is a decision to make again rather than data to lose.

begin;

create temporary table doomed_aips on commit drop as
select a.id
  from tracks.aips a
  join tracks.aip_periods per on per.id = a.period_id
  join tracks.departments d   on d.id   = a.department_id
 where per.year = 2027
   and a.kind = 'annual'
   and a.fund_id is null
   and d.code in ('CHO', 'CMO');

do $$
declare
  v_aips     int := (select count(*) from doomed_aips);
  v_rows     int := (select count(*) from tracks.ppas where aip_id in (select id from doomed_aips));
  v_allot    int := (select count(*) from tracks.allotments al join tracks.ppas p on p.id = al.ppa_id
                      where p.aip_id in (select id from doomed_aips));
  v_obl      int := (select count(*) from tracks.obligations o join tracks.ppas p on p.id = o.ppa_id
                      where p.aip_id in (select id from doomed_aips));
  v_disb     int := (select count(*) from tracks.disbursements x join tracks.ppas p on p.id = x.ppa_id
                      where p.aip_id in (select id from doomed_aips));
  v_plans    int := (select count(*) from tracks.ppmps where aip_id in (select id from doomed_aips));
  v_adjust   int := (select count(*) from tracks.ppa_budget_adjustments b join tracks.ppas p on p.id = b.ppa_id
                      where p.aip_id in (select id from doomed_aips));
begin
  if v_aips <> 2 or v_rows <> 11 or v_allot <> 1
     or v_obl <> 1 or v_disb <> 1 or v_plans <> 0 or v_adjust <> 0 then
    raise exception
      'Refusing: expected 2 documents, 11 rows, 1 allotment, 1 obligation, 1 disbursement and nothing else; found % documents, % rows, % allotments, % obligations, % disbursements, % plans, % enacted limits.',
      v_aips, v_rows, v_allot, v_obl, v_disb, v_plans, v_adjust;
  end if;
end;
$$;

-- The money is ON DELETE RESTRICT against ppas, and a disbursement against
-- its obligation, so it goes first and in this order.
delete from tracks.disbursements x
 using tracks.ppas p
 where x.ppa_id = p.id and p.aip_id in (select id from doomed_aips);

delete from tracks.obligations o
 using tracks.ppas p
 where o.ppa_id = p.id and p.aip_id in (select id from doomed_aips);

delete from tracks.allotments al
 using tracks.ppas p
 where al.ppa_id = p.id and p.aip_id in (select id from doomed_aips);

-- Rows, reviews, returns, progress and profile components cascade from here.
-- The revision trigger writes each row's 'delete' entry to ppa_revisions.
delete from tracks.aips where id in (select id from doomed_aips);

-- What is left in CY 2027, for the record of this run.
select d.code, a.kind, a.status,
       count(p.id) filter (where p.row_kind = 'ppa') as ppa_rows
  from tracks.aips a
  join tracks.aip_periods per on per.id = a.period_id
  join tracks.departments d   on d.id   = a.department_id
  left join tracks.ppas p     on p.aip_id = a.id
 where per.year = 2027
 group by d.code, a.kind, a.status
 order by d.code, a.kind;

commit;
