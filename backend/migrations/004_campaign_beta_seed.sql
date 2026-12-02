-- ============================================================================
-- Space Pirate's Arena — 5-Mission Open Beta Campaign & Narrative Seed
-- Seeds cast characters, expressions, 10 pre/post cutscenes + beats,
-- semantic telemetry bark pools across all 6 hooks, and the 5-mission
-- "Shattered Lanes: Open Beta" progression arc.
-- ============================================================================

BEGIN;

-- 1. Narrative Characters
INSERT INTO public.narrative_characters (id, slug, name, faction_id, frame_style, voice_profile, portrait_base_path) VALUES
  (1, 'mara_vey', 'Capt. Mara Vey', NULL, 'corsair', 'tactical_xo_calm', '/portraits/mara_vey'),
  (2, 'elena_vance', 'LTJG. Elena Vance', 1, 'iun', 'iun_crisp_radio', '/portraits/elena_vance'),
  (3, 'henrik_kael', 'LCDR. Henrik Kael', 2, 'voss', 'voss_heavy_comms', '/portraits/henrik_kael'),
  (4, 'lyra_solis', 'LT. Lyra Solis', 3, 'cloud', 'cloud_agile_static', '/portraits/lyra_solis'),
  (5, 'aurelia_sterling', 'CDR. Aurelia Sterling', 4, 'vesper', 'vesper_regal_clear', '/portraits/aurelia_sterling'),
  (6, 'cassian_vane', 'RADM. Cassian Vane', 4, 'vesper', 'vesper_imperial_deep', '/portraits/cassian_vane')
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  faction_id = EXCLUDED.faction_id,
  frame_style = EXCLUDED.frame_style,
  voice_profile = EXCLUDED.voice_profile,
  portrait_base_path = EXCLUDED.portrait_base_path,
  updated_at = NOW();

-- 2. Character Expressions
INSERT INTO public.narrative_expressions (character_id, expression_tag, sprite_path) VALUES
  (1, 'neutral', '/portraits/mara_vey/neutral.svg'),
  (1, 'determined', '/portraits/mara_vey/determined.svg'),
  (1, 'alert', '/portraits/mara_vey/alert.svg'),
  (1, 'smirk', '/portraits/mara_vey/smirk.svg'),
  (2, 'neutral', '/portraits/elena_vance/neutral.svg'),
  (2, 'determined', '/portraits/elena_vance/determined.svg'),
  (2, 'alert', '/portraits/elena_vance/alert.svg'),
  (2, 'smirk', '/portraits/elena_vance/smirk.svg'),
  (3, 'neutral', '/portraits/henrik_kael/neutral.svg'),
  (3, 'determined', '/portraits/henrik_kael/determined.svg'),
  (3, 'alert', '/portraits/henrik_kael/alert.svg'),
  (3, 'smirk', '/portraits/henrik_kael/smirk.svg'),
  (4, 'neutral', '/portraits/lyra_solis/neutral.svg'),
  (4, 'determined', '/portraits/lyra_solis/determined.svg'),
  (4, 'alert', '/portraits/lyra_solis/alert.svg'),
  (4, 'smirk', '/portraits/lyra_solis/smirk.svg'),
  (5, 'neutral', '/portraits/aurelia_sterling/neutral.svg'),
  (5, 'determined', '/portraits/aurelia_sterling/determined.svg'),
  (5, 'alert', '/portraits/aurelia_sterling/alert.svg'),
  (5, 'smirk', '/portraits/aurelia_sterling/smirk.svg'),
  (6, 'neutral', '/portraits/cassian_vane/neutral.svg'),
  (6, 'determined', '/portraits/cassian_vane/determined.svg'),
  (6, 'alert', '/portraits/cassian_vane/alert.svg'),
  (6, 'smirk', '/portraits/cassian_vane/smirk.svg')
ON CONFLICT (character_id, expression_tag) DO UPDATE SET
  sprite_path = EXCLUDED.sprite_path;

