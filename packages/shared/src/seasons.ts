/** Mùa giải nhóm theo năm dương lịch giờ Việt Nam (UTC+7). */
export const SEASON_TZ_OFFSET_MS = 7 * 60 * 60 * 1000;

export interface SeasonInfo {
  key: string;
  name: string;
  startedAt: number;
  endedAt?: number;
  /** true = mùa tự mở theo lịch năm; false = admin mở thủ công giữa năm. */
  auto: boolean;
}

export interface SeasonRange {
  /** Tính cả mốc bắt đầu. */
  start: number;
  /** Không tính mốc kết thúc; Infinity khi mùa còn mở. */
  end: number;
}

export const seasonYearOf = (ts: number): number =>
  new Date(ts + SEASON_TZ_OFFSET_MS).getUTCFullYear();

export const yearRangeOf = (year: number): SeasonRange => ({
  start: Date.UTC(year, 0, 1) - SEASON_TZ_OFFSET_MS,
  end: Date.UTC(year + 1, 0, 1) - SEASON_TZ_OFFSET_MS,
});

export const seasonRangeOf = (season: Pick<SeasonInfo, 'startedAt' | 'endedAt'>): SeasonRange => ({
  start: season.startedAt,
  end: season.endedAt ?? Number.POSITIVE_INFINITY,
});

/** `ts` có nằm trong miền mùa không; mốc 0 (thiếu dữ liệu) không thuộc mùa nào. */
export const isWithinSeasonRange = (ts: number, range: SeasonRange): boolean =>
  ts > 0 && ts >= range.start && ts < range.end;
