-- 15_profile.sql — a PPA's category, and the Project Profile of a Development PPA.
--
-- Runs after 14_ppmp, which wipes the programme, so it sets its own stage: one
-- draft CMO AIP in the CY 2027 period, inserted as the owner.

\set PLAN_STAFF '''22222222-2222-2222-2222-222222222222'''
\set CMO_HEAD   '''33333333-3333-3333-3333-333333333333'''
\set CMO_ENC    '''44444444-4444-4444-4444-444444444444'''
\set CHO_HEAD   '''55555555-5555-5555-5555-555555555555'''

\set F_AIP      '''70000000-0000-0000-0000-000000000501'''
\set F_HEAD     '''80000000-0000-0000-0000-000000000501'''
\set F_MOOE     '''90000000-0000-0000-0000-000000000501'''
\set F_DEV      '''90000000-0000-0000-0000-000000000502'''
\set F_DEV2     '''90000000-0000-0000-0000-000000000503'''

update tracks.aip_periods set status = 'open'
 where id = '60000000-0000-0000-0000-000000000001';

insert into tracks.aips (id, period_id, department_id, kind, status)
values (:F_AIP, '60000000-0000-0000-0000-000000000001',
        'd0000000-0000-0000-0000-000000000001', 'annual', 'draft');

insert into tracks.ppas (id, aip_id, department_id, row_kind, description, sort_order)
values (:F_HEAD, :F_AIP, 'd0000000-0000-0000-0000-000000000001', 'header', 'ROADS', 1);

insert into tracks.ppas (id, aip_id, department_id, description, amount_mooe, amount_co,
                         category, sort_order) values
  (:F_MOOE, :F_AIP, 'd0000000-0000-0000-0000-000000000001',
   'Office supplies', 50000, 0, 'mooe', 2),
  (:F_DEV, :F_AIP, 'd0000000-0000-0000-0000-000000000001',
   'Concreting of Purok 3 farm-to-market road', 0, 5000000, 'development', 3),
  (:F_DEV2, :F_AIP, 'd0000000-0000-0000-0000-000000000001',
   'Construction of a day-care centre', 0, 2000000, 'development', 4);

-- ---------------------------------------------------------------------------
-- F1. The category
-- ---------------------------------------------------------------------------

select tracks_test.throws(
  format('update tracks.ppas set category = ''capital'' where id = %L', :F_MOOE),
  'F1a. A category is one of ps, mooe, development');
select tracks_test.raises(
  format('update tracks.ppas set category = ''development'' where id = %L', :F_HEAD),
  '23514', 'ppas_header_has_no_profile',
  'F1b. A heading carries no category');
select tracks_test.raises(
  format('update tracks.ppas set profile_outcomes = ''x'' where id = %L', :F_HEAD),
  '23514', 'ppas_header_has_no_profile',
  'F1c. ... and no profile');

-- ---------------------------------------------------------------------------
-- F2. What a profile is missing
-- ---------------------------------------------------------------------------

select tracks_test.eq(
  (select profile_gaps from tracks.v_ppa_rows where id = :F_MOOE::uuid), '{}'::text[],
  'F2a. An MOOE PPA needs no profile');
select tracks_test.eq(
  (select array_length(profile_gaps, 1) from tracks.v_ppa_rows where id = :F_DEV::uuid), 8,
  'F2b. A Development PPA with nothing filled in is missing all eight parts');
select tracks_test.eq(
  (select profile_gaps from tracks.v_ppa_rows where id = :F_HEAD::uuid), '{}'::text[],
  'F2c. A heading has nothing missing');

-- ---------------------------------------------------------------------------
-- F3. The head cannot approve an incomplete Development PPA
-- ---------------------------------------------------------------------------

select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.raises(
  format('select tracks.review_ppa(%L, ''approved'')', :F_DEV),
  '23514', 'cannot be approved until its Project Profile is complete',
  'F3a. Approving a Development PPA with no profile is refused');
select tracks_test.raises(
  format('select tracks.review_ppa(%L, ''approved'')', :F_DEV),
  '23514', 'Missing: Alignment to SDG, LGC and Smart City Roadmap; Outcomes',
  'F3b. ... and the refusal names what is missing');
select tracks.review_ppa(:F_MOOE::uuid, 'approved');
select tracks_test.eq(
  (select dept_status from tracks.v_ppa_rows where id = :F_MOOE::uuid), 'approved',
  'F3c. An MOOE PPA is approved with no profile');
select tracks.review_ppa(:F_DEV2::uuid, 'returned', 'Fill in the Project Profile.');
select tracks_test.eq(
  (select dept_status from tracks.v_ppa_rows where id = :F_DEV2::uuid), 'returned',
  'F3d. An incomplete Development PPA can still be returned');
select tracks_test.logout();

-- ---------------------------------------------------------------------------
-- F4. Saving a profile
-- ---------------------------------------------------------------------------

