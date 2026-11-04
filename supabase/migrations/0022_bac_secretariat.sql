-- 0022_bac_secretariat.sql — the BAC Secretariat.
--
-- The Bids and Awards Committee Secretariat reads every office's plan and
-- consolidates the procurement plan, so it is a city-wide role like Budget
-- and Accounting: it carries no department. The role list lives in four CHECK
-- constraints (two on user_roles, two on invites), and all four must learn the
-- new key together or an invitation could name a role the table then refuses.

alter table tracks.user_roles drop constraint user_roles_role_check;
alter table tracks.user_roles drop constraint user_roles_department_matches_role;
alter table tracks.invites    drop constraint invites_role_check;
alter table tracks.invites    drop constraint invites_department_matches_role;

alter table tracks.user_roles add constraint user_roles_role_check check (role in (
  'dept_encoder', 'dept_head', 'planning_staff', 'planning_admin',
  'budget', 'accounting', 'viewer', 'bac_secretariat'));
alter table tracks.user_roles add constraint user_roles_department_matches_role check (
  (role in ('dept_encoder', 'dept_head') and department_id is not null)
  or
  (role in ('planning_staff', 'planning_admin', 'budget', 'accounting', 'viewer',
            'bac_secretariat')
     and department_id is null));

alter table tracks.invites add constraint invites_role_check check (role in (
  'dept_encoder', 'dept_head', 'planning_staff', 'planning_admin',
  'budget', 'accounting', 'viewer', 'bac_secretariat'));
alter table tracks.invites add constraint invites_department_matches_role check (
  (role in ('dept_encoder', 'dept_head') and department_id is not null)
  or
  (role in ('planning_staff', 'planning_admin', 'budget', 'accounting', 'viewer',
            'bac_secretariat')
     and department_id is null));
