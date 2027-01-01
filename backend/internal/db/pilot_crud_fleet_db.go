package db

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"sort"
	"strings"
	"time"

	"space-pirates-arena-server/internal/models"

	"github.com/lib/pq"
)

func isCatalogDoctrineCompatibleWithMacro(
	layer, macroObjective, targetPriority, tacticalManeuver string,
	compatibleMacros []string,
) bool {
	if (layer == "targeting" || layer == "tactical") && len(compatibleMacros) > 0 {
		normMacro := models.NormalizeMacroObjective(macroObjective)
		for _, m := range compatibleMacros {
			if models.NormalizeMacroObjective(m) == normMacro {
				return true
			}
		}
		return false
	}
	if layer == "targeting" {
		return models.IsTargetPriorityCompatibleWithMacro(macroObjective, targetPriority)
	}
	if layer == "tactical" {
		return models.IsTacticalManeuverCompatibleWithMacro(macroObjective, tacticalManeuver)
	}
	return true
}

func normalizeFleetCommanderConfigForSave(src *models.FleetCommanderConfig) string {
	if src == nil {
		return "{}"
	}
	cp := models.CloneFleetCommanderConfig(src)
	if cp.FlagshipOverrides != nil {
		cp.FlagshipOverrides = models.NormalizeFlagshipUnitOverrides(cp.FlagshipOverrides)
	}
	if cp.DeployProfile != nil {
		dp := models.NormalizeAIDeployProfile(*cp.DeployProfile)
		cp.DeployProfile = &dp
	}
	if cp.FlagshipNavConfig != nil {
		nav := models.NormalizeAIFlagshipNavConfig(*cp.FlagshipNavConfig)
		cp.FlagshipNavConfig = &nav
	}
	if len(cp.Squads) > 0 {
		cleaned := make([]models.SPASquadComp, 0, len(cp.Squads))
		usedIDs := make(map[int]bool, 8)
		for _, sq := range cp.Squads {
			units := make([]string, 0, len(sq.Units))
			var pilots []int
			for idx, u := range sq.Units {
				cls := strings.TrimSpace(u)
				if cls == "" {
					continue
				}
				units = append(units, cls)
				if len(sq.PilotIDs) > 0 {
					pid := 0
					if idx < len(sq.PilotIDs) && sq.PilotIDs[idx] > 0 {
						pid = sq.PilotIDs[idx]
					}
					pilots = append(pilots, pid)
				}
				if len(units) >= 5 {
					break
				}
			}
			if len(units) == 0 {
				continue
			}
			sq.Units = units
			sq.PilotIDs = pilots
			if sq.ID < 1 || sq.ID > 8 || usedIDs[sq.ID] {
				assigned := 0
				for cand := 1; cand <= 8; cand++ {
					if !usedIDs[cand] {
						assigned = cand
						break
					}
				}
				if assigned == 0 {
					break
				}
				sq.ID = assigned
			}
			usedIDs[sq.ID] = true
			sq.Name = strings.TrimSpace(sq.Name)
			if sq.Name == "" {
				sq.Name = fmt.Sprintf("Squad %d", sq.ID)
			}
			if !models.IsValidSPASquadFormation(sq.Formation) {
				sq.Formation = "none"
			}
			doc, ref := models.NormalizeSPASquadDoctrine(sq.Doctrine, sq.DoctrineTargetRef)
			sq.Doctrine = doc
			sq.DoctrineTargetRef = ref
			if sq.LeaderSlot < 0 || sq.LeaderSlot >= len(sq.Units) {
				sq.LeaderSlot = 0
			}
			cleaned = append(cleaned, sq)
			if len(cleaned) >= 8 {
				break
			}
		}
		sort.Slice(cleaned, func(i, j int) bool { return cleaned[i].ID < cleaned[j].ID })
		cp.Squads = cleaned
	}
	raw, err := json.Marshal(cp)
	if err != nil || len(raw) == 0 || !json.Valid(raw) {
		return "{}"
	}
	return string(raw)
}

