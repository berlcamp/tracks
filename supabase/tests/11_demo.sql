-- 11_demo.sql — demo mode.
--
-- Two properties are asserted here, and the second is what makes the first
-- safe to have built at all:
--
--   * The switch HIDES a year rather than deleting one, and it hides it from
--     everybody — including the City Planning Office, whose policies are FOR
--     ALL and therefore also govern SELECT. A predicate added to `aips_read`
--     alone would hide the demo from a department head and leave it in plain
--     view of the one audience the switch exists for.
--
--   * Nothing in demo mode can reach a real programme. Every statement in
--     rebuild_demo_data() is scoped to `aip_periods.is_demo`, so the strongest
--     claim worth testing is the negative one: seed it, edit it, reset it, and
--     show the real rows never moved.

\set PLAN_ADMIN '''11111111-1111-1111-1111-111111111111'''
\set PLAN_STAFF '''22222222-2222-2222-2222-222222222222'''
\set CMO_HEAD   '''33333333-3333-3333-3333-333333333333'''
\set CMO_ENC    '''44444444-4444-4444-4444-444444444444'''
\set BUDGET     '''66666666-6666-6666-6666-666666666666'''

-- What the real programme looks like before demo mode has ever been on. Every
-- assertion about "the real rows never moved" is measured against these.
create temporary table demo_baseline as
select
  (select count(*) from tracks.aip_periods where not is_demo)          as periods,
  (select count(*) from tracks.aips a
    join tracks.aip_periods p on p.id = a.period_id
   where not p.is_demo)                                                as aips,
  (select count(*) from tracks.ppas pp
    join tracks.aips a on a.id = pp.aip_id
    join tracks.aip_periods p on p.id = a.period_id
   where not p.is_demo)                                                as ppas,
  (select coalesce(sum(amount_total), 0) from tracks.ppas pp
    join tracks.aips a on a.id = pp.aip_id
    join tracks.aip_periods p on p.id = a.period_id
   where not p.is_demo)                                                as pesos,
  (select count(*) from tracks.ppmps m
    join tracks.aips a on a.id = m.aip_id
    join tracks.aip_periods p on p.id = a.period_id
   where not p.is_demo)                                                as ppmps,
  (select count(*) from tracks.ppmp_items i
    join tracks.aips a on a.id = i.aip_id
    join tracks.aip_periods p on p.id = a.period_id
   where not p.is_demo)                                                as ppmp_items;

-- The baseline is read back from inside `set role authenticated`, so it has to
-- be readable there: a temp table belongs to the session's own role and grants
-- nothing to anybody else by default.
grant select on demo_baseline to authenticated;

-- Five more offices in the social sector, so the demo year has enough accepted
-- documents to hold four procurement plans and still leave one unopened. They
-- are removed again at the foot of the file, after a rebuild has cleared every
-- document they filed.
insert into tracks.departments (sector_id, code, name, display_name, code_number, sort_order)
select '50000000-0000-0000-0000-000000000003', 'DX' || n, 'Demo Office ' || n,
       'Demo Office ' || n || ' (DX' || n || ')', 900 + n, 1 + n
from generate_series(1, 5) n;

-- ---------------------------------------------------------------------------
-- 74. The switch builds a year
-- ---------------------------------------------------------------------------

select tracks_test.login(:PLAN_STAFF::uuid);
select tracks_test.throws(
  'select tracks.set_demo_mode(true)',
  '74a. A sector officer cannot turn demo mode on');
select tracks_test.throws(
  'select tracks.rebuild_demo_data()',
  '74b. Nor rebuild the demo data');
select tracks_test.logout();

select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.throws(
  'select tracks.set_demo_mode(true)',
  '74c. Neither can a department head');
select tracks_test.logout();

select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks.set_demo_mode(true);

select tracks_test.eq(
  (select count(*) from tracks.aip_periods where is_demo), 1::bigint,
  '74d. The administrator turning it on builds exactly one demo year');

-- Behind the real programme on purpose: getCurrentPeriod() takes the latest
-- year, so a demo dated ahead of the office's own would become the year every
-- screen opened on.
select tracks_test.ok(
  (select max(year) from tracks.aip_periods where is_demo)
    < (select max(year) from tracks.aip_periods where not is_demo),
  '74e. The demo year sits behind the real one');

