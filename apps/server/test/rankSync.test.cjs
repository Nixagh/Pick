const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');

process.env.GAME_HISTORY_ADAPTER_URL = 'http://adapter.test';
process.env.GAME_HISTORY_TIMEOUT_MS = '50';

const { rankSyncService } = require('../dist/services/rankSyncService');
const { HttpError } = require('../dist/utils/httpError');

const originalFetch = global.fetch;
afterEach(() => {
  global.fetch = originalFetch;
});

const jsonResponse = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

const samplePayload = {
  gameId: 'GXVKZH',
  mode: 7,
  match: {
    pvpId: 'pvp-1',
    playedAt: '2026-10-24T23:21:44.000Z',
    mode: 7,
    totalPlayers: 2,
    totalRounds: 53,
  },
  players: [{ id: 'FULL-PLAYER-OBJECT' }],
  ranking: [
    { rank: 2, gameId: 'GXVKZH', name: 'Zunmeaux', playedRounds: 53, cup: 35 },
    { rank: 1, gameId: 'O9PQSH', name: 'Ezz', playedRounds: 53, cup: 36 },
  ],
  raw: { list: ['FULL-RAW-LIST'], detail: { data: ['FULL-RAW-DETAIL'] } },
};

const assertHttpError = async (promise, statusCode, code) => {
  await assert.rejects(promise, (err) => {
    assert.ok(err instanceof HttpError, `expected HttpError, got ${err?.constructor?.name}`);
    assert.equal(err.statusCode, statusCode);
    assert.equal(err.code, code);
    return true;
  });
};

describe('rankSyncService', () => {
  it('gọi adapter không header, mặc định mode=7 và chỉ trả match/ranking (không raw)', async () => {
    let capturedUrl;
    let capturedOptions;
    global.fetch = async (url, options) => {
      capturedUrl = String(url);
      capturedOptions = options;
      return jsonResponse(200, samplePayload);
    };

    const result = await rankSyncService.syncLatest({ gameId: '  gxvkzh  ' });

    assert.equal(
      capturedUrl,
      'http://adapter.test/api/players/GXVKZH/latest-match?mode=7'
    );
    assert.equal(capturedOptions.headers, undefined);
    assert.equal(result.gameId, 'GXVKZH');
    assert.equal(result.mode, 7);
    assert.deepEqual(result.match, samplePayload.match);
    assert.deepEqual(result.ranking, samplePayload.ranking);
    assert.deepEqual(Object.keys(result).sort(), ['gameId', 'match', 'mode', 'ranking']);
    assert.equal(JSON.stringify(result).includes('FULL-RAW'), false);
    assert.equal(JSON.stringify(result).includes('FULL-PLAYER'), false);
  });

  it('giữ mode được truyền vào', async () => {
    let capturedUrl;
    global.fetch = async (url) => {
      capturedUrl = String(url);
      return jsonResponse(200, { ...samplePayload, mode: 1 });
    };

    const result = await rankSyncService.syncLatest({ gameId: 'GXVKZH', mode: 1 });

    assert.equal(capturedUrl.endsWith('?mode=1'), true);
    assert.equal(result.mode, 1);
  });

  it('trả 404 NO_RECENT_MATCH khi adapter không có trận', async () => {
    global.fetch = async () => jsonResponse(200, { match: null, ranking: [], raw: {} });

    await assertHttpError(
      rankSyncService.syncLatest({ gameId: 'GXVKZH' }),
      404,
      'NO_RECENT_MATCH'
    );
  });

  it('map lỗi 404 PLAYER_NOT_IN_GAME_SERVER từ adapter', async () => {
    global.fetch = async () =>
      jsonResponse(404, {
        error: 'PLAYER_NOT_IN_GAME_SERVER',
        message: 'gameId chưa vào game server hoặc sai server',
      });

    await assertHttpError(
      rankSyncService.syncLatest({ gameId: 'GXVKZH' }),
      404,
      'PLAYER_NOT_IN_GAME_SERVER'
    );
  });

  it('map 404 khác của adapter thành NO_RECENT_MATCH', async () => {
    global.fetch = async () =>
      jsonResponse(404, { error: 'MATCH_NOT_FOUND', message: 'Không tìm thấy trận' });

    await assertHttpError(
      rankSyncService.syncLatest({ gameId: 'GXVKZH' }),
      404,
      'NO_RECENT_MATCH'
    );
  });

  it('map 504/TIMEOUT của adapter thành ADAPTER_TIMEOUT', async () => {
    global.fetch = async () => jsonResponse(504, { error: 'TIMEOUT', message: 'quá lâu' });

    await assertHttpError(
      rankSyncService.syncLatest({ gameId: 'GXVKZH' }),
      504,
      'ADAPTER_TIMEOUT'
    );
  });

  it('map lỗi adapter khác thành 502 ADAPTER_ERROR', async () => {
    global.fetch = async () => jsonResponse(502, { error: 'UPSTREAM_ERROR', message: 'lỗi' });

    await assertHttpError(
      rankSyncService.syncLatest({ gameId: 'GXVKZH' }),
      502,
      'ADAPTER_ERROR'
    );
  });

  it('map lỗi kết nối thành 502 ADAPTER_ERROR', async () => {
    global.fetch = async () => {
      throw new TypeError('fetch failed');
    };

    await assertHttpError(
      rankSyncService.syncLatest({ gameId: 'GXVKZH' }),
      502,
      'ADAPTER_ERROR'
    );
  });

  it('map quá timeout thành 504 ADAPTER_TIMEOUT', async () => {
    global.fetch = (_url, { signal }) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => {
          const error = new Error('aborted');
          error.name = 'AbortError';
          reject(error);
        });
      });

    await assertHttpError(
      rankSyncService.syncLatest({ gameId: 'GXVKZH' }),
      504,
      'ADAPTER_TIMEOUT'
    );
  });

  it('từ chối gameId sai định dạng mà không gọi adapter', async () => {
    global.fetch = async () => {
      throw new Error('không được gọi adapter');
    };

    await assertHttpError(rankSyncService.syncLatest({ gameId: 'ab' }), 400, 'INVALID_GAME_ID');
    await assertHttpError(rankSyncService.syncLatest({}), 400, 'INVALID_GAME_ID');
    await assertHttpError(rankSyncService.syncLatest({ gameId: 123 }), 400, 'INVALID_GAME_ID');
  });

  it('từ chối mode ngoài danh sách cho phép', async () => {
    global.fetch = async () => {
      throw new Error('không được gọi adapter');
    };

    await assertHttpError(
      rankSyncService.syncLatest({ gameId: 'GXVKZH', mode: 3 }),
      400,
      'INVALID_MODE'
    );
  });
});
