-- 21_submit_to_head.sql — an encoder submits their rows to the head (0040).
--
-- Self-contained: its own year, its own people, in the CAgrO.

\set U_HEAD   '''21000000-0000-0000-0000-000000000001'''
\set U_A      '''21000000-0000-0000-0000-000000000002'''
\set U_B      '''21000000-0000-0000-0000-000000000003'''
\set P_A      '''21300000-0000-0000-0000-000000000002'''
\set P_B      '''21300000-0000-0000-0000-000000000003'''
\set CHO_HEAD '''55555555-5555-5555-5555-555555555555'''
\set STAFF    '''22222222-2222-2222-2222-222222222222'''
\set CAGRO    '''d0000000-0000-0000-0000-000000000004'''
\set T_PERIOD '''21100000-0000-0000-0000-000000000001'''
\set T_AIP    '''21200000-0000-0000-0000-000000000001'''

insert into auth.users (id, email, raw_user_meta_data) values
  (:U_HEAD, 'thead@bayugan.gov.ph', '{}'), (:U_A, 'tenca@bayugan.gov.ph', '{}'),
  (:U_B, 'tencb@bayugan.gov.ph', '{}');
insert into tracks.profiles (id, auth_user_id, email, full_name, global_role) values
  ('21300000-0000-0000-0000-000000000001', :U_HEAD, 'thead@bayugan.gov.ph', 'T Head', 'user'),
  (:P_A, :U_A, 'tenca@bayugan.gov.ph', 'T Ana', 'user'),
  (:P_B, :U_B, 'tencb@bayugan.gov.ph', 'T Ben', 'user');
insert into tracks.user_roles (profile_id, role, department_id) values
  ('21300000-0000-0000-0000-000000000001', 'dept_head', :CAGRO),
  (:P_A, 'dept_encoder', :CAGRO), (:P_B, 'dept_encoder', :CAGRO);
insert into tracks.aip_periods (id, year, title, status)
values (:T_PERIOD, 2078, 'CY 2078 Annual Investment Program', 'open');
insert into tracks.aips (id, period_id, department_id, kind, status)
values (:T_AIP, :T_PERIOD, :CAGRO, 'annual', 'draft');

-- What the current request reads of this AIP, in order.
create function tracks_test.t_rows() returns text language sql as $$
  select coalesce(string_agg(description, ', ' order by sort_order), '') from tracks.ppas
   where aip_id = '21200000-0000-0000-0000-000000000001';
$$;
-- One row's head-stage standing, read as the owner.
create function tracks_test.t_status(p text) returns text language sql security definer as $$
  select dept_status from tracks.v_ppa_rows
   where aip_id = '21200000-0000-0000-0000-000000000001' and description = p;
$$;
create function tracks_test.t_id(p text) returns uuid language sql security definer as $$
  select id from tracks.ppas
   where aip_id = '21200000-0000-0000-0000-000000000001' and description = p;
$$;
grant execute on function tracks_test.t_rows(), tracks_test.t_status(text), tracks_test.t_id(text)
  to authenticated;

-- T1. Private until submitted ------------------------------------------------
select tracks_test.login(:U_A::uuid);
select tracks.insert_ppa_row(:T_AIP::uuid, 1, 'header', 'A heading');
select tracks.insert_ppa_row(:T_AIP::uuid, 2, 'ppa', 'A1', p_amount_mooe => 100, p_sector_id => '50000000-0000-0000-0000-000000000001');
select tracks.insert_ppa_row(:T_AIP::uuid, 3, 'ppa', 'A2', p_amount_mooe => 200, p_sector_id => '50000000-0000-0000-0000-000000000001');
select tracks_test.logout();
select tracks_test.login(:U_B::uuid);
select tracks.insert_ppa_row(:T_AIP::uuid, 4, 'ppa', 'B1', p_amount_mooe => 1000, p_sector_id => '50000000-0000-0000-0000-000000000001');
insert into tracks.ppas (aip_id, department_id, description, amount_mooe, sort_order, created_by,
                         submitted_to_head_at, sector_id)
values (:T_AIP, :CAGRO, 'B2', 1, 5, :P_B, now(), (select id from tracks.sectors order by code limit 1));
select tracks_test.logout();
select tracks_test.ok((select bool_and(submitted_to_head_at is null) from tracks.ppas where aip_id = :T_AIP::uuid),
  'T1a. An encoder''s row starts private, whatever the insert claimed');

