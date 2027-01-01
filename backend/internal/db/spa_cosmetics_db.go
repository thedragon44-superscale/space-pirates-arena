package db

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"sort"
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

func clonePlayerCosmeticsSnapshot(src *models.SPAPlayerCosmeticsSnapshot) *models.SPAPlayerCosmeticsSnapshot {
	if src == nil {
		return nil
	}
	cp := &models.SPAPlayerCosmeticsSnapshot{
		PlayerID:       src.PlayerID,
		OwnedWireIDs:   make(map[uint16]bool, len(src.OwnedWireIDs)),
		LoadoutsByUnit: make(map[string]models.SPACosmeticLoadout, len(src.LoadoutsByUnit)),
		LoadedAt:       src.LoadedAt,
	}
	for k, v := range src.OwnedWireIDs {
		cp.OwnedWireIDs[k] = v
	}
	for k, v := range src.LoadoutsByUnit {
		cp.LoadoutsByUnit[k] = v
	}
	return cp
}

func cloneSPACosmeticKit(k models.SPACosmeticKit) models.SPACosmeticKit {
	cp := k
	cp.DraftMeta = cloneDraftMeta(k.DraftMeta)
	return cp
}

// GetPlayerCosmeticsCached returns a deep-cloned copy of a player's cached cosmetics snapshot, if warmed.
func GetPlayerCosmeticsCached(playerID int) (*models.SPAPlayerCosmeticsSnapshot, bool) {
	if playerID <= 0 {
		return nil, false
	}
	SPACache.Mu.RLock()
	defer SPACache.Mu.RUnlock()
	snap := SPACache.PlayerCosmetics[playerID]
	if snap == nil {
		return nil, false
	}
	return clonePlayerCosmeticsSnapshot(snap), true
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
	out := clonePlayerCosmeticsSnapshot(snap)
	SPACache.Mu.Unlock()

	return out, nil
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
	k.id, k.wire_id, k.slug, k.display_name, k.rarity, COALESCE(k.team_faction_key, ''),
	k.primary_hex, k.secondary_hex, k.emissive_hex, k.emissive_gain,
	k.roughness_bias, k.metallic_bias, k.finish_mode, k.pattern_type, COALESCE(k.pattern_key, ''),
	k.pattern_scale, k.anim_speed, k.wear_amount, k.glb_asset_url,
	k.shield_pattern, k.shield_hex_scale, k.shield_pulse_speed, k.shield_fresnel_power, k.shield_impact_hex,
	k.trail_core_hex, k.trail_outer_hex, k.trail_width_scale, k.trail_length_scale, k.trail_style,
	k.proj_core_hex, k.proj_glow_hex, k.tracer_hex, k.muzzle_hex, k.explosion_hex,
	k.card_bg_preset, k.card_bg_hex_1, k.card_bg_hex_2, k.card_overlay_preset, k.card_frame_preset, k.card_foil_intensity,
	COALESCE(k.extended_fx, '{}'::jsonb),
	k.is_active, k.author_id, COALESCE(u.username, ''), k.is_published, k.is_sandbox_active, k.base_id,
	k.created_at, k.updated_at
`

const spCosmeticKitReturningCols = `
	id, wire_id, slug, display_name, rarity, COALESCE(team_faction_key, ''),
	primary_hex, secondary_hex, emissive_hex, emissive_gain,
	roughness_bias, metallic_bias, finish_mode, pattern_type, COALESCE(pattern_key, ''),
	pattern_scale, anim_speed, wear_amount, glb_asset_url,
	shield_pattern, shield_hex_scale, shield_pulse_speed, shield_fresnel_power, shield_impact_hex,
	trail_core_hex, trail_outer_hex, trail_width_scale, trail_length_scale, trail_style,
	proj_core_hex, proj_glow_hex, tracer_hex, muzzle_hex, explosion_hex,
	card_bg_preset, card_bg_hex_1, card_bg_hex_2, card_overlay_preset, card_frame_preset, card_foil_intensity,
	COALESCE(extended_fx, '{}'::jsonb),
	is_active, author_id, ''::text, is_published, is_sandbox_active, base_id,
	created_at, updated_at
`

func scanSPACosmeticKitRow(scan func(dest ...interface{}) error) (models.SPACosmeticKit, error) {
	var k models.SPACosmeticKit
	var wireID int16
	var authorID, baseID sql.NullInt64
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
		&k.IsActive, &authorID, &k.AuthorUsername, &k.IsPublished, &k.IsSandboxActive, &baseID,
		&k.CreatedAt, &k.UpdatedAt,
	)
	if err != nil {
		return k, err
	}
	if authorID.Valid {
		v := int(authorID.Int64)
		k.AuthorID = &v
	}
	if baseID.Valid {
		v := int(baseID.Int64)
		k.BaseID = &v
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
		FROM public.sp_cosmetic_kits k
		LEFT JOIN public.players u ON u.id = k.author_id
		WHERE k.is_active = TRUE AND k.is_published = TRUE
		ORDER BY k.wire_id ASC, k.id ASC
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

// GetSPACosmeticKitsCatalog returns a deep copy of all active cosmetic kits and the monotonic catalog version (zero SQL).
func GetSPACosmeticKitsCatalog() ([]models.SPACosmeticKit, int64) {
	SPACache.Mu.RLock()
	defer SPACache.Mu.RUnlock()
	out := make([]models.SPACosmeticKit, len(SPACache.CosmeticKits))
	for i, k := range SPACache.CosmeticKits {
		out[i] = cloneSPACosmeticKit(k)
	}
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
	if !ok {
		return models.SPACosmeticKit{}, false
	}
	return cloneSPACosmeticKit(kit), true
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
	if k.WireID > math.MaxInt16 {
		return models.SPACosmeticKit{}, fmt.Errorf("cosmetic kit wire_id %d exceeds SMALLINT maximum (%d)", k.WireID, math.MaxInt16)
	}
	if k.WireID == 0 {
		// Serialize next wire_id allocation across concurrent transactions (auto-released on commit/rollback).
		if _, err := tx.Exec(`SELECT pg_advisory_xact_lock(hashtext('sp_cosmetic_kits_wire_id'))`); err != nil {
			return models.SPACosmeticKit{}, fmt.Errorf("lock cosmetic kit wire_id allocator: %w", err)
		}
		var nextWire int64
		if err := tx.QueryRow(`SELECT COALESCE(MAX(wire_id), 0) + 1 FROM public.sp_cosmetic_kits`).Scan(&nextWire); err != nil {
			return models.SPACosmeticKit{}, fmt.Errorf("allocate next cosmetic kit wire_id: %w", err)
		}
		if nextWire <= 0 || nextWire > math.MaxInt16 {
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
			extended_fx, is_active, author_id, is_published, is_sandbox_active, base_id, created_at, updated_at
		) VALUES (
			$1, $2, $3, $4, $5,
			$6, $7, $8, $9,
			$10, $11, $12, $13, $14,
			$15, $16, $17, $18,
			$19, $20, $21, $22, $23,
			$24, $25, $26, $27, $28,
			$29, $30, $31, $32, $33,
			$34, $35, $36, $37, $38, $39,
			$40::jsonb, TRUE, $41, $42, $43, $44, NOW(), NOW()
		)
		RETURNING `+spCosmeticKitReturningCols,
		int16(k.WireID), k.Slug, k.DisplayName, k.Rarity, k.TeamFactionKey,
		k.PrimaryHex, k.SecondaryHex, k.EmissiveHex, k.EmissiveGain,
		k.RoughnessBias, k.MetallicBias, k.FinishMode, k.PatternType, k.PatternKey,
		k.PatternScale, k.AnimSpeed, k.WearAmount, k.GlbAssetURL,
		k.ShieldPattern, k.ShieldHexScale, k.ShieldPulseSpeed, k.ShieldFresnelPower, k.ShieldImpactHex,
		k.TrailCoreHex, k.TrailOuterHex, k.TrailWidthScale, k.TrailLengthScale, k.TrailStyle,
		k.ProjCoreHex, k.ProjGlowHex, k.TracerHex, k.MuzzleHex, k.ExplosionHex,
		k.CardBgPreset, k.CardBgHex1, k.CardBgHex2, k.CardOverlayPreset, k.CardFramePreset, k.CardFoilIntensity,
		string(extJSON), k.AuthorID, k.IsPublished, k.IsSandboxActive, k.BaseID,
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
			extended_fx = $39::jsonb, is_active = $40, is_sandbox_active = $41, updated_at = NOW()
		WHERE id = $42
		RETURNING `+spCosmeticKitReturningCols,
		k.Slug, k.DisplayName, k.Rarity, k.TeamFactionKey,
		k.PrimaryHex, k.SecondaryHex, k.EmissiveHex, k.EmissiveGain,
		k.RoughnessBias, k.MetallicBias, k.FinishMode, k.PatternType, k.PatternKey,
		k.PatternScale, k.AnimSpeed, k.WearAmount, k.GlbAssetURL,
		k.ShieldPattern, k.ShieldHexScale, k.ShieldPulseSpeed, k.ShieldFresnelPower, k.ShieldImpactHex,
		k.TrailCoreHex, k.TrailOuterHex, k.TrailWidthScale, k.TrailLengthScale, k.TrailStyle,
		k.ProjCoreHex, k.ProjGlowHex, k.TracerHex, k.MuzzleHex, k.ExplosionHex,
		k.CardBgPreset, k.CardBgHex1, k.CardBgHex2, k.CardOverlayPreset, k.CardFramePreset, k.CardFoilIntensity,
		string(extJSON), k.IsActive, k.IsSandboxActive, id,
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

func getSPACosmeticKitByIDWithQuery(q sqlQueryer, id int) (models.SPACosmeticKit, error) {
	if q == nil || id <= 0 {
		return models.SPACosmeticKit{}, sql.ErrNoRows
	}
	return scanSPACosmeticKitRow(q.QueryRow(`
		SELECT `+spCosmeticKitSelectCols+`
		FROM public.sp_cosmetic_kits k
		LEFT JOIN public.players u ON u.id = k.author_id
		WHERE k.id = $1
	`, id).Scan)
}

// GetSPACosmeticKitByID fetches any cosmetic kit (live or draft) directly from PostgreSQL.
func GetSPACosmeticKitByID(id int) (models.SPACosmeticKit, error) {
	return getSPACosmeticKitByIDWithQuery(Conn, id)
}

const maxDraftCosmeticKitSlugLen = 96

func buildDraftCosmeticKitFork(
	kitPayload models.SPACosmeticKit,
	liveKitID int,
	liveSlug string,
	authorID *int,
	isSandboxActive bool,
	pilotID int,
	ts int64,
) models.SPACosmeticKit {
	forked := kitPayload
	forked.ID = 0
	forked.WireID = 0
	baseSlug := strings.TrimSpace(strings.ToLower(liveSlug))
	if baseSlug == "" {
		baseSlug = strings.TrimSpace(strings.ToLower(kitPayload.Slug))
	}
	if baseSlug == "" {
		baseSlug = fmt.Sprintf("kit_%d", liveKitID)
	}
	var suffix string
	if pilotID > 0 {
		suffix = fmt.Sprintf("__draft_p%d_%d", pilotID, ts%1000000)
	} else {
		suffix = fmt.Sprintf("__draft_%d", ts%100000000)
	}
	maxBase := maxDraftCosmeticKitSlugLen - len(suffix)
	if maxBase < 1 {
		maxBase = 1
	}
	if len(baseSlug) > maxBase {
		baseSlug = strings.TrimRight(truncateUTF8(baseSlug, maxBase), "_-")
		if baseSlug == "" {
			baseSlug = "kit"
		}
	}
	forked.Slug = baseSlug + suffix
	forked.IsActive = true
	forked.IsPublished = false
	forked.IsSandboxActive = isSandboxActive
	forked.AuthorID = authorID
	baseRef := liveKitID
	forked.BaseID = &baseRef
	return forked
}

func mergeDraftCosmeticKitIntoLive(draft models.SPACosmeticKit, live models.SPACosmeticKit) models.SPACosmeticKit {
	cleanName := strings.TrimSpace(strings.TrimSuffix(draft.DisplayName, " (Draft)"))
	if cleanName == "" {
		cleanName = live.DisplayName
	}
	merged := draft
	merged.ID = live.ID
	merged.WireID = live.WireID
	merged.Slug = live.Slug
	merged.DisplayName = cleanName
	merged.AuthorID = live.AuthorID
	merged.IsActive = true
	merged.IsPublished = true
	merged.IsSandboxActive = false
	merged.BaseID = nil
	return merged
}

// ListSPACosmeticKitsScoped queries public.sp_cosmetic_kits filtered by ContentScopeFilter.
func ListSPACosmeticKitsScoped(filter models.ContentScopeFilter) ([]models.SPACosmeticKit, error) {
	if Conn == nil {
		return nil, errors.New("database connection is nil")
	}
	where := ` WHERE k.is_active = TRUE`
	args := make([]interface{}, 0, 1)
	if filter.IncludeAuthorSandboxID > 0 {
		where += ` AND (k.is_published = TRUE OR (k.is_published = FALSE AND k.is_sandbox_active = TRUE AND k.author_id = $1))`
		args = append(args, filter.IncludeAuthorSandboxID)
	} else if filter.Scope == "drafts" {
		where += ` AND k.is_published = FALSE`
		if filter.AuthorID > 0 {
			where += ` AND k.author_id = $1`
			args = append(args, filter.AuthorID)
		}
	} else {
		where += ` AND k.is_published = TRUE`
	}

	rows, err := Conn.Query(`
		SELECT `+spCosmeticKitSelectCols+`
		FROM public.sp_cosmetic_kits k
		LEFT JOIN public.players u ON u.id = k.author_id
	`+where+` ORDER BY k.wire_id ASC, k.id ASC`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	list := make([]models.SPACosmeticKit, 0)
	for rows.Next() {
		k, err := scanSPACosmeticKitRow(rows.Scan)
		if err != nil {
			return nil, err
		}
		list = append(list, k)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	sort.SliceStable(list, func(i, j int) bool {
		switch filter.SortBy {
		case "name_asc":
			return strings.ToLower(list[i].DisplayName) < strings.ToLower(list[j].DisplayName)
		case "author_asc":
			if strings.ToLower(list[i].AuthorUsername) != strings.ToLower(list[j].AuthorUsername) {
				return strings.ToLower(list[i].AuthorUsername) < strings.ToLower(list[j].AuthorUsername)
			}
			return list[i].ID < list[j].ID
		default:
			if filter.Scope == "drafts" && !list[i].UpdatedAt.Equal(list[j].UpdatedAt) {
				return list[i].UpdatedAt.After(list[j].UpdatedAt)
			}
			return list[i].WireID < list[j].WireID
		}
	})
	return list, nil
}

func CloneSPACosmeticKitToDraft(sourceID int, authorID int) (models.SPACosmeticKit, error) {
	if Conn == nil {
		return models.SPACosmeticKit{}, errors.New("database connection is nil")
	}
	src, err := GetSPACosmeticKitByID(sourceID)
	if err != nil {
		return models.SPACosmeticKit{}, err
	}
	baseRef := sourceID
	authorRef := authorID
	cp := src
	cp.ID = 0
	cp.WireID = 0 // auto-allocate fresh wire_id
	cp.Slug = buildDraftSlug(src.Slug, authorID, time.Now().Unix()%100000, maxDraftCosmeticKitSlugLen)
	cp.DisplayName = strings.TrimSpace(src.DisplayName) + " (Draft)"
	cp.AuthorID = &authorRef
	cp.IsPublished = false
	cp.IsSandboxActive = false
	cp.BaseID = &baseRef
	return CreateSPACosmeticKit(cp)
}

func SetSPACosmeticKitSandboxActive(id int, active bool) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	_, err := Conn.Exec(`UPDATE public.sp_cosmetic_kits SET is_sandbox_active = $1, updated_at = NOW() WHERE id = $2 AND is_published = FALSE`, active, id)
	return err
}

func PublishSPACosmeticKit(id int) (models.SPACosmeticKit, error) {
	if Conn == nil {
		return models.SPACosmeticKit{}, errors.New("database connection is nil")
	}

	tx, err := Conn.Begin()
	if err != nil {
		return models.SPACosmeticKit{}, err
	}
	defer func() { _ = tx.Rollback() }()

	draft, err := getSPACosmeticKitByIDWithQuery(tx, id)
	if err != nil {
		return models.SPACosmeticKit{}, err
	}
	cleanName := strings.TrimSuffix(draft.DisplayName, " (Draft)")

	var result models.SPACosmeticKit
	if draft.BaseID != nil && *draft.BaseID > 0 {
		targetID := *draft.BaseID
		live, err := getSPACosmeticKitByIDWithQuery(tx, targetID)
		if err != nil {
			return models.SPACosmeticKit{}, fmt.Errorf("base cosmetic kit %d not found: %w", targetID, err)
		}
		merged := mergeDraftCosmeticKitIntoLive(draft, live)
		result, err = UpdateSPACosmeticKitTx(tx, targetID, merged)
		if err != nil {
			return models.SPACosmeticKit{}, err
		}
		if _, err := tx.Exec(`UPDATE public.sp_cosmetic_kits SET is_published = TRUE, is_sandbox_active = FALSE, updated_at = NOW() WHERE id = $1`, targetID); err != nil {
			return models.SPACosmeticKit{}, err
		}
		if _, err := tx.Exec(`UPDATE public.spa_pilots SET cosmetic_kit_id = $1 WHERE cosmetic_kit_id = $2`, targetID, id); err != nil {
			return models.SPACosmeticKit{}, fmt.Errorf("remap spa_pilots cosmetic_kit_id %d -> %d: %w", id, targetID, err)
		}
		if _, err := tx.Exec(`DELETE FROM public.sp_cosmetic_kits WHERE id = $1`, id); err != nil {
			return models.SPACosmeticKit{}, err
		}
	} else {
		row := tx.QueryRow(`
			UPDATE public.sp_cosmetic_kits
			   SET display_name = $1, is_active = TRUE, is_published = TRUE, is_sandbox_active = FALSE, updated_at = NOW()
			 WHERE id = $2
			 RETURNING `+spCosmeticKitReturningCols,
			cleanName, id,
		)
		result, err = scanSPACosmeticKitRow(row.Scan)
		if err != nil {
			return models.SPACosmeticKit{}, err
		}
	}

	if err := tx.Commit(); err != nil {
		return models.SPACosmeticKit{}, err
	}
	if err := ReloadSPACosmeticKitsCache(); err != nil {
		return result, fmt.Errorf("published cosmetic kit %d, but cosmetic kits cache reload failed: %w", result.ID, err)
	}
	if err := ReloadPilotCatalogCache(); err != nil {
		return result, fmt.Errorf("published cosmetic kit %d, but pilot catalog cache reload failed: %w", result.ID, err)
	}
	return result, nil
}

func DeactivateSPACosmeticKit(id int) error {
	if Conn == nil {
		return errors.New("database connection is nil")
	}
	if _, err := Conn.Exec(`UPDATE public.sp_cosmetic_kits SET is_published = FALSE, updated_at = NOW() WHERE id = $1`, id); err != nil {
		return err
	}
	return ReloadSPACosmeticKitsCache()
}
