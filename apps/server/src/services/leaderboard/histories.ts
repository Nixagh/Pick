import { resolveAccount } from './accounts';
import { collectSeriesRecords } from './seriesRecords';
import { hasManualRanking, toRecentMatch } from './stats';
import { AccountInfo, AccountLookup, PlayerHistory } from './types';

/** Lịch sử trận của từng tài khoản: chỉ giữ bản ghi ánh xạ được tới một tài khoản. */
export const collectAccountHistories = (
  rooms: any[],
  accounts: AccountLookup
): Map<string, PlayerHistory> => {
  const histories = new Map<string, PlayerHistory>();

  const ensureHistory = (account: AccountInfo): PlayerHistory => {
    const existing = histories.get(account.id);
    if (existing) return existing;
    const history: PlayerHistory = { account, matches: [] };
    histories.set(account.id, history);
    return history;
  };

  for (const record of collectSeriesRecords(rooms)) {
    const account = resolveAccount(record, accounts);
    if (!account) continue;
    ensureHistory(account).matches.push(toRecentMatch(record));
  }

  for (const account of accounts.byId.values()) {
    if (hasManualRanking(account.manualRanking)) ensureHistory(account);
  }

  return histories;
};
