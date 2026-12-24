package api

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestWSTicketSingleUseAndExpiry(t *testing.T) {
	store := newWSTicketStore()
	now := time.Unix(1766500000, 0)

	ticket, err := store.Mint(42, "capt_vega", now)
	if err != nil || ticket == "" {
		t.Fatalf("failed to mint ticket: %v", err)
	}

	// First consumption succeeds
	pid, usr, ok := store.Consume(ticket, now.Add(5*time.Second))
	if !ok || pid != 42 || usr != "capt_vega" {
		t.Fatalf("expected valid ticket consume, got (%d, %q, %v)", pid, usr, ok)
	}

	// Replay (second consumption) must fail
	if _, _, ok := store.Consume(ticket, now.Add(6*time.Second)); ok {
		t.Fatal("expected single-use WS ticket replay to fail")
	}

	// Expired ticket (>30s) must fail
	expiredTicket, err := store.Mint(99, "admiral_nova", now)
	if err != nil {
		t.Fatalf("failed to mint second ticket: %v", err)
	}
	if _, _, ok := store.Consume(expiredTicket, now.Add(wsTicketTTL+time.Second)); ok {
		t.Fatal("expected expired WS ticket to fail")
	}
}

func TestCommsHubMultiTabAndDeadSocketIsolation(t *testing.T) {
	hub := newCommsHub()

	tab1 := &commsClient{hub: hub, playerID: 7, username: "alice", send: make(chan []byte, 2)}
	tab2 := &commsClient{hub: hub, playerID: 7, username: "alice", send: make(chan []byte, 2)}
	stalledTab := &commsClient{hub: hub, playerID: 7, username: "alice", send: make(chan []byte, 1)}
	stalledTab.send <- []byte(`{"prefilled":true}`) // Full buffer simulates dead/stalled socket

	hub.register(tab1)
	hub.register(tab2)
	hub.register(stalledTab)
	if got := hub.connectionCount(7); got != 3 {
		t.Fatalf("expected 3 registered tabs, got %d", got)
	}

	// Close Tab 1; Tab 2 must remain connected and receive messages (BUG-14)
	hub.unregister(tab1)

	hub.broadcastToPlayer(7, map[string]any{"type": "message.new", "id": 101})

	select {
	case raw := <-tab2.send:
		if !strings.Contains(string(raw), `"id":101`) {
			t.Fatalf("unexpected payload on tab2: %s", string(raw))
		}
	default:
		t.Fatal("expected tab2 to receive broadcast after tab1 closed")
	}

	// Stalled tab should have been pruned automatically without breaking tab2
	if got := hub.connectionCount(7); got != 1 {
		t.Fatalf("expected only healthy tab2 to remain connected, got %d", got)
	}
}

func TestCommsWSRejectsMissingOrInvalidTicket(t *testing.T) {
	reqMissing := httptest.NewRequest(http.MethodGet, "/ws/comms", nil)
	recMissing := httptest.NewRecorder()
	CommsWSHandler(recMissing, reqMissing)
	if recMissing.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 when ticket is missing, got %d", recMissing.Code)
	}

	reqBad := httptest.NewRequest(http.MethodGet, "/ws/comms?ticket=forged_ticket", nil)
	recBad := httptest.NewRecorder()
	CommsWSHandler(recBad, reqBad)
	if recBad.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 when ticket is invalid, got %d", recBad.Code)
	}
}

