-- seed.sql — applied by `supabase db reset --local` after the migrations.
-- Reference data taken from CY 2027 Annual Investment Program_Consolidated v3:
-- the three sector worksheets and the CODE NUMBER column of SUMMARY.

insert into tracks.lgu_settings (id, lgu_name, lgu_type, province, region)
values (true, 'Bayugan', 'City', 'Agusan del Sur', 'Caraga')
on conflict (id) do nothing;

insert into tracks.sectors (code, name, sheet_name, heading, summary_label, sort_order) values
  ('PUBLIC',   'Public Services',   'PUBLIC SERVICES Sector',   'GENERAL PUBLIC SECTOR',       'GOVERNANCE SECTOR',           1),
  ('ECONOMIC', 'Economic Services', 'ECONOMIC SERVICES Sector', 'ECONOMIC DEVELOPMENT SECTOR', 'ECONOMIC DEVELOPMENT SECTOR', 2),
  ('SOCIAL',   'Social Services',   'SOCIAL SERVICES Sector',   'SOCIAL DEVELOPMENT SECTOR',   'SOCIAL DEVELOPMENT SECTOR',   3)
on conflict (code) do nothing;

-- Departments, in the order the worksheets list them. An office has no sector:
-- each PPA states its own (0037).
insert into tracks.departments (code, name, display_name, code_number, sort_order)
select d.code, d.name, dn.display_name, d.code_number, d.sort_order
from (values
  ('CMO',       'City Mayor''s Office',                                     1,  1),
  ('CVMO',      'City Vice Mayor''s Office',                                2,  2),
  ('SP-SEC',    'Secretary to the Sangguniang Panlungsod',                  4,  3),
  ('CAdmO',     'City Administrator''s Office',                            13,  4),
  ('CHRMO',     'City Human Resource Management Office',                   24,  5),
  ('CGSO',      'City General Services Office',                            17,  6),
  ('CPDSO',     'City Planning and Development Services Office',            9,  7),
  ('CBO',       'City Budget Office',                                       8,  8),
  ('CTO',       'City Treasurer''s Office',                                 5,  9),
  ('CAO',       'City Accounting Office',                                   7, 10),
  ('CAssO',     'City Assessor''s Office',                                  6, 11),
  ('OCBO',      'Office of the City Building Official',                    40, 12),
  ('CLO',       'City Legal Office',                                       14, 13),
  ('CIO',       'City Information Office',                                 19, 14),
  ('CCRO',      'City Civil Registrar''s Office',                          12, 15),
  ('CAgrO',     'City Agriculture Office',                                 20, 16),
  ('CVetO',     'City Veterinary Office',                                  15, 17),
  ('CCDO',      'City Cooperative Development Office',                     23, 18),
  ('CTourismO', 'City Tourism Office',                                     41, 19),
  ('PESO',      'Public Employment and Services Office',                   43, 20),
  ('CENRO',     'City Environment and Natural Resources Office',           22, 21),
  ('CEO',       'City Engineering Office',                                 10, 22),
  ('CArchO',    'City Architect Office',                                   18, 23),
  ('CHO',       'City Health Office',                                      11, 24),
  ('MAAMI',     'Magdalena A. Asis Medical Infirmary',                     38, 25),
  ('CSWDO',     'City Social Welfare Development Office',                  16, 26),
  ('CCB',       'City College of Bayugan',                                 44, 27),
  ('CDRRMO',    'City Disaster Risk Reduction and Management Office',      39, 28)
) as d(code, name, code_number, sort_order)
-- display_name is what prints on the department band row: "City Mayor's Office (CMO)"
cross join lateral (select d.name || ' (' || d.code || ')' as display_name) dn
on conflict (code) do nothing;

-- ---------------------------------------------------------------------------
-- Bootstrap administrator.
--
-- auth_user_id is null on purpose. tracks.claim_invite() binds this row on the
-- first Google sign-in with a matching address — no trigger on auth.users, and
-- nothing here depends on an auth user existing yet.
-- ---------------------------------------------------------------------------

insert into tracks.profiles (email, full_name, global_role)
values ('berlcamp@gmail.com', 'Berl Campomanes', 'super_admin')
on conflict (email) do nothing;

