const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { DEFAULT_COSMETIC_CONFIG } = require('@banpick/shared');

const { AdminService } = require('../dist/services/adminService');
const { cosmeticRepository } = require('../dist/repositories/CosmeticRepository');
const { cosmeticConfigService } = require('../dist/services/cosmetics/configService');
const { badgeService } = require('../dist/services/badges/badgeService');
const mmrModule = require('../dist/services/leaderboard/mmr');

const ledger = new Set();
const balances = new Map();

cosmeticConfigService.getConfig = async () => DEFAULT_COSMETIC_CONFIG;
cosmeticRepository.recordTransaction = async (input) => {
  if (!input.dedupeKey) return true;
  if (ledger.has(input.dedupeKey)) return false;
  ledger.add(input.dedupeKey);
  return true;
};
cosmeticRepository.addTokens = async (userId, amount) => {
  const next = (balances.get(userId) || 0) + amount;
  balances.set(userId, next);
  return next;
};
mmrModule.syncMmrForPlayers = async () => {};
badgeService.recalculateAll = async () => ({ added: 0, revoked: 0, definitions: 0 });

const FINISHED_AT = 1_000;
const ORDER = ['p1', 'p2', 'p3', 'p4', 'p5'];

const makePlayer = (id, userId) => ({ id, userId, displayName: userId });

const makeRoomDoc = (code = 'ROOM01') => ({
  _id: 'room-id',
  code,
  status: 'FINISHED',
  allPlayers: [
    makePlayer('p1', 'user1'),
    makePlayer('p2', 'user2'),
    makePlayer('p3', 'user3'),
    makePlayer('p4', 'user4'),
    makePlayer('p5', 'bettor'),
  ],
  bets: [{ playerId: 'p5', displayName: 'bettor', teamId: 'team_1', timestamp: 900 }],
  matchSummary: {
    finishedAt: FINISHED_AT,
    teams: [
      {
        id: 'team_1',
        name: 'Team 1',
        totalScore: 100,
        players: [makePlayer('p1', 'user1'), makePlayer('p2', 'user2')],
      },
      {
        id: 'team_2',
        name: 'Team 2',
        totalScore: 100,
        players: [
          makePlayer('p3', 'user3'),
          makePlayer('p4', 'user4'),
          makePlayer('p5', 'bettor'),
        ],
      },
    ],
    ranking: { matches: [] },
  },
});

/**
 * Stub repo mô phỏng Mongo: mỗi lần load trả bản copy, chỉ updateRanking ghi ranking mới.
 * Nhờ vậy test bắt được lỗi dùng room cũ (chưa có finalizedAt) khi settlement.
 */
function buildService(doc) {
  let stored = structuredClone(doc);
  const service = new AdminService();
  service.roomRepository = {
    findFinishedRoomById: async () => structuredClone(stored),
    updateRanking: async (_id, ranking) => {
      stored = { ...stored, matchSummary: { ...stored.matchSummary, ranking } };
      return true;
    },
  };
  return service;
}

const lockAllRounds = async (service, roomId) => {
  for (const round of [1, 2, 3]) {
    await service.updateHistoricalRanking(roomId, round, ORDER);
  }
};

const resetLedger = () => {
  ledger.clear();
  balances.clear();
};

describe('admin lưu xếp hạng lịch sử thì token cũng được cấp', () => {
  it('cấp tham gia, thắng series và bet đúng đội thắng', async () => {
    resetLedger();
    const service = buildService(makeRoomDoc());

    await service.updateHistoricalRanking('room-id', 1, ORDER);
    assert.equal(balances.get('user1'), 10, 'token tham gia cấp ngay từ đợt đầu');
    assert.equal(ledger.has('REWARD_WIN:ROOM01:user1'), false, 'chưa chốt series thì chưa thưởng thắng');

    await lockAllRounds(service, 'room-id');

    assert.equal(ledger.has('REWARD_WIN:ROOM01:user1'), true);
    assert.equal(ledger.has('REWARD_BET_WIN:ROOM01:bettor'), true);
    assert.equal(balances.get('user1'), 30);
    assert.equal(balances.get('user2'), 30);
    assert.equal(balances.get('user3'), 10);
    assert.equal(balances.get('bettor'), 20);
  });

  it('sửa lại nhiều lần không cấp trùng', async () => {
    resetLedger();
    const service = buildService(makeRoomDoc());
    await lockAllRounds(service, 'room-id');

    const snapshot = new Map(balances);
    await lockAllRounds(service, 'room-id');
    await service.updateHistoricalRanking('room-id', 3, ORDER);

    assert.deepEqual([...balances.entries()].sort(), [...snapshot.entries()].sort());
  });

  it('trận offline vẫn không được cấp token', async () => {
    resetLedger();
    const service = buildService(makeRoomDoc('OFFAAA'));
    await lockAllRounds(service, 'room-id');

    assert.equal(ledger.size, 0);
    assert.equal(balances.size, 0);
  });

  it('seri hòa thì không thưởng thắng nhưng vẫn thưởng tham gia', async () => {
    resetLedger();
    // 2 đội x 2 người, tổng điểm series cân bằng 15-15 nên không có đội thắng.
    const drawDoc = {
      _id: 'room-id',
      code: 'ROOM01',
      status: 'FINISHED',
      allPlayers: [
        makePlayer('p1', 'user1'),
        makePlayer('p2', 'user2'),
        makePlayer('p3', 'user3'),
        makePlayer('p4', 'user4'),
      ],
      bets: [{ playerId: 'p4', displayName: 'user4', teamId: 'team_1', timestamp: 900 }],
      matchSummary: {
        finishedAt: FINISHED_AT,
        teams: [
          {
            id: 'team_1',
            name: 'Team 1',
            totalScore: 100,
            players: [makePlayer('p1', 'user1'), makePlayer('p2', 'user2')],
          },
          {
            id: 'team_2',
            name: 'Team 2',
            totalScore: 100,
            players: [makePlayer('p3', 'user3'), makePlayer('p4', 'user4')],
          },
        ],
        ranking: { matches: [] },
      },
    };
    const service = buildService(drawDoc);

    await service.updateHistoricalRanking('room-id', 1, ['p1', 'p2', 'p3', 'p4']);
    await service.updateHistoricalRanking('room-id', 2, ['p3', 'p4', 'p1', 'p2']);
    const last = await service.updateHistoricalRanking('room-id', 3, ['p1', 'p3', 'p4', 'p2']);

    assert.equal(last.winningTeamId, null, 'hai đội bằng điểm nhau là hòa');
    assert.equal(balances.get('user1'), 10);
    assert.equal(balances.get('user4'), 10);
    assert.equal(ledger.has('REWARD_WIN:ROOM01:user1'), false);
    assert.equal(ledger.has('REWARD_BET_WIN:ROOM01:user4'), false);
  });
});
