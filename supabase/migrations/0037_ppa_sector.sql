-- 0037_ppa_sector.sql
-- A PPA belongs to a sector. A department does not.
--
-- Until now an office had one sector and every PPA it encoded printed under it.
-- That matched the worksheets and contradicted the reference codes on them: in
-- CY 2027 the CMO's scholarships are coded 3000 (Social) and its roads 8000
-- (Economic), and both printed under General Public. The City Planning Office
-- decided the sector is a fact about the PPA, stated by whoever encodes it.
--
--   * ppas.sector_id, REQUIRED on every PPA row and absent from a heading
--     (ppas_sector_by_kind). A heading is a caption: which sector's sheet it
--     prints on follows from the rows under it, and lib/aip/document-order.ts
--     works that out once, for the grid and the workbook alike.
--   * departments.sector_id is dropped. departments.sort_order was numbered
--     within a sector and is renumbered into one city-wide order.
--   * An office with PPAs in two sectors prints on both sheets, so its subtotal
--     is needed per sector: v_aip_sector_totals per document, and
--     v_department_sector_totals per programme. v_aip_totals loses its sector.
--   * Item numbers run in printed order: sector, then the document's own line.
--     They stay unique within a document, and a document whose rows are all in
--     one sector numbers exactly as it did.
--
-- BACKFILL. Every existing PPA takes the sector its department had, so no
-- printed figure moves the day this is applied. It is a starting point and not
-- a reading of the PPA: offices and City Planning correct it row by row. The
-- backfill is not written to ppa_revisions, because nobody changed anything.

-- ---------------------------------------------------------------------------
-- 1. The column, the backfill and the rule
-- ---------------------------------------------------------------------------

alter table tracks.ppas
  add column sector_id uuid references tracks.sectors(id) on delete restrict;

comment on column tracks.ppas.sector_id is
  'The sector this PPA belongs to. Required on a PPA, null on a heading.';

alter table tracks.ppas disable trigger ppas_record_revision;
alter table tracks.ppas disable trigger ppas_set_updated_at;

update tracks.ppas p
   set sector_id = d.sector_id
  from tracks.departments d
 where d.id = p.department_id and p.row_kind = 'ppa';

alter table tracks.ppas enable trigger ppas_record_revision;
alter table tracks.ppas enable trigger ppas_set_updated_at;

alter table tracks.ppas add constraint ppas_sector_by_kind
  check ((row_kind = 'ppa') = (sector_id is not null));

create index ppas_sector_idx on tracks.ppas (sector_id);

-- ---------------------------------------------------------------------------
-- 2. Rows: the sector is the row's own
-- ---------------------------------------------------------------------------
--
-- The definition standing after 0033 with the sector read from the PPA and the
-- numbering following it. A left join, because a heading has no sector.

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
  tracks.ppa_profile_gaps(p, pc.priced) as profile_gaps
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

-- Monitoring bands by sector and then office, in the order the form prints them,
-- so it carries both sort keys. Appended; otherwise the text of 0016.

create or replace view tracks.v_monitoring
with (security_invoker = true) as
select
  r.id                as ppa_id,
  r.period_id,
  r.period_year,
  r.aip_id,
  r.aip_kind,
  r.department_id,
  r.department_code,
  r.department_name,
  r.sector_id,
  r.sector_code,
  r.sector_heading,
  r.item_no,
  r.ref_code,
  r.description,
  r.implementing_office,
  r.start_date,
  r.end_date,
  r.expected_output,
  r.funding_source,
  r.amount_total       as approved_amount,
  f.allotted,
  f.obligated,
  f.disbursed,
  f.unobligated_balance,
  f.unpaid_obligations,
  f.obligation_rate,
  f.disbursement_rate,
  f.physical_percent,
  f.physical_as_of,
  r.sort_order,
  r.fund_id,
  r.fund_code,
  r.fund_label,
  r.sector_sort,
  r.department_sort
from tracks.v_ppa_rows r
join tracks.v_ppa_financials f on f.ppa_id = r.id;

-- The submission gate names item numbers, so it has to count them the same way.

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
    select row_number() over (
             order by s.sort_order, s.code, p.sort_order, p.created_at) as item_no,
           tracks.ppa_profile_gaps(p, (
             select count(*) from tracks.ppa_profile_components c
              where c.ppa_id = p.id and c.amount_total > 0)) as gaps
    from tracks.ppas p
    left join tracks.sectors s on s.id = p.sector_id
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

-- ---------------------------------------------------------------------------
-- 3. Totals
-- ---------------------------------------------------------------------------
--
-- Dropped and rebuilt rather than replaced: v_aip_totals loses columns, which
-- `create or replace view` cannot do, and the three below it read it.

drop view tracks.v_statutory_fund_totals;
drop view tracks.v_period_totals;
drop view tracks.v_sector_totals;
drop view tracks.v_aip_totals;

-- One row per document, an empty one included.
create view tracks.v_aip_totals
with (security_invoker = true) as
select
  a.id            as aip_id,
  a.period_id,
  a.department_id,
  a.kind,
  a.supplemental_no,
  a.status,
  d.code          as department_code,
  d.display_name  as department_name,
  d.code_number,
  d.sort_order    as department_sort,
  count(p.id)                       as ppa_count,
  coalesce(sum(p.amount_ps),   0)   as total_ps,
  coalesce(sum(p.amount_mooe), 0)   as total_mooe,
  coalesce(sum(p.amount_fe),   0)   as total_fe,
  coalesce(sum(p.amount_co),   0)   as total_co,
  coalesce(sum(p.amount_total),0)   as total_amount,
  a.fund_id,
  sf.code         as fund_code,
  sf.short_label  as fund_label
