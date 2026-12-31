import mongoose from 'mongoose';
import {
  DEFAULT_SPIN_EVENT_PROBABILITIES,
  LOSS_STREAK_REST_DEFAULT,
  LOSS_STREAK_REST_MAX,
  LOSS_STREAK_REST_MIN,
  RANDOM_FORMAT_TYPES,
  RANDOM_FORMAT_WEIGHT_DEFAULTS,
  RANDOM_SQUAD_CAPTAIN_DRAFT_DEFAULT,
  ResolvedTeamFormat,
  SPIN_EVENT_TYPES,
  SpinEventProbabilities,
  buildDefaultSelectionWeights,
  clampLossStreakCount,
  clampPlayerSelectionWindow,
  FullWindowParticipationPolicy,
  PLAYER_SELECTION_WEIGHT_MIN_PERCENT,
  PLAYER_SELECTION_WINDOW_DEFAULT,
  normalizeEventProbabilities,
  normalizeRandomFormatWeights,
  resizeSelectionWeights,
  BET_TIE_POLICIES,
  BET_TEAM_COUNT_BY_FORMAT,
  BetRulesByFormat,
  BetTiePolicy,
  defaultBetRulesByFormat,
  normalizeBetRulesByFormat,
  BET_SHORTFALL_POLICIES,
  BetShortfallPolicy,
  PAYMENT_ORDERS,
  PaymentOrder,
  PaymentRulesByFormat,
  CALC_STEPS,
  CalcStep,
  betInPotForPaymentOrder,
  calcStepsForPaymentOrder,
  clonePaymentRulesByFormat,
  defaultPaymentRulesByFormat,
  normalizePaymentRulesByFormat,
  paymentOrderFromPlan,
  withPaymentOrder,
} from '@banpick/shared';
import { SPIN_CONFIG_KEY, SpinConfigModel } from '../models/SpinConfig.model';

export type SpinMode = 'TRADITIONAL' | 'NEW_V2';
export type SpinTheme = 'DAY' | 'NIGHT' | 'GLOOMY';

export interface SpinConfig {
  eventProbabilities: SpinEventProbabilities;
  defaultSpinMode: SpinMode;
  defaultTheme: SpinTheme;
  selectionHistoryWindow: number;
  selectionFullWindowPolicy: FullWindowParticipationPolicy;
  /** Dãy % trọng số, phần tử thứ i ứng với người đã vào Top i+1 trận trong cửa sổ. */
  selectionWeights: number[];
  /** Người chưa vào Top trận nào trong cửa sổ được ưu tiên cứng vào Top. */
  selectionZeroGuarantee: boolean;
  /** Thua liên tiếp N series gần nhất thì chắc chắn nghỉ lượt quay kế. */
  selectionLossStreakRest: boolean;
  /** N chuỗi thua kích hoạt chắc chắn nghỉ. */
  selectionLossStreakCount: number;
  /** % xuất hiện từng thể thức khi host chọn Ngẫu nhiên; tổng = 100. */
  randomFormatWeights: Record<ResolvedTeamFormat, number>;
  /** Ngẫu nhiên ra "Đội" thì cho đội trưởng pick (mặc định) hay chia tự động theo bậc. */
  randomSquadCaptainDraft: boolean;
  /** Luật kèo riêng cho từng thể thức: chấp điểm, hạng thắng kèo, cách xử lý đồng điểm. */
  betRules: BetRulesByFormat;
  /** Mẫu chia tiền riêng cho từng thể thức: % theo hạng và cách trừ phần bet thua. */
  paymentRules: PaymentRulesByFormat;
  /** Cửa sổ tính điểm TB và tier: số trận gần nhất, hoặc 'ALL' = toàn bộ trận. */
  tierWindowSize: number | 'ALL';
}

export const TIER_WINDOW_DEFAULT = 5;

const EVENT_KEYS = SPIN_EVENT_TYPES;

