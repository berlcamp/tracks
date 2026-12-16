-- 24_notifications.sql: who the bell tells what (0043).
--
-- Self-contained: its own year, its own people, in the CAgrO.

\set U_HEAD   '''24000000-0000-0000-0000-000000000001'''
\set U_A      '''24000000-0000-0000-0000-000000000002'''
\set U_B      '''24000000-0000-0000-0000-000000000003'''
\set P_HEAD   '''24300000-0000-0000-0000-000000000001'''
\set P_A      '''24300000-0000-0000-0000-000000000002'''
\set P_B      '''24300000-0000-0000-0000-000000000003'''
\set ADMIN    '''11111111-1111-1111-1111-111111111111'''
\set STAFF    '''22222222-2222-2222-2222-222222222222'''
\set CHO_HEAD '''55555555-5555-5555-5555-555555555555'''
\set BUDGET   '''66666666-6666-6666-6666-666666666666'''
\set CAGRO    '''d0000000-0000-0000-0000-000000000004'''
\set N_PERIOD '''24100000-0000-0000-0000-000000000001'''
\set N_AIP    '''24200000-0000-0000-0000-000000000001'''
\set SECTOR   '''50000000-0000-0000-0000-000000000001'''

select tracks_test.logout();
insert into auth.users (id, email, raw_user_meta_data) values
  (:U_HEAD, 'nhead@bayugan.gov.ph', '{}'), (:U_A, 'nenca@bayugan.gov.ph', '{}'),
  (:U_B, 'nencb@bayugan.gov.ph', '{}');
insert into tracks.profiles (id, auth_user_id, email, full_name, global_role) values
  (:P_HEAD, :U_HEAD, 'nhead@bayugan.gov.ph', 'N Head', 'user'),
  (:P_A, :U_A, 'nenca@bayugan.gov.ph', 'N Ana', 'user'),
  (:P_B, :U_B, 'nencb@bayugan.gov.ph', 'N Ben', 'user');
insert into tracks.user_roles (profile_id, role, department_id) values
  (:P_HEAD, 'dept_head', :CAGRO), (:P_A, 'dept_encoder', :CAGRO), (:P_B, 'dept_encoder', :CAGRO);
insert into tracks.aip_periods (id, year, title, status)
values (:N_PERIOD, 2079, 'CY 2079 Annual Investment Program', 'open');
insert into tracks.aips (id, period_id, department_id, kind, status)
values (:N_AIP, :N_PERIOD, :CAGRO, 'annual', 'draft');

-- What the bell says about this year, in the order it happened.
create function tracks_test.n_bell(p_unread_only boolean default false) returns text
language sql as $$
  select coalesce(string_agg(kind || coalesce(' ' || nullif(item_count, 0), '')
                             || coalesce(' [' || detail || ']', ''), ', ' order by at), '')
    from tracks.my_notifications(100)
   where year = 2079 and (unread or not p_unread_only);
$$;
create function tracks_test.n_id(p text) returns uuid language sql security definer as $$
  select id from tracks.ppas
   where aip_id = '24200000-0000-0000-0000-000000000001' and description = p;
$$;
grant execute on function tracks_test.n_bell(boolean), tracks_test.n_id(text) to authenticated;

-- N1. From the encoder to the head ------------------------------------------
select tracks_test.login(:U_A::uuid);
select tracks.insert_ppa_row(:N_AIP::uuid, 1, 'ppa', 'A1', p_amount_mooe => 100, p_sector_id => :SECTOR);
select tracks.insert_ppa_row(:N_AIP::uuid, 2, 'ppa', 'A2', p_amount_mooe => 200, p_sector_id => :SECTOR);
select tracks.submit_ppas_to_head(:N_AIP::uuid);
select tracks_test.eq(tracks_test.n_bell(), '', 'N1a. Nobody is told of what they did themselves');
select tracks_test.logout();
select tracks_test.login(:U_HEAD::uuid);
select tracks_test.eq(tracks_test.n_bell(), 'PPAS_SUBMITTED_TO_HEAD 2', 'N1b. The head is told rows were submitted, and how many');
select tracks_test.logout();
select tracks_test.login(:U_B::uuid);
select tracks_test.eq(tracks_test.n_bell(), '', 'N1c. A colleague is not');
select tracks_test.logout();
select tracks_test.login(:STAFF::uuid);
select tracks_test.eq(tracks_test.n_bell(), '', 'N1d. Nor is City Planning, about a draft');
select tracks_test.logout();

-- N2. The head's reading -----------------------------------------------------
select tracks_test.login(:U_HEAD::uuid);
select tracks.review_ppa(tracks_test.n_id('A1'), 'returned', 'Check the amount');
select tracks_test.logout();
select tracks_test.login(:U_A::uuid);
select tracks_test.eq(tracks_test.n_bell(), 'PPA_RETURNED_BY_HEAD 1 [Check the amount]',
  'N2a. The encoder is told their row was returned, and why');
