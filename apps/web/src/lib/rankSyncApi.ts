const serverUrl = import.meta.env.VITE_BACKEND_URL || '';

export interface RankSyncRankingEntry {
  rank: number;
  gameId?: string | null;
  name?: string | null;
  isWinner?: boolean;
  playedRounds?: number;
  rounds?: { win: number; lose: number; draw: number };
  cup?: number;
}

export interface RankSyncMatch {
  pvpId?: string;
  playedAt?: string | null;
  mode?: number;
  totalPlayers?: number;
  totalRounds?: number;
}

export interface RankSyncResult {
  success: boolean;
  gameId: string;
  mode: number;
  match: RankSyncMatch;
  ranking: RankSyncRankingEntry[];
}

export interface RankSyncParticipant {
  id: string;
  displayName: string;
  gameId?: string;
}

export interface ApplyRankingResult {
  order: string[];
  matchedCount: number;
  unmatched: RankSyncParticipant[];
}

export const syncRankFromGame = async (gameId: string, mode = 7): Promise<RankSyncResult> => {
  const res = await fetch(`${serverUrl}/api/rank-sync`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ gameId, mode }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data?.error || 'Không đồng bộ được thứ hạng từ game');
  }
  return res.json();
};

/**
 * Map thứ hạng từ game vào danh sách người chơi của phòng theo Game ID.
 * Người khớp xếp theo rank; người không khớp giữ thứ tự tương đối hiện tại và nằm cuối.
 * `fallbackByName` dành cho trận cũ chưa có snapshot Game ID (Admin nhập Game ID tay).
 */
export const applyRankingByGameId = (
  ranking: RankSyncRankingEntry[],
  participants: RankSyncParticipant[],
  currentOrder: string[],
  options: { fallbackByName?: boolean } = {}
): ApplyRankingResult => {
  const playerIdByGameId = new Map<string, string>();
  participants.forEach((player) => {
    const gameId = player.gameId?.trim().toUpperCase();
    if (gameId && !playerIdByGameId.has(gameId)) playerIdByGameId.set(gameId, player.id);
  });

  const playerIdByName = new Map<string, string>();
  if (options.fallbackByName) {
    participants.forEach((player) => {
      const name = player.displayName.trim().toLowerCase();
      if (name && !playerIdByName.has(name)) playerIdByName.set(name, player.id);
    });
  }

  const matchedPlayerIds = new Set<string>();
  const matchedOrder: string[] = [];
  [...ranking]
    .filter((entry) => entry && Number.isFinite(Number(entry.rank)))
    .sort((a, b) => Number(a.rank) - Number(b.rank))
    .forEach((entry) => {
      const gameId = typeof entry.gameId === 'string' ? entry.gameId.trim().toUpperCase() : '';
      let playerId = gameId ? playerIdByGameId.get(gameId) : undefined;
      if (!playerId && options.fallbackByName && typeof entry.name === 'string') {
        playerId = playerIdByName.get(entry.name.trim().toLowerCase());
      }
      if (!playerId || matchedPlayerIds.has(playerId)) return;
      matchedPlayerIds.add(playerId);
      matchedOrder.push(playerId);
    });

  const currentIndex = new Map(currentOrder.map((playerId, index) => [playerId, index]));
  const unmatched = participants
    .filter((player) => !matchedPlayerIds.has(player.id))
    .sort(
      (a, b) =>
        (currentIndex.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
        (currentIndex.get(b.id) ?? Number.MAX_SAFE_INTEGER)
    );

  return {
    order: [...matchedOrder, ...unmatched.map((player) => player.id)],
    matchedCount: matchedPlayerIds.size,
    unmatched,
  };
};
