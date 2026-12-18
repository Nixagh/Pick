import { BET_TIE_POLICIES, BET_TEAM_COUNT_BY_FORMAT } from './betSettlement';
import type { BetOutcome, BetTiePolicy } from './betSettlement';
import type { ResolvedTeamFormat } from './types';

/** Cách trừ phần "người bet thua" khỏi tổng tiền cần thu. */
export type PaymentOrder = 'BET_FIRST' | 'RANK_FIRST' | 'SEPARATE';

export const PAYMENT_ORDERS: PaymentOrder[] = ['BET_FIRST', 'RANK_FIRST', 'SEPARATE'];

export const PAYMENT_ORDER_LABELS: Record<PaymentOrder, string> = {
  BET_FIRST: 'Trừ bet trước',
  RANK_FIRST: 'Chia hạng trước',
  SEPARATE: 'Bet tính riêng',
};

export const PAYMENT_ORDER_HINTS: Record<PaymentOrder, string> = {
  BET_FIRST: 'B = số người bet thua × bet đầu người, R = T − B, phần R chia theo hạng.',
  RANK_FIRST: 'Chia % trên toàn bộ T trước, rồi lấy tiền bet thua trừ lại vào phần của các đội đang nộp.',
  SEPARATE: 'T chỉ chia cho đội thua; phần bet thua nộp thêm ngoài T.',
};

/** Phần tiền còn thiếu sau khi chia (làm tròn hoặc không có ai bet thua) dồn cho đội hay để trống. */
export type BetShortfallPolicy = 'TO_LOSER_TEAMS' | 'LEAVE_EMPTY';

export const BET_SHORTFALL_POLICIES: BetShortfallPolicy[] = ['TO_LOSER_TEAMS', 'LEAVE_EMPTY'];

export const BET_SHORTFALL_LABELS: Record<BetShortfallPolicy, string> = {
  TO_LOSER_TEAMS: 'Cộng thêm cho đội thua',
  LEAVE_EMPTY: 'Để trống (chưa phân bổ)',
};

/** Ba bước tính tiền mà người dùng xếp thứ tự bằng chip. */
export type CalcStep = 'BET' | 'RANK' | 'EXCEPTION';

export const CALC_STEPS: CalcStep[] = ['BET', 'RANK', 'EXCEPTION'];

export const CALC_STEP_LABELS: Record<CalcStep, string> = {
  BET: 'Bet thua',
  RANK: 'Chia theo hạng',
  EXCEPTION: 'Ngoại lệ',
};

/** Người ngoài bàn nộp thêm (IN) hoặc nhận ra (OUT); PERCENT tính trên T. */
export type ExceptionMode = 'PERCENT' | 'AMOUNT';
export type ExceptionDirection = 'IN' | 'OUT';

export const EXCEPTION_MODES: ExceptionMode[] = ['PERCENT', 'AMOUNT'];
export const EXCEPTION_DIRECTIONS: ExceptionDirection[] = ['IN', 'OUT'];

/** % của T mà một dòng ngoại lệ thêm nhanh (người không tham gia trận) mang theo khi bấm chip. */
export const EXCEPTION_SUGGEST_PERCENT = 5;

/** Gợi ý ngoại lệ: một tài khoản của hệ thống nhưng không có mặt trong phòng của trận đang chia. */
export interface PaymentOutsiderSuggestion {
  displayName: string;
  userId?: string;
}

/**
 * Trừ danh sách tài khoản toàn hệ thống cho những người có mặt trong phòng. Ưu tiên khớp id,
 * đồng thời khớp cả tên đã bỏ dấu vì phòng thêm tay chỉ lưu tên tự nhập mà không gắn tài khoản.
 */