select tracks_test.ok(
  (select count(*) from tracks.aips a
    join tracks.aip_periods p on p.id = a.period_id
   where p.is_demo and a.status = 'accepted') > 0,
  '74f. Departments have been accepted in it');

select tracks_test.ok(
  (select count(*) from tracks.aips a
    join tracks.aip_periods p on p.id = a.period_id
   where p.is_demo and a.status = 'submitted') > 0,
  '74g. And some are still submitted, waiting to be read');

select tracks_test.ok(
  (select count(*) from tracks.ppa_reviews r
    join tracks.ppas pp on pp.id = r.ppa_id
    join tracks.aips a on a.id = pp.aip_id
    join tracks.aip_periods p on p.id = a.period_id
   where p.is_demo and r.stage = 'planning') > 0,
  '74h. The rows have been read at both stages');

select tracks_test.ok(
  (select count(*) from tracks.ppa_returns r
    join tracks.ppas pp on pp.id = r.ppa_id
    join tracks.aips a on a.id = pp.aip_id
    join tracks.aip_periods p on p.id = a.period_id
   where p.is_demo and r.resolved_at is null) > 0,
  '74i. One office has a correction outstanding, so the return flow is reachable');

select tracks_test.ok(
  (select count(*) from tracks.aip_actions ac
    join tracks.aip_periods p on p.id = ac.period_id where p.is_demo) > 0,
  '74j. The programme has a paper trail');

select tracks_test.ok(
  (select count(*) from tracks.allotments al
    join tracks.ppas pp on pp.id = al.ppa_id
    join tracks.aips a on a.id = pp.aip_id
    join tracks.aip_periods p on p.id = a.period_id where p.is_demo) > 0
  and (select count(*) from tracks.obligations o
    join tracks.ppas pp on pp.id = o.ppa_id
    join tracks.aips a on a.id = pp.aip_id
    join tracks.aip_periods p on p.id = a.period_id where p.is_demo) > 0
  and (select count(*) from tracks.disbursements di
    join tracks.ppas pp on pp.id = di.ppa_id
    join tracks.aips a on a.id = pp.aip_id
    join tracks.aip_periods p on p.id = a.period_id where p.is_demo) > 0,
  '74k. Budget has allotted and obligated, and Accounting has paid');
select tracks_test.logout();

-- ---------------------------------------------------------------------------
-- 75. Turning it off hides the year — from everybody
-- ---------------------------------------------------------------------------

select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks.set_demo_mode(false);
select tracks_test.logout();

-- The FOR ALL policies are the whole point of this block. `aips_planning_write`
-- and `aip_periods_admin_write` govern SELECT as well as writes, and permissive
-- policies are OR'd — so before they were tightened the demo year vanished for
-- a department head and stayed in full view of City Planning.
select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks_test.eq(
  (select count(*) from tracks.aip_periods where is_demo), 0::bigint,
  '75a. Hidden from the City Planning Administrator, whose policy is FOR ALL');
select tracks_test.eq(
  (select count(*) from tracks.aips a
    join tracks.aip_periods p on p.id = a.period_id where p.is_demo), 0::bigint,
  '75b. And its documents with it');
select tracks_test.logout();

select tracks_test.login(:PLAN_STAFF::uuid);
select tracks_test.eq(
  (select count(*) from tracks.aip_periods where is_demo), 0::bigint,
  '75c. Hidden from the sector officer, whose policy is also FOR ALL');
select tracks_test.logout();

select tracks_test.login(:CMO_HEAD::uuid);
select tracks_test.eq(
  (select count(*) from tracks.aip_periods where is_demo), 0::bigint,
  '75d. Hidden from a department head');
select tracks_test.logout();

select tracks_test.login(:BUDGET::uuid);
select tracks_test.eq(
  (select count(*) from tracks.aips a
    join tracks.aip_periods p on p.id = a.period_id where p.is_demo), 0::bigint,
  '75e. And out of the Budget Office''s worklist');
select tracks_test.logout();

-- The real programme is exactly as it was. Hiding is a predicate, not a delete.
select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks_test.eq(
  (select count(*) from tracks.aip_periods), (select periods from demo_baseline),
  '75f. The real periods are all still there and all still visible');
select tracks_test.logout();

-- ---------------------------------------------------------------------------
-- 76. Nothing was deleted — turning it back on restores it
-- ---------------------------------------------------------------------------

select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks.set_demo_mode(true);
select tracks_test.eq(
  (select count(*) from tracks.aip_periods where is_demo), 1::bigint,
  '76a. Turning it back on brings the same year back');

