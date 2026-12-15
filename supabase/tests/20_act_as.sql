-- 20_act_as.sql — a super administrator working as another role (0038).

\set SUPER    '''aaaaaaaa-0000-0000-0000-000000000020'''
\set CMO_ENC  '''44444444-4444-4444-4444-444444444444'''
\set CMO      '''d0000000-0000-0000-0000-000000000001'''
\set CHO      '''d0000000-0000-0000-0000-000000000003'''
\set A_PERIOD '''65000000-0000-0000-0000-000000000020'''
\set A_AIP    '''75000000-0000-0000-0000-000000000020'''
\set A_PPA    '''95000000-0000-0000-0000-000000000020'''
\set PUBLIC   '''50000000-0000-0000-0000-000000000001'''

insert into auth.users (id, email, raw_user_meta_data) values
  (:SUPER, 'super20@bayugan.gov.ph', '{"full_name":"Super Twenty"}');
insert into tracks.profiles (id, auth_user_id, email, full_name, global_role) values
  ('a0000000-0000-0000-0000-000000000020', :SUPER, 'super20@bayugan.gov.ph', 'Super Twenty', 'super_admin');
insert into tracks.user_roles (profile_id, role) values
  ('a0000000-0000-0000-0000-000000000020', 'planning_admin');
insert into tracks.aip_periods (id, year, title, status)
values (:A_PERIOD, 2079, 'CY 2079 Annual Investment Program', 'open');
insert into tracks.aips (id, period_id, department_id, kind, status)
values (:A_AIP, :A_PERIOD, :CMO, 'annual', 'submitted');
insert into tracks.ppas (id, aip_id, department_id, description, amount_mooe, sector_id, sort_order)
values (:A_PPA, :A_AIP, :CMO, 'Act as', 1000, :PUBLIC, 1);

create function tracks_test.acting(p_as text) returns void language plpgsql as $$
begin
  perform set_config('request.headers',
    case when p_as is null then '' else json_build_object('x-tracks-act-as', p_as)::text end, false);
end $$;
grant execute on function tracks_test.acting(text) to authenticated;

select tracks_test.login(:SUPER::uuid);
select tracks_test.acting(null);
select tracks_test.ok(tracks.is_super_admin() and tracks.acting_as() is null,
  'A1. With no choice made, the account is what it is');

select tracks_test.acting('dept_head:' || :CMO);
select tracks_test.eq(tracks.current_role_name(), 'dept_head', 'A2a. Acting as a head, the role is the head''s');
select tracks_test.eq(tracks.current_department_id(), :CMO::uuid, 'A2b. in the office chosen');
select tracks_test.ok(not tracks.is_super_admin() and not tracks.is_planning()
  and not tracks.has_role(array['budget']), 'A2c. and nothing else passes');
select tracks_test.ok(not tracks.can_edit_ppa(:A_PPA::uuid),
  'A2d. so the submission lock holds against a super administrator');
select tracks_test.throws(
  'select tracks.set_period_status((select id from tracks.aip_periods limit 1), ''closed'')',
  'A2e. and the year''s status cannot be moved');

select tracks_test.acting('planning_staff');
select tracks_test.eq(tracks.current_department_id(), null::uuid, 'A3a. A city-wide role has no office');
select tracks_test.ok(tracks.can_edit_ppa(:A_PPA::uuid), 'A3b. and City Planning may correct the row');
update tracks.ppas set amount_mooe = 2000 where id = :A_PPA::uuid;
select tracks_test.eq(
  (select changed_role || ' ' || (changed_by = 'a0000000-0000-0000-0000-000000000020')::text
     from tracks.ppa_revisions where ppa_id = :A_PPA::uuid and action = 'update'),
  'planning_staff true', 'A3c. The trail names the person, in the role they acted in');

select tracks_test.acting('dept_head');
select tracks_test.ok(tracks.is_super_admin(), 'A4a. An office role without an office is ignored');
select tracks_test.acting('emperor:' || :CMO);
select tracks_test.ok(tracks.is_super_admin(), 'A4b. and so is a role that does not exist');
select tracks_test.acting('dept_head:garbage');
select tracks_test.ok(tracks.is_super_admin(), 'A4c. and an office that does not');
select tracks_test.logout();

-- The header is a request. From anybody else it is nothing.
select tracks_test.login(:CMO_ENC::uuid);
select tracks_test.acting('planning_admin');
select tracks_test.ok(tracks.acting_as() is null and not tracks.is_planning_admin(),
  'A5a. An encoder who forges the header is still an encoder');
select tracks_test.acting('dept_head:' || :CHO);
select tracks_test.eq(tracks.current_role_name() || ' ' || (tracks.current_department_id() = :CMO::uuid)::text,
  'dept_encoder true', 'A5b. in their own office');
select tracks_test.acting(null);
select tracks_test.logout();

delete from tracks.aips where id = :A_AIP::uuid;
delete from tracks.aip_periods where id = :A_PERIOD::uuid;
drop function tracks_test.acting(text);
