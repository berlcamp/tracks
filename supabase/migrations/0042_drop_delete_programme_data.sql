-- 0042_drop_delete_programme_data.sql
--
-- The application can no longer empty the programme. Settings → Data is gone, and so is
-- the function behind it: one typed word deleted every office's documents, and real ones
-- are in there now.
--
-- Test and sample entries are taken out by the scripts in supabase/deploy, run by hand
-- in the SQL Editor, which delete what is marked TEST or SAMPLE- and nothing else.

drop function if exists tracks.delete_programme_data(text);
