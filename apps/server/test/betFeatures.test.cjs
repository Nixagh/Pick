const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  LEGACY_BET_RULES,
  betOutcomeOf,
  betRulesForFormat,
  calculateBetSettlement,
  defaultBetRulesByFormat,
  describeBetRules,
  getPlayersAwaitingBet,
  isPlayerEligibleToBet,
  normalizeBetRules,
  normalizeBetRulesByFormat,
  resolveSeriesFormat,
  settlementFromSeries,
} = require('@banpick/shared');
const {
  isBetEnabledForRoom,
  resolveBetRuleSettings,
  roomBetRules,
} = require('../dist/services/room/betRules');

const team = (id, totalScore) => ({ id, name: id.toUpperCase(), totalScore });
const result = (teamId, totalPoints) => ({ teamId, teamName: teamId.toUpperCase(), totalPoints });
const outcomeOf = (settlement, id) => betOutcomeOf(settlement, id);

describe('calculateBetSettlement (luật cũ)', () => {
  it('áp handicap cho đội MMR thấp hơn ở cả hai kết quả đấu', () => {
    const first = calculateBetSettlement({
      finalizedAt: 1,
      teams: [team('team_1', 60.4), team('team_2', 57.8)],
      teamResults: [result('team_1', 56), result('team_2', 52)],
    });
    assert.equal(first.state, 'READY');
    assert.equal(first.teams.find((line) => line.teamId === 'team_2').handicap, 1.3);
    assert.equal(first.teams.find((line) => line.teamId === 'team_2').betPoints, 53.3);
    assert.deepEqual(first.winningTeamIds, ['team_2']);
    assert.equal(outcomeOf(first, 'team_1'), 'LOSS');

    const second = calculateBetSettlement({
      finalizedAt: 1,
      teams: [team('team_1', 60.4), team('team_2', 57.8)],
      teamResults: [result('team_1', 52), result('team_2', 56)],
    });
    assert.equal(second.teams.find((line) => line.teamId === 'team_2').betPoints, 57.3);
    assert.deepEqual(second.winningTeamIds, ['team_1']);
  });

  it('làm tròn handicap theo phần mười', () => {
    const settlement = calculateBetSettlement({
      finalizedAt: 1,
      teams: [team('team_1', 60), team('team_2', 57.5)],
      teamResults: [result('team_1', 50), result('team_2', 50)],
    });
    assert.equal(settlement.teams.find((line) => line.teamId === 'team_2').handicap, 1.3);
  });

  it('hòa kèo khi điểm sau điều chỉnh bằng nhau (luật cũ VOID_GROUP)', () => {
    const settlement = calculateBetSettlement({
      finalizedAt: 1,
      teams: [team('team_1', 60), team('team_2', 58)],
      teamResults: [result('team_1', 53), result('team_2', 52)],
    });
    assert.deepEqual(settlement.winningTeamIds, []);
    assert.deepEqual(settlement.drawnTeamIds, ['team_1', 'team_2']);
    assert.equal(outcomeOf(settlement, 'team_1'), 'DRAW');
    assert.equal(outcomeOf(settlement, 'team_2'), 'DRAW');
  });

  it('hỗ trợ nhiều đội với baseline MMR cao nhất', () => {
    const settlement = calculateBetSettlement({
      finalizedAt: 1,
      teams: [team('team_1', 60), team('team_2', 58), team('team_3', 56)],
      teamResults: [result('team_1', 50), result('team_2', 50), result('team_3', 50)],
    });
    assert.deepEqual(
      settlement.teams.map((line) => [line.teamId, line.handicap, line.betPoints]),
      [
        ['team_1', 0, 50],
        ['team_2', 1, 51],
        ['team_3', 2, 52],
      ]
    );
    assert.deepEqual(settlement.winningTeamIds, ['team_1']);
    assert.equal(outcomeOf(settlement, 'team_3'), 'LOSS');
  });

  it('chưa finalized hoặc thiếu dữ liệu thì không tuyên bố winner', () => {
    assert.equal(
      calculateBetSettlement({ teams: [team('team_1', 60)], teamResults: [result('team_1', 50)] }).state,
      'PENDING'
    );
    assert.equal(
      calculateBetSettlement({ finalizedAt: 1, teams: [team('team_1', 60)], teamResults: [] }).state,
      'PENDING'
    );
    assert.equal(
      calculateBetSettlement({ finalizedAt: 1, teams: [team('team_1', 60)], teamResults: [result('team_2', 50)] }).state,
      'UNAVAILABLE'
    );
    assert.equal(
      betOutcomeOf(
        calculateBetSettlement({ finalizedAt: 1, teams: [team('team_1', 60)], teamResults: [] }),
        'team_1'
      ),
      null
    );
  });
});