-- 3. Cutscenes (Pre & Post for 5 Beta Missions)
INSERT INTO public.cutscenes (id, slug, title, default_backdrop_path, music_track) VALUES
  (1,  'm1_pre_border_skirmish',  'Mission 1 Briefing: Border Skirmish',      'nebula_cyan',   'pit'),
  (2,  'm1_post_border_skirmish', 'Mission 1 Debrief: Blockade Broken',       'nebula_cyan',   'pit'),
  (3,  'm2_pre_voss_toll',        'Mission 2 Briefing: Voss Extraction Toll', 'nebula_amber',  'pit'),
  (4,  'm2_post_voss_toll',       'Mission 2 Debrief: Foundry Salvage',       'nebula_amber',  'pit'),
  (5,  'm3_pre_nebula_ambush',    'Mission 3 Briefing: Nebula Ambush',        'nebula_violet', 'pit'),
  (6,  'm3_post_nebula_ambush',   'Mission 3 Debrief: Storm Runners',         'nebula_violet', 'pit'),
  (7,  'm4_pre_gilded_line',      'Mission 4 Briefing: The Gilded Line',      'nebula_gold',   'boss'),
  (8,  'm4_post_gilded_line',     'Mission 4 Debrief: Vanguard Shattered',    'nebula_gold',   'pit'),
  (9,  'm5_pre_crown_vesper',     'Mission 5 Briefing: Crown of Vesper',      'nebula_crimson','boss'),
  (10, 'm5_post_crown_vesper',    'Mission 5 Debrief: Sovereign of the Lanes','nebula_gold',   'pit')
ON CONFLICT (slug) DO UPDATE SET
  title = EXCLUDED.title,
  default_backdrop_path = EXCLUDED.default_backdrop_path,
  music_track = EXCLUDED.music_track,
  updated_at = NOW();

-- 4. Cutscene Beats
INSERT INTO public.cutscene_beats
  (cutscene_id, beat_order, left_character_id, left_expression, right_character_id, right_expression, active_side, dialogue_text, audio_path, stage_cue_json)
