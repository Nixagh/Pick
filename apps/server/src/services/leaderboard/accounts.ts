import { normalizePlayerName } from '../../utils/playerName';
import { AccountInfo, AccountLookup, IdentityFields } from './types';

/**
 * Tra tài khoản theo ID: `userId` là khóa danh tính đã ghi khi khóa đợt xếp hạng,
 * chính xác và không đổi theo tên; `displayName` chỉ là đường lùi cho dữ liệu cũ.
 */
export const resolveAccount = (
  identity: IdentityFields,
  accounts: AccountLookup
): AccountInfo | undefined => {
  if (identity.userId) {
    const byUser = accounts.byId.get(String(identity.userId));
    if (byUser) return byUser;
  }
  if (identity.playerId) {
    const direct = accounts.byId.get(String(identity.playerId));
    if (direct) return direct;
  }
  return accounts.byName.get(normalizePlayerName(identity.displayName || ''));
};

export const buildAccountLookup = (users: any[]): AccountLookup => {
  const byId = new Map<string, AccountInfo>();
  for (const user of users) {
    if (!user?.id || !user.username) continue;
    const userId = String(user.id);
    byId.set(userId, {
      id: userId,
      username: user.username,
      displayName: user.displayName || user.username,
      avatarUrl: user.avatarUrl,
      cosmetics: user.cosmetics,
      score: Number(user.score) || 0,
      manualRanking: user.manualRanking,
    });
  }

  const byName = new Map<string, AccountInfo>();
  const ambiguous = new Set<string>();
  const addName = (raw: unknown, account: AccountInfo) => {
    const key = normalizePlayerName(String(raw || ''));
    if (!key || ambiguous.has(key)) return;
    const existing = byName.get(key);
    if (existing && existing.id !== account.id) {
      byName.delete(key);
      ambiguous.add(key);
      return;
    }
    byName.set(key, account);
  };

  for (const account of byId.values()) {
    addName(account.displayName, account);
    addName(account.username, account);
  }

  return { byId, byName };
};