const DEFAULT_SPIN_CONFIG: SpinConfig = {
  eventProbabilities: { ...DEFAULT_SPIN_EVENT_PROBABILITIES },
  defaultSpinMode: 'TRADITIONAL',
  defaultTheme: 'GLOOMY',
  selectionHistoryWindow: PLAYER_SELECTION_WINDOW_DEFAULT,
  selectionFullWindowPolicy: 'ALLOW',
  selectionWeights: buildDefaultSelectionWeights(PLAYER_SELECTION_WINDOW_DEFAULT),
  selectionZeroGuarantee: false,
  selectionLossStreakRest: true,
  selectionLossStreakCount: LOSS_STREAK_REST_DEFAULT,
  randomFormatWeights: { ...RANDOM_FORMAT_WEIGHT_DEFAULTS },
  randomSquadCaptainDraft: RANDOM_SQUAD_CAPTAIN_DRAFT_DEFAULT,
  betRules: defaultBetRulesByFormat(),
  paymentRules: defaultPaymentRulesByFormat(),
  tierWindowSize: TIER_WINDOW_DEFAULT,
};

function cloneConfig(config: SpinConfig): SpinConfig {
  return {
    eventProbabilities: { ...config.eventProbabilities },
    defaultSpinMode: config.defaultSpinMode,
    defaultTheme: config.defaultTheme,
    selectionHistoryWindow: config.selectionHistoryWindow,
    selectionFullWindowPolicy: config.selectionFullWindowPolicy,
    selectionWeights: [...config.selectionWeights],
    selectionZeroGuarantee: config.selectionZeroGuarantee,
    selectionLossStreakRest: config.selectionLossStreakRest,
    selectionLossStreakCount: config.selectionLossStreakCount,
    randomFormatWeights: { ...config.randomFormatWeights },
    randomSquadCaptainDraft: config.randomSquadCaptainDraft,
    betRules: cloneBetRules(config.betRules),
    paymentRules: clonePaymentRulesByFormat(config.paymentRules),
    tierWindowSize: config.tierWindowSize,
  };
}

/** Đọc giá trị đã lưu: bản ghi cũ thiếu field hoặc rác thì về mặc định 5 trận. */
const normalizeTierWindowSize = (value: unknown): number | 'ALL' => {
  if (value === 'ALL') return 'ALL';
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 1) return value;
  return TIER_WINDOW_DEFAULT;
};

const parseTierWindowSize = (value: unknown): number | 'ALL' => {
  if (value === 'ALL') return 'ALL';
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 1) {
    return value;
  }
  throw new Error('Số trận tính tier không hợp lệ: phải là số nguyên từ 1 trở lên hoặc "ALL"');
};

const readTheme = (value: unknown): SpinTheme =>
  value === 'DAY' || value === 'NIGHT' || value === 'GLOOMY' ? value : DEFAULT_SPIN_CONFIG.defaultTheme;

const readPolicy = (value: unknown): FullWindowParticipationPolicy =>
  value === 'ALLOW' || value === 'REST' ? value : DEFAULT_SPIN_CONFIG.selectionFullWindowPolicy;

const parseSelectionWindow = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 20) {
    throw new Error('Cấu hình số trận gần nhất không hợp lệ: phải là số nguyên từ 1 đến 20');
  }
  return value;
};

const parseSelectionPolicy = (value: unknown): FullWindowParticipationPolicy => {
  if (value !== 'ALLOW' && value !== 'REST') {
    throw new Error('Chính sách nghỉ khi đủ N trận không hợp lệ');
  }
  return value;
};

/**
 * Chỉ validate giá trị từng ô; độ dài lệch N thì để resizeSelectionWeights co giãn
 * (tăng N lấy ô cuối, giảm N cắt bớt) thay vì bắt admin nhập lại từ đầu.
 */
const parseSelectionWeights = (value: unknown): number[] => {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error('Dãy trọng số không hợp lệ: phải là mảng số');
  }
  return value.map((raw, index) => {
    if (
      typeof raw !== 'number' ||
      !Number.isFinite(raw) ||
      raw < PLAYER_SELECTION_WEIGHT_MIN_PERCENT ||
      raw > 100
    ) {
      throw new Error(
        `Trọng số k=${index + 1} không hợp lệ: phải từ ${PLAYER_SELECTION_WEIGHT_MIN_PERCENT} đến 100%`,
      );
    }
    return Math.round(raw * 100) / 100;
  });
};

