-- 0024_ppmp_access.sql — opening encoding, and who may write a line.
--
-- A plan opens once its AIP is accepted and the period is approved. From there
-- it follows its own status: moving the period back does not close it, and
-- only a closed period or a reopened AIP freezes it. Lines are written through
-- the RLS-bound client and judged by the functions below, as ppas rows are.
-- Plans and their review log move by SECURITY DEFINER function only, so
-- ppmps.status cannot be flipped from TypeScript.
--
-- WHAT 0023 LEFT GRANTED. Its header says nothing is granted to `authenticated`.
-- That is not so: the default privileges from 0001 give `authenticated` select,
-- insert, update and delete on every new table in this schema, and 0023's RLS
-- with no policies was all that stood in the way. A later permissive policy
-- would have opened a write nobody meant to allow, so the tables nobody writes
-- directly are revoked here, explicitly, and an UPDATE or DELETE on the trail is
-- refused by privilege before any policy is consulted.
--
-- The default privileges also give usage on sequences. That does not matter:
-- the only sequence here is the trail's, its owner's trigger is what draws on
-- it, and usage alone lets a caller burn a number but neither insert a row nor
-- reset the sequence.

-- ---------------------------------------------------------------------------
-- The privileges
-- ---------------------------------------------------------------------------

revoke insert, update, delete on tracks.ppmps                  from authenticated;
revoke insert, update, delete on tracks.ppmp_item_reviews      from authenticated;
revoke insert, update, delete on tracks.ppmp_item_revisions    from authenticated;
revoke insert, update, delete on tracks.ppmp_versions          from authenticated;
revoke insert, update, delete on tracks.budget_enactments      from authenticated;
revoke insert, update, delete on tracks.ppa_budget_adjustments from authenticated;

-- Deactivating is the removal: a mode an old line names must stay nameable.
revoke delete on tracks.procurement_modes from authenticated;

grant select on tracks.ppmps                  to authenticated;
grant select on tracks.ppmp_item_reviews      to authenticated;
grant select on tracks.ppmp_item_revisions    to authenticated;
grant select on tracks.ppmp_versions          to authenticated;
grant select on tracks.budget_enactments      to authenticated;
grant select on tracks.ppa_budget_adjustments to authenticated;
grant select, insert, update on tracks.procurement_modes to authenticated;
grant select, insert, update, delete on tracks.ppmp_items to authenticated;

-- ---------------------------------------------------------------------------
-- The line's guard, again
-- ---------------------------------------------------------------------------
--
-- SECURITY DEFINER, as ppas_record_revision is. Run as the writer, the read of
-- ppmps is judged by ppmps_read, and a plan out of the writer's sight (a demo
-- year switched off) comes back as no row: the stamp would go null with no
-- error, and a null stamp says the line was never changed in any version.
--
-- Authorship decides who may edit, so it holds still once written. Without
-- that, an encoder could pass a line to a colleague or clear it to "no author
-- on record". The stamp holds still for the same reason in the other direction:
-- a move carries the old value forward rather than the one in the statement,
-- or an edit could be followed by writing the stamp back, and a changed line
-- would pass as unchanged at the next update's submission.

create or replace function tracks.ppmp_items_before_write()
returns trigger
language plpgsql
security definer
set search_path = tracks, public
as $$
declare
  v_version integer;
begin
  if tg_op = 'UPDATE' then
    if new.ppmp_id is distinct from old.ppmp_id
       or new.aip_id is distinct from old.aip_id
       or new.ppa_id is distinct from old.ppa_id then
      raise exception 'A procurement line cannot be moved to another plan or PPA.'
        using errcode = '23514';
    end if;

    if new.id is distinct from old.id
       or new.created_by is distinct from old.created_by then
      raise exception 'A procurement line keeps its identity and its author.'
        using errcode = '23514';
    end if;

    if (to_jsonb(new) - 'sort_order' - 'updated_at' - 'changed_in_version' - 'amount')
       = (to_jsonb(old) - 'sort_order' - 'updated_at' - 'changed_in_version' - 'amount') then
      new.changed_in_version := old.changed_in_version;
      return new;
    end if;
  end if;

  select version_no into v_version from tracks.ppmps where id = new.ppmp_id;
  new.changed_in_version := v_version;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- The current decision on a line, per stage
-- ---------------------------------------------------------------------------
--
-- A withdrawn approval and no entry at all mean the same thing to whoever is
-- deciding what to do next, so both read `pending`. The log keeps the difference.

