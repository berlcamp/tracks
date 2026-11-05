-- 0031_ppmp_hardening.sql — figures that cannot blank the year, and a signature
-- that holds under concurrent writes.
--
-- Nothing here changes who may do what. A sum stops being able to raise, a line
-- and a limit get a ceiling, a write is judged again after waiting for the plan,
-- and issuing asks for the head's signature as well as the BAC's. can_edit_ppa,
-- can_modify_aip_structure, set_period_status, review_ppa and accept_aip are not
-- touched.

-- ---------------------------------------------------------------------------
-- An aggregate is not narrowed
-- ---------------------------------------------------------------------------
--
-- A line may hold just under 10^14, so two of them overflow a sum cast to
-- numeric(16,2), and the view raises for every reader. listPpmpTotals filters by
-- period, so one plan's raise took out every plan of the year, and the plan's own
-- screen lost its bands, which is the only way to reach the lines to delete them.
-- So the columns that add up are plain numeric. They stay at two decimals because
-- what they add is numeric(16,2) and their floor is 0.00, not 0.
--
-- A view column cannot change type in place, so all three are rebuilt, dependents
-- first. v_ppmp_rows and v_enactable_ppas depend on none of them: the first has
-- no aggregate, and the second's cast is of MOOE + CO on one PPA, which the
-- generated amount_total already holds within numeric(16,2). The functions that
-- read these views (submit_ppmp, issue_ppmp, demo_ppmp_issue) are late-bound and
-- hold no dependency that would stop the drop.

drop view tracks.v_ppmp_period_totals;
drop view tracks.v_ppmp_totals;
drop view tracks.v_ppmp_ppa_standing;

create view tracks.v_ppmp_ppa_standing
with (security_invoker = true) as
select
  m.id                                           as ppmp_id,
  m.aip_id,
  p.id                                           as ppa_id,
  p.ref_code,
  p.description,
  p.sort_order                                   as ppa_sort_order,
  coalesce(adj.enacted_limit, p.amount_mooe + p.amount_co) as limit_amount,
  case when adj.enacted_limit is not null then 'enacted' else 'aip' end as limit_source,
  coalesce(ln.programmed, 0.00)                  as programmed,
  coalesce(adj.enacted_limit, p.amount_mooe + p.amount_co)
    - coalesce(ln.programmed, 0.00)              as remaining,
  coalesce(ln.programmed, 0.00)
    > coalesce(adj.enacted_limit, p.amount_mooe + p.amount_co) as over_limit,
  coalesce(ln.line_count, 0)                     as line_count
from tracks.aips a
join tracks.ppmps m on m.aip_id = a.id
join tracks.ppas p  on p.aip_id = a.id and p.row_kind = 'ppa'
left join lateral (
  select sum(i.amount) as programmed, count(*) as line_count
  from tracks.ppmp_items i
  where i.ppmp_id = m.id and i.ppa_id = p.id
) ln on true
left join lateral (
  select x.enacted_limit
  from tracks.budget_enactments linked
  join tracks.budget_enactments e
    on e.period_id = linked.period_id and e.enacted_on <= linked.enacted_on
  join tracks.ppa_budget_adjustments x
    on x.enactment_id = e.id and x.ppa_id = p.id
  where linked.id = m.enactment_id
    and ((m.status in ('draft', 'returned') and m.enactment_id is not null)
      or (m.status in ('submitted', 'issued') and m.stage = 'final'))
  order by e.enacted_on desc, x.recorded_at desc, x.id desc
  limit 1
) adj on true
where coalesce(ln.line_count, 0) > 0 or tracks.ppa_is_approved(p.id);

revoke insert, update, delete on tracks.v_ppmp_ppa_standing from authenticated;
grant select on tracks.v_ppmp_ppa_standing to authenticated;

create view tracks.v_ppmp_totals
with (security_invoker = true) as
select
  m.id                                           as ppmp_id,
  m.aip_id,
  a.period_id,
  a.department_id,
  a.kind,
  a.fund_id,
  m.status,
  m.stage,
  m.version_no,
  coalesce(t.total, 0.00)                        as total,
  coalesce(t.line_count, 0)                      as line_count,
  coalesce(t.dept_pending, 0)                    as dept_pending,
  coalesce(t.dept_approved, 0)                   as dept_approved,
  coalesce(t.bac_pending, 0)                     as bac_pending,
  coalesce(t.bac_approved, 0)                    as bac_approved,
  coalesce(t.bac_returned, 0)                    as bac_returned,
  coalesce(o.over_limit_count, 0)                as over_limit_count
