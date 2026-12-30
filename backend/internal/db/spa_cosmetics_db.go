package db

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"space-pirates-arena-server/internal/models"
)

// ============================================================================
// Cosmetics Catalog, Entitlements & Loadout Cache (Migration 027)
// ============================================================================

const DefaultCosmeticLoadoutUnitKey = "__global__"

func querySPACosmeticsCatalog() (
	[]models.SPACosmeticItem,
	map[uint16]models.SPACosmeticItem,
	map[string]models.SPACosmeticItem,
	error,
) {
	if Conn == nil {
		return nil, nil, nil, errors.New("database connection is nil")
	}

	rows, err := Conn.Query(`
		SELECT
			id, slug, wire_id, category, display_name, description, rarity, unit_type,
			price_cents, primary_hex, secondary_hex, emissive_hex, trail_hex, shield_hex,
			glb_asset_url, is_active, sort_order, updated_at
		FROM sp_cosmetic_items
		WHERE is_active = TRUE
		ORDER BY sort_order ASC, id ASC
	`)
	if err != nil {
		return nil, nil, nil, err
	}
	defer rows.Close()

	list := make([]models.SPACosmeticItem, 0, 16)
	byWire := make(map[uint16]models.SPACosmeticItem, 16)
	bySlug := make(map[string]models.SPACosmeticItem, 16)

	for rows.Next() {
		var item models.SPACosmeticItem
		var wireID int16
		if scanErr := rows.Scan(
			&item.ID, &item.Slug, &wireID, &item.Category, &item.DisplayName,
			&item.Description, &item.Rarity, &item.UnitType,
			&item.PriceCents, &item.PrimaryHex, &item.SecondaryHex,
			&item.EmissiveHex, &item.TrailHex, &item.ShieldHex,
			&item.GlbAssetURL, &item.IsActive, &item.SortOrder, &item.UpdatedAt,
		); scanErr != nil {
			return nil, nil, nil, fmt.Errorf("scan sp_cosmetic_items: %w", scanErr)
		}
		if wireID <= 0 {
			continue
		}
		item.WireID = uint16(wireID)
		list = append(list, item)
		byWire[item.WireID] = item
		bySlug[item.Slug] = item
	}
	return list, byWire, bySlug, rows.Err()
}

// ReloadSPACosmeticsCache refreshes active cosmetic catalog definitions in SPACache.
func ReloadSPACosmeticsCache() error {
	list, byWire, bySlug, err := querySPACosmeticsCatalog()
	if err != nil {
		return err
	}
	SPACache.Mu.Lock()
	SPACache.Cosmetics = list
	SPACache.CosmeticsByWireID = byWire
	SPACache.CosmeticsBySlug = bySlug
	SPACache.Mu.Unlock()
	return nil
}

// GetSPACosmeticsCatalog returns a copy of all active cosmetics from SPACache (zero SQL).
func GetSPACosmeticsCatalog() []models.SPACosmeticItem {
	SPACache.Mu.RLock()
	defer SPACache.Mu.RUnlock()
	out := make([]models.SPACosmeticItem, len(SPACache.Cosmetics))
	copy(out, SPACache.Cosmetics)
	return out
}

// GetSPACosmeticByWireID resolves a cosmetic item by its uint16 wire ID in O(1) from SPACache.
func GetSPACosmeticByWireID(wireID uint16) (models.SPACosmeticItem, bool) {
	if wireID == 0 {
		return models.SPACosmeticItem{}, false
	}
	SPACache.Mu.RLock()
	defer SPACache.Mu.RUnlock()
	item, ok := SPACache.CosmeticsByWireID[wireID]
	return item, ok
}

// InvalidatePlayerCosmetics evicts a player's cached entitlements & loadouts from SPACache.
func InvalidatePlayerCosmetics(playerID int) {
	if playerID <= 0 {
		return
	}
	SPACache.Mu.Lock()
	delete(SPACache.PlayerCosmetics, playerID)
	SPACache.Mu.Unlock()
}

// InvalidateAllPlayerCosmetics clears all cached per-player cosmetic snapshots.
func InvalidateAllPlayerCosmetics() {
	SPACache.Mu.Lock()
	SPACache.PlayerCosmetics = make(map[int]*models.SPAPlayerCosmeticsSnapshot)
	SPACache.Mu.Unlock()
}

