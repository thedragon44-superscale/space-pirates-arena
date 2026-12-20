package api

import (
	"encoding/json"
	"net/http"
	"sort"
	"strconv"

	"space-pirates-arena-server/internal/db"
	"space-pirates-arena-server/internal/models"
)

func buildPilotAdminCatalogResponse() map[string]interface{} {
	cat := db.SnapshotPilotCatalog()
	spaSnap := db.SnapshotSPAAdminConfig()

	doctrines := make([]models.CatalogDoctrine, 0, len(cat.DoctrinesByID))
	for _, d := range cat.DoctrinesByID {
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
		skills = append(skills, s)
	}
	sort.Slice(skills, func(i, j int) bool {
		if skills[i].MinRankOrder != skills[j].MinRankOrder {
			return skills[i].MinRankOrder < skills[j].MinRankOrder
		}
		return skills[i].SkillID < skills[j].SkillID
	})

	perks := make([]models.CatalogPerk, 0, len(cat.PerksByID))
	for _, p := range cat.PerksByID {
		perks = append(perks, p)
	}
	sort.Slice(perks, func(i, j int) bool {
		if perks[i].MinRankOrder != perks[j].MinRankOrder {
			return perks[i].MinRankOrder < perks[j].MinRankOrder
		}
		return perks[i].PerkID < perks[j].PerkID
	})

	pilots := make([]models.PilotProfile, 0, len(cat.PilotsByID))
	for _, p := range cat.PilotsByID {
		pilots = append(pilots, p)
	}
	sort.Slice(pilots, func(i, j int) bool {
		return pilots[i].PilotID < pilots[j].PilotID
	})

	unitClasses := make([]models.SPAUnitConfig, 0, len(spaSnap.Units))
	for _, u := range spaSnap.Units {
		if !u.IsBase {
			unitClasses = append(unitClasses, u)
		}
	}
	sort.Slice(unitClasses, func(i, j int) bool {
		return unitClasses[i].UnitClass < unitClasses[j].UnitClass
	})

	loreSnap := db.SnapshotLoreAI(true)

	return map[string]interface{}{
		"ranks":                cat.RanksOrdered,
		"doctrines":            doctrines,
		"skills":               skills,
		"perks":                perks,
		"pilots":               pilots,
		"evoEdges":             cat.EvoEdges,
		"unitClasses":          unitClasses,
		"factions":             loreSnap.Nations,
		"unitModifierRegistry": models.GetUnitStatModifierRegistry(),
	}
}

// AdminPilotCatalogHandler serves GET /api/admin/arena/sp/pilots/catalog.
func AdminPilotCatalogHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == http.MethodOptions {
		return
	}
	if _, ok := requireHouseAdmin(w, r); !ok {
		return
	}
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(buildPilotAdminCatalogResponse())
}

// AdminPilotsHandler serves GET / POST / PUT / DELETE /api/admin/arena/sp/pilots.
func AdminPilotsHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == http.MethodOptions {
		return
	}
	if _, ok := requireHouseAdmin(w, r); !ok {
		return
	}

	switch r.Method {
	case http.MethodGet:
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(buildPilotAdminCatalogResponse())

	case http.MethodPost, http.MethodPut:
		var req models.PilotProfile
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		pilotID, err := db.UpsertPilotWithKit(&req)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": true,
			"pilotId": pilotID,
			"catalog": buildPilotAdminCatalogResponse(),
		})

	case http.MethodDelete:
		id, err := strconv.Atoi(r.URL.Query().Get("id"))
		if err != nil || id <= 0 {
			http.Error(w, "Missing or invalid id", http.StatusBadRequest)
			return
		}
		if err := db.DeletePilot(id); err != nil {
			http.Error(w, err.Error(), http.StatusConflict)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": true,
			"catalog": buildPilotAdminCatalogResponse(),
		})

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