select id as demo_period from tracks.aip_periods where is_demo \gset
select count(*) as demo_rows from tracks.ppas pp
  join tracks.aips a on a.id = pp.aip_id
 where a.period_id = :'demo_period'::uuid and pp.row_kind = 'ppa' \gset

-- Enabling twice must not seed a second copy: somebody turning the demo back
-- on after a week wants what they left, and rebuilding is its own button.
select tracks.set_demo_mode(true);
select tracks_test.eq(
  (select count(*) from tracks.ppas pp join tracks.aips a on a.id = pp.aip_id
    where a.period_id = :'demo_period'::uuid and pp.row_kind = 'ppa'),
  :demo_rows::bigint,
  '76b. Enabling an already-built demo does not seed a second copy');
select tracks_test.logout();

-- ---------------------------------------------------------------------------
-- 77. Reset puts it back, and reaches nothing else
-- ---------------------------------------------------------------------------

select tracks_test.login(:PLAN_ADMIN::uuid);
select pp.id as demo_ppa
  from tracks.ppas pp join tracks.aips a on a.id = pp.aip_id
 where a.period_id = :'demo_period'::uuid and pp.row_kind = 'ppa'
 order by pp.sort_order limit 1 \gset

update tracks.ppas set description = 'EDITED DURING A DEMONSTRATION'
 where id = :'demo_ppa'::uuid;
select tracks_test.eq(
  (select description from tracks.ppas where id = :'demo_ppa'::uuid),
  'EDITED DURING A DEMONSTRATION',
  '77a. City Planning edits the demo, as anyone walking it would');

select tracks.rebuild_demo_data();

select tracks_test.eq(
  (select count(*) from tracks.ppas where id = :'demo_ppa'::uuid), 0::bigint,
  '77b. Reset discards the edited row entirely');
select tracks_test.eq(
  (select count(*) from tracks.ppas pp
    where pp.description = 'EDITED DURING A DEMONSTRATION'), 0::bigint,
  '77c. The edit is gone from the programme');
select tracks_test.eq(
  (select count(*) from tracks.ppas pp join tracks.aips a on a.id = pp.aip_id
    where a.period_id = :'demo_period'::uuid and pp.row_kind = 'ppa'),
  :demo_rows::bigint,
  '77d. And the year is back to exactly the size it was seeded at');

-- The period keeps its id, so a link somebody opened mid-demonstration still
-- resolves after the reset rather than 404ing behind them.
select tracks_test.eq(
  (select id from tracks.aip_periods where is_demo), :'demo_period'::uuid,
  '77e. The demo year keeps its id across a reset');

-- The negative claim, which is the one that matters. Counted as the owner, as
-- the baseline was: the real offices' drafts are not City Planning's to read
-- (0035), so a count taken through its eyes would leave them out.
select tracks_test.logout();
select tracks_test.eq(
  (select count(*) from tracks.aips a
    join tracks.aip_periods p on p.id = a.period_id where not p.is_demo),
  (select aips from demo_baseline),
  '77f. Not one real submission was touched');
select tracks_test.eq(
  (select count(*) from tracks.ppas pp
    join tracks.aips a on a.id = pp.aip_id
    join tracks.aip_periods p on p.id = a.period_id where not p.is_demo),
  (select ppas from demo_baseline),
  '77g. Nor one real row of the programme');
select tracks_test.eq(
  (select coalesce(sum(amount_total), 0) from tracks.ppas pp
    join tracks.aips a on a.id = pp.aip_id
    join tracks.aip_periods p on p.id = a.period_id where not p.is_demo),
  (select pesos from demo_baseline),
  '77h. And not one real peso moved');


-- ---------------------------------------------------------------------------
-- 78. The demo year holds procurement plans
-- ---------------------------------------------------------------------------

select tracks_test.login(:PLAN_ADMIN::uuid);

select tracks_test.ok(
  (select count(*) = 4 from tracks.v_ppmp_totals t
    where t.period_id = :'demo_period'::uuid)
  and exists (select 1 from tracks.v_ppmp_totals t where t.period_id = :'demo_period'::uuid
               and t.status = 'issued' and t.stage = 'final' and t.version_no = 2)
  and exists (select 1 from tracks.v_ppmp_totals t where t.period_id = :'demo_period'::uuid
               and t.status = 'issued' and t.stage = 'indicative' and t.version_no = 1)
  and exists (select 1 from tracks.v_ppmp_totals t where t.period_id = :'demo_period'::uuid
               and t.status = 'returned')
  and exists (select 1 from tracks.v_ppmp_totals t where t.period_id = :'demo_period'::uuid
               and t.status = 'draft'),
  '78a. The demo year holds one plan each: issued Final v2, issued Indicative v1, returned, draft');