from tracks.aips a
join tracks.departments d on d.id = a.department_id
left join tracks.statutory_funds sf on sf.id = a.fund_id
left join tracks.ppas p   on p.aip_id = a.id and p.row_kind = 'ppa'
group by a.id, a.period_id, a.department_id, a.kind, a.supplemental_no, a.status,
         d.code, d.display_name, d.code_number, d.sort_order,
         a.fund_id, sf.code, sf.short_label;

-- One row per (document, sector the document has a PPA in). What an office's own
-- printout subtotals, and what Submissions reads when it is filtered by sector.
create view tracks.v_aip_sector_totals
with (security_invoker = true) as
select
  a.id            as aip_id,
  a.period_id,
  a.department_id,
  a.kind,
  a.fund_id,
  s.id            as sector_id,
  s.code          as sector_code,
  s.name          as sector_name,
  s.summary_label as sector_summary_label,
  s.sort_order    as sector_sort,
  count(*)            as ppa_count,
  sum(p.amount_ps)    as total_ps,
  sum(p.amount_mooe)  as total_mooe,
  sum(p.amount_fe)    as total_fe,
  sum(p.amount_co)    as total_co,
  sum(p.amount_total) as total_amount
from tracks.ppas p
join tracks.aips a    on a.id = p.aip_id
join tracks.sectors s on s.id = p.sector_id
where p.row_kind = 'ppa'
group by a.id, a.period_id, a.department_id, a.kind, a.fund_id,
         s.id, s.code, s.name, s.summary_label, s.sort_order;

-- One row per (programme, sector, office): the office's subtotal on that sector's
-- sheet. Across an office's supplementals, because they consolidate together.
create view tracks.v_department_sector_totals
with (security_invoker = true) as
select
  t.period_id,
  t.kind,
  t.fund_id,
  t.department_id,
  t.sector_id,
  sum(t.ppa_count)    as ppa_count,
  sum(t.total_ps)     as total_ps,
  sum(t.total_mooe)   as total_mooe,
  sum(t.total_fe)     as total_fe,
  sum(t.total_co)     as total_co,
  sum(t.total_amount) as total_amount
from tracks.v_aip_sector_totals t
group by t.period_id, t.kind, t.fund_id, t.department_id, t.sector_id;

create view tracks.v_sector_totals
with (security_invoker = true) as
select
  t.period_id,
  t.sector_id,
  t.sector_code,
  t.sector_summary_label,
  t.sector_sort,
  t.kind,
  count(distinct t.department_id) as department_count,
  sum(t.total_ps)     as total_ps,
  sum(t.total_mooe)   as total_mooe,
  sum(t.total_fe)     as total_fe,
  sum(t.total_co)     as total_co,
  sum(t.total_amount) as total_amount,
  t.fund_id
from tracks.v_aip_sector_totals t
group by t.period_id, t.sector_id, t.sector_code, t.sector_summary_label,
         t.sector_sort, t.kind, t.fund_id;

create view tracks.v_period_totals
with (security_invoker = true) as
select
  period_id,
  kind,
  sum(total_ps)     as total_ps,
  sum(total_mooe)   as total_mooe,
  sum(total_fe)     as total_fe,
  sum(total_co)     as total_co,
  sum(total_amount) as total_amount,
  fund_id
from tracks.v_aip_totals
group by period_id, kind, fund_id;

-- Unchanged from 0016; dropped above only because it reads v_aip_totals.
create view tracks.v_statutory_fund_totals
with (security_invoker = true) as
select
  f.id                                  as fund_id,
  f.code                                as fund_code,
  f.name                                as fund_name,
  f.short_label                         as fund_label,
  f.sheet_name,
  f.percentage,
  f.sort_order,
  f.active,
  per.id                                as period_id,
  per.year                              as period_year,
  fp.base_amount,
  case when fp.base_amount is not null
       then round(fp.base_amount * f.percentage / 100, 2) end  as ceiling_amount,
  coalesce(t.total_amount, 0)           as programmed_amount,
  case when fp.base_amount is not null
       then round(fp.base_amount * f.percentage / 100, 2)
            - coalesce(t.total_amount, 0) end                  as remaining_amount,
  coalesce(t.document_count, 0)         as document_count
from tracks.statutory_funds f
cross join tracks.aip_periods per
left join tracks.statutory_fund_periods fp
       on fp.fund_id = f.id and fp.period_id = per.id
left join (
  select fund_id, period_id,
         sum(total_amount) as total_amount,
         count(*)          as document_count
  from tracks.v_aip_totals
  where fund_id is not null
  group by fund_id, period_id
) t on t.fund_id = f.id and t.period_id = per.id;

grant select on
  tracks.v_aip_totals, tracks.v_aip_sector_totals, tracks.v_department_sector_totals,
  tracks.v_sector_totals, tracks.v_period_totals, tracks.v_statutory_fund_totals