select tracks_test.login(:CMO_ENC::uuid);
select tracks.take_back_ppas(:F_AIP::uuid, :F_DEV::uuid);
select tracks.save_ppa_profile(:F_DEV::uuid,
  '{"alignment":"SDG 9; LGC Sec. 17; Smart City pillar 2","outcomes":"Faster farm-to-market travel",
    "beneficiaries":"412 farming households","objectives":"Concrete 1.2 km",
    "purok":"Purok 3","barangay":"Maygatasan","justification":"Impassable in the rains",
    "readiness":"Detailed engineering complete; ROW secured"}'::jsonb,
  '[{"component":"Road concreting","year1":"4000000","year2":"1000000","year3":"0"},
    {"component":"Drainage","year1":"1000000","year2":"","year3":"500000"}]'::jsonb);
select tracks_test.logout();

select tracks_test.eq(
  (select profile_gaps from tracks.v_ppa_rows where id = :F_DEV::uuid), '{}'::text[],
  'F4a. A filled profile is missing nothing');
select tracks_test.eq(
  (select string_agg(component || '=' || amount_total, ',' order by sort_order)
     from tracks.ppa_profile_components where ppa_id = :F_DEV::uuid),
  'Road concreting=5000000.00,Drainage=1500000.00',
  'F4b. Components are kept in order, with their three-year totals');
select tracks_test.eq(
  (select count(*)::int from tracks.ppa_revisions
    where ppa_id = :F_DEV::uuid and changed_fields = array['profile_components']), 2,
  'F4c. Each component added is on the row''s trail');
select tracks_test.ok(
  (select bool_or('profile_barangay' = any (changed_fields)) from tracks.ppa_revisions
    where ppa_id = :F_DEV::uuid),
  'F4d. The profile''s text is on the trail, through the row''s own trigger');

-- Re-saving the same components by id writes no new component entry.
create temp table f_components as
  select jsonb_agg(jsonb_build_object('id', id, 'component', component,
                   'year1', amount_year1, 'year2', amount_year2, 'year3', amount_year3)
                   order by sort_order) as list
  from tracks.ppa_profile_components where ppa_id = '90000000-0000-0000-0000-000000000502';
grant select on f_components to authenticated;

select tracks_test.login(:CMO_ENC::uuid);
select tracks.save_ppa_profile(:F_DEV::uuid,
  (select to_jsonb(x) - 'category' from (select profile_alignment as alignment,
     profile_outcomes as outcomes, profile_beneficiaries as beneficiaries,
     profile_objectives as objectives, profile_purok as purok, profile_barangay as barangay,
     profile_justification as justification, profile_readiness as readiness
     from tracks.ppas where id = :F_DEV::uuid) x),
  (select list from f_components));
select tracks_test.logout();
select tracks_test.eq(
  (select count(*)::int from tracks.ppa_revisions
    where ppa_id = :F_DEV::uuid and changed_fields = array['profile_components']), 2,
  'F4e. Saving an unchanged profile writes nothing to the trail');

-- Dropping the second component deletes it, on the record.
select tracks_test.login(:CMO_ENC::uuid);
select tracks.save_ppa_profile(:F_DEV::uuid,
  (select jsonb_build_object('alignment', profile_alignment, 'outcomes', profile_outcomes,
     'beneficiaries', profile_beneficiaries, 'objectives', profile_objectives,
     'purok', profile_purok, 'barangay', profile_barangay,
     'justification', profile_justification, 'readiness', profile_readiness)
     from tracks.ppas where id = :F_DEV::uuid),
  (select jsonb_build_array(list -> 0) from f_components));
select tracks_test.logout();
select tracks_test.eq(
  (select count(*)::int from tracks.ppa_profile_components where ppa_id = :F_DEV::uuid), 1,
  'F4f. A component left out of the save is removed');
select tracks_test.ok(
  (select count(*) = 1 from tracks.ppa_revisions
    where ppa_id = :F_DEV::uuid and changed_fields = array['profile_components']
      and new_values is null),
  'F4g. ... and its removal is on the trail');

select tracks_test.login(:CMO_ENC::uuid);
select tracks_test.raises(
  format('select tracks.save_ppa_profile(%L, ''{}''::jsonb, ''[]''::jsonb)', :F_MOOE),
  '22023', 'Only a Development PPA carries a Project Profile',
  'F4h. An MOOE PPA has no profile to save');
select tracks_test.logout();

select tracks_test.login(:CHO_HEAD::uuid);
select tracks_test.raises(
  format('select tracks.save_ppa_profile(%L, ''{"outcomes":"x"}''::jsonb, ''[]''::jsonb)', :F_DEV2),
  'P0002', 'not found',
  'F4i. Another office cannot write this office''s profile: in a draft it cannot even find the row (0035)');
select tracks_test.throws(
  format($$insert into tracks.ppa_profile_components (ppa_id, component, amount_year1)
           values (%L, 'Walls', 1)$$, :F_DEV2),
  'F4j. ... nor add a component to it directly');
select tracks_test.logout();

