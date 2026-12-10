import type { ResolvedTeamFormat, TeamFormat } from './types';

/** Cách xử lý nhóm đội bằng điểm kèo. */
export type BetTiePolicy = 'MERGE_SPLIT' | 'STRICT_ORDER' | 'VOID_GROUP';

export const BET_TIE_POLICIES: BetTiePolicy[] = ['MERGE_SPLIT', 'STRICT_ORDER', 'VOID_GROUP'];

export const BET_TIE_POLICY_LABELS: Record<BetTiePolicy, string> = {
  MERGE_SPLIT: 'Gộp hạng, chia đều',
  STRICT_ORDER: 'Tách hạng phụ',
  VOID_GROUP: 'Hòa kèo nhóm',
};

/** Kết luận kèo của một đội. */
export type BetOutcome = 'WIN' | 'LOSS' | 'DRAW';

/**
 * Kèo do admin tuyên bố lại cho một trận đã chốt. Ghi vào snapshot trận nên lịch sử,
 * huy hiệu, token và bảng chia tiền cùng đọc một nguồn.
 */
export interface BetOutcomeOverride {
  /** Đội thắng kèo. Mảng rỗng là ý kiến rõ ràng: không đội nào thắng kèo. */
  winningTeamIds: string[];
  note?: string;
  updatedBy: string;
  updatedAt: number;
}

export const BET_OVERRIDE_NOTE_LIMIT = 300;

/** Luật kèo đóng băng theo từng thể thức; bản snapshot được ghi vào trận khi trận chốt. */
export interface BetFormatRules {
  betEnabled: boolean;
  /** Chấp điểm = factor × (MMR cao nhất − MMR đội). */
  handicapFactor: number;
  /** Những hạng được tính là thắng kèo, đánh dấu trên bảng hạng đã xếp. */
  betWinRanks: number[];
  betTiePolicy: BetTiePolicy;
}

export type BetRulesByFormat = Record<ResolvedTeamFormat, BetFormatRules>;

export const BET_HANDICAP_FACTOR_DEFAULT = 0.5;

/** Top thắng kèo mặc định đã chốt: Đội 1, Đôi 1, Đơn 3. */
export const BET_WIN_RANK_DEFAULTS: Record<ResolvedTeamFormat, number[]> = {
  SOLO: [1, 2, 3],
  DUO: [1],
  SQUAD: [1],
};

/** Số đội của từng thể thức khi phòng đủ 8 người — dùng để chặn chọn hạng vượt số đội. */
export const BET_TEAM_COUNT_BY_FORMAT: Record<ResolvedTeamFormat, number> = {
  SOLO: 8,
  DUO: 4,
  SQUAD: 2,
};

/**
 * Luật trước khi có cấu hình theo thể thức: chấp 0,5, hạng 1 thắng, đồng điểm là hòa kèo.
 * Trận cũ thiếu snapshot dùng bản này để kết quả đã lưu không đổi về quá khứ.
 */
export const LEGACY_BET_RULES: BetFormatRules = {
  betEnabled: true,
  handicapFactor: BET_HANDICAP_FACTOR_DEFAULT,
  betWinRanks: [1],
  betTiePolicy: 'VOID_GROUP',
};

const clampFactor = (value: unknown): number => {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(5, Math.round(num * 1000) / 1000);
};

const normalizeWinRanks = (value: unknown, maxRank: number): number[] => {
  const raw = Array.isArray(value) ? value : [];
  const ranks = new Set<number>();
  for (const item of raw) {
    const num = Math.trunc(Number(item));
    if (Number.isFinite(num) && num >= 1 && num <= maxRank) ranks.add(num);
  }
  const sorted = [...ranks].sort((a, b) => a - b);
  return sorted.length > 0 ? sorted : [1];
};

/** Bù lại hạng bị lọc ra ngoài (ví dụ chọn hạng 4 cho thể thức 2 đội) bằng hạng gần nhất. */
const fitRanks = (ranks: number[], maxRank: number): number[] => {
  const fitted = new Set<number>();
  for (const rank of ranks) fitted.add(Math.min(rank, maxRank));
  if (fitted.size === 0) fitted.add(1);
  return [...fitted].sort((a, b) => a - b);
};