const parseZeroGuarantee = (value: unknown): boolean => {
  if (typeof value !== 'boolean') {
    throw new Error('Cấu hình chắc chắn vào khi 0/N không hợp lệ');
  }
  return value;
};

const parseLossStreakRest = (value: unknown): boolean => {
  if (typeof value !== 'boolean') {
    throw new Error('Cấu hình chắc chắn nghỉ vì thua liên tục không hợp lệ');
  }
  return value;
};

const parseLossStreakCount = (value: unknown): number => {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < LOSS_STREAK_REST_MIN ||
    value > LOSS_STREAK_REST_MAX
  ) {
    throw new Error(
      `Số chuỗi thua không hợp lệ: phải là số nguyên từ ${LOSS_STREAK_REST_MIN} đến ${LOSS_STREAK_REST_MAX}`,
    );
  }
  return value;
};

/** Admin phải nhập đúng 100%; không tự chia lại để tỉ lệ hiển thị luôn khớp thực tế quay. */
const parseRandomFormatWeights = (value: unknown): Record<ResolvedTeamFormat, number> => {
  if (!value || typeof value !== 'object') {
    throw new Error('Tỉ lệ thể thức ngẫu nhiên không hợp lệ');
  }
  const body = value as Record<string, unknown>;
  const weights = {} as Record<ResolvedTeamFormat, number>;
  for (const format of RANDOM_FORMAT_TYPES) {
    const raw = Number(body[format]);
    if (!Number.isFinite(raw) || raw < 0 || raw > 100) {
      throw new Error(`Tỉ lệ thể thức ${format} phải từ 0 đến 100%`);
    }
    weights[format] = Math.round(raw);
  }
  const total = RANDOM_FORMAT_TYPES.reduce((sum, format) => sum + weights[format], 0);
  if (total !== 100) {
    throw new Error(`Tổng tỉ lệ thể thức ngẫu nhiên phải bằng 100% (đang là ${total}%)`);
  }
  return weights;
};

/** Bản sao sâu để cache và response admin không chia sẻ mảng hạng với nhau. */
const cloneBetRules = (rules: BetRulesByFormat): BetRulesByFormat => {
  const next = {} as BetRulesByFormat;
  for (const format of Object.keys(rules) as ResolvedTeamFormat[]) {
    next[format] = { ...rules[format], betWinRanks: [...rules[format].betWinRanks] };
  }
  return next;
};

/**
 * Admin gửi thiếu thể thức hoặc thiếu ô thì giữ nguyên giá trị đang chạy;
 * hạng thắng kèo bị chặn theo đúng số đội của thể thức để không chọn hạng ảo.
 */
const parseBetRules = (value: unknown, current: BetRulesByFormat): BetRulesByFormat => {
  if (!value || typeof value !== 'object') {
    throw new Error('Cấu hình kèo không hợp lệ');
  }
  const body = value as Record<string, unknown>;
  const next = cloneBetRules(current);
  for (const format of Object.keys(next) as ResolvedTeamFormat[]) {
    const raw = body[format];
    if (raw === undefined) continue;
    if (!raw || typeof raw !== 'object') {
      throw new Error(`Cấu hình kèo ${format} không hợp lệ`);
    }
    const entry = raw as Record<string, unknown>;
    const maxRank = BET_TEAM_COUNT_BY_FORMAT[format];
    if (entry.betEnabled !== undefined) {
      if (typeof entry.betEnabled !== 'boolean') {
        throw new Error(`betEnabled ${format} phải là true/false`);
      }
      next[format].betEnabled = entry.betEnabled;
    }
    if (entry.handicapFactor !== undefined) {
      const factor = Number(entry.handicapFactor);
      if (!Number.isFinite(factor) || factor < 0 || factor > 5) {
        throw new Error(`Hệ số chấp ${format} phải từ 0 đến 5`);
      }
      next[format].handicapFactor = Math.round(factor * 1000) / 1000;
    }
    if (entry.betTiePolicy !== undefined) {
      if (!BET_TIE_POLICIES.includes(entry.betTiePolicy as BetTiePolicy)) {
        throw new Error(`Chính sách đồng điểm ${format} không hợp lệ`);
      }
      next[format].betTiePolicy = entry.betTiePolicy as BetTiePolicy;
    }
    if (entry.betWinRanks !== undefined) {
      if (!Array.isArray(entry.betWinRanks) || entry.betWinRanks.length === 0) {
        throw new Error(`Danh sách hạng thắng kèo ${format} phải là mảng không rỗng`);
      }
      const ranks = new Set<number>();
      for (const item of entry.betWinRanks) {
        const rank = Number(item);
        if (!Number.isInteger(rank) || rank < 1 || rank > maxRank) {
          throw new Error(`Hạng thắng kèo ${format} phải từ 1 đến ${maxRank}`);
        }
        ranks.add(rank);
      }
      next[format].betWinRanks = [...ranks].sort((a, b) => a - b);
    }
  }
  return next;
};

