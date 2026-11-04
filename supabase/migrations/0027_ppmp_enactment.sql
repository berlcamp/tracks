-- 0027_ppmp_enactment.sql — the enacted budget stands beside the AIP.
--
-- The Council approves the AIP; the appropriation ordinance that follows may
-- fund a PPA at another figure. That figure is recorded here, beside the AIP and
-- never over it, and a plan linked to the ordinance is held to it
-- (v_ppmp_ppa_standing reads the limit; nothing here computes one).
--
-- WHO. require_role(), which passes a super administrator as it does the
-- planning administrator. Budget records what the ordinance says; neither the
-- BAC nor an office does.
--
-- THE LOCKS. A link takes each plan FOR UPDATE, in id order so two links over
-- overlapping plans cannot wait on each other, and so a link cannot land between
-- submit_ppmp's limit check and its stage stamp: submit_ppmp holds the same
-- row lock from its first line. The period is then held FOR SHARE, as the plan
-- functions hold it, so a period cannot close under the write.
--
-- ERRORS. 42501 is a refusal of role, 23514 a rule, P0002 nothing there.

-- ---------------------------------------------------------------------------
-- record_budget_enactment
-- ---------------------------------------------------------------------------
--
-- A period may hold several: a supplemental budget is an ordinance of its own.

create or replace function tracks.record_budget_enactment(
  p_period_id    uuid,
  p_ordinance_no text,
  p_enacted_on   date,
  p_remarks      text default null
)
returns tracks.budget_enactments
language plpgsql
security definer
set search_path = tracks, public
as $$
declare
  v_period    text;
  v_ordinance text := nullif(trim(p_ordinance_no), '');
  v_row       tracks.budget_enactments;
begin
  perform tracks.require_role(array['budget', 'planning_admin']);

  select status into v_period from tracks.aip_periods where id = p_period_id for share;
  if not found then
    raise exception 'AIP period not found.' using errcode = 'P0002';
  end if;

  if v_period = 'closed' then
    raise exception 'The period is closed. No enactment can be recorded in it.'
      using errcode = '23514';
  end if;

  if v_ordinance is null then
    raise exception 'The ordinance number is required.' using errcode = '23514';
  end if;

  if p_enacted_on is null then
    raise exception 'The date of enactment is required.' using errcode = '23514';
  end if;

  insert into tracks.budget_enactments (period_id, ordinance_no, enacted_on, remarks, recorded_by)
  values (p_period_id, v_ordinance, p_enacted_on, nullif(trim(p_remarks), ''),
          tracks.current_profile_id())
  returning * into v_row;

  perform tracks.write_audit('BUDGET_ENACTMENT_RECORDED', 'budget_enactment', v_row.id, null,
    jsonb_build_object('period_id', p_period_id, 'ordinance_no', v_row.ordinance_no,
                       'enacted_on', v_row.enacted_on));

  return v_row;
end;
$$;

-- ---------------------------------------------------------------------------
-- record_ppa_budget_adjustment
-- ---------------------------------------------------------------------------
--
-- Append-only. A correction is a later entry; the latest stands. A limit of 0 is
-- a limit: it says the ordinance funded nothing, which is not the same as
-- saying nothing.

create or replace function tracks.record_ppa_budget_adjustment(
  p_enactment_id  uuid,
  p_ppa_id        uuid,
  p_enacted_limit numeric,
  p_reason        text
)
returns tracks.ppa_budget_adjustments
language plpgsql
security definer
set search_path = tracks, public
as $$
declare
  v_enactment tracks.budget_enactments;
  v_period    text;
  v_kind      text;
  v_ppa_per   uuid;
  v_reason    text := nullif(trim(p_reason), '');
  v_row       tracks.ppa_budget_adjustments;
