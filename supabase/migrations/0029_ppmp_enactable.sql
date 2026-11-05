-- 0029_ppmp_enactable.sql — the PPAs an ordinance can set a limit on, with the
-- limit each one stands at.
--
-- The enactments screen offers Budget every PPA City Planning has passed, the
-- figure the AIP gave it and the figure the latest ordinance gave it. The AIP
-- limit is MOOE + CO, as in v_ppmp_ppa_standing: written here so the screen
-- adds nothing up. "Current" is the latest adjustment among all of the period's
-- ordinances, by date of enactment and then by when it was recorded — what a
-- plan linked to the newest ordinance would be held to. A plan linked to an
-- earlier one is held to what stood by then, which v_ppmp_ppa_standing states.
--
-- security_invoker and started from v_ppa_rows, which starts from aips, so a
-- hidden demo period leaves this screen with no query edited.

create or replace view tracks.v_enactable_ppas
with (security_invoker = true) as
select
  r.id                                              as ppa_id,
  r.period_id,
  r.aip_id,
  r.department_id,
  r.department_name,
  r.department_sort,
  r.ref_code,
  r.description,
  r.sort_order,
  (r.amount_mooe + r.amount_co)::numeric(16,2)      as aip_limit,
  cur.enacted_limit                                 as current_limit,
  cur.ordinance_no                                  as current_ordinance_no
from tracks.v_ppa_rows r
left join lateral (
  select x.enacted_limit, e.ordinance_no
  from tracks.ppa_budget_adjustments x
  join tracks.budget_enactments e on e.id = x.enactment_id
  where x.ppa_id = r.id
  order by e.enacted_on desc, x.recorded_at desc, x.id desc
  limit 1
) cur on true
where r.row_kind = 'ppa'
  and tracks.ppa_is_approved(r.id);

revoke insert, update, delete on tracks.v_enactable_ppas from authenticated;
grant select on tracks.v_enactable_ppas to authenticated;
