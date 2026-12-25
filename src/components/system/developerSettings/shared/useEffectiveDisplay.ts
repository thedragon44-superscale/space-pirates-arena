// src/components/system/developerSettings/shared/useEffectiveDisplay.ts
import { useMemo } from 'react';
import {
  resolveEffectiveDisplayConfig,
  useDisplayConfigStore,
} from '../../../../config/displayConfigResolver';

export function useEffectiveDisplay() {
  const adminDevConfig = useDisplayConfigStore((s) => s.adminConfig);
  const userDisplaySettings = useDisplayConfigStore((s) => s.userSettings);
  const drsState = useDisplayConfigStore((s) => s.drsState);
  const lastDeviceInfo = useDisplayConfigStore((s) => s.lastDeviceInfo);

  const effectiveDisplay = useMemo(
    () =>
      resolveEffectiveDisplayConfig(
        adminDevConfig,
        userDisplaySettings,
        drsState,
        lastDeviceInfo
      ),
    [adminDevConfig, userDisplaySettings, drsState, lastDeviceInfo]
  );

  return {
    adminDevConfig,
    userDisplaySettings,
    drsState,
    lastDeviceInfo,
    effectiveDisplay,
  };
}