VALUES
  -- M1 Pre
  (1, 1, 1, 'determined', 2, 'neutral', 'left',
   'Commander, welcome to the Free Corsair deck. IUN Patrol-01 has sealed the Scrap Drift corridor and impounded every independent hauler.',
   '', '{"mood":"briefing"}'),
  (1, 2, 1, 'neutral', 2, 'determined', 'right',
   'Unregistered privateer vessel, this is LTJG Elena Vance. Power down your mining rigs and submit to IUN trade-lane inspection immediately.',
   '', '{"radioFilter":true}'),
  (1, 3, 1, 'smirk', 2, 'alert', 'left',
   'Not today, Lieutenant. Launch our Mining Barges, screen them with Vipers and Ion Disablers, and break her corner citadel before reinforcements jump in.',
   '', '{"emphasis":"flash_cyan"}'),

  -- M1 Post
  (2, 1, 1, 'smirk', 2, 'alert', 'right',
   'Citadel shields collapsed! Patrol-01 withdrawing to Solaria relay—marking your transponder hostile across the outer lanes.',
   '', '{"radioFilter":true}'),
  (2, 2, 1, 'determined', NULL, 'neutral', 'left',
   'Clean breach, Commander. Salvage crews pulled intact schematics from her escort tenders: Plasma Skimmers and Command Escorts are now unlocked in your garage.',
   '', '{"emphasis":"unlock_fanfare"}'),

  -- M2 Pre
  (3, 1, 1, 'alert', 3, 'smirk', 'right',
   'Little pirates wandering into Thera-Voss orbit? I am LCDR Henrik Kael. Every ton of ore in this gravity well belongs to the Voss Syndicates.',
   '', '{"radioFilter":true}'),
  (3, 2, 1, 'determined', 3, 'neutral', 'left',
   'Kael runs heavy armor convoys and deep-crust harvesters. Use our new Plasma Skimmers on the gas giant rim and screen your barges with Command Escorts.',
   '', '{}'),
  (3, 3, 1, 'determined', 3, 'determined', 'right',
   'Let us see how your thin hulls hold up against Voss iron pickets. All foundries, launch!',
   '', '{"screenShake":true}'),

  -- M2 Post
  (4, 1, 1, 'smirk', 3, 'alert', 'right',
   'Impossible—our extraction citadel is venting atmosphere! Pull the remaining barges back to Voss orbital drydock!',
   '', '{"radioFilter":true}'),
  (4, 2, 1, 'determined', NULL, 'neutral', 'left',
   'That cracks the Voss toll monopoly. Our engineers stripped Aegis Repair beacons and Cryo-Flak ordnance from their salvage holds—both hulls are cleared for deployment.',
   '', '{"emphasis":"unlock_fanfare"}'),

  -- M3 Pre
  (5, 1, 1, 'alert', 4, 'smirk', 'right',
   'Catch me if you can, Corsair! LT Lyra Solis of the Cloud League—and these plasma storms belong to the Skimmer Wing.',
   '', '{"radioFilter":true}'),
  (5, 2, 1, 'determined', 4, 'neutral', 'left',
   'Solis relies on high-speed wolfpacks to shred exposed harvesters and steal dropped cargo pods. Drop Cryo-Flak clouds to freeze her raiders and keep Aegis Repair ships on rotation.',
   '', '{}'),
  (5, 3, 1, 'smirk', 4, 'determined', 'right',
   'Talking tactics over open comms? Bold. Let us dance in the squall!',
   '', '{}'),

  -- M3 Post
  (6, 1, 1, 'neutral', 4, 'alert', 'right',
   'Whoa—those cryo clouds iced half my interceptors! Fair fight, Corsair. The Cloud League yields this lane.',
   '', '{"radioFilter":true}'),
  (6, 2, 1, 'smirk', NULL, 'neutral', 'left',
   'Solis left behind rift-grade telemetry! We have unlocked Grav-Extractors for Singularity Rifts and long-range Lancer Corvettes to punch through heavy lines.',
   '', '{"emphasis":"unlock_fanfare"}'),

  -- M4 Pre
  (7, 1, 1, 'neutral', 5, 'determined', 'right',
   'You have humiliated bureaucrats, miners, and storm-runners. You now face Commander Aurelia Sterling of the Royal Vesper Armada.',
   '', '{"radioFilter":true}'),
  (7, 2, 1, 'alert', 5, 'smirk', 'left',
   'Vesper-Crown sent their gilded vanguard. Sterling pairs Aegis Walls with precision Lancer lines—flank her shields and contest the Singularity Rifts with Grav-Extractors.',
   '', '{}'),
  (7, 3, 1, 'determined', 5, 'determined', 'right',
   'Form gilded phalanx. Show these freebooters the discipline of the Crown.',
   '', '{"screenShake":true}'),

  -- M4 Post
  (8, 1, 1, 'determined', 5, 'alert', 'right',
   'The phalanx is broken... Rear Admiral Vane will hear of your fleet within the hour. Brace yourself, Corsair.',
   '', '{"radioFilter":true}'),
  (8, 2, 1, 'smirk', NULL, 'neutral', 'left',
   'Vesper siege blueprints are ours! Aegis Walls and 5W Torpedo Bombers are now unlocked—we finally have the heavy ordnance to challenge Cassian Vane.',
   '', '{"emphasis":"unlock_fanfare"}'),

  -- M5 Pre
  (9, 1, 1, 'alert', 6, 'smirk', 'right',
   'So this is the upstart fleet disrupting royal tribute across four sectors. I am Rear Admiral Cassian Vane. Your little rebellion ends over Thera-Voss.',
   '', '{"radioFilter":true,"screenShake":true}'),
  (9, 2, 1, 'determined', 6, 'neutral', 'left',
   'This is the decisive engagement, Commander. Vane hoards capital for 5W Battalion Command Ships and Torpedo siege waves. Balance your economy, break his escorts, and bring down his citadel.',
   '', '{}'),
  (9, 3, 1, 'determined', 6, 'determined', 'right',
   'Royal Armada, full battle stations. Erase them from the star charts!',
   '', '{"emphasis":"flash_gold","screenShake":true}'),

  -- M5 Post
  (10, 1, 1, 'smirk', 6, 'alert', 'right',
   'Citadel core failing... all Crown squadrons, emergency jump! This is not over, Corsair—the Monarchy remembers!',
   '', '{"radioFilter":true}'),
  (10, 2, 1, 'smirk', NULL, 'neutral', 'left',
   'Victory! Rear Admiral Vane is in full retreat and the Shattered Lanes are free. You have unlocked the 5W Battalion Command Ship—the entire Open Beta arsenal is yours, Commander!',
   '', '{"emphasis":"unlock_fanfare"}')