export const normalizeBetRules = (
  raw: Partial<BetFormatRules> | undefined,
  fallback: BetFormatRules = LEGACY_BET_RULES,
  maxRank = BET_TEAM_COUNT_BY_FORMAT.SOLO
): BetFormatRules => {
  const source = raw ?? {};
  const policy = BET_TIE_POLICIES.includes(source.betTiePolicy as BetTiePolicy)
    ? (source.betTiePolicy as BetTiePolicy)
    : fallback.betTiePolicy;
  return {
    betEnabled: source.betEnabled ?? fallback.betEnabled,
    handicapFactor: clampFactor(source.handicapFactor ?? fallback.handicapFactor),
    betWinRanks: normalizeWinRanks(source.betWinRanks ?? fallback.betWinRanks, maxRank),
    betTiePolicy: policy,
  };
};

export const defaultBetRulesByFormat = (): BetRulesByFormat => {
  const build = (format: ResolvedTeamFormat): BetFormatRules => ({
    betEnabled: true,
    handicapFactor: BET_HANDICAP_FACTOR_DEFAULT,
    betWinRanks: [...BET_WIN_RANK_DEFAULTS[format]],
    betTiePolicy: 'MERGE_SPLIT',
  });
  return { SOLO: build('SOLO'), DUO: build('DUO'), SQUAD: build('SQUAD') };
};

export const normalizeBetRulesByFormat = (
  raw: Partial<Record<ResolvedTeamFormat, Partial<BetFormatRules>>> | undefined
): BetRulesByFormat => {
  const fallback = defaultBetRulesByFormat();
  const result = {} as BetRulesByFormat;
  for (const format of Object.keys(fallback) as ResolvedTeamFormat[]) {
    result[format] = fitRulesToTeamCount(
      normalizeBetRules(raw?.[format], fallback[format], BET_TEAM_COUNT_BY_FORMAT[format]),
      BET_TEAM_COUNT_BY_FORMAT[format]
    );
  }
  return result;
};

/** Thể thức 2 đội không thể có "hạng 3 thắng kèo": dồn hạng vượt giới hạn xuống hạng cuối. */
export const fitRulesToTeamCount = (rules: BetFormatRules, teamCount: number): BetFormatRules => ({
  ...rules,
  betWinRanks: fitRanks(
    rules.betWinRanks.filter((rank) => rank <= teamCount),
    teamCount
  ),
});

/** Luật của một thể thức trong bảng snapshot; thiếu bảng ⇒ coi như trận cũ. */
export const betRulesForFormat = (
  byFormat: Partial<Record<ResolvedTeamFormat, BetFormatRules>> | undefined,
  format: ResolvedTeamFormat | undefined
): BetFormatRules | undefined => (format ? byFormat?.[format] : undefined);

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
  /** Hạng trên bảng kèo; nhóm đồng điểm kèo dùng chung một hạng theo MERGE_SPLIT/VOID_GROUP. */
  rank: number;
  /** Dải hạng mà nhóm đồng điểm kèo chiếm chỗ. */
  rankFrom: number;
  rankTo: number;
  /** Hạng chung cuộc của trận theo `totalPoints`; đây là hạng bảng chia tiền dùng để áp %. */
  seriesRank: number;
  seriesRankFrom: number;
  seriesRankTo: number;
  /** Đội khác cùng điểm kèo; rỗng khi hạng này đứng một mình. */
  tiedWith: string[];
  betOutcome: BetOutcome;
}

export type BetSettlementState = 'PENDING' | 'READY' | 'UNAVAILABLE';

/** Luật thật sự dùng để kết luận kèo và nguồn của nó. */
export type BetRulesSource = 'SNAPSHOT' | 'LEGACY';

export interface BetSettlement {
  state: BetSettlementState;
  maxMmr: number;
  teams: BetSettlementLine[];
  rules: BetFormatRules;
  rulesSource: BetRulesSource;
  winningTeamIds: string[];
  drawnTeamIds: string[];
  /** Kèo đã bị admin tuyên bố lại; `null` khi kết luận còn đúng theo luật. */
  override: BetOutcomeOverride | null;
  overridden: boolean;
}

