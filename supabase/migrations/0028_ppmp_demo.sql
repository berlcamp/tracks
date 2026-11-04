-- 0028_ppmp_demo.sql — procurement plans in the demo year.
--
-- Four of the demo year's accepted documents gain a plan, in the order the
-- offices stand in the programme: one issued as a Final at version 2 (it was
-- issued as an Indicative first, and updated once the appropriation ordinance
-- was enacted), one issued as an Indicative, one the BAC Secretariat has sent
-- back, and one still a draft. The last accepted document is always left
-- unopened, because opening a plan is something the demonstration has to be
-- able to show being done.
--
-- NO ONE IS SIGNED IN when the seed runs, so it writes the tables directly
-- from inside a definer function rather than calling the workflow functions,
-- which judge the caller. What it writes is the state those functions leave:
-- the issued versions carry a snapshot built by the same query issue_ppmp
-- uses, so reprinting a demo version works the way reprinting a real one does,
-- and the review log is written so that every status reads as it would have
-- after the real sequence.
--
-- Everything is reached through the demo period the caller names, as the rest
-- of the demo is. Nothing here touches a row of another period.

-- ---------------------------------------------------------------------------
-- 1. The clear-out reaches an adjustment by its PPA as well as its ordinance
-- ---------------------------------------------------------------------------
--
-- An adjustment is found through the enactment it was recorded under, and that
-- enactment is not necessarily the demo year's: a row under a real ordinance
-- that names a demo PPA would survive, and then block the deletion of the demo
-- document it points at (RESTRICT). Both routes are scoped to the demo year;
-- the real ordinance itself is never touched.

create or replace function tracks.delete_demo_ppmp_data()
returns void
language plpgsql
security definer
set search_path = tracks, public
as $$
begin
  delete from tracks.ppmp_versions where ppmp_id in (
    select m.id from tracks.ppmps m
    join tracks.aips a on a.id = m.aip_id
    join tracks.aip_periods per on per.id = a.period_id
    where per.is_demo);

  delete from tracks.ppmp_item_reviews where item_id in (
    select i.id from tracks.ppmp_items i
    join tracks.aips a on a.id = i.aip_id
    join tracks.aip_periods per on per.id = a.period_id
    where per.is_demo);

  delete from tracks.ppmp_items where aip_id in (
    select a.id from tracks.aips a
    join tracks.aip_periods per on per.id = a.period_id
    where per.is_demo);

  delete from tracks.ppmps where aip_id in (
    select a.id from tracks.aips a
    join tracks.aip_periods per on per.id = a.period_id
    where per.is_demo);

  delete from tracks.ppa_budget_adjustments where enactment_id in (
    select e.id from tracks.budget_enactments e
    join tracks.aip_periods per on per.id = e.period_id
    where per.is_demo);

  delete from tracks.ppa_budget_adjustments where ppa_id in (
    select p.id from tracks.ppas p
    join tracks.aips a on a.id = p.aip_id
    join tracks.aip_periods per on per.id = a.period_id
    where per.is_demo);

  delete from tracks.budget_enactments where period_id in (
    select id from tracks.aip_periods where is_demo);
end;
$$;

revoke execute on function tracks.delete_demo_ppmp_data() from public;

-- ---------------------------------------------------------------------------
-- 2. Lines
-- ---------------------------------------------------------------------------
--
-- Six lines a plan may draw from, each a share of the limit of the PPA it
-- stands under (MOOE + CO of the AIP row). The shares on a PPA add up to less
-- than the whole, so no plan can be over its limit by rounding. PPA 1 of a demo
-- document is salaries, which are not procured, so lines stand under 2, 3 and 4.

create or replace function tracks.demo_ppmp_add_lines(
  p_ppmp_id uuid,
  p_lines   integer[],
  p_year    integer,
  p_author  uuid
)
returns void
language plpgsql
security definer
set search_path = tracks, public
as $$
declare
  v_aip  uuid;
  v_dept uuid;