// WarmPlayerCosmeticsCache loads a player's cosmetic entitlements & equipped loadouts from PostgreSQL
// into SPACache. Call on seat join / HTTP loadout fetch (never inside the 60Hz tick).
func WarmPlayerCosmeticsCache(playerID int) (*models.SPAPlayerCosmeticsSnapshot, error) {
	if playerID <= 0 {
		return nil, errors.New("invalid playerID")
	}
	if Conn == nil {
		return nil, errors.New("database connection is nil")
	}

	snap := &models.SPAPlayerCosmeticsSnapshot{
		PlayerID:       playerID,
		OwnedWireIDs:   make(map[uint16]bool),
		LoadoutsByUnit: make(map[string]models.SPACosmeticLoadout),
		LoadedAt:       time.Now().UTC(),
	}

	entRows, err := Conn.Query(`
		SELECT c.wire_id
		FROM sp_player_cosmetic_entitlements e
		INNER JOIN sp_cosmetic_items c ON c.id = e.cosmetic_id
		WHERE e.player_id = $1 AND c.is_active = TRUE
	`, playerID)
	if err != nil {
		return nil, fmt.Errorf("load player cosmetic entitlements: %w", err)
	}
	defer entRows.Close()
	for entRows.Next() {
		var wireID int16
		if scanErr := entRows.Scan(&wireID); scanErr != nil {
			return nil, fmt.Errorf("scan player cosmetic entitlement: %w", scanErr)
		}
		if wireID > 0 {
			snap.OwnedWireIDs[uint16(wireID)] = true
		}
	}
	if err := entRows.Err(); err != nil {
		return nil, err
	}

	loadoutRows, err := Conn.Query(`
		SELECT unit_type, skin_wire_id, livery_wire_id, trail_wire_id, shield_wire_id
		FROM sp_player_cosmetic_loadouts
		WHERE player_id = $1
	`, playerID)
	if err != nil {
		return nil, fmt.Errorf("load player cosmetic loadouts: %w", err)
	}
	defer loadoutRows.Close()
	for loadoutRows.Next() {
		var unitType string
		var skinID, liveryID, trailID, shieldID int16
		if scanErr := loadoutRows.Scan(&unitType, &skinID, &liveryID, &trailID, &shieldID); scanErr != nil {
			return nil, fmt.Errorf("scan player cosmetic loadout: %w", scanErr)
		}
		lo := models.SPACosmeticLoadout{}
		if skinID > 0 && snap.OwnedWireIDs[uint16(skinID)] {
			lo.SkinWireID = uint16(skinID)
		}
		if liveryID > 0 && snap.OwnedWireIDs[uint16(liveryID)] {
			lo.LiveryWireID = uint16(liveryID)
		}
		if trailID > 0 && snap.OwnedWireIDs[uint16(trailID)] {
			lo.TrailWireID = uint16(trailID)
		}
		if shieldID > 0 && snap.OwnedWireIDs[uint16(shieldID)] {
			lo.ShieldWireID = uint16(shieldID)
		}
		snap.LoadoutsByUnit[unitType] = lo
	}
	if err := loadoutRows.Err(); err != nil {
		return nil, err
	}

	SPACache.Mu.Lock()
	if SPACache.PlayerCosmetics == nil {
		SPACache.PlayerCosmetics = make(map[int]*models.SPAPlayerCosmeticsSnapshot)
	}
	SPACache.PlayerCosmetics[playerID] = snap
	SPACache.Mu.Unlock()

	return snap, nil
}

// PlayerHasCosmeticWireID performs an O(1) in-memory entitlement check against SPACache.
func PlayerHasCosmeticWireID(playerID int, wireID uint16) bool {
	if wireID == 0 {
		return true
	}
	if playerID <= 0 {
		return false
	}
	SPACache.Mu.RLock()
	defer SPACache.Mu.RUnlock()
	snap := SPACache.PlayerCosmetics[playerID]
	if snap == nil {
		return false
	}
	return snap.OwnedWireIDs[wireID]
}

