import { calculateBetSettlement } from '@banpick/shared';
import { mongoStore } from '../../store/mongoStore';
import type { BadgeActivityMetrics } from './stats';

export const BADGE_ACTIVITY_TTL_MS = 30 * 60_000;

type MutableActivity = BadgeActivityMetrics & { clanIds: Set<string> };

const emptyActivity = (): MutableActivity => ({
  betCount: 0,
  betWins: 0,
  betDraws: 0,
  minigamePlays: 0,
  minigameWins: 0,
  clanPickCount: 0,
  clanVariety: 0,
  clanIds: new Set<string>(),
});

/**
 * Đếm hoạt động theo tài khoản từ lịch sử trận: kèo đã chốt, phiên minigame đã chơi
 * và số tộc/hệ đội trưởng đã chọn. Trận cũ không có userId/minigames nên không được tính.
 */
export const buildBadgeActivity = (rooms: any[]): Map<string, BadgeActivityMetrics> => {
  const acc = new Map<string, MutableActivity>();

  const touch = (userId: unknown): MutableActivity | null => {
    const key = String(userId || '');
    if (!key) return null;
    let entry = acc.get(key);
    if (!entry) {
      entry = emptyActivity();
      acc.set(key, entry);
    }
    return entry;
  };

  for (const room of rooms) {
    const summary = room?.matchSummary || {};

    if (room.betsLocked && Array.isArray(room.bets) && room.bets.length > 0) {
      const settlement = calculateBetSettlement({
        finalizedAt: summary.ranking?.finalizedAt,
        teamResults: summary.ranking?.teamResults,
        teams: (room.teams || [])
          .filter((team: any) => team?.id)
          .map((team: any) => ({
            id: team.id,
            name: team.name,
            totalScore: team.totalScore,
          })),
      });
      if (settlement.state === 'READY') {
        for (const bet of room.bets) {
          const entry = touch(bet?.userId);
          if (!entry) continue;
          entry.betCount += 1;
          if (settlement.isDraw) entry.betDraws += 1;
          else if (bet.teamId === settlement.winningTeamId) entry.betWins += 1;
        }
      }
    }

    for (const record of summary.minigames || []) {
      for (const player of record.entries || []) {
        const entry = touch(player?.userId);
        if (!entry) continue;
        entry.minigamePlays += 1;
        if (record.winnerUserId && player.userId === record.winnerUserId) {
          entry.minigameWins += 1;
        }
      }
    }

    const userIdByPlayerId = new Map(
      (room.players || []).map((player: any) => [String(player.id), player.userId])
    );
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
        const entry = touch(captainUserIdByTeam.get(index + 1));
        if (!entry) return;
        entry.clanPickCount += 1;
        entry.clanIds.add(String(clanId));
      });
    }
  }

  const result = new Map<string, BadgeActivityMetrics>();
  for (const [userId, entry] of acc) {
    result.set(userId, {
      betCount: entry.betCount,
      betWins: entry.betWins,
      betDraws: entry.betDraws,
      minigamePlays: entry.minigamePlays,
      minigameWins: entry.minigameWins,
      clanPickCount: entry.clanPickCount,
      clanVariety: entry.clanIds.size,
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
