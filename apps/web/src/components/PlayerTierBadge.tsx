import React from 'react';

interface PlayerTierBadgeProps {
  score: number;
  displayName: string;
  allPlayers: { score: number; displayName: string }[];
  className?: string;
}

export const PlayerTierBadge: React.FC<PlayerTierBadgeProps> = ({ score, displayName, allPlayers, className }) => {
  if (!allPlayers || allPlayers.length === 0) {
    return null;
  }

  // Create array of {score, name} objects and sort by score desc, then name asc
  const scoredPlayers = allPlayers.map(p => ({ score: p.score, name: p.displayName }));
  scoredPlayers.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score; // Sort by score descending
    return a.name.localeCompare(b.name); // Then by name ascending for tie-breaking
  });
  
  const totalPlayers = scoredPlayers.length;
  
  // Tier 2: 1/2 people from top (highest scores, then alphabetically for ties)
  // Tier 1: remaining people (lower scores)
  const tier2Count = Math.ceil(totalPlayers / 2);
  
  const tier2Names = scoredPlayers.slice(0, tier2Count).map(p => p.name);
  const tier = tier2Names.includes(displayName) ? 'TIER_2' : 'TIER_1';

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
