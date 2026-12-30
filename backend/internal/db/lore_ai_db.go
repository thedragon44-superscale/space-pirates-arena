package db

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"sort"
	"strings"
	"sync"

	"space-pirates-arena-server/internal/models"
)

// LoreAIConfigCache holds thread-safe in-memory canon lore and AI Naval Commanders
// hydrated from PostgreSQL for zero-query 60Hz rooms and instant Lobby/Admin reads.
type LoreAIConfigCache struct {
	Mu             sync.RWMutex
	Loaded         bool
	Planets        []models.LorePlanet
	Nations        []models.LoreNation
	Navies         []models.LoreNavy
	Ranks          []models.LoreNavalRank
	Commanders     []models.SPAAICommander // All commanders (for Admin)
	CommanderByID  map[int]models.SPAAICommander
}

var LoreAICache = &LoreAIConfigCache{
	Planets:       make([]models.LorePlanet, 0),
	Nations:       make([]models.LoreNation, 0),
	Navies:        make([]models.LoreNavy, 0),
	Ranks:         make([]models.LoreNavalRank, 0),
	Commanders:    make([]models.SPAAICommander, 0),
	CommanderByID: make(map[int]models.SPAAICommander),
}

func slugifyLoreKey(name string) string {
	s := strings.ToLower(strings.TrimSpace(name))
	var b strings.Builder
	prevUnderscore := false
	for _, r := range s {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
			prevUnderscore = false
		} else if !prevUnderscore && b.Len() > 0 {
			b.WriteByte('_')
			prevUnderscore = true
		}
	}
	res := strings.Trim(b.String(), "_")
	if res == "" {
		return "lore_entry"
	}
	return res
}

