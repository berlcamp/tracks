-- 0023_ppmp_core.sql — the Project Procurement Management Plan: tables, line
-- constraints and the two reset functions.
--
-- One plan per AIP document, one line per form row. A line points at a real
-- PPA of its own document through two composite keys, both RESTRICT, so a PPA
-- with procurement lines under it cannot be quietly deleted and a line can
-- never name a heading or a row of another office's programme.
--
-- Nothing here is writable by the application yet: RLS is on (not forced, so
-- the SECURITY DEFINER functions that will write these tables are not caught
-- by it) and nothing is granted to `authenticated`.

-- ---------------------------------------------------------------------------
-- Reference data
-- ---------------------------------------------------------------------------

create table tracks.procurement_modes (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique check (length(trim(name)) > 0),
  active     boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

-- The RA 12009 modes of procurement. This list must be checked against the
-- IRR before release: it is reference data, so a correction is an edit to the
-- table and not a migration, but the first list shipped should be the right one.
insert into tracks.procurement_modes (name, sort_order) values
  ('Competitive Bidding', 1),
  ('Limited Source Bidding', 2),
  ('Competitive Dialogue', 3),
  ('Unsolicited Offer with Bid Matching', 4),
  ('Direct Contracting', 5),
  ('Direct Acquisition', 6),
  ('Repeat Order', 7),
  ('Small Value Procurement', 8),
  ('Negotiated Procurement', 9),
  ('Direct Sales', 10),
  ('Direct Procurement for Science, Technology and Innovation', 11);

-- ---------------------------------------------------------------------------
-- The enacted budget
-- ---------------------------------------------------------------------------

create table tracks.budget_enactments (
  id           uuid primary key default gen_random_uuid(),
  period_id    uuid not null references tracks.aip_periods(id) on delete restrict,
  ordinance_no text not null check (length(trim(ordinance_no)) > 0),
  enacted_on   date not null,
  remarks      text,
  recorded_by  uuid references tracks.profiles(id),
  recorded_at  timestamptz not null default now()
);

create index budget_enactments_period_idx on tracks.budget_enactments (period_id);

-- Append-only: a correction is a later enactment, not an edit.
create table tracks.ppa_budget_adjustments (
  id            uuid primary key default gen_random_uuid(),
  enactment_id  uuid not null references tracks.budget_enactments(id) on delete restrict,
  ppa_id        uuid not null,
  ppa_row_kind  text not null default 'ppa' check (ppa_row_kind = 'ppa'),
  enacted_limit numeric(16,2) not null check (enacted_limit >= 0),
  reason        text not null check (length(trim(reason)) > 0),
  recorded_by   uuid references tracks.profiles(id),
  recorded_at   timestamptz not null default now(),
  foreign key (ppa_id, ppa_row_kind)
    references tracks.ppas (id, row_kind) on delete restrict
);

create index ppa_budget_adjustments_ppa_idx on tracks.ppa_budget_adjustments (ppa_id, recorded_at desc);
create index ppa_budget_adjustments_enactment_idx on tracks.ppa_budget_adjustments (enactment_id);

-- ---------------------------------------------------------------------------
-- The plan
-- ---------------------------------------------------------------------------

create table tracks.ppmps (
  id            uuid primary key default gen_random_uuid(),
  aip_id        uuid not null unique references tracks.aips(id) on delete cascade,
  status        text not null default 'draft'
                  check (status in ('draft', 'submitted', 'returned', 'issued')),
  stage         text check (stage in ('indicative', 'final')),
  version_no    integer not null default 1 check (version_no >= 1),
  enactment_id  uuid references tracks.budget_enactments(id) on delete restrict,
  opened_at     timestamptz not null default now(),
  opened_by     uuid references tracks.profiles(id),
  submitted_at  timestamptz,
  submitted_by  uuid references tracks.profiles(id),
  issued_at     timestamptz,
  issued_by     uuid references tracks.profiles(id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  -- The target of the composite key below: a line's plan and its AIP cannot
  -- be desynchronised.
  unique (id, aip_id)
);

create trigger ppmps_set_updated_at
  before update on tracks.ppmps
  for each row execute function tracks.set_updated_at();

-- ---------------------------------------------------------------------------
-- The lines
-- ---------------------------------------------------------------------------

create table tracks.ppmp_items (
  id                         uuid primary key default gen_random_uuid(),
  ppmp_id                    uuid not null,
  aip_id                     uuid not null,
  ppa_id                     uuid not null,
  -- Constant discriminator, as on ppa_reviews: nothing may point at a heading.
  ppa_row_kind               text not null default 'ppa' check (ppa_row_kind = 'ppa'),
  department_id              uuid not null,
  description                text not null check (length(trim(description)) > 0),   -- (1)
  procurement_type           text not null
                               check (procurement_type in
                                 ('goods', 'goods_gss', 'infrastructure', 'consulting')),  -- (2)
  by_administration          boolean not null default false,                         -- (4)-(7)
  lot_label                  text,                                                   -- (3)
  quantity                   numeric(14,3) not null check (quantity > 0),            -- (3)
  unit                       text not null check (length(trim(unit)) > 0),
  size_spec                  text,
  mode_id                    uuid references tracks.procurement_modes(id) on delete restrict,  -- (4)
  pre_procurement_conference boolean,                                                -- (5)
  procurement_start          date,                                                   -- (6)
  procurement_end            date,                                                   -- (7)
  delivery_start             date,                                                   -- (8)
  delivery_end               date,
  source_of_funds            text,                                                   -- (9)
  unit_cost                  numeric(16,2) not null default 0 check (unit_cost >= 0),
  amount                     numeric(16,2) generated always as
                               (round(quantity * unit_cost, 2)) stored,              -- (10)
  supporting_documents       text[] not null default '{}',                           -- (11)
  market_scoping_attached    boolean not null default false,
  remarks                    text,                                                   -- (12)
  changed_in_version         integer,
  sort_order                 numeric not null,
  created_by                 uuid references tracks.profiles(id),
  created_at                 timestamptz not null default now(),
  updated_at                 timestamptz not null default now(),

  foreign key (ppmp_id, aip_id)
    references tracks.ppmps (id, aip_id) on delete cascade,
  foreign key (aip_id, department_id)
    references tracks.aips (id, department_id) on delete cascade,
  foreign key (ppa_id, ppa_row_kind)
    references tracks.ppas (id, row_kind) on delete restrict,
  foreign key (ppa_id, aip_id)
    references tracks.ppas (id, aip_id) on delete restrict,

  -- A line procured by administration has no tender to schedule.
  constraint ppmp_items_administration_has_no_tender check (
    not by_administration
    or (mode_id is null
        and pre_procurement_conference is null
        and procurement_start is null
        and procurement_end is null)),
  constraint ppmp_items_procurement_order check (
    procurement_start is null or procurement_end is null
    or procurement_end >= procurement_start),
  constraint ppmp_items_delivery_order check (
    delivery_start is null or delivery_end is null
    or delivery_end >= delivery_start),
  -- The form prints MM/YYYY, so a day of the month would be a figure nobody sees.
  constraint ppmp_items_months check (
    (procurement_start is null or extract(day from procurement_start) = 1)
    and (procurement_end is null or extract(day from procurement_end) = 1)
    and (delivery_start is null or extract(day from delivery_start) = 1)
    and (delivery_end is null or extract(day from delivery_end) = 1))
);

create index ppmp_items_plan_order_idx on tracks.ppmp_items (ppmp_id, sort_order);
create index ppmp_items_ppa_idx        on tracks.ppmp_items (ppa_id);
create index ppmp_items_department_idx on tracks.ppmp_items (department_id);
create index ppmp_items_mode_idx       on tracks.ppmp_items (mode_id) where mode_id is not null;

create trigger ppmp_items_set_updated_at
  before update on tracks.ppmp_items
  for each row execute function tracks.set_updated_at();

-- Stamps the plan's version on a line when its content changes, and holds the
-- line to its plan and its PPA. A move (sort_order alone) is not a change of
-- content: inserting above a row shifts every row beneath it, and stamping
-- them all would hide the lines that were actually edited.
create or replace function tracks.ppmp_items_before_write()
returns trigger
language plpgsql
set search_path = tracks, public
as $$
declare
  v_version integer;
begin
  if tg_op = 'UPDATE' then
    if new.ppmp_id is distinct from old.ppmp_id
       or new.aip_id is distinct from old.aip_id
       or new.ppa_id is distinct from old.ppa_id then
      raise exception 'A procurement line cannot be moved to another plan or PPA.'
        using errcode = '23514';
    end if;

    if (to_jsonb(new) - 'sort_order' - 'updated_at' - 'changed_in_version' - 'amount')
       = (to_jsonb(old) - 'sort_order' - 'updated_at' - 'changed_in_version' - 'amount') then
      return new;
    end if;
  end if;

  select version_no into v_version from tracks.ppmps where id = new.ppmp_id;
  new.changed_in_version := v_version;
  return new;
end;
$$;

create trigger ppmp_items_before_write
  before insert or update on tracks.ppmp_items
  for each row execute function tracks.ppmp_items_before_write();

-- ---------------------------------------------------------------------------
-- Review: an append-only log, as ppa_reviews
-- ---------------------------------------------------------------------------

create table tracks.ppmp_item_reviews (
  id          uuid primary key default gen_random_uuid(),
  item_id     uuid not null references tracks.ppmp_items(id) on delete cascade,
  stage       text not null check (stage in ('department', 'bac')),
  decision    text not null check (decision in ('approved', 'returned', 'withdrawn')),
  remarks     text check (remarks is null or length(trim(remarks)) > 0),
  reviewed_by uuid references tracks.profiles(id),
  reviewed_at timestamptz not null default now(),
  constraint ppmp_item_reviews_reason_needed check (
    decision = 'approved' or (remarks is not null and length(trim(remarks)) > 0))
);

create index ppmp_item_reviews_item_idx
  on tracks.ppmp_item_reviews (item_id, stage, reviewed_at desc);

-- ---------------------------------------------------------------------------
-- The trail, written by trigger
-- ---------------------------------------------------------------------------
--
-- item_id is deliberately not a foreign key: the point of the trail is the
-- line that is no longer there. Nobody may update or delete it.

create table tracks.ppmp_item_revisions (
  id             bigserial primary key,
  item_id        uuid not null,
  ppmp_id        uuid not null,
  action         text not null check (action in ('create', 'update', 'delete')),
  changed_fields text[] not null default '{}',
  old_values     jsonb,
  new_values     jsonb,
  changed_by     uuid references tracks.profiles(id),
  changed_role   text,
  changed_at     timestamptz not null default now()
);

create index ppmp_item_revisions_item_idx on tracks.ppmp_item_revisions (item_id, changed_at desc);
create index ppmp_item_revisions_plan_idx on tracks.ppmp_item_revisions (ppmp_id, changed_at desc);

-- `amount` is a function of quantity and unit cost and would double-report
-- every change to either; `changed_in_version` follows the edit it stamps.
create or replace function tracks.ppmp_items_record_revision()
returns trigger
language plpgsql
security definer
set search_path = tracks, public
as $$
declare
  v_old     jsonb;
  v_new     jsonb;
  v_changed text[];
  v_key     text;
  v_by      uuid := tracks.current_profile_id();
  v_role    text := tracks.current_role_name();
begin
  if tg_op = 'INSERT' then
    insert into tracks.ppmp_item_revisions (
      item_id, ppmp_id, action, new_values, changed_by, changed_role)
    values (new.id, new.ppmp_id, 'create',
            to_jsonb(new) - 'amount' - 'changed_in_version', v_by, v_role);
    return new;
  elsif tg_op = 'DELETE' then
    insert into tracks.ppmp_item_revisions (
      item_id, ppmp_id, action, old_values, changed_by, changed_role)
    values (old.id, old.ppmp_id, 'delete',
            to_jsonb(old) - 'amount' - 'changed_in_version', v_by, v_role);
    return old;
  end if;

  v_old := to_jsonb(old) - 'amount' - 'updated_at' - 'changed_in_version';
  v_new := to_jsonb(new) - 'amount' - 'updated_at' - 'changed_in_version';
  v_changed := '{}';

  for v_key in select jsonb_object_keys(v_new) loop
    if v_old -> v_key is distinct from v_new -> v_key then
      v_changed := v_changed || v_key;
    end if;
  end loop;

  if array_length(v_changed, 1) is null then
    return new;   -- a no-op update writes no history
  end if;

  insert into tracks.ppmp_item_revisions (
    item_id, ppmp_id, action, changed_fields, old_values, new_values,
    changed_by, changed_role
  ) values (
    new.id, new.ppmp_id, 'update', v_changed,
    (select jsonb_object_agg(k, v_old -> k) from unnest(v_changed) k),
    (select jsonb_object_agg(k, v_new -> k) from unnest(v_changed) k),
    v_by, v_role
  );
  return new;
end;
$$;

create trigger ppmp_items_record_revision
  after insert or update or delete on tracks.ppmp_items
  for each row execute function tracks.ppmp_items_record_revision();

-- ---------------------------------------------------------------------------
-- Issued versions
-- ---------------------------------------------------------------------------

create table tracks.ppmp_versions (
  id         uuid primary key default gen_random_uuid(),
  ppmp_id    uuid not null references tracks.ppmps(id) on delete cascade,
  version_no integer not null check (version_no >= 1),
  stage      text not null check (stage in ('indicative', 'final')),
  issued_at  timestamptz not null default now(),
  issued_by  uuid references tracks.profiles(id),
  snapshot   jsonb not null,
  unique (ppmp_id, version_no)
);

-- ---------------------------------------------------------------------------
-- Row level security: on, not forced, no policies and no grants yet.
-- ---------------------------------------------------------------------------

alter table tracks.procurement_modes      enable row level security;
alter table tracks.budget_enactments      enable row level security;
alter table tracks.ppa_budget_adjustments enable row level security;
alter table tracks.ppmps                  enable row level security;
alter table tracks.ppmp_items             enable row level security;
alter table tracks.ppmp_item_reviews      enable row level security;
alter table tracks.ppmp_item_revisions    enable row level security;
alter table tracks.ppmp_versions          enable row level security;

-- ---------------------------------------------------------------------------
-- The demo year
-- ---------------------------------------------------------------------------
--
-- Every statement reaches its rows through aip_periods.is_demo, as
-- rebuild_demo_data() does, so a reset cannot match a real plan. Order is the
-- reverse of the references: versions and reviews, lines, plans, then the
-- enactments the plans name.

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

  delete from tracks.budget_enactments where period_id in (
    select id from tracks.aip_periods where is_demo);
end;
$$;

-- A placeholder until the demo plans are written: rebuild_demo_data() already
-- calls it, so the demo year gains its plans without that function changing.
create or replace function tracks.seed_demo_ppmp(p_period_id uuid)
returns void
language plpgsql
security definer
set search_path = tracks, public
as $$
begin
  null;
end;
$$;

revoke execute on function tracks.delete_demo_ppmp_data()   from public;
revoke execute on function tracks.seed_demo_ppmp(uuid)      from public;

-- ---------------------------------------------------------------------------
-- delete_programme_data(): plans go before the programme they point at
-- ---------------------------------------------------------------------------
--
-- ppmp_items reference ppas on delete restrict, so deleting the documents
-- would otherwise fail on the first plan. Revisions are not deleted: they have
-- no DELETE policy for anybody, and procurement_modes is reference data.

create or replace function tracks.delete_programme_data(p_confirm text)
returns jsonb
language plpgsql
security definer
set search_path = tracks, public
as $$
declare
  v_counts jsonb;
begin
  if not tracks.is_super_admin() then
    raise exception 'Not authorized: only the super administrator can delete the programme data.'
      using errcode = '42501';
  end if;

  if p_confirm is distinct from 'DELETE' then
    raise exception 'Type DELETE to confirm.' using errcode = '22023';
  end if;

  select jsonb_build_object(
    'aips',          (select count(*) from tracks.aips),
    'ppas',          (select count(*) from tracks.ppas where row_kind = 'ppa'),
    'ppmp_items',    (select count(*) from tracks.ppmp_items),
    'allotments',    (select count(*) from tracks.allotments),
    'obligations',   (select count(*) from tracks.obligations),
    'disbursements', (select count(*) from tracks.disbursements)
  ) into v_counts;

  -- The money is ON DELETE RESTRICT against ppas, and against each other, so
  -- it goes first and in this order — the same order rebuild_demo_data() uses.
  -- Procurement plans point at ppas with RESTRICT, so they go before anything
  -- the programme itself cascades. Versions and reviews hang off plans and
  -- lines; enactments come after the plans that name them.
  delete from tracks.ppmp_versions       where true;
  delete from tracks.ppmp_item_reviews   where true;
  delete from tracks.ppmp_items          where true;
  delete from tracks.ppmps               where true;
  delete from tracks.ppa_budget_adjustments where true;
  delete from tracks.budget_enactments   where true;

  delete from tracks.disbursements where true;
  delete from tracks.obligations   where true;
  delete from tracks.allotments    where true;
  delete from tracks.aip_actions   where true;

  -- ppas cascade from here, and reviews, returns and progress cascade from ppas.
  delete from tracks.aips where true;

  delete from tracks.statutory_fund_periods where true;

  update tracks.aip_periods set status = 'open' where status <> 'open';

  perform tracks.write_audit('DATA_DELETED', 'aip_periods', null, v_counts, null,
                             'All programme data deleted from Settings.');

  return v_counts;
end;
$$;

-- ---------------------------------------------------------------------------
-- rebuild_demo_data(): clear the demo plans first, seed them last
-- ---------------------------------------------------------------------------
--
-- As defined in 0019, with the plans cleared before the demo documents they
-- restrict are deleted, and seeded once the documents exist.

create or replace function tracks.rebuild_demo_data()
returns uuid
language plpgsql
security definer
set search_path = tracks, public
as $$
declare
  v_period uuid;
  v_year   integer;
  v_plan   uuid;
  v_head   uuid;
  v_enc    uuid;
  v_budget uuid;
  v_acct   uuid;
  d        record;
  v_aip    uuid;
  v_status text;
  v_row    uuid;
  r        integer;
  v_ps     numeric(16,2);
  v_mooe   numeric(16,2);
  v_co     numeric(16,2);
  v_amt    numeric(16,2);
  v_ob     uuid;
  v_month  integer;
  v_count  integer := 0;
begin
  perform tracks.require_role(array['planning_admin']);

  -- The demo year is reused if there is one, so the URL somebody bookmarked
  -- mid-demo still resolves after a reset. Otherwise the newest free year at
  -- or below 2025 — behind any plausible real programme, so getCurrentPeriod()
  -- never lands on it.
  select id, year into v_period, v_year
  from tracks.aip_periods where is_demo order by year desc limit 1;

  if v_period is null then
    -- ORDER BY, not the order generate_series emits in: the anti-join below is
    -- free to reorder its input, and without this the demo lands on whichever
    -- free year the planner happened to produce first.
    select y into v_year
    from generate_series(2025, 2015, -1) y
    where not exists (select 1 from tracks.aip_periods p where p.year = y)
    order by y desc
    limit 1;

    if v_year is null then
      raise exception
        'No free year between 2015 and 2025 for the demo programme. Remove an unused period first.'
        using errcode = '23505';
    end if;

    insert into tracks.aip_periods
      (year, title, draft_label, nta_amount, status, is_demo)
    values
      (v_year, 'CY ' || v_year || ' Annual Investment Program (DEMO)',
       'DEMO DATA', 1850000000.00, 'consolidating', true)
    returning id into v_period;
  end if;

  -- Back to its starting state, whatever anyone did to it.
  perform tracks.delete_demo_ppmp_data();

  delete from tracks.disbursements where ppa_id in (
    select p.id from tracks.ppas p
    join tracks.aips a on a.id = p.aip_id
    join tracks.aip_periods per on per.id = a.period_id
    where per.is_demo);

  delete from tracks.obligations where ppa_id in (
    select p.id from tracks.ppas p
    join tracks.aips a on a.id = p.aip_id
    join tracks.aip_periods per on per.id = a.period_id
    where per.is_demo);

  delete from tracks.allotments where ppa_id in (
    select p.id from tracks.ppas p
    join tracks.aips a on a.id = p.aip_id
    join tracks.aip_periods per on per.id = a.period_id
    where per.is_demo);

  delete from tracks.aip_actions
   where period_id in (select id from tracks.aip_periods where is_demo);

  -- ppas cascade from here, and reviews, returns and progress cascade from ppas.
  delete from tracks.aips
   where period_id in (select id from tracks.aip_periods where is_demo);

  update tracks.aip_periods
     set title       = 'CY ' || v_year || ' Annual Investment Program (DEMO)',
         draft_label = 'DEMO DATA',
         nta_amount  = 1850000000.00,
         status      = 'consolidating'
   where id = v_period;

  v_plan   := tracks.demo_profile('planning',   'Perla Villanueva (demo)');
  v_head   := tracks.demo_profile('head',       'Hector Lim (demo)');
  v_enc    := tracks.demo_profile('encoder',    'Elena Cruz (demo)');
  v_budget := tracks.demo_profile('budget',     'Benito Ramos (demo)');
  v_acct   := tracks.demo_profile('accounting', 'Aurora Diaz (demo)');

  for d in
    select dep.id, dep.display_name,
           row_number() over (order by s.sort_order, dep.sort_order) as idx
    from tracks.departments dep
    join tracks.sectors s on s.id = dep.sector_id
    where dep.active
    order by s.sort_order, dep.sort_order
  loop
    -- Mostly worked through and accepted, which is what the office wants to
    -- show. One office in ten is still drafting and one has a correction
    -- outstanding, so the submission lock and the return flow are both
    -- reachable from the demo rather than only describable.
    v_status := case
      when d.idx % 10 = 1 then 'draft'
      when d.idx % 10 = 2 then 'returned'
      when d.idx % 5  = 3 then 'submitted'
      else 'accepted'
    end;

    insert into tracks.aips (
      period_id, department_id, kind, status,
      submitted_at, submitted_by, accepted_at, accepted_by, created_by)
    values (
      v_period, d.id, 'annual', v_status,
      case when v_status <> 'draft'
           then make_timestamptz(v_year, 2, 5 + (d.idx % 20)::int, 9, 30, 0) end,
      case when v_status <> 'draft' then v_head end,
      case when v_status = 'accepted'
           then make_timestamptz(v_year, 3, 1 + (d.idx % 25)::int, 14, 15, 0) end,
      case when v_status = 'accepted' then v_plan end,
      v_enc)
    returning id into v_aip;

    insert into tracks.ppas (
      aip_id, department_id, row_kind, description, sort_order, created_by)
    values (
      v_aip, d.id, 'header', 'General and Administrative Operation', 1, v_enc);

    for r in 1..4 loop
      v_ps   := case when r = 1 then 4000000 + d.idx * 310000 else 0 end;
      v_mooe := case when r = 2 then 1800000 + d.idx * 120000
                     when r = 3 then  950000 + d.idx *  45000 else 0 end;
      v_co   := case when r = 4 then 6500000 + d.idx * 520000 else 0 end;
      v_amt  := v_ps + v_mooe + v_co;

      insert into tracks.ppas (
        aip_id, department_id, row_kind, ref_code, description,
        implementing_office, start_date, end_date, expected_output,
        funding_source, amount_ps, amount_mooe, amount_fe, amount_co,
        sort_order, created_by)
      values (
        v_aip, d.id, 'ppa',
        '1000-000-2-1-01-' || lpad(d.idx::text, 3, '0') || '-' || lpad(r::text, 3, '0'),
        case r
          when 1 then 'Administrative Cost for Salaries, Wages and Benefits'
          when 2 then 'Maintenance and Other Operating Requirements'
          when 3 then 'Capacity Building and Training of Personnel'
          else        'Acquisition of Equipment and Facilities'
        end,
        d.display_name,
        make_date(v_year, 1, 1), make_date(v_year, 12, 31),
        case r
          when 1 then 'Provided salaries and wages for personnel'
          when 2 then 'Sustained day-to-day operations for twelve months'
          when 3 then 'Trained personnel on mandated programs'
          else        'Procured equipment per the approved Procurement Plan'
        end,
        'GF', v_ps, v_mooe, 0, v_co, r + 1, v_enc)
      returning id into v_row;

      v_count := v_count + 1;

      -- The head reads every line before the office signs it off.
      if v_status <> 'draft' then
        insert into tracks.ppa_reviews (
          ppa_id, stage, decision, remarks, reviewed_by, reviewed_at)
        values (
          v_row, 'department', 'approved', 'Consistent with the PPMP.', v_head,
          make_timestamptz(v_year, 2, 4 + (d.idx % 20)::int, 16, 0, 0));
      end if;

      -- City Planning's reading. A submitted office is still waiting on it,
      -- which is exactly the state the review column exists to show.
      if v_status = 'accepted' then
        insert into tracks.ppa_reviews (
          ppa_id, stage, decision, remarks, reviewed_by, reviewed_at)
        values (
          v_row, 'planning', 'approved', null, v_plan,
          make_timestamptz(v_year, 2, 25, 11, 0, 0));
      elsif v_status = 'returned' then
        if r = 2 then
          insert into tracks.ppa_reviews (
            ppa_id, stage, decision, remarks, reviewed_by, reviewed_at)
          values (
            v_row, 'planning', 'returned',
            'Split the operating requirement by object of expenditure.', v_plan,
            make_timestamptz(v_year, 2, 26, 10, 0, 0));
          insert into tracks.ppa_returns (ppa_id, reason, returned_by, returned_at)
          values (
            v_row, 'Split the operating requirement by object of expenditure.',
            v_plan, make_timestamptz(v_year, 2, 26, 10, 0, 0));
        else
          insert into tracks.ppa_reviews (
            ppa_id, stage, decision, remarks, reviewed_by, reviewed_at)
          values (v_row, 'planning', 'approved', null, v_plan,
                  make_timestamptz(v_year, 2, 26, 10, 0, 0));
        end if;
      end if;

      -- Money only follows acceptance, the way it does in the office: Budget
      -- allots against an accepted line, obligates against the allotment, and
      -- Accounting pays against the obligation. Spread across the year so the
      -- deck's execution curve has a shape rather than a step.
      if v_status = 'accepted' then
        insert into tracks.allotments (
          ppa_id, amount, allotment_date, reference_no, remarks, recorded_by)
        values (
          v_row, round(v_amt * 0.90, 2), make_date(v_year, 2, 15),
          'SARO-' || lpad(d.idx::text, 3, '0') || '-' || r,
          'First release.', v_budget);

        v_month := 3 + ((d.idx + r) % 5)::int;

        insert into tracks.obligations (
          ppa_id, obr_no, obligation_date, payee, particulars, amount, recorded_by)
        values (
          v_row, 'OBR-' || v_year || '-' || lpad((d.idx * 4 + r)::text, 4, '0'),
          make_date(v_year, v_month, 12), 'Various payees',
          'Obligated per approved programme of work.',
          round(v_amt * 0.40, 2), v_budget)
        returning id into v_ob;

        insert into tracks.disbursements (
          ppa_id, obligation_id, dv_no, check_ada_no, disbursement_date,
          payee, particulars, amount, recorded_by)
        values (
          v_row, v_ob, 'DV-' || v_year || '-' || lpad((d.idx * 4 + r)::text, 4, '0'),
          'ADA-' || lpad((d.idx * 4 + r)::text, 5, '0'),
          make_date(v_year, least(v_month + 2, 12), 20), 'Various payees',
          'Payment of obligations incurred.',
          round(v_amt * 0.40 * 0.75, 2), v_acct);

        insert into tracks.obligations (
          ppa_id, obr_no, obligation_date, payee, particulars, amount, recorded_by)
        values (
          v_row, 'OBR-' || v_year || '-' || lpad((d.idx * 4 + r + 500)::text, 4, '0'),
          make_date(v_year, least(v_month + 4, 12), 8), 'Various payees',
          'Second tranche against the same allotment.',
          round(v_amt * 0.25, 2), v_budget)
        returning id into v_ob;

        insert into tracks.disbursements (
          ppa_id, obligation_id, dv_no, disbursement_date,
          payee, particulars, amount, recorded_by)
        values (
          v_row, v_ob, 'DV-' || v_year || '-' || lpad((d.idx * 4 + r + 500)::text, 4, '0'),
          make_date(v_year, 12, 15), 'Various payees',
          'Final payment for the year.', round(v_amt * 0.25 * 0.60, 2), v_acct);

        -- Not every line reports progress, and the deck says how much of the
        -- programme its weighted average speaks for. A demo in which every row
        -- reports would hide that the report handles the gap.
        if (d.idx + r) % 3 <> 0 then
          insert into tracks.ppa_progress (
            ppa_id, as_of_date, percent_complete, remarks, recorded_by)
          values (
            v_row, make_date(v_year, 9, 30),
            least(95, 35 + ((d.idx * 7 + r * 11) % 55))::numeric(5,2),
            'Third quarter accomplishment report.', v_head);
        end if;
      end if;
    end loop;
  end loop;

  -- The paper leg. It went to the LDC and came back, which is why the period
  -- is `consolidating` and not `for_ldc` — paper comes back as well as goes
  -- out, and a demo in which it only ever goes out teaches the wrong thing.
  insert into tracks.aip_actions (
    period_id, stage, action, action_date, reference_no, remarks, recorded_by)
  values
    (v_period, 'ldc', 'endorsed', make_date(v_year, 3, 18),
     'LDC Resolution No. 04-' || v_year,
     'Endorsed to the Office of the City Mayor.', v_plan),
    (v_period, 'mayor', 'returned', make_date(v_year, 4, 2),
     'Memorandum No. 22-' || v_year,
     'Returned for realignment of the capital outlay before transmittal to the Sangguniang Panlungsod.',
     v_plan);

  perform tracks.write_audit(
    'demo.rebuild', 'aip_periods', v_period, null,
    jsonb_build_object('year', v_year, 'ppa_rows', v_count), null);

  perform tracks.seed_demo_ppmp(v_period);

  return v_period;
end;
$$;
