import {
  clampLossStreakCount,
  clampPlayerSelectionWindow,
  ClanPickMode,
  DEFAULT_ROOM_CONFIG,
  ensureTeamColors,
  ensureTeamNames,
  LOSS_STREAK_REST_DEFAULT,
  RANDOM_SQUAD_CAPTAIN_DRAFT_DEFAULT,
  SQUAD_DRAFT_PATTERN,
  normalizeRandomFormatWeights,
  resizeSelectionWeights,
  ResolvedTeamFormat,
  RoomConfig,
  TEAM_FORMAT_SPECS,
} from '@banpick/shared';
import { SpinConfig, spinConfigService } from '../spinConfigService';
import { cloneBetRulesSnapshot, resolveBetRuleSettings } from './betRules';
import { clonePaymentRulesSnapshot, resolvePaymentRuleSettings } from './paymentRules';

const normalizeSelectionWindow = clampPlayerSelectionWindow;

/**
 * Ép ràng buộc của thể thức 8 người: SOLO/DUO/SQUAD cố định số đội + Top N;
 * RANDOM cố định chia tự động + captain ngẫu nhiên và chờ server chốt sau khi quay.
 */
export const applyTeamFormatConstraints = (config: RoomConfig): RoomConfig => {
  if (!config.teamFormat) return config;

  const next: RoomConfig = { ...config };
  if (config.teamFormat === 'RANDOM') {
    next.teamAssignmentMode = 'AUTO_TIER';
    next.captainSelectionMethod = 'RANDOM';
    next.maxPlayers = 8;
    next.resolvedTeamFormat = undefined;
  } else {
    const spec = TEAM_FORMAT_SPECS[config.teamFormat];
    next.numCaptains = spec.numCaptains;
    next.maxPlayers = spec.maxPlayers;
    next.resolvedTeamFormat = config.teamFormat;
    if (config.teamFormat === 'SOLO') {
      next.teamAssignmentMode = 'AUTO_TIER';
      next.captainSelectionMethod = 'RANDOM';
    }
  }
  if (next.numCaptains !== 2) {
    next.minigameEnabled = false;
    next.minigameMode = 'FIRST_PICK';
  }

  const teamNames = ensureTeamNames(next);
  const named: RoomConfig = {
    ...next,
    teamNames,
    team1Name: teamNames[0] ?? next.team1Name,
    team2Name: teamNames[1] ?? next.team2Name,
  };
  return { ...named, teamColors: ensureTeamColors(named) };
};

const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Bỏ các ký tự dễ nhầm (I/O/0/1) để host đọc mã phòng qua giọng nói vẫn chính xác. */
export const makeRoomCode = (): string =>
  Array.from(
    { length: 6 },
    () => ROOM_CODE_CHARS.charAt(Math.floor(Math.random() * ROOM_CODE_CHARS.length))
  ).join('');

/** Cấu hình quay số mặc định lấy từ bảng cấu hình chung, các phòng tạo sau đó thừa kế. */
export const buildInitialConfig = (overrides?: Partial<RoomConfig>): RoomConfig => {
  const spinDefaults = spinConfigService.get();
  const config: RoomConfig = {
    ...DEFAULT_ROOM_CONFIG,
    spinMode: spinDefaults.defaultSpinMode,
    spinTheme: spinDefaults.defaultTheme,
    eventProbabilities: spinDefaults.eventProbabilities,
    ...overrides,
    ...(overrides?.teamNames ? { teamNames: [...overrides.teamNames] } : {}),
  };
  // N/policy là setting admin; chỉ override nội bộ được quyền ghi đè default phòng.
  const selection = resolveSelectionSettings(spinDefaults, overrides ?? {});
  const withSelection = { ...config, ...selection };
  const withBetRules = { ...withSelection, ...resolveBetRuleSettings(spinDefaults, withSelection) };
  const withPayment = {
    ...withBetRules,
    ...resolvePaymentRuleSettings(spinDefaults, withBetRules),
  };
  const withNames = { ...withPayment, teamNames: ensureTeamNames(withPayment) };
  const withAll = { ...withNames, teamColors: ensureTeamColors(withNames) };
  return applyTeamFormatConstraints(withAll);
};

