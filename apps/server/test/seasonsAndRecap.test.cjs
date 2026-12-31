const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  seasonYearOf,
  yearRangeOf,
  seasonRangeOf,
  isWithinSeasonRange,
} = require('@banpick/shared');
const {
  buildAccountLookup,
  buildLeaderboardView,
} = require('../dist/services/leaderboard');
const { seasonService } = require('../dist/services/seasons/seasonService');
const {
  filterRoomsBySeasonRange,
  scopeAccountsManualBySeason,
} = require('../dist/services/leaderboard/seasonScope');
const {
  buildBetsByRoom,
  buildYearGroupRecap,
  buildYearPersonalRecap,
  listRecapYears,
} = require('../dist/services/leaderboard/yearRecap');
const { buildFinishedHistoryQuery } = require('../dist/repositories/RoomRepository');
const { buildSheetSeasonFilter } = require('../dist/services/paymentSheetService');

const T = (iso) => Date.parse(iso);

const account = (id, displayName, manualRanking) => ({
  id,
  username: id,
  displayName,
  manualRanking,
});

const makeRoom = ({ id, lockedAt, results, bets = [] }) => {
  const teamTotal = (teamId) =>
    results
      .filter((result) => (result.teamId || 'team_1') === teamId)
      .reduce((sum, result) => sum + result.points, 0);
  const t1 = teamTotal('team_1');
  const t2 = teamTotal('team_2');
  const winnerTeamId = t1 === t2 ? null : t1 < t2 ? 'team_1' : 'team_2';
  return {
    _id: id,
    code: id.toUpperCase(),
    bets,
    matchSummary: {
      finishedAt: lockedAt,
      ranking: {
        finalizedAt: lockedAt,
        winningTeamId: winnerTeamId,
        teamResults: [
          { teamId: 'team_1', teamName: 'Team 1', totalPoints: t1, rank: t1 <= t2 ? 1 : 2 },
          { teamId: 'team_2', teamName: 'Team 2', totalPoints: t2, rank: t2 < t1 ? 1 : 2 },
        ],
        matches: [1, 2, 3].map((roundNumber) => ({
          roundNumber,
          status: 'LOCKED',
          entries: [],
          teamResults: [],
          lockedAt: lockedAt - (3 - roundNumber),
          updatedAt: lockedAt - (3 - roundNumber),
        })),
        playerResults: results.map((result) => ({
          playerId: result.displayName,
          userId: result.userId,
          displayName: result.displayName,
          teamId: result.teamId || 'team_1',
          totalPoints: result.points,
          wins: 0,
          losses: 0,
          draws: 0,
          matchesPlayed: 3,
        })),
      },
    },
  };
};

async function withSeasons(initial, run) {
  seasonService.__resetForTests(initial);
  try {
    return await run();
  } finally {
    seasonService.__resetForTests([]);
  }
}

