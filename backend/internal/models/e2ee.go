package models

import (
	"encoding/json"
	"time"
)

const E2EEAlgorithmV1 = "ECDH-P256-AES256GCM-v1"

// E2EEKeyBundle is returned ONLY to the owning player (/api/e2ee/keys/me) so they can
// recover their private key across devices or after login password rotations.
type E2EEKeyBundle struct {
	ID                  int64           `json:"id"`
	PlayerID            int             `json:"playerId"`
	KeyVersion          int             `json:"keyVersion"`
	Algorithm           string          `json:"algorithm"`
	PublicKeyJWK        string          `json:"publicKeyJwk"`
	EncryptedPrivateKey *string         `json:"encryptedPrivateKey,omitempty"`
	BackupSalt          *string         `json:"backupSalt,omitempty"`
	BackupIV            *string         `json:"backupIv,omitempty"`
	BackupKDF           json.RawMessage `json:"backupKdf,omitempty"`
	IsActive            bool            `json:"isActive"`
	CreatedAt           time.Time       `json:"createdAt"`
	UpdatedAt           time.Time       `json:"updatedAt"`
}

// E2EEMyKeysResponse returns the caller's active key plus all historical key versions
// so messages from prior epochs remain decryptable after password rotations or key upgrades.
type E2EEMyKeysResponse struct {
	ActiveKey      *E2EEKeyBundle  `json:"activeKey"`
	HistoricalKeys []E2EEKeyBundle `json:"historicalKeys"`
}

// E2EEPublicKeyView exposes strictly public key metadata to conversation peers
// (never contains encrypted private-key backup material).
type E2EEPublicKeyView struct {
	PlayerID     int       `json:"playerId"`
	Username     string    `json:"username,omitempty"`
	KeyVersion   int       `json:"keyVersion"`
	Algorithm    string    `json:"algorithm"`
	PublicKeyJWK string    `json:"publicKeyJwk"`
	IsActive     bool      `json:"isActive"`
	CreatedAt    time.Time `json:"createdAt"`
}

// E2EEPeerKeysResponse returns a recipient's active public key and historical public keys
// keyed by version so older messages can still derive their epoch's shared key.
type E2EEPeerKeysResponse struct {
	PlayerID   int                 `json:"playerId"`
	Username   string              `json:"username"`
	ActiveKey  *E2EEPublicKeyView  `json:"activeKey"`
	PublicKeys []E2EEPublicKeyView `json:"publicKeys"`
}

// E2EEUploadKeyRequest uploads a new ECDH P-256 public key (or updates the encrypted backup
// on the current active public key without bumping key_version).
type E2EEUploadKeyRequest struct {
	Algorithm           string          `json:"algorithm"`
	PublicKeyJWK        string          `json:"publicKeyJwk"`
	EncryptedPrivateKey *string         `json:"encryptedPrivateKey,omitempty"`
	BackupSalt          *string         `json:"backupSalt,omitempty"`
	BackupIV            *string         `json:"backupIv,omitempty"`
	BackupKDF           json.RawMessage `json:"backupKdf,omitempty"`
	Rotate              bool            `json:"rotate,omitempty"`
}

// E2EEEncryptedMessage mirrors public.e2ee_messages (strictly opaque AES-256-GCM ciphertext).
type E2EEEncryptedMessage struct {
	ID                 int64                    `json:"id"`
	ClientMsgID        string                   `json:"clientMsgId"`
	ConversationID     int64                    `json:"conversationId"`
	SenderID           int                      `json:"senderId"`
	ReceiverID         int                      `json:"receiverId"`
	Ciphertext         string                   `json:"ciphertext"`
	IV                 string                   `json:"iv"`
	SenderKeyVersion   int                      `json:"senderKeyVersion"`
	ReceiverKeyVersion int                      `json:"receiverKeyVersion"`
	ReplyToID          *int64                   `json:"replyToId,omitempty"`
	EditedAt           *time.Time               `json:"editedAt,omitempty"`
	DeletedAt          *time.Time               `json:"deletedAt,omitempty"`
	Reactions          []MessageReactionSummary `json:"reactions,omitempty"`
	CreatedAt          time.Time                `json:"createdAt"`
}

// E2EEInboxConversation summarizes one active peer conversation for the Inbox view.
// The server NEVER decrypts lastMessage; the client decrypts previews locally.
type E2EEInboxConversation struct {
	ConversationID       int64                 `json:"conversationId"`
	PeerPlayerID         int                   `json:"peerPlayerId"`
	PeerUsername         string                `json:"peerUsername"`
	PeerRankTitle        string                `json:"peerRankTitle,omitempty"`
	PeerRankAbbreviation string                `json:"peerRankAbbreviation,omitempty"`
	PeerActiveKey        *E2EEPublicKeyView    `json:"peerActiveKey,omitempty"`
	LastMessage          *E2EEEncryptedMessage `json:"lastMessage,omitempty"`
	MyLastReadID         int64                 `json:"myLastReadId"`
	PeerLastReadID       int64                 `json:"peerLastReadId"`
	UnreadCount          int                   `json:"unreadCount"`
	LastMessageAt        *time.Time            `json:"lastMessageAt,omitempty"`
}

// E2EEMessagesPageResponse is returned by GET /api/conversations/{peerId}/messages.
type E2EEMessagesPageResponse struct {
	ConversationID int64                  `json:"conversationId"`
	PeerPlayerID   int                    `json:"peerPlayerId"`
	PeerUsername   string                 `json:"peerUsername"`
	Messages       []E2EEEncryptedMessage `json:"messages"`
	NextBeforeID   *int64                 `json:"nextBeforeId,omitempty"`
	HasMore        bool                   `json:"hasMore"`
	MyLastReadID   int64                  `json:"myLastReadId"`
	PeerLastReadID int64                  `json:"peerLastReadId"`
}

// E2EEUserDirectoryEntry represents a searchable active commander for starting a DM or friend request.
type E2EEUserDirectoryEntry struct {
	PlayerID           int    `json:"playerId"`
	Username           string `json:"username"`
	RankTitle          string `json:"rankTitle,omitempty"`
	RankAbbreviation   string `json:"rankAbbreviation,omitempty"`
	HasE2EEKey         bool   `json:"hasE2eeKey"`
	E2EEOptIn          bool   `json:"e2eeOptIn"`
	ActiveKeyVersion   int    `json:"activeKeyVersion,omitempty"`
	RelationshipStatus string `json:"relationshipStatus,omitempty"` // none | friend | pending_in | pending_out | blocked
	PresenceStatus     string `json:"presenceStatus,omitempty"`
	ActivityStatus     string `json:"activityStatus,omitempty"`
	CustomStatus       string `json:"customStatus,omitempty"`
}