// LoadLoreAICache hydrates Planets, Nations, Navies, Naval Ranks, and AI Commanders into LoreAICache.
func LoadLoreAICache() error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}

	// 1. Planets
	pRows, err := Conn.Query(`
		SELECT planet_id, planet_key, name, description, accent_color, created_at
		FROM lore_planets
		ORDER BY planet_id ASC
	`)
	if err != nil {
		return fmt.Errorf("load lore_planets: %w", err)
	}

	planets := make([]models.LorePlanet, 0)
	for pRows.Next() {
		var p models.LorePlanet
		if err := pRows.Scan(&p.PlanetID, &p.PlanetKey, &p.Name, &p.Description, &p.AccentColor, &p.CreatedAt); err != nil {
			pRows.Close()
			return fmt.Errorf("scan lore_planets: %w", err)
		}
		planets = append(planets, p)
	}
	if err := pRows.Err(); err != nil {
		pRows.Close()
		return fmt.Errorf("iterate lore_planets: %w", err)
	}
	pRows.Close()

	// 2. Nations
	nRows, err := Conn.Query(`
		SELECT nation_id, planet_id, nation_key, name, description, accent_color, COALESCE(symbol_asset_key, ''), created_at
		FROM lore_nations
		ORDER BY planet_id ASC, nation_id ASC
	`)
	if err != nil {
		return fmt.Errorf("load lore_nations: %w", err)
	}

	nations := make([]models.LoreNation, 0)
	for nRows.Next() {
		var n models.LoreNation
		if err := nRows.Scan(&n.NationID, &n.PlanetID, &n.NationKey, &n.Name, &n.Description, &n.AccentColor, &n.SymbolAssetKey, &n.CreatedAt); err != nil {
			nRows.Close()
			return fmt.Errorf("scan lore_nations: %w", err)
		}
		nations = append(nations, n)
	}
	if err := nRows.Err(); err != nil {
		nRows.Close()
		return fmt.Errorf("iterate lore_nations: %w", err)
	}
	nRows.Close()

	// 3. Navies
	nvRows, err := Conn.Query(`
		SELECT navy_id, nation_id, navy_key, name, doctrine_summary, accent_color, created_at
		FROM lore_navies
		ORDER BY nation_id ASC, navy_id ASC
	`)
	if err != nil {
		return fmt.Errorf("load lore_navies: %w", err)
	}

	navies := make([]models.LoreNavy, 0)
	for nvRows.Next() {
		var nv models.LoreNavy
		if err := nvRows.Scan(&nv.NavyID, &nv.NationID, &nv.NavyKey, &nv.Name, &nv.DoctrineSummary, &nv.AccentColor, &nv.CreatedAt); err != nil {
			nvRows.Close()
			return fmt.Errorf("scan lore_navies: %w", err)
		}
		navies = append(navies, nv)
	}
	if err := nvRows.Err(); err != nil {
		nvRows.Close()
		return fmt.Errorf("iterate lore_navies: %w", err)
	}
	nvRows.Close()

	// 4. Naval Ranks
	rRows, err := Conn.Query(`
		SELECT rank_id, rank_order, title, abbreviation, COALESCE(symbol_key, '')
		FROM lore_naval_ranks
		ORDER BY rank_order ASC
	`)
	if err != nil {
		return fmt.Errorf("load lore_naval_ranks: %w", err)
	}

	ranks := make([]models.LoreNavalRank, 0)
	for rRows.Next() {
		var r models.LoreNavalRank
		if err := rRows.Scan(&r.RankID, &r.RankOrder, &r.Title, &r.Abbreviation, &r.SymbolKey); err != nil {
			rRows.Close()
			return fmt.Errorf("scan lore_naval_ranks: %w", err)
		}
		ranks = append(ranks, r)
	}
	if err := rRows.Err(); err != nil {
		rRows.Close()
		return fmt.Errorf("iterate lore_naval_ranks: %w", err)
	}
	rRows.Close()

	// 5. AI Naval Commanders (joined with Rank, Navy, Nation, Planet, and optional Cosmetic Kit)
	cRows, err := Conn.Query(`
		SELECT
			c.commander_id, c.navy_id, c.rank_id, c.name, c.callsign, c.bio,
			COALESCE(c.portrait_path, ''), COALESCE(c.portrait_framing_json, '{}'::jsonb),
			c.individual_units, c.squads, c.deploy_profile, COALESCE(c.flagship_nav_config, '{}'::jsonb), c.is_enabled,
			c.created_at, c.updated_at,
			r.rank_order, r.title, r.abbreviation,
			nv.name, nv.accent_color,
			n.nation_id, n.name,
			p.planet_id, p.name,
			COALESCE(c.cosmetic_kit_id, 0),
			COALESCE(k.wire_id, 0)
		FROM spa_ai_commanders c
		JOIN lore_naval_ranks r ON r.rank_id = c.rank_id
		JOIN lore_navies nv ON nv.navy_id = c.navy_id
		JOIN lore_nations n ON n.nation_id = nv.nation_id
		JOIN lore_planets p ON p.planet_id = n.planet_id
		LEFT JOIN public.sp_cosmetic_kits k ON k.id = c.cosmetic_kit_id AND k.is_active = TRUE
		ORDER BY p.planet_id ASC, nv.navy_id ASC, r.rank_order DESC, c.commander_id ASC
	`)
	if err != nil {
		return fmt.Errorf("load spa_ai_commanders: %w", err)
	}

	commanders := make([]models.SPAAICommander, 0)
	cmdByID := make(map[int]models.SPAAICommander)
	for cRows.Next() {
		var c models.SPAAICommander
		var portraitFramingRaw, indivRaw, squadsRaw, profileRaw, navRaw []byte
		var kitWireID int16
		if err := cRows.Scan(
			&c.CommanderID, &c.NavyID, &c.RankID, &c.Name, &c.Callsign, &c.Bio,
			&c.PortraitPath, &portraitFramingRaw,
			&indivRaw, &squadsRaw, &profileRaw, &navRaw, &c.IsEnabled,
			&c.CreatedAt, &c.UpdatedAt,
			&c.RankOrder, &c.RankTitle, &c.RankAbbr,
			&c.NavyName, &c.NavyAccentColor,
			&c.NationID, &c.NationName,
			&c.PlanetID, &c.PlanetName,
			&c.CosmeticKitID, &kitWireID,
		); err != nil {
			cRows.Close()
			return fmt.Errorf("scan spa_ai_commanders: %w", err)
		}
		if kitWireID > 0 {
			c.CosmeticKitWireID = uint16(kitWireID)
		}
		if len(portraitFramingRaw) > 0 && json.Valid(portraitFramingRaw) {
			c.PortraitFraming = json.RawMessage(append([]byte(nil), portraitFramingRaw...))
		} else {
			c.PortraitFraming = json.RawMessage(`{}`)
		}
		c.IndividualUnits = make([]string, 0)
		c.Squads = make([]models.SPASquadComp, 0)
		_ = json.Unmarshal(indivRaw, &c.IndividualUnits)
		_ = json.Unmarshal(squadsRaw, &c.Squads)
		for i := range c.Squads {
			c.Squads[i].Doctrine, c.Squads[i].DoctrineTargetRef = models.NormalizeSPASquadDoctrine(c.Squads[i].Doctrine, c.Squads[i].DoctrineTargetRef)
		}
		c.DeployProfile = models.DefaultAIDeployProfile()
		_ = json.Unmarshal(profileRaw, &c.DeployProfile)
		c.DeployProfile = models.NormalizeAIDeployProfile(c.DeployProfile)
		c.FlagshipNavConfig = models.DefaultAIFlagshipNavConfig()
		_ = json.Unmarshal(navRaw, &c.FlagshipNavConfig)
		c.FlagshipNavConfig = models.NormalizeAIFlagshipNavConfig(c.FlagshipNavConfig)

		commanders = append(commanders, c)
		cmdByID[c.CommanderID] = c
	}
	if err := cRows.Err(); err != nil {
		cRows.Close()
		return fmt.Errorf("iterate spa_ai_commanders: %w", err)
	}
	cRows.Close()

	LoreAICache.Mu.Lock()
	LoreAICache.Loaded = true
	LoreAICache.Planets = planets
	LoreAICache.Nations = nations
	LoreAICache.Navies = navies
	LoreAICache.Ranks = ranks
	LoreAICache.Commanders = commanders
	LoreAICache.CommanderByID = cmdByID
	LoreAICache.Mu.Unlock()

	log.Printf("🎖️ Loaded LoreAICache: %d planets, %d nations, %d navies, %d ranks, %d AI commanders",
		len(planets), len(nations), len(navies), len(ranks), len(commanders))
	return nil
}

