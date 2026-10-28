export type AchievementBadgeId =
  | 'MOST_WINS'
  | 'MOST_LOSSES'
  | 'MOST_DRAWS'
  | 'LOWEST_AVG'
  | 'MOST_MATCHES';

export type AchievementBasis = 'TOTAL' | 'WINDOW';

export interface AchievementBadgeSummary {
  id: AchievementBadgeId;
  title: string;
  description: string;
  value: number;
  basis: AchievementBasis;
  holders: Array<{ userId: string; displayName: string }>;
  manualAffected: boolean;
}

export const ACHIEVEMENT_BADGES: Record<
  AchievementBadgeId,
  { title: string; description: string; basis: AchievementBasis }
> = {
  MOST_WINS: {
    title: 'Thắng nhiều nhất',
    description: 'Số trận thắng nhiều nhất trong toàn bộ lịch sử',
    basis: 'TOTAL',
  },
  MOST_LOSSES: {
    title: 'Thua nhiều nhất',
    description: 'Số trận thua nhiều nhất trong toàn bộ lịch sử',
    basis: 'TOTAL',
  },
  MOST_DRAWS: {
    title: 'Vua cầu hòa',
    description: 'Số trận hòa nhiều nhất trong toàn bộ lịch sử',
    basis: 'TOTAL',
  },
  LOWEST_AVG: {
    title: 'Điểm thấp nhất',
    description: 'Điểm trung bình thấp nhất trong cửa sổ trận hiện tại (điểm thấp là tốt)',
    basis: 'WINDOW',
  },
  MOST_MATCHES: {
    title: 'Chiến binh bền bỉ',
    description: 'Số trận tham gia nhiều nhất',
    basis: 'TOTAL',
  },
};
