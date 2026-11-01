import type { ClanRollResult } from './types';

/**
 * Nguồn tộc/hệ duy nhất cho mọi màn hiển thị lịch sử.
 * Đội trưởng pick lưu cả pool quay vào `clanIds`, nên chỉ `teamClanIds`
 * là các clan đã chọn; host pick và trận nhập tay chỉ có `clanIds`.
 */
export function clanIdsForRound(result: ClanRollResult): string[] {
  if (Array.isArray(result.teamClanIds)) {
    return [...new Set(result.teamClanIds.filter(Boolean))];
  }
  const ids =
    result.clanIds && result.clanIds.length > 0
      ? result.clanIds
      : [result.team1ClanId, result.team2ClanId].filter((id): id is string => Boolean(id));
  return [...new Set(ids)];
}