// ResolvePlayerCosmeticLoadout resolves a player's equipped uint16 loadout for a specific unitType
// (overlaying per-unit slots over '__global__' fleet defaults) strictly from in-memory SPACache.
// Safe to call inside the 60Hz tick loop (zero SQL).
func ResolvePlayerCosmeticLoadout(playerID int, unitType string) models.SPACosmeticLoadout {
	if playerID <= 0 {
		return models.SPACosmeticLoadout{}
	}
	SPACache.Mu.RLock()
	defer SPACache.Mu.RUnlock()
	snap := SPACache.PlayerCosmetics[playerID]
	if snap == nil {
		return models.SPACosmeticLoadout{}
	}

	resolved := snap.LoadoutsByUnit[DefaultCosmeticLoadoutUnitKey]
	if unitType != "" && unitType != DefaultCosmeticLoadoutUnitKey {
		if perUnit, ok := snap.LoadoutsByUnit[unitType]; ok {
			if perUnit.SkinWireID != 0 {
				resolved.SkinWireID = perUnit.SkinWireID
			}
			if perUnit.LiveryWireID != 0 {
				resolved.LiveryWireID = perUnit.LiveryWireID
			}
			if perUnit.TrailWireID != 0 {
				resolved.TrailWireID = perUnit.TrailWireID
			}
			if perUnit.ShieldWireID != 0 {
				resolved.ShieldWireID = perUnit.ShieldWireID
			}
		}
	}
	return resolved
}

// GrantPlayerCosmeticEntitlement records an owned cosmetic unlock (BIGINT cents) and invalidates cache.
func GrantPlayerCosmeticEntitlement(playerID int, cosmeticID int, priceCents int64, source string) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	if playerID <= 0 || cosmeticID <= 0 {
		return errors.New("invalid playerID or cosmeticID")
	}
	if priceCents < 0 {
		return errors.New("priceCents cannot be negative")
	}
	src := strings.TrimSpace(source)
	if src == "" {
		src = "store"
	}
	_, err := Conn.Exec(`
		INSERT INTO sp_player_cosmetic_entitlements (player_id, cosmetic_id, purchase_price_cents, source, acquired_at)
		VALUES ($1, $2, $3, $4, NOW())
		ON CONFLICT (player_id, cosmetic_id) DO NOTHING
	`, playerID, cosmeticID, priceCents, src)
	if err != nil {
		return err
	}
	InvalidatePlayerCosmetics(playerID)
	return nil
}

// UpsertPlayerCosmeticLoadout validates ownership of every non-zero wire ID and persists the loadout.
func UpsertPlayerCosmeticLoadout(playerID int, unitType string, loadout models.SPACosmeticLoadout) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	if playerID <= 0 {
		return errors.New("invalid playerID")
	}
	targetUnit := strings.TrimSpace(unitType)
	if targetUnit == "" {
		targetUnit = DefaultCosmeticLoadoutUnitKey
	}

	snap, err := WarmPlayerCosmeticsCache(playerID)
	if err != nil {
		return err
	}

	slots := []struct {
		wireID   uint16
		category string
	}{
		{loadout.SkinWireID, "skin"},
		{loadout.LiveryWireID, "livery"},
		{loadout.TrailWireID, "trail"},
		{loadout.ShieldWireID, "shield"},
	}

	SPACache.Mu.RLock()
	for _, s := range slots {
		if s.wireID == 0 {
			continue
		}
		if !snap.OwnedWireIDs[s.wireID] {
			SPACache.Mu.RUnlock()
			return fmt.Errorf("player %d does not own cosmetic wire_id %d", playerID, s.wireID)
		}
		item, ok := SPACache.CosmeticsByWireID[s.wireID]
		if !ok || item.Category != s.category {
			SPACache.Mu.RUnlock()
			return fmt.Errorf("cosmetic wire_id %d is not a valid %s", s.wireID, s.category)
		}
		if item.UnitType != "" && targetUnit != DefaultCosmeticLoadoutUnitKey && item.UnitType != targetUnit {
			SPACache.Mu.RUnlock()
			return fmt.Errorf("cosmetic wire_id %d is restricted to unit_type %q", s.wireID, item.UnitType)
		}
	}
	SPACache.Mu.RUnlock()

	_, err = Conn.Exec(`
		INSERT INTO sp_player_cosmetic_loadouts (
			player_id, unit_type, skin_wire_id, livery_wire_id, trail_wire_id, shield_wire_id, updated_at
		) VALUES ($1, $2, $3, $4, $5, $6, NOW())
		ON CONFLICT (player_id, unit_type)
		DO UPDATE SET
			skin_wire_id = EXCLUDED.skin_wire_id,
			livery_wire_id = EXCLUDED.livery_wire_id,
			trail_wire_id = EXCLUDED.trail_wire_id,
			shield_wire_id = EXCLUDED.shield_wire_id,
			updated_at = NOW()
	`, playerID, targetUnit, int16(loadout.SkinWireID), int16(loadout.LiveryWireID), int16(loadout.TrailWireID), int16(loadout.ShieldWireID))
	if err != nil {
		return err
	}
	InvalidatePlayerCosmetics(playerID)
	return nil
}

