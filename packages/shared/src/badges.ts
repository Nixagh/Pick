import type { MiniGameContext, MiniGameId } from './types';

export const BADGE_GLYPH_KEYS = [
  'trophy',
  'crown',
  'shield',
  'flame',
  'star',
  'sword',
  'target',
  'medal',
  'bolt',
  'heart',
  'skull',
  'handshake',
  'gem',
  'rocket',
] as const;

export type BadgeGlyphKey = (typeof BADGE_GLYPH_KEYS)[number];

export type BadgeIconType = 'GLYPH' | 'EMOJI' | 'IMAGE';
export type BadgeRarity = 'COMMON' | 'RARE' | 'EPIC' | 'LEGENDARY' | 'MYTHIC' | 'UNIQUE';
export type BadgeAwardMode = 'AUTO' | 'MANUAL' | 'BOTH';
export type BadgeTracking = 'PERMANENT' | 'LIVE';
export type BadgeTiePolicy = 'ALL_TIED' | 'CUT_AT_N';
export type BadgeTieBreak = 'DISPLAY_NAME' | 'USER_ID';
export type BadgeAwardSource = 'AUTO' | 'MANUAL';

export type BadgeMetric =
  | 'wins'
  | 'losses'
  | 'draws'
  | 'matches'
  | 'avgPoints'
  | 'top1Count'
  | 'bestWinStreak'
  | 'mmr'
  | 'top3Count'
  | 'podiumRate'
  | 'avgPlacement'
  | 'bestPlacement'
  | 'worstPlacement'
  | 'cosmeticOwnedCount'
  | 'cosmeticCategoryCount'
  | 'cosmeticLegendaryPlusCount'
  | 'cosmeticMythicPlusCount'
  | 'gachaPulls'
  | 'equippedCosmeticSlots'
  | 'betCount'
  | 'betWins'
  | 'betWinRate'
  | 'minigamePlays'
  | 'minigameWins'
  | 'clanPickCount'
  | 'clanVariety'
  | 'winRate'
  | 'top1Rate'
  | 'totalPoints'
  | 'bestPoints'
  | 'worstPoints'
  | 'pointsSpread'
  | 'currentWinStreak'
  | 'bestLossStreak'
  | 'bestDrawStreak'
  | 'roundsPlayed'
  | 'betDraws'
  | 'minigameWinRate'
  | 'reactionBestMs'
  | 'mathBestScore'
  | 'typingBestMs'
  | 'tugBestScore'
  | 'stopBarBestError'
  | 'captainCount'
  | 'hostCount'
  | 'clanRepeatMax'
  | 'tokenBalance'
  | 'tokenEarned'
  | 'gachaLegendaryCount'
  | 'gachaMythicCount';

export type BadgeWindow = { kind: 'ALL_TIME' } | { kind: 'LAST_N'; size: number };

export type BadgeMetricRole = 'CAPTAIN' | 'MEMBER' | 'HOST';
export type BadgeBetOutcome = 'WIN' | 'LOSS' | 'DRAW';

/**
 * Bộ lọc chiều: cùng một metric nhưng chỉ tính trên nhóm trận/hoạt động khớp điều kiện.
 * Trận cũ thiếu thông tin (vai trò, số đội) sẽ bị loại khi bật bộ lọc tương ứng.
 */
export interface BadgeMetricFilters {
  role?: BadgeMetricRole;
  minigame?: MiniGameId;
  minigameContext?: MiniGameContext;
  clanId?: string;
  teamCount?: number;
  betOutcome?: BadgeBetOutcome;
}

export interface TopMetricRule {
  type: 'TOP_METRIC';
  metric: BadgeMetric;
  order: 'ASC' | 'DESC';
  window: BadgeWindow;
  minSample?: number;
  excludeProvisional?: boolean;
  includeManualMatches?: boolean;
  filters?: BadgeMetricFilters;
}

