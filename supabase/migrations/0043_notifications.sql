-- 0043_notifications.sql
--
-- The bell in the header: what has happened to the AIPs and PPAs the reader answers
-- for, in the role and office they are working as.
--
-- Nothing is written when something happens. Every event is already on record in
-- `audit_logs`, `ppa_reviews` and `ppa_revisions`, and who it concerns follows from the
-- reader's role, so a notification is a reading of those and not a copy. A copy made for
-- each recipient would go to whoever held the role that day, and one that failed to
-- write would take the submission down with it.
--
--   dept_encoder    decisions and edits by others on the rows they wrote, and their
--                   office's AIP submitted, returned and accepted
--   dept_head       rows submitted to them or taken back, City Planning's decisions and
--                   edits, returned rows corrected, the AIP returned and accepted
--   planning_*      AIPs submitted and returned rows corrected; the administrator also
--                   hears of an AIP accepted
--   everyone else   the year's programme approved or closed
--
-- The reader's own actions are left out. The one thing stored is when each person last
-- looked.

create table tracks.notification_reads (
  profile_id uuid not null references tracks.profiles(id) on delete cascade,
  -- The role and office looked as: what was read in one office says nothing of another.
  scope      text not null,
  seen_until timestamptz not null,
  primary key (profile_id, scope)
);

-- No write policy: mark_notifications_seen() is the only way in.
alter table tracks.notification_reads enable row level security;
create policy notification_reads_read on tracks.notification_reads for select to authenticated
  using (profile_id = (select tracks.current_profile_id()));
revoke all on tracks.notification_reads from authenticated, anon;
grant select on tracks.notification_reads to authenticated;

-- The bell asks for the last 30 days, every minute or so, of logs that only grow.
create index audit_logs_recent_idx    on tracks.audit_logs (created_at desc);
create index ppa_reviews_recent_idx   on tracks.ppa_reviews (reviewed_at desc);
create index ppa_revisions_recent_idx on tracks.ppa_revisions (changed_at desc);

create or replace function tracks.notification_scope()
returns text
language sql stable security invoker
set search_path = tracks, public
as $$
  select coalesce(tracks.current_role_name(), 'none') || ':'
      || coalesce(tracks.current_department_id()::text, '');
$$;

-- Invoker, so it shows nobody a row they could not open: a draft's are still only for
-- whoever reads the draft.
create or replace function tracks.my_notifications(p_limit integer default 30)
returns table (
  kind       text,
  at         timestamptz,
  actor      text,
  aip_id     uuid,
  period_id  uuid,
  year       integer,
  office     text,
  aip_kind   text,
  supplemental_no integer,
  fund_label text,
  item_count integer,
  item       text,     -- the PPA, when there is one
  detail     text,     -- a reason, or the programme's new status
  unread     boolean
)
language plpgsql stable security invoker
set search_path = tracks, public
as $$
#variable_conflict use_column
declare
  v_me       uuid := tracks.current_profile_id();
  -- A super administrator testing as nobody reads what the administrator reads.
  v_role     text := coalesce(tracks.current_role_name(),
                              case when tracks.is_super_admin() then 'planning_admin' end);
  v_office   uuid := tracks.current_department_id();
  v_planning boolean;
  v_head     boolean;
  v_encoder  boolean;
  v_since    timestamptz;
  v_seen     timestamptz;