func cloneCommander(c models.SPAAICommander) models.SPAAICommander {
	cp := c
	if len(c.PortraitFraming) > 0 {
		cp.PortraitFraming = append(json.RawMessage(nil), c.PortraitFraming...)
	}
	cp.DeployProfile.OpeningSequence = make([]int, len(c.DeployProfile.OpeningSequence))
	copy(cp.DeployProfile.OpeningSequence, c.DeployProfile.OpeningSequence)
	cp.IndividualUnits = make([]string, len(c.IndividualUnits))
	copy(cp.IndividualUnits, c.IndividualUnits)
	cp.Squads = make([]models.SPASquadComp, len(c.Squads))
	for i, sq := range c.Squads {
		sqCopy := sq
		if sq.DoctrineTargetRef != nil {
			refCopy := *sq.DoctrineTargetRef
			sqCopy.DoctrineTargetRef = &refCopy
		}
		sqCopy.Units = make([]string, len(sq.Units))
		copy(sqCopy.Units, sq.Units)
		if len(sq.PilotIDs) > 0 {
			sqCopy.PilotIDs = make([]int, len(sq.PilotIDs))
			copy(sqCopy.PilotIDs, sq.PilotIDs)
		} else {
			sqCopy.PilotIDs = nil
		}
		cp.Squads[i] = sqCopy
	}
	return cp
}

// SnapshotLoreAI returns a deep-copied LoreAISnapshot for Lobby or Admin clients.
func SnapshotLoreAI(onlyEnabledCommanders bool) models.LoreAISnapshot {
	LoreAICache.Mu.RLock()
	defer LoreAICache.Mu.RUnlock()

	cmds := make([]models.SPAAICommander, 0, len(LoreAICache.Commanders))
	for _, c := range LoreAICache.Commanders {
		if onlyEnabledCommanders && !c.IsEnabled {
			continue
		}
		cmds = append(cmds, cloneCommander(c))
	}

	planets := make([]models.LorePlanet, len(LoreAICache.Planets))
	copy(planets, LoreAICache.Planets)
	nations := make([]models.LoreNation, len(LoreAICache.Nations))
	copy(nations, LoreAICache.Nations)
	navies := make([]models.LoreNavy, len(LoreAICache.Navies))
	copy(navies, LoreAICache.Navies)
	ranks := make([]models.LoreNavalRank, len(LoreAICache.Ranks))
	copy(ranks, LoreAICache.Ranks)

	return models.LoreAISnapshot{
		Planets:    planets,
		Nations:    nations,
		Navies:     navies,
		Ranks:      ranks,
		Commanders: cmds,
		Characters: []models.NarrativeCharacter{},
	}
}

