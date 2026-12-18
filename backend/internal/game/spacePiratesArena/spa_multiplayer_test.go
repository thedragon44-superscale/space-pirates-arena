package spacePiratesArena

import (
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"space-pirates-arena-server/internal/auth"
	"space-pirates-arena-server/internal/db"
	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"

	flatbuffers "github.com/google/flatbuffers/go"
	"github.com/gorilla/websocket"
)

func installTestSPACache(t *testing.T) {
	t.Helper()
	cfg := testConfig()
	db.SPACache.Mu.Lock()
	prevLoaded := db.SPACache.Loaded
	prevRuleset := db.SPACache.Ruleset
	prevUnits := db.SPACache.Units
	prevResources := db.SPACache.Resources
	prevPresets := db.SPACache.AIPresets
	prevModes := db.SPACache.GameModes

	db.SPACache.Loaded = true
	db.SPACache.Ruleset = cfg.Ruleset
	db.SPACache.Units = cfg.Units
	db.SPACache.Resources = cfg.Resources
	db.SPACache.AIPresets = cfg.AIPresets
	db.SPACache.GameModes = cfg.GameModes
	db.SPACache.Mu.Unlock()

	t.Cleanup(func() {
		db.SPACache.Mu.Lock()
		db.SPACache.Loaded = prevLoaded
		db.SPACache.Ruleset = prevRuleset
		db.SPACache.Units = prevUnits
		db.SPACache.Resources = prevResources
		db.SPACache.AIPresets = prevPresets
		db.SPACache.GameModes = prevModes
		db.SPACache.Mu.Unlock()
	})
}

func encodeTestAction(build func(b *flatbuffers.Builder)) []byte {
	b := flatbuffers.NewBuilder(128)
	SpacePiratesArena.SPAClientActionStart(b)
	build(b)
	root := SpacePiratesArena.SPAClientActionEnd(b)
	b.Finish(root)
	out := make([]byte, len(b.FinishedBytes()))
	copy(out, b.FinishedBytes())
	return out
}

func waitForCondition(t *testing.T, timeout time.Duration, desc string, fn func() bool) {
	t.Helper()
	deadline := time.Now().Add(timeout)
	for time.Now().Before(deadline) {
		if fn() {
			return
		}
		time.Sleep(15 * time.Millisecond)
	}
	t.Fatalf("timed out waiting for %s", desc)
}

func dialArenaWS(wsURL string) (*websocket.Conn, *http.Response, error) {
	return websocket.DefaultDialer.Dial(wsURL, nil)
}

func readUntilState(t *testing.T, conn *websocket.Conn, timeout time.Duration, desc string, pred func(st *SpacePiratesArena.SPAServerState) bool) *SpacePiratesArena.SPAServerState {
	t.Helper()
	deadline := time.Now().Add(timeout)
	for time.Now().Before(deadline) {
		_ = conn.SetReadDeadline(deadline)
		mt, payload, err := conn.ReadMessage()
		if err != nil {
			t.Fatalf("read error while waiting for %s: %v", desc, err)
		}
		if mt != websocket.BinaryMessage {
			continue
		}
		st := SpacePiratesArena.GetRootAsSPAServerState(payload, 0)
		if pred(st) {
			return st
		}
	}
	t.Fatalf("timed out reading WS state for %s", desc)
	return nil
}

func drainForCloseCode(t *testing.T, conn *websocket.Conn, timeout time.Duration, wantCode int) {
	t.Helper()
	deadline := time.Now().Add(timeout)
	for time.Now().Before(deadline) {
		_ = conn.SetReadDeadline(deadline)
		_, _, err := conn.ReadMessage()
		if err == nil {
			continue
		}
		var ce *websocket.CloseError
		if errors.As(err, &ce) && ce.Code == wantCode {
			return
		}
		t.Fatalf("expected WS close code %d, got err=%v", wantCode, err)
	}
	t.Fatalf("timed out waiting for WS close code %d", wantCode)
}

