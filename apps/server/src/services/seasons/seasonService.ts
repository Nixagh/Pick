import mongoose from 'mongoose';
import {
  seasonRangeOf,
  seasonYearOf,
  yearRangeOf,
  type SeasonInfo,
  type SeasonRange,
} from '@banpick/shared';
import { SeasonModel } from '../../models/Season.model';
import { HttpError } from '../../utils/httpError';

let seasons: SeasonInfo[] = [];

const sortSeasons = (list: SeasonInfo[]): SeasonInfo[] =>
  [...list].sort((a, b) => a.startedAt - b.startedAt || a.key.localeCompare(b.key));

const persistSeason = async (season: SeasonInfo): Promise<void> => {
  if (mongoose.connection.readyState !== 1) return;
  try {
    await SeasonModel.updateOne(
      { key: season.key },
      {
        $set: {
          key: season.key,
          name: season.name,
          startedAt: season.startedAt,
          endedAt: season.endedAt,
          auto: season.auto,
        },
      },
      { upsert: true },
    );
  } catch (err: any) {
    console.warn(`Không lưu được mùa ${season.key}:`, err?.message || err);
  }
};

const uniqueKey = (base: string): string => {
  if (!seasons.some((season) => season.key === base)) return base;
  let index = 2;
  while (seasons.some((season) => season.key === `${base}-a${index}`)) index += 1;
  return `${base}-a${index}`;
};

const buildAutoSeason = (year: number, startedAt: number): SeasonInfo => ({
  key: uniqueKey(String(year)),
  name: `Mùa ${year}`,
  startedAt,
  auto: true,
});

/**
 * Mùa đang mở. Mặc định tự theo năm dương lịch (UTC+7); khi qua mốc năm mới thì
 * đóng mùa cũ đúng tại ranh giới năm và mở mùa tự động cho năm mới. Không cần
 * job chạy nền — mọi thao tác đọc/ghi gọi hàm này trước.
 */
const ensureActive = (now: number): SeasonInfo => {
  let active =
    seasons.find((season) => season.endedAt === undefined) || null;

  if (!active) {
    // Chưa từng có mùa nào, hoặc các mùa trước đã đóng hết: mở mùa tự động cho năm hiện tại.
    const year = seasonYearOf(now);
    active = buildAutoSeason(year, Math.min(yearRangeOf(year).start, now));
    seasons = sortSeasons([...seasons, active]);
    void persistSeason(active);
    return active;
  }

  let guard = 0;
  while (guard < 200) {
    guard += 1;
    const activeYear = seasonYearOf(active.startedAt);
    const yearEnd = yearRangeOf(activeYear).end;
    if (now < yearEnd) break;
    // Mùa mở kéo sang năm mới: chốt đúng mốc giao thừa rồi mở mùa tự động của năm kế tiếp.
    active.endedAt = yearEnd;
    void persistSeason(active);
    const nextYear = seasonYearOf(yearEnd + 1);
    const next = buildAutoSeason(nextYear, yearEnd);
    seasons = sortSeasons([...seasons, next]);
    void persistSeason(next);
    active = next;
  }
  return active;
};

const cloneSeason = (season: SeasonInfo): SeasonInfo => ({ ...season });

export const seasonService = {
  /** Nạp danh sách mùa từ Mongo lúc khởi động; lỗi hoặc chưa nối DB thì để trống và tự tạo khi đọc. */
  async hydrate(): Promise<void> {
    if (mongoose.connection.readyState !== 1) return;
    try {
      const docs = await SeasonModel.find().lean();
      seasons = sortSeasons(
        docs.map((doc: any) => ({
          key: String(doc.key),
          name: String(doc.name),
          startedAt: Number(doc.startedAt) || 0,
          ...(doc.endedAt === undefined || doc.endedAt === null
            ? {}
            : { endedAt: Number(doc.endedAt) }),
          auto: doc.auto !== false,
        })),
      );
    } catch (err: any) {
      console.error('Không đọc được danh sách mùa từ DB:', err?.message || err);
    }
  },

  list(now = Date.now()): { seasons: SeasonInfo[]; activeKey: string; current: SeasonInfo } {
    const active = ensureActive(now);
    return {
      seasons: seasons.map(cloneSeason),
      activeKey: active.key,
      current: cloneSeason(active),
    };
  },

  /**
   * Admin mở mùa mới thủ công: đóng mùa đang mở tại `now` rồi mở mùa kế tiếp.
   * Mặc định tên `Mùa <năm>` nếu là mùa đầu của năm, `Mùa <năm> · đợt N` nếu đã có mùa trước đó.
   */
  async openNewSeason(
    rawName: string | undefined,
    actor?: string,
    now = Date.now(),
  ): Promise<{ closedKey: string; season: SeasonInfo }> {
    const active = ensureActive(now);
    const closedKey = active.key;
    active.endedAt = now;
    await persistSeason(active);

    const year = seasonYearOf(now);
    const seasonsThisYear = seasons.filter(
      (season) => seasonYearOf(season.startedAt) === year,
    ).length;
    const defaultName =
      seasonsThisYear === 0 ? `Mùa ${year}` : `Mùa ${year} · đợt ${seasonsThisYear + 1}`;
    const name = (rawName || '').trim().slice(0, 40) || defaultName;

    const created: SeasonInfo = {
      key: uniqueKey(`${year}-${seasonsThisYear + 1}`),
      name,
      startedAt: now,
      auto: false,
    };
    seasons = sortSeasons([...seasons, created]);
    await persistSeason(created);
    return { closedKey, season: cloneSeason(created) };
  },

  /** Áp tham số `?season=` (bỏ trống/current, key mùa cụ thể, hoặc all). */
  async resolveScope(
    raw: unknown,
    now = Date.now(),
  ): Promise<{ range: SeasonRange | null; season: SeasonInfo | null }> {
    const text = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
    if (text === 'all') return { range: null, season: null };
    const active = ensureActive(now);
    if (!text || text === 'current') {
      return { range: seasonRangeOf(active), season: cloneSeason(active) };
    }
    const found = seasons.find((season) => season.key.toLowerCase() === text);
    if (!found) throw new HttpError('Mùa giải không tồn tại', 404);
    return { range: seasonRangeOf(found), season: cloneSeason(found) };
  },

  /** Chỉ dùng trong test: bơm danh sách mùa cố định thay vì đọc DB. */
  __resetForTests(initial: SeasonInfo[] = []): void {
    seasons = sortSeasons(initial);
  },
};
