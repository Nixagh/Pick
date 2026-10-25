import { config } from '../config';
import { HttpError } from '../utils/httpError';
import { normalizeGameId } from '../utils/gameId';

export const RANK_SYNC_MODES = [1, 6, 7, 16];
export const DEFAULT_RANK_SYNC_MODE = 7;

export interface RankSyncMatch {
  pvpId?: string;
  playedAt?: string | null;
  mode?: number;
  totalPlayers?: number;
  totalRounds?: number;
}

export interface RankSyncRankingEntry {
  rank: number;
  gameId?: string | null;
  name?: string | null;
  isWinner?: boolean;
  playedRounds?: number;
  rounds?: { win: number; lose: number; draw: number };
  cup?: number;
  [key: string]: unknown;
}

export interface RankSyncResult {
  gameId: string;
  mode: number;
  match: RankSyncMatch;
  ranking: RankSyncRankingEntry[];
}

const resolveGameId = (raw: unknown): string => {
  const gameId = normalizeGameId(raw);
  if (!gameId) {
    throw new HttpError('Cần nhập Game ID để đồng bộ thứ hạng', 400, 'INVALID_GAME_ID');
  }
  return gameId;
};

const resolveMode = (raw: unknown): number => {
  if (raw === undefined || raw === null || raw === '') return DEFAULT_RANK_SYNC_MODE;
  const mode = Number(raw);
  if (!RANK_SYNC_MODES.includes(mode)) {
    throw new HttpError('Mode không hợp lệ, chỉ nhận 1, 6, 7 hoặc 16', 400, 'INVALID_MODE');
  }
  return mode;
};

/**
 * Gọi adapter lịch sử trận để lấy trận mới nhất + thứ hạng đã chuẩn hoá.
 * Không gửi header xác thực, không ghi DB; `raw` của adapter không trả ra FE.
 */
export const rankSyncService = {
  async syncLatest(input: { gameId?: unknown; mode?: unknown }): Promise<RankSyncResult> {
    const gameId = resolveGameId(input?.gameId);
    const mode = resolveMode(input?.mode);

    const adapterUrl = config.gameHistoryAdapterUrl;
    if (!adapterUrl) {
      throw new HttpError(
        'Máy chủ chưa cấu hình GAME_HISTORY_ADAPTER_URL',
        503,
        'ADAPTER_NOT_CONFIGURED'
      );
    }

    const url = new URL(`/api/players/${encodeURIComponent(gameId)}/latest-match`, `${adapterUrl}/`);
    url.searchParams.set('mode', String(mode));

    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, config.gameHistoryTimeoutMs);

    let response: Response;
    let payload: any;
    try {
      response = await fetch(url, { signal: controller.signal });
      payload = await response.json().catch(() => null);
    } catch {
      if (timedOut) {
        throw new HttpError('Adapter lịch sử trận phản hồi quá lâu', 504, 'ADAPTER_TIMEOUT');
      }
      throw new HttpError('Không kết nối được adapter lịch sử trận', 502, 'ADAPTER_ERROR');
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      const adapterCode = typeof payload?.error === 'string' ? payload.error : '';
      const adapterMessage = typeof payload?.message === 'string' ? payload.message : '';

      if (adapterCode === 'PLAYER_NOT_IN_GAME_SERVER') {
        throw new HttpError(
          adapterMessage || 'Game ID chưa vào game server hoặc sai server',
          404,
          'PLAYER_NOT_IN_GAME_SERVER'
        );
      }
      if (response.status === 404) {
        throw new HttpError(
          adapterMessage || 'Không tìm thấy trận gần nhất cho Game ID này',
          404,
          'NO_RECENT_MATCH'
        );
      }
      if (response.status === 504 || adapterCode === 'TIMEOUT') {
        throw new HttpError('Adapter lịch sử trận phản hồi quá lâu', 504, 'ADAPTER_TIMEOUT');
      }

      console.error('[rank-sync] Adapter lỗi:', { status: response.status, code: adapterCode });
      throw new HttpError(
        adapterMessage || 'Adapter lịch sử trận đang gặp lỗi',
        502,
        'ADAPTER_ERROR'
      );
    }

    if (!payload?.match) {
      throw new HttpError(
        'Chưa có trận nào gần đây cho Game ID này',
        404,
        'NO_RECENT_MATCH'
      );
    }

    const ranking: RankSyncRankingEntry[] = Array.isArray(payload.ranking)
      ? payload.ranking.filter(
          (entry: unknown): entry is RankSyncRankingEntry => !!entry && typeof entry === 'object'
        )
      : [];

    return {
      gameId,
      mode,
      match: payload.match as RankSyncMatch,
      ranking,
    };
  },
};