func TestPvPMultiplayerEndToEndAndHostDisconnectClosesRoom(t *testing.T) {
	installTestSPACache(t)

	srv := httptest.NewServer(http.HandlerFunc(HandleArenaWS))
	defer srv.Close()
	wsBase := "ws" + strings.TrimPrefix(srv.URL, "http")

	hostTok, err := auth.SignToken(201, "CaptainA", "player")
	if err != nil {
		t.Fatalf("sign host token: %v", err)
	}
	guestTok, err := auth.SignToken(202, "CaptainB", "player")
	if err != nil {
		t.Fatalf("sign guest token: %v", err)
	}
	thirdTok, err := auth.SignToken(203, "CaptainC", "player")
	if err != nil {
		t.Fatalf("sign third token: %v", err)
	}

	roomID := "pvp-e2e-multi"
	t.Cleanup(func() {
		if r := GetRoom(roomID); r != nil {
			r.closeRoom("test_cleanup", WSCloseCodeRoomClosed)
		}
	})

	// 1. Unauthenticated WS rejected with 401
	if c, resp, err := dialArenaWS(fmt.Sprintf("%s?roomId=%s&mode=pvp", wsBase, roomID)); err == nil {
		_ = c.Close()
		t.Fatal("expected unauthenticated WS dial to fail")
	} else if resp == nil || resp.StatusCode != http.StatusUnauthorized {
		t.Fatalf("expected 401 for missing token, got resp=%v err=%v", resp, err)
	}

	// 2. Non-existent room rejected with 404 (no implicit creation)
	if c, resp, err := dialArenaWS(fmt.Sprintf("%s?roomId=%s&mode=pvp&token=%s", wsBase, roomID, guestTok)); err == nil {
		_ = c.Close()
		t.Fatal("expected WS dial to unknown room to fail")
	} else if resp == nil || resp.StatusCode != http.StatusNotFound {
		t.Fatalf("expected 404 for unknown room, got resp=%v err=%v", resp, err)
	}
	if GetRoom(roomID) != nil {
		t.Fatal("expected HandleArenaWS not to implicitly create a room")
	}

	// 3. Create PvP room owned by CaptainA (201) — must NOT be listed before host connects
	room := CreateRoomForHost(roomID, "pvp", 201, "CaptainA")
	for _, rm := range ListOpenPvPRooms() {
		if rm.RoomID == roomID {
			t.Fatal("expected unjoined PvP room not to appear in ListOpenPvPRooms")
		}
	}

	// Guest cannot enter before host connects
	if c, resp, err := dialArenaWS(fmt.Sprintf("%s?roomId=%s&mode=pvp&token=%s", wsBase, roomID, guestTok)); err == nil {
		_ = c.Close()
		t.Fatal("expected guest dial before host connect to fail")
	} else if resp == nil || resp.StatusCode != http.StatusForbidden {
		t.Fatalf("expected 403 before host connects, got resp=%v err=%v", resp, err)
	}

	// 4. Host connects -> room appears in browser with host username
	hostWS, _, err := dialArenaWS(fmt.Sprintf("%s?roomId=%s&mode=pvp&token=%s", wsBase, roomID, hostTok))
	if err != nil {
		t.Fatalf("host dial failed: %v", err)
	}
	defer hostWS.Close()

	waitForCondition(t, 2*time.Second, "room listed in open PvP rooms", func() bool {
		for _, rm := range ListOpenPvPRooms() {
			if rm.RoomID == roomID && rm.HostUsername == "CaptainA" && rm.OpenSlots > 0 {
				return true
			}
		}
		return false
	})

	// Host joins seat 0
	if err := hostWS.WriteMessage(websocket.BinaryMessage, encodeTestAction(func(b *flatbuffers.Builder) {
		SpacePiratesArena.SPAClientActionAddAction(b, SpacePiratesArena.ClientActionTypeJoinSeat)
		SpacePiratesArena.SPAClientActionAddSeatIndex(b, 0)
		SpacePiratesArena.SPAClientActionAddLoadoutSlot(b, 0)
	})); err != nil {
		t.Fatalf("host join seat write: %v", err)
	}

	// 5. Guest connects and joins seat 1
	guestWS, _, err := dialArenaWS(fmt.Sprintf("%s?roomId=%s&mode=pvp&token=%s", wsBase, roomID, guestTok))
	if err != nil {
		t.Fatalf("guest dial failed: %v", err)
	}
	defer guestWS.Close()

	if err := guestWS.WriteMessage(websocket.BinaryMessage, encodeTestAction(func(b *flatbuffers.Builder) {
		SpacePiratesArena.SPAClientActionAddAction(b, SpacePiratesArena.ClientActionTypeJoinSeat)
		SpacePiratesArena.SPAClientActionAddSeatIndex(b, 1)
		SpacePiratesArena.SPAClientActionAddLoadoutSlot(b, 0)
	})); err != nil {
		t.Fatalf("guest join seat write: %v", err)
	}

	readUntilState(t, guestWS, 2*time.Second, "both seats occupied", func(st *SpacePiratesArena.SPAServerState) bool {
		if st.SnapshotKind() != SpacePiratesArena.SnapshotKindFull || st.SeatsLength() < 2 {
			return false
		}
		var s0, s1 SpacePiratesArena.SPASeatState
		st.Seats(&s0, 0)
		st.Seats(&s1, 1)
		return s0.Occupied() && s0.PlayerId() == 201 && s1.Occupied() && s1.PlayerId() == 202 && st.HostPlayerId() == 201 && st.RoomOpen()
	})

	// 6. Same guest account cannot take a second seat from another socket
	dupGuestWS, _, err := dialArenaWS(fmt.Sprintf("%s?roomId=%s&mode=pvp&token=%s", wsBase, roomID, guestTok))
	if err != nil {
		t.Fatalf("dup guest dial failed: %v", err)
	}
	defer dupGuestWS.Close()
	_ = dupGuestWS.WriteMessage(websocket.BinaryMessage, encodeTestAction(func(b *flatbuffers.Builder) {
		SpacePiratesArena.SPAClientActionAddAction(b, SpacePiratesArena.ClientActionTypeJoinSeat)
		SpacePiratesArena.SPAClientActionAddSeatIndex(b, 2)
		SpacePiratesArena.SPAClientActionAddLoadoutSlot(b, 0)
	}))
	time.Sleep(100 * time.Millisecond)
	room.mu.Lock()
	if room.seats[2].Occupied {
		room.mu.Unlock()
		t.Fatal("duplicate account must not occupy a second seat")
	}
	room.mu.Unlock()
	_ = dupGuestWS.Close()

	// 7. Guest cannot lock the room; host can lock & reopen it
	_ = guestWS.WriteMessage(websocket.BinaryMessage, encodeTestAction(func(b *flatbuffers.Builder) {
		SpacePiratesArena.SPAClientActionAddAction(b, SpacePiratesArena.ClientActionTypeSetRoomOpen)
		SpacePiratesArena.SPAClientActionAddRoomOpen(b, false)
	}))
	time.Sleep(80 * time.Millisecond)
	room.mu.Lock()
	if !room.roomOpen {
		room.mu.Unlock()
		t.Fatal("guest must not be able to lock room")
	}
	room.mu.Unlock()

	_ = hostWS.WriteMessage(websocket.BinaryMessage, encodeTestAction(func(b *flatbuffers.Builder) {
		SpacePiratesArena.SPAClientActionAddAction(b, SpacePiratesArena.ClientActionTypeSetRoomOpen)
		SpacePiratesArena.SPAClientActionAddRoomOpen(b, false)
	}))
	readUntilState(t, guestWS, 2*time.Second, "room locked", func(st *SpacePiratesArena.SPAServerState) bool {
		return st.SnapshotKind() == SpacePiratesArena.SnapshotKindFull && !st.RoomOpen()
	})
	for _, rm := range ListOpenPvPRooms() {
		if rm.RoomID == roomID {
			t.Fatal("locked PvP room must not appear in ListOpenPvPRooms")
		}
	}
	if c, resp, err := dialArenaWS(fmt.Sprintf("%s?roomId=%s&mode=pvp&token=%s", wsBase, roomID, thirdTok)); err == nil {
		_ = c.Close()
		t.Fatal("expected 3rd player dial to locked room to fail")
	} else if resp == nil || resp.StatusCode != http.StatusForbidden {
		t.Fatalf("expected 403 for locked room, got resp=%v err=%v", resp, err)
	}

	_ = hostWS.WriteMessage(websocket.BinaryMessage, encodeTestAction(func(b *flatbuffers.Builder) {
		SpacePiratesArena.SPAClientActionAddAction(b, SpacePiratesArena.ClientActionTypeSetRoomOpen)
		SpacePiratesArena.SPAClientActionAddRoomOpen(b, true)
	}))
	readUntilState(t, guestWS, 2*time.Second, "room reopened", func(st *SpacePiratesArena.SPAServerState) bool {
		return st.SnapshotKind() == SpacePiratesArena.SnapshotKindFull && st.RoomOpen()
	})

	// 8. Host vacating seat in lobby while connected keeps room open and keeps host ownership
	_ = hostWS.WriteMessage(websocket.BinaryMessage, encodeTestAction(func(b *flatbuffers.Builder) {
		SpacePiratesArena.SPAClientActionAddAction(b, SpacePiratesArena.ClientActionTypeLeaveSeat)
	}))
	readUntilState(t, guestWS, 2*time.Second, "host unseated without transfer", func(st *SpacePiratesArena.SPAServerState) bool {
		return st.SnapshotKind() == SpacePiratesArena.SnapshotKindFull && st.HostSeatIndex() == -1 && st.HostPlayerId() == 201
	})
	_ = hostWS.WriteMessage(websocket.BinaryMessage, encodeTestAction(func(b *flatbuffers.Builder) {
		SpacePiratesArena.SPAClientActionAddAction(b, SpacePiratesArena.ClientActionTypeJoinSeat)
		SpacePiratesArena.SPAClientActionAddSeatIndex(b, 0)
		SpacePiratesArena.SPAClientActionAddLoadoutSlot(b, 0)
	}))
	readUntilState(t, hostWS, 2*time.Second, "host reseated", func(st *SpacePiratesArena.SPAServerState) bool {
		return st.SnapshotKind() == SpacePiratesArena.SnapshotKindFull && st.HostSeatIndex() == 0
	})

	// 9. Ready up both accounts, start match, and deploy squads from both sides
	for _, conn := range []*websocket.Conn{hostWS, guestWS} {
		_ = conn.WriteMessage(websocket.BinaryMessage, encodeTestAction(func(b *flatbuffers.Builder) {
			SpacePiratesArena.SPAClientActionAddAction(b, SpacePiratesArena.ClientActionTypeSetReady)
			SpacePiratesArena.SPAClientActionAddReady(b, true)
		}))
	}
	waitForCondition(t, 2*time.Second, "both humans ready", func() bool {
		room.mu.Lock()
		defer room.mu.Unlock()
		return room.seats[0].IsReady && room.seats[1].IsReady
	})

	// Guest cannot start match
	_ = guestWS.WriteMessage(websocket.BinaryMessage, encodeTestAction(func(b *flatbuffers.Builder) {
		SpacePiratesArena.SPAClientActionAddAction(b, SpacePiratesArena.ClientActionTypeStartMatch)
	}))
	time.Sleep(60 * time.Millisecond)
	room.mu.Lock()
	if room.phase != SpacePiratesArena.MatchPhaseLobby {
		room.mu.Unlock()
		t.Fatal("guest must not be able to start match")
	}
	room.mu.Unlock()

	// Host starts match
	_ = hostWS.WriteMessage(websocket.BinaryMessage, encodeTestAction(func(b *flatbuffers.Builder) {
		SpacePiratesArena.SPAClientActionAddAction(b, SpacePiratesArena.ClientActionTypeStartMatch)
	}))
	readUntilState(t, guestWS, 2*time.Second, "match active", func(st *SpacePiratesArena.SPAServerState) bool {
		return st.Phase() == SpacePiratesArena.MatchPhaseActive
	})

	// Both accounts deploy squad 1
	for _, conn := range []*websocket.Conn{hostWS, guestWS} {
		_ = conn.WriteMessage(websocket.BinaryMessage, encodeTestAction(func(b *flatbuffers.Builder) {
			SpacePiratesArena.SPAClientActionAddAction(b, SpacePiratesArena.ClientActionTypeDeploySquad)
			SpacePiratesArena.SPAClientActionAddCompId(b, 1)
		}))
	}
	readUntilState(t, guestWS, 2*time.Second, "both squads visible in synced state", func(st *SpacePiratesArena.SPAServerState) bool {
		s0Ships, s1Ships := 0, 0
		if st.SnapshotKind() == SpacePiratesArena.SnapshotKindFull {
			var u SpacePiratesArena.SPAUnit
			for i := 0; i < st.UnitsLength(); i++ {
				st.Units(&u, i)
				if !u.IsBase() {
					if u.SeatIndex() == 0 {
						s0Ships++
					} else if u.SeatIndex() == 1 {
						s1Ships++
					}
				}
			}
		} else {
			var cu SpacePiratesArena.SPACompactUnit
			for i := 0; i < st.CompactUnitsLength(); i++ {
				st.CompactUnits(&cu, i)
				if cu.Flags()&1 == 0 {
					if cu.SeatIndex() == 0 {
						s0Ships++
					} else if cu.SeatIndex() == 1 {
						s1Ships++
					}
				}
			}
		}
		return s0Ships >= 3 && s1Ships >= 3
	})

	// 10. Host disconnects mid-match -> room closes immediately & guest receives close code 4001
	_ = hostWS.Close()
	drainForCloseCode(t, guestWS, 2*time.Second, WSCloseCodeRoomClosed)

	waitForCondition(t, 2*time.Second, "room removed from registry", func() bool {
		return GetRoom(roomID) == nil
	})

	// 11. Reconnect attempt gets 404 (no zombie resurrection)
	if c, resp, err := dialArenaWS(fmt.Sprintf("%s?roomId=%s&mode=pvp&token=%s", wsBase, roomID, guestTok)); err == nil {
		_ = c.Close()
		t.Fatal("expected reconnect to closed room to fail")
	} else if resp == nil || resp.StatusCode != http.StatusNotFound {
		t.Fatalf("expected 404 on reconnect to closed room, got resp=%v err=%v", resp, err)
	}
}

