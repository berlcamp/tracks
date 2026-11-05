-- 0032_ppmp_delete_recheck.sql
--
-- A delete is judged again once it holds the line, as an insert and an update have
-- been since 0031.
--
-- The delete policy's stable function reads the statement's snapshot. A delete begun
-- before a head's approval committed passed on an unapproved line, waited on the row
-- lock the review's foreign key held, and then removed the line the head had just
-- signed.
--
-- 0031 kept DELETE out of its re-check because that re-check waits on the plan: a
-- delete holds the line FOR UPDATE, which conflicts with a review's FOR KEY SHARE, so
-- waiting on the plan from there would deadlock against the head reviewing the line.
-- This takes no further lock and cannot close that cycle. It does not need one: by the
-- time a BEFORE DELETE trigger runs the row is locked, so a review of this line is
-- either committed and visible to the statement below, or still waiting behind us and
-- bound to fail its foreign key once we commit.
--
-- That is enough for the plan as well. Submission needs every line approved, and an
-- approved line is refused here, so a line that can still be deleted is one that
-- holds any submission back until it is gone.
--
-- Only a write made as `authenticated`, as in 0031. A foreign key's cascade, the wipe
-- and the demo reset run as the owner and answer for themselves. Invoker for the same
-- reason: inside a definer, current_user is always the owner.

create or replace function tracks.ppmp_items_before_delete()
returns trigger
language plpgsql
security invoker
set search_path = tracks, public
as $$
begin
  if current_user = 'authenticated' and not tracks.can_edit_ppmp_item(old.id) then
    raise exception 'This line can no longer be deleted: it was approved or its plan moved on while the delete was waiting.'
      using errcode = '42501';
  end if;
  return old;
end;
$$;

create trigger ppmp_items_before_delete
  before delete on tracks.ppmp_items
  for each row execute function tracks.ppmp_items_before_delete();
