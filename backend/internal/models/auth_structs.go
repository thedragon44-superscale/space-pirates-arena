package models

import "time"

type LoginRequest struct {
	Username string `json:"username"`
	Password string `json:"password"`
}

type RegisterRequest struct {
	Username string `json:"username"`
	Password string `json:"password"`
}

type AuthResponse struct {
	Success      bool   `json:"success"`
	Message      string `json:"message,omitempty"`
	PlayerID     int    `json:"playerId,omitempty"`
	Username     string `json:"username,omitempty"`
	Role         string `json:"role,omitempty"`
	Token        string `json:"token,omitempty"`
	BalanceCents int64  `json:"balanceCents,omitempty"`
}

type PlayerProfile struct {
	PlayerID          int        `json:"playerId"`
	Username          string     `json:"username"`
	Role              string     `json:"role"`
	IsActive          bool       `json:"isActive"`
	BalanceCents      int64      `json:"balanceCents"`
	RankID            *int       `json:"rankId,omitempty"`
	RankTitle         string     `json:"rankTitle,omitempty"`
	RankAbbreviation  string     `json:"rankAbbreviation,omitempty"`
	AdminNotes        string     `json:"adminNotes,omitempty"`
	PasswordUpdatedAt *time.Time `json:"passwordUpdatedAt,omitempty"`
	LastLoginAt       *time.Time `json:"lastLoginAt,omitempty"`
	CreatedAt         time.Time  `json:"createdAt"`
	Online            bool       `json:"online,omitempty"`
	CurrentRoomID     string     `json:"currentRoomId,omitempty"`
	CurrentPhase      string     `json:"currentPhase,omitempty"`
}

// PasswordSchema defines the PostgreSQL-persisted policy used by super_admin to mint & rotate passwords.
type PasswordSchema struct {
	Length           int       `json:"length"`
	IncludeUppercase bool      `json:"includeUppercase"`
	IncludeLowercase bool      `json:"includeLowercase"`
	IncludeDigits    bool      `json:"includeDigits"`
	IncludeSymbols   bool      `json:"includeSymbols"`
	ExcludeAmbiguous bool      `json:"excludeAmbiguous"`
	Symbols          string    `json:"symbols"`
	Prefix           string    `json:"prefix"`
	GroupSize        int       `json:"groupSize"`
	GroupSeparator   string    `json:"groupSeparator"`
	CustomPattern    string    `json:"customPattern"`
	UpdatedAt        time.Time `json:"updatedAt,omitempty"`
}

func DefaultPasswordSchema() PasswordSchema {
	return PasswordSchema{
		Length:           16,
		IncludeUppercase: true,
		IncludeLowercase: true,
		IncludeDigits:    true,
		IncludeSymbols:   true,
		ExcludeAmbiguous: true,
		Symbols:          "!@#$%^&*-_=+",
		Prefix:           "",
		GroupSize:        4,
		GroupSeparator:   "-",
		CustomPattern:    "",
	}
}

type AdminCreatePlayerRequest struct {
	Username         string          `json:"username"`
	Password         string          `json:"password,omitempty"`
	GeneratePassword bool            `json:"generatePassword"`
	SchemaOverride   *PasswordSchema `json:"schemaOverride,omitempty"`
	Role             string          `json:"role"`
	IsActive         *bool           `json:"isActive,omitempty"`
	RankID           *int            `json:"rankId,omitempty"`
	AdminNotes       string          `json:"adminNotes,omitempty"`
}

type AdminUpdatePlayerRequest struct {
	PlayerID   int     `json:"playerId"`
	Username   *string `json:"username,omitempty"`
	Role       *string `json:"role,omitempty"`
	IsActive   *bool   `json:"isActive,omitempty"`
	RankID     *int    `json:"rankId,omitempty"` // 0 clears rank, >0 assigns lore_naval_ranks.rank_id
	AdminNotes *string `json:"adminNotes,omitempty"`
}

type AdminRotatePasswordRequest struct {
	PlayerID         int             `json:"playerId"`
	Password         string          `json:"password,omitempty"`
	GeneratePassword bool            `json:"generatePassword"`
	SchemaOverride   *PasswordSchema `json:"schemaOverride,omitempty"`
}
