const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { buildBadgeActivity } = require('../dist/services/badges/activityStats');
const { buildBadgeStats, buildMetricContext, metricValue } = require('../dist/services/badges/stats');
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

describe('Cửa sổ N trận gần nhất áp cho cả metric hạng và hoạt động', () => {
  const activityRoom = (code, finalizedAt, betTeamId, minigameWinnerUserId) => ({
    code,
    betsLocked: true,
    bets: [{ playerId: 'p1', userId: 'u1', teamId: betTeamId, timestamp: 1 }],
    teams: [
      { id: 'team_1', name: 'Một', totalScore: 10 },
      { id: 'team_2', name: 'Hai', totalScore: 10 },
    ],
    players: [{ id: 'p1', userId: 'u1' }],
    captains: [{ playerId: 'p1', teamIndex: 1 }],
    matchSummary: {
      finishedAt: finalizedAt,
      ranking: {
        finalizedAt,
        teamResults: [
          { teamId: 'team_1', teamName: 'Một', totalPoints: 1, rank: 1 },
          { teamId: 'team_2', teamName: 'Hai', totalPoints: 3, rank: 2 },
        ],
      },
      minigames: [
        {
          game: 'MATH',
          context: 'FIRST_PICK',
          winnerTeamIndex: 0,
          winnerPlayerId: 'p1',
          winnerUserId: minigameWinnerUserId,
          finishedAt: 1,
          entries: [{ playerId: 'p1', userId: 'u1', teamIndex: 0, score: 1, elapsedMs: 1000 }],
        },
      ],
    },
  });

  it('betCount/betWins/minigameWins cắt đúng N trận gần nhất', () => {
    const rooms = [
      // Trận cũ: kèo vào team_2 (thua), thắng minigame.
      activityRoom('OLD001', 1_700_000_000_000, 'team_2', 'u1'),
      // Trận mới: kèo vào team_1 (thắng), thua minigame.
      activityRoom('NEW001', 1_700_000_100_000, 'team_1', 'other'),
    ];
    const activity = buildBadgeActivity(rooms);
    const entry = {
      userId: 'u1',
      displayName: 'Một',
      score: 10,
      matches: [],
      activity: activity.get('u1'),
    };
    const context = buildMetricContext([entry]);
    const allTime = (metric) =>
      metricValue(entry, { type: 'THRESHOLD', metric, comparator: 'GTE', value: 0, window: { kind: 'ALL_TIME' } }, context);
    const lastOne = (metric) =>
      metricValue(entry, { type: 'THRESHOLD', metric, comparator: 'GTE', value: 0, window: { kind: 'LAST_N', size: 1 } }, context);

    assert.deepEqual(
      [allTime('betCount').value, allTime('betWins').value, allTime('minigameWins').value],
      [2, 1, 1]
    );
    assert.deepEqual(
      [lastOne('betCount').value, lastOne('betWins').value, lastOne('minigameWins').value],
      [1, 1, 0]
    );
    assert.equal(lastOne('betCount').sample, 1);
  });

  it('avgPlacement/top3Count cắt đúng N trận gần nhất', () => {
    const placementRoom = (code, finalizedAt, myPoints, otherPoints) => ({
      code,
      teams: [
        { id: 'team_1', name: 'Một' },
        { id: 'team_2', name: 'Hai' },
      ],
      matchSummary: {
        ranking: {
          finalizedAt,
          teamResults: [
            { teamId: 'team_1', totalPoints: 1, rank: 1 },
            { teamId: 'team_2', totalPoints: 3, rank: 2 },
          ],
          playerResults: [
            { userId: 'u1', teamId: 'team_1', displayName: 'Một', totalPoints: myPoints, matchesPlayed: 3 },
            { userId: 'u2', teamId: 'team_2', displayName: 'Hai', totalPoints: otherPoints, matchesPlayed: 3 },
          ],
        },
      },
    });
    const accounts = {
      byId: new Map([
        ['u1', { id: 'u1', displayName: 'Một' }],
        ['u2', { id: 'u2', displayName: 'Hai' }],
      ]),
      byName: new Map(),
    };
    const entries = buildBadgeStats(
      [
        // Trận cũ: u1 hạng 2 (điểm cao hơn), trận mới: hạng 1.
        placementRoom('OLD002', 1_700_000_000_000, 10, 5),
        placementRoom('NEW002', 1_700_000_100_000, 3, 9),
      ],
      accounts
    );
    const entry = entries.find((row) => row.userId === 'u1');
    const context = buildMetricContext(entries);

    const allTime = metricValue(
      entry,
      { type: 'THRESHOLD', metric: 'avgPlacement', comparator: 'LTE', value: 10, window: { kind: 'ALL_TIME' } },
      context
    );
    const lastOne = metricValue(
      entry,
      { type: 'THRESHOLD', metric: 'avgPlacement', comparator: 'LTE', value: 10, window: { kind: 'LAST_N', size: 1 } },
      context
    );

    assert.equal(allTime.value, 1.5);
    assert.equal(lastOne.value, 1);
    assert.equal(lastOne.sample, 1);
  });
});