begin
  select m.aip_id, a.department_id into v_aip, v_dept
    from tracks.ppmps m join tracks.aips a on a.id = m.aip_id
   where m.id = p_ppmp_id;

  insert into tracks.ppmp_items (
    ppmp_id, aip_id, ppa_id, department_id, description, procurement_type,
    by_administration, quantity, unit, size_spec, mode_id,
    pre_procurement_conference, procurement_start, procurement_end,
    delivery_start, delivery_end, source_of_funds, unit_cost,
    supporting_documents, market_scoping_attached, remarks, sort_order, created_by)
  select
    p_ppmp_id, v_aip, p.id, v_dept, c.description, c.ptype,
    c.admin, c.qty, c.unit, c.size_spec,
    (select pm.id from tracks.procurement_modes pm where pm.name = c.mode_name),
    case when c.admin then null else c.ppc end,
    case when c.admin then null else make_date(p_year, c.ps, 1) end,
    case when c.admin then null else make_date(p_year, c.pe, 1) end,
    make_date(p_year, c.ds, 1), make_date(p_year, c.de, 1),
    'General Fund',
    -- Rounded down: the share is a ceiling, and a cent over would not be.
    floor((p.amount_mooe + p.amount_co) * c.share / c.qty * 100) / 100,
    c.docs, not c.admin, c.remarks, c.n, p_author
  from (values
    (1, 2, 'Common-use office supplies and consumables', 'goods_gss', false,
        12::numeric, 'lot', 'Per approved technical specifications', 'Small Value Procurement', false,
        2, 3, 4, 12, 0.30::numeric, array['Approved PPMP', 'Price monitoring report'], null::text),
    (2, 2, 'Repair and maintenance of the office building', 'infrastructure', true,
        1, 'lot', null, null, null,
        1, 1, 3, 10, 0.35, array['Program of work'], 'Undertaken by administration.'),
    (3, 3, 'Training venue, meals and learning materials', 'goods', false,
        4, 'batch', 'Per approved training design', 'Small Value Procurement', false,
        3, 3, 5, 11, 0.60, array['Approved training design', 'Price monitoring report'], null),
    (4, 4, 'Desktop computers and peripherals', 'goods', false,
        20, 'unit', 'Minimum specifications per the ICT office', 'Competitive Bidding', true,
        2, 4, 6, 7, 0.40, array['Approved PPMP', 'Technical specifications'], null),
    (5, 4, 'Construction of an office annex', 'infrastructure', false,
        1, 'lot', 'Per approved plans and detailed estimates', 'Competitive Bidding', true,
        2, 5, 7, 12, 0.45, array['Detailed engineering design', 'Program of work'], null),
    (6, 4, 'Consulting services for records digitisation', 'consulting', false,
        1, 'lot', 'Per approved terms of reference', 'Small Value Procurement', false,
        6, 7, 8, 11, 0.05, array['Terms of reference'],
        'Added once the ordinance was enacted, to be paid from the funded balance.')
  ) as c(n, ppa_ord, description, ptype, admin, qty, unit, size_spec, mode_name, ppc,
         ps, pe, ds, de, share, docs, remarks)
  join tracks.ppas p
    on p.aip_id = v_aip and p.row_kind = 'ppa'
   and right(p.ref_code, 3) = lpad(c.ppa_ord::text, 3, '0') ::text
  where c.n = any (p_lines);
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Reading the lines
-- ---------------------------------------------------------------------------
--
-- One entry per line at the stage named, so the latest entry per (line, stage)
-- is what the status view reads. A line is passed in with the decision it
-- takes, so the returned plan's one rejected line is written here and not
-- patched after.

create or replace function tracks.demo_ppmp_read_lines(
  p_ppmp_id  uuid,
  p_stage    text,
  p_decision text,
  p_by       uuid,
  p_at       timestamptz,
  p_remarks  text default null,
  p_only     integer default null,
  p_except   boolean default false
)
returns void
language plpgsql
security definer
set search_path = tracks, public
as $$
begin
  insert into tracks.ppmp_item_reviews (item_id, stage, decision, remarks, reviewed_by, reviewed_at)
  select i.id, p_stage, p_decision, p_remarks, p_by, p_at
    from tracks.ppmp_items i
    join tracks.v_ppmp_rows r on r.id = i.id
   where i.ppmp_id = p_ppmp_id
     and (p_only is null or (r.line_no = p_only) <> p_except);
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Issuing, as issue_ppmp writes it
-- ---------------------------------------------------------------------------
--
-- The same query as issue_ppmp over the same view, so the snapshot has the same
-- keys and the same text-typed money. A change to one belongs in the other.

create or replace function tracks.demo_ppmp_issue(
  p_ppmp_id   uuid,
  p_issued_at timestamptz,
  p_issued_by uuid
)
returns void
language plpgsql
security definer
set search_path = tracks, public
as $$
declare
  v_plan   tracks.ppmps;
  v_year   integer;
  v_office text;
  v_total  numeric(16,2);
  v_rows   jsonb;
