package envphysics

import (
	"testing"

	"space-pirates-arena-server/internal/models"
)

func testSPAResources() map[string]models.SPAResource {
	return map[string]models.SPAResource{
		"ore": {
			ResourceKey:        "ore",
			EnumCode:           1,
			DisplayName:        "Raw Ore",
			Tier:               "common",
			AllowedObjectTypes: []string{"asteroid_cluster", "major_world", "mineral_planetoid", "moon", "asteroid_belt"},
			HarvesterUnitClass: "mining_barge",
			YieldPerSec:        28,
			MaxCargoValue:      220,
			SpawnWeight:        50,
			ColorHex:           "#d97706",
		},
		"metal": {
			ResourceKey:        "metal",
			EnumCode:           2,
			DisplayName:        "Refined Metal",
			Tier:               "common",
			AllowedObjectTypes: []string{"asteroid_cluster", "major_world", "mineral_planetoid", "moon", "asteroid_belt"},
			HarvesterUnitClass: "mining_barge",
			YieldPerSec:        32,
			MaxCargoValue:      260,
			SpawnWeight:        40,
			ColorHex:           "#94a3b8",
		},
		"plasma_gas": {
			ResourceKey:        "plasma_gas",
			EnumCode:           4,
			DisplayName:        "Plasma Gas",
			Tier:               "mid",
			AllowedObjectTypes: []string{"gas_giant", "nebula_field", "moon"},
			HarvesterUnitClass: "plasma_skimmer",
			YieldPerSec:        36,
			MaxCargoValue:      340,
			SpawnWeight:        30,
			ColorHex:           "#a855f7",
		},
		"graviton_core": {
			ResourceKey:        "graviton_core",
			EnumCode:           5,
			DisplayName:        "Graviton Core",
			Tier:               "rare",
			AllowedObjectTypes: []string{"singularity_rift"},
			HarvesterUnitClass: "grav_extractor",
			YieldPerSec:        44,
			MaxCargoValue:      520,
			SpawnWeight:        15,
			ColorHex:           "#38bdf8",
		},
	}
}

func strPtr(s string) *string { return &s }

func TestAsteroidBeltNodesReceiveResourcesWhenAllowed(t *testing.T) {
	resources := testSPAResources()
	resSnap, allowed := buildResourceSnapshot(resources)

	w := &World{
		ArenaWidth:           2800,
		ArenaHeight:          1400,
		resources:            resSnap,
		allowedTypesByResKey: allowed,
	}

	beltObj := &ActiveEnvObject{
		ID:         1,
		ObjectType: "asteroid_belt",
		Center:     Vec2{X: 1400, Y: 700},
	}
	specs := []models.EnvComponentSpec{
		{ID: "r1", Kind: "solid_rock", DX: -60, DY: 0, Radius: 18, IsNode: false},
		{ID: "r2", Kind: "solid_rock", DX: 0, DY: 0, Radius: 20, IsNode: true, SlotTier: strPtr("common"), PinnedResource: strPtr("ore")},
		{ID: "r3", Kind: "solid_rock", DX: 60, DY: 0, Radius: 24, IsNode: true, SlotTier: strPtr("common"), PinnedResource: nil},
	}

	w.populateComponents(beltObj, specs, 1.0, resSnap)
	w.updateComponentPositions(beltObj)

	if len(beltObj.Components) != 3 {
		t.Fatalf("expected 3 components, got %d", len(beltObj.Components))
	}
	if beltObj.Components[0].ResourceKey != "" {
		t.Fatalf("non-node component should have empty ResourceKey, got %q", beltObj.Components[0].ResourceKey)
	}
	if beltObj.Components[1].ResourceKey != "ore" {
		t.Fatalf("pinned asteroid_belt node should retain 'ore', got %q", beltObj.Components[1].ResourceKey)
	}
	if got := beltObj.Components[2].ResourceKey; got != "ore" && got != "metal" {
		t.Fatalf("unpinned asteroid_belt node should roll 'ore' or 'metal', got %q", got)
	}
}