ON CONFLICT (cutscene_id, beat_order) DO UPDATE SET
  left_character_id = EXCLUDED.left_character_id,
  left_expression = EXCLUDED.left_expression,
  right_character_id = EXCLUDED.right_character_id,
  right_expression = EXCLUDED.right_expression,
  active_side = EXCLUDED.active_side,
  dialogue_text = EXCLUDED.dialogue_text,
  audio_path = EXCLUDED.audio_path,
  stage_cue_json = EXCLUDED.stage_cue_json;

-- 5. Semantic Telemetry Barks (All 6 Hooks across Friendly XO + 5 Beta Commanders)
-- Idempotent seed: only insert if telemetry_barks is currently empty so admin edits are preserved.
INSERT INTO public.telemetry_barks
  (commander_id, faction_id, trigger_key, expression_tag, line_text, audio_path, priority, cooldown_sec, once_per_match)
SELECT * FROM (VALUES
  -- Friendly XO (commander_id NULL, faction_id NULL -> resolves to Mara Vey)
  (NULL::integer, NULL::integer, 'first_5w_deployed',      'determined', 'Heavy 5W capital hull launched! Escort it into firing range and watch enemy shields buckle.', '', 85, 45, TRUE),
  (NULL::integer, NULL::integer, 'harvester_wiped',        'alert',      'We lost a harvester! Scramble an escort wing to recover the dropped cargo pod before they scoop it.', '', 75, 25, FALSE),
  (NULL::integer, NULL::integer, 'flagship_hull_critical', 'alert',      'Command hull integrity is critical! Reroute Aegis Repair and defensive squads immediately!', '', 95, 30, FALSE),
  (NULL::integer, NULL::integer, 'quadrant_shield_broken', 'determined', 'Enemy quadrant shield shattered—pour fire into that exposed flank!', '', 60, 22, FALSE),
  (NULL::integer, NULL::integer, 'docking_under_fire',     'alert',      'Harvester docking under heavy fire! Keep the corner safe-zone clear so that cargo gets banked!', '', 72, 24, FALSE),
  (NULL::integer, NULL::integer, 'match_timer_milestone',  'neutral',    'Sector telemetry update: enemy fleet tempo is rising. Keep harvesters cycling and press the advantage.', '', 50, 55, FALSE),

  -- Mission 1: LTJG Elena Vance (commander_id = 1, faction_id = 1)
  (1, 1, 'first_5w_deployed',      'alert',      'IUN Command, visual on a hostile 5-weight hull! Re-tasking interceptors to focus fire!', '', 82, 45, TRUE),
  (1, 1, 'harvester_wiped',        'smirk',      'Hostile extraction barge neutralized. Patrol-01 moving to confiscate spilled cargo.', '', 70, 28, FALSE),
  (1, 1, 'flagship_hull_critical', 'alert',      'Patrol citadel taking critical hull breaches! Holding the line as long as we can!', '', 92, 35, TRUE),
  (1, 1, 'quadrant_shield_broken', 'determined', 'Shield quadrant breached—adjusting vector to protect exposed plating.', '', 55, 25, FALSE),
  (1, 1, 'docking_under_fire',     'determined', 'Pressing their docking bay! Do not let that cargo reach their vault!', '', 68, 28, FALSE),
  (1, 1, 'match_timer_milestone',  'neutral',    'Standard IUN containment doctrine holding steady. Surrender remains an option, privateer.', '', 48, 60, FALSE),

  -- Mission 2: LCDR Henrik Kael (commander_id = 3, faction_id = 2)
  (3, 2, 'first_5w_deployed',      'determined', 'Heavy tonnage on scope! Good—Voss armor was forged to trade blows with capital hulls.', '', 84, 45, TRUE),
  (3, 2, 'harvester_wiped',        'smirk',      'Another pirate barge turned to slag. Claim that ore for the Syndicate!', '', 72, 28, FALSE),
  (3, 2, 'flagship_hull_critical', 'alert',      'Foundry citadel hull is buckling! Seal bulkheads and flood the approach with iron pickets!', '', 94, 35, TRUE),
  (3, 2, 'quadrant_shield_broken', 'alert',      'Shield arc down! Roll the hull and keep the railguns hot!', '', 58, 25, FALSE),
  (3, 2, 'docking_under_fire',     'smirk',      'Pin them at their own docking apron—choke off their ore supply!', '', 70, 28, FALSE),
  (3, 2, 'match_timer_milestone',  'neutral',    'Every minute this drags on, Voss extraction pulls further ahead.', '', 48, 60, FALSE),

  -- Mission 3: LT Lyra Solis (commander_id = 5, faction_id = 3)
  (5, 3, 'first_5w_deployed',      'smirk',      'Ooh, a big slow 5W target! Wolfpack, circle wide and strip its flanks!', '', 84, 45, TRUE),
  (5, 3, 'harvester_wiped',        'smirk',      'Harvester popped! Skimmers, swoop in and grab that shiny loot before they blink!', '', 76, 25, FALSE),
  (5, 3, 'flagship_hull_critical', 'alert',      'Hey, watch the paint! Aerostat base is down to red hull—need cover now!', '', 94, 35, TRUE),
  (5, 3, 'quadrant_shield_broken', 'alert',      'Shield flank cracked—jinking hard into the nebula mist!', '', 58, 24, FALSE),
  (5, 3, 'docking_under_fire',     'smirk',      'Right on their tail at the docking bay! Drop the cargo, slowpoke!', '', 72, 26, FALSE),
  (5, 3, 'match_timer_milestone',  'determined', 'Storm front is picking up—let us turn up the raid tempo!', '', 48, 60, FALSE),

  -- Mission 4: CDR Aurelia Sterling (commander_id = 7, faction_id = 4)
  (7, 4, 'first_5w_deployed',      'determined', 'Capital-class vessel detected. Crown Lancers, converge fire on the primary axis.', '', 86, 45, TRUE),
  (7, 4, 'harvester_wiped',        'smirk',      'Precision strike confirmed. Their supply line bleeds.', '', 74, 28, FALSE),
  (7, 4, 'flagship_hull_critical', 'alert',      'Royal vanguard citadel at critical integrity! Maintain formation—do not falter!', '', 95, 35, TRUE),
  (7, 4, 'quadrant_shield_broken', 'determined', 'Quadrant barrier compromised. Rotate Aegis Walls to cover the breach.', '', 60, 25, FALSE),
  (7, 4, 'docking_under_fire',     'determined', 'Intercepting hostile convoy at docking threshold. Deny their capital gain.', '', 70, 28, FALSE),
  (7, 4, 'match_timer_milestone',  'neutral',    'Discipline wins protracted engagements. Hold the gilded line.', '', 50, 60, FALSE),

  -- Mission 5: RADM Cassian Vane (commander_id = 8, faction_id = 4)
  (8, 4, 'first_5w_deployed',      'smirk',      'You dare bring a 5-weight hull against the Royal Armada? Sink it as an example!', '', 88, 45, TRUE),
  (8, 4, 'harvester_wiped',        'smirk',      'Crush their harvesters! Starve this rebellion of every last credit!', '', 76, 26, FALSE),
  (8, 4, 'flagship_hull_critical', 'alert',      'My citadel hull is failing?! All batteries—burn them out of the sky!', '', 98, 35, TRUE),
  (8, 4, 'quadrant_shield_broken', 'alert',      'Insolent gunners cracked our shield arc! Counter-battery fire, now!', '', 62, 24, FALSE),
  (8, 4, 'docking_under_fire',     'smirk',      'Strike them while they dock! Show no mercy to privateer haulers!', '', 74, 26, FALSE),
  (8, 4, 'match_timer_milestone',  'determined', 'The full weight of Vesper-Crown bears down on this sector. Kneel or burn.', '', 52, 60, FALSE)
) AS v(commander_id, faction_id, trigger_key, expression_tag, line_text, audio_path, priority, cooldown_sec, once_per_match)
WHERE NOT EXISTS (SELECT 1 FROM public.telemetry_barks LIMIT 1);

