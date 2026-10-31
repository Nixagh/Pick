const test = require('node:test');
const assert = require('node:assert');
const { DEFAULT_COSMETIC_CONFIG } = require('@banpick/shared');
const { cosmeticRewardService } = require('../dist/services/cosmetics/rewardService');
const { cosmeticRepository } = require('../dist/repositories/CosmeticRepository');
const { cosmeticConfigService } = require('../dist/services/cosmetics/configService');

const balances = new Map();
const ledger = new Set();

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

const makeRoom = (overrides = {}) => ({
  code: 'ABC123',
  status: 'FINISHED',
  allPlayers: [
    { id: 'p1', userId: 'user1', displayName: 'One' },
    { id: 'p2', userId: 'user2', displayName: 'Two' },
    { id: 'b1', userId: 'bettor', displayName: 'Bettor' },
  ],
  betsLocked: true,
  betsLockedAt: 900,
  bets: [{ playerId: 'b1', displayName: 'Bettor', teamId: 'team_1', timestamp: 800 }],
  matchSummary: {
    teams: [
      {
        id: 'team_1',
        name: 'Team 1',
        totalScore: 10,
        players: [{ id: 'p1', userId: 'user1' }, { id: 'p2', userId: 'user2' }],
      },
      { id: 'team_2', name: 'Team 2', totalScore: 20, players: [{ id: 'p3', userId: 'user3' }] },
    ],
    ranking: {
      finalizedAt: 1000,
      winningTeamId: 'team_1',
      teamResults: [
        { teamId: 'team_1', teamName: 'Team 1', totalPoints: 10 },
        { teamId: 'team_2', teamName: 'Team 2', totalPoints: 20 },
      ],
    },
  },
  ...overrides,
});

test('participation reward is granted once per match', async () => {
  balances.clear();
  ledger.clear();
  const room = makeRoom();
  const first = await cosmeticRewardService.grantParticipation(room);
  const second = await cosmeticRewardService.grantParticipation(room);
  assert.equal(first, 3);
  assert.equal(second, 0);
  assert.equal(balances.get('user1'), 10);
  assert.equal(balances.get('user3'), 10);
});

test('finalized rewards: series winner and correct bettor, idempotent', async () => {
  balances.clear();
  ledger.clear();
  const room = makeRoom();
  const first = await cosmeticRewardService.grantFinalizedRewards(room);
  const second = await cosmeticRewardService.grantFinalizedRewards(room);
  assert.deepEqual(first, { winners: 2, bettors: 1 });
  assert.deepEqual(second, { winners: 0, bettors: 0 });
  assert.equal(balances.get('user1'), 20);
  assert.equal(balances.get('user2'), 20);
  assert.equal(balances.get('bettor'), 10);
});

test('bettor is still rewarded when bet was placed before ranking finalize even if host has not locked', async () => {
  balances.clear();
  ledger.clear();
  const room = makeRoom({ betsLocked: false, betsLockedAt: undefined });
  const result = await cosmeticRewardService.grantFinalizedRewards(room);
  assert.equal(result.bettors, 1);
  assert.equal(balances.get('bettor'), 10);
});

test('bet changed after ranking finalize is not rewarded', async () => {
  balances.clear();
  ledger.clear();
  const room = makeRoom();
  room.bets = [{ playerId: 'b1', displayName: 'Bettor', teamId: 'team_1', timestamp: 1100 }];
  const result = await cosmeticRewardService.grantFinalizedRewards(room);
  assert.equal(result.bettors, 0);
  assert.equal(balances.get('bettor'), undefined);
});

test('offline rooms never grant rewards', async () => {
  balances.clear();
  ledger.clear();
  const room = makeRoom({ code: 'OFF123' });
  assert.equal(await cosmeticRewardService.grantParticipation(room), 0);
  assert.deepEqual(await cosmeticRewardService.grantFinalizedRewards(room), {
    winners: 0,
    bettors: 0,
  });
});

test('draw does not grant win or bet tokens', async () => {
  balances.clear();
  ledger.clear();
  const room = makeRoom();
  room.matchSummary.ranking.winningTeamId = null;
  room.matchSummary.ranking.teamResults = [
    { teamId: 'team_1', teamName: 'Team 1', totalPoints: 15 },
    { teamId: 'team_2', teamName: 'Team 2', totalPoints: 15 },
  ];
  room.bets = [{ playerId: 'b1', displayName: 'Bettor', teamId: 'team_1', timestamp: 800 }];
  const result = await cosmeticRewardService.grantFinalizedRewards(room);
  assert.equal(result.winners, 0);
  assert.equal(result.bettors, 0);
});