// ============================================================================
// Pilot-Bound Signature Cosmetic Kits (sp_cosmetic_kits, Migration 044)
// ============================================================================

const spCosmeticKitSelectCols = `
	id, wire_id, slug, display_name, rarity, COALESCE(team_faction_key, ''),
	primary_hex, secondary_hex, emissive_hex, emissive_gain,
	roughness_bias, metallic_bias, finish_mode, pattern_type, COALESCE(pattern_key, ''),
	pattern_scale, anim_speed, wear_amount, glb_asset_url,
	shield_pattern, shield_hex_scale, shield_pulse_speed, shield_fresnel_power, shield_impact_hex,
	trail_core_hex, trail_outer_hex, trail_width_scale, trail_length_scale, trail_style,
	proj_core_hex, proj_glow_hex, tracer_hex, muzzle_hex, explosion_hex,
	card_bg_preset, card_bg_hex_1, card_bg_hex_2, card_overlay_preset, card_frame_preset, card_foil_intensity,
	COALESCE(extended_fx, '{}'::jsonb),
	is_active, created_at, updated_at
`

func scanSPACosmeticKitRow(scan func(dest ...interface{}) error) (models.SPACosmeticKit, error) {
	var k models.SPACosmeticKit
	var wireID int16
	var extRaw []byte
	err := scan(
		&k.ID, &wireID, &k.Slug, &k.DisplayName, &k.Rarity, &k.TeamFactionKey,
		&k.PrimaryHex, &k.SecondaryHex, &k.EmissiveHex, &k.EmissiveGain,
		&k.RoughnessBias, &k.MetallicBias, &k.FinishMode, &k.PatternType, &k.PatternKey,
		&k.PatternScale, &k.AnimSpeed, &k.WearAmount, &k.GlbAssetURL,
		&k.ShieldPattern, &k.ShieldHexScale, &k.ShieldPulseSpeed, &k.ShieldFresnelPower, &k.ShieldImpactHex,
		&k.TrailCoreHex, &k.TrailOuterHex, &k.TrailWidthScale, &k.TrailLengthScale, &k.TrailStyle,
		&k.ProjCoreHex, &k.ProjGlowHex, &k.TracerHex, &k.MuzzleHex, &k.ExplosionHex,
		&k.CardBgPreset, &k.CardBgHex1, &k.CardBgHex2, &k.CardOverlayPreset, &k.CardFramePreset, &k.CardFoilIntensity,
		&extRaw,
		&k.IsActive, &k.CreatedAt, &k.UpdatedAt,
	)
	if err != nil {
		return k, err
	}
	if wireID > 0 {
		k.WireID = uint16(wireID)
	}
	k.PatternType, k.PatternKey = models.ResolveSPACosmeticPattern(k.PatternType, k.PatternKey)
	k.ExtendedFX = models.DefaultSPACosmeticKitExtendedFX()
	if len(extRaw) > 0 {
		_ = json.Unmarshal(extRaw, &k.ExtendedFX)
	}
	k.ExtendedFX = models.NormalizeSPACosmeticKitExtendedFX(k.ExtendedFX)
	return k, nil
}

