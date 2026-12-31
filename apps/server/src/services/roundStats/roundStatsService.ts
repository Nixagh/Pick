import { gzipSync, gunzipSync } from 'zlib';
import mongoose from 'mongoose';
import {
  isValidPvpId,
  type RoundStatsNormalized,
  type RoundStatsPlayer,
  type RoundStatsRoomLink,
  type RoundStatsRoundResponse,
  type RoundStatsSummaryResponse,
  type RoundStatsTimelineResponse,
} from '@banpick/shared';
import { config } from '../../config';
import { RoundStatsMatchModel } from '../../models/RoundStatsMatch.model';
import { mongoStore } from '../../store/mongoStore';
import { HttpError } from '../../utils/httpError';
import { loadRoundStatsCatalog } from './catalog';
import { buildRoundStatsDict } from './dict';
import { gameApiClient } from './gameApiClient';
import { normalizeRoundStats } from './normalizer';

const MEMORY_CACHE_LIMIT = 4;
const normalizedCache = new Map<string, RoundStatsNormalized>();
const inflight = new Map<string, Promise<{ normalized: RoundStatsNormalized; cached: boolean }>>();

export const assertRoundStatsPvpId = (raw: unknown): string => {
  const value = String(raw ?? '').trim();
  if (!isValidPvpId(value)) {
    throw new HttpError('pvpId không hợp lệ (8–64 ký tự chữ, số, _ hoặc -)', 400, 'INVALID_PVP_ID');
  }
  return value;
};

const mongoReady = (): boolean => mongoose.connection.readyState === 1;

const readCache = (pvpId: string): RoundStatsNormalized | null => {
  const hit = normalizedCache.get(pvpId);
  if (!hit) return null;
  // LRU: đẩy lên cuối hàng.
  normalizedCache.delete(pvpId);
  normalizedCache.set(pvpId, hit);
  return hit;
};

const writeCache = (pvpId: string, normalized: RoundStatsNormalized): void => {
  normalizedCache.delete(pvpId);
  normalizedCache.set(pvpId, normalized);
  while (normalizedCache.size > MEMORY_CACHE_LIMIT) {
    const oldest = normalizedCache.keys().next().value;
    if (oldest === undefined) break;
    normalizedCache.delete(oldest);
  }
};

/** Tra lại liên kết phòng sau mỗi 6h để đợt gắn pvpId muộn vẫn xuất hiện trong trang chi tiết. */
const LINK_RETRY_MS = 6 * 60 * 60 * 1000;

/**
 * Gắn thông tin phòng (mã trận, tên đội, pvpId của mọi đợt) vào bản chuẩn hoá để trang
 * chi tiết chuyển đợt nhanh. Không chặn luồng chính nếu tra phòng lỗi.
 */
const resolveLink = async (
  pvpId: string,
  normalized: RoundStatsNormalized,
): Promise<RoundStatsNormalized> => {
  const meta = normalized.match;
  const checkedAt = Number(meta.linkCheckedAt) || 0;
  if (checkedAt && Date.now() - checkedAt < LINK_RETRY_MS) return normalized;
  let link: RoundStatsRoomLink | null;
  try {
    link = await mongoStore.findRoomLinkByPvpId(pvpId);
  } catch (err: any) {
    console.warn(`[round-stats] Tra liên kết phòng cho ${pvpId} thất bại:`, err?.message || err);
    return normalized;
  }
  return { ...normalized, match: { ...meta, link, linkCheckedAt: Date.now() } };
};

/** Ghi lại riêng bản chuẩn hoá (kèm link) khi dữ liệu game không đổi, chỉ thêm thông tin phòng. */
const persistNormalized = async (pvpId: string, normalized: RoundStatsNormalized): Promise<void> => {
  if (!mongoReady()) return;
  try {
    await RoundStatsMatchModel.updateOne(
      { pvpId },
      { $set: { normalizedGz: gzipSync(Buffer.from(JSON.stringify(normalized), 'utf8')) } },
    );
  } catch (err: any) {
    console.warn(`[round-stats] Không lưu được liên kết phòng cho ${pvpId}:`, err?.message || err);
  }
};

const loadFromDb = async (pvpId: string): Promise<RoundStatsNormalized | null> => {
  if (!mongoReady()) return null;
  try {
    const doc: any = await RoundStatsMatchModel.findOne({ pvpId }).lean();
    if (!doc?.normalizedGz) return null;
    return JSON.parse(gunzipSync(doc.normalizedGz).toString('utf8')) as RoundStatsNormalized;
  } catch (err: any) {
    console.warn(`[round-stats] Không đọc được bản lưu ${pvpId}:`, err?.message || err);
    return null;
  }
};

const saveToDb = async (
  pvpId: string,
  normalized: RoundStatsNormalized,
  rawGz: Buffer,
  rawSize: number,
): Promise<void> => {
  if (!mongoReady()) return;
  const normalizedGz = gzipSync(Buffer.from(JSON.stringify(normalized), 'utf8'));
  await RoundStatsMatchModel.updateOne(
    { pvpId },
    {
      $set: {
        pvpId,
        server: normalized.match.server,
        mode: normalized.match.mode,
        matchTime: normalized.match.matchTime,
        maxRound: normalized.match.maxRound,
        fetchedAt: normalized.match.fetchedAt,
        catalogVersion: normalized.match.catalogVersion ?? undefined,
        normalizedGz,
        rawGz,
        rawSize,
      },
    },
    { upsert: true },
  );
};