func TestPvPExplicitCloseRoomAndRestHelper(t *testing.T) {
	installTestSPACache(t)

	srv := httptest.NewServer(http.HandlerFunc(HandleArenaWS))
	defer srv.Close()
	wsBase := "ws" + strings.TrimPrefix(srv.URL, "http")

	hostTok, _ := auth.SignToken(301, "HostOne", "player")
	guestTok, _ := auth.SignToken(302, "GuestTwo", "player")

	// WS CloseRoom action
	roomID := "pvp-close-ws"
	CreateRoomForHost(roomID, "pvp", 301, "HostOne")
	t.Cleanup(func() {
		if r := GetRoom(roomID); r != nil {
			r.closeRoom("test_cleanup", WSCloseCodeRoomClosed)
		}
	})

	hostWS, _, err := dialArenaWS(fmt.Sprintf("%s?roomId=%s&mode=pvp&token=%s", wsBase, roomID, hostTok))
	if err != nil {
		t.Fatalf("host dial: %v", err)
	}
	defer hostWS.Close()
	guestWS, _, err := dialArenaWS(fmt.Sprintf("%s?roomId=%s&mode=pvp&token=%s", wsBase, roomID, guestTok))
	if err != nil {
		t.Fatalf("guest dial: %v", err)
	}
	defer guestWS.Close()

	// Guest cannot close via REST helper or WS
	if CloseRoomByHost(roomID, 302) {
		t.Fatal("guest must not be able to close room via CloseRoomByHost")
	}
	_ = guestWS.WriteMessage(websocket.BinaryMessage, encodeTestAction(func(b *flatbuffers.Builder) {
		SpacePiratesArena.SPAClientActionAddAction(b, SpacePiratesArena.ClientActionTypeCloseRoom)
	}))
	time.Sleep(80 * time.Millisecond)
	if GetRoom(roomID) == nil {
		t.Fatal("guest WS CloseRoom must not close room")
	}

	// Host closes via WS
	_ = hostWS.WriteMessage(websocket.BinaryMessage, encodeTestAction(func(b *flatbuffers.Builder) {
		SpacePiratesArena.SPAClientActionAddAction(b, SpacePiratesArena.ClientActionTypeCloseRoom)
	}))
	drainForCloseCode(t, guestWS, 2*time.Second, WSCloseCodeRoomClosed)
	waitForCondition(t, 2*time.Second, "room removed after CloseRoom", func() bool {
		return GetRoom(roomID) == nil
	})

	// Host closes via REST helper
	roomID2 := "pvp-close-rest"
	CreateRoomForHost(roomID2, "pvp", 301, "HostOne")
	if !CloseRoomByHost(roomID2, 301) {
		t.Fatal("expected CloseRoomByHost to return true for host")
	}
	if GetRoom(roomID2) != nil {
		t.Fatal("expected room removed after CloseRoomByHost")
	}
}

