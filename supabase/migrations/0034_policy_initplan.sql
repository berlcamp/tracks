-- 0034_policy_initplan.sql
--
-- The same access rules, evaluated once per statement instead of once per row.
--
-- 0005 says STABLE makes Postgres cache the helpers per statement. It does not:
-- STABLE only permits that, and a policy reading `using (tracks.is_provisioned())`
-- calls the function again for every row of every table the query touches. A view
-- over the programme crosses five tables, so 1,268 rows cost several thousand calls.
-- `(select tracks.is_provisioned())` is an uncorrelated subquery, which the planner
-- runs once. Measured at 1,276 rows: presentation_deck() 1,498 ms to 109 ms,
-- v_monitoring 222 ms to 6 ms, v_ppa_rows 174 ms to 16 ms.
--
-- Nothing about WHO may read or write WHAT changes. Only USING clauses of SELECT and
-- ALL policies are restated, with the same expression. A helper that takes a column
-- of the row, such as period_visible(period_id), cannot be lifted out and stays.
-- WITH CHECK is untouched, and so is every INSERT, UPDATE and DELETE policy but one:
-- ppas_delete, at the foot, which asks the same question of a different table.
--
-- ALTER POLICY only. Schema tracks only. Safe to run twice.

alter policy aip_actions_planning_write on tracks.aip_actions
  using ((select tracks.is_planning()));
alter policy aip_actions_read on tracks.aip_actions
  using ((select tracks.is_provisioned()));
alter policy aip_periods_admin_write on tracks.aip_periods
  using (((select tracks.is_planning_admin()) AND ((NOT is_demo) OR (select tracks.demo_mode_enabled()))));
alter policy aip_periods_read on tracks.aip_periods
  using (((select tracks.is_provisioned()) AND ((NOT is_demo) OR (select tracks.demo_mode_enabled()))));
alter policy aips_planning_write on tracks.aips
  using (((select tracks.is_planning()) AND tracks.period_visible(period_id)));
alter policy aips_read on tracks.aips
  using (((select tracks.is_provisioned()) AND tracks.period_visible(period_id)));
alter policy allotments_budget_write on tracks.allotments
  using ((select tracks.has_role(ARRAY['budget'::text])));
alter policy allotments_read on tracks.allotments
  using ((select tracks.is_provisioned()));
alter policy audit_logs_read on tracks.audit_logs
  using ((select tracks.is_provisioned()));
alter policy budget_enactments_read on tracks.budget_enactments
  using (((select tracks.is_provisioned()) AND tracks.period_visible(period_id)));
alter policy departments_admin_write on tracks.departments
  using ((select tracks.is_planning_admin()));
alter policy departments_read on tracks.departments
  using ((select tracks.is_provisioned()));
alter policy disbursements_accounting_write on tracks.disbursements
  using ((select tracks.has_role(ARRAY['accounting'::text])));
alter policy disbursements_read on tracks.disbursements
  using ((select tracks.is_provisioned()));
alter policy invites_admin_write on tracks.invites
  using ((select tracks.is_planning_admin()));
alter policy invites_read on tracks.invites
  using ((select tracks.is_planning_admin()));
alter policy lgu_settings_admin_write on tracks.lgu_settings
  using ((select tracks.is_planning_admin()));
alter policy lgu_settings_read on tracks.lgu_settings
  using ((select tracks.is_provisioned()));
alter policy obligations_budget_write on tracks.obligations
  using ((select tracks.has_role(ARRAY['budget'::text])));
alter policy obligations_read on tracks.obligations
  using ((select tracks.is_provisioned()));
alter policy ppa_budget_adjustments_read on tracks.ppa_budget_adjustments
  using ((select tracks.is_provisioned()));
alter policy ppa_profile_components_read on tracks.ppa_profile_components
  using ((select tracks.is_provisioned()));
alter policy ppa_progress_read on tracks.ppa_progress
  using ((select tracks.is_provisioned()));
