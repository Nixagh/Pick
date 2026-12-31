import { Router } from 'express';
import {
  buildAccountLookup,
  buildCheatSheet,
  buildLeaderboardView,
  clampLeaderboardWindow,
} from '../services/leaderboard';
import { LeaderboardSort } from '../services/leaderboard/types';
import { getLeaderboardSource } from '../services/leaderboard/sourceCache';
import { badgeService } from '../services/badges/badgeService';
import { spinConfigService } from '../services/spinConfigService';
import { seasonService } from '../services/seasons/seasonService';
import {
  filterRoomsBySeasonRange,
  scopeAccountsManualBySeason,
} from '../services/leaderboard/seasonScope';
import { HttpError } from '../utils/httpError';

export const leaderboardRouter = Router();

/** ?window = số trận gần nhất, 'all' = toàn bộ trận, bỏ trống = theo cấu hình admin. */
const parseWindowQuery = (raw: unknown): number | null | undefined => {
  if (raw === undefined) return undefined;
  const text = String(raw).trim().toLowerCase();
  if (!text) return undefined;
  if (text === 'all') return null;
  const value = Number(text);
  return Number.isFinite(value) ? clampLeaderboardWindow(value) : undefined;
};

const configuredTierWindow = (): number | null => {
  const value = spinConfigService.get().tierWindowSize;
  return value === 'ALL' ? null : value;
};

const parseSort = (query: Record<string, unknown>): LeaderboardSort => {
  const rawKey = String(query.sort || 'avg');
  const key: LeaderboardSort['key'] =
    rawKey === 'wins' ||
    rawKey === 'losses' ||
    rawKey === 'draws' ||
    rawKey === 'skipped' ||
    rawKey === 'matches'
      ? rawKey
      : 'avg';
  const order: LeaderboardSort['order'] =
    query.order === 'desc' ? 'desc' : query.order === 'asc' ? 'asc' : key === 'avg' ? 'asc' : 'desc';
  return { key, order };
};

leaderboardRouter.get('/', async (req, res) => {
  try {
    const explicitWindow = parseWindowQuery(req.query.window);
    const limitParam = Number(req.query.limit);
    const windowSize =
      explicitWindow === undefined ? configuredTierWindow() : explicitWindow;
    const limit = Math.min(Math.max(Math.trunc(limitParam) || 50, 1), 200);
    const scope = await seasonService.resolveScope(req.query.season);

    const source = await getLeaderboardSource();
    const rooms = filterRoomsBySeasonRange(source.rooms, scope.range);
    const accounts = scopeAccountsManualBySeason(buildAccountLookup(source.users), scope.range);
    const result = buildLeaderboardView(rooms, accounts, {
      windowSize,
      limit,
      sort: parseSort(req.query as unknown as Record<string, unknown>),
    });

    const [badgeViewsByUser, badgeCatalog] = await Promise.all([
      badgeService.getBadgeViewsForUsers(result.players.map((player) => player.userId)),
      badgeService.listPublicDefinitions(),
    ]);
    const players = result.players.map((player) => ({
      ...player,
      badges: badgeViewsByUser.get(player.userId) || [],
    }));

    return res.json({
      window: result.window,
      windowAll: result.window === null,
      season: scope.season,
      seasonAll: scope.season === null,
      players,
      badges: badgeCatalog,
      badgeCatalog,
      total: result.total,
      seriesTotal: result.seriesTotal,
      sort: result.sort,
      generatedAt: Date.now(),
    });
  } catch (err: any) {
    const status = err instanceof HttpError ? err.statusCode : 500;
    return res.status(status).json({ error: err.message });
  }
});

const parseTimestamp = (raw: unknown): number | undefined => {
  if (typeof raw !== 'string' || raw.trim() === '') return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
};

leaderboardRouter.get('/cheatsheet', async (req, res) => {
  try {
    const explicitWindow = parseWindowQuery(req.query.window);
    const limitParam = Number(req.query.limit);
    const windowSize =
      explicitWindow === undefined ? configuredTierWindow() : explicitWindow;
    const limit = Math.min(Math.max(Math.trunc(limitParam) || 5, 1), 50);
    const from = parseTimestamp(req.query.from);
    const to = parseTimestamp(req.query.to);
    const scope = await seasonService.resolveScope(req.query.season);

    const source = await getLeaderboardSource();
    const rooms = filterRoomsBySeasonRange(source.rooms, scope.range);
    const accounts = scopeAccountsManualBySeason(buildAccountLookup(source.users), scope.range);
    const sheet = buildCheatSheet(rooms, accounts, { windowSize, limit, from, to });

    return res.json({
      ...sheet,
      windowAll: sheet.window === null,
      season: scope.season,
      seasonAll: scope.season === null,
      limit,
      generatedAt: Date.now(),
    });
  } catch (err: any) {
    const status = err instanceof HttpError ? err.statusCode : 500;
    return res.status(status).json({ error: err.message });
  }
});
