// src/components/store/storefront/StoreListingCard.tsx
import React from 'react';
import { Coins, Eye, Package, ShoppingCart, Sparkles, UserCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { ChamferButton, TacticalFrame } from '@/components/ui/tactical';
import { cn } from '@/lib/utils';
import { type StoreListing, formatSpaceBucks } from '../../../services/storeService';
import { resolveNarrativeMediaUrl } from '../../../utils/mediaUrl';
import { RankSymbolIcon } from '../../common/RankSymbolIcon';

export interface StoreListingCardProps {
  listing: StoreListing;
  isHero?: boolean;
  inCartQty: number;
  onInspect: (listing: StoreListing) => void;
  onAddToCart: (listing: StoreListing) => void;
  onBuyNow: (listing: StoreListing) => void;
}

export const StoreListingCard: React.FC<StoreListingCardProps> = ({
  listing,
  isHero = false,
  inCartQty,
  onInspect,
  onAddToCart,
  onBuyNow,
}) => {
  const imgUrl = resolveNarrativeMediaUrl(
    listing.thumbnailUrl || listing.imageUrl || listing.pilot?.portraitAssetKey || ''
  );
  const outOfStock =
    listing.stockQuantity !== null &&
    listing.stockQuantity !== undefined &&
    listing.stockQuantity <= 0;
  const isPack = listing.itemType === 'pilot_pack';
  const packCfg = listing.packConfig;
  const pilot = listing.pilot;

  return (
    <TacticalFrame
      variant={isHero ? 'bulkhead' : 'telemetry'}
      chamfer={isHero ? 'lg' : 'md'}
      accent={isHero ? 'amber' : isPack ? 'cyan' : 'magenta'}
      contentClassName={cn(
        isHero
          ? 'p-4 sm:p-5 flex flex-col md:flex-row gap-4 items-stretch md:items-center'
          : 'p-3.5 flex flex-col gap-3 h-full'
      )}
    >
      {/* Artwork / Portrait Preview */}
      <button
        type="button"
        onClick={() => onInspect(listing)}
        title={`Inspect ${listing.title}`}
        className={cn(
          'relative overflow-hidden spa-surface-well spa-chamfer-sm border border-[var(--spa-border-dim)] hover:border-[var(--spa-cyan)] flex items-center justify-center shrink-0 cursor-pointer spa-snap',
          isHero ? 'w-full md:w-52 h-40' : 'w-full h-36'
        )}
      >
        {imgUrl ? (
          <img
            src={imgUrl}
            alt={listing.title}
            className="w-full h-full object-contain p-1.5"
            loading="lazy"
          />
        ) : (
          <div className="flex flex-col items-center gap-1.5 text-[var(--spa-text-muted)]">
            {isPack ? (
              <Package className="size-10 text-[var(--spa-cyan)]/70" />
            ) : (
              <UserCheck className="size-10 text-fuchsia-400/70" />
            )}
            <span className="text-[10px] font-mono uppercase tracking-widest">
              {isPack ? 'Requisition Pack' : 'Pilot Commission'}
            </span>
          </div>
        )}

        {/* Top-left item type pill */}
        <Badge
          variant="outline"
          className={cn(
            'absolute top-2 left-2 text-[9px] font-mono uppercase px-1.5 py-0',
            isPack
              ? 'border-cyan-400/50 bg-slate-950/85 text-cyan-200'
              : 'border-fuchsia-400/50 bg-slate-950/85 text-fuchsia-200'
          )}
        >
          {isPack
            ? packCfg?.packMode
              ? `${packCfg.packMode.replace('_', ' ')} Pack`
              : 'Card Pack'
            : 'Pilot'}
        </Badge>

        {/* Top-right owned count pill */}
        {(listing.ownedCount ?? 0) > 0 && (
          <Badge
            variant="outline"
            className="absolute top-2 right-2 text-[9px] font-mono border-emerald-400/50 bg-slate-950/85 text-emerald-300"
          >
            Owned: {listing.ownedCount}
          </Badge>
        )}

        {/* Bottom-left In Cart badge */}
        {inCartQty > 0 && (
          <Badge
            variant="outline"
            className="absolute bottom-2 left-2 text-[9px] font-mono border-[var(--spa-amber)] bg-slate-950/90 text-[var(--spa-amber-hot)] spa-tabular"
          >
            In Cart ({inCartQty})
          </Badge>
        )}
      </button>

      {/* Details & Actions */}
      <div className="flex-1 min-w-0 flex flex-col justify-between gap-2.5">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              {isHero && (
                <div className="inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-amber-hot)] mb-0.5">
                  <Sparkles className="size-3" />
                  <span>Featured Fleet Drop</span>
                </div>
              )}
              <h3 className="font-display font-bold uppercase tracking-wider text-sm sm:text-base text-[var(--spa-text-primary)] truncate">
                {listing.title}
              </h3>
              {pilot && (
                <div className="flex items-center gap-1.5 text-[11px] font-mono text-[var(--spa-text-secondary)] mt-0.5">
                  <RankSymbolIcon rankSlug={pilot.rankSlug} size={12} />
                  <span className="uppercase">{pilot.rankSlug.replace('_', ' ')}</span>
                  {pilot.callsign && <span className="text-[var(--spa-cyan)]">"{pilot.callsign}"</span>}
                </div>
              )}
            </div>

            <div className="text-right shrink-0">
              <div className="inline-flex items-center gap-1 px-2 py-0.5 spa-chamfer-sm bg-[rgba(255,157,0,0.14)] border border-[var(--spa-border-amber)] font-mono text-xs font-bold text-[var(--spa-amber-hot)]">
                <Coins className="size-3" />
                <span>{formatSpaceBucks(listing.priceCents)}</span>
              </div>
              {listing.stockQuantity != null && (
                <div className="text-[10px] font-mono text-[var(--spa-text-muted)] mt-0.5">
                  {outOfStock ? 'Sold Out' : `${listing.stockQuantity} left`}
                </div>
              )}
            </div>
          </div>

          {listing.description && (
            <p className="text-xs text-[var(--spa-text-secondary)] line-clamp-2 leading-relaxed">
              {listing.description}
            </p>
          )}

          {isPack && packCfg && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {packCfg.cardsPerPack > 0 && (
                <Badge variant="outline" className="text-[10px] font-mono border-slate-700 text-slate-300">
                  {packCfg.cardsPerPack} Random Pull{packCfg.cardsPerPack === 1 ? '' : 's'}
                </Badge>
              )}
              {(packCfg.guaranteedPilotIds?.length ?? 0) > 0 && (
                <Badge variant="outline" className="text-[10px] font-mono border-emerald-500/40 text-emerald-300">
                  +{packCfg.guaranteedPilotIds?.length} Guaranteed Pilot
                  {(packCfg.guaranteedPilotIds?.length ?? 0) > 1 ? 's' : ''}
                </Badge>
              )}
              {packCfg.guaranteedRankSlug && (packCfg.guaranteedRankCount ?? 0) > 0 && (
                <Badge variant="outline" className="text-[10px] font-mono border-amber-500/40 text-amber-200">
                  {packCfg.guaranteedRankCount}x {packCfg.guaranteedRankSlug.replace('_', ' ')}
                  {packCfg.guaranteedRankExact ? '' : '+'}
                </Badge>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 pt-1">
          <ChamferButton
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onInspect(listing)}
            title={`Inspect ${listing.title}`}
            aria-label={`Inspect ${listing.title}`}
          >
            <Eye className="size-3.5" />
          </ChamferButton>
          <ChamferButton
            type="button"
            variant="telemetry"
            size="sm"
            disabled={outOfStock}
            onClick={() => onAddToCart(listing)}
            className="flex-1"
          >
            <ShoppingCart className="size-3.5" />
            <span>{outOfStock ? 'Sold Out' : 'Add to Cart'}</span>
          </ChamferButton>
          <ChamferButton
            type="button"
            variant="primary"
            size="sm"
            disabled={outOfStock}
            onClick={() => onBuyNow(listing)}
            className="flex-1"
          >
            <span>Buy Now</span>
          </ChamferButton>
        </div>
      </div>
    </TacticalFrame>
  );
};