/** N cửa sổ, chính sách nghỉ, dãy trọng số và guarantee là setting admin; host chỉ được đổi mode. */
type SelectionSnapshot = Pick<
  RoomConfig,
  | 'playerSelectionMode'
  | 'playerSelectionWindowSize'
  | 'playerSelectionFullWindowPolicy'
  | 'playerSelectionWeights'
  | 'playerSelectionZeroGuarantee'
  | 'playerSelectionLossStreakRest'
  | 'playerSelectionLossStreakCount'
  | 'randomFormatWeights'
  | 'randomSquadCaptainDraft'
>;

export const resolveSelectionSettings = (
  adminConfig: Pick<
    SpinConfig,
    | 'selectionHistoryWindow'
    | 'selectionFullWindowPolicy'
    | 'selectionWeights'
    | 'selectionZeroGuarantee'
    | 'selectionLossStreakRest'
    | 'selectionLossStreakCount'
    | 'randomFormatWeights'
    | 'randomSquadCaptainDraft'
  >,
  config: SelectionSnapshot
): SelectionSnapshot => {
  const windowSize = normalizeSelectionWindow(
    config.playerSelectionWindowSize ?? adminConfig.selectionHistoryWindow
  );
  return {
    playerSelectionMode: config.playerSelectionMode ?? DEFAULT_ROOM_CONFIG.playerSelectionMode ?? 'RECENT_WINDOW',
    playerSelectionWindowSize: windowSize,
    playerSelectionFullWindowPolicy:
      config.playerSelectionFullWindowPolicy ?? adminConfig.selectionFullWindowPolicy ?? 'ALLOW',
    playerSelectionWeights: resizeSelectionWeights(
      config.playerSelectionWeights ?? adminConfig.selectionWeights,
      windowSize
    ),
    playerSelectionZeroGuarantee:
      config.playerSelectionZeroGuarantee ?? adminConfig.selectionZeroGuarantee ?? false,
    playerSelectionLossStreakRest:
      config.playerSelectionLossStreakRest ?? adminConfig.selectionLossStreakRest ?? true,
    playerSelectionLossStreakCount: clampLossStreakCount(
      config.playerSelectionLossStreakCount ?? adminConfig.selectionLossStreakCount ?? LOSS_STREAK_REST_DEFAULT
    ),
    randomFormatWeights: normalizeRandomFormatWeights(
      config.randomFormatWeights ?? adminConfig.randomFormatWeights
    ),
    randomSquadCaptainDraft:
      config.randomSquadCaptainDraft ??
      adminConfig.randomSquadCaptainDraft ??
      RANDOM_SQUAD_CAPTAIN_DRAFT_DEFAULT,
  };
};

/**
 * Thể thức Ngẫu nhiên quyết định quyền chọn Tộc/Hệ: ra Đội thì đội trưởng chọn,
 * ra Đơn/Đôi vẫn là luồng Host quay. Chỉ áp dụng sau khi server đã chốt thể thức.
 */
export const resolveClanPickModeForFormat = (format?: ResolvedTeamFormat): ClanPickMode | undefined => {
  if (!format) return undefined;
  return format === 'SQUAD' ? 'CAPTAIN_PICK' : 'HOST_REROLL';
};

export const applyResolvedFormatLocks = (config: RoomConfig): RoomConfig => {
  if (config.teamFormat !== 'RANDOM') return config;
  const clanPickMode = resolveClanPickModeForFormat(config.resolvedTeamFormat);
  const next: RoomConfig = { ...config };
  let changed = false;
  if (clanPickMode && config.clanPickMode !== clanPickMode) {
    next.clanPickMode = clanPickMode;
    changed = true;
  }
  // Lobby khóa AUTO_TIER cho Ngẫu nhiên từ trước khi quay; admin bật cờ thì trận ra "Đội"
  // phải về luồng đội trưởng pick y như chọn thẳng thể thức đó.
  if (config.resolvedTeamFormat === 'SQUAD' && config.randomSquadCaptainDraft === true) {
    const spec = TEAM_FORMAT_SPECS.SQUAD;
    const needed = spec.numCaptains * (spec.teamSize - 1);
    // Lobby ẩn khối draft khi đang chọn Ngẫu nhiên nên dãy có thể còn sót của cấu hình
    // 3–4 đội cũ; dãy ngắn hơn sẽ kết thúc draft sớm và bỏ người chưa vào đội.
    const fits =
      (config.draftPattern || []).reduce((sum, step) => sum + step, 0) === needed;
    if (
      config.teamAssignmentMode !== 'CAPTAIN_DRAFT' ||
      config.captainSelectionMethod !== 'RANDOM_SAME_TIER' ||
      config.captainTierPickMode !== 'RANDOM' ||
      !fits
    ) {
      next.teamAssignmentMode = 'CAPTAIN_DRAFT';
      next.captainSelectionMethod = 'RANDOM_SAME_TIER';
      next.captainTierPickMode = 'RANDOM';
      next.draftPattern = fits ? config.draftPattern : [...SQUAD_DRAFT_PATTERN];
      changed = true;
    }
  }
  return changed ? next : config;
};