begin
  perform tracks.require_role(array['budget', 'planning_admin']);

  select * into v_enactment from tracks.budget_enactments where id = p_enactment_id;
  if not found then
    raise exception 'Enactment not found.' using errcode = 'P0002';
  end if;

  select status into v_period from tracks.aip_periods where id = v_enactment.period_id for share;
  if v_period = 'closed' then
    raise exception 'The period is closed. No adjustment can be recorded in it.'
      using errcode = '23514';
  end if;

  select p.row_kind, a.period_id into v_kind, v_ppa_per
    from tracks.ppas p join tracks.aips a on a.id = p.aip_id
   where p.id = p_ppa_id;
  if not found then
    raise exception 'PPA not found.' using errcode = 'P0002';
  end if;

  if v_kind <> 'ppa' then
    raise exception 'A heading carries no money, so it takes no limit.' using errcode = '23514';
  end if;

  if v_ppa_per <> v_enactment.period_id then
    raise exception 'This PPA belongs to another period than the enactment.' using errcode = '23514';
  end if;

  if p_enacted_limit is null then
    raise exception 'The enacted limit is required.' using errcode = '23514';
  end if;

  if p_enacted_limit < 0 then
    raise exception 'The enacted limit cannot be negative.' using errcode = '23514';
  end if;

  if v_reason is null then
    raise exception 'A reason is required for an adjustment.' using errcode = '23514';
  end if;

  insert into tracks.ppa_budget_adjustments
    (enactment_id, ppa_id, enacted_limit, reason, recorded_by)
  values (p_enactment_id, p_ppa_id, p_enacted_limit, v_reason, tracks.current_profile_id())
  returning * into v_row;

  perform tracks.write_audit('PPA_BUDGET_ADJUSTED', 'ppa_budget_adjustment', v_row.id, null,
    jsonb_build_object('enactment_id', p_enactment_id, 'ppa_id', p_ppa_id,
                       'enacted_limit', v_row.enacted_limit),
    v_reason);

  return v_row;
end;
$$;

-- ---------------------------------------------------------------------------
-- link_ppmp_enactment
-- ---------------------------------------------------------------------------
--
-- States that the ordinance covers these plans. A plan holds one link, so
-- linking again replaces it, and the audit entry holds the ordinance it
-- replaced. Linking never restamps a plan: which version is being read is
-- fixed when it is submitted. Returns how many plans changed.
--
-- All or nothing: one plan in the wrong period, or none at all, and no plan is
-- linked.

create or replace function tracks.link_ppmp_enactment(
  p_enactment_id uuid,
  p_ppmp_ids     uuid[]
)
returns integer
language plpgsql
security definer
set search_path = tracks, public
as $$
declare
  v_enactment tracks.budget_enactments;
  v_period    text;
  v_ids       uuid[];
  v_found     integer;
  v_wrong     integer;
  v_plan      tracks.ppmps;
  v_changed   integer := 0;
begin
  perform tracks.require_role(array['budget', 'planning_admin']);

  select * into v_enactment from tracks.budget_enactments where id = p_enactment_id;
  if not found then
    raise exception 'Enactment not found.' using errcode = 'P0002';
  end if;

  select coalesce(array_agg(distinct x), '{}') into v_ids
    from unnest(p_ppmp_ids) x where x is not null;
  if cardinality(v_ids) = 0 then
    raise exception 'Name at least one plan to link.' using errcode = '23514';
  end if;

  -- The plans first, in id order.
  perform 1 from tracks.ppmps where id = any (v_ids) order by id for update;

  select per.status into v_period
    from tracks.aip_periods per where per.id = v_enactment.period_id for share;
  if v_period = 'closed' then
    raise exception 'The period is closed. No plan can be linked in it.' using errcode = '23514';
  end if;

  select count(*), count(*) filter (where a.period_id <> v_enactment.period_id)
    into v_found, v_wrong
    from tracks.ppmps m join tracks.aips a on a.id = m.aip_id
   where m.id = any (v_ids);

  if v_found <> cardinality(v_ids) then
    raise exception 'Procurement plan not found.' using errcode = 'P0002';
  end if;

  if v_wrong > 0 then
    raise exception '% plan(s) belong to another period than this enactment.', v_wrong
      using errcode = '23514';
  end if;

  for v_plan in
    select * from tracks.ppmps
     where id = any (v_ids) and enactment_id is distinct from p_enactment_id
     order by id
  loop
    update tracks.ppmps set enactment_id = p_enactment_id where id = v_plan.id;

    perform tracks.write_audit('PPMP_ENACTMENT_LINKED', 'ppmp', v_plan.id,
      jsonb_build_object('enactment_id', v_plan.enactment_id),
      jsonb_build_object('enactment_id', p_enactment_id, 'plan_status', v_plan.status));

    v_changed := v_changed + 1;
  end loop;

  return v_changed;
end;
$$;

revoke execute on function tracks.record_budget_enactment(uuid, text, date, text)            from public;
revoke execute on function tracks.record_ppa_budget_adjustment(uuid, uuid, numeric, text)    from public;
revoke execute on function tracks.link_ppmp_enactment(uuid, uuid[])                          from public;

grant execute on function tracks.record_budget_enactment(uuid, text, date, text)             to authenticated;
grant execute on function tracks.record_ppa_budget_adjustment(uuid, uuid, numeric, text)     to authenticated;
grant execute on function tracks.link_ppmp_enactment(uuid, uuid[])                           to authenticated;
