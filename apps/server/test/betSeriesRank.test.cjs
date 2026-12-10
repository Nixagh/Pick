const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  BET_OVERRIDE_NOTE_LIMIT,
  betOutcomeOf,
  calculateBetSettlement,
  describeBetRules,
  settlementFromSeries,
} = require('@banpick/shared');

const team = (id, totalScore, name = id) => ({ id, name, totalScore });
const result = (teamId, totalPoints) => ({ teamId, teamName: teamId, totalPoints });
const lineOf = (settlement, id) => settlement.teams.find((line) => line.teamId === id);
const rules = (over = {}) => ({
  betEnabled: true,
  handicapFactor: 0.5,
  betWinRanks: [1],
  betTiePolicy: 'MERGE_SPLIT',
  ...over,
});

/**
 * Trận mẫu giống 8PDRXT: đội mạnh (MMR thấp) bị chấp 10 điểm nên thua kèo dù nhất series,
 * đội yếu hơn thắng kèo nhưng xếp hạng chung cuộc thấp hơn.
 */
const decoupledCase = (betOverride = null) =>
  calculateBetSettlement({
    finalizedAt: 1_000,
    teams: [team('green', 80), team('red', 100)],
    teamResults: [result('green', 10), result('red', 15)],
    betRules: rules(),
    betOverride,
  });

describe('seriesRank — hạng chung cuộc của trận dùng cho bảng chia tiền', () => {
  it('đội thắng kèo nhưng thua series có seriesRank lớn hơn hạng kèo', () => {
    const settlement = decoupledCase();
    assert.equal(settlement.state, 'READY');

    const green = lineOf(settlement, 'green');
    const red = lineOf(settlement, 'red');

    assert.equal(green.handicap, 10, 'đội MMR thấp hơn nhận chấp 0,5 × 20');
    assert.equal(green.betPoints, 20);
    assert.equal(green.rank, 2);
    assert.equal(green.betOutcome, 'LOSS');
    assert.equal(green.seriesRank, 1, 'nhất series theo điểm series thật');
    assert.equal(green.seriesRankFrom, 1);
    assert.equal(green.seriesRankTo, 1);

    assert.equal(red.rank, 1);
    assert.equal(red.betOutcome, 'WIN');
    assert.equal(red.seriesRank, 2);
    assert.deepEqual(settlement.winningTeamIds, ['red']);
  });

  it('điểm series bằng nhau thì cùng seriesRank và giữ dải hạng để gộp %', () => {
    const settlement = calculateBetSettlement({
      finalizedAt: 1_000,
      teams: [team('a', 100), team('b', 90), team('c', 80)],
      teamResults: [result('a', 20), result('b', 20), result('c', 5)],
      betRules: rules(),
    });

    assert.equal(lineOf(settlement, 'c').seriesRank, 1);
    for (const id of ['a', 'b']) {
      const line = lineOf(settlement, id);
      assert.equal(line.seriesRank, 2, `${id} đồng điểm series nên cùng hạng 2`);
      assert.equal(line.seriesRankFrom, 2);
      assert.equal(line.seriesRankTo, 3);
    }
    // Hạng kèo thì tách vì điểm kèo đã cộng chấp khác nhau.
    assert.equal(lineOf(settlement, 'a').rank, 2);
    assert.equal(lineOf(settlement, 'b').rank, 3);
  });

  it('STRICT_ORDER không làm seriesRank đổi theo', () => {
    const settlement = calculateBetSettlement({
      finalizedAt: 1_000,
      teams: [team('a', 100), team('b', 90), team('c', 80)],
      teamResults: [result('a', 20), result('b', 20), result('c', 5)],
      betRules: rules({ betTiePolicy: 'STRICT_ORDER' }),
    });
    assert.equal(lineOf(settlement, 'a').seriesRank, 2);
    assert.equal(lineOf(settlement, 'b').seriesRank, 2);
  });

  it('trận chưa chốt vẫn trả seriesRank bằng 0 cùng state PENDING', () => {
    const settlement = calculateBetSettlement({ finalizedAt: 0, teams: [team('a', 90)] });
    assert.equal(settlement.state, 'PENDING');
    assert.deepEqual(settlement.teams, []);
    assert.equal(settlement.override, null);
    assert.equal(settlement.overridden, false);
  });
});

