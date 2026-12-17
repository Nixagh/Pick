import { BalanceTier, FullWindowParticipationPolicy, MatchSummary, PlayerSelectionMode, ResolvedTeamFormat, RoomConfig, Team } from './types';
import { DEFAULT_SPIN_EVENT_PROBABILITIES } from './spinEvents';

export const PLAYER_SELECTION_WINDOW_DEFAULT = 5;
export const PLAYER_SELECTION_WINDOW_MIN = 1;
export const PLAYER_SELECTION_WINDOW_MAX = 20;
export const PLAYER_SELECTION_DECAY = 0.65;
export const PLAYER_SELECTION_MIN_WEIGHT = 0.15;
/** Cửa sổ đếm lượt Top sau ngày tạo tài khoản để tính bonus cân bằng. */
export const PLAYER_SELECTION_BALANCE_WINDOW = 20;
export const PLAYER_SELECTION_BALANCE_STEP = 0.2;
export const PLAYER_SELECTION_BALANCE_MAX_MULTIPLIER = 2;
/** Ô trọng số thấp nhất admin được nhập; 0% sẽ nói dối vì sampler kẹp sàn 0.01. */
export const PLAYER_SELECTION_WEIGHT_MIN_PERCENT = 1;

export const clampPlayerSelectionWindow = (value: number): number => {
  if (!Number.isFinite(value)) return PLAYER_SELECTION_WINDOW_DEFAULT;
  return Math.min(
    PLAYER_SELECTION_WINDOW_MAX,
    Math.max(PLAYER_SELECTION_WINDOW_MIN, Math.trunc(value)),
  );
};

/**
 * Dãy trọng số admin chỉnh được, đơn vị phần trăm, phần tử thứ i ứng với k = i + 1.
 * k = 0 luôn 100% nên không nằm trong dãy. Làm tròn 2 chữ số để mặc định sinh ra
 * trùng khớp từng giá trị của công thức cũ (0.65, 0.4225, 0.2746, 0.1785, 0.15).
 */
export const buildDefaultSelectionWeights = (windowSize: number): number[] => {
  const size = clampPlayerSelectionWindow(windowSize);
  return Array.from({ length: size }, (_, index) => {
    const weight = Math.max(PLAYER_SELECTION_MIN_WEIGHT, PLAYER_SELECTION_DECAY ** (index + 1));
    return Math.round(weight * 10000) / 100;
  });
};

/**
 * Đổi N thì co giãn dãy tại chỗ: thêm ô lấy giá trị ô cuối, bớt ô thì cắt.
 * Không sinh lại toàn bộ để không âm thầm xoá phần admin đã chỉnh tay.
 */
export const resizeSelectionWeights = (
  weights: readonly number[] | undefined | null,
  windowSize: number,
): number[] => {
  const size = clampPlayerSelectionWindow(windowSize);
  const fallback = buildDefaultSelectionWeights(size);
  const source = Array.isArray(weights) ? weights : [];
  // Chưa có dãy (phòng cũ, admin chưa sửa) thì dùng trọn mặc định, không kéo dài ô đầu.
  if (source.length === 0) return fallback;
  const resized = source.slice(0, size).map((value, index) => {
    const raw = Number(value);
    if (!Number.isFinite(raw) || raw < PLAYER_SELECTION_WEIGHT_MIN_PERCENT || raw > 100) {
      return fallback[index];
    }
    return Math.round(raw * 100) / 100;
  });
  while (resized.length < size) {
    resized.push(resized[resized.length - 1] ?? fallback[resized.length]);
  }
  return resized;
};

export const resolvePlayerSelectionWeight = (
  recentCount: number,
  weights?: readonly number[],
): number => {
  const count = Math.max(0, Number.isFinite(recentCount) ? Math.trunc(recentCount) : 0);
  if (Array.isArray(weights) && weights.length > 0) {
    if (count === 0) return 1;
    const percent = Number(weights[Math.min(count, weights.length) - 1]);
    const safe = Number.isFinite(percent) ? percent : PLAYER_SELECTION_MIN_WEIGHT * 100;
    return Math.round(safe * 100) / 10000;
  }
  return Math.max(
    PLAYER_SELECTION_MIN_WEIGHT,
    Math.round(PLAYER_SELECTION_DECAY ** count * 10000) / 10000,
  );
};