export interface BetSettlementInput {
  finalizedAt?: number;
  teamResults?: BetSettlementTeamResult[];
  teams?: BetSettlementTeamInput[];
  /** Bản luật đã snapshot của trận; thiếu thì settlement chạy bằng luật cũ. */
  betRules?: Partial<BetFormatRules>;
  /** Kèo admin sửa; ưu tiên cao hơn mọi kết luận theo luật. */
  betOverride?: BetOutcomeOverride | null;
}

const roundDecimal = (value: number): number => Math.round(value * 10) / 10;

const emptySettlement = (
  state: BetSettlementState,
  rules: BetFormatRules,
  rulesSource: BetRulesSource
): BetSettlement => ({
  state,
  maxMmr: 0,
  teams: [],
  rules,
  rulesSource,
  winningTeamIds: [],
  drawnTeamIds: [],
  override: null,
  overridden: false,
});

/**
 * Hạng chung cuộc của trận, tính từ điểm series theo đúng luật `rankTeams`: điểm thấp hơn
 * thắng, đồng điểm thì cùng hạng. Tách khỏi hạng kèo để bảng chia tiền áp % theo kết quả thật.
 */
const applySeriesRanks = (lines: BetSettlementLine[]): void => {
  const ordered = [...lines].sort(
    (a, b) =>
      a.finalPoints - b.finalPoints ||
      a.teamName.localeCompare(b.teamName, 'vi') ||
      a.teamId.localeCompare(b.teamId)
  );
  let index = 0;
  while (index < ordered.length) {
    let last = index;
    while (last + 1 < ordered.length && ordered[last + 1].finalPoints === ordered[index].finalPoints) {
      last += 1;
    }
    for (let offset = index; offset <= last; offset += 1) {
      ordered[offset].seriesRank = index + 1;
      ordered[offset].seriesRankFrom = index + 1;
      ordered[offset].seriesRankTo = last + 1;
    }
    index = last + 1;
  }
};

/** Chỉ nhận đội có thật trong trận; override rác không được phép tạo ra đội thắng ảo. */
const normalizeBetOverride = (
  raw: BetOutcomeOverride | null | undefined,
  teamIds: Iterable<string>
): BetOutcomeOverride | null => {
  if (!raw || !Array.isArray(raw.winningTeamIds)) return null;
  const known = new Set(teamIds);
  const winningTeamIds = [...new Set(raw.winningTeamIds.map((id) => String(id)))].filter((id) =>
    known.has(id)
  );
  const note = typeof raw.note === 'string' ? raw.note.replace(/\s+/g, ' ').trim() : '';
  return {
    winningTeamIds,
    ...(note ? { note: note.slice(0, BET_OVERRIDE_NOTE_LIMIT) } : {}),
    updatedBy: String(raw.updatedBy ?? 'ADMIN').trim().slice(0, 40) || 'ADMIN',
    updatedAt: Number(raw.updatedAt) || 0,
  };
};

const resolveOutcome = (
  line: { rank: number; rankFrom: number; rankTo: number; tiedWith: string[] },
  rules: BetFormatRules
): BetOutcome => {
  const wins = new Set(rules.betWinRanks);
  if (rules.betTiePolicy === 'STRICT_ORDER') {
    return wins.has(line.rank) ? 'WIN' : 'LOSS';
  }
  if (rules.betTiePolicy === 'VOID_GROUP' && line.tiedWith.length > 0) return 'DRAW';
  for (let rank = line.rankFrom; rank <= line.rankTo; rank += 1) {
    if (wins.has(rank)) return 'WIN';
  }
  return 'LOSS';
};

/**
 * Kèo cân bằng theo MMR đội: đội MMR thấp hơn (mạnh hơn) nhận chấp bằng
 * `handicapFactor` × chênh lệch với đội MMR cao nhất. Điểm kèo thấp nhất thắng.
 * Hạng kèo tính kiểu competition rank nên đội đồng điểm kèo nhận cùng hạng.
 * Hạng trận (`seriesRank`) tách riêng, tính từ điểm series không cộng chấp:
 * chấp chỉ quyết định người bet thắng/thua, còn thành viên đội nộp theo kết quả thật.
 */
