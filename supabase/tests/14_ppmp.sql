-- 14_ppmp.sql — the Project Procurement Management Plan.
--
-- Fixtures are declared once, at the top, and each later section extends
-- them. The final test wipes the programme data and must stay last.

\set BAC_AUTH '''bbbbbbbb-0000-0000-0000-000000000001'''
\set BAC_PROFILE '''a0000000-0000-0000-0000-0000000000b1'''

insert into auth.users (id, email, raw_user_meta_data) values
  (:BAC_AUTH, 'bac@bayugan.gov.ph', '{"full_name":"Bella BAC"}');
insert into tracks.profiles (id, auth_user_id, email, full_name, global_role) values
  (:BAC_PROFILE, :BAC_AUTH, 'bac@bayugan.gov.ph', 'Bella BAC', 'user');
insert into tracks.user_roles (profile_id, role, department_id)
values (:BAC_PROFILE, 'bac_secretariat', null);

-- ---------------------------------------------------------------------------
-- P1. The BAC Secretariat role
select tracks_test.ok(
  (select count(*) = 1 from tracks.user_roles
    where profile_id = 'a0000000-0000-0000-0000-0000000000b1' and role = 'bac_secretariat'),
  'P1a. A city-wide bac_secretariat role can be granted');
select tracks_test.throws(
  $$insert into tracks.user_roles (profile_id, role, department_id)
    values ('a0000000-0000-0000-0000-000000000002', 'bac_secretariat',
            'd0000000-0000-0000-0000-000000000001')$$,
  'P1b. bac_secretariat cannot carry an office');
select tracks_test.throws(
  $$insert into tracks.user_roles (profile_id, role, department_id)
    values ('a0000000-0000-0000-0000-0000000000b1', 'dept_encoder',
            'd0000000-0000-0000-0000-000000000001')$$,
  'P1c. The mixed-capacity rule refuses an office beside bac_secretariat');
