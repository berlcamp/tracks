-- 0044_demo_switch.sql
-- The Demo mode switch is back in Settings, as a stored choice and nothing
-- else: no policy, view, function or screen reads it yet.
--
-- 0036 withdrew the demo YEAR (is_demo, the predicate and the seeding), and
-- none of that returns here. The column is written through
-- lgu_settings_admin_write, so only the planning administrator can turn it.

alter table tracks.lgu_settings
  add column if not exists demo_mode boolean not null default false;

comment on column tracks.lgu_settings.demo_mode is
  'Settings -> Demo. Stored only: nothing reads it to decide anything.';
