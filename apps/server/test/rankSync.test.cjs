const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');

process.env.GAME_API_BASE_URL = 'http://game.test';
process.env.GAME_API_SERVER = 'global';
process.env.GAME_API_TIMEOUT_MS = '50';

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

const campItem = {
  pvpId: 'pvp-1',
  mode: 7,
  time: 1792896554,
  rank: 3,
};

const campPayload = {
  errno: 200,
  msg: 'ok',
  data: [campItem, { pvpId: 'pvp-2', mode: 7, time: 1792890000 }],
};

const detailPlayerOne = {
  rank: 1,
  id: 'O9PQSH',
  usrName: 'Ezz',
  winType: 1,
  round: 14,
  winRound: 9,
  failRound: 5,
  drawRound: 0,
  cup: 36,
  time: 1792896554,
  mode: 7,
};

const detailPlayerTwo = {
  rank: 2,
  id: 'GXVKZH',
  usrName: 'Zunmeaux',
  winType: 0,
  round: 14,
  winRound: 8,
  failRound: 6,
  drawRound: 0,
  cup: 35,
  time: 1792896554,
  mode: 7,
};

// campInfo trả người chơi chưa sort; service phải tự sort theo rank.
const detailPayload = {
  errno: 200,
  msg: 'ok',
  data: [detailPlayerTwo, detailPlayerOne],
};

