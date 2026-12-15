-- 0036_remove_demo_mode.sql
-- Demo mode is withdrawn: the pretend year, its switch and its reset button.
--
-- 0019 kept a whole worked programme in its own period, hidden by an RLS
-- predicate, and rebuilt it on request. The office has decided to demonstrate
-- on sample documents in the real programme year instead, so the separate
-- year, the predicate that hid it and every function that built it go.
--
-- In this order, because each step needs what the next removes:
--   1. delete the demo year's data, found through aip_periods.is_demo;
--   2. delete the demo cast (profiles with no sign-in on .invalid addresses)
--      that nothing on the record points at any more;
--   3. take the demo predicate out of every policy and the two PPMP openers;
--   4. drop the functions, then the two columns.
--
-- Nothing outside a demo period is deleted. ppa_revisions and audit_logs are
-- not touched: the trail keeps the demo rows' 'delete' entries like any other.

-- ---------------------------------------------------------------------------
-- 1. The demo year's data
-- ---------------------------------------------------------------------------
--
-- The order is delete_programme_data's: plans and money are ON DELETE RESTRICT
-- against ppas, so they go before the documents the rows cascade from.

delete from tracks.ppmp_versions v
 using tracks.ppmps m, tracks.aips a, tracks.aip_periods per
 where v.ppmp_id = m.id and m.aip_id = a.id and a.period_id = per.id and per.is_demo;

delete from tracks.ppmp_item_reviews r
 using tracks.ppmp_items i, tracks.aips a, tracks.aip_periods per
 where r.item_id = i.id and i.aip_id = a.id and a.period_id = per.id and per.is_demo;

delete from tracks.ppmp_items i
 using tracks.aips a, tracks.aip_periods per
 where i.aip_id = a.id and a.period_id = per.id and per.is_demo;

delete from tracks.ppmps m
 using tracks.aips a, tracks.aip_periods per
 where m.aip_id = a.id and a.period_id = per.id and per.is_demo;

-- An adjustment is reached through its PPA as well as through its ordinance:
-- one on a demo row recorded under a real ordinance would otherwise survive
-- and refuse the delete of the row it names.
delete from tracks.ppa_budget_adjustments adj
 using tracks.ppas p, tracks.aips a, tracks.aip_periods per
 where adj.ppa_id = p.id and p.aip_id = a.id and a.period_id = per.id and per.is_demo;

delete from tracks.ppa_budget_adjustments adj
 using tracks.budget_enactments e, tracks.aip_periods per
 where adj.enactment_id = e.id and e.period_id = per.id and per.is_demo;

delete from tracks.budget_enactments e
 using tracks.aip_periods per
 where e.period_id = per.id and per.is_demo;

delete from tracks.disbursements d
 using tracks.ppas p, tracks.aips a, tracks.aip_periods per
 where d.ppa_id = p.id and p.aip_id = a.id and a.period_id = per.id and per.is_demo;

delete from tracks.obligations o
 using tracks.ppas p, tracks.aips a, tracks.aip_periods per
 where o.ppa_id = p.id and p.aip_id = a.id and a.period_id = per.id and per.is_demo;

delete from tracks.allotments al
 using tracks.ppas p, tracks.aips a, tracks.aip_periods per
 where al.ppa_id = p.id and p.aip_id = a.id and a.period_id = per.id and per.is_demo;

-- ppas cascade from aips; reviews, returns, progress and profile components
-- cascade from ppas. aip_actions and statutory_fund_periods cascade from the
-- period.
delete from tracks.aips a
 using tracks.aip_periods per
 where a.period_id = per.id and per.is_demo;

delete from tracks.aip_periods where is_demo;

-- ---------------------------------------------------------------------------
-- 2. The demo cast
-- ---------------------------------------------------------------------------
--
-- Profiles that can never sign in, on the reserved .invalid domain. One still
-- named on the trail stays, because the trail is never rewritten and its
-- foreign keys would refuse the delete anyway.

delete from tracks.profiles pr
 where pr.auth_user_id is null
   and pr.email like '%.invalid'
   and not exists (select 1 from tracks.audit_logs          x where x.profile_id = pr.id)
   and not exists (select 1 from tracks.ppa_revisions       x where x.changed_by = pr.id)
   and not exists (select 1 from tracks.ppmp_item_revisions x where x.changed_by = pr.id)
   and not exists (select 1 from tracks.user_roles          x where x.profile_id = pr.id or x.created_by = pr.id)
   and not exists (select 1 from tracks.invites             x where x.invited_by = pr.id)
   and not exists (select 1 from tracks.aip_periods         x where x.created_by = pr.id);

-- ---------------------------------------------------------------------------
-- 3. The predicate comes out
-- ---------------------------------------------------------------------------
--
-- Every helper stays wrapped in a subquery (0034): a bare call runs per row.

