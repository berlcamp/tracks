-- 0025_ppmp_views.sql — what the PPMP screens read: the limit per PPA, the
-- plan's totals, and one row per line ready to render.
--
-- All three are security_invoker and start from tracks.aips, as the AIP views
-- do, so the demo predicate on aips_read hides a demo plan from every screen
-- that renders it without a query being edited. Nothing in TypeScript adds up
-- a peso or works out a limit: it reads these.

-- ---------------------------------------------------------------------------
-- v_ppmp_ppa_standing — limit, programmed and remaining, per PPA of a plan
-- ---------------------------------------------------------------------------
--
-- The limit is where a PPA's procurement is held to its money. It is MOOE + CO:
-- personal services and financial expenses are not procured, so they are not
-- part of the figure. This view is the one place that is written down.
--
-- Which figure a plan is held to depends on which version it is. A draft or
-- returned plan with an ordinance linked is on its way to a Final, so it is
-- held to the enacted budget; a submitted or issued plan follows the stage it
-- was stamped with, so linking an ordinance while the Indicative version is
-- being read cannot change the question put to it. The adjustment that applies
-- is the latest one for the PPA among the linked ordinance and those enacted on
-- or before it in the same period, so a later ordinance builds on an earlier
-- one. An enacted limit of 0 is a limit of 0, not an absence of one.
--
-- A PPA stands here when City Planning has passed it or a line already sits
-- under it, so a PPA that was un-approved after lines were encoded keeps
-- showing its overage rather than vanishing.

create or replace view tracks.v_ppmp_ppa_standing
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
  coalesce(ln.programmed, 0)::numeric(16,2)      as programmed,
  (coalesce(adj.enacted_limit, p.amount_mooe + p.amount_co)
     - coalesce(ln.programmed, 0))::numeric(16,2) as remaining,
  coalesce(ln.programmed, 0)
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

-- ---------------------------------------------------------------------------
-- v_ppmp_totals — one row per plan
-- ---------------------------------------------------------------------------

create or replace view tracks.v_ppmp_totals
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
  coalesce(t.total, 0)::numeric(16,2)            as total,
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

-- ---------------------------------------------------------------------------
-- v_ppmp_rows — one line, ready to render
-- ---------------------------------------------------------------------------
--
-- line_no is computed here and never stored, as item_no is on the AIP: it
-- renumbers itself when a line is added or removed. A line's sort_order only
-- means something inside its PPA, so the PPA's own place in the document comes
-- first. A heading has no lines, so it takes no number and consumes none.

create or replace view tracks.v_ppmp_rows
with (security_invoker = true) as
select
  i.*,
  row_number() over (
    partition by i.ppmp_id
    order by p.sort_order, i.sort_order, i.id
  )                      as line_no,
  p.ref_code             as ppa_ref_code,
  p.description          as ppa_description,
  p.sort_order           as ppa_sort_order,
  pm.name                as mode_name,
  au.full_name           as author_name,
  s.dept_status,
  s.bac_status,
  s.dept_remarks,
  s.bac_remarks,
  m.status               as plan_status,
  m.stage                as plan_stage,
  m.version_no,
  a.status               as aip_status,
  per.status             as period_status
from tracks.aips a
join tracks.aip_periods per on per.id = a.period_id
join tracks.ppmps m         on m.aip_id = a.id
join tracks.ppmp_items i    on i.ppmp_id = m.id
join tracks.ppas p          on p.id = i.ppa_id
join tracks.v_ppmp_item_status s on s.item_id = i.id
left join tracks.procurement_modes pm on pm.id = i.mode_id
left join tracks.profiles au on au.id = i.created_by;

revoke insert, update, delete on tracks.v_ppmp_rows from authenticated;
grant select on tracks.v_ppmp_rows to authenticated;