// GetSPAAICommander returns a deep copy of a single AI Naval Commander from LoreAICache.
func GetSPAAICommander(commanderID int) (models.SPAAICommander, bool) {
	LoreAICache.Mu.RLock()
	defer LoreAICache.Mu.RUnlock()

	c, ok := LoreAICache.CommanderByID[commanderID]
	if !ok {
		return models.SPAAICommander{}, false
	}
	return cloneCommander(c), true
}

// CommanderToLoadout converts an SPAAICommander's Squad Docker configuration into an SPAPlayerLoadout.
func CommanderToLoadout(c models.SPAAICommander) models.SPAPlayerLoadout {
	cp := cloneCommander(c)
	return models.SPAPlayerLoadout{
		SlotIndex:       0,
		Name:            cp.DisplayLabel(),
		IndividualUnits: cp.IndividualUnits,
		Squads:          cp.Squads,
		Battalions:      []models.SPABattalionComp{},
	}
}

// --- LORE CRUD: PLANETS, NATIONS, NAVIES, RANKS ---

func UpsertLorePlanet(p *models.LorePlanet) (int, error) {
	if Conn == nil {
		return 0, errors.New("database connection is nil")
	}
	p.Name = strings.TrimSpace(p.Name)
	if p.Name == "" {
		return 0, errors.New("planet name is required")
	}
	p.PlanetKey = strings.TrimSpace(p.PlanetKey)
	if p.PlanetKey == "" {
		p.PlanetKey = slugifyLoreKey(p.Name)
	}
	p.AccentColor = strings.TrimSpace(p.AccentColor)
	if p.AccentColor == "" {
		p.AccentColor = "#38bdf8"
	}

	var id int
	var err error
	if p.PlanetID > 0 {
		err = Conn.QueryRow(`
			UPDATE lore_planets
			SET planet_key = $1, name = $2, description = $3, accent_color = $4
			WHERE planet_id = $5
			RETURNING planet_id
		`, p.PlanetKey, p.Name, strings.TrimSpace(p.Description), p.AccentColor, p.PlanetID).Scan(&id)
	} else {
		err = Conn.QueryRow(`
			INSERT INTO lore_planets (planet_key, name, description, accent_color)
			VALUES ($1, $2, $3, $4)
			RETURNING planet_id
		`, p.PlanetKey, p.Name, strings.TrimSpace(p.Description), p.AccentColor).Scan(&id)
	}
	if err != nil {
		return 0, err
	}
	if err := LoadLoreAICache(); err != nil {
		return id, fmt.Errorf("saved record %d, but failed to refresh LoreAICache: %w", id, err)
	}
	return id, nil
}

func DeleteLorePlanet(planetID int) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	_, err := Conn.Exec(`DELETE FROM lore_planets WHERE planet_id = $1`, planetID)
	if err != nil {
		return err
	}
	_ = LoadLoreAICache()
	return nil
}

func UpsertLoreNation(n *models.LoreNation) (int, error) {
	if Conn == nil {
		return 0, errors.New("database connection is nil")
	}
	if n.PlanetID <= 0 {
		return 0, errors.New("planetId is required")
	}
	n.Name = strings.TrimSpace(n.Name)
	if n.Name == "" {
		return 0, errors.New("nation name is required")
	}
	n.NationKey = strings.TrimSpace(n.NationKey)
	if n.NationKey == "" {
		n.NationKey = slugifyLoreKey(n.Name)
	}
	n.AccentColor = strings.TrimSpace(n.AccentColor)
	if n.AccentColor == "" {
		n.AccentColor = "#38bdf8"
	}

	var id int
	var err error
	if n.NationID > 0 {
		err = Conn.QueryRow(`
			UPDATE lore_nations
			SET planet_id = $1, nation_key = $2, name = $3, description = $4, accent_color = $5, symbol_asset_key = $6
			WHERE nation_id = $7
			RETURNING nation_id
		`, n.PlanetID, n.NationKey, n.Name, strings.TrimSpace(n.Description), n.AccentColor, strings.TrimSpace(n.SymbolAssetKey), n.NationID).Scan(&id)
	} else {
		err = Conn.QueryRow(`
			INSERT INTO lore_nations (planet_id, nation_key, name, description, accent_color, symbol_asset_key)
			VALUES ($1, $2, $3, $4, $5, $6)
			RETURNING nation_id
		`, n.PlanetID, n.NationKey, n.Name, strings.TrimSpace(n.Description), n.AccentColor, strings.TrimSpace(n.SymbolAssetKey)).Scan(&id)
	}
	if err != nil {
		return 0, err
	}
	if err := LoadLoreAICache(); err != nil {
		return id, fmt.Errorf("saved record %d, but failed to refresh LoreAICache: %w", id, err)
	}
	return id, nil
}