from tracks.aips a
join tracks.ppmps m on m.aip_id = a.id
left join lateral (
  select sum(i.amount)                                          as total,
         count(*)                                               as line_count,
         count(*) filter (where s.dept_status = 'pending')      as dept_pending,
         count(*) filter (where s.dept_status = 'approved')     as dept_approved,
         count(*) filter (where s.bac_status = 'pending')       as bac_pending,
         count(*) filter (where s.bac_status = 'approved')      as bac_approved,
         count(*) filter (where s.bac_status = 'returned')      as bac_returned
  from tracks.ppmp_items i
  join tracks.v_ppmp_item_status s on s.item_id = i.id
  where i.ppmp_id = m.id
) t on true
left join lateral (
  select count(*) as over_limit_count
  from tracks.v_ppmp_ppa_standing st
  where st.ppmp_id = m.id and st.over_limit
) o on true;

revoke insert, update, delete on tracks.v_ppmp_totals from authenticated;
grant select on tracks.v_ppmp_totals to authenticated;

create view tracks.v_ppmp_period_totals
with (security_invoker = true) as
select
  a.period_id,
  a.kind,
  a.fund_id,
  a.department_id,
  (grouping(a.department_id) = 1)                as is_city,
  coalesce(sum(t.total), 0.00)                   as total,
  coalesce(sum(t.line_count), 0)::bigint         as line_count,
  count(t.ppmp_id)::bigint                       as plan_count
from tracks.aips a
join tracks.v_ppmp_totals t on t.aip_id = a.id
group by grouping sets (
  (a.period_id, a.kind, a.fund_id, a.department_id),
  (a.period_id, a.kind, a.fund_id)
);

revoke insert, update, delete on tracks.v_ppmp_period_totals from authenticated;
grant select on tracks.v_ppmp_period_totals to authenticated;

-- ---------------------------------------------------------------------------
-- A ceiling on one line and one limit
-- ---------------------------------------------------------------------------
--
-- One trillion pesos. The demo year's NTA is under two billion and the largest city
-- budgets in the country are in the tens of billions, so no real procurement line or
-- enacted limit comes within an order of magnitude of it; the point is to stop a
-- slipped figure well short of the type's limit. Applying this fails, loudly and
-- whole, if a row is over it.

alter table tracks.ppmp_items
  add constraint ppmp_items_amount_cap check (amount <= 1000000000000);

alter table tracks.ppa_budget_adjustments
  add constraint ppa_budget_adjustments_limit_cap check (enacted_limit <= 1000000000000);

-- ---------------------------------------------------------------------------
-- A write is judged again once it has waited for the plan
-- ---------------------------------------------------------------------------
--
-- The policies ask can_modify_ppmp_structure and can_edit_ppmp_item, whose stable
-- reads use the statement's snapshot. A write that began before submit_ppmp or
-- review_ppmp_item committed passes on what it saw: the insert then waits only on
-- the foreign key's check of the plan and lands in a submitted plan, unsigned, and
-- the update does not wait at all, so the head approves a figure that is changing
-- underneath them.
--
-- So the trigger takes FOR SHARE on the plan, which waits for whoever is moving it,
-- and asks the same two functions again. This function is volatile, so each of its
-- statements takes a fresh snapshot and sees what that transaction committed. The
-- rule stays where it is; only the moment it is asked changes.
--
-- WHO IS JUDGED. Only a write made as `authenticated`, which is all that RLS judges
-- in the first place. A definer function writing here runs as its owner and answers
-- for itself, as the demo seed does.
-- A definer trigger could not tell the two apart, because inside it current_user is
-- always the owner, so the trigger function is now the invoker and the two reads
-- that need the owner's sight are definers of their own.
--
-- THE LOCKS. An UPDATE already holds the line FOR NO KEY UPDATE by the time a BEFORE
-- trigger runs, so its order is line, then plan, against the workflow's plan, then
-- AIP and period. That does not close a cycle: while holding the plan the workflow
-- touches a line only by inserting a review, whose foreign key takes FOR KEY SHARE,
-- which does not conflict with FOR NO KEY UPDATE. The wipe and the demo reset take
-- lines before plans, the same order as here. Nothing further is locked from here
-- and nothing here upgrades a lock: a share already held is not waited for again, so
-- a statement over several lines of one plan cannot wait on itself. insert_ppmp_item
-- shifts no line, because a new line takes the midpoint.
--
-- DELETE stays out, and that is deliberate. A delete holds the line FOR UPDATE, which
-- DOES conflict with that FOR KEY SHARE: waiting on the plan from there would deadlock
-- against a head reviewing the same line.

