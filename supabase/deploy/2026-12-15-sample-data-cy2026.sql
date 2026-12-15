-- 2026-12-15-sample-data-cy2026.sql — a worked CY 2026 programme, for showing
-- TRACKS to people. ONE-OFF: paste it into the SQL Editor once, after 0037.
--
-- What it builds, in the CY 2026 period (created if there is none):
--   * every active office: an ACCEPTED annual AIP — two headings, salaries,
--     operations, training, the office's own development project and its
--     equipment, every development PPA with a complete Project Profile;
--   * a sector on every PPA. Three offices (Legal, Civil Registrar, PESO) have a
--     Social project beside their other PPAs, and the 20% CDF and 5% GAD span
--     two sectors, so the sector filter and the per-sector sheets have something
--     to show;
--   * one document per statutory fund, filed by the first office listed
--     against it, and two supplementals (Engineering and Health);
--   * both readings on every row, a few returned once and corrected;
--   * the LDC, Mayor and Council legs, and the period set to APPROVED;
--   * a year of execution to mid-December: allotments, OBRs, disbursements and
--     physical progress (a third of the development rows never report, which
--     the deck is built to show);
--   * an appropriation ordinance with enacted limits on five PPAs;
--   * procurement plans: Indicative issued in November, then the Final update —
--     most issued, some with the BAC, one or two sent back, one or two still
--     being updated, and the last two offices left unopened so opening a plan
--     can be shown.
--
-- HOW IT IS MARKED. Every reference it writes begins SAMPLE-: PPA reference
-- codes (column 1), allotment, OBR, DV and ADA numbers, the ordinance and the
-- council resolutions. The people named on it are profiles that cannot sign in
-- (no auth user, addresses on the reserved .invalid domain), each called
-- "… (sample)", and they hold no role, so Settings → Access does not list them.
--
-- Nothing is hidden: this is ordinary data in the real programme year. Remove
-- it with 2026-12-15-remove-sample-data.sql before the office works CY 2026 for
-- real.
--
-- It writes the tables directly, as the owner, rather than calling the workflow
-- functions, which judge a signed-in caller. It writes the state those
-- functions leave, and the database still checks it: the Project Profile
-- triggers refuse an approval or an acceptance with a profile gap, and the
-- issued versions' snapshots are built by issue_ppmp's own query.
--
-- It refuses, and changes nothing, if CY 2026 already holds a document.

begin;

-- ---------------------------------------------------------------------------
-- Guard
-- ---------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from tracks.aips a join tracks.aip_periods per on per.id = a.period_id
              where per.year = 2026) then
    raise exception 'Refusing: CY 2026 already holds documents. Remove them first.';
  end if;
  if (select count(*) from tracks.sectors where code in ('PUBLIC', 'ECONOMIC', 'SOCIAL')) <> 3 then
    raise exception 'Refusing: the sectors PUBLIC, ECONOMIC and SOCIAL must all exist.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- What each office builds
-- ---------------------------------------------------------------------------
--
-- An office not listed here (a department added later) gets a generic project.
-- A project that names a barangay does so as "Brgy. <Name>" in its title, which
-- is the form barangay_mentions() reads for the deck's barangay slide.

create temporary table sample_projects (
  code          text primary key,
  sector        text not null,     -- the office's running costs
  proj_sector   text not null,     -- the project: what it is for
  title         text not null,
  barangay      text not null,
  output        text not null,
  beneficiaries text not null,
  ptype         text not null,     -- infrastructure | goods | consulting
  scale         numeric not null,
  comp1         text not null,
  comp2         text not null
) on commit drop;

