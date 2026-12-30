// src/components/common/pilotCards/CollectorCardAccents.tsx
import React, { useEffect, useState } from 'react';
import type { CardFramePreset } from '@/renderer/webgl2/cosmeticKitLut';
import { cn } from '@/lib/utils';
import { resolveNarrativeMediaUrl } from '@/utils/mediaUrl';
import { collectorCardRgba as rgba } from './collectorCardStyle';

// --- Layer 4: Rarity / Faction Frame Accents ---

export const CollectorCardFrameAccents: React.FC<{
  preset: CardFramePreset;
  cornerColor: string;
}> = React.memo(({ preset, cornerColor }) => {
  if (preset === 'standard') return null;

  return (
    <div aria-hidden="true" className="absolute inset-0 pointer-events-none z-[22]">
      {/* Corner tactical chevrons & preset-specific geometry */}
      <svg className="absolute inset-0 w-full h-full" viewBox="0 0 200 300" preserveAspectRatio="none">
        <path
          d="M12 4 L4 12 L4 30 M188 4 L196 12 L196 30 M4 270 L4 288 L12 296 M196 270 L196 288 L188 296"
          fill="none"
          stroke={cornerColor}
          strokeWidth={preset === 'legendary_animated' || preset === 'esports_championship' ? '2.4' : '1.8'}
          strokeOpacity="0.92"
        />
        {(preset === 'epic_gilded' || preset === 'legendary_animated' || preset === 'esports_championship') && (
          <path
            d="M42 4 L158 4 M42 296 L158 296"
            fill="none"
            stroke={cornerColor}
            strokeWidth="1.6"
            strokeDasharray={preset === 'legendary_animated' ? '12 4 4 4' : 'none'}
            strokeOpacity="0.88"
          />
        )}
        {preset === 'esports_championship' && (
          <path
            d="M84 4 L100 13 L116 4 M84 296 L100 287 L116 296"
            fill="none"
            stroke={cornerColor}
            strokeWidth="2.0"
            strokeOpacity="0.95"
          />
        )}
        {preset === 'stealth_carbon' && (
          <path
            d="M22 4 L34 4 M166 4 L178 4 M4 135 L4 165 M196 135 L196 165"
            fill="none"
            stroke={cornerColor}
            strokeWidth="2.2"
            strokeOpacity="0.8"
          />
        )}
        {preset === 'crystalline_prism' && (
          <g fill="none" stroke={cornerColor} strokeWidth="1.4" strokeOpacity="0.9">
            <polygon points="10,4 16,10 10,16 4,10" />
            <polygon points="190,4 196,10 190,16 184,10" />
            <polygon points="10,284 16,290 10,296 4,290" />
            <polygon points="190,284 196,290 190,296 184,290" />
          </g>
        )}
        {preset === 'hazard_industrial' && (
          <g fill={cornerColor} opacity="0.9">
            <rect x="6" y="6" width="5" height="5" />
            <rect x="189" y="6" width="5" height="5" />
            <rect x="6" y="289" width="5" height="5" />
            <rect x="189" y="289" width="5" height="5" />
          </g>
        )}
      </svg>
    </div>
  );
});
CollectorCardFrameAccents.displayName = 'CollectorCardFrameAccents';

// --- Optional Team Crest Watermark & Esports Sponsor Ribbon ---

export const CollectorCardCrestWatermark: React.FC<{
  assetKey?: string | null;
  opacity: number;
  tintHex?: string;
  className?: string;
}> = React.memo(({ assetKey, opacity, tintHex, className }) => {
  const [broken, setBroken] = useState(false);
  const url = resolveNarrativeMediaUrl(assetKey || undefined);
  useEffect(() => setBroken(false), [url]);

  if (!url || broken || opacity <= 0.01) return null;

  return (
    <div
      aria-hidden="true"
      className={cn(
        'absolute inset-0 flex items-center justify-center pointer-events-none z-[6]',
        className
      )}
    >
      <img
        src={url}
        alt=""
        onError={() => setBroken(true)}
        draggable={false}
        className="w-[62%] h-[62%] object-contain select-none"
        style={{
          opacity: Math.max(0.02, Math.min(0.85, opacity)),
          filter: tintHex ? `drop-shadow(0 0 12px ${rgba(tintHex, 0.55)})` : undefined,
        }}
      />
    </div>
  );
});
CollectorCardCrestWatermark.displayName = 'CollectorCardCrestWatermark';

export const CollectorCardSponsorRibbon: React.FC<{
  tag?: string | null;
  accentHex: string;
  className?: string;
}> = React.memo(({ tag, accentHex, className }) => {
  const clean = (tag || '').trim();
  if (!clean) return null;

  return (
    <div
      className={cn(
        'pointer-events-none z-[25] inline-flex items-center rounded border px-1.5 py-[1px] font-mono text-[7.5px] font-bold uppercase tracking-[0.16em] backdrop-blur-sm max-w-[85%] truncate',
        className
      )}
      style={{
        borderColor: rgba(accentHex, 0.55),
        backgroundColor: 'rgba(5, 8, 17, 0.82)',
        color: accentHex,
      }}
    >
      {clean}
    </div>
  );
});
CollectorCardSponsorRibbon.displayName = 'CollectorCardSponsorRibbon';

