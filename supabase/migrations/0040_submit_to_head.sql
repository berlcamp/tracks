-- 0040_submit_to_head.sql
--
-- An encoder submits their rows to the department head. Until then the head does
-- not read them; after it the encoder does not edit them.
--
-- 0035 gave the head every row of a draft the moment it was saved, so nothing said
-- whether a line was finished or half typed, and an approval could freeze one the
-- encoder was still writing.
--
--   private    submitted_to_head_at is null       the encoder reads and edits it
--   submitted  set, no decision after it          the head reads and decides
--   returned   the head's latest word, unanswered both read it; the encoder corrects
--   approved                                      frozen, as before
--
-- The set an encoder submits is their rows of one document, not a thing of its own:
-- a second parent between the AIP and its rows would have to be carried through
-- every view, total and export to say something a timestamp says.
--
-- All of this is about a `draft`. Everything a document holds when it is submitted
-- has been through the head, so the other statuses are unchanged.

alter table tracks.ppas add column submitted_to_head_at timestamptz;

comment on column tracks.ppas.submitted_to_head_at is
  'When the row was last submitted to the department head. Null while its encoder still holds it.';

-- Every row already here counts as submitted, or it would vanish from its head's
-- screen. Dated no later than its first review, so that a row standing as returned
-- does not read as already corrected. The triggers are off because this is not an
-- edit anybody made and does not belong on two thousand trails.
alter table tracks.ppas disable trigger user;
update tracks.ppas p
   set submitted_to_head_at = least(
         p.created_at,
         (select min(r.reviewed_at) from tracks.ppa_reviews r where r.ppa_id = p.id));
alter table tracks.ppas enable trigger user;

-- ---------------------------------------------------------------------------
-- 1. Who stamps it
-- ---------------------------------------------------------------------------

-- Only an encoder's row starts private. The head's own, City Planning's, and one
-- written by a script as the owner have nobody left to be submitted to.
--
-- The share lock is what submit_aip's `for update` waits for, or is waited for by:
-- without it a row begun before the head submitted would land, private, in a
-- document nobody could then finish reading.
create or replace function tracks.ppas_before_insert()
returns trigger
language plpgsql
security definer
set search_path = tracks, public
as $$
declare
  v_status text;
begin
  if tracks.current_role_name() is distinct from 'dept_encoder' then
    new.submitted_to_head_at := coalesce(new.submitted_to_head_at, new.created_at, now());
    return new;
  end if;

  select status into v_status from tracks.aips where id = new.aip_id for share;
  if v_status is distinct from 'draft' then
    raise exception 'This AIP is locked. Rows can only be added while it is a draft.'
      using errcode = '42501';
  end if;
  new.submitted_to_head_at := null;
  return new;
end;
$$;

create trigger ppas_before_insert
  before insert on tracks.ppas
  for each row execute function tracks.ppas_before_insert();

-- The stamp moves by RPC only. Invoker on purpose: inside a definer, current_user
-- is always the owner, which is how the RPCs below pass.
create or replace function tracks.ppas_guard_submission()
returns trigger
language plpgsql
security invoker
set search_path = tracks, public
as $$
begin
  if current_user = 'authenticated'
     and new.submitted_to_head_at is distinct from old.submitted_to_head_at then
    raise exception 'A row is submitted to the department head, or taken back, from its AIP.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger ppas_guard_submission
  before update on tracks.ppas
  for each row execute function tracks.ppas_guard_submission();

-- ---------------------------------------------------------------------------
-- 2. What the head's decision means now
-- ---------------------------------------------------------------------------

-- A row submitted again after it was returned has been answered, and waits for the
-- head once more. The remark stays beside it, because it is what the head checks the
-- correction against. An approval is never undone this way.
create or replace view tracks.v_ppa_review_status
with (security_invoker = true) as
select
  p.id as ppa_id,
  p.aip_id,
  case when d.decision = 'returned' and p.submitted_to_head_at > d.reviewed_at
       then 'pending' else coalesce(d.decision, 'pending') end as dept_status,
  d.remarks     as dept_remarks,
  d.reviewed_at as dept_reviewed_at,
  coalesce(n.decision, 'pending') as planning_status,
  n.remarks     as planning_remarks,
  n.reviewed_at as planning_reviewed_at
