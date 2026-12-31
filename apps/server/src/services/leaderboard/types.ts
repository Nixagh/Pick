import type { BadgeDefinitionView, BadgeView, PlayerCosmetics } from '@banpick/shared';

export interface ManualRankingData {
  wins: number;
  losses: number;
  draws: number;
  points: number[];
  updatedAt?: Date | string | number;
}

export interface AccountInfo {
  id: string;
  username?: string;
  displayName: string;
  avatarUrl?: string;
  cosmetics?: PlayerCosmetics;
  score?: number;
  manualRanking?: ManualRankingData;
}

export interface AccountLookup {
  byId: Map<string, AccountInfo>;
  byName: Map<string, AccountInfo>;
}

export interface LeaderboardEntry {
  rank: number;
  playerKey: string;
  userId: string;
  displayName: string;
  avatarUrl?: string;
  cosmetics?: PlayerCosmetics;
  avgPoints: number;
  windowMatches: number;
  totalMatches: number;
  wins: number;
  losses: number;
  draws: number;
  skipped: number;
  manualMatches: number;
  provisional: boolean;
  lastMatchAt: number;
  badges?: BadgeView[];
}

export interface LeaderboardSort {
  key: 'avg' | 'wins' | 'losses' | 'draws' | 'skipped' | 'matches';
  order: 'asc' | 'desc';
}

export interface LeaderboardViewResult {
  players: LeaderboardEntry[];
  badges: BadgeDefinitionView[];
  total: number;
  /** Số series đã chốt toàn hệ thống — mẫu số của cột Skip. */
  seriesTotal: number;
  /** null = điểm TB đang tính trên toàn bộ trận. */
  window: number | null;
  sort: LeaderboardSort;
}

export interface RecentMatchRecord {
  matchKey: string;
  roomCode?: string;
  rounds: number;
  points: number;
  result: 'WIN' | 'LOSS' | 'DRAW' | null;
  lockedAt: number;
  manual?: boolean;
  /** Vai trò trong trận, chỉ có ở dữ liệu mới — dùng cho bộ lọc huy hiệu. */
  isCaptain?: boolean;
  isHost?: boolean;
  teamCount?: number;
}

export interface SeriesRecord {
  roomId: string;
  roomCode?: string;
  playerId?: string;
  userId?: string;
  displayName: string;
  avatarUrl?: string;
  points: number;
  result: 'WIN' | 'LOSS' | 'DRAW' | null;
  rounds: number;
  lockedAt: number;
  isCaptain?: boolean;
  isHost?: boolean;
  teamCount?: number;
}

export interface PlayerHistory {
  account: AccountInfo;
  matches: RecentMatchRecord[];
}

export interface PlayerWindowStats {
  avgPoints: number;
  windowMatches: number;
  totalMatches: number;
  wins: number;
  losses: number;
  draws: number;
  /** Số series hệ thống đã chốt mà người này không tham gia; 0 khi chưa có mẫu số. */
  skipped: number;
  manualMatches: number;
  provisional: boolean;
  lastMatchAt: number;
}

export interface ManualCounts {
  wins: number;
  losses: number;
  draws: number;
  points: number[];
}

/** Khóa danh tính của một bản ghi trận: đủ để tra lại tài khoản. */
export interface IdentityFields {
  playerId?: string;
  userId?: string;
  displayName?: string;
}

export type SeriesResult = 'WIN' | 'LOSS' | 'DRAW' | null;

export interface CheatSheetRound {
  roundNumber: number;
  /** accountId -> placement (1 = tốt nhất) */
  placements: Record<string, number>;
}

export interface CheatSheetMatch {
  matchKey: string;
  roomCode: string;
  finishedAt: number;
  rounds: CheatSheetRound[];
}

export type CheatSheetPlayer = Omit<LeaderboardEntry, 'rank'>;

export interface CheatSheetOptions {
  /** null = toàn bộ trận; bỏ trống thì giữ mặc định 5. */
  windowSize?: number | null;
  limit?: number;
  from?: number;
  to?: number;
}

export interface CheatSheetResult {
  window: number | null;
  players: CheatSheetPlayer[];
  matches: CheatSheetMatch[];
}
