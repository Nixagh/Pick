const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  buildPlacementMap,
  buildAccountProfileStats,
  buildRivals,
} = require('../dist/services/leaderboard/placements');
const { buildBadgeStats, metricValue } = require('../dist/services/badges/stats');
const { evaluateRule } = require('../dist/services/badges/evaluator');
const { buildAccountLookup } = require('../dist/services/leaderboard/accounts');

const player = (userId, displayName, teamId, totalPoints) => ({
  playerId: userId,
  userId,
  displayName,
  teamId,
  totalPoints,
  wins: teamId === 'team_1' ? 1 : 0,
  losses: teamId === 'team_1' ? 0 : 1,
  draws: 0,
  matchesPlayed: 3,
});

const room = (id, lockedAt, winningTeamId, results) => ({
  _id: id,
  code: `R${id}`,
  matchSummary: {
    finishedAt: lockedAt,
    ranking: {
      finalizedAt: lockedAt,
      winningTeamId,
      teamResults: [
        { teamId: 'team_1', teamName: 'Team 1', totalPoints: 0, wins: 0, losses: 0, draws: 0, rank: 1 },
        { teamId: 'team_2', teamName: 'Team 2', totalPoints: 0, wins: 0, losses: 0, draws: 0, rank: 2 },
      ],
      playerResults: results,
      matches: [],
    },
  },
});

const accounts = [
  { id: 'u-a', username: 'a', displayName: 'Alpha', score: 10 },
  { id: 'u-b', username: 'b', displayName: 'Bravo', score: 12 },
  { id: 'u-c', username: 'c', displayName: 'Charlie', score: 8 },
  { id: 'u-d', username: 'd', displayName: 'Delta', score: 9 },
];

describe('Hồ sơ placement và đối đầu', () => {
  const rooms = [
    room('1', 1000, 'team_1', [
      player('u-a', 'Alpha', 'team_1', 5),
      player('u-b', 'Bravo', 'team_1', 6),
      player('u-c', 'Charlie', 'team_2', 7),
      player('u-d', 'Delta', 'team_2', 8),
    ]),
    room('2', 2000, 'team_1', [
      player('u-a', 'Alpha', 'team_2', 7),
      player('u-b', 'Bravo', 'team_2', 6),
      player('u-c', 'Charlie', 'team_1', 5),
      player('u-d', 'Delta', 'team_1', 8),
    ]),
  ];

  it('xếp hạng trong trận, top 3, chuỗi thắng và form', () => {
    const placements = buildPlacementMap(rooms);
    const profile = buildAccountProfileStats(placements, 'u-a');

    assert.equal(profile.totalMatches, 2);
    assert.equal(profile.top3Count, 2);
    assert.equal(profile.avgPlacement, 2);
    assert.equal(profile.bestPlacement, 1);
    assert.equal(profile.worstPlacement, 3);
    assert.equal(profile.winRate, 0.5);
    assert.equal(profile.currentWinStreak, 0);
    assert.equal(profile.longestWinStreak, 1);
    assert.equal(profile.form.length, 2);
    assert.equal(profile.form[0].placement, 3);
  });

  it('đối đầu cùng đội/khác đội đúng', () => {
    const lookup = buildAccountLookup(accounts);
    const rivals = buildRivals(
      rooms,
      new Map([...lookup.byId].map(([id, entry]) => [id, entry])),
      'u-a',
      10
    );
    const bravo = rivals.find((rival) => rival.opponentId === 'u-b');
    const charlie = rivals.find((rival) => rival.opponentId === 'u-c');

    assert.equal(bravo.matches, 2);
    assert.equal(bravo.together, 2);
    assert.equal(bravo.against, 0);
    assert.equal(charlie.matches, 2);
    assert.equal(charlie.against, 2);
    assert.equal(charlie.wins, 1);
    assert.equal(charlie.losses, 1);
  });

  it('badge metric placement dùng đúng thống kê', () => {
    const lookup = buildAccountLookup(accounts);
    const entries = buildBadgeStats(rooms, lookup);
    const alpha = entries.find((entry) => entry.userId === 'u-a');
    const rule = {
      type: 'THRESHOLD',
      metric: 'top3Count',
      comparator: 'GTE',
      value: 2,
      window: { kind: 'ALL_TIME' },
    };
    const value = metricValue(alpha, rule, { matchMinPoints: new Map() });
    assert.equal(value.value, 2);
    const candidates = evaluateRule(rule, entries, {
      limit: null,
      tiePolicy: 'ALL_TIED',
      tieBreak: 'DISPLAY_NAME',
    });
    assert.ok(candidates.some((candidate) => candidate.userId === 'u-a'));
  });

  it('badge metric ngoại trang hoạt động trên entry thủ công', () => {
    const entries = [
      {
        userId: 'u-a',
        displayName: 'Alpha',
        score: 10,
        matches: [],
        cosmetics: {
          ownedCount: 27,
          categoryCount: 4,
          legendaryPlusCount: 1,
          mythicPlusCount: 0,
          gachaPulls: 30,
          equippedSlots: 5,
        },
      },
      {
        userId: 'u-b',
        displayName: 'Bravo',
        score: 12,
        matches: [],
        cosmetics: {
          ownedCount: 3,
          categoryCount: 1,
          legendaryPlusCount: 0,
          mythicPlusCount: 0,
          gachaPulls: 2,
          equippedSlots: 1,
        },
      },
    ];
    const rule = {
      type: 'THRESHOLD',
      metric: 'cosmeticOwnedCount',
      comparator: 'GTE',
      value: 25,
      window: { kind: 'ALL_TIME' },
    };
    const candidates = evaluateRule(rule, entries, {
      limit: null,
      tiePolicy: 'ALL_TIED',
      tieBreak: 'DISPLAY_NAME',
    });
    assert.deepEqual(candidates.map((candidate) => candidate.userId), ['u-a']);

    const loadoutRule = {
      type: 'THRESHOLD',
      metric: 'equippedCosmeticSlots',
      comparator: 'GTE',
      value: 5,
      window: { kind: 'ALL_TIME' },
    };
    const loadout = evaluateRule(loadoutRule, entries, {
      limit: null,
      tiePolicy: 'ALL_TIED',
      tieBreak: 'DISPLAY_NAME',
    });
    assert.equal(loadout[0].userId, 'u-a');
  });
});