func TestPvPNeverJoinedHostGraceReaper(t *testing.T) {
	roomID := "pvp-grace-reap"
	r := NewArenaRoom(roomID, "pvp", testConfig())
	r.hostPlayerID = 401
	roomsMu.Lock()
	activeRooms[roomID] = r
	roomsMu.Unlock()
	t.Cleanup(func() {
		roomsMu.Lock()
		delete(activeRooms, roomID)
		roomsMu.Unlock()
	})

	r.mu.Lock()
	r.emptyTicks = pvpHostJoinGraceTicks - 2
	r.mu.Unlock()
	r.stepTick()
	if r.stopped {
		t.Fatal("expected PvP room not to reap before pvpHostJoinGraceTicks")
	}
	r.stepTick()
	if !r.stopped || GetRoom(roomID) != nil {
		t.Fatal("expected never-joined PvP room to reap after pvpHostJoinGraceTicks")
	}
}

func TestIsPlayerInRoomWithMap(t *testing.T) {
	roomID := "pvp-private-map-check"
	r := NewArenaRoom(roomID, "pvp", testConfig())
	r.hostPlayerID = 501
	r.mapID = 42
	host := &arenaClient{authPlayerID: 501, authUsername: "MapMaker"}
	guest := &arenaClient{authPlayerID: 502, authUsername: "Guest"}
	r.clients[host] = true
	r.clients[guest] = true

	roomsMu.Lock()
	activeRooms[roomID] = r
	roomsMu.Unlock()
	t.Cleanup(func() {
		r.closeRoom("test_cleanup", WSCloseCodeRoomClosed)
	})

	if !IsPlayerInRoomWithMap(501, roomID, 42) {
		t.Fatal("expected connected host to have access to active room map")
	}
	if !IsPlayerInRoomWithMap(502, roomID, 42) {
		t.Fatal("expected connected guest to have access to active room map")
	}
	if IsPlayerInRoomWithMap(999, roomID, 42) {
		t.Fatal("outsider not connected to room must not have access")
	}
	if IsPlayerInRoomWithMap(502, roomID, 43) {
		t.Fatal("wrong mapID must not be granted access")
	}
	if IsPlayerInRoomWithMap(502, "other-room", 42) {
		t.Fatal("wrong roomID must not be granted access")
	}
	if IsPlayerInRoomWithMap(0, roomID, 42) {
		t.Fatal("unauthenticated playerID 0 must not be granted access")
	}

	r.closeRoom("done", WSCloseCodeRoomClosed)
	if IsPlayerInRoomWithMap(502, roomID, 42) {
		t.Fatal("closed room must not grant map access")
	}
}

