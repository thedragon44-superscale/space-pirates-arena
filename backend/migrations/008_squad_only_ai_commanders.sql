-- ============================================================================
-- 008_squad_only_ai_commanders.sql
--
-- Idempotent migration for Squad-Only Deployment (2 Battalions x 4 Squads = 8):
--   1. Strips legacy `cargoStealPriority` from spa_ai_commanders.deploy_profile.
--   2. Equips every AI commander whose squads currently have ZERO harvesters
--      with a lore-appropriate Harvester/Economy squad (slot 4 if free, else
--      first free slot in 1..8) so bots can harvest under squad-only rules.
--   3. Ensures the starter default preset (`starter_balanced`) includes a
--      Harvester/Economy squad (slot 5, Battalion II) if none of its squads
--      currently carry a harvester.
-- ============================================================================

BEGIN;

-- 1. Strip deprecated cargoStealPriority key from deploy_profile JSONB
UPDATE public.spa_ai_commanders
SET deploy_profile = deploy_profile - 'cargoStealPriority',
    updated_at = NOW()
WHERE deploy_profile ? 'cargoStealPriority';

-- 2. Add a lore-appropriate Harvester/Economy squad to any AI commander missing harvesters in squads
DO $$
DECLARE
    rec RECORD;
    harv_classes TEXT[];
    has_harv BOOLEAN;
    used_ids INT[];
    target_id INT;
    chosen_harv TEXT;
    chosen_escort TEXT;
    new_squad JSONB;
BEGIN
    SELECT COALESCE(ARRAY_AGG(unit_class), ARRAY['mining_barge', 'plasma_skimmer', 'grav_extractor'])
    INTO harv_classes
    FROM public.spa_unit_configs
    WHERE is_harvester = TRUE AND is_enabled = TRUE;

    FOR rec IN
        SELECT commander_id, navy_id, squads, individual_units
        FROM public.spa_ai_commanders
    LOOP
        -- Check whether any squad already contains a harvester unit
        SELECT EXISTS (
            SELECT 1
            FROM jsonb_array_elements(COALESCE(rec.squads, '[]'::jsonb)) AS sq,
                 jsonb_array_elements_text(COALESCE(sq->'units', '[]'::jsonb)) AS u
            WHERE u = ANY(harv_classes)
        ) INTO has_harv;

        IF NOT has_harv THEN
            -- Collect occupied squad slot IDs
            SELECT COALESCE(ARRAY_AGG((sq->>'id')::int), ARRAY[]::int[])
            INTO used_ids
            FROM jsonb_array_elements(COALESCE(rec.squads, '[]'::jsonb)) AS sq
            WHERE (sq->>'id') ~ '^[0-9]+$';

            -- Prefer slot 4 (completing Battalion I), else first free slot in 1..8
            target_id := NULL;
            IF NOT (4 = ANY(used_ids)) THEN
                target_id := 4;
            ELSE
                FOR i IN 1..8 LOOP
                    IF NOT (i = ANY(used_ids)) THEN
                        target_id := i;
                        EXIT;
                    END IF;
                END LOOP;
            END IF;

            IF target_id IS NOT NULL THEN
                -- Pick navy-appropriate harvester & escort
                CASE rec.navy_id
                    WHEN 3 THEN
                        chosen_harv := 'plasma_skimmer';
                        chosen_escort := 'viper_interceptor';
                    WHEN 4 THEN
                        chosen_harv := 'grav_extractor';
                        chosen_escort := 'command_escort';
                    WHEN 2 THEN
                        chosen_harv := 'mining_barge';
                        chosen_escort := 'assault_gunship';
                    ELSE
                        chosen_harv := 'mining_barge';
                        chosen_escort := 'command_escort';
                END CASE;

                new_squad := jsonb_build_object(
                    'id', target_id,
                    'name', 'Harvest Convoy',
                    'formation', 'guard',
                    'doctrine', 'escort_harvesters',
                    'leaderSlot', 0,
                    'units', jsonb_build_array(chosen_harv, chosen_harv, chosen_escort)
                );

                UPDATE public.spa_ai_commanders
                SET squads = COALESCE(squads, '[]'::jsonb) || jsonb_build_array(new_squad),
                    deploy_profile = jsonb_set(
                        COALESCE(deploy_profile, '{}'::jsonb),
                        '{economySquadId}',
                        to_jsonb(target_id),
                        TRUE
                    ),
                    updated_at = NOW()
                WHERE commander_id = rec.commander_id;
            END IF;
        END IF;
    END LOOP;
END $$;

-- 3. Ensure starter_balanced preset also has a harvester squad (in Battalion II slot 5) if none exists
DO $$
DECLARE
    harv_classes TEXT[];
    has_harv BOOLEAN;
    used_ids INT[];
    target_id INT;
    cur_squads JSONB;
BEGIN
    SELECT squads INTO cur_squads
    FROM public.spa_ai_presets
    WHERE preset_key = 'starter_balanced';

    IF cur_squads IS NOT NULL THEN
        SELECT COALESCE(ARRAY_AGG(unit_class), ARRAY['mining_barge', 'plasma_skimmer', 'grav_extractor'])
        INTO harv_classes
        FROM public.spa_unit_configs
        WHERE is_harvester = TRUE AND is_enabled = TRUE;

        SELECT EXISTS (
            SELECT 1
            FROM jsonb_array_elements(cur_squads) AS sq,
                 jsonb_array_elements_text(COALESCE(sq->'units', '[]'::jsonb)) AS u
            WHERE u = ANY(harv_classes)
        ) INTO has_harv;

        IF NOT has_harv THEN
            SELECT COALESCE(ARRAY_AGG((sq->>'id')::int), ARRAY[]::int[])
            INTO used_ids
            FROM jsonb_array_elements(cur_squads) AS sq
            WHERE (sq->>'id') ~ '^[0-9]+$';

            target_id := NULL;
            FOR i IN 5..8 LOOP
                IF NOT (i = ANY(used_ids)) THEN
                    target_id := i;
                    EXIT;
                END IF;
            END LOOP;
            IF target_id IS NULL THEN
                FOR i IN 1..4 LOOP
                    IF NOT (i = ANY(used_ids)) THEN
                        target_id := i;
                        EXIT;
                    END IF;
                END LOOP;
            END IF;

            IF target_id IS NOT NULL THEN
                UPDATE public.spa_ai_presets
                SET squads = cur_squads || jsonb_build_array(
                    jsonb_build_object(
                        'id', target_id,
                        'name', 'Mining Convoy',
                        'formation', 'guard',
                        'doctrine', 'escort_harvesters',
                        'leaderSlot', 0,
                        'units', jsonb_build_array('mining_barge', 'plasma_skimmer', 'command_escort')
                    )
                ),
                updated_at = NOW()
                WHERE preset_key = 'starter_balanced';
            END IF;
        END IF;
    END IF;
END $$;

COMMIT;
