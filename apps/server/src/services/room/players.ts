import { Player, RoomState } from '@banpick/shared';

const MAX_AVATAR_DATA_URL_LENGTH = 200_000;
// maxPlayers là "Top N vào draft", không phải sức chứa lobby; đây là chặn cứng để tránh phòng phình vô hạn
export const MAX_ROOM_PLAYERS = 20;
const MAX_BULK_LINES = 20;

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

export interface BulkPlayerLine {
  displayName: string;
  score: number;
}

/** Mỗi dòng "Tên ... điểm"; điểm là token số cuối dòng, thiếu thì mặc định 15. */
export const parseBulkPlayerLines = (input: string, remainingSlots: number): BulkPlayerLine[] => {
  const lines = input
    .split('\n')
    .map((line, index) => ({ text: line.trim(), lineNumber: index + 1 }))
    .filter((line) => line.text !== '');
  if (lines.length === 0) {
    throw new Error('Không có dữ liệu để nhập');
  }
  if (lines.length > MAX_BULK_LINES) {
    throw new Error('Chỉ được nhập tối đa 20 người chơi một lần');
  }
  if (remainingSlots <= 0) {
    throw new Error(`Phòng đã đủ ${MAX_ROOM_PLAYERS} người chơi`);
  }
  if (lines.length > remainingSlots) {
    throw new Error(`Chỉ còn ${remainingSlots} chỗ trống trong phòng`);
  }

  return lines.map(({ text, lineNumber }) => {
    const scoreMatch = text.match(/^(.*\S)\s+(\d+(?:\.\d+)?)$/);
    const displayName = (scoreMatch ? scoreMatch[1] : text).trim();
    const score = scoreMatch ? Number(scoreMatch[2]) : 15;

    if (!displayName) {
      throw new Error(`Dòng ${lineNumber}: tên người chơi không được để trống`);
    }
    if (displayName.length > 50) {
      throw new Error(`Dòng ${lineNumber}: tên người chơi tối đa 50 ký tự`);
    }

    return { displayName, score };
  });
};

/** Hồ sơ sửa ở lobby phải hiện giống nhau ở mọi bản sao cầu thủ trong phòng. */
export const syncPlayerSnapshot = (room: RoomState, target: Player): void => {
  const apply = (player: Player) => {
    if (player.id !== target.id) return;
    player.displayName = target.displayName;
    player.score = target.score;
    player.avatarUrl = target.avatarUrl;
    player.gameId = target.gameId;
  };

  room.captains = room.captains.map((captain) =>
    captain.playerId === target.id
      ? { ...captain, displayName: target.displayName, score: target.score, avatarUrl: target.avatarUrl }
      : captain
  );
  Object.values(room.teams).forEach((team) => team.players.forEach(apply));
  room.matchSummary?.teams.forEach((team) => team.players.forEach(apply));
};

/**
 * Rời phòng và mất kết nối dùng chung một luật: chỉ gỡ khi phòng còn WAITING,
 * không gỡ cầu thủ thêm thủ công, host rời thì chuyển cho người thật kế tiếp.
 * Người thêm thủ công không có socket/token nên không bao giờ được làm host.
 * Trả về false khi không có ai bị gỡ; phòng rỗng thì allPlayers.length = 0.
 */
export const detachPlayer = (room: RoomState, playerId: string): boolean => {
  if (room.status !== 'WAITING') return false;

  const playerIndex = room.allPlayers.findIndex((p) => p.id === playerId);
  if (playerIndex === -1) return false;
  if (room.allPlayers[playerIndex].isManual) return false;

  room.allPlayers.splice(playerIndex, 1);

  if (room.hostId === playerId) {
    const nextHost = room.allPlayers.find((p) => !p.isManual);
    if (nextHost) {
      room.hostId = nextHost.id;
      room.hostDisplayName = nextHost.displayName;
    }
  }

  return true;
};
