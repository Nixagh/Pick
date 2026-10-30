import { splitPlayersByScoreTier, type PlayerTier } from '@banpick/shared';
import { buildAccountLookup } from './accounts';
import { buildLeaderboardView } from './leaderboard';
import { getLeaderboardSource } from './sourceCache';

let cache: { sourceVersion: number; map: Record<string, PlayerTier> } | null = null;
let inflight: Promise<Record<string, PlayerTier>> | null = null;

/** Tier toàn cục tính trên toàn bộ tài khoản, cùng cách với cột Tier ở bảng xếp hạng. */
const buildGlobalTierMap = async (): Promise<Record<string, PlayerTier>> => {
  const source = await getLeaderboardSource();
  if (cache && cache.sourceVersion === source.version) return cache.map;

  const accounts = buildAccountLookup(source.users);
  const { players } = buildLeaderboardView(source.rooms, accounts, {
    windowSize: 5,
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

  cache = { sourceVersion: source.version, map };
  return map;
};

export const refreshGlobalTierMap = (): Promise<Record<string, PlayerTier>> => {
  if (!inflight) {
    inflight = buildGlobalTierMap().finally(() => {
      inflight = null;
    });
  }
  return inflight;
};

export const getCachedGlobalTierMap = (): Record<string, PlayerTier> => cache?.map || {};

/** Chỉ dùng trong test để bơm snapshot tier toàn cục. */
export const setGlobalTierMapForTests = (map: Record<string, PlayerTier>): void => {
  cache = { sourceVersion: -1, map };
};
