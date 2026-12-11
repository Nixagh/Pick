const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  buildPlacementMap,
  buildAccountProfileStats,
  buildProfileFormPage,
  buildRivalBoard,
  countPlacementSeries,
  resolveRoomFormat,
} = require('../dist/services/leaderboard/placements');
const { countFinalizedSeries } = require('../dist/services/leaderboard/seriesRecords');
const { aggregatePlayerWindow } = require('../dist/services/leaderboard/stats');
const { buildAccountLookup } = require('../dist/services/leaderboard/accounts');

const player = (userId, displayName, teamId, totalPoints) => ({
  playerId: userId,
  userId,
  displayName,
  teamId,
  totalPoints,
  wins: 0,
  losses: 0,
  draws: 0,
  matchesPlayed: 3,
});

// Mỗi phòng có 3 đợt đã khóa — cùng điều kiện nguồn với thống kê series để hai cột không lệch mẫu số.
const rounds = (lockedAt, results) =>
  [1, 2, 3].map((roundNumber) => ({
    roundNumber,
    status: 'LOCKED',
    lockedAt: lockedAt + roundNumber,
    entries: results.map((row, index) => ({
      playerId: row.playerId,
      userId: row.userId,
      displayName: row.displayName,
      teamId: row.teamId,
      placement: index + 1,
    })),
  }));

const room = (id, lockedAt, winningTeamId, results, config, teamCount = 2) => ({
  _id: id,
  code: `R${id}`,
  ...(config ? { config } : {}),
  teams: Array.from({ length: teamCount }, (_, index) => ({ id: `team_${index + 1}` })),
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
      matches: rounds(lockedAt, results),
    },
  },
});

const accounts = [
  { id: 'u-a', username: 'a', displayName: 'Alpha', score: 10 },
  { id: 'u-b', username: 'b', displayName: 'Bravo', score: 12 },
  { id: 'u-c', username: 'c', displayName: 'Charlie', score: 8 },
  { id: 'u-d', username: 'd', displayName: 'Thắng', score: 9 },
  { id: 'u-e', username: 'e', displayName: 'Echo', score: 7 },
];

const profileAccounts = new Map(
  [...buildAccountLookup(accounts).byId].map(([id, entry]) => [id, entry])
);

// u-a góp mặt ở 2/4 series; u-e chưa từng chơi.
const rooms = [
  room('1', 1000, 'team_1', [
    player('u-a', 'Alpha', 'team_1', 5),
    player('u-b', 'Bravo', 'team_1', 6),
    player('u-c', 'Charlie', 'team_2', 7),
  ]),
  room('2', 2000, null, [
    player('u-a', 'Alpha', 'team_2', 7),
    player('u-b', 'Bravo', 'team_2', 6),
    player('u-d', 'Thắng', 'team_1', 7),
  ]),
  room('3', 3000, 'team_2', [
    player('u-b', 'Bravo', 'team_1', 4),
    player('u-c', 'Charlie', 'team_2', 5),
  ]),
  room('4', 4000, 'team_1', [
    player('u-b', 'Bravo', 'team_1', 4),
    player('u-c', 'Charlie', 'team_2', 9),
  ]),
];

