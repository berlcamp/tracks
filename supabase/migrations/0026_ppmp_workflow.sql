-- 0026_ppmp_workflow.sql — two readings, then it is issued.
--
--   draft ──submit_ppmp──▶ submitted ──issue_ppmp──▶ issued
--     ▲                     │     ▲                    │
--     │         return_ppmp ▼     │ submit_ppmp        │
--     │◀─ recall_ppmp ─ returned ─┘                    │
--     ├◀─ recall_ppmp ─ submitted                      │
--     └──────────── start_ppmp_update ─────────────────┘
--
-- Every function here runs as its owner, so no policy stands behind it and the
-- views it reads apply no office filter. What a definer function owes you is
-- written out at its top: who may call it, for which office, and on what status.
--
-- WHO. Roles are read with current_role_name(), not has_role(), because
-- has_role() answers yes for a super administrator. Here that administrator
-- follows the planning administrator, who neither signs for an office nor reads
-- for the BAC. Comparing an office with `is distinct from` matters as much: an
-- account with no office has a null department, and `not (a = null)` is null,
-- which an IF does not treat as a refusal.
--
-- THE ORDER OF THE LOCKS. The plan first, so two people moving it take turns.
-- Then FOR SHARE on its AIP and period, as open_ppmp does, so a reopen or a
-- closed period cannot land between the check and the write.
--
-- ERRORS. 42501 is a refusal of role, 23514 a rule, P0002 nothing there.

-- ---------------------------------------------------------------------------
-- review_ppmp_item — one entry point for both readings
-- ---------------------------------------------------------------------------
--
-- The stage follows from the plan's status, not from an argument, so a head
-- cannot record the BAC's decision by passing a different stage. A later BAC
-- decision replaces an earlier one: that is how it takes back an approval when
-- the limit has moved under a line it already read.
--
-- A head who returns a line the BAC had approved takes the BAC's approval with
-- it. Returning thaws the line as withdrawing does, and an approval left
-- standing would let the corrected figure through unread.

create or replace function tracks.review_ppmp_item(
  p_item_id  uuid,
  p_decision text,
  p_remarks  text default null
)
returns tracks.ppmp_item_reviews
language plpgsql
security definer
set search_path = tracks, public
as $$
declare
  v_ppmp_id    uuid;
  v_department uuid;
  v_plan       tracks.ppmps;
  v_period     text;
  v_stage      text;
  v_bac_status text;
  v_remarks    text := nullif(trim(p_remarks), '');
  v_review     tracks.ppmp_item_reviews;
  v_cleared    boolean := false;
begin
  if p_decision is null or p_decision not in ('approved', 'returned') then
    raise exception 'Unknown decision %.', p_decision using errcode = '22023';
  end if;

  select ppmp_id, department_id into v_ppmp_id, v_department
    from tracks.ppmp_items where id = p_item_id;
  if not found then
    raise exception 'Procurement line not found.' using errcode = 'P0002';
  end if;

  select * into v_plan from tracks.ppmps where id = v_ppmp_id for update;

  select per.status into v_period
    from tracks.aips a
    join tracks.aip_periods per on per.id = a.period_id
   where a.id = v_plan.aip_id
     for share;

  if v_period = 'closed' then
    raise exception 'The period is closed. This plan can no longer be reviewed.'
      using errcode = '23514';
  end if;

  v_stage := case
    when v_plan.status in ('draft', 'returned') then 'department'
    when v_plan.status = 'submitted' then 'bac'
  end;

  if v_stage is null then
    raise exception 'This plan is %. Start an update to review it again.', v_plan.status
      using errcode = '23514';
  end if;

  if v_stage = 'department' then
    if tracks.current_role_name() is distinct from 'dept_head'
       or v_department is distinct from tracks.current_department_id() then
      raise exception 'Only the department head of this office reviews its lines.'
        using errcode = '42501';
    end if;
  elsif tracks.current_role_name() is distinct from 'bac_secretariat' then
    raise exception 'Only the BAC Secretariat reviews a submitted plan.'
      using errcode = '42501';
  end if;

  select bac_status into v_bac_status
    from tracks.v_ppmp_item_status where item_id = p_item_id;

  if v_plan.status = 'returned' and v_bac_status <> 'returned' then
    raise exception 'While a plan is returned, only the lines the BAC returned can be reviewed.'
      using errcode = '23514';
  end if;

  if p_decision = 'returned' and v_remarks is null then
    raise exception 'Say what needs correcting before sending a line back.'
      using errcode = '23514';
  end if;

  insert into tracks.ppmp_item_reviews (item_id, stage, decision, remarks, reviewed_by)
  values (p_item_id, v_stage, p_decision, v_remarks, tracks.current_profile_id())
  returning * into v_review;

  if v_stage = 'department' and p_decision = 'returned' and v_bac_status = 'approved' then
    insert into tracks.ppmp_item_reviews (item_id, stage, decision, remarks, reviewed_by)
    values (p_item_id, 'bac', 'withdrawn', v_remarks, tracks.current_profile_id());
    v_cleared := true;
  end if;

  perform tracks.write_audit(
    case when p_decision = 'approved' then 'PPMP_ITEM_APPROVED' else 'PPMP_ITEM_RETURNED' end,
    'ppmp_item', p_item_id, null,
    jsonb_build_object('stage', v_stage, 'remarks', v_remarks,
                       'bac_approval_withdrawn', v_cleared));

  return v_review;
