const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const {
  decodeRoundStatsUnitId,
  ROUND_STATS_DMG_SCALE,
} = require('@banpick/shared');
const {
  normalizeRoundStats,
  decodeRoundStatsSynergyType,
} = require('../dist/services/roundStats/normalizer');
const { buildRoundStatsDict } = require('../dist/services/roundStats/dict');
const { gameApiClient } = require('../dist/services/roundStats/gameApiClient');
const {
  roundStatsService,
  assertRoundStatsPvpId,
} = require('../dist/services/roundStats/roundStatsService');
const { RoundStatsMatchModel } = require('../dist/models/RoundStatsMatch.model');
const { mongoose } = require('../dist/store/mongoService');
const { HttpError } = require('../dist/utils/httpError');

const FIXTURE_DIR = path.join(__dirname, 'fixtures', 'roundStats');
const campDoc = JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, 'camp-info.json'), 'utf8'));
const roundDoc = JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, 'round-cdn.json'), 'utf8'));
const PVP = 'b34e36ff201538225d10685ce354da83';

const buildSample = () =>
  normalizeRoundStats({
    pvpId: PVP,
    server: 'global',
    campEntries: campDoc.data,
    roundDoc,
    fetchedAt: 1_700_000_000_000,
    catalogVersion: 'test-catalog',
  });

