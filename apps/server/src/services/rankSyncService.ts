import { config } from '../config';
import { HttpError } from '../utils/httpError';
import { normalizeGameId } from '../utils/gameId';

export const RANK_SYNC_MODES = [1, 6, 7, 16];
export const DEFAULT_RANK_SYNC_MODE = 7;

const SERVER_RE = /^[A-Za-z0-9_-]{1,32}$/;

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

interface UpstreamEnvelope {
  errno?: number;
  msg?: string;
  data?: unknown;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object';

const toFiniteNumber = (value: unknown, fallback = 0): number => {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
};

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

const resolveGameApi = (): { baseUrl: string; server: string } => {
  const baseUrl = config.gameApiBaseUrl;
  try {
    const parsed = new URL(baseUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('protocol');
  } catch {
    throw new HttpError(
      'Cấu hình API game không hợp lệ (GAME_API_BASE_URL)',
      503,
      'GAME_API_NOT_CONFIGURED'
    );
  }
  if (!SERVER_RE.test(config.gameApiServer)) {
    throw new HttpError(
      'Cấu hình API game không hợp lệ (GAME_API_SERVER)',
      503,
      'GAME_API_NOT_CONFIGURED'
    );
  }
  return { baseUrl: baseUrl.replace(/\/+$/, ''), server: config.gameApiServer };
};

const buildRanking = (players: Record<string, unknown>[]): RankSyncRankingEntry[] => {
  const ranking = players
    .map((player) => ({
      rank: Number(player.rank),
      gameId: typeof player.id === 'string' ? player.id : null,
      name: typeof player.usrName === 'string' ? player.usrName : null,
      isWinner: Number(player.winType) === 1,
      playedRounds: toFiniteNumber(player.round),
      rounds: {
        win: toFiniteNumber(player.winRound),
        lose: toFiniteNumber(player.failRound),
        draw: toFiniteNumber(player.drawRound),
      },
      cup: toFiniteNumber(player.cup),
    }))
    .filter((entry) => Number.isFinite(entry.rank))
    .sort((a, b) => a.rank - b.rank);

  if (ranking.length === 0) {
    throw new HttpError(
      'Dữ liệu trận từ game không có thứ hạng hợp lệ',
      502,
      'GAME_API_ERROR'
    );
  }

  return ranking;
};

/**
 * Gọi trực tiếp 2 API của game server, không gửi header xác thực:
 * POST /combat/camp (lấy trận đầu tiên) → GET /combat/campInfo (lấy chi tiết + thứ hạng).
 * Không ghi DB; response ra FE chỉ gồm match + ranking đã chuẩn hoá.
 */
export const rankSyncService = {
  async syncLatest(input: { gameId?: unknown; mode?: unknown }): Promise<RankSyncResult> {
    const gameId = resolveGameId(input?.gameId);
    const mode = resolveMode(input?.mode);
    const { baseUrl, server } = resolveGameApi();

    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, config.gameApiTimeoutMs);

    const requestEnvelope = async (url: URL, init?: RequestInit, stage = 'request') => {
      let response: Response;
      try {
        response = await fetch(url, { ...init, signal: controller.signal });
      } catch {
        if (timedOut) {
          throw new HttpError('Game server phản hồi quá lâu', 504, 'GAME_API_TIMEOUT');
        }
        throw new HttpError('Không kết nối được game server', 502, 'GAME_API_ERROR');
      }

      let payload: UpstreamEnvelope;
      try {
        payload = (await response.json()) as UpstreamEnvelope;
      } catch {
        if (timedOut) {
          throw new HttpError('Game server phản hồi quá lâu', 504, 'GAME_API_TIMEOUT');
        }
        console.error('[rank-sync] Game API trả dữ liệu không phải JSON:', {
          stage,
          status: response.status,
        });
        throw new HttpError('Game server trả dữ liệu không hợp lệ', 502, 'GAME_API_ERROR');
      }

      if (!response.ok) {
        console.error('[rank-sync] Game API HTTP lỗi:', { stage, status: response.status });
        throw new HttpError(
          'Game server trả lỗi khi lấy lịch sử trận',
          502,
          'GAME_API_ERROR'
        );
      }
      if (!isRecord(payload)) {
        console.error('[rank-sync] Game API trả envelope không hợp lệ:', { stage });
        throw new HttpError('Game server trả dữ liệu không hợp lệ', 502, 'GAME_API_ERROR');
      }
      return payload;
    };

    const assertEnvelopeOk = (payload: UpstreamEnvelope, stage: string): unknown[] => {
      if (Number(payload.errno) === 10014) {
        throw new HttpError(
          'Game ID chưa vào game server hoặc sai server',
          404,
          'PLAYER_NOT_IN_GAME_SERVER'
        );
      }
      if (Number(payload.errno) !== 200) {
        console.error('[rank-sync] Game API errno lỗi:', {
          stage,
          errno: payload.errno,
          msg: payload.msg,
        });
        throw new HttpError(
          'Game server trả lỗi khi lấy lịch sử trận',
          502,
          'GAME_API_ERROR'
        );
      }
      return Array.isArray(payload.data) ? payload.data : [];
    };

    try {
      const campUrl = new URL(`${baseUrl}/combat/camp`);
      campUrl.searchParams.set('server', server);
      campUrl.searchParams.set('mode', String(mode));
      campUrl.searchParams.set('time', '');

      const campPayload = await requestEnvelope(
        campUrl,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ gameId }),
        },
        'camp'
      );
      const matches = assertEnvelopeOk(campPayload, 'camp');

      if (matches.length === 0) {
        throw new HttpError(
          'Chưa có trận nào gần đây cho Game ID này',
          404,
          'NO_RECENT_MATCH'
        );
      }

      const firstMatch = matches[0];
      const pvpId =
        isRecord(firstMatch) && typeof firstMatch.pvpId === 'string'
          ? firstMatch.pvpId
          : '';
      if (!pvpId) {
        console.error('[rank-sync] Game API trả trận thiếu pvpId');
        throw new HttpError(
          'Game server trả dữ liệu trận không hợp lệ',
          502,
          'GAME_API_ERROR'
        );
      }

      const detailUrl = new URL(`${baseUrl}/combat/campInfo`);
      detailUrl.searchParams.set('pvpId', pvpId);
      detailUrl.searchParams.set('server', server);

      const detailPayload = await requestEnvelope(detailUrl, undefined, 'campInfo');
      const detail = assertEnvelopeOk(detailPayload, 'campInfo');
      const players = detail.filter(isRecord);

      if (players.length === 0) {
        throw new HttpError(
          'Không tìm thấy chi tiết trận trên game server',
          404,
          'MATCH_NOT_FOUND'
        );
      }

      const ranking = buildRanking(players);
      const firstPlayer = players[0];
      const totalRounds = players.reduce(
        (max, player) => Math.max(max, toFiniteNumber(player.round)),
        0
      );
      const playedAtSeconds = toFiniteNumber(firstPlayer.time);

      return {
        gameId,
        mode,
        match: {
          pvpId,
          playedAt:
            playedAtSeconds > 0 ? new Date(playedAtSeconds * 1000).toISOString() : null,
          mode: toFiniteNumber(firstPlayer.mode, mode) || mode,
          totalPlayers: players.length,
          totalRounds,
        },
        ranking,
      };
    } finally {
      clearTimeout(timer);
    }
  },
};