insert into tracks.user_roles (profile_id, role)
select id, 'planning_admin' from tracks.profiles where email = 'berlcamp@gmail.com'
on conflict (profile_id) where department_id is null do nothing;

insert into tracks.aip_periods (year, title, draft_label, nta_amount, status)
values (2027, 'CY 2027 Annual Investment Program', '1st DRAFT', 2194073955.00, 'open')
on conflict (year) do nothing;

-- ---------------------------------------------------------------------------
-- One department AIP with real rows, so the grid, the totals and the export
-- have something to render on a fresh database. The first row is a column-C
-- heading: a caption carrying its text and nothing else.
--
-- SUBMITTED, not draft: a draft is private to its office (0035), so a draft
-- here would leave City Planning, Budget and Accounting a blank consolidated
-- programme, monitoring report and worklist. Submitted is City Planning's
-- reading stage, where everyone reads it and City Planning can still edit and
-- insert. The office's own encoding is shown on the supplemental below, which
-- stays a draft.
-- ---------------------------------------------------------------------------

with per as (select id from tracks.aip_periods where year = 2027),
     dep as (select id from tracks.departments where code = 'CMO')
insert into tracks.aips (period_id, department_id, kind, status, submitted_at)
select per.id, dep.id, 'annual', 'submitted', now() from per, dep
on conflict do nothing;

with a as (
  select a.id as aip_id, a.department_id from tracks.aips a
  join tracks.departments d on d.id = a.department_id
  join tracks.aip_periods p on p.id = a.period_id
  where d.code = 'CMO' and p.year = 2027 and a.kind = 'annual'
)
insert into tracks.ppas (aip_id, department_id, row_kind, description,
                         implementing_office, start_date, end_date, expected_output,
                         funding_source, amount_ps, amount_mooe, amount_fe, amount_co,
                         ref_code, sort_order, sector_id)
select a.aip_id, a.department_id, v.row_kind, v.description,
       v.office, v.starts, v.ends, v.expected_output,
       v.funding, v.ps, v.mooe, 0, v.co, v.ref_code, v.sort_order,
       (select s.id from tracks.sectors s where s.code = v.sector)
from a, (values
  ('header', 'General and Administrative Operation',
   null::text, null::date, null::date, null::text, null::text,
   0::numeric, 0::numeric, 0::numeric, null::text, 1, null::text),
  ('ppa', 'Administrative Cost for Salaries, Wages, and Benefits',
   'City Mayor''s Office', date '2027-01-01', date '2027-12-31',
   'Provided Salaries and Wages for the services rendered by CMO Personnel', 'GF',
   86222053.00, 0.00, 0.00, '1000-000-2-1-01-001-001-001', 2, 'PUBLIC'),
  ('ppa', 'Administrative Cost for Travelling (Local)',
   'City Mayor''s Office', date '2027-01-01', date '2027-12-31',
   'Provided Allocation for Transportation, Travel per Diems and Ferriage', 'GF',
   0.00, 7000000.00, 0.00, '1000-000-2-1-01-001-001-002', 3, 'PUBLIC'),
  ('ppa', 'Acquisition of Office Supplies',
   'City Mayor''s Office', date '2027-01-01', date '2027-12-31',
   'Procured Office Supplies based on the approved Project Procurement Management Plan', 'GF',
   0.00, 3500000.00, 0.00, '1000-000-2-1-01-001-001-007', 4, 'PUBLIC'),
  ('ppa', 'Acquisition of Office Equipment',
   'City Mayor''s Office', date '2027-01-01', date '2027-12-31',
   'Procured Office Equipment based on the approved Project Procurement Management Plan', 'GF',
   0.00, 0.00, 20000000.00, '1000-000-2-1-01-001-001-0030', 5, 'PUBLIC'),
  -- The same office, another sector: its sheet is Social Services, not the
  -- CMO's. Coded 3000 in the office's own CY 2027 workbook.
  ('ppa', 'Provision of Scholarship for Under Graduate',
   'City Mayor''s Office', date '2027-01-01', date '2027-12-31',
   'Provided scholarship assistance to qualified under graduate students', 'GF',
   0.00, 5000000.00, 0.00, '3000-000-2-1-01-001-001-005', 6, 'SOCIAL')
) as v(row_kind, description, office, starts, ends, expected_output, funding,
       ps, mooe, co, ref_code, sort_order, sector)