from tracks.ppas p
left join lateral (
  select r.decision, r.remarks, r.reviewed_at from tracks.ppa_reviews r
  where r.ppa_id = p.id and r.stage = 'department'
  order by r.reviewed_at desc, r.id desc limit 1
) d on true
left join lateral (
  select r.decision, r.remarks, r.reviewed_at from tracks.ppa_reviews r
  where r.ppa_id = p.id and r.stage = 'planning'
  order by r.reviewed_at desc, r.id desc limit 1
) n on true
where p.row_kind = 'ppa';

create or replace view tracks.v_ppa_rows
with (security_invoker = true) as
select
  p.id,
  p.aip_id,
  a.period_id,
  per.year                      as period_year,
  per.status                    as period_status,
  a.kind                        as aip_kind,
  a.supplemental_no,
  a.status                      as aip_status,
  p.department_id,
  d.code                        as department_code,
  d.display_name                as department_name,
  d.sort_order                  as department_sort,
  s.id                          as sector_id,
  s.code                        as sector_code,
  s.heading                     as sector_heading,
  s.sheet_name                  as sector_sheet_name,
  s.sort_order                  as sector_sort,
  p.row_kind,
  case when p.row_kind = 'ppa' then
    row_number() over (
      partition by p.aip_id, p.row_kind
      order by s.sort_order, s.code, p.sort_order, p.created_at)
  end                           as item_no,
  p.ref_code,
  p.description,
  p.implementing_office,
  p.start_date,
  p.end_date,
  p.expected_output,
  p.funding_source,
  p.amount_ps,
  p.amount_mooe,
  p.amount_fe,
  p.amount_co,
  p.amount_total,
  p.cca_amount,
  p.ccm_amount,
  p.cc_typology_code,
  p.continues_ppa_id,
  p.sort_order,
  rs.dept_status,
  rs.dept_remarks,
  rs.planning_status,
  rs.planning_remarks,
  case
    when p.row_kind = 'header' then null
    when a.status = 'draft' then rs.dept_status
    else rs.planning_status
  end                           as review_status,
  case
    when p.row_kind = 'header' then null
    when a.status = 'draft' then rs.dept_remarks
    else rs.planning_remarks
  end                           as review_remarks,
  r.id                          as open_return_id,
  r.reason                      as open_return_reason,
  r.returned_at                 as open_return_at,
  (r.id is not null)            as is_returned,
  p.created_at,
  p.updated_at,
  p.created_by,
  au.full_name                  as author_name,
  a.fund_id,
  sf.code                       as fund_code,
  sf.short_label                as fund_label,
  p.category,
  tracks.ppa_profile_gaps(p, pc.priced) as profile_gaps,
  -- Null while the encoder still holds the row (0040).
  p.submitted_to_head_at
from tracks.ppas p
join tracks.aips a          on a.id = p.aip_id
join tracks.aip_periods per on per.id = a.period_id
join tracks.departments d   on d.id = p.department_id
left join tracks.sectors s  on s.id = p.sector_id
left join tracks.statutory_funds sf on sf.id = a.fund_id
left join tracks.v_ppa_review_status rs on rs.ppa_id = p.id
left join tracks.ppa_returns r on r.ppa_id = p.id and r.resolved_at is null
left join tracks.profiles au on au.id = p.created_by
left join lateral (
  select count(*) as priced from tracks.ppa_profile_components c
   where c.ppa_id = p.id and c.amount_total > 0
) pc on true;


-- ---------------------------------------------------------------------------
-- 3. Who may read, edit and delete
-- ---------------------------------------------------------------------------

-- In a draft: is this row in the caller's hands? An encoder's until they submit it,
-- and again once it is returned; the head's once it is submitted. Beside owns_row(),
-- which asks whose row it is, and means nothing at any other status.
create or replace function tracks.holds_row(p_row_id uuid)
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
    left join tracks.v_ppa_review_status rs on rs.ppa_id = p.id
    where p.id = p_row_id
      and (
        a.status <> 'draft'
        or case
             when tracks.current_role_name() = 'dept_encoder'
               then p.submitted_to_head_at is null or coalesce(rs.dept_status = 'returned', false)
             else p.submitted_to_head_at is not null
           end
      )
  );