-- 6. Open Beta Campaign
INSERT INTO public.campaigns (id, slug, title, description, is_open_beta) VALUES
  (1, 'shattered_lanes_beta', 'Shattered Lanes: Open Beta',
   'A 5-mission tactical campaign across contested trade corridors. Out-harvest rival navies, break enemy citadels, and unlock the full Space Pirate''s Arena fleet roster.',
   TRUE)
ON CONFLICT (slug) DO UPDATE SET
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  is_open_beta = EXCLUDED.is_open_beta,
  updated_at = NOW();

-- 7. Five-Mission Open Beta Progression
INSERT INTO public.campaign_missions
  (id, campaign_id, mission_order, title, briefing_text, map_id, ruleset_id, enemy_commander_id,
   pre_cutscene_id, post_cutscene_id, allowed_unit_class_ids_json, reward_unit_class_ids_json, mission_overrides_json)
VALUES
  (1, 1, 1, 'Border Skirmish',
   'Break LTJG Elena Vance''s IUN containment patrol in the Scrap Drift sector. Establish your Mining Barge economy and overwhelm her corner citadel with fast Viper and Ion strikes.',
   1, 1, 1, 1, 2,
   '["mining_barge","viper_interceptor","ion_interceptor","assault_gunship"]'::jsonb,
   '["plasma_skimmer","command_escort"]'::jsonb,
   '{"aiDifficulty":"recruit","startingResource":1800,"maxResourceMeter":6000,"enableCapitalVictory":true,"enableBaseDestructionVictory":true}'::jsonb),

  (2, 1, 2, 'Voss Extraction Toll',
   'Challenge LCDR Henrik Kael around gas giant Thera Voss. Deploy Plasma Skimmers to siphon high-value gas pockets while Command Escorts shield your barges from Voss iron pickets.',
   2, 1, 3, 3, 4,
   '["mining_barge","plasma_skimmer","viper_interceptor","ion_interceptor","assault_gunship","command_escort"]'::jsonb,
   '["aegis_repair","cryo_flak"]'::jsonb,
   '{"aiDifficulty":"tactician","startingResource":2000,"maxResourceMeter":7500,"enableCapitalVictory":true,"enableBaseDestructionVictory":true}'::jsonb),

  (3, 1, 3, 'Nebula Ambush',
   'Counter LT Lyra Solis''s Cloud League wolfpacks in Western Arena. Use Cryo-Flak clouds to stall her interceptors and Aegis Repair frigates to sustain your skirmish line.',
   3, 1, 5, 5, 6,
   '["mining_barge","plasma_skimmer","viper_interceptor","ion_interceptor","assault_gunship","command_escort","aegis_repair","cryo_flak"]'::jsonb,
   '["grav_extractor","lancer_corvette"]'::jsonb,
   '{"aiDifficulty":"tactician","startingResource":2000,"maxResourceMeter":8000,"enableCapitalVictory":true,"enableBaseDestructionVictory":true}'::jsonb),

  (4, 1, 4, 'The Gilded Line',
   'Shatter CDR Aurelia Sterling''s Royal Vesper vanguard. Harvest rare Graviton Cores with Grav-Extractors and punch through her armored escorts using long-range Lancer Corvettes.',
   1, 1, 7, 7, 8,
   '["mining_barge","plasma_skimmer","grav_extractor","viper_interceptor","ion_interceptor","assault_gunship","command_escort","aegis_repair","cryo_flak","lancer_corvette"]'::jsonb,
   '["aegis_wall","torpedo_bomber"]'::jsonb,
   '{"aiDifficulty":"tactician","startingResource":2200,"maxResourceMeter":9000,"enableCapitalVictory":true,"enableBaseDestructionVictory":true}'::jsonb),

  (5, 1, 5, 'Crown of Vesper',
   'Confront RADM Cassian Vane in the Open Beta finale over Thera Voss. Anchor your frontline with Aegis Walls and unleash 5W Torpedo Bomber salvos to bring down the Royal Armada citadel.',
   2, 1, 8, 9, 10,
   '["mining_barge","plasma_skimmer","grav_extractor","viper_interceptor","ion_interceptor","assault_gunship","command_escort","aegis_repair","cryo_flak","lancer_corvette","aegis_wall","torpedo_bomber"]'::jsonb,
   '["battalion_command_ship"]'::jsonb,
   '{"aiDifficulty":"corsair","startingResource":2400,"maxResourceMeter":10000,"enableCapitalVictory":true,"enableBaseDestructionVictory":true}'::jsonb)