begin
  select * into v_plan from tracks.ppmps where id = p_ppmp_id;

  select per.year, d.display_name into v_year, v_office
    from tracks.aips a
    join tracks.aip_periods per on per.id = a.period_id
    join tracks.departments d   on d.id = a.department_id
   where a.id = v_plan.aip_id;

  select total into v_total from tracks.v_ppmp_totals where ppmp_id = p_ppmp_id;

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
   where r.ppmp_id = p_ppmp_id;

  insert into tracks.ppmp_versions (ppmp_id, version_no, stage, issued_at, issued_by, snapshot)
  values (p_ppmp_id, v_plan.version_no, v_plan.stage, p_issued_at, p_issued_by,
          jsonb_build_object(
            'fiscal_year', v_year,
            'department',  v_office,
            'stage',       v_plan.stage,
            'version_no',  v_plan.version_no,
            'total',       v_total::text,
            'rows',        v_rows));

  update tracks.ppmps
     set status = 'issued', issued_at = p_issued_at, issued_by = p_issued_by
   where id = p_ppmp_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. seed_demo_ppmp
-- ---------------------------------------------------------------------------

create or replace function tracks.seed_demo_ppmp(p_period_id uuid)
returns void
language plpgsql
security definer
set search_path = tracks, public
as $$
declare
  v_year    integer;
  v_planner uuid := tracks.demo_profile('planning',   'Perla Villanueva (demo)');
  v_head    uuid := tracks.demo_profile('head',       'Hector Lim (demo)');
  v_enc     uuid := tracks.demo_profile('encoder',    'Elena Cruz (demo)');
  v_budget  uuid := tracks.demo_profile('budget',     'Benito Ramos (demo)');
  v_bac     uuid := tracks.demo_profile('bac',        'Bernadette Soriano (demo)');
  v_total   integer;
  v_ppmp    uuid;
  v_enact   uuid;
  v_ppa     uuid;
  v_ppa_lim numeric(16,2);
  v_doc     record;
