-- 19_allotment_gate.sql — money is allotted only against an approved programme (0039).

\set G_PERIOD '''65000000-0000-0000-0000-000000000019'''
\set G_AIP    '''75000000-0000-0000-0000-000000000019'''
\set G_PPA    '''95000000-0000-0000-0000-000000000019'''
\set CMO      '''d0000000-0000-0000-0000-000000000001'''
\set PUBLIC   '''50000000-0000-0000-0000-000000000001'''
\set BUDGET   '''66666666-6666-6666-6666-666666666666'''

insert into tracks.aip_periods (id, year, title, status)
values (:G_PERIOD, 2078, 'CY 2078 Annual Investment Program', 'open');
insert into tracks.aips (id, period_id, department_id, kind, status)
values (:G_AIP, :G_PERIOD, :CMO, 'annual', 'submitted');
insert into tracks.ppas (id, aip_id, department_id, description, amount_mooe, sector_id, sort_order)
values (:G_PPA, :G_AIP, :CMO, 'Gate', 1000, :PUBLIC, 1);

create function tracks_test.allot(p_ppa text) returns text language sql as $$
  select format('insert into tracks.allotments (ppa_id, amount, allotment_date, reference_no)
                 values (%L, 100, ''2078-01-05'', ''GATE'')', p_ppa) $$;

select tracks_test.login(:BUDGET::uuid);
select tracks_test.throws(tracks_test.allot(:G_PPA), 'G1. Nothing is allotted while the year is being encoded');
select tracks_test.logout();

update tracks.aips set status = 'accepted' where id = :G_AIP::uuid;
update tracks.aip_periods set status = 'for_council' where id = :G_PERIOD::uuid;
select tracks_test.login(:BUDGET::uuid);
select tracks_test.throws(tracks_test.allot(:G_PPA), 'G2. Nor while the Council still has it, accepted or not');
select tracks_test.logout();

update tracks.aip_periods set status = 'approved' where id = :G_PERIOD::uuid;
update tracks.aips set status = 'submitted' where id = :G_AIP::uuid;
select tracks_test.login(:BUDGET::uuid);
select tracks_test.throws(tracks_test.allot(:G_PPA), 'G3. Nor against an unaccepted document in an approved year');
select tracks_test.logout();

update tracks.aips set status = 'accepted' where id = :G_AIP::uuid;
select tracks_test.login(:BUDGET::uuid);
insert into tracks.allotments (ppa_id, amount, allotment_date, reference_no)
values (:G_PPA, 100, '2078-01-05', 'GATE');
select tracks_test.eq((select allotted from tracks.v_ppa_financials where ppa_id = :G_PPA::uuid),
  100.00::numeric, 'G4. Approved and accepted: Budget allots');
select tracks_test.logout();

update tracks.aip_periods set status = 'for_council' where id = :G_PERIOD::uuid;
select tracks_test.login(:BUDGET::uuid);
select tracks_test.throws(
  format('update tracks.allotments set amount = 200 where ppa_id = %L', :G_PPA),
  'G5. An amount cannot be raised once the year has gone back');
update tracks.allotments set reference_no = 'GATE-2' where ppa_id = :G_PPA::uuid;
delete from tracks.allotments where ppa_id = :G_PPA::uuid and reference_no = 'GATE-2';
select tracks_test.eq((select count(*)::int from tracks.allotments where ppa_id = :G_PPA::uuid),
  0, 'G6. But a reference is still corrected, and a mistake still removed');
select tracks_test.logout();

delete from tracks.aips where id = :G_AIP::uuid;
delete from tracks.aip_periods where id = :G_PERIOD::uuid;
drop function tracks_test.allot(text);
