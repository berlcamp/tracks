-- 0033_ppa_category_profile.sql
-- A PPA's category, and the Project Profile a Development PPA must carry.
--
-- The City Planning Office asked for two things:
--
--   * every PPA is one of three categories — Personal Services, MOOE, or a
--     Development PPA. This is NOT columns (8)–(11): a Development PPA can carry
--     MOOE and Capital Outlay alike. The category says what kind of PPA it is,
--     the expense classes say how its money is split;
--   * a Development PPA carries a Project Profile (their one-slide form:
--     alignment, outcomes, beneficiaries, objectives, location, components with
--     a three-year investment requirement, justification, readiness), and it
--     "cannot be submitted or approved" while that profile is missing. The
--     profile replaces the WFP or PPMP an office would otherwise attach.
--
-- Where it lives
--   The profile's text is columns on tracks.ppas, not a table of its own, so it
--   inherits everything a row already has for free: can_edit_ppa judges it (an
--   approved row's profile is frozen with the row), ppas_record_revision writes
--   every change to ppa_revisions, and History shows it. The component table is
--   the one part that has to be its own table — it is a list of money, and
--   money is numeric(16,2), never jsonb. Its writes are judged by can_edit_ppa
--   and its changes go to the same ppa_revisions trail, under the PPA.
--
-- The Project Title is column (2), the row's own description. It is not stored
-- twice. The City is the LGU, from lgu_settings; only Purok and Barangay are
-- stored.
--
-- The gate
--   A trigger on ppa_reviews refuses an APPROVAL of a Development PPA whose
--   profile is incomplete, at either stage, so every route to "approved" passes
--   it — review_ppa is not rewritten. A trigger on aips refuses the move to
--   'submitted' or 'accepted' while any of the document's Development PPAs is
--   incomplete; that catches a profile City Planning emptied after it had been
--   approved, through submit_aip, accept_aip and finalize_aip_period alike.
--
-- Not enforced: that a row has a category at all. 1,268 rows were encoded
-- before the category existed, and refusing to approve them would block every
-- office the day this is applied. The form requires a category on every row it
-- saves, and the grid states "not set" where there is none.
--
-- Not enforced either: that the profile's first-year figure equals the AIP
-- amount. Like a statutory ceiling, it is stated beside the row, never imposed.
-- Nothing here is printed on the AIP form; lib/aip/workbook.ts is untouched.

-- ---------------------------------------------------------------------------
-- 1. The category and the profile's text, on the row
-- ---------------------------------------------------------------------------

alter table tracks.ppas
  add column category text
    check (category is null or category in ('ps', 'mooe', 'development')),
  add column profile_alignment      text check (length(profile_alignment)      <= 4000),
  add column profile_outcomes       text check (length(profile_outcomes)       <= 4000),
  add column profile_beneficiaries  text check (length(profile_beneficiaries)  <= 4000),
  add column profile_objectives     text check (length(profile_objectives)     <= 4000),
  add column profile_purok          text check (length(profile_purok)          <= 500),
  add column profile_barangay       text check (length(profile_barangay)       <= 500),
  add column profile_justification  text check (length(profile_justification)  <= 4000),
  add column profile_readiness      text check (length(profile_readiness)      <= 4000);

comment on column tracks.ppas.category is
  'ps | mooe | development. What kind of PPA this is — not the expense classes. '
  'Null on rows encoded before 0033. A Development PPA needs a complete Project Profile '
  'before it can be approved.';

-- A heading is a caption, so it has neither a category nor a profile — the same
-- reasoning as ppas_header_is_caption_only, kept as its own constraint so the
-- refusal names what was wrong.
alter table tracks.ppas add constraint ppas_header_has_no_profile check (
  row_kind = 'ppa' or (
    category is null
    and profile_alignment is null and profile_outcomes is null
    and profile_beneficiaries is null and profile_objectives is null
    and profile_purok is null and profile_barangay is null
    and profile_justification is null and profile_readiness is null));

-- ---------------------------------------------------------------------------
-- 2. Project components and their investment requirement
-- ---------------------------------------------------------------------------
--
-- Year 1 is the AIP's own year, and years 2 and 3 the two after it: the CY2027
-- profile reads 2027 / 2028 / 2029. The years are not stored, because they are
-- the period's and a stored year could disagree with it.

create table tracks.ppa_profile_components (
  id            uuid primary key default gen_random_uuid(),
  ppa_id        uuid not null,
  -- Constant discriminator: a heading has no profile.
  ppa_row_kind  text not null default 'ppa' check (ppa_row_kind = 'ppa'),
  sort_order    integer not null default 0,
  component     text not null
                  check (length(trim(component)) > 0 and length(component) <= 1000),
  amount_year1  numeric(16,2) not null default 0
                  check (amount_year1 >= 0 and amount_year1 <= 1000000000000),
  amount_year2  numeric(16,2) not null default 0
                  check (amount_year2 >= 0 and amount_year2 <= 1000000000000),
  amount_year3  numeric(16,2) not null default 0
                  check (amount_year3 >= 0 and amount_year3 <= 1000000000000),
  amount_total  numeric(16,2) generated always as
                  (amount_year1 + amount_year2 + amount_year3) stored,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  foreign key (ppa_id, ppa_row_kind)
    references tracks.ppas (id, row_kind) on delete cascade
);

create index ppa_profile_components_ppa_idx
  on tracks.ppa_profile_components (ppa_id, sort_order);

create trigger ppa_profile_components_set_updated_at
  before update on tracks.ppa_profile_components
  for each row execute function tracks.set_updated_at();

-- RLS without force, as every table since 0023: a forced table holds its own
-- owner to its policies, which test:db cannot see.
alter table tracks.ppa_profile_components enable row level security;

create policy ppa_profile_components_read on tracks.ppa_profile_components
  for select to authenticated using (tracks.is_provisioned());

-- Whoever may edit the row may edit its profile — and nobody else. That is the
-- submission lock, the approval freeze and authorship, all from one function.
create policy ppa_profile_components_insert on tracks.ppa_profile_components
  for insert to authenticated with check (tracks.can_edit_ppa(ppa_id));
create policy ppa_profile_components_update on tracks.ppa_profile_components
  for update to authenticated
  using (tracks.can_edit_ppa(ppa_id)) with check (tracks.can_edit_ppa(ppa_id));
create policy ppa_profile_components_delete on tracks.ppa_profile_components
  for delete to authenticated using (tracks.can_edit_ppa(ppa_id));

grant select, insert, update, delete on tracks.ppa_profile_components to authenticated;

-- A component change is a change to the PPA's profile, so it goes on the PPA's
-- own trail, under one field name, with the component on either side.
create or replace function tracks.ppa_profile_components_record_revision()
returns trigger
language plpgsql
security definer
set search_path = tracks, public
as $$
declare
  v_ppa_id uuid := coalesce(new.ppa_id, old.ppa_id);
  v_aip_id uuid;
  v_old    jsonb;
  v_new    jsonb;
begin
  select aip_id into v_aip_id from tracks.ppas where id = v_ppa_id;
  -- Deleted by cascade with its PPA: the PPA's own 'delete' entry is the record.
  if v_aip_id is null then
    return null;
  end if;

  if tg_op <> 'INSERT' then
    v_old := jsonb_build_object(
      'component', old.component, 'amount_year1', old.amount_year1,
      'amount_year2', old.amount_year2, 'amount_year3', old.amount_year3,
      'amount_total', old.amount_total);
  end if;
  if tg_op <> 'DELETE' then
    v_new := jsonb_build_object(
      'component', new.component, 'amount_year1', new.amount_year1,
      'amount_year2', new.amount_year2, 'amount_year3', new.amount_year3,
      'amount_total', new.amount_total);
  end if;

  -- Re-saving a profile rewrites every component's position; one that did not
  -- change in substance writes nothing.
  if tg_op = 'UPDATE' and v_old = v_new then
    return null;
  end if;

  insert into tracks.ppa_revisions (
    ppa_id, aip_id, action, changed_fields, old_values, new_values,
    changed_by, changed_role)
  values (
    v_ppa_id, v_aip_id, 'update', array['profile_components'],
    case when v_old is null then null else jsonb_build_object('profile_components', v_old) end,
    case when v_new is null then null else jsonb_build_object('profile_components', v_new) end,
    tracks.current_profile_id(), tracks.current_role_name());
  return null;
end;
$$;

create trigger ppa_profile_components_revision
  after insert or update or delete on tracks.ppa_profile_components
  for each row execute function tracks.ppa_profile_components_record_revision();

-- ---------------------------------------------------------------------------
-- 3. What a profile is missing
-- ---------------------------------------------------------------------------
--
-- One definition of "complete", used by the view, both gates and the screen.
-- It returns the form's own field names, so a refusal reads in the office's
-- vocabulary. Empty for anything that is not a Development PPA.

create or replace function tracks.ppa_profile_gaps(p tracks.ppas, p_priced_components bigint)
returns text[]
language sql
immutable
as $$
  select case
    when p.row_kind <> 'ppa' or p.category is distinct from 'development' then '{}'::text[]
    else array_remove(array[
      case when coalesce(trim(p.profile_alignment), '') = ''
           then 'Alignment to SDG, LGC and Smart City Roadmap' end,
      case when coalesce(trim(p.profile_outcomes), '') = '' then 'Outcomes' end,
      case when coalesce(trim(p.profile_beneficiaries), '') = ''
           then 'Target Beneficiaries' end,
      case when coalesce(trim(p.profile_objectives), '') = '' then 'Project Objectives' end,
      case when coalesce(trim(p.profile_barangay), '') = ''
           then 'Project Location (Barangay)' end,
      case when coalesce(p_priced_components, 0) = 0
           then 'Project Components and Investment Requirement' end,
      case when coalesce(trim(p.profile_justification), '') = '' then 'Justifications' end,
      case when coalesce(trim(p.profile_readiness), '') = ''
           then 'Proof of Implementation Readiness' end
    ], null)
  end;
$$;

-- The same, for one row by id. Definer, because the gates call it on behalf of
-- whoever is approving or submitting.
create or replace function tracks.ppa_profile_gaps_of(p_ppa_id uuid)
returns text[]
language sql
stable
security definer
set search_path = tracks, public
as $$
  select tracks.ppa_profile_gaps(p, (
           select count(*) from tracks.ppa_profile_components c
            where c.ppa_id = p.id and c.amount_total > 0))
  from tracks.ppas p
  where p.id = p_ppa_id;
$$;

revoke execute on function tracks.ppa_profile_gaps_of(uuid) from public;
grant execute on function tracks.ppa_profile_gaps(tracks.ppas, bigint) to authenticated;
grant execute on function tracks.ppa_profile_gaps_of(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. The gates
-- ---------------------------------------------------------------------------

create or replace function tracks.ppa_reviews_require_profile()
returns trigger
language plpgsql
security definer
set search_path = tracks, public
as $$
declare
  v_gaps text[];
begin
  if new.decision <> 'approved' then
    return new;   -- returning a row needs no profile: that may be why it is returned
  end if;
  v_gaps := tracks.ppa_profile_gaps_of(new.ppa_id);
  if coalesce(array_length(v_gaps, 1), 0) > 0 then
    raise exception
      'This Development PPA cannot be approved until its Project Profile is complete. Missing: %.',
      array_to_string(v_gaps, '; ')
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger ppa_reviews_require_profile
  before insert on tracks.ppa_reviews
  for each row execute function tracks.ppa_reviews_require_profile();

create or replace function tracks.aips_require_profiles()
returns trigger
language plpgsql
security definer
set search_path = tracks, public
as $$
declare
  v_count integer;
  v_items text;
begin
  select count(*), string_agg(item_no::text, ', ' order by item_no)
    into v_count, v_items
  from (
    select row_number() over (order by p.sort_order, p.created_at) as item_no,
           tracks.ppa_profile_gaps(p, (
             select count(*) from tracks.ppa_profile_components c
              where c.ppa_id = p.id and c.amount_total > 0)) as gaps
    from tracks.ppas p
    where p.aip_id = new.id and p.row_kind = 'ppa'
  ) numbered
  where coalesce(array_length(gaps, 1), 0) > 0;

  if v_count > 0 then
    raise exception
      'Complete the Project Profile of every Development PPA first — % incomplete (item no. %).',
      v_count, v_items
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger aips_require_profiles
  before update of status on tracks.aips
  for each row
  when (new.status in ('submitted', 'accepted') and old.status is distinct from new.status)
  execute function tracks.aips_require_profiles();

-- ---------------------------------------------------------------------------
-- 5. Saving a profile, in one transaction
-- ---------------------------------------------------------------------------
--
-- SECURITY INVOKER, like insert_ppa_row: it bypasses nothing. The row update is
-- judged by ppas_update and every component write by its own policy, so a
-- locked row refuses here exactly as it refuses in psql. What the function buys
-- is that the text and the component table are saved together or not at all.
--
-- p_components is an array of {id?, component, year1, year2, year3}, in order.
-- A component carrying the id of one already on the row is updated in place, so
-- the trail records an edit rather than a delete and an insert; one missing from
-- the array is deleted.

create or replace function tracks.save_ppa_profile(
  p_ppa_id uuid,
  p_profile jsonb,
  p_components jsonb
)
returns void
language plpgsql
security invoker
set search_path = tracks, public
as $$
declare
  v_category text;
  v_kind     text;
  v_rows     integer;
  v_keep     uuid[];
  v_item     jsonb;
  v_index    bigint;
  v_id       uuid;
begin
  select category, row_kind into v_category, v_kind from tracks.ppas where id = p_ppa_id;
  if not found then
    raise exception 'Row not found.' using errcode = 'P0002';
  end if;
  if v_kind <> 'ppa' or v_category is distinct from 'development' then
    raise exception 'Only a Development PPA carries a Project Profile.' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_components, '[]'::jsonb)) <> 'array' then
    raise exception 'Components must be a list.' using errcode = '22023';
  end if;

  update tracks.ppas
     set profile_alignment     = nullif(trim(p_profile ->> 'alignment'), ''),
         profile_outcomes      = nullif(trim(p_profile ->> 'outcomes'), ''),
         profile_beneficiaries = nullif(trim(p_profile ->> 'beneficiaries'), ''),
         profile_objectives    = nullif(trim(p_profile ->> 'objectives'), ''),
         profile_purok         = nullif(trim(p_profile ->> 'purok'), ''),
         profile_barangay      = nullif(trim(p_profile ->> 'barangay'), ''),
         profile_justification = nullif(trim(p_profile ->> 'justification'), ''),
         profile_readiness     = nullif(trim(p_profile ->> 'readiness'), '')
   where id = p_ppa_id;
  get diagnostics v_rows = row_count;
  -- RLS filters rather than raises: zero rows means the lock said no.
  if v_rows = 0 then
    raise exception 'This item is locked, so its Project Profile cannot be changed.'
      using errcode = '42501';
  end if;

  select coalesce(array_agg((e ->> 'id')::uuid), '{}')
    into v_keep
  from jsonb_array_elements(coalesce(p_components, '[]'::jsonb)) e
  where nullif(e ->> 'id', '') is not null;

  delete from tracks.ppa_profile_components
   where ppa_id = p_ppa_id and not (id = any (v_keep));

  for v_item, v_index in
    select e, n from jsonb_array_elements(coalesce(p_components, '[]'::jsonb))
                     with ordinality as t(e, n)
  loop
    v_id := nullif(v_item ->> 'id', '')::uuid;
    if v_id is not null then
      update tracks.ppa_profile_components
         set component    = trim(v_item ->> 'component'),
             amount_year1 = coalesce(nullif(v_item ->> 'year1', '')::numeric, 0),
             amount_year2 = coalesce(nullif(v_item ->> 'year2', '')::numeric, 0),
             amount_year3 = coalesce(nullif(v_item ->> 'year3', '')::numeric, 0),
             sort_order   = v_index
       where id = v_id and ppa_id = p_ppa_id;
      get diagnostics v_rows = row_count;
      if v_rows = 0 then
        raise exception 'A component on this profile is no longer on record. Reopen the profile.'
          using errcode = 'P0002';
      end if;
    else
      insert into tracks.ppa_profile_components (
        ppa_id, sort_order, component, amount_year1, amount_year2, amount_year3)
      values (
        p_ppa_id, v_index, trim(v_item ->> 'component'),
        coalesce(nullif(v_item ->> 'year1', '')::numeric, 0),
        coalesce(nullif(v_item ->> 'year2', '')::numeric, 0),
        coalesce(nullif(v_item ->> 'year3', '')::numeric, 0));
    end if;
  end loop;
