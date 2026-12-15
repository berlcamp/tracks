-- 17_private_drafts.sql — a draft is its author's, and its head's (0035).
--
-- While an AIP is a draft, an encoder reads the rows they wrote, the head reads
-- every row submitted to them (0040, 21_submit_to_head.sql), a row with no author is read by the office, and
-- nobody else reads any of it: not another encoder, not another office, not
-- City Planning, not Budget. Once it is submitted everyone reads it again, and
-- a reopened AIP is a draft, and private, again.
--
-- Self-contained: its own period, its own office's people, its own rows.

\set PLAN_STAFF '''22222222-2222-2222-2222-222222222222'''
\set BUDGET     '''66666666-6666-6666-6666-666666666666'''
\set P_HEAD     '''17000000-0000-0000-0000-000000000001'''
\set P_ENC_A    '''17000000-0000-0000-0000-000000000002'''
\set P_ENC_B    '''17000000-0000-0000-0000-000000000003'''
\set CHO        '''d0000000-0000-0000-0000-000000000003'''
\set CAGRO      '''d0000000-0000-0000-0000-000000000004'''
\set P_PERIOD   '''17100000-0000-0000-0000-000000000001'''
\set P_AIP      '''17200000-0000-0000-0000-000000000001'''

insert into auth.users (id, email, raw_user_meta_data) values
  (:P_HEAD,  'agrihead@bayugan.gov.ph', '{"full_name":"Agri Head"}'),
  (:P_ENC_A, 'agrienca@bayugan.gov.ph', '{"full_name":"Agri Encoder A"}'),
  (:P_ENC_B, 'agriencb@bayugan.gov.ph', '{"full_name":"Agri Encoder B"}');
insert into tracks.profiles (id, auth_user_id, email, full_name, global_role) values
  ('17300000-0000-0000-0000-000000000001', :P_HEAD,  'agrihead@bayugan.gov.ph', 'Agri Head',      'user'),
  ('17300000-0000-0000-0000-000000000002', :P_ENC_A, 'agrienca@bayugan.gov.ph', 'Agri Encoder A', 'user'),
  ('17300000-0000-0000-0000-000000000003', :P_ENC_B, 'agriencb@bayugan.gov.ph', 'Agri Encoder B', 'user');
-- Encoder A holds the CAgrO first and the CHO second, so the CAgrO is the one a
-- request without a header acts as.
insert into tracks.user_roles (profile_id, role, department_id) values
  ('17300000-0000-0000-0000-000000000001', 'dept_head',    :CAGRO),
  ('17300000-0000-0000-0000-000000000002', 'dept_encoder', :CAGRO),
  ('17300000-0000-0000-0000-000000000003', 'dept_encoder', :CAGRO);
insert into tracks.user_roles (profile_id, role, department_id) values
  ('17300000-0000-0000-0000-000000000002', 'dept_encoder', :CHO);

insert into tracks.aip_periods (id, year, title, status)
values (:P_PERIOD, 2093, 'CY 2093 Annual Investment Program', 'open');
insert into tracks.aips (id, period_id, department_id, kind, status)
values (:P_AIP, :P_PERIOD, :CAGRO, 'annual', 'draft');

-- A row nobody is recorded as having written, as everything seeded is.
insert into tracks.ppas (aip_id, department_id, description, funding_source,
                         amount_mooe, sort_order)
values (:P_AIP, :CAGRO, 'Legacy row', 'GF', 100, 1);

select tracks_test.act_as(null);
select tracks_test.login(:P_ENC_A::uuid);
select tracks.insert_ppa_row(:P_AIP::uuid, 2, 'ppa', 'Encoder A''s row',
                             null, null, null, null, null, 'GF', 0, 1000, 0, 0);
select tracks_test.logout();

select tracks_test.login(:P_ENC_B::uuid);
select tracks.insert_ppa_row(:P_AIP::uuid, 3, 'ppa', 'Encoder B''s row',
                             null, null, null, null, null, 'GF', 0, 20000, 0, 0);
select tracks_test.logout();

-- How many of this AIP's rows the current request reads.
create or replace function tracks_test.p_rows() returns int language sql as $$
  select count(*)::int from tracks.ppas
   where aip_id = '17200000-0000-0000-0000-000000000001';
$$;
grant execute on function tracks_test.p_rows() to authenticated;

select tracks_test.eq(tracks_test.p_rows(), 3, 'H0. The draft holds three rows');

-- ---------------------------------------------------------------------------
-- H1. In a draft
-- ---------------------------------------------------------------------------

select tracks_test.login(:P_ENC_A::uuid);
select tracks_test.eq(
  (select string_agg(description, ', ' order by sort_order) from tracks.ppas
    where aip_id = :P_AIP::uuid),
  'Legacy row, Encoder A''s row',
  'H1a. An encoder reads their own rows and the office''s unauthored one, not a colleague''s');
