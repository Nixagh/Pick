import React from 'react';
import { splitPlayersByScoreTier } from '@banpick/shared';
import { PlayerTier } from '../lib/leaderboardUi';

interface TierPlayer {
  score: number;
  displayName: string;
}

interface PlayerTierBadgeProps {
  displayName: string;
  allPlayers: readonly TierPlayer[];
  className?: string;
}

interface TierLookup {
  tierByName: Map<string, PlayerTier>;
}

const tierCache = new WeakMap<readonly TierPlayer[], TierLookup>();

function getTierLookup(allPlayers: readonly TierPlayer[]): TierLookup {
  const cached = tierCache.get(allPlayers);
  if (cached) return cached;

  const { tier2 } = splitPlayersByScoreTier(allPlayers);
  const tier2Players = new Set(tier2);
  const sorted = [...allPlayers].sort(
    (a, b) => b.score - a.score || a.displayName.localeCompare(b.displayName),
  );
  const tierByName = new Map<string, PlayerTier>();
  sorted.forEach((player) => {
    if (!tierByName.has(player.displayName)) {
      tierByName.set(player.displayName, tier2Players.has(player) ? 'TIER_2' : 'TIER_1');
    }
  });

  const lookup: TierLookup = {
    tierByName,
  };
  tierCache.set(allPlayers, lookup);
  return lookup;
}

export const TierBadge: React.FC<{ tier: PlayerTier; className?: string }> = ({
  tier,
  className = '',
}) => {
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
  displayName,
  allPlayers,
  className,
}: PlayerTierBadgeProps) {
  if (!allPlayers || allPlayers.length === 0) {
    return null;
  }

  const { tierByName } = getTierLookup(allPlayers);
  const tier = tierByName.get(displayName);
  if (!tier) return null;

  return <TierBadge tier={tier} className={className} />;
});
