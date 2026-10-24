import React from 'react';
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
  tier2Count: number;
  bestRankByName: Map<string, number>;
}

const tierCache = new WeakMap<readonly TierPlayer[], TierLookup>();

function getTierLookup(allPlayers: readonly TierPlayer[]): TierLookup {
  const cached = tierCache.get(allPlayers);
  if (cached) return cached;

  const sorted = [...allPlayers].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.displayName.localeCompare(b.displayName);
  });

  const bestRankByName = new Map<string, number>();
  sorted.forEach((player, index) => {
    if (!bestRankByName.has(player.displayName)) {
      bestRankByName.set(player.displayName, index);
    }
  });

  const lookup: TierLookup = {
    tier2Count: Math.ceil(sorted.length / 2),
    bestRankByName,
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

  const { tier2Count, bestRankByName } = getTierLookup(allPlayers);
  const rank = bestRankByName.get(displayName);
  const tier = rank !== undefined && rank < tier2Count ? 'TIER_2' : 'TIER_1';

  return <TierBadge tier={tier} className={className} />;
});
