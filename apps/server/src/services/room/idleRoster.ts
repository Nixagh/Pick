import type { PlayerCosmetics } from '@banpick/shared';
import { normalizePlayerName } from '../../utils/playerName';

export const IDLE_ROSTER_LIMIT = 300;

export interface RosterIdentity {
  id: string;
  displayName: string;
  avatarUrl?: string;
  cosmetics?: PlayerCosmetics;
}

export interface RoomMemberIdentity {
  userId?: string;
  displayName?: string;
}

export interface IdleRoster {
  total: number;
  truncated: boolean;
  entries: RosterIdentity[];
}

/**
 * Hiệu giữa mọi tài khoản đã đăng ký và người đang ở trong phòng.
 * So theo `userId` trước; tên chỉ dùng cho bản ghi phòng cũ không có userId
 * (Player.userId là optional nên không thể chỉ dựa vào id).
 */
export const buildIdleRoster = (
  accounts: RosterIdentity[],
  roomMembers: RoomMemberIdentity[],
  limit = IDLE_ROSTER_LIMIT
): IdleRoster => {
  const takenIds = new Set(
    roomMembers.map((member) => String(member.userId || '')).filter(Boolean)
  );
  const takenNames = new Set(
    roomMembers
      .filter((member) => !member.userId)
      .map((member) => normalizePlayerName(member.displayName))
      .filter(Boolean)
  );

  const missing = accounts.filter(
    (account) =>
      !takenIds.has(String(account.id)) &&
      !takenNames.has(normalizePlayerName(account.displayName))
  );

  const capped = Math.max(1, Math.trunc(limit) || IDLE_ROSTER_LIMIT);

  return {
    total: missing.length,
    truncated: missing.length > capped,
    entries: missing.slice(0, capped),
  };
};