-- ---------------------------------------------------------------------------
-- F5. Approval, and the freeze it brings
-- ---------------------------------------------------------------------------

select tracks_test.login(:CMO_ENC::uuid);
select tracks.submit_ppas_to_head(:F_AIP::uuid);
select tracks_test.logout();

select tracks_test.login(:CMO_HEAD::uuid);
select tracks.review_ppa(:F_DEV::uuid, 'approved', 'Profile checked.');
select tracks_test.eq(
  (select dept_status from tracks.v_ppa_rows where id = :F_DEV::uuid), 'approved',
  'F5a. A complete Development PPA is approved');
select tracks_test.logout();

select tracks_test.login(:CMO_ENC::uuid);
select tracks_test.raises(
  format('select tracks.save_ppa_profile(%L, ''{"outcomes":"changed"}''::jsonb, ''[]''::jsonb)', :F_DEV),
  '42501', 'locked',
  'F5b. An approved row''s profile is frozen with it');
select tracks_test.throws(
  format($$insert into tracks.ppa_profile_components (ppa_id, component, amount_year1)
           values (%L, 'Lights', 1)$$, :F_DEV),
  'F5c. ... and so is its component table');
select tracks_test.logout();

-- ---------------------------------------------------------------------------
-- F6. Submitting refuses an incomplete Development PPA, whoever emptied it
-- ---------------------------------------------------------------------------

-- Complete and approve the second one, so every row stands approved.
select tracks_test.login(:CMO_ENC::uuid);
select tracks.take_back_ppas(:F_AIP::uuid, :F_DEV2::uuid);
select tracks.save_ppa_profile(:F_DEV2::uuid,
  '{"alignment":"SDG 4","outcomes":"Children in day care","beneficiaries":"80 children",
    "objectives":"One centre","barangay":"Poblacion","justification":"None within 3 km",
    "readiness":"Lot donated"}'::jsonb,
  '[{"component":"Building","year1":"2000000","year2":"0","year3":"0"}]'::jsonb);
select tracks.submit_ppas_to_head(:F_AIP::uuid);
select tracks_test.logout();
select tracks_test.login(:CMO_HEAD::uuid);
select tracks.review_ppa(:F_DEV2::uuid, 'approved');
select tracks_test.logout();

-- The profile is emptied after the head signed it. City Planning can do that
-- once it can read the row, which in a draft it cannot (0035); emptied here as
-- the owner, because the guard under test is on the AIP, not on who emptied it.
update tracks.ppas set profile_readiness = null where id = :F_DEV2::uuid;

select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.raises(
  format('select tracks.submit_aip(%L)', :F_AIP),
  '23514', '1 incomplete (item no. 3)',
  'F6a. Submitting is refused while a Development PPA''s profile is incomplete, by item no.');
select tracks_test.logout();

update tracks.ppas set profile_readiness = 'Lot donated' where id = :F_DEV2::uuid;
select tracks_test.login(:CMO_HEAD::uuid);
select tracks.submit_aip(:F_AIP::uuid);
select tracks_test.logout();
select tracks_test.eq(
  (select status from tracks.aips where id = :F_AIP::uuid), 'submitted',
  'F6b. ... and goes through once every profile is complete');

-- ---------------------------------------------------------------------------
-- F7. insert_ppa_row takes the category
-- ---------------------------------------------------------------------------

update tracks.aips set status = 'draft' where id = :F_AIP::uuid;
select tracks_test.login(:CMO_ENC::uuid);
select tracks.insert_ppa_row(:F_AIP::uuid, 99, 'ppa', 'Uniforms',
  p_amount_mooe => 1000, p_category => 'ps');
select tracks.insert_ppa_row(:F_AIP::uuid, 100, 'header', 'A caption',
  p_category => 'development');
select tracks_test.logout();
select tracks_test.eq(
  (select category from tracks.ppas where aip_id = :F_AIP::uuid and description = 'Uniforms'),
  'ps', 'F7a. A new row keeps the category it was added with');
select tracks_test.eq(
  (select category from tracks.ppas where aip_id = :F_AIP::uuid and description = 'A caption'),
  null, 'F7b. A heading added with a category is stored without one');

-- ---------------------------------------------------------------------------
-- F8. Deleting the PPA takes its components with it
-- ---------------------------------------------------------------------------

create temp table f_before as
  select count(*) as n from tracks.ppa_revisions
   where ppa_id = '90000000-0000-0000-0000-000000000503'
     and changed_fields = array['profile_components'];
delete from tracks.ppas where id = :F_DEV2::uuid;
select tracks_test.eq(
  (select count(*)::int from tracks.ppa_profile_components where ppa_id = :F_DEV2::uuid), 0,
  'F8a. A deleted PPA''s components go with it');
select tracks_test.eq(
  (select count(*) from tracks.ppa_revisions
    where ppa_id = :F_DEV2::uuid and changed_fields = array['profile_components']),
  (select n from f_before),
  'F8b. ... without a component entry per cascade: the row''s delete is the record');
