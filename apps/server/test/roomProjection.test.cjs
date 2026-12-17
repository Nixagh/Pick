const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

const { RoomModel } = require('../dist/models/Room.model');
const { RoomRepository } = require('../dist/repositories/RoomRepository');
const { collectSeriesRecords } = require('../dist/services/leaderboard/seriesRecords');
const { buildBadgeActivity } = require('../dist/services/badges/activityStats');

/**
 * Hai truy vấn thống kê chọn trường để nhẹ payload. Nếu thiếu `hostId` thì mọi
 * nhãn Host và huy hiệu "tổ chức trận" im lặng mất mà không ai báo lỗi, nên ở
 * đây mô phỏng đúng projection thật rồi chạy lại engine đọc dữ liệu.
 */
const FULL_ROOM = {
  _id: 'room-1',
  code: 'HOSTQA',
  status: 'FINISHED',
  hostId: 'player-host',
  hostDisplayName: 'Chủ phòng',
  config: { teamFormat: 'DUO', betRules: null },
  captains: [
    { playerId: 'player-host', teamIndex: 1 },
    { playerId: 'player-two', teamIndex: 2 },
  ],
  players: [
    { id: 'player-host', userId: 'user-host', displayName: 'Chủ phòng' },
    { id: 'player-two', userId: 'user-two', displayName: 'Người hai' },
  ],
  teams: [
    { id: 'team_1', name: 'Đội 1', totalScore: 10 },
    { id: 'team_2', name: 'Đội 2', totalScore: 14 },
  ],
  bets: [
    { userId: 'user-host', teamId: 'team_1', displayName: 'Chủ phòng' },
    { userId: 'user-two', teamId: 'team_1', displayName: 'Người hai' },
  ],
  betsLocked: true,
  matchSummary: {
    finishedAt: 5,
    ranking: {
      finalizedAt: 5,
      winningTeamId: 'team_1',
      matches: [{ roundNumber: 1, status: 'LOCKED', lockedAt: 5, entries: [] }],
      playerResults: [
        { playerId: 'player-host', userId: 'user-host', displayName: 'Chủ phòng', teamId: 'team_1', totalPoints: 4, matchesPlayed: 3 },
        { playerId: 'player-two', userId: 'user-two', displayName: 'Người hai', teamId: 'team_2', totalPoints: 6, matchesPlayed: 3 },
      ],
      teamResults: [
        { teamId: 'team_1', totalPoints: 4 },
        { teamId: 'team_2', totalPoints: 6 },
      ],
    },
  },
};

const applyProjection = (doc, select) => {
  const out = { _id: doc._id };
  for (const key of String(select || '').split(/\s+/).filter(Boolean)) {
    const [head, tail] = key.split('.');
    if (tail === undefined) {
      out[head] = doc[head];
      continue;
    }
    const source = doc[head];
    if (Array.isArray(source)) {
      const previous = Array.isArray(out[head]) ? out[head] : [];
      out[head] = source.map((item, index) => ({ ...(previous[index] || {}), [tail]: item?.[tail] }));
    } else {
      out[head] = { ...(out[head] || {}), [tail]: source?.[tail] };
    }
  }
  return out;
};

describe('projection phòng cho thống kê', () => {
  const originalFind = RoomModel.find;
  let capturedSelect = null;

  before(() => {
    RoomModel.find = () => {
      const chain = {
        select(proj) {
          capturedSelect = proj;
          return chain;
        },
        sort: () => chain,
        limit: () => chain,
        lean: async () => [applyProjection(FULL_ROOM, capturedSelect)],
      };
      return chain;
    };
  });

  after(() => {
    RoomModel.find = originalFind;
  });

  it('giữ hostId trong truy vấn xếp hạng để bản ghi lịch sử nhận đúng Host', async () => {
    const rooms = await new RoomRepository().findAllFinishedRankings();
    assert.ok(String(capturedSelect).includes('hostId'), 'thiếu hostId trong select()');

    const records = collectSeriesRecords(rooms);
    assert.equal(records.length, 2);
    assert.equal(records.filter((record) => record.isHost).length, 1);
    assert.equal(records.find((record) => record.isHost).userId, 'user-host');
    assert.equal(records.find((record) => record.isCaptain).userId, 'user-host');
    assert.deepEqual(
      records.map((record) => record.result).sort(),
      ['LOSS', 'WIN']
    );
  });

  it('giữ hostId trong truy vấn huy hiệu hoạt động', async () => {
    const rooms = await new RoomRepository().findAllFinishedBadgeActivity();
    assert.ok(String(capturedSelect).includes('hostId'), 'thiếu hostId trong select()');

    const activity = buildBadgeActivity(rooms);
    assert.equal(activity.get('user-host').records[0].isHost, true);
    assert.equal(activity.get('user-two').records[0].isHost, false);
  });
});