describe('kèo theo hạng (betWinRanks)', () => {
  const solo = (points) =>
    points.map((totalPoints, index) => ({
      ...team(`team_${index + 1}`, 60 - index),
      points: totalPoints,
    }));

  it('thể thức Đơn cho thắng kèo top 3 hạng', () => {
    const rows = solo([10, 20, 30, 40, 50, 60, 70, 80]);
    const settlement = calculateBetSettlement({
      finalizedAt: 1,
      teams: rows.map(({ id, name, totalScore }) => ({ id, name, totalScore })),
      teamResults: rows.map(({ id, points }) => result(id, points)),
      betRules: { betEnabled: true, handicapFactor: 0, betWinRanks: [1, 2, 3], betTiePolicy: 'STRICT_ORDER' },
    });
    assert.equal(settlement.rulesSource, 'SNAPSHOT');
    assert.deepEqual(settlement.teams.map((line) => line.rank), [1, 2, 3, 4, 5, 6, 7, 8]);
    assert.deepEqual(settlement.winningTeamIds, ['team_1', 'team_2', 'team_3']);
    assert.equal(outcomeOf(settlement, 'team_4'), 'LOSS');
  });

  it('MERGE_SPLIT cộng dồn hạng: cả nhóm đồng điểm cùng thắng', () => {
    const rows = solo([50, 50, 60, 70]);
    const settlement = calculateBetSettlement({
      finalizedAt: 1,
      teams: rows.map(({ id, name, totalScore }) => ({ id, name, totalScore })),
      teamResults: rows.map(({ id, points }) => result(id, points)),
      betRules: { betEnabled: true, handicapFactor: 0, betWinRanks: [1], betTiePolicy: 'MERGE_SPLIT' },
    });
    const group = settlement.teams.filter((line) => line.betPoints === 50);
    assert.equal(group.length, 2);
    assert.deepEqual(group.map((line) => [line.rank, line.rankFrom, line.rankTo]), [
      [1, 1, 2],
      [1, 1, 2],
    ]);
    assert.deepEqual(settlement.winningTeamIds, ['team_1', 'team_2']);
    assert.equal(settlement.teams.find((line) => line.teamId === 'team_3').rank, 3);
  });

  it('STRICT_ORDER tách hạng đồng điểm theo MMR cao hơn', () => {
    const rows = solo([50, 50, 60, 70]);
    const settlement = calculateBetSettlement({
      finalizedAt: 1,
      teams: rows.map(({ id, name, totalScore }) => ({ id, name, totalScore })),
      teamResults: rows.map(({ id, points }) => result(id, points)),
      betRules: { betEnabled: true, handicapFactor: 0, betWinRanks: [1], betTiePolicy: 'STRICT_ORDER' },
    });
    assert.deepEqual(settlement.winningTeamIds, ['team_1']);
    assert.equal(outcomeOf(settlement, 'team_2'), 'LOSS');
    assert.deepEqual(
      settlement.teams.filter((line) => line.betPoints === 50).map((line) => line.rank),
      [1, 2]
    );
  });

  it('VOID_GROUP hòa kèo cả nhóm khi nhóm chạm hạng thắng', () => {
    const rows = solo([40, 50, 50, 70]);
    const settlement = calculateBetSettlement({
      finalizedAt: 1,
      teams: rows.map(({ id, name, totalScore }) => ({ id, name, totalScore })),
      teamResults: rows.map(({ id, points }) => result(id, points)),
      betRules: { betEnabled: true, handicapFactor: 0, betWinRanks: [2], betTiePolicy: 'VOID_GROUP' },
    });
    assert.deepEqual(settlement.drawnTeamIds, ['team_2', 'team_3']);
    assert.deepEqual(settlement.winningTeamIds, []);
    assert.equal(outcomeOf(settlement, 'team_1'), 'LOSS');
  });

  it('dồn hạng vượt số đội thực của trận', () => {
    const settlement = calculateBetSettlement({
      finalizedAt: 1,
      teams: [team('team_1', 60), team('team_2', 58)],
      teamResults: [result('team_1', 50), result('team_2', 60)],
      betRules: { betEnabled: true, handicapFactor: 0, betWinRanks: [3], betTiePolicy: 'MERGE_SPLIT' },
    });
    assert.deepEqual(settlement.rules.betWinRanks, [1]);
    assert.deepEqual(settlement.winningTeamIds, ['team_1']);
  });
});