func querySPACosmeticKitsCatalog() (
	[]models.SPACosmeticKit,
	map[uint16]models.SPACosmeticKit,
	map[int]models.SPACosmeticKit,
	error,
) {
	if Conn == nil {
		return nil, nil, nil, errors.New("database connection is nil")
	}
	rows, err := Conn.Query(`
		SELECT ` + spCosmeticKitSelectCols + `
		FROM public.sp_cosmetic_kits
		WHERE is_active = TRUE
		ORDER BY wire_id ASC, id ASC
	`)
	if err != nil {
		return nil, nil, nil, err
	}
	defer rows.Close()

	list := make([]models.SPACosmeticKit, 0, 16)
	byWire := make(map[uint16]models.SPACosmeticKit, 16)
	byID := make(map[int]models.SPACosmeticKit, 16)

	for rows.Next() {
		k, scanErr := scanSPACosmeticKitRow(rows.Scan)
		if scanErr != nil {
			return nil, nil, nil, fmt.Errorf("scan sp_cosmetic_kits: %w", scanErr)
		}
		if k.WireID == 0 {
			continue
		}
		list = append(list, k)
		byWire[k.WireID] = k
		byID[k.ID] = k
	}
	return list, byWire, byID, rows.Err()
}

// ReloadSPACosmeticKitsCache refreshes active pilot cosmetic kits in SPACache, increments
// CosmeticCatalogVersion, and syncs cached pilot & AI commander CosmeticKitWireID references.
func ReloadSPACosmeticKitsCache() error {
	list, byWire, byID, err := querySPACosmeticKitsCatalog()
	if err != nil {
		return err
	}
	SPACache.Mu.Lock()
	SPACache.CosmeticKits = list
	SPACache.CosmeticKitsByWireID = byWire
	SPACache.CosmeticKitsByID = byID
	SPACache.CosmeticCatalogVersion++
	for pid, p := range SPACache.PilotCatalog.PilotsByID {
		if p.CosmeticKitID > 0 {
			if kit, ok := byID[p.CosmeticKitID]; ok && kit.IsActive {
				p.CosmeticKitWireID = kit.WireID
			} else {
				p.CosmeticKitWireID = 0
			}
			SPACache.PilotCatalog.PilotsByID[pid] = p
		}
	}
	SPACache.Mu.Unlock()

	// Sync LoreAICache commander wire IDs under a separate lock (no nested lock acquisition).
	LoreAICache.Mu.Lock()
	for i := range LoreAICache.Commanders {
		c := &LoreAICache.Commanders[i]
		if c.CosmeticKitID > 0 {
			if kit, ok := byID[c.CosmeticKitID]; ok && kit.IsActive {
				c.CosmeticKitWireID = kit.WireID
			} else {
				c.CosmeticKitWireID = 0
			}
			LoreAICache.CommanderByID[c.CommanderID] = *c
		}
	}
	LoreAICache.Mu.Unlock()
	return nil
}

// GetSPACosmeticKitsCatalog returns a copy of all active cosmetic kits and the monotonic catalog version (zero SQL).
func GetSPACosmeticKitsCatalog() ([]models.SPACosmeticKit, int64) {
	SPACache.Mu.RLock()
	defer SPACache.Mu.RUnlock()
	out := make([]models.SPACosmeticKit, len(SPACache.CosmeticKits))
	copy(out, SPACache.CosmeticKits)
	return out, SPACache.CosmeticCatalogVersion
}

// GetSPACosmeticKitByWireID resolves a cosmetic kit by its uint16 wire ID in O(1) from SPACache.
func GetSPACosmeticKitByWireID(wireID uint16) (models.SPACosmeticKit, bool) {
	if wireID == 0 {
		return models.SPACosmeticKit{}, false
	}
	SPACache.Mu.RLock()
	defer SPACache.Mu.RUnlock()
	kit, ok := SPACache.CosmeticKitsByWireID[wireID]
	return kit, ok
}

// ResolveUnitCosmeticKitWireID resolves the uint16 cosmetic kit wire ID for a 60Hz arena unit
// strictly from in-memory caches (zero SQL, deadlock-free lock order):
//  1. Slotted pilot's signature kit (pilotID > 0)
//  2. Fallback to seat AI commander's signature kit (aiCommanderID > 0)
//  3. 0 (default hull / FX)
func ResolveUnitCosmeticKitWireID(pilotID int, aiCommanderID int) uint16 {
	return ResolveFleetUnitCosmeticKitWireID(0, pilotID, aiCommanderID)
}

