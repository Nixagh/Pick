import { Router } from 'express';
import { seasonYearOf } from '@banpick/shared';
import { buildAccountLookup } from '../services/leaderboard/accounts';
import { getLeaderboardSource } from '../services/leaderboard/sourceCache';
import {
  buildBetsByRoom,
  buildYearGroupRecap,
  buildYearPersonalRecap,
  listRecapYears,
} from '../services/leaderboard/yearRecap';
import { mongoStore } from '../store/mongoStore';
import { badgeService } from '../services/badges/badgeService';
import { HttpError } from '../utils/httpError';

export const recapRouter = Router();

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

const sendError = (res: any, err: any): void => {
  const status = err instanceof HttpError ? err.statusCode : 500;
  if (status >= 500) console.error('Recap error:', err);
  res.status(status).json({ error: err?.message || 'Đã xảy ra lỗi' });
};

const parseYear = (raw: unknown): number => {
  const year = Number(raw);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    throw new HttpError('Năm không hợp lệ', 400);
  }
  return year;
};

/** Recap năm của cả hội + danh sách năm có dữ liệu để chuyển mốc. */
recapRouter.get('/:year', async (req, res) => {
  try {
    const year = parseYear(req.params.year);
    const [source, betRooms] = await Promise.all([
      getLeaderboardSource(),
      mongoStore.findFinishedRoomsWithBets(),
    ]);
    const accounts = buildAccountLookup(source.users);
    const group = buildYearGroupRecap(source.rooms, accounts, year, buildBetsByRoom(betRooms));
    if (group.totalSeries === 0) {
      throw new HttpError(`Năm ${year} chưa có trận nào đã chốt`, 404);
    }
    return res.json({
      year,
      group,
      availableYears: listRecapYears(source.rooms),
      currentYear: seasonYearOf(Date.now()),
    });
  } catch (err: any) {
    return sendError(res, err);
  }
});

/** Recap năm của một người kèm thẻ của hội để trang dựng đủ hai khối. */
recapRouter.get('/:year/users/:userId', async (req, res) => {
  try {
    const year = parseYear(req.params.year);
    const userId = String(req.params.userId);
    if (!OBJECT_ID_REGEX.test(userId)) throw new HttpError('Không tìm thấy tài khoản', 404);
    const [source, betRooms, badges] = await Promise.all([
      getLeaderboardSource(),
      mongoStore.findFinishedRoomsWithBets(),
      badgeService.getBadgeViewsForUser(userId),
    ]);
    const accounts = buildAccountLookup(source.users);
    if (!accounts.byId.get(userId)) throw new HttpError('Không tìm thấy tài khoản', 404);
    const group = buildYearGroupRecap(source.rooms, accounts, year, buildBetsByRoom(betRooms));
    const user = buildYearPersonalRecap(source.rooms, accounts, year, userId, badges);
    if (!user) {
      throw new HttpError(`Người chơi không có trận nào đã chốt trong năm ${year}`, 404);
    }
    return res.json({
      year,
      group,
      user,
      availableYears: listRecapYears(source.rooms),
      currentYear: seasonYearOf(Date.now()),
    });
  } catch (err: any) {
    return sendError(res, err);
  }
});