describe('nguồn luật kèo của một series', () => {
  const base = {
    ranking: { finalizedAt: 10, teamResults: [result('team_1', 50), result('team_2', 60)] },
    teams: [team('team_1', 60), team('team_2', 58)],
  };

  it('mặc định theo thể thức: Đơn top 3, Đôi và Đội chỉ hạng 1', () => {
    const defaults = defaultBetRulesByFormat();
    assert.deepEqual(defaults.SOLO.betWinRanks, [1, 2, 3]);
    assert.deepEqual(defaults.DUO.betWinRanks, [1]);
    assert.deepEqual(defaults.SQUAD.betWinRanks, [1]);
    assert.equal(defaults.SOLO.handicapFactor, 0.5);
    assert.equal(defaults.SOLO.betTiePolicy, 'MERGE_SPLIT');
    assert.equal(defaults.SOLO.betEnabled, true);
  });

  it('bảng luật admin được chặn theo số đội của thể thức', () => {
    const rules = normalizeBetRulesByFormat({ SQUAD: { betWinRanks: [1, 3] } });
    assert.deepEqual(rules.SQUAD.betWinRanks, [1]);
    assert.deepEqual(rules.DUO.betWinRanks, [1]);
    assert.deepEqual(rules.SOLO.betWinRanks, [1, 2, 3]);
  });

  it('ưu tiên snapshot trong ranking, rồi tới config theo thể thức', () => {
    const withRankingRules = settlementFromSeries({
      ...base,
      ranking: {
        ...base.ranking,
        betRules: { betEnabled: true, handicapFactor: 0, betWinRanks: [1, 2], betTiePolicy: 'STRICT_ORDER' },
      },
      config: { teamFormat: 'SQUAD', betRules: defaultBetRulesByFormat() },
    });
    assert.equal(withRankingRules.rulesSource, 'SNAPSHOT');
    assert.deepEqual(withRankingRules.rules.betWinRanks, [1, 2]);

    const withRoomRules = settlementFromSeries({
      ...base,
      config: {
        teamFormat: 'RANDOM',
        resolvedTeamFormat: 'SQUAD',
        betRules: {
          ...defaultBetRulesByFormat(),
          SQUAD: { betEnabled: true, handicapFactor: 0, betWinRanks: [1], betTiePolicy: 'VOID_GROUP' },
        },
      },
    });
    assert.equal(withRoomRules.rulesSource, 'SNAPSHOT');
    assert.equal(withRoomRules.rules.handicapFactor, 0);
    assert.deepEqual(withRoomRules.winningTeamIds, ['team_1']);
  });

  it('trận cũ thiếu snapshot chạy lại đúng như trước đây', () => {
    const legacy = settlementFromSeries(base);
    assert.equal(legacy.rulesSource, 'LEGACY');
    assert.deepEqual(legacy.rules, LEGACY_BET_RULES);
    assert.deepEqual(
      legacy.teams.map((line) => [line.teamId, line.handicap, line.betPoints]),
      [
        ['team_1', 0, 50],
        ['team_2', 1, 61],
      ]
    );
    assert.deepEqual(legacy.winningTeamIds, ['team_1']);
  });

  it('RANDOM chưa chốt thể thức thì chưa có luật snapshot', () => {
    assert.equal(resolveSeriesFormat({ teamFormat: 'RANDOM' }), undefined);
    assert.equal(resolveSeriesFormat({ teamFormat: 'RANDOM', resolvedTeamFormat: 'DUO' }), 'DUO');
    assert.equal(betRulesForFormat(defaultBetRulesByFormat(), undefined), undefined);
    assert.equal(settlementFromSeries({ ...base, config: { teamFormat: 'RANDOM' } }).rulesSource, 'LEGACY');
  });

  it('mô tả luật ngắn gọn cho tooltip', () => {
    const text = describeBetRules(settlementFromSeries({ ...base, config: { teamFormat: 'DUO', betRules: defaultBetRulesByFormat() } }));
    assert.match(text, /Chấp 0,5/);
    assert.match(text, /thắng kèo: hạng 1/);
    assert.match(text, /Gộp hạng, chia đều/);
  });

  it('hệ số 0 giữ nguyên qua normalize và mô tả là "Không chấp điểm"', () => {
    const zero = { ...defaultBetRulesByFormat().DUO, handicapFactor: 0 };
    assert.equal(normalizeBetRules(zero, defaultBetRulesByFormat().DUO).handicapFactor, 0);
    assert.equal(normalizeBetRules({}).handicapFactor, 0.5);

    const settlement = settlementFromSeries({
      ...base,
      config: { teamFormat: 'DUO', betRules: { ...defaultBetRulesByFormat(), DUO: zero } },
    });
    assert.equal(settlement.rulesSource, 'SNAPSHOT');
    assert.equal(settlement.rules.handicapFactor, 0);
    assert.match(describeBetRules(settlement), /^Không chấp điểm ·/);
    // Không chấp điểm => điểm kèo đúng bằng điểm series, hạng kèo theo hạng thật.
    for (const line of settlement.teams) {
      assert.equal(line.handicap, 0);
      assert.equal(line.betPoints, line.finalPoints);
    }
  });
});