/**
 * Bù người chơi ít so với kỳ vọng dựa trên số trận quan sát được sau ngày tạo tài khoản.
 * expectedCount = tỷ lệ vào Top trung bình của nhóm × số trận người đó quan sát được.
 */
export const resolvePlayerSelectionBalanceMultiplier = (
  expectedCount: number,
  playedCount: number,
): number => {
  const expected = Number.isFinite(expectedCount) ? Math.max(0, expectedCount) : 0;
  const played = Number.isFinite(playedCount) ? Math.max(0, playedCount) : 0;
  const shortfall = Math.max(expected - played, 0);
  return Math.min(
    PLAYER_SELECTION_BALANCE_MAX_MULTIPLIER,
    1 + PLAYER_SELECTION_BALANCE_STEP * shortfall,
  );
};

/**
 * Ưu tiên cứng cho người chưa vào Top trận nào trong cửa sổ. Danh tính mơ hồ
 * (trùng tên, không userId) cũng có recentCount = 0 nên phải loại riêng, nếu không
 * hai người trùng tên sẽ luôn chắc chắn vào Top.
 */
export const isZeroWindowGuaranteed = (
  recentCount: number,
  options: { enabled: boolean; eligible: boolean; ambiguousIdentity: boolean },
): boolean =>
  options.enabled && options.eligible && !options.ambiguousIdentity && recentCount === 0;

export const isFullWindowRestRequired = (
  recentCount: number,
  windowSize: number,
  policy: FullWindowParticipationPolicy,
): boolean => policy === 'REST' && recentCount >= clampPlayerSelectionWindow(windowSize);

export type PlayerSelectionConfig = Pick<
  RoomConfig,
  | 'playerSelectionMode'
  | 'playerSelectionWindowSize'
  | 'playerSelectionFullWindowPolicy'
  | 'playerSelectionWeights'
  | 'playerSelectionZeroGuarantee'
  | 'playerSelectionLossStreakRest'
  | 'playerSelectionLossStreakCount'
>;

export const resolvePlayerSelectionMode = (config: PlayerSelectionConfig): PlayerSelectionMode =>
  config.playerSelectionMode ?? 'UNIFORM';

export const resolvePlayerSelectionWindowSize = (config: PlayerSelectionConfig): number =>
  clampPlayerSelectionWindow(config.playerSelectionWindowSize ?? PLAYER_SELECTION_WINDOW_DEFAULT);

export const resolveFullWindowPolicy = (config: PlayerSelectionConfig): FullWindowParticipationPolicy =>
  config.playerSelectionFullWindowPolicy ?? 'ALLOW';

/** Dãy trọng số của phòng; phòng cũ chưa snapshot dãy thì sinh từ công thức gốc. */
export const resolveSelectionWeights = (config: PlayerSelectionConfig): number[] =>
  resizeSelectionWeights(config.playerSelectionWeights, resolvePlayerSelectionWindowSize(config));

export const resolveZeroWindowGuarantee = (config: PlayerSelectionConfig): boolean =>
  config.playerSelectionZeroGuarantee === true;

export const LOSS_STREAK_REST_DEFAULT = 3;
export const LOSS_STREAK_REST_MIN = 2;
export const LOSS_STREAK_REST_MAX = 10;
/** Trần số phòng đã chốt đọc khi dò chuỗi thua, tránh quét cả DB. */
export const LOSS_STREAK_LOOKBACK_MAX = 20;

export const clampLossStreakCount = (value: number): number => {
  if (!Number.isFinite(value)) return LOSS_STREAK_REST_DEFAULT;
  return Math.min(LOSS_STREAK_REST_MAX, Math.max(LOSS_STREAK_REST_MIN, Math.trunc(value)));
};

export const resolveLossStreakRestEnabled = (config: PlayerSelectionConfig): boolean =>
  config.playerSelectionLossStreakRest !== false;