describe('betOverride — admin tuyên bố lại đội thắng kèo', () => {
  it('kèo cũ VOID_GROUP hòa bị override chuyển thành thắng/thua', () => {
    const tied = calculateBetSettlement({
      finalizedAt: 1_000,
      teams: [team('green', 100), team('red', 90)],
      teamResults: [result('green', 20), result('red', 15)],
      betRules: rules({ betTiePolicy: 'VOID_GROUP' }),
    });
    assert.deepEqual(tied.drawnTeamIds, ['green', 'red']);
    assert.equal(betOutcomeOf(tied, 'green'), 'DRAW');
    assert.equal(tied.overridden, false);

    const fixed = calculateBetSettlement({
      finalizedAt: 1_000,
      teams: [team('green', 100), team('red', 90)],
      teamResults: [result('green', 20), result('red', 15)],
      betRules: rules({ betTiePolicy: 'VOID_GROUP' }),
      betOverride: { winningTeamIds: ['green'], note: 'đội đỏ bỏ giữa trận', updatedBy: 'Nixagh', updatedAt: 2_000 },
    });

    assert.equal(fixed.overridden, true);
    assert.deepEqual(fixed.winningTeamIds, ['green']);
    assert.deepEqual(fixed.drawnTeamIds, []);
    assert.equal(betOutcomeOf(fixed, 'green'), 'WIN');
    assert.equal(betOutcomeOf(fixed, 'red'), 'LOSS');
    assert.match(describeBetRules(fixed), /admin đã sửa kèo/);
  });

  it('mảng rỗng là ý kiến rõ ràng: không đội nào thắng, mọi đội thua kèo', () => {
    const settlement = decoupledCase({ winningTeamIds: [], updatedBy: 'ADMIN', updatedAt: 2_000 });
    assert.equal(settlement.overridden, true);
    assert.deepEqual(settlement.winningTeamIds, []);
    assert.equal(betOutcomeOf(settlement, 'red'), 'LOSS');
    assert.equal(betOutcomeOf(settlement, 'green'), 'LOSS');
  });

  it('override chỉ chạm kết luận kèo, hạng trận và hạng kèo giữ nguyên', () => {
    const settlement = decoupledCase({ winningTeamIds: ['green'], updatedBy: 'ADMIN', updatedAt: 2_000 });
    const green = lineOf(settlement, 'green');
    assert.equal(green.seriesRank, 1);
    assert.equal(green.rank, 2, 'hạng kèo vẫn theo điểm kèo, danh sách thắng là tuyên bố của admin');
    assert.equal(green.betOutcome, 'WIN');
    assert.equal(settlement.rules.betTiePolicy, 'MERGE_SPLIT');
  });

  it('lọc đội không thuộc trận và gộp id trùng', () => {
    const settlement = decoupledCase({
      winningTeamIds: ['ghost', 'red', 'red'],
      updatedBy: 'ADMIN',
      updatedAt: 2_000,
    });
    assert.deepEqual(settlement.override.winningTeamIds, ['red']);
    assert.equal(settlement.override.updatedBy, 'ADMIN');

    const allGhost = decoupledCase({ winningTeamIds: ['ghost'], updatedBy: 'ADMIN', updatedAt: 2_000 });
    assert.deepEqual(allGhost.override.winningTeamIds, []);
    assert.deepEqual(allGhost.winningTeamIds, []);
  });

  it('nén khoảng trắng và cắt ghi chú theo BET_OVERRIDE_NOTE_LIMIT', () => {
    const settlement = decoupledCase({
      winningTeamIds: ['green'],
      note: `  đội   xanh lá   đáng lẽ thắng \n ${'x'.repeat(BET_OVERRIDE_NOTE_LIMIT)}  `,
      updatedBy: '  ',
      updatedAt: 2_000,
    });
    assert.match(settlement.override.note, /^đội xanh lá đáng lẽ thắng x+$/);
    assert.equal(settlement.override.note.length, BET_OVERRIDE_NOTE_LIMIT);
    assert.equal(settlement.override.updatedBy, 'ADMIN');
  });

  it('không có override hợp lệ thì kết luận vẫn theo luật', () => {
    assert.equal(decoupledCase(undefined).overridden, false);
    assert.equal(decoupledCase(null).override, null);
    assert.equal(decoupledCase({ note: 'không có danh sách' }).overridden, false);
    assert.equal(decoupledCase({ winningTeamIds: 'green' }).overridden, false);
  });

  it('luật cũ LEGACY vẫn nhận override', () => {
    const settlement = calculateBetSettlement({
      finalizedAt: 1_000,
      teams: [team('a', 90), team('b', 88)],
      teamResults: [result('a', 30), result('b', 10)],
      betOverride: { winningTeamIds: ['a'], updatedBy: 'ADMIN', updatedAt: 2_000 },
    });
    assert.equal(settlement.rulesSource, 'LEGACY');
    assert.equal(settlement.overridden, true);
    assert.equal(betOutcomeOf(settlement, 'a'), 'WIN');
    assert.equal(betOutcomeOf(settlement, 'b'), 'LOSS');
    assert.deepEqual(settlement.winningTeamIds, ['a']);
  });
});

describe('settlementFromSeries đọc betOverride từ trận đã lưu', () => {
  const series = (betOverride) => ({
    ranking: {
      finalizedAt: 1_000,
      teamResults: [result('green', 10), result('red', 15)],
      betRules: rules(),
      betOverride,
    },
    teams: [team('green', 80), team('red', 100)],
    config: { teamFormat: 'DUO', resolvedTeamFormat: 'DUO' },
  });

  it('ưu tiên override trong ranking hơn kết luận theo luật snapshot', () => {
    assert.deepEqual(settlementFromSeries(series(null)).winningTeamIds, ['red']);
    const overridden = settlementFromSeries(
      series({ winningTeamIds: ['green'], updatedBy: 'ADMIN', updatedAt: 2_000 })
    );
    assert.equal(overridden.overridden, true);
    assert.deepEqual(overridden.winningTeamIds, ['green']);
  });

  it('trận thiếu teamFormat vẫn dùng được override mà không sụp', () => {
    const settlement = settlementFromSeries({
      ranking: {
        finalizedAt: 1_000,
        teamResults: [result('green', 10), result('red', 15)],
        betOverride: { winningTeamIds: ['green'], updatedBy: 'ADMIN', updatedAt: 2_000 },
      },
      teams: [team('green', 80), team('red', 100)],
      config: {},
    });
    assert.equal(settlement.rulesSource, 'LEGACY');
    assert.deepEqual(settlement.winningTeamIds, ['green']);
  });
});