/**
 * Ô chọn trận của bảng chia tiền tải danh sách này mỗi lần mở màn hình, nên projection
 * phải giữ đúng mã trận, thời điểm chốt và tên đội, bỏ toàn bộ kèo/hạng/poster — chọn thừa
 * trường là payload phình lên mà không có gì báo lỗi.
 */
describe('bản nhẹ danh sách trận cho ô chọn trận', () => {
  const originalFind = RoomModel.find;
  let capturedSelect = '';

  const SUMMARY_ROOM = {
    _id: 'room-summary',
    code: 'PAYSUM',
    status: 'FINISHED',
    hostId: 'user-host',
    hostDisplayName: 'Chủ phòng',
    config: { team1Name: 'Đội A' },
    players: [{ id: 'player-host', userId: 'user-host', displayName: 'Chủ phòng' }],
    bets: [{ userId: 'user-host', teamId: 'team_1', displayName: 'Chủ phòng' }],
    betsLocked: true,
    posterUrl: 'data:image/png;base64,AAAA',
    posterThumbUrl: 'data:image/png;base64,BBBB',
    draftState: { currentRound: 3 },
    teams: [
      { id: 'team_2', name: 'Đội B', teamIndex: 2, totalScore: 14, players: ['player-host'] },
      { id: 'team_1', name: 'Đội A', teamIndex: 1, totalScore: 10, players: [] },
    ],
    matchSummary: {
      finishedAt: 42,
      scoreDiff: 4,
      winningTeamId: 'team_2',
      clanResults: [{ clan: 'X' }],
      ranking: { finalizedAt: 42, playerResults: [{ displayName: 'Chủ phòng' }] },
    },
  };

  before(() => {
    RoomModel.find = () => {
      const chain = {
        select(proj) {
          capturedSelect = String(proj);
          return chain;
        },
        sort: () => chain,
        limit: () => chain,
        lean: async () => [applyProjection(SUMMARY_ROOM, capturedSelect)],
      };
      return chain;
    };
  });

  after(() => {
    RoomModel.find = originalFind;
  });

  it('chỉ chọn mã, thời điểm chốt và tên đội, xếp đội theo teamIndex', async () => {
    const rows = await new RoomRepository().findFinishedRoomSummaries(10);

    for (const dropped of [
      'bets',
      'players',
      'config',
      'posterUrl',
      'posterThumbUrl',
      'draftState',
      'matchSummary.ranking',
      'matchSummary.scoreDiff',
      'teams.totalScore',
      'teams.players',
    ]) {
      assert.equal(capturedSelect.includes(dropped), false, `select() vẫn lấy ${dropped}`);
    }
    assert.deepEqual(rows, [
      {
        id: 'room-summary',
        code: 'PAYSUM',
        finishedAt: 42,
        teams: [
          { id: 'team_1', name: 'Đội A' },
          { id: 'team_2', name: 'Đội B' },
        ],
      },
    ]);
  });

  it('chặn limit <= 0 để không lấy về danh sách rỗng vô nghĩa', async () => {
    let capturedLimit = null;
    RoomModel.find = () => {
      const chain = {
        select(proj) {
          capturedSelect = String(proj);
          return chain;
        },
        sort: () => chain,
        limit(value) {
          capturedLimit = value;
          return chain;
        },
        lean: async () => [],
      };
      return chain;
    };

    await new RoomRepository().findFinishedRoomSummaries(0);
    assert.equal(capturedLimit, 1);
    await new RoomRepository().findFinishedRoomSummaries(-5);
    assert.equal(capturedLimit, 1);
    await new RoomRepository().findFinishedRoomSummaries(3.7);
    assert.equal(capturedLimit, 3);
  });
});