/**
 * Lấy dữ liệu một trận theo pvpId: đọc DB trước (dữ liệu bất biến), chưa có mới gọi
 * campInfo → /combat/round → CDN rồi chuẩn hoá & lưu. Single-flight theo pvpId để
 * nhiều request đồng thời chỉ tải upstream đúng một lần.
 */
const ensureMatch = async (
  rawPvpId: unknown,
  options: { force?: boolean } = {},
): Promise<{ normalized: RoundStatsNormalized; cached: boolean }> => {
  const pvpId = assertRoundStatsPvpId(rawPvpId);
  const force = options.force === true;

  if (!force) {
    const fromMemory = readCache(pvpId);
    if (fromMemory) return { normalized: fromMemory, cached: true };
    const existing = inflight.get(pvpId);
    if (existing) return existing;
  }

  const task = (async (): Promise<{ normalized: RoundStatsNormalized; cached: boolean }> => {
    if (!force) {
      const fromDb = await loadFromDb(pvpId);
      if (fromDb) {
        const linked = await resolveLink(pvpId, fromDb);
        if (linked !== fromDb) await persistNormalized(pvpId, linked);
        writeCache(pvpId, linked);
        return { normalized: linked, cached: true };
      }
    }
    const camp = await gameApiClient.fetchCampInfo(pvpId);
    const matchTime = Number(camp.entries[0]?.time) || 0;
    const roundLink = await gameApiClient.fetchRoundUrl(pvpId, matchTime);
    const cdn = await gameApiClient.fetchRoundFromCdn(roundLink.url);
    const catalog = loadRoundStatsCatalog();
    const { normalized, rawSize } = normalizeRoundStats({
      pvpId,
      server: config.gameApiServer,
      campEntries: camp.entries,
      roundDoc: cdn.doc,
      fetchedAt: Date.now(),
      catalogVersion: catalog.version,
    });
    const rawGz = gzipSync(
      Buffer.from(JSON.stringify({ campInfo: camp.doc, round: cdn.doc }), 'utf8'),
    );
    const linked = await resolveLink(pvpId, normalized);
    await saveToDb(pvpId, linked, rawGz, rawSize);
    writeCache(pvpId, linked);
    return { normalized: linked, cached: false };
  })();

  if (!force) {
    inflight.set(pvpId, task);
    const clear = (): void => {
      if (inflight.get(pvpId) === task) inflight.delete(pvpId);
    };
    void task.then(clear, clear);
  }
  return task;
};

const toPlayerSummary = (player: RoundStatsNormalized['players'][number]): RoundStatsPlayer => {
  const { rounds: _rounds, ...summary } = player;
  return summary;
};

export const roundStatsService = {
  ensureMatch,

  /** GET /api/round-stats/:pvpId — meta + 8 người + agg, không kèm round detail. */
  async getSummary(
    rawPvpId: unknown,
    options: { force?: boolean } = {},
  ): Promise<RoundStatsSummaryResponse> {
    const { normalized, cached } = await ensureMatch(rawPvpId, options);
    return {
      match: normalized.match,
      players: normalized.players.map(toPlayerSummary),
      cached,
    };
  },

  /** GET /api/round-stats/:pvpId/rounds/:n — round n của tất cả người chơi. */
  async getRound(rawPvpId: unknown, rawRound: unknown): Promise<RoundStatsRoundResponse> {
    const pvpId = assertRoundStatsPvpId(rawPvpId);
    const { normalized } = await ensureMatch(pvpId);
    const roundNumber = Number(rawRound);
    if (
      !Number.isInteger(roundNumber) ||
      roundNumber < 1 ||
      roundNumber > normalized.match.maxRound
    ) {
      throw new HttpError(`Round không hợp lệ (1–${normalized.match.maxRound})`, 400, 'INVALID_ROUND');
    }
    return {
      pvpId,
      round: roundNumber,
      players: normalized.players.map((player) => ({
        gameId: player.gameId,
        name: player.name,
        rank: player.rank,
        headKey: player.headKey,
        lastRound: player.agg.maxRound,
        row: player.rounds.find((row) => row.round === roundNumber) || null,
      })),
    };
  },

  /** GET /api/round-stats/:pvpId/players/:gameId — toàn bộ round của một người. */
  async getPlayerTimeline(rawPvpId: unknown, gameId: string): Promise<RoundStatsTimelineResponse> {
    const pvpId = assertRoundStatsPvpId(rawPvpId);
    const { normalized } = await ensureMatch(pvpId);
    const player = normalized.players.find((entry) => entry.gameId === gameId);
    if (!player) {
      throw new HttpError('Không tìm thấy người chơi này trong trận', 404, 'PLAYER_NOT_IN_MATCH');
    }
    return { pvpId, player: toPlayerSummary(player), rounds: player.rounds };
  },

  /** GET /api/round-stats/:pvpId/dict — tên EN/icon/độ hiếm cho đúng các id xuất hiện trong trận. */
  async getDict(rawPvpId: unknown) {
    const pvpId = assertRoundStatsPvpId(rawPvpId);
    const { normalized } = await ensureMatch(pvpId);
    return buildRoundStatsDict(pvpId, normalized.players, loadRoundStatsCatalog());
  },

  /** Chỉ dùng trong test. */
  __resetForTests(): void {
    normalizedCache.clear();
    inflight.clear();
  },
};
