-- 14_ppmp.sql — the Project Procurement Management Plan.
--
-- Fixtures are declared once, at the top, and each later section extends
-- them. The final test wipes the programme data and must stay last.

\set BAC_AUTH '''bbbbbbbb-0000-0000-0000-000000000001'''
\set BAC_PROFILE '''a0000000-0000-0000-0000-0000000000b1'''

insert into auth.users (id, email, raw_user_meta_data) values
  (:BAC_AUTH, 'bac@bayugan.gov.ph', '{"full_name":"Bella BAC"}');
insert into tracks.profiles (id, auth_user_id, email, full_name, global_role) values
  (:BAC_PROFILE, :BAC_AUTH, 'bac@bayugan.gov.ph', 'Bella BAC', 'user');
insert into tracks.user_roles (profile_id, role, department_id)
values (:BAC_PROFILE, 'bac_secretariat', null);

-- ---------------------------------------------------------------------------
-- P1. The BAC Secretariat role
select tracks_test.ok(
  (select count(*) = 1 from tracks.user_roles
    where profile_id = 'a0000000-0000-0000-0000-0000000000b1' and role = 'bac_secretariat'),
  'P1a. A city-wide bac_secretariat role can be granted');
select tracks_test.throws(
  $$insert into tracks.user_roles (profile_id, role, department_id)
    values ('a0000000-0000-0000-0000-000000000002', 'bac_secretariat',
            'd0000000-0000-0000-0000-000000000001')$$,
  'P1b. bac_secretariat cannot carry an office');
select tracks_test.throws(
  $$insert into tracks.user_roles (profile_id, role, department_id)
    values ('a0000000-0000-0000-0000-0000000000b1', 'dept_encoder',
            'd0000000-0000-0000-0000-000000000001')$$,
  'P1c. The mixed-capacity rule refuses an office beside bac_secretariat');

-- ---------------------------------------------------------------------------
-- P2 fixtures. Inserted while logged out, so no policy is in the way.
--   period 2036 (approved); CMO plan with a heading, PPA A (limit 150000) and
--   PPA B; CHO plan with PPA C.

\set P36    '''60000000-0000-0000-0000-000000000036'''
\set AIP_CMO '''70000000-0000-0000-0000-000000000361'''
\set AIP_CHO '''70000000-0000-0000-0000-000000000362'''
\set PL_CMO '''c0000000-0000-0000-0000-000000000361'''
\set PL_CHO '''c0000000-0000-0000-0000-000000000362'''
\set H1     '''80000000-0000-0000-0000-0000000036f1'''
\set PPA_A  '''80000000-0000-0000-0000-0000000036a1'''
\set PPA_B  '''80000000-0000-0000-0000-0000000036b1'''
\set PPA_C  '''80000000-0000-0000-0000-0000000036c1'''
\set LINE_1 '''e0000000-0000-0000-0000-000000000361'''
\set LINE_D '''e0000000-0000-0000-0000-000000000362'''
\set CMO_ENC_AUTH '''44444444-4444-4444-4444-444444444444'''

insert into tracks.aip_periods (id, year, title, status)
values (:P36, 2036, 'CY 2036 Annual Investment Program', 'approved');
insert into tracks.aips (id, period_id, department_id, kind, status) values
  (:AIP_CMO, :P36, 'd0000000-0000-0000-0000-000000000001', 'annual', 'accepted'),
  (:AIP_CHO, :P36, 'd0000000-0000-0000-0000-000000000003', 'annual', 'accepted');
insert into tracks.ppmps (id, aip_id) values (:PL_CMO, :AIP_CMO), (:PL_CHO, :AIP_CHO);

insert into tracks.ppas (id, aip_id, department_id, row_kind, description, sort_order,
                         amount_ps, amount_mooe, amount_fe, amount_co) values
  (:H1,    :AIP_CMO, 'd0000000-0000-0000-0000-000000000001', 'header', 'Support to Tech4ed', 1, 0, 0, 0, 0),
  (:PPA_A, :AIP_CMO, 'd0000000-0000-0000-0000-000000000001', 'ppa', 'PPA A', 2, 900000, 100000, 20000, 50000),
  (:PPA_B, :AIP_CMO, 'd0000000-0000-0000-0000-000000000001', 'ppa', 'PPA B', 3, 0, 30000, 0, 0),
  (:PPA_C, :AIP_CHO, 'd0000000-0000-0000-0000-000000000003', 'ppa', 'PPA C', 1, 0, 80000, 0, 0);
