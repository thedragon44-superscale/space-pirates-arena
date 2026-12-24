package models

import (
	"encoding/json"
	"time"
)

// PresenceStatus values stored in player_social_settings.
const (
	PresenceOnline    = "online"
	PresenceAway      = "away"
	PresenceDND       = "dnd"
	PresenceInvisible = "invisible"
	PresenceOffline   = "offline" // Computed runtime status when no WS connected or invisible
)

// DMPrivacy values stored in player_social_settings.
const (
	DMPrivacyEveryone    = "everyone"
	DMPrivacyFriendsOnly = "friends_only"
)

// ChannelKind values stored in comms_channels.
const (
	ChannelKindDM    = "dm"
	ChannelKindParty = "party"
	ChannelKindGroup = "group"
)

// ChannelMessageType values stored in comms_channel_messages.
const (
	ChannelMsgTypeText        = "text"
	ChannelMsgTypeSystem      = "system"
	ChannelMsgTypeLobbyInvite = "lobby_invite"
)

// ReactionScope values stored in comms_message_reactions.
const (
	ReactionScopeE2EEDM  = "e2ee_dm"
	ReactionScopeChannel = "channel"
)

// PlayerSocialSettings stores a commander's presence preferences, custom status, and privacy controls.
type PlayerSocialSettings struct {
	PlayerID       int       `json:"playerId"`
	PresenceStatus string    `json:"presenceStatus"`
	ActivityStatus string    `json:"activityStatus"`
	CustomStatus   string    `json:"customStatus"`
	DMPrivacy      string    `json:"dmPrivacy"`
	E2EEOptIn      bool      `json:"e2eeOptIn"`
	LastSeenAt     time.Time `json:"lastSeenAt"`
	UpdatedAt      time.Time `json:"updatedAt"`
}

// UpdateSocialSettingsRequest updates any subset of the caller's social settings.
type UpdateSocialSettingsRequest struct {
	PresenceStatus *string `json:"presenceStatus,omitempty"`
	ActivityStatus *string `json:"activityStatus,omitempty"`
	CustomStatus   *string `json:"customStatus,omitempty"`
	DMPrivacy      *string `json:"dmPrivacy,omitempty"`
	E2EEOptIn      *bool   `json:"e2eeOptIn,omitempty"`
}

// PlayerPresenceView is the live presence snapshot broadcast to friends and party/group peers.
type PlayerPresenceView struct {
	PlayerID       int       `json:"playerId"`
	EffectiveState string    `json:"effectiveState"` // online | away | dnd | in_lobby | in_match | offline
	ActivityStatus string    `json:"activityStatus,omitempty"`
	CustomStatus   string    `json:"customStatus,omitempty"`
	LastSeenAt     time.Time `json:"lastSeenAt"`
}

// FriendEntry represents an accepted friend or pending incoming/outgoing friend request.
type FriendEntry struct {
	RelationshipID   int64      `json:"relationshipId"`
	PlayerID         int        `json:"playerId"`
	Username         string     `json:"username"`
	RankTitle        string     `json:"rankTitle,omitempty"`
	RankAbbreviation string     `json:"rankAbbreviation,omitempty"`
	Status           string     `json:"status"` // accepted | pending_in | pending_out
	PresenceStatus   string     `json:"presenceStatus"`
	ActivityStatus   string     `json:"activityStatus,omitempty"`
	CustomStatus     string     `json:"customStatus,omitempty"`
	LastSeenAt       *time.Time `json:"lastSeenAt,omitempty"`
	HasE2EEKey       bool       `json:"hasE2eeKey"`
	E2EEOptIn        bool       `json:"e2eeOptIn"`
	CreatedAt        time.Time  `json:"createdAt"`
}

// BlockedPlayerEntry represents a player blocked by the caller.
type BlockedPlayerEntry struct {
	PlayerID         int       `json:"playerId"`
	Username         string    `json:"username"`
	RankTitle        string    `json:"rankTitle,omitempty"`
	RankAbbreviation string    `json:"rankAbbreviation,omitempty"`
	BlockedAt        time.Time `json:"blockedAt"`
}

// FriendsOverviewResponse returns friends, incoming/outgoing requests, and blocked players in one call.
type FriendsOverviewResponse struct {
	Friends          []FriendEntry        `json:"friends"`
	IncomingRequests []FriendEntry        `json:"incomingRequests"`
	OutgoingRequests []FriendEntry        `json:"outgoingRequests"`
	Blocked          []BlockedPlayerEntry `json:"blocked"`
}

// MessageReactionSummary aggregates emoji reactions on a single message.
type MessageReactionSummary struct {
	Emoji     string `json:"emoji"`
	Count     int    `json:"count"`
	PlayerIDs []int  `json:"playerIds"`
	MeReacted bool   `json:"meReacted"`
}

// CommsChannelMember represents one member inside a DM, Party, or Group channel.
type CommsChannelMember struct {
	ChannelID         int64      `json:"channelId"`
	PlayerID          int        `json:"playerId"`
	Username          string     `json:"username"`
	RankTitle         string     `json:"rankTitle,omitempty"`
	RankAbbreviation  string     `json:"rankAbbreviation,omitempty"`
	Role              string     `json:"role"` // leader | member
	IsReady           bool       `json:"isReady"`
	IsMuted           bool       `json:"isMuted"`
	LastReadMessageID int64      `json:"lastReadMessageId"`
	PresenceStatus    string     `json:"presenceStatus"`
	ActivityStatus    string     `json:"activityStatus,omitempty"`
	CustomStatus      string     `json:"customStatus,omitempty"`
	LastSeenAt        *time.Time `json:"lastSeenAt,omitempty"`
	HasE2EEKey        bool       `json:"hasE2eeKey"`
	E2EEOptIn         bool       `json:"e2eeOptIn"`
	JoinedAt          time.Time  `json:"joinedAt"`
}

