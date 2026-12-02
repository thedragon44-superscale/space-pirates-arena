# CLI Handoff: Campaign Builder, Dual-Mode Narrative Engine & 5-Mission Open Beta

## Context & Stack
- **Repo / Project:** `fleets-mercy` (*Space Pirates Arena* / *Space Tactics*)
- **Backend:** Go + PostgreSQL (`spacetactics`) + FlatBuffers binary WebSocket telemetry
- **Frontend:** React + TypeScript + Direct WebGL arena renderer + Tauri desktop shell (plus browser build target)
- **Constraint:** Keep runtime/data dynamic in PostgreSQL; keep admin/authoring tools strictly gated from the player release.

## 1. PostgreSQL Schema Additions
Create a migration adding tables for campaigns, missions, curated rosters, player unlocks, cutscenes/beats, and telemetry bark pools:
- `narrative_characters` (`id`, `slug`, `name`, `faction_id`, `frame_style`, `voice_profile`, `portrait_base_path`)
- `narrative_expressions` (`id`, `character_id`, `expression_tag`, `sprite_path`)
- `cutscenes` (`id`, `slug`, `title`, `default_backdrop_path`, `music_track`)
- `cutscene_beats` (`id`, `cutscene_id`, `beat_order`, `left_character_id`, `left_expression`, `right_character_id`, `right_expression`, `active_side` [`left` | `right`], `dialogue_text`, `audio_path`, `stage_cue_json`)
- `telemetry_barks` (`id`, `commander_id`, `faction_id`, `trigger_key`, `expression_tag`, `line_text`, `audio_path`, `priority`, `cooldown_sec`, `once_per_match`)
- `campaigns` (`id`, `slug`, `title`, `description`, `is_open_beta`)
- `campaign_missions` (`id`, `campaign_id`, `mission_order`, `title`, `briefing_text`, `map_id`, `ruleset_id`, `enemy_commander_id`, `pre_cutscene_id`, `post_cutscene_id`, `allowed_unit_class_ids_json`, `reward_unit_class_ids_json`, `mission_overrides_json`)
- `player_mission_progress` (`player_id`, `mission_id`, `completed_at`, `best_score_json`)
- `player_unlocked_classes` (`player_id`, `unit_class_id`, `unlocked_at`, `source_mission_id`)

## 2. Go Backend & FlatBuffers Pipeline
- **Mission Loader:** Load `campaign_missions` from Postgres, enforce `allowed_unit_class_ids_json` during squad validation, and initialize the match room with the mission's `map_id`, `ruleset_id`, `enemy_commander_id`, and win/loss conditions.
- **Mission Completion & Unlocks:** On victory, record `player_mission_progress`, grant `reward_unit_class_ids_json` into `player_unlocked_classes`, and return newly unlocked class IDs.
- **Semantic Telemetry Hooks:** Emit clean combat events from the simulation loop (`first_5w_deployed`, `harvester_wiped`, `flagship_hull_critical`, `quadrant_shield_broken`, `docking_under_fire`, `match_timer_milestone`).
- **Server-Side Bark Arbiter:** Filter candidate `telemetry_barks` by commander/faction and `trigger_key`, enforce `priority`, per-match `once_per_match` flags, and global/per-commander cooldowns while combat continues uninterrupted in real time.
- **FlatBuffers Comms Event:** Add a compact binary WebSocket message for comms events (`trigger_key`, `character_id`, `expression_tag`, `dialogue_text`, `audio_path`, `priority`, `duration_ms`).
- **Admin Route Gating:** Gate campaign/cutscene/bark CRUD endpoints behind admin auth/dev flags so player builds cannot mutate narrative state.

## 3. Frontend Runtime (React + Direct WebGL + Tauri)
- **WebGL Arena Independence:** Keep combat running live in real time on the WebGL canvas during mid-battle comms; never block or freeze the WebGL render loop for barks.
- **Full-Stage Cutscene Overlay (Blocking):** React overlay over a dimmed backdrop with left/right character portraits, active-speaker highlight vs. listener dim/desaturation, faction frame styling, typewriter text, click/Space advance, and Skip button.
- **Comms-HUD Overlay (Non-Blocking):** Corner portrait + dialogue card triggered by FlatBuffers comms events; never steals keyboard/mouse focus from squad hotkeys or WebGL canvas controls.
- **Audio & Ducking Controller:** Play `.ogg`/`.opus` voice lines with radio squelch/filter support, auto-duck combat SFX/music while speaking, and drive HUD dismissal from clip duration (with radio-chirp + reading-timer fallback when audio is not yet recorded).
- **5-Mission Beta Flow:** Mission select -> Pre-cutscene -> Curated 4x5 Loadout -> Live WebGL Match -> Post-cutscene -> Unlock card -> Next mission.

## 4. Admin Campaign Builder (Internal Studio Tool Only)
Build inside the admin compile alongside the Map Builder; tree-shake/exclude from player builds:
1. **Cast & Audio Browser:** Manage characters, expression sprites, and `.ogg`/`.opus` voice files.
2. **Cutscene Sequencer:** Edit ordered beats, speaker side, expressions, dialogue, audio, and stage cues with **Live Preview** using the real Full-Stage overlay.
3. **Telemetry Trigger Matrix:** Map semantic hooks to bark pools, tune cooldowns/priorities, and test Comms-HUD popups live.
4. **Mission Assembler:** Configure the 5 beta missions (map, ruleset, AI commander, pre/post cutscenes, allowed loadout classes, victory reward classes) + **Launch Test Mission**.

## 5. Execution Order for CLI
1. Write and apply the PostgreSQL migration for campaigns, cutscenes, barks, and unlocks.
2. Implement Go mission loading, unlock grants, semantic telemetry hooks, bark arbiter, and FlatBuffers comms payload.
3. Build the React Full-Stage Cutscene, Comms-HUD, and audio-ducking runtime over the existing WebGL arena.
4. Build the 4-panel Admin Campaign Builder behind the admin compile guard.
5. Seed and wire the 5-mission open beta progression and verify a clean player build with admin tools stripped.