end;
$$;

revoke execute on function tracks.save_ppa_profile(uuid, jsonb, jsonb) from public;
grant execute on function tracks.save_ppa_profile(uuid, jsonb, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. v_ppa_rows carries the category and what the profile is missing
-- ---------------------------------------------------------------------------
--
-- The definition standing after 0016, with two columns appended and nothing
-- else touched. The profile's text is not here: the grid reads two thousand
-- rows and shows none of it, so the profile dialog and the print page read it
-- from ppas.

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
      order by p.sort_order, p.created_at)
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
  -- Appended by 0033.
  p.category,
  tracks.ppa_profile_gaps(p, pc.priced) as profile_gaps
from tracks.ppas p
join tracks.aips a          on a.id = p.aip_id
join tracks.aip_periods per on per.id = a.period_id
join tracks.departments d   on d.id = p.department_id
join tracks.sectors s       on s.id = d.sector_id
left join tracks.statutory_funds sf on sf.id = a.fund_id
left join tracks.v_ppa_review_status rs on rs.ppa_id = p.id
left join tracks.ppa_returns r on r.ppa_id = p.id and r.resolved_at is null
left join tracks.profiles au on au.id = p.created_by
left join lateral (
  select count(*) as priced from tracks.ppa_profile_components c
   where c.ppa_id = p.id and c.amount_total > 0
) pc on true;

