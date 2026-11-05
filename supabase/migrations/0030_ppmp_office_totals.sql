-- 0030_ppmp_office_totals.sql — the city's plans, totalled per office.
--
-- One row per (period, kind, fund, office), and one more per (period, kind,
-- fund) with department_id null: the city's own figure. The consolidated PPMP
-- screen prints both, so neither an office's subtotal nor the grand figure is
-- added up in TypeScript.
--
-- The three keys that name a document are in BOTH grouping sets, so the city
-- row of the annual programme (fund_id null) and the city row of a fund are
-- two rows and never one. department_id is null on a city row only because
-- aips.department_id is not null; is_city says so from grouping() regardless,
-- so a reader never has to infer "city" from a null.
--
-- A statutory fund is a document of its own: its money is on its own rows and
-- the annual row for the same period and office does not hold it.
--
-- security_invoker, and it starts from tracks.aips, so the demo predicate on
-- aips_read hides a hidden demo year from this view as from every other.

create or replace view tracks.v_ppmp_period_totals
with (security_invoker = true) as
select
  a.period_id,
  a.kind,
  a.fund_id,
  a.department_id,
  (grouping(a.department_id) = 1)                as is_city,
  coalesce(sum(t.total), 0)::numeric(16,2)       as total,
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
