const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  buildAccountLookup,
  buildCheatSheet,
  buildLeaderboardView,
} = require('../dist/services/leaderboard');
const {
  aggregatePlayerWindow,
  clampLeaderboardWindow,
} = require('../dist/services/leaderboard/stats');
const { refreshGlobalTierMap } = require('../dist/services/leaderboard/globalTiers');
const { invalidateLeaderboardSourceCache } = require('../dist/services/leaderboard/sourceCache');
const { spinConfigService, TIER_WINDOW_DEFAULT } = require('../dist/services/spinConfigService');
const { mongoStore } = require('../dist/store/mongoStore');
const { UserRepository } = require('../dist/repositories/UserRepository');

const lockedRound = (roundNumber, lockedAt) => ({
  roundNumber,
  status: 'LOCKED',
  entries: [],
  teamResults: [],
  updatedAt: lockedAt,
  lockedAt,
});

/** Phòng đã chốt đủ 3 đợt với đúng một người chơi và tổng điểm cho trước. */
const seriesRoom = ({ id, userId, displayName, points, lockedAt }) => ({
  _id: id,
  code: id.toUpperCase(),
  matchSummary: {
    finishedAt: lockedAt,
    ranking: {
      finalizedAt: lockedAt,
      winningTeamId: 'team_1',
      teamResults: [
        { teamId: 'team_1', teamName: 'Team 1', totalPoints: 0, wins: 0, losses: 0, draws: 0, rank: 1 },
        { teamId: 'team_2', teamName: 'Team 2', totalPoints: 0, wins: 0, losses: 0, draws: 0, rank: 2 },
      ],
      matches: [1, 2, 3].map((roundNumber) => lockedRound(roundNumber, lockedAt - (3 - roundNumber))),
      playerResults: [
        {
          playerId: displayName,
          userId,
          displayName,
          teamId: 'team_1',
          totalPoints: points,
          wins: 3,
          losses: 0,
          draws: 0,
          matchesPlayed: 3,
        },
      ],
    },
  },
});

const account = (id, displayName) => ({ id, username: id, displayName });

describe('clampLeaderboardWindow', () => {
  it('null giữ nguyên là toàn bộ trận, còn lại kẹp 1..20 như cũ', () => {
    assert.equal(clampLeaderboardWindow(null), null);
    assert.equal(clampLeaderboardWindow(undefined), null);
    assert.equal(clampLeaderboardWindow(0), 5);
    assert.equal(clampLeaderboardWindow(Number.NaN), 5);
    assert.equal(clampLeaderboardWindow(7), 7);
    assert.equal(clampLeaderboardWindow(99), 20);
  });
});

describe('cửa sổ "toàn bộ trận"', () => {
  const records = Array.from({ length: 7 }, (_, index) => ({
    matchKey: `m${index}`,
    rounds: 3,
    points: index + 1,
    result: 'WIN',
    lockedAt: 1_000 + index,
  }));

  it('window = null lấy hết trận kể cả nhập tay và bỏ nhãn tạm thời', () => {
    const manual = { wins: 0, losses: 0, draws: 0, points: [9] };
    const all = aggregatePlayerWindow(records, null, manual, 7);
    // 7 trận thật điểm 1..7 (tổng 28) cộng 1 trận nhập tay điểm 9 → 37/8 = 4.63
    assert.equal(all.windowMatches, 8);
    assert.equal(all.totalMatches, 8);
    assert.equal(all.provisional, false);
    assert.equal(all.avgPoints, 4.63);

    // Cửa sổ 5 vẫn chỉ lấy 5 trận mới nhất (điểm 3..7, TB 5) và trận nhập tay cũ nhất bị cắt.
    const recent = aggregatePlayerWindow(records, 5, manual, 7);
    assert.equal(recent.windowMatches, 5);
    assert.equal(recent.provisional, false);
    assert.equal(recent.avgPoints, 5);
  });

  it('người chưa đủ cửa sổ 5 vẫn bị đánh dấu tạm thời, window = null thì không', () => {
    const three = records.slice(0, 3);
    assert.equal(aggregatePlayerWindow(three, 5).provisional, true);
    const all = aggregatePlayerWindow(three, null);
    assert.equal(all.windowMatches, 3);
    assert.equal(all.provisional, false);
  });

  it('bảng xếp hạng mặc định vẫn là 5 trận, windowSize null mới tính toàn bộ', () => {
    const users = [account('u-a', 'An')];
    const accounts = buildAccountLookup(users);
    const rooms = [
      // 5 trận mới nhất điểm 4; 2 trận cũ hơn điểm 0 → TB 5 trận = 4, TB tất cả ≈ 2.86
      ...[0, 1, 2, 3, 4].map((index) =>
        seriesRoom({ id: `r-${index + 10}`, userId: 'u-a', displayName: 'An', points: 4, lockedAt: 2_000 + index })
      ),
      ...[0, 1].map((index) =>
        seriesRoom({ id: `r-${index}`, userId: 'u-a', displayName: 'An', points: 0, lockedAt: 1_000 + index })
      ),
    ];

    const byDefault = buildLeaderboardView(rooms, accounts, {});
    assert.equal(byDefault.window, 5);
    assert.equal(byDefault.players[0].avgPoints, 4);

    const all = buildLeaderboardView(rooms, accounts, { windowSize: null });
    assert.equal(all.window, null);
    assert.equal(all.players[0].windowMatches, 7);
    assert.equal(all.players[0].avgPoints, 2.86);
  });

  it('cheat sheet cũng nhận windowSize null và báo window null', () => {
    const users = [account('u-a', 'An')];
    const accounts = buildAccountLookup(users);
    const rooms = [0, 1, 2, 3, 4, 5].map((index) =>
      seriesRoom({ id: `r-${index}`, userId: 'u-a', displayName: 'An', points: index + 1, lockedAt: 1_000 + index })
    );

    const sheet = buildCheatSheet(rooms, accounts, { windowSize: null });
    assert.equal(sheet.window, null);
    assert.equal(sheet.players[0].windowMatches, 6);
    assert.equal(sheet.players[0].provisional, false);
  });
});

