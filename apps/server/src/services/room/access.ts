import type { RoomState } from '@banpick/shared';

/** Quyền host tạm thời không ghi DB nên chỉ tồn tại tối đa bằng khoảng này. */
export const TEMP_HOST_TTL_MS = 60 * 60 * 1000;

/** Temp host đã hết hạn thì coi như không có, kể cả khi chưa được dọn khỏi state. */
export const activeTempHostPlayerId = (room: RoomState, now = Date.now()): string | null => {
  if (!room.tempHostPlayerId) return null;
  const grantedAt = Number(room.tempHostGrantedAt);
  if (!Number.isFinite(grantedAt) || now - grantedAt >= TEMP_HOST_TTL_MS) return null;
  return room.tempHostPlayerId;
};

export const canActAsHost = (room: RoomState, playerId: string, now = Date.now()): boolean =>
  playerId === room.hostId || playerId === activeTempHostPlayerId(room, now);

export const claimTempHost = (room: RoomState, playerId: string, now = Date.now()): RoomState => {
  if (playerId === room.hostId) {
    throw new Error('Bạn đang là Host nên không cần nhận quyền tạm thời');
  }
  const current = activeTempHostPlayerId(room, now);
  if (current) {
    const holder = room.allPlayers.find((player) => player.id === current);
    throw new Error(`Đang có host tạm thời: ${holder?.displayName || current}`);
  }
  if (!room.allPlayers.some((player) => player.id === playerId)) {
    throw new Error('Không tìm thấy người chơi trong phòng');
  }

  room.tempHostPlayerId = playerId;
  room.tempHostGrantedAt = now;
  return room;
};

/** Actor để trống là thu hồi từ nguồn đặc quyền (admin); player khác không được nhả quyền của người khác. */
export const releaseTempHost = (room: RoomState, actorPlayerId?: string): RoomState => {
  if (actorPlayerId && !canActAsHost(room, actorPlayerId) && actorPlayerId !== room.tempHostPlayerId) {
    throw new Error('Chỉ Host thật hoặc host tạm thời mới thu hồi được quyền này');
  }
  room.tempHostPlayerId = undefined;
  room.tempHostGrantedAt = undefined;
  return room;
};