func DeleteLoreNation(nationID int) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	_, err := Conn.Exec(`DELETE FROM lore_nations WHERE nation_id = $1`, nationID)
	if err != nil {
		return err
	}
	_ = LoadLoreAICache()
	return nil
}

func UpsertLoreNavy(nv *models.LoreNavy) (int, error) {
	if Conn == nil {
		return 0, errors.New("database connection is nil")
	}
	if nv.NationID <= 0 {
		return 0, errors.New("nationId is required")
	}
	nv.Name = strings.TrimSpace(nv.Name)
	if nv.Name == "" {
		return 0, errors.New("navy name is required")
	}
	nv.NavyKey = strings.TrimSpace(nv.NavyKey)
	if nv.NavyKey == "" {
		nv.NavyKey = slugifyLoreKey(nv.Name)
	}
	nv.AccentColor = strings.TrimSpace(nv.AccentColor)
	if nv.AccentColor == "" {
		nv.AccentColor = "#38bdf8"
	}

	var id int
	var err error
	if nv.NavyID > 0 {
		err = Conn.QueryRow(`
			UPDATE lore_navies
			SET nation_id = $1, navy_key = $2, name = $3, doctrine_summary = $4, accent_color = $5
			WHERE navy_id = $6
			RETURNING navy_id
		`, nv.NationID, nv.NavyKey, nv.Name, strings.TrimSpace(nv.DoctrineSummary), nv.AccentColor, nv.NavyID).Scan(&id)
	} else {
		err = Conn.QueryRow(`
			INSERT INTO lore_navies (nation_id, navy_key, name, doctrine_summary, accent_color)
			VALUES ($1, $2, $3, $4, $5)
			RETURNING navy_id
		`, nv.NationID, nv.NavyKey, nv.Name, strings.TrimSpace(nv.DoctrineSummary), nv.AccentColor).Scan(&id)
	}
	if err != nil {
		return 0, err
	}
	if err := LoadLoreAICache(); err != nil {
		return id, fmt.Errorf("saved record %d, but failed to refresh LoreAICache: %w", id, err)
	}
	return id, nil
}

func DeleteLoreNavy(navyID int) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	_, err := Conn.Exec(`DELETE FROM lore_navies WHERE navy_id = $1`, navyID)
	if err != nil {
		return err
	}
	_ = LoadLoreAICache()
	return nil
}

func UpsertLoreNavalRank(r *models.LoreNavalRank) (int, error) {
	if Conn == nil {
		return 0, errors.New("database connection is nil")
	}
	if r.RankOrder < 1 {
		return 0, errors.New("rankOrder must be >= 1")
	}
	r.Title = strings.TrimSpace(r.Title)
	r.Abbreviation = strings.TrimSpace(r.Abbreviation)
	if r.Title == "" || r.Abbreviation == "" {
		return 0, errors.New("rank title and abbreviation are required")
	}

	var id int
	var err error
	if r.RankID > 0 {
		err = Conn.QueryRow(`
			UPDATE lore_naval_ranks
			SET rank_order = $1, title = $2, abbreviation = $3, symbol_key = $4
			WHERE rank_id = $5
			RETURNING rank_id
		`, r.RankOrder, r.Title, r.Abbreviation, strings.TrimSpace(r.SymbolKey), r.RankID).Scan(&id)
	} else {
		err = Conn.QueryRow(`
			INSERT INTO lore_naval_ranks (rank_order, title, abbreviation, symbol_key)
			VALUES ($1, $2, $3, $4)
			RETURNING rank_id
		`, r.RankOrder, r.Title, r.Abbreviation, strings.TrimSpace(r.SymbolKey)).Scan(&id)
	}
	if err != nil {
		return 0, err
	}
	if err := LoadLoreAICache(); err != nil {
		return id, fmt.Errorf("saved record %d, but failed to refresh LoreAICache: %w", id, err)
	}
	return id, nil
}

func DeleteLoreNavalRank(rankID int) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	_, err := Conn.Exec(`DELETE FROM lore_naval_ranks WHERE rank_id = $1`, rankID)
	if err != nil {
		return err
	}
	_ = LoadLoreAICache()
	return nil
}