create or replace view tracks.v_ppmp_item_status
with (security_invoker = true) as
select
  i.id                                          as item_id,
  i.ppmp_id,
  case when d.decision = 'withdrawn' then 'pending'
       else coalesce(d.decision, 'pending') end as dept_status,
  d.remarks                                     as dept_remarks,
  case when b.decision = 'withdrawn' then 'pending'
       else coalesce(b.decision, 'pending') end as bac_status,
  b.remarks                                     as bac_remarks
from tracks.ppmp_items i
left join lateral (
  select decision, remarks from tracks.ppmp_item_reviews r
  where r.item_id = i.id and r.stage = 'department'
  order by r.reviewed_at desc, r.id desc limit 1
) d on true
left join lateral (
  select decision, remarks from tracks.ppmp_item_reviews r
  where r.item_id = i.id and r.stage = 'bac'
  order by r.reviewed_at desc, r.id desc limit 1
) b on true;

revoke insert, update, delete on tracks.v_ppmp_item_status from authenticated;
grant select on tracks.v_ppmp_item_status to authenticated;

-- ---------------------------------------------------------------------------
-- The rules on a line
-- ---------------------------------------------------------------------------

-- The foreign keys prove a line stands on a real row of its own document. This
-- proves that row is one City Planning passed: reopening the AIP withdraws the
-- answer without erasing a single review.
create or replace function tracks.ppa_is_approved(p_ppa_id uuid)
returns boolean
language sql
stable
security definer
set search_path = tracks, public
as $$
  select exists (
    select 1
    from tracks.ppas p
    join tracks.aips a on a.id = p.aip_id
    join tracks.v_ppa_review_status rs on rs.ppa_id = p.id
    where p.id = p_ppa_id
      and p.row_kind = 'ppa'
      and a.status = 'accepted'
      and rs.planning_status = 'approved'
  );
$$;

-- As owns_row: the head answers for the whole plan, an encoder for what they
-- wrote, and a line with no author on record is open to any encoder of the office.
create or replace function tracks.owns_ppmp_item(p_item_id uuid)
returns boolean
language sql
stable
security definer
set search_path = tracks, public
as $$
  select exists (
    select 1
    from tracks.ppmp_items i
    where i.id = p_item_id
      and (
        tracks.has_role(array['dept_head'])
        or i.created_by is null
        or i.created_by = tracks.current_profile_id()
      )
  );
$$;

-- Only the office writes its own plan. City Planning, which may overwrite any
-- AIP row, has no such power here, and a period moved back to `consolidating`
-- reopens nothing: only `closed` stops a plan.
create or replace function tracks.can_edit_ppmp_item(p_item_id uuid)
returns boolean
language sql
stable
security definer
set search_path = tracks, public
as $$
  select exists (
    select 1
    from tracks.ppmp_items i
    join tracks.ppmps m          on m.id = i.ppmp_id
    join tracks.aips a           on a.id = i.aip_id
    join tracks.aip_periods per  on per.id = a.period_id
    join tracks.v_ppmp_item_status s on s.item_id = i.id
    where i.id = p_item_id
      and per.status <> 'closed'
      and a.status = 'accepted'
      and tracks.has_role(array['dept_encoder', 'dept_head'])
      and i.department_id = tracks.current_department_id()
      and tracks.owns_ppmp_item(i.id)
      and s.dept_status <> 'approved'
      and (
        m.status = 'draft'
        or (m.status = 'returned' and s.bac_status = 'returned')
      )
  );
$$;

create or replace function tracks.can_modify_ppmp_structure(p_ppmp_id uuid)
returns boolean
language sql
stable
security definer
set search_path = tracks, public
as $$
  select exists (
    select 1
    from tracks.ppmps m
    join tracks.aips a          on a.id = m.aip_id
    join tracks.aip_periods per on per.id = a.period_id
    where m.id = p_ppmp_id
      and per.status <> 'closed'
      and a.status = 'accepted'
      and tracks.has_role(array['dept_encoder', 'dept_head'])
      and a.department_id = tracks.current_department_id()
      and m.status = 'draft'
  );
$$;

revoke execute on function tracks.ppa_is_approved(uuid)            from public;
revoke execute on function tracks.owns_ppmp_item(uuid)             from public;
revoke execute on function tracks.can_edit_ppmp_item(uuid)         from public;
revoke execute on function tracks.can_modify_ppmp_structure(uuid)  from public;
grant execute on function tracks.ppa_is_approved(uuid)             to authenticated;
grant execute on function tracks.owns_ppmp_item(uuid)              to authenticated;
grant execute on function tracks.can_edit_ppmp_item(uuid)          to authenticated;
grant execute on function tracks.can_modify_ppmp_structure(uuid)   to authenticated;