end;
$$;

-- ---------------------------------------------------------------------------
-- withdraw_ppmp_item_approval — how a frozen line thaws
-- ---------------------------------------------------------------------------
--
-- In a draft the entry goes in at both stages, so the changed line is read by
-- both readers again. On a returned plan it goes in at the department's alone:
-- the line stands returned by the BAC, which is what keeps it editable there and
-- keeps it in front of the BAC afterwards, and withdrawing the return would lock
-- the head out of the line they are correcting.

create or replace function tracks.withdraw_ppmp_item_approval(
  p_item_id uuid,
  p_reason  text
)
returns void
language plpgsql
security definer
set search_path = tracks, public
as $$
declare
  v_ppmp_id     uuid;
  v_department  uuid;
  v_plan        tracks.ppmps;
  v_period      text;
  v_dept_status text;
  v_bac_status  text;
  v_reason      text := nullif(trim(p_reason), '');
begin
  select ppmp_id, department_id into v_ppmp_id, v_department
    from tracks.ppmp_items where id = p_item_id;
  if not found then
    raise exception 'Procurement line not found.' using errcode = 'P0002';
  end if;

  select * into v_plan from tracks.ppmps where id = v_ppmp_id for update;

  if tracks.current_role_name() is distinct from 'dept_head'
     or v_department is distinct from tracks.current_department_id() then
    raise exception 'Only the department head of this office withdraws an approval.'
      using errcode = '42501';
  end if;

  select per.status into v_period
    from tracks.aips a
    join tracks.aip_periods per on per.id = a.period_id
   where a.id = v_plan.aip_id
     for share;

  if v_period = 'closed' then
    raise exception 'The period is closed. This plan can no longer be changed.'
      using errcode = '23514';
  end if;

  if v_reason is null then
    raise exception 'A reason is required to withdraw an approval.' using errcode = '23514';
  end if;

  if v_plan.status not in ('draft', 'returned') then
    raise exception 'An approval cannot be withdrawn while the plan is %.', v_plan.status
      using errcode = '23514';
  end if;

  select dept_status, bac_status into v_dept_status, v_bac_status
    from tracks.v_ppmp_item_status where item_id = p_item_id;

  if v_plan.status = 'returned' and v_bac_status <> 'returned' then
    raise exception 'While a plan is returned, only the lines the BAC returned can be changed.'
      using errcode = '23514';
  end if;

  if v_dept_status <> 'approved' then
    raise exception 'This line has no approval to withdraw.' using errcode = '23514';
  end if;

  insert into tracks.ppmp_item_reviews (item_id, stage, decision, remarks, reviewed_by)
  values (p_item_id, 'department', 'withdrawn', v_reason, tracks.current_profile_id());

  if v_plan.status = 'draft' then
    insert into tracks.ppmp_item_reviews (item_id, stage, decision, remarks, reviewed_by)
    values (p_item_id, 'bac', 'withdrawn', v_reason, tracks.current_profile_id());
  end if;

  perform tracks.write_audit('PPMP_ITEM_WITHDRAWN', 'ppmp_item', p_item_id, null,
                             jsonb_build_object('plan_status', v_plan.status), v_reason);
end;
$$;

-- ---------------------------------------------------------------------------
-- submit_ppmp — the head's signature on the lines
-- ---------------------------------------------------------------------------
--
-- The stage is stamped here, and from here v_ppmp_ppa_standing reads the limit
-- by it. A draft with an ordinance linked is already held to the enacted figure,
-- so the question asked below is the one that stands after the stamp.
--
-- Partial lines can be saved, so this is where a line has to be whole. A line
-- procured by administration has no tender to schedule and no market to scope.

