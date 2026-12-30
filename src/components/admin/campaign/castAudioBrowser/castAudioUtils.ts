// src/components/admin/campaign/castAudioBrowser/castAudioUtils.ts
import type {
  CampaignAdminSnapshot,
  StudioMediaListing,
} from '@/services/campaignAdminService';
import type { LoreNation, SPAAICommander } from '@/services/spaService';
import { FACTION_FRAME_THEMES } from '@/utils/factionStyles';

export interface CastAudioBrowserPanelProps {
  snapshot: CampaignAdminSnapshot;
  media: StudioMediaListing;
  nations: LoreNation[];
  commanders?: SPAAICommander[];
  refreshNonce?: number;
  onSnapshotUpdated: (next: CampaignAdminSnapshot) => void;
  onMediaRefresh: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}

export const FRAME_STYLES = Object.keys(FACTION_FRAME_THEMES);
export const NEUTRAL_FACTION_SENTINEL = '__neutral__';

export const FRAMING_VIEWPORT_OPTIONS = [
  { value: 'comms' as const, label: 'Comms-HUD Crop' },
  { value: 'stage' as const, label: 'Full-Stage Default' },
];

export function slugifyCastToken(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function inferFrameStyleFromFaction(raw?: string | null): string {
  const s = (raw || '').toLowerCase();
  if (s.includes('iun') || s.includes('peace')) return 'iun';
  if (s.includes('voss') || s.includes('syndicate')) return 'voss';
  if (s.includes('cloud') || s.includes('league')) return 'cloud';
  if (s.includes('vesper') || s.includes('royal')) return 'vesper';
  return 'corsair';
}