where not exists (select 1 from tracks.ppas p where p.aip_id = (select aip_id from a));

-- ---------------------------------------------------------------------------
-- A supplemental for the same office and year.
--
-- Not decoration: a great deal of the application only exists in the presence
-- of a SECOND document for one office in one year, and none of it renders on a
-- stack that has a single annual AIP — the submission switcher and its
-- combined figure, the Annual / Supplementals tab above the consolidated grid,
-- `?kind=supplemental` consolidating them as their own document. A local
-- database without one hides every rule about how the two are kept apart.
--
-- It only ADDS rows, which is what a supplemental is: there is no realignment
-- to model and no before/after to print, so nothing here amends a figure in
-- the annual programme above. Its money is a document of its own and is never
-- folded into the annual GRAND TOTAL.
-- ---------------------------------------------------------------------------

with per as (select id from tracks.aip_periods where year = 2027),
     dep as (select id from tracks.departments where code = 'CMO')
insert into tracks.aips (period_id, department_id, kind, supplemental_no, status)
select per.id, dep.id, 'supplemental', 1, 'draft' from per, dep
on conflict do nothing;

with a as (
  select a.id as aip_id, a.department_id from tracks.aips a
  join tracks.departments d on d.id = a.department_id
  join tracks.aip_periods p on p.id = a.period_id
  where d.code = 'CMO' and p.year = 2027
    and a.kind = 'supplemental' and a.supplemental_no = 1
)
insert into tracks.ppas (aip_id, department_id, row_kind, description,
                         implementing_office, start_date, end_date, expected_output,
                         funding_source, amount_ps, amount_mooe, amount_fe, amount_co,
                         ref_code, sort_order, sector_id)
select a.aip_id, a.department_id, v.row_kind, v.description,
       v.office, v.starts, v.ends, v.expected_output,
       v.funding, v.ps, v.mooe, 0, v.co, v.ref_code, v.sort_order,
       (select s.id from tracks.sectors s where s.code = v.sector)
from a, (values
  ('ppa', 'Acquisition of One (1) Unit Rescue Vehicle',
   'City Mayor''s Office', date '2027-07-01', date '2027-12-31',
   'Procured one rescue vehicle for the City Disaster Risk Reduction Office', 'GF',
   0.00::numeric, 0.00::numeric, 12000000.00::numeric,
   '1000-000-2-1-01-001-002-001', 1, 'PUBLIC'),
  ('ppa', 'Additional Support to the City Peace and Order Council',
   'City Mayor''s Office', date '2027-07-01', date '2027-12-31',
   'Conducted additional peace and order activities in the second semester', 'GF',
   0.00, 2500000.00, 0.00,
   '1000-000-2-1-01-001-002-002', 2, 'PUBLIC')
) as v(row_kind, description, office, starts, ends, expected_output, funding,
       ps, mooe, co, ref_code, sort_order, sector)
where not exists (select 1 from tracks.ppas p where p.aip_id = (select aip_id from a));

-- ---------------------------------------------------------------------------
-- Statutory funds.
--
-- The four the office files beside the annual programme. No department
-- assignments are seeded: which office administers which fund is the City
-- Planning Office's to state, and a wrong default is a Start button appearing
-- where nobody expected one. Until an administrator assigns a department in
-- Settings, no department sees a statutory Start option at all.
-- ---------------------------------------------------------------------------

insert into tracks.statutory_funds
  (code, name, short_label, sheet_name, percentage, sort_order) values
  ('CDF20',  '20% Development Fund',
             '20% CDF',    '20% CDF',    20.00, 1),
  ('CDRRMF', '5% Disaster Risk Reduction and Management Fund',
             '5% CDRRMF',  '5% CDRRMF',   5.00, 2),
  ('GAD',    '5% Gender and Development Fund',
             '5% GAD',     '5% GAD',      5.00, 3),
  ('LCPC',   '1% Local Council for the Protection of Children Fund',
             '1% LCPC',    '1% LCPC',     1.00, 4)
on conflict (code) do nothing;