describe('cấu hình cửa sổ tính tier của admin', () => {
  const restore = () => {
    const before = spinConfigService.get().tierWindowSize;
    return () => spinConfigService.update({ tierWindowSize: before });
  };

  it('mặc định 5, nhận số nguyên bất kì và "ALL"', () => {
    const done = restore();
    try {
      assert.equal(TIER_WINDOW_DEFAULT, 5);
      assert.equal(spinConfigService.get().tierWindowSize, 5);

      assert.equal(spinConfigService.update({ tierWindowSize: 12 }).tierWindowSize, 12);
      assert.equal(spinConfigService.get().tierWindowSize, 12);

      assert.equal(spinConfigService.update({ tierWindowSize: 'ALL' }).tierWindowSize, 'ALL');
      assert.equal(spinConfigService.get().tierWindowSize, 'ALL');

      // Không gửi field thì giá trị đang chạy giữ nguyên.
      assert.equal(spinConfigService.update({}).tierWindowSize, 'ALL');
    } finally {
      done();
    }
  });

  it('từ chối 0, số âm, số lẻ, chữ thường hay rỗng', () => {
    const done = restore();
    try {
      for (const bad of [0, -3, 1.5, 'all', '', null, '5', Number.NaN]) {
        assert.throws(() => spinConfigService.update({ tierWindowSize: bad }), /không hợp lệ/);
      }
    } finally {
      done();
    }
  });

  it('globalTiers tính lại theo cửa sổ mới và không trả map cache cũ', async () => {
    const done = restore();
    const previousFindAccounts = UserRepository.prototype.findAccounts;
    const previousGetAll = mongoStore.getAllFinishedRankings;
    try {
      UserRepository.prototype.findAccounts = async () => [
        account('u-a', 'An'),
        account('u-b', 'Bình'),
        account('u-c', 'Chi'),
        account('u-d', 'Dũng'),
      ];
      // An: 5 trận mới nhất điểm 4 + 2 trận cũ điểm 0 (TB 5 trận = 4, TB tất cả ≈ 2.86).
      // Ba người còn lại giữ TB cố định 2 / 3 / 5 ở cả hai cửa sổ.
      const fixed = [
        { userId: 'u-c', displayName: 'Chi', points: 2 },
        { userId: 'u-b', displayName: 'Bình', points: 3 },
        { userId: 'u-d', displayName: 'Dũng', points: 5 },
      ].flatMap((player) =>
        [0, 1, 2, 3, 4, 5].map((index) =>
          seriesRoom({
            id: `${player.userId}-${index}`,
            userId: player.userId,
            displayName: player.displayName,
            points: player.points,
            lockedAt: 5_000 + index,
          })
        )
      );
      mongoStore.getAllFinishedRankings = async () => [
        ...[0, 1, 2, 3, 4].map((index) =>
          seriesRoom({ id: `a-${index + 10}`, userId: 'u-a', displayName: 'An', points: 4, lockedAt: 2_000 + index })
        ),
        ...[0, 1].map((index) =>
          seriesRoom({ id: `a-${index}`, userId: 'u-a', displayName: 'An', points: 0, lockedAt: 1_000 + index })
        ),
        ...fixed,
      ];
      invalidateLeaderboardSourceCache();

      // Cửa sổ 5: xếp hạng Chi 2 < Bình 3 < An 4 < Dũng 5 → An ở nhóm Tier 2.
      spinConfigService.update({ tierWindowSize: 5 });
      const byFive = await refreshGlobalTierMap();
      assert.equal(byFive['u-a'], 'TIER_2');
      assert.equal(byFive['u-b'], 'TIER_1');

      // Toàn bộ trận: Chi 2 < An ≈ 2.86 < Bình 3 < Dũng 5 → An về Tier 1, Bình sang Tier 2.
      spinConfigService.update({ tierWindowSize: 'ALL' });
      const byAll = await refreshGlobalTierMap();
      assert.equal(byAll['u-a'], 'TIER_1');
      assert.equal(byAll['u-b'], 'TIER_2');
    } finally {
      UserRepository.prototype.findAccounts = previousFindAccounts;
      mongoStore.getAllFinishedRankings = previousGetAll;
      invalidateLeaderboardSourceCache();
      done();
    }
  });
});
