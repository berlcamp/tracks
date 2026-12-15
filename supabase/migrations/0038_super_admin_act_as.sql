-- 0038_super_admin_act_as.sql
--
-- A super administrator passes every role check, so nothing can be tested from that
-- account: no lock ever holds. This lets one work as any role, in any office, from
-- the header of the application.
--
-- The choice arrives as the `x-tracks-act-as` header, 'dept_head:<department id>' or
-- 'budget', in the way 0020's office does. It is a request, not a grant: it is read
-- only for an active profile that holds super_admin. From anybody else, and when it
-- names no such role or no active office, it is ignored.
--
-- While acting, the person is that role and NOTHING more: is_super_admin() answers
-- false, so has_role() and every policy and RPC that asks it judge them exactly as
-- they would judge the holder of that role. That is also why deleting the programme
-- data is refused until they go back.
--
-- Who did a thing is not disguised: current_profile_id() is untouched, so the trail
-- names the person, with the role they were acting in as `changed_role`.
--
-- psql, the SQL Editor, the browser client and the storage API send no such header
-- and see the account as it is.

create or replace function tracks.holds_super_admin()
returns boolean
language sql stable security definer
set search_path = tracks, public
as $$
  select coalesce(
    (select global_role = 'super_admin' from tracks.profiles
      where auth_user_id = auth.uid() and active),
    false);
$$;

-- {"role": …, "department_id": …} while a super administrator acts as a role, or null.
create or replace function tracks.acting_as()
returns jsonb
language sql stable security definer
set search_path = tracks, public
as $$
  select jsonb_build_object('role', r.role, 'department_id', d.id)
  from (
    select split_part(h, ':', 1) as role, split_part(h, ':', 2) as office
    from (
      select nullif(current_setting('request.headers', true), '')::json ->> 'x-tracks-act-as' as h
    ) s
    where h is not null
  ) r
  left join tracks.departments d
    on d.id::text = lower(r.office)
   and d.active
   and r.role in ('dept_encoder', 'dept_head')
  where (r.role in ('planning_staff', 'planning_admin', 'budget', 'accounting',
                    'viewer', 'bac_secretariat')
         or d.id is not null)
    and tracks.holds_super_admin();
$$;

create or replace function tracks.is_super_admin()
returns boolean
language sql stable security definer
set search_path = tracks, public
as $$
  select tracks.holds_super_admin() and tracks.acting_as() is null;
$$;

create or replace function tracks.current_role_name()
returns text
language sql stable security definer
set search_path = tracks, public
as $$
  select coalesce(
    tracks.acting_as() ->> 'role',
    (select ur.role from tracks.user_roles ur where ur.id = tracks.current_membership_id()));
$$;

-- Acting in a city-wide role is acting in no office, whatever offices are held.
create or replace function tracks.current_department_id()
returns uuid
language sql stable security definer
set search_path = tracks, public
as $$
  select case
    when a.acting is not null then (a.acting ->> 'department_id')::uuid
    else (select ur.department_id
            from tracks.user_roles ur
            join tracks.departments d on d.id = ur.department_id
           where ur.id = tracks.current_membership_id()
             and d.active)
  end
  from (select tracks.acting_as() as acting) a;
$$;

revoke execute on function tracks.holds_super_admin() from public;
revoke execute on function tracks.acting_as()         from public;
grant execute on function tracks.holds_super_admin() to authenticated;
grant execute on function tracks.acting_as()         to authenticated;
