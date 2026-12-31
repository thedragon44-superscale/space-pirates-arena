-- ============================================================================
-- Migration 065: Data-Driven AI Doctrine Compatible Macros
-- ============================================================================
-- 100% idempotent & re-run safe:
--   Adds compatible_macros TEXT[] to spa_catalog_doctrines so Macro Sovereignty
--   compatibility rules for Targeting and Tactical doctrines can be configured
--   in PostgreSQL (empty array '{}' falls back to canonical Go defaults).
-- ============================================================================

ALTER TABLE public.spa_catalog_doctrines
ADD COLUMN IF NOT EXISTS compatible_macros TEXT[] NOT NULL DEFAULT '{}';