-- ---------------------------------------------------------------------------
-- 7. insert_ppa_row takes the category
-- ---------------------------------------------------------------------------
--
-- The definition standing after 0013 with p_category added, last and defaulted.
-- The old signature is dropped rather than overloaded: PostgREST resolves a
-- call by its named arguments, and two candidates differing by one defaulted
-- argument would make every existing call ambiguous.

drop function tracks.insert_ppa_row(
  uuid, integer, text, text, text, text, date, date, text, text,
  numeric, numeric, numeric, numeric);

create function tracks.insert_ppa_row(
  p_aip_id    uuid,
  p_position  integer,
  p_row_kind  text,
  p_description text,
  p_ref_code  text default null,
  p_implementing_office text default null,
  p_start_date date default null,
  p_end_date   date default null,
  p_expected_output text default null,
  p_funding_source  text default null,
  p_amount_ps   numeric default 0,
  p_amount_mooe numeric default 0,
  p_amount_fe   numeric default 0,
  p_amount_co   numeric default 0,
  p_category    text default null
)
returns tracks.ppas
language plpgsql
security definer
set search_path = tracks, public
as $$
declare
  v_department uuid;
  v_row        tracks.ppas;
begin
  if p_row_kind not in ('ppa', 'header') then
    raise exception 'Unknown row kind %.', p_row_kind using errcode = '22023';
  end if;

  select department_id into v_department from tracks.aips where id = p_aip_id;
  if v_department is null then
    raise exception 'AIP not found.' using errcode = 'P0002';
  end if;

  if not tracks.can_modify_aip_structure(p_aip_id) then
    raise exception 'This AIP is locked. Rows can only be added while it is a draft.'
      using errcode = '42501';
  end if;

  update tracks.ppas
     set sort_order = sort_order + 1
   where aip_id = p_aip_id and sort_order >= p_position;

  insert into tracks.ppas (
    aip_id, department_id, row_kind, sort_order, description,
    ref_code, implementing_office, start_date, end_date, expected_output,
    funding_source, amount_ps, amount_mooe, amount_fe, amount_co, category, created_by)
  values (
    p_aip_id, v_department, p_row_kind, p_position, p_description,
    case when p_row_kind = 'header' then null else p_ref_code end,
    case when p_row_kind = 'header' then null else p_implementing_office end,
    case when p_row_kind = 'header' then null else p_start_date end,
    case when p_row_kind = 'header' then null else p_end_date end,
    case when p_row_kind = 'header' then null else p_expected_output end,
    case when p_row_kind = 'header' then null else p_funding_source end,
    case when p_row_kind = 'header' then 0 else coalesce(p_amount_ps, 0) end,
    case when p_row_kind = 'header' then 0 else coalesce(p_amount_mooe, 0) end,
    case when p_row_kind = 'header' then 0 else coalesce(p_amount_fe, 0) end,
    case when p_row_kind = 'header' then 0 else coalesce(p_amount_co, 0) end,
    case when p_row_kind = 'header' then null else p_category end,
    tracks.current_profile_id())
  returning * into v_row;

  return v_row;
end;
$$;

revoke execute on function tracks.insert_ppa_row(
  uuid, integer, text, text, text, text, date, date, text, text,
  numeric, numeric, numeric, numeric, text) from public;
grant execute on function tracks.insert_ppa_row(
  uuid, integer, text, text, text, text, date, date, text, text,
  numeric, numeric, numeric, numeric, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 8. A profile's investment requirement, totalled
-- ---------------------------------------------------------------------------
--
-- The Total row of the components table. In SQL like every other total, so the
-- printed profile never adds a column of pesos in TypeScript.

create or replace view tracks.v_ppa_profile_totals
with (security_invoker = true) as
select
  c.ppa_id,
  sum(c.amount_year1) as amount_year1,
  sum(c.amount_year2) as amount_year2,
  sum(c.amount_year3) as amount_year3,
  sum(c.amount_total) as amount_total
from tracks.ppa_profile_components c
group by c.ppa_id;

grant select on tracks.v_ppa_profile_totals to authenticated;
