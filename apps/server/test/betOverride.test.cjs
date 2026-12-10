const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { DEFAULT_COSMETIC_CONFIG, describeBetRules, settlementFromSeries } = require('@banpick/shared');

const { AdminService } = require('../dist/services/adminService');
const { cosmeticRepository } = require('../dist/repositories/CosmeticRepository');
const { cosmeticConfigService } = require('../dist/services/cosmetics/configService');
const { cosmeticRewardService } = require('../dist/services/cosmetics/rewardService');
const { badgeService } = require('../dist/services/badges/badgeService');
const mmrModule = require('../dist/services/leaderboard/mmr');

const FINALIZED_AT = 1_000;
const BET_WIN = DEFAULT_COSMETIC_CONFIG.rewards.betWin;

const ledger = new Set();
const betGrants = new Map();
const balances = new Map();
const revocations = [];
const recalcModes = [];

const player = (id, userId) => ({ id, userId, displayName: userId });

cosmeticConfigService.getConfig = async () => DEFAULT_COSMETIC_CONFIG;
mmrModule.syncMmrForPlayers = async () => {};
badgeService.recalculateAll = async (mode) => {
  recalcModes.push(mode);
  return { added: 0, revoked: 0, definitions: 0 };
};

/** Sổ cái mô phỏng Mongo: dedupeKey chặn cấp trùng, thu thì gỡ key để cấp lại được về sau. */
cosmeticRepository.recordTransaction = async (input) => {
  if (!input.dedupeKey) return true;
  if (ledger.has(input.dedupeKey)) return false;
  ledger.add(input.dedupeKey);
  if (input.kind === 'REWARD_BET_WIN') {
    betGrants.set(input.userId, {
      id: `grant-${input.userId}`,
      userId: input.userId,
      amount: input.amount,
    });
  }
  return true;
};
cosmeticRepository.addTokens = async (userId, amount) => {
  const next = (balances.get(userId) || 0) + amount;
  balances.set(userId, next);
  return next;
};
cosmeticRepository.listBetWinGrants = async () => [...betGrants.values()];
cosmeticRepository.revokeTokenGrant = async (grant, roomCode, note) => {
  betGrants.delete(grant.userId);
  ledger.delete(`REWARD_BET_WIN:${roomCode}:${grant.userId}`);
  balances.set(grant.userId, (balances.get(grant.userId) || 0) - grant.amount);
  revocations.push({ userId: grant.userId, amount: grant.amount, note });
  return true;
};

/**
 * Trận kiểu 8PDRXT: đội xanh mạnh hơn (MMR 80) nhất series nhưng bị chấp 10 điểm nên thua kèo,
 * đội đỏ thua series lại thắng kèo. Admin sửa ngược lại là tình huống cần test.
 */
const makeRoomDoc = (overrides = {}) => ({
  _id: 'room-id',
  code: overrides.code || 'BETOV1',
  status: overrides.status || 'FINISHED',
  config: { teamFormat: 'DUO', resolvedTeamFormat: 'DUO' },
  allPlayers: [
    player('p1', 'user1'),
    player('p2', 'user2'),
    player('p3', 'user3'),
    player('p4', 'user4'),
    player('p5', 'bettorGreen'),
    player('p6', 'bettorRed'),
  ],
  bets: [
    { playerId: 'p5', displayName: 'bettorGreen', teamId: 'green', timestamp: 900 },
    { playerId: 'p6', displayName: 'bettorRed', teamId: 'red', timestamp: 900 },
    { playerId: 'p1', displayName: 'user1', teamId: 'green', timestamp: FINALIZED_AT + 500 },
  ],
  matchSummary: {
    finishedAt: FINALIZED_AT,
    teams: [
      { id: 'green', name: 'Xanh lá', totalScore: 80, players: [player('p1', 'user1'), player('p2', 'user2')] },
      { id: 'red', name: 'Đỏ', totalScore: 100, players: [player('p3', 'user3'), player('p4', 'user4')] },
    ],
    ranking: {
      matches: [],
      finalizedAt: overrides.unfinalized ? 0 : FINALIZED_AT,
      winningTeamId: 'green',
      teamResults: [
        { teamId: 'green', teamName: 'Xanh lá', totalPoints: 10, rank: 1 },
        { teamId: 'red', teamName: 'Đỏ', totalPoints: 15, rank: 2 },
      ],
      betRules: {
        betEnabled: true,
        handicapFactor: 0.5,
        betWinRanks: [1],
        betTiePolicy: 'MERGE_SPLIT',
      },
    },
  },
});