select tracks_test.eq((select item from tracks.my_notifications() where year = 2079), 'A1', 'N2b. and which');
update tracks.ppas set amount_mooe = 150 where id = tracks_test.n_id('A1');
select tracks.submit_ppas_to_head(:N_AIP::uuid);
select tracks.mark_notifications_seen(now());
select tracks_test.eq(tracks_test.n_bell(true), '', 'N2c. Looking at the list leaves nothing new');
select tracks_test.eq(tracks_test.n_bell(), 'PPA_RETURNED_BY_HEAD 1 [Check the amount]', 'N2d. and takes nothing away');
select tracks_test.logout();
select tracks_test.login(:U_HEAD::uuid);
select tracks_test.ok(tracks_test.n_bell(true) <> '', 'N2e. What one person has seen is still new to another');
select tracks.review_ppa(tracks_test.n_id('A1'), 'approved');
select tracks.review_ppa(tracks_test.n_id('A2'), 'approved');
select tracks.submit_aip(:N_AIP::uuid);
select tracks_test.logout();
select tracks_test.login(:U_A::uuid);
select tracks_test.eq(tracks_test.n_bell(true), 'PPA_APPROVED_BY_HEAD 2, AIP_SUBMITTED',
  'N2f. Approvals in one sitting are one notification');
select tracks_test.logout();
select tracks_test.login(:U_B::uuid);
select tracks_test.eq(tracks_test.n_bell(), 'AIP_SUBMITTED', 'N2g. A colleague hears of the document, not of another''s rows');
select tracks_test.logout();

-- N3. City Planning ------------------------------------------------------------
select tracks_test.login(:CHO_HEAD::uuid);
select tracks_test.eq(tracks_test.n_bell(), '', 'N3a. Another office hears nothing');
select tracks_test.logout();
select tracks_test.login(:STAFF::uuid);
select tracks_test.eq(tracks_test.n_bell(), 'AIP_SUBMITTED', 'N3b. The sector officer is told of a submission');
update tracks.ppas set amount_mooe = 250 where id = tracks_test.n_id('A2');
select tracks.review_ppa(tracks_test.n_id('A1'), 'returned', 'Schedule');
select tracks_test.logout();
select tracks_test.login(:U_HEAD::uuid);
select tracks.mark_notifications_seen('2000-01-01');
select tracks_test.ok(tracks_test.n_bell(true) like '%PPA_EDITED 1, PPA_RETURNED_BY_PLANNING 1 [Schedule]',
  'N3c. The head is told City Planning changed one row and returned another');
select tracks_test.logout();
select tracks_test.login(:U_A::uuid);
select tracks_test.ok(tracks_test.n_bell(true) like '%PPA_EDITED 1, PPA_RETURNED_BY_PLANNING 1 [Schedule]',
  'N3d. and so is the encoder who wrote them');
select tracks.resolve_return(tracks_test.n_id('A1'));
select tracks_test.logout();
select tracks_test.login(:STAFF::uuid);
select tracks_test.eq(tracks_test.n_bell(), 'AIP_SUBMITTED, PPA_RETURN_RESOLVED 1', 'N3e. City Planning is told of the correction');
select tracks.reopen_aip(:N_AIP::uuid, 'Wrong file');
select tracks_test.logout();
select tracks_test.login(:U_B::uuid);
select tracks_test.eq(tracks_test.n_bell(), 'AIP_SUBMITTED, AIP_REOPENED [Wrong file]', 'N3f. The whole office is told its AIP came back');
select tracks_test.logout();

-- N4. The year ------------------------------------------------------------------
select tracks_test.login(:ADMIN::uuid);
select tracks.set_period_status(:N_PERIOD::uuid, 'for_council');
select tracks_test.logout();
select tracks_test.login(:BUDGET::uuid);
select tracks_test.eq(tracks_test.n_bell(), '', 'N4a. Budget is not told each step to the Council');
select tracks_test.logout();
select tracks_test.login(:ADMIN::uuid);
select tracks.set_period_status(:N_PERIOD::uuid, 'approved');
select tracks_test.logout();
select tracks_test.login(:BUDGET::uuid);
select tracks_test.eq(tracks_test.n_bell(), 'PERIOD_STATUS [approved]', 'N4b. but is told when the programme is approved');
select tracks_test.logout();

-- N5. What was seen is each person's own, by role and office -------------------------
select tracks_test.login(:U_A::uuid);
select tracks.mark_notifications_seen('2999-01-01');
select tracks_test.ok((select bool_and(seen_until <= now()) and count(*) = 1 from tracks.notification_reads),
  'N5a. Nobody reads another''s mark, and it cannot be set ahead of time');
select tracks_test.throws('insert into tracks.notification_reads values (tracks.current_profile_id(), ''x'', now())',
  'N5b. nor written directly');
select tracks.mark_notifications_seen('2000-01-01');
select tracks_test.eq(tracks_test.n_bell(true), '', 'N5c. nor does it move back');
select tracks_test.logout();
update tracks.user_roles set role = 'dept_head' where profile_id = :P_A;
select tracks_test.login(:U_A::uuid);
select tracks_test.ok(tracks_test.n_bell(true) like '%PPA_RETURNED_BY_PLANNING 1 [Schedule]%',
  'N5d. A new role reads its own list, not yet seen');
select tracks_test.logout();
