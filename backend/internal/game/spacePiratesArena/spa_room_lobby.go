package spacePiratesArena

import (
	"fmt"
	"log"
	"sort"
	"strings"

	"space-pirates-arena-server/internal/db"
	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

func (r *ArenaRoom) resetSeatsLocked() {
	for i := 0; i < MaxSeats; i++ {
		r.seats[i] = Seat{SeatIndex: int8(i), Kind: SpacePiratesArena.SeatKindHuman}
	}
}

// resolvePlayerLoadoutForConfig loads a saved Arena Garage slot (1..5) and overlays the player's
// 40-slot spa_player_fleet_pilots roster (strictly outside the 60Hz tick loop).
// Unsaved slots return an empty loadout (no default fleet fallback).
// fetchFailed is true only when a PostgreSQL lookup returned an actual error (not when a slot is simply unsaved).
func (r *ArenaRoom) resolvePlayerLoadoutForConfig(playerID int, slot uint8, cfg models.SPAConfigSnapshot) (models.SPAPlayerLoadout, bool, bool) {
	_ = cfg
	loadout := models.SPAPlayerLoadout{SlotIndex: int(slot)}
	hasSaved := false
	fetchFailed := false
	if slot >= 1 && slot <= 5 {
		if l, err := db.GetPlayerSPALoadoutSlot(playerID, int(slot)); err == nil && l != nil && len(l.Squads) > 0 {
			loadout = *l
			hasSaved = true
		} else if err != nil {
			fetchFailed = true
			log.Printf("⚠️ Arena[%s] loadout fetch failed for player %d slot %d: %v", r.roomID, playerID, slot, err)
		}
	}
	// If the chosen Barracks loadout slot already carries per-loadout PilotIDs or FlagshipPilotID, respect them directly;
	// otherwise fall back to the player's legacy spa_player_fleet_pilots table (only for a saved slot, outside 60Hz tick).
	hasEmbeddedPilots := loadout.FlagshipPilotID > 0
	for _, sq := range loadout.Squads {
		for _, pid := range sq.PilotIDs {
			if pid > 0 {
				hasEmbeddedPilots = true
				break
			}
		}
		if hasEmbeddedPilots {
			break
		}
	}
	if hasSaved && !hasEmbeddedPilots && playerID > 0 && db.Conn != nil {
		if fleetSlots, err := db.GetPlayerFleetPilots(playerID); err == nil && len(fleetSlots) > 0 {
			overlayPlayerFleetPilots(&loadout, fleetSlots)
		}
	}
	return loadout, hasSaved, fetchFailed
}

// resolvePlayerLoadoutWithSaved loads a saved Arena Garage slot (1..5) without any default fleet fallback.
func (r *ArenaRoom) resolvePlayerLoadoutWithSaved(playerID int, slot uint8) (models.SPAPlayerLoadout, bool) {
	loadout, hasSaved, _ := r.resolvePlayerLoadoutForConfig(playerID, slot, r.config)
	return loadout, hasSaved
}

// overlayPlayerFleetPilots projects spa_player_fleet_pilots (Flagship sentinel 0,0,0 + 2 battalions x 4 squads x 5 ships)
// onto Loadout.FlagshipPilotID and Loadout.Squads (IDs 1..8) so spawn/deploy hydrates each ship's PilotBrainRuntime.
func overlayPlayerFleetPilots(loadout *models.SPAPlayerLoadout, slots []models.PlayerFleetPilotSlot) {
	bySquad := make(map[int][]models.PlayerFleetPilotSlot, 8)
	for _, s := range slots {
		if s.IsFlagshipSlot() {
			if s.PilotID > 0 {
				loadout.FlagshipPilotID = s.PilotID
			}
			continue
		}
		sqID := int(s.BattalionIndex-1)*4 + int(s.SquadSlot)
		if sqID < 1 || sqID > 8 {
			continue
		}
		bySquad[sqID] = append(bySquad[sqID], s)
	}
	if len(bySquad) == 0 {
		return
	}

	existingByID := make(map[int]*models.SPASquadComp, len(loadout.Squads))
	for i := range loadout.Squads {
		existingByID[loadout.Squads[i].ID] = &loadout.Squads[i]
	}

	for sqID := 1; sqID <= 8; sqID++ {
		sqSlots, ok := bySquad[sqID]
		if !ok || len(sqSlots) == 0 {
			continue
		}
		var units [5]string
		var pilots [5]int
		maxIdx := -1
		for _, s := range sqSlots {
			if s.ShipIndex >= 0 && s.ShipIndex < 5 {
				units[s.ShipIndex] = s.UnitClass
				pilots[s.ShipIndex] = s.PilotID
				if int(s.ShipIndex) > maxIdx {
					maxIdx = int(s.ShipIndex)
				}
			}
		}
		compactUnits := make([]string, 0, maxIdx+1)
		compactPilots := make([]int, 0, maxIdx+1)
		for i := 0; i <= maxIdx; i++ {
			if units[i] != "" {
				compactUnits = append(compactUnits, units[i])
				compactPilots = append(compactPilots, pilots[i])
			}
		}
		if len(compactUnits) == 0 {
			continue
		}
		if sq, exists := existingByID[sqID]; exists {
			sq.Units = compactUnits
			sq.PilotIDs = compactPilots
		} else {
			loadout.Squads = append(loadout.Squads, models.SPASquadComp{
				ID:       sqID,
				Name:     fmt.Sprintf("Squad %d", sqID),
				Units:    compactUnits,
				PilotIDs: compactPilots,
			})
		}
	}
}

// resolvePlayerLoadout loads a saved Arena Garage slot (1..5) without any default fleet fallback.
func (r *ArenaRoom) resolvePlayerLoadout(playerID int, slot uint8) models.SPAPlayerLoadout {
	l, _ := r.resolvePlayerLoadoutWithSaved(playerID, slot)
	return l
}

func loadoutHasConfiguredFleet(l models.SPAPlayerLoadout) bool {
	for _, sq := range l.Squads {
		if len(sq.Units) > 0 {
			return true
		}
	}
	return false
}

func (r *ArenaRoom) seatHasConfiguredFleetLocked(seatIdx int8) bool {
	if seatIdx < 0 || seatIdx >= MaxSeats {
		return false
	}
	s := &r.seats[seatIdx]
	rules := r.effectiveRulesLocked(r.activeGameModeLocked())
	if rules.PlayerLoadoutMode == "mode_preconfigured" {
		return true
	}
	if s.Kind == SpacePiratesArena.SeatKindHuman && rules.PlayerLoadoutMode == "lobby_duel_picker" {
		return len(s.DuelSlots) > 0
	}
	if s.Kind == SpacePiratesArena.SeatKindAI && len(rules.PveEnemySlots) > 0 {
		return true
	}
	return loadoutHasConfiguredFleet(s.Loadout)
}

func (r *ArenaRoom) seatHasManualUnitLocked(seatIdx int8) bool {
	if seatIdx < 0 || seatIdx >= MaxSeats {
		return false
	}
	for _, u := range r.units {
		if u != nil && !u.IsDestroyed && u.SeatIndex == seatIdx && u.ManualControl {
			return true
		}
	}
	return false
}

func (r *ArenaRoom) allOccupiedSeatsHaveFleetLocked() bool {
	seatMask := r.effectiveSeatMaskLocked()
	for i := int8(0); i < MaxSeats; i++ {
		if r.seats[i].Occupied && seatMask[i] && !r.seatHasConfiguredFleetLocked(i) {
			return false
		}
	}
	return true
}

// effectiveSeatMaskLocked returns which seats (0..MaxSeats-1) are playable for the active map + game mode.
// Strict rule: whenever the active mode spawns bases (or requires map anchors), ONLY seats with placed
// bases on the map are available (a map never spawns more bases than it has placed on it).
// For base-free modes with seatAvailabilityMode == "mode_seat_cap", up to mode.MaxSeats seats open
// regardless of placed bases so 1v1, 1v2, 2v2, 1v3, and 4P FFA work on any map.
func (r *ArenaRoom) effectiveSeatMaskLocked() [MaxSeats]bool {
	mode := r.activeGameModeLocked()
	maxSeats := mode.MaxSeats
	if maxSeats < 1 || maxSeats > MaxSeats {
		maxSeats = MaxSeats
	}
	var mask [MaxSeats]bool
	if mode.Rules.SpawnBase || mode.RequiresBaseAnchors || mode.Rules.SeatAvailabilityMode == "map_anchors" {
		if mode.Rules.SpawnBase {
			mask = r.world.PlacedBaseMask()
		} else {
			mask = r.world.AvailableSeatMask()
		}
	} else {
		for i := 0; i < maxSeats && i < MaxSeats; i++ {
			mask[i] = true
		}
		return mask
	}
	// Clamp enabled anchors to mode.MaxSeats
	enabled := 0
	for i := 0; i < MaxSeats; i++ {
		if mask[i] {
			enabled++
			if enabled > maxSeats {
				mask[i] = false
			}
		}
	}
	return mask
}

// distinctOccupiedSideCountLocked returns how many distinct opposing sides (teams or solo FFA seats)
// are currently occupied in available seats.
func (r *ArenaRoom) distinctOccupiedSideCountLocked() int {
	seatMask := r.effectiveSeatMaskLocked()
	sides := make(map[int]bool, MaxSeats)
	for i := int8(0); i < MaxSeats; i++ {
		if r.seats[i].Occupied && seatMask[i] {
			sides[SeatSideKey(&r.seats, i)] = true
		}
	}
	return len(sides)
}

// hasValidTeamsForStartLocked verifies occupied seats form at least 2 opposing sides (when minPlayers >= 2)
// and conform to the active mode's teamFormat.
func (r *ArenaRoom) hasValidTeamsForStartLocked() bool {
	minPlayers := r.effectiveMinPlayersLocked()
	if minPlayers <= 1 {
		return true
	}
	if r.distinctOccupiedSideCountLocked() < 2 {
		return false
	}
	mode := r.activeGameModeLocked()
	if mode.Rules.TeamFormat == "teams_only" {
		seatMask := r.effectiveSeatMaskLocked()
		for i := int8(0); i < MaxSeats; i++ {
			if r.seats[i].Occupied && seatMask[i] && r.seats[i].TeamID == 0 {
				return false
			}
		}
	}
	return true
}

func (r *ArenaRoom) normalizeSeatTeamsForModeLocked() {
	mode := r.activeGameModeLocked()
	if !mode.Rules.AllowTeams || mode.Rules.TeamFormat == "ffa_only" {
		for i := 0; i < MaxSeats; i++ {
			r.seats[i].TeamID = 0
		}
	}
}

func (r *ArenaRoom) handleSetSeatTeamLocked(seatIdx int8, teamID uint8) bool {
	if r.phase != SpacePiratesArena.MatchPhaseLobby || seatIdx < 0 || int(seatIdx) >= MaxSeats {
		return false
	}
	if !r.effectiveSeatMaskLocked()[seatIdx] {
		return false
	}
	mode := r.activeGameModeLocked()
	if !mode.Rules.AllowTeams || mode.Rules.TeamFormat == "ffa_only" {
		teamID = 0
	}
	if teamID > 4 {
		teamID = 0
	}
	if r.seats[seatIdx].TeamID == teamID {
		return false
	}
	r.seats[seatIdx].TeamID = teamID
	return true
}

func (r *ArenaRoom) resetLobbyReadyLocked() {
	for i := 0; i < MaxSeats; i++ {
		if r.seats[i].Kind == SpacePiratesArena.SeatKindHuman {
			r.seats[i].IsReady = false
		}
	}
	r.readyTimerEndTick = 0
	r.lastReadyCountdownSec = 0
}

func (r *ArenaRoom) countHumansLocked() int {
	n := 0
	for i := 0; i < MaxSeats; i++ {
		if r.seats[i].Occupied && r.seats[i].Kind == SpacePiratesArena.SeatKindHuman {
			n++
		}
	}
	return n
}

func (r *ArenaRoom) allHumansReadyLocked() bool {
	for i := 0; i < MaxSeats; i++ {
		if r.seats[i].Occupied && r.seats[i].Kind == SpacePiratesArena.SeatKindHuman && !r.seats[i].IsReady {
			return false
		}
	}
	return true
}

func (r *ArenaRoom) readyCountdownSecLocked() uint16 {
	if r.phase != SpacePiratesArena.MatchPhaseLobby || r.readyTimerEndTick == 0 || r.tick >= r.readyTimerEndTick {
		return 0
	}
	remTicks := r.readyTimerEndTick - r.tick
	sec := (remTicks + TickRateHz - 1) / TickRateHz
	if sec > 65535 {
		return 65535
	}
	return uint16(sec)
}

func (r *ArenaRoom) findGameModeLocked(modeKey string) (models.SPAGameMode, bool) {
	key := strings.TrimSpace(modeKey)
	if key == "" {
		return models.SPAGameMode{}, false
	}
	for _, m := range r.config.GameModes {
		if m.ModeKey == key {
			return m, true
		}
	}
	// Never resurrect disabled built-in modes when DB-backed GameModes are present.
	if len(r.config.GameModes) > 0 {
		return models.SPAGameMode{}, false
	}
	for _, m := range models.DefaultSPAGameModes() {
		if m.ModeKey == key {
			return m, true
		}
	}
	return models.SPAGameMode{}, false
}

// activeGameModeLocked resolves the room's active data-driven game mode.
// When DB-backed enabled GameModes are loaded, disabled built-in modes are never resurrected;
// the room strictly resolves from r.config.GameModes (falling back to the first enabled mode).
func (r *ArenaRoom) activeGameModeLocked() models.SPAGameMode {
	if len(r.config.GameModes) > 0 {
		if r.gameModeKey != "" {
			if m, ok := r.findGameModeLocked(r.gameModeKey); ok {
				return m
			}
		}
		wantKey := "base_defense"
		if r.skirmishMode == SpacePiratesArena.SkirmishModeFlagshipBattle {
			wantKey = "flagship_battle"
		}
		if m, ok := r.findGameModeLocked(wantKey); ok {
			return m
		}
		return r.config.GameModes[0]
	}
	// Minimal unit-test fallback when cfg.GameModes is unpopulated
	if r.gameModeKey != "" && r.gameModeKey != "base_defense" && r.gameModeKey != "flagship_battle" {
		if m, ok := r.findGameModeLocked(r.gameModeKey); ok {
			return m
		}
	}
	wantKey := "base_defense"
	if r.skirmishMode == SpacePiratesArena.SkirmishModeFlagshipBattle {
		wantKey = "flagship_battle"
	}
	if m, ok := r.findGameModeLocked(wantKey); ok {
		return m
	}
	return models.DefaultSPAGameModes()[0]
}

func (r *ArenaRoom) isConfiguredGameModeLocked(modeKey string) bool {
	for _, m := range r.config.GameModes {
		if m.ModeKey == modeKey {
			return true
		}
	}
	return false
}

// effectiveWinConditionsLocked returns the active mode's win conditions when backed by
// configured GameModes (DB/custom), falling back to Ruleset flags in minimal unit tests.
func (r *ArenaRoom) effectiveWinConditionsLocked(mode models.SPAGameMode) models.SPAGameModeWinConditions {
	if r.isConfiguredGameModeLocked(mode.ModeKey) {
		return mode.WinConditions
	}
	rs := r.config.Ruleset
	return models.SPAGameModeWinConditions{
		EnableBaseDestructionVictory:     rs.EnableBaseDestructionVictory,
		EnableFlagshipEliminationVictory: mode.WinConditions.EnableFlagshipEliminationVictory,
		EnableCapitalVictory:             rs.EnableCapitalVictory,
		EnableBankruptcyElimination:      rs.EnableBankruptcyElimination,
	}
}

// effectiveRulesLocked returns the active mode's explicit rules when backed by configured
// GameModes (with minimal safety guards for omitted fields), falling back to legacy Ruleset
// fields in minimal unit tests where cfg.GameModes is empty.
func (r *ArenaRoom) effectiveRulesLocked(mode models.SPAGameMode) models.SPAGameModeRules {
	rs := r.config.Ruleset
	tuning := models.NormalizeSPATuningConfig(rs.Tuning)
	out := mode.Rules
	if r.isConfiguredGameModeLocked(mode.ModeKey) {
		if out.StartingResource <= 0 {
			out.StartingResource = rs.StartingResource
		}
		if out.MaxResourceMeter <= 0 {
			out.MaxResourceMeter = rs.MaxResourceMeter
		}
		if out.MaxActiveUnitsPerSeat <= 0 {
			out.MaxActiveUnitsPerSeat = rs.MaxActiveUnitsPerSeat
		}
		if out.TiebreakerMode == "" {
			out.TiebreakerMode = rs.TiebreakerMode
		}
		if out.CargoBoxColorHex == "" {
			out.CargoBoxColorHex = tuning.CargoBoxColorHex
		}
		return out
	}
	out.StartingResource = rs.StartingResource
	out.MaxResourceMeter = rs.MaxResourceMeter
	out.PassiveCapitalPerSec = rs.PassiveCapitalPerSec
	out.MaxActiveUnitsPerSeat = rs.MaxActiveUnitsPerSeat
	out.MatchTimeLimitSec = rs.MatchTimeLimitSec
	out.TiebreakerMode = rs.TiebreakerMode
	out.BasePointDefenseEnabled = rs.BasePointDefenseEnabled
	out.BaseSafeZoneRadius = rs.BaseSafeZoneRadius
	out.BaseRaidDamagePerDrop = tuning.BaseRaidDamagePerDrop
	out.BaseRaidCargoValue = tuning.BaseRaidCargoValue
	out.CargoBoxColorHex = tuning.CargoBoxColorHex
	return out
}

func (r *ArenaRoom) effectiveMinPlayersLocked() int {
	mode := r.activeGameModeLocked()
	if r.isConfiguredGameModeLocked(mode.ModeKey) && mode.MinSeats > 0 {
		return mode.MinSeats
	}
	if r.config.Ruleset.MinPlayersToStart > 0 {
		return r.config.Ruleset.MinPlayersToStart
	}
	return 2
}

func (r *ArenaRoom) effectiveMaxResourceMeterLocked() int32 {
	return r.effectiveRulesLocked(r.activeGameModeLocked()).MaxResourceMeter
}

func (r *ArenaRoom) effectiveMaxUnitsLocked() int {
	base := r.effectiveRulesLocked(r.activeGameModeLocked()).MaxActiveUnitsPerSeat
	return r.PracticeEffectiveMaxUnitsLocked(base)
}

func (r *ArenaRoom) effectiveMatchTimeLimitSecLocked() int {
	if r.IsPracticeModeLocked() {
		return 0
	}
	return r.effectiveRulesLocked(r.activeGameModeLocked()).MatchTimeLimitSec
}

// PrimaryAnchorLocked returns the seat's dynamic faction anchor: Flagship while alive,
// automatically falling back to the faction's Base when the Flagship is destroyed.
func (r *ArenaRoom) PrimaryAnchorLocked(seatIdx int8) *Unit {
	if seatIdx < 0 || int(seatIdx) >= MaxSeats {
		return nil
	}
	s := &r.seats[seatIdx]
	if s.FlagshipUnitID != "" {
		if u := r.units[s.FlagshipUnitID]; u != nil && !u.IsDestroyed {
			return u
		}
	}
	for _, u := range r.units {
		if u != nil && !u.IsDestroyed && u.SeatIndex == seatIdx && u.IsBase && u.UnitType == "flagship" {
			return u
		}
	}
	if s.BaseUnitID != "" {
		if u := r.units[s.BaseUnitID]; u != nil && !u.IsDestroyed {
			return u
		}
	}
	for _, u := range r.units {
		if u != nil && !u.IsDestroyed && u.SeatIndex == seatIdx && u.IsBase {
			return u
		}
	}
	return nil
}

// PrimaryAnchor safely returns the seat's current PrimaryAnchor (Flagship -> Base fallback).
func (r *ArenaRoom) PrimaryAnchor(seatIdx int8) *Unit {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.PrimaryAnchorLocked(seatIdx)
}

func (r *ArenaRoom) findSeatByClientLocked(client *arenaClient) int8 {
	for i := 0; i < MaxSeats; i++ {
		if r.seatConn[i] == client && r.seats[i].Occupied {
			return int8(i)
		}
	}
	return -1
}

func (r *ArenaRoom) isHostLocked(client *arenaClient) bool {
	if client == nil {
		return false
	}
	if r.hostPlayerID > 0 {
		return client.authPlayerID == r.hostPlayerID && (r.hostClient == nil || r.hostClient == client)
	}
	return r.hostSeat >= 0 && r.seatConn[r.hostSeat] == client
}

// canControlRoomLocked returns true for the authoritative host, or for any connected lobby/observer client
// when no host account owns the room and no human player occupies a seat (enabling All-Bot lobbies and showcases).
func (r *ArenaRoom) canControlRoomLocked(client *arenaClient) bool {
	if r.isHostLocked(client) {
		return true
	}
	return r.hostPlayerID == 0 && r.hostSeat < 0
}

func (r *ArenaRoom) handleJoinSeatLocked(client *arenaClient, preferred int8, slot uint8, loadout models.SPAPlayerLoadout) bool {
	if r.phase != SpacePiratesArena.MatchPhaseLobby {
		return false
	}
	if r.findSeatByClientLocked(client) >= 0 {
		return false
	}
	for i := 0; i < MaxSeats; i++ {
		if r.seats[i].Occupied && r.seats[i].PlayerID == client.authPlayerID {
			return false // same account already seated in this room
		}
	}

	target := int8(-1)
	seatMask := r.effectiveSeatMaskLocked()
	isOpenHuman := func(i int8) bool {
		if i < 0 || int(i) >= MaxSeats || !seatMask[i] {
			return false
		}
		s := &r.seats[i]
		return !s.Occupied && s.Kind == SpacePiratesArena.SeatKindHuman
	}
	if preferred >= 0 && preferred < MaxSeats && isOpenHuman(preferred) {
		target = preferred
	} else {
		for i := int8(0); i < MaxSeats; i++ {
			if isOpenHuman(i) {
				target = i
				break
			}
		}
	}
	if target < 0 {
		return false
	}

	s := &r.seats[target]
	s.Kind = SpacePiratesArena.SeatKindHuman
	s.Occupied = true
	s.PlayerID = client.authPlayerID
	s.Username = client.authUsername
	if s.Username == "" {
		s.Username = fmt.Sprintf("Commander %d", client.authPlayerID)
	}
	r.seatConn[target] = client
	r.applyLoadoutLocked(target, slot, loadout)
	if (r.hostPlayerID > 0 && client.authPlayerID == r.hostPlayerID) || (r.hostPlayerID == 0 && r.hostSeat < 0) {
		r.hostSeat = target
	}
	return true
}

func (r *ArenaRoom) applyLoadoutLocked(seatIdx int8, slot uint8, loadout models.SPAPlayerLoadout) {
	s := &r.seats[seatIdx]
	if s.Kind == SpacePiratesArena.SeatKindHuman && r.campaignCustomLoadout != nil {
		loadout = *r.campaignCustomLoadout
	}
	if s.Kind == SpacePiratesArena.SeatKindHuman && len(r.campaignAllowedUnits) > 0 {
		loadout = r.sanitizeLoadoutForCampaignLocked(loadout)
	}
	s.LoadoutSlot = slot
	s.Loadout = loadout
	s.FlagshipPilotID = loadout.FlagshipPilotID
	s.MinDeployCost = db.ComputeLoadoutMinDeployCost(loadout, r.config)
}

func (r *ArenaRoom) isUnitClassAllowedForSeatLocked(seatIdx int8, unitClass string) bool {
	if seatIdx < 0 || seatIdx >= MaxSeats {
		return false
	}
	if len(r.campaignAllowedUnits) > 0 && r.seats[seatIdx].Kind == SpacePiratesArena.SeatKindHuman {
		if !r.campaignAllowedUnits[unitClass] {
			return false
		}
	}
	mode := r.activeGameModeLocked()
	if r.isConfiguredGameModeLocked(mode.ModeKey) {
		if !mode.Rules.EnableHarvesters {
			if cfg, ok := r.config.Units[unitClass]; ok && cfg.IsHarvester {
				return false
			}
		}
		if len(mode.Rules.AllowedUnitClasses) > 0 {
			allowed := false
			for _, cls := range mode.Rules.AllowedUnitClasses {
				if cls == unitClass {
					allowed = true
					break
				}
			}
			if !allowed {
				return false
			}
		}
		for _, banned := range mode.Rules.BannedUnitClasses {
			if banned == unitClass {
				return false
			}
		}
	}
	return true
}

func (r *ArenaRoom) sanitizeLoadoutForCampaignLocked(loadout models.SPAPlayerLoadout) models.SPAPlayerLoadout {
	if len(r.campaignAllowedUnits) == 0 {
		return loadout
	}
	clean := loadout
	clean.IndividualUnits = make([]string, 0, len(loadout.IndividualUnits))
	for _, cls := range loadout.IndividualUnits {
		if r.campaignAllowedUnits[cls] {
			clean.IndividualUnits = append(clean.IndividualUnits, cls)
		}
	}
	if len(clean.IndividualUnits) == 0 {
		for cls := range r.campaignAllowedUnits {
			clean.IndividualUnits = append(clean.IndividualUnits, cls)
		}
		sort.Strings(clean.IndividualUnits)
	}

	clean.Squads = make([]models.SPASquadComp, 0, len(loadout.Squads))
	for _, sq := range loadout.Squads {
		valid := len(sq.Units) > 0
		for _, cls := range sq.Units {
			if !r.campaignAllowedUnits[cls] {
				valid = false
				break
			}
		}
		if valid {
			sqCopy := sq
			sqCopy.Units = append([]string(nil), sq.Units...)
			if len(sq.PilotIDs) > 0 {
				sqCopy.PilotIDs = append([]int(nil), sq.PilotIDs...)
			}
			clean.Squads = append(clean.Squads, sqCopy)
		}
	}

	clean.Battalions = make([]models.SPABattalionComp, 0, len(loadout.Battalions))
	for _, bt := range loadout.Battalions {
		valid := true
		if bt.CommandUnit != "" && !r.campaignAllowedUnits[bt.CommandUnit] {
			valid = false
		}
		for _, cls := range bt.Units {
			if !r.campaignAllowedUnits[cls] {
				valid = false
				break
			}
		}
		if valid {
			btCopy := bt
			btCopy.Units = append([]string(nil), bt.Units...)
			clean.Battalions = append(clean.Battalions, btCopy)
		}
	}
	return clean
}

func (r *ArenaRoom) handleConfigureSeatLocked(client *arenaClient, act DecodedClientAction) {
	idx := act.SeatIndex
	if idx < 0 || idx >= MaxSeats {
		return
	}
	if !r.effectiveSeatMaskLocked()[idx] {
		return
	}
	s := &r.seats[idx]
	if s.Occupied && s.Kind == SpacePiratesArena.SeatKindHuman {
		if act.SeatKind == SpacePiratesArena.SeatKindHuman {
			// Assign or clear chosen roster character identity for this human seat
			if act.CharacterID > 0 || act.AICommanderID > 0 {
				r.assignHumanCharacterLocked(idx, act.CharacterID, act.AICommanderID)
				return
			}
			if r.seatConn[idx] == client {
				// Human seat owner clearing their own character selection
				s.CharacterID = 0
				s.AICommanderID = 0
				return
			}
			// Host clearing another human player's seat
			r.vacateSeatLocked(idx, "cleared")
			return
		}
		// Switching an occupied human seat to AI or Closed (supported for all-bot lobby setup)
		if !r.canControlRoomLocked(client) {
			return
		}
		r.vacateSeatLocked(idx, "switched_kind")
	}

	switch act.SeatKind {
	case SpacePiratesArena.SeatKindAI:
		r.configureAISeatWithCharacterLocked(idx, act.AIPresetKey, act.AICommanderID, act.CharacterID)
	case SpacePiratesArena.SeatKindHuman:
		r.seats[idx] = Seat{SeatIndex: idx, Kind: SpacePiratesArena.SeatKindHuman}
		r.seatConn[idx] = nil
	default:
		r.seats[idx] = Seat{SeatIndex: idx, Kind: SpacePiratesArena.SeatKindClosed}
		r.seatConn[idx] = nil
	}
}

// enforceMapSeatMaskLocked strictly aligns lobby seats with the active map + game mode seat mask.
// Unavailable seats are vacated and closed; newly available seats open for assignment.
func (r *ArenaRoom) enforceMapSeatMaskLocked() {
	mask := r.effectiveSeatMaskLocked()
	for i := 0; i < MaxSeats; i++ {
		if !mask[i] {
			if r.seats[i].Occupied {
				r.vacateSeatLocked(int8(i), "map_seat_unavailable")
			}
			r.seats[i] = Seat{SeatIndex: int8(i), Kind: SpacePiratesArena.SeatKindClosed}
			r.seatConn[i] = nil
		} else if r.phase == SpacePiratesArena.MatchPhaseLobby && !r.seats[i].Occupied && r.seats[i].Kind == SpacePiratesArena.SeatKindClosed {
			r.seats[i] = Seat{SeatIndex: int8(i), Kind: SpacePiratesArena.SeatKindHuman}
			r.seatConn[i] = nil
		}
	}
}

func (r *ArenaRoom) assignHumanCharacterLocked(idx int8, characterID int, commanderID int) {
	if idx < 0 || idx >= MaxSeats {
		return
	}
	s := &r.seats[idx]
	if !s.Occupied || s.Kind != SpacePiratesArena.SeatKindHuman {
		return
	}
	resolvedCharID := characterID
	resolvedCmdID := commanderID
	if r.barkArbiter != nil {
		if resolvedCharID <= 0 && resolvedCmdID > 0 {
			resolvedCharID = r.barkArbiter.ResolveCharacterIDForCommander(resolvedCmdID)
		}
		if resolvedCmdID <= 0 && resolvedCharID > 0 {
			resolvedCmdID = r.barkArbiter.ResolveCommanderIDForCharacter(resolvedCharID)
		}
	}
	s.CharacterID = resolvedCharID
	s.AICommanderID = resolvedCmdID
}

func (r *ArenaRoom) configureAISeatLocked(idx int8, diff SpacePiratesArena.AIDifficulty, presetKey string, commanderID int) {
	_ = diff // Bot behavior is governed strictly by each commander's configured deploy profile
	r.configureAISeatWithCharacterLocked(idx, presetKey, commanderID, 0)
}

func fleetCommanderDisplayLabel(p models.PilotProfile, cat models.PilotCatalogSnapshot) string {
	if rank, ok := cat.RanksBySlug[p.RankSlug]; ok && rank.Abbreviation != "" {
		return rank.Abbreviation + ". " + p.Name
	}
	return p.Name
}

func (r *ArenaRoom) refreshLivePilotCatalogLocked() {
	if !db.IsSPACacheLoaded() {
		return
	}
	liveCat := db.SnapshotPilotCatalog()
	if len(liveCat.PilotsByID) > 0 || len(liveCat.RanksOrdered) > 0 {
		r.config.PilotCatalog = liveCat
	}
}

func (r *ArenaRoom) fleetCommanderPilotToLoadoutLocked(idx int8, p models.PilotProfile) models.SPAPlayerLoadout {
	loadout := models.SPAPlayerLoadout{
		Name:            p.Name,
		FlagshipPilotID: p.PilotID,
		IndividualUnits: []string{},
		Squads:          []models.SPASquadComp{},
		Battalions:      []models.SPABattalionComp{},
	}
	if p.FleetCommanderConfig != nil && len(p.FleetCommanderConfig.Squads) > 0 {
		populated := make([]models.SPASquadComp, 0, len(p.FleetCommanderConfig.Squads))
		for _, sq := range p.FleetCommanderConfig.Squads {
			if len(sq.Units) == 0 {
				continue
			}
			cp := sq
			if sq.DoctrineTargetRef != nil {
				refCopy := *sq.DoctrineTargetRef
				cp.DoctrineTargetRef = &refCopy
			}
			cp.Units = append([]string(nil), sq.Units...)
			if sq.PilotIDs != nil {
				cp.PilotIDs = append([]int(nil), sq.PilotIDs...)
			}
			populated = append(populated, cp)
		}
		if len(populated) > 0 {
			loadout.Squads = populated
			return loadout
		}
	}
	// Fallback to a default AI preset's squads if this Fleet Commander has no squads authored yet
	if len(r.config.AIPresets) > 0 {
		preset := r.config.AIPresets[int(idx)%len(r.config.AIPresets)]
		fb := db.PresetToLoadout(preset)
		fb.Name = p.Name
		fb.FlagshipPilotID = p.PilotID
		return fb
	}
	return loadout
}

func (r *ArenaRoom) configureAISeatWithCharacterLocked(idx int8, presetKey string, commanderID int, characterID int) {
	r.refreshLivePilotCatalogLocked()
	if commanderID > 0 {
		// Primary resolution: Unified Fleet Commander pilot from freshly synced PilotCatalog (is_fleet_commander = true)
		pilot, ok := r.config.PilotCatalog.PilotsByID[commanderID]
		if ok && pilot.IsEnabled && pilot.IsFleetCommander {
			prof := models.DefaultAIDeployProfile()
			navCfg := models.DefaultAIFlagshipNavConfig()
			if pilot.FleetCommanderConfig != nil {
				if pilot.FleetCommanderConfig.DeployProfile != nil {
					prof = models.NormalizeAIDeployProfile(*pilot.FleetCommanderConfig.DeployProfile)
				}
				if pilot.FleetCommanderConfig.FlagshipNavConfig != nil {
					navCfg = models.NormalizeAIFlagshipNavConfig(*pilot.FleetCommanderConfig.FlagshipNavConfig)
				}
			}
			resolvedCharID := characterID
			if resolvedCharID <= 0 && r.barkArbiter != nil {
				resolvedCharID = r.barkArbiter.ResolveCharacterIDForCommander(pilot.PilotID)
			}
			s := Seat{
				SeatIndex:           idx,
				TeamID:              r.seats[idx].TeamID,
				Kind:                SpacePiratesArena.SeatKindAI,
				Occupied:            true,
				AIDifficulty:        SpacePiratesArena.AIDifficultyTactician,
				AICommanderID:       pilot.PilotID,
				FlagshipPilotID:     pilot.PilotID,
				CharacterID:         resolvedCharID,
				AIDeployProfile:     &prof,
				AIFlagshipNavConfig: &navCfg,
				Username:            fleetCommanderDisplayLabel(pilot, r.config.PilotCatalog),
			}
			loadout := r.fleetCommanderPilotToLoadoutLocked(idx, pilot)
			r.seats[idx] = s
			r.seatConn[idx] = nil
			r.applyLoadoutLocked(idx, 0, loadout)
			r.seats[idx].FlagshipPilotID = pilot.PilotID
			return
		}

		// Legacy fallback (for backward-compatible unit tests still referencing LoreAICache)
		if cmd, ok := db.GetSPAAICommander(commanderID); ok && cmd.IsEnabled {
			prof := models.NormalizeAIDeployProfile(cmd.DeployProfile)
			navCfg := models.NormalizeAIFlagshipNavConfig(cmd.FlagshipNavConfig)
			resolvedCharID := characterID
			if resolvedCharID <= 0 && r.barkArbiter != nil {
				resolvedCharID = r.barkArbiter.ResolveCharacterIDForCommander(cmd.CommanderID)
			}
			s := Seat{
				SeatIndex:           idx,
				TeamID:              r.seats[idx].TeamID,
				Kind:                SpacePiratesArena.SeatKindAI,
				Occupied:            true,
				AIDifficulty:        SpacePiratesArena.AIDifficultyTactician,
				AICommanderID:       cmd.CommanderID,
				CharacterID:         resolvedCharID,
				AIDeployProfile:     &prof,
				AIFlagshipNavConfig: &navCfg,
				Username:            cmd.DisplayLabel(),
			}
			loadout := db.CommanderToLoadout(cmd)
			r.seats[idx] = s
			r.seatConn[idx] = nil
			r.applyLoadoutLocked(idx, 0, loadout)
			return
		}
	}

	var preset *models.SPAAIPreset
	for i := range r.config.AIPresets {
		p := &r.config.AIPresets[i]
		if presetKey != "" && p.PresetKey == presetKey {
			preset = p
			break
		}
	}
	if preset == nil {
		// Default AI preset: rotate through non-starter presets by seat for variety
		candidates := make([]*models.SPAAIPreset, 0, len(r.config.AIPresets))
		for i := range r.config.AIPresets {
			if !r.config.AIPresets[i].IsStarterDefault {
				candidates = append(candidates, &r.config.AIPresets[i])
			}
		}
		if len(candidates) == 0 {
			for i := range r.config.AIPresets {
				candidates = append(candidates, &r.config.AIPresets[i])
			}
		}
		if len(candidates) > 0 {
			preset = candidates[int(idx)%len(candidates)]
		}
	}

	s := Seat{
		SeatIndex:    idx,
		TeamID:       r.seats[idx].TeamID,
		Kind:         SpacePiratesArena.SeatKindAI,
		Occupied:     true,
		AIDifficulty: SpacePiratesArena.AIDifficultyTactician,
		CharacterID:  characterID,
	}
	var loadout models.SPAPlayerLoadout
	if preset != nil {
		s.AIPresetKey = preset.PresetKey
		loadout = db.PresetToLoadout(*preset)
		s.Username = fmt.Sprintf("AI · %s", preset.DisplayName)
	} else {
		s.Username = "AI Commander"
	}
	r.seats[idx] = s
	r.seatConn[idx] = nil
	r.applyLoadoutLocked(idx, 0, loadout)
}

func (r *ArenaRoom) vacateSeatLocked(seatIdx int8, reason string) {
	s := &r.seats[seatIdx]
	if !s.Occupied {
		return
	}
	wasHost := seatIdx == r.hostSeat

	if r.phase == SpacePiratesArena.MatchPhaseActive || r.phase == SpacePiratesArena.MatchPhaseCountdown {
		// Mid-match exit counts as a forfeit; the seat stays visible as eliminated.
		if !s.Eliminated {
			r.eliminateSeatLocked(seatIdx, SpacePiratesArena.EliminationReasonForfeit)
		}
		s.Occupied = false
		r.seatConn[seatIdx] = nil
	} else {
		kind := s.Kind
		r.seats[seatIdx] = Seat{SeatIndex: seatIdx, Kind: kind}
		r.seatConn[seatIdx] = nil
	}

	if wasHost {
		r.hostSeat = -1
		if r.hostPlayerID == 0 {
			for i := int8(0); i < MaxSeats; i++ {
				if r.seats[i].Occupied && r.seats[i].Kind == SpacePiratesArena.SeatKindHuman && r.seatConn[i] != nil {
					r.hostSeat = i
					break
				}
			}
		}
	}
	log.Printf("🚪 Arena[%s] seat %d vacated (%s)", r.roomID, seatIdx, reason)
}
