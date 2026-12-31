import { splitPlayersByScoreTier, type PlayerTier } from '@banpick/shared';
import { spinConfigService } from '../spinConfigService';
import { buildAccountLookup } from './accounts';
import { buildLeaderboardView } from './leaderboard';
import { getLeaderboardSource } from './sourceCache';

let cache: { sourceVersion: number; window: number | null; map: Record<string, PlayerTier> } | null =
  null;
let inflight: { window: number | null; promise: Promise<Record<string, PlayerTier>> } | null = null;

/** Cửa sổ admin đặt cho điểm TB/tier: 'ALL' tương ứng `null` ở tầng tính toán. */
const currentTierWindow = (): number | null => {
  const value = spinConfigService.get().tierWindowSize;
  return value === 'ALL' ? null : value;
};

/** Tier toàn cục tính trên toàn bộ tài khoản, cùng cách với cột Tier ở bảng xếp hạng. */
const buildGlobalTierMap = async (
  window: number | null
): Promise<Record<string, PlayerTier>> => {
  const source = await getLeaderboardSource();
  if (cache && cache.sourceVersion === source.version && cache.window === window) return cache.map;

  const accounts = buildAccountLookup(source.users);
  const { players } = buildLeaderboardView(source.rooms, accounts, {
    windowSize: window,
    limit: 1_000_000,
  });
  const { tier2 } = splitPlayersByScoreTier(
    players.map((player) => ({
      id: player.userId,
      score: player.avgPoints,
      displayName: player.displayName,
    }))
  );
  const tier2Ids = new Set(tier2.map((player) => player.id));
  const map: Record<string, PlayerTier> = {};
  for (const player of players) {
    map[player.userId] = tier2Ids.has(player.userId) ? 'TIER_2' : 'TIER_1';
  }

  cache = { sourceVersion: source.version, window, map };
  return map;
};

export const refreshGlobalTierMap = (): Promise<Record<string, PlayerTier>> => {
  const window = currentTierWindow();
  if (!inflight || inflight.window !== window) {
    const promise = buildGlobalTierMap(window).finally(() => {
      if (inflight && inflight.promise === promise) inflight = null;
    });
    inflight = { window, promise };
  }
  return inflight.promise;
};

export const getCachedGlobalTierMap = (): Record<string, PlayerTier> => cache?.map || {};

/** Chỉ dùng trong test để bơm snapshot tier toàn cục. */
export const setGlobalTierMapForTests = (map: Record<string, PlayerTier>): void => {
  cache = { sourceVersion: -1, window: null, map };
};
