import { splitPlayersByScoreTier, type PlayerTier } from '@banpick/shared';

export type { PlayerTier } from '@banpick/shared';

/**
 * Bộ bề rộng cột dùng chung cho hai màn Xếp hạng trung bình / Cheat Sheet
 * để bảng không nhảy cột khi chuyển tab. Mỗi bảng có một cột giãn (auto) nên
 * luôn chiếm hết bề rộng thẻ, kể cả khi Cheat Sheet phải cuộn ngang.
 */
export const RANK_COLUMN_WIDTH = 64;
export const PLAYER_COLUMN_WIDTH = 280;
export const TIER_COLUMN_WIDTH = 76;
/** Chip huy hiệu giờ là icon 18px + mốc bằng chữ, cần ~53px mỗi chip cho 3 chip + "+N". */
export const BADGE_COLUMN_WIDTH = 216;
export const AVERAGE_COLUMN_WIDTH = 120;
export const RECORD_COLUMN_WIDTH = 140;
export const MATCHES_COLUMN_WIDTH = 120;
export const GAME_COLUMN_WIDTH = 64;
export const SUM_COLUMN_WIDTH = 64;

interface TierRow {
  key: string;
  displayName: string;
  score: number;
}

/** Tier 1 luôn có số lượng chẵn; các trường hợp bằng điểm được giữ chung tier khi có thể. */
export const computeTiers = (rows: TierRow[]): Map<string, PlayerTier> => {
  const { tier2 } = splitPlayersByScoreTier(rows);
  const tier2Keys = new Set(tier2.map((row) => row.key));
  return new Map(rows.map((row) => [row.key, tier2Keys.has(row.key) ? 'TIER_2' : 'TIER_1']));
};

export type ScoreTone = 'ELITE' | 'STRONG' | 'NORMAL';

/** Điểm thấp là tốt: ≤5 là nhóm hủy diệt, ≤8 là nhóm khỏe (cùng thang cho tổng 3 game và điểm TB). */
export const scoreTone = (points: number): ScoreTone => {
  if (points <= 5) return 'ELITE';
  if (points <= 8) return 'STRONG';
  return 'NORMAL';
};
