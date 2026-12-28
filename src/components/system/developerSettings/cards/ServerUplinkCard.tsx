// src/components/system/developerSettings/cards/ServerUplinkCard.tsx
import React from 'react';
import { TacticalFrame } from '@/components/ui/tactical';
import { ServerEndpointPicker } from '../../ServerEndpointPicker';
import { getUplinkVisibility } from '../searchUtils';

export interface ServerUplinkCardProps {
  normalizedFilter: string;
  className?: string;
}

export const ServerUplinkCard: React.FC<ServerUplinkCardProps> = ({
  normalizedFilter,
  className,
}) => {
  if (!getUplinkVisibility(normalizedFilter)) return null;

  return (
    <TacticalFrame
      variant="telemetry"
      chamfer="md"
      accent="cyan"
      className={className}
      contentClassName="p-5 gap-4"
    >
      <div className="border-b border-[var(--spa-border-dim)] pb-3">
        <h2 className="font-display text-lg font-bold uppercase tracking-[0.08em] text-[var(--spa-cyan)] leading-none">
          Backend Server Uplink
        </h2>
        <p className="text-xs text-[var(--spa-text-secondary)] mt-1">
          {__ENABLE_ADMIN_TOOLS__
            ? 'Point this client at the live server, your Raspberry Pi, local dev server, or a custom LAN/WAN host at runtime.'
            : "Connected to the official Space Pirate's Arena live server."}
        </p>
      </div>
      <ServerEndpointPicker />
    </TacticalFrame>
  );
};