// CommsChannelMessage mirrors public.comms_channel_messages (Standard TLS DM, Party, or Group message).
type CommsChannelMessage struct {
	ID               int64                    `json:"id"`
	ClientMsgID      string                   `json:"clientMsgId"`
	ChannelID        int64                    `json:"channelId"`
	SenderID         *int                     `json:"senderId,omitempty"`
	SenderUsername   string                   `json:"senderUsername,omitempty"`
	SenderRankAbbr   string                   `json:"senderRankAbbreviation,omitempty"`
	MsgType          string                   `json:"msgType"` // text | system | lobby_invite
	Body             string                   `json:"body"`
	MetadataJSON     json.RawMessage          `json:"metadata,omitempty"`
	ReplyToID        *int64                   `json:"replyToId,omitempty"`
	ReplyPreview     string                   `json:"replyPreview,omitempty"`
	ReplySenderName  string                   `json:"replySenderName,omitempty"`
	EditedAt         *time.Time               `json:"editedAt,omitempty"`
	DeletedAt        *time.Time               `json:"deletedAt,omitempty"`
	Reactions        []MessageReactionSummary `json:"reactions,omitempty"`
	CreatedAt        time.Time                `json:"createdAt"`
}

// CommsChannelSummary summarizes a Standard DM, Party, or Group channel for sidebar/inbox lists.
type CommsChannelSummary struct {
	ID                int64                `json:"id"`
	Kind              string               `json:"kind"` // dm | party | group
	Name              string               `json:"name"`
	OwnerID           *int                 `json:"ownerId,omitempty"`
	MaxMembers        int                  `json:"maxMembers"`
	LinkedRoomID      string               `json:"linkedRoomId,omitempty"`
	IsActive          bool                 `json:"isActive"`
	MyRole            string               `json:"myRole"`
	MyIsReady         bool                 `json:"myIsReady"`
	MyIsMuted         bool                 `json:"myIsMuted"`
	MyLastReadID      int64                `json:"myLastReadId"`
	PeerLastReadID    int64                `json:"peerLastReadId,omitempty"`
	UnreadCount       int                  `json:"unreadCount"`
	MemberCount       int                  `json:"memberCount"`
	PeerPlayerID      int                  `json:"peerPlayerId,omitempty"`
	PeerUsername      string               `json:"peerUsername,omitempty"`
	PeerRankTitle     string               `json:"peerRankTitle,omitempty"`
	PeerPresence      string               `json:"peerPresence,omitempty"`
	PeerActivity      string               `json:"peerActivity,omitempty"`
	PeerCustomStatus  string               `json:"peerCustomStatus,omitempty"`
	PeerHasE2EEKey    bool                 `json:"peerHasE2eeKey,omitempty"`
	PeerE2EEOptIn     bool                 `json:"peerE2eeOptIn,omitempty"`
	LastMessage       *CommsChannelMessage `json:"lastMessage,omitempty"`
	LastMessageAt     *time.Time           `json:"lastMessageAt,omitempty"`
	Members           []CommsChannelMember `json:"members,omitempty"`
	CreatedAt         time.Time            `json:"createdAt"`
}

// CommsChannelMessagesPage is returned by GET /api/comms/channels/{channelId}/messages.
type CommsChannelMessagesPage struct {
	ChannelID      int64                 `json:"channelId"`
	Kind           string                `json:"kind"`
	Messages       []CommsChannelMessage `json:"messages"`
	NextBeforeID   *int64                `json:"nextBeforeId,omitempty"`
	HasMore        bool                  `json:"hasMore"`
	MyLastReadID   int64                 `json:"myLastReadId"`
	PeerLastReadID int64                 `json:"peerLastReadId,omitempty"`
}

// CommsChannelInvite represents a pending or resolved invitation to a Party or Group chat.
type CommsChannelInvite struct {
	ID              int64      `json:"id"`
	ChannelID       int64      `json:"channelId"`
	ChannelKind     string     `json:"channelKind"`
	ChannelName     string     `json:"channelName"`
	InviterID       int        `json:"inviterId"`
	InviterUsername string     `json:"inviterUsername"`
	InviteeID       int        `json:"inviteeId"`
	InviteeUsername string     `json:"inviteeUsername"`
	Status          string     `json:"status"`
	ExpiresAt       *time.Time `json:"expiresAt,omitempty"`
	CreatedAt       time.Time  `json:"createdAt"`
}

// CommsBadgeSummary powers the GlobalNavHeader and sidebar tab notification badges.
type CommsBadgeSummary struct {
	DMStandardUnread      int `json:"dmStandardUnread"`
	DME2EEUnread          int `json:"dmE2eeUnread"`
	PartyUnread           int `json:"partyUnread"`
	GroupUnread           int `json:"groupUnread"`
	PendingFriendRequests int `json:"pendingFriendRequests"`
	PendingChannelInvites int `json:"pendingChannelInvites"`
	TotalUnread           int `json:"totalUnread"`
}