// AdminPilotBatchHandler serves POST / PUT /api/admin/arena/sp/pilots/batch
// for single-transaction persistence of a multi-rank squad + linear evo tree.
func AdminPilotBatchHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == http.MethodOptions {
		return
	}
	if _, ok := requireHouseAdmin(w, r); !ok {
		return
	}
	if r.Method != http.MethodPost && r.Method != http.MethodPut {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	var req struct {
		Pilots   []models.PilotProfile   `json:"pilots"`
		EvoEdges []db.PilotBatchEvoInput `json:"evoEdges"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
		return
	}
	if len(req.Pilots) == 0 && len(req.EvoEdges) == 0 {
		http.Error(w, "At least one pilot or evo edge is required", http.StatusBadRequest)
		return
	}

	pilotIDs, evoIDs, err := db.SavePilotBatchTx(req.Pilots, req.EvoEdges)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"success":  true,
		"pilotIds": pilotIDs,
		"evoIds":   evoIDs,
		"catalog":  buildPilotAdminCatalogResponse(),
	})
}

// AdminPilotRanksHandler serves PUT / POST /api/admin/arena/sp/pilots/ranks.
func AdminPilotRanksHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == http.MethodOptions {
		return
	}
	if _, ok := requireHouseAdmin(w, r); !ok {
		return
	}
	if r.Method != http.MethodPost && r.Method != http.MethodPut {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	var req models.PilotRank
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
		return
	}
	if err := db.UpsertPilotRank(&req); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"success": true,
		"catalog": buildPilotAdminCatalogResponse(),
	})
}

// AdminPilotDoctrinesHandler serves POST / PUT / DELETE /api/admin/arena/sp/pilots/doctrines.
func AdminPilotDoctrinesHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == http.MethodOptions {
		return
	}
	if _, ok := requireHouseAdmin(w, r); !ok {
		return
	}

	switch r.Method {
	case http.MethodPost, http.MethodPut:
		var req models.CatalogDoctrine
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		id, err := db.UpsertCatalogDoctrine(&req)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success":    true,
			"doctrineId": id,
			"catalog":    buildPilotAdminCatalogResponse(),
		})

	case http.MethodDelete:
		id, err := strconv.Atoi(r.URL.Query().Get("id"))
		if err != nil || id <= 0 {
			http.Error(w, "Missing or invalid id", http.StatusBadRequest)
			return
		}
		if err := db.DeleteCatalogDoctrine(id); err != nil {
			http.Error(w, err.Error(), http.StatusConflict)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": true,
			"catalog": buildPilotAdminCatalogResponse(),
		})

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

// AdminPilotSkillsHandler serves POST / PUT / DELETE /api/admin/arena/sp/pilots/skills.
func AdminPilotSkillsHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == http.MethodOptions {
		return
	}
	if _, ok := requireHouseAdmin(w, r); !ok {
		return
	}

	switch r.Method {
	case http.MethodPost, http.MethodPut:
		var req models.CatalogSkill
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		id, err := db.UpsertCatalogSkill(&req)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": true,
			"skillId": id,
			"catalog": buildPilotAdminCatalogResponse(),
		})

	case http.MethodDelete:
		id, err := strconv.Atoi(r.URL.Query().Get("id"))
		if err != nil || id <= 0 {
			http.Error(w, "Missing or invalid id", http.StatusBadRequest)
			return
		}
		if err := db.DeleteCatalogSkill(id); err != nil {
			http.Error(w, err.Error(), http.StatusConflict)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": true,
			"catalog": buildPilotAdminCatalogResponse(),
		})

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

// AdminPilotPerksHandler serves POST / PUT / DELETE /api/admin/arena/sp/pilots/perks.
func AdminPilotPerksHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == http.MethodOptions {
		return
	}
	if _, ok := requireHouseAdmin(w, r); !ok {
		return
	}

	switch r.Method {
	case http.MethodPost, http.MethodPut:
		var req models.CatalogPerk
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		id, err := db.UpsertCatalogPerk(&req)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": true,
			"perkId":  id,
			"catalog": buildPilotAdminCatalogResponse(),
		})

	case http.MethodDelete:
		id, err := strconv.Atoi(r.URL.Query().Get("id"))
		if err != nil || id <= 0 {
			http.Error(w, "Missing or invalid id", http.StatusBadRequest)
			return
		}
		if err := db.DeleteCatalogPerk(id); err != nil {
			http.Error(w, err.Error(), http.StatusConflict)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": true,
			"catalog": buildPilotAdminCatalogResponse(),
		})

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

// AdminPilotEvoHandler serves POST / PUT / DELETE /api/admin/arena/sp/pilots/evo.
func AdminPilotEvoHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == http.MethodOptions {
		return
	}
	if _, ok := requireHouseAdmin(w, r); !ok {
		return
	}

	switch r.Method {
	case http.MethodPost, http.MethodPut:
		var req models.PilotEvoEdge
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		id, err := db.UpsertPilotEvoEdge(&req)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": true,
			"evoId":   id,
			"catalog": buildPilotAdminCatalogResponse(),
		})

	case http.MethodDelete:
		id, err := strconv.Atoi(r.URL.Query().Get("id"))
		if err != nil || id <= 0 {
			http.Error(w, "Missing or invalid id", http.StatusBadRequest)
			return
		}
		if err := db.DeletePilotEvoEdge(id); err != nil {
			http.Error(w, err.Error(), http.StatusConflict)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": true,
			"catalog": buildPilotAdminCatalogResponse(),
		})

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}