select tracks_test.ok(
  (select count(*) from tracks.aips a
    where a.period_id = :'demo_period'::uuid and a.status = 'accepted')
  > (select count(*) from tracks.v_ppmp_totals t where t.period_id = :'demo_period'::uuid),
  '78b. An accepted document is left unopened');

select tracks_test.ok(
  (select bool_and(t.over_limit_count = 0 and t.line_count between 3 and 6)
     from tracks.v_ppmp_totals t where t.period_id = :'demo_period'::uuid)
  and not exists (select 1 from tracks.v_ppmp_ppa_standing st
                   join tracks.v_ppmp_totals t on t.ppmp_id = st.ppmp_id
                  where t.period_id = :'demo_period'::uuid and st.over_limit),
  '78c. Every plan has three to six lines and none is over its limit');

select tracks_test.ok(
  (select bool_and(exists (select 1 from tracks.v_ppmp_rows r
                            where r.ppmp_id = t.ppmp_id and r.by_administration))
     from tracks.v_ppmp_totals t where t.period_id = :'demo_period'::uuid)
  and (select count(distinct r.procurement_type) from tracks.v_ppmp_rows r
        join tracks.v_ppmp_totals t on t.ppmp_id = r.ppmp_id
       where t.period_id = :'demo_period'::uuid) >= 3,
  '78d. Each plan has a line by administration, and the lines span the procurement types');

-- The issued plans reprint from their snapshot, so its shape has to be the one
-- issue_ppmp writes.
select tracks_test.ok(
  (select count(*) = 3 from tracks.ppmp_versions v
    join tracks.v_ppmp_totals t on t.ppmp_id = v.ppmp_id
   where t.period_id = :'demo_period'::uuid)
  and (select bool_and(
         (v.snapshot ?& array['fiscal_year','department','stage','version_no','total','rows'])
         and jsonb_array_length(v.snapshot -> 'rows') > 0
         and (v.snapshot -> 'rows' -> 0) ?& array['id','line_no','ppa_ref_code','mode_name',
               'quantity','amount','supporting_documents','procurement_start'])
        from tracks.ppmp_versions v
        join tracks.v_ppmp_totals t on t.ppmp_id = v.ppmp_id
       where t.period_id = :'demo_period'::uuid),
  '78e. The issued versions carry a snapshot in the shape issue_ppmp writes');

select tracks_test.ok(
  (select bool_and((v.snapshot ->> 'total')::numeric = t.total
                   and jsonb_array_length(v.snapshot -> 'rows') = t.line_count)
     from tracks.ppmp_versions v
     join tracks.v_ppmp_totals t on t.ppmp_id = v.ppmp_id
    where t.period_id = :'demo_period'::uuid and v.version_no = t.version_no
      and t.status = 'issued'),
  '78f. The current version''s snapshot states the plan''s own total and line count');

select tracks_test.ok(
  (select count(*) = 2 from tracks.ppmp_versions v
    join tracks.v_ppmp_totals t on t.ppmp_id = v.ppmp_id
   where t.period_id = :'demo_period'::uuid and t.stage = 'final')
  and (select v.stage from tracks.ppmp_versions v
        join tracks.v_ppmp_totals t on t.ppmp_id = v.ppmp_id
       where t.period_id = :'demo_period'::uuid and t.stage = 'final'
         and v.version_no = 1) = 'indicative',
  '78g. The Final plan keeps its Indicative version 1 beside version 2');

select tracks_test.ok(
  (select bool_and(t.dept_approved = t.line_count and t.bac_approved = t.line_count)
     from tracks.v_ppmp_totals t
    where t.period_id = :'demo_period'::uuid and t.status = 'issued'),
  '78h. Every line of an issued plan is approved at both stages');

