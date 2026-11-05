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
-- P2 fixtures. Inserted while logged out, so no policy is in the way, except
-- the plans: nobody inserts a plan, so they are opened the only way they can be.
--   period 2036 (approved); CMO plan with a heading, PPA A (limit 150000) and
--   PPA B; CHO plan with PPA C.

\set P36    '''60000000-0000-0000-0000-000000000036'''
\set AIP_CMO '''70000000-0000-0000-0000-000000000361'''
\set AIP_CHO '''70000000-0000-0000-0000-000000000362'''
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

insert into tracks.ppas (id, aip_id, department_id, row_kind, description, sort_order,
                         amount_ps, amount_mooe, amount_fe, amount_co) values
  (:H1,    :AIP_CMO, 'd0000000-0000-0000-0000-000000000001', 'header', 'Support to Tech4ed', 1, 0, 0, 0, 0),
  (:PPA_A, :AIP_CMO, 'd0000000-0000-0000-0000-000000000001', 'ppa', 'PPA A', 2, 900000, 100000, 20000, 50000),
  (:PPA_B, :AIP_CMO, 'd0000000-0000-0000-0000-000000000001', 'ppa', 'PPA B', 3, 0, 30000, 0, 0),
  (:PPA_C, :AIP_CHO, 'd0000000-0000-0000-0000-000000000003', 'ppa', 'PPA C', 1, 0, 80000, 0, 0);
insert into tracks.ppa_reviews (ppa_id, stage, decision)
select id, 'planning', 'approved' from tracks.ppas where aip_id in (:AIP_CMO, :AIP_CHO) and row_kind = 'ppa';

select tracks_test.login('11111111-1111-1111-1111-111111111111'::uuid);
select tracks.open_ppmp(:AIP_CMO::uuid);
select tracks.open_ppmp(:AIP_CHO::uuid);
select tracks_test.logout();
select quote_literal(id) as "PL_CMO" from tracks.ppmps where aip_id = :AIP_CMO \gset
select quote_literal(id) as "PL_CHO" from tracks.ppmps where aip_id = :AIP_CHO \gset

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
    values ((select id from tracks.ppmps where aip_id = '70000000-0000-0000-0000-000000000361'), '70000000-0000-0000-0000-000000000361',
            '80000000-0000-0000-0000-0000000036c1', 'd0000000-0000-0000-0000-000000000001',
            'x', 'goods', 1, 'pc', 9)$$,
  'P2a. A line cannot point at a PPA in another document');
select tracks_test.throws(
  $$insert into tracks.ppmp_items (ppmp_id, aip_id, ppa_id, department_id, description,
      procurement_type, quantity, unit, sort_order)
    values ((select id from tracks.ppmps where aip_id = '70000000-0000-0000-0000-000000000361'), '70000000-0000-0000-0000-000000000361',
            '80000000-0000-0000-0000-0000000036f1', 'd0000000-0000-0000-0000-000000000001',
            'x', 'goods', 1, 'pc', 9)$$,
  'P2b. A line cannot point at a heading');
select tracks_test.throws(
  $$insert into tracks.ppmp_items (ppmp_id, aip_id, ppa_id, department_id, description,
      procurement_type, quantity, unit, sort_order, by_administration, mode_id)
    values ((select id from tracks.ppmps where aip_id = '70000000-0000-0000-0000-000000000361'), '70000000-0000-0000-0000-000000000361',
            '80000000-0000-0000-0000-0000000036a1', 'd0000000-0000-0000-0000-000000000001',
            'x', 'goods', 1, 'pc', 9, true,
            (select id from tracks.procurement_modes order by sort_order limit 1))$$,
  'P2c. By administration carries no procurement mode');
select tracks_test.throws(
  $$insert into tracks.ppmp_items (ppmp_id, aip_id, ppa_id, department_id, description,
      procurement_type, quantity, unit, sort_order, procurement_start)
    values ((select id from tracks.ppmps where aip_id = '70000000-0000-0000-0000-000000000361'), '70000000-0000-0000-0000-000000000361',
            '80000000-0000-0000-0000-0000000036a1', 'd0000000-0000-0000-0000-000000000001',
            'x', 'goods', 1, 'pc', 9, '2036-03-15')$$,
  'P2d. A procurement date must be the first of a month');
select tracks_test.throws(
  $$insert into tracks.ppmp_items (ppmp_id, aip_id, ppa_id, department_id, description,
      procurement_type, quantity, unit, sort_order, procurement_start, procurement_end)
    values ((select id from tracks.ppmps where aip_id = '70000000-0000-0000-0000-000000000361'), '70000000-0000-0000-0000-000000000361',
            '80000000-0000-0000-0000-0000000036a1', 'd0000000-0000-0000-0000-000000000001',
            'x', 'goods', 1, 'pc', 9, '2036-05-01', '2036-04-01')$$,
  'P2e. Procurement cannot start after it ends');
