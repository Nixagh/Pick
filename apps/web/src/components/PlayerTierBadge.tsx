import React from 'react';
import type { PlayerTier } from '@banpick/shared';

const tierLabel = (tier: PlayerTier): string =>
  tier === 'TIER_1' ? 'Tier 1 (nhóm điểm thấp)' : 'Tier 2 (nhóm điểm cao)';

export const TierBadge: React.FC<{
  tier: PlayerTier;
  compact?: boolean;
  className?: string;
}> = ({ tier, compact = false, className = '' }) => {
  if (compact) {
    const isTier1 = tier === 'TIER_1';
    return (
      <span
        title={tierLabel(tier)}
        aria-label={tierLabel(tier)}
        className={`inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full border px-1 text-[9px] font-black leading-none ${
          isTier1
            ? 'border-slate-500/60 bg-slate-700/40 text-slate-200'
            : 'border-emerald-500/40 bg-emerald-500/20 text-emerald-300'
        } ${className}`}
      >
        {isTier1 ? '1' : '2'}
      </span>
    );
  }

  if (tier === 'TIER_1') {
    return (
      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border bg-slate-700/30 text-slate-300 border-slate-600 ${className}`}>
        Tier 1
      </span>
    );
  }

  return (
    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border bg-emerald-500/20 text-emerald-400 border-emerald-500/30 ${className}`}>
      Tier 2
    </span>
  );
};

export const PlayerTierBadge = React.memo(function PlayerTierBadge({
  tier,
  compact = false,
  className,
}: {
  tier?: PlayerTier;
  compact?: boolean;
  className?: string;
}) {
  if (!tier) return null;
  return <TierBadge tier={tier} compact={compact} className={className} />;
});
