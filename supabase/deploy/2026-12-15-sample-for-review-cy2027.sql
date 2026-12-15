-- 2026-12-15-sample-for-review-cy2027.sql — a CY 2027 programme waiting for the
-- City Planning Sector Officers. ONE-OFF: paste it into the SQL Editor after
-- 2026-12-15-clear-all-data.sql.
--
-- What it builds, in the CY 2027 period (created if there is none):
--   * every active office EXCEPT City Planning (CPDSO), whose AIP is typed in
--     live: one annual AIP of 5 to 10 PPAs, SUBMITTED to City Planning;
--   * a sector on every PPA, with several offices spanning two or three;
--   * a complete Project Profile on every Development PPA, so that a sector
--     officer can approve it;
--   * the department head's approval on every PPA, which submitting needs, and
--     NO City Planning decision on any of them. Nothing is approved, returned or
--     accepted, and there is no money, procurement plan, fund or supplemental.
--
-- Marked as the CY 2026 sample is: every reference starts SAMPLE-, and the
-- people on it are "(sample)" profiles that cannot sign in. Take it out with
-- 2026-12-15-remove-sample-data.sql, which leaves CPDSO's own AIP alone.
--
-- It refuses, and changes nothing, if any office but CPDSO already has a CY 2027
-- document, or if the period is past encoding.

begin;

do $$
begin
  if exists (select 1 from tracks.aips a
               join tracks.aip_periods per on per.id = a.period_id
               join tracks.departments d on d.id = a.department_id
              where per.year = 2027 and d.code <> 'CPDSO') then
    raise exception 'Refusing: CY 2027 already holds documents of other offices. Clear them first.';
  end if;
  if exists (select 1 from tracks.aip_periods where year = 2027 and status not in ('open', 'consolidating')) then
    raise exception 'Refusing: CY 2027 is no longer open for submissions.';
  end if;
  if not exists (select 1 from tracks.departments where code = 'CPDSO') then
    raise exception 'Refusing: there is no office with the code CPDSO to leave out.';
  end if;
  if (select count(*) from tracks.sectors where code in ('PUBLIC', 'ECONOMIC', 'SOCIAL')) <> 3 then
    raise exception 'Refusing: the sectors PUBLIC, ECONOMIC and SOCIAL must all exist.';
  end if;
end;
$$;

-- Each office's main project. An office not listed gets a generic one.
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

-- What else each office does, from its sixth PPA on.
create temporary table sample_more (
  code        text not null,
  n           int  not null,
  sector      text not null,
  category    text not null,
  description text not null,
  amount      numeric not null,
  barangay    text,
  output      text not null
) on commit drop;