insert into sample_projects values
  ('CMO', 'PUBLIC', 'PUBLIC', 'Construction of the Mayor''s Action Center Satellite Office at Brgy. Taglatawan', 'Taglatawan',
   'One satellite office serving the eastern barangays', 'Residents of the eastern barangays',
   'infrastructure', 1.2, 'Construction of the office building', 'Furniture and fixtures'),
  ('CVMO', 'PUBLIC', 'PUBLIC', 'Legislative Tracking and Records Management System', 'Poblacion',
   'Legislative tracking system in use', 'Sangguniang Panlungsod members and the public',
   'consulting', 0.5, 'System development and deployment', 'Records conversion'),
  ('SP-SEC', 'PUBLIC', 'PUBLIC', 'Digitization of Ordinances and Resolutions, 1961 to 2025', 'Poblacion',
   'Every ordinance and resolution searchable online', 'Researchers, offices and the public',
   'consulting', 0.4, 'Scanning and indexing services', 'Archival storage'),
  ('CAdmO', 'PUBLIC', 'PUBLIC', 'Upgrading of the City Hall Frontline Services Lobby', 'Poblacion',
   'Upgraded frontline lobby with queueing system', 'Clients transacting at City Hall',
   'infrastructure', 0.7, 'Renovation works', 'Queue management system'),
  ('CHRMO', 'PUBLIC', 'PUBLIC', 'Strategic Performance Management System Roll-out', 'Poblacion',
   'SPMS adopted by every office', 'Plantilla and contractual personnel',
   'consulting', 0.3, 'Technical assistance and coaching', 'Performance management software'),
  ('CGSO', 'PUBLIC', 'PUBLIC', 'Rehabilitation of the City Motor Pool', 'Poblacion',
   'Rehabilitated motor pool and maintenance bays', 'Offices using city vehicles',
   'infrastructure', 0.9, 'Civil and structural works', 'Shop tools and equipment'),
  ('CPDSO', 'PUBLIC', 'PUBLIC', 'Updating of the Comprehensive Land Use Plan, 2026 to 2034', 'Poblacion',
   'Updated CLUP submitted to the Sangguniang Panlungsod', 'All residents of the city',
   'consulting', 0.6, 'Technical studies and mapping', 'Public consultations'),
  ('CBO', 'PUBLIC', 'PUBLIC', 'Budget Monitoring Dashboard for Offices', 'Poblacion',
   'Budget utilisation visible to every office monthly', 'Department heads and budget officers',
   'consulting', 0.3, 'Dashboard development', 'Training of users'),
  ('CTO', 'PUBLIC', 'PUBLIC', 'Revenue Collection Satellite Office at Brgy. Maygatasan', 'Maygatasan',
   'One satellite collection office in operation', 'Taxpayers of the southern barangays',
   'infrastructure', 0.8, 'Construction of the collection office', 'Cashiering equipment'),
  ('CAO', 'PUBLIC', 'PUBLIC', 'Electronic Accounting System Roll-out', 'Poblacion',
   'Electronic books of accounts maintained', 'City offices and suppliers',
   'consulting', 0.4, 'System configuration and migration', 'Training of accounting staff'),
  ('CAssO', 'PUBLIC', 'PUBLIC', 'General Revision of Real Property Assessment', 'Poblacion',
   'Revised schedule of market values', 'Real property owners',
   'consulting', 0.7, 'Field appraisal', 'Tax mapping'),
  ('OCBO', 'PUBLIC', 'PUBLIC', 'Online Building Permit Processing System', 'Poblacion',
   'Building permits applied for and tracked online', 'Permit applicants',
   'consulting', 0.4, 'System development', 'Scanning of permit records'),
  ('CLO', 'PUBLIC', 'SOCIAL', 'Legal Aid Desks for the Katarungang Pambarangay', 'Poblacion',
   'Legal aid desks in operation in partner barangays', 'Lupon members and complainants',
   'goods', 0.2, 'Desk set-up and materials', 'Paralegal training'),
  ('CIO', 'PUBLIC', 'PUBLIC', 'Public Information Kiosks and Community Radio at Brgy. Noli', 'Noli',
   'Community radio and two information kiosks in operation', 'Residents of the northern barangays',
   'goods', 0.5, 'Broadcast equipment', 'Information kiosks'),
  ('CCRO', 'PUBLIC', 'SOCIAL', 'Mobile Civil Registration Outreach at Brgy. Calaitan', 'Calaitan',
   'Late registrations processed on site', 'Unregistered residents',
   'goods', 0.3, 'Mobile registration kits', 'Outreach operations'),
  ('CAgrO', 'ECONOMIC', 'ECONOMIC', 'Rice Production Enhancement Program at Brgy. Salvacion', 'Salvacion',
   'Higher yield per hectare for enrolled farmers', 'Rice farmers and their households',
   'goods', 1.0, 'Certified seeds and fertilizer', 'Small farm machinery'),
  ('CVetO', 'ECONOMIC', 'ECONOMIC', 'Livestock Dispersal and Vaccination at Brgy. Berseba', 'Berseba',
   'Animals dispersed and vaccinated', 'Livestock raisers',
   'goods', 0.6, 'Breeder animals', 'Vaccines and biologics'),
  ('CCDO', 'ECONOMIC', 'ECONOMIC', 'Cooperative Capability Building Program', 'Poblacion',
   'Cooperatives compliant with CDA reporting', 'Members of registered cooperatives',
   'goods', 0.3, 'Trainings and mentoring', 'Starter kits'),
  ('CTourismO', 'ECONOMIC', 'ECONOMIC', 'Development of the Eco-Tourism Site at Brgy. Fili', 'Fili',
   'Eco-tourism site open to visitors', 'Visitors and host communities',
   'infrastructure', 1.0, 'Trails, view deck and comfort rooms', 'Signage and interpretation'),
  ('PESO', 'ECONOMIC', 'SOCIAL', 'Special Program for the Employment of Students', 'Poblacion',
   'Students employed during the summer break', 'Out-of-school and enrolled youth',
   'goods', 0.4, 'Salaries of student workers', 'Orientation and materials'),
  ('CENRO', 'ECONOMIC', 'ECONOMIC', 'Construction of a Materials Recovery Facility at Brgy. Gamao', 'Gamao',
   'One materials recovery facility in operation', 'Households and barangay waste collectors',
   'infrastructure', 1.1, 'Construction of the facility', 'Shredder and baler'),
  ('CEO', 'ECONOMIC', 'ECONOMIC', 'Concreting of Farm-to-Market Road at Brgy. Charito', 'Charito',
   'Two kilometres of concrete road', 'Farmers and commuters',
   'infrastructure', 3.5, 'Concreting works', 'Drainage and slope protection'),
  ('CArchO', 'ECONOMIC', 'ECONOMIC', 'Detailed Design of the New Public Market Complex', 'Poblacion',
   'Detailed architectural and engineering design', 'Market vendors and buyers',
   'consulting', 0.8, 'Architectural design', 'Engineering design'),
  ('CHO', 'SOCIAL', 'SOCIAL', 'Construction of a Barangay Health Station at Brgy. Marcelina', 'Marcelina',
   'One barangay health station in operation', 'Mothers, infants and senior citizens',
   'infrastructure', 1.6, 'Construction of the health station', 'Medical equipment'),
  ('MAAMI', 'SOCIAL', 'SOCIAL', 'Upgrading of the Infirmary Laboratory', 'Poblacion',
   'Laboratory upgraded to secondary level', 'Patients of the infirmary',
   'goods', 1.2, 'Laboratory equipment', 'Installation and calibration'),
  ('CSWDO', 'SOCIAL', 'SOCIAL', 'Rehabilitation of the Child Development Center at Brgy. Mabuhay', 'Mabuhay',
   'Rehabilitated child development center', 'Children aged three to four and their parents',
   'infrastructure', 0.7, 'Repair works', 'Learning materials and furniture'),
  ('CCB', 'SOCIAL', 'SOCIAL', 'Construction of a Two-Storey Academic Building', 'Poblacion',
   'Eight classrooms completed', 'Students and faculty of the City College',
   'infrastructure', 3.0, 'Construction of the building', 'Classroom furniture'),
  ('CDRRMO', 'SOCIAL', 'SOCIAL', 'Flood Early Warning System at Brgy. Saguma', 'Saguma',
   'Early warning sirens and river gauges in operation', 'Households in flood-prone puroks',
   'goods', 0.9, 'Sirens and river gauges', 'Installation and community drills');

-- The rows of each statutory fund's document, keyed by the fund's code.
create temporary table sample_fund_rows (
  fund_code   text not null,
  n           int  not null,
  sector      text not null,
  description text not null,
  category    text not null,
  mooe        numeric not null,
  co          numeric not null,
  barangay    text,
  output      text not null
) on commit drop;

insert into sample_fund_rows values
  ('CDF20',  1, 'ECONOMIC', 'Concreting of Barangay Road at Brgy. Verdu',                 'development', 0, 8500000, 'Verdu',       'Eight hundred metres of concrete road'),
  ('CDF20',  2, 'ECONOMIC', 'Construction of Drainage Canal at Brgy. Montivesta',         'development', 0, 4800000, 'Montivesta',  'Six hundred metres of lined canal'),
  ('CDF20',  3, 'SOCIAL', 'Rehabilitation of Level II Water System at Brgy. Magkiangkang', 'development', 0, 3600000, 'Magkiangkang', 'Potable water to 250 households'),
  ('CDRRMF', 1, 'SOCIAL', 'Pre-positioning of Relief Goods and Emergency Supplies',     'mooe',        3000000, 0, null,       'Relief packs for 3,000 families on stand-by'),
  ('CDRRMF', 2, 'SOCIAL', 'Acquisition of Search and Rescue Equipment',                 'development', 0, 2400000, 'Poblacion', 'Rescue boats, ropes and personal protective gear'),
  ('CDRRMF', 3, 'SOCIAL', 'Community-Based Disaster Preparedness Drills',               'mooe',        900000, 0, null,         'Drills in every barangay'),
  ('GAD',    1, 'ECONOMIC', 'Livelihood Skills Training for Women',                       'mooe',        1500000, 0, null,       'Women trained and given starter kits'),
  ('GAD',    2, 'SOCIAL', 'Operation of the Violence Against Women and Children Desk',  'mooe',        800000, 0, null,        'Desk staffed and cases referred'),
  ('GAD',    3, 'SOCIAL', 'Repair of the Women and Children Protection Center',         'development', 0, 1200000, 'Poblacion', 'Repaired protection center'),
  ('LCPC',   1, 'SOCIAL', 'Children''s Congress and Child Rights Advocacy',             'mooe',        350000, 0, null,        'Children''s congress held'),
  ('LCPC',   2, 'SOCIAL', 'Supplementary Feeding for Underweight Children',             'mooe',        650000, 0, null,        'Children fed for 120 days');

