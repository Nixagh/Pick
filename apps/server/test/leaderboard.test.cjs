const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  buildAccountLookup,
  buildAccountStats,
  buildCheatSheet,
  buildLeaderboard,
  buildLeaderboardView,
  collectSeriesRecords,
  computeAchievementBadges,
} = require('../dist/services/leaderboard');

const user = (id, displayName, extra = {}) => ({
  id,
  username: extra.username || displayName.toLowerCase().replace(/\s+/g, ''),
  displayName,
  avatarUrl: extra.avatarUrl,
  manualRanking: extra.manualRanking,
});

const entry = (playerId, displayName, teamId, placement, userId) => ({
  playerId,
  userId,
  displayName,
  teamId,
  placement,
});

const teamResult = (teamId, totalPoints, result) => ({
  teamId,
  teamName: teamId,
  totalPoints,
  rank: result === 'WIN' ? 1 : 2,
  result,
});

const lockedRound = (roundNumber, entries, lockedAt, teamResults) => ({
  roundNumber,
  status: 'LOCKED',
  entries,
  teamResults: teamResults || [],
  updatedAt: lockedAt,
  lockedAt,
});

const room = ({ id = 'room-1', code = 'ABC123', rounds, finishedAt = 5000, ranking = {} }) => ({
  _id: id,
  code,
  matchSummary: {
    finishedAt,
    ranking: { matches: rounds, ...ranking },
  },
});

const seriesRoom = ({ id, code, displayName, userId, points, result, lockedAt }) => ({
  _id: id,
  code,
  matchSummary: {
    finishedAt: lockedAt,
    ranking: {
      finalizedAt: lockedAt,
      winningTeamId: result === 'WIN' ? 'team_1' : result === 'LOSS' ? 'team_2' : null,
      teamResults: [
        { teamId: 'team_1', teamName: 'Team 1', totalPoints: 0, wins: 0, losses: 0, draws: 0, rank: 1 },
        { teamId: 'team_2', teamName: 'Team 2', totalPoints: 0, wins: 0, losses: 0, draws: 0, rank: 2 },
      ],
      matches: [1, 2, 3].map((roundNumber) =>
        lockedRound(roundNumber, [], lockedAt - (3 - roundNumber))
      ),
      playerResults: [
        {
          playerId: displayName,
          userId,
          displayName,
          teamId: 'team_1',
          totalPoints: points,
          wins: result === 'WIN' ? 3 : 0,
          losses: result === 'LOSS' ? 3 : 0,
          draws: result === 'DRAW' ? 3 : 0,
          matchesPlayed: 3,
        },
      ],
    },
  },
});

const buildThreeRoundRoom = () => {
  const players = ['An', 'Bình', 'Chi', 'Dũng'];
  const makeEntries = (placements) => [
    entry('p1', players[0], 'team_1', placements[0]),
    entry('p2', players[1], 'team_1', placements[1]),
    entry('p3', players[2], 'team_2', placements[2]),
    entry('p4', players[3], 'team_2', placements[3]),
  ];

  return room({
    rounds: [
      lockedRound(1, makeEntries([1, 2, 3, 4]), 100, [
        teamResult('team_1', 3, 'WIN'),
        teamResult('team_2', 7, 'LOSS'),
      ]),
      lockedRound(2, makeEntries([2, 1, 4, 3]), 200, [
        teamResult('team_1', 3, 'WIN'),
        teamResult('team_2', 7, 'LOSS'),
      ]),
      lockedRound(3, makeEntries([1, 2, 3, 4]), 300, [
        teamResult('team_1', 3, 'WIN'),
        teamResult('team_2', 7, 'LOSS'),
      ]),
    ],
  });
};