/**
 * % chia tiền lưu nguyên bản admin nhập, tổng phải đúng 100: bản tính lịch sử
 * không được âm thầm chia lại khi số đội hoặc cấu hình đổi về sau.
 */
const parsePaymentRules = (
  value: unknown,
  current: PaymentRulesByFormat,
): PaymentRulesByFormat => {
  if (!value || typeof value !== 'object') {
    throw new Error('Cấu hình chia tiền không hợp lệ');
  }
  const body = value as Record<string, unknown>;
  const next = clonePaymentRulesByFormat(current);
  for (const format of Object.keys(next) as ResolvedTeamFormat[]) {
    const raw = body[format];
    if (raw === undefined) continue;
    if (!raw || typeof raw !== 'object') {
      throw new Error(`Cấu hình chia tiền ${format} không hợp lệ`);
    }
    const entry = raw as Record<string, unknown>;
    const teamCount = BET_TEAM_COUNT_BY_FORMAT[format];
    if (entry.rankShares !== undefined) {
      if (!Array.isArray(entry.rankShares) || entry.rankShares.length !== teamCount) {
        throw new Error(`Cần đúng ${teamCount} mức % cho ${teamCount} đội của ${format}`);
      }
      const shares = entry.rankShares.map((item, index) => {
        const num = Number(item);
        if (!Number.isFinite(num) || num < 0 || num > 100) {
          throw new Error(`% hạng ${index + 1} của ${format} phải từ 0 đến 100`);
        }
        return Math.round(num * 100) / 100;
      });
      const total = Math.round(shares.reduce((sum, item) => sum + item, 0) * 100) / 100;
      if (total !== 100) {
        throw new Error(`Tổng % chia tiền ${format} phải bằng 100 (đang là ${total}%)`);
      }
      next[format].rankShares = shares;
    }
    let order = next[format].paymentOrder;
    if (entry.paymentOrder !== undefined) {
      if (!PAYMENT_ORDERS.includes(entry.paymentOrder as PaymentOrder)) {
        throw new Error(`Cách tính tiền ${format} không hợp lệ`);
      }
      order = entry.paymentOrder as PaymentOrder;
    }
    // Chip kéo thả và chế độ cũ mô tả cùng một phép tính nên phải lưu đồng bộ, lệch nhau là chặn.
    if (entry.calcSteps !== undefined || entry.betInPot !== undefined) {
      if (
        entry.calcSteps !== undefined &&
        (!Array.isArray(entry.calcSteps) ||
          entry.calcSteps.length !== CALC_STEPS.length ||
          new Set(entry.calcSteps).size !== CALC_STEPS.length ||
          entry.calcSteps.some((step) => !CALC_STEPS.includes(step as CalcStep)))
      ) {
        throw new Error(`Thứ tự bước tính ${format} không hợp lệ: phải đủ ba bước Bet, Chia theo hạng, Ngoại lệ`);
      }
      const steps = (entry.calcSteps as CalcStep[] | undefined) ?? next[format].calcSteps ?? calcStepsForPaymentOrder(order);
      const betInPot =
        entry.betInPot === undefined ? betInPotForPaymentOrder(order) : Boolean(entry.betInPot);
      next[format] = {
        ...next[format],
        calcSteps: [...steps],
        betInPot,
        paymentOrder: paymentOrderFromPlan(steps, betInPot),
      };
    } else if (entry.paymentOrder !== undefined) {
      next[format] = withPaymentOrder(next[format], order);
    }
    if (entry.betLossFallback !== undefined) {
      if (!BET_SHORTFALL_POLICIES.includes(entry.betLossFallback as BetShortfallPolicy)) {
        throw new Error(`Cách xử lý phần bet thua ${format} không hợp lệ`);
      }
      next[format].betLossFallback = entry.betLossFallback as BetShortfallPolicy;
    }
    if (entry.betUnitPercent !== undefined) {
      const num = Number(entry.betUnitPercent);
      if (!Number.isFinite(num) || num < 0 || num > 100) {
        throw new Error(`Mức bet đầu người ${format} phải từ 0 đến 100`);
      }
      next[format].betUnitPercent = Math.round(num * 10) / 10;
    }
  }
  return next;
};
// Cache in-memory để buildInitialConfig() và vòng quay đọc được đồng bộ theo từng phòng.
let currentConfig = cloneConfig(DEFAULT_SPIN_CONFIG);