create or replace function tracks.submit_ppmp(p_ppmp_id uuid)
returns tracks.ppmps
language plpgsql
security definer
set search_path = tracks, public
as $$
declare
  v_plan       tracks.ppmps;
  v_department uuid;
  v_aip_status text;
  v_period     text;
  v_lines      integer;
  v_count      integer;
  v_ppas       text;
  v_stage      text;
begin
  select * into v_plan from tracks.ppmps where id = p_ppmp_id for update;
  if not found then
    raise exception 'Procurement plan not found.' using errcode = 'P0002';
  end if;

  select a.department_id, a.status, per.status
    into v_department, v_aip_status, v_period
    from tracks.aips a
    join tracks.aip_periods per on per.id = a.period_id
   where a.id = v_plan.aip_id
     for share;

  if tracks.current_role_name() is distinct from 'dept_head'
     or v_department is distinct from tracks.current_department_id() then
    raise exception 'Only the department head of this office may submit its plan.'
      using errcode = '42501';
  end if;

  if v_period = 'closed' then
    raise exception 'The period is closed. This plan can no longer be submitted.'
      using errcode = '23514';
  end if;

  if v_plan.status not in ('draft', 'returned') then
    raise exception 'This plan is already %.', v_plan.status using errcode = '23514';
  end if;

  if v_aip_status <> 'accepted' then
    raise exception 'The AIP beneath this plan is %, not accepted. The plan waits for it.', v_aip_status
      using errcode = '23514';
  end if;

  select count(*) into v_lines from tracks.ppmp_items where ppmp_id = p_ppmp_id;
  if v_lines = 0 then
    raise exception 'Cannot submit a plan with no lines.' using errcode = '23514';
  end if;

  -- The head signs for every line, not for the folder.
  select count(*) into v_count
    from tracks.ppmp_items i
    join tracks.v_ppmp_item_status s on s.item_id = i.id
   where i.ppmp_id = p_ppmp_id and s.dept_status <> 'approved';
  if v_count > 0 then
    raise exception 'Approve every line before submitting: % still waiting.', v_count
      using errcode = '23514';
  end if;

  select string_agg(coalesce(p.ref_code, p.description), ', ' order by p.sort_order) into v_ppas
    from tracks.ppas p
   where p.aip_id = v_plan.aip_id
     and exists (select 1 from tracks.ppmp_items i
                  where i.ppmp_id = p_ppmp_id and i.ppa_id = p.id)
     and not tracks.ppa_is_approved(p.id);
  if v_ppas is not null then
    raise exception 'City Planning has not approved the PPA these lines stand under: %.', v_ppas
      using errcode = '23514';
  end if;

  select string_agg(
           format('%s (programmed %s, limit %s)',
                  coalesce(ref_code, description), programmed, limit_amount),
           ', ' order by ppa_sort_order) into v_ppas
    from tracks.v_ppmp_ppa_standing
   where ppmp_id = p_ppmp_id and over_limit;
  if v_ppas is not null then
    raise exception 'Lines exceed the limit on: %.', v_ppas using errcode = '23514';
  end if;

  select count(*) into v_count
    from tracks.ppmp_items i
   where i.ppmp_id = p_ppmp_id
     and (i.delivery_start is null
          or coalesce(trim(i.source_of_funds), '') = ''
          or i.amount = 0
          or (not i.by_administration
              and (i.mode_id is null
                   or i.pre_procurement_conference is null
                   or i.procurement_start is null
                   or i.procurement_end is null
                   or not i.market_scoping_attached)));
  if v_count > 0 then
    raise exception '% line(s) are incomplete.', v_count using errcode = '23514';
  end if;

  if v_plan.version_no > 1 then
    select count(*) into v_count
      from tracks.ppmp_items i
     where i.ppmp_id = p_ppmp_id
       and i.changed_in_version = v_plan.version_no
       and coalesce(trim(i.remarks), '') = '';
    if v_count > 0 then
      raise exception '% line(s) changed in this update need the basis of change in the remarks.', v_count
        using errcode = '23514';
    end if;
  end if;

  v_stage := case when v_plan.enactment_id is not null then 'final' else 'indicative' end;

  update tracks.ppmps
     set status       = 'submitted',
         stage        = v_stage,
         submitted_at = now(),
         submitted_by = tracks.current_profile_id()
   where id = p_ppmp_id
   returning * into v_plan;

  perform tracks.write_audit('PPMP_SUBMITTED', 'ppmp', p_ppmp_id, null,
    jsonb_build_object('stage', v_stage, 'version_no', v_plan.version_no, 'line_count', v_lines));

  return v_plan;