-- ---------------------------------------------------------------------------
-- Helpers, for this session only
-- ---------------------------------------------------------------------------

create temporary sequence sample_no;

create function pg_temp.sample_profile(p_key text, p_name text)
returns uuid language plpgsql as $$
declare
  v_email text := 'sample.' || p_key || '@bayugan.invalid';
  v_id    uuid;
begin
  select id into v_id from tracks.profiles where email = v_email;
  if v_id is null then
    insert into tracks.profiles (auth_user_id, email, full_name, global_role, active)
    values (null, v_email, p_name, 'user', true)
    returning id into v_id;
  end if;
  return v_id;
end;
$$;

-- One PPA row. A development row carries its profile in the same insert, so
-- the trail records one creation rather than a creation and an edit.
create function pg_temp.add_ppa(
  p_aip uuid, p_dept uuid, p_sort int, p_ref text, p_desc text, p_office text,
  p_start date, p_end date, p_output text, p_funds text,
  p_ps numeric, p_mooe numeric, p_co numeric, p_category text,
  p_barangay text, p_beneficiaries text, p_by uuid, p_sector text)
returns uuid language plpgsql as $$
declare
  v_id  uuid;
  v_dev boolean := p_category = 'development';
begin
  insert into tracks.ppas (
    aip_id, department_id, row_kind, ref_code, description, implementing_office,
    start_date, end_date, expected_output, funding_source,
    amount_ps, amount_mooe, amount_fe, amount_co, category, sector_id, sort_order, created_by,
    profile_alignment, profile_outcomes, profile_beneficiaries, profile_objectives,
    profile_purok, profile_barangay, profile_justification, profile_readiness)
  values (
    p_aip, p_dept, 'ppa', p_ref, p_desc, p_office,
    p_start, p_end, p_output, p_funds,
    p_ps, p_mooe, 0, p_co, p_category,
    (select s.id from tracks.sectors s where s.code = p_sector), p_sort, p_by,
    case when v_dev then 'SDG 11 (Sustainable Cities and Communities); Local Government Code, Sec. 17 (basic services and facilities); Smart City Roadmap: Smart Governance and Smart Infrastructure.' end,
    case when v_dev then p_output || ', improving access to city services.' end,
    case when v_dev then p_beneficiaries end,
    case when v_dev then 'To deliver "' || p_desc || '" within CY 2026 and within the approved budget.' end,
    case when v_dev and p_barangay <> 'Poblacion' then 'Purok 3' end,
    case when v_dev then p_barangay end,
    case when v_dev then 'Identified in the Comprehensive Development Plan and the office''s needs assessment, and raised in the barangay development council consultations.' end,
    case when v_dev then 'Program of work, detailed estimates and technical specifications are complete; the site is owned by the city.' end)
  returning id into v_id;
  return v_id;
end;
$$;

-- Two components whose first-year figures add up to the AIP amount, and a
-- second-year maintenance figure on the first.
create function pg_temp.add_components(p_ppa uuid, p_comp1 text, p_comp2 text)
returns void language plpgsql as $$
declare
  v_total numeric;
begin
  select amount_total into v_total from tracks.ppas where id = p_ppa;
  insert into tracks.ppa_profile_components (ppa_id, sort_order, component, amount_year1, amount_year2, amount_year3)
  values (p_ppa, 1, p_comp1, round(v_total * 0.75, 2), round(v_total * 0.08, 2), round(v_total * 0.05, 2)),
         (p_ppa, 2, p_comp2, v_total - round(v_total * 0.75, 2), 0, 0);
end;
$$;

-- Both readings. With a reason, City Planning returned the row once, the
-- office corrected it, and City Planning approved it.
create function pg_temp.review(
  p_ppa uuid, p_head uuid, p_planner uuid, p_enc uuid,
  p_dept_at timestamptz, p_plan_at timestamptz, p_return text default null)
returns void language plpgsql as $$
begin
  insert into tracks.ppa_reviews (ppa_id, stage, decision, remarks, reviewed_by, reviewed_at)
  values (p_ppa, 'department', 'approved', 'Checked against the office''s plan.', p_head, p_dept_at);

  if p_return is not null then
    insert into tracks.ppa_reviews (ppa_id, stage, decision, remarks, reviewed_by, reviewed_at)
    values (p_ppa, 'planning', 'returned', p_return, p_planner, p_plan_at - interval '6 days');
    insert into tracks.ppa_returns (ppa_id, reason, returned_by, returned_at, resolved_at, resolved_by, resolution_note)
    values (p_ppa, p_return, p_planner, p_plan_at - interval '6 days',
            p_plan_at - interval '3 days', p_enc, 'Corrected as asked; supporting documents attached.');
  end if;

  insert into tracks.ppa_reviews (ppa_id, stage, decision, remarks, reviewed_by, reviewed_at)
  values (p_ppa, 'planning', 'approved', null, p_planner, p_plan_at);
end;
$$;

-- A year of money against one row, up to the middle of December.
create function pg_temp.add_money(
  p_ppa uuid, p_h int, p_first_month int, p_budget uuid, p_acct uuid, p_head uuid)
returns void language plpgsql as $$
declare
  v_row   record;
  v_allot numeric;
  v_ob    uuid;
  v_m     int;
  v_k     int;
  v_share numeric;
  v_paid  numeric;
  v_no    bigint;