insert into tracks.ppa_reviews (ppa_id, stage, decision)
select id, 'planning', 'approved' from tracks.ppas where aip_id in (:AIP_CMO, :AIP_CHO) and row_kind = 'ppa';

insert into tracks.ppmp_items (id, ppmp_id, aip_id, ppa_id, department_id, description,
                               procurement_type, quantity, unit, unit_cost, sort_order)
values (:LINE_1, :PL_CMO, :AIP_CMO, :PPA_A, 'd0000000-0000-0000-0000-000000000001',
        'Laptop computers', 'goods', 2, 'unit', 25000, 1),
       (:LINE_D, :PL_CMO, :AIP_CMO, :PPA_A, 'd0000000-0000-0000-0000-000000000001',
        'Bulk cable', 'goods', 3.333, 'meter', 33.33, 2);

-- ---------------------------------------------------------------------------
-- P2. Line constraints
select tracks_test.throws(
  $$insert into tracks.ppmp_items (ppmp_id, aip_id, ppa_id, department_id, description,
      procurement_type, quantity, unit, sort_order)
    values ('c0000000-0000-0000-0000-000000000361', '70000000-0000-0000-0000-000000000361',
            '80000000-0000-0000-0000-0000000036c1', 'd0000000-0000-0000-0000-000000000001',
            'x', 'goods', 1, 'pc', 9)$$,
  'P2a. A line cannot point at a PPA in another document');
select tracks_test.throws(
  $$insert into tracks.ppmp_items (ppmp_id, aip_id, ppa_id, department_id, description,
      procurement_type, quantity, unit, sort_order)
    values ('c0000000-0000-0000-0000-000000000361', '70000000-0000-0000-0000-000000000361',
            '80000000-0000-0000-0000-0000000036f1', 'd0000000-0000-0000-0000-000000000001',
            'x', 'goods', 1, 'pc', 9)$$,
  'P2b. A line cannot point at a heading');
select tracks_test.throws(
  $$insert into tracks.ppmp_items (ppmp_id, aip_id, ppa_id, department_id, description,
      procurement_type, quantity, unit, sort_order, by_administration, mode_id)
    values ('c0000000-0000-0000-0000-000000000361', '70000000-0000-0000-0000-000000000361',
            '80000000-0000-0000-0000-0000000036a1', 'd0000000-0000-0000-0000-000000000001',
            'x', 'goods', 1, 'pc', 9, true,
            (select id from tracks.procurement_modes order by sort_order limit 1))$$,
  'P2c. By administration carries no procurement mode');
select tracks_test.throws(
  $$insert into tracks.ppmp_items (ppmp_id, aip_id, ppa_id, department_id, description,
      procurement_type, quantity, unit, sort_order, procurement_start)
    values ('c0000000-0000-0000-0000-000000000361', '70000000-0000-0000-0000-000000000361',
            '80000000-0000-0000-0000-0000000036a1', 'd0000000-0000-0000-0000-000000000001',
            'x', 'goods', 1, 'pc', 9, '2036-03-15')$$,
  'P2d. A procurement date must be the first of a month');
select tracks_test.throws(
  $$insert into tracks.ppmp_items (ppmp_id, aip_id, ppa_id, department_id, description,
      procurement_type, quantity, unit, sort_order, procurement_start, procurement_end)
    values ('c0000000-0000-0000-0000-000000000361', '70000000-0000-0000-0000-000000000361',
            '80000000-0000-0000-0000-0000000036a1', 'd0000000-0000-0000-0000-000000000001',
            'x', 'goods', 1, 'pc', 9, '2036-05-01', '2036-04-01')$$,
  'P2e. Procurement cannot start after it ends');
select tracks_test.throws(
  $$insert into tracks.ppmp_items (ppmp_id, aip_id, ppa_id, department_id, description,
      procurement_type, quantity, unit, sort_order)
    values ('c0000000-0000-0000-0000-000000000361', '70000000-0000-0000-0000-000000000361',
            '80000000-0000-0000-0000-0000000036a1', 'd0000000-0000-0000-0000-000000000001',
            'x', 'goods', 0, 'pc', 9)$$,
  'P2f. A quantity of zero is refused');