export const calculateBetSettlement = (input: BetSettlementInput): BetSettlement => {
  const hasSnapshot = !!input.betRules;
  const requestedRules = hasSnapshot
    ? normalizeBetRules(input.betRules, LEGACY_BET_RULES)
    : { ...LEGACY_BET_RULES };
  const rulesSource: BetRulesSource = hasSnapshot ? 'SNAPSHOT' : 'LEGACY';

  if (!Number(input.finalizedAt) || !Array.isArray(input.teamResults) || input.teamResults.length === 0) {
    return emptySettlement('PENDING', requestedRules, rulesSource);
  }
  if (!Array.isArray(input.teams) || input.teams.length === 0) {
    return emptySettlement('UNAVAILABLE', requestedRules, rulesSource);
  }

  const resultByTeam = new Map(input.teamResults.map((team) => [team.teamId, team]));
  const teamInputs = input.teams.filter((team) => team?.id);
  if (teamInputs.length === 0 || teamInputs.some((team) => !resultByTeam.has(team.id))) {
    return emptySettlement('UNAVAILABLE', requestedRules, rulesSource);
  }
  if (teamInputs.some((team) => !Number.isFinite(Number(team.totalScore)))) {
    return emptySettlement('UNAVAILABLE', requestedRules, rulesSource);
  }

  // Luật snapshot có thể chọn hạng vượt số đội thực của trận (phòng thiếu người) → dồn về hạng cuối.
  const rules = fitRulesToTeamCount(requestedRules, teamInputs.length);
  const maxMmr = Math.max(...teamInputs.map((team) => Number(team.totalScore)));
  const lines: BetSettlementLine[] = teamInputs.map((team) => {
    const result = resultByTeam.get(team.id)!;
    const mmr = Number(team.totalScore);
    const finalPoints = Number(result.totalPoints) || 0;
    const handicap = roundDecimal((Math.round((maxMmr - mmr) * 10) * clampFactor(rules.handicapFactor)) / 10);
    return {
      teamId: team.id,
      teamName: team.name || result.teamName || team.id,
      mmr: roundDecimal(mmr),
      finalPoints,
      handicap,
      betPoints: roundDecimal(finalPoints + handicap),
      rank: 0,
      rankFrom: 0,
      rankTo: 0,
      seriesRank: 0,
      seriesRankFrom: 0,
      seriesRankTo: 0,
      tiedWith: [],
      betOutcome: 'LOSS',
    };
  });

  applySeriesRanks(lines);

  // STRICT_ORDER tách hạng bằng MMR cao hơn rồi tên; các policy khác giữ hạng gộp.
  const ordered = [...lines].sort(
    (a, b) =>
      a.betPoints - b.betPoints ||
      b.mmr - a.mmr ||
      a.teamName.localeCompare(b.teamName, 'vi') ||
      a.teamId.localeCompare(b.teamId)
  );

  const strict = rules.betTiePolicy === 'STRICT_ORDER';
  const groups: BetSettlementLine[][] = [];
  for (const line of ordered) {
    const last = groups[groups.length - 1];
    if (strict || !last || last[0].betPoints !== line.betPoints) groups.push([line]);
    else last.push(line);
  }

  let nextRank = 1;
  for (const group of groups) {
    for (let offset = 0; offset < group.length; offset += 1) {
      const line = group[offset];
      const own = strict ? nextRank + offset : nextRank;
      line.rank = own;
      line.rankFrom = own;
      line.rankTo = strict ? own : nextRank + group.length - 1;
      line.tiedWith = strict
        ? []
        : group.filter((other) => other.teamId !== line.teamId).map((other) => other.teamId);
    }
    nextRank += group.length;
  }

  for (const line of lines) {
    line.betOutcome = resolveOutcome(line, rules);
  }

  // Kèo admin sửa là tuyên bố cuối cùng: thắng theo danh sách đã chọn, phần còn lại thua, hòa bị xóa.
  const override = normalizeBetOverride(input.betOverride, lines.map((line) => line.teamId));
  if (override) {
    const chosen = new Set(override.winningTeamIds);
    for (const line of lines) line.betOutcome = chosen.has(line.teamId) ? 'WIN' : 'LOSS';
  }

  const sorted = [...lines].sort(
    (a, b) => a.rank - b.rank || a.betPoints - b.betPoints || a.teamName.localeCompare(b.teamName, 'vi')
  );

  return {
    state: 'READY',
    maxMmr: roundDecimal(maxMmr),
    teams: sorted,
    rules,
    rulesSource,
    winningTeamIds: sorted.filter((line) => line.betOutcome === 'WIN').map((line) => line.teamId),
    drawnTeamIds: sorted.filter((line) => line.betOutcome === 'DRAW').map((line) => line.teamId),
    override,
    overridden: !!override,
  };
};