select tracks_test.login(:U_HEAD::uuid);
select tracks_test.eq(tracks_test.t_rows(), '', 'T1b. The head reads none of it');
select tracks_test.eq(
  (select string_agg(author_name || ' ' || row_count || ' ' || can_bring_in, ', ')
     from tracks.ppas_not_submitted(:T_AIP::uuid)),
  'T Ana 3 false, T Ben 2 false', 'T1c. but is told whose rows are outstanding, and how many');
select tracks_test.raises(format('select tracks.review_ppa(%L, ''approved'')', tracks_test.t_id('A1')),
  '42501', 'has not submitted this row', 'T1d. cannot decide on a row that was not submitted');
select tracks_test.ok(not tracks.can_edit_ppa(tracks_test.t_id('A1')), 'T1e. nor edit it');
select tracks_test.raises(format('select tracks.submit_aip(%L)', :T_AIP),
  '23514', '5 row(s) are still with the encoders', 'T1f. nor submit the AIP without it');
select tracks_test.raises(format('select tracks.submit_ppas_to_head(%L)', :T_AIP),
  '23514', 'nothing to submit', 'T1g. nor bring in rows whose encoder is still there');
select tracks_test.logout();

select tracks_test.login(:U_B::uuid);
select tracks_test.eq((select count(*)::int from tracks.ppas_not_submitted(:T_AIP::uuid)), 0,
  'T1h. An encoder is not told what a colleague has outstanding');
select tracks_test.raises(format('update tracks.ppas set submitted_to_head_at = now() where id = %L',
  tracks_test.t_id('B1')), '42501', 'from its AIP', 'T1i. The stamp cannot be written directly');
select tracks_test.logout();

-- T2. Submitted --------------------------------------------------------------
select tracks_test.login(:U_A::uuid);
select tracks_test.eq(tracks.submit_ppas_to_head(:T_AIP::uuid), 3, 'T2a. An encoder submits all their rows at once');
select tracks_test.ok(not tracks.can_edit_ppa(tracks_test.t_id('A1'))
  and not tracks.can_edit_row(tracks_test.t_id('A heading')), 'T2b. after which they cannot edit them');
delete from tracks.ppas where description in ('A1', 'A heading') and aip_id = :T_AIP::uuid;
select tracks_test.eq(tracks_test.t_rows(), 'A heading, A1, A2', 'T2c. nor delete them, and still read them');
select tracks_test.logout();

select tracks_test.login(:U_HEAD::uuid);
select tracks_test.eq(tracks_test.t_rows(), 'A heading, A1, A2', 'T2d. The head reads that encoder''s rows and nobody else''s');
select tracks_test.eq((select total_amount from tracks.v_aip_totals where aip_id = :T_AIP::uuid),
  300.00::numeric, 'T2e. and the total is over them');
select tracks_test.ok(tracks.can_edit_ppa(tracks_test.t_id('A1')), 'T2f. and may correct them');
select tracks_test.logout();

select tracks_test.login(:CHO_HEAD::uuid);
select tracks_test.raises(format('select tracks.submit_ppas_to_head(%L)', :T_AIP),
  '42501', 'Only this office', 'T2g. Another office submits nothing here');
select tracks_test.eq((select count(*)::int from tracks.ppas_not_submitted(:T_AIP::uuid)), 0,
  'T2h. and is told nothing');
select tracks_test.logout();
select tracks_test.login(:STAFF::uuid);
select tracks_test.throws(format('select tracks.submit_ppas_to_head(%L)', :T_AIP),
  'T2i. Nor does City Planning');
select tracks_test.logout();

-- T3. Taken back -------------------------------------------------------------
select tracks_test.login(:U_B::uuid);
select tracks_test.throws(format('select tracks.take_back_ppas(%L, %L)', :T_AIP, tracks_test.t_id('A1')),
  'T3a. One encoder cannot take back another''s row');
select tracks_test.logout();
select tracks_test.login(:U_A::uuid);
select tracks_test.eq(tracks.take_back_ppas(:T_AIP::uuid, tracks_test.t_id('A1')), 1, 'T3b. An undecided row is taken back');
select tracks_test.ok(tracks.can_edit_ppa(tracks_test.t_id('A1')), 'T3c. and is theirs to edit again');
select tracks.submit_ppas_to_head(:T_AIP::uuid);
select tracks_test.logout();