func resolvePilotCosmeticKitWireIDLocked(pilotID int, requireFleetCommander bool) uint16 {
	if pilotID <= 0 {
		return 0
	}
	p, ok := SPACache.PilotCatalog.PilotsByID[pilotID]
	if !ok || !p.IsEnabled {
		return 0
	}
	if requireFleetCommander && !p.IsFleetCommander {
		return 0
	}
	if p.CosmeticKitID > 0 {
		if kit, exists := SPACache.CosmeticKitsByID[p.CosmeticKitID]; exists && kit.IsActive && kit.WireID > 0 {
			return kit.WireID
		}
	}
	if p.CosmeticKitWireID > 0 {
		if kit, exists := SPACache.CosmeticKitsByWireID[p.CosmeticKitWireID]; exists && kit.IsActive {
			return p.CosmeticKitWireID
		}
	}
	return 0
}

// ResolveFleetUnitCosmeticKitWireID implements the 3-tier fleet cosmetic cascade:
//  1. Priority 1 — Fleet Commander Override: slotted Flagship Fleet Commander's active cosmetic kit overrides the entire fleet.
//  2. Priority 2 — Individual Pilot Fallback: ship's own slotted pilot's active cosmetic kit.
//  3. Priority 3 — AI Fleet Commander Fallback: seat AI commander pilot's active cosmetic kit (or legacy LoreAI fallback) or 0.
func ResolveFleetUnitCosmeticKitWireID(flagshipPilotID int, pilotID int, aiCommanderID int) uint16 {
	if flagshipPilotID > 0 || pilotID > 0 || aiCommanderID > 0 {
		SPACache.Mu.RLock()
		if flagshipPilotID > 0 {
			if wireID := resolvePilotCosmeticKitWireIDLocked(flagshipPilotID, true); wireID != 0 {
				SPACache.Mu.RUnlock()
				return wireID
			}
		}
		if pilotID > 0 {
			if wireID := resolvePilotCosmeticKitWireIDLocked(pilotID, false); wireID != 0 {
				SPACache.Mu.RUnlock()
				return wireID
			}
		}
		if aiCommanderID > 0 {
			if wireID := resolvePilotCosmeticKitWireIDLocked(aiCommanderID, true); wireID != 0 {
				SPACache.Mu.RUnlock()
				return wireID
			}
		}
		SPACache.Mu.RUnlock()
	}

	if aiCommanderID > 0 {
		LoreAICache.Mu.RLock()
		cmd, ok := LoreAICache.CommanderByID[aiCommanderID]
		LoreAICache.Mu.RUnlock()
		if ok && (cmd.CosmeticKitID > 0 || cmd.CosmeticKitWireID > 0) {
			SPACache.Mu.RLock()
			defer SPACache.Mu.RUnlock()
			if cmd.CosmeticKitID > 0 {
				if kit, exists := SPACache.CosmeticKitsByID[cmd.CosmeticKitID]; exists && kit.IsActive && kit.WireID > 0 {
					return kit.WireID
				}
			}
			if cmd.CosmeticKitWireID > 0 {
				if kit, exists := SPACache.CosmeticKitsByWireID[cmd.CosmeticKitWireID]; exists && kit.IsActive {
					return kit.WireID
				}
			}
		}
	}

	return 0
}

// CreateSPACosmeticKit inserts a new sp_cosmetic_kits row (auto-assigning next wire_id if 0)
// and reloads SPACache.
func CreateSPACosmeticKit(k models.SPACosmeticKit) (models.SPACosmeticKit, error) {
	if Conn == nil {
		return models.SPACosmeticKit{}, errors.New("database connection is nil")
	}
	tx, err := Conn.Begin()
	if err != nil {
		return models.SPACosmeticKit{}, err
	}
	defer func() { _ = tx.Rollback() }()

	created, err := CreateSPACosmeticKitTx(tx, k)
	if err != nil {
		return models.SPACosmeticKit{}, err
	}
	if err := tx.Commit(); err != nil {
		return models.SPACosmeticKit{}, err
	}
	if err := ReloadSPACosmeticKitsCache(); err != nil {
		return created, fmt.Errorf("created cosmetic kit %d, but cache reload failed: %w", created.ID, err)
	}
	return created, nil
}

