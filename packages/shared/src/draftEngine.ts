import { BalanceTier, MatchSummary, RoomConfig, Team } from './types';

export const DEFAULT_ROOM_CONFIG: RoomConfig = {
  maxPlayers: 8,
  numCaptains: 2,
  captainSelectionMethod: 'RANDOM',
  draftPattern: [1, 2, 1, 1, 1],
  turnTimeout: 30, // 30 seconds
  firstPickCaptainIndex: 0, // 0 for Captain 1, 1 for Captain 2
  team1Name: 'Team Xanh',
  team2Name: 'Team Đỏ',
  teamColors: ['blue', 'red'],
  allowManualCaptain: false,
  
  // New Spin Method V2 defaults
  spinMode: 'TRADITIONAL', // Default to traditional for backward compatibility
  spinTheme: 'GLOOMY', // Default theme
  eventProbabilities: {
    ufo: 0.72,
    lightning: 0.07,
    sunbeam: 0.07,
    police: 0.07,
    tornado: 0.07
  }
};

export interface NextTurnResult {
  isFinished: boolean;
  stepIndex: number;
  captainIndex: number;
  picksLeft: number;
}

/**
 * Calculates the next turn state based on draft pattern
 * e.g. draftPattern = [1, 2, 1, 1, 1]
 * If firstPickCaptainIndex = 0:
 *   Step 0: Captain 0 picks 1
 *   Step 1: Captain 1 picks 2
 *   Step 2: Captain 0 picks 1 ...
 * If firstPickCaptainIndex = 1:
 *   Step 0: Captain 1 picks 1
 *   Step 1: Captain 0 picks 2
 *   Step 2: Captain 1 picks 1 ...
 */
export function resolveNextTurn(
  pattern: number[],
  currentStepIndex: number,
  picksRemainingInStep: number,
  totalCaptains: number = 2,
  firstPickCaptainIndex: number = 0
): NextTurnResult {
  const currentCaptain = (firstPickCaptainIndex + currentStepIndex) % totalCaptains;

  // If there are still picks left in the current step (e.g., in a "2" step)
  if (picksRemainingInStep > 1) {
    return {
      isFinished: false,
      stepIndex: currentStepIndex,
      captainIndex: currentCaptain,
      picksLeft: picksRemainingInStep - 1,
    };
  }

  // Advance to next step
  const nextStepIndex = currentStepIndex + 1;
  if (nextStepIndex >= pattern.length) {
    return {
      isFinished: true,
      stepIndex: nextStepIndex,
      captainIndex: -1,
      picksLeft: 0,
    };
  }

  const nextCaptain = (firstPickCaptainIndex + nextStepIndex) % totalCaptains;

  return {
    isFinished: false,
    stepIndex: nextStepIndex,
    captainIndex: nextCaptain,
    picksLeft: pattern[nextStepIndex],
  };
}

/**
 * Calculates team score differences and balance tier
 * Scale: average highest individual score is around 24 points.
 * Total team score for 4 players is around 60 - 96 points.
 */
export function calculateMatchBalance(teamsRecord: Record<string, Team>): MatchSummary {
  const teams = Object.values(teamsRecord);
  const teamScores = teams.map((t) => ({
    teamIndex: t.teamIndex,
    name: t.name,
    score: Math.round(t.players.reduce((sum, p) => sum + (p.score || 0), 0) * 10) / 10,
  }));

  // Update totalScore in teams
  teams.forEach((t) => {
    t.totalScore = Math.round(t.players.reduce((sum, p) => sum + (p.score || 0), 0) * 10) / 10;
  });

  const scores = teamScores.map((ts) => ts.score);
  const maxScore = scores.length > 0 ? Math.max(...scores) : 0;
  const minScore = scores.length > 0 ? Math.min(...scores) : 0;
  const diff = Math.round(Math.abs(maxScore - minScore) * 10) / 10;

  let balanceTier: BalanceTier = 'FAIR';
  // Dưới 2.0 điểm: Kèo cực cân bằng (FAIR)
  // 2.0 - 5.0 điểm: Tương đối cân bằng (BALANCED)
  // Trên 5.0 điểm: Có chênh lệch trình độ (SKILL_GAP)
  if (diff > 5) {
    balanceTier = 'SKILL_GAP';
  } else if (diff >= 2) {
    balanceTier = 'BALANCED';
  } else {
    balanceTier = 'FAIR';
  }

  return {
    teams,
    teamScores,
    scoreDiff: diff,
    balanceTier,
    finishedAt: Date.now(),
  };
}