begin
  select amount_total, category into v_row from tracks.ppas where id = p_ppa;
  v_allot := case when v_row.category = 'ps' then v_row.amount_total
                  else round(v_row.amount_total * 0.90, 2) end;

  insert into tracks.allotments (ppa_id, amount, allotment_date, reference_no, remarks, recorded_by)
  values (p_ppa, v_allot, make_date(2026, p_first_month, 12),
          'SAMPLE-ARO-2026-' || lpad(nextval('sample_no')::text, 4, '0'),
          'Allotment release.', p_budget);

  if v_row.category = 'ps' then
    -- Payroll: one obligation a month, paid within the month.
    for v_m in p_first_month..11 loop
      v_no := nextval('sample_no');
      insert into tracks.obligations (ppa_id, obr_no, obligation_date, payee, particulars, amount, recorded_by)
      values (p_ppa, 'SAMPLE-OBR-2026-' || lpad(v_no::text, 4, '0'), make_date(2026, v_m, 3),
              'Plantilla personnel', 'Salaries and benefits for the month.',
              round(v_allot / 12, 2), p_budget)
      returning id into v_ob;
      insert into tracks.disbursements (ppa_id, obligation_id, dv_no, check_ada_no, disbursement_date,
                                        payee, particulars, amount, recorded_by)
      values (p_ppa, v_ob, 'SAMPLE-DV-2026-' || lpad(v_no::text, 4, '0'),
              'SAMPLE-ADA-' || lpad(v_no::text, 5, '0'), make_date(2026, v_m, 15),
              'Plantilla personnel', 'Payroll for the month.', round(v_allot / 12, 2), p_acct);
    end loop;
    insert into tracks.ppa_progress (ppa_id, as_of_date, percent_complete, remarks, recorded_by)
    values (p_ppa, make_date(2026, 11, 30), 92, 'Eleven of twelve months of payroll paid.', p_head);
    return;
  end if;

  -- Three tranches; one row in four has not reached its third.
  for v_k in 1..3 loop
    v_m := p_first_month + (p_h % 3) + (v_k - 1) * 3;
    exit when v_m > 11 or (v_k = 3 and p_h % 4 = 0);
    v_share := case v_k when 1 then 0.30 when 2 then 0.25 else 0.20 end;
    v_no := nextval('sample_no');
    insert into tracks.obligations (ppa_id, obr_no, obligation_date, payee, particulars, amount, recorded_by)
    values (p_ppa, 'SAMPLE-OBR-2026-' || lpad(v_no::text, 4, '0'), make_date(2026, v_m, 8),
            'Various suppliers', 'Obligated per the approved programme of work.',
            round(v_allot * v_share, 2), p_budget)
    returning id into v_ob;

    v_paid := case v_k when 1 then 1.00 when 2 then 0.85 else 0.50 end;
    if v_m < 11 then
      insert into tracks.disbursements (ppa_id, obligation_id, dv_no, check_ada_no, disbursement_date,
                                        payee, particulars, amount, recorded_by)
      values (p_ppa, v_ob, 'SAMPLE-DV-2026-' || lpad(v_no::text, 4, '0'),
              'SAMPLE-ADA-' || lpad(v_no::text, 5, '0'), make_date(2026, v_m + 1, 10),
              'Various suppliers', 'Payment of obligations incurred.',
              round(v_allot * v_share * v_paid, 2), p_acct);
    end if;
  end loop;

  -- Physical progress. Operations report the share of the year delivered, and
  -- one office in five has not filed; a third of development rows never report,
  -- which is the gap the deck and the dashboard's attention list exist to show.
  if v_row.category = 'development' and p_h % 3 <> 0 then
    insert into tracks.ppa_progress (ppa_id, as_of_date, percent_complete, remarks, recorded_by)
    values (p_ppa, make_date(2026, 6, 30), 15 + (p_h * 7) % 30, 'Second quarter accomplishment report.', p_head),
           (p_ppa, make_date(2026, 11, 30), least(100, 55 + (p_h * 11) % 46), 'November accomplishment report.', p_head);
  elsif v_row.category <> 'development' and p_h % 5 <> 0 then
    insert into tracks.ppa_progress (ppa_id, as_of_date, percent_complete, remarks, recorded_by)
    values (p_ppa, make_date(2026, 11, 30), 85 + p_h % 8, 'Operations delivered to the end of November.', p_head);
  end if;
end;
$$;

-- One procurement line under a PPA, priced as a share of the PPA's limit
-- (MOOE + CO), rounded down so a line can never round its PPA over.
create function pg_temp.add_line(
  p_ppmp uuid, p_ppa uuid, p_sort int, p_desc text, p_type text, p_admin boolean,
  p_qty numeric, p_unit text, p_spec text, p_mode text, p_ppc boolean,
  p_ps int, p_pe int, p_ds int, p_de int, p_share numeric, p_docs text[],
  p_remarks text, p_by uuid, p_year int)
returns uuid language plpgsql as $$
declare
  v_id uuid;
begin
  insert into tracks.ppmp_items (
    ppmp_id, aip_id, ppa_id, department_id, description, procurement_type,
    by_administration, quantity, unit, size_spec, mode_id,
    pre_procurement_conference, procurement_start, procurement_end,
    delivery_start, delivery_end, source_of_funds, unit_cost,
    supporting_documents, market_scoping_attached, remarks, sort_order, created_by)
  select p_ppmp, p.aip_id, p.id, p.department_id, p_desc, p_type,
         p_admin, p_qty, p_unit, p_spec,
         case when p_admin then null else (select pm.id from tracks.procurement_modes pm where pm.name = p_mode) end,
         case when p_admin then null else p_ppc end,
         case when p_admin then null else make_date(p_year, p_ps, 1) end,
         case when p_admin then null else make_date(p_year, p_pe, 1) end,
         make_date(p_year, p_ds, 1), make_date(p_year, p_de, 1),
         p.funding_source,
         floor((p.amount_mooe + p.amount_co) * p_share / p_qty * 100) / 100,
         p_docs, not p_admin, p_remarks, p_sort, p_by
    from tracks.ppas p where p.id = p_ppa
  returning id into v_id;
  return v_id;
end;
$$;

-- A reading of a plan's lines at one stage: all of them, or the one named.
create function pg_temp.read_lines(
  p_ppmp uuid, p_stage text, p_decision text, p_by uuid, p_at timestamptz,
  p_remarks text default null, p_only uuid default null)
returns void language plpgsql as $$
begin
  insert into tracks.ppmp_item_reviews (item_id, stage, decision, remarks, reviewed_by, reviewed_at)
  select i.id, p_stage, p_decision, p_remarks, p_by, p_at
    from tracks.ppmp_items i
   where i.ppmp_id = p_ppmp and (p_only is null or i.id = p_only);
end;
$$;

-- Issuing, as issue_ppmp writes it: the same query over the same view, so the
-- snapshot has the same keys and the same text-typed money.
create function pg_temp.issue(p_ppmp uuid, p_at timestamptz, p_by uuid)
returns void language plpgsql as $$
declare
  v_plan   tracks.ppmps;
  v_year   int;
  v_office text;
  v_total  numeric;
  v_rows   jsonb;
