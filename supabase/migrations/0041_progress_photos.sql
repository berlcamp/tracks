-- 0041_progress_photos.sql
--
-- A progress report may carry photographs of the work, each with an optional caption.
--
-- The file goes to a bucket of its own, `tracks-progress`, private like
-- `tracks-documents`, and the row here holds its path. Whoever may report progress on a
-- PPA may attach to it and take a photo off it again; everybody provisioned may look,
-- as with the report itself.
--
-- The application shrinks a photo to a JPEG in the browser before it is sent, which
-- also leaves the camera's GPS position behind, so the bucket takes nothing else.
--
-- SHARED PROJECT. Every policy on `storage.objects` is scoped to this bucket, and what
-- it calls answers false, never an error, for a name that is not ours: another app's
-- upload may be judged by it.

-- ---------------------------------------------------------------------------
-- 1. Who may report
-- ---------------------------------------------------------------------------
-- `ppa_progress_write`'s own rule, as a function so that the photo, the file and the
-- report cannot come apart. Invoker, so the PPA is read under the caller's policies,
-- as it is inside that policy.

create or replace function tracks.can_report_progress(p_ppa_id uuid)
returns boolean
language sql stable security invoker
set search_path = tracks, public
as $$
  select tracks.is_planning()
      or (tracks.has_role(array['dept_encoder', 'dept_head'])
          and exists (select 1 from tracks.ppas p
                       where p.id = p_ppa_id
                         and p.department_id = tracks.current_department_id()));
$$;

-- A photo's name is '<ppa id>/<uuid>.jpg'.
create or replace function tracks.can_write_progress_file(p_name text)
returns boolean
language sql stable security invoker
set search_path = tracks, public
as $$
  select case
    when p_name ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f-]{36}\.jpg$'
      then tracks.can_report_progress(split_part(p_name, '/', 1)::uuid)
    else false
  end;
$$;

revoke execute on function tracks.can_report_progress(uuid)      from public;
revoke execute on function tracks.can_write_progress_file(text)  from public;
grant  execute on function tracks.can_report_progress(uuid)      to authenticated;
grant  execute on function tracks.can_write_progress_file(text)  to authenticated;

-- ---------------------------------------------------------------------------
-- 2. The photos
-- ---------------------------------------------------------------------------

create table tracks.ppa_progress_photos (
  id          uuid primary key default gen_random_uuid(),
  progress_id uuid not null references tracks.ppa_progress(id) on delete cascade,
  path        text not null unique,
  caption     text check (char_length(caption) <= 300),
  sort_order  integer not null default 0,
  uploaded_by uuid references tracks.profiles(id),
  created_at  timestamptz not null default now()
);

create index ppa_progress_photos_progress_idx
  on tracks.ppa_progress_photos (progress_id, sort_order);

alter table tracks.ppa_progress_photos enable row level security;

create policy ppa_progress_photos_read on tracks.ppa_progress_photos
  for select to authenticated
  using ((select tracks.is_provisioned()));

-- The path is held to the report's own PPA, or a photo could be filed under one office
-- and shown on another's report.
create policy ppa_progress_photos_insert on tracks.ppa_progress_photos
  for insert to authenticated
  with check (exists (
    select 1 from tracks.ppa_progress g
     where g.id = progress_id
       and path like g.ppa_id::text || '/%'
       and tracks.can_report_progress(g.ppa_id)));

create policy ppa_progress_photos_delete on tracks.ppa_progress_photos
  for delete to authenticated
  using (exists (
    select 1 from tracks.ppa_progress g
     where g.id = progress_id
       and tracks.can_report_progress(g.ppa_id)));

revoke all on tracks.ppa_progress_photos from authenticated;
grant select, insert, delete on tracks.ppa_progress_photos to authenticated;

-- ---------------------------------------------------------------------------
-- 3. The report and its photos, in one transaction
-- ---------------------------------------------------------------------------
-- Invoker: it bypasses nothing. Reporting a date again corrects that report, as it
-- always has, and adds to its photos rather than replacing them.

create or replace function tracks.record_progress(
  p_ppa_id  uuid,
  p_as_of   date,
  p_percent numeric,
  p_remarks text,
  p_photos  jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = tracks, public
as $$
declare
  v_id   uuid;
  v_last integer;
begin
  if not tracks.can_report_progress(p_ppa_id) then
    raise exception 'Only the implementing office or City Planning can report progress.'
      using errcode = '42501';
  end if;
  if jsonb_array_length(coalesce(p_photos, '[]'::jsonb)) > 10 then
    raise exception 'A report takes up to 10 photos at a time.' using errcode = '22023';
  end if;

  insert into tracks.ppa_progress as g
    (ppa_id, as_of_date, percent_complete, remarks, recorded_by)
  values (p_ppa_id, p_as_of, p_percent, p_remarks, tracks.current_profile_id())
  on conflict (ppa_id, as_of_date) do update
     set percent_complete = excluded.percent_complete,
         remarks          = excluded.remarks,
         recorded_by      = excluded.recorded_by
  returning g.id into v_id;

  select coalesce(max(sort_order), 0) into v_last
    from tracks.ppa_progress_photos where progress_id = v_id;

  insert into tracks.ppa_progress_photos (progress_id, path, caption, sort_order, uploaded_by)
  select v_id, f.value ->> 'path', nullif(btrim(f.value ->> 'caption'), ''),
         v_last + f.ordinality, tracks.current_profile_id()
    from jsonb_array_elements(coalesce(p_photos, '[]'::jsonb)) with ordinality f;

  return v_id;
end;
$$;

revoke execute on function tracks.record_progress(uuid, date, numeric, text, jsonb) from public;
grant  execute on function tracks.record_progress(uuid, date, numeric, text, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. The bucket
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tracks-progress', 'tracks-progress', false, 5242880, array['image/jpeg'])
on conflict (id) do nothing;

drop policy if exists tracks_progress_read on storage.objects;
create policy tracks_progress_read on storage.objects for select to authenticated
using (bucket_id = 'tracks-progress' and (select tracks.is_provisioned()));

drop policy if exists tracks_progress_insert on storage.objects;
create policy tracks_progress_insert on storage.objects for insert to authenticated
with check (bucket_id = 'tracks-progress' and tracks.can_write_progress_file(name));

drop policy if exists tracks_progress_delete on storage.objects;
create policy tracks_progress_delete on storage.objects for delete to authenticated
using (bucket_id = 'tracks-progress' and tracks.can_write_progress_file(name));
