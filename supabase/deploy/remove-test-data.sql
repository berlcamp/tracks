-- remove-test-data.sql — takes out TEST entries, and nothing else. Run it in the SQL
-- Editor as often as you like; with nothing marked TEST it changes nothing. No undo.
--
-- WHAT COUNTS AS A TEST ENTRY
--   * a row whose AIP Ref. Code starts "TEST-", or whose description starts with the
--     word TEST ("TEST - Conduct of workshops"). Capitals do not matter.
--   * an allotment, OBR, DV, ordinance or council leg whose number starts "TEST-".
--
-- WHAT GOES: those rows, with their reviews, profile, procurement lines, enacted limits,
-- money and progress reports. A document left with no row at all is deleted too, so its
-- office can start it again. One that still holds other rows stays, with its status.
--
-- WHAT STAYS: every other row and document, an empty document nobody put a TEST row in,
-- the year's status (set that on the Consolidated AIP page), people, settings and the
-- trail. Photos on a deleted progress report leave the app; their files stay in the
-- private tracks-progress bucket.
--
-- It stops and changes nothing if a payment not marked TEST is recorded against a TEST
-- obligation: remove or mark that payment first.
--
-- TO SEE WHAT IT WILL DELETE FIRST, run this alone:
--   select per.year, d.code, a.kind, a.status, p.ref_code, p.description, p.amount_total
--     from tracks.ppas p
--     join tracks.aips a          on a.id = p.aip_id
--     join tracks.aip_periods per on per.id = a.period_id
--     join tracks.departments d   on d.id = a.department_id
--    where p.ref_code ilike 'TEST-%' or p.description ~* '^\s*TEST\M'
--    order by 1, 2, p.sort_order;

begin;

create temporary table test_rows on commit drop as
select id, aip_id from tracks.ppas
 where ref_code ilike 'TEST-%' or description ~* '^\s*TEST\M';

create temporary table test_enactments on commit drop as
select id from tracks.budget_enactments where ordinance_no ilike 'TEST-%';

create temporary table removed (entry text, how_many bigint) on commit drop;

-- Money first: it is ON DELETE RESTRICT against the row, and a payment against its OBR.
with gone as (delete from tracks.disbursements
  where ppa_id in (select id from test_rows) or dv_no ilike 'TEST-%' returning 1)
insert into removed select 'disbursements', count(*) from gone;
with gone as (delete from tracks.obligations
  where ppa_id in (select id from test_rows) or obr_no ilike 'TEST-%' returning 1)
insert into removed select 'obligations', count(*) from gone;
with gone as (delete from tracks.allotments
  where ppa_id in (select id from test_rows) or reference_no ilike 'TEST-%' returning 1)
insert into removed select 'allotments', count(*) from gone;

-- Procurement lines and enacted limits are RESTRICT too. A real plan linked to a TEST
-- ordinance keeps its lines and loses the link.
with gone as (delete from tracks.ppmp_items
  where ppa_id in (select id from test_rows) returning 1)
insert into removed select 'procurement lines', count(*) from gone;
update tracks.ppmps set enactment_id = null
 where enactment_id in (select id from test_enactments);
delete from tracks.ppa_budget_adjustments
 where ppa_id in (select id from test_rows)
    or enactment_id in (select id from test_enactments);
with gone as (delete from tracks.budget_enactments
  where id in (select id from test_enactments) returning 1)
insert into removed select 'ordinances', count(*) from gone;
with gone as (delete from tracks.aip_actions where reference_no ilike 'TEST-%' returning 1)
insert into removed select 'council legs', count(*) from gone;

-- Reviews, returns, profiles and progress reports go with the row.
with gone as (delete from tracks.ppas where id in (select id from test_rows) returning 1)
insert into removed select 'rows', count(*) from gone;
with gone as (delete from tracks.aips a
  where a.id in (select aip_id from test_rows)
    and not exists (select 1 from tracks.ppas p where p.aip_id = a.id) returning 1)
insert into removed select 'documents left empty', count(*) from gone;

do $$
begin
  if exists (select 1 from removed where how_many > 0) then
    perform tracks.write_audit('TEST_DATA_REMOVED', 'aip_periods', null, null,
      (select jsonb_object_agg(entry, how_many) from removed), 'TEST entries removed by SQL script.');
  end if;
end;
$$;

-- What it deleted.
select entry, how_many from removed;

commit;
