import { Player, RoomState } from '@banpick/shared';

const MAX_AVATAR_DATA_URL_LENGTH = 200_000;
// maxPlayers là "Top N vào draft", không phải sức chứa lobby; đây là chặn cứng để tránh phòng phình vô hạn
export const MAX_ROOM_PLAYERS = 20;

export const validateAvatarUrl = (avatarUrl: string): string => {
  if (avatarUrl === '') return avatarUrl;
  if (
    avatarUrl.length > MAX_AVATAR_DATA_URL_LENGTH ||
    !/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(avatarUrl)
  ) {
    throw new Error('Ảnh đại diện không hợp lệ hoặc vượt quá dung lượng cho phép');
  }
  return avatarUrl;
};

export const normalizeScore = (score: number | undefined): number =>
  typeof score === 'number' && !isNaN(score) ? score : 15;

/** Hồ sơ sửa ở lobby phải hiện giống nhau ở mọi bản sao cầu thủ trong phòng. */
export const syncPlayerSnapshot = (room: RoomState, target: Player): void => {
  const apply = (player: Player) => {
    if (player.id !== target.id) return;
    player.displayName = target.displayName;
    player.score = target.score;
    player.avatarUrl = target.avatarUrl;
    player.gameId = target.gameId;
    player.cosmetics = target.cosmetics;
  };

  room.captains = room.captains.map((captain) =>
    captain.playerId === target.id
      ? {
          ...captain,
          displayName: target.displayName,
          score: target.score,
          avatarUrl: target.avatarUrl,
          cosmetics: target.cosmetics,
        }
      : captain
  );
  Object.values(room.teams).forEach((team) => team.players.forEach(apply));
  room.matchSummary?.teams.forEach((team) => team.players.forEach(apply));
};

/**
 * Rời phòng và mất kết nối dùng chung một luật: chỉ gỡ khi phòng còn WAITING,
 * host rời thì chuyển cho người kế tiếp.
 * Trả về false khi không có ai bị gỡ; phòng rỗng thì allPlayers.length = 0.
 */
export const detachPlayer = (room: RoomState, playerId: string): boolean => {
  if (room.status !== 'WAITING') return false;

  const playerIndex = room.allPlayers.findIndex((p) => p.id === playerId);
  if (playerIndex === -1) return false;

  room.allPlayers.splice(playerIndex, 1);

  if (room.hostId === playerId) {
    const nextHost = room.allPlayers[0];
    if (nextHost) {
      room.hostId = nextHost.id;
      room.hostDisplayName = nextHost.displayName;
    }
  }

  return true;
};