describe('mốc mùa theo năm dương lịch UTC+7', () => {
  it('giao thừa giờ Việt Nam là ranh giới năm', () => {
    assert.equal(seasonYearOf(T('2026-12-31T16:59:59Z')), 2026);
    assert.equal(seasonYearOf(T('2026-12-31T17:00:00Z')), 2027);
    const range = yearRangeOf(2026);
    assert.equal(range.start, T('2025-12-31T17:00:00Z'));
    assert.equal(range.end, T('2026-12-31T17:00:00Z'));
    assert.equal(isWithinSeasonRange(T('2026-12-31T16:59:59Z'), range), true);
    assert.equal(isWithinSeasonRange(T('2026-12-31T17:00:00Z'), range), false);
    // Phòng thiếu mốc thời gian không thuộc mùa nào.
    assert.equal(isWithinSeasonRange(0, range), false);
  });

  it('chưa có mùa nào thì tự mở mùa năm hiện tại, qua năm tự đóng và mở tiếp', async () => {
    await withSeasons([], async () => {
      const first = seasonService.list(T('2026-06-01T00:00:00Z'));
      assert.equal(first.current.key, '2026');
      assert.equal(first.current.name, 'Mùa 2026');
      assert.equal(first.current.startedAt, yearRangeOf(2026).start);
      assert.equal(first.current.auto, true);

      const next = seasonService.list(T('2027-02-01T00:00:00Z'));
      assert.equal(next.current.key, '2027');
      assert.equal(next.seasons.length, 2);
      const old = next.seasons.find((season) => season.key === '2026');
      assert.equal(old.endedAt, yearRangeOf(2026).end, 'mùa cũ chốt đúng mốc giao thừa');
      assert.equal(next.seasons.find((season) => season.key === '2027').startedAt, yearRangeOf(2027).start);
    });
  });

  it('admin mở mùa mới giữa năm: mùa cũ đóng tại lúc mở, mùa mới đặt tên đợt', async () => {
    await withSeasons([], async () => {
      const now = T('2026-09-15T03:00:00Z');
      seasonService.list(T('2026-03-01T00:00:00Z'));
      const opened = await seasonService.openNewSeason('', 'admin', now);
      assert.equal(opened.closedKey, '2026');
      assert.equal(opened.season.key, '2026-2');
      assert.equal(opened.season.name, 'Mùa 2026 · đợt 2');
      assert.equal(opened.season.startedAt, now);
      assert.equal(opened.season.auto, false);

      const list = seasonService.list(now);
      assert.equal(list.activeKey, '2026-2');
      assert.equal(list.seasons.find((season) => season.key === '2026').endedAt, now);

      const named = await seasonService.openNewSeason('  Đua rank tháng 10  ', undefined, T('2026-10-01T00:00:00Z'));
      assert.equal(named.season.name, 'Đua rank tháng 10');
      assert.equal(named.season.key, '2026-3');
    });
  });

  it('resolveScope hiểu current/bỏ trống, all, key mùa cụ thể và 404 mùa lạ', async () => {
    await withSeasons([], async () => {
      const now = T('2026-09-15T03:00:00Z');
      seasonService.list(T('2026-03-01T00:00:00Z'));
      await seasonService.openNewSeason('Đợt thu', undefined, now);
      seasonService.list(now);
      await seasonService.openNewSeason('Đợt đông', undefined, T('2026-11-01T00:00:00Z'));

      const all = await seasonService.resolveScope('all');
      assert.equal(all.range, null);
      assert.equal(all.season, null);

      const current = await seasonService.resolveScope(undefined);
      assert.equal(current.season.key, '2026-3');
      assert.deepEqual(current.range, seasonRangeOf(current.season));

      const mid = await seasonService.resolveScope('2026-2');
      assert.equal(mid.season.name, 'Đợt thu');
      assert.equal(mid.range.start, now);
      assert.equal(mid.range.end, T('2026-11-01T00:00:00Z'));

      await assert.rejects(() => seasonService.resolveScope('khong-co'), /Mùa giải không tồn tại/);
    });
  });
});

describe('lọc phòng và điểm nhập tay theo mùa', () => {
  it('điều kiện lọc lịch sử trận theo mùa dùng finishedAt, mùa còn mở không chặn trên', () => {
    assert.deepEqual(buildFinishedHistoryQuery(null), { status: 'FINISHED' });
    assert.deepEqual(buildFinishedHistoryQuery({ start: 100, end: Number.POSITIVE_INFINITY }), {
      status: 'FINISHED',
      'matchSummary.finishedAt': { $gte: 100 },
    });
    assert.deepEqual(buildFinishedHistoryQuery({ start: 100, end: 200 }), {
      status: 'FINISHED',
      'matchSummary.finishedAt': { $gte: 100, $lt: 200 },
    });
  });

  it('lọc kho link chia tiền theo mùa: trận trong mùa hoặc link không gắn trận theo ngày tạo', () => {
    const open = buildSheetSeasonFilter({ start: 1000, end: Number.POSITIVE_INFINITY }, ['AB12CD']);
    assert.deepEqual(open, {
      $or: [
        { roomCode: { $in: ['AB12CD'] } },
        { roomCode: { $in: [null, undefined] }, createdAt: { $gte: new Date(1000) } },
      ],
    });
    const closed = buildSheetSeasonFilter({ start: 1000, end: 2000 }, []);
    assert.deepEqual(closed.$or[0], { roomCode: { $in: [] } });
    assert.deepEqual(closed.$or[1].createdAt, { $gte: new Date(1000), $lt: new Date(2000) });
  });

  const rooms = [
    makeRoom({ id: 'r25', lockedAt: T('2025-11-01T05:00:00Z'), results: [{ userId: 'u-a', displayName: 'An', points: 9 }] }),
    makeRoom({ id: 'r26a', lockedAt: T('2026-03-01T05:00:00Z'), results: [{ userId: 'u-a', displayName: 'An', points: 2 }] }),
    makeRoom({ id: 'r26b', lockedAt: T('2026-06-01T05:00:00Z'), results: [{ userId: 'u-a', displayName: 'An', points: 4 }] }),
    makeRoom({ id: 'r27', lockedAt: T('2027-02-01T05:00:00Z'), results: [{ userId: 'u-a', displayName: 'An', points: 6 }] }),
  ];

  it('chỉ lấy phòng có series lockedAt trong mùa; all trả nguyên mảng', () => {
    const season2026 = filterRoomsBySeasonRange(rooms, yearRangeOf(2026)).map((room) => room._id);
    assert.deepEqual(season2026, ['r26a', 'r26b']);
    assert.equal(filterRoomsBySeasonRange(rooms, null), rooms);
  });

  it('bảng xếp hạng mùa chỉ tính điểm các trận trong mùa', () => {
    const accounts = buildAccountLookup([account('u-a', 'An')]);
    const view = buildLeaderboardView(filterRoomsBySeasonRange(rooms, yearRangeOf(2026)), accounts, {});
    assert.equal(view.players[0].totalMatches, 2);
    assert.equal(view.players[0].avgPoints, 3);
    assert.equal(view.seriesTotal, 2);
  });

  it('điểm nhập tay cũ hơn mốc mùa bị bỏ, trong mùa thì vẫn cộng', () => {
    const late = buildAccountLookup([
      account('u-old', 'Cũ', { wins: 1, losses: 0, draws: 0, points: [3], updatedAt: T('2025-05-01T00:00:00Z') }),
      account('u-new', 'Mới', { wins: 1, losses: 0, draws: 0, points: [2], updatedAt: T('2026-04-01T00:00:00Z') }),
    ]);
    const scoped = scopeAccountsManualBySeason(late, yearRangeOf(2026));
    assert.equal(scoped.byId.get('u-old').manualRanking, undefined);
    assert.ok(scoped.byId.get('u-new').manualRanking);
    assert.equal(scoped.byName.get('mới').manualRanking.points[0], 2);
    assert.equal(scopeAccountsManualBySeason(late, null), late);
  });
});