describe('Chỉ số mở rộng: kỷ lục minigame, vai trò, tộc lặp lại', () => {
  const valueOf = (entry, metric) =>
    metricValue(
      entry,
      { type: 'THRESHOLD', metric, comparator: 'GTE', value: 0, window: { kind: 'ALL_TIME' } },
      buildMetricContext([entry])
    ).value;

  it('lấy kỷ lục tốt nhất theo hướng của từng trò', () => {
    const room = roomWithBets([]);
    room.hostId = 'p1';
    room.matchSummary.minigames = [
      { game: 'REACTION', context: 'PICK', winnerUserId: 'u1', entries: [{ playerId: 'p1', userId: 'u1', score: 1, elapsedMs: 420 }] },
      { game: 'REACTION', context: 'PICK', winnerUserId: 'u2', entries: [{ playerId: 'p1', userId: 'u1', score: 1, elapsedMs: 380 }] },
      { game: 'STOP_BAR', context: 'FIRST_PICK', winnerUserId: 'u2', entries: [{ playerId: 'p1', userId: 'u1', score: 7, elapsedMs: 1000 }] },
      { game: 'TUG', context: 'FIRST_PICK', winnerUserId: 'u2', entries: [{ playerId: 'p1', userId: 'u1', score: 55, elapsedMs: 1000 }] },
    ];
    room.matchSummary.clanResults = [
      { rollNumber: 1, clanIds: ['a', 'b'], teamClanIds: ['a', 'b'] },
      { rollNumber: 2, clanIds: ['a', 'c'], teamClanIds: ['a', 'c'] },
    ];

    const activity = buildBadgeActivity([room]).get('u1');
    const entry = { userId: 'u1', displayName: 'Một', score: 10, matches: [], activity };

    assert.equal(valueOf(entry, 'reactionBestMs'), 380);
    assert.equal(valueOf(entry, 'tugBestScore'), 55);
    assert.equal(valueOf(entry, 'stopBarBestError'), 7);
    assert.equal(valueOf(entry, 'minigameWinRate'), 0.25);
    assert.equal(valueOf(entry, 'captainCount'), 1);
    assert.equal(valueOf(entry, 'hostCount'), 1);
    assert.equal(valueOf(entry, 'clanRepeatMax'), 2);
  });

  it('người chưa chơi minigame không thắng kỷ lục nhờ giá trị 0', () => {
    const played = {
      userId: 'u1',
      displayName: 'Đã chơi',
      score: 1,
      matches: [],
      activity: {
        betCount: 0, betWins: 0, betDraws: 0, minigamePlays: 1, minigameWins: 0,
        clanPickCount: 0, clanVariety: 0,
        records: [{
          matchKey: 'r1', lockedAt: 1, bets: 0, betWins: 0, betDraws: 0,
          minigames: [{ game: 'REACTION', context: 'PICK', won: false, score: 1, elapsedMs: 400 }],
          clanPicks: [], isCaptain: false, isHost: false, teamCount: 2,
        }],
      },
    };
    const never = { userId: 'u2', displayName: 'Chưa chơi', score: 1, matches: [] };
    const rule = {
      type: 'TOP_METRIC',
      metric: 'reactionBestMs',
      order: 'ASC',
      window: { kind: 'ALL_TIME' },
    };

    const candidates = evaluateRule(rule, [played, never], {
      limit: 1,
      tiePolicy: 'ALL_TIED',
      tieBreak: 'DISPLAY_NAME',
    });

    assert.deepEqual(candidates.map((candidate) => candidate.userId), ['u1']);
  });
});