describe('Skip thay Hòa trong thống kê series', () => {
  it('đếm series đã chốt theo phòng và bỏ phòng chưa chốt', () => {
    assert.equal(countFinalizedSeries(rooms), 4);
    const draftOnly = {
      ...room('5', 5000, 'team_1', [player('u-a', 'Alpha', 'team_1', 1)]),
    };
    delete draftOnly.matchSummary.ranking.finalizedAt;
    draftOnly.matchSummary.ranking.matches = [
      { roundNumber: 1, status: 'LOCKED', entries: [], lockedAt: 5000 },
      { roundNumber: 2, status: 'DRAFT', entries: [] },
    ];
    assert.equal(countFinalizedSeries([draftOnly]), 0);
  });

  it('profile có played/skipped và vẫn giữ draws trong dữ liệu', () => {
    const placements = buildPlacementMap(rooms);
    const profile = buildAccountProfileStats(placements, 'u-a', { totalSeries: countFinalizedSeries(rooms) });

    assert.equal(profile.played, 2);
    assert.equal(profile.totalMatches, 2);
    assert.equal(profile.totalSeries, 4);
    assert.equal(profile.skipped, 2);
    assert.equal(profile.draws, 1, 'series hòa vẫn tồn tại dù không còn cột Hòa');
  });

  it('người chưa chơi series nào có Skip bằng toàn bộ', () => {
    const placements = buildPlacementMap(rooms);
    const profile = buildAccountProfileStats(placements, 'u-e', { totalSeries: 4 });

    assert.equal(profile.totalMatches, 0);
    assert.equal(profile.played, 0);
    assert.equal(profile.skipped, 4);
    assert.equal(profile.draws, 0);
  });

  it('không có mẫu số thì Skip bằng 0 chứ không suy diễn', () => {
    const placements = buildPlacementMap(rooms);
    const profile = buildAccountProfileStats(placements, 'u-a');

    assert.equal(profile.totalSeries, 2);
    assert.equal(profile.skipped, 0);
  });

  it('view tài khoản cũng trừ series đã chơi ra mẫu số', () => {
    const matches = [
      { matchKey: '1', roomCode: 'R1', rounds: 3, points: 5, result: 'WIN', lockedAt: 1000 },
      { matchKey: '2', roomCode: 'R2', rounds: 3, points: 7, result: 'DRAW', lockedAt: 2000 },
    ];
    const stats = aggregatePlayerWindow(matches, 5, undefined, 10);

    assert.equal(stats.totalMatches, 2);
    assert.equal(stats.skipped, 8);
    assert.equal(stats.draws, 1);
    assert.equal(aggregatePlayerWindow(matches, 5).skipped, 0);
  });
});

describe('Lịch sử phong độ đầy đủ', () => {
  it('attach thể thức thực tế và số đội vào từng series', () => {
    const withFormat = [
      room('9', 9000, 'team_1', [player('u-a', 'Alpha', 'team_1', 3)], {
        teamFormat: 'RANDOM',
        resolvedTeamFormat: 'SQUAD',
        numCaptains: 2,
      }, 2),
    ];
    assert.equal(resolveRoomFormat(withFormat[0]), 'SQUAD');
    const page = buildProfileFormPage(buildPlacementMap(withFormat), 'u-a');

    assert.equal(page.items.length, 1);
    assert.equal(page.items[0].format, 'SQUAD');
    assert.equal(page.items[0].teamCount, 2);
    assert.equal(page.items[0].result, 'WIN');
  });

  it('lọc theo kết quả, phân trang và giữ tổng đã lọc', () => {
    const placements = buildPlacementMap(rooms);
    const all = buildProfileFormPage(placements, 'u-b', { pageSize: 2 });
    const wins = buildProfileFormPage(placements, 'u-b', { result: 'WIN' });
    const losses = buildProfileFormPage(placements, 'u-b', { result: 'LOSS' });
    const draws = buildProfileFormPage(placements, 'u-b', { result: 'DRAW' });

    assert.equal(all.total, 4);
    assert.equal(all.items.length, 2);
    assert.equal(all.page, 0);
    assert.equal(buildProfileFormPage(placements, 'u-b', { pageSize: 2, page: 2 }).items.length, 0);
    assert.equal(wins.total, 2);
    assert.equal(losses.total, 1);
    assert.equal(draws.total, 1, 'hòa vẫn lọc được dù không còn cột Hòa');
    assert.equal(wins.total + losses.total + draws.total, all.total);
  });

  it('lọc theo khoảng thời gian và mã phòng', () => {
    const placements = buildPlacementMap(rooms);
    assert.equal(buildProfileFormPage(placements, 'u-b', { from: 3000 }).total, 2);
    assert.equal(buildProfileFormPage(placements, 'u-b', { to: 2000 }).total, 2);
    assert.equal(buildProfileFormPage(placements, 'u-b', { to: 1000 }).total, 1);
    assert.equal(buildProfileFormPage(placements, 'u-b', { room: 'r2' }).total, 0, 'route mới uppercase, hàm thuần so khớp nguyên văn');
    assert.equal(buildProfileFormPage(placements, 'u-b', { room: 'R2' }).total, 1);
  });
});

