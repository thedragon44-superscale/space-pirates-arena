-- 017_admin_account_management.sql
-- Idempotent Super Admin account management & PostgreSQL-driven password schema:
--   1. Adds data-driven rank_id (FK -> lore_naval_ranks), admin_notes, token_version, password_updated_at to players.
--   2. Creates single-row admin_password_schema config table for crypto/rand password generation & rotation.

ALTER TABLE public.players
  ADD COLUMN IF NOT EXISTS rank_id INTEGER NULL REFERENCES public.lore_naval_ranks(rank_id) ON DELETE SET NULL;

ALTER TABLE public.players
  ADD COLUMN IF NOT EXISTS admin_notes TEXT NOT NULL DEFAULT '';

ALTER TABLE public.players
  ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1;

ALTER TABLE public.players
  ADD COLUMN IF NOT EXISTS password_updated_at TIMESTAMPTZ NULL;

CREATE TABLE IF NOT EXISTS public.admin_password_schema (
  schema_id INTEGER PRIMARY KEY DEFAULT 1 CHECK (schema_id = 1),
  length INTEGER NOT NULL DEFAULT 16 CHECK (length >= 8 AND length <= 64),
  include_uppercase BOOLEAN NOT NULL DEFAULT TRUE,
  include_lowercase BOOLEAN NOT NULL DEFAULT TRUE,
  include_digits BOOLEAN NOT NULL DEFAULT TRUE,
  include_symbols BOOLEAN NOT NULL DEFAULT TRUE,
  exclude_ambiguous BOOLEAN NOT NULL DEFAULT TRUE,
  symbols TEXT NOT NULL DEFAULT '!@#$%^&*-_=+',
  prefix TEXT NOT NULL DEFAULT '',
  group_size INTEGER NOT NULL DEFAULT 4 CHECK (group_size >= 0 AND group_size <= 16),
  group_separator TEXT NOT NULL DEFAULT '-',
  custom_pattern TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.admin_password_schema (schema_id)
VALUES (1)
ON CONFLICT (schema_id) DO NOTHING;