describe('leaderboard: một phòng = một trận', () => {
  it('cộng 3 đợt đã khóa thành một trận duy nhất', () => {
    const records = collectSeriesRecords([buildThreeRoundRoom()]);
    const an = records.find((record) => record.displayName === 'An');

    assert.equal(records.length, 4);
    assert.equal(an.points, 4);
    assert.equal(an.rounds, 3);
    assert.equal(an.result, 'WIN');
    assert.equal(an.lockedAt, 300);

    const accounts = buildAccountLookup([
      user('u1', 'An'),
      user('u2', 'Bình'),
      user('u3', 'Chi'),
      user('u4', 'Dũng'),
    ]);
    const leaderboard = buildLeaderboard([buildThreeRoundRoom()], accounts, 5, 50);
    const anEntry = leaderboard.find((player) => player.displayName === 'An');

    assert.equal(anEntry.windowMatches, 1);
    assert.equal(anEntry.totalMatches, 1);
    assert.equal(anEntry.avgPoints, 4);
    assert.equal(anEntry.wins, 1);
    assert.equal(anEntry.losses, 0);
  });

  it('bỏ qua phòng chưa khóa đủ 3 đợt', () => {
    const partial = buildThreeRoundRoom();
    partial.matchSummary.ranking.matches = partial.matchSummary.ranking.matches.slice(0, 2);

    assert.deepEqual(collectSeriesRecords([partial]), []);
  });

  it('ưu tiên playerResults đã chốt của cả series', () => {
    const finalRoom = seriesRoom({
      id: 'room-9',
      code: 'XYZ999',
      displayName: 'An',
      points: 7,
      result: 'LOSS',
      lockedAt: 900,
    });
    finalRoom.matchSummary.ranking.matches[0].entries = [
      entry('p1', 'An', 'team_1', 1),
      entry('p2', 'Bình', 'team_2', 2),
    ];

    const records = collectSeriesRecords([finalRoom]);

    assert.equal(records.length, 1);
    assert.equal(records[0].points, 7);
    assert.equal(records[0].rounds, 3);
    assert.equal(records[0].result, 'LOSS');
  });
});

describe('leaderboard: chỉ tài khoản', () => {
  it('loại người chơi không có tài khoản khỏi bảng xếp hạng', () => {
    const accounts = buildAccountLookup([user('u1', 'An')]);
    const leaderboard = buildLeaderboard([buildThreeRoundRoom()], accounts, 5, 50);

    assert.equal(leaderboard.length, 1);
    assert.equal(leaderboard[0].displayName, 'An');
  });

  it('giữ trận đúng tài khoản sau khi đổi tên hiển thị', () => {
    const renamed = buildThreeRoundRoom();
    for (const match of renamed.matchSummary.ranking.matches) {
      for (const matchEntry of match.entries) {
        if (matchEntry.playerId === 'p1') matchEntry.userId = 'u1';
      }
    }

    const accounts = buildAccountLookup([user('u1', 'An Mới')]);
    const leaderboard = buildLeaderboard([renamed], accounts, 5, 50);

    assert.equal(leaderboard.length, 1);
    assert.equal(leaderboard[0].userId, 'u1');
    assert.equal(leaderboard[0].displayName, 'An Mới');
    assert.equal(leaderboard[0].totalMatches, 1);
  });

  it('không đoán tài khoản khi hai tài khoản trùng tên hiển thị', () => {
    const accounts = buildAccountLookup([user('u1', 'An'), user('u2', 'An')]);
    const leaderboard = buildLeaderboard([buildThreeRoundRoom()], accounts, 5, 50);

    assert.equal(leaderboard.length, 0);
  });
});

