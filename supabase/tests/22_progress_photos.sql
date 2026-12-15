-- 22_progress_photos.sql — photographs on a progress report (0041).

\set PPA      '''95000000-0000-0000-0000-000000000221'''
\set CHO_PPA  '''95000000-0000-0000-0000-000000000222'''
\set ADMIN    '''11111111-1111-1111-1111-111111111111'''
\set CMO_ENC  '''44444444-4444-4444-4444-444444444444'''
\set CHO_HEAD '''55555555-5555-5555-5555-555555555555'''
\set BUDGET   '''66666666-6666-6666-6666-666666666666'''
\set NOBODY   '''99999999-9999-9999-9999-999999999999'''

insert into tracks.aip_periods (id, year, title, status)
values ('65000000-0000-0000-0000-000000000022', 2079, 'CY 2079 Annual Investment Program', 'approved');
insert into tracks.aips (id, period_id, department_id, kind, status) values
  ('75000000-0000-0000-0000-000000000221', '65000000-0000-0000-0000-000000000022', 'd0000000-0000-0000-0000-000000000001', 'annual', 'accepted'),
  ('75000000-0000-0000-0000-000000000222', '65000000-0000-0000-0000-000000000022', 'd0000000-0000-0000-0000-000000000003', 'annual', 'accepted');
insert into tracks.ppas (id, aip_id, department_id, description, amount_mooe, sector_id, sort_order) values
  (:PPA,     '75000000-0000-0000-0000-000000000221', 'd0000000-0000-0000-0000-000000000001', 'Photos CMO', 1000, '50000000-0000-0000-0000-000000000001', 1),
  (:CHO_PPA, '75000000-0000-0000-0000-000000000222', 'd0000000-0000-0000-0000-000000000003', 'Photos CHO', 1000, '50000000-0000-0000-0000-000000000001', 1);

create function tracks_test.photo(p_ppa text, p_n int) returns text language sql immutable as $$
  select p_ppa || '/00000000-0000-0000-0000-' || lpad(p_n::text, 12, '0') || '.jpg' $$;
create function tracks_test.report(p_ppa text, p_photos text) returns text language sql immutable as $$
  select format('select tracks.record_progress(%L, ''2031-03-31'', 40, ''x'', %L::jsonb)', p_ppa, p_photos) $$;
create function tracks_test.upload(p_name text) returns text language sql immutable as $$
  select format('insert into storage.objects (bucket_id, name) values (''tracks-progress'', %L)', p_name) $$;

-- The report, with and without photos
select tracks_test.login(:CMO_ENC::uuid);
select tracks.record_progress(:PPA, '2031-01-31', 10, 'No photos');
select tracks_test.eq((select percent_complete from tracks.ppa_progress where ppa_id = :PPA and as_of_date = '2031-01-31'),
  10.00::numeric, 'Q1. A report needs no photo');

select tracks.record_progress(:PPA, '2031-02-28', 20, null, jsonb_build_array(
  jsonb_build_object('path', tracks_test.photo(:PPA, 1), 'caption', ' Footing poured '),
  jsonb_build_object('path', tracks_test.photo(:PPA, 2), 'caption', '  ')));
select tracks_test.eq(
  (select string_agg(coalesce(f.caption, '-'), '|' order by f.sort_order) from tracks.ppa_progress_photos f
     join tracks.ppa_progress g on g.id = f.progress_id where g.ppa_id = :PPA and g.as_of_date = '2031-02-28'),
  'Footing poured|-', 'Q2. Photos keep their order, and a blank caption is none');

select tracks.record_progress(:PPA, '2031-02-28', 25, null, jsonb_build_array(
  jsonb_build_object('path', tracks_test.photo(:PPA, 3), 'caption', 'Third')));
select tracks_test.eq(
  (select g.percent_complete::text || ' ' || string_agg(coalesce(f.caption, '-'), '|' order by f.sort_order)
     from tracks.ppa_progress_photos f join tracks.ppa_progress g on g.id = f.progress_id
    where g.ppa_id = :PPA and g.as_of_date = '2031-02-28' group by g.id),
  '25.00 Footing poured|-|Third', 'Q3. Reporting the date again corrects it and adds to its photos');

select tracks_test.throws(tracks_test.report(:PPA,
  format('[{"path":"%s"}]', tracks_test.photo(:CHO_PPA, 9))), 'Q4. A photo filed under another PPA is refused');