-- ---------------------------------------------------------------------------
-- Policies. No FOR ALL anywhere: it includes SELECT, permissive policies are
-- OR'd, and it would quietly undo the demo predicate on the reads below.
-- ---------------------------------------------------------------------------

create policy procurement_modes_read on tracks.procurement_modes
  for select to authenticated
  using (tracks.is_provisioned());
create policy procurement_modes_insert on tracks.procurement_modes
  for insert to authenticated
  with check (tracks.is_planning_admin());
create policy procurement_modes_update on tracks.procurement_modes
  for update to authenticated
  using (tracks.is_planning_admin())
  with check (tracks.is_planning_admin());

-- These two carry the demo predicate. The tables below them are hidden by the
-- views and joins that start from aips, as ppas_read relies on: an EXISTS on
-- every line read would hide rows no screen can reach anyway.
create policy ppmps_read on tracks.ppmps
  for select to authenticated
  using (
    tracks.is_provisioned()
    and tracks.period_visible((select a.period_id from tracks.aips a where a.id = aip_id))
  );
create policy budget_enactments_read on tracks.budget_enactments
  for select to authenticated
  using (tracks.is_provisioned() and tracks.period_visible(period_id));

create policy ppmp_item_reviews_read on tracks.ppmp_item_reviews
  for select to authenticated using (tracks.is_provisioned());
create policy ppmp_versions_read on tracks.ppmp_versions
  for select to authenticated using (tracks.is_provisioned());
create policy ppa_budget_adjustments_read on tracks.ppa_budget_adjustments
  for select to authenticated using (tracks.is_provisioned());
create policy ppmp_item_revisions_read on tracks.ppmp_item_revisions
  for select to authenticated using (tracks.is_provisioned());

create policy ppmp_items_read on tracks.ppmp_items
  for select to authenticated using (tracks.is_provisioned());
create policy ppmp_items_insert on tracks.ppmp_items
  for insert to authenticated
  with check (
    tracks.can_modify_ppmp_structure(ppmp_id)
    and tracks.ppa_is_approved(ppa_id)
    and created_by = tracks.current_profile_id()
  );
create policy ppmp_items_update on tracks.ppmp_items
  for update to authenticated
  using (tracks.can_edit_ppmp_item(id))
  with check (tracks.can_edit_ppmp_item(id));
create policy ppmp_items_delete on tracks.ppmp_items
  for delete to authenticated
  using (tracks.can_edit_ppmp_item(id));

-- ---------------------------------------------------------------------------
-- Opening
-- ---------------------------------------------------------------------------
--
-- Both conditions are needed: set_period_status is free in both directions and
-- does not look at acceptance. FOR SHARE holds the AIP and its period still
-- against a reopen or a status change landing between the check and the insert.
-- The demo year is exempt from the period's half because it stays at
-- `consolidating` so that it can be reset.

create or replace function tracks.open_ppmp(p_aip_id uuid)
returns tracks.ppmps
language plpgsql
security definer
set search_path = tracks, public
as $$
declare
  v_aip_status    text;
  v_period_status text;
  v_is_demo       boolean;
  v_plan          tracks.ppmps;
begin
  perform tracks.require_role(array['planning_admin']);

  select a.status, per.status, per.is_demo
    into v_aip_status, v_period_status, v_is_demo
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

  if not (v_period_status in ('approved', 'closed') or v_is_demo) then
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

-- The period is one fact and refuses outright, so a stale screen hears why
-- rather than "0 opened". A document not yet accepted is skipped: a half-read
-- 1% LCPC must not hold up every other office, and it can open later on its own.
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
  v_is_demo       boolean;
  v_aip           uuid;
  v_plan          uuid;
  v_opened        integer := 0;
begin
  perform tracks.require_role(array['planning_admin']);

  select status, is_demo into v_period_status, v_is_demo
    from tracks.aip_periods
   where id = p_period_id
     for share;

  if not found then
    raise exception 'AIP period not found.' using errcode = 'P0002';
  end if;

  if not (v_period_status in ('approved', 'closed') or v_is_demo) then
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