function buildService(doc) {
  let stored = structuredClone(doc);
  const service = new AdminService();
  service.roomRepository = {
    findFinishedRoomById: async () => (stored ? structuredClone(stored) : null),
    updateRanking: async (_id, ranking) => {
      if (!stored) return false;
      stored = { ...stored, matchSummary: { ...stored.matchSummary, ranking } };
      return true;
    },
  };
  return {
    service,
    storedRanking: () => stored?.matchSummary?.ranking,
  };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));
const reset = () => {
  ledger.clear();
  betGrants.clear();
  balances.clear();
  revocations.length = 0;
  recalcModes.length = 0;
};

describe('admin sửa đội thắng kèo của trận đã lưu', () => {
  it('đội thắng theo luật là đỏ, người bet xanh chưa được thưởng', async () => {
    reset();
    const { service } = buildService(makeRoomDoc());
    const room = await service.roomRepository.findFinishedRoomById('room-id');
    const issued = await cosmeticRewardService.grantFinalizedRewards(room);

    assert.equal(issued.bettors, 1);
    assert.equal(balances.get('bettorRed'), BET_WIN);
    assert.equal(balances.get('bettorGreen'), undefined);
  });

  it('sửa kèo thì cấp người mới và thu người bị loại', async () => {
    reset();
    const { service, storedRanking } = buildService(makeRoomDoc());
    await cosmeticRewardService.grantFinalizedRewards(
      await service.roomRepository.findFinishedRoomById('room-id')
    );

    const result = await service.setHistoricalBetOverride(
      'room-id',
      { winningTeamIds: ['green'], note: 'đội   đỏ   bỏ giữa trận' },
      'Nixagh'
    );

    assert.deepEqual(result.rewards, { granted: 1, revoked: 1 });
    assert.deepEqual(result.override.winningTeamIds, ['green']);
    assert.equal(result.override.note, 'đội đỏ bỏ giữa trận', 'nén khoảng trắng trước khi lưu');
    assert.equal(result.override.updatedBy, 'Nixagh');
    assert.equal(balances.get('bettorGreen'), BET_WIN);
    assert.equal(balances.get('bettorRed'), 0);
    assert.deepEqual(revocations[0], {
      userId: 'bettorRed',
      amount: BET_WIN,
      note: `Thu thắng kèo vì admin sửa kèo · BETOV1 · bởi Nixagh`,
    });
    assert.deepEqual(storedRanking().betOverride.winningTeamIds, ['green']);
    assert.equal(storedRanking().teamResults.length, 2, 'sửa kèo không đụng xếp hạng');
    await flush();
    assert.deepEqual(recalcModes, ['SYNC'], 'kèo đổi phải tính lại huy hiệu theo SYNC');
  });

  it('lưu lại cùng bộ đội thắng không cấp cũng không thu thêm', async () => {
    reset();
    const { service } = buildService(makeRoomDoc());
    await cosmeticRewardService.grantFinalizedRewards(
      await service.roomRepository.findFinishedRoomById('room-id')
    );

    await service.setHistoricalBetOverride('room-id', { winningTeamIds: ['green'] });
    const snapshot = new Map(balances);
    const again = await service.setHistoricalBetOverride('room-id', { winningTeamIds: ['green'] });

    assert.deepEqual(again.rewards, { granted: 0, revoked: 0 });
    assert.deepEqual([...balances.entries()].sort(), [...snapshot.entries()].sort());
    assert.equal(betGrants.size, 1);
  });

  it('sửa qua lại vẫn cấp lại được cho người từng bị thu', async () => {
    reset();
    const { service } = buildService(makeRoomDoc());
    await cosmeticRewardService.grantFinalizedRewards(
      await service.roomRepository.findFinishedRoomById('room-id')
    );

    await service.setHistoricalBetOverride('room-id', { winningTeamIds: ['green'] });
    const back = await service.setHistoricalBetOverride('room-id', { winningTeamIds: ['red'] });

    assert.deepEqual(back.rewards, { granted: 1, revoked: 1 });
    assert.equal(balances.get('bettorRed'), BET_WIN, 'dedupeKey đã gỡ nên cấp lại đúng số token');
    assert.equal(balances.get('bettorGreen'), 0);
  });

  it('bỏ sửa kèo thì kết luận quay về theo luật', async () => {
    reset();
    const { service, storedRanking } = buildService(makeRoomDoc());
    await cosmeticRewardService.grantFinalizedRewards(
      await service.roomRepository.findFinishedRoomById('room-id')
    );
    await service.setHistoricalBetOverride('room-id', { winningTeamIds: ['green'] });

    const cleared = await service.setHistoricalBetOverride('room-id', { winningTeamIds: null });

    assert.equal(cleared.override, null);
    assert.equal('betOverride' in storedRanking(), false, 'xóa override hẳn, không để mảng rỗng');
    assert.deepEqual(cleared.rewards, { granted: 1, revoked: 1 });
    assert.equal(balances.get('bettorRed'), BET_WIN);
    assert.equal(balances.get('bettorGreen'), 0);
  });

  it('bet đặt sau khi chốt series vẫn không được thưởng kể cả khi admin sửa kèo', async () => {
    reset();
    const { service } = buildService(makeRoomDoc());
    // user1 bet đội xanh sau thời điểm chốt; sửa kèo cho xanh thắng cũng không được tính.
    const result = await service.setHistoricalBetOverride('room-id', { winningTeamIds: ['green'] });

    assert.deepEqual(result.rewards, { granted: 1, revoked: 0 });
    assert.equal(balances.get('user1'), undefined);
  });

  it('trận offline lưu override nhưng không đụng token', async () => {
    reset();
    const { service } = buildService(makeRoomDoc({ code: 'OFFLINE1' }));
    const result = await service.setHistoricalBetOverride('room-id', { winningTeamIds: ['green'] });

    assert.deepEqual(result.rewards, { granted: 0, revoked: 0 });
    assert.equal(ledger.size, 0);
    assert.deepEqual(result.override.winningTeamIds, ['green']);
  });

  it('chặn đội lạ, trận chưa chốt, phòng không tồn tại', async () => {
    reset();
    const { service, storedRanking } = buildService(makeRoomDoc());
    await assert.rejects(
      () => service.setHistoricalBetOverride('room-id', { winningTeamIds: ['team_ghost'] }),
      (err) => err.statusCode === 400 && /Đội không thuộc trận này: team_ghost/.test(err.message)
    );
    assert.equal(storedRanking().betOverride, undefined, 'lỗi thì không ghi gì xuống trận');

    const unfinalized = buildService(makeRoomDoc({ unfinalized: true }));
    await assert.rejects(
      () => unfinalized.service.setHistoricalBetOverride('room-id', { winningTeamIds: ['green'] }),
      (err) => err.statusCode === 400 && /chưa chốt xếp hạng/.test(err.message)
    );

    const missing = buildService(makeRoomDoc());
    missing.service.roomRepository.findFinishedRoomById = async () => null;
    await assert.rejects(
      () => missing.service.setHistoricalBetOverride('room-id', { winningTeamIds: ['green'] }),
      (err) => err.statusCode === 404
    );

    await assert.rejects(
      () => service.setHistoricalBetOverride('room-id', { winningTeamIds: 'green' }),
      (err) => err.statusCode === 400 && /mảng đội/.test(err.message)
    );
  });
});

describe('kèo sau khi sửa đi qua đúng một nguồn kết luận', () => {
  it('mọi màn đọc settlement đều thấy đội thắng mới', async () => {
    const room = makeRoomDoc();
    room.matchSummary.ranking.betOverride = {
      winningTeamIds: ['green'],
      updatedBy: 'ADMIN',
      updatedAt: 2_000,
    };
    const settlement = settlementFromSeries({
      ranking: room.matchSummary.ranking,
      teams: room.matchSummary.teams,
      config: room.config,
    });

    assert.deepEqual(settlement.winningTeamIds, ['green']);
    assert.equal(settlement.teams.find((line) => line.teamId === 'green').seriesRank, 1);
    assert.equal(settlement.teams.find((line) => line.teamId === 'red').seriesRank, 2);
    assert.match(describeBetRules(settlement), /admin đã sửa kèo/);
  });
});
