import type { ClanRollResult } from '@banpick/shared';

/**
 * đội trưởng pick lưu cả pool quay vào `clanIds`, nên chỉ dùng `teamClanIds`
 * làm nguồn các tộc/hệ đã chọn; host pick và trận nhập tay chỉ có `clanIds`.
 */
export const clanIdsForRound = (result: ClanRollResult): string[] => {
  if (Array.isArray(result.teamClanIds)) {
    return [...new Set(result.teamClanIds.filter(Boolean))];
  }
  const ids =
    result.clanIds && result.clanIds.length > 0
      ? result.clanIds
      : [result.team1ClanId, result.team2ClanId].filter((id): id is string => Boolean(id));
  return [...new Set(ids)];
};
