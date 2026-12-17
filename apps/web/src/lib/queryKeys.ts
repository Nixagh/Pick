import { clearQueryCache, invalidateQueryCache } from '@banpick/shared';

export const CACHE_TTL = {
  leaderboard: 5 * 60_000,
  cheatSheet: 5 * 60_000,
  accountStats: 60_000,
  rivals: 60_000,
  profileForm: 60_000,
  history: 30_000,
  historyDetail: 60_000,
  adminList: 20_000,
  idleRoster: 60_000,
  // Danh tính toàn hệ thống đổi rất chậm; bảng chia tiền chỉ cần nó để loại người đang có mặt.
  userRoster: 5 * 60_000,
  // Tệp tĩnh của tab Cập nhật hiếm đổi nên giữ lâu; người dùng reload là lại lấy bản mới.
  changelog: 10 * 60_000,
} as const;

export const queryKeys = {
  leaderboard: (window: number, limit: number, sort: string, order: string): string =>
    `leaderboard:${window}:${limit}:${sort}:${order}`,
  cheatSheet: (window: number, limit: number, from: string, to: string): string =>
    `cheatsheet:${window}:${limit}:${from}:${to}`,
  history: (page: number): string => `history:${page}`,
  historyDetail: (roomCode: string): string => `historyDetail:${roomCode.toUpperCase()}`,
  idleRoster: (roomCode: string): string => `idleRoster:${roomCode.toUpperCase()}`,
  accountStats: (userId: string, window: number): string =>
    `accountStats:${userId}:${window}`,
  rivals: (userId: string, page: number, only: string, search: string): string =>
    `rivals:${userId}:${page}:${only}:${search.trim().toLowerCase()}`,
  profileForm: (userId: string, page: number, filters: string): string =>
    `profileForm:${userId}:${page}:${filters}`,
  adminUsers: (page: number, search: string): string =>
    `adminUsers:${page}:${search.trim().toLowerCase()}`,
  adminHistory: (page: number): string => `adminHistory:${page}`,
  adminBadges: (page: number): string => `adminBadges:${page}`,
  changelogIndex: (): string => 'changelog:index',
  changelogFile: (file: string): string => `changelog:file:${file}`,
};

export const invalidateLeaderboardQueries = (): void => {
  invalidateQueryCache('leaderboard');
  invalidateQueryCache('cheatsheet');
  invalidateQueryCache('accountStats');
  // Đối đầu và phong độ đọc cùng snapshot series, phải xóa theo cùng nhịp.
  invalidateQueryCache('rivals');
  invalidateQueryCache('profileForm');
};

export const invalidateHistoryQueries = (): void => {
  invalidateQueryCache('history');
};

export const invalidateProfileQueries = (): void => {
  invalidateQueryCache('leaderboard');
  invalidateQueryCache('cheatsheet');
  invalidateQueryCache('history');
};

export const invalidateAdminUsersQueries = (): void => {
  invalidateQueryCache('adminUsers');
  invalidateLeaderboardQueries();
};

export const invalidateAdminHistoryQueries = (): void => {
  invalidateQueryCache('adminHistory');
  invalidateHistoryQueries();
  invalidateLeaderboardQueries();
};

export const invalidateBadgeQueries = (): void => {
  invalidateQueryCache('adminBadges');
  invalidateLeaderboardQueries();
};

export const clearAllQueryCache = (): void => {
  clearQueryCache();
};