select tracks_test.eq(
  (select total_amount from tracks.v_aip_totals where aip_id = :P_AIP::uuid),
  1100.00::numeric,
  'H1b. And the draft''s total is over the rows they read');
select tracks_test.eq(
  (select count(*)::int from tracks.v_ppa_rows where aip_id = :P_AIP::uuid), 2,
  'H1c. The worksheet view follows the same rule');
select tracks_test.logout();

select tracks_test.login(:P_ENC_B::uuid);
select tracks_test.eq(
  (select string_agg(description, ', ' order by sort_order) from tracks.ppas
    where aip_id = :P_AIP::uuid),
  'Legacy row, Encoder B''s row',
  'H1d. The other encoder likewise');
select tracks.submit_ppas_to_head(:P_AIP::uuid);
select tracks_test.logout();
select tracks_test.login(:P_ENC_A::uuid);
select tracks.submit_ppas_to_head(:P_AIP::uuid);
select tracks_test.logout();

select tracks_test.login(:P_HEAD::uuid);
select tracks_test.eq(tracks_test.p_rows(), 3,
  'H1e. The head reads every row submitted to them in the office''s draft');
select tracks_test.eq(
  (select total_amount from tracks.v_aip_totals where aip_id = :P_AIP::uuid),
  21100.00::numeric,
  'H1f. And the whole draft''s total');
select tracks_test.logout();

select tracks_test.login(:PLAN_STAFF::uuid);
select tracks_test.eq(tracks_test.p_rows(), 0,
  'H1g. City Planning reads none of a draft');
select tracks_test.eq(
  (select count(*)::int from tracks.aips where id = :P_AIP::uuid), 1,
  'H1h. ... though it sees the document exists, so it can say who has not submitted');
select tracks_test.eq(
  (select coalesce(sum(total_amount), 0) from tracks.v_period_totals
    where period_id = :P_PERIOD::uuid),
  0::numeric,
  'H1i. And the year''s grand total leaves the draft out');
select tracks_test.logout();

select tracks_test.login(:BUDGET::uuid);
select tracks_test.eq(tracks_test.p_rows(), 0, 'H1j. Nor does Budget');
select tracks_test.logout();

-- One office at a time (0020): working as the CHO, encoder A does not read the
-- CAgrO draft they wrote in.
select tracks_test.login(:P_ENC_A::uuid);
select tracks_test.act_as(:CHO);
select tracks_test.eq(tracks_test.p_rows(), 0,
  'H1k. Working as another office, an author does not read their own draft rows');
select tracks_test.act_as(null);
select tracks_test.logout();

-- ---------------------------------------------------------------------------
-- H2. Submitted, returned and accepted documents are everyone's
-- ---------------------------------------------------------------------------

update tracks.aips set status = 'submitted' where id = :P_AIP::uuid;

select tracks_test.login(:PLAN_STAFF::uuid);
select tracks_test.eq(tracks_test.p_rows(), 3, 'H2a. Submitted, City Planning reads every row');
select tracks_test.eq(
  (select sum(total_amount) from tracks.v_period_totals
    where period_id = :P_PERIOD::uuid),
  21100.00::numeric,
  'H2b. And it counts in the year''s grand total');
select tracks_test.logout();

select tracks_test.login(:P_ENC_A::uuid);
select tracks_test.eq(tracks_test.p_rows(), 3, 'H2c. So does every encoder of the office');
select tracks_test.logout();

select tracks_test.login(:BUDGET::uuid);
select tracks_test.eq(tracks_test.p_rows(), 3, 'H2d. And Budget');
select tracks_test.logout();

update tracks.aips set status = 'returned' where id = :P_AIP::uuid;
select tracks_test.login(:PLAN_STAFF::uuid);
select tracks_test.eq(tracks_test.p_rows(), 3,
  'H2e. A returned AIP stays readable: City Planning has to see what it sent back');
select tracks_test.logout();

-- ---------------------------------------------------------------------------
-- H3. Reopened is a draft again
-- ---------------------------------------------------------------------------

update tracks.aips set status = 'draft' where id = :P_AIP::uuid;
select tracks_test.login(:PLAN_STAFF::uuid);
select tracks_test.eq(tracks_test.p_rows(), 0,
  'H3a. A reopened AIP is private again until the head resubmits');
select tracks_test.logout();

-- ---------------------------------------------------------------------------
-- Leave nothing behind.
-- ---------------------------------------------------------------------------

delete from tracks.ppas where aip_id = :P_AIP::uuid;
delete from tracks.aips where id = :P_AIP::uuid;
delete from tracks.aip_periods where id = :P_PERIOD::uuid;
drop function tracks_test.p_rows();