export const mergeConfig = (current: RoomConfig, partial: Partial<RoomConfig>): RoomConfig => {
  const nextConfig: RoomConfig = {
    ...current,
    ...partial,
    ...(partial.eventProbabilities
      ? { eventProbabilities: { ...current.eventProbabilities, ...partial.eventProbabilities } }
      : {}),
  };

  // Giữ teamNames và hai field tên cũ đồng bộ để dữ liệu lịch sử/UI cũ vẫn đọc đúng.
  if (partial.teamNames) {
    const names = partial.teamNames.map((name) => name.trim());
    nextConfig.teamNames = names;
    nextConfig.team1Name = names[0] ?? nextConfig.team1Name;
    nextConfig.team2Name = names[1] ?? nextConfig.team2Name;
  } else if (partial.team1Name !== undefined || partial.team2Name !== undefined) {
    if (nextConfig.teamNames) {
      const names = [...nextConfig.teamNames];
      if (partial.team1Name !== undefined) names[0] = partial.team1Name;
      if (partial.team2Name !== undefined) names[1] = partial.team2Name;
      nextConfig.teamNames = names;
    }
  }

  if (nextConfig.numCaptains > nextConfig.maxPlayers) {
    throw new Error('Số đội trưởng không được vượt quá số người vào vòng Draft');
  }

  // Minigame chỉ hỗ trợ 2 đội; đổi sang 3-4 đội thì tự tắt để UI không hiện lựa chọn không hợp lệ.
  if (nextConfig.numCaptains !== 2) {
    nextConfig.minigameEnabled = false;
    nextConfig.minigameMode = 'FIRST_PICK';
  }

  const resolvedSelection = resolveSelectionSettings(spinConfigService.get(), nextConfig);
  const selectedConfig: RoomConfig = { ...nextConfig, ...resolvedSelection };
  // Luật kèo cũng là setting admin: phòng giữ bản snapshot riêng, không đổi theo cấu hình về sau.
  const withBetRules: RoomConfig = {
    ...selectedConfig,
    ...resolveBetRuleSettings(spinConfigService.get(), selectedConfig),
  };
  const withPayment: RoomConfig = {
    ...withBetRules,
    ...resolvePaymentRuleSettings(spinConfigService.get(), withBetRules),
  };

  // Tăng số đội thì bù ngay tên gợi ý để Lobby luôn có sẵn tên cho mọi đội.
  const teamNames = ensureTeamNames(withPayment);
  const namedConfig: RoomConfig = {
    ...withPayment,
    teamNames,
    team1Name: teamNames[0] ?? withPayment.team1Name,
    team2Name: teamNames[1] ?? withPayment.team2Name,
  };
  return { ...namedConfig, teamColors: ensureTeamColors(namedConfig) };
};

/** Tạo bản sao sâu để phòng reset không chia sẻ mảng/config với phòng cũ. */
export const cloneConfig = (config: RoomConfig): RoomConfig => ({
  ...config,
  draftPattern: [...config.draftPattern],
  teamColors: [...config.teamColors],
  ...(config.teamNames ? { teamNames: [...config.teamNames] } : {}),
  ...(config.eventProbabilities ? { eventProbabilities: { ...config.eventProbabilities } } : {}),
  ...(config.playerSelectionWeights
    ? { playerSelectionWeights: [...config.playerSelectionWeights] }
    : {}),
  ...(config.randomFormatWeights ? { randomFormatWeights: { ...config.randomFormatWeights } } : {}),
  ...(config.betRules ? { betRules: cloneBetRulesSnapshot(config.betRules) } : {}),
  ...(config.paymentRules ? { paymentRules: clonePaymentRulesSnapshot(config.paymentRules) } : {}),
});