export const resolveLossStreakCount = (config: PlayerSelectionConfig): number =>
  clampLossStreakCount(config.playerSelectionLossStreakCount ?? LOSS_STREAK_REST_DEFAULT);

/**
 * Chuỗi thua tính trên các series đã chốt gần nhất: vắng mặt hoặc không thua đều cắt chuỗi,
 * nên một lượt nghỉ luôn đủ để người chơi quay lại pool.
 */
export const isLossStreakRestRequired = (
  lossStreak: number,
  streakCount: number,
  enabled: boolean,
): boolean => enabled && lossStreak >= clampLossStreakCount(streakCount);

export const RANDOM_FORMAT_TYPES: ResolvedTeamFormat[] = ['SOLO', 'DUO', 'SQUAD'];
export const RANDOM_FORMAT_WEIGHT_DEFAULTS: Record<ResolvedTeamFormat, number> = {
  SOLO: 20,
  DUO: 30,
  SQUAD: 50,
};

/** Bản đọc an toàn cho dữ liệu cũ/thiếu: chỉ nhận số nguyên 0..100 và tổng đúng 100. */
export const normalizeRandomFormatWeights = (
  input?: Partial<Record<ResolvedTeamFormat, number>> | null,
): Record<ResolvedTeamFormat, number> => {
  const fallback = { ...RANDOM_FORMAT_WEIGHT_DEFAULTS };
  if (!input || typeof input !== 'object') return fallback;
  const values = RANDOM_FORMAT_TYPES.map((format) => {
    const raw = Number((input as Record<string, unknown>)[format]);
    return Number.isFinite(raw) ? Math.round(raw) : NaN;
  });
  if (values.some((value) => !Number.isInteger(value) || value < 0 || value > 100)) return fallback;
  if (values.reduce((sum, value) => sum + value, 0) !== 100) return fallback;
  return { SOLO: values[0], DUO: values[1], SQUAD: values[2] };
};

/** Bốc thể thức theo % đã snapshot; rand phải trả giá trị trong [0, 1). */
export const pickWeightedTeamFormat = (
  weights: Partial<Record<ResolvedTeamFormat, number>> | null | undefined,
  rand: () => number,
): ResolvedTeamFormat => {
  const safe = normalizeRandomFormatWeights(weights);
  const roll = Math.min(0.999999, Math.max(0, rand())) * 100;
  let cursor = 0;
  for (const format of RANDOM_FORMAT_TYPES) {
    cursor += safe[format];
    if (roll < cursor) return format;
  }
  return RANDOM_FORMAT_TYPES[RANDOM_FORMAT_TYPES.length - 1];
};

/**
 * Mặc định BẬT: Ngẫu nhiên quay ra "Đội" thì 2 đội trưởng pick người như chọn thẳng thể thức
 * đó. Đơn và Đôi luôn chia đội theo bậc, cờ không ảnh hưởng.
 */
export const RANDOM_SQUAD_CAPTAIN_DRAFT_DEFAULT = true;

/** Dãy snake mặc định cho "Đội" 2×4: 6 lượt pick, đội trưởng 1 được hai người liên tiếp. */
export const SQUAD_DRAFT_PATTERN: number[] = [1, 2, 1, 1, 1];

export const DEFAULT_ROOM_CONFIG: RoomConfig = {
  maxPlayers: 8,
  numCaptains: 2,
  captainSelectionMethod: 'RANDOM',
  captainTierPickMode: 'RANDOM',
  teamAssignmentMode: 'CAPTAIN_DRAFT',
  draftPattern: [...SQUAD_DRAFT_PATTERN],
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
  playerSelectionWeights: buildDefaultSelectionWeights(PLAYER_SELECTION_WINDOW_DEFAULT),
  playerSelectionZeroGuarantee: false,
  playerSelectionLossStreakRest: true,
  playerSelectionLossStreakCount: LOSS_STREAK_REST_DEFAULT,
  randomFormatWeights: { ...RANDOM_FORMAT_WEIGHT_DEFAULTS },
  randomSquadCaptainDraft: RANDOM_SQUAD_CAPTAIN_DRAFT_DEFAULT,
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