describe('leaderboard: điểm nhập tay', () => {
  const manualAccount = (manualRanking) =>
    buildAccountLookup([
      user('u1', 'An', {
        manualRanking: { wins: 6, losses: 2, draws: 1, points: [8, 9, 10], ...manualRanking },
      }),
    ]);

  it('dùng W/L/D và điểm 5 trận thủ công khi chưa có trận thật', () => {
    const leaderboard = buildLeaderboard([], manualAccount(), 5, 50);

    assert.equal(leaderboard.length, 1);
    assert.equal(leaderboard[0].avgPoints, 9);
    assert.equal(leaderboard[0].windowMatches, 3);
    assert.equal(leaderboard[0].totalMatches, 9);
    assert.equal(leaderboard[0].wins, 6);
    assert.equal(leaderboard[0].losses, 2);
    assert.equal(leaderboard[0].draws, 1);
    assert.equal(leaderboard[0].manualMatches, 9);
    assert.equal(leaderboard[0].provisional, true);
  });

  it('trận thật mới dần thay thế điểm thủ công trong cửa sổ 5 trận', () => {
    const rooms = [1, 2, 3, 4].map((index) =>
      seriesRoom({
        id: `room-${index}`,
        code: `R00${index}`,
        displayName: 'An',
        points: 3,
        result: 'WIN',
        lockedAt: index * 1000,
      })
    );

    const leaderboard = buildLeaderboard(rooms, manualAccount(), 5, 50);
    const an = leaderboard[0];

    // 4 trận thật + 1 điểm thủ công mới nhất = (4 * 3 + 8) / 5
    assert.equal(an.avgPoints, 4);
    assert.equal(an.windowMatches, 5);
    assert.equal(an.totalMatches, 13);
    assert.equal(an.wins, 10);
    assert.equal(an.lastMatchAt, 4000);
  });

  it('điểm thủ công rời hẳn cửa sổ khi đã có đủ 5 trận thật', () => {
    const rooms = [1, 2, 3, 4, 5].map((index) =>
      seriesRoom({
        id: `room-${index}`,
        code: `R00${index}`,
        displayName: 'An',
        points: 3,
        result: 'WIN',
        lockedAt: index * 1000,
      })
    );

    const leaderboard = buildLeaderboard(rooms, manualAccount(), 5, 50);
    const an = leaderboard[0];

    assert.equal(an.avgPoints, 3);
    assert.equal(an.windowMatches, 5);
    assert.equal(an.totalMatches, 14);
    assert.equal(an.wins, 11);
  });

  it('tài khoản cũng nhận điểm thủ công', () => {
    const accounts = manualAccount();
    const account = accounts.byId.get('u1');
    const stats = buildAccountStats([], account, accounts, 5);

    assert.equal(stats.avgPoints, 9);
    assert.equal(stats.totalMatches, 9);
    assert.equal(stats.manualMatches, 9);
    assert.equal(stats.recentMatches.length, 3);
    assert.equal(stats.recentMatches.every((match) => match.manual), true);
  });

  it('vẫn khớp trận theo tên khi bản ghi thiếu userId', () => {
    const accounts = buildAccountLookup([user('u1', 'An')]);
    const stats = buildAccountStats([buildThreeRoundRoom()], accounts.byId.get('u1'), accounts, 5);

    assert.equal(stats.totalMatches, 1);
    assert.equal(stats.avgPoints, 4);
    assert.equal(stats.recentMatches.length, 1);
  });
});

describe('cheat sheet: lưới trận theo tài khoản', () => {
  const fourAccounts = () =>
    buildAccountLookup([
      user('u1', 'An'),
      user('u2', 'Bình'),
      user('u3', 'Chi'),
      user('u4', 'Dũng'),
    ]);

  const cheatRoom = ({ id, code, lockedAt, sums }) => ({
    _id: id,
    code,
    createdAt: lockedAt,
    matchSummary: {
      finishedAt: lockedAt,
      ranking: {
        finalizedAt: lockedAt,
        matches: sums.map((sum, index) =>
          lockedRound(
            index + 1,
            [
              entry('p1', 'An', 'team_1', 1),
              entry('p2', 'Bình', 'team_1', 2),
              entry('p3', 'Chi', 'team_2', 3),
              entry('p4', 'Dũng', 'team_2', sum),
            ],
            lockedAt - (2 - index)
          )
        ),
      },
    },
  });

  it('trả placement từng game và tổng của trận', () => {
    const sheet = buildCheatSheet([buildThreeRoundRoom()], fourAccounts(), { limit: 5 });

    assert.equal(sheet.matches.length, 1);
    assert.deepEqual(
      sheet.matches[0].rounds.map((round) => round.roundNumber),
      [1, 2, 3]
    );
    assert.deepEqual(sheet.matches[0].rounds[0].placements, {
      u1: 1,
      u2: 2,
      u3: 3,
      u4: 4,
    });
    assert.equal(sheet.matches[0].rounds[1].placements.u1, 2);
    assert.equal(sheet.matches[0].finishedAt, 300);
  });

  it('hiển thị đủ tài khoản tham gia với điểm trung bình của trận', () => {
    const sheet = buildCheatSheet([buildThreeRoundRoom()], fourAccounts(), { limit: 5 });

    assert.equal(sheet.players.length, 4);
    const an = sheet.players[0];
    assert.equal(an.displayName, 'An');
    assert.equal(an.avgPoints, 4);
    assert.equal(an.windowMatches, 1);
  });

  it('đưa tài khoản chưa có dữ liệu xuống cuối', () => {
    const accounts = buildAccountLookup([user('u1', 'An'), user('u9', 'Zed')]);
    const sheet = buildCheatSheet([buildThreeRoundRoom()], accounts, { limit: 5 });

    assert.equal(sheet.players.length, 2);
    assert.equal(sheet.players[0].displayName, 'An');
    assert.equal(sheet.players[1].displayName, 'Zed');
    assert.equal(sheet.players[1].windowMatches, 0);
    assert.equal(sheet.players[1].avgPoints, 0);
  });

  it('bỏ phòng chưa khóa đủ 3 đợt khỏi lưới nhưng vẫn giữ tài khoản', () => {
    const partial = buildThreeRoundRoom();
    partial.matchSummary.ranking.matches = partial.matchSummary.ranking.matches.slice(0, 2);

    const sheet = buildCheatSheet([partial], fourAccounts(), { limit: 5 });

    assert.equal(sheet.matches.length, 0);
    assert.equal(sheet.players.length, 4);
    assert.equal(sheet.players.every((player) => player.windowMatches === 0), true);
  });

  it('lọc ngày chỉ đổi cột trận, không đổi điểm trung bình', () => {
    const rooms = [1, 2, 3, 4, 5, 6].map((index) =>
      cheatRoom({
        id: `room-${index}`,
        code: `R00${index}`,
        lockedAt: index * 1000,
        sums: [1, 1, index === 6 ? 3 : 1],
      })
    );
    const accounts = buildAccountLookup([user('u1', 'An')]);

    const all = buildCheatSheet(rooms, accounts, { limit: 5 });
    const filtered = buildCheatSheet(rooms, accounts, { limit: 5, from: 1000, to: 2500 });

    assert.equal(all.matches.length, 5);
    assert.equal(filtered.matches.length, 2);
    assert.equal(all.players[0].avgPoints, filtered.players[0].avgPoints);
    assert.equal(all.players[0].windowMatches, 5);
    assert.equal(filtered.players[0].windowMatches, 5);
  });

  it('chỉ lấy N trận gần nhất và xếp từ cũ đến mới', () => {
    const rooms = [1, 2, 3, 4, 5, 6].map((index) =>
      cheatRoom({
        id: `room-${index}`,
        code: `R00${index}`,
        lockedAt: index * 1000,
        sums: [1, 1, 1],
      })
    );

    const sheet = buildCheatSheet(rooms, buildAccountLookup([user('u1', 'An')]), { limit: 2 });

    assert.deepEqual(
      sheet.matches.map((match) => match.finishedAt),
      [5000, 6000]
    );
  });
});