describe('Bộ lọc chiều', () => {
  const valueOf = (entry, rule) =>
    metricValue(
      entry,
      { type: 'THRESHOLD', comparator: 'GTE', value: -100, window: { kind: 'ALL_TIME' }, ...rule },
      buildMetricContext([entry])
    ).value;

  it('lọc trận theo vai trò và số đội', () => {
    const entry = {
      userId: 'u1',
      displayName: 'Một',
      score: 1,
      matches: [
        { matchKey: 'm1', rounds: 3, points: 1, result: 'WIN', lockedAt: 3, isCaptain: true, teamCount: 2 },
        { matchKey: 'm2', rounds: 3, points: 5, result: 'LOSS', lockedAt: 2, isCaptain: false, teamCount: 2 },
        { matchKey: 'm3', rounds: 3, points: 2, result: 'WIN', lockedAt: 1, isCaptain: true, teamCount: 4 },
      ],
    };

    assert.equal(valueOf(entry, { metric: 'wins' }), 2);
    assert.equal(valueOf(entry, { metric: 'wins', filters: { role: 'CAPTAIN' } }), 2);
    assert.equal(valueOf(entry, { metric: 'wins', filters: { role: 'MEMBER' } }), 0);
    assert.equal(valueOf(entry, { metric: 'losses', filters: { role: 'MEMBER' } }), 1);
    assert.equal(valueOf(entry, { metric: 'wins', filters: { teamCount: 4 } }), 1);
    assert.equal(
      metricValue(
        entry,
        { type: 'THRESHOLD', metric: 'wins', comparator: 'GTE', value: 0, window: { kind: 'ALL_TIME' }, filters: { role: 'CAPTAIN' } },
        buildMetricContext([entry])
      ).sample,
      2
    );
  });

  it('lọc hoạt động theo trò, bối cảnh, tộc/hệ, vai trò và kết quả kèo', () => {
    const room = roomWithBets([
      { playerId: 'p1', userId: 'u1', teamId: 'team_1', timestamp: 1 },
      { playerId: 'p2', userId: 'u2', teamId: 'team_2', timestamp: 1 },
    ]);
    room.hostId = 'p1';
    room.matchSummary.minigames = [
      { game: 'REACTION', context: 'PICK', winnerUserId: 'u1', entries: [{ playerId: 'p1', userId: 'u1', score: 1, elapsedMs: 400 }] },
      { game: 'REACTION', context: 'FIRST_PICK', winnerUserId: 'u2', entries: [{ playerId: 'p1', userId: 'u1', score: 1, elapsedMs: 450 }] },
      { game: 'TUG', context: 'PICK', winnerUserId: 'u1', entries: [{ playerId: 'p1', userId: 'u1', score: 30, elapsedMs: 1000 }] },
    ];
    room.matchSummary.clanResults = [
      { rollNumber: 1, clanIds: ['a', 'b'], teamClanIds: ['a', 'b'] },
      { rollNumber: 2, clanIds: ['a', 'c'], teamClanIds: ['a', 'c'] },
    ];

    const activity = buildBadgeActivity([room]);
    const u1 = { userId: 'u1', displayName: 'Một', score: 1, matches: [], activity: activity.get('u1') };
    const u2 = { userId: 'u2', displayName: 'Hai', score: 1, matches: [], activity: activity.get('u2') };

    assert.equal(valueOf(u1, { metric: 'minigamePlays', filters: { minigame: 'REACTION' } }), 2);
    assert.equal(valueOf(u1, { metric: 'minigameWins', filters: { minigameContext: 'PICK' } }), 2);
    assert.equal(valueOf(u1, { metric: 'minigamePlays', filters: { minigameContext: 'FIRST_PICK' } }), 1);
    assert.equal(valueOf(u1, { metric: 'clanPickCount', filters: { clanId: 'a' } }), 2);
    assert.equal(valueOf(u1, { metric: 'clanRepeatMax', filters: { clanId: 'c' } }), 0);
    assert.equal(valueOf(u1, { metric: 'captainCount', filters: { role: 'CAPTAIN' } }), 1);
    assert.equal(valueOf(u1, { metric: 'captainCount', filters: { role: 'MEMBER' } }), 0);
    assert.equal(valueOf(u1, { metric: 'hostCount', filters: { role: 'HOST' } }), 1);
    // team_1 thắng nên u1 thắng kèo, u2 thua kèo.
    assert.equal(valueOf(u1, { metric: 'betCount', filters: { betOutcome: 'WIN' } }), 1);
    assert.equal(valueOf(u1, { metric: 'betCount', filters: { betOutcome: 'LOSS' } }), 0);
    assert.equal(valueOf(u2, { metric: 'betCount', filters: { betOutcome: 'LOSS' } }), 1);
  });
});