begin
  select * into v_plan from tracks.ppmps where id = p_ppmp;
  select per.year, d.display_name into v_year, v_office
    from tracks.aips a
    join tracks.aip_periods per on per.id = a.period_id
    join tracks.departments d   on d.id = a.department_id
   where a.id = v_plan.aip_id;
  select total into v_total from tracks.v_ppmp_totals where ppmp_id = p_ppmp;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id',                         r.id,
           'line_no',                    r.line_no,
           'ppa_id',                     r.ppa_id,
           'ppa_ref_code',               r.ppa_ref_code,
           'ppa_description',            r.ppa_description,
           'description',                r.description,
           'procurement_type',           r.procurement_type,
           'by_administration',          r.by_administration,
           'lot_label',                  r.lot_label,
           'quantity',                   r.quantity::text,
           'unit',                       r.unit,
           'size_spec',                  r.size_spec,
           'mode_name',                  r.mode_name,
           'pre_procurement_conference', r.pre_procurement_conference,
           'procurement_start',          r.procurement_start,
           'procurement_end',            r.procurement_end,
           'delivery_start',             r.delivery_start,
           'delivery_end',               r.delivery_end,
           'source_of_funds',            r.source_of_funds,
           'amount',                     r.amount::text,
           'supporting_documents',       r.supporting_documents,
           'market_scoping_attached',    r.market_scoping_attached,
           'remarks',                    r.remarks
         ) order by r.line_no), '[]'::jsonb)
    into v_rows
    from tracks.v_ppmp_rows r
   where r.ppmp_id = p_ppmp;

  insert into tracks.ppmp_versions (ppmp_id, version_no, stage, issued_at, issued_by, snapshot)
  values (p_ppmp, v_plan.version_no, v_plan.stage, p_at, p_by,
          jsonb_build_object(
            'fiscal_year', v_year,
            'department',  v_office,
            'stage',       v_plan.stage,
            'version_no',  v_plan.version_no,
            'total',       v_total::text,
            'rows',        v_rows));

  update tracks.ppmps set status = 'issued', issued_at = p_at, issued_by = p_by where id = p_ppmp;
end;
$$;

-- ---------------------------------------------------------------------------
-- The programme
-- ---------------------------------------------------------------------------

do $$
declare
  v_year    constant int := 2026;
  v_period  uuid;
  v_nta     numeric;
  v_admin   uuid := pg_temp.sample_profile('planning-admin', 'Planning Administrator (sample)');
  v_planner uuid := pg_temp.sample_profile('planning-officer', 'City Planning Sector Officer (sample)');
  v_head    uuid := pg_temp.sample_profile('head', 'Department Head (sample)');
  v_enc     uuid := pg_temp.sample_profile('encoder', 'Encoder (sample)');
  v_budget  uuid := pg_temp.sample_profile('budget', 'Budget Officer (sample)');
  v_acct    uuid := pg_temp.sample_profile('accounting', 'Accountant (sample)');
  v_bac     uuid := pg_temp.sample_profile('bac', 'BAC Secretariat (sample)');
  d         record;
  f         record;
  fr        record;
  doc       record;
  v_aip     uuid;
  v_row     uuid;
  v_rows    uuid[];
  v_proj    record;
  v_enact   uuid;
  v_ppmp    uuid;
  v_line    uuid;
  v_total   int;
  v_fate    text;
  v_dept_at timestamptz;
  v_plan_at timestamptz;
  v_n       int := 0;
