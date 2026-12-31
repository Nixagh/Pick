import { isWithinSeasonRange, type SeasonRange } from '@banpick/shared';
import { collectSeriesRecords } from './seriesRecords';
import type { AccountInfo, AccountLookup } from './types';

/**
 * Lọc phòng theo mùa bằng mốc `lockedAt` của series (cùng nguồn với bảng xếp hạng).
 * Phòng không có series đã chốt hoặc thiếu mốc thời gian (0) không thuộc mùa nào.
 */
export const filterRoomsBySeasonRange = (rooms: any[], range: SeasonRange | null): any[] => {
  if (!range) return rooms;
  const records = collectSeriesRecords(rooms);
  const inSeason = new Set(
    records
      .filter((record) => isWithinSeasonRange(record.lockedAt, range))
      .map((record) => record.roomId),
  );
  return rooms.filter((room) => inSeason.has(String(room?._id || room?.code || 'room')));
};

/**
 * Điểm nhập tay chỉ cộng vào mùa nếu được cập nhật trong mùa (quyết định 8.1):
 * bản ghi cũ hơn mốc bắt đầu mùa bị bỏ khỏi mọi phép tính của mùa đó.
 */
export const scopeAccountsManualBySeason = (
  accounts: AccountLookup,
  range: SeasonRange | null,
): AccountLookup => {
  if (!range) return accounts;
  const strip = (account: AccountInfo): AccountInfo => {
    const manual = account.manualRanking;
    if (!manual) return account;
    const raw = manual.updatedAt;
    const updatedAt = raw instanceof Date ? raw.getTime() : Number(raw) || 0;
    if (updatedAt >= range.start) return account;
    return { ...account, manualRanking: undefined };
  };
  const byId = new Map<string, AccountInfo>();
  for (const [id, account] of accounts.byId) byId.set(id, strip(account));
  // Tên chưa đổi nên byName trỏ lại đúng bản tài khoản đã lọc.
  const byName = new Map<string, AccountInfo>();
  for (const [name, account] of accounts.byName) byName.set(name, byId.get(account.id) || account);
  return { byId, byName };
};
