-- ============================================================================
-- Migration 041: Fleet Comms Social Suite (Friends, Presence, Parties, Groups,
-- Standard TLS DMs + Opt-In E2EE DM Enhancements)
-- Idempotent & non-destructive:
--   - Standard (TLS-encrypted, server-persisted) DMs use comms_channels (kind='dm')
--     so regular messaging is readily available without requiring E2EE vault setup.
--   - Opt-In E2EE DMs remain strictly ciphertext-only in e2ee_conversations /
--     e2ee_messages (SEC-01 preserved).
-- ============================================================================

BEGIN;

-- 1. Player Social Settings, Presence & Privacy Preferences
CREATE TABLE IF NOT EXISTS public.player_social_settings (
    player_id        INTEGER PRIMARY KEY REFERENCES public.players(id) ON DELETE CASCADE,
    presence_status  VARCHAR(24) NOT NULL DEFAULT 'online'
        CHECK (presence_status IN ('online', 'away', 'dnd', 'invisible')),
    activity_status  VARCHAR(32) NOT NULL DEFAULT '',
    custom_status    VARCHAR(140) NOT NULL DEFAULT '',
    dm_privacy       VARCHAR(24) NOT NULL DEFAULT 'everyone'
        CHECK (dm_privacy IN ('everyone', 'friends_only')),
    e2ee_opt_in      BOOLEAN NOT NULL DEFAULT FALSE,
    last_seen_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Auto-mark players who already enrolled an active E2EE key bundle as e2ee_opt_in = TRUE
INSERT INTO public.player_social_settings (player_id, e2ee_opt_in)
SELECT DISTINCT player_id, TRUE
  FROM public.e2ee_user_key_bundles
 WHERE is_active = TRUE
ON CONFLICT (player_id) DO NOTHING;

-- 2. Canonical Friendships & Friend Requests (user_low_id < user_high_id)
CREATE TABLE IF NOT EXISTS public.player_relationships (
    id           BIGSERIAL PRIMARY KEY,
    user_low_id  INTEGER NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
    user_high_id INTEGER NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
    requester_id INTEGER NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
    status       VARCHAR(16) NOT NULL CHECK (status IN ('pending', 'accepted')),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_player_rel_order CHECK (user_low_id < user_high_id),
    CONSTRAINT chk_player_rel_requester CHECK (requester_id IN (user_low_id, user_high_id)),
    UNIQUE (user_low_id, user_high_id)
);

CREATE INDEX IF NOT EXISTS idx_player_relationships_low
    ON public.player_relationships (user_low_id, status);

CREATE INDEX IF NOT EXISTS idx_player_relationships_high
    ON public.player_relationships (user_high_id, status);

-- 3. Independent Directed Player Blocks (supports one-way and mutual blocking cleanly)
CREATE TABLE IF NOT EXISTS public.player_blocks (
    blocker_id INTEGER NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
    blocked_id INTEGER NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_player_blocks_not_self CHECK (blocker_id <> blocked_id),
    PRIMARY KEY (blocker_id, blocked_id)
);

CREATE INDEX IF NOT EXISTS idx_player_blocks_blocked
    ON public.player_blocks (blocked_id);

-- 4. Unified Channels for Standard (TLS) DMs, Game Parties, and Group Chats
CREATE TABLE IF NOT EXISTS public.comms_channels (
    id              BIGSERIAL PRIMARY KEY,
    kind            VARCHAR(16) NOT NULL CHECK (kind IN ('dm', 'party', 'group')),
    name            VARCHAR(80) NOT NULL DEFAULT '',
    owner_id        INTEGER NULL REFERENCES public.players(id) ON DELETE SET NULL,
    max_members     INTEGER NOT NULL DEFAULT 8 CHECK (max_members >= 2 AND max_members <= 64),
    linked_room_id  VARCHAR(64) NOT NULL DEFAULT '',
    dm_user_a_id    INTEGER NULL REFERENCES public.players(id) ON DELETE CASCADE,
    dm_user_b_id    INTEGER NULL REFERENCES public.players(id) ON DELETE CASCADE,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    last_message_id BIGINT NULL,
    last_message_at TIMESTAMPTZ NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_comms_channel_dm_pair CHECK (
        (kind = 'dm' AND dm_user_a_id IS NOT NULL AND dm_user_b_id IS NOT NULL AND dm_user_a_id < dm_user_b_id)
        OR
        (kind <> 'dm' AND dm_user_a_id IS NULL AND dm_user_b_id IS NULL)
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_comms_channels_dm_pair
    ON public.comms_channels (dm_user_a_id, dm_user_b_id)
    WHERE kind = 'dm';

CREATE INDEX IF NOT EXISTS idx_comms_channels_kind_active
    ON public.comms_channels (kind, is_active, last_message_at DESC NULLS LAST, id DESC);

-- 5. Channel Membership, Party Role/Ready State, Mute & Read Cursors
CREATE TABLE IF NOT EXISTS public.comms_channel_members (
    channel_id           BIGINT NOT NULL REFERENCES public.comms_channels(id) ON DELETE CASCADE,
    player_id            INTEGER NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
    role                 VARCHAR(16) NOT NULL DEFAULT 'member' CHECK (role IN ('leader', 'member')),
    is_ready             BOOLEAN NOT NULL DEFAULT FALSE,
    is_muted             BOOLEAN NOT NULL DEFAULT FALSE,
    last_read_message_id BIGINT NOT NULL DEFAULT 0 CHECK (last_read_message_id >= 0),
    joined_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (channel_id, player_id)
);

CREATE INDEX IF NOT EXISTS idx_comms_channel_members_player
    ON public.comms_channel_members (player_id, channel_id);

-- 6. Party & Group Channel Invitations
CREATE TABLE IF NOT EXISTS public.comms_channel_invites (
    id          BIGSERIAL PRIMARY KEY,
    channel_id  BIGINT NOT NULL REFERENCES public.comms_channels(id) ON DELETE CASCADE,
    inviter_id  INTEGER NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
    invitee_id  INTEGER NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
    status      VARCHAR(16) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled')),
    expires_at  TIMESTAMPTZ NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_comms_invite_not_self CHECK (inviter_id <> invitee_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_comms_invites_pending_unique
    ON public.comms_channel_invites (channel_id, invitee_id)
    WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_comms_invites_invitee_status
    ON public.comms_channel_invites (invitee_id, status, created_at DESC);

-- 7. Standard (TLS) DM, Party & Group Messages
CREATE TABLE IF NOT EXISTS public.comms_channel_messages (
    id            BIGSERIAL PRIMARY KEY,
    client_msg_id VARCHAR(64) NOT NULL,
    channel_id    BIGINT NOT NULL REFERENCES public.comms_channels(id) ON DELETE CASCADE,
    sender_id     INTEGER NULL REFERENCES public.players(id) ON DELETE SET NULL,
    msg_type      VARCHAR(24) NOT NULL DEFAULT 'text'
        CHECK (msg_type IN ('text', 'system', 'lobby_invite')),
    body          TEXT NOT NULL,
    metadata_json JSONB NULL,
    reply_to_id   BIGINT NULL REFERENCES public.comms_channel_messages(id) ON DELETE SET NULL,
    edited_at     TIMESTAMPTZ NULL,
    deleted_at    TIMESTAMPTZ NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (channel_id, client_msg_id)
);

CREATE INDEX IF NOT EXISTS idx_comms_channel_messages_cursor
    ON public.comms_channel_messages (channel_id, id DESC);

-- 8. Emoji Reactions (shared across Standard DMs, Party/Group channels, and E2EE DMs)
CREATE TABLE IF NOT EXISTS public.comms_message_reactions (
    id         BIGSERIAL PRIMARY KEY,
    scope      VARCHAR(16) NOT NULL CHECK (scope IN ('e2ee_dm', 'channel')),
    message_id BIGINT NOT NULL,
    player_id  INTEGER NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
    emoji      VARCHAR(32) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (scope, message_id, player_id, emoji)
);

CREATE INDEX IF NOT EXISTS idx_comms_message_reactions_lookup
    ON public.comms_message_reactions (scope, message_id);

-- 9. Additive Metadata Columns on Existing E2EE DM Messages (replies, edit & unsend)
ALTER TABLE public.e2ee_messages
    ADD COLUMN IF NOT EXISTS reply_to_id BIGINT NULL REFERENCES public.e2ee_messages(id) ON DELETE SET NULL;

ALTER TABLE public.e2ee_messages
    ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ NULL;

ALTER TABLE public.e2ee_messages
    ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ NULL;

COMMIT;
