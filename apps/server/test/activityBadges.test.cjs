const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { buildBadgeActivity } = require('../dist/services/badges/activityStats');
const { buildMetricContext, metricValue } = require('../dist/services/badges/stats');
const { evaluateRule } = require('../dist/services/badges/evaluator');

const finishedRanking = (team1Points, team2Points) => ({
  finalizedAt: 1_700_000_000_000,
  teamResults: [
    { teamId: 'team_1', teamName: 'Một', totalPoints: team1Points, rank: 1 },
    { teamId: 'team_2', teamName: 'Hai', totalPoints: team2Points, rank: 2 },
  ],
});

const roomWithBets = (bets, teamPoints = [1, 3]) => ({
  code: 'BET001',
  betsLocked: true,
  bets,
  teams: [
    { id: 'team_1', name: 'Một', totalScore: 10 },
    { id: 'team_2', name: 'Hai', totalScore: 10 },
  ],
  players: [
    { id: 'p1', userId: 'u1' },
    { id: 'p2', userId: 'u2' },
    { id: 'p3', userId: 'u3' },
  ],
  captains: [
    { playerId: 'p1', teamIndex: 1 },
    { playerId: 'p2', teamIndex: 2 },
  ],
  matchSummary: {
    finishedAt: 1_700_000_000_000,
    ranking: finishedRanking(teamPoints[0], teamPoints[1]),
  },
});

describe('Huy hiệu hoạt động: kèo, minigame, tộc/hệ', () => {
  it('đếm kèo đã chốt và quy về tài khoản', () => {
    const activity = buildBadgeActivity([
      roomWithBets([
        { playerId: 'p1', userId: 'u1', teamId: 'team_1', timestamp: 1 },
        { playerId: 'p2', userId: 'u2', teamId: 'team_2', timestamp: 1 },
        { playerId: 'p3', teamId: 'team_1', timestamp: 1 },
      ]),
    ]);

    // Hai đội MMR bằng nhau, điểm thấp hơn thắng -> team_1 thắng.
    assert.deepEqual(
      {
        betCount: activity.get('u1').betCount,
        betWins: activity.get('u1').betWins,
        betWinRate: activity.get('u1').betWins / activity.get('u1').betCount,
      },
      { betCount: 1, betWins: 1, betWinRate: 1 }
    );
    assert.equal(activity.get('u2').betWins, 0);
    // Kèo của bản ghi cũ không có userId không được tính cho ai.
    assert.equal(activity.has('u3'), false);
    assert.equal(activity.size, 2);
  });

  it('kèo hòa không tính là thắng', () => {
    const activity = buildBadgeActivity([
      roomWithBets(
        [
          { playerId: 'p1', userId: 'u1', teamId: 'team_1', timestamp: 1 },
          { playerId: 'p2', userId: 'u2', teamId: 'team_2', timestamp: 1 },
        ],
        [2, 2]
      ),
    ]);

    assert.equal(activity.get('u1').betCount, 1);
    assert.equal(activity.get('u1').betWins, 0);
    assert.equal(activity.get('u1').betDraws, 1);
  });

  it('chưa chốt ranking thì kèo không được tính', () => {
    const room = roomWithBets([{ playerId: 'p1', userId: 'u1', teamId: 'team_1', timestamp: 1 }]);
    room.matchSummary.ranking = { teamResults: [] };

    assert.equal(buildBadgeActivity([room]).size, 0);
  });

  it('đếm phiên minigame đã chơi và phiên thắng', () => {
    const room = roomWithBets([]);
    room.matchSummary.minigames = [
      {
        game: 'MATH',
        context: 'FIRST_PICK',
        winnerTeamIndex: 0,
        winnerPlayerId: 'p1',
        winnerUserId: 'u1',
        finishedAt: 1,
        entries: [
          { playerId: 'p1', userId: 'u1', teamIndex: 0, score: 3, elapsedMs: 1000 },
          { playerId: 'p2', userId: 'u2', teamIndex: 1, score: 1, elapsedMs: 2000 },
        ],
      },
      {
        game: 'TUG',
        context: 'PICK',
        winnerTeamIndex: 1,
        winnerPlayerId: 'p2',
        winnerUserId: 'u2',
        finishedAt: 2,
        entries: [
          { playerId: 'p1', userId: 'u1', teamIndex: 0, score: 5, elapsedMs: 1000 },
          { playerId: 'p2', userId: 'u2', teamIndex: 1, score: 50, elapsedMs: 1000 },
        ],
      },
    ];

    const activity = buildBadgeActivity([room]);
    assert.equal(activity.get('u1').minigamePlays, 2);
    assert.equal(activity.get('u1').minigameWins, 1);
    assert.equal(activity.get('u2').minigamePlays, 2);
    assert.equal(activity.get('u2').minigameWins, 1);
  });

  it('đếm tộc/hệ đội trưởng đã chọn và số lượng khác biệt', () => {
    const room = roomWithBets([]);
    room.matchSummary.clanResults = [
      { rollNumber: 1, clanIds: ['warlock', 'knight', 'wizard'], teamClanIds: ['warlock', 'knight'], rolledAt: 1 },
      { rollNumber: 2, clanIds: ['warlock', 'druid'], teamClanIds: ['warlock', 'druid'], rolledAt: 2 },
      // Host pick: không có teamClanIds nên không tính cho đội trưởng nào.
      { rollNumber: 3, clanIds: ['elf', 'orc', 'demon'], rolledAt: 3 },
    ];

    const activity = buildBadgeActivity([room]);
    assert.equal(activity.get('u1').clanPickCount, 2);
    assert.equal(activity.get('u1').clanVariety, 1);
    assert.equal(activity.get('u2').clanPickCount, 2);
    assert.equal(activity.get('u2').clanVariety, 2);
  });

  it('metric tỉ lệ kèo đúng cần đủ mẫu trước khi trao', () => {
    const entries = [
      { userId: 'u1', displayName: 'Thử 1', score: 10, matches: [], activity: { betCount: 1, betWins: 1, betDraws: 0, minigamePlays: 0, minigameWins: 0, clanPickCount: 0, clanVariety: 0 } },
      { userId: 'u2', displayName: 'Thử 2', score: 10, matches: [], activity: { betCount: 20, betWins: 12, betDraws: 1, minigamePlays: 0, minigameWins: 0, clanPickCount: 0, clanVariety: 0 } },
    ];
    const rule = {
      type: 'THRESHOLD',
      metric: 'betWinRate',
      comparator: 'GTE',
      value: 0.6,
      window: { kind: 'ALL_TIME' },
      minSample: 20,
    };

    assert.equal(metricValue(entries[0], rule, buildMetricContext(entries)).value, 1);
    const candidates = evaluateRule(
      rule,
      entries,
      { limit: null, tiePolicy: 'ALL_TIED', tieBreak: 'DISPLAY_NAME' }
    );

    assert.deepEqual(candidates.map((candidate) => candidate.userId), ['u2']);
  });
});