end;
$$;

-- ---------------------------------------------------------------------------
-- return_ppmp — the BAC reads the whole plan, then sends it back
-- ---------------------------------------------------------------------------
--
-- Marking a line returned leaves the plan submitted, so that the BAC can keep
-- reading. The department's entry is what unfreezes each returned line, and it
-- carries what the BAC said, because that is what the head has to act on.

create or replace function tracks.return_ppmp(p_ppmp_id uuid)
returns tracks.ppmps
language plpgsql
security definer
set search_path = tracks, public
as $$
declare
  v_plan   tracks.ppmps;
  v_period text;
  v_count  integer;
begin
  select * into v_plan from tracks.ppmps where id = p_ppmp_id for update;
  if not found then
    raise exception 'Procurement plan not found.' using errcode = 'P0002';
  end if;

  if tracks.current_role_name() is distinct from 'bac_secretariat' then
    raise exception 'Only the BAC Secretariat sends a plan back.' using errcode = '42501';
  end if;

  select per.status into v_period
    from tracks.aips a
    join tracks.aip_periods per on per.id = a.period_id
   where a.id = v_plan.aip_id
     for share;

  if v_period = 'closed' then
    raise exception 'The period is closed. This plan can no longer be sent back.'
      using errcode = '23514';
  end if;

  if v_plan.status <> 'submitted' then
    raise exception 'Only a submitted plan can be sent back. This one is %.', v_plan.status
      using errcode = '23514';
  end if;

  insert into tracks.ppmp_item_reviews (item_id, stage, decision, remarks, reviewed_by)
  select s.item_id, 'department', 'withdrawn', s.bac_remarks, tracks.current_profile_id()
    from tracks.v_ppmp_item_status s
   where s.ppmp_id = p_ppmp_id and s.bac_status = 'returned';

  get diagnostics v_count = row_count;
  if v_count = 0 then
    raise exception 'No line is marked returned, so there is nothing to send back.'
      using errcode = '23514';
  end if;

  update tracks.ppmps set status = 'returned' where id = p_ppmp_id returning * into v_plan;

  perform tracks.write_audit('PPMP_RETURNED', 'ppmp', p_ppmp_id, null,
                             jsonb_build_object('returned_lines', v_count));

  return v_plan;
end;
$$;

-- ---------------------------------------------------------------------------
-- recall_ppmp — the head takes it back
-- ---------------------------------------------------------------------------
--
-- Every review entry stays. A line the BAC returned is still returned, and one
-- it approved is still approved, so nobody reads again what did not change.

create or replace function tracks.recall_ppmp(p_ppmp_id uuid, p_reason text)
returns tracks.ppmps
language plpgsql
security definer
set search_path = tracks, public
as $$
declare
  v_plan       tracks.ppmps;
  v_department uuid;
  v_period     text;
  v_from       text;
  v_reason     text := nullif(trim(p_reason), '');
begin
  select * into v_plan from tracks.ppmps where id = p_ppmp_id for update;
  if not found then
    raise exception 'Procurement plan not found.' using errcode = 'P0002';
  end if;

  select a.department_id, per.status into v_department, v_period
    from tracks.aips a
    join tracks.aip_periods per on per.id = a.period_id
   where a.id = v_plan.aip_id
     for share;

  if tracks.current_role_name() is distinct from 'dept_head'
     or v_department is distinct from tracks.current_department_id() then
    raise exception 'Only the department head of this office may recall its plan.'
      using errcode = '42501';
  end if;

  if v_period = 'closed' then
    raise exception 'The period is closed. This plan can no longer be recalled.'
      using errcode = '23514';
  end if;

  if v_reason is null then
    raise exception 'A reason is required to recall a plan.' using errcode = '23514';
  end if;

  if v_plan.status not in ('submitted', 'returned') then
    raise exception 'Only a submitted or returned plan can be recalled. This one is %.', v_plan.status
      using errcode = '23514';
  end if;

  v_from := v_plan.status;

  update tracks.ppmps set status = 'draft' where id = p_ppmp_id returning * into v_plan;

  perform tracks.write_audit('PPMP_RECALLED', 'ppmp', p_ppmp_id,
                             jsonb_build_object('status', v_from), null, v_reason);

  return v_plan;