alter policy ppa_progress_write on tracks.ppa_progress
  using (((select tracks.is_planning()) OR ((select tracks.has_role(ARRAY['dept_encoder'::text, 'dept_head'::text])) AND (EXISTS ( SELECT 1
   FROM tracks.ppas p
  WHERE ((p.id = ppa_progress.ppa_id) AND (p.department_id = (select tracks.current_department_id()))))))));
alter policy ppa_returns_planning_write on tracks.ppa_returns
  using ((select tracks.is_planning()));
alter policy ppa_returns_read on tracks.ppa_returns
  using ((select tracks.is_provisioned()));
alter policy ppa_reviews_read on tracks.ppa_reviews
  using ((select tracks.is_provisioned()));
alter policy ppa_revisions_read on tracks.ppa_revisions
  using ((select tracks.is_provisioned()));
alter policy ppas_read on tracks.ppas
  using ((select tracks.is_provisioned()));
alter policy ppmp_item_reviews_read on tracks.ppmp_item_reviews
  using ((select tracks.is_provisioned()));
alter policy ppmp_item_revisions_read on tracks.ppmp_item_revisions
  using ((select tracks.is_provisioned()));
alter policy ppmp_items_read on tracks.ppmp_items
  using ((select tracks.is_provisioned()));
alter policy ppmp_versions_read on tracks.ppmp_versions
  using ((select tracks.is_provisioned()));
alter policy ppmps_read on tracks.ppmps
  using (((select tracks.is_provisioned()) AND tracks.period_visible(( SELECT a.period_id
   FROM tracks.aips a
  WHERE (a.id = ppmps.aip_id)))));
alter policy procurement_modes_read on tracks.procurement_modes
  using ((select tracks.is_provisioned()));
alter policy profiles_admin_write on tracks.profiles
  using ((select tracks.is_planning_admin()));
alter policy profiles_read on tracks.profiles
  using (((auth_user_id = (select auth.uid())) OR (select tracks.is_provisioned())));
alter policy sectors_admin_write on tracks.sectors
  using ((select tracks.is_planning_admin()));
alter policy sectors_read on tracks.sectors
  using ((select tracks.is_provisioned()));
alter policy statutory_fund_departments_admin_write on tracks.statutory_fund_departments
  using ((select tracks.is_planning_admin()));
alter policy statutory_fund_departments_read on tracks.statutory_fund_departments
  using ((select tracks.is_provisioned()));
alter policy statutory_fund_periods_admin_write on tracks.statutory_fund_periods
  using ((select tracks.is_planning_admin()));
alter policy statutory_fund_periods_read on tracks.statutory_fund_periods
  using ((select tracks.is_provisioned()));
alter policy statutory_funds_admin_write on tracks.statutory_funds
  using ((select tracks.is_planning_admin()));
alter policy statutory_funds_read on tracks.statutory_funds
  using ((select tracks.is_provisioned()));
alter policy user_roles_admin_write on tracks.user_roles
  using ((select tracks.is_planning_admin()));
alter policy user_roles_read on tracks.user_roles
  using (((profile_id = (select tracks.current_profile_id())) OR (select tracks.is_provisioned())));

-- Deleting a row of the programme asks whether the head has approved it. It asked
-- v_ppa_review_status, which reads `ppas`: a policy on `ppas` that reads `ppas` is
-- refused as infinite recursion as soon as ppas_read holds a subquery, which it does
-- from here on. So it reads the review log itself: the same latest department entry,
-- and a heading, which the log never holds, is let through above as it was before.
alter policy ppas_delete on tracks.ppas
  using (
    tracks.can_modify_aip_structure(aip_id)
    and (tracks.is_planning() or tracks.owns_row(id))
    and (
      tracks.is_planning()
      or row_kind = 'header'
      or coalesce(
           (select r.decision from tracks.ppa_reviews r
             where r.ppa_id = ppas.id and r.stage = 'department'
             order by r.reviewed_at desc, r.id desc
             limit 1), 'pending') <> 'approved'
    )
  );