-- T4. Returned, corrected, submitted again -----------------------------------
select tracks_test.login(:U_HEAD::uuid);
select tracks.review_ppa(tracks_test.t_id('A1'), 'returned', 'Wrong amount.');
select tracks.review_ppa(tracks_test.t_id('A2'), 'approved');
select tracks_test.logout();
select tracks_test.login(:U_A::uuid);
select tracks_test.ok(tracks.can_edit_ppa(tracks_test.t_id('A1')) and not tracks.can_edit_ppa(tracks_test.t_id('A2')),
  'T4a. Only the returned row opens to its encoder');
select tracks_test.raises(format('select tracks.take_back_ppas(%L, %L)', :T_AIP, tracks_test.t_id('A2')),
  '23514', 'already decided', 'T4b. An approved row cannot be taken back');
update tracks.ppas set amount_mooe = 150 where id = tracks_test.t_id('A1');
select tracks_test.eq(tracks_test.t_status('A1'), 'returned', 'T4c. Correcting it does not answer the return');
select tracks_test.eq(tracks.submit_ppas_to_head(:T_AIP::uuid), 1, 'T4d. Submitting does, for that row alone');
select tracks_test.eq(tracks_test.t_status('A1') || ' ' || tracks_test.t_status('A2'), 'pending approved',
  'T4e. It waits for the head again, and the approval beside it stands');
select tracks_test.ok(not tracks.can_edit_ppa(tracks_test.t_id('A1')), 'T4f. and is locked again');
select tracks_test.logout();
select tracks_test.login(:U_HEAD::uuid);
select tracks_test.eq((select dept_remarks from tracks.v_ppa_rows where id = tracks_test.t_id('A1')),
  'Wrong amount.', 'T4g. The head still reads what they asked for');
select tracks.review_ppa(tracks_test.t_id('A1'), 'approved');
select tracks_test.logout();

-- T5. An encoder who has left ------------------------------------------------
update tracks.user_roles set status = 'inactive' where profile_id = :P_B::uuid;
select tracks_test.login(:U_HEAD::uuid);
select tracks_test.ok((select can_bring_in from tracks.ppas_not_submitted(:T_AIP::uuid)),
  'T5a. Rows left by somebody who no longer encodes here are marked');
select tracks_test.eq(tracks.submit_ppas_to_head(:T_AIP::uuid), 2, 'T5b. and the head brings them in');
select tracks.insert_ppa_row(:T_AIP::uuid, 9, 'ppa', 'H1', p_amount_mooe => 5, p_sector_id => '50000000-0000-0000-0000-000000000001');
select tracks_test.eq(tracks_test.t_rows(), 'A heading, A1, A2, B1, B2, H1', 'T5c. The head''s own row needs no submitting');
select tracks.review_ppa(id, 'approved') from tracks.ppas
  where aip_id = :T_AIP::uuid and description in ('B1', 'B2', 'H1');
select tracks.submit_aip(:T_AIP::uuid);
select tracks_test.logout();

-- T6. Past the draft ---------------------------------------------------------
select tracks_test.login(:U_A::uuid);
select tracks_test.throws(format('select tracks.take_back_ppas(%L)', :T_AIP), 'T6a. Nothing comes back from a submitted AIP');
select tracks_test.logout();
select tracks_test.login(:STAFF::uuid);
select tracks_test.eq(tracks_test.t_rows(), 'A heading, A1, A2, B1, B2, H1', 'T6b. City Planning reads all of it');
select tracks.review_ppa(tracks_test.t_id('A1'), 'returned', 'Check the reference code.');
select tracks_test.logout();
select tracks_test.login(:U_A::uuid);
select tracks_test.ok(tracks.can_edit_ppa(tracks_test.t_id('A1')),
  'T6c. A row City Planning returned opens to its encoder as before');
select tracks_test.logout();

delete from tracks.aips where id = :T_AIP::uuid;
delete from tracks.aip_periods where id = :T_PERIOD::uuid;
drop function tracks_test.t_rows();
drop function tracks_test.t_status(text);
drop function tracks_test.t_id(text);