select tracks_test.eq(
  (select amount from tracks.ppmp_items where id = :LINE_D),
  111.09::numeric, 'P2g. 3.333 at 33.33 stores 111.09 in column 10');
select tracks_test.throws(
  $$delete from tracks.ppas where id = '80000000-0000-0000-0000-0000000036a1'$$,
  'P2h. A PPA with a line under it cannot be deleted');
select tracks_test.throws(
  $$update tracks.ppmp_items set ppa_id = '80000000-0000-0000-0000-0000000036b1'
     where id = 'e0000000-0000-0000-0000-000000000361'$$,
  'P2i. A line cannot be moved to another PPA');

update tracks.ppmps set version_no = 3 where id = :PL_CMO;
update tracks.ppmp_items set remarks = 'checked' where id = :LINE_1;
select tracks_test.eq(
  (select changed_in_version from tracks.ppmp_items where id = :LINE_1), 3,
  'P2j. An edit stamps the plan''s version on the line');
update tracks.ppmps set version_no = 4 where id = :PL_CMO;
update tracks.ppmp_items set sort_order = 7 where id = :LINE_1;
select tracks_test.eq(
  (select changed_in_version from tracks.ppmp_items where id = :LINE_1), 3,
  'P2j. ... but moving a line does not');

select set_config('request.jwt.claims',
  json_build_object('sub', :CMO_ENC_AUTH::text, 'role', 'authenticated')::text, false);
update tracks.ppmp_items set remarks = 'checked again' where id = :LINE_1;
update tracks.ppmp_items set sort_order = 8 where id = :LINE_1;
select set_config('request.jwt.claims', '', false);
select tracks_test.eq(
  (select changed_role from tracks.ppmp_item_revisions
    where item_id = :LINE_1 and new_values ? 'remarks' and new_values ->> 'remarks' = 'checked again'),
  'dept_encoder', 'P2k. A revision records the capacity the change was made in');
select tracks_test.ok(
  (select count(*) = 1 from tracks.ppmp_item_revisions
    where item_id = :LINE_1 and changed_fields = array['sort_order'] and new_values ->> 'sort_order' = '8'),
  'P2k. ... and a sort_order-only move is still recorded');

-- Reference data and the trail must survive the wipe; rows around the lines
-- must exist for the wipe to have anything to refuse.
insert into tracks.ppmp_item_reviews (item_id, stage, decision, remarks)
values (:LINE_1, 'bac', 'returned', 'Specify the brand-neutral model');
insert into tracks.ppmp_versions (ppmp_id, version_no, stage, issued_at, snapshot)
values (:PL_CMO, 1, 'indicative', now(), '{}');
insert into tracks.budget_enactments (period_id, ordinance_no, enacted_on)
values (:P36, 'AO-2036-1', '2036-01-05');
insert into tracks.ppa_budget_adjustments (enactment_id, ppa_id, enacted_limit, reason)
select id, :PPA_A, 120000, 'Enacted lower' from tracks.budget_enactments where period_id = :P36;

create temporary table ppmp_wipe_baseline as
select (select count(*) from tracks.procurement_modes)    as modes,
       (select count(*) from tracks.ppmp_item_revisions) as revisions;
grant select on ppmp_wipe_baseline to authenticated;

-- ---------------------------------------------------------------------------
-- P2l. MUST STAY LAST: wipes the programme.
select tracks_test.login('99999999-0000-0000-0000-000000000009'::uuid);
select tracks.delete_programme_data('DELETE');
select tracks_test.logout();
select tracks_test.ok(
  (select count(*) = 0 from tracks.ppmp_items)
  and (select count(*) = 0 from tracks.ppmps)
  and (select count(*) = 0 from tracks.ppmp_item_reviews)
  and (select count(*) = 0 from tracks.ppmp_versions)
  and (select count(*) = 0 from tracks.ppa_budget_adjustments)
  and (select count(*) = 0 from tracks.budget_enactments),
  'P2l. The wipe succeeds with plans in place and empties them');
select tracks_test.ok(
  (select modes from ppmp_wipe_baseline) > 0
  and (select count(*) from tracks.procurement_modes) = (select modes from ppmp_wipe_baseline)
  and (select count(*) from tracks.ppmp_item_revisions) >= (select revisions from ppmp_wipe_baseline),
  'P2l. ... and keeps the procurement modes and every revision');
