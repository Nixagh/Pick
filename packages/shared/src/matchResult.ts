export type MatchResultSource = 'ranking' | 'legacy';

export type EffectiveMatchResult =
  | { state: 'WINNER'; teamId: string; source: MatchResultSource }
  | { state: 'DRAW'; source: MatchResultSource }
  | { state: 'PENDING' }
  | { state: 'NONE' };

export interface RankingResultInput {
  /** Shape tóm tắt từ API lịch sử. */
  finalized?: boolean;
  winner?: string | null;
  /** Shape đầy đủ trong matchSummary.ranking. */
  finalizedAt?: number;
  winningTeamId?: string | null;
  teamResults?: Array<{ teamId: string; totalPoints: number }>;
}

export interface MatchResultInput {
  ranking?: RankingResultInput | null;
  winningTeamId?: string | null;
}

const normalizeLegacyWinner = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null;

const isFinalized = (ranking: RankingResultInput): boolean =>
  ranking.finalized === true || Number(ranking.finalizedAt) > 0;

const inferWinner = (ranking: RankingResultInput): string | null => {
  const teams = Array.isArray(ranking.teamResults) ? ranking.teamResults : [];
  if (teams.length === 0) return null;
  const minPoints = Math.min(...teams.map((team) => Number(team.totalPoints) || 0));
  const winners = teams.filter((team) => (Number(team.totalPoints) || 0) === minPoints);
  return winners.length === 1 ? winners[0].teamId : null;
};

/**
 * Ranking đã chốt là nguồn chuẩn. Legacy winningTeamId chỉ dùng khi trận
 * chưa từng có ranking; ranking đang dở không được fallback để tránh hiển thị sai.
 */
export const resolveEffectiveMatchResult = (input: MatchResultInput): EffectiveMatchResult => {
  const { ranking } = input;
  if (ranking) {
    if (!isFinalized(ranking)) return { state: 'PENDING' };

    const rawWinner =
      ranking.winner !== undefined ? ranking.winner : ranking.winningTeamId;
    const winner = normalizeLegacyWinner(rawWinner);
    if (winner && winner.toUpperCase() !== 'DRAW') {
      return { state: 'WINNER', teamId: winner, source: 'ranking' };
    }
    if (rawWinner === undefined) {
      const inferred = inferWinner(ranking);
      if (inferred) return { state: 'WINNER', teamId: inferred, source: 'ranking' };
    }
    return { state: 'DRAW', source: 'ranking' };
  }

  const legacy = normalizeLegacyWinner(input.winningTeamId);
  if (!legacy) return { state: 'NONE' };
  if (legacy.toUpperCase() === 'DRAW') return { state: 'DRAW', source: 'legacy' };
  return { state: 'WINNER', teamId: legacy, source: 'legacy' };
};