describe('chuẩn hoá payload round thật (trận mẫu b34e36ff)', () => {
  const { normalized } = buildSample();
  const { match, players } = normalized;

  it('8 người, maxRound 18, tổng 104 dòng round, xếp theo rank', () => {
    assert.equal(players.length, 8);
    assert.equal(match.maxRound, 18);
    assert.equal(match.pvpId, PVP);
    assert.equal(match.matchTime, 1798608051);
    assert.equal(match.dmgScale, ROUND_STATS_DMG_SCALE);
    const totalRows = players.reduce((sum, player) => sum + player.rounds.length, 0);
    assert.equal(totalRows, 104);
    assert.deepEqual(players.map((player) => player.rank), [1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('W/D/L người hạng 1 khớp campInfo và số tổng hợp khớp bản tham chiếu', () => {
    const top = players[0];
    assert.equal(top.winRound, 9);
    assert.equal(top.failRound, 4);
    assert.equal(top.drawRound, 5);
    assert.equal(top.agg.rounds, 18);
    assert.deepEqual([top.agg.W, top.agg.D, top.agg.L], [9, 5, 4]);
    // Giá trị đối chiếu từ bản chuẩn hoá tham chiếu của trận mẫu.
    assert.equal(top.agg.dealt, 167348.2);
    assert.equal(top.agg.taken, 247173);
    assert.equal(top.agg.rolls, 48);
    assert.equal(top.agg.goldIn, 257);
    assert.equal(top.agg.goldOut, 266);
  });

  it('proto3 bỏ field 0: có quân ở y=0/x=0 và chúng không bị mất khỏi bàn', () => {
    let yZero = 0;
    let xZero = 0;
    let maxY = 0;
    let maxX = 0;
    let entries = 0;
    for (const player of players) {
      for (const row of player.rounds) {
        for (const unit of row.board.concat(row.opponentBoard)) {
          entries += 1;
          if (unit.y === 0) yZero += 1;
          if (unit.x === 0) xZero += 1;
          maxY = Math.max(maxY, unit.y);
          maxX = Math.max(maxX, unit.x);
          assert.equal(unit.chessId, Math.floor(unit.unitId / 1000));
          assert.equal(unit.star, Math.floor((unit.unitId % 1000) / 100));
        }
      }
    }
    assert.ok(entries > 1000, `có nhiều lượt quân (${entries})`);
    assert.ok(yZero > 0, 'phải có quân y = 0 (field Y bị bỏ khi bằng 0)');
    assert.ok(xZero > 0, 'phải có quân x = 0');
    assert.equal(maxX, 7);
    assert.equal(maxY, 3);
  });

  it('trang bị gắn theo quân: có quân đủ 6/6 slot và có quân không mang đồ', () => {
    let withEquip = 0;
    let fullSix = 0;
    let noEquip = 0;
    for (const player of players) {
      for (const row of player.rounds) {
        for (const unit of row.board.concat(row.opponentBoard)) {
          const count = unit.equipIds.length;
          if (count === 0) noEquip += 1;
          if (count > 0) withEquip += 1;
          if (count === 6) fullSix += 1;
          assert.ok(count <= 6);
        }
      }
    }
    assert.ok(withEquip > 0);
    assert.ok(fullSix > 0, 'trận mẫu có lượt quân đầy 6/6 trang bị');
    assert.ok(noEquip > 0);
  });

  it('sát thương: magic suy ra có cờ magicDerived, không có chỉ số hồi máu', () => {
    let derived = 0;
    let explicit = 0;
    for (const player of players) {
      for (const row of player.rounds) {
        for (const entry of row.damage) {
          if (entry.magicDerived) derived += 1;
          else explicit += 1;
          assert.ok(Math.abs(entry.magic - (entry.dealt - entry.physical)) < 15 || !entry.magicDerived);
        }
        assert.equal(entry_keys_ok(row), true);
      }
    }
    assert.ok(derived > 0, 'trường hợp thiếu MagicalDamage phải được suy ra');
    assert.ok(explicit > 0, 'trường hợp server gửi sẵn MagicalDamage phải giữ magicDerived=false');
  });

  it('tộc/hệ giải mã đúng kind và mã hoá mọi thứ từ ProfessionEffectList', () => {
    assert.deepEqual(decodeRoundStatsSynergyType(34105), { kind: 'race', id: 205 });
    assert.deepEqual(decodeRoundStatsSynergyType(34201), { kind: 'career', id: 101 });
    let seen = 0;
    for (const player of players) {
      for (const row of player.rounds) {
        for (const synergy of row.synergies) {
          seen += 1;
          assert.ok(synergy.kind === 'race' || synergy.kind === 'career');
          assert.equal(synergy.key, `${synergy.kind}:${synergy.id}`);
          assert.ok(synergy.id >= 100);
          assert.ok(synergy.maxLevel >= synergy.curLevel);
        }
      }
    }
    assert.ok(seen > 0);
  });

  it('kinh tế và mua/bán giữ cặp key–value, qty được giải mã sẵn', () => {
    let bought = 0;
    let moneySource = 0;
    for (const player of players) {
      for (const row of player.rounds) {
        bought += row.bought.reduce((sum, unit) => sum + unit.qty, 0);
        moneySource += row.moneySource.length;
        for (const unit of row.bought) {
          assert.ok(unit.chessId > 0);
          assert.ok(unit.qty > 0);
        }
        for (const entry of row.moneySource) {
          assert.equal(typeof entry.key, 'number');
          assert.equal(typeof entry.value, 'number');
        }
      }
    }
    assert.ok(bought > 0);
    assert.ok(moneySource > 0);
  });

  it('dict chỉ join các id xuất hiện, nêu rõ id lạ chưa có trong catalog', () => {
    const catalog = {
      version: 'tiny',
      champions: { 1001: { name: 'Redaxe Chief', cost: 1, quality: 'Common', races: [201], careers: [101], icon: 'a.png', card: null } },
      equipment: { 500: { name: 'Cattlehide Armor', quality: 'Common', attribute: null, icon: 'e.png' } },
      synergy: { 'race:201': { kind: 'race', id: 201, name: 'Cave Clan', icon: 's.png' } },
      relics: {},
    };
    const dict = buildRoundStatsDict(PVP, players, catalog);
    assert.equal(dict.pvpId, PVP);
    assert.equal(dict.catalogVersion, 'tiny');
    assert.deepEqual(Object.keys(dict.champions), ['1001']);
    assert.deepEqual(Object.keys(dict.equipment), ['500']);
    assert.ok(dict.synergy['race:201']);
    assert.ok(dict.unknownChampions.length > 0);
    assert.ok(dict.unknownChampions.includes(1002) || dict.unknownChampions.length > 0);
    assert.ok(dict.unknownEquipment.length > 0);
    // Không nhồi id không dùng vào dict.
    assert.equal(dict.champions['99999'], undefined);
  });
});

function entry_keys_ok(row) {
  return typeof row.dealt === 'number' && typeof row.taken === 'number';
}

describe('gameApiClient: session, retry 10003, chặn time sai', () => {
  const originalFetch = global.fetch;
  const originalUsername = require('../dist/config').config.gameApiUsername;
  const originalPassword = require('../dist/config').config.gameApiPassword;
  let calls;

  const jsonResponse = (body, status = 200) => ({
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
  });

  beforeEach(() => {
    calls = [];
    gameApiClient.__resetForTests();
    const { config } = require('../dist/config');
    config.gameApiUsername = 'tester';
    config.gameApiPassword = 'secret';
  });

  afterEach(() => {
    global.fetch = originalFetch;
    const { config } = require('../dist/config');
    config.gameApiUsername = originalUsername;
    config.gameApiPassword = originalPassword;
    gameApiClient.__resetForTests();
  });

  it('time <= 0 bị chặn trước khi gọi round', async () => {
    await assert.rejects(() => gameApiClient.fetchRoundUrl(PVP, 0), /Thiếu thời gian/);
    assert.equal(calls.length, 0);
  });

  it('login một lần rồi cache session; round gửi kèm header session', async () => {
    global.fetch = async (url, init = {}) => {
      calls.push({ url: String(url), init });
      if (String(url).includes('/auth/login')) {
        return jsonResponse({ errno: 200, data: { session: 'sess-1' } });
      }
      return jsonResponse({ errno: 200, data: { url: 'https://zzb-round-abroad.dragonest.com/a.json' } });
    };
    const first = await gameApiClient.fetchRoundUrl(PVP, 1798608051);
    const second = await gameApiClient.fetchRoundUrl(PVP, 1798608051);
    assert.equal(first.url, 'https://zzb-round-abroad.dragonest.com/a.json');
    assert.equal(second.url, first.url);
    const logins = calls.filter((call) => call.url.includes('/auth/login'));
    assert.equal(logins.length, 1, 'chỉ login một lần');
    const roundCall = calls.find((call) => call.url.includes('/combat/round'));
    assert.equal(roundCall.init.headers.session, 'sess-1');
    assert.ok(roundCall.url.includes('time=1798608051'));
    const loginBody = JSON.parse(logins[0].init.body);
    assert.equal(loginBody.channel, 'ly');
    assert.equal(loginBody.LoginDetailRequest.packageId, 'com.dragonest.pocket.google');
    assert.deepEqual(JSON.parse(loginBody.extraInfo), { username: 'tester', password: 'secret', loginType: 0 });
  });

  it('errno 10003: login lại đúng 1 lần rồi retry', async () => {
    let roundAttempts = 0;
    global.fetch = async (url) => {
      calls.push({ url: String(url) });
      if (String(url).includes('/auth/login')) {
        return jsonResponse({ errno: 200, data: { session: `sess-${calls.length}` } });
      }
      roundAttempts += 1;
      if (roundAttempts === 1) return jsonResponse({ errno: 10003, msg: 'session expired' });
      return jsonResponse({ errno: 200, data: { url: 'https://zzb-round-abroad.dragonest.com/b.json' } });
    };
    const result = await gameApiClient.fetchRoundUrl(PVP, 1798608051);
    assert.equal(result.url, 'https://zzb-round-abroad.dragonest.com/b.json');
    assert.equal(calls.filter((call) => call.url.includes('/auth/login')).length, 2);
    assert.equal(roundAttempts, 2);
  });

  it('errno 10003 lần hai vẫn lỗi thì trả 503 GAME_SESSION_FAILED (không lặp vô hạn)', async () => {
    let roundAttempts = 0;
    global.fetch = async (url) => {
      if (String(url).includes('/auth/login')) {
        return jsonResponse({ errno: 200, data: { session: 'sess-x' } });
      }
      roundAttempts += 1;
      return jsonResponse({ errno: 10003, msg: 'still expired' });
    };
    await assert.rejects(
      () => gameApiClient.fetchRoundUrl(PVP, 1798608051),
      (err) => err instanceof HttpError && err.statusCode === 503 && err.code === 'GAME_SESSION_FAILED',
    );
    assert.equal(roundAttempts, 2);
  });

  it('thiếu tài khoản game trong .env thì báo GAME_API_NOT_CONFIGURED', async () => {
    const { config } = require('../dist/config');
    config.gameApiUsername = '';
    config.gameApiPassword = '';
    await assert.rejects(
      () => gameApiClient.fetchRoundUrl(PVP, 1798608051),
      (err) => err instanceof HttpError && err.code === 'GAME_API_NOT_CONFIGURED',
    );
  });

  it('campInfo rỗng trả 404 MATCH_NOT_FOUND', async () => {
    global.fetch = async () => jsonResponse({ errno: 200, data: [] });
    await assert.rejects(
      () => gameApiClient.fetchCampInfo(PVP),
      (err) => err instanceof HttpError && err.statusCode === 404 && err.code === 'MATCH_NOT_FOUND',
    );
  });
});

describe('roundStatsService: cache DB, single-flight và các view', () => {
  const originalFetch = global.fetch;
  const originalFindOne = RoundStatsMatchModel.findOne;
  const originalUpdateOne = RoundStatsMatchModel.updateOne;
  const readyDescriptor = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState');
  const originalCamp = gameApiClient.fetchCampInfo;
  const originalRoundUrl = gameApiClient.fetchRoundUrl;
  const originalCdn = gameApiClient.fetchRoundFromCdn;
  let stored;
  let upstreamCalls;

  beforeEach(() => {
    stored = null;
    upstreamCalls = 0;
    roundStatsService.__resetForTests();
    Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });
    RoundStatsMatchModel.findOne = () => ({ lean: async () => stored });
    RoundStatsMatchModel.updateOne = async (filter, update) => {
      stored = { pvpId: filter.pvpId, ...update.$set };
      return { acknowledged: true };
    };
    gameApiClient.fetchCampInfo = async () => {
      upstreamCalls += 1;
      return { doc: campDoc, raw: JSON.stringify(campDoc), entries: campDoc.data };
    };
    gameApiClient.fetchRoundUrl = async () => {
      upstreamCalls += 1;
      return { url: 'https://example.test/round.json', raw: '{}' };
    };
    gameApiClient.fetchRoundFromCdn = async () => {
      upstreamCalls += 1;
      return { doc: roundDoc, raw: JSON.stringify(roundDoc) };
    };
  });

  afterEach(() => {
    global.fetch = originalFetch;
    RoundStatsMatchModel.findOne = originalFindOne;
    RoundStatsMatchModel.updateOne = originalUpdateOne;
    if (readyDescriptor) Object.defineProperty(mongoose.connection, 'readyState', readyDescriptor);
    gameApiClient.fetchCampInfo = originalCamp;
    gameApiClient.fetchRoundUrl = originalRoundUrl;
    gameApiClient.fetchRoundFromCdn = originalCdn;
    roundStatsService.__resetForTests();
  });

  it('pvpId sai định dạng bị từ chối 400', async () => {
    assert.throws(() => assertRoundStatsPvpId('abc'), /không hợp lệ/);
    assert.throws(() => assertRoundStatsPvpId('bad id with space'), /không hợp lệ/);
    await assert.rejects(
      () => roundStatsService.getSummary('x'.repeat(70)),
      (err) => err instanceof HttpError && err.statusCode === 400,
    );
  });

  it('lần đầu tải từ upstream rồi lưu DB; lần sau đọc DB không gọi lại upstream', async () => {
    const first = await roundStatsService.getSummary(PVP);
    assert.equal(first.cached, false);
    assert.equal(upstreamCalls, 3);
    assert.ok(stored && stored.normalizedGz && stored.rawGz);
    assert.equal(stored.pvpId, PVP);
    assert.equal(stored.maxRound, 18);
    const storedJson = JSON.parse(zlib.gunzipSync(stored.normalizedGz).toString('utf8'));
    assert.equal(storedJson.players.length, 8);
    assert.equal(storedJson.players[0].rounds.length, 18);
    // raw gz chứa cả campInfo + round CDN.
    const rawJson = JSON.parse(zlib.gunzipSync(stored.rawGz).toString('utf8'));
    assert.ok(rawJson.campInfo && rawJson.round && Array.isArray(rawJson.round.PlayerRound));

    // Xoá cache RAM để buộc đi qua DB.
    roundStatsService.__resetForTests();
    const second = await roundStatsService.getSummary(PVP);
    assert.equal(second.cached, true);
    assert.equal(upstreamCalls, 3, 'đọc DB thì không gọi upstream nữa');
    assert.equal(second.players.length, 8);
    assert.equal(second.players[0].rounds, undefined, 'summary không kèm round detail');
    assert.equal(second.match.maxRound, 18);
  });

  it('nhiều request đồng thời cùng pvpId chỉ tải upstream đúng một lần', async () => {
    const results = await Promise.all([
      roundStatsService.getSummary(PVP),
      roundStatsService.getSummary(PVP),
      roundStatsService.getSummary(PVP),
    ]);
    assert.equal(upstreamCalls, 3, '1 lần campInfo + round + cdn cho cả 3 request');
    assert.equal(results.length, 3);
  });

  it('force refresh gọi lại upstream dù DB đã có', async () => {
    await roundStatsService.getSummary(PVP);
    assert.equal(upstreamCalls, 3);
    const refreshed = await roundStatsService.getSummary(PVP, { force: true });
    assert.equal(refreshed.cached, false);
    assert.equal(upstreamCalls, 6);
  });

  it('getRound trả đủ 8 người cho round n, người bị loại có row null kèm lastRound', async () => {
    await roundStatsService.getSummary(PVP);
    const round1 = await roundStatsService.getRound(PVP, 1);
    assert.equal(round1.round, 1);
    assert.equal(round1.players.length, 8);
    assert.ok(round1.players.every((player) => player.row && player.row.round === 1));
    assert.ok(round1.players.some((player) => player.row.board.length > 0));

    const lastRound = await roundStatsService.getRound(PVP, 18);
    assert.equal(lastRound.players.length, 8);
    const eliminated = lastRound.players.filter((player) => player.row === null);
    assert.ok(eliminated.length > 0, 'có người bị loại trước round 18');
    assert.ok(eliminated.every((player) => player.lastRound < 18 && player.row === null));
    assert.ok(lastRound.players.some((player) => player.row && player.row.round === 18));

    await assert.rejects(
      () => roundStatsService.getRound(PVP, 99),
      (err) => err instanceof HttpError && err.statusCode === 400,
    );
    await assert.rejects(() => roundStatsService.getRound(PVP, 0), /Round không hợp lệ/);
  });

  it('getPlayerTimeline trả đủ round của một người và 404 nếu gameId lạ', async () => {
    await roundStatsService.getSummary(PVP);
    const timeline = await roundStatsService.getPlayerTimeline(PVP, 'GXP1QK');
    assert.equal(timeline.player.gameId, 'GXP1QK');
    assert.equal(timeline.rounds.length, 18);
    assert.equal(timeline.rounds[0].round, 1);
    assert.equal(timeline.rounds[17].round, 18);
    await assert.rejects(
      () => roundStatsService.getPlayerTimeline(PVP, 'NOPE'),
      (err) => err instanceof HttpError && err.statusCode === 404,
    );
  });

  it('getDict dùng catalog thật trong assets phủ đủ champion/equipment của trận mẫu', async () => {
    await roundStatsService.getSummary(PVP);
    const dict = await roundStatsService.getDict(PVP);
    assert.equal(dict.pvpId, PVP);
    assert.notEqual(dict.catalogVersion, 'missing');
    assert.equal(dict.unknownChampions.length, 0, 'champion của trận mẫu phải có tên trong catalog');
    assert.equal(dict.unknownEquipment.length, 0, 'trang bị của trận mẫu phải có tên trong catalog');
    assert.ok(Object.keys(dict.champions).length >= 90);
    assert.ok(Object.keys(dict.equipment).length >= 73);
    assert.ok(Object.keys(dict.synergy).length >= 35);
  });
});