describe('Bảng đối đầu đầy đủ', () => {
  it('gồm cả người chưa gặp, đã gặp xếp trước', () => {
    const board = buildRivalBoard(rooms, profileAccounts, 'u-a', { pageSize: 50 });
    const byId = new Map(board.items.map((item) => [item.opponentId, item]));

    assert.equal(board.metTotal, 3, 'u-b cùng đội, u-c đối đầu, u-d đối đầu');
    assert.equal(board.unmetTotal, 1, 'chỉ u-e là chưa từng chung series');
    assert.equal(board.items.length, 4);
    assert.equal(byId.get('u-e').neverMet, true);
    assert.equal(byId.get('u-e').matches, 0);
    assert.equal(byId.get('u-b').neverMet, false);
    assert.equal(board.items.findIndex((item) => item.neverMet), board.items.length - 1);
  });

  it('tìm theo tên bỏ dấu tiếng Việt', () => {
    const board = buildRivalBoard(rooms, profileAccounts, 'u-a', { search: 'thang' });
    assert.equal(board.total, 1);
    assert.equal(board.items[0].opponentId, 'u-d');
    assert.equal(buildRivalBoard(rooms, profileAccounts, 'u-a', { search: 'ALPHA' }).total, 0, 'self không xuất hiện');
    assert.equal(buildRivalBoard(rooms, profileAccounts, 'u-a', { search: 'ec' }).total, 1);
  });

  it('lọc đã gặp / chưa gặp và phân trang', () => {
    const met = buildRivalBoard(rooms, profileAccounts, 'u-a', { only: 'met', pageSize: 50 });
    const unmet = buildRivalBoard(rooms, profileAccounts, 'u-a', { only: 'unmet', pageSize: 50 });
    const firstPage = buildRivalBoard(rooms, profileAccounts, 'u-a', { pageSize: 2 });
    const secondPage = buildRivalBoard(rooms, profileAccounts, 'u-a', { pageSize: 2, page: 1 });

    assert.deepEqual(
      unmet.items.map((item) => item.opponentId),
      ['u-e']
    );
    assert.equal(met.items.some((item) => item.neverMet), false);
    assert.equal(met.total, 3);
    assert.equal(firstPage.items.length + secondPage.items.length, met.total + unmet.total);
    assert.notDeepEqual(
      firstPage.items.map((item) => item.opponentId),
      secondPage.items.map((item) => item.opponentId)
    );
  });

  it('người chưa gặp vẫn hiện tên và avatar từ tài khoản', () => {
    const board = buildRivalBoard(rooms, profileAccounts, 'u-a', { only: 'unmet' });
    assert.equal(board.items[0].displayName, 'Echo');
    assert.equal(board.items[0].avgPlacement, 0);
    assert.equal(board.items[0].lastMetAt, 0);
  });

  it('thắng thua theo đội của người xem và có bộ đếm cùng thua', () => {
    // team_3 về nhất ở phòng 10 nên cả u-a lẫn u-b đều bị tính thua trong cùng một trận.
    const pairRooms = [
      room('10', 10000, 'team_3', [
        player('u-a', 'Alpha', 'team_1', 5),
        player('u-b', 'Bravo', 'team_2', 6),
        player('u-c', 'Charlie', 'team_3', 4),
      ]),
      room('11', 11000, 'team_1', [
        player('u-a', 'Alpha', 'team_1', 5),
        player('u-b', 'Bravo', 'team_2', 6),
      ]),
    ];

    const aVsB = buildRivalBoard(pairRooms, profileAccounts, 'u-a', { only: 'met' }).items.find(
      (item) => item.opponentId === 'u-b'
    );
    const bVsA = buildRivalBoard(pairRooms, profileAccounts, 'u-b', { only: 'met' }).items.find(
      (item) => item.opponentId === 'u-a'
    );

    assert.equal(aVsB.against, 2);
    assert.equal(aVsB.wins, 1);
    assert.equal(aVsB.losses, 1);
    assert.equal(bVsA.against, 2);
    assert.equal(bVsA.wins, 0);
    assert.equal(bVsA.losses, 2);
    assert.equal(aVsB.bothLost, 1, 'trận không đội mình về nhất vẫn tính thua cho cả hai phía');
    assert.equal(bVsA.bothLost, 1, 'số trận cùng thua phải bằng nhau ở hai hồ sơ');
    assert.equal(aVsB.wins + aVsB.losses + aVsB.draws, aVsB.against);
    assert.equal(bVsA.losses - aVsB.wins, aVsB.bothLost, 'độ lệch thắng/thua đúng bằng số trận cùng thua');
  });
});
