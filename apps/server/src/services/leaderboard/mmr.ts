import { UserRepository } from '../../repositories/UserRepository';
import { mongoose } from '../../store/mongoService';
import { mongoStore } from '../../store/mongoStore';
import { buildAccountLookup } from './accounts';
import { collectAccountHistories } from './histories';
import { aggregatePlayerWindow } from './stats';

const userRepository = new UserRepository();

/** MMR lấy đúng điểm trung bình của cửa sổ 5 trận gần nhất, cùng công thức với bảng xếp hạng. */
export const MMR_WINDOW = 5;

/**
 * Ghi điểm trung bình của từng người xuống `User.score` để MMR và bảng xếp hạng luôn khớp.
 * Thang `score` là 0–30 nên giá trị được kẹp trong khoảng này.
 */
export const syncMmrForPlayers = async (userIds: (string | undefined)[]): Promise<number> => {
  const targets = [...new Set(userIds.filter((id): id is string => !!id))];
  if (targets.length === 0) return 0;
  // Không có kết nối Mongo thì bỏ qua, tránh chờ timeout vô ích ở các thao tác xếp hạng.
  if (mongoose.connection.readyState !== 1) return 0;

  const [rooms, users] = await Promise.all([
    mongoStore.getAllFinishedRankings(),
    userRepository.findAccounts(),
  ]);

  const accounts = buildAccountLookup(users);
  const histories = collectAccountHistories(rooms, accounts);
  const scoreById = new Map(users.map((user) => [String(user.id), Number(user.score)]));

  let updated = 0;
  for (const userId of targets) {
    const history = histories.get(userId);
    if (!history) continue;

    const stats = aggregatePlayerWindow(history.matches, MMR_WINDOW, history.account.manualRanking);
    if (stats.windowMatches === 0) continue;

    const mmr = Math.min(30, Math.max(0, stats.avgPoints));
    if (scoreById.get(userId) === mmr) continue;

    await userRepository.updateScore(userId, mmr);
    updated += 1;
  }

  return updated;
};