func upsertPilotWithKitInTx(tx *sql.Tx, p *models.PilotProfile) (int, error) {
	p.Slug = strings.TrimSpace(p.Slug)
	p.Name = strings.TrimSpace(p.Name)
	p.RankSlug = strings.TrimSpace(p.RankSlug)
	if p.Slug == "" || p.Name == "" || p.RankSlug == "" {
		return 0, fmt.Errorf("pilot slug, name, and rankSlug are required")
	}

	// Validate rank-driven kit rules (allowed doctrine layers, skills cap <= 4, zero perks on Fleet Commanders)
	var rankAllowedRaw []byte
	if err := tx.QueryRow(`
		SELECT COALESCE(allowed_doctrine_layers, '["base_loop"]'::jsonb)
		  FROM public.spa_pilot_ranks
		 WHERE rank_slug = $1
	`, p.RankSlug).Scan(&rankAllowedRaw); err != nil {
		return 0, fmt.Errorf("unknown rankSlug %q: %w", p.RankSlug, err)
	}
	var allowedLayers []string
	_ = json.Unmarshal(rankAllowedRaw, &allowedLayers)
	allowedSet := make(map[string]bool, len(allowedLayers))
	for _, l := range allowedLayers {
		allowedSet[l] = true
	}

	// Count unique skills (max 4 per pilot)
	uniqueSkills := 0
	seenSkillPre := make(map[int]bool, len(p.SkillIDs))
	for _, id := range p.SkillIDs {
		if id > 0 && !seenSkillPre[id] {
			seenSkillPre[id] = true
			uniqueSkills++
		}
	}
	if uniqueSkills > 4 {
		return 0, fmt.Errorf("pilot %s cannot equip more than 4 skills (got %d)", p.Slug, uniqueSkills)
	}
	if p.IsFleetCommander {
		for _, id := range p.PerkIDs {
			if id > 0 {
				return 0, fmt.Errorf("fleet commander pilot %s cannot equip perks (uses Flagship Moveset overrides instead)", p.Slug)
			}
		}
		p.PerkIDs = []int{}
	}
	type equippedDocMeta struct {
		id               int
		slug             string
		layer            string
		macroObjective   string
		targetPriority   string
		tacticalManeuver string
		compatibleMacros []string
	}
	uniqueDocIDs := make([]int64, 0, len(p.DoctrineIDs))
	seenDocPre := make(map[int]bool, len(p.DoctrineIDs))
	for _, docID := range p.DoctrineIDs {
		if docID > 0 && !seenDocPre[docID] {
			seenDocPre[docID] = true
			uniqueDocIDs = append(uniqueDocIDs, int64(docID))
		}
	}
	docMetaByID := make(map[int]equippedDocMeta, len(uniqueDocIDs))
	if len(uniqueDocIDs) > 0 {
		dRows, err := tx.Query(`
			SELECT doctrine_id, slug, brain_layer, macro_objective, target_priority, tactical_maneuver,
			       COALESCE(compatible_macros, '{}'::text[])
			  FROM public.spa_catalog_doctrines
			 WHERE doctrine_id = ANY($1)
		`, pq.Array(uniqueDocIDs))
		if err != nil {
			return 0, fmt.Errorf("lookup doctrines for pilot %s: %w", p.Slug, err)
		}
		for dRows.Next() {
			var meta equippedDocMeta
			if err := dRows.Scan(&meta.id, &meta.slug, &meta.layer, &meta.macroObjective, &meta.targetPriority, &meta.tacticalManeuver, pq.Array(&meta.compatibleMacros)); err != nil {
				_ = dRows.Close()
				return 0, fmt.Errorf("scan doctrine for pilot %s: %w", p.Slug, err)
			}
			docMetaByID[meta.id] = meta
		}
		if err := dRows.Err(); err != nil {
			_ = dRows.Close()
			return 0, err
		}
		if err := dRows.Close(); err != nil {
			return 0, err
		}
	}
	equippedDocs := make([]equippedDocMeta, 0, len(uniqueDocIDs))
	var selectedMacro *equippedDocMeta
	for _, docID := range p.DoctrineIDs {
		if docID <= 0 {
			continue
		}
		meta, ok := docMetaByID[docID]
		if !ok {
			return 0, fmt.Errorf("unknown doctrine %d for pilot %s: %w", docID, p.Slug, sql.ErrNoRows)
		}
		if !allowedSet[meta.layer] {
			return 0, fmt.Errorf("rank %s cannot equip doctrine %d of layer %q", p.RankSlug, docID, meta.layer)
		}
		equippedDocs = append(equippedDocs, meta)
		if meta.layer == "macro" && selectedMacro == nil {
			mCopy := meta
			selectedMacro = &mCopy
		}
	}
	if selectedMacro != nil {
		for _, meta := range equippedDocs {
			if meta.layer == "targeting" && !isCatalogDoctrineCompatibleWithMacro(meta.layer, selectedMacro.macroObjective, meta.targetPriority, meta.tacticalManeuver, meta.compatibleMacros) {
				return 0, fmt.Errorf(
					"targeting doctrine %q (%s) contradicts macro objective %q on pilot %s",
					meta.slug, meta.targetPriority, selectedMacro.macroObjective, p.Slug,
				)
			}
			if meta.layer == "tactical" && !isCatalogDoctrineCompatibleWithMacro(meta.layer, selectedMacro.macroObjective, meta.targetPriority, meta.tacticalManeuver, meta.compatibleMacros) {
				return 0, fmt.Errorf(
					"tactical doctrine %q (%s) contradicts macro objective %q on pilot %s",
					meta.slug, meta.tacticalManeuver, selectedMacro.macroObjective, p.Slug,
				)
			}
		}
	}
	if strings.TrimSpace(p.FactionSlug) == "" {
		p.FactionSlug = "independent"
	}
	if strings.TrimSpace(p.FormationPlacementPref) == "" {
		p.FormationPlacementPref = "center"
	}

	var prefUnit, auxUnit interface{}
	if s := strings.TrimSpace(p.PreferredUnitClass); s != "" {
		prefUnit = s
	}
	if s := strings.TrimSpace(p.CommandShipAuxUnitClass); s != "" {
		auxUnit = s
	}

	portraitFramingStr := strings.TrimSpace(string(p.PortraitFraming))
	if portraitFramingStr == "" || !json.Valid([]byte(portraitFramingStr)) {
		portraitFramingStr = "{}"
	}

	var kitID sql.NullInt64
	if p.CosmeticKitID > 0 {
		kitID = sql.NullInt64{Int64: int64(p.CosmeticKitID), Valid: true}
	}
	fcConfigStr := normalizeFleetCommanderConfigForSave(p.FleetCommanderConfig)

	var pilotID int
	var err error
	if p.PilotID > 0 {
		// Clear kit join rows first before updating pilot row so rank demotion + new kit works atomically
		if _, err = tx.Exec(`DELETE FROM public.spa_pilot_kit_doctrines WHERE pilot_id = $1`, p.PilotID); err != nil {
			return 0, fmt.Errorf("clear kit doctrines: %w", err)
		}
		if _, err = tx.Exec(`DELETE FROM public.spa_pilot_kit_skills WHERE pilot_id = $1`, p.PilotID); err != nil {
			return 0, fmt.Errorf("clear kit skills: %w", err)
		}
		if _, err = tx.Exec(`DELETE FROM public.spa_pilot_kit_perks WHERE pilot_id = $1`, p.PilotID); err != nil {
			return 0, fmt.Errorf("clear kit perks: %w", err)
		}
		err = tx.QueryRow(`
			UPDATE public.spa_pilots SET
				slug = $1, lore_character_group = $2, name = $3, callsign = $4, bio = $5,
				faction_slug = $6, rank_slug = $7, preferred_unit_class = $8,
				formation_placement_pref = $9, command_ship_aux_cap = $10,
				command_ship_aux_unit_class = $11, portrait_asset_key = $12,
				portrait_framing_json = $13::jsonb,
				background_asset_key = $14, card_frame_color = $15, card_rail_color = $16,
				comms_pack_key = $17, is_starter = $18, is_enabled = $19, cosmetic_kit_id = $20,
				is_fleet_commander = $21, fleet_commander_config = $22::jsonb,
				is_sandbox_active = $23, updated_at = NOW()
			 WHERE pilot_id = $24
			 RETURNING pilot_id
		`, p.Slug, strings.TrimSpace(p.LoreCharacterGroup), p.Name, strings.TrimSpace(p.Callsign), p.Bio,
			strings.TrimSpace(p.FactionSlug), p.RankSlug, prefUnit,
			strings.TrimSpace(p.FormationPlacementPref), p.CommandShipAuxCap,
			auxUnit, strings.TrimSpace(p.PortraitAssetKey), portraitFramingStr,
			strings.TrimSpace(p.BackgroundAssetKey), strings.TrimSpace(p.CardFrameColor), strings.TrimSpace(p.CardRailColor),
			strings.TrimSpace(p.CommsPackKey), p.IsStarter, p.IsEnabled, kitID,
			p.IsFleetCommander, fcConfigStr, p.IsSandboxActive, p.PilotID).Scan(&pilotID)
	} else {
		err = tx.QueryRow(`
			INSERT INTO public.spa_pilots (
				slug, lore_character_group, name, callsign, bio, faction_slug,
				rank_slug, preferred_unit_class, formation_placement_pref,
				command_ship_aux_cap, command_ship_aux_unit_class,
				portrait_asset_key, portrait_framing_json, background_asset_key, card_frame_color, card_rail_color,
				comms_pack_key, is_starter, is_enabled, cosmetic_kit_id,
				is_fleet_commander, fleet_commander_config,
				author_id, is_published, is_sandbox_active, base_id, updated_at
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15,$16,$17,$18,$19,$20,$21,$22::jsonb,$23,$24,$25,$26,NOW())
			RETURNING pilot_id
		`, p.Slug, strings.TrimSpace(p.LoreCharacterGroup), p.Name, strings.TrimSpace(p.Callsign), p.Bio,
			strings.TrimSpace(p.FactionSlug), p.RankSlug, prefUnit,
			strings.TrimSpace(p.FormationPlacementPref), p.CommandShipAuxCap,
			auxUnit, strings.TrimSpace(p.PortraitAssetKey), portraitFramingStr,
			strings.TrimSpace(p.BackgroundAssetKey), strings.TrimSpace(p.CardFrameColor), strings.TrimSpace(p.CardRailColor),
			strings.TrimSpace(p.CommsPackKey), p.IsStarter, p.IsEnabled, kitID,
			p.IsFleetCommander, fcConfigStr,
			p.AuthorID, p.IsPublished, p.IsSandboxActive, p.BaseID).Scan(&pilotID)
	}
	if err != nil {
		return 0, fmt.Errorf("upsert spa_pilots (%s): %w", p.Slug, err)
	}

	// Re-insert ordered kit bindings in batched UNNEST queries (DB triggers enforce min_rank_order <= pilot.rank_order)
	docIDs := make([]int64, 0, len(p.DoctrineIDs))
	docOrders := make([]int64, 0, len(p.DoctrineIDs))
	seenDoc := make(map[int]bool, len(p.DoctrineIDs))
	for i, docID := range p.DoctrineIDs {
		if docID <= 0 || seenDoc[docID] {
			continue
		}
		seenDoc[docID] = true
		docIDs = append(docIDs, int64(docID))
		docOrders = append(docOrders, int64(i))
	}
	if len(docIDs) > 0 {
		if _, err := tx.Exec(`
			INSERT INTO public.spa_pilot_kit_doctrines (pilot_id, doctrine_id, slot_order)
			SELECT $1, doc_id, ord
			  FROM UNNEST($2::int[], $3::int[]) AS t(doc_id, ord)
		`, pilotID, pq.Array(docIDs), pq.Array(docOrders)); err != nil {
			return 0, fmt.Errorf("bind doctrines to pilot %s: %w", p.Slug, err)
		}
	}

	skillIDs := make([]int64, 0, len(p.SkillIDs))
	skillOrders := make([]int64, 0, len(p.SkillIDs))
	seenSkill := make(map[int]bool, len(p.SkillIDs))
	for i, skID := range p.SkillIDs {
		if skID <= 0 || seenSkill[skID] {
			continue
		}
		seenSkill[skID] = true
		skillIDs = append(skillIDs, int64(skID))
		skillOrders = append(skillOrders, int64(i))
	}
	if len(skillIDs) > 0 {
		if _, err := tx.Exec(`
			INSERT INTO public.spa_pilot_kit_skills (pilot_id, skill_id, slot_order)
			SELECT $1, sk_id, ord
			  FROM UNNEST($2::int[], $3::int[]) AS t(sk_id, ord)
		`, pilotID, pq.Array(skillIDs), pq.Array(skillOrders)); err != nil {
			return 0, fmt.Errorf("bind skills to pilot %s: %w", p.Slug, err)
		}
	}

	perkIDs := make([]int64, 0, len(p.PerkIDs))
	perkOrders := make([]int64, 0, len(p.PerkIDs))
	seenPerk := make(map[int]bool, len(p.PerkIDs))
	for i, pkID := range p.PerkIDs {
		if pkID <= 0 || seenPerk[pkID] {
			continue
		}
		seenPerk[pkID] = true
		perkIDs = append(perkIDs, int64(pkID))
		perkOrders = append(perkOrders, int64(i))
	}
	if len(perkIDs) > 0 {
		if _, err := tx.Exec(`
			INSERT INTO public.spa_pilot_kit_perks (pilot_id, perk_id, slot_order)
			SELECT $1, pk_id, ord
			  FROM UNNEST($2::int[], $3::int[]) AS t(pk_id, ord)
		`, pilotID, pq.Array(perkIDs), pq.Array(perkOrders)); err != nil {
			return 0, fmt.Errorf("bind perks to pilot %s: %w", p.Slug, err)
		}
	}

	return pilotID, nil
}

