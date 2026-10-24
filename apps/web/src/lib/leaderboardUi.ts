export type PlayerTier = 'TIER_1' | 'TIER_2';

/**
 * Độ rộng chung cho cột "Người chơi" và "Điểm TB" của hai màn Xếp hạng / Cheat Sheet,
 * để bảng không nhảy cột khi chuyển tab.
 */
export const PLAYER_COLUMN_WIDTH = 260;
export const AVERAGE_COLUMN_WIDTH = 120;

interface TierRow {
  key: string;
  displayName: string;
  score: number;
}

/** Cùng quy tắc với badge trong lobby: nửa điểm cao hơn của danh sách đang hiển thị là Tier 2. */
export const computeTiers = (rows: TierRow[]): Map<string, PlayerTier> => {
  const sorted = [...rows].sort(
    (a, b) => b.score - a.score || a.displayName.localeCompare(b.displayName, 'vi')
  );
  const tier2Count = Math.ceil(sorted.length / 2);
  return new Map(sorted.map((row, index) => [row.key, index < tier2Count ? 'TIER_2' : 'TIER_1']));
};

export type ScoreTone = 'ELITE' | 'STRONG' | 'NORMAL';

/** Điểm thấp là tốt: ≤5 là nhóm hủy diệt, ≤8 là nhóm khỏe (cùng thang cho tổng 3 game và điểm TB). */
export const scoreTone = (points: number): ScoreTone => {
  if (points <= 5) return 'ELITE';
  if (points <= 8) return 'STRONG';
  return 'NORMAL';
};