describe('danh tính trận theo userId tài khoản', () => {
  const renamedRoom = () =>
    room({
      id: 'room-renamed',
      code: 'OLDNAM',
      rounds: [1, 2, 3].map((roundNumber) =>
        lockedRound(
          roundNumber,
          [entry('p-old', 'Tên Cũ', 'team_1', roundNumber, 'u1')],
          roundNumber * 100
        )
      ),
    });

  it('gom trận theo userId dù tên trong lịch sử đã khác', () => {
    const records = collectSeriesRecords([renamedRoom()]);
    assert.equal(records[0].userId, 'u1');
    assert.equal(records[0].points, 6);
    assert.equal(records[0].result, 'WIN');

    const leaderboard = buildLeaderboard(
      [renamedRoom()],
      buildAccountLookup([user('u1', 'Tên Mới')]),
      5,
      50
    );

    assert.equal(leaderboard.length, 1);
    assert.equal(leaderboard[0].displayName, 'Tên Mới');
    assert.equal(leaderboard[0].avgPoints, 6);
    assert.equal(leaderboard[0].wins, 1);
  });

  it('dữ liệu thiếu userId và tên đã đổi thì không gộp được (chống khớp nhầm)', () => {
    const noUserId = renamedRoom();
    noUserId.matchSummary.ranking.matches.forEach((match) =>
      match.entries.forEach((item) => delete item.userId)
    );

    const leaderboard = buildLeaderboard(
      [noUserId],
      buildAccountLookup([user('u1', 'Tên Mới')]),
      5,
      50
    );

    assert.equal(leaderboard.length, 0);
  });

  it('cheat sheet xếp ô theo userId thay vì tên', () => {
    const sheet = buildCheatSheet(
      [renamedRoom()],
      buildAccountLookup([user('u1', 'Tên Mới')]),
      { limit: 5 }
    );

    assert.equal(sheet.matches.length, 1);
    assert.deepEqual(sheet.matches[0].rounds[0].placements, { u1: 1 });
    assert.equal(sheet.players.length, 1);
    assert.equal(sheet.players[0].avgPoints, 6);
  });

  it('playerResults đã chốt vẫn mang userId khi gom trận', () => {
    const finalRoom = seriesRoom({
      id: 'room-final',
      code: 'FINALL',
      displayName: 'An',
      userId: 'u1',
      points: 7,
      result: 'DRAW',
      lockedAt: 900,
    });

    const records = collectSeriesRecords([finalRoom]);
    assert.equal(records[0].userId, 'u1');

    const leaderboard = buildLeaderboard(
      [finalRoom],
      buildAccountLookup([user('u1', 'Anh')]),
      5,
      50
    );
    assert.equal(leaderboard[0].avgPoints, 7);
  });
});