$$;

CREATE OR REPLACE FUNCTION tracks.can_edit_ppa(p_ppa_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'tracks', 'public'
AS $function$
  select exists (
    select 1
    from tracks.ppas p
    join tracks.aips a          on a.id = p.aip_id
    join tracks.aip_periods per on per.id = a.period_id
    left join tracks.v_ppa_review_status rs on rs.ppa_id = p.id
    where p.id = p_ppa_id
      and p.row_kind = 'ppa'
      and per.status in ('open', 'consolidating')
      and (
        tracks.is_planning()
        or (
          tracks.has_role(array['dept_encoder', 'dept_head'])
          and p.department_id = tracks.current_department_id()
          and tracks.owns_row(p.id)
          and tracks.holds_row(p.id)
          and tracks.holds_row(p.id)
          and coalesce(
                case when a.status = 'draft' then rs.dept_status
                     else rs.planning_status end, 'pending') <> 'approved'
          and (
            a.status = 'draft'
            or (a.status = 'returned' and exists (
                  select 1 from tracks.ppa_returns r
                  where r.ppa_id = p.id and r.resolved_at is null))
          )
        )
      )
  );
$function$;

CREATE OR REPLACE FUNCTION tracks.can_edit_row(p_row_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'tracks', 'public'
AS $function$
  select case
    when (select row_kind from tracks.ppas where id = p_row_id) = 'header'
      then tracks.can_modify_aip_structure(
             (select aip_id from tracks.ppas where id = p_row_id))
           and (tracks.is_planning() or (tracks.owns_row(p_row_id) and tracks.holds_row(p_row_id)))
    else tracks.can_edit_ppa(p_row_id)
  end;
$function$;

-- As 0035, with two changes: the head reads what has been submitted to them, and
-- reading a draft row as its author is the encoder's. A head who wrote rows as an
-- encoder brings them in with submit_ppas_to_head().
alter policy ppas_read on tracks.ppas using (
  (select tracks.is_provisioned())
  and (
    (submitted_to_head_at is not null
     and not (aip_id = any ((select tracks.hidden_draft_aip_ids())::uuid[])))
    or (
      (select tracks.current_role_name()) = 'dept_encoder'
      and department_id = (select tracks.current_department_id())
      and (created_by is null or created_by = (select tracks.current_profile_id()))
    )
  )
);

alter policy ppas_delete on tracks.ppas using (
  tracks.can_modify_aip_structure(aip_id)
  and (tracks.is_planning() or (tracks.owns_row(id) and tracks.holds_row(id)))
  and (
    tracks.is_planning()
    or row_kind = 'header'
    or coalesce(
         (select r.decision from tracks.ppa_reviews r
           where r.ppa_id = ppas.id and r.stage = 'department'
           order by r.reviewed_at desc, r.id desc limit 1),
         'pending') <> 'approved'
  )
);

-- The head decides on what was submitted to them. A trigger, as the profile gate is
-- (0033), so every route to a decision passes it. The share lock is the other half
-- of take_back_ppas(): whichever is first, the second sees it.
create or replace function tracks.ppa_reviews_require_submission()
returns trigger
language plpgsql
security definer
set search_path = tracks, public
as $$
declare
  v_at timestamptz;
begin
  if new.stage <> 'department' then
    return new;
  end if;
  select submitted_to_head_at into v_at from tracks.ppas where id = new.ppa_id for share;
  if v_at is null then
    raise exception 'The encoder has not submitted this row to the department head.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger ppa_reviews_require_submission
  before insert on tracks.ppa_reviews
  for each row execute function tracks.ppa_reviews_require_submission();

-- ---------------------------------------------------------------------------
-- 4. Submitting to the head, and taking back
-- ---------------------------------------------------------------------------

-- Somebody who can still submit their own rows: an active encoder of the office, or
-- a super administrator, who may act as one. Anybody else has left rows behind that
-- only the head can bring in.
create or replace function tracks.is_encoder_of(p_profile_id uuid, p_department_id uuid)
returns boolean
language sql
stable
security definer
set search_path = tracks, public
as $$
  select exists (
    select 1 from tracks.profiles p
    where p.id = p_profile_id and p.active
      and (p.global_role = 'super_admin'
           or exists (select 1 from tracks.user_roles ur
                       where ur.profile_id = p.id and ur.status = 'active'
                         and ur.role = 'dept_encoder' and ur.department_id = p_department_id))
  );
$$;

-- An encoder submits everything they hold in this document, corrections included.
-- The head brings in what was left by somebody who no longer encodes for the office.
create or replace function tracks.submit_ppas_to_head(p_aip_id uuid)
returns integer
language plpgsql
security definer
set search_path = tracks, public
as $$
declare
  v_aip     tracks.aips;
  v_me      uuid    := tracks.current_profile_id();
  v_encoder boolean := coalesce(tracks.current_role_name() = 'dept_encoder', false);
  v_count   integer;
begin
  select * into v_aip from tracks.aips where id = p_aip_id for share;
  if not found then
    raise exception 'AIP not found.' using errcode = 'P0002';
  end if;
  if not coalesce(tracks.current_role_name() in ('dept_encoder', 'dept_head')
                  and v_aip.department_id = tracks.current_department_id(), false) then
    raise exception 'Only this office''s encoders submit rows to its department head.'
      using errcode = '42501';
  end if;
  if not tracks.can_modify_aip_structure(p_aip_id) then
    raise exception 'This AIP is no longer a draft.' using errcode = '42501';
  end if;

  perform 1 from tracks.ppas where aip_id = p_aip_id order by id for update;

  update tracks.ppas p
     set submitted_to_head_at = clock_timestamp()
   where p.aip_id = p_aip_id
     and case when v_encoder
           then (p.created_by is null or p.created_by = v_me)
                and (p.submitted_to_head_at is null
                     or exists (select 1 from tracks.v_ppa_review_status rs
                                 where rs.ppa_id = p.id and rs.dept_status = 'returned'))
           else p.submitted_to_head_at is null
                and not tracks.is_encoder_of(p.created_by, p.department_id)
         end;
  get diagnostics v_count = row_count;

  if v_count = 0 then
    raise exception 'There is nothing to submit.' using errcode = '23514';
  end if;

  perform tracks.write_audit('PPAS_SUBMITTED_TO_HEAD', 'aip', p_aip_id, null,
                             jsonb_build_object('row_count', v_count));
  return v_count;
end;
$$;

-- What the head has not decided on comes back. Without a row it is everything the
-- caller wrote; rows with no author on record are taken back one at a time, or one
-- encoder correcting a line would empty the head's screen of the office's old rows.
create or replace function tracks.take_back_ppas(p_aip_id uuid, p_ppa_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = tracks, public
as $$
declare
  v_aip   tracks.aips;
  v_me    uuid := tracks.current_profile_id();
  v_count integer;
begin
  select * into v_aip from tracks.aips where id = p_aip_id for share;
  if not found then
    raise exception 'AIP not found.' using errcode = 'P0002';
  end if;
  if not coalesce(tracks.current_role_name() = 'dept_encoder'
                  and v_aip.department_id = tracks.current_department_id(), false) then
    raise exception 'Only the encoder who submitted a row takes it back.' using errcode = '42501';
  end if;
  if not tracks.can_modify_aip_structure(p_aip_id) then
    raise exception 'This AIP is no longer a draft.' using errcode = '42501';
  end if;

  perform 1 from tracks.ppas where aip_id = p_aip_id order by id for update;

  update tracks.ppas p
     set submitted_to_head_at = null
   where p.aip_id = p_aip_id
     and p.submitted_to_head_at is not null
     and (p.created_by = v_me or (p.created_by is null and p.id = p_ppa_id))
     and (p_ppa_id is null or p.id = p_ppa_id)
     and (p.row_kind = 'header'
          or exists (select 1 from tracks.v_ppa_review_status rs
                      where rs.ppa_id = p.id and rs.dept_status = 'pending'));
  get diagnostics v_count = row_count;

  if v_count = 0 then
    raise exception 'The department head has already decided on this, so it cannot be taken back.'
      using errcode = '23514';
  end if;

  perform tracks.write_audit('PPAS_TAKEN_BACK', 'aip', p_aip_id, null,
                             jsonb_build_object('row_count', v_count, 'ppa_id', p_ppa_id));
  return v_count;
end;
$$;

-- Whose rows a head is still waiting for, and how many: never what they say.
-- `can_bring_in` marks the ones nobody is left to submit.
create or replace function tracks.ppas_not_submitted(p_aip_id uuid)
returns table (author_name text, row_count integer, can_bring_in boolean)
language sql
stable
security definer
set search_path = tracks, public
as $$
  select pr.full_name, count(*)::integer, not tracks.is_encoder_of(p.created_by, p.department_id)
  from tracks.ppas p
  left join tracks.profiles pr on pr.id = p.created_by
  where p.aip_id = p_aip_id
    and p.submitted_to_head_at is null
    and tracks.current_role_name() = 'dept_head'
    and p.department_id = tracks.current_department_id()
  group by p.created_by, p.department_id, pr.full_name
  order by pr.full_name;
$$;

create or replace function tracks.submit_aip(p_aip_id uuid)
 RETURNS tracks.aips
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'tracks', 'public'
AS $function$
declare
  v_aip       tracks.aips;
  v_open      integer;
  v_rows      integer;
  v_unchecked integer;
  v_unsent    integer;
  v_period    text;
begin
  -- Held to the end: an encoder's insert takes the share lock below, so a row
  -- cannot slip into the document between the counting and the submission.
  select * into v_aip from tracks.aips where id = p_aip_id for update;

  if not found then
    raise exception 'AIP not found.' using errcode = 'P0002';
  end if;

  select per.status into v_period
  from tracks.aip_periods per where per.id = v_aip.period_id;

  if not (tracks.has_role(array['dept_head'])
          and v_aip.department_id = tracks.current_department_id()) then
    raise exception 'Only the department head of this office may submit its AIP.'
      using errcode = '42501';
  end if;

  if v_period not in ('open', 'consolidating') then
    raise exception 'The % AIP period is no longer accepting submissions.', v_period
      using errcode = '42501';
  end if;

  if v_aip.status not in ('draft', 'returned') then
    raise exception 'This AIP is already %.', v_aip.status using errcode = '42501';
  end if;

  select count(*) into v_rows
  from tracks.ppas where aip_id = p_aip_id and row_kind = 'ppa';
  if v_rows = 0 then
    raise exception 'Cannot submit an AIP with no PPAs.' using errcode = '23514';
  end if;

  select count(*) into v_unsent
  from tracks.ppas where aip_id = p_aip_id and submitted_to_head_at is null;
  if v_unsent > 0 then
    raise exception
      '% row(s) are still with the encoders. They submit them to you first, or delete them.', v_unsent
      using errcode = '23514';
  end if;

  -- The head signs for every line, not for the folder. A row nobody has read is
  -- the thing this check exists to catch.
  select count(*) into v_unchecked
  from tracks.ppas p
  join tracks.v_ppa_review_status rs on rs.ppa_id = p.id
  where p.aip_id = p_aip_id and p.row_kind = 'ppa' and rs.dept_status <> 'approved';

  if v_unchecked > 0 then
    raise exception
      'Approve every row before submitting — % still waiting.', v_unchecked
      using errcode = '23514';
  end if;

  select count(*) into v_open
  from tracks.ppa_returns r
  join tracks.ppas p on p.id = r.ppa_id
  where p.aip_id = p_aip_id and r.resolved_at is null;

  if v_open > 0 then
    raise exception 'Resolve the % returned item(s) before resubmitting.', v_open
      using errcode = '23514';
  end if;

  update tracks.aips
     set status       = 'submitted',
         submitted_at = now(),
         submitted_by = tracks.current_profile_id()
   where id = p_aip_id
   returning * into v_aip;

  perform tracks.write_audit('AIP_SUBMITTED', 'aip', p_aip_id, null,
                             jsonb_build_object('ppa_count', v_rows));
  return v_aip;
end;
$function$;

revoke execute on function
  tracks.holds_row(uuid), tracks.is_encoder_of(uuid, uuid),
  tracks.submit_ppas_to_head(uuid), tracks.take_back_ppas(uuid, uuid),
  tracks.ppas_not_submitted(uuid) from public;
grant execute on function
  tracks.holds_row(uuid), tracks.submit_ppas_to_head(uuid),
  tracks.take_back_ppas(uuid, uuid), tracks.ppas_not_submitted(uuid) to authenticated;
