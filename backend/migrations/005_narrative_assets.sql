-- ============================================================================
-- Space Pirate's Arena — Unified Narrative Media Asset Registry
-- Adds public.narrative_assets for searchable, tagged, reusable uploads:
--   portrait | backdrop | voice | music
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.narrative_assets (
    id SERIAL PRIMARY KEY,
    category VARCHAR(24) NOT NULL
        CONSTRAINT narrative_assets_category_check
        CHECK (category IN ('portrait', 'backdrop', 'voice', 'music')),
    label VARCHAR(160) NOT NULL,
    slug VARCHAR(160) NOT NULL UNIQUE,
    file_path TEXT NOT NULL,
    mime_type VARCHAR(80) NOT NULL,
    file_size_bytes BIGINT NOT NULL DEFAULT 0
        CONSTRAINT narrative_assets_size_check CHECK (file_size_bytes >= 0),
    duration_ms INTEGER,
    tags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_narrative_assets_category_created
    ON public.narrative_assets (category, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_narrative_assets_file_path
    ON public.narrative_assets (file_path);

COMMIT;
