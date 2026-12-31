import type { BadgeView } from '@banpick/shared';

const serverUrl = import.meta.env.VITE_BACKEND_URL || '';

export interface YearRecapStandingRow {
  rank: number;
  userId: string;
  displayName: string;
  avatarUrl?: string;
  avgPoints: number;
  matches: number;
}

export interface YearRecapSeriesRef {
  roomCode: string;
  lockedAt: number;
  spread: number;
  winnerName?: string;
}

export interface YearRecapLeader {
  userId?: string;
  displayName: string;
  value: number;
}

export interface YearGroupRecap {
  year: number;
  totalSeries: number;
  totalPlayers: number;
  totalRounds: number;
  betSeries: number;
  championLeaders: YearRecapLeader[];
  betKing: YearRecapLeader | null;
  longestStreak: YearRecapLeader | null;
  mostActive: YearRecapLeader | null;
  busiestMonth: { month: number; series: number } | null;
  monthly: { month: number; series: number }[];
  topStandings: YearRecapStandingRow[];
  biggestBlowout: YearRecapSeriesRef | null;
  closestSeries: YearRecapSeriesRef | null;
}

export interface YearPersonalRecap {
  userId: string;
  displayName: string;
  avatarUrl?: string;
  matches: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  avgPoints: number;
  avgPlacement: number;
  bestPlacement: number;
  worstPlacement: number;
  top3Count: number;
  podiumRate: number;
  placementCounts: Record<string, number>;
  longestWinStreak: number;
  rank: number | null;
  participants: number;
  monthly: { month: number; matches: number; avgPlacement: number }[];
  badges: BadgeView[];
}

export interface YearGroupRecapResponse {
  year: number;
  group: YearGroupRecap;
  availableYears: number[];
  currentYear: number;
}

export interface YearUserRecapResponse extends YearGroupRecapResponse {
  user: YearPersonalRecap;
}

const failMessage = async (res: Response, fallback: string): Promise<string> => {
  try {
    const data = await res.json();
    if (data?.error) return String(data.error);
  } catch {
    // ignore
  }
  return fallback;
};

export const fetchYearGroupRecap = async (year: number): Promise<YearGroupRecapResponse> => {
  const res = await fetch(`${serverUrl}/api/recap/${year}`);
  if (!res.ok) throw new Error(await failMessage(res, 'Không tải được recap năm'));
  return (await res.json()) as YearGroupRecapResponse;
};

/** Trả `null` khi năm không có dữ liệu (404) để trang vẫn hiện được lý do rõ ràng. */
export const fetchUserYearRecap = async (
  year: number,
  userId: string,
): Promise<YearUserRecapResponse | null> => {
  const res = await fetch(`${serverUrl}/api/recap/${year}/users/${encodeURIComponent(userId)}`);
  if (res.status === 404) {
    await res.text().catch(() => '');
    return null;
  }
  if (!res.ok) throw new Error(await failMessage(res, 'Không tải được recap cá nhân'));
  return (await res.json()) as YearUserRecapResponse;
};

export const MONTH_LABELS = [
  'T1', 'T2', 'T3', 'T4', 'T5', 'T6',
  'T7', 'T8', 'T9', 'T10', 'T11', 'T12',
];