export interface ThresholdRule {
  type: 'THRESHOLD';
  metric: BadgeMetric;
  comparator: 'GTE' | 'LTE' | 'EQ';
  value: number;
  window?: BadgeWindow;
  minSample?: number;
  excludeProvisional?: boolean;
  includeManualMatches?: boolean;
  filters?: BadgeMetricFilters;
}

export interface StreakRule {
  type: 'STREAK';
  result: 'WIN' | 'LOSS' | 'DRAW';
  count: number;
  window?: BadgeWindow;
  includeManualMatches?: boolean;
}

export interface Top1CountRule {
  type: 'TOP1_COUNT';
  count: number;
  window?: BadgeWindow;
  includeManualMatches?: boolean;
}

export type BadgeRule = TopMetricRule | ThresholdRule | StreakRule | Top1CountRule;

/** Mốc hiển thị bằng chữ trong chip; rule "cao nhất/thấp nhất" không có mốc. */
export const milestoneFromRule = (rule: BadgeRule | null | undefined): number | undefined => {
  if (!rule) return undefined;
  if (rule.type === 'THRESHOLD') return rule.value;
  if (rule.type === 'STREAK' || rule.type === 'TOP1_COUNT') return rule.count;
  return undefined;
};

export const BADGE_SEASON_ALL = 'ALL';

/**
 * Phiên bản ảnh icon dựng sẵn, gắn vào URL /media/badges/*.svg để phá cache
 * sau khi chạy `npm run badges:assets`. Đặt ở shared vì web và server cùng đọc.
 */
export const BADGE_ICON_ASSET_VERSION = 2;

export const BADGE_RARITY_WEIGHT: Record<BadgeRarity, number> = {
  COMMON: 0,
  RARE: 1,
  EPIC: 2,
  LEGENDARY: 3,
  MYTHIC: 4,
  UNIQUE: 5,
};

export interface BadgeDefinitionView {
  id: string;
  code: string;
  name: string;
  description: string;
  iconType: BadgeIconType;
  iconValue: string;
  color: string;
  rarity: BadgeRarity;
  awardMode: BadgeAwardMode;
  tracking: BadgeTracking;
  rule: BadgeRule | null;
  grantLimit: number | null;
  tiePolicy: BadgeTiePolicy;
  tieBreak: BadgeTieBreak;
  active: boolean;
  sortOrder: number;
  seasonId: string;
  holdersCount: number;
  createdAt?: number;
  updatedAt?: number;
}

export interface BadgeView {
  code: string;
  name: string;
  description: string;
  iconType: BadgeIconType;
  iconValue: string;
  color: string;
  rarity: BadgeRarity;
  tracking?: BadgeTracking;
  awardedAt?: number;
  metricValue?: number;
  /** Mốc phải đạt (10/25/50/100 trận, chuỗi 5...), để UI ghi bằng chữ thay vì nhồi vào icon 14px. */
  milestone?: number;
}

export interface BadgeAwardView {
  userId: string;
  displayName?: string;
  source: BadgeAwardSource;
  metricValue?: number;
  note?: string;
  awardedAt: number;
  revokedAt?: number;
}

export const BADGE_RULE_LABELS: Record<BadgeRule['type'], string> = {
  TOP_METRIC: 'Cao nhất / thấp nhất',
  THRESHOLD: 'Đạt ngưỡng',
  STREAK: 'Chuỗi kết quả',
  TOP1_COUNT: 'Số lần đứng nhất',
};

