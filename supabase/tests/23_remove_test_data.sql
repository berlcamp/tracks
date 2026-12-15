-- 23_remove_test_data.sql — supabase/deploy/remove-test-data.sql takes out TEST entries
-- and leaves every other one.

\set T_PERIOD '''65000000-0000-0000-0000-000000000023'''
\set T_TEST   '''75000000-0000-0000-0000-000000000231'''
\set T_MIXED  '''75000000-0000-0000-0000-000000000232'''
\set T_EMPTY  '''75000000-0000-0000-0000-000000000233'''
\set CMO      '''d0000000-0000-0000-0000-000000000001'''
\set CHO      '''d0000000-0000-0000-0000-000000000003'''
\set PUBLIC   '''50000000-0000-0000-0000-000000000001'''

insert into tracks.aip_periods (id, year, title, status)
values (:T_PERIOD, 2080, 'CY 2080 Annual Investment Program', 'approved');
insert into tracks.aips (id, period_id, department_id, kind, supplemental_no, status) values
  (:T_TEST,  :T_PERIOD, :CMO, 'annual', null, 'accepted'),
  (:T_MIXED, :T_PERIOD, :CHO, 'annual', null, 'accepted'),
  (:T_EMPTY, :T_PERIOD, :CHO, 'supplemental', 1, 'draft');
insert into tracks.ppas (id, aip_id, department_id, ref_code, description, amount_mooe, sector_id, sort_order) values
  ('95000000-0000-0000-0000-000000000231', :T_TEST,  :CMO, 'test-cmo-01', 'Workshops',            1000, :PUBLIC, 1),
  ('95000000-0000-0000-0000-000000000232', :T_TEST,  :CMO, null,          'TEST - No code',       1000, :PUBLIC, 2),
  ('95000000-0000-0000-0000-000000000233', :T_MIXED, :CHO, 'TEST-CHO-01', 'Test row',             1000, :PUBLIC, 1),
  ('95000000-0000-0000-0000-000000000234', :T_MIXED, :CHO, '3000-1',      'Testing kits for TB',  1000, :PUBLIC, 2),
  ('95000000-0000-0000-0000-000000000235', :T_MIXED, :CHO, 'LATEST-01',   'Contest for schools',  1000, :PUBLIC, 3);
insert into tracks.allotments (ppa_id, amount, allotment_date, reference_no) values
  ('95000000-0000-0000-0000-000000000231', 1000, '2080-01-05', 'ARO-9'),
  ('95000000-0000-0000-0000-000000000234', 1000, '2080-01-05', 'ARO-10'),
  ('95000000-0000-0000-0000-000000000234', 5,    '2080-01-06', 'TEST-ARO-01');
insert into tracks.obligations (id, ppa_id, amount, obligation_date, obr_no) values
  ('a5000000-0000-0000-0000-000000000231', '95000000-0000-0000-0000-000000000231', 500, '2080-02-05', 'OBR-9'),
  ('a5000000-0000-0000-0000-000000000234', '95000000-0000-0000-0000-000000000234', 500, '2080-02-05', 'OBR-10');
insert into tracks.disbursements (ppa_id, obligation_id, amount, disbursement_date, dv_no) values
  ('95000000-0000-0000-0000-000000000231', 'a5000000-0000-0000-0000-000000000231', 200, '2080-03-05', 'DV-9'),
  ('95000000-0000-0000-0000-000000000234', 'a5000000-0000-0000-0000-000000000234', 200, '2080-03-05', 'DV-10');
insert into tracks.ppa_progress (ppa_id, as_of_date, percent_complete) values
  ('95000000-0000-0000-0000-000000000231', '2080-03-31', 35);
create temporary table t_before as
select (select count(*) from tracks.ppas) as rows, (select count(*) from tracks.aips) as documents,
       (select count(*) from tracks.profiles) as people;

\ir ../deploy/remove-test-data.sql

select tracks_test.eq(
  (select string_agg(description, '|' order by sort_order) from tracks.ppas where aip_id = :T_MIXED),
  'Testing kits for TB|Contest for schools',
  'T1. A real row stays, "Testing" and "LATEST-" included');
select tracks_test.eq((select count(*)::int from tracks.aips where id = :T_TEST), 0,
  'T2. A document of nothing but TEST rows goes');
select tracks_test.eq((select count(*)::int from tracks.aips where id in (:T_MIXED, :T_EMPTY)), 2,
  'T3. One with a real row stays, and so does an empty one nobody tested in');
select tracks_test.eq(
  (select (select string_agg(reference_no, ',') from tracks.allotments where allotment_date between '2080-01-01' and '2080-12-31')
    || ' ' || (select string_agg(obr_no, ',') from tracks.obligations where obligation_date between '2080-01-01' and '2080-12-31')
    || ' ' || (select string_agg(dv_no, ',') from tracks.disbursements where disbursement_date between '2080-01-01' and '2080-12-31')),
  'ARO-10 OBR-10 DV-10', 'T4. The money on a TEST row goes, whatever its number, and TEST money goes from a real row');
select tracks_test.eq((select count(*)::int from tracks.ppa_progress where as_of_date = '2080-03-31'), 0,
  'T5. Its progress report goes with it');
select tracks_test.eq((select status from tracks.aip_periods where id = :T_PERIOD), 'approved',
  'T6. The year''s status is left as it was');
select tracks_test.eq(
  (select (b.rows - (select count(*) from tracks.ppas)) || ' ' || (b.documents - (select count(*) from tracks.aips))
     || ' ' || (b.people - (select count(*) from tracks.profiles)) from t_before b),
  '3 1 0', 'T7. Three rows and one document in all, and no person');
select tracks_test.ok(exists (select 1 from tracks.audit_logs where action = 'TEST_DATA_REMOVED'),
  'T8. The removal is in the audit log');

delete from tracks.disbursements where disbursement_date between '2080-01-01' and '2080-12-31';
delete from tracks.obligations where obligation_date between '2080-01-01' and '2080-12-31';
delete from tracks.allotments where allotment_date between '2080-01-01' and '2080-12-31';
delete from tracks.aips where period_id = :T_PERIOD;
delete from tracks.aip_periods where id = :T_PERIOD;
drop table t_before;
