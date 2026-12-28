package db

import (
	"strings"
	"testing"

	"space-pirates-arena-server/internal/models"
)

func TestValidatePresenceStatus(t *testing.T) {
	for _, valid := range []string{"online", "AWAY", " dnd ", "invisible"} {
		got, err := ValidatePresenceStatus(valid)
		if err != nil {
			t.Fatalf("expected %q to pass, got error: %v", valid, err)
		}
		if got != strings.ToLower(strings.TrimSpace(valid)) {
			t.Fatalf("unexpected normalized presence %q", got)
		}
	}
	for _, invalid := range []string{"", "offline", "in_match", "busy"} {
		if _, err := ValidatePresenceStatus(invalid); err == nil {
			t.Fatalf("expected %q to be rejected", invalid)
		}
	}
}

func TestValidateDMPrivacy(t *testing.T) {
	if v, err := ValidateDMPrivacy("EVERYONE"); err != nil || v != models.DMPrivacyEveryone {
		t.Fatalf("expected everyone, got (%q, %v)", v, err)
	}
	if v, err := ValidateDMPrivacy("friends_only"); err != nil || v != models.DMPrivacyFriendsOnly {
		t.Fatalf("expected friends_only, got (%q, %v)", v, err)
	}
	if _, err := ValidateDMPrivacy("nobody"); err == nil {
		t.Fatal("expected invalid dm privacy to be rejected")
	}
}

func TestValidateCustomStatusAndChannelName(t *testing.T) {
	if s, err := ValidateCustomStatus("  Ready for 2v2!  "); err != nil || s != "Ready for 2v2!" {
		t.Fatalf("unexpected custom status (%q, %v)", s, err)
	}
	if _, err := ValidateCustomStatus(strings.Repeat("x", MaxCustomStatusLen+1)); err == nil {
		t.Fatal("expected oversized custom status to fail")
	}

	if _, err := ValidateChannelName("   ", true); err == nil {
		t.Fatal("expected empty required channel name to fail")
	}
	if s, err := ValidateChannelName("   ", false); err != nil || s != "" {
		t.Fatalf("expected optional empty name to pass, got (%q, %v)", s, err)
	}
	if _, err := ValidateChannelName(strings.Repeat("a", MaxChannelNameLen+1), true); err == nil {
		t.Fatal("expected oversized channel name to fail")
	}
}

func TestValidateChannelMessageBody(t *testing.T) {
	body, mt, err := ValidateChannelMessageBody("  Meet at Sector 4  ", "")
	if err != nil || body != "Meet at Sector 4" || mt != models.ChannelMsgTypeText {
		t.Fatalf("unexpected result: (%q, %q, %v)", body, mt, err)
	}
	if _, _, err := ValidateChannelMessageBody("   ", "text"); err == nil {
		t.Fatal("expected empty body to fail")
	}
	if _, _, err := ValidateChannelMessageBody(strings.Repeat("z", MaxChannelMessageBodyLen+1), "text"); err == nil {
		t.Fatal("expected oversized body to fail")
	}
	if _, _, err := ValidateChannelMessageBody("hello", "unknown_type"); err == nil {
		t.Fatal("expected unknown msgType to fail")
	}
}

func TestValidateReactionEmoji(t *testing.T) {
	if got, err := ValidateReactionEmoji("🔥"); err != nil || got != "🔥" {
		t.Fatalf("expected fire emoji to pass, got (%q, %v)", got, err)
	}
	if _, err := ValidateReactionEmoji(""); err == nil {
		t.Fatal("expected empty emoji to fail")
	}
	if _, err := ValidateReactionEmoji("a b"); err == nil {
		t.Fatal("expected whitespace in emoji to fail")
	}
	if _, err := ValidateReactionEmoji(strings.Repeat("x", MaxReactionEmojiLen+1)); err == nil {
		t.Fatal("expected oversized emoji to fail")
	}
}

func TestGetPresencePeerIDsAndCreateGroupChannelTxGuards(t *testing.T) {
	origConn := Conn
	Conn = nil
	t.Cleanup(func() { Conn = origConn })

	peers, err := GetPresencePeerIDs(42)
	if err != nil || peers != nil {
		t.Fatalf("expected (nil, nil) when Conn is nil, got (%v, %v)", peers, err)
	}
	peers, err = GetPresencePeerIDs(0)
	if err != nil || peers != nil {
		t.Fatalf("expected (nil, nil) for non-positive playerID, got (%v, %v)", peers, err)
	}

	ch, invitedIDs, err := CreateGroupChannelTx(1, "Strike Group", []int{2, 3})
	if err == nil || ch != nil || invitedIDs != nil {
		t.Fatalf("expected error and nil outputs when Conn is nil, got (%v, %v, %v)", ch, invitedIDs, err)
	}
}
