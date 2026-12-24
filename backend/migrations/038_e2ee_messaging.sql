-- ============================================================================
-- Migration 038: True End-to-End Encrypted (E2EE) Direct Messaging
-- Idempotent & non-destructive:
--   - Zero plaintext message storage anywhere in PostgreSQL (SEC-01).
--   - Recovery private-key backups are wrapped client-side using a dedicated
--     Recovery PIN/Passphrase decoupled from players.password_hash, and all
--     historical key_version epochs are retained so full message history
--     survives login password rotations and device switches.
--   - Canonical Conversation table enables O(1) Inbox queries without full-history scans (PERF-02).
-- ============================================================================

BEGIN;

-- 1. E2EE Identity Key Bundles (public keys + optional client-wrapped private-key backups)
CREATE TABLE IF NOT EXISTS public.e2ee_user_key_bundles (
    id                    BIGSERIAL PRIMARY KEY,
    player_id             INTEGER NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
    key_version           INTEGER NOT NULL DEFAULT 1 CHECK (key_version >= 1),
    algorithm             VARCHAR(64) NOT NULL DEFAULT 'ECDH-P256-AES256GCM-v1',
    public_key_jwk        TEXT NOT NULL,
    encrypted_private_key TEXT NULL,
    backup_salt           VARCHAR(64) NULL,
    backup_iv             VARCHAR(64) NULL,
    backup_kdf            JSONB NULL,
    is_active             BOOLEAN NOT NULL DEFAULT TRUE,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (player_id, key_version)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_e2ee_user_key_bundles_single_active
    ON public.e2ee_user_key_bundles (player_id)
    WHERE is_active = TRUE;

CREATE INDEX IF NOT EXISTS idx_e2ee_user_key_bundles_player
    ON public.e2ee_user_key_bundles (player_id, key_version DESC);

-- 2. Canonical Peer-to-Peer Conversations (participant_a_id < participant_b_id)
CREATE TABLE IF NOT EXISTS public.e2ee_conversations (
    id                       BIGSERIAL PRIMARY KEY,
    participant_a_id         INTEGER NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
    participant_b_id         INTEGER NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
    last_message_id          BIGINT NULL,
    last_message_at          TIMESTAMPTZ NULL,
    participant_a_last_read_id BIGINT NOT NULL DEFAULT 0 CHECK (participant_a_last_read_id >= 0),
    participant_b_last_read_id BIGINT NOT NULL DEFAULT 0 CHECK (participant_b_last_read_id >= 0),
    created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_e2ee_conversation_order CHECK (participant_a_id < participant_b_id),
    UNIQUE (participant_a_id, participant_b_id)
);

CREATE INDEX IF NOT EXISTS idx_e2ee_conversations_part_a
    ON public.e2ee_conversations (participant_a_id, last_message_at DESC NULLS LAST, id DESC);

CREATE INDEX IF NOT EXISTS idx_e2ee_conversations_part_b
    ON public.e2ee_conversations (participant_b_id, last_message_at DESC NULLS LAST, id DESC);

-- 3. Ciphertext-Only Encrypted Message Envelopes (AES-256-GCM + 12-byte IV + AAD bound)
CREATE TABLE IF NOT EXISTS public.e2ee_messages (
    id                   BIGSERIAL PRIMARY KEY,
    client_msg_id        VARCHAR(64) NOT NULL,
    conversation_id      BIGINT NOT NULL REFERENCES public.e2ee_conversations(id) ON DELETE CASCADE,
    sender_id            INTEGER NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
    receiver_id          INTEGER NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
    ciphertext           TEXT NOT NULL,
    iv                   VARCHAR(48) NOT NULL,
    sender_key_version   INTEGER NOT NULL CHECK (sender_key_version >= 1),
    receiver_key_version INTEGER NOT NULL CHECK (receiver_key_version >= 1),
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (sender_id, client_msg_id)
);

CREATE INDEX IF NOT EXISTS idx_e2ee_messages_conv_cursor
    ON public.e2ee_messages (conversation_id, id DESC);

CREATE INDEX IF NOT EXISTS idx_e2ee_messages_receiver_unread
    ON public.e2ee_messages (conversation_id, receiver_id, id DESC);

COMMIT;
