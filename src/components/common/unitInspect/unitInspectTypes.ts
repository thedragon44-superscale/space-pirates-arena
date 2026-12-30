// src/components/common/unitInspect/unitInspectTypes.ts
import type { SPACosmeticKit } from '@/renderer/webgl2/cosmeticKitLut';

export interface CosmeticInspectOption {
  wireId: number;
  slug: string;
  displayName: string;
  category: 'skin' | 'livery' | 'trail' | 'shield';
  rarity?: string;
  /** Price strictly in integer minor units (cents, BIGINT from PostgreSQL). */
  priceCents?: number;
  primaryHex?: string;
  secondaryHex?: string;
  emissiveHex?: string;
  trailHex?: string;
  shieldHex?: string;
  glbAssetUrl?: string;
  owned?: boolean;
}

export interface UnitWebGLInspectProps {
  unitType: string;
  unitDisplayName?: string;
  /** Direct hex overrides (used when parent controls selection externally). */
  liveryHex?: string;
  emissiveHex?: string;
  trailHex?: string;
  shieldHex?: string;
  /** Optional saved cosmetic kit wireId (from SPACache catalog). */
  cosmeticKitWireId?: number;
  /** Optional unsaved draft cosmetic kit (Pilot Kit Creator live studio preview). */
  cosmeticKit?: Partial<SPACosmeticKit> | null;
  /** Optional faction color for IFF silhouette rim & faction-locked shield preview. */
  factionHex?: string;
  /** Optional fallback faction crest symbol asset key when previewing faction-mode shield crests. */
  factionSymbolKey?: string;
  /** Optional incrementable counter to trigger a live shield impact ripple flash. */
  shieldImpactTrigger?: number;
  /** Optional incrementable counter to trigger a live signature death explosion preview. */
  explosionTrigger?: number;
  /** Optional toggle to show looping projectile + tracer test fire in Hangar/Studio. */
  defaultShowProjectileTest?: boolean;
  /** Optional binary .glb URL from PostgreSQL cosmetic catalog. */
  glbAssetUrl?: string;
  /** Optional DB-backed cosmetic lists to expose live Hangar switchers. */
  liveryOptions?: readonly CosmeticInspectOption[];
  trailOptions?: readonly CosmeticInspectOption[];
  shieldOptions?: readonly CosmeticInspectOption[];
  selectedLiveryWireId?: number;
  selectedTrailWireId?: number;
  selectedShieldWireId?: number;
  onSelectLivery?: (wireId: number) => void;
  onSelectTrail?: (wireId: number) => void;
  onSelectShield?: (wireId: number) => void;
  showControls?: boolean;
  className?: string;
}