insert into sample_more values
  ('CMO', 6, 'SOCIAL', 'mooe', 'Assistance to Individuals in Crisis Situation', 6000000, null, 'Qualified indigents given medical, burial and transportation assistance'),
  ('CMO', 7, 'SOCIAL', 'mooe', 'Scholarship Program for Undergraduate Students', 5000000, null, 'Scholars supported for two semesters'),
  ('CMO', 8, 'PUBLIC', 'mooe', 'Peace and Order and Public Safety Program', 4500000, null, 'Peace and order activities carried out with the PNP and barangay tanods'),
  ('CMO', 9, 'ECONOMIC', 'development', 'Installation of Solar Street Lights at Brgy. Canayugan', 7500000, 'Canayugan', 'One hundred solar street lights installed'),
  ('CVMO', 6, 'PUBLIC', 'mooe', 'Conduct of Barangay Legislative Consultations', 900000, null, 'Consultations held in every district'),
  ('CVMO', 7, 'PUBLIC', 'mooe', 'Legislative Research and Codification of Ordinances', 750000, null, 'Codified ordinances published'),
  ('SP-SEC', 6, 'PUBLIC', 'mooe', 'Publication of Ordinances and Public Hearings', 600000, null, 'Ordinances published and hearings documented'),
  ('CAdmO', 6, 'PUBLIC', 'mooe', 'Citizen''s Charter Review and Ease of Doing Business Compliance', 450000, null, 'Updated Citizen''s Charter posted in every office'),
  ('CAdmO', 7, 'PUBLIC', 'mooe', 'Employee Wellness and Gender-Responsive Workplace Program', 600000, null, 'Wellness activities held each quarter'),
  ('CAdmO', 8, 'PUBLIC', 'development', 'Repair of the City Hall Records Center', 2200000, 'Poblacion', 'Repaired and fire-safe records center'),
  ('CHRMO', 6, 'PUBLIC', 'mooe', 'Recruitment, Selection and Placement Program', 350000, null, 'Vacant plantilla positions filled'),
  ('CHRMO', 7, 'PUBLIC', 'mooe', 'Program on Awards and Incentives for Service Excellence', 800000, null, 'Awards conferred on qualified employees'),
  ('CGSO', 6, 'PUBLIC', 'mooe', 'Maintenance of Government Buildings and Grounds', 3800000, null, 'City buildings and grounds maintained'),
  ('CGSO', 7, 'PUBLIC', 'mooe', 'Inventory and Disposal of Unserviceable Property', 400000, null, 'Inventory completed and unserviceable property disposed of'),
  ('CGSO', 8, 'ECONOMIC', 'development', 'Acquisition of Service Vehicles and Dump Truck', 9500000, 'Poblacion', 'Two service vehicles and one dump truck delivered'),
  ('CBO', 6, 'PUBLIC', 'mooe', 'Budget Forum and Technical Budget Hearings', 350000, null, 'Budget forum and hearings held on schedule'),
  ('CTO', 6, 'PUBLIC', 'mooe', 'Tax Information and Collection Campaign', 900000, null, 'Campaign carried out in every barangay'),
  ('CTO', 7, 'ECONOMIC', 'mooe', 'Business One-Stop Shop Operation', 650000, null, 'Business permits processed within the prescribed time'),
  ('CAO', 6, 'PUBLIC', 'mooe', 'Pre-Audit and Financial Reporting Enhancement', 300000, null, 'Financial statements submitted on time'),
  ('CAO', 7, 'PUBLIC', 'development', 'Document Archiving Facility for Vouchers', 1100000, 'Poblacion', 'Archiving facility with compact shelving'),
  ('CAssO', 6, 'PUBLIC', 'mooe', 'Tax Declaration Records Updating', 700000, null, 'Tax declarations updated and reconciled'),
  ('OCBO', 6, 'PUBLIC', 'mooe', 'Annual Inspection of Buildings and Structures', 550000, null, 'Public and commercial buildings inspected'),
  ('OCBO', 7, 'SOCIAL', 'mooe', 'Building Safety Orientation for Barangay Officials', 250000, null, 'Barangay officials oriented on the Building Code'),
  ('CLO', 6, 'PUBLIC', 'mooe', 'Litigation and Legal Research Support', 500000, null, 'City represented in all pending cases'),
  ('CIO', 6, 'PUBLIC', 'mooe', 'Production of the City Newsletter and Annual Report', 650000, null, 'Quarterly newsletters and one annual report published'),
  ('CIO', 7, 'ECONOMIC', 'mooe', 'Investment Promotion Media Campaign', 800000, null, 'Promotional materials produced and aired'),
  ('CIO', 8, 'PUBLIC', 'development', 'Upgrading of the City Website and Data Center', 2600000, 'Poblacion', 'Upgraded website and data center in use'),
  ('CCRO', 6, 'SOCIAL', 'mooe', 'Mass Wedding and Free Registration Program', 500000, null, 'Couples wed and registered free of charge'),
  ('CCRO', 7, 'PUBLIC', 'mooe', 'Civil Registry Records Preservation', 450000, null, 'Registry books rebound and digitized'),
  ('CAgrO', 6, 'ECONOMIC', 'mooe', 'High-Value Crops Development Program', 2800000, null, 'Seedlings and inputs given to enrolled growers'),
  ('CAgrO', 7, 'ECONOMIC', 'mooe', 'Inland Fishery Support Services', 1500000, null, 'Fingerlings dispersed to fishpond operators'),
  ('CAgrO', 8, 'ECONOMIC', 'development', 'Construction of Solar Dryer at Brgy. Getsemane', 1800000, 'Getsemane', 'One multi-purpose solar dryer'),
  ('CAgrO', 9, 'ECONOMIC', 'development', 'Rehabilitation of Communal Irrigation Canal at Brgy. Pinagalaan', 4200000, 'Pinagalaan', 'One kilometre of canal rehabilitated'),
  ('CAgrO', 10, 'SOCIAL', 'mooe', 'Community Gardens for Household Food Security', 700000, null, 'Community gardens established in partner barangays'),
  ('CVetO', 6, 'SOCIAL', 'mooe', 'Rabies Control and Prevention Program', 1200000, null, 'Dogs vaccinated and stray animals impounded'),
  ('CVetO', 7, 'ECONOMIC', 'mooe', 'African Swine Fever Monitoring and Biosecurity', 900000, null, 'Checkpoints operated and farms monitored'),
  ('CVetO', 8, 'ECONOMIC', 'development', 'Improvement of the City Slaughterhouse', 5200000, 'Poblacion', 'Slaughterhouse compliant with meat inspection standards'),
  ('CCDO', 6, 'ECONOMIC', 'mooe', 'Cooperative Month Celebration and Trade Fair', 400000, null, 'Trade fair held with participating cooperatives'),
  ('CCDO', 7, 'ECONOMIC', 'mooe', 'Livelihood Assistance to Primary Cooperatives', 1500000, null, 'Cooperatives given livelihood assistance'),
  ('CTourismO', 6, 'ECONOMIC', 'mooe', 'City Festival and Cultural Events', 4500000, null, 'City festival held'),
  ('CTourismO', 7, 'ECONOMIC', 'mooe', 'Tour Guide and Homestay Training', 450000, null, 'Guides and homestay operators trained'),
  ('CTourismO', 8, 'SOCIAL', 'mooe', 'Preservation of Local Culture and Arts', 800000, null, 'Cultural mapping completed and arts groups supported'),
  ('PESO', 6, 'SOCIAL', 'mooe', 'Local Recruitment Activities and Job Fairs', 500000, null, 'Four job fairs held'),
  ('PESO', 7, 'ECONOMIC', 'mooe', 'Skills Training for Displaced Workers', 1200000, null, 'Displaced workers trained and certified'),
  ('CENRO', 6, 'ECONOMIC', 'mooe', 'Solid Waste Collection and Disposal Operations', 6500000, null, 'Waste collected daily in serviced barangays'),
  ('CENRO', 7, 'ECONOMIC', 'mooe', 'Urban Greening and Riverbank Tree Planting', 900000, null, 'Ten thousand seedlings planted'),
  ('CENRO', 8, 'SOCIAL', 'mooe', 'Clean-Up Drives and Environmental Education', 350000, null, 'Schools and barangays reached'),
  ('CENRO', 9, 'ECONOMIC', 'development', 'Improvement of the Sanitary Landfill', 8800000, 'Poblacion', 'Additional landfill cell in operation'),
  ('CEO', 6, 'ECONOMIC', 'mooe', 'Routine Maintenance of City Roads and Bridges', 7200000, null, 'City roads and bridges kept passable'),
  ('CEO', 7, 'ECONOMIC', 'development', 'Concreting of Barangay Road at Brgy. Bucac', 12500000, 'Bucac', 'One kilometre of concrete road'),
  ('CEO', 8, 'ECONOMIC', 'development', 'Construction of Box Culvert at Brgy. Sagmone', 4600000, 'Sagmone', 'One double-barrel box culvert'),
  ('CEO', 9, 'SOCIAL', 'development', 'Construction of Multi-Purpose Covered Court at Brgy. Hamogaway', 6800000, 'Hamogaway', 'One covered court used as an evacuation area'),
  ('CEO', 10, 'SOCIAL', 'development', 'Expansion of Level III Water System at Brgy. Katipunan', 9300000, 'Katipunan', 'Water connections for three hundred households'),
  ('CArchO', 6, 'ECONOMIC', 'mooe', 'Preparation of Plans for City Infrastructure Projects', 600000, null, 'Plans and renderings completed'),
  ('CArchO', 7, 'SOCIAL', 'development', 'Development of the City Park and Playground', 5400000, 'Poblacion', 'Accessible park and playground open to the public'),
  ('CHO', 6, 'SOCIAL', 'mooe', 'Procurement of Essential Medicines and Vaccines', 8500000, null, 'Rural health units stocked for twelve months'),
  ('CHO', 7, 'SOCIAL', 'mooe', 'Maternal, Newborn and Child Health Program', 2600000, null, 'Mothers and infants given complete services'),
  ('CHO', 8, 'SOCIAL', 'mooe', 'Dengue and Communicable Disease Control', 1800000, null, 'Surveillance and control carried out in every barangay'),
  ('CHO', 9, 'SOCIAL', 'mooe', 'Nutrition Program for Children Under Five', 2200000, null, 'Underweight children enrolled and monitored'),
  ('CHO', 10, 'SOCIAL', 'development', 'Acquisition of a Patient Transport Vehicle', 3500000, 'Poblacion', 'One patient transport vehicle in service'),
  ('MAAMI', 6, 'SOCIAL', 'mooe', 'Medicines and Medical Supplies for Patients', 6800000, null, 'Infirmary stocked for twelve months'),
  ('MAAMI', 7, 'SOCIAL', 'mooe', 'Medical Waste Management', 700000, null, 'Hazardous waste treated and hauled'),
  ('MAAMI', 8, 'SOCIAL', 'development', 'Expansion of the Emergency Room', 7600000, 'Poblacion', 'Emergency room expanded by six beds'),
  ('CSWDO', 6, 'SOCIAL', 'mooe', 'Social Services for Senior Citizens', 3200000, null, 'Senior citizens given assistance and activities'),
  ('CSWDO', 7, 'SOCIAL', 'mooe', 'Assistance to Persons with Disability', 1800000, null, 'Assistive devices distributed'),
  ('CSWDO', 8, 'SOCIAL', 'mooe', 'Supplementary Feeding in Child Development Centers', 4100000, null, 'Children fed for 120 days'),
  ('CSWDO', 9, 'SOCIAL', 'mooe', 'Solo Parents Support Program', 1100000, null, 'Registered solo parents assisted'),
  ('CSWDO', 10, 'ECONOMIC', 'mooe', 'Sustainable Livelihood Assistance for Indigent Families', 2400000, null, 'Families given start-up capital and training'),
  ('CCB', 6, 'SOCIAL', 'mooe', 'Student Financial Assistance and Guidance Services', 2700000, null, 'Students assisted for two semesters'),
  ('CCB', 7, 'SOCIAL', 'mooe', 'Faculty Research and Extension Program', 900000, null, 'Research completed and extension work delivered'),
  ('CCB', 8, 'SOCIAL', 'development', 'Acquisition of Library Books and Laboratory Equipment', 3100000, 'Poblacion', 'Library and laboratories compliant with CHED standards'),
  ('CDRRMO', 6, 'SOCIAL', 'mooe', 'Emergency Operations Center Operation', 3400000, null, 'Operations center staffed at all hours'),
  ('CDRRMO', 7, 'SOCIAL', 'mooe', 'First Responders Training and Certification', 950000, null, 'Responders trained and certified'),
  ('CDRRMO', 8, 'SOCIAL', 'development', 'Construction of an Evacuation Center at Brgy. Saguma', 14500000, 'Saguma', 'One evacuation center for one hundred families'),
  ('CDRRMO', 9, 'ECONOMIC', 'development', 'Riverbank Protection at Brgy. Verdu', 11800000, 'Verdu', 'Three hundred metres of riverbank protected');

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
    case when v_dev then 'To deliver "' || p_desc || '" within CY 2027 and within the approved budget.' end,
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

