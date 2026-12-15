-- 2026-12-15-remove-sample-data.sql — takes out what
-- 2026-12-15-sample-data-cy2026.sql put in, and nothing else.
--
-- Settings → Data would do it too, but it deletes every document in every year,
-- real ones included. This deletes only:
--   * documents whose every PPA row carries a SAMPLE- reference code (a
--     document holding one real row is left whole, and listed below);
--   * their plans, lines, reviews and versions, and the money against them;
--   * the SAMPLE- ordinance, its enacted limits, and the SAMPLE- council legs;
--   * the "(sample)" profiles, where nothing left on the record names them.
-- If CY 2026 is left with no document, its status goes back to open. The
-- statutory bases stated for CY 2026 are kept: they are a fact about the year,
-- and the planning administrator states them again or edits them.
--
-- audit_logs and ppa_revisions keep their entries, as for every delete.

begin;

create temporary table sample_aips on commit drop as
select a.id
  from tracks.aips a
 where exists (select 1 from tracks.ppas p where p.aip_id = a.id and p.row_kind = 'ppa')
   and not exists (select 1 from tracks.ppas p
                    where p.aip_id = a.id and p.row_kind = 'ppa'
                      and coalesce(p.ref_code, '') not like 'SAMPLE-%');

create temporary table sample_enactments on commit drop as
select id from tracks.budget_enactments where ordinance_no like 'SAMPLE-%';

-- A real plan someone linked to the sample ordinance keeps its lines and loses
-- the link.
update tracks.ppmps set enactment_id = null
 where enactment_id in (select id from sample_enactments)
   and aip_id not in (select id from sample_aips);

delete from tracks.ppmp_versions v using tracks.ppmps m
 where v.ppmp_id = m.id and m.aip_id in (select id from sample_aips);
delete from tracks.ppmp_item_reviews r using tracks.ppmp_items i
 where r.item_id = i.id and i.aip_id in (select id from sample_aips);
delete from tracks.ppmp_items where aip_id in (select id from sample_aips);
delete from tracks.ppmps where aip_id in (select id from sample_aips);

delete from tracks.ppa_budget_adjustments b
 where b.enactment_id in (select id from sample_enactments)
    or b.ppa_id in (select p.id from tracks.ppas p where p.aip_id in (select id from sample_aips));
delete from tracks.budget_enactments where id in (select id from sample_enactments);

delete from tracks.disbursements x using tracks.ppas p
 where x.ppa_id = p.id and p.aip_id in (select id from sample_aips);
delete from tracks.obligations o using tracks.ppas p
 where o.ppa_id = p.id and p.aip_id in (select id from sample_aips);
delete from tracks.allotments al using tracks.ppas p
 where al.ppa_id = p.id and p.aip_id in (select id from sample_aips);

delete from tracks.aip_actions where reference_no like 'SAMPLE-%';

-- Rows, reviews, returns, progress and profile components cascade from here.
delete from tracks.aips where id in (select id from sample_aips);

update tracks.aip_periods per set status = 'open'
 where per.year = 2026
   and not exists (select 1 from tracks.aips a where a.period_id = per.id);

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
end;
$$;

do $$
begin
  perform tracks.write_audit('SAMPLE_DATA_REMOVED', 'aip_periods',
    (select id from tracks.aip_periods where year = 2026), null,
    jsonb_build_object('documents', (select count(*) from sample_aips)),
    'Sample programme removed.');
end;
$$;

-- Documents that still carry a SAMPLE- row beside real ones: left whole.
select d.code, per.year, a.kind,
       count(*) filter (where p.ref_code like 'SAMPLE-%') as sample_rows,
       count(*) filter (where coalesce(p.ref_code, '') not like 'SAMPLE-%') as other_rows
  from tracks.aips a
  join tracks.aip_periods per on per.id = a.period_id
  join tracks.departments d on d.id = a.department_id
  join tracks.ppas p on p.aip_id = a.id and p.row_kind = 'ppa'
 group by d.code, per.year, a.kind, a.id
having count(*) filter (where p.ref_code like 'SAMPLE-%') > 0;

commit;