select tracks_test.throws(
  $$insert into tracks.ppmp_items (ppmp_id, aip_id, ppa_id, department_id, description,
      procurement_type, quantity, unit, sort_order)
    values ((select id from tracks.ppmps where aip_id = '70000000-0000-0000-0000-000000000361'), '70000000-0000-0000-0000-000000000361',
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

-- ---------------------------------------------------------------------------
-- P3 fixtures.
--   period 2037 (approved): CMO and CHO annual accepted, CAgrO annual still a
--     draft, plus a CMO supplemental and a CMO fund document, both accepted.
--   period 2038 (consolidating): CMO annual accepted.
--   period 2039 (approved): CMO annual accepted, CHO annual still a draft.

\set PLAN_ADMIN '''11111111-1111-1111-1111-111111111111'''
\set PLAN_STAFF '''22222222-2222-2222-2222-222222222222'''
\set CMO_HEAD   '''33333333-3333-3333-3333-333333333333'''
\set CHO_HEAD   '''55555555-5555-5555-5555-555555555555'''
\set BUDGET     '''66666666-6666-6666-6666-666666666666'''
\set BAC        '''bbbbbbbb-0000-0000-0000-000000000001'''
\set TWO_OFFICE '''aaaaaaaa-0000-0000-0000-000000000001'''
\set ENC_2      '''bbbbbbbb-0000-0000-0000-000000000002'''
\set VIEWER     '''bbbbbbbb-0000-0000-0000-000000000003'''
\set ENC_1_PROFILE '''a0000000-0000-0000-0000-000000000004'''
\set ENC_2_PROFILE '''a0000000-0000-0000-0000-0000000000b2'''
\set CMO        '''d0000000-0000-0000-0000-000000000001'''
\set CHO        '''d0000000-0000-0000-0000-000000000003'''
\set CAGRO      '''d0000000-0000-0000-0000-000000000004'''
\set P37        '''60000000-0000-0000-0000-000000000037'''
\set P38        '''60000000-0000-0000-0000-000000000038'''
\set P39        '''60000000-0000-0000-0000-000000000039'''
\set AIP37_CMO  '''70000000-0000-0000-0000-000000000371'''
\set AIP37_CHO  '''70000000-0000-0000-0000-000000000372'''
\set AIP37_CAG  '''70000000-0000-0000-0000-000000000373'''
\set AIP37_SUP  '''70000000-0000-0000-0000-000000000374'''
\set AIP37_FUND '''70000000-0000-0000-0000-000000000375'''
\set AIP38_CMO  '''70000000-0000-0000-0000-000000000381'''
\set AIP39_CMO  '''70000000-0000-0000-0000-000000000391'''
\set AIP39_CHO  '''70000000-0000-0000-0000-000000000392'''
\set L_ENC1     '''e0000000-0000-0000-0000-0000000003a1'''
\set L_G        '''e0000000-0000-0000-0000-0000000003a2'''
\set L_TWO      '''e0000000-0000-0000-0000-0000000003a3'''
\set L_RET      '''e0000000-0000-0000-0000-0000000003a4'''
\set L_KEEP     '''e0000000-0000-0000-0000-0000000003a5'''

insert into auth.users (id, email, raw_user_meta_data) values
  (:ENC_2,  'ppmpenc2@bayugan.gov.ph', '{"full_name":"CMO Encoder Two"}'),
  (:VIEWER, 'ppmpviewer@bayugan.gov.ph',  '{"full_name":"Vera Viewer"}');
insert into tracks.profiles (id, auth_user_id, email, full_name, global_role) values
  (:ENC_2_PROFILE, :ENC_2, 'ppmpenc2@bayugan.gov.ph', 'CMO Encoder Two', 'user'),
  ('a0000000-0000-0000-0000-0000000000b3', :VIEWER, 'ppmpviewer@bayugan.gov.ph', 'Vera Viewer', 'user');
insert into tracks.user_roles (profile_id, role, department_id) values
  (:ENC_2_PROFILE, 'dept_encoder', :CMO),
  ('a0000000-0000-0000-0000-0000000000b3', 'viewer', null);

insert into tracks.aip_periods (id, year, title, status) values
  (:P37, 2037, 'CY 2037 Annual Investment Program', 'approved'),
  (:P38, 2038, 'CY 2038 Annual Investment Program', 'consolidating'),
  (:P39, 2039, 'CY 2039 Annual Investment Program', 'approved');
insert into tracks.aips (id, period_id, department_id, kind, status) values
  (:AIP37_CMO, :P37, :CMO,   'annual', 'accepted'),
  (:AIP37_CHO, :P37, :CHO,   'annual', 'accepted'),
  (:AIP37_CAG, :P37, :CAGRO, 'annual', 'draft'),
  (:AIP38_CMO, :P38, :CMO,   'annual', 'accepted'),
  (:AIP39_CMO, :P39, :CMO,   'annual', 'accepted'),
  (:AIP39_CHO, :P39, :CHO,   'annual', 'draft');
insert into tracks.aips (id, period_id, department_id, kind, supplemental_no, status)
values (:AIP37_SUP, :P37, :CMO, 'supplemental', 1, 'accepted');
insert into tracks.aips (id, period_id, department_id, kind, fund_id, status)
select :AIP37_FUND, :P37, :CMO, 'annual', id, 'accepted'
  from tracks.statutory_funds order by code limit 1;

update tracks.ppas set funding_source = 'General Fund' where id = :PPA_C;

-- RLS answers an UPDATE or DELETE it refuses with zero rows, but a refused
-- INSERT and a revoked privilege both raise 42501. `throws` accepts any error
-- at all, including a typo or a function that does not exist, so everything
-- that claims a wall was hit asserts the wall's own error code.
create or replace function tracks_test.refused(p_sql text, p_description text)
returns void language plpgsql as $$
begin
  begin
    execute p_sql;
    insert into tracks_test.results (description, passed, detail)
    values (p_description, false, 'expected a refusal, none raised');
  exception
    when insufficient_privilege then
      insert into tracks_test.results (description, passed) values (p_description, true);
    when others then
      insert into tracks_test.results (description, passed, detail)
      values (p_description, false, format('expected 42501, got %s: %s', sqlstate, sqlerrm));
  end;
end $$;
grant execute on function tracks_test.refused(text, text) to authenticated;

-- A line written straight at the table, as the RLS-bound client would. No plan
-- found raises, so a refusal below cannot be an insert that matched nothing.
create or replace function tracks_test.add_line(p_id uuid, p_ppa uuid, p_author uuid default null)
returns void language plpgsql as $$
declare v_count int;
begin
  insert into tracks.ppmp_items (id, ppmp_id, aip_id, ppa_id, department_id, description,
                                 procurement_type, quantity, unit, unit_cost, sort_order, created_by)
  select p_id, m.id, p.aip_id, p.id, p.department_id, 'Test line', 'goods', 1, 'unit', 100, 50,
         coalesce(p_author, tracks.current_profile_id())
    from tracks.ppas p join tracks.ppmps m on m.aip_id = p.aip_id
   where p.id = p_ppa;
  get diagnostics v_count = row_count;
  if v_count = 0 then
    raise exception 'No plan found for PPA %.', p_ppa using errcode = 'P0002';
  end if;
end $$;
grant execute on function tracks_test.add_line(uuid, uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- P3. Opening encoding

select tracks_test.login(:PLAN_STAFF::uuid);
select tracks_test.refused(
  $$select tracks.open_ppmp('70000000-0000-0000-0000-000000000391')$$,
  'P3a. A City Planning Sector Officer cannot open a plan');
select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks_test.eq((tracks.open_ppmp(:AIP39_CMO::uuid)).aip_id, :AIP39_CMO::uuid,
  'P3a. ... and the planning administrator can');

select tracks_test.refused(
  $$select tracks.open_ppmp('70000000-0000-0000-0000-000000000392')$$,
  'P3b. A draft AIP cannot be opened, even with the period approved');

select tracks_test.refused(
  $$select tracks.open_ppmp('70000000-0000-0000-0000-000000000381')$$,
  'P3c. An accepted AIP in a consolidating period cannot be opened');
select tracks.set_period_status(:P38::uuid, 'closed');
select tracks_test.eq((tracks.open_ppmp(:AIP38_CMO::uuid)).aip_id, :AIP38_CMO::uuid,
  'P3c. ... and one in a closed period can');

select tracks_test.eq(
  (tracks.open_ppmp(:AIP39_CMO::uuid)).id,
  (select id from tracks.ppmps where aip_id = :AIP39_CMO),
  'P3e. A second open returns the same plan');
select tracks_test.logout();
select tracks_test.eq(
  (select count(*) from tracks.audit_logs
    where action = 'PPMP_OPENED'
      and entity_id = (select id from tracks.ppmps where aip_id = :AIP39_CMO)),
  1::bigint, 'P3e. ... and writes no second audit entry');
select tracks_test.ok(
  (select opened_by = 'a0000000-0000-0000-0000-000000000001'
     from tracks.ppmps where aip_id = :AIP39_CMO),
  'P3e. The plan records who opened it');

select tracks_test.login(:PLAN_STAFF::uuid);
select tracks_test.refused(
  $$select tracks.open_ppmps_for_period('60000000-0000-0000-0000-000000000037')$$,
  'P3f. A City Planning Sector Officer cannot open a period');
select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks.set_period_status(:P38::uuid, 'consolidating');
select tracks_test.refused(
  $$select tracks.open_ppmps_for_period('60000000-0000-0000-0000-000000000038')$$,
  'P3f. A period not yet approved is refused');
select tracks_test.eq(tracks.open_ppmps_for_period(:P37::uuid), 2,
  'P3f. The CMO and CHO annual plans open, and the draft does not');
select tracks_test.ok(
  not exists (select 1 from tracks.ppmps where aip_id in (:AIP37_CAG, :AIP37_SUP, :AIP37_FUND)),
  'P3f. ... and neither the supplemental nor the fund document is swept in');
select tracks_test.eq(tracks.open_ppmps_for_period(:P37::uuid), 0,
  'P3f. Run again, it opens nothing new');
select tracks_test.eq(tracks.open_ppmps_for_period(:P37::uuid, 'supplemental'), 1,
  'P3f. Supplementals open as their own document');
select tracks_test.eq(
  tracks.open_ppmps_for_period(:P37::uuid, 'annual',
    (select fund_id from tracks.aips where id = :AIP37_FUND)),
  1, 'P3f. A fund document opens by its fund');
select tracks_test.logout();
select tracks_test.eq(
  (select count(*) from tracks.audit_logs a join tracks.ppmps m on m.id = a.entity_id
    where a.action = 'PPMP_OPENED' and m.aip_id = :AIP37_CMO),
  1::bigint, 'P3f. Each newly opened plan is audited once');

-- ---------------------------------------------------------------------------
-- Who may write a line

select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks.set_period_status(:P36::uuid, 'consolidating');
select tracks_test.login(:CMO_ENC_AUTH::uuid);
select tracks_test.add_line(:L_G::uuid, :PPA_A::uuid);
select tracks_test.eq(
  tracks_test.affected($$update tracks.ppmp_items set remarks = 'still open'
     where id = 'e0000000-0000-0000-0000-0000000003a2'$$), 1,
  'P3g. A plan stays open and editable after the period moves back to consolidating');
select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks.set_period_status(:P36::uuid, 'approved');

select tracks_test.login(:CMO_ENC_AUTH::uuid);
select tracks_test.add_line(:L_ENC1::uuid, :PPA_A::uuid);
select tracks_test.ok(
  (select created_by = 'a0000000-0000-0000-0000-000000000004' and changed_in_version = 4
     from tracks.ppmp_items where id = :L_ENC1),
  'P3h. A CMO encoder adds a line under an approved PPA, stamped with the plan''s version');
select tracks_test.refused(
  $$select tracks_test.add_line('e0000000-0000-0000-0000-0000000003af',
      '80000000-0000-0000-0000-0000000036a1', 'a0000000-0000-0000-0000-0000000000b2')$$,
  'P3h. ... and cannot write it in another encoder''s name');
select tracks_test.throws(
  $$update tracks.ppmp_items set created_by = 'a0000000-0000-0000-0000-0000000000b2'
     where id = 'e0000000-0000-0000-0000-0000000003a1'$$,
  'P3h. ... or hand an existing line to another encoder afterwards');
select tracks_test.eq(
  (select created_by from tracks.ppmp_items where id = :L_ENC1),
  :ENC_1_PROFILE::uuid, 'P3h. ... so the author on record stands');
update tracks.ppmp_items set remarks = 'edited' where id = :L_ENC1;
update tracks.ppmp_items set changed_in_version = 1 where id = :L_ENC1;
select tracks_test.eq(
  (select changed_in_version from tracks.ppmp_items where id = :L_ENC1), 4,
  'P3h. The version stamp cannot be written back by hand');

select tracks_test.login(:CHO_HEAD::uuid);
select tracks_test.refused(
  $$select tracks_test.add_line('e0000000-0000-0000-0000-0000000003af', '80000000-0000-0000-0000-0000000036a1')$$,
  'P3i. The CHO head cannot add a line to the CMO''s plan');
select tracks_test.eq(
  tracks_test.affected($$update tracks.ppmp_items set remarks = 'from CHO'
     where id = 'e0000000-0000-0000-0000-0000000003a1'$$), 0,
  'P3i. ... or edit one');

select tracks_test.login(:ENC_2::uuid);
select tracks_test.eq(
  tracks_test.affected($$update tracks.ppmp_items set remarks = 'overwritten'
     where id = 'e0000000-0000-0000-0000-0000000003a1'$$), 0,
  'P3j. A second encoder cannot edit the first encoder''s line');
select tracks_test.eq(
  tracks_test.affected($$delete from tracks.ppmp_items
     where id = 'e0000000-0000-0000-0000-0000000003a1'$$), 0,
  'P3j. ... or delete it');
select tracks_test.eq(
  tracks_test.affected($$update tracks.ppmp_items set remarks = 'no author on record'
     where id = 'e0000000-0000-0000-0000-000000000362'$$), 1,
  'P3j. A line with no author on record is open to any encoder of the office');
select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.eq(
  tracks_test.affected($$update tracks.ppmp_items set remarks = 'head edit'
     where id = 'e0000000-0000-0000-0000-0000000003a1'$$), 1,
  'P3j. The head edits any line of the office');

select tracks_test.logout();
insert into tracks.ppa_reviews (ppa_id, stage, decision, remarks)
values (:PPA_B, 'planning', 'returned', 'Split by object of expenditure');
select tracks_test.login(:CMO_ENC_AUTH::uuid);
select tracks_test.refused(
  $$select tracks_test.add_line('e0000000-0000-0000-0000-0000000003af', '80000000-0000-0000-0000-0000000036b1')$$,
  'P3k. No line under a PPA whose latest planning decision is returned');
select tracks_test.ok(
  tracks.ppa_is_approved(:PPA_A::uuid)
  and not tracks.ppa_is_approved(:PPA_B::uuid)
  and not tracks.ppa_is_approved(:H1::uuid)
  and not tracks.ppa_is_approved('00000000-0000-0000-0000-000000000000'),
  'P3k. ppa_is_approved: yes for an approved PPA, no for returned, heading or unknown');

select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks_test.refused(
  $$select tracks_test.add_line('e0000000-0000-0000-0000-0000000003af', '80000000-0000-0000-0000-0000000036a1')$$,
  'P3l. The planning administrator cannot add a line');
select tracks_test.eq(
  tracks_test.affected($$update tracks.ppmp_items set remarks = 'planning edit'
     where id = 'e0000000-0000-0000-0000-0000000003a1'$$)
  + tracks_test.affected($$delete from tracks.ppmp_items
     where id = 'e0000000-0000-0000-0000-0000000003a1'$$), 0,
  'P3l. ... or edit or delete one');
select tracks_test.login(:BUDGET::uuid);
select tracks_test.refused(
  $$select tracks_test.add_line('e0000000-0000-0000-0000-0000000003af', '80000000-0000-0000-0000-0000000036a1')$$,
  'P3l. Budget cannot add a line');
select tracks_test.login(:BAC::uuid);
select tracks_test.refused(
  $$select tracks_test.add_line('e0000000-0000-0000-0000-0000000003af', '80000000-0000-0000-0000-0000000036a1')$$,
  'P3l. The BAC Secretariat cannot add a line');
select tracks_test.eq(
  tracks_test.affected($$update tracks.ppmp_items set remarks = 'bac edit'
     where id = 'e0000000-0000-0000-0000-0000000003a1'$$), 0,
  'P3l. ... or edit one');
select tracks_test.login(:VIEWER::uuid);
select tracks_test.refused(
  $$select tracks_test.add_line('e0000000-0000-0000-0000-0000000003af', '80000000-0000-0000-0000-0000000036a1')$$,
  'P3l. A viewer cannot add a line');

-- Reads, and the tables nobody writes directly.
select tracks_test.eq((select count(*) from tracks.ppmp_items where id = :L_ENC1), 1::bigint,
  'P3m. A viewer reads the line');
select tracks_test.login(:BUDGET::uuid);
select tracks_test.eq((select count(*) from tracks.ppmp_items where id = :L_ENC1), 1::bigint,
  'P3m. Budget reads the line');
select tracks_test.login(:BAC::uuid);
select tracks_test.eq((select count(*) from tracks.ppmp_items where id = :L_ENC1), 1::bigint,
  'P3m. The BAC Secretariat reads the line');

select tracks_test.logout();
insert into tracks.ppmp_versions (ppmp_id, version_no, stage, snapshot)
values (:PL_CHO, 99, 'indicative', '{"untouched": true}');

select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.refused(
  $$insert into tracks.ppmps (aip_id) values ('70000000-0000-0000-0000-000000000373')$$,
  'P3m. A head cannot insert a plan directly');
select tracks_test.refused(
  $$insert into tracks.ppmp_item_reviews (item_id, stage, decision)
    values ('e0000000-0000-0000-0000-0000000003a1', 'department', 'approved')$$,
  'P3m. A head cannot insert a review directly');
select tracks_test.refused(
  $$update tracks.ppmps set status = 'issued' where aip_id = '70000000-0000-0000-0000-000000000361'$$,
  'P3m. A head cannot flip a plan''s status directly');

select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks_test.refused(
  $$update tracks.ppmps set status = 'issued' where aip_id = '70000000-0000-0000-0000-000000000361'$$,
  'P3m. The planning administrator cannot flip a plan''s status directly');
select tracks_test.refused(
  $$delete from tracks.ppmps where aip_id = '70000000-0000-0000-0000-000000000361'$$,
  'P3m. ... or delete a plan');
select tracks_test.refused(
  $$update tracks.ppmp_versions set snapshot = '{}' where version_no = 99$$,
  'P3m. An issued version cannot be updated, planning administrator included');
select tracks_test.refused(
  $$delete from tracks.ppmp_versions where version_no = 99$$,
  'P3m. ... or deleted');
select tracks_test.refused(
  $$update tracks.ppmp_item_revisions set changed_role = 'nobody' where true$$,
  'P3m. The trail cannot be updated, planning administrator included');
select tracks_test.refused(
  $$delete from tracks.ppmp_item_revisions where true$$,
  'P3m. ... or deleted');
select tracks_test.refused(
  $$insert into tracks.ppmp_item_revisions (item_id, ppmp_id, action)
    values ('e0000000-0000-0000-0000-0000000003a1', (select id from tracks.ppmps where aip_id = '70000000-0000-0000-0000-000000000361'), 'create')$$,
  'P3m. ... or written by hand, though the sequence behind it is usable');
select tracks_test.refused(
  $$insert into tracks.budget_enactments (period_id, ordinance_no, enacted_on)
    values ('60000000-0000-0000-0000-000000000036', 'AO-1', '2036-01-05')$$,
  'P3m. An enactment cannot be inserted directly');
select tracks_test.refused(
  $$insert into tracks.ppa_budget_adjustments (enactment_id, ppa_id, enacted_limit, reason)
    values ('00000000-0000-0000-0000-000000000000', '80000000-0000-0000-0000-0000000036a1', 1, 'x')$$,
  'P3m. ... nor a budget adjustment');
select tracks_test.eq(
  (select snapshot ->> 'untouched' from tracks.ppmp_versions where version_no = 99), 'true',
  'P3m. The planning administrator reads the version, unchanged');

select tracks_test.eq(
  tracks_test.affected($$insert into tracks.procurement_modes (name) values ('Test Mode')$$), 1,
  'P3m. The planning administrator adds a procurement mode');
select tracks_test.eq(
  tracks_test.affected($$update tracks.procurement_modes set active = false where name = 'Test Mode'$$), 1,
  'P3m. ... and deactivates it');
select tracks_test.refused(
  $$delete from tracks.procurement_modes where name = 'Test Mode'$$,
  'P3m. ... but deactivating is the removal: no delete');
select tracks_test.login(:PLAN_STAFF::uuid);
select tracks_test.refused(
  $$insert into tracks.procurement_modes (name) values ('Staff Mode')$$,
  'P3m. A City Planning Sector Officer cannot add a mode');
select tracks_test.eq(
  tracks_test.affected($$update tracks.procurement_modes set active = false where name = 'Competitive Bidding'$$), 0,
  'P3m. ... or change one');
select tracks_test.ok((select count(*) > 0 from tracks.procurement_modes),
  'P3m. ... and reads them');
select tracks_test.logout();
delete from tracks.procurement_modes where name = 'Test Mode';

select tracks_test.ok(
  (select bool_and(has_table_privilege('authenticated', 'tracks.' || t, 'SELECT')
               and not has_table_privilege('authenticated', 'tracks.' || t, 'INSERT')
               and not has_table_privilege('authenticated', 'tracks.' || t, 'UPDATE')
               and not has_table_privilege('authenticated', 'tracks.' || t, 'DELETE'))
     from unnest(array['ppmps', 'ppmp_item_reviews', 'ppmp_item_revisions', 'ppmp_versions',
                       'budget_enactments', 'ppa_budget_adjustments']) t),
  'P3m. The six tables written only by trigger or RPC grant select and nothing more');
select tracks_test.ok(
  has_table_privilege('authenticated', 'tracks.ppmp_items', 'SELECT, INSERT, UPDATE, DELETE')
  and has_table_privilege('authenticated', 'tracks.procurement_modes', 'SELECT, INSERT, UPDATE')
  and not has_table_privilege('authenticated', 'tracks.procurement_modes', 'DELETE'),
  'P3m. Lines are writable subject to policy, and modes can never be deleted');
select tracks_test.ok(
  (select count(*) = 0 from pg_policies
    where schemaname = 'tracks' and cmd = 'ALL'
      and tablename in ('ppmps', 'ppmp_items', 'ppmp_item_reviews', 'ppmp_item_revisions',
                        'ppmp_versions', 'budget_enactments', 'ppa_budget_adjustments',
                        'procurement_modes')),
  'P3m. No FOR ALL policy, which would leak every read predicate');
select tracks_test.ok(
  not has_sequence_privilege('authenticated', 'tracks.ppmp_item_revisions_id_seq', 'UPDATE'),
  'P3m. The trail''s sequence cannot be reset');

-- ---------------------------------------------------------------------------
-- One office at a time

select tracks_test.login(:TWO_OFFICE::uuid);
select tracks_test.act_as(:CMO);
select tracks_test.add_line(:L_TWO::uuid, :PPA_A::uuid);
select tracks_test.act_as(:CHO);
select tracks_test.eq(
  tracks_test.affected($$update tracks.ppmp_items set remarks = 'as the CHO'
     where id = 'e0000000-0000-0000-0000-0000000003a3'$$), 0,
  'P3n. Acting as the CHO, a two-office person cannot touch their own CMO line');
select tracks_test.act_as(:CMO);
select tracks_test.eq(
  tracks_test.affected($$update tracks.ppmp_items set remarks = 'as the CMO'
     where id = 'e0000000-0000-0000-0000-0000000003a3'$$), 1,
  'P3n. Acting as the CMO, they can');
select tracks_test.act_as(null);

-- ---------------------------------------------------------------------------
-- The period, and the AIP beneath the plan

select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks.set_period_status(:P36::uuid, 'closed');
select tracks_test.login(:CMO_ENC_AUTH::uuid);
select tracks_test.refused(
  $$select tracks_test.add_line('e0000000-0000-0000-0000-0000000003af', '80000000-0000-0000-0000-0000000036a1')$$,
  'P3o. A closed period refuses an insert');
select tracks_test.eq(
  tracks_test.affected($$update tracks.ppmp_items set remarks = 'closed'
     where id = 'e0000000-0000-0000-0000-0000000003a1'$$), 0,
  'P3o. ... and an update');
select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks.set_period_status(:P36::uuid, 'approved');

select tracks.reopen_aip(:AIP_CMO::uuid, 'Reading it again');
select tracks_test.login(:CMO_ENC_AUTH::uuid);
select tracks_test.refused(
  $$select tracks_test.add_line('e0000000-0000-0000-0000-0000000003af', '80000000-0000-0000-0000-0000000036a1')$$,
  'P3p. An AIP reopened to draft refuses an insert');
select tracks_test.eq(
  tracks_test.affected($$update tracks.ppmp_items set remarks = 'reopened'
     where id = 'e0000000-0000-0000-0000-0000000003a1'$$), 0,
  'P3p. ... and an update');
select tracks_test.logout();
update tracks.aips set status = 'accepted' where id = :AIP_CMO;
select tracks_test.login(:CMO_ENC_AUTH::uuid);
select tracks_test.eq(
  tracks_test.affected($$update tracks.ppmp_items set remarks = 'accepted again'
     where id = 'e0000000-0000-0000-0000-0000000003a1'$$), 1,
  'P3p. Accepted again, work continues');

-- ---------------------------------------------------------------------------
-- insert_ppmp_item

select tracks_test.login(:CHO_HEAD::uuid);
select tracks_test.eq(
  (tracks.insert_ppmp_item(:PL_CHO::uuid, :PPA_C::uuid, null, null,
    '{"description":"Gloves","procurement_type":"goods","quantity":10,"unit":"box","unit_cost":250.5,
      "supporting_documents":["Canvass"],"created_by":"a0000000-0000-0000-0000-000000000004"}')).sort_order,
  1::numeric, 'P3q. The first line of a PPA sorts at 1');
select tracks_test.ok(
  (select amount = 2505 and supporting_documents = array['Canvass']
          and source_of_funds = 'General Fund'
          and created_by = 'a0000000-0000-0000-0000-000000000005'
     from tracks.ppmp_items where ppmp_id = :PL_CHO and description = 'Gloves'),
  'P3q. Values carry through, funds default from the PPA, and the author cannot be supplied');
select tracks_test.eq(
  (tracks.insert_ppmp_item(:PL_CHO::uuid, :PPA_C::uuid, null, null,
    '{"description":"Masks","procurement_type":"goods","quantity":1,"unit":"box"}')).sort_order,
  2::numeric, 'P3q. With no neighbour named, a further line goes last under its PPA');
select tracks_test.ok(
  (select sort_order > 1 and sort_order < 2 from tracks.insert_ppmp_item(
     :PL_CHO::uuid, :PPA_C::uuid,
     (select id from tracks.ppmp_items where ppmp_id = :PL_CHO and description = 'Gloves'),
     (select id from tracks.ppmp_items where ppmp_id = :PL_CHO and description = 'Masks'),
     '{"description":"Gowns","procurement_type":"goods","quantity":1,"unit":"box"}')),
  'P3q. Between two lines, it sorts between them');
select tracks_test.ok(
  (select sort_order = 1 from tracks.ppmp_items where ppmp_id = :PL_CHO and description = 'Gloves')
  and (select sort_order = 2 from tracks.ppmp_items where ppmp_id = :PL_CHO and description = 'Masks'),
  'P3q. ... without changing either neighbour');
select tracks_test.eq(
  (select sort_order from tracks.insert_ppmp_item(
     :PL_CHO::uuid, :PPA_C::uuid,
     null,
     (select id from tracks.ppmp_items where ppmp_id = :PL_CHO and description = 'Gloves'),
     '{"description":"Caps","procurement_type":"goods","quantity":1,"unit":"box"}')),
  0::numeric, 'P3q. Above the first line, it sorts one below it');
select tracks_test.eq(
  (select sort_order from tracks.insert_ppmp_item(
     :PL_CHO::uuid, :PPA_C::uuid,
     (select id from tracks.ppmp_items where ppmp_id = :PL_CHO and description = 'Masks'),
     null,
     '{"description":"Boots","procurement_type":"goods","quantity":1,"unit":"box"}')),
  3::numeric, 'P3q. Below the last line, it sorts one above it');
select tracks_test.throws(
  $$select tracks.insert_ppmp_item(
     (select id from tracks.ppmps where aip_id = '70000000-0000-0000-0000-000000000362'),
     '80000000-0000-0000-0000-0000000036c1',
     'e0000000-0000-0000-0000-0000000003a1', null,
     '{"description":"Stray","procurement_type":"goods","quantity":1,"unit":"box"}')$$,
  'P3q. A neighbour from another plan is refused');
select tracks_test.refused(
  $$select tracks.insert_ppmp_item(
     (select id from tracks.ppmps where aip_id = '70000000-0000-0000-0000-000000000361'),
     '80000000-0000-0000-0000-0000000036a1', null, null,
     '{"description":"Invader","procurement_type":"goods","quantity":1,"unit":"box"}')$$,
  'P3q. It bypasses nothing: the CHO head still cannot write into the CMO''s plan');
select tracks_test.ok(
  (select not p.prosecdef from pg_proc p
    where p.oid = 'tracks.insert_ppmp_item(uuid, uuid, uuid, uuid, jsonb)'::regprocedure),
  'P3q. insert_ppmp_item is SECURITY INVOKER');

-- ---------------------------------------------------------------------------
-- The review log, as it bears on who may edit

select tracks_test.login(:CMO_ENC_AUTH::uuid);
select tracks_test.add_line(:L_RET::uuid, :PPA_A::uuid);
select tracks_test.add_line(:L_KEEP::uuid, :PPA_A::uuid);
select tracks_test.ok(
  (select dept_status = 'pending' and bac_status = 'pending' and dept_remarks is null
     from tracks.v_ppmp_item_status where item_id = :L_KEEP),
  'P3s. A line nobody has read is pending at both stages');

select tracks_test.logout();
insert into tracks.ppmp_item_reviews (item_id, stage, decision, remarks)
values (:L_KEEP, 'department', 'approved', 'Checked');
select tracks_test.login(:CMO_ENC_AUTH::uuid);
select tracks_test.ok(
  (select dept_status = 'approved' and dept_remarks = 'Checked' and ppmp_id = m.id
     from tracks.v_ppmp_item_status s join tracks.ppmps m on m.aip_id = :AIP_CMO
    where item_id = :L_KEEP),
  'P3s. The view carries the latest decision and its remarks');
select tracks_test.eq(
  tracks_test.affected($$update tracks.ppmp_items set remarks = 'frozen'
     where id = 'e0000000-0000-0000-0000-0000000003a5'$$)
  + tracks_test.affected($$delete from tracks.ppmp_items
     where id = 'e0000000-0000-0000-0000-0000000003a5'$$), 0,
  'P3t. A line the head approved is frozen to its encoder');
select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.eq(
  tracks_test.affected($$update tracks.ppmp_items set remarks = 'frozen'
     where id = 'e0000000-0000-0000-0000-0000000003a5'$$), 0,
  'P3t. ... and to the head');
select tracks_test.logout();
insert into tracks.ppmp_item_reviews (item_id, stage, decision, remarks)
values (:L_KEEP, 'department', 'withdrawn', 'Needs another look');
select tracks_test.login(:CMO_ENC_AUTH::uuid);
select tracks_test.eq(
  (select dept_status from tracks.v_ppmp_item_status where item_id = :L_KEEP), 'pending',
  'P3s. A withdrawn approval reads as pending');
select tracks_test.eq(
  tracks_test.affected($$update tracks.ppmp_items set remarks = 'thawed'
     where id = 'e0000000-0000-0000-0000-0000000003a5'$$), 1,
  'P3t. Withdrawn, the line can be edited again');

select tracks_test.logout();
update tracks.ppmps set status = 'submitted' where id = :PL_CMO;
select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.eq(
  tracks_test.affected($$update tracks.ppmp_items set remarks = 'submitted'
     where id = 'e0000000-0000-0000-0000-0000000003a4'$$), 0,
  'P3u. A submitted plan refuses every edit');
select tracks_test.refused(
  $$select tracks_test.add_line('e0000000-0000-0000-0000-0000000003af', '80000000-0000-0000-0000-0000000036a1')$$,
  'P3u. ... and every new line');

select tracks_test.logout();
update tracks.ppmps set status = 'returned' where id = :PL_CMO;
insert into tracks.ppmp_item_reviews (item_id, stage, decision, remarks)
values (:L_RET, 'bac', 'returned', 'Specify the brand-neutral model');
select tracks_test.login(:CMO_ENC_AUTH::uuid);
select tracks_test.eq(
  tracks_test.affected($$update tracks.ppmp_items set remarks = 'corrected'
     where id = 'e0000000-0000-0000-0000-0000000003a4'$$), 1,
  'P3u. A returned plan opens the line the BAC returned');
select tracks_test.eq(
  tracks_test.affected($$update tracks.ppmp_items set remarks = 'not returned'
     where id = 'e0000000-0000-0000-0000-0000000003a5'$$), 0,
  'P3u. ... and no other');
select tracks_test.refused(
  $$select tracks_test.add_line('e0000000-0000-0000-0000-0000000003af', '80000000-0000-0000-0000-0000000036a1')$$,
  'P3u. ... and takes no new line');
select tracks_test.eq(
  tracks_test.affected($$delete from tracks.ppmp_items
     where id = 'e0000000-0000-0000-0000-0000000003a4'$$), 1,
  'P3u. A returned line may be deleted');

select tracks_test.logout();
update tracks.ppmps set status = 'issued' where id = :PL_CMO;
select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.eq(
  tracks_test.affected($$update tracks.ppmp_items set remarks = 'issued'
     where id = 'e0000000-0000-0000-0000-0000000003a5'$$), 0,
  'P3u. An issued plan refuses every edit');
select tracks_test.logout();
update tracks.ppmps set status = 'draft' where id = :PL_CMO;

-- ---------------------------------------------------------------------------
-- The demo year. 13_access_admin.sql wiped its documents and left demo mode
-- off, so it is rebuilt here, and left off again.

select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks.set_demo_mode(true);
select tracks.rebuild_demo_data();
select tracks_test.logout();

select quote_literal(a.id) as "DEMO_AIP", quote_literal(a.period_id) as "DEMO_PERIOD"
  from tracks.aips a join tracks.aip_periods per on per.id = a.period_id
 where per.is_demo and a.status = 'accepted' and a.department_id = :CHO \gset

select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks_test.eq(
  (select status from tracks.aip_periods where id = :DEMO_PERIOD), 'consolidating',
  'P3d. The demo period stands at consolidating');
select tracks_test.eq((tracks.open_ppmp(:DEMO_AIP::uuid)).aip_id, :DEMO_AIP::uuid,
  'P3d. ... and an accepted document in it opens all the same');
select tracks_test.eq((select count(*) from tracks.ppmps where aip_id = :DEMO_AIP), 1::bigint,
  'P3r. With demo mode on, the planning administrator reads the demo plan');

select tracks_test.logout();
insert into tracks.budget_enactments (period_id, ordinance_no, enacted_on)
values (:DEMO_PERIOD, 'AO-DEMO', current_date);
select tracks_test.login(:CHO_HEAD::uuid);
select tracks_test.add_line('e0000000-0000-0000-0000-0000000003a6'::uuid,
  (select p.id from tracks.ppas p
    where p.aip_id = :DEMO_AIP and p.row_kind = 'ppa' order by sort_order limit 1));

select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks.set_demo_mode(false);
select tracks_test.eq((select count(*) from tracks.ppmps where aip_id = :DEMO_AIP), 0::bigint,
  'P3r. With demo mode off, the demo plan reads as 0 rows to a planning administrator');
select tracks_test.eq(
  (select count(*) from tracks.budget_enactments where period_id = :DEMO_PERIOD), 0::bigint,
  'P3r. ... as does its enactment');
select tracks_test.login(:CHO_HEAD::uuid);
select tracks_test.eq((select count(*) from tracks.ppmps where aip_id = :DEMO_AIP), 0::bigint,
  'P3r. ... and to a department head');
-- The one path where the plan is out of the writer's sight: an invoker's read
-- of ppmps would find nothing here, and the stamp would go null with no error.
select tracks_test.eq(
  tracks_test.affected($$update tracks.ppmp_items set remarks = 'edited unseen'
     where id = 'e0000000-0000-0000-0000-0000000003a6'$$), 1,
  'P3r. A write under the hidden plan still reaches its line');
select tracks_test.logout();
select tracks_test.eq(
  (select changed_in_version from tracks.ppmp_items
    where id = 'e0000000-0000-0000-0000-0000000003a6'), 1,
  'P3r. ... and is stamped with the version, not silently with null');

-- ---------------------------------------------------------------------------
-- P4. The display views and the budget limit.
--   period 2040 (approved): one CMO annual, accepted. A heading at 2, PPA X at
--   1 (PS 900000, MOOE 100000, FE 20000, CO 50000), PPA Y at 3 (MOOE 30000),
--   and PPA Z at 4, which City Planning has not approved.

\set P40    '''60000000-0000-0000-0000-000000000040'''
\set AIP40  '''70000000-0000-0000-0000-000000000401'''
\set H40    '''80000000-0000-0000-0000-0000000040f1'''
\set PPA_X  '''80000000-0000-0000-0000-0000000040a1'''
\set PPA_Y  '''80000000-0000-0000-0000-0000000040b1'''
\set PPA_Z  '''80000000-0000-0000-0000-0000000040c1'''
\set LX1    '''e0000000-0000-0000-0000-000000000401'''
\set LX2    '''e0000000-0000-0000-0000-000000000402'''
\set LY1    '''e0000000-0000-0000-0000-000000000403'''

insert into tracks.aip_periods (id, year, title, status)
values (:P40, 2040, 'CY 2040 Annual Investment Program', 'approved');
insert into tracks.aips (id, period_id, department_id, kind, status)
values (:AIP40, :P40, :CMO, 'annual', 'accepted');
insert into tracks.ppas (id, aip_id, department_id, row_kind, description, sort_order,
                         amount_ps, amount_mooe, amount_fe, amount_co) values
  (:PPA_X, :AIP40, :CMO, 'ppa', 'PPA X', 1, 900000, 100000, 20000, 50000),
  (:H40,   :AIP40, :CMO, 'header', 'A heading between', 2, 0, 0, 0, 0),
  (:PPA_Y, :AIP40, :CMO, 'ppa', 'PPA Y', 3, 0, 30000, 0, 0),
  (:PPA_Z, :AIP40, :CMO, 'ppa', 'PPA Z', 4, 0, 10000, 0, 0);
insert into tracks.ppa_reviews (ppa_id, stage, decision)
select id, 'planning', 'approved' from tracks.ppas
 where aip_id = :AIP40 and row_kind = 'ppa' and id <> :PPA_Z;

select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks.open_ppmp(:AIP40::uuid);
select tracks_test.logout();
select quote_literal(id) as "PL40" from tracks.ppmps where aip_id = :AIP40 \gset

select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks_test.eq(
  (select limit_amount from tracks.v_ppmp_ppa_standing where ppa_id = :PPA_X),
  150000.00::numeric, 'P4a. The limit is MOOE + CO; PS and FE are excluded');
select tracks_test.ok(
  (select limit_source = 'aip' and programmed = 0 and remaining = 150000 and not over_limit
          and line_count = 0
     from tracks.v_ppmp_ppa_standing where ppa_id = :PPA_X),
  'P4a. A PPA with no lines stands at its full limit, from the AIP');
select tracks_test.eq(
  (select array_agg(ppa_id order by ppa_sort_order) from tracks.v_ppmp_ppa_standing where ppmp_id = :PL40),
  array[:PPA_X, :PPA_Y]::uuid[],
  'P4a. Only approved PPAs stand: no heading, and not a PPA City Planning has not passed');
select tracks_test.logout();

-- Y is inserted first, with the lowest line sort_order, so neither insertion
-- order nor a line's own sort_order alone can produce the expected numbering.
insert into tracks.ppmp_items (id, ppmp_id, aip_id, ppa_id, department_id, description,
                               procurement_type, quantity, unit, unit_cost, sort_order)
values (:LY1, :PL40, :AIP40, :PPA_Y, :CMO, 'Y line', 'goods', 1, 'unit', 5000, 1),
       (:LX2, :PL40, :AIP40, :PPA_X, :CMO, 'X second', 'goods', 1, 'unit', 100000, 6),
       (:LX1, :PL40, :AIP40, :PPA_X, :CMO, 'X first', 'goods', 1, 'unit', 60000, 5);

select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks_test.ok(
  (select over_limit and remaining = -10000 and programmed = 160000 and line_count = 2
     from tracks.v_ppmp_ppa_standing where ppa_id = :PPA_X),
  'P4b. 160000 against a limit of 150000 is over by 10000, and reported rather than refused');
select tracks_test.eq(
  (select array_agg(description order by line_no) from tracks.v_ppmp_rows where ppmp_id = :PL40),
  array['X first', 'X second', 'Y line'],
  'P4c. line_no follows the PPA''s place in the document, then the line''s, across PPAs');
select tracks_test.eq(
  (select array_agg(line_no order by line_no) from tracks.v_ppmp_rows where ppmp_id = :PL40),
  array[1, 2, 3]::bigint[],
  'P4c. ... and a heading takes no number and consumes none');
select tracks_test.logout();

insert into tracks.ppmp_item_reviews (item_id, stage, decision, remarks)
values (:LX1, 'department', 'approved', 'Checked'),
       (:LY1, 'bac', 'returned', 'Specify the model');

select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks_test.ok(
  (select total = 165000 and line_count = 3 and status = 'draft' and stage is null
          and version_no = 1 and kind = 'annual' and fund_id is null
          and period_id = :P40 and department_id = :CMO
          and dept_approved = 1 and dept_pending = 2
          and bac_returned = 1 and bac_pending = 2 and bac_approved = 0
          and over_limit_count = 1
     from tracks.v_ppmp_totals where ppmp_id = :PL40),
  'P4d. The plan total is 165000, with the review counts and the one PPA over its limit');
select tracks_test.ok(
  (select dept_status = 'approved' and bac_status = 'pending' and dept_remarks = 'Checked'
          and ppa_ref_code is null and ppa_description = 'PPA X' and ppa_sort_order = 1
          and aip_status = 'accepted' and period_status = 'approved' and plan_status = 'draft'
          and version_no = 1 and author_name is null and mode_name is null
     from tracks.v_ppmp_rows where id = :LX1),
  'P4d. A row carries its review state, its PPA and the statuses around it');
select tracks_test.logout();

-- The enacted basis.
insert into tracks.budget_enactments (id, period_id, ordinance_no, enacted_on)
values ('c0000000-0000-0000-0000-000000000401', :P40, 'AO-2040-1', '2040-01-10'),
       ('c0000000-0000-0000-0000-000000000402', :P40, 'AO-2040-2', '2040-03-01');
insert into tracks.ppa_budget_adjustments (enactment_id, ppa_id, enacted_limit, reason)
values ('c0000000-0000-0000-0000-000000000401', :PPA_X, 120000, 'Enacted lower');

select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks_test.eq(
  (select limit_source from tracks.v_ppmp_ppa_standing where ppa_id = :PPA_X), 'aip',
  'P4e. An adjustment on an ordinance the plan is not linked to has no effect');
select tracks_test.logout();
update tracks.ppmps set enactment_id = 'c0000000-0000-0000-0000-000000000401' where id = :PL40;
select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks_test.ok(
  (select limit_amount = 120000 and limit_source = 'enacted' and remaining = -40000 and over_limit
     from tracks.v_ppmp_ppa_standing where ppa_id = :PPA_X),
  'P4e. A draft plan linked to an enactment stands on the enacted limit');
select tracks_test.ok(
  (select limit_amount = 30000 and limit_source = 'aip'
     from tracks.v_ppmp_ppa_standing where ppa_id = :PPA_Y),
  'P4e. ... and a PPA with no adjustment keeps its AIP limit');
select tracks_test.logout();

update tracks.ppmps set status = 'submitted', stage = 'indicative' where id = :PL40;
select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks_test.ok(
  (select limit_amount = 150000 and limit_source = 'aip'
     from tracks.v_ppmp_ppa_standing where ppa_id = :PPA_X),
  'P4f. A submitted plan stamped indicative reads the AIP limit though an enactment is linked');
select tracks_test.logout();
update tracks.ppmps set stage = 'final' where id = :PL40;
select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks_test.ok(
  (select limit_amount = 120000 and limit_source = 'enacted'
     from tracks.v_ppmp_ppa_standing where ppa_id = :PPA_X),
  'P4f. ... and the enacted limit once it is stamped final');
select tracks_test.logout();
update tracks.ppmps set status = 'draft', stage = null where id = :PL40;

-- A later ordinance builds on an earlier one.
insert into tracks.ppa_budget_adjustments (enactment_id, ppa_id, enacted_limit, reason)
values ('c0000000-0000-0000-0000-000000000402', :PPA_X, 90000, 'Supplemental budget cut');
select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks_test.eq(
  (select limit_amount from tracks.v_ppmp_ppa_standing where ppa_id = :PPA_X), 120000.00::numeric,
  'P4g. Linked to the earlier ordinance, a later one''s adjustment has no effect');
select tracks_test.logout();
update tracks.ppmps set enactment_id = 'c0000000-0000-0000-0000-000000000402' where id = :PL40;
select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks_test.eq(
  (select limit_amount from tracks.v_ppmp_ppa_standing where ppa_id = :PPA_X), 90000.00::numeric,
  'P4g. Re-linked to the later ordinance, it applies');
select tracks_test.logout();

insert into tracks.ppa_budget_adjustments (enactment_id, ppa_id, enacted_limit, reason)
values ('c0000000-0000-0000-0000-000000000401', :PPA_Y, 20000, 'Enacted lower');
select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks_test.ok(
  (select limit_amount = 20000 and limit_source = 'enacted'
     from tracks.v_ppmp_ppa_standing where ppa_id = :PPA_Y),
  'P4h. An adjustment under the earlier ordinance still applies to a plan linked to the later');
select tracks_test.logout();

insert into tracks.budget_enactments (id, period_id, ordinance_no, enacted_on)
values ('c0000000-0000-0000-0000-000000000403', :P40, 'AO-2040-3', '2040-05-01');
insert into tracks.ppa_budget_adjustments (enactment_id, ppa_id, enacted_limit, reason)
values ('c0000000-0000-0000-0000-000000000403', :PPA_X, 0, 'Defunded');
update tracks.ppmps set enactment_id = 'c0000000-0000-0000-0000-000000000403' where id = :PL40;
select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks_test.ok(
  (select limit_amount = 0 and limit_source = 'enacted' and remaining = -160000
     from tracks.v_ppmp_ppa_standing where ppa_id = :PPA_X),
  'P4i. An enacted limit of 0 stands at 0 and does not fall back to the AIP');
select tracks_test.logout();

-- Demo mode is off here. The control reads as the superuser, who is not
-- subject to the demo predicate, to prove there is something to hide.
select tracks_test.ok(
  (select count(*) > 0 from tracks.v_ppmp_totals where period_id = :DEMO_PERIOD),
  'P4j. Control: the demo period has a plan');
select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks_test.ok(
  (select count(*) from tracks.v_ppmp_totals where period_id = :DEMO_PERIOD) = 0
  and (select count(*) from tracks.v_ppmp_rows where period_status is not null
         and aip_id = :DEMO_AIP) = 0
  and (select count(*) from tracks.v_ppmp_ppa_standing where aip_id = :DEMO_AIP) = 0,
  'P4j. With demo mode off, all three views return 0 rows for the demo period');
select tracks_test.logout();

-- ---------------------------------------------------------------------------
-- P5. Two readings, then it is issued.
--   period 2041 (approved). Every document is the CMO's and accepted, except
--   the last, which is the CHO's. Numbered by the last digit of its AIP id:
--     1  annual: PPA P (REF-P, limit 150000), PPA Q (REF-Q, limit 30000)
--     2-6  supplementals, one PPA each (limit 100000), each a fresh plan
--     7  CHO annual, one PPA

\set P41     '''60000000-0000-0000-0000-000000000041'''
\set AIP41_1 '''70000000-0000-0000-0000-000000000411'''
\set PPA_P   '''80000000-0000-0000-0000-0000000041a1'''
\set PPA_Q   '''80000000-0000-0000-0000-0000000041b1'''
\set L1  '''e0000000-0000-0000-0000-000000000411'''
\set L2  '''e0000000-0000-0000-0000-000000000412'''
\set L3  '''e0000000-0000-0000-0000-000000000413'''
\set L4  '''e0000000-0000-0000-0000-000000000414'''
\set L5  '''e0000000-0000-0000-0000-000000000415'''
\set L31 '''e0000000-0000-0000-0000-000000000431'''
\set L41 '''e0000000-0000-0000-0000-000000000441'''
\set L51 '''e0000000-0000-0000-0000-000000000451'''
\set L52 '''e0000000-0000-0000-0000-000000000452'''
\set L61 '''e0000000-0000-0000-0000-000000000461'''
\set L62 '''e0000000-0000-0000-0000-000000000462'''
\set L71 '''e0000000-0000-0000-0000-000000000471'''
\set SUPER_ADMIN '''99999999-0000-0000-0000-000000000009'''

insert into tracks.aip_periods (id, year, title, status)
values (:P41, 2041, 'CY 2041 Annual Investment Program', 'approved');
insert into tracks.aips (id, period_id, department_id, kind, status) values
  (:AIP41_1, :P41, :CMO, 'annual', 'accepted'),
  ('70000000-0000-0000-0000-000000000417', :P41, :CHO, 'annual', 'accepted');
insert into tracks.aips (id, period_id, department_id, kind, supplemental_no, status)
select ('70000000-0000-0000-0000-00000000041' || n)::uuid, :P41, :CMO, 'supplemental', n - 1, 'accepted'
  from generate_series(2, 6) n;

insert into tracks.ppas (id, aip_id, department_id, row_kind, ref_code, description, sort_order,
                         amount_ps, amount_mooe, amount_fe, amount_co) values
  (:PPA_P, :AIP41_1, :CMO, 'ppa', 'REF-P', 'PPA P', 1, 0, 100000, 0, 50000),
  (:PPA_Q, :AIP41_1, :CMO, 'ppa', 'REF-Q', 'PPA Q', 2, 0, 30000, 0, 0);
insert into tracks.ppas (id, aip_id, department_id, row_kind, description, sort_order, amount_mooe)
select ('80000000-0000-0000-0000-0000000041c' || n)::uuid,
       ('70000000-0000-0000-0000-00000000041' || n)::uuid,
       :CMO::uuid, 'ppa', 'PPA ' || n, 1, 100000
  from generate_series(2, 6) n;
insert into tracks.ppas (id, aip_id, department_id, row_kind, description, sort_order, amount_mooe)
values ('80000000-0000-0000-0000-0000000041c7', '70000000-0000-0000-0000-000000000417', :CHO,
        'ppa', 'PPA 7', 1, 100000);
insert into tracks.ppa_reviews (ppa_id, stage, decision)
select p.id, 'planning', 'approved' from tracks.ppas p join tracks.aips a on a.id = p.aip_id
 where a.period_id = :P41 and p.row_kind = 'ppa';

insert into tracks.procurement_modes (id, name, sort_order)
values ('f0000000-0000-0000-0000-000000000041', 'P5 Mode', 99);

select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks.open_ppmps_for_period(:P41::uuid, 'annual');
select tracks.open_ppmps_for_period(:P41::uuid, 'supplemental');
select tracks_test.logout();

-- A plan by the last digit of its AIP's id.
create or replace function tracks_test.p41(p_n int)
returns uuid language sql stable as $$
  select id from tracks.ppmps
   where aip_id = ('70000000-0000-0000-0000-00000000041' || p_n)::uuid;
$$;
grant execute on function tracks_test.p41(int) to authenticated;

-- A line that passes submission as it stands.
create or replace function tracks_test.add_full_line(p_id uuid, p_ppa uuid, p_cost numeric default 1000)
returns void language plpgsql as $$
declare v_count int;
begin
  insert into tracks.ppmp_items (id, ppmp_id, aip_id, ppa_id, department_id, description,
                                 procurement_type, quantity, unit, unit_cost, sort_order, created_by,
                                 mode_id, pre_procurement_conference,
                                 procurement_start, procurement_end, delivery_start,
                                 source_of_funds, market_scoping_attached)
  select p_id, m.id, p.aip_id, p.id, p.department_id, 'Full line', 'goods', 1, 'unit', p_cost, 50,
         tracks.current_profile_id(),
         'f0000000-0000-0000-0000-000000000041', true,
         '2041-02-01', '2041-03-01', '2041-04-01', 'General Fund', true
    from tracks.ppas p join tracks.ppmps m on m.aip_id = p.aip_id
   where p.id = p_ppa;
  get diagnostics v_count = row_count;
  if v_count = 0 then
    raise exception 'No plan found for PPA %.', p_ppa using errcode = 'P0002';
  end if;
end $$;
grant execute on function tracks_test.add_full_line(uuid, uuid, numeric) to authenticated;

-- `throws` accepts any error at all. This names the refusal the test is about.
create or replace function tracks_test.raises(
  p_sql text, p_state text, p_contains text, p_description text)
returns void language plpgsql as $$
begin
  begin
    execute p_sql;
    insert into tracks_test.results (description, passed, detail)
    values (p_description, false, 'expected an exception, none raised');
  exception when others then
    if sqlstate = p_state and (p_contains is null or position(p_contains in sqlerrm) > 0) then
      insert into tracks_test.results (description, passed) values (p_description, true);
    else
      insert into tracks_test.results (description, passed, detail)
      values (p_description, false,
              format('expected %s containing %L, got %s: %s', p_state, p_contains, sqlstate, sqlerrm));
    end if;
  end;
end $$;
grant execute on function tracks_test.raises(text, text, text, text) to authenticated;

-- Makes one change to a plan that would otherwise pass, tries to submit it as
-- its head, and leaves nothing behind either way. Called logged out, so the
-- change is not itself stopped by the freeze on an approved line.
create or replace function tracks_test.submit_refused_when(
  p_plan uuid, p_change text, p_contains text, p_description text)
returns void language plpgsql as $$
declare
  v_state text;
  v_error text;
begin
  begin
    execute p_change;
    perform tracks_test.login('33333333-3333-3333-3333-333333333333'::uuid);
    perform tracks.submit_ppmp(p_plan);
    raise exception 'submitted' using errcode = 'TT001';
  exception when others then
    v_state := sqlstate;
    v_error := sqlerrm;
  end;
  if v_state = '23514' and position(p_contains in v_error) > 0 then
    insert into tracks_test.results (description, passed) values (p_description, true);
  else
    insert into tracks_test.results (description, passed, detail)
    values (p_description, false,
            format('expected 23514 containing %L, got %s: %s', p_contains, v_state, v_error));
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- P5a. The head reads a line, and it freezes.

select tracks_test.login(:CMO_ENC_AUTH::uuid);
select tracks_test.add_full_line(:L1::uuid, :PPA_P::uuid);
select tracks_test.refused(
  $$select tracks.review_ppmp_item('e0000000-0000-0000-0000-000000000411', 'approved')$$,
  'P5a. An encoder cannot review a line');
select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.eq(
  (tracks.review_ppmp_item(:L1::uuid, 'approved')).stage, 'department',
  'P5a. The head approves, and the stage follows from the plan being a draft');
select tracks_test.eq(
  (select dept_status from tracks.v_ppmp_item_status where item_id = :L1), 'approved',
  'P5a. ... which is what the line now reads');
select tracks_test.eq(
  tracks_test.affected($$update tracks.ppmp_items set remarks = 'x'
     where id = 'e0000000-0000-0000-0000-000000000411'$$), 0,
  'P5a. An approved line is frozen to the head');
select tracks_test.login(:CMO_ENC_AUTH::uuid);
select tracks_test.eq(
  tracks_test.affected($$update tracks.ppmp_items set remarks = 'x'
     where id = 'e0000000-0000-0000-0000-000000000411'$$), 0,
  'P5a. ... and to its encoder');
select tracks_test.logout();
select tracks_test.ok(
  (select count(*) = 1 and bool_and(entity_type = 'ppmp_item') from tracks.audit_logs
    where action = 'PPMP_ITEM_APPROVED' and entity_id = :L1),
  'P5a. The approval is audited');

-- ---------------------------------------------------------------------------
-- P5b. Returning needs a reason; approving does not.

select tracks_test.login(:CMO_ENC_AUTH::uuid);
select tracks_test.add_full_line(:L2::uuid, :PPA_P::uuid);
select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.raises(
  $$select tracks.review_ppmp_item('e0000000-0000-0000-0000-000000000412', 'returned')$$,
  '23514', 'correct', 'P5b. Returned with no remarks is refused');
select tracks_test.raises(
  $$select tracks.review_ppmp_item('e0000000-0000-0000-0000-000000000412', 'returned', '   ')$$,
  '23514', 'correct', 'P5b. ... and blank remarks are no remarks');
select tracks_test.raises(
  $$select tracks.review_ppmp_item('e0000000-0000-0000-0000-000000000412', 'withdrawn', 'by the back door')$$,
  '22023', null, 'P5b. withdrawn is not a decision this function records');
select tracks_test.raises(
  $$select tracks.review_ppmp_item('e0000000-0000-0000-0000-000000000412', null)$$,
  '22023', null, 'P5b. ... and neither is no decision at all');
select tracks.review_ppmp_item(:L2::uuid, 'returned', 'Name the model');
select tracks_test.eq(
  (select dept_status from tracks.v_ppmp_item_status where item_id = :L2), 'returned',
  'P5b. A head may return a line, and it reads returned at the department stage');
select tracks_test.eq(
  tracks_test.affected($$update tracks.ppmp_items set size_spec = 'Model 7'
     where id = 'e0000000-0000-0000-0000-000000000412'$$), 1,
  'P5b. ... and stays editable');
select tracks.review_ppmp_item(:L2::uuid, 'approved');
select tracks_test.ok(
  (select dept_status = 'approved' and dept_remarks is null
     from tracks.v_ppmp_item_status where item_id = :L2),
  'P5b. Approved with no remarks succeeds');
select tracks_test.logout();
select tracks_test.eq(
  (select count(*) from tracks.audit_logs where action = 'PPMP_ITEM_RETURNED' and entity_id = :L2),
  1::bigint, 'P5b. The return is audited');

-- ---------------------------------------------------------------------------
-- P5c. Withdrawing

select tracks_test.login(:CMO_ENC_AUTH::uuid);
select tracks_test.refused(
  $$select tracks.withdraw_ppmp_item_approval('e0000000-0000-0000-0000-000000000412', 'Mine to change')$$,
  'P5c. An encoder cannot withdraw an approval');
select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.raises(
  $$select tracks.withdraw_ppmp_item_approval('e0000000-0000-0000-0000-000000000412', ' ')$$,
  '23514', 'reason', 'P5c. Withdrawing needs a reason');
select tracks.withdraw_ppmp_item_approval(:L2::uuid, 'Quantity is wrong');
select tracks_test.ok(
  (select dept_status = 'pending' and bac_status = 'pending'
     from tracks.v_ppmp_item_status where item_id = :L2),
  'P5c. Withdrawn, the line reads pending at both stages');
select tracks_test.eq(
  (select array_agg(stage order by stage) from tracks.ppmp_item_reviews
    where item_id = :L2 and decision = 'withdrawn' and remarks = 'Quantity is wrong'),
  array['bac', 'department'], 'P5c. In a draft the log takes an entry at both stages');
select tracks_test.login(:CMO_ENC_AUTH::uuid);
select tracks_test.eq(
  tracks_test.affected($$update tracks.ppmp_items set size_spec = 'Model 8'
     where id = 'e0000000-0000-0000-0000-000000000412'$$), 1,
  'P5c. ... and its encoder can edit it again');
select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.raises(
  $$select tracks.withdraw_ppmp_item_approval('e0000000-0000-0000-0000-000000000412', 'Again')$$,
  '23514', 'no approval', 'P5c. A line with no approval standing has nothing to withdraw');
select tracks_test.logout();
select tracks_test.eq(
  (select count(*) from tracks.audit_logs where action = 'PPMP_ITEM_WITHDRAWN' and entity_id = :L2),
  1::bigint, 'P5c. The withdrawal is audited');

-- ---------------------------------------------------------------------------
-- P5d. What submitting asks first

select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.raises(
  format('select tracks.submit_ppmp(%L)', tracks_test.p41(2)),
  '23514', 'no lines', 'P5d. A plan with no lines cannot be submitted');
select tracks_test.login(:CMO_ENC_AUTH::uuid);
select tracks_test.refused(
  format('select tracks.submit_ppmp(%L)', tracks_test.p41(1)),
  'P5d. An encoder cannot submit');
select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.raises(
  format('select tracks.submit_ppmp(%L)', tracks_test.p41(1)),
  '23514', '1 ', 'P5d. A line the head has not approved stops it, and the message counts them');

-- ---------------------------------------------------------------------------
-- P5e. The limit, and the PPA beneath the line

select tracks.review_ppmp_item(:L2::uuid, 'approved');
select tracks_test.login(:CMO_ENC_AUTH::uuid);
select tracks_test.add_full_line(:L3::uuid, :PPA_Q::uuid, 40000);
select tracks_test.login(:CMO_HEAD::uuid);
select tracks.review_ppmp_item(:L3::uuid, 'approved');
select tracks_test.raises(
  format('select tracks.submit_ppmp(%L)', tracks_test.p41(1)),
  '23514', 'REF-Q (programmed 40000.00, limit 30000.00)',
  'P5e. 40000 against a limit of 30000 is refused, naming the PPA and both amounts');
select tracks.withdraw_ppmp_item_approval(:L3::uuid, 'Over the limit');
update tracks.ppmp_items set unit_cost = 20000 where id = :L3;
select tracks.review_ppmp_item(:L3::uuid, 'approved');
select tracks_test.logout();
insert into tracks.ppa_reviews (ppa_id, stage, decision, remarks)
values (:PPA_Q, 'planning', 'returned', 'Read again');
select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.raises(
  format('select tracks.submit_ppmp(%L)', tracks_test.p41(1)),
  '23514', 'REF-Q', 'P5e. A line under a PPA City Planning has not approved is refused, naming it');
select tracks_test.logout();
insert into tracks.ppa_reviews (ppa_id, stage, decision) values (:PPA_Q, 'planning', 'approved');

-- ---------------------------------------------------------------------------
-- P5f. A complete line, on the two kinds of line

select tracks_test.login(:CMO_ENC_AUTH::uuid);
select tracks_test.add_line(:L4::uuid, :PPA_Q::uuid);
select tracks_test.add_full_line(:L5::uuid, :PPA_P::uuid);
select tracks_test.login(:CMO_HEAD::uuid);
select tracks.review_ppmp_item(:L5::uuid, 'approved');
select tracks.review_ppmp_item(:L4::uuid, 'approved');
select tracks_test.raises(
  format('select tracks.submit_ppmp(%L)', tracks_test.p41(1)),
  '23514', 'incomplete', 'P5f. A procurement line with nothing filled in is refused');

select tracks.withdraw_ppmp_item_approval(:L4::uuid, 'Filling it in');
update tracks.ppmp_items set delivery_start = '2041-05-01', source_of_funds = 'General Fund'
 where id = :L4;
select tracks.review_ppmp_item(:L4::uuid, 'approved');
select tracks_test.raises(
  format('select tracks.submit_ppmp(%L)', tracks_test.p41(1)),
  '23514', 'incomplete', 'P5f. ... and with delivery and funds, still, while it has no tender details');

select tracks.withdraw_ppmp_item_approval(:L4::uuid, 'By administration after all');
update tracks.ppmp_items set by_administration = true where id = :L4;
select tracks.review_ppmp_item(:L4::uuid, 'approved');
select tracks_test.ok(
  (select by_administration and mode_id is null and pre_procurement_conference is null
          and procurement_start is null and procurement_end is null
          and not market_scoping_attached
     from tracks.ppmp_items where id = :L4),
  'P5f. The same line by administration has no mode, conference, dates or market scoping');
select tracks_test.logout();

-- The plan passes as it stands, as P5g goes on to show, so each of these can
-- only be stopped by the one thing it changes.
select tracks_test.submit_refused_when(tracks_test.p41(1),
  $$update tracks.ppmp_items set mode_id = null where id = 'e0000000-0000-0000-0000-000000000411'$$,
  'incomplete', 'P5f. A procurement line needs a mode');
select tracks_test.submit_refused_when(tracks_test.p41(1),
  $$update tracks.ppmp_items set pre_procurement_conference = null where id = 'e0000000-0000-0000-0000-000000000411'$$,
  'incomplete', 'P5f. ... a conference answer');
select tracks_test.submit_refused_when(tracks_test.p41(1),
  $$update tracks.ppmp_items set procurement_start = null where id = 'e0000000-0000-0000-0000-000000000411'$$,
  'incomplete', 'P5f. ... a procurement start');
select tracks_test.submit_refused_when(tracks_test.p41(1),
  $$update tracks.ppmp_items set procurement_end = null where id = 'e0000000-0000-0000-0000-000000000411'$$,
  'incomplete', 'P5f. ... a procurement end');
select tracks_test.submit_refused_when(tracks_test.p41(1),
  $$update tracks.ppmp_items set market_scoping_attached = false where id = 'e0000000-0000-0000-0000-000000000411'$$,
  'incomplete', 'P5f. ... and the market scoping tick');
select tracks_test.submit_refused_when(tracks_test.p41(1),
  $$update tracks.ppmp_items set delivery_start = null where id = 'e0000000-0000-0000-0000-000000000414'$$,
  'incomplete', 'P5f. Every line needs a delivery start, by administration included');
select tracks_test.submit_refused_when(tracks_test.p41(1),
  $$update tracks.ppmp_items set source_of_funds = '  ' where id = 'e0000000-0000-0000-0000-000000000414'$$,
  'incomplete', 'P5f. ... a source of funds that is not blank');
select tracks_test.submit_refused_when(tracks_test.p41(1),
  $$update tracks.ppmp_items set unit_cost = 0 where id = 'e0000000-0000-0000-0000-000000000414'$$,
  'incomplete', 'P5f. ... and an amount that is not zero');

-- ---------------------------------------------------------------------------
-- P5g. Submitted, and stamped

select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.eq(
  (tracks.submit_ppmp(tracks_test.p41(1))).status, 'submitted',
  'P5f. By administration, the line passes');
select tracks_test.logout();
select tracks_test.ok(
  (select stage = 'indicative' and version_no = 1
          and submitted_by = 'a0000000-0000-0000-0000-000000000003' and submitted_at is not null
     from tracks.ppmps where id = tracks_test.p41(1)),
  'P5g. With no enactment it is stamped indicative, and version_no stays 1');
select tracks_test.ok(
  (select count(*) = 1 and bool_and(entity_type = 'ppmp') from tracks.audit_logs
    where action = 'PPMP_SUBMITTED' and entity_id = tracks_test.p41(1)),
  'P5g. The submission is audited');

-- ---------------------------------------------------------------------------
-- P5h. Submitted, the office has nothing it can do but recall

select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.eq(
  tracks_test.affected($$update tracks.ppmp_items set remarks = 'x'
     where id = 'e0000000-0000-0000-0000-000000000413'$$), 0,
  'P5h. The head cannot edit a line while the plan is submitted');
select tracks_test.raises(
  $$select tracks.withdraw_ppmp_item_approval('e0000000-0000-0000-0000-000000000413', 'Too late')$$,
  '23514', null, 'P5h. ... or withdraw an approval');
select tracks_test.refused(
  $$select tracks.review_ppmp_item('e0000000-0000-0000-0000-000000000413', 'approved')$$,
  'P5h. ... or review: the stage is now the BAC''s');

-- ---------------------------------------------------------------------------
-- P5i. The BAC reads the whole plan, then sends it back

select tracks_test.login(:BAC::uuid);
select tracks_test.raises(
  $$select tracks.review_ppmp_item('e0000000-0000-0000-0000-000000000412', 'returned')$$,
  '23514', 'correct', 'P5i. The BAC needs remarks to return a line too');
select tracks_test.eq(
  (tracks.review_ppmp_item(:L1::uuid, 'approved')).stage, 'bac',
  'P5i. The BAC reads at its own stage');
select tracks.review_ppmp_item(:L4::uuid, 'approved');
select tracks.review_ppmp_item(:L2::uuid, 'returned', 'Name the brand-neutral model');
select tracks.review_ppmp_item(:L3::uuid, 'returned', 'Split by quarter');
select tracks.review_ppmp_item(:L5::uuid, 'returned', 'Not procurement at all');
select tracks_test.eq(
  (select status from tracks.ppmps where id = tracks_test.p41(1)), 'submitted',
  'P5i. Marking lines returned leaves the plan submitted, so the BAC can keep reading');
select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.refused(
  format('select tracks.return_ppmp(%L)', tracks_test.p41(1)),
  'P5i. A head cannot send a plan back');
select tracks_test.login(:BAC::uuid);
select tracks_test.eq(
  (tracks.return_ppmp(tracks_test.p41(1))).status, 'returned',
  'P5i. return_ppmp moves it to returned');
select tracks_test.ok(
  (select bool_and(dept_status = 'pending' and bac_status = 'returned')
     from tracks.v_ppmp_item_status where item_id in (:L2, :L3)),
  'P5i. Both returned lines are pending for the department and stand returned for the BAC');
select tracks_test.eq(
  (select remarks from tracks.ppmp_item_reviews
    where item_id = :L2 and stage = 'department' order by reviewed_at desc, id desc limit 1),
  'Name the brand-neutral model', 'P5i. The department''s entry carries what the BAC said');
select tracks_test.ok(
  (select dept_status = 'approved' and bac_status = 'approved'
     from tracks.v_ppmp_item_status where item_id = :L1),
  'P5i. A line the BAC approved keeps both approvals');
select tracks_test.login(:CMO_ENC_AUTH::uuid);
select tracks_test.eq(
  tracks_test.affected($$update tracks.ppmp_items set size_spec = 'Corrected'
     where id in ('e0000000-0000-0000-0000-000000000412', 'e0000000-0000-0000-0000-000000000413')$$), 2,
  'P5i. Both returned lines are editable');
select tracks_test.eq(
  tracks_test.affected($$update tracks.ppmp_items set size_spec = 'Corrected'
     where id = 'e0000000-0000-0000-0000-000000000411'$$), 0,
  'P5i. ... and the BAC-approved third is not');
select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.raises(
  $$select tracks.review_ppmp_item('e0000000-0000-0000-0000-000000000411', 'returned', 'On second thoughts')$$,
  '23514', null, 'P5i. In returned, the head reads only what the BAC returned');
select tracks_test.raises(
  $$select tracks.withdraw_ppmp_item_approval('e0000000-0000-0000-0000-000000000411', 'On second thoughts')$$,
  '23514', null, 'P5i. ... and cannot withdraw an approval on anything else');
select tracks_test.login(:BAC::uuid);
select tracks_test.refused(
  $$select tracks.review_ppmp_item('e0000000-0000-0000-0000-000000000412', 'approved')$$,
  'P5i. Sent back, the plan is out of the BAC''s hands');
select tracks_test.logout();
select tracks_test.eq(
  (select count(*) from tracks.audit_logs where action = 'PPMP_RETURNED' and entity_id = tracks_test.p41(1)),
  1::bigint, 'P5i. Sending it back is audited');

-- ---------------------------------------------------------------------------
-- P5j. Returned: nothing added, and a returned line may go

select tracks_test.login(:CMO_ENC_AUTH::uuid);
select tracks_test.refused(
  $$select tracks_test.add_full_line('e0000000-0000-0000-0000-00000000041f', '80000000-0000-0000-0000-0000000041a1')$$,
  'P5j. A returned plan takes no new line');
select tracks_test.eq(
  tracks_test.affected($$delete from tracks.ppmp_items where id = 'e0000000-0000-0000-0000-000000000415'$$), 1,
  'P5j. A line the BAC returned may be deleted');

-- ---------------------------------------------------------------------------
-- P5k. Every line deleted

select tracks_test.add_full_line(:L31::uuid, '80000000-0000-0000-0000-0000000041c3'::uuid);
select tracks_test.login(:CMO_HEAD::uuid);
select tracks.review_ppmp_item(:L31::uuid, 'approved');
select tracks.submit_ppmp(tracks_test.p41(3));
select tracks_test.login(:BAC::uuid);
select tracks.review_ppmp_item(:L31::uuid, 'returned', 'Not needed');
select tracks.return_ppmp(tracks_test.p41(3));
select tracks_test.login(:CMO_ENC_AUTH::uuid);
delete from tracks.ppmp_items where id = :L31;
select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.raises(
  format('select tracks.submit_ppmp(%L)', tracks_test.p41(3)),
  '23514', 'no lines', 'P5k. With every line deleted from a returned plan, submit says no lines');

-- ---------------------------------------------------------------------------
-- P5l. The second reading is only of what moved

select tracks.review_ppmp_item(:L2::uuid, 'approved');
select tracks.review_ppmp_item(:L3::uuid, 'approved');
select tracks_test.eq(
  (tracks.submit_ppmp(tracks_test.p41(1))).version_no, 1,
  'P5l. Resubmitting does not change the number');
select tracks_test.login(:BAC::uuid);
select tracks_test.ok(
  (select bac_returned = 2 and bac_approved = 2 and bac_pending = 0 and line_count = 4
     from tracks.v_ppmp_totals where ppmp_id = tracks_test.p41(1)),
  'P5l. The two corrected lines stand as returned and the two others as approved');
select tracks.review_ppmp_item(:L2::uuid, 'approved');
select tracks.review_ppmp_item(:L3::uuid, 'approved');
select tracks_test.ok(
  (select bac_approved = 4 and bac_returned = 0 and bac_pending = 0
     from tracks.v_ppmp_totals where ppmp_id = tracks_test.p41(1)),
  'P5l. The BAC approves the two, and all four stand approved');
select tracks_test.eq(
  (select count(*) from tracks.ppmp_item_reviews where item_id = :L1 and stage = 'bac'),
  1::bigint, 'P5l. The third kept its approval and was not read again');

-- ---------------------------------------------------------------------------
-- P5m, P5n. What the BAC cannot do yet

select tracks_test.raises(
  format('select tracks.return_ppmp(%L)', tracks_test.p41(1)),
  '23514', 'returned', 'P5m. With no line returned, there is nothing to send back');

select tracks_test.login(:CMO_ENC_AUTH::uuid);
select tracks_test.add_full_line(:L41::uuid, '80000000-0000-0000-0000-0000000041c4'::uuid);
select tracks_test.login(:CMO_HEAD::uuid);
select tracks.review_ppmp_item(:L41::uuid, 'approved');
select tracks.submit_ppmp(tracks_test.p41(4));
select tracks_test.login(:BAC::uuid);
select tracks_test.raises(
  format('select tracks.issue_ppmp(%L)', tracks_test.p41(4)),
  '23514', '1 ', 'P5n. A line unread stops the issue, and the message counts them');
select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.refused(
  format('select tracks.issue_ppmp(%L)', tracks_test.p41(1)),
  'P5n. A head cannot issue');
select tracks_test.logout();
select tracks_test.eq(
  (select count(*) from tracks.ppmp_versions where ppmp_id in (tracks_test.p41(1), tracks_test.p41(4))),
  0::bigint, 'P5n. ... and neither refusal wrote a version');

-- ---------------------------------------------------------------------------
-- P5o. The limit moved after the lines were read

update tracks.ppas set amount_mooe = 15000 where id = :PPA_Q;
select tracks_test.login(:BAC::uuid);
select tracks_test.raises(
  format('select tracks.issue_ppmp(%L)', tracks_test.p41(1)),
  '23514', 'REF-Q (programmed 20100.00, limit 15000.00)',
  'P5o. Issuing re-checks the limit, and names the PPA now over it with both amounts');
select tracks_test.eq(
  (tracks.review_ppmp_item(:L3::uuid, 'returned', 'Reduce to the new limit')).decision, 'returned',
  'P5o. The BAC can return a line it had already approved');
select tracks_test.eq(
  (select bac_status from tracks.v_ppmp_item_status where item_id = :L3), 'returned',
  'P5o. ... and the later decision replaces the earlier one');
select tracks_test.eq(
  (tracks.return_ppmp(tracks_test.p41(1))).status, 'returned',
  'P5o. ... and send the plan back');
select tracks_test.login(:CMO_ENC_AUTH::uuid);
update tracks.ppmp_items set unit_cost = 10000 where id = :L3;
select tracks_test.login(:CMO_HEAD::uuid);
select tracks.review_ppmp_item(:L3::uuid, 'approved');
select tracks.submit_ppmp(tracks_test.p41(1));
select tracks_test.login(:BAC::uuid);
select tracks.review_ppmp_item(:L3::uuid, 'approved');
select tracks_test.logout();
insert into tracks.ppa_reviews (ppa_id, stage, decision, remarks)
values (:PPA_P, 'planning', 'returned', 'Read again');
select tracks_test.login(:BAC::uuid);
select tracks_test.raises(
  format('select tracks.issue_ppmp(%L)', tracks_test.p41(1)),
  '23514', 'REF-P', 'P5o. Issuing re-checks that City Planning still stands behind each PPA');
select tracks_test.logout();
insert into tracks.ppa_reviews (ppa_id, stage, decision) values (:PPA_P, 'planning', 'approved');

-- ---------------------------------------------------------------------------
-- P5p. Issued

select tracks_test.login(:BAC::uuid);
select tracks_test.eq(
  (tracks.issue_ppmp(tracks_test.p41(1))).status, 'issued', 'P5p. The BAC issues the plan');
select tracks_test.raises(
  format('select tracks.issue_ppmp(%L)', tracks_test.p41(1)),
  '23514', null, 'P5p. ... once');
select tracks_test.ok(
  (select stage = 'indicative' and issued_by = 'a0000000-0000-0000-0000-0000000000b1'
          and issued_at is not null
     from tracks.ppmp_versions where ppmp_id = tracks_test.p41(1) and version_no = 1),
  'P5p. A version is written, with its stage and who issued it');
select tracks_test.ok(
  (select issued_by = 'a0000000-0000-0000-0000-0000000000b1' and issued_at is not null
     from tracks.ppmps where id = tracks_test.p41(1)),
  'P5p. ... and the plan says so too');
select tracks_test.eq(
  (select v.snapshot ->> 'total' from tracks.ppmp_versions v
    where v.ppmp_id = tracks_test.p41(1)),
  (select t.total::text from tracks.v_ppmp_totals t where t.ppmp_id = tracks_test.p41(1)),
  'P5p. The snapshot total equals v_ppmp_totals.total');
select tracks_test.eq(
  (select v.snapshot ->> 'total' from tracks.ppmp_versions v
    where v.ppmp_id = tracks_test.p41(1)),
  '12100.00', 'P5p. ... which is what the four lines come to, to the centavo');
select tracks_test.ok(
  (select jsonb_typeof(snapshot -> 'total') = 'string'
          and (snapshot ->> 'fiscal_year')::int = 2041
          and snapshot ->> 'department' = 'City Mayor''s Office (CMO)'
          and snapshot ->> 'stage' = 'indicative'
          and (snapshot ->> 'version_no')::int = 1
          and jsonb_array_length(snapshot -> 'rows') = 4
     from tracks.ppmp_versions where ppmp_id = tracks_test.p41(1)),
  'P5p. The snapshot carries the year, the office, the stage, the number and four rows');
select tracks_test.ok(
  (select bool_and(jsonb_typeof(r -> 'amount') = 'string')
          and array_agg((r ->> 'line_no')::int order by ord) = array[1, 2, 3, 4]
     from tracks.ppmp_versions v, jsonb_array_elements(v.snapshot -> 'rows') with ordinality as e(r, ord)
    where v.ppmp_id = tracks_test.p41(1)),
  'P5p. Each row''s amount is a string, and the rows are in line order');
select tracks_test.eq(
  (select r ->> 'amount' from tracks.ppmp_versions v, jsonb_array_elements(v.snapshot -> 'rows') r
    where v.ppmp_id = tracks_test.p41(1) and r ->> 'id' = :L1),
  '1000.00', 'P5p. A row keeps its amount with both decimal places');
select tracks_test.ok(
  (select r ->> 'ppa_ref_code' = 'REF-P' and r ->> 'ppa_description' = 'PPA P'
          and r ->> 'description' = 'Full line' and r ->> 'mode_name' = 'P5 Mode'
          and r ->> 'source_of_funds' = 'General Fund' and r ->> 'procurement_start' = '2041-02-01'
          and (r ->> 'market_scoping_attached')::boolean
          and (r ->> 'pre_procurement_conference')::boolean
          and r ? 'lot_label' and r ? 'quantity' and r ? 'unit' and r ? 'size_spec'
          and r ? 'procurement_type' and r ? 'by_administration' and r ? 'procurement_end'
          and r ? 'delivery_start' and r ? 'delivery_end' and r ? 'supporting_documents'
          and r ? 'remarks'
     from tracks.ppmp_versions v, jsonb_array_elements(v.snapshot -> 'rows') r
    where v.ppmp_id = tracks_test.p41(1) and r ->> 'id' = :L1),
  'P5p. A row carries the printed fields and the PPA it stands under');
select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks_test.refused(
  format($$update tracks.ppmp_versions set snapshot = '{}' where ppmp_id = %L$$, tracks_test.p41(1)),
  'P5p. The planning administrator cannot update an issued version');
select tracks_test.refused(
  format('delete from tracks.ppmp_versions where ppmp_id = %L', tracks_test.p41(1)),
  'P5p. ... or delete one');
select tracks_test.logout();
select tracks_test.eq(
  (select count(*) from tracks.audit_logs where action = 'PPMP_ISSUED' and entity_id = tracks_test.p41(1)),
  1::bigint, 'P5p. The issue is audited');

-- ---------------------------------------------------------------------------
-- P5q. The snapshot holds the name, not a pointer to it

select md5(snapshot::text) as "SNAP_V1" from tracks.ppmp_versions
 where ppmp_id = tracks_test.p41(1) and version_no = 1 \gset

select tracks_test.login(:PLAN_ADMIN::uuid);
update tracks.procurement_modes set name = 'P5 Mode Renamed'
 where id = 'f0000000-0000-0000-0000-000000000041';
select tracks_test.ok(
  (select bool_and(r ->> 'mode_name' = 'P5 Mode')
     from tracks.ppmp_versions v, jsonb_array_elements(v.snapshot -> 'rows') r
    where v.ppmp_id = tracks_test.p41(1) and r ->> 'id' in (:L1, :L2, :L3)),
  'P5q. A renamed mode leaves the snapshot on the old name');
update tracks.procurement_modes set active = false
 where id = 'f0000000-0000-0000-0000-000000000041';
select tracks_test.eq(
  (select mode_name from tracks.v_ppmp_rows where id = :L1), 'P5 Mode Renamed',
  'P5q. A deactivated mode still reads on v_ppmp_rows');

-- ---------------------------------------------------------------------------
-- P5r. Starting an update

select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.eq(
  tracks_test.affected($$update tracks.ppmp_items set remarks = 'x'
     where id = 'e0000000-0000-0000-0000-000000000413'$$), 0,
  'P5r. The head cannot edit a line while the plan is issued');
select tracks_test.raises(
  $$select tracks.review_ppmp_item('e0000000-0000-0000-0000-000000000413', 'approved')$$,
  '23514', null, 'P5r. ... and nobody reviews an issued plan');
select tracks_test.raises(
  format('select tracks.start_ppmp_update(%L, %L)', tracks_test.p41(1), ' '),
  '23514', 'reason', 'P5r. An update needs a reason');
select tracks_test.login(:CMO_ENC_AUTH::uuid);
select tracks_test.refused(
  format('select tracks.start_ppmp_update(%L, %L)', tracks_test.p41(1), 'Mine'),
  'P5r. An encoder cannot start one');
select tracks_test.login(:CMO_HEAD::uuid);
select tracks.start_ppmp_update(tracks_test.p41(1), 'The enacted budget moved');
select tracks_test.ok(
  (select version_no = 2 and stage is null and status = 'draft'
     from tracks.ppmps where id = tracks_test.p41(1)),
  'P5r. start_ppmp_update takes it to version 2, stage null, draft');
select tracks_test.ok(
  (select dept_status = 'approved' and bac_status = 'approved'
     from tracks.v_ppmp_item_status where item_id = :L2),
  'P5r. An untouched line stays approved at both stages');
select tracks_test.raises(
  format('select tracks.start_ppmp_update(%L, %L)', tracks_test.p41(1), 'Again'),
  '23514', null, 'P5r. A draft has no update to start');
select tracks_test.logout();
select tracks_test.eq(
  (select note from tracks.audit_logs where action = 'PPMP_UPDATE_STARTED' and entity_id = tracks_test.p41(1)),
  'The enacted budget moved', 'P5r. The reason goes to the audit log');

-- ---------------------------------------------------------------------------
-- P5s. Column 12 on what changed, and the BAC reads only that

select tracks_test.login(:CMO_HEAD::uuid);
select tracks.withdraw_ppmp_item_approval(:L1::uuid, 'Price moved');
update tracks.ppmp_items set unit_cost = 500, remarks = '   ' where id = :L1;
select tracks.review_ppmp_item(:L1::uuid, 'approved');
select tracks_test.raises(
  format('select tracks.submit_ppmp(%L)', tracks_test.p41(1)),
  '23514', 'basis', 'P5s. A line changed in version 2 with blank remarks is refused');
select tracks.withdraw_ppmp_item_approval(:L1::uuid, 'Giving the basis');
update tracks.ppmp_items set remarks = 'Price moved in the canvass' where id = :L1;
select tracks.review_ppmp_item(:L1::uuid, 'approved');
select tracks_test.logout();
-- An ordinance linked before submission makes this version a Final.
insert into tracks.budget_enactments (id, period_id, ordinance_no, enacted_on)
values ('c0000000-0000-0000-0000-000000000411', :P41, 'AO-2041-1', '2041-01-10');
update tracks.ppmps set enactment_id = 'c0000000-0000-0000-0000-000000000411'
 where id = tracks_test.p41(1);
select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.eq(
  (tracks.submit_ppmp(tracks_test.p41(1))).stage, 'final',
  'P5s. With remarks it passes, though untouched lines have none, and a linked ordinance makes it Final');
select tracks_test.login(:BAC::uuid);
select tracks_test.ok(
  (select bac_pending = 1 and bac_approved = 3 and bac_returned = 0
     from tracks.v_ppmp_totals where ppmp_id = tracks_test.p41(1)),
  'P5s. The BAC has one line to read');
select tracks_test.eq(
  (select bac_status from tracks.v_ppmp_item_status where item_id = :L1), 'pending',
  'P5s. ... and it is that line');

-- ---------------------------------------------------------------------------
-- P5t. Recalling

select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.raises(
  format('select tracks.recall_ppmp(%L, %L)', tracks_test.p41(1), ' '),
  '23514', 'reason', 'P5t. A recall needs a reason');
select tracks_test.raises(
  format('select tracks.recall_ppmp(%L, null)', tracks_test.p41(1)),
  '23514', 'reason', 'P5t. ... and none at all is none');
select tracks_test.login(:CMO_ENC_AUTH::uuid);
select tracks_test.refused(
  format('select tracks.recall_ppmp(%L, %L)', tracks_test.p41(1), 'Mine'),
  'P5t. An encoder cannot recall');
select tracks_test.logout();
select count(*) as "REVIEWS_BEFORE" from tracks.ppmp_item_reviews r
  join tracks.ppmp_items i on i.id = r.item_id where i.ppmp_id = tracks_test.p41(1) \gset
select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.eq(
  (tracks.recall_ppmp(tracks_test.p41(1), 'Sent in error')).status, 'draft',
  'P5t. With a reason it returns to draft');
select tracks_test.raises(
  format('select tracks.recall_ppmp(%L, %L)', tracks_test.p41(1), 'Again'),
  '23514', null, 'P5t. A draft has nothing to recall');
select tracks_test.logout();
select tracks_test.eq(
  (select count(*) from tracks.ppmp_item_reviews r
    join tracks.ppmp_items i on i.id = r.item_id where i.ppmp_id = tracks_test.p41(1)),
  :REVIEWS_BEFORE::bigint, 'P5t. ... and keeps every review entry');
select tracks_test.eq(
  (select note from tracks.audit_logs where action = 'PPMP_RECALLED' and entity_id = tracks_test.p41(1)),
  'Sent in error', 'P5t. The reason goes to the audit log');

-- ---------------------------------------------------------------------------
-- P5u. The AIP reopened beneath the plan

select tracks_test.login(:CMO_HEAD::uuid);
select tracks.submit_ppmp(tracks_test.p41(1));
select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks.reopen_aip(:AIP41_1::uuid, 'Reading it again');
select tracks_test.login(:BAC::uuid);
select tracks_test.raises(
  format('select tracks.issue_ppmp(%L)', tracks_test.p41(1)),
  '23514', 'AIP', 'P5u. An AIP reopened beneath a submitted plan stops the issue');
select tracks_test.login(:CMO_HEAD::uuid);
select tracks.recall_ppmp(tracks_test.p41(1), 'The AIP is being read again');
select tracks_test.raises(
  format('select tracks.submit_ppmp(%L)', tracks_test.p41(1)),
  '23514', 'AIP', 'P5u. ... and the submission');
select tracks_test.logout();
select tracks_test.eq(
  (select md5(snapshot::text) from tracks.ppmp_versions
    where ppmp_id = tracks_test.p41(1) and version_no = 1),
  :'SNAP_V1', 'P5u. The issued snapshot is unchanged by the whole of this');
update tracks.aips set status = 'accepted' where id = :AIP41_1;

-- ---------------------------------------------------------------------------
-- P5v. The period closed. The BAC's three are asked of plan 4, which is
-- submitted; the head's five of plan 1, which is a draft. Each states the
-- period, so none of these is the plan's status answering instead.

select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks.set_period_status(:P41::uuid, 'closed');
select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.raises(
  $$select tracks.review_ppmp_item('e0000000-0000-0000-0000-000000000411', 'approved')$$,
  '23514', 'closed', 'P5v. A closed period refuses a head''s review');
select tracks_test.raises(
  $$select tracks.withdraw_ppmp_item_approval('e0000000-0000-0000-0000-000000000411', 'x')$$,
  '23514', 'closed', 'P5v. ... a withdrawal');
select tracks_test.raises(
  format('select tracks.submit_ppmp(%L)', tracks_test.p41(1)),
  '23514', 'closed', 'P5v. ... a submission');
select tracks_test.raises(
  format('select tracks.recall_ppmp(%L, %L)', tracks_test.p41(1), 'x'),
  '23514', 'closed', 'P5v. ... a recall');
select tracks_test.raises(
  format('select tracks.start_ppmp_update(%L, %L)', tracks_test.p41(1), 'x'),
  '23514', 'closed', 'P5v. ... an update');
select tracks_test.login(:BAC::uuid);
select tracks_test.raises(
  $$select tracks.review_ppmp_item('e0000000-0000-0000-0000-000000000441', 'approved')$$,
  '23514', 'closed', 'P5v. ... the BAC''s review');
select tracks_test.raises(
  format('select tracks.return_ppmp(%L)', tracks_test.p41(4)),
  '23514', 'closed', 'P5v. ... sending back');
select tracks_test.raises(
  format('select tracks.issue_ppmp(%L)', tracks_test.p41(4)),
  '23514', 'closed', 'P5v. ... and issuing');
select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks.set_period_status(:P41::uuid, 'approved');

-- ---------------------------------------------------------------------------
-- P5w. Withdrawing on a returned plan touches the department's entry alone:
-- the BAC's return still stands, so the line stays editable and the head can
-- read it again.

select tracks_test.login(:CMO_ENC_AUTH::uuid);
select tracks_test.add_full_line(:L51::uuid, '80000000-0000-0000-0000-0000000041c5'::uuid);
select tracks_test.add_full_line(:L52::uuid, '80000000-0000-0000-0000-0000000041c5'::uuid);
select tracks_test.login(:CMO_HEAD::uuid);
select tracks.review_ppmp_item(:L51::uuid, 'approved');
select tracks.review_ppmp_item(:L52::uuid, 'approved');
select tracks.submit_ppmp(tracks_test.p41(5));
select tracks_test.login(:BAC::uuid);
select tracks.review_ppmp_item(:L51::uuid, 'returned', 'Wrong unit');
select tracks.review_ppmp_item(:L52::uuid, 'approved');
select tracks.return_ppmp(tracks_test.p41(5));
select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.eq(
  tracks_test.affected($$update tracks.ppmp_items set unit = 'box'
     where id = 'e0000000-0000-0000-0000-000000000451'$$), 1,
  'P5w. The head corrects the line the BAC returned');
select tracks.review_ppmp_item(:L51::uuid, 'approved');
select tracks_test.eq(
  tracks_test.affected($$update tracks.ppmp_items set unit = 'carton'
     where id = 'e0000000-0000-0000-0000-000000000451'$$), 0,
  'P5w. ... and re-approved, it is frozen');
select tracks.withdraw_ppmp_item_approval(:L51::uuid, 'The unit is a carton');
select tracks_test.ok(
  (select dept_status = 'pending' and bac_status = 'returned'
     from tracks.v_ppmp_item_status where item_id = :L51),
  'P5w. Withdrawn on a returned plan, it is pending for the head and still returned by the BAC');
select tracks_test.eq(
  (select count(*) from tracks.ppmp_item_reviews
    where item_id = :L51 and stage = 'bac' and decision = 'withdrawn'),
  0::bigint, 'P5w. ... because no BAC-stage entry was written');
select tracks_test.eq(
  tracks_test.affected($$update tracks.ppmp_items set unit = 'carton'
     where id = 'e0000000-0000-0000-0000-000000000451'$$), 1,
  'P5w. ... so it can be edited again');
select tracks.review_ppmp_item(:L51::uuid, 'approved');
select tracks_test.eq(
  (tracks.submit_ppmp(tracks_test.p41(5))).status, 'submitted',
  'P5w. Re-approved, the plan submits');
select tracks_test.eq(
  (select bac_status from tracks.v_ppmp_item_status where item_id = :L51), 'returned',
  'P5w. ... and the BAC still has that line to read');

select tracks_test.login(:BAC::uuid);
select tracks.return_ppmp(tracks_test.p41(5));
select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.eq(
  (tracks.recall_ppmp(tracks_test.p41(5), 'Adding a line')).status, 'draft',
  'P5w. A returned plan can be recalled');
select tracks_test.ok(
  (select bac_status = 'returned' from tracks.v_ppmp_item_status where item_id = :L51)
  and (select bac_status = 'approved' from tracks.v_ppmp_item_status where item_id = :L52),
  'P5w. ... and a recall resets no review: returned stays returned, approved stays approved');

-- ---------------------------------------------------------------------------
-- P5x. A head who sends back a line the BAC had approved cannot have it edited
-- past the BAC: returning thaws it just as withdrawing does, so the BAC's
-- approval has to go with it or the edited line would never be read.

select tracks_test.login(:CMO_ENC_AUTH::uuid);
select tracks_test.add_full_line(:L61::uuid, '80000000-0000-0000-0000-0000000041c6'::uuid);
select tracks_test.add_full_line(:L62::uuid, '80000000-0000-0000-0000-0000000041c6'::uuid);
select tracks_test.login(:CMO_HEAD::uuid);
select tracks.review_ppmp_item(:L61::uuid, 'approved');
select tracks.review_ppmp_item(:L62::uuid, 'approved');
select tracks.submit_ppmp(tracks_test.p41(6));
select tracks_test.login(:BAC::uuid);
select tracks.review_ppmp_item(:L61::uuid, 'approved');
select tracks.review_ppmp_item(:L62::uuid, 'approved');
select tracks_test.login(:CMO_HEAD::uuid);
select tracks.recall_ppmp(tracks_test.p41(6), 'One more look');
select tracks.review_ppmp_item(:L61::uuid, 'returned', 'Wrong quantity');
select tracks_test.ok(
  (select dept_status = 'returned' and bac_status = 'pending'
     from tracks.v_ppmp_item_status where item_id = :L61),
  'P5x. A head returning a BAC-approved line in a draft takes the BAC''s approval with it');
select tracks_test.login(:CMO_ENC_AUTH::uuid);
select tracks_test.eq(
  tracks_test.affected($$update tracks.ppmp_items set quantity = 2
     where id = 'e0000000-0000-0000-0000-000000000461'$$), 1,
  'P5x. ... the line can be edited');
select tracks_test.login(:CMO_HEAD::uuid);
select tracks.review_ppmp_item(:L61::uuid, 'approved');
select tracks.submit_ppmp(tracks_test.p41(6));
select tracks_test.ok(
  (select bac_pending = 1 and bac_approved = 1
     from tracks.v_ppmp_totals where ppmp_id = tracks_test.p41(6)),
  'P5x. ... and the BAC reads it again, and only it');

-- ---------------------------------------------------------------------------
-- P5y. Who. Each RPC runs as the owner, so no policy stands behind these.
-- Plan 1 is a draft, so its review is the head's; plan 4 is submitted, so its
-- review is the BAC's.

select tracks_test.login(:CHO_HEAD::uuid);
select tracks_test.refused(
  $$select tracks.review_ppmp_item('e0000000-0000-0000-0000-000000000411', 'approved')$$,
  'P5y. The CHO head cannot review a CMO line');
select tracks_test.refused(
  $$select tracks.withdraw_ppmp_item_approval('e0000000-0000-0000-0000-000000000411', 'x')$$,
  'P5y. ... or withdraw an approval on one');
select tracks_test.refused(
  format('select tracks.submit_ppmp(%L)', tracks_test.p41(1)),
  'P5y. ... or submit the CMO''s plan');
select tracks_test.refused(
  format('select tracks.recall_ppmp(%L, %L)', tracks_test.p41(4), 'x'),
  'P5y. ... or recall it');
select tracks_test.refused(
  format('select tracks.start_ppmp_update(%L, %L)', tracks_test.p41(1), 'x'),
  'P5y. ... or start its update');

select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks_test.refused(
  $$select tracks.review_ppmp_item('e0000000-0000-0000-0000-000000000441', 'approved')$$,
  'P5y. The planning administrator cannot do the BAC''s reading');
select tracks_test.refused(
  format('select tracks.return_ppmp(%L)', tracks_test.p41(4)),
  'P5y. ... or send a plan back');
select tracks_test.refused(
  format('select tracks.issue_ppmp(%L)', tracks_test.p41(4)),
  'P5y. ... or issue it');
select tracks_test.refused(
  $$select tracks.review_ppmp_item('e0000000-0000-0000-0000-000000000411', 'approved')$$,
  'P5y. ... or a head''s');
select tracks_test.refused(
  format('select tracks.submit_ppmp(%L)', tracks_test.p41(1)),
  'P5y. ... or submit');

select tracks_test.login(:SUPER_ADMIN::uuid);
select tracks_test.refused(
  $$select tracks.review_ppmp_item('e0000000-0000-0000-0000-000000000441', 'approved')$$,
  'P5y. A super administrator follows the planning administrator: not the BAC''s reading');
select tracks_test.refused(
  format('select tracks.issue_ppmp(%L)', tracks_test.p41(4)),
  'P5y. ... or issuing');
select tracks_test.refused(
  $$select tracks.review_ppmp_item('e0000000-0000-0000-0000-000000000411', 'approved')$$,
  'P5y. ... or a head''s review');
select tracks_test.refused(
  format('select tracks.submit_ppmp(%L)', tracks_test.p41(1)),
  'P5y. ... or a submission');

select tracks_test.login(:TWO_OFFICE::uuid);
select tracks_test.act_as(:CMO);
select tracks_test.refused(
  $$select tracks.review_ppmp_item('e0000000-0000-0000-0000-000000000411', 'approved')$$,
  'P5y. Encoding for the CMO, a person who heads the CHO cannot review a CMO line');
select tracks_test.act_as(:CHO);
select tracks_test.refused(
  $$select tracks.review_ppmp_item('e0000000-0000-0000-0000-000000000411', 'approved')$$,
  'P5y. ... and acting as the CHO, heading it does not follow them to the CMO');
select tracks_test.add_full_line(:L71::uuid, '80000000-0000-0000-0000-0000000041c7'::uuid);
select tracks_test.eq(
  (tracks.review_ppmp_item(:L71::uuid, 'approved')).decision, 'approved',
  'P5y. ... while on the CHO''s own line it stands');
select tracks_test.act_as(null);

select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.raises(
  $$select tracks.review_ppmp_item('00000000-0000-0000-0000-000000000000', 'approved')$$,
  'P0002', null, 'P5y. An unknown line is not found to review');
select tracks_test.raises(
  $$select tracks.withdraw_ppmp_item_approval('00000000-0000-0000-0000-000000000000', 'x')$$,
  'P0002', null, 'P5y. ... or to withdraw');
select tracks_test.raises(
  $$select tracks.submit_ppmp('00000000-0000-0000-0000-000000000000')$$,
  'P0002', null, 'P5y. An unknown plan is not found to submit');
select tracks_test.raises(
  $$select tracks.recall_ppmp('00000000-0000-0000-0000-000000000000', 'x')$$,
  'P0002', null, 'P5y. ... to recall');
select tracks_test.raises(
  $$select tracks.start_ppmp_update('00000000-0000-0000-0000-000000000000', 'x')$$,
  'P0002', null, 'P5y. ... to update');
select tracks_test.login(:BAC::uuid);
select tracks_test.raises(
  $$select tracks.return_ppmp('00000000-0000-0000-0000-000000000000')$$,
  'P0002', null, 'P5y. ... to send back');
select tracks_test.raises(
  $$select tracks.issue_ppmp('00000000-0000-0000-0000-000000000000')$$,
  'P0002', null, 'P5y. ... or to issue');
select tracks_test.logout();

select tracks_test.ok(
  (select count(*) = 7
          and bool_and(p.prosecdef)
          and bool_and(has_function_privilege('authenticated', p.oid, 'EXECUTE'))
          and not bool_or(has_function_privilege('anon', p.oid, 'EXECUTE'))
          and bool_and(p.proconfig @> array['search_path=tracks, public'])
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'tracks'
      and p.proname in ('review_ppmp_item', 'withdraw_ppmp_item_approval', 'submit_ppmp',
                        'return_ppmp', 'recall_ppmp', 'issue_ppmp', 'start_ppmp_update')),
  'P5z. All seven are SECURITY DEFINER with a fixed search_path, for authenticated and not anon');

-- ---------------------------------------------------------------------------
-- P6. The enacted budget stands beside the AIP.
--   period 2042 (approved), the CMO's documents, all accepted. Numbered by the
--   last digit of the AIP's id:
--     1  annual: PPA A (limit 200000), PPA B (limit 50000), and a heading
--     2  supplemental, one PPA (limit 100000): issued as Indicative, then updated
--     3  supplemental: refused at submission on an enacted limit
--     4  supplemental: refused at issue on an enacted limit
--     5  supplemental: no lines, only ever re-linked
--   period 2043 (closed) holds one plan, for what a closed period refuses.

\set P42     '''60000000-0000-0000-0000-000000000042'''
\set AIP42_1 '''70000000-0000-0000-0000-000000000421'''
\set PPA_42A '''80000000-0000-0000-0000-0000000042a1'''
\set PPA_42B '''80000000-0000-0000-0000-0000000042b1'''
\set HDR_42  '''80000000-0000-0000-0000-0000000042f1'''
\set PPA_42_2 '''80000000-0000-0000-0000-0000000042c2'''
\set PPA_42_3 '''80000000-0000-0000-0000-0000000042c3'''
\set PPA_42_4 '''80000000-0000-0000-0000-0000000042c4'''
\set M1 '''e0000000-0000-0000-0000-000000000421'''
\set M2 '''e0000000-0000-0000-0000-000000000422'''
\set M3 '''e0000000-0000-0000-0000-000000000423'''
\set M4 '''e0000000-0000-0000-0000-000000000424'''
\set M5 '''e0000000-0000-0000-0000-000000000425'''
\set P43     '''60000000-0000-0000-0000-000000000043'''
\set PPA_43  '''80000000-0000-0000-0000-0000000043a1'''

insert into tracks.aip_periods (id, year, title, status) values
  (:P42, 2042, 'CY 2042 Annual Investment Program', 'approved'),
  (:P43, 2043, 'CY 2043 Annual Investment Program', 'closed');
insert into tracks.aips (id, period_id, department_id, kind, status)
values (:AIP42_1, :P42, :CMO, 'annual', 'accepted'),
       ('70000000-0000-0000-0000-000000000431', :P43, :CMO, 'annual', 'accepted');
insert into tracks.aips (id, period_id, department_id, kind, supplemental_no, status)
select ('70000000-0000-0000-0000-00000000042' || n)::uuid, :P42, :CMO, 'supplemental', n - 1, 'accepted'
  from generate_series(2, 5) n;
insert into tracks.ppas (id, aip_id, department_id, row_kind, ref_code, description, sort_order,
                         amount_mooe, amount_co) values
  (:PPA_42A, :AIP42_1, :CMO, 'ppa', 'REF-42A', 'PPA 42A', 2, 150000, 50000),
  (:PPA_42B, :AIP42_1, :CMO, 'ppa', 'REF-42B', 'PPA 42B', 3, 50000, 0),
  (:PPA_42_2, '70000000-0000-0000-0000-000000000422', :CMO, 'ppa', 'REF-42-2', 'PPA 42-2', 1, 100000, 0),
  (:PPA_42_3, '70000000-0000-0000-0000-000000000423', :CMO, 'ppa', 'REF-42-3', 'PPA 42-3', 1, 100000, 0),
  (:PPA_42_4, '70000000-0000-0000-0000-000000000424', :CMO, 'ppa', 'REF-42-4', 'PPA 42-4', 1, 100000, 0),
  (:PPA_43, '70000000-0000-0000-0000-000000000431', :CMO, 'ppa', 'REF-43', 'PPA 43', 1, 100000, 0);
insert into tracks.ppas (id, aip_id, department_id, row_kind, description, sort_order)
values (:HDR_42, :AIP42_1, :CMO, 'header', 'A heading', 1);
insert into tracks.ppa_reviews (ppa_id, stage, decision)
select p.id, 'planning', 'approved' from tracks.ppas p join tracks.aips a on a.id = p.aip_id
 where a.period_id = :P42 and p.row_kind = 'ppa';
-- The closed period's plan is written straight in: a plan cannot be opened in
-- a period that is closed.
insert into tracks.ppmps (aip_id) values ('70000000-0000-0000-0000-000000000431');

select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks.open_ppmps_for_period(:P42::uuid, 'annual');
select tracks.open_ppmps_for_period(:P42::uuid, 'supplemental');
select tracks_test.logout();

create or replace function tracks_test.p42(p_n int)
returns uuid language sql stable as $$
  select id from tracks.ppmps
   where aip_id = ('70000000-0000-0000-0000-00000000042' || p_n)::uuid;
$$;
grant execute on function tracks_test.p42(int) to authenticated;

-- P6a. Who records the enactment
select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.refused(
  format('select tracks.record_budget_enactment(%L, %L, %L)', :P42::text, 'AO-X', '2042-01-01'),
  'P6a. A department head cannot record an enactment');
select tracks_test.login(:BAC::uuid);
select tracks_test.refused(
  format('select tracks.record_budget_enactment(%L, %L, %L)', :P42::text, 'AO-X', '2042-01-01'),
  'P6a. ... nor can the BAC Secretariat');
select tracks_test.login(:BUDGET::uuid);
select tracks_test.raises(
  format('select tracks.record_budget_enactment(%L, %L, %L)', :P42::text, '  ', '2042-01-01'),
  '23514', 'ordinance', 'P6a. An enactment needs an ordinance number');
select tracks_test.raises(
  format('select tracks.record_budget_enactment(%L, %L, %L)', gen_random_uuid()::text, 'AO-X', '2042-01-01'),
  'P0002', null, 'P6a. ... and a period that exists');
select tracks_test.eq(
  (tracks.record_budget_enactment(:P42::uuid, 'AO-2042-1', '2042-01-10', 'General budget')).ordinance_no,
  'AO-2042-1', 'P6a. Budget records an enactment');
select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks_test.eq(
  (tracks.record_budget_enactment(:P42::uuid, 'AO-2042-2', '2042-06-01')).ordinance_no,
  'AO-2042-2', 'P6a. ... and so does the planning administrator, who may record several in a year');
select tracks_test.login(:SUPER_ADMIN::uuid);
select tracks_test.eq(
  (tracks.record_budget_enactment(:P42::uuid, 'AO-2042-3', '2042-09-01')).ordinance_no,
  'AO-2042-3', 'P6a. ... and the super administrator follows the planning administrator');
select tracks_test.logout();
select tracks_test.ok(
  (select count(*) = 3 and bool_and(recorded_by is not null) from tracks.budget_enactments where period_id = :P42),
  'P6a. Three enactments stand, each with who recorded it');
select tracks_test.ok(
  (select count(*) = 3 from tracks.audit_logs
    where action = 'BUDGET_ENACTMENT_RECORDED' and entity_type = 'budget_enactment'),
  'P6a. Each is audited');
create temporary table p6_enactment as
select (select id from tracks.budget_enactments where ordinance_no = 'AO-2042-1') as e1,
       (select id from tracks.budget_enactments where ordinance_no = 'AO-2042-2') as e2;
grant select on p6_enactment to authenticated;

-- P6b. An adjustment
select tracks_test.login(:BUDGET::uuid);
select tracks_test.raises(
  format('select tracks.record_ppa_budget_adjustment(%L, %L, 1000, %L)', (select e1 from p6_enactment), :PPA_42A::text, '  '),
  '23514', 'reason', 'P6b. An adjustment with a blank reason is refused');
select tracks_test.raises(
  format('select tracks.record_ppa_budget_adjustment(%L, %L, -1, %L)', (select e1 from p6_enactment), :PPA_42A::text, 'Cut'),
  '23514', 'negative', 'P6b. ... a negative limit is refused');
select tracks_test.raises(
  format('select tracks.record_ppa_budget_adjustment(%L, %L, null, %L)', (select e1 from p6_enactment), :PPA_42A::text, 'Cut'),
  '23514', 'limit', 'P6b. ... and so is a missing one');
select tracks_test.raises(
  format('select tracks.record_ppa_budget_adjustment(%L, %L, 1000, %L)', (select e1 from p6_enactment), :HDR_42::text, 'Cut'),
  '23514', 'heading', 'P6b. ... a heading takes no limit');
select tracks_test.raises(
  format('select tracks.record_ppa_budget_adjustment(%L, %L, 1000, %L)', (select e1 from p6_enactment), tracks_test.p41(1)::text, 'Cut'),
  'P0002', null, 'P6b. ... nor does an id that is no PPA');
select tracks_test.raises(
  format('select tracks.record_ppa_budget_adjustment(%L, %L, 1000, %L)', (select e1 from p6_enactment), '80000000-0000-0000-0000-0000000041a1', 'Cut'),
  '23514', 'period', 'P6b. ... nor does a PPA of another period');
select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.refused(
  format('select tracks.record_ppa_budget_adjustment(%L, %L, 1000, %L)', (select e1 from p6_enactment), :PPA_42A::text, 'Cut'),
  'P6b. A department head cannot adjust a limit');
select tracks_test.login(:BUDGET::uuid);
select tracks_test.eq(
  (tracks.record_ppa_budget_adjustment((select e1 from p6_enactment), :PPA_42B::uuid, 0, 'Not funded')).enacted_limit,
  0.00::numeric, 'P6b. A limit of 0 is a limit');
select tracks_test.logout();
select tracks_test.ok(
  (select count(*) = 1 from tracks.audit_logs
    where action = 'PPA_BUDGET_ADJUSTED' and entity_type = 'ppa_budget_adjustment'
      and note = 'Not funded'),
  'P6b. An adjustment is audited, with its reason');
-- Put B back to a figure the lines below fit under.
select tracks_test.login(:BUDGET::uuid);
select tracks.record_ppa_budget_adjustment((select e1 from p6_enactment), :PPA_42B::uuid, 30000, 'Appropriated at 30000');
select tracks_test.logout();

-- P6c. Append-only
select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks_test.refused(
  $$update tracks.ppa_budget_adjustments set enacted_limit = 1$$,
  'P6c. Not even the planning administrator updates an adjustment');
select tracks_test.refused(
  $$delete from tracks.ppa_budget_adjustments$$,
  'P6c. ... or deletes one');
select tracks_test.refused(
  $$insert into tracks.ppa_budget_adjustments (enactment_id, ppa_id, enacted_limit, reason)
    select e1, '80000000-0000-0000-0000-0000000042a1', 1, 'Direct' from p6_enactment$$,
  'P6c. ... or writes one other than through the function');
select tracks_test.logout();

-- P6d. Linking
select tracks_test.login(:BUDGET::uuid);
select tracks_test.raises(
  format('select tracks.link_ppmp_enactment(%L, array[%L]::uuid[])', (select e1 from p6_enactment), tracks_test.p41(1)),
  '23514', 'period', 'P6d. A plan of another period cannot be linked');
select tracks_test.raises(
  format('select tracks.link_ppmp_enactment(%L, array[%L, %L]::uuid[])', (select e1 from p6_enactment), tracks_test.p42(5), gen_random_uuid()),
  'P0002', null, 'P6d. ... nor a plan that does not exist');
select tracks_test.raises(
  format('select tracks.link_ppmp_enactment(%L, %L::uuid[])', (select e1 from p6_enactment), '{}'),
  '23514', 'plan', 'P6d. ... nor an empty list');
select tracks_test.ok(
  (select count(*) = 0 from tracks.ppmps m join tracks.aips a on a.id = m.aip_id
    where a.period_id = :P42 and m.enactment_id is not null),
  'P6d. A refused link leaves every plan unlinked, the good one in the list included');
select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.refused(
  format('select tracks.link_ppmp_enactment(%L, array[%L]::uuid[])', (select e1 from p6_enactment), tracks_test.p42(5)),
  'P6d. A department head cannot link an ordinance');
select tracks_test.logout();

-- P6e. Plan 1: linked while a draft, then submitted
select tracks_test.login(:CMO_ENC_AUTH::uuid);
select tracks_test.add_full_line(:M1::uuid, :PPA_42A::uuid, 150000);
select tracks_test.add_full_line('e0000000-0000-0000-0000-000000000426', :PPA_42B::uuid, 20000);
select tracks_test.login(:CMO_HEAD::uuid);
select tracks.review_ppmp_item(:M1::uuid, 'approved');
select tracks.review_ppmp_item('e0000000-0000-0000-0000-000000000426', 'approved');
select tracks_test.login(:BUDGET::uuid);
select tracks_test.eq(
  tracks.link_ppmp_enactment((select e1 from p6_enactment), array[tracks_test.p42(1)]), 1,
  'P6e. Linking a plan returns how many were linked');
select tracks_test.logout();
select tracks_test.ok(
  (select limit_source = 'enacted' and limit_amount = 30000 from tracks.v_ppmp_ppa_standing
    where ppmp_id = tracks_test.p42(1) and ppa_id = :PPA_42B),
  'P6e. A linked draft is held to the enacted limit');
select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.eq((tracks.submit_ppmp(tracks_test.p42(1))).stage, 'final',
  'P6e. Submitting a linked draft stamps Final');
select tracks_test.login(:BAC::uuid);
select tracks.review_ppmp_item(:M1::uuid, 'approved');
select tracks.review_ppmp_item('e0000000-0000-0000-0000-000000000426', 'approved');
select tracks_test.eq((tracks.issue_ppmp(tracks_test.p42(1))).status, 'issued',
  'P6e. ... and the BAC issues it');
select tracks_test.logout();
select tracks_test.ok(
  (select stage = 'final' from tracks.ppmp_versions where ppmp_id = tracks_test.p42(1) and version_no = 1),
  'P6e. The issued version is a Final');

-- P6h and P6i. Adjusted after issue; the AIP itself does not move
create temporary table p6_aip_before as
select (select to_jsonb(t) from tracks.v_aip_totals t where t.aip_id = :AIP42_1) as totals,
       (select jsonb_agg(to_jsonb(p) - 'updated_at' order by p.id) from tracks.ppas p where p.aip_id = :AIP42_1) as ppas;
grant select on p6_aip_before to authenticated;
select tracks_test.login(:BUDGET::uuid);
select tracks.record_ppa_budget_adjustment((select e1 from p6_enactment), :PPA_42A::uuid, 100000, 'Appropriated at 100000');
select tracks_test.logout();
select tracks_test.ok(
  (select status = 'issued' and stage = 'final' from tracks.ppmps where id = tracks_test.p42(1)),
  'P6h. The plan stays issued');
select tracks_test.ok(
  (select over_limit and limit_amount = 100000 and programmed = 150000 and limit_source = 'enacted'
     from tracks.v_ppmp_ppa_standing where ppmp_id = tracks_test.p42(1) and ppa_id = :PPA_42A),
  'P6h. ... and its standing reports 150000 against 100000, over the limit');
select tracks_test.ok(
  (select over_limit_count = 1 from tracks.v_ppmp_totals where ppmp_id = tracks_test.p42(1)),
  'P6h. ... and the plan counts one PPA over');
select tracks_test.ok(
  (select totals = (select to_jsonb(t) from tracks.v_aip_totals t where t.aip_id = :AIP42_1)
          and ppas = (select jsonb_agg(to_jsonb(p) - 'updated_at' order by p.id) from tracks.ppas p where p.aip_id = :AIP42_1)
     from p6_aip_before),
  'P6i. The AIP''s totals and every one of its rows are as they were');

-- P6f. Plan 2: linked while submitted, so the issued version is Indicative
select tracks_test.login(:CMO_ENC_AUTH::uuid);
select tracks_test.add_full_line(:M2::uuid, :PPA_42_2::uuid, 50000);
select tracks_test.login(:CMO_HEAD::uuid);
select tracks.review_ppmp_item(:M2::uuid, 'approved');
select tracks_test.eq((tracks.submit_ppmp(tracks_test.p42(2))).stage, 'indicative',
  'P6f. With nothing linked it is stamped Indicative');
select tracks_test.login(:BUDGET::uuid);
select tracks.record_ppa_budget_adjustment((select e1 from p6_enactment), :PPA_42_2::uuid, 60000, 'Appropriated at 60000');
select tracks.link_ppmp_enactment((select e1 from p6_enactment), array[tracks_test.p42(2)]);
select tracks_test.logout();
select tracks_test.ok(
  (select stage = 'indicative' and status = 'submitted' from tracks.ppmps where id = tracks_test.p42(2)),
  'P6f. Linking does not restamp a submitted plan');
select tracks_test.ok(
  (select limit_source = 'aip' and limit_amount = 100000 from tracks.v_ppmp_ppa_standing
    where ppmp_id = tracks_test.p42(2) and ppa_id = :PPA_42_2),
  'P6f. ... and the version being read is still held to the AIP limit');
select tracks_test.login(:BAC::uuid);
select tracks.review_ppmp_item(:M2::uuid, 'approved');
select tracks_test.eq((tracks.issue_ppmp(tracks_test.p42(2))).stage, 'indicative',
  'P6f. The issued version is Indicative');
select tracks_test.login(:CMO_HEAD::uuid);
select tracks.start_ppmp_update(tracks_test.p42(2), 'The ordinance is enacted');
select tracks_test.ok(
  (select limit_source = 'enacted' and limit_amount = 60000 from tracks.v_ppmp_ppa_standing
    where ppmp_id = tracks_test.p42(2) and ppa_id = :PPA_42_2),
  'P6f. The update, a draft linked to the ordinance, is held to the enacted limit');
select tracks_test.eq((tracks.submit_ppmp(tracks_test.p42(2))).stage, 'final',
  'P6f. ... and submitting it stamps Final');
select tracks_test.logout();

-- P6j. Submission refused on an enacted limit: 50000 fits the AIP's 100000.
select tracks_test.login(:CMO_ENC_AUTH::uuid);
select tracks_test.add_full_line(:M3::uuid, :PPA_42_3::uuid, 50000);
select tracks_test.login(:CMO_HEAD::uuid);
select tracks.review_ppmp_item(:M3::uuid, 'approved');
select tracks_test.login(:BUDGET::uuid);
select tracks.record_ppa_budget_adjustment((select e1 from p6_enactment), :PPA_42_3::uuid, 30000, 'Appropriated at 30000');
select tracks.link_ppmp_enactment((select e1 from p6_enactment), array[tracks_test.p42(3)]);
select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.raises(
  format('select tracks.submit_ppmp(%L)', tracks_test.p42(3)),
  '23514', 'REF-42-3 (programmed 50000.00, limit 30000.00)',
  'P6j. Submission is refused on the enacted limit, naming the PPA and both amounts');
select tracks_test.logout();
select tracks_test.eq((select status from tracks.ppmps where id = tracks_test.p42(3)), 'draft',
  'P6j. ... and the plan stays a draft');

-- P6k. Issue refused on an enacted limit, lowered after the plan was submitted
select tracks_test.login(:CMO_ENC_AUTH::uuid);
select tracks_test.add_full_line(:M4::uuid, :PPA_42_4::uuid, 80000);
select tracks_test.login(:CMO_HEAD::uuid);
select tracks.review_ppmp_item(:M4::uuid, 'approved');
select tracks_test.login(:BUDGET::uuid);
select tracks.link_ppmp_enactment((select e1 from p6_enactment), array[tracks_test.p42(4)]);
select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.eq((tracks.submit_ppmp(tracks_test.p42(4))).stage, 'final',
  'P6k. A plan within its limit is submitted as Final');
select tracks_test.login(:BAC::uuid);
select tracks.review_ppmp_item(:M4::uuid, 'approved');
select tracks_test.login(:BUDGET::uuid);
select tracks.record_ppa_budget_adjustment((select e1 from p6_enactment), :PPA_42_4::uuid, 60000, 'Appropriated at 60000');
select tracks_test.login(:BAC::uuid);
select tracks_test.raises(
  format('select tracks.issue_ppmp(%L)', tracks_test.p42(4)),
  '23514', 'REF-42-4 (programmed 80000.00, limit 60000.00)',
  'P6k. Issue is refused on the enacted limit, naming the PPA and both amounts');
select tracks_test.logout();
select tracks_test.eq((select status from tracks.ppmps where id = tracks_test.p42(4)), 'submitted',
  'P6k. ... and the plan stays submitted');

-- P6g. Re-linking records the ordinance it replaced
select tracks_test.login(:BUDGET::uuid);
select tracks.link_ppmp_enactment((select e1 from p6_enactment), array[tracks_test.p42(5)]);
select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks_test.eq(
  tracks.link_ppmp_enactment((select e2 from p6_enactment), array[tracks_test.p42(5)]), 1,
  'P6g. A plan is re-linked to a later ordinance');
select tracks_test.eq(
  tracks.link_ppmp_enactment((select e2 from p6_enactment), array[tracks_test.p42(5)]), 0,
  'P6g. ... and linking what is already linked changes nothing');
select tracks_test.logout();
select tracks_test.ok(
  (select enactment_id = (select e2 from p6_enactment) from tracks.ppmps where id = tracks_test.p42(5)),
  'P6g. The plan holds the one link');
select tracks_test.ok(
  (select count(*) = 2
      and count(*) filter (where old_values ->> 'enactment_id' is null
                             and new_values ->> 'enactment_id' = (select e1::text from p6_enactment)) = 1
      and count(*) filter (where old_values ->> 'enactment_id' = (select e1::text from p6_enactment)
                             and new_values ->> 'enactment_id' = (select e2::text from p6_enactment)) = 1
     from tracks.audit_logs
    where action = 'PPMP_ENACTMENT_LINKED' and entity_type = 'ppmp' and entity_id = tracks_test.p42(5)),
  'P6g. Each link is audited, and the second holds the old ordinance and the new');

-- P6l. A closed period takes none of the three
select tracks_test.login(:BUDGET::uuid);
select tracks_test.raises(
  format('select tracks.record_budget_enactment(%L, %L, %L)', :P43::text, 'AO-2043-1', '2043-01-01'),
  '23514', 'closed', 'P6l. No enactment is recorded in a closed period');
select tracks_test.logout();
insert into tracks.budget_enactments (id, period_id, ordinance_no, enacted_on)
values ('c0000000-0000-0000-0000-000000000431', :P43, 'AO-2043-1', '2043-01-01');
select tracks_test.login(:BUDGET::uuid);
select tracks_test.raises(
  format('select tracks.record_ppa_budget_adjustment(%L, %L, 1000, %L)', 'c0000000-0000-0000-0000-000000000431', :PPA_43::text, 'Cut'),
  '23514', 'closed', 'P6l. ... no adjustment is recorded in one');
select tracks_test.raises(
  format('select tracks.link_ppmp_enactment(%L, array[%L]::uuid[])', 'c0000000-0000-0000-0000-000000000431',
         (select id from tracks.ppmps where aip_id = '70000000-0000-0000-0000-000000000431')),
  '23514', 'closed', 'P6l. ... and no plan is linked in one');
select tracks_test.logout();

select tracks_test.ok(
  (select count(*) = 3
     and bool_and(prosecdef)
     and bool_and(has_function_privilege('authenticated', p.oid, 'EXECUTE'))
     and not bool_or(has_function_privilege('anon', p.oid, 'EXECUTE'))
     and bool_and(p.proconfig @> array['search_path=tracks, public'])
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'tracks'
      and p.proname in ('record_budget_enactment', 'record_ppa_budget_adjustment', 'link_ppmp_enactment')),
  'P6z. All three are SECURITY DEFINER with a fixed search_path, for authenticated and not anon');

-- ---------------------------------------------------------------------------
-- P7. Rebuilding the demo year reaches nothing outside it.
--   Plants a plan and an enactment in the demo year, and an adjustment on a
--   demo PPA recorded under a REAL period's enactment. The last would survive
--   a delete that found adjustments only through the demo year's enactments,
--   and would then block deleting the demo document it points at.

select quote_literal(p.id) as "DEMO_PPA7"
  from tracks.ppas p where p.aip_id = :DEMO_AIP and p.row_kind = 'ppa'
 order by p.sort_order limit 1 \gset

insert into tracks.ppmps (aip_id) values (:DEMO_AIP) on conflict (aip_id) do nothing;
select quote_literal(id) as "DEMO_PLAN7" from tracks.ppmps where aip_id = :DEMO_AIP \gset
insert into tracks.ppmp_items (ppmp_id, aip_id, ppa_id, department_id, description,
                               procurement_type, quantity, unit, unit_cost, sort_order)
select :DEMO_PLAN7, :DEMO_AIP, :DEMO_PPA7, :CHO, 'Demo line planted for the scoping test',
       'goods', 1, 'lot', 1000, 99
 where not exists (select 1 from tracks.ppmp_items where ppmp_id = :DEMO_PLAN7);
insert into tracks.budget_enactments (period_id, ordinance_no, enacted_on)
select :DEMO_PERIOD, 'AO-DEMO-7', current_date
 where not exists (select 1 from tracks.budget_enactments where ordinance_no = 'AO-DEMO-7');
insert into tracks.budget_enactments (period_id, ordinance_no, enacted_on)
values (:P36, 'AO-REAL-7', '2036-02-01');
select quote_literal(id) as "REAL_ENACT7" from tracks.budget_enactments where ordinance_no = 'AO-REAL-7' \gset
insert into tracks.ppa_budget_adjustments (enactment_id, ppa_id, enacted_limit, reason)
values (:REAL_ENACT7, :DEMO_PPA7, 500, 'Recorded under a real ordinance');

create temporary table demo_scope_baseline as
select
  (select count(*) from tracks.ppmps m join tracks.aips a on a.id = m.aip_id
    join tracks.aip_periods per on per.id = a.period_id where not per.is_demo)      as ppmps,
  (select count(*) from tracks.ppmp_items i join tracks.aips a on a.id = i.aip_id
    join tracks.aip_periods per on per.id = a.period_id where not per.is_demo)      as items,
  (select count(*) from tracks.ppmp_item_reviews r join tracks.ppmp_items i on i.id = r.item_id
    join tracks.aips a on a.id = i.aip_id
    join tracks.aip_periods per on per.id = a.period_id where not per.is_demo)      as reviews,
  (select count(*) from tracks.ppmp_versions v join tracks.ppmps m on m.id = v.ppmp_id
    join tracks.aips a on a.id = m.aip_id
    join tracks.aip_periods per on per.id = a.period_id where not per.is_demo)      as versions,
  (select count(*) from tracks.budget_enactments e
    join tracks.aip_periods per on per.id = e.period_id where not per.is_demo)      as enactments,
  (select count(*) from tracks.ppa_budget_adjustments x join tracks.ppas p on p.id = x.ppa_id
    join tracks.aips a on a.id = p.aip_id
    join tracks.aip_periods per on per.id = a.period_id where not per.is_demo)      as adjustments;
grant select on demo_scope_baseline to authenticated;

select tracks_test.ok(
  (select ppmps > 0 and items > 0 and enactments > 0 from demo_scope_baseline),
  'P7a. Control: there are real plans, lines and enactments beside the demo ones');

select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks.rebuild_demo_data();
select tracks_test.logout();

select tracks_test.ok(
  (select count(*) from tracks.ppmps m join tracks.aips a on a.id = m.aip_id
    join tracks.aip_periods per on per.id = a.period_id where not per.is_demo)
    = (select ppmps from demo_scope_baseline)
  and (select count(*) from tracks.ppmp_items i join tracks.aips a on a.id = i.aip_id
    join tracks.aip_periods per on per.id = a.period_id where not per.is_demo)
    = (select items from demo_scope_baseline)
  and (select count(*) from tracks.ppmp_item_reviews r join tracks.ppmp_items i on i.id = r.item_id
    join tracks.aips a on a.id = i.aip_id
    join tracks.aip_periods per on per.id = a.period_id where not per.is_demo)
    = (select reviews from demo_scope_baseline)
  and (select count(*) from tracks.ppmp_versions v join tracks.ppmps m on m.id = v.ppmp_id
    join tracks.aips a on a.id = m.aip_id
    join tracks.aip_periods per on per.id = a.period_id where not per.is_demo)
    = (select versions from demo_scope_baseline),
  'P7b. A rebuild moves no real plan, line, review or issued version');
select tracks_test.ok(
  (select count(*) from tracks.budget_enactments e
    join tracks.aip_periods per on per.id = e.period_id where not per.is_demo)
    = (select enactments from demo_scope_baseline)
  and (select count(*) from tracks.ppa_budget_adjustments x join tracks.ppas p on p.id = x.ppa_id
    join tracks.aips a on a.id = p.aip_id
    join tracks.aip_periods per on per.id = a.period_id where not per.is_demo)
    = (select adjustments from demo_scope_baseline)
  and exists (select 1 from tracks.budget_enactments where id = :REAL_ENACT7),
  'P7c. ... nor a real enactment or the adjustments recorded under one');
select tracks_test.ok(
  not exists (select 1 from tracks.ppmps where id = :DEMO_PLAN7)
  and not exists (select 1 from tracks.budget_enactments where ordinance_no = 'AO-DEMO-7'),
  'P7d. The demo plan and the demo enactment are gone');
select tracks_test.eq(
  (select count(*) from tracks.ppa_budget_adjustments where ppa_id = :DEMO_PPA7), 0::bigint,
  'P7e. An adjustment on a demo PPA under a real enactment is cleared, so the demo document can be deleted');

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
-- P12. The PPAs an ordinance can set a limit on
select tracks_test.login('99999999-0000-0000-0000-000000000009'::uuid);
select tracks_test.ok(
  (select aip_limit = 150000 and current_limit = 120000 and current_ordinance_no is not null
     from tracks.v_enactable_ppas where ppa_id = :PPA_A)
  and not exists (select 1 from tracks.v_enactable_ppas where ppa_id = :H1)
  and not exists (select 1 from tracks.v_enactable_ppas where ppa_id = :PPA_B),
  'P12a. An approved PPA stands with its AIP limit (MOOE + CO) and a latest ordinance''s figure; a heading and an unapproved PPA do not');
select tracks_test.logout();

-- P12b. Which ordinance's figure is "latest": date enacted, then when it was
-- recorded, then id.
insert into tracks.budget_enactments (id, period_id, ordinance_no, enacted_on) values
  ('c0000000-0000-0000-0000-0000000012a1', :P36, 'AO-12-A', '2036-12-01'),
  ('c0000000-0000-0000-0000-0000000012b1', :P36, 'AO-12-B', '2036-12-01');
insert into tracks.ppa_budget_adjustments (id, enactment_id, ppa_id, enacted_limit, reason, recorded_at) values
  ('c1000000-0000-0000-0000-0000000012a1', 'c0000000-0000-0000-0000-0000000012a1', :PPA_A, 111, 'P12b first', '2036-12-02 10:00+00');
select tracks_test.login('99999999-0000-0000-0000-000000000009'::uuid);
select tracks_test.ok(
  (select current_limit = 111 and current_ordinance_no = 'AO-12-A'
     from tracks.v_enactable_ppas where ppa_id = :PPA_A),
  'P12b. A later date of enactment wins over an earlier ordinance, whenever it was recorded');
select tracks_test.logout();
insert into tracks.ppa_budget_adjustments (id, enactment_id, ppa_id, enacted_limit, reason, recorded_at) values
  ('c1000000-0000-0000-0000-0000000012b1', 'c0000000-0000-0000-0000-0000000012b1', :PPA_A, 222, 'P12b second', '2036-12-02 11:00+00');
select tracks_test.login('99999999-0000-0000-0000-000000000009'::uuid);
select tracks_test.ok(
  (select current_limit = 222 and current_ordinance_no = 'AO-12-B'
     from tracks.v_enactable_ppas where ppa_id = :PPA_A),
  'P12b. ... on the same date the one recorded later wins');
select tracks_test.logout();
insert into tracks.ppa_budget_adjustments (id, enactment_id, ppa_id, enacted_limit, reason, recorded_at) values
  ('c1000000-0000-0000-0000-0000000012b2', 'c0000000-0000-0000-0000-0000000012b1', :PPA_A, 333, 'P12b tie', '2036-12-02 11:00+00');
select tracks_test.login('99999999-0000-0000-0000-000000000009'::uuid);
select tracks_test.ok(
  (select current_limit = 333 from tracks.v_enactable_ppas where ppa_id = :PPA_A),
  'P12b. ... and at the same moment the higher id wins');
select tracks_test.logout();

-- ---------------------------------------------------------------------------
-- P13. The city's plans, totalled per office.
--   Period 2044 (approved): CMO and CHO annual plans, and a CMO plan for a
--   statutory fund. The fund's plan is the one that must never reach the
--   annual row.

\set P44      '''60000000-0000-0000-0000-000000000044'''
\set AIP44_CMO  '''70000000-0000-0000-0000-000000000441'''
\set AIP44_CHO  '''70000000-0000-0000-0000-000000000442'''
\set AIP44_FUND '''70000000-0000-0000-0000-000000000443'''
\set PPA44_CMO  '''80000000-0000-0000-0000-0000000044a1'''
\set PPA44_CHO  '''80000000-0000-0000-0000-0000000044a2'''
\set PPA44_FUND '''80000000-0000-0000-0000-0000000044a3'''

insert into tracks.aip_periods (id, year, title, status)
values (:P44, 2044, 'CY 2044 Annual Investment Program', 'approved');
insert into tracks.aips (id, period_id, department_id, kind, status) values
  (:AIP44_CMO, :P44, 'd0000000-0000-0000-0000-000000000001', 'annual', 'accepted'),
  (:AIP44_CHO, :P44, 'd0000000-0000-0000-0000-000000000003', 'annual', 'accepted');
insert into tracks.aips (id, period_id, department_id, kind, fund_id, status)
select :AIP44_FUND, :P44, 'd0000000-0000-0000-0000-000000000001', 'annual', id, 'accepted'
  from tracks.statutory_funds order by code limit 1;
insert into tracks.ppas (id, aip_id, department_id, row_kind, description, sort_order,
                         amount_ps, amount_mooe, amount_fe, amount_co) values
  (:PPA44_CMO,  :AIP44_CMO,  'd0000000-0000-0000-0000-000000000001', 'ppa', 'P13 CMO',  1, 0, 900000, 0, 0),
  (:PPA44_CHO,  :AIP44_CHO,  'd0000000-0000-0000-0000-000000000003', 'ppa', 'P13 CHO',  1, 0, 900000, 0, 0),
  (:PPA44_FUND, :AIP44_FUND, 'd0000000-0000-0000-0000-000000000001', 'ppa', 'P13 FUND', 1, 0, 900000, 0, 0);
insert into tracks.ppa_reviews (ppa_id, stage, decision)
select id, 'planning', 'approved' from tracks.ppas where aip_id in (:AIP44_CMO, :AIP44_CHO, :AIP44_FUND);
select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks.open_ppmp(:AIP44_CMO::uuid);
select tracks.open_ppmp(:AIP44_CHO::uuid);
select tracks.open_ppmp(:AIP44_FUND::uuid);
select tracks_test.logout();
-- CMO: two lines, 1000 and 2500.50. CHO: one line, 400. Fund: one line, 70000.
insert into tracks.ppmp_items (ppmp_id, aip_id, ppa_id, department_id, description,
                               procurement_type, quantity, unit, unit_cost, sort_order)
select m.id, m.aip_id, p.id, p.department_id, v.d, 'goods', 1, 'lot', v.c, v.s
  from (values (:AIP44_CMO::uuid,  'P13 a',  1000.00, 1),
               (:AIP44_CMO::uuid,  'P13 b',  2500.50, 2),
               (:AIP44_CHO::uuid,  'P13 c',   400.00, 1),
               (:AIP44_FUND::uuid, 'P13 d', 70000.00, 1)) v(aip, d, c, s)
  join tracks.ppmps m on m.aip_id = v.aip
  join tracks.ppas p on p.aip_id = v.aip;

select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks_test.ok(
  (select total = 3500.50 and line_count = 2 and plan_count = 1
     from tracks.v_ppmp_period_totals
    where period_id = :P44 and kind = 'annual' and fund_id is null
      and department_id = 'd0000000-0000-0000-0000-000000000001')
  and (select total = 400 and line_count = 1 and plan_count = 1
     from tracks.v_ppmp_period_totals
    where period_id = :P44 and kind = 'annual' and fund_id is null
      and department_id = 'd0000000-0000-0000-0000-000000000003'),
  'P13a. An office''s total, lines and plans are the figures its plans hold');
select tracks_test.ok(
  (select count(*) = 1 from tracks.v_ppmp_period_totals
    where period_id = :P44 and kind = 'annual' and fund_id is null and is_city)
  and (select t.total = s.total and t.line_count = s.line_count and t.plan_count = s.plan_count
         and t.total = 3900.50
         and t.department_id is null
       from tracks.v_ppmp_period_totals t,
            lateral (select sum(total) as total, sum(line_count) as line_count,
                            sum(plan_count) as plan_count
                       from tracks.v_ppmp_period_totals o
                      where o.period_id = t.period_id and o.kind = t.kind
                        and o.fund_id is not distinct from t.fund_id
                        and not o.is_city) s
        where t.period_id = :P44 and t.kind = 'annual' and t.fund_id is null and t.is_city),
  'P13a. ... and the city row of a document is one row, equal to the sum of its offices');
select tracks_test.ok(
  (select count(*) = 1 from tracks.v_ppmp_period_totals
    where period_id = :P44 and fund_id is not null and is_city and total = 70000)
  and (select count(*) = 1 from tracks.v_ppmp_period_totals
    where period_id = :P44 and fund_id is not null and not is_city
      and department_id = 'd0000000-0000-0000-0000-000000000001' and total = 70000),
  'P13b. A statutory fund''s plan stands as its own document with its own city row');
select tracks_test.ok(
  (select total = 3500.50 from tracks.v_ppmp_period_totals
    where period_id = :P44 and kind = 'annual' and fund_id is null
      and department_id = 'd0000000-0000-0000-0000-000000000001')
  and not exists (select 1 from tracks.v_ppmp_period_totals
    where period_id = :P44 and fund_id is null and is_city and total <> 3900.50),
  'P13b. ... and its money is absent from the annual row of the same office and period');
select tracks_test.logout();

-- The rebuild above emptied the demo year's plans, so one is planted for the
-- control to find. The control reads as the superuser, who is not subject to
-- the demo predicate.
select quote_literal(a.id) as "DEMO_AIP13", quote_literal(a.period_id) as "DEMO_PERIOD13"
  from tracks.aips a join tracks.aip_periods per on per.id = a.period_id
 where per.is_demo and a.status = 'accepted' order by a.created_at, a.id limit 1 \gset
insert into tracks.ppmps (aip_id) values (:DEMO_AIP13) on conflict (aip_id) do nothing;
insert into tracks.ppmp_items (ppmp_id, aip_id, ppa_id, department_id, description,
                               procurement_type, quantity, unit, unit_cost, sort_order)
select m.id, m.aip_id, p.id, p.department_id, 'Demo line for P13c', 'goods', 1, 'lot', 1000, 1
  from tracks.ppmps m join tracks.ppas p on p.aip_id = m.aip_id and p.row_kind = 'ppa'
 where m.aip_id = :DEMO_AIP13 order by p.sort_order limit 1;
select tracks_test.ok(
  (select count(*) > 0 from tracks.v_ppmp_period_totals where period_id = :DEMO_PERIOD13),
  'P13c. Control: the demo period has totals');
select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks.set_demo_mode(false);
select tracks_test.eq(
  (select count(*) from tracks.v_ppmp_period_totals where period_id = :DEMO_PERIOD13), 0::bigint,
  'P13c. With demo mode off, the demo period has no totals, city row included');
select tracks_test.logout();

-- ---------------------------------------------------------------------------
-- P14. Figures that cannot blank the year, and the lock that holds a signature.
--   Period 2045: an annual document and four supplementals of the CMO's, so each
--   check has a plan of its own and the head and encoder already provisioned.

\set P45 '''60000000-0000-0000-0000-000000000045'''
\set AIP45_1 '''70000000-0000-0000-0000-000000000451'''
\set AIP45_2 '''70000000-0000-0000-0000-000000000452'''
\set AIP45_3 '''70000000-0000-0000-0000-000000000453'''
\set AIP45_4 '''70000000-0000-0000-0000-000000000454'''
\set AIP45_5 '''70000000-0000-0000-0000-000000000455'''
\set PPA45_1A '''80000000-0000-0000-0000-0000000451a1'''
\set PPA45_1B '''80000000-0000-0000-0000-0000000451b1'''
\set PPA45_2 '''80000000-0000-0000-0000-000000045201'''
\set PPA45_3 '''80000000-0000-0000-0000-000000045301'''
\set PPA45_4 '''80000000-0000-0000-0000-000000045401'''
\set PPA45_5 '''80000000-0000-0000-0000-000000045501'''
\set EN45 '''c0000000-0000-0000-0000-000000000450'''

insert into tracks.aip_periods (id, year, title, status)
values (:P45, 2045, 'CY 2045 Annual Investment Program', 'approved');
insert into tracks.aips (id, period_id, department_id, kind, supplemental_no, status) values
  (:AIP45_1, :P45, :CMO, 'annual', null, 'accepted'),
  (:AIP45_2, :P45, :CMO, 'supplemental', 1, 'accepted'),
  (:AIP45_3, :P45, :CMO, 'supplemental', 2, 'accepted'),
  (:AIP45_4, :P45, :CMO, 'supplemental', 3, 'accepted'),
  (:AIP45_5, :P45, :CMO, 'supplemental', 4, 'accepted');
insert into tracks.ppas (id, aip_id, department_id, row_kind, description, sort_order,
                         amount_ps, amount_mooe, amount_fe, amount_co) values
  (:PPA45_1A, :AIP45_1, :CMO, 'ppa', 'P14 large A', 1, 0, 90000000000000, 0, 0),
  (:PPA45_1B, :AIP45_1, :CMO, 'ppa', 'P14 large B', 2, 0, 90000000000000, 0, 0),
  (:PPA45_2,  :AIP45_2, :CMO, 'ppa', 'P15 signature', 1, 0, 900000, 0, 0),
  (:PPA45_3,  :AIP45_3, :CMO, 'ppa', 'P16 insert race', 1, 0, 900000, 0, 0),
  (:PPA45_4,  :AIP45_4, :CMO, 'ppa', 'P16 update race', 1, 0, 900000, 0, 0),
  (:PPA45_5,  :AIP45_5, :CMO, 'ppa', 'P17 line numbers', 1, 0, 900000, 0, 0);
insert into tracks.ppa_reviews (ppa_id, stage, decision)
select id, 'planning', 'approved' from tracks.ppas
 where aip_id in (:AIP45_1, :AIP45_2, :AIP45_3, :AIP45_4, :AIP45_5);
insert into tracks.budget_enactments (id, period_id, ordinance_no, enacted_on)
values (:EN45, :P45, 'AO-2045-1', '2045-01-10');

select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks.open_ppmp(:AIP45_1::uuid);
select tracks.open_ppmp(:AIP45_2::uuid);
select tracks.open_ppmp(:AIP45_3::uuid);
select tracks.open_ppmp(:AIP45_4::uuid);
select tracks.open_ppmp(:AIP45_5::uuid);
select tracks_test.logout();

create or replace function tracks_test.p45(p_n int)
returns uuid language sql stable as $$
  select id from tracks.ppmps
   where aip_id = ('70000000-0000-0000-0000-00000000045' || p_n)::uuid;
$$;
grant execute on function tracks_test.p45(int) to authenticated;

-- A read that raises must fail the one test, not vanish from the results: an
-- error at the psql level records nothing, which reads as one test fewer.
create or replace function tracks_test.reads_as(p_sql text, p_expected text, p_description text)
returns void language plpgsql as $$
declare v_actual text;
begin
  execute p_sql into v_actual;
  insert into tracks_test.results (description, passed, detail)
  values (p_description, v_actual is not distinct from p_expected,
          case when v_actual is distinct from p_expected
               then format('expected %s, got %s', p_expected, v_actual) end);
exception when others then
  insert into tracks_test.results (description, passed, detail)
  values (p_description, false, format('raised %s: %s', sqlstate, sqlerrm));
end $$;
grant execute on function tracks_test.reads_as(text, text, text) to authenticated;

-- P14a. A plan with no lines still reads to two decimals. The screens and the
-- printed form take these strings as the database sends them.
select tracks_test.reads_as(
  format('select total::text from tracks.v_ppmp_totals where ppmp_id = %L', tracks_test.p45(5)),
  '0.00', 'P14a. A plan with no lines totals 0.00, to two decimals');
select tracks_test.reads_as(
  format('select programmed::text || '' / '' || remaining::text from tracks.v_ppmp_ppa_standing where ppmp_id = %L',
         tracks_test.p45(5)),
  '0.00 / 900000.00', 'P14a. ... and a PPA with no lines stands at 0.00 programmed, all of it remaining');

-- P14b. The cap on a line, and the cap on a limit.
select tracks_test.raises(
  format('select tracks_test.add_full_line(gen_random_uuid(), %L, 60000000000000)', :PPA45_1A),
  '23514', 'ppmp_items_amount_cap', 'P14b. A line of 60 trillion pesos is refused by the cap');
select tracks_test.raises(
  format('select tracks_test.add_full_line(gen_random_uuid(), %L, 1000000000000.01)', :PPA45_1A),
  '23514', 'ppmp_items_amount_cap', 'P14b. ... and so is one centavo over a trillion');
select tracks_test.raises(
  format($$insert into tracks.ppa_budget_adjustments (enactment_id, ppa_id, enacted_limit, reason)
           values (%L, %L, 1000000000000.01, 'P14b')$$, :EN45, :PPA45_1A),
  '23514', 'ppa_budget_adjustments_limit_cap', 'P14b. An enacted limit over a trillion is refused by the cap');
select tracks_test.reads_as(
  format($$with a as (insert into tracks.ppa_budget_adjustments (enactment_id, ppa_id, enacted_limit, reason)
           values (%L, %L, 1000000000000, 'P14b') returning enacted_limit)
           select enacted_limit::text from a$$, :EN45, :PPA45_2),
  '1000000000000.00', 'P14b. ... and one of exactly a trillion stands');
delete from tracks.ppa_budget_adjustments where enactment_id = :EN45;

-- P14c. 120 lines at the cap come to 120 trillion, beyond numeric(16,2). Nothing
-- may raise: the period's plan list is one query, so one raise blanks the year.
select tracks_test.add_full_line(gen_random_uuid(),
         case when n <= 90 then :PPA45_1A::uuid else :PPA45_1B::uuid end, 1000000000000)
  from generate_series(1, 120) n;
select tracks_test.reads_as(
  format('select total::text from tracks.v_ppmp_totals where ppmp_id = %L', tracks_test.p45(1)),
  '120000000000000.00', 'P14c. A plan''s total past numeric(16,2) reads, in full');
select tracks_test.reads_as(
  format($$select programmed::text || ' / ' || remaining::text || ' / ' || over_limit::text
             from tracks.v_ppmp_ppa_standing where ppa_id = %L$$, :PPA45_1A),
  '90000000000000.00 / 0.00 / false', 'P14c. ... a PPA''s standing reads');
select tracks_test.reads_as(
  format($$select total::text from tracks.v_ppmp_period_totals
            where period_id = %L and kind = 'annual' and fund_id is null and is_city$$, :P45),
  '120000000000000.00', 'P14c. ... and so does the city''s figure');
select tracks_test.login(:CMO_ENC_AUTH::uuid);
select tracks_test.reads_as(
  format('select count(total)::text from tracks.v_ppmp_totals where period_id = %L', :P45),
  '5', 'P14c. ... and the whole period''s plan list still reads for an encoder');
select tracks_test.logout();

-- P14d. Rebuilt views keep what they were built with.
select tracks_test.ok(
  (select bool_and('security_invoker=true' = any (c.reloptions)) and count(*) = 3
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'tracks'
      and c.relname in ('v_ppmp_ppa_standing', 'v_ppmp_totals', 'v_ppmp_period_totals')),
  'P14d. The three rebuilt views are security_invoker');
select tracks_test.ok(
  (select bool_and(has_table_privilege('authenticated', 'tracks.' || v, 'SELECT')
                   and not has_table_privilege('authenticated', 'tracks.' || v, 'INSERT')
                   and not has_table_privilege('authenticated', 'tracks.' || v, 'UPDATE')
                   and not has_table_privilege('authenticated', 'tracks.' || v, 'DELETE'))
     from unnest(array['v_ppmp_ppa_standing', 'v_ppmp_totals', 'v_ppmp_period_totals']) v),
  'P14d. ... and authenticated may read them and do nothing else');

-- P14e. And the plan can go the whole way at that size.
insert into tracks.ppmp_item_reviews (item_id, stage, decision)
select id, 'department', 'approved' from tracks.ppmp_items where ppmp_id = tracks_test.p45(1);
select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.reads_as(
  format('select (tracks.submit_ppmp(%L)).status', tracks_test.p45(1)),
  'submitted', 'P14e. A plan past numeric(16,2) can be submitted');
select tracks_test.logout();
insert into tracks.ppmp_item_reviews (item_id, stage, decision)
select id, 'bac', 'approved' from tracks.ppmp_items where ppmp_id = tracks_test.p45(1);
select tracks_test.login(:BAC_AUTH::uuid);
select tracks_test.reads_as(
  format('select (tracks.issue_ppmp(%L)).status', tracks_test.p45(1)),
  'issued', 'P14e. ... and issued');
select tracks_test.logout();
select tracks_test.reads_as(
  format($$select snapshot ->> 'total' from tracks.ppmp_versions where ppmp_id = %L$$, tracks_test.p45(1)),
  '120000000000000.00', 'P14e. ... with the whole figure in the snapshot');

-- ---------------------------------------------------------------------------
-- P15. Issuing needs the head's signature as well as the BAC's.
--   The second line is planted while logged out, standing for a write that got
--   in behind the signature: submitted, read by the BAC, unsigned by the head.
\set L45_2A '''e0000000-0000-0000-0000-000000004521'''
\set L45_2B '''e0000000-0000-0000-0000-000000004522'''
select tracks_test.add_full_line(:L45_2A::uuid, :PPA45_2::uuid);
insert into tracks.ppmp_item_reviews (item_id, stage, decision)
values (:L45_2A, 'department', 'approved');
select tracks_test.login(:CMO_HEAD::uuid);
select tracks.submit_ppmp(tracks_test.p45(2));
select tracks_test.logout();
select tracks_test.add_full_line(:L45_2B::uuid, :PPA45_2::uuid);
update tracks.ppmp_items set sort_order = 60 where id = :L45_2B;
insert into tracks.ppmp_item_reviews (item_id, stage, decision)
values (:L45_2A, 'bac', 'approved'), (:L45_2B, 'bac', 'approved');
select tracks_test.login(:BAC_AUTH::uuid);
select tracks_test.raises(
  format('select tracks.issue_ppmp(%L)', tracks_test.p45(2)),
  '23514', '1 line(s) are not approved by the department head (line no. 2)',
  'P15a. A plan with a line the head has not approved cannot be issued, and the refusal names it');
select tracks_test.logout();
select tracks_test.eq(
  (select status from tracks.ppmps where id = tracks_test.p45(2)), 'submitted',
  'P15a. ... and it stays submitted');

-- ---------------------------------------------------------------------------
-- P16. Two sessions at once. The first holds its transaction open; the second
-- starts while it is open and is judged once it has committed. A policy cannot
-- see that commit, because its stable functions read the statement's snapshot.

create extension if not exists dblink schema tracks_test;

-- Runs p_holder_sql in a transaction as one person, starts p_writer_sql as
-- another, waits until that writer is blocked or done, then commits the first.
-- Returns 'ok' or the writer's error.
create or replace function tracks_test.race(
  p_holder uuid, p_holder_sql text, p_writer uuid, p_writer_sql text)
returns text language plpgsql as $$
declare
  v_base text := format('dbname=%s port=%s host=%s', current_database(),
                        current_setting('port'), split_part(current_setting('unix_socket_directories'), ',', 1));
  v_result text;
  v_rows int;
  v_i int;
begin
  perform tracks_test.dblink_connect('race_h', v_base || ' application_name=tracks_race_h');
  perform tracks_test.dblink_connect('race_w', v_base || ' application_name=tracks_race_w');
  perform * from tracks_test.dblink('race_h', format('select tracks_test.login(%L::uuid)', p_holder)) as t(r text);
  perform * from tracks_test.dblink('race_w', format('select tracks_test.login(%L::uuid)', p_writer)) as t(r text);
  perform tracks_test.dblink_exec('race_h', 'begin');
  perform * from tracks_test.dblink('race_h', p_holder_sql) as t(r text);
  perform tracks_test.dblink_send_query('race_w', p_writer_sql);

  for v_i in 1..100 loop
    perform pg_stat_clear_snapshot();
    exit when tracks_test.dblink_is_busy('race_w') = 0;
    exit when exists (select 1 from pg_stat_activity
                       where application_name = 'tracks_race_w' and wait_event_type = 'Lock');
    perform pg_sleep(0.05);
  end loop;

  perform tracks_test.dblink_exec('race_h', 'commit');

  select count(*) into v_rows
    from tracks_test.dblink_get_result('race_w', false) as t(r text);
  v_result := case when v_rows > 0 then 'ok'
                   else tracks_test.dblink_error_message('race_w') end;
  perform * from tracks_test.dblink_get_result('race_w', false) as t(r text);
  perform tracks_test.dblink_disconnect('race_h');
  perform tracks_test.dblink_disconnect('race_w');
  return v_result;
exception when others then
  -- A connection left open would make every later race fail on its name.
  perform tracks_test.dblink_disconnect(c)
     from unnest(tracks_test.dblink_get_connections()) c;
  raise;
end $$;

-- P16a. A line started before the head's submission commits does not land after it.
\set L45_3A '''e0000000-0000-0000-0000-000000004531'''
select tracks_test.add_full_line(:L45_3A::uuid, :PPA45_3::uuid);
insert into tracks.ppmp_item_reviews (item_id, stage, decision)
values (:L45_3A, 'department', 'approved');
select tracks_test.reads_as(
  format('select tracks_test.race(%L, %L, %L, %L) like %L',
    :CMO_HEAD,
    format('select tracks.submit_ppmp(%L)', tracks_test.p45(3)),
    :CMO_ENC_AUTH,
    format($q$select (tracks.insert_ppmp_item(%L, %L, null, null,
             '{"description":"Landed late","procurement_type":"goods","quantity":1,"unit":"pc","unit_cost":10}'::jsonb)).id::text$q$,
           tracks_test.p45(3), :PPA45_3),
    '%This plan is locked%'),
  'true', 'P16a. An insert racing the submission is refused once the submission commits');
select tracks_test.eq(
  (select count(*) from tracks.ppmp_items where ppmp_id = tracks_test.p45(3)), 1::bigint,
  'P16a. ... and nothing landed in the submitted plan');

-- P16b. A control, and the order that could deadlock in reverse.
\set L45_4A '''e0000000-0000-0000-0000-000000004541'''
\set L45_4B '''e0000000-0000-0000-0000-000000004542'''
\set L45_4C '''e0000000-0000-0000-0000-000000004543'''
select tracks_test.add_full_line(:L45_4A::uuid, :PPA45_4::uuid);
select tracks_test.add_full_line(:L45_4B::uuid, :PPA45_4::uuid);
select tracks_test.add_full_line(:L45_4C::uuid, :PPA45_4::uuid);
select tracks_test.reads_as(
  format('select tracks_test.race(%L, %L, %L, %L)',
    :CMO_HEAD,
    format($q$select tracks.review_ppmp_item(%L, 'approved')$q$, :L45_4B),
    :CMO_ENC_AUTH,
    format($q$update tracks.ppmp_items set description = 'Edited beside it' where id = %L returning id::text$q$, :L45_4A)),
  'ok', 'P16b. An edit waiting on the head''s approval of ANOTHER line goes through afterwards');
select tracks_test.eq(
  (select description from tracks.ppmp_items where id = :L45_4A), 'Edited beside it',
  'P16b. ... and its change stands');
select tracks_test.reads_as(
  format('select tracks_test.race(%L, %L, %L, %L)',
    :CMO_ENC_AUTH,
    format($q$update tracks.ppmp_items set description = 'Edited first' where id = %L$q$, :L45_4C),
    :CMO_HEAD,
    format($q$select (tracks.review_ppmp_item(%L, 'approved')).decision$q$, :L45_4C)),
  'ok', 'P16b. A head approving a line mid-edit waits and approves what was committed, with no deadlock');
select tracks_test.ok(
  (select description = 'Edited first' from tracks.ppmp_items where id = :L45_4C)
  and (select dept_status = 'approved' from tracks.v_ppmp_item_status where item_id = :L45_4C),
  'P16b. ... and both the edit and the approval stand');

-- P16c. An edit started before the head's approval commits does not land after it.
select tracks_test.reads_as(
  format('select tracks_test.race(%L, %L, %L, %L) like %L',
    :CMO_HEAD,
    format($q$select tracks.review_ppmp_item(%L, 'approved')$q$, :L45_4A),
    :CMO_ENC_AUTH,
    format($q$update tracks.ppmp_items set description = 'Changed under the head' where id = %L returning id::text$q$, :L45_4A),
    '%This plan is locked%'),
  'true', 'P16c. An edit racing the head''s approval is refused once the approval commits');
select tracks_test.eq(
  (select description from tracks.ppmp_items where id = :L45_4A), 'Edited beside it',
  'P16c. ... so the head signed the figure the head read');

-- ---------------------------------------------------------------------------
-- P18. A delete started before the head's approval commits does not land after it.
\set L45_4D '''e0000000-0000-0000-0000-000000004544'''
\set L45_4E '''e0000000-0000-0000-0000-000000004545'''
\set L45_4F '''e0000000-0000-0000-0000-000000004546'''
\set L45_4G '''e0000000-0000-0000-0000-000000004547'''
select tracks_test.add_full_line(:L45_4D::uuid, :PPA45_4::uuid);
select tracks_test.add_full_line(:L45_4E::uuid, :PPA45_4::uuid);
select tracks_test.add_full_line(:L45_4F::uuid, :PPA45_4::uuid);
select tracks_test.add_full_line(:L45_4G::uuid, :PPA45_4::uuid);
select tracks_test.reads_as(
  format('select tracks_test.race(%L, %L, %L, %L) like %L',
    :CMO_HEAD,
    format($q$select tracks.review_ppmp_item(%L, 'approved')$q$, :L45_4D),
    :CMO_ENC_AUTH,
    format($q$delete from tracks.ppmp_items where id = %L returning id::text$q$, :L45_4D),
    '%approved or its plan moved on%'),
  'true', 'P18a. A delete racing the head''s approval is refused once the approval commits');
select tracks_test.ok(
  exists (select 1 from tracks.ppmp_items where id = :L45_4D),
  'P18a. ... so the line the head signed is still in the plan');
select tracks_test.reads_as(
  format('select tracks_test.race(%L, %L, %L, %L)',
    :CMO_HEAD,
    format($q$select tracks.review_ppmp_item(%L, 'approved')$q$, :L45_4E),
    :CMO_ENC_AUTH,
    format($q$delete from tracks.ppmp_items where id = %L returning id::text$q$, :L45_4F)),
  'ok', 'P18b. A delete beside the head''s approval of ANOTHER line goes through');
select tracks_test.ok(
  not exists (select 1 from tracks.ppmp_items where id = :L45_4F),
  'P18b. ... and the line is gone');
select tracks_test.ok(
  (select tracks_test.race(
     :CMO_ENC_AUTH,
     format($q$delete from tracks.ppmp_items where id = %L$q$, :L45_4G),
     :CMO_HEAD,
     format($q$select (tracks.review_ppmp_item(%L, 'approved')).decision$q$, :L45_4G))) not like '%deadlock%',
  'P18c. A head approving a line mid-delete waits, with no deadlock');
select tracks_test.ok(
  not exists (select 1 from tracks.ppmp_items where id = :L45_4G)
  and not exists (select 1 from tracks.ppmp_item_reviews where item_id = :L45_4G),
  'P18c. ... and the delete stands, with no approval of a line that is gone');

-- ---------------------------------------------------------------------------
-- P17. A refusal at submission says which line.
\set L45_5A '''e0000000-0000-0000-0000-000000004551'''
\set L45_5B '''e0000000-0000-0000-0000-000000004552'''
\set L45_5C '''e0000000-0000-0000-0000-000000004553'''
select tracks_test.add_full_line(:L45_5A::uuid, :PPA45_5::uuid);
select tracks_test.add_full_line(:L45_5B::uuid, :PPA45_5::uuid);
select tracks_test.add_full_line(:L45_5C::uuid, :PPA45_5::uuid);
update tracks.ppmp_items set sort_order = 1 where id = :L45_5A;
update tracks.ppmp_items set sort_order = 2, delivery_start = null where id = :L45_5B;
update tracks.ppmp_items set sort_order = 3, source_of_funds = null where id = :L45_5C;
insert into tracks.ppmp_item_reviews (item_id, stage, decision)
select id, 'department', 'approved' from tracks.ppmp_items where ppmp_id = tracks_test.p45(5);
select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.raises(
  format('select tracks.submit_ppmp(%L)', tracks_test.p45(5)),
  '23514', '2 line(s) are incomplete (line no. 2, 3)',
  'P17a. Incomplete lines are named by number, though the first of the plan is whole');
select tracks_test.logout();

update tracks.ppmp_items set delivery_start = '2045-04-01', source_of_funds = 'General Fund'
 where ppmp_id = tracks_test.p45(5);
update tracks.ppmps set version_no = 2 where id = tracks_test.p45(5);
update tracks.ppmp_items set size_spec = 'A4' where id = :L45_5C;
select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.raises(
  format('select tracks.submit_ppmp(%L)', tracks_test.p45(5)),
  '23514', '1 line(s) changed in this update need the basis of change in the remarks (line no. 3)',
  'P17b. Lines changed without a basis are named by number');
select tracks_test.logout();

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
