-- 0039_allotment_gate.sql
--
-- An allotment releases money the Council has approved. Budget could record one
-- against any PPA on the worklist, including one nobody had read yet.
--
-- Two conditions, as for opening a procurement plan (0023): the year is `approved`
-- or `closed`, AND the PPA's own document is `accepted`. Both, because
-- set_period_status moves freely in either direction and checks no document, and a
-- supplemental may still be a draft in a year that is already approved.
--
-- Nothing already recorded is touched, and removing a mistaken allotment is never
-- refused. Only the PPA and the amount are judged on an update, so a reference
-- number can still be corrected in a year that has gone back a step.
--
-- Only a write made as `authenticated`, as in 0031: a script run as the owner
-- answers for itself. Invoker for the same reason: inside a definer, current_user is
-- always the owner.

create or replace function tracks.allotments_require_approval()
returns trigger
language plpgsql
security invoker
set search_path = tracks, public
as $$
declare
  v_year   integer;
  v_period text;
  v_aip    text;
begin
  if current_user <> 'authenticated' then
    return new;
  end if;

  select per.year, per.status, a.status into v_year, v_period, v_aip
    from tracks.ppas p
    join tracks.aips a          on a.id = p.aip_id
    join tracks.aip_periods per on per.id = a.period_id
   where p.id = new.ppa_id;

  if not found then
    raise exception 'PPA not found.' using errcode = 'P0002';
  end if;
  if v_period not in ('approved', 'closed') then
    raise exception 'The CY % AIP is not approved yet. Allotments open once it is.', v_year
      using errcode = '23514';
  end if;
  if v_aip <> 'accepted' then
    raise exception 'City Planning has not accepted this PPA''s document yet, so nothing can be allotted to it.'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

create trigger allotments_require_approval
  before insert or update of ppa_id, amount on tracks.allotments
  for each row execute function tracks.allotments_require_approval();
