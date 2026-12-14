-- 16_policy_cost.sql: 0034's rule holds for every table, including the next one added.
-- A bare helper in a read policy is called once per row; a wrapped one, once per query.

select tracks_test.logout();
select tracks_test.eq(
  (select string_agg(tablename || '.' || policyname, ', ' order by tablename, policyname)
     from pg_policies
    where schemaname = 'tracks' and cmd in ('SELECT', 'ALL')
      and qual ~ '(?<!SELECT )(tracks\.(is_provisioned|is_planning|is_planning_admin|demo_mode_enabled|current_profile_id|current_department_id|has_role|hidden_draft_aip_ids)|auth\.uid)\('),
  null::text,
  'G1. No read policy calls an access helper once per row');
