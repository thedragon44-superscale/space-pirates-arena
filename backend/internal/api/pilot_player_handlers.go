package api

import (
	"encoding/json"
	"errors"
	"net/http"
	"sort"

	"space-pirates-arena-server/internal/db"
	"space-pirates-arena-server/internal/models"
)

// GetPilotCatalogHandler serves GET /api/arena/sp/pilots/catalog with enabled DB-driven
// pilot ranks, doctrines, skills, perks, pilots, and linear evolution trees for players.
func GetPilotCatalogHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	cat := db.SnapshotPilotCatalog()

	doctrines := make([]models.CatalogDoctrine, 0, len(cat.DoctrinesByID))
	droneFallbacksBySlug := make(map[string]models.CatalogDoctrine)
	for _, d := range cat.DoctrinesByID {
		if !d.IsEnabled {
			continue
		}
		if d.IsDroneFallback {
			if d.Slug != "" {
				droneFallbacksBySlug[d.Slug] = d
			}
			continue
		}
		doctrines = append(doctrines, d)
	}
	sort.Slice(doctrines, func(i, j int) bool {
		if doctrines[i].MinRankOrder != doctrines[j].MinRankOrder {
			return doctrines[i].MinRankOrder < doctrines[j].MinRankOrder
		}
		return doctrines[i].DoctrineID < doctrines[j].DoctrineID
	})

	skills := make([]models.CatalogSkill, 0, len(cat.SkillsByID))
	for _, s := range cat.SkillsByID {
		if s.IsEnabled {
			skills = append(skills, s)
		}
	}
	sort.Slice(skills, func(i, j int) bool {
		if skills[i].MinRankOrder != skills[j].MinRankOrder {
			return skills[i].MinRankOrder < skills[j].MinRankOrder
		}
		return skills[i].SkillID < skills[j].SkillID
	})

	perks := make([]models.CatalogPerk, 0, len(cat.PerksByID))
	for _, p := range cat.PerksByID {
		if p.IsEnabled {
			perks = append(perks, p)
		}
	}
	sort.Slice(perks, func(i, j int) bool {
		if perks[i].MinRankOrder != perks[j].MinRankOrder {
			return perks[i].MinRankOrder < perks[j].MinRankOrder
		}
		return perks[i].PerkID < perks[j].PerkID
	})

	pilots := make([]models.PilotProfile, 0, len(cat.PilotsByID))
	for _, p := range cat.PilotsByID {
		if p.IsEnabled {
			pilots = append(pilots, p)
		}
	}
	sort.Slice(pilots, func(i, j int) bool {
		return pilots[i].PilotID < pilots[j].PilotID
	})

	loreSnap := db.SnapshotLoreAI(true)

	writeETagJSON(w, r, map[string]interface{}{
		"ranks":                 cat.RanksOrdered,
		"doctrines":             doctrines,
		"ensignDefaultsByLayer": cat.EnsignDefaultsByLayer,
		"droneFallbacksBySlug":  droneFallbacksBySlug,
		"skills":                skills,
		"perks":                 perks,
		"pilots":                pilots,
		"evoEdges":              cat.EvoEdges,
		"factions":              loreSnap.Nations,
		"unitModifierRegistry":  models.GetUnitStatModifierRegistry(),
	})
}

// PlayerFleetPilotsHandler serves GET / POST / PUT /api/arena/sp/fleet/pilots.
// Loads and atomically saves the authenticated player's 40-slot (2x4x5) unique pilot roster.
func PlayerFleetPilotsHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == http.MethodOptions {
		return
	}
	claims, ok := requireAuthClaims(w, r)
	if !ok {
		return
	}

	switch r.Method {
	case http.MethodGet:
		slots, err := db.GetPlayerFleetPilots(claims.PlayerID)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"playerId": claims.PlayerID,
			"slots":    slots,
		})

	case http.MethodPost, http.MethodPut:
		var req struct {
			Slots []models.PlayerFleetPilotSlot `json:"slots"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		for i := range req.Slots {
			req.Slots[i].PlayerID = claims.PlayerID
		}
		if err := db.SavePlayerFleetPilotsTx(claims.PlayerID, req.Slots); err != nil {
			var fve *models.FleetValidationError
			if errors.As(err, &fve) {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{
					"error":       fve.Error(),
					"fleetErrors": fve.FleetErrors,
					"slotErrors":  fve.SlotErrors,
				})
				return
			}
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		saved, err := db.GetPlayerFleetPilots(claims.PlayerID)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success":  true,
			"playerId": claims.PlayerID,
			"slots":    saved,
		})

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}