// --- AI NAVAL COMMANDERS CRUD ---

func validateAndNormalizeAICommander(c *models.SPAAICommander) error {
	if c.NavyID <= 0 {
		return errors.New("navyId is required")
	}
	if c.RankID <= 0 {
		return errors.New("rankId is required")
	}
	c.Name = strings.TrimSpace(c.Name)
	if c.Name == "" {
		return errors.New("commander name is required")
	}
	if len(c.Name) > 80 {
		c.Name = c.Name[:80]
	}
	c.Callsign = strings.TrimSpace(c.Callsign)
	c.Bio = strings.TrimSpace(c.Bio)
	c.PortraitPath = strings.TrimSpace(c.PortraitPath)
	if c.PortraitPath != "" {
		if len(c.PortraitPath) > 300 {
			return errors.New("portraitPath exceeds 300 characters")
		}
		if strings.Contains(c.PortraitPath, "..") {
			return errors.New("portraitPath cannot contain path traversal segments")
		}
		if !strings.HasPrefix(c.PortraitPath, "/assets/narrative/") &&
			!strings.HasPrefix(c.PortraitPath, "/portraits/") &&
			!strings.HasPrefix(c.PortraitPath, "http://") &&
			!strings.HasPrefix(c.PortraitPath, "https://") {
			return errors.New("portraitPath must start with /assets/narrative/, /portraits/, http://, or https://")
		}
	}

	snap := SnapshotSPAConfig()

	// Validate 1..8 Squad Comps across Battalion I (1..4) and Battalion II (5..8), 1..5 ships each
	if len(c.Squads) == 0 {
		return errors.New("commander must have at least one squad configured")
	}
	if len(c.Squads) > 8 {
		return errors.New("maximum 8 squads allowed per AI commander")
	}
	cleanedSquads := make([]models.SPASquadComp, 0, len(c.Squads))
	usedSquadIDs := make(map[int]bool, len(c.Squads))
	seenUnits := make(map[string]bool)
	derivedIndiv := make([]string, 0, 14)

	for idx, sq := range c.Squads {
		if len(sq.Units) < 1 || len(sq.Units) > 5 {
			return fmt.Errorf("squad %d must contain between 1 and 5 ships", idx+1)
		}
		if sq.ID < 1 || sq.ID > 8 || usedSquadIDs[sq.ID] {
			for candidate := 1; candidate <= 8; candidate++ {
				if !usedSquadIDs[candidate] {
					sq.ID = candidate
					break
				}
			}
		}
		usedSquadIDs[sq.ID] = true
		sq.Name = strings.TrimSpace(sq.Name)
		if sq.Name == "" {
			sq.Name = fmt.Sprintf("Squad %d", sq.ID)
		}
		if !models.IsValidSPASquadFormation(sq.Formation) {
			sq.Formation = "wedge"
		}
		sq.Doctrine, sq.DoctrineTargetRef = models.NormalizeSPASquadDoctrine(sq.Doctrine, sq.DoctrineTargetRef)
		if sq.LeaderSlot < 0 || sq.LeaderSlot >= len(sq.Units) {
			sq.LeaderSlot = 0
		}
		for _, cls := range sq.Units {
			cfg, ok := snap.Units[cls]
			if !ok || !cfg.IsEnabled || cfg.IsBase {
				return fmt.Errorf("squad %d contains an invalid or disabled unit class %q", sq.ID, cls)
			}
			if !seenUnits[cls] && len(derivedIndiv) < 14 {
				seenUnits[cls] = true
				derivedIndiv = append(derivedIndiv, cls)
			}
		}
		if _, ok := ComputeSPASquadCost(sq, snap.Units, snap.Ruleset.SquadCostMultiplier); !ok {
			return fmt.Errorf("squad %d contains an invalid or disabled unit class", sq.ID)
		}
		cleanedSquads = append(cleanedSquads, sq)
	}
	sort.Slice(cleanedSquads, func(i, j int) bool { return cleanedSquads[i].ID < cleanedSquads[j].ID })

	// Validate any embedded PilotIDs across the commander's 8 squads (40 slots) against spa_pilot_ranks
	var embeddedPilotSlots []models.PlayerFleetPilotSlot
	for i := range cleanedSquads {
		sq := &cleanedSquads[i]
		if len(sq.PilotIDs) == 0 {
			continue
		}
		if len(sq.PilotIDs) > len(sq.Units) {
			sq.PilotIDs = sq.PilotIDs[:len(sq.Units)]
		}
		b := int16(1)
		q := int16(sq.ID)
		if sq.ID > 4 {
			b = 2
			q = int16(sq.ID - 4)
		}
		for shipIdx, pid := range sq.PilotIDs {
			if pid <= 0 {
				continue
			}
			embeddedPilotSlots = append(embeddedPilotSlots, models.PlayerFleetPilotSlot{
				BattalionIndex: b,
				SquadSlot:      q,
				ShipIndex:      int16(shipIdx),
				UnitClass:      sq.Units[shipIdx],
				PilotID:        pid,
			})
		}
	}
	if len(embeddedPilotSlots) > 0 && len(snap.PilotCatalog.RanksOrdered) > 0 {
		if err := ValidatePlayerFleetPilots(embeddedPilotSlots, snap.PilotCatalog, snap.Units); err != nil {
			return err
		}
	}

	c.Squads = cleanedSquads
	c.IndividualUnits = derivedIndiv
	c.DeployProfile = models.NormalizeAIDeployProfile(c.DeployProfile)
	c.FlagshipNavConfig = models.NormalizeAIFlagshipNavConfig(c.FlagshipNavConfig)
	return nil
}