// CreateSPACosmeticKitTx inserts a new sp_cosmetic_kits row inside an existing SQL transaction.
func CreateSPACosmeticKitTx(tx *sql.Tx, k models.SPACosmeticKit) (models.SPACosmeticKit, error) {
	k = models.NormalizeSPACosmeticKit(k)
	if k.Slug == "" {
		return models.SPACosmeticKit{}, errors.New("cosmetic kit slug is required")
	}
	if k.DisplayName == "" {
		k.DisplayName = k.Slug
	}
	if k.WireID == 0 {
		var nextWire int16
		if err := tx.QueryRow(`SELECT COALESCE(MAX(wire_id), 0) + 1 FROM public.sp_cosmetic_kits`).Scan(&nextWire); err != nil {
			return models.SPACosmeticKit{}, fmt.Errorf("allocate next cosmetic kit wire_id: %w", err)
		}
		if nextWire <= 0 {
			return models.SPACosmeticKit{}, errors.New("cosmetic kit wire_id space exhausted")
		}
		k.WireID = uint16(nextWire)
	}
	k.IsActive = true

	extJSON, err := json.Marshal(k.ExtendedFX)
	if err != nil {
		return models.SPACosmeticKit{}, err
	}

	row := tx.QueryRow(`
		INSERT INTO public.sp_cosmetic_kits (
			wire_id, slug, display_name, rarity, team_faction_key,
			primary_hex, secondary_hex, emissive_hex, emissive_gain,
			roughness_bias, metallic_bias, finish_mode, pattern_type, pattern_key,
			pattern_scale, anim_speed, wear_amount, glb_asset_url,
			shield_pattern, shield_hex_scale, shield_pulse_speed, shield_fresnel_power, shield_impact_hex,
			trail_core_hex, trail_outer_hex, trail_width_scale, trail_length_scale, trail_style,
			proj_core_hex, proj_glow_hex, tracer_hex, muzzle_hex, explosion_hex,
			card_bg_preset, card_bg_hex_1, card_bg_hex_2, card_overlay_preset, card_frame_preset, card_foil_intensity,
			extended_fx, is_active, created_at, updated_at
		) VALUES (
			$1, $2, $3, $4, $5,
			$6, $7, $8, $9,
			$10, $11, $12, $13, $14,
			$15, $16, $17, $18,
			$19, $20, $21, $22, $23,
			$24, $25, $26, $27, $28,
			$29, $30, $31, $32, $33,
			$34, $35, $36, $37, $38, $39,
			$40::jsonb, TRUE, NOW(), NOW()
		)
		RETURNING `+spCosmeticKitSelectCols,
		int16(k.WireID), k.Slug, k.DisplayName, k.Rarity, k.TeamFactionKey,
		k.PrimaryHex, k.SecondaryHex, k.EmissiveHex, k.EmissiveGain,
		k.RoughnessBias, k.MetallicBias, k.FinishMode, k.PatternType, k.PatternKey,
		k.PatternScale, k.AnimSpeed, k.WearAmount, k.GlbAssetURL,
		k.ShieldPattern, k.ShieldHexScale, k.ShieldPulseSpeed, k.ShieldFresnelPower, k.ShieldImpactHex,
		k.TrailCoreHex, k.TrailOuterHex, k.TrailWidthScale, k.TrailLengthScale, k.TrailStyle,
		k.ProjCoreHex, k.ProjGlowHex, k.TracerHex, k.MuzzleHex, k.ExplosionHex,
		k.CardBgPreset, k.CardBgHex1, k.CardBgHex2, k.CardOverlayPreset, k.CardFramePreset, k.CardFoilIntensity,
		string(extJSON),
	)
	return scanSPACosmeticKitRow(row.Scan)
}

// UpdateSPACosmeticKit updates an existing sp_cosmetic_kits row by ID and reloads SPACache.
func UpdateSPACosmeticKit(id int, k models.SPACosmeticKit) (models.SPACosmeticKit, error) {
	if Conn == nil {
		return models.SPACosmeticKit{}, errors.New("database connection is nil")
	}
	tx, err := Conn.Begin()
	if err != nil {
		return models.SPACosmeticKit{}, err
	}
	defer func() { _ = tx.Rollback() }()

	updated, err := UpdateSPACosmeticKitTx(tx, id, k)
	if err != nil {
		return models.SPACosmeticKit{}, err
	}
	if err := tx.Commit(); err != nil {
		return models.SPACosmeticKit{}, err
	}
	if err := ReloadSPACosmeticKitsCache(); err != nil {
		return updated, fmt.Errorf("updated cosmetic kit %d, but cache reload failed: %w", id, err)
	}
	return updated, nil
}