select tracks_test.eq((select count(*)::int from tracks.ppa_progress where ppa_id = :PPA and as_of_date = '2031-03-31'),
  0, 'Q5. And the report goes with it: one transaction');
select tracks_test.throws(tracks_test.report(:PPA,
  (select jsonb_agg(jsonb_build_object('path', tracks_test.photo(:PPA, n)))::text from generate_series(20, 30) n)),
  'Q6. Eleven photos at once are refused');
select tracks_test.throws(tracks_test.report(:CHO_PPA, '[]'), 'Q7. An encoder does not report on another office');

-- The file
insert into storage.objects (bucket_id, name) values ('tracks-progress', tracks_test.photo(:PPA, 1));
select tracks_test.eq((select count(*)::int from storage.objects where bucket_id = 'tracks-progress'),
  1, 'Q8. The office uploads under its own PPA');
select tracks_test.throws(tracks_test.upload(tracks_test.photo(:CHO_PPA, 1)), 'Q9. Never under another office''s');
select tracks_test.throws(tracks_test.upload('not-a-uuid/photo.jpg'), 'Q10. Nor under a name that is not a PPA''s');
select tracks_test.eq(tracks.can_write_progress_file('anything else'), false,
  'Q11. A foreign name is answered false, not an error, for the other apps'' sake');
select tracks_test.throws(
  format('update tracks.ppa_progress_photos set caption = ''x'' where path = %L', tracks_test.photo(:PPA, 1)),
  'Q12. A photo on record is not edited');
select tracks_test.logout();

-- Everybody else
select tracks_test.login(:BUDGET::uuid);
select tracks_test.eq((select count(*)::int from tracks.ppa_progress_photos), 3, 'Q13. Budget sees the photos');
select tracks_test.throws(tracks_test.report(:PPA, '[]'), 'Q14. But does not report');
delete from tracks.ppa_progress_photos where path = tracks_test.photo(:PPA, 1);
delete from storage.objects where bucket_id = 'tracks-progress';
select tracks_test.logout();
select tracks_test.login(:CHO_HEAD::uuid);
delete from tracks.ppa_progress_photos where path = tracks_test.photo(:PPA, 1);
delete from storage.objects where bucket_id = 'tracks-progress';
select tracks_test.logout();
select tracks_test.eq((select count(*)::int from tracks.ppa_progress_photos), 3, 'Q15. Nobody outside the office takes one off');
select tracks_test.eq((select count(*)::int from storage.objects where bucket_id = 'tracks-progress'), 1, 'Q16. Nor its file');
select tracks_test.login(:NOBODY::uuid);
select tracks_test.eq((select count(*)::int from tracks.ppa_progress_photos), 0, 'Q17. The uninvited see no photo');
select tracks_test.eq((select count(*)::int from storage.objects where bucket_id = 'tracks-progress'), 0, 'Q18. Nor any file');
select tracks_test.logout();

select tracks_test.login(:ADMIN::uuid);
select tracks.record_progress(:CHO_PPA, '2031-03-31', 5, null, jsonb_build_array(
  jsonb_build_object('path', tracks_test.photo(:CHO_PPA, 5))));
select tracks_test.eq((select count(*)::int from tracks.ppa_progress_photos), 4, 'Q19. City Planning reports for any office');
select tracks_test.logout();

select tracks_test.login(:CMO_ENC::uuid);
delete from tracks.ppa_progress_photos where path = tracks_test.photo(:PPA, 1);
delete from storage.objects where bucket_id = 'tracks-progress' and name = tracks_test.photo(:PPA, 1);
select tracks_test.logout();
select tracks_test.eq((select count(*)::int from tracks.ppa_progress_photos), 3, 'Q20. The office takes its own photo off');
select tracks_test.eq((select count(*)::int from storage.objects where bucket_id = 'tracks-progress'), 0, 'Q21. And its file');

delete from tracks.ppa_progress where as_of_date between '2031-01-01' and '2031-12-31';
select tracks_test.eq((select count(*)::int from tracks.ppa_progress_photos), 0, 'Q22. A photo goes with its report');
drop function tracks_test.photo(text, int);
drop function tracks_test.report(text, text);
drop function tracks_test.upload(text);
delete from tracks.aips where period_id = '65000000-0000-0000-0000-000000000022';
delete from tracks.aip_periods where id = '65000000-0000-0000-0000-000000000022';