func UpsertSPAAICommander(c *models.SPAAICommander) (int, error) {
	if Conn == nil {
		return 0, errors.New("database connection is nil")
	}
	if err := validateAndNormalizeAICommander(c); err != nil {
		return 0, err
	}

	indivJSON, err := json.Marshal(c.IndividualUnits)
	if err != nil {
		return 0, err
	}
	squadsJSON, err := json.Marshal(c.Squads)
	if err != nil {
		return 0, err
	}
	profileJSON, err := json.Marshal(c.DeployProfile)
	if err != nil {
		return 0, err
	}
	navJSON, err := json.Marshal(c.FlagshipNavConfig)
	if err != nil {
		return 0, err
	}
	portraitFramingStr := strings.TrimSpace(string(c.PortraitFraming))
	if portraitFramingStr == "" || !json.Valid([]byte(portraitFramingStr)) {
		portraitFramingStr = "{}"
	}

	var kitID sql.NullInt64
	if c.CosmeticKitID > 0 {
		kitID = sql.NullInt64{Int64: int64(c.CosmeticKitID), Valid: true}
	}

	var id int
	if c.CommanderID > 0 {
		err = Conn.QueryRow(`
			UPDATE spa_ai_commanders
			SET navy_id = $1, rank_id = $2, name = $3, callsign = $4, bio = $5,
			    portrait_path = $6, portrait_framing_json = $7::jsonb,
			    individual_units = $8, squads = $9, deploy_profile = $10,
			    flagship_nav_config = $11, is_enabled = $12, cosmetic_kit_id = $13, updated_at = NOW()
			WHERE commander_id = $14
			RETURNING commander_id
		`,
			c.NavyID, c.RankID, c.Name, c.Callsign, c.Bio,
			c.PortraitPath, portraitFramingStr,
			indivJSON, squadsJSON, profileJSON, navJSON,
			c.IsEnabled, kitID, c.CommanderID,
		).Scan(&id)
	} else {
		err = Conn.QueryRow(`
			INSERT INTO spa_ai_commanders (
				navy_id, rank_id, name, callsign, bio, portrait_path, portrait_framing_json,
				individual_units, squads, deploy_profile, flagship_nav_config, is_enabled, cosmetic_kit_id, updated_at
			) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11,$12,$13,NOW())
			RETURNING commander_id
		`,
			c.NavyID, c.RankID, c.Name, c.Callsign, c.Bio, c.PortraitPath, portraitFramingStr,
			indivJSON, squadsJSON, profileJSON, navJSON, c.IsEnabled, kitID,
		).Scan(&id)
	}
	if err != nil {
		return 0, err
	}
	if err := LoadLoreAICache(); err != nil {
		return id, fmt.Errorf("saved record %d, but failed to refresh LoreAICache: %w", id, err)
	}
	return id, nil
}

func DeleteSPAAICommander(commanderID int) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	_, err := Conn.Exec(`DELETE FROM spa_ai_commanders WHERE commander_id = $1`, commanderID)
	if err != nil {
		return err
	}
	_ = LoadLoreAICache()
	return nil
}