describe('leaderboard: filter và huy hiệu', () => {
  const badgeEntry = (overrides) => ({
    playerKey: `account:${overrides.userId}`,
    displayName: overrides.userId,
    avgPoints: 10,
    windowMatches: 5,
    totalMatches: 5,
    wins: 0,
    losses: 0,
    draws: 0,
    manualMatches: 0,
    provisional: false,
    lastMatchAt: 0,
    ...overrides,
  });

  it('một người có thể nhận nhiều badge và đồng hạng chia sẻ holder', () => {
    const { banners, badgesByUser } = computeAchievementBadges(
      [
        badgeEntry({ userId: 'u1', wins: 5, totalMatches: 8, avgPoints: 5 }),
        badgeEntry({ userId: 'u2', wins: 5, losses: 4, totalMatches: 6 }),
        badgeEntry({ userId: 'u3', draws: 4 }),
        badgeEntry({ userId: 'u4', losses: 4 }),
      ],
      5
    );

    assert.ok(badgesByUser.get('u1').includes('MOST_WINS'));
    assert.ok(badgesByUser.get('u1').includes('LOWEST_AVG'));
    assert.ok(badgesByUser.get('u1').includes('MOST_MATCHES'));
    assert.ok(badgesByUser.get('u2').includes('MOST_WINS'));
    assert.ok(badgesByUser.get('u3').includes('MOST_DRAWS'));
    assert.ok(badgesByUser.get('u4').includes('MOST_LOSSES'));
    const wins = banners.find((badge) => badge.id === 'MOST_WINS');
    assert.deepEqual(wins.holders.map((holder) => holder.userId), ['u1', 'u2']);
  });

  it('badge không phụ thuộc sort và limit', () => {
    const rooms = [
      seriesRoom({
        id: 'r1',
        code: 'AAA111',
        displayName: 'An',
        userId: 'u1',
        points: 1,
        result: 'WIN',
        lockedAt: 100,
      }),
      seriesRoom({
        id: 'r2',
        code: 'BBB222',
        displayName: 'Bình',
        userId: 'u2',
        points: 9,
        result: 'LOSS',
        lockedAt: 200,
      }),
    ];
    const accounts = buildAccountLookup([user('u1', 'An'), user('u2', 'Bình')]);

    const result = buildLeaderboardView(rooms, accounts, {
      windowSize: 5,
      limit: 1,
      sort: { key: 'losses', order: 'desc' },
    });

    assert.equal(result.players.length, 1);
    assert.equal(result.players[0].displayName, 'Bình');
    assert.ok(result.badges.some((badge) => badge.id === 'MOST_WINS'));
    assert.equal(result.badges.find((badge) => badge.id === 'MOST_WINS').holders[0].displayName, 'An');
  });

  it('sort theo W-L-D/điểm/số trận nhưng rank vẫn theo điểm TB', () => {
    const rooms = [
      seriesRoom({
        id: 'r1',
        code: 'AAA111',
        displayName: 'An',
        userId: 'u1',
        points: 1,
        result: 'WIN',
        lockedAt: 100,
      }),
      seriesRoom({
        id: 'r2',
        code: 'BBB222',
        displayName: 'Bình',
        userId: 'u2',
        points: 9,
        result: 'LOSS',
        lockedAt: 200,
      }),
    ];
    const accounts = buildAccountLookup([user('u1', 'An'), user('u2', 'Bình')]);

    const byWins = buildLeaderboardView(rooms, accounts, {
      sort: { key: 'wins', order: 'desc' },
    });
    assert.deepEqual(byWins.players.map((player) => player.displayName), ['An', 'Bình']);
    assert.deepEqual(byWins.players.map((player) => player.rank), [1, 2]);

    const byWinsAsc = buildLeaderboardView(rooms, accounts, {
      sort: { key: 'wins', order: 'asc' },
    });
    assert.deepEqual(byWinsAsc.players.map((player) => player.displayName), ['Bình', 'An']);
    assert.deepEqual(byWinsAsc.players.map((player) => player.rank), [2, 1]);
  });
});