func TestE2EEProtectedRoutesRejectUnauthenticated(t *testing.T) {
	cases := []struct {
		method  string
		path    string
		handler http.HandlerFunc
	}{
		{http.MethodPut, "/api/e2ee/keys", E2EEKeysHandler},
		{http.MethodGet, "/api/e2ee/keys/me", E2EEKeysSubpathHandler},
		{http.MethodPost, "/api/ws/ticket", MintWSTicketHandler},
		{http.MethodGet, "/api/comms/inbox", CommsInboxHandler},
		{http.MethodGet, "/api/comms/unread", CommsUnreadHandler},
		{http.MethodGet, "/api/comms/users", CommsUsersHandler},
		{http.MethodGet, "/api/comms/conversations/2/messages", CommsConversationsHandler},
		{http.MethodGet, "/api/comms/settings", CommsSettingsHandler},
		{http.MethodGet, "/api/comms/friends", CommsFriendsHandler},
		{http.MethodPost, "/api/comms/friends/request", CommsFriendsSubpathHandler},
		{http.MethodPost, "/api/comms/blocks/2", CommsBlocksSubpathHandler},
		{http.MethodPost, "/api/comms/dm/2", CommsDirectChannelHandler},
		{http.MethodGet, "/api/comms/party", CommsPartyHandler},
		{http.MethodGet, "/api/comms/channels", CommsChannelsHandler},
		{http.MethodGet, "/api/comms/channels/1/messages", CommsChannelsSubpathHandler},
		{http.MethodGet, "/api/comms/invites", CommsInvitesHandler},
		{http.MethodPost, "/api/comms/invites/1/respond", CommsInvitesSubpathHandler},
		{http.MethodPost, "/api/comms/reactions", CommsReactionsHandler},
	}

	for _, tc := range cases {
		req := httptest.NewRequest(tc.method, tc.path, strings.NewReader(`{}`))
		rec := httptest.NewRecorder()
		tc.handler(rec, req)
		if rec.Code != http.StatusUnauthorized {
			t.Errorf("%s %s without token: expected 401, got %d", tc.method, tc.path, rec.Code)
		}
	}
}

func TestCommsHubPresenceAndDeduplicatedFanout(t *testing.T) {
	hub := newCommsHub()

	if got := hub.resolveEffectivePresence(10, "online", ""); got != "offline" {
		t.Fatalf("expected offline when disconnected, got %q", got)
	}

	c1 := &commsClient{hub: hub, playerID: 10, username: "vega", send: make(chan []byte, 4)}
	c2 := &commsClient{hub: hub, playerID: 10, username: "vega", send: make(chan []byte, 4)}
	c3 := &commsClient{hub: hub, playerID: 20, username: "nova", send: make(chan []byte, 4)}
	hub.register(c1)
	hub.register(c2)
	hub.register(c3)

	if got := hub.resolveEffectivePresence(10, "online", ""); got != "online" {
		t.Fatalf("expected online, got %q", got)
	}
	if got := hub.resolveEffectivePresence(10, "online", "in_match"); got != "in_match" {
		t.Fatalf("expected in_match, got %q", got)
	}
	if got := hub.resolveEffectivePresence(10, "dnd", "in_match"); got != "dnd" {
		t.Fatalf("expected dnd to take precedence, got %q", got)
	}
	if got := hub.resolveEffectivePresence(10, "invisible", ""); got != "offline" {
		t.Fatalf("expected invisible to resolve as offline, got %q", got)
	}

	// Duplicate player IDs in fanout should only deliver once per socket
	hub.broadcastToPlayers([]int{10, 10, 20, 10}, map[string]any{"type": "channel.message.new", "id": 77})
	if len(c1.send) != 1 || len(c2.send) != 1 || len(c3.send) != 1 {
		t.Fatalf("expected exactly 1 frame per socket, got c1=%d c2=%d c3=%d", len(c1.send), len(c2.send), len(c3.send))
	}

	// Closing 1 of 2 tabs keeps player 10 online
	hub.unregister(c1)
	if !hub.isPlayerConnected(10) {
		t.Fatal("expected player 10 to remain connected while second tab is open")
	}
	// Closing last tab drops player 10 offline
	hub.unregister(c2)
	if hub.resolveEffectivePresence(10, "online", "") != "offline" {
		t.Fatal("expected player 10 to transition offline after last tab closes")
	}
}