func TestCometExcludedByAllowedObjectTypes(t *testing.T) {
	resources := testSPAResources()
	resSnap, allowed := buildResourceSnapshot(resources)

	w := &World{
		ArenaWidth:           2800,
		ArenaHeight:          1400,
		resources:            resSnap,
		allowedTypesByResKey: allowed,
	}

	cometObj := &ActiveEnvObject{
		ID:         2,
		ObjectType: "comet",
		Center:     Vec2{X: 1400, Y: 700},
	}
	specs := []models.EnvComponentSpec{
		{ID: "core", Kind: "comet_core", DX: 0, DY: 0, Radius: 22, IsNode: true, SlotTier: strPtr("common"), PinnedResource: strPtr("ore")},
	}

	w.populateComponents(cometObj, specs, 1.0, resSnap)
	if cometObj.Components[0].ResourceKey != "" {
		t.Fatalf("comet should not receive resources when excluded from allowed_object_types, got %q", cometObj.Components[0].ResourceKey)
	}
}

func TestFindNearestResourceNodeSpecialtyAndFallback(t *testing.T) {
	resources := testSPAResources()
	resSnap, allowed := buildResourceSnapshot(resources)

	w := &World{
		ArenaWidth:           2800,
		ArenaHeight:          1400,
		resources:            resSnap,
		allowedTypesByResKey: allowed,
		Objects: []*ActiveEnvObject{
			{
				ID:         1,
				ObjectType: "gas_giant",
				Center:     Vec2{X: 500, Y: 500},
				Components: []*EnvComponent{
					{
						ID:          101,
						ObjectID:    1,
						Kind:        "gas_deep",
						Pos:         Vec2{X: 500, Y: 500},
						Radius:      70,
						IsNode:      true,
						ResourceKey: "plasma_gas",
					},
				},
			},
			{
				ID:         2,
				ObjectType: "asteroid_belt",
				Center:     Vec2{X: 900, Y: 500},
				Components: []*EnvComponent{
					{
						ID:          201,
						ObjectID:    2,
						Kind:        "solid_rock",
						Pos:         Vec2{X: 900, Y: 500},
						Radius:      22,
						IsNode:      true,
						ResourceKey: "ore",
					},
				},
			},
		},
	}

	origin := Vec2{X: 400, Y: 500}

	// Empty harvesterClass fallback should return the nearest valid node regardless of specialty (plasma_gas at X=500).
	anyNode, ok := w.FindNearestResourceNode(origin, "")
	if !ok || anyNode == nil {
		t.Fatalf("expected non-specialty fallback FindNearestResourceNode(pos, \"\") to find a node")
	}
	if anyNode.ID != 101 || anyNode.ResourceKey != "plasma_gas" {
		t.Fatalf("expected nearest any-node ID=101 (plasma_gas), got ID=%d (%q)", anyNode.ID, anyNode.ResourceKey)
	}

	// Specific harvesterClass ("mining_barge") must filter strictly to mining_barge nodes (ore at X=900).
	bargeNode, ok := w.FindNearestResourceNode(origin, "mining_barge")
	if !ok || bargeNode == nil {
		t.Fatalf("expected mining_barge query to find ore node")
	}
	if bargeNode.ID != 201 || bargeNode.ResourceKey != "ore" {
		t.Fatalf("expected mining_barge node ID=201 (ore), got ID=%d (%q)", bargeNode.ID, bargeNode.ResourceKey)
	}

	// Absent specialty ("grav_extractor") must return false for strict query, then succeed with "" fallback.
	if gravNode, ok := w.FindNearestResourceNode(origin, "grav_extractor"); ok || gravNode != nil {
		t.Fatalf("expected strict grav_extractor query to return nil, got %+v", gravNode)
	}
}