begin
  if v_me is null or v_role is null then
    return;
  end if;
  v_planning := v_role in ('planning_staff', 'planning_admin');
  v_head     := v_role = 'dept_head' and v_office is not null;
  v_encoder  := v_role = 'dept_encoder' and v_office is not null;

  select greatest(now() - interval '30 days', p.created_at) into v_since
    from tracks.profiles p where p.id = v_me;
  select r.seen_until into v_seen from tracks.notification_reads r
   where r.profile_id = v_me and r.scope = tracks.notification_scope();
  v_seen := coalesce(v_seen, '-infinity');

  return query
  with events as (
    -- 1. The document itself.
    select l.action as kind, l.created_at as at, l.profile_id as actor_id, a.id as aip_id,
           null::uuid as period_id, null::uuid as ppa_id, null::text as item,
           (l.new_values ->> 'row_count')::integer as rows,
           l.new_values ->> 'reason' as detail
      from tracks.audit_logs l
      join tracks.aips a on a.id = l.entity_id
     where l.entity_type = 'aip' and l.created_at >= v_since
       and case
             when v_planning then l.action = 'AIP_SUBMITTED'
               or (v_role = 'planning_admin' and l.action = 'AIP_ACCEPTED')
             when v_head then a.department_id = v_office and l.action in
               ('PPAS_SUBMITTED_TO_HEAD', 'PPAS_TAKEN_BACK', 'AIP_SUBMITTED',
                'AIP_REOPENED', 'AIP_ACCEPTED')
             when v_encoder then a.department_id = v_office and l.action in
               ('AIP_SUBMITTED', 'AIP_REOPENED', 'AIP_ACCEPTED')
             else false
           end

    union all
    -- 2. Returned rows marked corrected.
    select l.action, l.created_at, l.profile_id, p.aip_id, null, p.id, p.description, null, null
      from tracks.audit_logs l
      join tracks.ppas p on p.id = l.entity_id
     where l.entity_type = 'ppa' and l.action = 'PPA_RETURN_RESOLVED' and l.created_at >= v_since
       and (v_planning or (v_head and p.department_id = v_office))

    union all
    -- 3. Decisions on rows. One with no author on record belongs to every encoder.
    select case when r.decision = 'approved' then 'PPA_APPROVED' else 'PPA_RETURNED' end
             || case when r.stage = 'department' then '_BY_HEAD' else '_BY_PLANNING' end,
           r.reviewed_at, r.reviewed_by, p.aip_id, null, p.id, p.description, null,
           case when r.decision = 'returned' then r.remarks end
      from tracks.ppa_reviews r
      join tracks.ppas p on p.id = r.ppa_id
     where r.reviewed_at >= v_since and (v_head or v_encoder)
       and p.department_id = v_office
       and ((v_head and r.stage = 'planning')
            or (v_encoder and (p.created_by is null or p.created_by = v_me)))

    union all
    -- 4. Somebody else changed or deleted the row. Moving down because a row was
    --    inserted above is not a change to it, nor is being submitted to the head.
    select case when v.action = 'delete' then 'PPA_DELETED' else 'PPA_EDITED' end,
           v.changed_at, v.changed_by, v.aip_id, null, v.ppa_id,
           coalesce(p.description, v.old_values ->> 'description'), null, null
      from tracks.ppa_revisions v
      join tracks.aips a on a.id = v.aip_id
      left join tracks.ppas p on p.id = v.ppa_id
     where v.changed_at >= v_since and (v_head or v_encoder)
       and a.department_id = v_office
       and v.changed_by is not null
       and (v.action = 'delete'
            or (v.action = 'update'
                and not v.changed_fields <@ array['sort_order', 'submitted_to_head_at']))
       and ((v_head and v.changed_role is distinct from 'dept_encoder'
                    and v.changed_role is distinct from 'dept_head')
            or (v_encoder
                and coalesce(p.created_by::text, v.old_values ->> 'created_by') = v_me::text))

    union all
    -- 5. The year's programme. Every office and City Planning follow it along; the
    --    others are told when there is something for them to act on.
    select 'PERIOD_STATUS', l.created_at, l.profile_id, null, l.entity_id, null, null, null, s.status
      from tracks.audit_logs l
      cross join lateral (
        select case when l.action = 'PERIOD_FINALIZED' then 'for_ldc'
                    else l.new_values ->> 'status' end as status
      ) s
     where l.entity_type = 'aip_period' and l.created_at >= v_since
       and l.action in ('PERIOD_FINALIZED', 'PERIOD_STATUS_CHANGED')
       and (v_planning or v_head or v_encoder or s.status in ('approved', 'closed'))
  ),
  -- Two hundred approvals in one sitting are one thing to be told. What has been seen
  -- is kept apart from what has not, so a count never goes back over old ground.
  grouped as (
    select e.kind, max(e.at) as at, e.actor_id, e.aip_id, e.period_id, e.detail,
           coalesce(max(e.rows), count(distinct e.ppa_id))::integer as item_count,
           case when count(distinct e.ppa_id) = 1 then max(e.item) end as item,
           e.at > v_seen as unread
      from events e
     where e.actor_id is distinct from v_me
     group by e.kind, e.actor_id, e.aip_id, e.period_id, e.detail, e.at > v_seen,
              (e.at at time zone 'Asia/Manila')::date,
              -- Only decisions on rows are gathered; each move of a document stands alone.
              case when e.ppa_id is null then e.at end
     order by max(e.at) desc
     limit least(greatest(coalesce(p_limit, 30), 1), 100)
  )
  select g.kind, g.at, pr.full_name, g.aip_id, per.id, per.year, d.display_name,
         a.kind, a.supplemental_no, f.short_label, g.item_count, g.item, g.detail, g.unread
    from grouped g
    left join tracks.profiles        pr  on pr.id = g.actor_id
    left join tracks.aips            a   on a.id = g.aip_id
    left join tracks.aip_periods     per on per.id = coalesce(g.period_id, a.period_id)
    left join tracks.departments     d   on d.id = a.department_id
    left join tracks.statutory_funds f   on f.id = a.fund_id
   where per.id is not null   -- the log outlives a year that was deleted
   order by g.at desc, g.kind;
end;
$$;

-- Up to the newest one that was on screen, so something that arrives while the list is
-- open is still new. It never moves back, and never past now.
create or replace function tracks.mark_notifications_seen(p_until timestamptz)
returns void
language plpgsql security definer
set search_path = tracks, public
as $$
declare
  v_me uuid := tracks.current_profile_id();
begin
  if v_me is null then
    raise exception 'Not authorized.' using errcode = '42501';
  end if;
  if p_until is null then
    return;
  end if;
  insert into tracks.notification_reads as r (profile_id, scope, seen_until)
  values (v_me, tracks.notification_scope(), least(p_until, now()))
  on conflict (profile_id, scope) do update
    set seen_until = greatest(r.seen_until, excluded.seen_until);
end;
$$;

revoke execute on function tracks.notification_scope()                  from public;
revoke execute on function tracks.my_notifications(integer)             from public;
revoke execute on function tracks.mark_notifications_seen(timestamptz)  from public;
grant execute on function tracks.notification_scope()                  to authenticated;
grant execute on function tracks.my_notifications(integer)             to authenticated;
grant execute on function tracks.mark_notifications_seen(timestamptz)  to authenticated;