revoke execute on function tracks.open_ppmp(uuid)                        from public;
revoke execute on function tracks.open_ppmps_for_period(uuid, text, uuid) from public;
grant execute on function tracks.open_ppmp(uuid)                         to authenticated;
grant execute on function tracks.open_ppmps_for_period(uuid, text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Adding a line
-- ---------------------------------------------------------------------------
--
-- SECURITY INVOKER: it bypasses nothing, so ppmp_items_insert judges it exactly
-- as it judges a direct write. A new line takes the midpoint and moves nobody,
-- because shifting the lines beneath it would mean updating other encoders'
-- lines, which this caller may not touch. The midpoint is `* 0.5`, not `/ 2`:
-- numeric multiplication is exact, and division rounds to a fixed scale, so
-- enough inserts at one spot would eventually land on a neighbour's value.
--
-- created_by, aip_id and department_id are never read from p_values. They are
-- this request's and this plan's facts, not the form's.

create or replace function tracks.insert_ppmp_item(
  p_ppmp_id   uuid,
  p_ppa_id    uuid,
  p_after_id  uuid,
  p_before_id uuid,
  p_values    jsonb
)
returns tracks.ppmp_items
language plpgsql
security invoker
set search_path = tracks, public
as $$
declare
  v_aip        uuid;
  v_department uuid;
  v_funds      text;
  v_after      numeric;
  v_before     numeric;
  v_sort       numeric;
  v            tracks.ppmp_items;
  v_line       tracks.ppmp_items;
begin
  select a.id, a.department_id into v_aip, v_department
    from tracks.ppmps m
    join tracks.aips a on a.id = m.aip_id
   where m.id = p_ppmp_id;

  if not found then
    raise exception 'Procurement plan not found.' using errcode = 'P0002';
  end if;

  select p.funding_source into v_funds
    from tracks.ppas p
   where p.id = p_ppa_id and p.aip_id = v_aip and p.row_kind = 'ppa';

  if not found then
    raise exception 'That PPA is not a line of this plan''s AIP.' using errcode = '22023';
  end if;

  if p_after_id is not null then
    select sort_order into v_after from tracks.ppmp_items
     where id = p_after_id and ppmp_id = p_ppmp_id and ppa_id = p_ppa_id;
    if not found then
      raise exception 'The line to insert after is not under this PPA.' using errcode = '22023';
    end if;
  end if;

  if p_before_id is not null then
    select sort_order into v_before from tracks.ppmp_items
     where id = p_before_id and ppmp_id = p_ppmp_id and ppa_id = p_ppa_id;
    if not found then
      raise exception 'The line to insert before is not under this PPA.' using errcode = '22023';
    end if;
  end if;

  if v_after is not null and v_before is not null then
    v_sort := (v_after + v_before) * 0.5;
  elsif v_after is not null then
    v_sort := v_after + 1;
  elsif v_before is not null then
    v_sort := v_before - 1;
  else
    -- No neighbour named: the end of this PPA's lines, or 1 for its first.
    select coalesce(max(sort_order) + 1, 1) into v_sort
      from tracks.ppmp_items
     where ppmp_id = p_ppmp_id and ppa_id = p_ppa_id;
  end if;

  v := jsonb_populate_record(null::tracks.ppmp_items, p_values);

  insert into tracks.ppmp_items (
    ppmp_id, aip_id, ppa_id, department_id,
    description, procurement_type, by_administration, lot_label,
    quantity, unit, size_spec, mode_id, pre_procurement_conference,
    procurement_start, procurement_end, delivery_start, delivery_end,
    source_of_funds, unit_cost, supporting_documents, market_scoping_attached,
    remarks, sort_order, created_by)
  values (
    p_ppmp_id, v_aip, p_ppa_id, v_department,
    v.description, v.procurement_type, coalesce(v.by_administration, false), v.lot_label,
    v.quantity, v.unit, v.size_spec, v.mode_id, v.pre_procurement_conference,
    v.procurement_start, v.procurement_end, v.delivery_start, v.delivery_end,
    coalesce(v.source_of_funds, v_funds), coalesce(v.unit_cost, 0),
    coalesce(v.supporting_documents, '{}'), coalesce(v.market_scoping_attached, false),
    v.remarks, v_sort, tracks.current_profile_id())
  returning * into v_line;

  return v_line;
end;
$$;

revoke execute on function tracks.insert_ppmp_item(uuid, uuid, uuid, uuid, jsonb) from public;
grant execute on function tracks.insert_ppmp_item(uuid, uuid, uuid, uuid, jsonb) to authenticated;
