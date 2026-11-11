import { BalanceTier, FullWindowParticipationPolicy, MatchSummary, PlayerSelectionMode, RoomConfig, Team } from './types';
import { DEFAULT_SPIN_EVENT_PROBABILITIES } from './spinEvents';

export const PLAYER_SELECTION_WINDOW_DEFAULT = 5;
export const PLAYER_SELECTION_WINDOW_MIN = 1;
export const PLAYER_SELECTION_WINDOW_MAX = 20;
export const PLAYER_SELECTION_DECAY = 0.65;
export const PLAYER_SELECTION_MIN_WEIGHT = 0.15;

export const clampPlayerSelectionWindow = (value: number): number => {
  if (!Number.isFinite(value)) return PLAYER_SELECTION_WINDOW_DEFAULT;
  return Math.min(
    PLAYER_SELECTION_WINDOW_MAX,
    Math.max(PLAYER_SELECTION_WINDOW_MIN, Math.trunc(value)),
  );
};

export const resolvePlayerSelectionWeight = (recentCount: number): number => {
  const count = Math.max(0, Number.isFinite(recentCount) ? recentCount : 0);
  return Math.max(
    PLAYER_SELECTION_MIN_WEIGHT,
    Math.round(PLAYER_SELECTION_DECAY ** count * 10000) / 10000,
  );
};

export const isFullWindowRestRequired = (
  recentCount: number,
  windowSize: number,
  policy: FullWindowParticipationPolicy,
): boolean => policy === 'REST' && recentCount >= clampPlayerSelectionWindow(windowSize);

export type PlayerSelectionConfig = Pick<
  RoomConfig,
  'playerSelectionMode' | 'playerSelectionWindowSize' | 'playerSelectionFullWindowPolicy'
>;

export const resolvePlayerSelectionMode = (config: PlayerSelectionConfig): PlayerSelectionMode =>
  config.playerSelectionMode ?? 'UNIFORM';

export const resolvePlayerSelectionWindowSize = (config: PlayerSelectionConfig): number =>
  clampPlayerSelectionWindow(config.playerSelectionWindowSize ?? PLAYER_SELECTION_WINDOW_DEFAULT);

export const resolveFullWindowPolicy = (config: PlayerSelectionConfig): FullWindowParticipationPolicy =>
  config.playerSelectionFullWindowPolicy ?? 'ALLOW';

export const DEFAULT_ROOM_CONFIG: RoomConfig = {
  maxPlayers: 8,
  numCaptains: 2,
  captainSelectionMethod: 'RANDOM',
  captainTierPickMode: 'RANDOM',
  teamAssignmentMode: 'CAPTAIN_DRAFT',
  draftPattern: [1, 2, 1, 1, 1],
  turnTimeout: 30, // 30 seconds
  firstPickCaptainIndex: 0, // 0 for Captain 1, 1 for Captain 2
  team1Name: 'Team Xanh',
  team2Name: 'Team Đỏ',
  teamColors: ['blue', 'red'],

  // New Spin Method V2 defaults
  spinMode: 'TRADITIONAL', // Default to traditional for backward compatibility
  spinTheme: 'GLOOMY', // Default theme
  eventProbabilities: { ...DEFAULT_SPIN_EVENT_PROBABILITIES },

  playerSelectionMode: 'RECENT_WINDOW',
  playerSelectionWindowSize: PLAYER_SELECTION_WINDOW_DEFAULT,
  playerSelectionFullWindowPolicy: 'ALLOW',
  minigameEnabled: false,
  minigameMode: 'FIRST_PICK',
  clanPickMode: 'HOST_REROLL',
  clanPickAllowDuplicates: false,
};

export interface NextTurnResult {
  isFinished: boolean;
  stepIndex: number;
  captainIndex: number;
  picksLeft: number;
}

/** Palette dùng chung server/web; màu lạ vẫn được giữ nguyên để hiển thị theo token. */
export const TEAM_COLOR_PALETTE = [
  'blue',
  'red',
  'emerald',
  'amber',
  'violet',
  'sky',
  'rose',
  'lime',
  'teal',
  'fuchsia',
];

/** Màu của đội thứ index, tự bù từ palette khi cấu hình thiếu. */
export const resolveTeamColor = (config: RoomConfig, index: number): string =>
  config.teamColors?.[index] || TEAM_COLOR_PALETTE[index % TEAM_COLOR_PALETTE.length];

/** Gợi ý tên đội theo màu mặc định; ngoài palette dùng "Đội N". */
export const TEAM_NAME_SUGGESTIONS = [
  'Team Xanh',
  'Team Đỏ',
  'Team Xanh Lá',
  'Team Vàng',
  'Team Tím',
  'Team Xanh Trời',
  'Team Hồng',
  'Team Chanh',
  'Team Ngọc',
  'Team Hồng Sen',
];

export const suggestTeamName = (index: number): string =>
  TEAM_NAME_SUGGESTIONS[index] ?? `Đội ${index + 1}`;

/** Tên đội thứ index, ưu tiên teamNames rồi tới team1Name/team2Name cũ. */
export const resolveTeamName = (config: RoomConfig, index: number): string => {
  const custom = config.teamNames?.[index];
  if (custom?.trim()) return custom.trim();
  if (index === 0 && config.team1Name?.trim()) return config.team1Name.trim();
  if (index === 1 && config.team2Name?.trim()) return config.team2Name.trim();
  return suggestTeamName(index);
};

/** Bù tên cho đủ số đội, giữ tên host đã nhập; teamNames[0..1] đồng bộ team1Name/team2Name. */
export const ensureTeamNames = (config: RoomConfig): string[] =>
  Array.from({ length: Math.max(config.numCaptains, 2) }, (_, index) => {
    const custom = config.teamNames?.[index];
    if (custom?.trim()) return custom.trim();
    if (index === 0 && config.team1Name?.trim()) return config.team1Name.trim();
    if (index === 1 && config.team2Name?.trim()) return config.team2Name.trim();
    return suggestTeamName(index);
  });

/** Bù màu cho đủ số đội trước khi lưu/áp dụng cấu hình. */
export const ensureTeamColors = (config: RoomConfig): string[] => {
  const colors = Array.isArray(config.teamColors) ? [...config.teamColors] : [];
  while (colors.length < config.numCaptains) {
    colors.push(TEAM_COLOR_PALETTE[colors.length % TEAM_COLOR_PALETTE.length]);
  }
  return colors;
};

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

  let balanceTier: BalanceTier;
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
