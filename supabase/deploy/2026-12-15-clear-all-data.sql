-- 2026-12-15-clear-all-data.sql — DELETES EVERY DOCUMENT IN EVERY YEAR, whoever
-- encoded it, sample and real alike. ONE-OFF: paste it into the SQL Editor.
-- There is no undo.
--
-- The same deletion as Settings → Data (tracks.delete_programme_data), which asks
-- for a signed-in super administrator and so cannot be called from here. Goes:
-- AIPs, supplementals and fund documents with their PPAs, profiles and reviews;
-- allotments, OBRs and disbursements; procurement plans; enacted budgets; council
-- legs; the year's statutory fund bases. Every period returns to Open. The
-- "(sample)" people go too, unless the trail still names them.
--
-- Stays: periods, sectors, departments, statutory funds, people, roles and
-- invitations, and the trail (audit_logs and the revision tables). Nothing outside
-- the tracks schema is touched.
--
-- To see what it will delete first, run this alone:
--   select per.year, d.code, a.kind, a.status, count(p.id) as rows
--     from tracks.aips a
--     join tracks.aip_periods per on per.id = a.period_id
--     join tracks.departments d on d.id = a.department_id
--     left join tracks.ppas p on p.aip_id = a.id
--    group by 1, 2, 3, 4, a.id order by 1, 2;

begin;

create temporary table cleared on commit drop as
select (select count(*) from tracks.aips)                          as documents,
       (select count(*) from tracks.ppas where row_kind = 'ppa')   as ppas,
       (select count(*) from tracks.ppmps)                         as plans,
       (select count(*) from tracks.allotments)                    as allotments,
       (select count(*) from tracks.obligations)                   as obligations,
       (select count(*) from tracks.disbursements)                 as disbursements;

delete from tracks.ppmp_versions       where true;
delete from tracks.ppmp_item_reviews   where true;
delete from tracks.ppmp_items          where true;
delete from tracks.ppmps               where true;
delete from tracks.ppa_budget_adjustments where true;
delete from tracks.budget_enactments   where true;

delete from tracks.disbursements where true;
delete from tracks.obligations   where true;
delete from tracks.allotments    where true;
delete from tracks.aip_actions   where true;

-- ppas cascade from here, and reviews, returns and progress cascade from ppas.
delete from tracks.aips where true;

delete from tracks.statutory_fund_periods where true;

update tracks.aip_periods set status = 'open' where status <> 'open';

-- A sample profile still named somewhere on the record stays; the rest go.
do $$
declare
  v_id uuid;
begin
  for v_id in
    select id from tracks.profiles
     where auth_user_id is null and email like 'sample.%@bayugan.invalid'
  loop
    begin
      delete from tracks.profiles where id = v_id;
    exception when foreign_key_violation then
      null;
    end;
  end loop;

  perform tracks.write_audit('DATA_DELETED', 'aip_periods', null,
    (select to_jsonb(c) from cleared c), null, 'All programme data deleted by SQL script.');
end;
$$;

-- What it deleted, and what is left (0).
select c.*, (select count(*) from tracks.aips) as documents_left from cleared c;

commit;
