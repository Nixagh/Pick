export type PlayerTier = 'TIER_1' | 'TIER_2';

export interface ScoreTierParticipant {
  score: number;
  displayName?: string;
}

export interface ScoreTierSplit<T> {
  tier1: T[];
  tier2: T[];
}

/**
 * Tier 1 is the lower-score group and must always contain an even number
 * of players. Keep equal scores together whenever an even boundary allows it.
 */
export const splitPlayersByScoreTier = <T extends ScoreTierParticipant>(
  players: readonly T[],
): ScoreTierSplit<T> => {
  const sorted = [...players].sort(
    (a, b) =>
      a.score - b.score ||
      (a.displayName ?? '').localeCompare(b.displayName ?? '', 'vi'),
  );
  const targetTier1Count = sorted.length / 2;
  const evenCuts: number[] = [];

  for (let cut = 2; cut < sorted.length; cut += 2) {
    evenCuts.push(cut);
  }

  const wholeScoreGroupCuts = evenCuts.filter(
    (cut) => sorted[cut - 1].score !== sorted[cut].score,
  );
  const availableCuts =
    wholeScoreGroupCuts.length > 0 ? wholeScoreGroupCuts : evenCuts;
  const cutIndex =
    availableCuts.length > 0
      ? availableCuts.reduce((best, cut) => {
          const cutDistance = Math.abs(cut - targetTier1Count);
          const bestDistance = Math.abs(best - targetTier1Count);
          return cutDistance < bestDistance || (cutDistance === bestDistance && cut < best)
            ? cut
            : best;
        })
      : 0;

  return {
    tier1: sorted.slice(0, cutIndex),
    tier2: sorted.slice(cutIndex),
  };
};
