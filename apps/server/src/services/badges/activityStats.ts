import type { MiniGameContext, MiniGameId } from '@banpick/shared';
import { betOutcomeOf, settlementFromSeries } from '@banpick/shared';
import { mongoStore } from '../../store/mongoStore';
import { roomLockedAt } from '../leaderboard/placements';
import type { BadgeActivityMetrics, BadgeActivityRecord } from './stats';

export const BADGE_ACTIVITY_TTL_MS = 30 * 60_000;

/**
 * Bản ghi hoạt động của một người trong một trận. Giữ chi tiết (không chỉ tổng)
 * để metric lọc được theo cửa sổ N trận gần nhất, theo trò minigame, tộc/hệ...
 */
const emptyRecord = (
  matchKey: string,
  lockedAt: number,
  teamCount: number,
  isCaptain: boolean,
  isHost: boolean
): BadgeActivityRecord => ({
  matchKey,
  lockedAt,
  bets: 0,
  betWins: 0,
  betDraws: 0,
  minigames: [],
  clanPicks: [],
  isCaptain,
  isHost,
  teamCount,
});

/**
 * Đếm hoạt động theo tài khoản từ lịch sử trận: kèo đã chốt, phiên minigame đã chơi
 * và số tộc/hệ đội trưởng đã chọn. Trận cũ không có userId/minigames nên không được tính.
 */
export const buildBadgeActivity = (rooms: any[]): Map<string, BadgeActivityMetrics> => {
  const byUser = new Map<string, Map<string, BadgeActivityRecord>>();

  for (const room of rooms) {
    const summary = room?.matchSummary || {};
    const matchKey = String(room?._id || room?.code || '');
    if (!matchKey) continue;

    const lockedAt = roomLockedAt(room);
    const teamCount = Array.isArray(room?.teams) ? room.teams.length : 0;
    const userIdByPlayerId = new Map(
      (room.players || []).map((player: any) => [String(player.id), String(player.userId || '')])
    );
    const captainUserIds = new Set(
      (room.captains || [])
        .map((captain: any) => userIdByPlayerId.get(String(captain.playerId)) || '')
        .filter(Boolean)
    );
    const hostUserId = userIdByPlayerId.get(String(room.hostId || '')) || '';

    const recordFor = (userId: unknown): BadgeActivityRecord | null => {
      const key = String(userId || '');
      if (!key) return null;
      let records = byUser.get(key);
      if (!records) {
        records = new Map<string, BadgeActivityRecord>();
        byUser.set(key, records);
      }
      let record = records.get(matchKey);
      if (!record) {
        record = emptyRecord(
          matchKey,
          lockedAt,
          teamCount,
          captainUserIds.has(key),
          hostUserId === key
        );
        records.set(matchKey, record);
      }
      return record;
    };

    if (room.betsLocked && Array.isArray(room.bets) && room.bets.length > 0) {
      const settlement = settlementFromSeries({
        ranking: summary.ranking,
        teams: (room.teams || [])
          .filter((team: any) => team?.id)
          .map((team: any) => ({
            id: team.id,
            name: team.name,
            totalScore: team.totalScore,
          })),
        config: room.config,
      });
      if (settlement.state === 'READY') {
        for (const bet of room.bets) {
          const record = recordFor(bet?.userId);
          if (!record) continue;
          record.bets += 1;
          const outcome = betOutcomeOf(settlement, bet.teamId);
          if (outcome === 'DRAW') record.betDraws += 1;
          else if (outcome === 'WIN') record.betWins += 1;
        }
      }
    }

    for (const game of summary.minigames || []) {
      for (const player of game.entries || []) {
        const record = recordFor(player?.userId);
        if (!record) continue;
        record.minigames.push({
          game: game.game as MiniGameId,
          context: game.context as MiniGameContext,
          won: !!game.winnerUserId && String(game.winnerUserId) === String(player.userId),
          score: Number(player.score) || 0,
          elapsedMs: Number(player.elapsedMs) || 0,
        });
      }
    }

    const captainUserIdByTeam = new Map(
      (room.captains || []).map((captain: any) => [
        Number(captain.teamIndex),
        userIdByPlayerId.get(String(captain.playerId)),
      ])
    );
    for (const round of summary.clanResults || []) {
      if (!Array.isArray(round?.teamClanIds)) continue;
      round.teamClanIds.forEach((clanId: string, index: number) => {
        if (!clanId) return;
        const record = recordFor(captainUserIdByTeam.get(index + 1));
        if (!record) return;
        record.clanPicks.push(String(clanId));
      });
    }
  }

  const result = new Map<string, BadgeActivityMetrics>();
  for (const [userId, records] of byUser) {
    const list = [...records.values()].sort(
      (a, b) => b.lockedAt - a.lockedAt || a.matchKey.localeCompare(b.matchKey)
    );
    const clanIds = new Set<string>();
    let betCount = 0;
    let betWins = 0;
    let betDraws = 0;
    let minigamePlays = 0;
    let minigameWins = 0;
    let clanPickCount = 0;

    for (const record of list) {
      betCount += record.bets;
      betWins += record.betWins;
      betDraws += record.betDraws;
      minigamePlays += record.minigames.length;
      minigameWins += record.minigames.filter((game) => game.won).length;
      clanPickCount += record.clanPicks.length;
      for (const clanId of record.clanPicks) clanIds.add(clanId);
    }

    result.set(userId, {
      betCount,
      betWins,
      betDraws,
      minigamePlays,
      minigameWins,
      clanPickCount,
      clanVariety: clanIds.size,
      records: list,
    });
  }

  return result;
};

let cached: { value: Map<string, BadgeActivityMetrics>; expiresAt: number } | null = null;
let inflight: Promise<Map<string, BadgeActivityMetrics>> | null = null;

export const loadBadgeActivity = async (): Promise<Map<string, BadgeActivityMetrics>> => {
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  if (inflight) return inflight;

  inflight = mongoStore
    .getAllFinishedBadgeActivity()
    .then((rooms) => {
      const value = buildBadgeActivity(rooms);
      cached = { value, expiresAt: Date.now() + BADGE_ACTIVITY_TTL_MS };
      return value;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
};

export const invalidateBadgeActivityCache = (): void => {
  cached = null;
  inflight = null;
};
