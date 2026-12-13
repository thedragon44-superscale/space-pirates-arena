-- 016_super_admin_and_dev_tester_roles.sql
-- Idempotent 4-tier RBAC upgrade for Space Pirate's Arena:
--   player      : standard gameplay
--   dev_tester  : gameplay + create/save NEW maps in Universal Map Builder
--   house_admin : full authoring admin (SPA Admin, Campaign Builder, edit/delete existing maps & blueprints)
--   super_admin : primary owner account (admin01) — exclusive access to Accounts Admin Dashboard

ALTER TABLE public.players
  DROP CONSTRAINT IF EXISTS players_role_check;

ALTER TABLE public.players
  ADD CONSTRAINT players_role_check
  CHECK (role IN ('player', 'dev_tester', 'house_admin', 'super_admin'));

-- Promote primary admin01 account to super_admin (idempotent, no-op if already super_admin)
UPDATE public.players
SET role = 'super_admin'
WHERE LOWER(username) = 'admin01'
  AND role <> 'super_admin';
