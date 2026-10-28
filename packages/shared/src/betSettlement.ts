export interface BetSettlementTeamResult {
  teamId: string;
  teamName: string;
  totalPoints: number;
}

export interface BetSettlementTeamInput {
  id: string;
  name: string;
  totalScore: number;
}

export interface BetSettlementLine {
  teamId: string;
  teamName: string;
  mmr: number;
  finalPoints: number;
  handicap: number;
  betPoints: number;
  rank: number;
}

export type BetSettlementState = 'PENDING' | 'READY' | 'UNAVAILABLE';

export interface BetSettlement {
  state: BetSettlementState;
  maxMmr: number;
  teams: BetSettlementLine[];
  winningTeamId: string | null;
  isDraw: boolean;
}

export interface BetSettlementInput {
  finalizedAt?: number;
  teamResults?: BetSettlementTeamResult[];
  teams?: BetSettlementTeamInput[];
}

const roundDecimal = (value: number): number => Math.round(value * 10) / 10;

const emptySettlement = (state: BetSettlementState): BetSettlement => ({
  state,
  maxMmr: 0,
  teams: [],
  winningTeamId: null,
  isDraw: false,
});

/**
 * Kèo cân bằng theo MMR đội: đội MMR thấp hơn (mạnh hơn) nhận handicap bằng
 * nửa chênh lệch so với đội MMR cao nhất. Điểm thấp nhất sau điều chỉnh thắng.
 */
export const calculateBetSettlement = (input: BetSettlementInput): BetSettlement => {
  if (!Number(input.finalizedAt) || !Array.isArray(input.teamResults) || input.teamResults.length === 0) {
    return emptySettlement('PENDING');
  }
  if (!Array.isArray(input.teams) || input.teams.length === 0) {
    return emptySettlement('UNAVAILABLE');
  }

  const resultByTeam = new Map(input.teamResults.map((team) => [team.teamId, team]));
  const teamInputs = input.teams.filter((team) => team?.id);
  if (teamInputs.length === 0 || teamInputs.some((team) => !resultByTeam.has(team.id))) {
    return emptySettlement('UNAVAILABLE');
  }
  if (teamInputs.some((team) => !Number.isFinite(Number(team.totalScore)))) {
    return emptySettlement('UNAVAILABLE');
  }

  const maxMmr = Math.max(...teamInputs.map((team) => Number(team.totalScore)));
  const teams = teamInputs.map((team) => {
    const result = resultByTeam.get(team.id)!;
    const mmr = Number(team.totalScore);
    const finalPoints = Number(result.totalPoints) || 0;
    const diffTenths = Math.round((maxMmr - mmr) * 10);
    const handicapTenths = Math.round(diffTenths / 2);
    const handicap = handicapTenths / 10;
    return {
      teamId: team.id,
      teamName: team.name || result.teamName || team.id,
      mmr: roundDecimal(mmr),
      finalPoints,
      handicap,
      betPoints: roundDecimal(finalPoints + handicap),
      rank: 0,
    };
  });

  const sortedPoints = [...new Set(teams.map((team) => team.betPoints))].sort((a, b) => a - b);
  teams.forEach((team) => {
    team.rank = sortedPoints.indexOf(team.betPoints) + 1;
  });

  const minPoints = sortedPoints[0];
  const winners = teams.filter((team) => team.betPoints === minPoints);
  return {
    state: 'READY',
    maxMmr: roundDecimal(maxMmr),
    teams: teams.sort((a, b) => a.betPoints - b.betPoints || a.teamName.localeCompare(b.teamName, 'vi')),
    winningTeamId: winners.length === 1 ? winners[0].teamId : null,
    isDraw: winners.length !== 1,
  };
};