end;
$$;

-- ---------------------------------------------------------------------------
-- issue_ppmp — the snapshot, and the end of the line
-- ---------------------------------------------------------------------------
--
-- The limit is asked again because it can move after the lines were read. If it
-- has, the BAC returns a line it had approved and sends the plan back.
--
-- The snapshot holds values, not pointers: a mode renamed next year must not
-- rewrite a plan issued this year, so reprinting No. 1 gives the original. Money
-- and quantities are written as text, so that nothing between here and the
-- printed form can read them through a float.

create or replace function tracks.issue_ppmp(p_ppmp_id uuid)
returns tracks.ppmps
language plpgsql
security definer
set search_path = tracks, public
as $$
declare
  v_plan       tracks.ppmps;
  v_year       integer;
  v_office     text;
  v_aip_status text;
  v_period     text;
  v_count      integer;
  v_ppas       text;
  v_total      numeric(16,2);
  v_rows       jsonb;
begin
  select * into v_plan from tracks.ppmps where id = p_ppmp_id for update;
  if not found then
    raise exception 'Procurement plan not found.' using errcode = 'P0002';
  end if;

  if tracks.current_role_name() is distinct from 'bac_secretariat' then
    raise exception 'Only the BAC Secretariat issues a plan.' using errcode = '42501';
  end if;

  select a.status, per.status, per.year, d.display_name
    into v_aip_status, v_period, v_year, v_office
    from tracks.aips a
    join tracks.aip_periods per on per.id = a.period_id
    join tracks.departments d   on d.id = a.department_id
   where a.id = v_plan.aip_id
     for share of a, per;

  if v_period = 'closed' then
    raise exception 'The period is closed. This plan can no longer be issued.'
      using errcode = '23514';
  end if;

  if v_plan.status <> 'submitted' then
    raise exception 'Only a submitted plan can be issued. This one is %.', v_plan.status
      using errcode = '23514';
  end if;

  if v_aip_status <> 'accepted' then
    raise exception 'The AIP beneath this plan is %, not accepted. The plan waits for it.', v_aip_status
      using errcode = '23514';
  end if;

  select count(*) into v_count
    from tracks.v_ppmp_item_status s
   where s.ppmp_id = p_ppmp_id and s.bac_status <> 'approved';
  if v_count > 0 then
    raise exception '% line(s) are not approved by the BAC Secretariat.', v_count
      using errcode = '23514';
  end if;

  select string_agg(coalesce(p.ref_code, p.description), ', ' order by p.sort_order) into v_ppas
    from tracks.ppas p
   where p.aip_id = v_plan.aip_id
     and exists (select 1 from tracks.ppmp_items i
                  where i.ppmp_id = p_ppmp_id and i.ppa_id = p.id)
     and not tracks.ppa_is_approved(p.id);
  if v_ppas is not null then
    raise exception 'City Planning has not approved the PPA these lines stand under: %.', v_ppas
      using errcode = '23514';
  end if;

  select string_agg(
           format('%s (programmed %s, limit %s)',
                  coalesce(ref_code, description), programmed, limit_amount),
           ', ' order by ppa_sort_order) into v_ppas
    from tracks.v_ppmp_ppa_standing
   where ppmp_id = p_ppmp_id and over_limit;
  if v_ppas is not null then
    raise exception 'Lines exceed the limit on: %.', v_ppas using errcode = '23514';
  end if;

  select total into v_total from tracks.v_ppmp_totals where ppmp_id = p_ppmp_id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id',                         r.id,
           'line_no',                    r.line_no,
           'ppa_id',                     r.ppa_id,
           'ppa_ref_code',               r.ppa_ref_code,
           'ppa_description',            r.ppa_description,
           'description',                r.description,
           'procurement_type',           r.procurement_type,
           'by_administration',          r.by_administration,
           'lot_label',                  r.lot_label,
           'quantity',                   r.quantity::text,
           'unit',                       r.unit,
           'size_spec',                  r.size_spec,
           'mode_name',                  r.mode_name,
           'pre_procurement_conference', r.pre_procurement_conference,
           'procurement_start',          r.procurement_start,
           'procurement_end',            r.procurement_end,
           'delivery_start',             r.delivery_start,
           'delivery_end',               r.delivery_end,
           'source_of_funds',            r.source_of_funds,
           'amount',                     r.amount::text,
           'supporting_documents',       r.supporting_documents,
           'market_scoping_attached',    r.market_scoping_attached,
           'remarks',                    r.remarks
         ) order by r.line_no), '[]'::jsonb)
    into v_rows
    from tracks.v_ppmp_rows r
   where r.ppmp_id = p_ppmp_id;

  insert into tracks.ppmp_versions (ppmp_id, version_no, stage, issued_by, snapshot)
  values (p_ppmp_id, v_plan.version_no, v_plan.stage, tracks.current_profile_id(),
          jsonb_build_object(
            'fiscal_year', v_year,
            'department',  v_office,
            'stage',       v_plan.stage,
            'version_no',  v_plan.version_no,
            'total',       v_total::text,
            'rows',        v_rows));

  update tracks.ppmps
     set status    = 'issued',
         issued_at = now(),
         issued_by = tracks.current_profile_id()
   where id = p_ppmp_id
   returning * into v_plan;

  perform tracks.write_audit('PPMP_ISSUED', 'ppmp', p_ppmp_id, null,
    jsonb_build_object('version_no', v_plan.version_no, 'stage', v_plan.stage,
                       'total', v_total::text));

  return v_plan;