do $$
declare
  v_year   constant int := 2027;
  v_period uuid;
  v_head   uuid := pg_temp.sample_profile('head', 'Department Head (sample)');
  v_enc    uuid := pg_temp.sample_profile('encoder', 'Encoder (sample)');
  d        record;
  m        record;
  v_proj   record;
  v_aip    uuid;
  v_row    uuid;
  v_at     timestamptz;
  v_n      int := 0;
begin
  select id into v_period from tracks.aip_periods where year = v_year;
  if v_period is null then
    insert into tracks.aip_periods (year, title, status)
    values (v_year, 'CY 2027 Annual Investment Program', 'open')
    returning id into v_period;
  end if;

  for d in
    select dep.id, dep.code, dep.display_name,
           row_number() over (order by dep.sort_order, dep.code)::int as idx
      from tracks.departments dep
     where dep.active and dep.code <> 'CPDSO'
     order by dep.sort_order, dep.code
  loop
    select * into v_proj from sample_projects where code = d.code;
    if not found then
      select d.code, 'PUBLIC', 'PUBLIC', 'Improvement of Office Facilities', 'Poblacion',
             'Office facilities improved', 'Clients and personnel of the office',
             'infrastructure', 0.6, 'Repair and improvement works', 'Furniture and fixtures'
        into v_proj;
    end if;

    v_at := make_timestamptz(2026, 12, 1 + d.idx % 11, 9, 0, 0, 'Asia/Manila');

    insert into tracks.aips (period_id, department_id, kind, status, created_by, created_at)
    values (v_period, d.id, 'annual', 'draft', v_enc, v_at - interval '10 days')
    returning id into v_aip;

    insert into tracks.ppas (aip_id, department_id, row_kind, description, sort_order, created_by)
    values (v_aip, d.id, 'header', 'General Administration and Support Services', 1, v_enc),
           (v_aip, d.id, 'header', 'Programs, Projects and Activities', 5, v_enc);

    perform pg_temp.add_ppa(v_aip, d.id, 2, 'SAMPLE-' || d.code || '-01',
      'Salaries, Wages and Other Personnel Benefits', d.display_name,
      make_date(v_year, 1, 1), make_date(v_year, 12, 31),
      'Salaries and benefits of plantilla personnel paid for twelve months', 'General Fund',
      round(5500000 + (d.idx * 379000) % 9000000, -3), 0, 0, 'ps', null, null, v_enc, v_proj.sector);
    perform pg_temp.add_ppa(v_aip, d.id, 3, 'SAMPLE-' || d.code || '-02',
      'Maintenance and Other Operating Expenses', d.display_name,
      make_date(v_year, 1, 1), make_date(v_year, 12, 31),
      'Office operations sustained for twelve months', 'General Fund',
      0, round(1800000 + (d.idx * 137000) % 3000000, -3), 0, 'mooe', null, null, v_enc, v_proj.sector);
    perform pg_temp.add_ppa(v_aip, d.id, 4, 'SAMPLE-' || d.code || '-03',
      'Capacity Development of Personnel', d.display_name,
      make_date(v_year, 2, 1), make_date(v_year, 11, 30),
      'Personnel trained on mandated competencies', 'General Fund',
      0, round(350000 + (d.idx * 23000) % 400000, -3), 0, 'mooe', null, null, v_enc, v_proj.sector);

    v_row := pg_temp.add_ppa(v_aip, d.id, 6, 'SAMPLE-' || d.code || '-04',
      v_proj.title, d.display_name,
      make_date(v_year, 3, 1), make_date(v_year, 11, 30), v_proj.output, 'General Fund',
      0, 250000, round((4000000 + (d.idx * 1130000) % 9000000) * v_proj.scale, -3),
      'development', v_proj.barangay, v_proj.beneficiaries, v_enc, v_proj.proj_sector);
    perform pg_temp.add_components(v_row, v_proj.comp1, v_proj.comp2);

    v_row := pg_temp.add_ppa(v_aip, d.id, 7, 'SAMPLE-' || d.code || '-05',
      'Acquisition of Office and ICT Equipment', d.display_name,
      make_date(v_year, 2, 1), make_date(v_year, 6, 30),
      'Office and ICT equipment procured and in use', 'General Fund',
      0, 0, round(650000 + (d.idx * 57000) % 900000, -3),
      'development', 'Poblacion', 'Personnel and clients of the office', v_enc, v_proj.sector);
    perform pg_temp.add_components(v_row, 'Desktop computers', 'Printers, UPS and peripherals');

    for m in select * from sample_more where code = d.code order by n loop
      v_row := pg_temp.add_ppa(v_aip, d.id, m.n + 2,
        'SAMPLE-' || d.code || '-' || lpad(m.n::text, 2, '0'),
        m.description, d.display_name,
        make_date(v_year, 2, 1), make_date(v_year, 11, 30), m.output, 'General Fund',
        0, case when m.category = 'development' then 0 else m.amount end,
        case when m.category = 'development' then m.amount else 0 end,
        m.category, m.barangay, 'Residents served by the office', v_enc, m.sector);
      if m.category = 'development' then
        perform pg_temp.add_components(v_row, 'Works, goods and materials', 'Supervision and contingency');
      end if;
    end loop;

    -- The head reads every row and signs. City Planning has read none.
    insert into tracks.ppa_reviews (ppa_id, stage, decision, remarks, reviewed_by, reviewed_at)
    select p.id, 'department', 'approved', 'Checked against the office''s plan.', v_head, v_at
      from tracks.ppas p where p.aip_id = v_aip and p.row_kind = 'ppa';

    update tracks.aips
       set status = 'submitted', submitted_at = v_at + interval '2 hours', submitted_by = v_head
     where id = v_aip;
    v_n := v_n + 1;
  end loop;

  perform tracks.write_audit('SAMPLE_DATA_LOADED', 'aip_periods', v_period, null,
    jsonb_build_object('year', v_year, 'documents', v_n),
    'Sample CY 2027 submissions loaded for review.');
end;
$$;

-- What it built: one line per office, all submitted, all waiting.
select d.code, a.status,
       count(*)                                              as ppas,
       count(*) filter (where v.planning_status = 'pending') as waiting_for_sector_officer,
       string_agg(distinct v.sector_code, ', ')              as sectors,
       sum(v.amount_total)                                   as total
  from tracks.aips a
  join tracks.aip_periods per on per.id = a.period_id and per.year = 2027
  join tracks.departments d on d.id = a.department_id
  join tracks.v_ppa_rows v on v.aip_id = a.id and v.row_kind = 'ppa'
 group by d.code, d.sort_order, a.status
 order by d.sort_order;

commit;