begin
  select id, nta_amount into v_period, v_nta from tracks.aip_periods where year = v_year;
  if v_period is null then
    insert into tracks.aip_periods (year, title, nta_amount, status)
    values (v_year, 'CY 2026 Annual Investment Program', 1850000000, 'open')
    returning id, nta_amount into v_period, v_nta;
  end if;

  -- -------------------------------------------------------------------------
  -- Every office's annual AIP
  -- -------------------------------------------------------------------------
  for d in
    select dep.id, dep.code, dep.display_name,
           row_number() over (order by dep.sort_order, dep.code)::int as idx
      from tracks.departments dep
     where dep.active
     order by dep.sort_order, dep.code
  loop
    select * into v_proj from sample_projects where code = d.code;
    if not found then
      select d.code, 'PUBLIC', 'PUBLIC', 'Improvement of Office Facilities', 'Poblacion',
             'Office facilities improved', 'Clients and personnel of the office',
             'infrastructure', 0.6, 'Repair and improvement works', 'Furniture and fixtures'
        into v_proj;
    end if;

    insert into tracks.aips (period_id, department_id, kind, status, created_by, created_at)
    values (v_period, d.id, 'annual', 'draft', v_enc, make_timestamptz(2025, 6, 2 + d.idx % 20, 9, 0, 0))
    returning id into v_aip;

    insert into tracks.ppas (aip_id, department_id, row_kind, description, sort_order, created_by)
    values (v_aip, d.id, 'header', 'General Administration and Support Services', 1, v_enc),
           (v_aip, d.id, 'header', 'Development Programs, Projects and Activities', 5, v_enc);

    v_rows := array[
      pg_temp.add_ppa(v_aip, d.id, 2, 'SAMPLE-' || d.code || '-01',
        'Salaries, Wages and Other Personnel Benefits', d.display_name,
        make_date(v_year, 1, 1), make_date(v_year, 12, 31),
        'Salaries and benefits of plantilla personnel paid for twelve months', 'General Fund',
        round(5500000 + (d.idx * 379000) % 9000000, -3), 0, 0, 'ps', null, null, v_enc, v_proj.sector),
      pg_temp.add_ppa(v_aip, d.id, 3, 'SAMPLE-' || d.code || '-02',
        'Maintenance and Other Operating Expenses', d.display_name,
        make_date(v_year, 1, 1), make_date(v_year, 12, 31),
        'Office operations sustained for twelve months', 'General Fund',
        0, round(1800000 + (d.idx * 137000) % 3000000, -3), 0, 'mooe', null, null, v_enc, v_proj.sector),
      pg_temp.add_ppa(v_aip, d.id, 4, 'SAMPLE-' || d.code || '-03',
        'Capacity Development of Personnel', d.display_name,
        make_date(v_year, 2, 1), make_date(v_year, 11, 30),
        'Personnel trained on mandated competencies', 'General Fund',
        0, round(350000 + (d.idx * 23000) % 400000, -3), 0, 'mooe', null, null, v_enc, v_proj.sector),
      pg_temp.add_ppa(v_aip, d.id, 6, 'SAMPLE-' || d.code || '-04',
        v_proj.title, d.display_name,
        make_date(v_year, 3, 1), make_date(v_year, 11, 30),
        v_proj.output, 'General Fund',
        0, 250000, round((4000000 + (d.idx * 1130000) % 9000000) * v_proj.scale, -3),
        'development', v_proj.barangay, v_proj.beneficiaries, v_enc, v_proj.proj_sector),
      pg_temp.add_ppa(v_aip, d.id, 7, 'SAMPLE-' || d.code || '-05',
        'Acquisition of Office and ICT Equipment', d.display_name,
        make_date(v_year, 2, 1), make_date(v_year, 6, 30),
        'Office and ICT equipment procured and in use', 'General Fund',
        0, 0, round(650000 + (d.idx * 57000) % 900000, -3),
        'development', 'Poblacion', 'Personnel and clients of the office', v_enc, v_proj.sector)
    ];
    perform pg_temp.add_components(v_rows[4], v_proj.comp1, v_proj.comp2);
    perform pg_temp.add_components(v_rows[5], 'Desktop computers', 'Printers, UPS and peripherals');

    v_dept_at := make_timestamptz(2025, 7, 1 + d.idx % 25, 10, 0, 0);
    v_plan_at := make_timestamptz(2025, 8, 8 + d.idx % 18, 14, 0, 0);
    for i in 1..5 loop
      perform pg_temp.review(v_rows[i], v_head, v_planner, v_enc, v_dept_at, v_plan_at,
        case when i = 4 and d.idx % 6 = 0
             then 'Attach the program of work and the detailed estimates to the Project Profile.'
             when i = 2 and d.idx % 6 = 3
             then 'Split the operating expenses by object of expenditure in the remarks.' end);
    end loop;

    -- The profile trigger reads every development row again here.
    update tracks.aips
       set status = 'accepted',
           submitted_at = v_dept_at + interval '2 hours', submitted_by = v_head,
           accepted_at  = v_plan_at + interval '3 hours', accepted_by = v_planner
     where id = v_aip;

    for i in 1..5 loop
      perform pg_temp.add_money(v_rows[i], d.idx + i, 1, v_budget, v_acct, v_head);
    end loop;
    v_n := v_n + 5;
  end loop;

  -- -------------------------------------------------------------------------
  -- One document per statutory fund, filed by the first office listed for it
  -- -------------------------------------------------------------------------
  for f in
    select sf.id, sf.code, sf.name, sf.sheet_name, dep.id as dept_id, dep.code as dept_code,
           dep.display_name,
           row_number() over (order by sf.sort_order, sf.code)::int as idx
      from tracks.statutory_funds sf
      join lateral (
        select dd.* from tracks.statutory_fund_departments sfd
          join tracks.departments dd on dd.id = sfd.department_id
         where sfd.fund_id = sf.id and dd.active
         order by dd.sort_order limit 1) dep on true
     where sf.active
       and exists (select 1 from sample_fund_rows r where r.fund_code = sf.code)
  loop
    insert into tracks.statutory_fund_periods (fund_id, period_id, base_amount)
    values (f.id, v_period, coalesce(v_nta, 1850000000))
    on conflict do nothing;

    insert into tracks.aips (period_id, department_id, kind, status, fund_id, created_by, created_at)
    values (v_period, f.dept_id, 'annual', 'draft', f.id, v_enc, make_timestamptz(2025, 6, 20, 9, 0, 0))
    returning id into v_aip;

    insert into tracks.ppas (aip_id, department_id, row_kind, description, sort_order, created_by)
    values (v_aip, f.dept_id, 'header', 'Programs funded from the ' || f.name, 1, v_enc);

    for fr in select * from sample_fund_rows where fund_code = f.code order by n loop
      v_row := pg_temp.add_ppa(v_aip, f.dept_id, fr.n + 1,
        'SAMPLE-' || f.code || '-' || lpad(fr.n::text, 2, '0'),
        fr.description, f.display_name,
        make_date(v_year, 2, 1), make_date(v_year, 11, 30), fr.output, f.name,
        0, fr.mooe, fr.co, fr.category, fr.barangay, 'Residents of the barangays served', v_enc, fr.sector);
      if fr.category = 'development' then
        perform pg_temp.add_components(v_row, 'Works and materials', 'Supervision and contingency');
      end if;
      perform pg_temp.review(v_row, v_head, v_planner, v_enc,
        make_timestamptz(2025, 7, 20, 10, 0, 0), make_timestamptz(2025, 8, 20, 14, 0, 0));
    end loop;

    update tracks.aips
       set status = 'accepted',
           submitted_at = make_timestamptz(2025, 7, 21, 9, 0, 0), submitted_by = v_head,
           accepted_at  = make_timestamptz(2025, 8, 21, 15, 0, 0), accepted_by = v_planner
     where id = v_aip;

    for v_row in select id from tracks.ppas where aip_id = v_aip and row_kind = 'ppa' loop
      v_n := v_n + 1;
      perform pg_temp.add_money(v_row, f.idx * 5 + v_n, 2, v_budget, v_acct, v_head);
    end loop;
  end loop;

  -- -------------------------------------------------------------------------
  -- Two mid-year supplementals
  -- -------------------------------------------------------------------------
  for d in
    select dep.id, dep.code, dep.display_name, x.ord, x.title, x.output, x.barangay, x.co, x.sector
      from (values
        (1, 'CEO', 'Slope Protection along the River Bank at Brgy. Noli',
             'Three hundred metres of slope protection', 'Noli', 6500000, 'ECONOMIC'),
        (2, 'CHO', 'Acquisition of a Patient Transport Vehicle',
             'One patient transport vehicle in service', 'Poblacion', 3200000, 'SOCIAL')
      ) as x(ord, code, title, output, barangay, co, sector)
      join tracks.departments dep on dep.code = x.code and dep.active
  loop
    insert into tracks.aips (period_id, department_id, kind, supplemental_no, status, created_by, created_at)
    values (v_period, d.id, 'supplemental', 1, 'draft', v_enc, make_timestamptz(2026, 2, 16, 9, 0, 0))
    returning id into v_aip;

    v_row := pg_temp.add_ppa(v_aip, d.id, 1, 'SAMPLE-' || d.code || '-S1-01', d.title, d.display_name,
      make_date(v_year, 4, 1), make_date(v_year, 11, 30), d.output, 'General Fund',
      0, 0, d.co, 'development', d.barangay, 'Residents served by the office', v_enc, d.sector);
    perform pg_temp.add_components(v_row, 'Works and equipment', 'Supervision and contingency');
    perform pg_temp.review(v_row, v_head, v_planner, v_enc,
      make_timestamptz(2026, 3, 2, 10, 0, 0), make_timestamptz(2026, 3, 16, 14, 0, 0));

    update tracks.aips
       set status = 'accepted',
           submitted_at = make_timestamptz(2026, 3, 2, 15, 0, 0), submitted_by = v_head,
           accepted_at  = make_timestamptz(2026, 3, 16, 16, 0, 0), accepted_by = v_planner
     where id = v_aip;

    perform pg_temp.add_money(v_row, 7 + d.ord, 4, v_budget, v_acct, v_head);
  end loop;

  -- -------------------------------------------------------------------------
  -- The paper, and the year approved
  -- -------------------------------------------------------------------------
  insert into tracks.aip_actions (period_id, stage, action, action_date, reference_no, remarks, recorded_by)
  values
    (v_period, 'ldc',     'endorsed', make_date(2025, 9, 4),  'SAMPLE-LDC Resolution No. 07, s. 2025',
     'Endorsed to the Office of the City Mayor.', v_admin),
    (v_period, 'mayor',   'approved', make_date(2025, 9, 11), 'SAMPLE-Executive Order No. 31, s. 2025',
     'Transmitted to the Sangguniang Panlungsod.', v_admin),
    (v_period, 'council', 'approved', make_date(2025, 9, 30), 'SAMPLE-SP Resolution No. 2025-148',
     'Approved by the Sangguniang Panlungsod in regular session.', v_admin);

  update tracks.aip_periods set status = 'approved' where id = v_period;

  -- -------------------------------------------------------------------------
  -- The appropriation ordinance, and five enacted limits
  -- -------------------------------------------------------------------------
  insert into tracks.budget_enactments (period_id, ordinance_no, enacted_on, remarks, recorded_by)
  values (v_period, 'SAMPLE-Appropriation Ordinance No. 2025-12', make_date(2025, 12, 10),
          'Annual appropriation for CY 2026, as enacted.', v_budget)
  returning id into v_enact;

  insert into tracks.ppa_budget_adjustments (enactment_id, ppa_id, enacted_limit, reason, recorded_by, recorded_at)
  select v_enact, p.id, round((p.amount_mooe + p.amount_co) * 0.92, 2),
         'Funded at 92 percent of the AIP figure in the appropriation ordinance.', v_budget,
         make_timestamptz(2025, 12, 12, 10, 0, 0)
    from tracks.ppas p
    join tracks.aips a on a.id = p.aip_id
   where a.period_id = v_period and a.kind = 'annual' and a.fund_id is null
     and p.ref_code like 'SAMPLE-%-04'
   order by p.amount_total desc
   limit 5;

  -- -------------------------------------------------------------------------
  -- Procurement plans for the annual documents
  -- -------------------------------------------------------------------------
  --   Indicative issued in November 2025; then the update after the ordinance,
  --   which adds a fuel line (its basis in Column 12) and is submitted as the
  --   Final. Its fate, by the office's place in the programme:
  --     every 9th from the 3rd: the BAC sent it back over the fuel line;
  --     every 9th from the 6th: with the BAC, the fuel line not yet read;
  --     every 9th:              the update still in draft;
  --     the rest:               Final issued in January.
  --   The last two offices have no plan, so opening one can be shown.
  select count(*) into v_total
    from tracks.aips where period_id = v_period and kind = 'annual' and fund_id is null;

  for doc in
    select a.id as aip_id, dep.code,
           row_number() over (order by dep.sort_order, dep.code)::int as rn,
           pr.ptype, pr.title
      from tracks.aips a
      join tracks.departments dep on dep.id = a.department_id
      left join sample_projects pr on pr.code = dep.code
     where a.period_id = v_period and a.kind = 'annual' and a.fund_id is null
     order by dep.sort_order, dep.code
  loop
    continue when doc.rn > v_total - 2;

    v_fate := case when doc.rn % 9 = 3 then 'returned'
                   when doc.rn % 9 = 6 then 'submitted'
                   when doc.rn % 9 = 0 then 'draft'
                   else 'issued' end;

    insert into tracks.ppmps (aip_id, opened_at, opened_by)
    values (doc.aip_id, make_timestamptz(2025, 10, 6, 9, 0, 0), v_admin)
    returning id into v_ppmp;

    select array_agg(p.id order by p.sort_order) into v_rows
      from tracks.ppas p where p.aip_id = doc.aip_id and p.row_kind = 'ppa';

    perform pg_temp.add_line(v_ppmp, v_rows[2], 1, 'Common-use office supplies and consumables', 'goods_gss', false,
      12, 'lot', 'Per the approved list of common-use supplies', 'Small Value Procurement', false,
      1, 2, 3, 12, 0.30, array['Approved PPMP', 'Price monitoring report'], null, v_enc, 2026);
    perform pg_temp.add_line(v_ppmp, v_rows[2], 2, 'Janitorial and security services', 'goods_gss', false,
      12, 'month', 'Per the approved terms of reference', 'Competitive Bidding', true,
      1, 2, 2, 12, 0.35, array['Terms of reference'], null, v_enc, 2026);
    perform pg_temp.add_line(v_ppmp, v_rows[3], 1, 'Training venue, meals and learning materials', 'goods', false,
      4, 'batch', 'Per the approved training design', 'Small Value Procurement', false,
      3, 3, 4, 11, 0.70, array['Approved training design', 'Price monitoring report'], null, v_enc, 2026);
    if doc.rn % 5 = 0 and coalesce(doc.ptype, 'infrastructure') = 'infrastructure' then
      perform pg_temp.add_line(v_ppmp, v_rows[4], 1, 'Works by administration: ' || coalesce(doc.title, 'office facilities'),
        'infrastructure', true, 1, 'lot', 'Per the approved program of work', null, null,
        null, null, 4, 11, 0.80, array['Program of work', 'Detailed estimates'],
        'Undertaken by administration.', v_enc, 2026);
    else
      perform pg_temp.add_line(v_ppmp, v_rows[4], 1,
        case coalesce(doc.ptype, 'infrastructure')
          when 'infrastructure' then 'Civil works: ' || coalesce(doc.title, 'office facilities')
          when 'consulting'     then 'Consulting services: ' || doc.title
          else                       'Supply and delivery: ' || doc.title end,
        coalesce(doc.ptype, 'infrastructure'), false, 1, 'lot',
        case coalesce(doc.ptype, 'infrastructure')
          when 'infrastructure' then 'Per the approved plans, program of work and detailed estimates'
          when 'consulting'     then 'Per the approved terms of reference'
          else                       'Per the approved technical specifications' end,
        'Competitive Bidding', true, 2, 4, 5, 11, 0.80,
        array['Detailed engineering design', 'Program of work'], null, v_enc, 2026);
    end if;
    perform pg_temp.add_line(v_ppmp, v_rows[5], 1, 'Desktop computers, printers and peripherals', 'goods', false,
      10, 'unit', 'Minimum specifications per the City Information Office', 'Competitive Bidding', true,
      2, 3, 4, 5, 0.85, array['Technical specifications'], null, v_enc, 2026);

    -- Version 1, Indicative, issued.
    perform pg_temp.read_lines(v_ppmp, 'department', 'approved', v_head,
      make_timestamptz(2025, 10, 13 + doc.rn % 10, 10, 0, 0), 'Checked against the approved AIP.');
    update tracks.ppmps
       set status = 'submitted', stage = 'indicative',
           submitted_at = make_timestamptz(2025, 10, 14 + doc.rn % 10, 9, 0, 0), submitted_by = v_head
     where id = v_ppmp;
    perform pg_temp.read_lines(v_ppmp, 'bac', 'approved', v_bac,
      make_timestamptz(2025, 11, 3 + doc.rn % 15, 14, 0, 0));
    perform pg_temp.issue(v_ppmp, make_timestamptz(2025, 11, 5 + doc.rn % 15, 11, 0, 0), v_bac);

    -- The update: version 2, linked to the ordinance, one line added.
    update tracks.ppmps
       set status = 'draft', version_no = 2, stage = null, enactment_id = v_enact
     where id = v_ppmp;
    v_line := pg_temp.add_line(v_ppmp, v_rows[2], 3, 'Fuel, oil and lubricants for official vehicles', 'goods_gss', false,
      12, 'month', null, 'Small Value Procurement', false,
      1, 1, 2, 12, 0.15, array['Trip tickets of the previous year'],
      'Added in the Final PPMP: the appropriation ordinance funds fuel apart from office supplies.', v_enc, 2026);

    continue when v_fate = 'draft';

    perform pg_temp.read_lines(v_ppmp, 'department', 'approved', v_head,
      make_timestamptz(2026, 1, 5 + doc.rn % 10, 10, 0, 0), 'Basis checked against the ordinance.', v_line);
    update tracks.ppmps
       set status = 'submitted', stage = 'final',
           submitted_at = case when v_fate = 'issued'
                               then make_timestamptz(2026, 1, 6 + doc.rn % 10, 9, 0, 0)
                               else make_timestamptz(2026, 12, 1 + doc.rn % 10, 9, 0, 0) end,
           submitted_by = v_head
     where id = v_ppmp;

    if v_fate = 'issued' then
      perform pg_temp.read_lines(v_ppmp, 'bac', 'approved', v_bac,
        make_timestamptz(2026, 1, 16 + doc.rn % 8, 14, 0, 0), null, v_line);
      perform pg_temp.issue(v_ppmp, make_timestamptz(2026, 1, 20 + doc.rn % 8, 11, 0, 0), v_bac);
    elsif v_fate = 'returned' then
      perform pg_temp.read_lines(v_ppmp, 'bac', 'returned', v_bac,
        make_timestamptz(2026, 12, 9, 14, 0, 0),
        'Fuel is a common-use item: procure it under the General Services Office''s consolidated contract.', v_line);
      perform pg_temp.read_lines(v_ppmp, 'department', 'withdrawn', v_bac,
        make_timestamptz(2026, 12, 9, 14, 5, 0),
        'Fuel is a common-use item: procure it under the General Services Office''s consolidated contract.', v_line);
      update tracks.ppmps set status = 'returned' where id = v_ppmp;
    end if;
  end loop;

  -- -------------------------------------------------------------------------
  -- Plans for two statutory documents: Final from the start, issued
  -- -------------------------------------------------------------------------
  for doc in
    select a.id as aip_id
      from tracks.aips a
      join tracks.statutory_funds sf on sf.id = a.fund_id
     where a.period_id = v_period and sf.code in ('CDF20', 'CDRRMF')
  loop
    insert into tracks.ppmps (aip_id, opened_at, opened_by, enactment_id)
    values (doc.aip_id, make_timestamptz(2026, 1, 5, 9, 0, 0), v_admin, v_enact)
    returning id into v_ppmp;

    for v_row in
      select p.id from tracks.ppas p
       where p.aip_id = doc.aip_id and p.row_kind = 'ppa' order by p.sort_order
    loop
      perform pg_temp.add_line(v_ppmp, v_row, 1,
        (select case when category = 'development' then 'Works and materials: ' else 'Goods and services: ' end
                || description from tracks.ppas where id = v_row),
        (select case when category = 'development' then 'infrastructure' else 'goods' end from tracks.ppas where id = v_row),
        false, 1, 'lot', 'Per the approved program of work or specifications', 'Competitive Bidding', true,
        2, 3, 4, 10, 0.85, array['Program of work'], null, v_enc, 2026);
    end loop;

    perform pg_temp.read_lines(v_ppmp, 'department', 'approved', v_head,
      make_timestamptz(2026, 1, 8, 10, 0, 0), 'Checked against the approved fund document.');
    update tracks.ppmps
       set status = 'submitted', stage = 'final',
           submitted_at = make_timestamptz(2026, 1, 9, 9, 0, 0), submitted_by = v_head
     where id = v_ppmp;
    perform pg_temp.read_lines(v_ppmp, 'bac', 'approved', v_bac, make_timestamptz(2026, 1, 19, 14, 0, 0));
    perform pg_temp.issue(v_ppmp, make_timestamptz(2026, 1, 22, 11, 0, 0), v_bac);
  end loop;

  perform tracks.write_audit('SAMPLE_DATA_LOADED', 'aip_periods', v_period, null,
    jsonb_build_object('year', v_year, 'ppa_rows', v_n),
    'Sample CY 2026 programme loaded for demonstrations.');
end;
$$;

-- ---------------------------------------------------------------------------
-- What it built, for the record of this run
-- ---------------------------------------------------------------------------

select
  (select status from tracks.aip_periods where year = 2026)                                as period_status,
  (select count(*) from tracks.aips a join tracks.aip_periods p on p.id = a.period_id
    where p.year = 2026)                                                                    as documents,
  (select count(*) from tracks.ppas x join tracks.aips a on a.id = x.aip_id
     join tracks.aip_periods p on p.id = a.period_id where p.year = 2026 and x.row_kind = 'ppa') as ppa_rows,
  (select total_amount from tracks.v_period_totals t join tracks.aip_periods p on p.id = t.period_id
    where p.year = 2026 and t.kind = 'annual' and t.fund_id is null)                        as annual_grand_total,
  (select count(*) from tracks.ppmps m join tracks.aips a on a.id = m.aip_id
     join tracks.aip_periods p on p.id = a.period_id where p.year = 2026)                   as plans,
  (select string_agg(status || ':' || n, ', ' order by status) from (
     select m.status, count(*) n from tracks.ppmps m join tracks.aips a on a.id = m.aip_id
       join tracks.aip_periods p on p.id = a.period_id where p.year = 2026 group by 1) s)   as plan_statuses;

commit;
