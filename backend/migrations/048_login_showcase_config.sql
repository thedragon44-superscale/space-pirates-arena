-- ============================================================================
-- Space Pirate's Arena — Editorial Login Spread Config (Idempotent)
-- Stores versioned JSONB configuration for the Login Screen Hero Mechanics
-- Spread and Faction & Esports Crest Wild Card, referencing existing
-- narrative_assets IDs without duplicating asset storage.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.login_showcase_config (
    id          SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    version     INTEGER NOT NULL DEFAULT 1,
    config_json JSONB NOT NULL,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.login_showcase_config (id, version, config_json, updated_at)
VALUES (
    1,
    1,
    '{
      "issueLabel": "SPA // ISSUE 05",
      "mastheadTag": "OPEN BETA DOSSIER",
      "heroSlides": [
        {
          "id": "slide-1",
          "assetId": "",
          "tabLabel": "Fleet Docker",
          "subTag": "Bay Staging",
          "kicker": "MECHANIC 01 // FLEET DOCKER",
          "headline": "SLOT PILOTS & RESOLVE CONFLICTS",
          "caption": "Dock ship sprites over live pilot cards and stage campaign or arena squadrons.",
          "sortOrder": 0,
          "enabled": true
        },
        {
          "id": "slide-2",
          "assetId": "",
          "tabLabel": "Pilot Bay",
          "subTag": "Evo & Perks",
          "kicker": "MECHANIC 02 // PILOT BAY",
          "headline": "PROMOTE ACES & UNLOCK DOCTRINES",
          "caption": "Level up officer skill trees, evolve duplicate pulls, and tailor fleet stat modifiers.",
          "sortOrder": 1,
          "enabled": true
        },
        {
          "id": "slide-3",
          "assetId": "",
          "tabLabel": "Characters",
          "subTag": "Naval Lore",
          "kicker": "MECHANIC 03 // CHARACTERS",
          "headline": "COMMANDERS OF THE OUTER SECTORS",
          "caption": "Encounter rival admirals, mercenary captains, and canon naval factions across every sector.",
          "sortOrder": 2,
          "enabled": true
        },
        {
          "id": "slide-4",
          "assetId": "",
          "tabLabel": "Cutscenes",
          "subTag": "Story Beats",
          "kicker": "MECHANIC 04 // CUTSCENES",
          "headline": "VOICED BRIEFINGS & LIVE BARKS",
          "caption": "Experience dynamic campaign transmissions and mid-battle telemetry alerts in real time.",
          "sortOrder": 3,
          "enabled": true
        },
        {
          "id": "slide-5",
          "assetId": "",
          "tabLabel": "Combat / Shields",
          "subTag": "60Hz Tactical",
          "kicker": "MECHANIC 05 // COMBAT & SHIELDS",
          "headline": "QUADRANT SHIELDS & FLEET MICRO",
          "caption": "Angle directional arcs, harvest contested resource clusters, and break enemy formations.",
          "sortOrder": 4,
          "enabled": true
        }
      ],
      "wildCard": {
        "title": "FACTION & SQUAD CRESTS",
        "crests": [
          {
            "id": "crest-1",
            "assetId": "",
            "code": "IUN",
            "name": "Solaria-Prime",
            "caption": "Project faction and esports team crests directly onto ship shields.",
            "accentColor": "#38bdf8",
            "sortOrder": 0,
            "enabled": true
          },
          {
            "id": "crest-2",
            "assetId": "",
            "code": "NUB",
            "name": "Nebula Syndicate",
            "caption": "Fast-strike corsair fleets built for flanking ambushes and cargo raids.",
            "accentColor": "#f59e0b",
            "sortOrder": 1,
            "enabled": true
          },
          {
            "id": "crest-3",
            "assetId": "",
            "code": "VSP",
            "name": "Vespera Vanguard",
            "caption": "Heavy quadrant-shield bastions holding contested deep-space corridors.",
            "accentColor": "#a855f7",
            "sortOrder": 2,
            "enabled": true
          },
          {
            "id": "crest-4",
            "assetId": "",
            "code": "AET",
            "name": "Aether Directorate",
            "caption": "Precision long-range recon wings with synchronized electronic warfare.",
            "accentColor": "#10b981",
            "sortOrder": 3,
            "enabled": true
          }
        ]
      }
    }'::jsonb,
    NOW()
)
ON CONFLICT (id) DO NOTHING;

COMMIT;