export const spinConfigService = {
  get(): SpinConfig {
    return cloneConfig(currentConfig);
  },

  /** Nạp cấu hình đã lưu trong DB vào cache; gọi một lần lúc server khởi động. */
  async hydrate(): Promise<void> {
    if (mongoose.connection.readyState !== 1) return;
    try {
      const doc = await SpinConfigModel.findOne({ key: SPIN_CONFIG_KEY }).lean();
      if (!doc) return;
      const window = clampPlayerSelectionWindow(
        doc.selectionHistoryWindow ?? DEFAULT_SPIN_CONFIG.selectionHistoryWindow,
      );
      currentConfig = {
        eventProbabilities: normalizeEventProbabilities(doc.eventProbabilities),
        defaultSpinMode: doc.defaultSpinMode === 'NEW_V2' ? 'NEW_V2' : 'TRADITIONAL',
        defaultTheme: readTheme(doc.defaultTheme),
        selectionHistoryWindow: window,
        selectionFullWindowPolicy: readPolicy(doc.selectionFullWindowPolicy),
        selectionWeights: resizeSelectionWeights(doc.selectionWeights, window),
        selectionZeroGuarantee: doc.selectionZeroGuarantee === true,
        // Bản ghi cũ chưa có hai field này: nghỉ thua liên tục bật theo mặc định mới.
        selectionLossStreakRest: doc.selectionLossStreakRest !== false,
        selectionLossStreakCount: clampLossStreakCount(
          Number(doc.selectionLossStreakCount ?? LOSS_STREAK_REST_DEFAULT),
        ),
        randomFormatWeights: normalizeRandomFormatWeights(doc.randomFormatWeights),
        // Bản ghi cũ chưa có field này ⇒ bật theo mặc định mới; chỉ tắt khi admin lưu rõ false.
        randomSquadCaptainDraft: doc.randomSquadCaptainDraft !== false,
        betRules: normalizeBetRulesByFormat(doc.betRules),
        paymentRules: normalizePaymentRulesByFormat(doc.paymentRules),
        // Bản ghi cũ chưa có field này ⇒ giữ mặc định 5 trận như trước đây.
        tierWindowSize: normalizeTierWindowSize(doc.tierWindowSize),
      };
    } catch (err) {
      console.error('Không đọc được cấu hình spin từ DB, dùng cấu hình mặc định:', err);
    }
  },

  /** Ghi cấu hình đang chạy xuống DB; ném lỗi để API báo cho admin khi lưu thất bại. */
  async persist(): Promise<void> {
    await SpinConfigModel.updateOne(
      { key: SPIN_CONFIG_KEY },
      { $set: { ...cloneConfig(currentConfig), key: SPIN_CONFIG_KEY } },
      { upsert: true },
    );
  },

  update(input: unknown): SpinConfig {
    if (!input || typeof input !== 'object') {
      throw new Error('Cấu hình không hợp lệ');
    }

    const body = input as {
      eventProbabilities?: Record<string, unknown>;
      defaultSpinMode?: unknown;
      defaultTheme?: unknown;
      selectionHistoryWindow?: unknown;
      selectionFullWindowPolicy?: unknown;
      selectionWeights?: unknown;
      selectionZeroGuarantee?: unknown;
      selectionLossStreakRest?: unknown;
      selectionLossStreakCount?: unknown;
      randomFormatWeights?: unknown;
      randomSquadCaptainDraft?: unknown;
      betRules?: unknown;
      paymentRules?: unknown;
      tierWindowSize?: unknown;
    };
    const next = cloneConfig(currentConfig);

    if (body.eventProbabilities !== undefined) {
      if (!body.eventProbabilities || typeof body.eventProbabilities !== 'object') {
        throw new Error('eventProbabilities không hợp lệ');
      }
      for (const key of EVENT_KEYS) {
        const value = body.eventProbabilities[key];
        if (value === undefined) continue;
        if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
          throw new Error(`Xác suất ${key} phải nằm trong khoảng 0 đến 1`);
        }
        next.eventProbabilities[key] = value;
      }
      const total = EVENT_KEYS.reduce((sum, key) => sum + next.eventProbabilities[key], 0);
      if (Math.abs(total - 1) > 0.01) {
        throw new Error('Tổng xác suất các sự kiện phải bằng 1.0');
      }
    }

    if (body.defaultSpinMode !== undefined) {
      if (body.defaultSpinMode !== 'TRADITIONAL' && body.defaultSpinMode !== 'NEW_V2') {
        throw new Error('Chế độ quay không hợp lệ');
      }
      next.defaultSpinMode = body.defaultSpinMode;
    }

    if (body.defaultTheme !== undefined) {
      if (body.defaultTheme !== 'DAY' && body.defaultTheme !== 'NIGHT' && body.defaultTheme !== 'GLOOMY') {
        throw new Error('Theme không hợp lệ');
      }
      next.defaultTheme = body.defaultTheme;
    }

    if (body.selectionHistoryWindow !== undefined) {
      next.selectionHistoryWindow = parseSelectionWindow(body.selectionHistoryWindow);
    }

    if (body.selectionFullWindowPolicy !== undefined) {
      next.selectionFullWindowPolicy = parseSelectionPolicy(body.selectionFullWindowPolicy);
    }

    if (body.selectionWeights !== undefined) {
      next.selectionWeights = parseSelectionWeights(body.selectionWeights);
    }

    if (body.selectionZeroGuarantee !== undefined) {
      next.selectionZeroGuarantee = parseZeroGuarantee(body.selectionZeroGuarantee);
    }

    if (body.selectionLossStreakRest !== undefined) {
      next.selectionLossStreakRest = parseLossStreakRest(body.selectionLossStreakRest);
    }

    if (body.selectionLossStreakCount !== undefined) {
      next.selectionLossStreakCount = parseLossStreakCount(body.selectionLossStreakCount);
    }

    if (body.betRules !== undefined) {
      next.betRules = parseBetRules(body.betRules, next.betRules);
    }

    if (body.paymentRules !== undefined) {
      next.paymentRules = parsePaymentRules(body.paymentRules, next.paymentRules);
    }

    if (body.randomFormatWeights !== undefined) {
      next.randomFormatWeights = parseRandomFormatWeights(body.randomFormatWeights);
    }

    // Cờ tắt cũng phải ghi xuống được nên chỉ nhận đúng true, mọi giá trị khác coi như tắt.
    if (body.randomSquadCaptainDraft !== undefined) {
      next.randomSquadCaptainDraft = body.randomSquadCaptainDraft === true;
    }

    if (body.tierWindowSize !== undefined) {
      next.tierWindowSize = parseTierWindowSize(body.tierWindowSize);
    }

    // Đổi N trong cùng một lần lưu thì dãy phải co giãn theo N mới.
    next.selectionWeights = resizeSelectionWeights(next.selectionWeights, next.selectionHistoryWindow);

    currentConfig = next;
    return cloneConfig(currentConfig);
  },
};