describe('recap năm', () => {
  const rooms = [
    makeRoom({
      id: 'RA',
      lockedAt: T('2026-03-10T05:00:00Z'),
      results: [
        { userId: 'u-a', displayName: 'An', points: 2, teamId: 'team_1' },
        { userId: 'u-b', displayName: 'Bình', points: 5, teamId: 'team_2' },
      ],
      bets: [
        { userId: 'u-b', displayName: 'Bình', teamId: 'team_1' },
        { userId: 'u-a', displayName: 'An', teamId: 'team_2' },
      ],
    }),
    makeRoom({
      id: 'RB',
      lockedAt: T('2026-05-20T05:00:00Z'),
      results: [
        { userId: 'u-a', displayName: 'An', points: 1, teamId: 'team_1' },
        { userId: 'u-c', displayName: 'Chi', points: 3, teamId: 'team_2' },
        { userId: 'u-b', displayName: 'Bình', points: 6, teamId: 'team_2' },
      ],
    }),
    makeRoom({
      id: 'RC',
      lockedAt: T('2026-08-02T05:00:00Z'),
      results: [
        { userId: 'u-a', displayName: 'An', points: 2, teamId: 'team_1' },
        { userId: 'u-c', displayName: 'Chi', points: 4, teamId: 'team_2' },
        { userId: 'u-d', displayName: 'Dũng', points: 4, teamId: 'team_2' },
      ],
    }),
    makeRoom({
      id: 'OLD25',
      lockedAt: T('2025-12-01T05:00:00Z'),
      results: [{ userId: 'u-d', displayName: 'Dũng', points: 1, teamId: 'team_1' }],
    }),
  ];
  const accounts = buildAccountLookup([
    account('u-a', 'An'),
    account('u-b', 'Bình'),
    account('u-c', 'Chi'),
    account('u-d', 'Dũng'),
  ]);

  it('gom đúng năm dương lịch, danh sách năm có dữ liệu mới nhất trước', () => {
    assert.deepEqual(listRecapYears(rooms), [2026, 2025]);
  });

  it('thẻ của hội: tổng trận, người chơi, vua hạng 1, chuỗi thắng, vua kèo, tháng đông nhất', () => {
    const group = buildYearGroupRecap(rooms, accounts, 2026);
    assert.equal(group.year, 2026);
    assert.equal(group.totalSeries, 3);
    assert.equal(group.totalPlayers, 4);
    assert.equal(group.totalRounds, 9);
    assert.equal(group.betSeries, 1);

    assert.equal(group.championLeaders[0].displayName, 'An');
    assert.equal(group.championLeaders[0].value, 3);
    assert.equal(group.longestStreak.displayName, 'An');
    assert.equal(group.longestStreak.value, 3);
    assert.equal(group.mostActive.displayName, 'An');
    assert.equal(group.mostActive.value, 3);
    assert.equal(group.betKing.displayName, 'Bình');
    assert.equal(group.betKing.value, 1);
    assert.deepEqual(group.busiestMonth, { month: 2, series: 1 });
    assert.equal(group.monthly[2].series, 1, 'tháng 3 có 1 trận');
    assert.equal(group.monthly[4].series, 1, 'tháng 5 có 1 trận');
    assert.equal(group.monthly[7].series, 1, 'tháng 8 có 1 trận');

    // Xếp hạng cả năm theo điểm TB: An 1.67 < Chi 3.5 < Dũng 4 < Bình 5.5.
    assert.deepEqual(
      group.topStandings.map((row) => [row.rank, row.displayName, row.avgPoints]),
      [
        [1, 'An', 1.67],
        [2, 'Chi', 3.5],
        [3, 'Dũng', 4],
        [4, 'Bình', 5.5],
      ],
    );

    assert.ok(group.biggestBlowout, 'có trận cách biệt lớn nhất');
    assert.ok(group.closestSeries, 'có trận sát nút nhất');
    // RB: team1 1 vs team2 9 → cách biệt 8; RA: 2 vs 5 → cách biệt 3 (sát nút nhất); RC: 6.
    assert.equal(group.biggestBlowout.roomCode, 'RB');
    assert.equal(group.biggestBlowout.spread, 8);
    assert.equal(group.closestSeries.roomCode, 'RA');
    assert.equal(group.closestSeries.spread, 3);
  });

  it('thẻ cá nhân: số trận, W-L-D, điểm TB, hạng năm, vị trí TB, huy hiệu trong năm', () => {
    const badges = [
      { code: 'B1', awardedAt: T('2026-06-15T00:00:00Z') },
      { code: 'B-OLD', awardedAt: T('2025-06-15T00:00:00Z') },
    ];
    const personal = buildYearPersonalRecap(rooms, accounts, 2026, 'u-a', badges);
    assert.equal(personal.displayName, 'An');
    assert.equal(personal.matches, 3);
    assert.equal(personal.wins, 3);
    assert.equal(personal.losses, 0);
    assert.equal(personal.draws, 0);
    assert.equal(personal.avgPoints, 1.67);
    assert.equal(personal.winRate, 1);
    assert.equal(personal.rank, 1);
    assert.equal(personal.participants, 4);
    // 3 lần đứng nhất → avgPlacement 1, best 1, top3 3.
    assert.equal(personal.avgPlacement, 1);
    assert.equal(personal.bestPlacement, 1);
    assert.equal(personal.top3Count, 3);
    assert.equal(personal.longestWinStreak, 3);
    assert.deepEqual(personal.badges.map((badge) => badge.code), ['B1']);
    assert.equal(personal.monthly[2].matches, 1);
    assert.equal(personal.monthly[4].matches, 1);
    assert.equal(personal.monthly[7].matches, 1);
  });

  it('nguồn ranking nhẹ không kèm bets vẫn tính vua kèo nhờ bản đồ kèo riêng', () => {
    // Mô phỏng đúng PROD: getAllFinishedRankings không select `bets`, nên rooms không có bets.
    const leanRooms = rooms.map((room) => ({ ...room, bets: undefined }));
    const plain = buildYearGroupRecap(leanRooms, accounts, 2026);
    assert.equal(plain.betSeries, 0, 'không có nguồn kèo thì betSeries phải 0');
    assert.equal(plain.betKing, null);

    const betsByRoom = buildBetsByRoom([
      {
        _id: 'RA',
        code: 'RA',
        bets: [
          { userId: 'u-b', displayName: 'Bình', teamId: 'team_1' },
          { userId: 'u-a', displayName: 'An', teamId: 'team_2' },
        ],
        matchSummary: { ranking: { winningTeamId: 'team_1' } },
      },
      { _id: 'RB', code: 'RB', bets: [], matchSummary: { ranking: { winningTeamId: 'team_1' } } },
    ]);
    assert.deepEqual([...betsByRoom.keys()], ['RA'], 'bỏ phòng không có kèo');

    const group = buildYearGroupRecap(leanRooms, accounts, 2026, betsByRoom);
    assert.equal(group.betSeries, 1);
    assert.equal(group.betKing.displayName, 'Bình');
    assert.equal(group.betKing.value, 1);
  });

  it('người không có trận trong năm nhận null, năm rỗng nhóm trả totalSeries 0', () => {
    assert.equal(buildYearPersonalRecap(rooms, accounts, 2026, 'u-d', []).matches, 1);
    assert.equal(buildYearPersonalRecap(rooms, accounts, 2024, 'u-a', []), null);
    assert.equal(buildYearGroupRecap(rooms, accounts, 2024).totalSeries, 0);
  });
});
