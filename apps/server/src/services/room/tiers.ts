import type { PlayerTier, RoomState } from '@banpick/shared';
import { getCachedGlobalTierMap } from '../leaderboard/globalTiers';

/**
 * Tier cố định theo toàn bộ người dùng trong hệ thống (cùng nguồn với bảng xếp hạng).
 * Chọn/bỏ chọn người tham gia quay, Top N hay roster phòng không làm thay đổi Tier.
 */
export const refreshRoomTiers = (
  room: RoomState,
  globalTierMap: Record<string, PlayerTier> = getCachedGlobalTierMap()
): void => {
  const tierByPlayerId: Record<string, PlayerTier> = {};
  for (const player of room.allPlayers) {
    const tier = player.userId ? globalTierMap[player.userId] : undefined;
    if (tier) tierByPlayerId[player.id] = tier;
  }
  room.tierByPlayerId = tierByPlayerId;
};