export const BADGE_METRIC_LABELS: Record<BadgeMetric, string> = {
  wins: 'Số trận thắng',
  losses: 'Số trận thua',
  draws: 'Số trận hòa',
  matches: 'Số trận tham gia',
  avgPoints: 'Điểm trung bình',
  top1Count: 'Số lần đứng nhất trận',
  bestWinStreak: 'Chuỗi thắng dài nhất',
  mmr: 'MMR hiện tại',
  top3Count: 'Số lần vào top 3 trận',
  podiumRate: 'Tỉ lệ vào top 3',
  avgPlacement: 'Hạng trung bình',
  bestPlacement: 'Hạng tốt nhất',
  worstPlacement: 'Hạng xấu nhất',
  cosmeticOwnedCount: 'Số ngoại trang sở hữu',
  cosmeticCategoryCount: 'Số nhóm ngoại trang sở hữu',
  cosmeticLegendaryPlusCount: 'Số ngoại trang Legendary+',
  cosmeticMythicPlusCount: 'Số ngoại trang Mythic+',
  gachaPulls: 'Tổng lượt quay gacha',
  equippedCosmeticSlots: 'Số slot ngoại trang đang dùng',
  betCount: 'Số kèo đã chốt',
  betWins: 'Số kèo đúng',
  betWinRate: 'Tỉ lệ kèo đúng',
  minigamePlays: 'Số phiên minigame đã chơi',
  minigameWins: 'Số phiên minigame thắng',
  clanPickCount: 'Số tộc/hệ đã chọn với vai trò đội trưởng',
  clanVariety: 'Số tộc/hệ khác nhau đã chọn',
  winRate: 'Tỉ lệ thắng',
  top1Rate: 'Tỉ lệ đứng nhất trận',
  totalPoints: 'Tổng điểm các trận',
  bestPoints: 'Điểm thấp nhất trong một trận',
  worstPoints: 'Điểm cao nhất trong một trận',
  pointsSpread: 'Độ dao động điểm (cao nhất − thấp nhất)',
  currentWinStreak: 'Chuỗi thắng hiện tại',
  bestLossStreak: 'Chuỗi thua dài nhất',
  bestDrawStreak: 'Chuỗi hòa dài nhất',
  roundsPlayed: 'Tổng số ván đã đấu',
  betDraws: 'Số kèo hòa',
  minigameWinRate: 'Tỉ lệ thắng minigame',
  reactionBestMs: 'Phản xạ nhanh nhất (ms)',
  mathBestScore: 'Toán nhanh: điểm cao nhất',
  typingBestMs: 'Đua gõ nhanh nhất (ms)',
  tugBestScore: 'Kéo co: số lần bấm cao nhất',
  stopBarBestError: 'Giữ thả: sai số thấp nhất',
  captainCount: 'Số lần làm đội trưởng',
  hostCount: 'Số lần làm chủ phòng',
  clanRepeatMax: 'Số lần chọn cùng một tộc/hệ nhiều nhất',
  tokenBalance: 'Token hiện có',
  tokenEarned: 'Tổng token đã nhận',
  gachaLegendaryCount: 'Số lần quay ra Legendary',
  gachaMythicCount: 'Số lần quay ra Mythic',
};

/**
 * Kỷ lục minigame: người chưa chơi có giá trị 0, nên mọi rule dùng nhóm này phải
 * yêu cầu mẫu tối thiểu ≥ 1 để không trao nhầm cho người chưa chơi.
 */
export const BADGE_MINIGAME_BEST_METRICS: BadgeMetric[] = [
  'reactionBestMs',
  'mathBestScore',
  'typingBestMs',
  'tugBestScore',
  'stopBarBestError',
];

export const isBadgeMinigameBestMetric = (metric: BadgeMetric): boolean =>
  BADGE_MINIGAME_BEST_METRICS.includes(metric);

export const BADGE_TRACKING_LABELS: Record<BadgeTracking, string> = {
  PERMANENT: 'Thành tích vĩnh viễn',
  LIVE: 'Đương kim (realtime)',
};

export const BADGE_RARITY_LABELS: Record<BadgeRarity, string> = {
  COMMON: 'Thường',
  RARE: 'Hiếm',
  EPIC: 'Sử thi',
  LEGENDARY: 'Huyền thoại',
  MYTHIC: 'Thần thoại',
  UNIQUE: 'Độc nhất',
};