begin
  select year into v_year from tracks.aip_periods where id = p_period_id and is_demo;
  if v_year is null then
    raise exception 'The period is not a demo period.' using errcode = '22023';
  end if;

  select count(*) into v_total
    from tracks.aips ai where ai.period_id = p_period_id and ai.status = 'accepted';

  for v_doc in
    select x.id as aip_id, x.rn
      from (select ai.id,
                   row_number() over (order by s.sort_order, dep.sort_order, dep.id) as rn
              from tracks.aips ai
              join tracks.departments dep on dep.id = ai.department_id
              join tracks.sectors s on s.id = dep.sector_id
             where ai.period_id = p_period_id and ai.status = 'accepted') x
     where x.rn <= 4 and x.rn < v_total
     order by x.rn
  loop
    insert into tracks.ppmps (aip_id, opened_at, opened_by)
    values (v_doc.aip_id, make_timestamptz(v_year, 4, 10, 9, 0, 0), v_planner)
    returning id into v_ppmp;

    if v_doc.rn = 1 then
      -- Issued as an Indicative at version 1, updated, and issued as the Final.
      perform tracks.demo_ppmp_add_lines(v_ppmp, array[1, 2, 3, 4, 5], v_year, v_enc);
      perform tracks.demo_ppmp_read_lines(v_ppmp, 'department', 'approved', v_head,
        make_timestamptz(v_year, 5, 5, 10, 0, 0), 'Checked against the PPMP.');
      update tracks.ppmps
         set status = 'submitted', stage = 'indicative',
             submitted_at = make_timestamptz(v_year, 5, 6, 9, 0, 0), submitted_by = v_head
       where id = v_ppmp;
      perform tracks.demo_ppmp_read_lines(v_ppmp, 'bac', 'approved', v_bac,
        make_timestamptz(v_year, 5, 15, 14, 0, 0));
      perform tracks.demo_ppmp_issue(v_ppmp, make_timestamptz(v_year, 5, 20, 11, 0, 0), v_bac);

      -- The ordinance is enacted; the equipment line is funded below its AIP figure.
      insert into tracks.budget_enactments
        (period_id, ordinance_no, enacted_on, remarks, recorded_by)
      values (p_period_id, 'Appropriation Ordinance No. ' || v_year || '-01',
              make_date(v_year, 7, 15), 'Annual appropriation, as enacted.', v_budget)
      returning id into v_enact;

      select p.id, p.amount_mooe + p.amount_co into v_ppa, v_ppa_lim
        from tracks.ppas p
       where p.aip_id = v_doc.aip_id and p.row_kind = 'ppa' and right(p.ref_code, 3) = '004';

      insert into tracks.ppa_budget_adjustments
        (enactment_id, ppa_id, enacted_limit, reason, recorded_by)
      values (v_enact, v_ppa, round(v_ppa_lim * 0.95, 2),
              'Funded at 95 percent of the AIP figure in the appropriation ordinance.', v_budget);

      -- start_ppmp_update's state: version 2, a draft, no stage until submitted.
      update tracks.ppmps
         set status = 'draft', version_no = 2, stage = null, enactment_id = v_enact
       where id = v_ppmp;
      perform tracks.demo_ppmp_add_lines(v_ppmp, array[6], v_year, v_enc);
      -- The five lines already read keep their approvals; the new one is read.
      insert into tracks.ppmp_item_reviews (item_id, stage, decision, remarks, reviewed_by, reviewed_at)
      select i.id, st.stage, 'approved', null, case st.stage when 'bac' then v_bac else v_head end,
             make_timestamptz(v_year, 9, case st.stage when 'bac' then 10 else 2 end, 10, 0, 0)
        from tracks.ppmp_items i
        cross join (values ('department'), ('bac')) st(stage)
       where i.ppmp_id = v_ppmp and i.changed_in_version = 2;
      update tracks.ppmps
         set status = 'submitted', stage = 'final',
             submitted_at = make_timestamptz(v_year, 9, 3, 9, 0, 0), submitted_by = v_head
       where id = v_ppmp;
      perform tracks.demo_ppmp_issue(v_ppmp, make_timestamptz(v_year, 9, 17, 11, 0, 0), v_bac);

    elsif v_doc.rn = 2 then
      perform tracks.demo_ppmp_add_lines(v_ppmp, array[1, 2, 3, 4], v_year, v_enc);
      perform tracks.demo_ppmp_read_lines(v_ppmp, 'department', 'approved', v_head,
        make_timestamptz(v_year, 5, 7, 10, 0, 0), 'Checked against the PPMP.');
      update tracks.ppmps
         set status = 'submitted', stage = 'indicative',
             submitted_at = make_timestamptz(v_year, 5, 8, 9, 0, 0), submitted_by = v_head
       where id = v_ppmp;
      perform tracks.demo_ppmp_read_lines(v_ppmp, 'bac', 'approved', v_bac,
        make_timestamptz(v_year, 5, 22, 14, 0, 0));
      perform tracks.demo_ppmp_issue(v_ppmp, make_timestamptz(v_year, 5, 27, 11, 0, 0), v_bac);

    elsif v_doc.rn = 3 then
      -- Sent back: the BAC passed three lines and returned the desktops, and the
      -- head's approval of that line is withdrawn so that it can be corrected.
      perform tracks.demo_ppmp_add_lines(v_ppmp, array[1, 2, 4, 5], v_year, v_enc);
      perform tracks.demo_ppmp_read_lines(v_ppmp, 'department', 'approved', v_head,
        make_timestamptz(v_year, 5, 9, 10, 0, 0), 'Checked against the PPMP.');
      update tracks.ppmps
         set status = 'submitted', stage = 'indicative',
             submitted_at = make_timestamptz(v_year, 5, 10, 9, 0, 0), submitted_by = v_head
       where id = v_ppmp;
      perform tracks.demo_ppmp_read_lines(v_ppmp, 'bac', 'approved', v_bac,
        make_timestamptz(v_year, 5, 24, 14, 0, 0), null, 3, true);
      perform tracks.demo_ppmp_read_lines(v_ppmp, 'bac', 'returned', v_bac,
        make_timestamptz(v_year, 5, 24, 14, 5, 0),
        'State the minimum specifications; the quantity exceeds the units due for replacement.', 3);
      perform tracks.demo_ppmp_read_lines(v_ppmp, 'department', 'withdrawn', v_bac,
        make_timestamptz(v_year, 5, 24, 14, 10, 0),
        'State the minimum specifications; the quantity exceeds the units due for replacement.', 3);
      update tracks.ppmps set status = 'returned' where id = v_ppmp;

    else
      -- Still being drafted: one line read by the head, the rest not yet.
      perform tracks.demo_ppmp_add_lines(v_ppmp, array[1, 2, 3], v_year, v_enc);
      perform tracks.demo_ppmp_read_lines(v_ppmp, 'department', 'approved', v_head,
        make_timestamptz(v_year, 5, 12, 10, 0, 0), 'Checked against the PPMP.', 1);
    end if;
  end loop;
end;
$$;

revoke execute on function tracks.demo_ppmp_add_lines(uuid, integer[], integer, uuid) from public;
revoke execute on function tracks.demo_ppmp_read_lines(uuid, text, text, uuid, timestamptz, text, integer, boolean) from public;
revoke execute on function tracks.demo_ppmp_issue(uuid, timestamptz, uuid)             from public;
revoke execute on function tracks.seed_demo_ppmp(uuid)                                 from public;
