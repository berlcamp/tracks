-- 18_ppa_sector.sql — a PPA belongs to a sector; a department does not (0037).

\set S_AIP    '''75000000-0000-0000-0000-000000000001'''
\set S_PERIOD '''65000000-0000-0000-0000-000000000001'''
\set CMO      '''d0000000-0000-0000-0000-000000000001'''
\set CHO      '''d0000000-0000-0000-0000-000000000003'''
\set CMO_ENC  '''44444444-4444-4444-4444-444444444444'''
\set PUBLIC   '''50000000-0000-0000-0000-000000000001'''
\set SOCIAL   '''50000000-0000-0000-0000-000000000003'''

-- The other suites' shortcut goes first: here the database answers for itself.
drop trigger aa_test_fill_sector on tracks.ppas;

insert into tracks.aip_periods (id, year, title, status)
values (:S_PERIOD, 2077, 'CY 2077 Annual Investment Program', 'open');
insert into tracks.aips (id, period_id, department_id, kind, status) values
  (:S_AIP, :S_PERIOD, :CMO, 'annual', 'draft'),
  ('75000000-0000-0000-0000-000000000002', :S_PERIOD, :CHO, 'annual', 'draft');

select tracks_test.login(:CMO_ENC::uuid);

-- S1. Required of a PPA, refused on a heading
select tracks_test.throws(
  format('select tracks.insert_ppa_row(%L, 1, ''ppa'', ''No sector'', p_amount_mooe => 10)', :S_AIP),
  'S1a. A PPA without a sector is refused');
select tracks.insert_ppa_row(:S_AIP::uuid, 1, 'header', 'Programmes', p_sector_id => :SOCIAL::uuid);
select tracks.insert_ppa_row(:S_AIP::uuid, 2, 'ppa', 'Scholarship',
  p_amount_mooe => 100, p_sector_id => :SOCIAL::uuid);
select tracks.insert_ppa_row(:S_AIP::uuid, 3, 'ppa', 'Supplies',
  p_amount_mooe => 7, p_sector_id => :PUBLIC::uuid);
select tracks.insert_ppa_row(:S_AIP::uuid, 4, 'ppa', 'Feeding',
  p_amount_mooe => 20, p_sector_id => :SOCIAL::uuid);
select tracks_test.eq(
  (select sector_id from tracks.ppas where aip_id = :S_AIP::uuid and row_kind = 'header'),
  null::uuid, 'S1b. A heading is given no sector, whatever it was sent');
select tracks_test.throws(
  format('update tracks.ppas set sector_id = null where aip_id = %L and description = ''Supplies''', :S_AIP),
  'S1c. A PPA''s sector cannot be emptied');
select tracks_test.throws(
  format('update tracks.ppas set sector_id = %L where aip_id = %L and row_kind = ''header''', :PUBLIC, :S_AIP),
  'S1d. A heading cannot be put in a sector');

-- S2. Numbering follows the printed order: sector first, then the document
select tracks_test.eq(
  (select string_agg(item_no || ' ' || description, ', ' order by item_no)
     from tracks.v_ppa_rows where aip_id = :S_AIP::uuid and row_kind = 'ppa'),
  '1 Supplies, 2 Scholarship, 3 Feeding',
  'S2. Items number through one sector''s sheet and on into the next');

-- S3. Moving a PPA is on the record
update tracks.ppas set sector_id = :PUBLIC::uuid
 where aip_id = :S_AIP::uuid and description = 'Feeding';
select tracks_test.eq(
  (select r.new_values ->> 'sector_id' from tracks.ppa_revisions r
     join tracks.ppas p on p.id = r.ppa_id
    where p.aip_id = :S_AIP::uuid and p.description = 'Feeding' and r.action = 'update'),
  :PUBLIC, 'S3. A change of sector is written to the trail');
update tracks.ppas set sector_id = :SOCIAL::uuid
 where aip_id = :S_AIP::uuid and description = 'Feeding';
select tracks_test.logout();

-- S4. Totals, with a second office in the same sector
insert into tracks.ppas (aip_id, department_id, description, amount_mooe, sector_id, sort_order)
values ('75000000-0000-0000-0000-000000000002', :CHO, 'Vaccines', 1000, :SOCIAL, 1);
select tracks_test.eq(
  (select string_agg(sector_code || ' ' || ppa_count || ' ' || total_amount, ', ' order by sector_sort)
     from tracks.v_aip_sector_totals where aip_id = :S_AIP::uuid),
  'PUBLIC 1 7.00, SOCIAL 2 120.00', 'S4a. A document''s figures split by its PPAs'' sectors');
select tracks_test.eq(
  (select total_amount from tracks.v_aip_totals where aip_id = :S_AIP::uuid),
  (select sum(total_amount) from tracks.v_aip_sector_totals where aip_id = :S_AIP::uuid),
  'S4b. The split adds back to the document');
select tracks_test.eq(
  (select total_amount from tracks.v_department_sector_totals
    where period_id = :S_PERIOD::uuid and department_id = :CMO::uuid and sector_id = :SOCIAL::uuid),
  120.00::numeric, 'S4c. The office''s subtotal on the Social sheet is its Social PPAs alone');
select tracks_test.eq(
  (select total_amount || ' ' || department_count from tracks.v_sector_totals
    where period_id = :S_PERIOD::uuid and sector_id = :SOCIAL::uuid),
  '1120.00 2', 'S4d. The sector takes its PPAs from every office');
select tracks_test.eq(
  (select total_amount from tracks.v_period_totals where period_id = :S_PERIOD::uuid),
  (select sum(total_amount) from tracks.v_sector_totals where period_id = :S_PERIOD::uuid),
  'S4e. The sectors still add to the GRAND TOTAL');

-- S5. The deck
select tracks_test.eq(
  (select o ->> 'sector_name' from jsonb_array_elements(
     tracks.presentation_deck(:S_PERIOD::uuid) -> 'offices') o
    where o ->> 'department_id' = :CMO),
  'Public Services, Social Services', 'S5a. The office ranking names every sector an office is in');
select tracks_test.eq(
  (tracks.presentation_deck(:S_PERIOD::uuid, p_sector_id => :SOCIAL::uuid)
     -> 'overview' ->> 'total_amount')::numeric,
  1120.00::numeric, 'S5b. A sector drill-down reads the PPA''s sector, across offices');

-- S6. A draft stays private through the new views
select tracks_test.login('22222222-2222-2222-2222-222222222222'::uuid);
select tracks_test.eq(
  (select count(*)::int from tracks.v_aip_sector_totals where period_id = :S_PERIOD::uuid),
  0, 'S6. City Planning reads no sector figures of a draft');
select tracks_test.logout();