describe('bật/tắt kèo theo thể thức', () => {
  const rules = defaultBetRulesByFormat();

  it('snapshot của phòng lấy theo thể thức đã chốt', () => {
    assert.deepEqual(roomBetRules({ config: { teamFormat: 'SOLO', betRules: rules } }).betWinRanks, [1, 2, 3]);
    assert.equal(roomBetRules({ config: { teamFormat: 'RANDOM', betRules: rules } }), undefined);
  });

  it('betEnabled false chặn đặt kèo', () => {
    assert.equal(
      isBetEnabledForRoom({ config: { teamFormat: 'SQUAD', betRules: { ...rules, SQUAD: { ...rules.SQUAD, betEnabled: false } } } }),
      false
    );
    assert.equal(isBetEnabledForRoom({ config: { teamFormat: 'SQUAD', betRules: rules } }), true);
    assert.equal(isBetEnabledForRoom({ config: undefined }), true);
  });

  it('phòng đã có snapshot thì không đổi theo cấu hình admin về sau', () => {
    const roomRules = { ...rules, DUO: { ...rules.DUO, betWinRanks: [1] } };
    const merged = resolveBetRuleSettings(
      { betRules: { ...rules, DUO: { ...rules.DUO, betEnabled: false } } },
      { betRules: roomRules }
    );
    assert.equal(merged.betRules.DUO.betEnabled, true);
    const fresh = resolveBetRuleSettings({ betRules: rules }, {});
    assert.deepEqual(fresh.betRules.SOLO.betWinRanks, [1, 2, 3]);
  });
});

describe('bet eligibility', () => {
  const player = (id, overrides = {}) => ({
    id,
    displayName: id,
    score: 10,
    isManual: false,
    status: 'BENCH',
    ...overrides,
  });
  const room = {
    allPlayers: [
      player('captain', { isCaptain: true }),
      player('team-player', { teamId: 'team_1' }),
      player('pool-player'),
      player('manual', { isManual: true }),
      player('eligible'),
    ],
    captains: [{ playerId: 'captain' }],
    availablePlayerIds: ['pool-player'],
    spinResultPlayerIds: ['captain', 'team-player', 'pool-player'],
    bets: [{ playerId: 'eligible', teamId: 'team_1' }],
  };

  it('chỉ người đủ điều kiện mới có thể bet', () => {
    assert.equal(isPlayerEligibleToBet(room, 'eligible'), true);
    for (const id of ['captain', 'team-player', 'pool-player', 'manual', 'missing']) {
      assert.equal(isPlayerEligibleToBet(room, id), false, id);
    }
  });

  it('người đã bet biến khỏi danh sách chưa bet', () => {
    assert.deepEqual(getPlayersAwaitingBet(room).map((entry) => entry.id), []);
    const pendingRoom = { ...room, bets: [] };
    assert.deepEqual(getPlayersAwaitingBet(pendingRoom).map((entry) => entry.id), ['eligible']);
  });
});
