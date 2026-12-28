-- 061_remove_damage_disable_mechanics.sql
-- Idempotent cleanup of removed damage-based ship function disable/penalty flags
-- (FrontQuadrantWeaponInterlock, AftQuadrantPropulsionPenalty, RearHullBoostScalingEnabled,
-- AsymmetricVulnerabilityEnabled, SubsystemVulnerabilityMask, and payloadConfig.empDisableSec).

BEGIN;

UPDATE spa_unit_configs
SET extended_stats = (
      CASE
        WHEN jsonb_typeof(extended_stats -> 'payloadConfig') = 'object' THEN
          jsonb_set(
            extended_stats,
            '{payloadConfig}',
            (extended_stats -> 'payloadConfig') - 'empDisableSec' - 'emp_disable_sec',
            FALSE
          )
        ELSE extended_stats
      END
    )
    - 'frontQuadrantWeaponInterlock'
    - 'aftQuadrantPropulsionPenalty'
    - 'rearHullBoostScalingEnabled'
    - 'asymmetricVulnerabilityEnabled'
    - 'subsystemVulnerabilityMask',
    updated_at = NOW()
WHERE extended_stats IS NOT NULL
  AND (
    extended_stats ?| ARRAY[
      'frontQuadrantWeaponInterlock',
      'aftQuadrantPropulsionPenalty',
      'rearHullBoostScalingEnabled',
      'asymmetricVulnerabilityEnabled',
      'subsystemVulnerabilityMask'
    ]
    OR (
      jsonb_typeof(extended_stats -> 'payloadConfig') = 'object'
      AND (extended_stats -> 'payloadConfig') ?| ARRAY['empDisableSec', 'emp_disable_sec']
    )
  );

COMMIT;
