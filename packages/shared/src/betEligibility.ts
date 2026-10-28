import { Player, RoomState } from './types';

export type BetEligibilityRoom = Pick<
  RoomState,
  'allPlayers' | 'captains' | 'availablePlayerIds' | 'spinResultPlayerIds' | 'bets'
>;

/** Người thủ công, captain, thành viên đội và người trong bể chọn không thể đặt kèo. */
export const isPlayerEligibleToBet = (
  room: BetEligibilityRoom,
  playerId: string
): boolean => {
  const player = room.allPlayers.find((candidate) => candidate.id === playerId);
  if (!player || player.isManual) return false;
  if (player.teamId) return false;
  if (room.captains.some((captain) => captain.playerId === playerId)) return false;
  if (room.availablePlayerIds.includes(playerId)) return false;
  if (room.spinResultPlayerIds.includes(playerId)) return false;
  return true;
};

export const getEligibleBettors = (room: BetEligibilityRoom): Player[] =>
  room.allPlayers.filter((player) => isPlayerEligibleToBet(room, player.id));

/** Danh sách avatar cần nhắc bet: đủ điều kiện nhưng chưa có BetEntry. */
export const getPlayersAwaitingBet = (room: BetEligibilityRoom): Player[] => {
  const betPlayerIds = new Set((room.bets || []).map((bet) => bet.playerId));
  return getEligibleBettors(room).filter((player) => !betPlayerIds.has(player.id));
};