export const collectPaymentOutsiders = (
  directory: readonly (PaymentOutsiderSuggestion | null | undefined)[] | undefined,
  roomMembers: readonly (PaymentOutsiderSuggestion | null | undefined)[] | undefined
): PaymentOutsiderSuggestion[] => {
  const presentIds = new Set(
    (roomMembers || [])
      .map((member) => String(member?.userId ?? ''))
      .filter((id) => id.length > 0)
  );
  const presentNames = new Set(
    (roomMembers || [])
      .map((member) => foldSheetName(String(member?.displayName ?? '')))
      .filter((name) => name.length > 0)
  );
  const outsiders: PaymentOutsiderSuggestion[] = [];
  const seen = new Set<string>();
  for (const account of directory || []) {
    const displayName = String(account?.displayName ?? '').trim();
    if (!displayName) continue;
    const userId = String(account?.userId ?? '');
    if (userId && presentIds.has(userId)) continue;
    if (presentNames.has(foldSheetName(displayName))) continue;
    const key = userId || `name:${foldSheetName(displayName)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    outsiders.push({ displayName, ...(userId ? { userId } : {}) });
  }
  return outsiders;
};

export const EXCEPTION_MODE_LABELS: Record<ExceptionMode, string> = {
  PERCENT: '% của T',
  AMOUNT: 'Số tiền',
};

export const EXCEPTION_DIRECTION_LABELS: Record<ExceptionDirection, string> = {
  IN: 'Nộp thêm',
  OUT: 'Nhận ra',
};

export interface PaymentExceptionInput {
  displayName: string;
  mode: ExceptionMode;
  /** % (0–100) khi mode = PERCENT, số tiền tuyệt đối khi mode = AMOUNT. */
  value: number;
  direction: ExceptionDirection;
  /**
   * Id tài khoản đã chọn từ ô gợi ý, chỉ sống ở phía nhập liệu. Bản chia sẻ công khai
   * không chứa id: service tách mảng này xuống field riêng `exceptionUserIds` trước khi lưu.
   */
  userId?: string;
}

export interface PaymentFormatRules {
  /** % tổng tiền mà từng hạng phải chịu, phần tử i = hạng i+1; tổng = 100. */
  rankShares: number[];
  paymentOrder: PaymentOrder;
  betLossFallback: BetShortfallPolicy;
  /** % mặc định của T mà mỗi người bet thua nộp — mức bet đầu người B. */
  betUnitPercent: number;
  /** Thứ tự bước tính; thiếu thì suy từ `paymentOrder` để snapshot cũ không đổi kết quả. */
  calcSteps?: CalcStep[];
  /** Bet nằm trong T (true) hay cộng thêm ngoài T (false); thiếu thì suy từ `paymentOrder`. */
  betInPot?: boolean;
}

export type PaymentRulesByFormat = Record<ResolvedTeamFormat, PaymentFormatRules>;

export const PAYMENT_ORDER_DEFAULT: PaymentOrder = 'BET_FIRST';
export const BET_SHORTFALL_DEFAULT: BetShortfallPolicy = 'TO_LOSER_TEAMS';
export const BET_UNIT_PERCENT_DEFAULT = 5;

/** % bet đầu người chỉ nhận một chữ số thập phân và không vượt quá T. */
export const clampBetUnitPercent = (value: unknown, fallback = BET_UNIT_PERCENT_DEFAULT): number => {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0 || num > 100) return fallback;
  return Math.round(num * 10) / 10;
};

/**
 * Bộ chip mặc định của ba chế độ cũ. Ngoại lệ luôn đứng trước "Chia theo hạng" để tiền nộp thêm
 * trừ ngay vào phần đội phải gom (T là tổng cần thu), còn hai bước bet/hạng giữ đúng thứ tự cũ.
 */
export const calcStepsForPaymentOrder = (order: PaymentOrder): CalcStep[] =>
  order === 'BET_FIRST' ? ['BET', 'EXCEPTION', 'RANK'] : ['EXCEPTION', 'RANK', 'BET'];

export const betInPotForPaymentOrder = (order: PaymentOrder): boolean => order !== 'SEPARATE';

/** Thứ tự chip hợp lệ: đủ ba bước, không trùng; rác thì quay về thứ tự của `paymentOrder`. */
export const normalizeCalcSteps = (raw: unknown, order: PaymentOrder): CalcStep[] => {
  const fallback = calcStepsForPaymentOrder(order);
  if (!Array.isArray(raw)) return fallback;
  const steps = raw.filter((step): step is CalcStep => CALC_STEPS.includes(step as CalcStep));
  const unique = [...new Set(steps)];
  if (unique.length !== CALC_STEPS.length) return fallback;
  for (const step of CALC_STEPS) if (!unique.includes(step)) return fallback;
  return unique;
};

export interface CalcPlan {
  steps: CalcStep[];
  betInPot: boolean;
  /** Vị trí bước trong chuỗi; bước vắng mặt coi như ở cuối. */
  indexOf: (step: CalcStep) => number;
}

/** Kế hoạch tính của một bộ luật: ưu tiên chip đã xếp, snapshot cũ thì suy từ `paymentOrder`. */
export const resolveCalcPlan = (rules: PaymentFormatRules): CalcPlan => {
  const steps = normalizeCalcSteps(rules.calcSteps, rules.paymentOrder);
  const betInPot =
    typeof rules.betInPot === 'boolean' ? rules.betInPot : betInPotForPaymentOrder(rules.paymentOrder);
  return { steps, betInPot, indexOf: (step) => Math.max(0, steps.indexOf(step)) };
};

/** Chế độ cũ gần nhất để các nơi vẫn đọc `paymentOrder`; chỉ sai khác về thứ tự hiển thị. */
export const paymentOrderFromPlan = (steps: CalcStep[], betInPot: boolean): PaymentOrder => {
  if (!betInPot) return 'SEPARATE';
  return steps.indexOf('BET') < steps.indexOf('RANK') ? 'BET_FIRST' : 'RANK_FIRST';
};

/**
 * Đổi chế độ tính thì phải ghi cả chip lẫn cờ bet cùng lúc, nếu không một bộ ba lệch nhau
 * sẽ khiến bản tính âm thầm dùng thứ tự cũ thay vì chế độ vừa chọn.
 */
export const withPaymentOrder = (rules: PaymentFormatRules, order: PaymentOrder): PaymentFormatRules => ({
  ...rules,
  paymentOrder: order,
  calcSteps: calcStepsForPaymentOrder(order),
  betInPot: betInPotForPaymentOrder(order),
});

export const PAYMENT_RANK_SHARE_DEFAULTS: Record<ResolvedTeamFormat, number[]> = {
  SQUAD: [0, 100],
  DUO: [0, 10, 30, 60],
  SOLO: [0, 0, 0, 10, 15, 20, 25, 30],
};

const roundPercent = (value: number): number => Math.round(value * 100) / 100;

/** % phải hợp lệ và tổng đúng bằng 100 — không tự chia lại để số hiển thị khớp thực thu. */
export const validateRankShares = (shares: unknown, teamCount: number): string | null => {
  if (!Array.isArray(shares) || shares.length !== teamCount) {
    return `Cần đúng ${teamCount} mức % cho ${teamCount} hạng`;
  }
  for (const [index, value] of shares.entries()) {
    const num = Number(value);
    if (!Number.isFinite(num) || num < 0 || num > 100) {
      return `% hạng ${index + 1} phải từ 0 đến 100`;
    }
  }
  const total = shares.reduce((sum, value) => sum + Number(value), 0);
  if (Math.abs(total - 100) > 0.001) {
    return `Tổng % các hạng phải bằng 100 (đang là ${roundPercent(total)}%)`;
  }
  return null;
};

/** Bản an toàn cho dữ liệu rác: thiếu/thừa ô thì quay về mặc định của thể thức. */
export const normalizePaymentRules = (
  raw: Partial<PaymentFormatRules> | undefined,
  format: ResolvedTeamFormat
): PaymentFormatRules => {
  const fallback: PaymentFormatRules = {
    rankShares: [...PAYMENT_RANK_SHARE_DEFAULTS[format]],
    paymentOrder: PAYMENT_ORDER_DEFAULT,
    betLossFallback: BET_SHORTFALL_DEFAULT,
    betUnitPercent: BET_UNIT_PERCENT_DEFAULT,
  };
  const source = raw ?? {};
  const teamCount = BET_TEAM_COUNT_BY_FORMAT[format];
  const shares = Array.isArray(source.rankShares)
    ? source.rankShares.slice(0, teamCount).map((value) => roundPercent(Math.max(0, Number(value) || 0)))
    : [];
  while (shares.length < teamCount) shares.push(fallback.rankShares[shares.length] ?? 0);
  // Không tự chia lại cho đủ 100: số % sai thì dùng mặc định của thể thức để bản tính không lệch so với luật đã lưu.
  const safeShares = validateRankShares(shares, teamCount) ? [...fallback.rankShares] : shares;
  const paymentOrder = PAYMENT_ORDERS.includes(source.paymentOrder as PaymentOrder)
    ? (source.paymentOrder as PaymentOrder)
    : fallback.paymentOrder;
  const steps = normalizeCalcSteps(source.calcSteps, paymentOrder);
  const betInPot =
    typeof source.betInPot === 'boolean' ? source.betInPot : betInPotForPaymentOrder(paymentOrder);
  // Có chip hoặc cờ bet thì trạng thái chip đúng, `paymentOrder` chỉ còn nhãn cho các chỗ đọc dữ liệu cũ.
  const effectiveOrder =
    source.calcSteps || source.betInPot !== undefined ? paymentOrderFromPlan(steps, betInPot) : paymentOrder;
  return {
    rankShares: safeShares,
    paymentOrder: effectiveOrder,
    betLossFallback: BET_SHORTFALL_POLICIES.includes(source.betLossFallback as BetShortfallPolicy)
      ? (source.betLossFallback as BetShortfallPolicy)
      : fallback.betLossFallback,
    betUnitPercent: clampBetUnitPercent(source.betUnitPercent, fallback.betUnitPercent),
    calcSteps: steps,
    betInPot,
  };
};

export const defaultPaymentRulesByFormat = (): PaymentRulesByFormat => {
  const build = (format: ResolvedTeamFormat): PaymentFormatRules => ({
    rankShares: [...PAYMENT_RANK_SHARE_DEFAULTS[format]],
    paymentOrder: PAYMENT_ORDER_DEFAULT,
    betLossFallback: BET_SHORTFALL_DEFAULT,
    betUnitPercent: BET_UNIT_PERCENT_DEFAULT,
    calcSteps: calcStepsForPaymentOrder(PAYMENT_ORDER_DEFAULT),
    betInPot: betInPotForPaymentOrder(PAYMENT_ORDER_DEFAULT),
  });
  return { SOLO: build('SOLO'), DUO: build('DUO'), SQUAD: build('SQUAD') };
};

export const normalizePaymentRulesByFormat = (
  raw: Partial<Record<ResolvedTeamFormat, Partial<PaymentFormatRules>>> | undefined
): PaymentRulesByFormat => {
  const result = {} as PaymentRulesByFormat;
  for (const format of Object.keys(PAYMENT_RANK_SHARE_DEFAULTS) as ResolvedTeamFormat[]) {
    result[format] = normalizePaymentRules(raw?.[format], format);
  }
  return result;
};

export const paymentRulesForFormat = (
  byFormat: Partial<Record<ResolvedTeamFormat, PaymentFormatRules>> | undefined,
  format: ResolvedTeamFormat | undefined
): PaymentFormatRules | undefined => (format ? byFormat?.[format] : undefined);

export const clonePaymentRules = (rules: PaymentFormatRules): PaymentFormatRules => ({
  ...rules,
  rankShares: [...rules.rankShares],
  ...(rules.calcSteps ? { calcSteps: [...rules.calcSteps] } : {}),
});

export const clonePaymentRulesByFormat = (rules: PaymentRulesByFormat): PaymentRulesByFormat => {
  const next = {} as PaymentRulesByFormat;
  for (const format of Object.keys(rules) as ResolvedTeamFormat[]) {
    next[format] = clonePaymentRules(rules[format]);
  }
  return next;
};

export interface PaymentMember {
  displayName: string;
  userId?: string;
}

export interface PaymentTeamInput {
  teamId: string;
  teamName: string;
  rank: number;
  rankFrom: number;
  rankTo: number;
  tiedWith?: string[];
  betOutcome?: BetOutcome | null;
  members: PaymentMember[];
}

export interface PaymentBetInput {
  displayName: string;
  /** Đội mà người này đặt kèo; khớp teamId của teams. */
  teamId: string;
}

export interface PaymentBreakdownInput {
  /** Tổng tiền cần thu (đơn vị nguyên, ví dụ đồng). */
  pot: number;
  /** Mức bet đầu người; 0 khi trận không có kèo. */
  betUnit?: number;
  teams: PaymentTeamInput[];
  /** Người ngoài phòng đặt kèo — chính họ là người trả phần bet, không phải thành viên đội. */
  bettors?: PaymentBetInput[];
  /**
   * Tên người bet thua được miễn nộp, so khớp theo `foldSheetName`. Người bị miễn không nộp và phần
   * của họ không cộng thêm cho ai — những người còn lại vẫn nộp đúng betUnit, tổng bet giảm theo.
   */
  betExemptions?: string[];
  /** Dòng tiền ngoài lề (người ngoài cuộc nộp thêm / nhận ra), áp dụng theo vị trí chip `EXCEPTION`. */
  exceptions?: PaymentExceptionInput[];
  rules: PaymentFormatRules;
  tiePolicy?: BetTiePolicy;
}

export interface PaymentStep {
  label: string;
  formula: string;
  amount: number;
}

export interface PaymentMemberShare {
  displayName: string;
  userId?: string;
  amount: number;
}

export interface PaymentTeamShare {
  teamId: string;
  teamName: string;
  rank: number;
  /** Các hạng gộp lại khi đồng điểm theo MERGE_SPLIT. */
  mergedRanks: number[];
  percent: number;
  amount: number;
  /** RANK_FIRST: số tiền bet thua được trừ lại vào phần của đội này. */
  betCredit?: number;
  perPerson: number;
  members: PaymentMemberShare[];
  betOutcome: BetOutcome | null;
}

export interface PaymentBettorRow {
  displayName: string;
  teamName: string;
  rank: number;
  betOutcome: BetOutcome | null;
  /** % của T người này phải nộp; 0 khi thắng, hòa kèo hoặc được miễn. */
  percent: number;
  amount: number;
  /** Bet thua nhưng người soạn miễn nộp — vẫn giữ dòng để bàn nhìn thấy ai đã được bỏ. */
  exempt: boolean;
}

export interface PaymentExceptionRow {
  displayName: string;
  mode: ExceptionMode;
  value: number;
  direction: ExceptionDirection;
  /** Số tiền tuyệt đối tương ứng (% quy ra tiền trên T). */
  amount: number;
  /** Dương khi nộp thêm, âm khi nhận ra — tổng các giá trị này là `exceptionNet`. */
  signed: number;
}

export interface PaymentBreakdown {
  ok: boolean;
  error?: string;
  pot: number;
  betPool: number;
  rankPool: number;
  betLosers: number;
  /** Người bet thua còn phải nộp sau khi trừ các dòng được miễn. */
  betPayers: number;
  /** Người bet thua đã miễn nộp; vẫn nằm trong `betLosers`. */
  betExempted: number;
  teamShares: PaymentTeamShare[];
  /** Từng người đặt kèo vào đội thua kèo và số tiền họ phải nộp. */
  bettorShares: PaymentMemberShare[];
  /** Đủ mọi người bet kèm kết quả, để bảng hiện cả người thắng kèo với 0%. */
  bettorRows: PaymentBettorRow[];
  /** Các dòng ngoại lệ đã quy đổi ra tiền, giữ nguyên thứ tự nhập. */
  exceptionRows: PaymentExceptionRow[];
  /** Σ nộp thêm − Σ nhận ra; phần tiền ngoài lề đang tác động lên bảng. */
  exceptionNet: number;
  betSharePerPerson: number;
  /** Tiền không gom được từ đội hay người bet thua (làm tròn hoặc LEAVE_EMPTY). */
  undistributed: number;
  steps: PaymentStep[];
  checks: { teamTotal: number; betTotal: number; collected: number };
}

const money = (value: number): string => Math.round(value).toLocaleString('vi-VN');

const percentText = (value: number): string => `${roundPercent(value).toLocaleString('vi-VN')}%`;

/** % của một đội: nhóm đồng điểm gộp % cả dải hạng rồi chia đều cho các đội trong nhóm. */
const resolveGroupPercents = (
  teams: PaymentTeamInput[],
  rules: PaymentFormatRules,
  tiePolicy: BetTiePolicy
): Map<string, { percent: number; mergedRanks: number[] }> => {
  const result = new Map<string, { percent: number; mergedRanks: number[] }>();
  const groups = new Map<string, PaymentTeamInput[]>();
  for (const team of teams) {
    // STRICT_ORDER tách hẳn từng đội; hai policy kia gộp cả nhóm cùng dải hạng vào một lượt chia.
    const key = tiePolicy === 'STRICT_ORDER' ? `strict-${team.teamId}` : `span-${team.rankFrom}-${team.rankTo}`;
    const bucket = groups.get(key);
    if (bucket) bucket.push(team);
    else groups.set(key, [team]);
  }
  for (const rawBucket of groups.values()) {
    // Bảng đội hiển thị theo hạng, nên xếp lại trước khi chia để % dư luôn về đội cuối dải,
    // bất kể người soạn nhập các đội đồng điểm theo thứ tự nào.
    const bucket = [...rawBucket].sort((a, b) => a.rank - b.rank);
    const [first] = bucket;
    const lo = tiePolicy === 'STRICT_ORDER' ? first.rank : Math.min(first.rankFrom, first.rankTo);
    const hi = tiePolicy === 'STRICT_ORDER' ? first.rank : Math.max(first.rankFrom, first.rankTo);
    const mergedRanks: number[] = [];
    for (let rank = lo; rank <= hi; rank += 1) mergedRanks.push(rank);
    const pooled = mergedRanks.reduce((sum, rank) => sum + (rules.rankShares[rank - 1] ?? 0), 0);
    const base = roundPercent(pooled / bucket.length);
    // Đội cuối nhận % còn lại để tổng cả nhóm luôn đúng bằng % của dải hạng.
    let assigned = 0;
    bucket.forEach((team, index) => {
      const percent = index === bucket.length - 1 ? roundPercent(pooled - assigned) : base;
      assigned = roundPercent(assigned + percent);
      result.set(team.teamId, { percent, mergedRanks });
    });
  }
  return result;
};

/** Chia số nguyên tiền cho n người, phần dư rơi vào những người đầu danh sách để tổng khớp. */
const splitToMembers = (amount: number, members: PaymentMember[]): PaymentMemberShare[] => {
  if (members.length === 0) return [];
  const base = Math.trunc(amount / members.length);
  let remainder = amount - base * members.length;
  return members.map((member) => {
    const share = base + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder -= 1;
    return { displayName: member.displayName, userId: member.userId, amount: share };
  });
};

/** Số dòng ngoại lệ tối đa nhận từ sheet, tránh link phát payload mất kiểm soát. */
export const SHEET_EXCEPTION_LIMIT = 20;
const EXCEPTION_NAME_LIMIT = 40;

/** Dòng ngoại lệ rác (thiếu tên, % hoặc tiền ≤ 0, hướng sai) bị bỏ thay vì làm hỏng cả bảng. */
export const normalizeExceptions = (raw: unknown, pot: number): PaymentExceptionRow[] => {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, SHEET_EXCEPTION_LIMIT).flatMap((entry): PaymentExceptionRow[] => {
    const item = (entry && typeof entry === 'object' ? entry : {}) as Partial<PaymentExceptionInput>;
    const mode = EXCEPTION_MODES.includes(item.mode as ExceptionMode)
      ? (item.mode as ExceptionMode)
      : null;
    const direction = EXCEPTION_DIRECTIONS.includes(item.direction as ExceptionDirection)
      ? (item.direction as ExceptionDirection)
      : null;
    const displayName = String(item.displayName ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, EXCEPTION_NAME_LIMIT);
    const num = Number(item.value);
    if (!mode || !direction || !displayName || !Number.isFinite(num) || num <= 0) return [];
    const moneyRaw = mode === 'PERCENT' ? betUnitFromPercent(pot, num) : Math.round(num);
    const amount = Math.min(SHEET_AMOUNT_LIMIT, Math.abs(moneyRaw));
    if (amount <= 0) return [];
    return [
      {
        displayName,
        mode,
        value: roundPercent(mode === 'PERCENT' ? Math.min(100, num) : num),
        direction,
        amount,
        signed: direction === 'IN' ? amount : -amount,
      },
    ];
  });
};

/**
 * Bản tính tham khảo: chỉ ra từng bước bằng số đã thay thế, không ghi vào trận.
 * Đơn vị tiền là số nguyên; phần dư làm tròn được phân bổ theo hạng cao nhất trước.
 */
export const buildPaymentBreakdown = (input: PaymentBreakdownInput): PaymentBreakdown => {
  const teams = Array.isArray(input.teams) ? input.teams : [];
  const pot = Math.round(Number(input.pot) || 0);
  const betUnit = Math.round(Number(input.betUnit) || 0);
  const rules = input.rules;
  const tiePolicy: BetTiePolicy = input.tiePolicy ?? 'MERGE_SPLIT';
  const steps: PaymentStep[] = [];

  const empty: PaymentBreakdown = {
    ok: false,
    pot,
    betPool: 0,
    rankPool: pot,
    betLosers: 0,
    betPayers: 0,
    betExempted: 0,
    teamShares: [],
    bettorShares: [],
    bettorRows: [],
    exceptionRows: [],
    exceptionNet: 0,
    betSharePerPerson: 0,
    undistributed: 0,
    steps,
    checks: { teamTotal: 0, betTotal: 0, collected: 0 },
  };

  if (!Number.isFinite(pot) || pot < 0) {
    return { ...empty, error: 'Tổng tiền phải là số nguyên không âm' };
  }
  if (teams.length === 0) {
    return { ...empty, error: 'Chưa có đội để tính' };
  }
  if (rules.rankShares.length !== teams.length) {
    return {
      ...empty,
      error: `Mẫu ${rules.rankShares.length} hạng không khớp trận ${teams.length} đội — kiểm tra lại thể thức`,
    };
  }
  const invalid = validateRankShares(rules.rankShares, teams.length);
  if (invalid) return { ...empty, error: invalid };

  const bettors = Array.isArray(input.bettors) ? input.bettors : [];
  const outcomeByTeam = new Map(teams.map((team) => [team.teamId, team.betOutcome ?? null]));
  const bettorOf = (outcome: BetOutcome) => bettors.filter((b) => outcomeByTeam.get(b.teamId) === outcome);
  const losingBettors = bettorOf('LOSS');
  const betLosers = losingBettors.length;
  const betDraws = bettorOf('DRAW').length;

  // Miễn theo tên chứ không theo dòng: bảng lúc dựng đã gộp mỗi người về một lượt bet
  // (`buildSheetFromRoom` dedupe theo userId rồi tên) và payload công khai không chứa id.
  const exemptNames = new Set((input.betExemptions ?? []).map(foldSheetName).filter(Boolean));
  const payingBettors = losingBettors.filter((bettor) => !exemptNames.has(foldSheetName(bettor.displayName)));
  const betPayers = payingBettors.length;
  const betExempted = betLosers - betPayers;
  const payingSet = new Set(payingBettors);

  const percents = resolveGroupPercents(teams, rules, tiePolicy);
  const shares = teams.map((team) => ({
    team,
    ...(percents.get(team.teamId) ?? { percent: 0, mergedRanks: [team.rank] }),
  }));
  const plan = resolveCalcPlan(rules);
  // Miễn là bỏ hẳn phần của người đó: ai còn nộp vẫn nộp đúng B, không bị cộng thêm.
  // Miễn hết thì phần bet về 0 — không ai nộp thì tiền không tự sinh ra cho đội được.
  const betPool = betPayers * betUnit;
  const betBeforeRank = plan.indexOf('BET') < plan.indexOf('RANK');
  const exceptionBeforeRank = plan.indexOf('EXCEPTION') < plan.indexOf('RANK');
  const exceptionRows: PaymentExceptionRow[] = normalizeExceptions(input.exceptions, pot);
  const exceptionNet = exceptionRows.reduce((sum, row) => sum + row.signed, 0);
  // Chip trước "Chia theo hạng" thì ăn vào phần đang chia: nộp thêm làm đội nhẹ gánh, nhận ra bắt đội gánh thêm.
  const rankPool =
    pot - (betBeforeRank && plan.betInPot ? betPool : 0) - (exceptionBeforeRank ? exceptionNet : 0);
  if (rankPool < 0) {
    return {
      ...empty,
      betPool,
      betLosers,
      betPayers,
      betExempted,
      exceptionRows,
      exceptionNet,
      error: `Tổng tiền nộp vượt T = ${money(pot)} — kiểm tra bet thua và ngoại lệ`,
    };
  }

  // % có thể lẻ khi nhóm đồng điểm chia 3, nên lấy phần nguyên rồi phát dư theo hạng để tổng khớp R.
  // Bảng đội cũng đọc theo thứ tự hạng này, hạng bằng nhau thì giữ nguyên thứ tự người soạn nhập.
  const ordered = [...shares].sort((a, b) => a.team.rank - b.team.rank);
  const amountByTeam = new Map(
    ordered.map((entry) => [entry.team.teamId, Math.floor((rankPool * entry.percent) / 100)])
  );
  let residual = rankPool - ordered.reduce((sum, entry) => sum + (amountByTeam.get(entry.team.teamId) ?? 0), 0);
  for (const entry of ordered) {
    if (residual <= 0) break;
    amountByTeam.set(entry.team.teamId, (amountByTeam.get(entry.team.teamId) ?? 0) + 1);
    residual -= 1;
  }

  let teamTotal = 0;
  const teamShares: PaymentTeamShare[] = ordered.map(({ team, percent, mergedRanks }) => {
    const amount = amountByTeam.get(team.teamId) ?? 0;
    teamTotal += amount;
    const members = splitToMembers(amount, team.members);
    return {
      teamId: team.teamId,
      teamName: team.teamName,
      rank: team.rank,
      mergedRanks,
      percent,
      amount,
      perPerson: team.members.length ? Math.round(amount / team.members.length) : 0,
      members,
      betOutcome: team.betOutcome ?? null,
    };
  });

  // % áp lên toàn bộ R trước, rồi trừ tiền bet thua lại vào phần của các đội đang nộp (chip BET đứng sau RANK).
  if (betPool > 0 && plan.betInPot && !betBeforeRank) {
    let creditLeft = betPool;
    for (const share of [...teamShares].sort((a, b) => b.amount - a.amount)) {
      if (creditLeft <= 0) break;
      const cut = Math.min(share.amount, creditLeft);
      if (cut <= 0) continue;
      share.amount -= cut;
      share.betCredit = cut;
      share.perPerson = share.members.length ? Math.round(share.amount / share.members.length) : 0;
      teamTotal -= cut;
      creditLeft -= cut;
    }
  }

  const pushBetStep = (): void => {
    if (betPool <= 0) {
      if (betExempted > 0 && betUnit > 0) {
        steps.push({
          label: 'Bet thua được miễn hết',
          formula: `${betExempted} người bet thua đều được miễn nên bảng không thu phần bet`,
          amount: 0,
        });
      }
      return;
    }
    const outside = plan.betInPot ? '' : ' (cộng ngoài T)';
    const exemptNote = betExempted > 0 ? ` · miễn ${betExempted} người, mỗi người vẫn ${money(betUnit)}` : '';
    steps.push({
      label: betBeforeRank
        ? 'Phần bet thua nộp trước'
        : plan.betInPot
          ? 'Phần bet thua'
          : 'Phần bet thua nộp thêm (ngoài T)',
      formula: betBeforeRank
        ? `B = ${betPayers} người × ${money(betUnit)} = ${money(betPool)}${outside}${exemptNote}`
        : `${betPayers} người × ${money(betUnit)} = ${money(betPool)}${outside}${exemptNote}`,
      amount: betPool,
    });
  };

  const pushRankStep = (): void => {
    const deductions: string[] = [];
    if (betBeforeRank && plan.betInPot && betPool > 0) deductions.push(`− bet ${money(betPool)}`);
    if (exceptionBeforeRank && exceptionNet !== 0) {
      deductions.push(
        `${exceptionNet > 0 ? '−' : '+'} ngoại lệ ${money(Math.abs(exceptionNet))}`
      );
    }
    const tail =
      betPool <= 0
        ? ''
        : !plan.betInPot
          ? ' (bet tính riêng, ngoài T)'
          : betBeforeRank
            ? ''
            : ' (chia % trên toàn bộ T, phần bet trừ lại sau)';
    steps.push({
      label: 'Phần chia theo hạng',
      formula: deductions.length
        ? `R = T = ${money(pot)} ${deductions.join(' ')} = ${money(rankPool)}${tail}`
        : `R = T = ${money(pot)}${tail}`,
      amount: rankPool,
    });
  };

  const pushTeamSteps = (): void => {
    for (const share of teamShares) {
      if (share.percent <= 0 && !share.betCredit) continue;
      const rankText =
        share.mergedRanks.length > 1
          ? `hạng ${share.mergedRanks.join('+')} gộp ${share.mergedRanks
              .map((rank) => percentText(rules.rankShares[rank - 1] ?? 0))
              .join('+')} = ${percentText(share.percent)}`
          : percentText(share.percent);
      const gross = share.amount + (share.betCredit ?? 0);
      const exact = Math.floor((rankPool * share.percent) / 100);
      steps.push({
        label: `${share.teamName} (hạng ${share.rank})`,
        formula: `${money(rankPool)} × ${rankText}${
          gross !== exact ? ` (làm tròn từ ${money(exact)})` : ''
        }${share.betCredit ? ` = ${money(gross)} − bet ${money(share.betCredit)}` : ''} = ${money(
          share.amount
        )} → ${
          share.members.length
            ? `${money(share.perPerson)}/người × ${share.members.length}`
            : 'không có thành viên'
        }`,
        amount: share.amount,
      });
    }
  };

  const pushExceptionSteps = (): void => {
    for (const row of exceptionRows) {
      steps.push({
        label: `Ngoại lệ — ${row.displayName}`,
        formula: `${EXCEPTION_DIRECTION_LABELS[row.direction]} · ${
          row.mode === 'PERCENT'
            ? `${percentText(row.value)} × T = ${money(row.amount)}`
            : money(row.amount)
        }`,
        amount: row.signed,
      });
    }
  };

  // Thứ tự dòng giải thích chạy theo chip: trái → phải đúng bằng thứ tự trích tiền.
  for (const step of plan.steps) {
    if (step === 'BET') {
      if (betBeforeRank) pushBetStep();
    } else if (step === 'EXCEPTION') {
      if (exceptionBeforeRank) pushExceptionSteps();
    } else {
      pushRankStep();
      pushTeamSteps();
    }
  }
  if (!betBeforeRank) pushBetStep();
  if (!exceptionBeforeRank) pushExceptionSteps();

  const bettorShares: PaymentMemberShare[] =
    betPool > 0 ? payingBettors.map((bettor) => ({ displayName: bettor.displayName, amount: betUnit })) : [];

  // % hiển thị theo tiền thật; T trống thì lấy % đã cấu hình để bảng không hiện 0% khi đang nhập.
  const loserPercent = pot > 0 ? clampBetUnitPercent((betUnit / pot) * 100, rules.betUnitPercent) : rules.betUnitPercent;
  const shareByTeam = new Map(teamShares.map((share) => [share.teamId, share]));
  const bettorRows: PaymentBettorRow[] = bettors
    .map((bettor) => {
      const share = shareByTeam.get(bettor.teamId);
      const outcome = outcomeByTeam.get(bettor.teamId) ?? null;
      const exempt = outcome === 'LOSS' && !payingSet.has(bettor);
      const pays = betPool > 0 && outcome === 'LOSS' && payingSet.has(bettor);
      return {
        displayName: bettor.displayName,
        teamName: share?.teamName ?? 'Đội không rõ',
        rank: share?.rank ?? 0,
        betOutcome: outcome,
        percent: pays ? loserPercent : 0,
        amount: pays ? betUnit : 0,
        exempt,
      };
    })
    .sort((a, b) => b.amount - a.amount || Number(b.exempt) - Number(a.exempt) || a.rank - b.rank);

  if (betDraws > 0) {
    steps.push({
      label: 'Hòa kèo',
      formula: `${betDraws} người thuộc nhóm hòa kèo, không tính nộp hay nhận`,
      amount: 0,
    });
  }

  const settle = (teamTotalValue: number): { collected: number; undistributed: number } => {
    // Bet ngoài T thì không được tính vào phần đã gom; ngoại lệ luôn là tiền thật nên trừ vào checks.
    const covered = teamTotalValue + (plan.betInPot ? betPool : 0) + exceptionNet;
    return { collected: teamTotalValue + betPool + exceptionNet, undistributed: pot - covered };
  };

  let { collected, undistributed } = settle(teamTotal);
  if (undistributed > 0 && plan.betInPot && rules.betLossFallback === 'TO_LOSER_TEAMS') {
    const payers = teamShares.filter((share) => share.percent > 0 && share.members.length);
    const targets = payers.length ? payers : teamShares.filter((share) => share.members.length);
    if (targets.length) {
      const gap = undistributed;
      const base = Math.trunc(gap / targets.length);
      let remainder = gap - base * targets.length;
      let added = 0;
      for (const share of targets) {
        const extra = base + (remainder > 0 ? 1 : 0);
        if (remainder > 0) remainder -= 1;
        if (extra <= 0) continue;
        share.amount += extra;
        const source = shares.find((entry) => entry.team.teamId === share.teamId)!.team;
        share.members = splitToMembers(share.amount, source.members);
        share.perPerson = share.members.length ? Math.round(share.amount / share.members.length) : 0;
        teamTotal += extra;
        added += extra;
      }
      ({ collected, undistributed } = settle(teamTotal));
      steps.push({
        label: 'Dồn phần còn thiếu cho đội đang nộp',
        formula: `Cộng ${money(added)} vào ${targets.length} đội để đủ T = ${money(pot)}`,
        amount: added,
      });
    }
  }

  if (undistributed > 1) {
    steps.push({
      label: 'Chưa phân bổ',
      formula: `${money(undistributed)} chưa có người nộp theo luật để trống (LEAVE_EMPTY)`,
      amount: undistributed,
    });
  } else if (undistributed < -1) {
    steps.push({
      label: 'Dư ngoài T',
      formula: `Thu nhiều hơn T ${money(-undistributed)} vì ngoại lệ/bet đặt sau bước chia hạng`,
      amount: undistributed,
    });
  }

  return {
    ok: true,
    pot,
    betPool,
    rankPool,
    betLosers,
    betPayers,
    betExempted,
    teamShares,
    bettorShares,
    bettorRows,
    exceptionRows,
    exceptionNet,
    betSharePerPerson: betPayers > 0 ? betUnit : 0,
    undistributed: Math.abs(undistributed) <= 1 ? 0 : undistributed,
    steps,
    checks: { teamTotal, betTotal: betPool, collected },
  };
};

export interface PaymentSheetTeamInput {
  teamName: string;
  rank: number;
  /** Dải hạng gộp khi đồng điểm; mặc định trùng rank. */
  rankFrom?: number;
  rankTo?: number;
  betOutcome?: BetOutcome | null;
  members: string[];
}

export interface PaymentSheetBetInput {
  displayName: string;
  /** Vị trí đội trong teams mà người này đặt kèo. */
  teamIndex: number;
}

/** Nội dung một bảng chia tiền chia sẻ public: chỉ tên hiển thị, hạng, % và số tiền. */
export interface PaymentSheetPayload {
  format?: ResolvedTeamFormat;
  roomCode?: string;
  pot: number;
  betUnit: number;
  tiePolicy?: BetTiePolicy;
  /** `rules.betUnitPercent` là % bet đầu người của riêng bảng này, nạp từ cấu hình admin. */
  rules: PaymentFormatRules;
  teams: PaymentSheetTeamInput[];
  bettors: PaymentSheetBetInput[];
  /**
   * Tên đã fold của người bet thua được miễn nộp. Lưu khóa đã fold chứ không lưu tên đẹp vì payload
   * công khai không có user id, và khóa này phải còn khớp khi bảng được nạp lại dữ liệu trận.
   */
  betExemptions?: string[];
  /** Dòng tiền ngoài lề; thiếu hoặc rỗng nghĩa là bảng không có ngoại lệ. */
  exceptions?: PaymentExceptionInput[];
  /** Ảnh QR chuyển khoản dạng data URL, kèm theo khi chia sẻ link. */
  qr?: string;
}

/** Số tiền mỗi người bet thua nộp, tính từ % của T. */
export const betUnitFromPercent = (pot: number, percent: number): number =>
  Math.round((Math.max(0, pot) * Math.max(0, percent)) / 100);

/** % của T tương ứng một số tiền; T trống thì trả 0 để ô % không nhảy lung tung. */
export const percentFromPotAmount = (pot: number, amount: number): number =>
  pot > 0 ? Math.min(100, Math.max(0, roundPercent((Math.max(0, amount) / pot) * 100))) : 0;

/** Số tiền thật của một dòng ngoại lệ: % thì quy theo T, tiền thì giữ nguyên. */
export const exceptionAmountOf = (
  row: Pick<PaymentExceptionInput, 'mode' | 'value'>,
  pot: number
): number => (row.mode === 'PERCENT' ? betUnitFromPercent(pot, row.value) : Math.max(0, Math.round(row.value)));

/**
 * % bet đầu người đang áp dụng. Sheet cũ chỉ lưu số tiền nên suy ngược từ tiền thật,
 * nhưng khi tiền khớp đúng % đã chọn thì trả thẳng % đó: ở T nhỏ, `Math.round` biến 5%
 * thành tỉ lệ 10% (1đ / 10đ) và ô % nhảy theo từng chữ số người dùng gõ.
 */
export const betUnitPercentOf = (payload: PaymentSheetPayload): number => {
  const intent = betUnitPercentIntent(payload);
  if (payload.pot > 0 && payload.betUnit > 0) {
    return betUnitFromPercent(payload.pot, intent) === payload.betUnit
      ? intent
      : clampBetUnitPercent((payload.betUnit / payload.pot) * 100, intent);
  }
  return intent;
};

/** % bet đầu người đã chọn — ý định của người soạn, không bao giờ suy lại từ tiền. */
export const betUnitPercentIntent = (payload: PaymentSheetPayload): number =>
  clampBetUnitPercent(payload.rules.betUnitPercent, BET_UNIT_PERCENT_DEFAULT);

/** Đổi T thì giữ nguyên % đã chọn và tính lại tiền B; % chỉ đổi khi người dùng sửa ô %. */
export const potChangeOf = (
  payload: PaymentSheetPayload,
  nextPot: number
): Pick<PaymentSheetPayload, 'pot' | 'betUnit'> => {
  const pot = Math.max(0, Math.round(Number(nextPot) || 0));
  return { pot, betUnit: betUnitFromPercent(pot, betUnitPercentIntent(payload)) };
};

const SHEET_TEXT_LIMIT = 40;
const SHEET_TEAM_LIMIT = 8;
const SHEET_MEMBER_LIMIT = 8;
const SHEET_BETTOR_LIMIT = 40;
const SHEET_AMOUNT_LIMIT = 1_000_000_000;

/** Trần độ dài chuỗi data URL của QR — Express giới hạn body 1MB nên ảnh lớn hơn phải bị loại. */
export const SHEET_QR_LIMIT = 400 * 1024;
export const SHEET_QR_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
const SHEET_QR_PATTERN = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=\s]+$/;

/** Chỉ nhận data URL ảnh hợp lệ; mọi chuỗi khác (kể cả http) bị bỏ để link public không tải nội dung lạ. */
export const sanitizeSheetQr = (value: unknown): string | undefined => {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text || text.length > SHEET_QR_LIMIT) return undefined;
  if (!SHEET_QR_PATTERN.test(text)) return undefined;
  return text;
};

/**
 * Id ngoại lệ chỉ nhận đúng định dạng ObjectId 24 hex: id rác sẽ làm lệch mảng lưu ở server,
 * còn id thật thì không được phép lộ ra payload công khai.
 */
export const SHEET_USER_ID_PATTERN = /^[a-f0-9]{24}$/i;

/** Tên để so khớp người xem: bỏ dấu, hạ chữ hoa và gom khoảng trắng thừa. */
export const foldSheetName = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Duyệt dòng ngoại lệ đã sạch. `userId` được giữ lại ở đây để service tách riêng;
 * mọi hàm trả payload cho client phải qua `stripSheetExceptionIds`.
 */
const cleanSheetExceptionRows = (value: unknown): PaymentExceptionInput[] => {
  if (!Array.isArray(value)) return [];
  const rows: PaymentExceptionInput[] = [];
  for (const entry of value.slice(0, SHEET_EXCEPTION_LIMIT)) {
    const item = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
    const mode = EXCEPTION_MODES.includes(item.mode as ExceptionMode)
      ? (item.mode as ExceptionMode)
      : null;
    const direction = EXCEPTION_DIRECTIONS.includes(item.direction as ExceptionDirection)
      ? (item.direction as ExceptionDirection)
      : null;
    const num = Number(item.value);
    if (!mode || !direction || !Number.isFinite(num) || num <= 0) continue;
    const rawId = typeof item.userId === 'string' ? item.userId.trim() : '';
    rows.push({
      displayName: cleanSheetText(item.displayName, ''),
      mode,
      value: Math.min(mode === 'PERCENT' ? 100 : SHEET_AMOUNT_LIMIT, roundPercent(num)),
      direction,
      ...(SHEET_USER_ID_PATTERN.test(rawId) ? { userId: rawId.toLowerCase() } : {}),
    });
  }
  return rows.filter((row) => row.displayName);
};

/** Dòng ngoại lệ nhìn từ client: không có userId. */
const cleanSheetExceptions = (value: unknown): PaymentExceptionInput[] =>
  stripSheetExceptionIds(cleanSheetExceptionRows(value));

/** Bảng id theo đúng thứ tự `payload.exceptions`; phần tử null = dòng gõ tay, không có tài khoản. */
export const sanitizeSheetExceptionIds = (raw: unknown): (string | null)[] =>
  cleanSheetExceptionRows(raw).map((row) => row.userId ?? null);

/** Bản sao bỏ `userId`, dùng cho mọi đường trả payload ra ngoài. */
export const stripSheetExceptionIds = (rows: readonly PaymentExceptionInput[]): PaymentExceptionInput[] =>
  rows.map(({ userId: _userId, ...rest }) => rest);


const cleanSheetText = (value: unknown, fallback: string): string => {
  const text = String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, SHEET_TEXT_LIMIT);
  return text || fallback;
};

/** Số nguyên không âm, giá rác thành 0 để link public không bao giờ lỗi khi đọc. */
const cleanSheetAmount = (value: unknown): number => {
  const num = Math.round(Number(value));
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(num, SHEET_AMOUNT_LIMIT);
};

const cleanSheetRank = (value: unknown, max: number): number => {
  const num = Math.round(Number(value));
  if (!Number.isFinite(num) || num < 1) return 1;
  return Math.min(num, max);
};

/**
 * Whitelist duy nhất cho dữ liệu đi vào bảng chia sẻ: user id, email, token không có trong
 * danh sách này thì không bao giờ được lưu xuống PaymentSheet.
 */
export const sanitizePaymentSheetPayload = (raw: unknown): PaymentSheetPayload => {
  const body = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const source = (body.rules && typeof body.rules === 'object' ? body.rules : {}) as Partial<PaymentFormatRules>;
  const format = (
    PAYMENT_RANK_SHARE_DEFAULTS[body.format as ResolvedTeamFormat] ? body.format : undefined
  ) as ResolvedTeamFormat | undefined;
  const rawTeams = Array.isArray(body.teams) ? body.teams : [];
  const teams = rawTeams.slice(0, SHEET_TEAM_LIMIT).map((entry, index) => {
    const team = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
    const rawMembers = Array.isArray(team.members) ? team.members : [];
    const rank = cleanSheetRank(team.rank, SHEET_TEAM_LIMIT);
    return {
      teamName: cleanSheetText(team.teamName, `Đội ${index + 1}`),
      rank,
      rankFrom: cleanSheetRank(team.rankFrom ?? rank, SHEET_TEAM_LIMIT),
      rankTo: cleanSheetRank(team.rankTo ?? rank, SHEET_TEAM_LIMIT),
      betOutcome: ['WIN', 'LOSS', 'DRAW'].includes(String(team.betOutcome))
        ? (team.betOutcome as BetOutcome)
        : null,
      // Nhận cả chuỗi tên lẫn { displayName } để link không lưu "[object Object]".
      members: rawMembers
        .slice(0, SHEET_MEMBER_LIMIT)
        .map((member, memberIndex) =>
          cleanSheetText(
            member && typeof member === 'object' ? (member as Record<string, unknown>).displayName : member,
            `Thành viên ${memberIndex + 1}`
          )
        ),
    };
  });

  const rawBettors = Array.isArray(body.bettors) ? body.bettors : [];
  const bettors = teams.length
    ? rawBettors.slice(0, SHEET_BETTOR_LIMIT).map((entry, index) => {
        const bet = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
        const teamIndex = Math.round(Number(bet.teamIndex));
        return {
          displayName: cleanSheetText(bet.displayName, `Người bet ${index + 1}`),
          teamIndex: Number.isFinite(teamIndex)
            ? Math.min(Math.max(0, teamIndex), teams.length - 1)
            : 0,
        };
      })
    : [];

  const pot = cleanSheetAmount(body.pot);
  // Khóa miễn đã fold sẵn nên tên gõ khác dấu hay viết hoa vẫn khớp. Giữ cả khóa không còn trong
  // danh sách bet: người soạn có thể nạp lại trận rồi quay về, mất khóa là mất luôn quyết định miễn.
  const betExemptions = [
    ...new Set(
      (Array.isArray(body.betExemptions) ? body.betExemptions : [])
        .map((entry) => (typeof entry === 'string' ? foldSheetName(entry) : ''))
        .filter(Boolean)
    ),
  ].slice(0, SHEET_BETTOR_LIMIT);
  const betUnitInput = cleanSheetAmount(body.betUnit);
  const rules = normalizePaymentRules(source, format ?? 'SQUAD');
  // Chỉ suy tiền từ % khi request gửi kèm % thật; sheet cũ có betUnit = 0 (chưa có kèo) phải giữ nguyên 0.
  const hasPercent = source.betUnitPercent !== undefined && source.betUnitPercent !== null;
  const exceptions = cleanSheetExceptions(body.exceptions);
  const qr = sanitizeSheetQr(body.qr);

  return {
    ...(format ? { format } : {}),
    ...(body.roomCode ? { roomCode: cleanSheetText(body.roomCode, '').toUpperCase() } : {}),
    pot,
    betUnit:
      betUnitInput > 0 || !hasPercent ? betUnitInput : betUnitFromPercent(pot, rules.betUnitPercent),
    tiePolicy: BET_TIE_POLICIES.includes(body.tiePolicy as BetTiePolicy)
      ? (body.tiePolicy as BetTiePolicy)
      : 'MERGE_SPLIT',
    rules,
    teams,
    bettors,
    ...(betExemptions.length ? { betExemptions } : {}),
    ...(exceptions.length ? { exceptions } : {}),
    ...(qr ? { qr } : {}),
  };
};

/** Nối payload đã làm sạch vào bản tính; hạng gộp lấy từ dải rank của nhóm đồng điểm. */
export const paymentSheetToBreakdown = (payload: PaymentSheetPayload): PaymentBreakdown =>
  buildPaymentBreakdown({
    pot: payload.pot,
    betUnit: payload.betUnit,
    tiePolicy: payload.tiePolicy,
    rules: payload.rules,
    teams: payload.teams.map((team, index) => ({
      teamId: `sheet-${index + 1}`,
      teamName: team.teamName,
      rank: team.rank,
      rankFrom: team.rankFrom ?? team.rank,
      rankTo: team.rankTo ?? team.rank,
      betOutcome: team.betOutcome ?? null,
      members: team.members.map((displayName) => ({ displayName })),
    })),
    bettors: (payload.bettors ?? []).map((bettor) => ({
      displayName: bettor.displayName,
      teamId: `sheet-${Math.min(Math.max(0, bettor.teamIndex) + 1, payload.teams.length)}`,
    })),
    betExemptions: payload.betExemptions ?? [],
    exceptions: payload.exceptions ?? [],
  });

/**
 * Bản văn bản thuần của bảng chia tiền, để dán vào nhóm chat thay vì chụp ảnh.
 * Đặt ở shared vì nó chỉ đọc `PaymentBreakdown` đã kiểm tra và được lập trình unit test;
 * tuyệt đối không có user id — bản tính chỉ dùng tên hiển thị.
 */
export const paymentSheetToText = (payload: PaymentSheetPayload): string => {
  const breakdown = paymentSheetToBreakdown(payload);
  const title = payload.roomCode ? `BẢNG CHIA TIỀN THAM KHẢO · ${payload.roomCode}` : 'BẢNG CHIA TIỀN THAM KHẢO';
  if (!breakdown.ok) return `${title}\nKhông tính được: ${breakdown.error ?? 'dữ liệu không hợp lệ'}`;

  const rankLabel = (share: PaymentTeamShare): string =>
    share.mergedRanks.length > 1 ? `Hạng ${share.mergedRanks.join('=')}` : `Hạng ${share.rank}`;
  const lines: string[] = [
    title,
    `T ${money(breakdown.pot)} · bet thua ${percentText(betUnitPercentOf(payload))} · ` +
      `${breakdown.teamShares.length} đội · ${breakdown.betLosers} người bet thua` +
      (breakdown.betExempted > 0 ? ` · miễn ${breakdown.betExempted}, còn ${breakdown.betPayers} nộp` : ''),
  ];

  lines.push('', 'THEO HẠNG');
  for (const share of breakdown.teamShares) {
    lines.push(
      `${rankLabel(share)} · ${share.teamName} · ${percentText(share.percent)} · ${money(share.amount)}`
    );
    lines.push(...share.members.map((member) => `  - ${member.displayName}: ${money(member.amount)}`));
  }

  const payingBettors = breakdown.bettorRows.filter((row) => row.amount > 0);
  lines.push('', 'BET THUA NỘP');
  lines.push(
    payingBettors.length
      ? payingBettors
          .map((row) => `${row.displayName} (${row.teamName}) · ${percentText(row.percent)} · ${money(row.amount)}`)
          .join('\n')
      : '  không có'
  );

  const exemptedRows = breakdown.bettorRows.filter((row) => row.exempt);
  if (exemptedRows.length) {
    lines.push(`  đã miễn nộp: ${exemptedRows.map((row) => row.displayName).join(', ')}`);
  }

  if (breakdown.exceptionRows.length) {
    lines.push('', 'NGOẠI LỆ');
    lines.push(
      ...breakdown.exceptionRows.map(
        (row) =>
          `  ${row.direction === 'IN' ? '+' : '-'} ${row.displayName} · ` +
          `${EXCEPTION_DIRECTION_LABELS[row.direction]} · ${money(row.amount)}`
      )
    );
  }

  lines.push(
    '',
    'CÁCH TÍNH',
    ...breakdown.steps.map((step, index) => `  ${index + 1}. ${step.label}: ${step.formula} = ${money(step.amount)}`),
    `Đội nhận ${money(breakdown.checks.teamTotal)} · bet thua nộp ${money(breakdown.checks.betTotal)} · ` +
      `tổng thu ${money(breakdown.checks.collected)}` +
      (breakdown.undistributed !== 0
        ? ` · ${breakdown.undistributed > 0 ? 'chưa phân bổ' : 'dư ngoài T'} ${money(Math.abs(breakdown.undistributed))}`
        : '')
  );

  return lines.join('\n');
};