alter policy aip_periods_read on tracks.aip_periods
  using ((select tracks.is_provisioned()));

alter policy aip_periods_admin_write on tracks.aip_periods
  using ((select tracks.is_planning_admin()))
  with check ((select tracks.is_planning_admin()));

alter policy aips_read on tracks.aips
  using ((select tracks.is_provisioned()));

alter policy aips_planning_write on tracks.aips
  using ((select tracks.is_planning()))
  with check ((select tracks.is_planning()));

alter policy budget_enactments_read on tracks.budget_enactments
  using ((select tracks.is_provisioned()));

alter policy ppmps_read on tracks.ppmps
  using ((select tracks.is_provisioned()));

-- The PPMP openers let the demo year open encoding before its period was
-- approved. Without it they ask for an approved or closed period, always.

create or replace function tracks.open_ppmp(p_aip_id uuid)
returns tracks.ppmps
language plpgsql
security definer
set search_path = tracks, public
as $$
declare
  v_aip_status    text;
  v_period_status text;
  v_plan          tracks.ppmps;
begin
  perform tracks.require_role(array['planning_admin']);

  select a.status, per.status
    into v_aip_status, v_period_status
    from tracks.aips a
    join tracks.aip_periods per on per.id = a.period_id
   where a.id = p_aip_id
     for share;

  if not found then
    raise exception 'AIP not found.' using errcode = 'P0002';
  end if;

  if v_aip_status <> 'accepted' then
    raise exception 'Encoding opens only on an accepted AIP.' using errcode = '42501';
  end if;

  if v_period_status not in ('approved', 'closed') then
    raise exception 'Encoding opens only once the period is approved.' using errcode = '42501';
  end if;

  insert into tracks.ppmps (aip_id, opened_by)
  values (p_aip_id, tracks.current_profile_id())
  on conflict (aip_id) do nothing
  returning * into v_plan;

  if found then
    perform tracks.write_audit('PPMP_OPENED', 'ppmp', v_plan.id, null,
                               jsonb_build_object('aip_id', p_aip_id));
    return v_plan;
  end if;

  select * into v_plan from tracks.ppmps where aip_id = p_aip_id;
  return v_plan;
end;
$$;

create or replace function tracks.open_ppmps_for_period(
  p_period_id uuid,
  p_kind      text default 'annual',
  p_fund_id   uuid default null
)
returns integer
language plpgsql
security definer
set search_path = tracks, public
as $$
declare
  v_period_status text;
  v_aip           uuid;
  v_plan          uuid;
  v_opened        integer := 0;
begin
  perform tracks.require_role(array['planning_admin']);

  select status into v_period_status
    from tracks.aip_periods
   where id = p_period_id
     for share;

  if not found then
    raise exception 'AIP period not found.' using errcode = 'P0002';
  end if;

  if v_period_status not in ('approved', 'closed') then
    raise exception 'Encoding opens only once the period is approved.' using errcode = '42501';
  end if;

  for v_aip in
    select a.id from tracks.aips a
     where a.period_id = p_period_id
       and a.kind = p_kind
       and a.fund_id is not distinct from p_fund_id
       and a.status = 'accepted'
     for share
  loop
    v_plan := null;

    insert into tracks.ppmps (aip_id, opened_by)
    values (v_aip, tracks.current_profile_id())
    on conflict (aip_id) do nothing
    returning id into v_plan;

    if v_plan is not null then
      perform tracks.write_audit('PPMP_OPENED', 'ppmp', v_plan, null,
                                 jsonb_build_object('aip_id', v_aip));
      v_opened := v_opened + 1;
    end if;
  end loop;

  return v_opened;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. The functions, then the columns
-- ---------------------------------------------------------------------------

drop function if exists tracks.set_demo_mode(boolean);
drop function if exists tracks.demo_standing();
drop function if exists tracks.rebuild_demo_data();
drop function if exists tracks.seed_demo_ppmp(uuid);
drop function if exists tracks.delete_demo_ppmp_data();
drop function if exists tracks.demo_ppmp_add_lines(uuid, integer[], integer, uuid);
drop function if exists tracks.demo_ppmp_read_lines(uuid, text, text, uuid, timestamptz, text, integer, boolean);
drop function if exists tracks.demo_ppmp_issue(uuid, timestamptz, uuid);
drop function if exists tracks.demo_profile(text, text);
drop function if exists tracks.period_visible(uuid);
drop function if exists tracks.demo_mode_enabled();

drop index if exists tracks.aip_periods_demo_idx;
alter table tracks.aip_periods  drop column if exists is_demo;
alter table tracks.lgu_settings drop column if exists demo_mode;