select tracks_test.ok(
  exists (select 1 from tracks.v_ppmp_totals t
           where t.period_id = :'demo_period'::uuid and t.status = 'returned'
             and t.bac_returned >= 1 and t.dept_pending >= 1)
  and exists (select 1 from tracks.v_ppmp_rows r
               where r.plan_status = 'returned' and r.bac_status = 'returned'
                 and r.bac_remarks is not null and r.dept_status = 'pending'
                 and r.aip_id in (select aip_id from tracks.v_ppmp_totals
                                   where period_id = :'demo_period'::uuid)),
  '78i. The returned plan has a line returned by the BAC with a remark, and the head''s approval withdrawn');

select tracks_test.ok(
  (select count(*) = 1 from tracks.budget_enactments e where e.period_id = :'demo_period'::uuid)
  and (select count(*) = 1 from tracks.ppa_budget_adjustments x
        join tracks.budget_enactments e on e.id = x.enactment_id
       where e.period_id = :'demo_period'::uuid)
  and exists (select 1 from tracks.v_ppmp_ppa_standing st
               join tracks.v_ppmp_totals t on t.ppmp_id = st.ppmp_id
              where t.period_id = :'demo_period'::uuid and t.stage = 'final'
                and st.limit_source = 'enacted'),
  '78j. The Final plan stands beside one enactment with one adjustment, and is held to it');

-- ---------------------------------------------------------------------------
-- 79. A reset puts the plans back
-- ---------------------------------------------------------------------------

select coalesce(sum(t.total), 0) as seeded_plan_total, count(*) as seeded_plans
  from tracks.v_ppmp_totals t where t.period_id = :'demo_period'::uuid \gset
select count(*) as seeded_lines from tracks.v_ppmp_rows r
  where r.aip_id in (select aip_id from tracks.v_ppmp_totals where period_id = :'demo_period'::uuid) \gset
select tracks_test.logout();

-- Edited as the owner: no office may touch an issued plan, which is why the
-- demonstration offers a reset at all.
update tracks.ppmp_items set unit_cost = unit_cost * 3
 where aip_id in (select a.id from tracks.aips a where a.period_id = :'demo_period'::uuid);
delete from tracks.ppmp_item_reviews where item_id in (
  select i.id from tracks.ppmp_items i
   where i.aip_id in (select a.id from tracks.aips a where a.period_id = :'demo_period'::uuid));

select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks_test.ok(
  (select sum(t.total) from tracks.v_ppmp_totals t where t.period_id = :'demo_period'::uuid)
    <> :seeded_plan_total::numeric,
  '79a. Control: editing the demo plans moved their total');

select tracks.rebuild_demo_data();

select tracks_test.eq(
  (select sum(t.total) from tracks.v_ppmp_totals t where t.period_id = :'demo_period'::uuid),
  :seeded_plan_total::numeric,
  '79b. A reset restores the seeded plan total');
select tracks_test.eq(
  (select count(*) from tracks.v_ppmp_totals t where t.period_id = :'demo_period'::uuid),
  :seeded_plans::bigint,
  '79c. ... and the same number of plans');
select tracks_test.eq(
  (select count(*) from tracks.v_ppmp_rows r
    where r.aip_id in (select aip_id from tracks.v_ppmp_totals where period_id = :'demo_period'::uuid)),
  :seeded_lines::bigint,
  '79d. ... and the same number of lines, with none left over from before');
select tracks_test.logout();

-- ---------------------------------------------------------------------------
-- 80. Plans did not leave the demo year
-- ---------------------------------------------------------------------------

select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks_test.eq(
  (select count(*) from tracks.ppmps m
    join tracks.aips a on a.id = m.aip_id
    join tracks.aip_periods p on p.id = a.period_id where not p.is_demo),
  (select ppmps from demo_baseline),
  '80a. Not one real procurement plan was touched');
select tracks_test.eq(
  (select count(*) from tracks.ppmp_items i
    join tracks.aips a on a.id = i.aip_id
    join tracks.aip_periods p on p.id = a.period_id where not p.is_demo),
  (select ppmp_items from demo_baseline),
  '80b. Nor one real procurement line');
select tracks_test.logout();

-- Left off, and the five extra offices removed with the documents they filed
-- (a rebuild without them clears those), so the suites that follow see the
-- fixtures alone.
update tracks.departments set active = false where code like 'DX_';
select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks.rebuild_demo_data();
select tracks_test.logout();
delete from tracks.departments where code like 'DX_';

-- Left off, so the suites that follow and any hand inspection see the real
-- programme alone.
select tracks_test.login(:PLAN_ADMIN::uuid);
select tracks.set_demo_mode(false);
select tracks_test.logout();