func TestPvEHostTransientDisconnectSurvivesGraceAndRebinds(t *testing.T) {
	installTestSPACache(t)

	srv := httptest.NewServer(http.HandlerFunc(HandleArenaWS))
	defer srv.Close()
	wsBase := "ws" + strings.TrimPrefix(srv.URL, "http")

	hostTok, err := auth.SignToken(601, "SoloCaptain", "player")
	if err != nil {
		t.Fatalf("sign host token: %v", err)
	}

	roomID := "pve-reconnect-grace"
	room := CreateRoomForHost(roomID, "pve", 601, "SoloCaptain")
	t.Cleanup(func() {
		if r := GetRoom(roomID); r != nil {
			r.closeRoom("test_cleanup", WSCloseCodeRoomClosed)
		}
	})

	ws1, _, err := dialArenaWS(fmt.Sprintf("%s?roomId=%s&mode=pve&token=%s", wsBase, roomID, hostTok))
	if err != nil {
		t.Fatalf("initial PvE host dial: %v", err)
	}

	// Join seat 0 and confirm seated.
	_ = ws1.WriteMessage(websocket.BinaryMessage, encodeTestAction(func(b *flatbuffers.Builder) {
		SpacePiratesArena.SPAClientActionAddAction(b, SpacePiratesArena.ClientActionTypeJoinSeat)
		SpacePiratesArena.SPAClientActionAddSeatIndex(b, 0)
		SpacePiratesArena.SPAClientActionAddLoadoutSlot(b, 1)
	}))
	waitForCondition(t, 2*time.Second, "host seated in seat 0", func() bool {
		room.mu.Lock()
		defer room.mu.Unlock()
		return room.seats[0].Occupied && room.seats[0].PlayerID == 601
	})

	// Simulate transient tunnel drop: close ws1 without explicit CloseRoom.
	_ = ws1.Close()
	waitForCondition(t, 2*time.Second, "ws1 unregistered while room retained in grace", func() bool {
		room.mu.Lock()
		defer room.mu.Unlock()
		return len(room.clients) == 0 && !room.stopped && room.seats[0].Occupied && room.seats[0].PlayerID == 601
	})
	if GetRoom(roomID) == nil {
		t.Fatal("expected PvE room to survive transient host disconnect during grace window")
	}

	// Host reconnects within grace window -> seat connection rebound cleanly.
	ws2, _, err := dialArenaWS(fmt.Sprintf("%s?roomId=%s&mode=pve&token=%s", wsBase, roomID, hostTok))
	if err != nil {
		t.Fatalf("PvE host reconnect dial: %v", err)
	}
	defer ws2.Close()

	waitForCondition(t, 2*time.Second, "reconnected host rebound to seat 0", func() bool {
		room.mu.Lock()
		defer room.mu.Unlock()
		return room.hostClient != nil && room.seatConn[0] == room.hostClient && room.seats[0].PlayerID == 601
	})

	// Disconnect again and verify reapIfStillEmpty reclaims room once grace window elapses.
	_ = ws2.Close()
	waitForCondition(t, 2*time.Second, "ws2 unregistered", func() bool {
		room.mu.Lock()
		defer room.mu.Unlock()
		return len(room.clients) == 0
	})
	room.mu.Lock()
	room.emptyTicks = pveHostReconnectGraceTicks
	room.mu.Unlock()
	room.reapIfStillEmpty()
	if GetRoom(roomID) != nil {
		t.Fatal("expected PvE room to be reaped after grace window expires")
	}
}