const stubGameApi = ({ camp = campPayload, detail = detailPayload } = {}) => {
  const calls = [];
  global.fetch = async (url, options = {}) => {
    const target = String(url);
    calls.push({ url: target, options });
    if (target.includes('/combat/campInfo')) {
      return typeof detail === 'function' ? detail(target, options) : jsonResponse(200, detail);
    }
    if (target.includes('/combat/camp')) {
      return typeof camp === 'function' ? camp(target, options) : jsonResponse(200, camp);
    }
    throw new Error(`URL không mong đợi: ${target}`);
  };
  return calls;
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
  it('gọi camp rồi campInfo, không header xác thực, lấy trận đầu tiên', async () => {
    const calls = stubGameApi();

    const result = await rankSyncService.syncLatest({ gameId: '  gxvkzh  ' });

    assert.equal(calls.length, 2);

    const [campCall, detailCall] = calls;
    assert.equal(
      campCall.url,
      'http://game.test/combat/camp?server=global&mode=7&time='
    );
    assert.equal(campCall.options.method, 'POST');
    assert.deepEqual(JSON.parse(campCall.options.body), { gameId: 'GXVKZH' });
    assert.equal(campCall.options.headers['Content-Type'], 'application/json');
    assert.equal(campCall.options.headers.Authorization, undefined);
    assert.equal(campCall.options.headers.authorization, undefined);
    assert.equal(campCall.options.headers['x-admin-token'], undefined);

    assert.equal(
      detailCall.url,
      'http://game.test/combat/campInfo?pvpId=pvp-1&server=global'
    );
    assert.equal(detailCall.options.method, undefined);
    assert.equal(detailCall.options.headers, undefined);

    assert.equal(result.gameId, 'GXVKZH');
    assert.equal(result.mode, 7);
    assert.equal(result.match.pvpId, 'pvp-1');
    assert.equal(result.match.mode, 7);
    assert.equal(result.match.totalPlayers, 2);
    assert.equal(result.match.totalRounds, 14);
    assert.equal(result.match.playedAt, new Date(1792896554 * 1000).toISOString());
    assert.deepEqual(Object.keys(result).sort(), ['gameId', 'match', 'mode', 'ranking']);
    assert.equal(JSON.stringify(result).includes('usrName'), false);
  });

  it('map ranking từ campInfo và sort theo rank tăng dần', async () => {
    stubGameApi();

    const result = await rankSyncService.syncLatest({ gameId: 'GXVKZH' });

    assert.deepEqual(result.ranking, [
      {
        rank: 1,
        gameId: 'O9PQSH',
        name: 'Ezz',
        isWinner: true,
        playedRounds: 14,
        rounds: { win: 9, lose: 5, draw: 0 },
        cup: 36,
      },
      {
        rank: 2,
        gameId: 'GXVKZH',
        name: 'Zunmeaux',
        isWinner: false,
        playedRounds: 14,
        rounds: { win: 8, lose: 6, draw: 0 },
        cup: 35,
      },
    ]);
  });

  it('giữ mode được truyền vào', async () => {
    const calls = stubGameApi();

    const result = await rankSyncService.syncLatest({ gameId: 'GXVKZH', mode: 1 });

    assert.equal(
      calls[0].url,
      'http://game.test/combat/camp?server=global&mode=1&time='
    );
    assert.equal(result.mode, 1);
  });

  it('trả 404 NO_RECENT_MATCH khi camp không có trận', async () => {
    stubGameApi({ camp: { errno: 200, msg: 'ok', data: [] } });

    await assertHttpError(
      rankSyncService.syncLatest({ gameId: 'GXVKZH' }),
      404,
      'NO_RECENT_MATCH'
    );
  });

  it('map errno 10014 thành 404 PLAYER_NOT_IN_GAME_SERVER', async () => {
    stubGameApi({ camp: { errno: 10014, msg: 'player not in server', data: null } });

    await assertHttpError(
      rankSyncService.syncLatest({ gameId: 'GXVKZH' }),
      404,
      'PLAYER_NOT_IN_GAME_SERVER'
    );
  });

  it('trả 502 GAME_API_ERROR khi camp trả errno khác 200', async () => {
    stubGameApi({ camp: { errno: 500, msg: 'internal', data: null } });

    await assertHttpError(
      rankSyncService.syncLatest({ gameId: 'GXVKZH' }),
      502,
      'GAME_API_ERROR'
    );
  });

  it('trả 502 khi camp trả HTTP lỗi', async () => {
    stubGameApi({ camp: () => jsonResponse(500, { errno: 200, data: [] }) });

    await assertHttpError(
      rankSyncService.syncLatest({ gameId: 'GXVKZH' }),
      502,
      'GAME_API_ERROR'
    );
  });

  it('trả 502 khi trận đầu tiên thiếu pvpId', async () => {
    stubGameApi({ camp: { errno: 200, msg: 'ok', data: [{ mode: 7 }] } });

    await assertHttpError(
      rankSyncService.syncLatest({ gameId: 'GXVKZH' }),
      502,
      'GAME_API_ERROR'
    );
  });

  it('trả 404 MATCH_NOT_FOUND khi campInfo rỗng', async () => {
    stubGameApi({ detail: { errno: 200, msg: 'ok', data: [] } });

    await assertHttpError(
      rankSyncService.syncLatest({ gameId: 'GXVKZH' }),
      404,
      'MATCH_NOT_FOUND'
    );
  });

  it('trả 502 khi campInfo trả errno khác 200', async () => {
    stubGameApi({ detail: { errno: 500, msg: 'internal', data: null } });

    await assertHttpError(
      rankSyncService.syncLatest({ gameId: 'GXVKZH' }),
      502,
      'GAME_API_ERROR'
    );
  });

  it('trả 502 khi không kết nối được game server', async () => {
    global.fetch = async () => {
      throw new TypeError('fetch failed');
    };

    await assertHttpError(
      rankSyncService.syncLatest({ gameId: 'GXVKZH' }),
      502,
      'GAME_API_ERROR'
    );
  });

  it('trả 504 GAME_API_TIMEOUT khi quá timeout', async () => {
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
      'GAME_API_TIMEOUT'
    );
  });

  it('từ chối gameId sai định dạng mà không gọi game server', async () => {
    global.fetch = async () => {
      throw new Error('không được gọi game server');
    };

    await assertHttpError(rankSyncService.syncLatest({ gameId: 'ab' }), 400, 'INVALID_GAME_ID');
    await assertHttpError(rankSyncService.syncLatest({}), 400, 'INVALID_GAME_ID');
    await assertHttpError(rankSyncService.syncLatest({ gameId: 123 }), 400, 'INVALID_GAME_ID');
  });

  it('từ chối mode ngoài danh sách cho phép', async () => {
    global.fetch = async () => {
      throw new Error('không được gọi game server');
    };

    await assertHttpError(
      rankSyncService.syncLatest({ gameId: 'GXVKZH', mode: 3 }),
      400,
      'INVALID_MODE'
    );
  });
});