ON CONFLICT (campaign_id, mission_order) DO UPDATE SET
  title = EXCLUDED.title,
  briefing_text = EXCLUDED.briefing_text,
  map_id = EXCLUDED.map_id,
  ruleset_id = EXCLUDED.ruleset_id,
  enemy_commander_id = EXCLUDED.enemy_commander_id,
  pre_cutscene_id = EXCLUDED.pre_cutscene_id,
  post_cutscene_id = EXCLUDED.post_cutscene_id,
  allowed_unit_class_ids_json = EXCLUDED.allowed_unit_class_ids_json,
  reward_unit_class_ids_json = EXCLUDED.reward_unit_class_ids_json,
  mission_overrides_json = EXCLUDED.mission_overrides_json,
  updated_at = NOW();

-- Sync sequences
SELECT setval('public.narrative_characters_id_seq', COALESCE((SELECT MAX(id) FROM public.narrative_characters), 1), TRUE);
SELECT setval('public.narrative_expressions_id_seq', COALESCE((SELECT MAX(id) FROM public.narrative_expressions), 1), TRUE);
SELECT setval('public.cutscenes_id_seq', COALESCE((SELECT MAX(id) FROM public.cutscenes), 1), TRUE);
SELECT setval('public.cutscene_beats_id_seq', COALESCE((SELECT MAX(id) FROM public.cutscene_beats), 1), TRUE);
SELECT setval('public.telemetry_barks_id_seq', COALESCE((SELECT MAX(id) FROM public.telemetry_barks), 1), TRUE);
SELECT setval('public.campaigns_id_seq', COALESCE((SELECT MAX(id) FROM public.campaigns), 1), TRUE);
SELECT setval('public.campaign_missions_id_seq', COALESCE((SELECT MAX(id) FROM public.campaign_missions), 1), TRUE);

COMMIT;
