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
	Success  bool   `json:"success"`
	Message  string `json:"message,omitempty"`
	PlayerID int    `json:"playerId,omitempty"`
	Username string `json:"username,omitempty"`
	Role     string `json:"role,omitempty"`
	Token    string `json:"token,omitempty"`
}

type PlayerProfile struct {
	PlayerID      int        `json:"playerId"`
	Username      string     `json:"username"`
	Role          string     `json:"role"`
	IsActive      bool       `json:"isActive"`
	LastLoginAt   *time.Time `json:"lastLoginAt,omitempty"`
	CreatedAt     time.Time  `json:"createdAt"`
	Online        bool       `json:"online,omitempty"`
	CurrentRoomID string     `json:"currentRoomId,omitempty"`
	CurrentPhase  string     `json:"currentPhase,omitempty"`
}

type AdminUpdatePlayerRequest struct {
	PlayerID int     `json:"playerId"`
	Role     *string `json:"role,omitempty"`
	IsActive *bool   `json:"isActive,omitempty"`
}
