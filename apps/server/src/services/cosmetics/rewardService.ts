import { betOutcomeOf, settlementFromSeries } from '@banpick/shared';
import type { RoomState } from '@banpick/shared';
import { cosmeticRepository } from '../../repositories/CosmeticRepository';
import { cosmeticConfigService } from './configService';
import { emitDataChanged } from '../dataEvents';

type RewardKind = 'REWARD_PARTICIPATION' | 'REWARD_WIN' | 'REWARD_BET_WIN';

const isRewardEligibleRoom = (room: RoomState): boolean =>
  Boolean(room?.code) &&
  !String(room.code).toUpperCase().startsWith('OFF') &&
  Boolean(room.matchSummary);

const grant = async (
  userId: string | undefined,
  kind: RewardKind,
  roomCode: string,
  amount: number,
): Promise<boolean> => {
  if (!userId || amount <= 0) return false;
  const created = await cosmeticRepository.recordTransaction({
    userId,
    kind,
    amount,
    roomCode,
    dedupeKey: `${kind}:${roomCode}:${userId}`,
  });
  if (!created) return false;
  const tokens = await cosmeticRepository.addTokens(userId, amount);
  return tokens !== null;
};

const participantUserIds = (room: RoomState): string[] => {
  const ids = new Set<string>();
  for (const team of room.matchSummary?.teams || []) {
    for (const player of team.players || []) {
      if (player.userId) ids.add(String(player.userId));
    }
  }
  return [...ids];
};

export const cosmeticRewardService = {
  /** Cấp token tham gia ngay khi trận online vừa kết thúc. */
  async grantParticipation(room: RoomState): Promise<number> {
    if (!isRewardEligibleRoom(room) || room.status !== 'FINISHED') return 0;
    const config = await cosmeticConfigService.getConfig();
    let granted = 0;
    for (const userId of participantUserIds(room)) {
      if (await grant(userId, 'REWARD_PARTICIPATION', room.code, config.rewards.participation)) {
        granted += 1;
      }
    }
    if (granted > 0) emitDataChanged(['account', 'cosmetics']);
    return granted;
  },

  /**
   * Cấp token thắng series và bet đúng đội thắng khi ranking đã chốt đủ 3 đợt.
   * Chỉ tính bet đặt trước thời điểm chốt ranking để tránh bet sau khi biết kết quả.
   */
  async grantFinalizedRewards(room: RoomState): Promise<{ winners: number; bettors: number }> {
    if (!isRewardEligibleRoom(room)) return { winners: 0, bettors: 0 };
    const ranking = room.matchSummary?.ranking;
    if (!ranking?.finalizedAt || !ranking.teamResults?.length) {
      return { winners: 0, bettors: 0 };
    }
    const config = await cosmeticConfigService.getConfig();
    let winners = 0;
    let bettors = 0;

    if (ranking.winningTeamId) {
      const winnerIds = new Set(
        (room.matchSummary?.teams || [])
          .filter((team) => team.id === ranking.winningTeamId)
          .flatMap((team) => team.players || [])
          .map((player) => player.userId)
          .filter(Boolean) as string[],
      );
      for (const userId of winnerIds) {
        if (
          await grant(
            String(userId),
            'REWARD_WIN',
            room.code,
            config.rewards.win,
          )
        ) {
          winners += 1;
        }
      }
    }

    const settlement = settlementFromSeries({
      ranking,
      teams: (room.matchSummary?.teams || []).map((team) => ({
        id: team.id,
        name: team.name,
        totalScore: team.totalScore,
      })),
      config: room.config,
    });
    if (settlement.state === 'READY') {
      for (const bet of room.bets || []) {
        if (betOutcomeOf(settlement, bet.teamId) !== 'WIN') continue;
        // Bet đổi sau khi biết kết quả sẽ có timestamp mới và bị loại.
        if (bet.timestamp > ranking.finalizedAt) continue;
        const player = room.allPlayers.find((entry) => entry.id === bet.playerId);
        if (!player?.userId) continue;
        if (
          await grant(
            String(player.userId),
            'REWARD_BET_WIN',
            room.code,
            config.rewards.betWin,
          )
        ) {
          bettors += 1;
        }
      }
    }

    if (winners + bettors > 0) emitDataChanged(['account', 'cosmetics']);
    return { winners, bettors };
  },

  /**
   * Đối chiếu token thắng kèo sau khi admin tuyên bố lại đội thắng: cấp người mới vào,
   * thu người bị loại theo đúng số đã cộng. Chạy lại nhiều lần với cùng một bộ đội thắng
   * thì không cấp cũng không thu thêm.
   */
  async reconcileBetWinRewards(
    room: RoomState,
    actor = 'ADMIN'
  ): Promise<{ granted: number; revoked: number }> {
    const empty = { granted: 0, revoked: 0 };
    if (!isRewardEligibleRoom(room)) return empty;
    const ranking = room.matchSummary?.ranking;
    if (!ranking?.finalizedAt) return empty;

    const settlement = settlementFromSeries({
      ranking,
      teams: (room.matchSummary?.teams || []).map((team) => ({
        id: team.id,
        name: team.name,
        totalScore: team.totalScore,
      })),
      config: room.config,
    });
    if (settlement.state !== 'READY') return empty;

    const config = await cosmeticConfigService.getConfig();
    const expected = new Map<string, number>();
    for (const bet of room.bets || []) {
      if (betOutcomeOf(settlement, bet.teamId) !== 'WIN') continue;
      // Kèo đặt sau khi trận chốt vẫn không được thưởng, kể khi admin sửa kèo.
      if (bet.timestamp > ranking.finalizedAt) continue;
      const player = room.allPlayers.find((entry) => entry.id === bet.playerId);
      if (player?.userId) expected.set(String(player.userId), config.rewards.betWin);
    }

    const activeGrants = await cosmeticRepository.listBetWinGrants(room.code);
    const grantedIds = new Set(activeGrants.map((row) => row.userId));
    let granted = 0;
    for (const [userId, amount] of expected) {
      if (grantedIds.has(userId)) continue;
      if (await grant(userId, 'REWARD_BET_WIN', room.code, amount)) granted += 1;
    }

    let revoked = 0;
    for (const record of activeGrants) {
      if (expected.has(record.userId)) continue;
      const note = `Thu thắng kèo vì admin sửa kèo · ${room.code.toUpperCase()} · bởi ${actor}`;
      if (await cosmeticRepository.revokeTokenGrant(record, room.code, note)) revoked += 1;
    }

    if (granted + revoked > 0) emitDataChanged(['account', 'cosmetics']);
    return { granted, revoked };
  },
};