// UpdateSPACosmeticKitTx updates an existing sp_cosmetic_kits row inside an existing SQL transaction.
func UpdateSPACosmeticKitTx(tx *sql.Tx, id int, k models.SPACosmeticKit) (models.SPACosmeticKit, error) {
	if id <= 0 {
		return models.SPACosmeticKit{}, errors.New("invalid cosmetic kit id")
	}
	k = models.NormalizeSPACosmeticKit(k)
	if k.Slug == "" {
		return models.SPACosmeticKit{}, errors.New("cosmetic kit slug is required")
	}
	if k.DisplayName == "" {
		k.DisplayName = k.Slug
	}
	extJSON, err := json.Marshal(k.ExtendedFX)
	if err != nil {
		return models.SPACosmeticKit{}, err
	}
	row := tx.QueryRow(`
		UPDATE public.sp_cosmetic_kits SET
			slug = $1, display_name = $2, rarity = $3, team_faction_key = $4,
			primary_hex = $5, secondary_hex = $6, emissive_hex = $7, emissive_gain = $8,
			roughness_bias = $9, metallic_bias = $10, finish_mode = $11, pattern_type = $12, pattern_key = $13,
			pattern_scale = $14, anim_speed = $15, wear_amount = $16, glb_asset_url = $17,
			shield_pattern = $18, shield_hex_scale = $19, shield_pulse_speed = $20, shield_fresnel_power = $21, shield_impact_hex = $22,
			trail_core_hex = $23, trail_outer_hex = $24, trail_width_scale = $25, trail_length_scale = $26, trail_style = $27,
			proj_core_hex = $28, proj_glow_hex = $29, tracer_hex = $30, muzzle_hex = $31, explosion_hex = $32,
			card_bg_preset = $33, card_bg_hex_1 = $34, card_bg_hex_2 = $35, card_overlay_preset = $36, card_frame_preset = $37, card_foil_intensity = $38,
			extended_fx = $39::jsonb, is_active = $40, updated_at = NOW()
		WHERE id = $41
		RETURNING `+spCosmeticKitSelectCols,
		k.Slug, k.DisplayName, k.Rarity, k.TeamFactionKey,
		k.PrimaryHex, k.SecondaryHex, k.EmissiveHex, k.EmissiveGain,
		k.RoughnessBias, k.MetallicBias, k.FinishMode, k.PatternType, k.PatternKey,
		k.PatternScale, k.AnimSpeed, k.WearAmount, k.GlbAssetURL,
		k.ShieldPattern, k.ShieldHexScale, k.ShieldPulseSpeed, k.ShieldFresnelPower, k.ShieldImpactHex,
		k.TrailCoreHex, k.TrailOuterHex, k.TrailWidthScale, k.TrailLengthScale, k.TrailStyle,
		k.ProjCoreHex, k.ProjGlowHex, k.TracerHex, k.MuzzleHex, k.ExplosionHex,
		k.CardBgPreset, k.CardBgHex1, k.CardBgHex2, k.CardOverlayPreset, k.CardFramePreset, k.CardFoilIntensity,
		string(extJSON), k.IsActive, id,
	)
	return scanSPACosmeticKitRow(row.Scan)
}

// DeleteSPACosmeticKit soft-deactivates (or hard-deletes when hardDelete=true) a cosmetic kit
// and reloads SPACache.
func DeleteSPACosmeticKit(id int, hardDelete bool) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	if id <= 0 {
		return errors.New("invalid cosmetic kit id")
	}
	var res sql.Result
	var err error
	if hardDelete {
		res, err = Conn.Exec(`DELETE FROM public.sp_cosmetic_kits WHERE id = $1`, id)
	} else {
		res, err = Conn.Exec(`UPDATE public.sp_cosmetic_kits SET is_active = FALSE, updated_at = NOW() WHERE id = $1`, id)
	}
	if err != nil {
		return err
	}
	if n, raErr := res.RowsAffected(); raErr == nil && n == 0 {
		return sql.ErrNoRows
	}
	return ReloadSPACosmeticKitsCache()
}