create or replace function tracks.ppmp_recheck_line_write(
  p_ppmp_id uuid,
  p_ppa_id  uuid,
  p_item_id uuid
)
returns void
language plpgsql
security definer
set search_path = tracks, public
as $$
begin
  perform 1 from tracks.ppmps where id = p_ppmp_id for share;

  if (p_item_id is null
        and not (tracks.can_modify_ppmp_structure(p_ppmp_id) and tracks.ppa_is_approved(p_ppa_id)))
     or (p_item_id is not null and not tracks.can_edit_ppmp_item(p_item_id)) then
    raise exception 'This plan is locked. A line can be changed only while the plan is a draft, or while it is returned and the BAC returned that line.'
      using errcode = '42501';
  end if;
end;
$$;

-- Definer for the reason 0024 gives: a plan out of the writer's sight would come
-- back as no row, and a null stamp says the line was never changed in any version.
create or replace function tracks.ppmp_plan_version(p_ppmp_id uuid)
returns integer
language sql
stable
security definer
set search_path = tracks, public
as $$
  select version_no from tracks.ppmps where id = p_ppmp_id;
$$;

revoke execute on function tracks.ppmp_recheck_line_write(uuid, uuid, uuid) from public;
revoke execute on function tracks.ppmp_plan_version(uuid)                   from public;
grant execute on function tracks.ppmp_recheck_line_write(uuid, uuid, uuid)  to authenticated;
grant execute on function tracks.ppmp_plan_version(uuid)                    to authenticated;

create or replace function tracks.ppmp_items_before_write()
returns trigger
language plpgsql
security invoker
set search_path = tracks, public
as $$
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
  end if;

  if current_user = 'authenticated' then
    perform tracks.ppmp_recheck_line_write(
      new.ppmp_id, new.ppa_id, case when tg_op = 'UPDATE' then old.id end);
  end if;

  if tg_op = 'UPDATE'
     and (to_jsonb(new) - 'sort_order' - 'updated_at' - 'changed_in_version' - 'amount')
       = (to_jsonb(old) - 'sort_order' - 'updated_at' - 'changed_in_version' - 'amount') then
    new.changed_in_version := old.changed_in_version;
    return new;
  end if;

  new.changed_in_version := tracks.ppmp_plan_version(new.ppmp_id);
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- submit_ppmp — a refusal says which line
-- ---------------------------------------------------------------------------
--
-- As defined in 0026, with the line numbers the form prints in the two refusals
-- about a line: a head with 200 lines cannot act on "3 line(s)".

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
  v_numbers    text;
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

  -- Filtered outside the view's window, so a line keeps the number it prints with
  -- however few of them are at fault.
  select count(*), string_agg(r.line_no::text, ', ' order by r.line_no) into v_count, v_numbers
    from tracks.v_ppmp_rows r
   where r.ppmp_id = p_ppmp_id
     and (r.delivery_start is null
          or coalesce(trim(r.source_of_funds), '') = ''
          or r.amount = 0
          or (not r.by_administration
              and (r.mode_id is null
                   or r.pre_procurement_conference is null
                   or r.procurement_start is null
                   or r.procurement_end is null
                   or not r.market_scoping_attached)));
  if v_count > 0 then
    raise exception '% line(s) are incomplete (line no. %).', v_count, v_numbers
      using errcode = '23514';
  end if;

  if v_plan.version_no > 1 then
    select count(*), string_agg(r.line_no::text, ', ' order by r.line_no) into v_count, v_numbers
      from tracks.v_ppmp_rows r
     where r.ppmp_id = p_ppmp_id
       and r.changed_in_version = v_plan.version_no
       and coalesce(trim(r.remarks), '') = '';
    if v_count > 0 then
      raise exception '% line(s) changed in this update need the basis of change in the remarks (line no. %).', v_count, v_numbers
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
-- issue_ppmp — the head's signature as well as the BAC's
-- ---------------------------------------------------------------------------
--
-- As defined in 0026, with one more refusal, and a total that is no narrower than
-- the view it reads.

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
  v_total      numeric;
  v_numbers    text;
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

  -- The BAC's reading does not stand in for the head's signature. A line can be
  -- unsigned here only if it got past the lock, so this is the last place that
  -- can stop it reaching the printed form under the head's name.
  select count(*), string_agg(r.line_no::text, ', ' order by r.line_no) into v_count, v_numbers
    from tracks.v_ppmp_rows r
   where r.ppmp_id = p_ppmp_id and r.dept_status <> 'approved';
  if v_count > 0 then
    raise exception '% line(s) are not approved by the department head (line no. %). Return them so the head can read them.', v_count, v_numbers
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