end;
$$;

-- ---------------------------------------------------------------------------
-- start_ppmp_update — the next number
-- ---------------------------------------------------------------------------
--
-- Lines keep their approvals, so an update of 3 lines in 200 means 3 lines read.
-- No review is reset: changing a line goes through withdrawing its approval.

create or replace function tracks.start_ppmp_update(p_ppmp_id uuid, p_reason text)
returns tracks.ppmps
language plpgsql
security definer
set search_path = tracks, public
as $$
declare
  v_plan       tracks.ppmps;
  v_department uuid;
  v_period     text;
  v_reason     text := nullif(trim(p_reason), '');
begin
  select * into v_plan from tracks.ppmps where id = p_ppmp_id for update;
  if not found then
    raise exception 'Procurement plan not found.' using errcode = 'P0002';
  end if;

  select a.department_id, per.status into v_department, v_period
    from tracks.aips a
    join tracks.aip_periods per on per.id = a.period_id
   where a.id = v_plan.aip_id
     for share;

  if tracks.current_role_name() is distinct from 'dept_head'
     or v_department is distinct from tracks.current_department_id() then
    raise exception 'Only the department head of this office may start an update.'
      using errcode = '42501';
  end if;

  if v_period = 'closed' then
    raise exception 'The period is closed. This plan can no longer be updated.'
      using errcode = '23514';
  end if;

  if v_reason is null then
    raise exception 'A reason is required to start an update.' using errcode = '23514';
  end if;

  if v_plan.status <> 'issued' then
    raise exception 'Only an issued plan can be updated. This one is %.', v_plan.status
      using errcode = '23514';
  end if;

  update tracks.ppmps
     set status     = 'draft',
         version_no = version_no + 1,
         stage      = null
   where id = p_ppmp_id
   returning * into v_plan;

  perform tracks.write_audit('PPMP_UPDATE_STARTED', 'ppmp', p_ppmp_id, null,
                             jsonb_build_object('version_no', v_plan.version_no), v_reason);

  return v_plan;
end;
$$;

-- ---------------------------------------------------------------------------
-- Execute
-- ---------------------------------------------------------------------------

revoke execute on function tracks.review_ppmp_item(uuid, text, text)         from public;
revoke execute on function tracks.withdraw_ppmp_item_approval(uuid, text)    from public;
revoke execute on function tracks.submit_ppmp(uuid)                          from public;
revoke execute on function tracks.return_ppmp(uuid)                          from public;
revoke execute on function tracks.recall_ppmp(uuid, text)                    from public;
revoke execute on function tracks.issue_ppmp(uuid)                           from public;
revoke execute on function tracks.start_ppmp_update(uuid, text)              from public;

grant execute on function tracks.review_ppmp_item(uuid, text, text)          to authenticated;
grant execute on function tracks.withdraw_ppmp_item_approval(uuid, text)     to authenticated;
grant execute on function tracks.submit_ppmp(uuid)                           to authenticated;
grant execute on function tracks.return_ppmp(uuid)                           to authenticated;
grant execute on function tracks.recall_ppmp(uuid, text)                     to authenticated;
grant execute on function tracks.issue_ppmp(uuid)                            to authenticated;
grant execute on function tracks.start_ppmp_update(uuid, text)               to authenticated;