/** Kết luận kèo của một đội; null khi settlement chưa đủ dữ liệu. */
export const betOutcomeOf = (
  settlement: BetSettlement | null | undefined,
  teamId: string | undefined
): BetOutcome | null => {
  if (!settlement || settlement.state !== 'READY' || !teamId) return null;
  return settlement.teams.find((line) => line.teamId === teamId)?.betOutcome ?? null;
};

/** Dòng mô tả gọn luật đang áp dụng, dùng cho tooltip và bản tính payment. */
export const describeBetRules = (settlement: BetSettlement): string => {
  const ranks = settlement.rules.betWinRanks;
  const rankText = ranks.length === 1 ? `hạng ${ranks[0]}` : `hạng ${ranks.join(', ')}`;
  const tieText = BET_TIE_POLICY_LABELS[settlement.rules.betTiePolicy];
  const factor = settlement.rules.handicapFactor;
  const factorText = factor
    ? `Chấp ${factor.toLocaleString('vi-VN')} × chênh MMR cao nhất`
    : 'Không chấp điểm';
  const base = `${factorText} · thắng kèo: ${rankText} · đồng điểm: ${tieText}`;
  return settlement.overridden ? `${base} · admin đã sửa kèo` : base;
};

/** Thể thức thật của phòng; phòng cũ chưa có teamFormat thì không có snapshot. */
export const resolveSeriesFormat = (
  config:
    | { teamFormat?: TeamFormat; resolvedTeamFormat?: ResolvedTeamFormat }
    | undefined
): ResolvedTeamFormat | undefined => {
  if (!config) return undefined;
  if (config.resolvedTeamFormat) return config.resolvedTeamFormat;
  return config.teamFormat && config.teamFormat !== 'RANDOM' ? config.teamFormat : undefined;
};

export interface BetSeriesLike {
  ranking?: {
    finalizedAt?: number;
    teamResults?: BetSettlementTeamResult[];
    betRules?: BetFormatRules;
    betOverride?: BetOutcomeOverride | null;
  };
  teams?: Array<{ id: string; name?: string; totalScore?: number }>;
  config?: {
    teamFormat?: TeamFormat;
    resolvedTeamFormat?: ResolvedTeamFormat;
    betRules?: BetRulesByFormat;
  };
}

/**
 * Đường duy nhất để kết luận kèo một series: ưu tiên luật đã snapshot trong trận,
 * rồi luật snapshot của phòng theo thể thức, cuối cùng mới tới luật cũ mặc định.
 * Kèo admin sửa nằm trong `ranking.betOverride` nên thắng mọi kết luận theo luật.
 */
export const settlementFromSeries = (series: BetSeriesLike): BetSettlement =>
  calculateBetSettlement({
    finalizedAt: series.ranking?.finalizedAt,
    teamResults: series.ranking?.teamResults,
    betOverride: series.ranking?.betOverride ?? null,
    teams: (series.teams || []).map((team) => ({
      id: team.id,
      name: team.name || team.id,
      totalScore: Number(team.totalScore) || 0,
    })),
    betRules:
      series.ranking?.betRules ?? betRulesForFormat(series.config?.betRules, resolveSeriesFormat(series.config)),
  });


/** Bản sao riêng để snapshot của phòng/trận không chia sẻ mảng hạng với config gốc. */
export const cloneBetFormatRules = (rules: BetFormatRules): BetFormatRules => ({
  ...rules,
  betWinRanks: [...rules.betWinRanks],
});

export const cloneBetRulesByFormat = (rules: BetRulesByFormat): BetRulesByFormat => {
  const next = {} as BetRulesByFormat;
  for (const format of Object.keys(rules) as ResolvedTeamFormat[]) {
    next[format] = cloneBetFormatRules(rules[format]);
  }
  return next;
};