to authenticated;

-- ---------------------------------------------------------------------------
-- 4. insert_ppa_row takes the sector
-- ---------------------------------------------------------------------------
--
-- The definition standing after 0033 with p_sector_id added, last and
-- defaulted: a heading has none. A PPA without one is refused by the check.

drop function tracks.insert_ppa_row(
  uuid, integer, text, text, text, text, date, date, text, text,
  numeric, numeric, numeric, numeric, text);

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
  p_category    text default null,
  p_sector_id   uuid default null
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
    funding_source, amount_ps, amount_mooe, amount_fe, amount_co, category, sector_id, created_by)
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
    case when p_row_kind = 'header' then null else p_sector_id end,
    tracks.current_profile_id())
  returning * into v_row;

  return v_row;
end;
$$;

revoke execute on function tracks.insert_ppa_row(
  uuid, integer, text, text, text, text, date, date, text, text,
  numeric, numeric, numeric, numeric, text, uuid) from public;
grant execute on function tracks.insert_ppa_row(
  uuid, integer, text, text, text, text, date, date, text, text,
  numeric, numeric, numeric, numeric, text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. The deck
-- ---------------------------------------------------------------------------
--
-- Every sector figure already groups by v_presentation_ppa.sector_id, which is
-- now the PPA's. The one change is the office ranking, where min() named one
-- sector for an office that may have several. Otherwise the text of 0017.

create or replace function tracks.presentation_deck(
  p_period_id       uuid,
  p_kind            text default 'annual',
  p_fund_id         uuid default null,
  p_sector_id       uuid default null,
  p_department_id   uuid default null,
  p_funding_source  text default null,
  p_status          text default null,
  p_barangay        text default null,
  p_top_limit       integer default 25
)
returns jsonb
language sql
stable
security invoker
set search_path = tracks, public
as $$
with
-- The document. Drill-downs have not been applied yet, so the filter pickers
-- offer every value the document actually holds rather than collapsing to
-- whatever is already selected.
scoped as (
  select *
  from tracks.v_presentation_ppa
  where period_id = p_period_id
    and aip_kind  = coalesce(p_kind, 'annual')
    and fund_id is not distinct from p_fund_id
),
visible as (
  select *
  from scoped
  where (p_sector_id      is null or sector_id = p_sector_id)
    and (p_department_id  is null or department_id = p_department_id)
    and (p_funding_source is null or coalesce(funding_source_key, '—') = p_funding_source)
    and (p_status         is null or workflow_stage = p_status)
    and (p_barangay       is null or coalesce(location_label, '—') = p_barangay)
),
grand as (
  select coalesce(sum(amount_total), 0) as total, count(*) as n from visible
),

-- ---- 2. By sector --------------------------------------------------------
sector_agg as (
  select
    v.sector_id,
    min(v.sector_code)  as sector_code,
    min(v.sector_name)  as sector_name,
    min(v.sector_heading) as sector_heading,
    min(v.sector_sort)  as sector_sort,
    count(*)                          as ppa_count,
    count(distinct v.department_id)   as department_count,
    sum(v.amount_total)               as total_amount,
    sum(v.allotted)                   as allotted,
    sum(v.obligated)                  as obligated,
    sum(v.disbursed)                  as disbursed
  from visible v
  group by v.sector_id
),
sector_ranked as (
  select a.*,
         row_number() over (order by a.total_amount desc, a.sector_sort) as rnk,
         case when g.total > 0 then round(a.total_amount / g.total * 100, 2) end as share_pct
  from sector_agg a cross join grand g
),

-- ---- 3. By office --------------------------------------------------------
office_agg as (
  select
    v.department_id,
    min(v.department_code) as department_code,
    min(v.department_name) as department_name,
    -- Every sector the office has a line in: an office has no sector of its own.
    string_agg(distinct v.sector_code, ', ') as sector_code,
    string_agg(distinct v.sector_name, ', ') as sector_name,
    min(v.department_sort) as department_sort,
    count(*)               as ppa_count,
    sum(v.amount_total)    as total_amount,
    sum(v.allotted)        as allotted,
    sum(v.obligated)       as obligated,
    sum(v.disbursed)       as disbursed
  from visible v
  group by v.department_id
),
office_ranked as (
  select a.*,
         row_number() over (order by a.total_amount desc, a.department_sort) as rnk,
         case when g.total > 0 then round(a.total_amount / g.total * 100, 2) end as share_pct
  from office_agg a cross join grand g
),

-- ---- 5. Funding sources --------------------------------------------------
source_agg as (
  select
    coalesce(v.funding_source_key, '—')                        as source_key,
    coalesce(mode() within group (order by v.funding_source), 'Not stated') as source_label,
    min(v.funding_origin)   as origin,
    count(*)                as ppa_count,
    sum(v.amount_total)     as total_amount
  from visible v
  group by coalesce(v.funding_source_key, '—')
),
source_ranked as (
  select a.*,
         row_number() over (order by a.total_amount desc) as rnk,
         case when g.total > 0 then round(a.total_amount / g.total * 100, 2) end as share_pct
  from source_agg a cross join grand g
),
origin_agg as (
  select v.funding_origin as origin,
         count(*)            as ppa_count,
         sum(v.amount_total) as total_amount
  from visible v
  group by v.funding_origin
),

-- ---- 4. Barangay, derived ------------------------------------------------
barangay_agg as (
  select v.location_label      as name,
         count(*)              as ppa_count,
         sum(v.amount_total)   as total_amount
  from visible v
  where v.location_bucket = 'single'
  group by v.location_label
),
barangay_ranked as (
  select a.*, row_number() over (order by a.total_amount desc) as rnk
  from barangay_agg a
),
location_coverage as (
  select
    count(*) filter (where location_bucket = 'single')   as single_count,
    count(*) filter (where location_bucket = 'multiple') as multiple_count,
    count(*) filter (where location_bucket = 'unstated') as unstated_count,
    coalesce(sum(amount_total) filter (where location_bucket = 'single'), 0)   as single_amount,
    coalesce(sum(amount_total) filter (where location_bucket = 'multiple'), 0) as multiple_amount,
    coalesce(sum(amount_total) filter (where location_bucket = 'unstated'), 0) as unstated_amount
  from visible
),

-- ---- 6. Pipeline ---------------------------------------------------------
-- Two readings of the same rows: where each line stands right now, and how
-- many have passed each checkpoint.
--
-- CHECKPOINTS, NOT A FUNNEL. It is tempting to draw these as a funnel and
-- assert that each step holds fewer rows than the one before it, and it is
-- not true here. `reopen_aip` puts an accepted AIP back to draft without
-- erasing a reading, rows that predate the two-stage review carry no reading
-- at all, and Budget can record an obligation against a PPA nobody entered an
-- allotment for. So a row CAN be accepted with no department approval on
-- record. Each checkpoint is counted on its own evidence and none is inferred
-- from another — a chart that inferred them would report readings that never
-- happened.
stage_agg as (
  select v.workflow_stage as stage,
         count(*)            as ppa_count,
         sum(v.amount_total) as total_amount
  from visible v
  group by v.workflow_stage
),
checkpoints as (
  select * from (values
    (1, 'encoded',            'Encoded'),
    (2, 'dept_approved',      'Approved by the department head'),
    (3, 'submitted',          'Submitted to City Planning'),
    (4, 'planning_approved',  'Approved by City Planning'),
    (5, 'accepted',           'Accepted into the consolidation'),
    (6, 'allotted',           'With an allotment'),
    (7, 'obligated',          'Obligated'),
    (8, 'disbursed',          'Disbursed')
  ) as f(step, key, label)
),
checkpoint_counts as (
  select f.step, f.key, f.label,
    (select count(*) from visible v where case f.key
        when 'encoded'           then true
        when 'dept_approved'     then v.dept_status = 'approved'
        when 'submitted'         then v.aip_status in ('submitted', 'returned', 'accepted')
        when 'planning_approved' then v.planning_status = 'approved'
        when 'accepted'          then v.aip_status = 'accepted'
        when 'allotted'          then v.allotted > 0
        when 'obligated'         then v.obligated > 0
        when 'disbursed'         then v.disbursed > 0
      end) as ppa_count,
    (select coalesce(sum(v.amount_total), 0) from visible v where case f.key
        when 'encoded'           then true
        when 'dept_approved'     then v.dept_status = 'approved'
        when 'submitted'         then v.aip_status in ('submitted', 'returned', 'accepted')
        when 'planning_approved' then v.planning_status = 'approved'
        when 'accepted'          then v.aip_status = 'accepted'
        when 'allotted'          then v.allotted > 0
        when 'obligated'         then v.obligated > 0
        when 'disbursed'         then v.disbursed > 0
      end) as total_amount
  from checkpoints f
),
progress_agg as (
  select v.progress_state as state, count(*) as ppa_count,
         sum(v.amount_total) as total_amount
  from visible v group by v.progress_state
),

-- ---- 10. Execution -------------------------------------------------------
-- The variance between money and delivery is computed over the rows that have
-- REPORTED physical progress and nothing else. Averaging an unreported row in
-- as 0% would manufacture an alarm; leaving it out of the denominator and
-- saying how many were left out is the honest version, and `physical_coverage`
-- is on the slide beside the figure.
exec_totals as (
  select
    coalesce(sum(amount_total), 0)        as programmed,
    coalesce(sum(allotted), 0)            as allotted,
    coalesce(sum(obligated), 0)           as obligated,
    coalesce(sum(disbursed), 0)           as disbursed,
    coalesce(sum(unobligated_balance), 0) as unobligated,
    coalesce(sum(unpaid_obligations), 0)  as unpaid,
    count(*) filter (where physical_percent is not null) as physical_reported_count,
    count(*)                                             as ppa_count,
    coalesce(sum(amount_total) filter (where physical_percent is not null), 0)
                                                         as reported_amount,
    coalesce(sum(allotted)   filter (where physical_percent is not null), 0) as reported_allotted,
    coalesce(sum(obligated)  filter (where physical_percent is not null), 0) as reported_obligated,
    coalesce(sum(physical_percent * amount_total) filter (where physical_percent is not null), 0)
                                                         as physical_weighted_numerator
  from visible
),
exec_sector as (
  select
    v.sector_id,
    min(v.sector_code) as sector_code,
    min(v.sector_name) as sector_name,
    min(v.sector_sort) as sector_sort,
    coalesce(sum(v.amount_total), 0) as programmed,
    coalesce(sum(v.allotted), 0)     as allotted,
    coalesce(sum(v.obligated), 0)    as obligated,
    coalesce(sum(v.disbursed), 0)    as disbursed,
    coalesce(sum(v.amount_total) filter (where v.physical_percent is not null), 0) as reported_amount,
    coalesce(sum(v.physical_percent * v.amount_total)
             filter (where v.physical_percent is not null), 0) as physical_numerator
  from visible v
  group by v.sector_id
),

-- ---- The year, month by month --------------------------------------------
--
-- Obligation against disbursement across the twelve months of the programme
-- year: the curve the office is actually asked about in a session, because the
-- GAP between the two lines is unliquidated money and its shape over the year
-- is the thing a table of totals cannot show.
--
-- Both an in-month figure and a cumulative one are returned. The cumulative is
-- "as at the end of this month" and therefore includes anything dated BEFORE
-- the programme year — a CY2027 PPA obligated in December 2026 is money already
-- committed when January opens, and a curve that started it at zero would draw
-- a January jump that never happened. Anything dated after December of the
-- programme year is not on the curve at all, which is why the slide states the
-- axis it is drawn on.
months as (
  select generate_series(1, 12) as m
),
programme_year as (
  select year from tracks.aip_periods where id = p_period_id
),
ledger as (
  select 'obligated'::text as kind,
         date_part('year',  o.obligation_date)::int  as y,
         date_part('month', o.obligation_date)::int  as m,
         o.amount
  from tracks.obligations o
  join visible v on v.ppa_id = o.ppa_id
  where o.status = 'active'
  union all
  select 'disbursed',
         date_part('year',  d.disbursement_date)::int,
         date_part('month', d.disbursement_date)::int,
         d.amount
  from tracks.disbursements d
  join visible v on v.ppa_id = d.ppa_id
  where d.status = 'active'
),
monthly as (
  select
    mo.m,
    to_char(to_date(lpad(mo.m::text, 2, '0'), 'MM'), 'Mon') as label,
    coalesce(sum(l.amount) filter (
      where l.kind = 'obligated' and l.y = py.year and l.m = mo.m), 0) as obligated,
    coalesce(sum(l.amount) filter (
      where l.kind = 'disbursed' and l.y = py.year and l.m = mo.m), 0) as disbursed,
    coalesce(sum(l.amount) filter (
      where l.kind = 'obligated'
        and (l.y < py.year or (l.y = py.year and l.m <= mo.m))), 0) as obligated_cumulative,
    coalesce(sum(l.amount) filter (
      where l.kind = 'disbursed'
        and (l.y < py.year or (l.y = py.year and l.m <= mo.m))), 0) as disbursed_cumulative
  from months mo
  cross join programme_year py
  left join ledger l on true
  group by mo.m, py.year
),

-- ---- 7 & 11. The largest lines -------------------------------------------
top_ranked as (
  select v.*, row_number() over (order by v.amount_total desc, v.description) as rnk
  from visible v
),

-- ---- 8. Resources --------------------------------------------------------
-- Every figure here is RECORDED. `nta_amount` is what the planning
-- administrator entered for the year and the statutory bases are what they
-- entered per fund; TRACKS holds no revenue projection and this slide invents
-- none. The gap is stated against the one resource figure the database has,
-- and the slide says exactly that.
resources as (
  select
    per.nta_amount,
    (select coalesce(sum(total_amount), 0) from tracks.v_period_totals
      where period_id = p_period_id and kind = 'annual' and fund_id is null)
                                                        as annual_programmed,
    (select coalesce(sum(total_amount), 0) from tracks.v_period_totals
      where period_id = p_period_id and kind = 'supplemental' and fund_id is null)
                                                        as supplemental_programmed,
    (select coalesce(sum(programmed_amount), 0) from tracks.v_statutory_fund_totals
      where period_id = p_period_id and active)         as statutory_programmed,
    (select coalesce(sum(base_amount), 0) from tracks.v_statutory_fund_totals
      where period_id = p_period_id and active)         as statutory_base,
    (select sum(ceiling_amount) from tracks.v_statutory_fund_totals
      where period_id = p_period_id and active)         as statutory_ceiling,
    (select count(*) from tracks.v_statutory_fund_totals
      where period_id = p_period_id and active and base_amount is null)
                                                        as funds_without_base
  from tracks.aip_periods per where per.id = p_period_id
),

-- ---- 9. Multi-year -------------------------------------------------------
-- Every period the caller can see, for the same document. A year in which this
-- document was never filed reports zero rather than being dropped, so a gap in
-- the series is visible as a gap.
trend as (
  select
    per.id     as period_id,
    per.year,
    per.title,
    per.status,
    coalesce((select sum(total_amount) from tracks.v_period_totals pt
               where pt.period_id = per.id
                 and pt.kind = coalesce(p_kind, 'annual')
                 and pt.fund_id is not distinct from p_fund_id), 0) as total_amount,
    (select count(*) from tracks.v_presentation_ppa x
      where x.period_id = per.id
        and x.aip_kind = coalesce(p_kind, 'annual')
        and x.fund_id is not distinct from p_fund_id) as ppa_count,
    (select coalesce(sum(x.allotted), 0) from tracks.v_presentation_ppa x
      where x.period_id = per.id
        and x.aip_kind = coalesce(p_kind, 'annual')
        and x.fund_id is not distinct from p_fund_id) as allotted,
    (select coalesce(sum(x.disbursed), 0) from tracks.v_presentation_ppa x
      where x.period_id = per.id
        and x.aip_kind = coalesce(p_kind, 'annual')
        and x.fund_id is not distinct from p_fund_id) as disbursed
  from tracks.aip_periods per
),
trend_sector as (
  select x.period_year as year, x.sector_id,
         min(x.sector_code) as sector_code,
         min(x.sector_name) as sector_name,
         min(x.sector_sort) as sector_sort,
         sum(x.amount_total) as total_amount
  from tracks.v_presentation_ppa x
  where x.aip_kind = coalesce(p_kind, 'annual')
    and x.fund_id is not distinct from p_fund_id
  group by x.period_year, x.sector_id
),

-- ---- 12. Decision summary ------------------------------------------------
-- Facts, counted. Not advice: the deck states what the largest and the most
-- overdue things are, and the room decides what to do about them.
issue_office_no_obligation as (
  select count(*) as n from (
    select department_id from visible
    group by department_id
    having sum(allotted) > 0 and sum(obligated) = 0) q
),
issue_rows as (
  select
    count(*) filter (where aip_status = 'accepted' and allotted = 0)  as accepted_unallotted,
    coalesce(sum(amount_total) filter (where aip_status = 'accepted' and allotted = 0), 0)
                                                                     as accepted_unallotted_amount,
    count(*) filter (where funding_source_key is null)               as unfunded_count,
    coalesce(sum(amount_total) filter (where funding_source_key is null), 0) as unfunded_amount,
    count(*) filter (where allotted > 0 and physical_percent is null) as allotted_unreported,
    count(*) filter (
      where allotted > 0 and physical_percent is not null
        and obligation_rate is not null
        and obligation_rate - physical_percent > 25)                  as lagging_physical,
    coalesce(sum(unpaid_obligations), 0)                              as unpaid_obligations
  from visible
),
fund_overage as (
  select coalesce(jsonb_agg(jsonb_build_object(
           'fund_id', fund_id, 'label', fund_label,
           'ceiling_amount', ceiling_amount,
           'programmed_amount', programmed_amount,
           'over_by', programmed_amount - ceiling_amount) order by fund_label), '[]'::jsonb) as j
  from tracks.v_statutory_fund_totals
  where period_id = p_period_id and active
    and ceiling_amount is not null and programmed_amount > ceiling_amount
)

select jsonb_build_object(
  'document', (
    select jsonb_build_object(
      'period_id', per.id, 'year', per.year, 'title', per.title,
      'draft_label', per.draft_label, 'period_status', per.status,
      'kind', coalesce(p_kind, 'annual'),
      'fund_id', p_fund_id,
      'fund_label', (select short_label from tracks.statutory_funds where id = p_fund_id),
      'fund_name',  (select name from tracks.statutory_funds where id = p_fund_id),
      'lgu_name',   (select lgu_type || ' of ' || lgu_name from tracks.lgu_settings where id))
    from tracks.aip_periods per where per.id = p_period_id),

  'filters', jsonb_build_object(
    'sector_id', p_sector_id, 'department_id', p_department_id,
    'funding_source', p_funding_source, 'status', p_status, 'barangay', p_barangay),
  'filtered', (p_sector_id is not null or p_department_id is not null
               or p_funding_source is not null or p_status is not null
               or p_barangay is not null),
  'document_ppa_count', (select count(*) from scoped),

  -- 1. Executive summary
  'overview', (
    select jsonb_build_object(
      'ppa_count',          count(*),
      'total_amount',       coalesce(sum(amount_total), 0),
      'total_ps',           coalesce(sum(amount_ps), 0),
      'total_mooe',         coalesce(sum(amount_mooe), 0),
      'total_fe',           coalesce(sum(amount_fe), 0),
      'total_co',           coalesce(sum(amount_co), 0),
      'department_count',   count(distinct department_id),
      'sector_count',       count(distinct sector_id),
      'implementing_office_count',
                            count(distinct implementing_office)
                              filter (where implementing_office is not null),
      'funded_count',       count(*) filter (where funding_source_key is not null),
      'funded_amount',      coalesce(sum(amount_total) filter (where funding_source_key is not null), 0),
      'unfunded_count',     count(*) filter (where funding_source_key is null),
      'unfunded_amount',    coalesce(sum(amount_total) filter (where funding_source_key is null), 0),
      'continuing_count',   count(*) filter (where is_continuing),
      'continuing_amount',  coalesce(sum(amount_total) filter (where is_continuing), 0),
      'new_count',          count(*) filter (where not is_continuing),
      'new_amount',         coalesce(sum(amount_total) filter (where not is_continuing), 0),
      'largest_amount',     coalesce(max(amount_total), 0),
      'median_amount',      percentile_cont(0.5) within group (order by amount_total),
      'average_amount',     case when count(*) > 0
                                 then round(sum(amount_total) / count(*), 2) end)
    from visible),

  -- 2. By sector
  'sectors', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'sector_id', sector_id, 'code', sector_code, 'name', sector_name,
      'heading', sector_heading, 'ppa_count', ppa_count,
      'department_count', department_count, 'total_amount', total_amount,
      'allotted', allotted, 'obligated', obligated, 'disbursed', disbursed,
      'share_pct', share_pct, 'rank', rnk) order by rnk), '[]'::jsonb)
    from sector_ranked),

  -- 3. By office
  'offices', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'department_id', department_id, 'code', department_code,
      'name', department_name, 'sector_code', sector_code, 'sector_name', sector_name,
      'ppa_count', ppa_count, 'total_amount', total_amount,
      'allotted', allotted, 'obligated', obligated, 'disbursed', disbursed,
      'share_pct', share_pct, 'rank', rnk) order by rnk), '[]'::jsonb)
    from office_ranked),

  -- 4. By barangay (derived from text — see barangay_mentions above)
  'barangays', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'name', name, 'ppa_count', ppa_count,
      'total_amount', total_amount, 'rank', rnk) order by rnk), '[]'::jsonb)
    from barangay_ranked),
  'location_coverage', (select to_jsonb(l) from location_coverage l),

  -- 5. Funding sources
  'funding_sources', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'key', source_key, 'label', source_label, 'origin', origin,
      'ppa_count', ppa_count, 'total_amount', total_amount,
      'share_pct', share_pct, 'rank', rnk) order by rnk), '[]'::jsonb)
    from source_ranked),
  'funding_origins', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'origin', origin, 'ppa_count', ppa_count, 'total_amount', total_amount)
      order by total_amount desc), '[]'::jsonb)
    from origin_agg),

  -- 6. Pipeline
  'stages', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'stage', stage, 'ppa_count', ppa_count, 'total_amount', total_amount)
      order by ppa_count desc), '[]'::jsonb)
    from stage_agg),
  'checkpoints', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'step', step, 'key', key, 'label', label,
      'ppa_count', ppa_count, 'total_amount', total_amount) order by step), '[]'::jsonb)
    from checkpoint_counts),
  'progress', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'state', state, 'ppa_count', ppa_count, 'total_amount', total_amount)
      order by state), '[]'::jsonb)
    from progress_agg),

  -- 7 & 11. The largest lines, and the portfolio
  'top_ppas', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'ppa_id', ppa_id, 'rank', rnk, 'item_no', item_no, 'ref_code', ref_code,
      'description', description, 'sector_name', sector_name, 'sector_code', sector_code,
      'department_name', department_name, 'department_code', department_code,
      'implementing_office', implementing_office,
      'location_label', location_label, 'location_bucket', location_bucket,
      'funding_source', funding_source, 'funding_origin', funding_origin,
      'start_date', start_date, 'end_date', end_date,
      'amount_total', amount_total, 'is_continuing', is_continuing,
      'workflow_stage', workflow_stage, 'aip_status', aip_status,
      'allotted', allotted, 'obligated', obligated, 'disbursed', disbursed,
      'obligation_rate', obligation_rate, 'physical_percent', physical_percent,
      'physical_as_of', physical_as_of, 'progress_state', progress_state)
      order by rnk), '[]'::jsonb)
    from top_ranked where rnk <= greatest(coalesce(p_top_limit, 25), 1)),

  'monthly', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'month', m, 'label', label,
      'obligated', obligated, 'disbursed', disbursed,
      'obligated_cumulative', obligated_cumulative,
      'disbursed_cumulative', disbursed_cumulative) order by m), '[]'::jsonb)
    from monthly),

  -- 8. AIP against the resources the database records
  'resources', (
    select jsonb_build_object(
      'nta_amount', r.nta_amount,
      'annual_programmed', r.annual_programmed,
      'supplemental_programmed', r.supplemental_programmed,
      'statutory_programmed', r.statutory_programmed,
      'statutory_base', r.statutory_base,
      'statutory_ceiling', r.statutory_ceiling,
      'funds_without_base', r.funds_without_base,
      'gap', case when r.nta_amount is not null
                  then r.nta_amount - r.annual_programmed end,
      'covered_pct', case when r.nta_amount is not null and r.nta_amount > 0
                          then round(r.annual_programmed / r.nta_amount * 100, 2) end)
    from resources r),
  'statutory_funds', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'fund_id', fund_id, 'code', fund_code, 'label', fund_label, 'name', fund_name,
      'percentage', percentage, 'base_amount', base_amount,
      'ceiling_amount', ceiling_amount, 'programmed_amount', programmed_amount,
      'remaining_amount', remaining_amount, 'document_count', document_count)
      order by sort_order), '[]'::jsonb)
    from tracks.v_statutory_fund_totals
    where period_id = p_period_id and active),

  -- 9. Multi-year
  'trend', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'period_id', period_id, 'year', year, 'title', title, 'status', status,
      'total_amount', total_amount, 'ppa_count', ppa_count,
      'allotted', allotted, 'disbursed', disbursed) order by year), '[]'::jsonb)
    from trend),
  'trend_sectors', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'year', year, 'sector_id', sector_id, 'code', sector_code,
      'name', sector_name, 'total_amount', total_amount)
      order by year, sector_sort), '[]'::jsonb)
    from trend_sector),

  -- 10. Execution
  'execution', (
    select jsonb_build_object(
      'programmed', e.programmed, 'allotted', e.allotted, 'obligated', e.obligated,
      'disbursed', e.disbursed, 'unobligated', e.unobligated, 'unpaid', e.unpaid,
      'allotment_rate', case when e.programmed > 0
                             then round(e.allotted / e.programmed * 100, 2) end,
      'obligation_rate', case when e.allotted > 0
                              then round(e.obligated / e.allotted * 100, 2) end,
      'disbursement_rate', case when e.allotted > 0
                                then round(e.disbursed / e.allotted * 100, 2) end,
      'ppa_count', e.ppa_count,
      'physical_reported_count', e.physical_reported_count,
      'physical_coverage_pct', case when e.ppa_count > 0
                                    then round(e.physical_reported_count::numeric
                                               / e.ppa_count * 100, 2) end,
      'physical_weighted_pct', case when e.reported_amount > 0
                                    then round(e.physical_weighted_numerator
                                               / e.reported_amount, 2) end,
      -- Financial against physical, over the SAME rows: the reported ones.
      'variance_financial_pct', case when e.reported_allotted > 0
                                     then round(e.reported_obligated
                                                / e.reported_allotted * 100, 2) end,
      'variance_points', case when e.reported_allotted > 0 and e.reported_amount > 0
                              then round(e.reported_obligated / e.reported_allotted * 100
                                         - e.physical_weighted_numerator / e.reported_amount, 2) end)
    from exec_totals e),
  'execution_sectors', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'sector_id', sector_id, 'code', sector_code, 'name', sector_name,
      'programmed', programmed, 'allotted', allotted,
      'obligated', obligated, 'disbursed', disbursed,
      'obligation_rate', case when allotted > 0
                              then round(obligated / allotted * 100, 2) end,
      'physical_weighted_pct', case when reported_amount > 0
                                    then round(physical_numerator / reported_amount, 2) end)
      order by sector_sort), '[]'::jsonb)
    from exec_sector),

  -- 12. Decision summary — counted facts, no advice
  'decisions', (
    select jsonb_build_object(
      'top_sector',  (select to_jsonb(x) from (
                        select sector_name as name, total_amount, share_pct, ppa_count
                        from sector_ranked where rnk = 1) x),
      'top_office',  (select to_jsonb(x) from (
                        select department_name as name, total_amount, share_pct, ppa_count
                        from office_ranked where rnk = 1) x),
      'top_ppa',     (select to_jsonb(x) from (
                        select description as name, amount_total as total_amount,
                               department_name, sector_name
                        from top_ranked where rnk = 1) x),
      'top_three_sector_share',
                     (select sum(share_pct) from sector_ranked where rnk <= 3),
      'top_ten_ppa_amount',
                     (select coalesce(sum(amount_total), 0) from top_ranked where rnk <= 10),
      -- Concentration, as a share. Computed here rather than by dividing two
      -- figures on the slide: a ratio of two peso totals is a peso figure's
      -- answer and belongs in the same place they were added up.
      'top_ten_ppa_share',
                     (select case when g.total > 0
                              then round(coalesce(sum(t.amount_total), 0) / g.total * 100, 2) end
                        from top_ranked t cross join grand g
                       where t.rnk <= 10 group by g.total),
      'unfunded_count',  i.unfunded_count,
      'unfunded_amount', i.unfunded_amount,
      'accepted_unallotted', i.accepted_unallotted,
      'accepted_unallotted_amount', i.accepted_unallotted_amount,
      'allotted_unreported', i.allotted_unreported,
      'lagging_physical', i.lagging_physical,
      'unpaid_obligations', i.unpaid_obligations,
      'offices_with_no_obligation', o.n,
      'funds_over_ceiling', (select j from fund_overage))
    from issue_rows i cross join issue_office_no_obligation o),

  -- The filter pickers, over the document rather than the current selection.
  'options', jsonb_build_object(
    'sectors', (select coalesce(jsonb_agg(distinct jsonb_build_object(
                  'id', sector_id, 'label', sector_name)), '[]'::jsonb) from scoped),
    'departments', (select coalesce(jsonb_agg(distinct jsonb_build_object(
                  'id', department_id, 'label', department_name)), '[]'::jsonb) from scoped),
    'funding_sources', (select coalesce(jsonb_agg(distinct jsonb_build_object(
                  'id', coalesce(funding_source_key, '—'),
                  'label', coalesce(funding_source, 'Not stated'))), '[]'::jsonb) from scoped),
    'barangays', (select coalesce(jsonb_agg(distinct jsonb_build_object(
                  'id', coalesce(location_label, '—'),
                  'label', coalesce(location_label, 'Not stated'))), '[]'::jsonb) from scoped),
    'stages', (select coalesce(jsonb_agg(distinct jsonb_build_object(
                  'id', workflow_stage, 'label', workflow_stage)), '[]'::jsonb) from scoped))
);
$$;

-- ---------------------------------------------------------------------------
-- 6. A department has no sector
-- ---------------------------------------------------------------------------

update tracks.departments d
   set sort_order = o.n
  from (select dep.id,
               row_number() over (order by s.sort_order, s.code, dep.sort_order, dep.code) as n
          from tracks.departments dep
          join tracks.sectors s on s.id = dep.sector_id) o
 where o.id = d.id;

alter table tracks.departments drop column sector_id;
create index departments_order_idx on tracks.departments (sort_order) where active;
