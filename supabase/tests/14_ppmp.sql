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