// UpsertPilotWithKit transactionally saves a pilot definition and all its tier-gated kit bindings.
func UpsertPilotWithKit(p *models.PilotProfile) (int, error) {
	if Conn == nil {
		return 0, fmt.Errorf("database connection not initialized")
	}
	tx, err := Conn.Begin()
	if err != nil {
		return 0, fmt.Errorf("begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	pilotID, err := upsertPilotWithKitInTx(tx, p)
	if err != nil {
		return 0, err
	}
	if err := tx.Commit(); err != nil {
		return 0, fmt.Errorf("commit pilot tx: %w", err)
	}
	if err := ReloadPilotCatalogCache(); err != nil {
		return pilotID, err
	}
	return pilotID, nil
}

// UpsertPilotWithKitAndCosmetic atomically creates/updates an inline signature cosmetic kit
// (when inlineKit != nil), binds its ID to the pilot, saves the pilot + doctrine/skill/perk kit,
// and reloads both SPACache cosmetic kits and the PilotCatalog cache.
func UpsertPilotWithKitAndCosmetic(p *models.PilotProfile, inlineKit *models.SPACosmeticKit) (int, *models.SPACosmeticKit, error) {
	if Conn == nil {
		return 0, nil, fmt.Errorf("database connection not initialized")
	}
	tx, err := Conn.Begin()
	if err != nil {
		return 0, nil, fmt.Errorf("begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	var savedKit *models.SPACosmeticKit
	if inlineKit != nil {
		kitPayload := *inlineKit
		if strings.TrimSpace(kitPayload.Slug) == "" && strings.TrimSpace(p.Slug) != "" {
			kitPayload.Slug = strings.TrimSpace(strings.ToLower(p.Slug)) + "_kit"
		}
		if strings.TrimSpace(kitPayload.DisplayName) == "" {
			if strings.TrimSpace(p.Name) != "" {
				kitPayload.DisplayName = strings.TrimSpace(p.Name) + " Signature Kit"
			} else {
				kitPayload.DisplayName = kitPayload.Slug
			}
		}
		targetKitID := kitPayload.ID
		if targetKitID <= 0 && p.CosmeticKitID > 0 {
			targetKitID = p.CosmeticKitID
		}
		var persisted models.SPACosmeticKit
		if targetKitID > 0 {
			if !p.IsPublished {
				var existingSlug string
				var existingPublished bool
				if err := tx.QueryRow(`
					SELECT slug, is_published
					  FROM public.sp_cosmetic_kits
					 WHERE id = $1
				`, targetKitID).Scan(&existingSlug, &existingPublished); err != nil {
					return 0, nil, fmt.Errorf("lookup pilot cosmetic kit %d: %w", targetKitID, err)
				}
				if existingPublished {
					forked := buildDraftCosmeticKitFork(
						kitPayload,
						targetKitID,
						existingSlug,
						p.AuthorID,
						p.IsSandboxActive,
						p.PilotID,
						time.Now().UnixNano(),
					)
					persisted, err = CreateSPACosmeticKitTx(tx, forked)
				} else {
					kitPayload.IsActive = true
					kitPayload.IsSandboxActive = p.IsSandboxActive
					persisted, err = UpdateSPACosmeticKitTx(tx, targetKitID, kitPayload)
				}
			} else {
				kitPayload.IsActive = true
				persisted, err = UpdateSPACosmeticKitTx(tx, targetKitID, kitPayload)
			}
		} else {
			kitPayload.AuthorID = p.AuthorID
			kitPayload.IsPublished = p.IsPublished
			kitPayload.IsSandboxActive = p.IsSandboxActive
			persisted, err = CreateSPACosmeticKitTx(tx, kitPayload)
		}
		if err != nil {
			return 0, nil, fmt.Errorf("upsert pilot cosmetic kit: %w", err)
		}
		p.CosmeticKitID = persisted.ID
		p.CosmeticKitWireID = persisted.WireID
		inlineKit.ID = persisted.ID
		inlineKit.WireID = persisted.WireID
		savedKit = &persisted
	}

	pilotID, err := upsertPilotWithKitInTx(tx, p)
	if err != nil {
		return 0, nil, err
	}
	if err := tx.Commit(); err != nil {
		return 0, nil, fmt.Errorf("commit pilot+cosmetic tx: %w", err)
	}
	if inlineKit != nil {
		if err := ReloadSPACosmeticKitsCache(); err != nil {
			return pilotID, savedKit, fmt.Errorf("saved pilot %d, but cosmetic kits cache reload failed: %w", pilotID, err)
		}
	}
	if err := ReloadPilotCatalogCache(); err != nil {
		return pilotID, savedKit, err
	}
	return pilotID, savedKit, nil
}

// DeletePilot deletes a pilot by ID (fails cleanly if slotted in a player fleet via FK RESTRICT).
func DeletePilot(pilotID int) error {
	if Conn == nil {
		return fmt.Errorf("database connection not initialized")
	}
	if _, err := Conn.Exec(`DELETE FROM public.spa_pilots WHERE pilot_id = $1`, pilotID); err != nil {
		return fmt.Errorf("delete spa_pilots: %w", err)
	}
	if err := ReloadPilotCatalogCache(); err != nil {
		return err
	}
	if err := LoadCampaignCache(); err != nil {
		return fmt.Errorf("deleted pilot %d, but campaign cache reload failed: %w", pilotID, err)
	}
	return nil
}

func upsertPilotEvoEdgeInTx(tx *sql.Tx, e *models.PilotEvoEdge) (int, error) {
	if e.SourcePilotID <= 0 || e.TargetPilotID <= 0 {
		return 0, fmt.Errorf("sourcePilotId and targetPilotId are required")
	}
	if e.SourcePilotID == e.TargetPilotID {
		return 0, fmt.Errorf("pilot cannot evolve into itself")
	}
	if e.DupeCost < 0 {
		return 0, fmt.Errorf("dupeCost must be >= 0")
	}
	costsRaw, err := json.Marshal(e.ResourceCosts)
	if err != nil || e.ResourceCosts == nil {
		costsRaw = []byte("{}")
	}

	var evoID int
	if e.EvoID > 0 {
		err = tx.QueryRow(`
			UPDATE public.spa_pilot_evo_trees SET
				source_pilot_id = $1, target_pilot_id = $2, dupe_cost = $3,
				resource_costs = $4::jsonb, updated_at = NOW()
			 WHERE evo_id = $5
			 RETURNING evo_id
		`, e.SourcePilotID, e.TargetPilotID, e.DupeCost, string(costsRaw), e.EvoID).Scan(&evoID)
	} else {
		err = tx.QueryRow(`
			INSERT INTO public.spa_pilot_evo_trees (
				source_pilot_id, target_pilot_id, dupe_cost, resource_costs, updated_at
			) VALUES ($1,$2,$3,$4::jsonb,NOW())
			ON CONFLICT (source_pilot_id) DO UPDATE SET
				target_pilot_id = EXCLUDED.target_pilot_id,
				dupe_cost       = EXCLUDED.dupe_cost,
				resource_costs  = EXCLUDED.resource_costs,
				updated_at      = NOW()
			RETURNING evo_id
		`, e.SourcePilotID, e.TargetPilotID, e.DupeCost, string(costsRaw)).Scan(&evoID)
	}
	if err != nil {
		return 0, fmt.Errorf("upsert spa_pilot_evo_trees: %w", err)
	}
	return evoID, nil
}

// UpsertPilotEvoEdge saves a linear evolution edge (DB trigger blocks non-evolvable & non-upward edges).
func UpsertPilotEvoEdge(e *models.PilotEvoEdge) (int, error) {
	if Conn == nil {
		return 0, fmt.Errorf("database connection not initialized")
	}
	tx, err := Conn.Begin()
	if err != nil {
		return 0, fmt.Errorf("begin evo tx: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	evoID, err := upsertPilotEvoEdgeInTx(tx, e)
	if err != nil {
		return 0, err
	}
	if err := tx.Commit(); err != nil {
		return 0, fmt.Errorf("commit evo tx: %w", err)
	}
	if err := ReloadPilotCatalogCache(); err != nil {
		return evoID, err
	}
	return evoID, nil
}

// DeletePilotEvoEdge removes a linear evolution edge by evo_id.
func DeletePilotEvoEdge(evoID int) error {
	if Conn == nil {
		return fmt.Errorf("database connection not initialized")
	}
	if _, err := Conn.Exec(`DELETE FROM public.spa_pilot_evo_trees WHERE evo_id = $1`, evoID); err != nil {
		return fmt.Errorf("delete spa_pilot_evo_trees: %w", err)
	}
	return ReloadPilotCatalogCache()
}

// PilotBatchEvoInput allows linking either existing pilot IDs or newly created slugs inside one transaction.
type PilotBatchEvoInput struct {
	EvoID         int            `json:"evoId,omitempty"`
	SourcePilotID int            `json:"sourcePilotId,omitempty"`
	TargetPilotID int            `json:"targetPilotId,omitempty"`
	SourceSlug    string         `json:"sourceSlug,omitempty"`
	TargetSlug    string         `json:"targetSlug,omitempty"`
	DupeCost      int            `json:"dupeCost"`
	ResourceCosts map[string]int `json:"resourceCosts"`
}

// SavePilotBatchTx creates/updates an entire set of pilots (e.g., a 5-rank squad) and their
// linear evolution tree inside a single atomic PostgreSQL transaction.
func SavePilotBatchTx(pilots []models.PilotProfile, evoEdges []PilotBatchEvoInput) ([]int, []int, error) {
	if Conn == nil {
		return nil, nil, fmt.Errorf("database connection not initialized")
	}
	tx, err := Conn.Begin()
	if err != nil {
		return nil, nil, fmt.Errorf("begin batch tx: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	slugToID := make(map[string]int, len(pilots))
	pilotIDs := make([]int, 0, len(pilots))
	for i := range pilots {
		p := pilots[i]
		id, err := upsertPilotWithKitInTx(tx, &p)
		if err != nil {
			return nil, nil, err
		}
		pilotIDs = append(pilotIDs, id)
		slugToID[p.Slug] = id
	}

	resolveSlug := func(slug string) (int, error) {
		slug = strings.TrimSpace(slug)
		if id, ok := slugToID[slug]; ok {
			return id, nil
		}
		var id int
		if err := tx.QueryRow(`SELECT pilot_id FROM public.spa_pilots WHERE slug = $1`, slug).Scan(&id); err != nil {
			return 0, fmt.Errorf("unknown pilot slug %q: %w", slug, err)
		}
		return id, nil
	}

	evoIDs := make([]int, 0, len(evoEdges))
	for _, edgeIn := range evoEdges {
		srcID := edgeIn.SourcePilotID
		tgtID := edgeIn.TargetPilotID
		if srcID <= 0 && strings.TrimSpace(edgeIn.SourceSlug) != "" {
			if srcID, err = resolveSlug(edgeIn.SourceSlug); err != nil {
				return nil, nil, err
			}
		}
		if tgtID <= 0 && strings.TrimSpace(edgeIn.TargetSlug) != "" {
			if tgtID, err = resolveSlug(edgeIn.TargetSlug); err != nil {
				return nil, nil, err
			}
		}
		edge := models.PilotEvoEdge{
			EvoID:         edgeIn.EvoID,
			SourcePilotID: srcID,
			TargetPilotID: tgtID,
			DupeCost:      edgeIn.DupeCost,
			ResourceCosts: edgeIn.ResourceCosts,
		}
		eid, err := upsertPilotEvoEdgeInTx(tx, &edge)
		if err != nil {
			return nil, nil, err
		}
		evoIDs = append(evoIDs, eid)
	}

	if err := tx.Commit(); err != nil {
		return nil, nil, fmt.Errorf("commit batch tx: %w", err)
	}
	if err := ReloadPilotCatalogCache(); err != nil {
		return pilotIDs, evoIDs, err
	}
	return pilotIDs, evoIDs, nil
}

// ValidatePlayerFleetPilots enforces 100% DB-driven 41-slot fleet composition rules against spa_pilot_ranks:
//   - Dedicated Flagship sentinel slot (0,0,0): restricted to Fleet Commander pilots (is_fleet_commander = true, any rank) on 'flagship'
//   - Standard 40-slot AI fleet (2 battalions x 4 squads x 5 ships):
//     - Zero duplicate pilot_ids across all 41 slots
//     - Fleet Commanders may flex-slot into regular battalion bays under their rank's standard caps & rules
//     - Exact per-squad, per-battalion, and per-fleet caps from spa_pilot_ranks (0 or nil = unlimited)
//     - Shared AI Admiral-tier caps across standard fleet slots
//     - Command Ship hulls strictly locked to ranks with can_pilot_command_ship = true
//     - Base/Flagship hulls rejected from battalions 1..2
//
// Returns *models.FleetValidationError containing both fleet-level and per-slot errors when invalid.
func ValidatePlayerFleetPilots(
	slots []models.PlayerFleetPilotSlot,
	cat models.PilotCatalogSnapshot,
	units map[string]models.SPAUnitConfig,
) error {
	valErr := &models.FleetValidationError{
		FleetErrors: make([]string, 0),
		SlotErrors:  make([]models.FleetSlotValidationError, 0),
	}
	addSlotErr := func(s models.PlayerFleetPilotSlot, reason string) {
		valErr.SlotErrors = append(valErr.SlotErrors, models.FleetSlotValidationError{
			BattalionIndex: s.BattalionIndex,
			SquadSlot:      s.SquadSlot,
			ShipIndex:      s.ShipIndex,
			Reason:         reason,
		})
	}
	addFleetErr := func(reason string) {
		valErr.FleetErrors = append(valErr.FleetErrors, reason)
	}

	if len(slots) > 41 {
		addFleetErr(fmt.Sprintf("fleet cannot exceed 41 pilot slots (40 fleet + 1 flagship; got %d)", len(slots)))
	}

	type posKey struct {
		b int16
		q int16
		s int16
	}
	type squadRankKey struct {
		b    int16
		q    int16
		rank string
	}
	type battRankKey struct {
		b    int16
		rank string
	}
	type squadKey struct {
		b int16
		q int16
	}

	seenPos := make(map[posKey]bool, len(slots))
	pilotSlots := make(map[int][]models.PlayerFleetPilotSlot, len(slots))
	squadRankSlots := make(map[squadRankKey][]models.PlayerFleetPilotSlot)
	battRankSlots := make(map[battRankKey][]models.PlayerFleetPilotSlot)
	fleetRankSlots := make(map[string][]models.PlayerFleetPilotSlot)
	admSquadSlots := make(map[squadKey][]models.PlayerFleetPilotSlot)
	admBattSlots := make(map[int16][]models.PlayerFleetPilotSlot)
	admFleetSlots := make([]models.PlayerFleetPilotSlot, 0)

	// Compute shared AI Admiral-tier caps dynamically from spa_pilot_ranks (zero hardcoded constants)
	var admSquadCap, admBattCap, admFleetCap int16
	for _, r := range cat.RanksOrdered {
		if !r.IsAdmiralTier || r.IsFlagshipOnly {
			continue
		}
		if r.MaxPerSquad > admSquadCap {
			admSquadCap = r.MaxPerSquad
		}
		if r.MaxPerBattalion != nil && *r.MaxPerBattalion > admBattCap {
			admBattCap = *r.MaxPerBattalion
		}
		if r.MaxPerFleet != nil && *r.MaxPerFleet > admFleetCap {
			admFleetCap = *r.MaxPerFleet
		}
	}

	for _, slot := range slots {
		isFlagship := slot.IsFlagshipSlot()
		if !isFlagship {
			if slot.BattalionIndex < 1 || slot.BattalionIndex > 2 {
				addSlotErr(slot, fmt.Sprintf("invalid battalionIndex %d (must be 1..2, or 0 for Flagship)", slot.BattalionIndex))
				continue
			}
			if slot.SquadSlot < 1 || slot.SquadSlot > 4 {
				addSlotErr(slot, fmt.Sprintf("invalid squadSlot %d (must be 1..4)", slot.SquadSlot))
				continue
			}
			if slot.ShipIndex < 0 || slot.ShipIndex > 4 {
				addSlotErr(slot, fmt.Sprintf("invalid shipIndex %d (must be 0..4)", slot.ShipIndex))
				continue
			}
		}

		pk := posKey{b: slot.BattalionIndex, q: slot.SquadSlot, s: slot.ShipIndex}
		if seenPos[pk] {
			addSlotErr(slot, fmt.Sprintf("duplicate fleet position B%d-S%d-Ship%d", pk.b, pk.q, pk.s+1))
			continue
		}
		seenPos[pk] = true

		pilotSlots[slot.PilotID] = append(pilotSlots[slot.PilotID], slot)

		unitCfg, unitOK := units[slot.UnitClass]
		if !unitOK || !unitCfg.IsEnabled {
			addSlotErr(slot, fmt.Sprintf("invalid or disabled unit_class %q", slot.UnitClass))
			continue
		}

		pilot, pilotOK := cat.PilotsByID[slot.PilotID]
		if !pilotOK || !pilot.IsEnabled {
			addSlotErr(slot, fmt.Sprintf("unknown or disabled pilot_id %d", slot.PilotID))
			continue
		}
		rank, rankOK := cat.RanksBySlug[pilot.RankSlug]
		if !rankOK {
			addSlotErr(slot, fmt.Sprintf("pilot %d references unknown rank %q", pilot.PilotID, pilot.RankSlug))
			continue
		}

		if isFlagship {
			if slot.UnitClass != "flagship" {
				addSlotErr(slot, fmt.Sprintf("Flagship slot requires unit_class 'flagship' (got %q)", slot.UnitClass))
			}
			if !pilot.IsFleetCommander {
				addSlotErr(slot, fmt.Sprintf("Flagship slot requires a Fleet Commander pilot (got %s)", pilot.Name))
			}
			continue
		}

		// Standard 40-slot battalion fleet rules (Fleet Commanders may flex-slot here under their rank's caps)
		if unitCfg.IsBase || slot.UnitClass == "flagship" {
			addSlotErr(slot, fmt.Sprintf("base or flagship hull %q cannot be slotted into a battalion squad", slot.UnitClass))
		}
		if unitCfg.IsCommandShip && !rank.CanPilotCommandShip {
			addSlotErr(slot, fmt.Sprintf("Command Ship %q requires an Admiral-tier pilot (got %s)", slot.UnitClass, rank.DisplayName))
		}

		srk := squadRankKey{b: pk.b, q: pk.q, rank: rank.RankSlug}
		squadRankSlots[srk] = append(squadRankSlots[srk], slot)

		brk := battRankKey{b: pk.b, rank: rank.RankSlug}
		battRankSlots[brk] = append(battRankSlots[brk], slot)

		fleetRankSlots[rank.RankSlug] = append(fleetRankSlots[rank.RankSlug], slot)

		if rank.IsAdmiralTier {
			sk := squadKey{b: pk.b, q: pk.q}
			admSquadSlots[sk] = append(admSquadSlots[sk], slot)
			admBattSlots[pk.b] = append(admBattSlots[pk.b], slot)
			admFleetSlots = append(admFleetSlots, slot)
		}
	}

	// Duplicate pilot_id across all 41 slots
	for pilotID, list := range pilotSlots {
		if len(list) > 1 {
			msg := fmt.Sprintf("duplicate pilot_id %d assigned to %d slots", pilotID, len(list))
			addFleetErr(msg)
			for _, s := range list {
				addSlotErr(s, "Duplicate pilot: already slotted elsewhere in fleet")
			}
		}
	}

	// Per-squad rank caps (max_per_squad == 0 means unlimited)
	for srk, list := range squadRankSlots {
		rank := cat.RanksBySlug[srk.rank]
		if rank.MaxPerSquad > 0 && len(list) > int(rank.MaxPerSquad) {
			msg := fmt.Sprintf("squad cap exceeded for %s in Battalion %d Squad %d (%d / max %d)",
				rank.DisplayName, srk.b, srk.q, len(list), rank.MaxPerSquad)
			addFleetErr(msg)
			for _, s := range list {
				addSlotErr(s, msg)
			}
		}
	}

	// Per-battalion rank caps (nil or <= 0 means unlimited)
	for brk, list := range battRankSlots {
		rank := cat.RanksBySlug[brk.rank]
		if rank.MaxPerBattalion != nil && *rank.MaxPerBattalion > 0 && len(list) > int(*rank.MaxPerBattalion) {
			msg := fmt.Sprintf("battalion cap exceeded for %s in Battalion %d (%d / max %d)",
				rank.DisplayName, brk.b, len(list), *rank.MaxPerBattalion)
			addFleetErr(msg)
			for _, s := range list {
				addSlotErr(s, msg)
			}
		}
	}

	// Per-fleet rank caps (nil or <= 0 means unlimited)
	for rankSlug, list := range fleetRankSlots {
		rank := cat.RanksBySlug[rankSlug]
		if rank.MaxPerFleet != nil && *rank.MaxPerFleet > 0 && len(list) > int(*rank.MaxPerFleet) {
			msg := fmt.Sprintf("fleet cap exceeded for %s (%d / max %d)",
				rank.DisplayName, len(list), *rank.MaxPerFleet)
			addFleetErr(msg)
			for _, s := range list {
				addSlotErr(s, msg)
			}
		}
	}

	// Shared AI Admiral-tier caps
	if admSquadCap > 0 {
		for sk, list := range admSquadSlots {
			if len(list) > int(admSquadCap) {
				msg := fmt.Sprintf("Admiral-tier squad cap exceeded in Battalion %d Squad %d (%d / max %d)",
					sk.b, sk.q, len(list), admSquadCap)
				addFleetErr(msg)
				for _, s := range list {
					addSlotErr(s, msg)
				}
			}
		}
	}
	if admBattCap > 0 {
		for bn, list := range admBattSlots {
			if len(list) > int(admBattCap) {
				msg := fmt.Sprintf("Admiral-tier battalion cap exceeded in Battalion %d (%d / max %d)",
					bn, len(list), admBattCap)
				addFleetErr(msg)
				for _, s := range list {
					addSlotErr(s, msg)
				}
			}
		}
	}
	if admFleetCap > 0 && len(admFleetSlots) > int(admFleetCap) {
		msg := fmt.Sprintf("Admiral-tier fleet cap exceeded (%d / max %d)", len(admFleetSlots), admFleetCap)
		addFleetErr(msg)
		for _, s := range admFleetSlots {
			addSlotErr(s, msg)
		}
	}

	if valErr.HasErrors() {
		return valErr
	}
	return nil
}

// SavePlayerFleetPilotsTx validates and atomically replaces a player's 40-slot fleet pilot roster.
func SavePlayerFleetPilotsTx(playerID int, slots []models.PlayerFleetPilotSlot) error {
	if Conn == nil {
		return fmt.Errorf("database connection not initialized")
	}
	if playerID <= 0 {
		return fmt.Errorf("invalid playerId")
	}

	snap := SnapshotSPAConfig()
	if err := ValidatePlayerFleetPilots(slots, snap.PilotCatalog, snap.Units); err != nil {
		return err
	}

	tx, err := Conn.Begin()
	if err != nil {
		return fmt.Errorf("begin fleet pilots tx: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	requiredPilotIDs := make([]int, 0, len(slots))
	for _, s := range slots {
		if s.PilotID > 0 {
			requiredPilotIDs = append(requiredPilotIDs, s.PilotID)
		}
	}
	if err := verifyPlayerOwnsPilotsWithQuery(tx, playerID, requiredPilotIDs, snap.PilotCatalog); err != nil {
		return err
	}

	if _, err := tx.Exec(`DELETE FROM public.spa_player_fleet_pilots WHERE player_id = $1`, playerID); err != nil {
		return fmt.Errorf("clear player fleet pilots: %w", err)
	}

	for _, s := range slots {
		if _, err := tx.Exec(`
			INSERT INTO public.spa_player_fleet_pilots (
				player_id, battalion_index, squad_slot, ship_index, unit_class, pilot_id, updated_at
			) VALUES ($1,$2,$3,$4,$5,$6,NOW())
		`, playerID, s.BattalionIndex, s.SquadSlot, s.ShipIndex, s.UnitClass, s.PilotID); err != nil {
			return fmt.Errorf("insert fleet pilot slot B%d-S%d-Ship%d: %w",
				s.BattalionIndex, s.SquadSlot, s.ShipIndex+1, err)
		}
	}

	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit fleet pilots tx: %w", err)
	}
	return nil
}

// ClonePilotToDraft clones a live/existing pilot and its kit bindings into a new unpublished draft owned by authorID.
func ClonePilotToDraft(sourcePilotID int, authorID int) (int, error) {
	if Conn == nil {
		return 0, fmt.Errorf("database connection not initialized")
	}
	src, err := GetPilotByIDFromDB(sourcePilotID)
	if err != nil {
		return 0, err
	}
	draftSlug := buildDraftSlug(src.Slug, authorID, time.Now().Unix()%100000, 64)
	baseRef := sourcePilotID
	authorRef := authorID
	cp := *src
	cp.PilotID = 0
	cp.Slug = draftSlug
	cp.Name = strings.TrimSpace(src.Name) + " (Draft)"
	cp.AuthorID = &authorRef
	cp.IsPublished = false
	cp.IsSandboxActive = false
	cp.BaseID = &baseRef
	return UpsertPilotWithKit(&cp)
}

// SetPilotSandboxActive toggles is_sandbox_active on an unpublished pilot draft.
func SetPilotSandboxActive(pilotID int, active bool) error {
	if Conn == nil {
		return fmt.Errorf("database connection not initialized")
	}
	_, err := Conn.Exec(`
		UPDATE public.spa_pilots
		   SET is_sandbox_active = $1, updated_at = NOW()
		 WHERE pilot_id = $2 AND is_published = FALSE
	`, active, pilotID)
	return err
}

// PublishPilot publishes a draft pilot (admin only):
// - If base_id IS NULL: marks is_published = TRUE, is_sandbox_active = FALSE.
// - If base_id IS NOT NULL: copies all editable fields & kit bindings into the live base_id row
//   (preserving live slug), remaps campaign_missions.enemy_commander_id, deletes the draft row, and reloads SPACache.
func PublishPilot(pilotID int) (int, error) {
	if Conn == nil {
		return 0, fmt.Errorf("database connection not initialized")
	}

	tx, err := Conn.Begin()
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback() }()

	draft, err := getPilotByIDWithQuery(tx, pilotID)
	if err != nil {
		return 0, err
	}

	// Handle any unpublished cosmetic kit attached to this draft pilot inside the same transaction.
	kitPublished := false
	publishedKitID := draft.CosmeticKitID
	draftKitIDToDelete := 0
	if draft.CosmeticKitID > 0 {
		draftKit, err := getSPACosmeticKitByIDWithQuery(tx, draft.CosmeticKitID)
		if err != nil {
			return 0, fmt.Errorf("load draft pilot cosmetic kit %d: %w", draft.CosmeticKitID, err)
		}
		if !draftKit.IsPublished {
			if draftKit.BaseID != nil && *draftKit.BaseID > 0 {
				liveKitID := *draftKit.BaseID
				liveKit, err := getSPACosmeticKitByIDWithQuery(tx, liveKitID)
				if err != nil {
					return 0, fmt.Errorf("base cosmetic kit %d not found: %w", liveKitID, err)
				}
				mergedKit := mergeDraftCosmeticKitIntoLive(draftKit, liveKit)
				if _, err := UpdateSPACosmeticKitTx(tx, liveKitID, mergedKit); err != nil {
					return 0, fmt.Errorf("merge draft cosmetic kit %d -> %d: %w", draftKit.ID, liveKitID, err)
				}
				if _, err := tx.Exec(`
					UPDATE public.sp_cosmetic_kits
					   SET is_published = TRUE, is_sandbox_active = FALSE, updated_at = NOW()
					 WHERE id = $1
				`, liveKitID); err != nil {
					return 0, fmt.Errorf("publish merged cosmetic kit %d: %w", liveKitID, err)
				}
				publishedKitID = liveKitID
				draftKitIDToDelete = draftKit.ID
				kitPublished = true
			} else {
				cleanKitName := strings.TrimSpace(strings.TrimSuffix(draftKit.DisplayName, " (Draft)"))
				if cleanKitName == "" {
					cleanKitName = draftKit.DisplayName
				}
				if _, err := tx.Exec(`
					UPDATE public.sp_cosmetic_kits
					   SET display_name = $1, is_active = TRUE, is_published = TRUE, is_sandbox_active = FALSE, updated_at = NOW()
					 WHERE id = $2
				`, cleanKitName, draftKit.ID); err != nil {
					return 0, fmt.Errorf("promote draft cosmetic kit %d: %w", draftKit.ID, err)
				}
				publishedKitID = draftKit.ID
				kitPublished = true
			}
		}
	}

	cleanName := strings.TrimSuffix(draft.Name, " (Draft)")
	targetID := pilotID
	if draft.BaseID != nil && *draft.BaseID > 0 {
		targetID = *draft.BaseID
		live, err := getPilotByIDWithQuery(tx, targetID)
		if err != nil {
			return 0, fmt.Errorf("base pilot %d not found: %w", targetID, err)
		}
		merged := *draft
		merged.PilotID = targetID
		merged.Slug = live.Slug
		merged.Name = cleanName
		merged.AuthorID = live.AuthorID
		merged.IsPublished = true
		merged.IsSandboxActive = false
		merged.BaseID = nil
		merged.CosmeticKitID = publishedKitID

		if _, err := upsertPilotWithKitInTx(tx, &merged); err != nil {
			return 0, err
		}
		if _, err := tx.Exec(`UPDATE public.spa_pilots SET is_published = TRUE, is_sandbox_active = FALSE, updated_at = NOW() WHERE pilot_id = $1`, targetID); err != nil {
			return 0, err
		}
		if _, err := tx.Exec(`UPDATE public.campaign_missions SET enemy_commander_id = $1 WHERE enemy_commander_id = $2`, targetID, pilotID); err != nil {
			return 0, fmt.Errorf("remap campaign_missions enemy_commander_id %d -> %d: %w", pilotID, targetID, err)
		}
		if _, err := tx.Exec(`UPDATE public.telemetry_barks SET commander_id = $1 WHERE commander_id = $2`, targetID, pilotID); err != nil {
			return 0, fmt.Errorf("remap telemetry_barks commander_id %d -> %d: %w", pilotID, targetID, err)
		}
		if _, err := tx.Exec(`DELETE FROM public.spa_pilots WHERE pilot_id = $1`, pilotID); err != nil {
			return 0, err
		}
	} else {
		var kitRef sql.NullInt64
		if publishedKitID > 0 {
			kitRef = sql.NullInt64{Int64: int64(publishedKitID), Valid: true}
		}
		if _, err := tx.Exec(`
			UPDATE public.spa_pilots
			   SET name = $1, cosmetic_kit_id = $2, is_published = TRUE, is_sandbox_active = FALSE, updated_at = NOW()
			 WHERE pilot_id = $3
		`, cleanName, kitRef, pilotID); err != nil {
			return 0, err
		}
	}

	if draftKitIDToDelete > 0 {
		if _, err := tx.Exec(`UPDATE public.spa_pilots SET cosmetic_kit_id = $1 WHERE cosmetic_kit_id = $2`, publishedKitID, draftKitIDToDelete); err != nil {
			return 0, fmt.Errorf("remap spa_pilots cosmetic_kit_id %d -> %d: %w", draftKitIDToDelete, publishedKitID, err)
		}
		if _, err := tx.Exec(`DELETE FROM public.sp_cosmetic_kits WHERE id = $1`, draftKitIDToDelete); err != nil {
			return 0, fmt.Errorf("delete merged draft cosmetic kit %d: %w", draftKitIDToDelete, err)
		}
	}

	if err := tx.Commit(); err != nil {
		return 0, err
	}
	if kitPublished {
		if err := ReloadSPACosmeticKitsCache(); err != nil {
			return targetID, fmt.Errorf("published pilot %d, but cosmetic kits cache reload failed: %w", targetID, err)
		}
	}
	if err := ReloadPilotCatalogCache(); err != nil {
		return targetID, err
	}
	if err := LoadCampaignCache(); err != nil {
		return targetID, fmt.Errorf("published pilot %d, but campaign cache reload failed: %w", targetID, err)
	}
	return targetID, nil
}

// DeactivatePilot unpublishes a live pilot back to is_published = FALSE and reloads SPACache.
func DeactivatePilot(pilotID int) error {
	if Conn == nil {
		return fmt.Errorf("database connection not initialized")
	}
	if _, err := Conn.Exec(`UPDATE public.spa_pilots SET is_published = FALSE, updated_at = NOW() WHERE pilot_id = $1`, pilotID); err != nil {
		return err
	}
	return ReloadPilotCatalogCache()
}
