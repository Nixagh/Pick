const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { spinConfigService } = require('../dist/services/spinConfigService');
const { buildInitialConfig, cloneConfig, mergeConfig } = require('../dist/services/room/config');
const { roomPaymentRules, clonePaymentRulesSnapshot } = require('../dist/services/room/paymentRules');
const { UpdateRoomConfigSchema } = require('../dist/dtos/room');
const { validateDto, ValidationError } = require('../dist/dtos/validation');
const { sanitizePresetConfig } = require('../dist/services/roomPresetService');
const {
  BET_TEAM_COUNT_BY_FORMAT,
  EXCEPTION_SUGGEST_PERCENT,
  PAYMENT_ORDERS,
  PAYMENT_RANK_SHARE_DEFAULTS,
  SHEET_QR_LIMIT,
  betUnitFromPercent,
  betUnitPercentIntent,
  betUnitPercentOf,
  buildPaymentBreakdown,
  collectPaymentOutsiders,
  defaultPaymentRulesByFormat,
  exceptionAmountOf,
  foldSheetName,
  normalizePaymentRules,
  normalizePaymentRulesByFormat,
  paymentRulesForFormat,
  paymentSheetToBreakdown,
  paymentSheetToText,
  percentFromPotAmount,
  potChangeOf,
  sanitizePaymentSheetPayload,
  sanitizeSheetExceptionIds,
  validateRankShares,
  withPaymentOrder,
} = require('@banpick/shared');

const FORMAT = ['SOLO', 'DUO', 'SQUAD'];

const restorePaymentRules = () => {
  const before = spinConfigService.get().paymentRules;
  return () => spinConfigService.update({ paymentRules: before });
};

const team = (teamId, rank, betOutcome, members, span = null) => ({
  teamId,
  teamName: `Đội ${teamId}`,
  rank,
  rankFrom: span ? span[0] : rank,
  rankTo: span ? span[1] : rank,
  betOutcome,
  members: members.map((displayName) => ({ displayName })),
});

const rules = (format, patch = {}) => {
  const merged = { ...defaultPaymentRulesByFormat()[format], ...patch };
  // Chip và cờ bet phải theo chế độ vừa vá, không thì bản tính vẫn đọc bộ chip cũ.
  return patch.paymentOrder && patch.calcSteps === undefined && patch.betInPot === undefined
    ? withPaymentOrder(merged, patch.paymentOrder)
    : merged;
};

const bettorsOn = (teamId, count) =>
  Array.from({ length: count }, (_, index) => ({ displayName: `Bet${index + 1}`, teamId }));

const sumMembers = (share) => share.members.reduce((total, member) => total + member.amount, 0);

describe('mẫu % chia tiền theo thể thức', () => {
  it('mặc định Đội 0-100, Đôi 0-10-30-60, Đơn 0-0-0-10-15-20-25-30 và đủ 100%', () => {
    assert.deepEqual(PAYMENT_RANK_SHARE_DEFAULTS.SQUAD, [0, 100]);
    assert.deepEqual(PAYMENT_RANK_SHARE_DEFAULTS.DUO, [0, 10, 30, 60]);
    assert.deepEqual(PAYMENT_RANK_SHARE_DEFAULTS.SOLO, [0, 0, 0, 10, 15, 20, 25, 30]);

    for (const format of FORMAT) {
      const shares = PAYMENT_RANK_SHARE_DEFAULTS[format];
      assert.equal(shares.length, BET_TEAM_COUNT_BY_FORMAT[format]);
      assert.equal(validateRankShares(shares, shares.length), null);
    }
  });

  it('tổng % phải bằng 100, % trong 0..100, đủ số hạng', () => {
    assert.match(validateRankShares([0, 90], 2), /phải bằng 100 \(đang là 90%\)/);
    assert.match(validateRankShares([0, 101], 2), /% hạng 2 phải từ 0 đến 100/);
    assert.match(validateRankShares([0, 100, 0], 2), /Cần đúng 2 mức %/);
    assert.match(validateRankShares('nope', 2), /Cần đúng 2 mức %/);
  });

  it('dữ liệu rác quay về mặc định chứ không tự chia lại cho đủ 100', () => {
    assert.deepEqual(normalizePaymentRules({ rankShares: [10, 10] }, 'SQUAD').rankShares, [0, 100]);
    assert.deepEqual(normalizePaymentRules({ rankShares: [0, 50] }, 'SQUAD').rankShares, [0, 100]);
    assert.deepEqual(normalizePaymentRules(undefined, 'DUO').rankShares, [0, 10, 30, 60]);
    // % hợp lệ thì giữ nguyên từng chữ số admin đã nhập.
    assert.deepEqual(normalizePaymentRules({ rankShares: [5, 15, 25, 55] }, 'DUO').rankShares, [
      5, 15, 25, 55,
    ]);
    assert.equal(normalizePaymentRules({ paymentOrder: 'whatever' }, 'SQUAD').paymentOrder, 'BET_FIRST');
  });
});

describe('buildPaymentBreakdown ba cách tính tiền', () => {
  const squadTeams = [
    team('team_1', 1, 'WIN', ['A1', 'A2', 'A3', 'A4']),
    team('team_2', 2, 'LOSS', ['B1', 'B2', 'B3', 'B4']),
  ];

  it('BET_FIRST: B trừ trước rồi chia R theo hạng', () => {
    const breakdown = buildPaymentBreakdown({
      pot: 1_000_000,
      betUnit: 50_000,
      teams: squadTeams,
      bettors: bettorsOn('team_2', 4),
      rules: rules('SQUAD'),
    });

    assert.equal(breakdown.ok, true);
    assert.equal(breakdown.betPool, 200_000);
    assert.equal(breakdown.rankPool, 800_000);
    assert.deepEqual(breakdown.teamShares.map((share) => share.amount), [0, 800_000]);
    assert.equal(breakdown.teamShares[1].perPerson, 200_000);
    assert.equal(breakdown.betSharePerPerson, 50_000);
    assert.equal(breakdown.bettorShares.length, 4);
    assert.deepEqual(breakdown.checks, { teamTotal: 800_000, betTotal: 200_000, collected: 1_000_000 });
    assert.equal(breakdown.undistributed, 0);
  });

  it('RANK_FIRST: chia % trên toàn bộ T rồi trừ phần bet vào đội đang nộp', () => {
    const breakdown = buildPaymentBreakdown({
      pot: 1_000_000,
      betUnit: 50_000,
      teams: squadTeams,
      bettors: bettorsOn('team_2', 4),
      rules: rules('SQUAD', { paymentOrder: 'RANK_FIRST' }),
    });

    assert.equal(breakdown.rankPool, 1_000_000);
    assert.equal(breakdown.teamShares[1].betCredit, 200_000);
    assert.equal(breakdown.teamShares[1].amount, 800_000);
    assert.equal(breakdown.checks.collected, 1_000_000);
    assert.equal(breakdown.undistributed, 0);
  });

  it('SEPARATE: đội nộp theo T, người bet thua nộp thêm ngoài T', () => {
    const breakdown = buildPaymentBreakdown({
      pot: 1_000_000,
      betUnit: 50_000,
      teams: squadTeams,
      bettors: bettorsOn('team_2', 4),
      rules: rules('SQUAD', { paymentOrder: 'SEPARATE' }),
    });

    assert.equal(breakdown.teamShares[1].amount, 1_000_000);
    assert.equal(breakdown.teamShares[1].betCredit, undefined);
    assert.equal(breakdown.checks.betTotal, 200_000);
    assert.equal(breakdown.checks.collected, 1_200_000);
    assert.equal(breakdown.undistributed, 0);
  });

  it('thể thức Đơn 8 hạng: chỉ hạng 4 trở xuống phải nộp, không có bet thua', () => {
    const eight = Array.from({ length: 8 }, (_, index) =>
      team(`t${index + 1}`, index + 1, index === 0 ? 'WIN' : 'LOSS', [`P${index + 1}`])
    );
    const breakdown = buildPaymentBreakdown({
      pot: 1_000_000,
      betUnit: 100_000,
      teams: eight,
      // Người xem đặt kèo vào đội thắng kèo => không ai thua kèo, B = 0.
      bettors: bettorsOn('t1', 2),
      rules: rules('SOLO'),
    });

    assert.equal(breakdown.betLosers, 0);
    assert.equal(breakdown.betPool, 0);
    assert.deepEqual(breakdown.teamShares.map((share) => share.amount), [
      0, 0, 0, 100_000, 150_000, 200_000, 250_000, 300_000,
    ]);
    assert.equal(breakdown.checks.teamTotal, 1_000_000);
    assert.equal(breakdown.undistributed, 0);
  });

  it('nhóm đồng điểm gộp % cả dải hạng rồi chia đều', () => {
    const tied = [
      team('a', 1, 'WIN', ['A1', 'A2']),
      team('b', 2, 'LOSS', ['B1'], [2, 4]),
      team('c', 3, 'LOSS', ['C1'], [2, 4]),
      team('d', 4, 'LOSS', ['D1'], [2, 4]),
    ];
    const breakdown = buildPaymentBreakdown({
      pot: 1_000_000,
      betUnit: 0,
      teams: tied,
      bettors: [],
      rules: rules('DUO'),
    });

    assert.deepEqual(breakdown.teamShares.map((share) => share.percent), [0, 33.33, 33.33, 33.34]);
    assert.deepEqual(breakdown.teamShares[1].mergedRanks, [2, 3, 4]);
    assert.deepEqual(breakdown.teamShares.map((share) => share.amount), [0, 333_300, 333_300, 333_400]);
    assert.equal(breakdown.checks.teamTotal, 1_000_000);
    assert.match(breakdown.steps.at(-2).formula, /hạng 2\+3\+4 gộp 10%\+30%\+60%/);
  });

  it('bảng đội xếp theo hạng dù người soạn nhập lộn thứ tự', () => {
    const shuffled = [
      team('vang', 2, 'LOSS', ['V1']),
      team('la', 1, 'WIN', ['L1']),
      team('xanh', 3, 'LOSS', ['X1']),
      team('do', 4, 'LOSS', ['D1']),
    ];
    const breakdown = buildPaymentBreakdown({
      pot: 1_000_000,
      betUnit: 0,
      teams: shuffled,
      bettors: [],
      rules: rules('DUO'),
    });

    assert.deepEqual(breakdown.teamShares.map((share) => share.rank), [1, 2, 3, 4]);
    assert.deepEqual(
      breakdown.teamShares.map((share) => share.teamName),
      ['Đội la', 'Đội vang', 'Đội xanh', 'Đội do']
    );
    assert.deepEqual(breakdown.teamShares.map((share) => share.amount), [0, 100_000, 300_000, 600_000]);
    // Dòng giải thích cũng chạy lại theo đúng thứ tự hạng của bảng, đội được miễn % không có dòng.
    assert.deepEqual(
      breakdown.steps.filter((step) => step.label.startsWith('Đội ')).map((step) => step.label),
      ['Đội vang (hạng 2)', 'Đội xanh (hạng 3)', 'Đội do (hạng 4)']
    );
  });

  it('nhóm đồng điểm vẫn đứng cạnh nhau khi đội vào lộn thứ tự', () => {
    const shuffled = [
      team('c', 3, 'LOSS', ['C1'], [2, 4]),
      team('a', 1, 'WIN', ['A1']),
      team('d', 4, 'LOSS', ['D1'], [2, 4]),
      team('b', 2, 'LOSS', ['B1'], [2, 4]),
    ];
    const breakdown = buildPaymentBreakdown({
      pot: 1_000_000,
      betUnit: 0,
      teams: shuffled,
      bettors: [],
      rules: rules('DUO'),
    });

    assert.deepEqual(breakdown.teamShares.map((share) => share.rank), [1, 2, 3, 4]);
    assert.deepEqual(breakdown.teamShares.map((share) => share.percent), [0, 33.33, 33.33, 33.34]);
    assert.deepEqual(breakdown.teamShares.map((share) => share.amount), [0, 333_300, 333_300, 333_400]);
  });

  it('STRICT_ORDER không gộp hạng đồng điểm', () => {
    const tied = [
      team('a', 1, 'WIN', ['A1']),
      team('b', 2, 'LOSS', ['B1'], [2, 4]),
      team('c', 3, 'LOSS', ['C1'], [2, 4]),
      team('d', 4, 'LOSS', ['D1'], [2, 4]),
    ];
    const breakdown = buildPaymentBreakdown({
      pot: 1_000_000,
      betUnit: 0,
      teams: tied,
      bettors: [],
      rules: rules('DUO'),
      tiePolicy: 'STRICT_ORDER',
    });

    assert.deepEqual(breakdown.teamShares.map((share) => share.amount), [0, 100_000, 300_000, 600_000]);
    assert.equal(breakdown.checks.teamTotal, 1_000_000);
  });

  it('phần dư làm tròn được phát theo hạng để tổng khớp', () => {
    const eight = Array.from({ length: 8 }, (_, index) => team(`t${index + 1}`, index + 1, 'LOSS', [`P${index + 1}`]));
    const breakdown = buildPaymentBreakdown({
      pot: 100,
      betUnit: 0,
      teams: eight,
      bettors: [],
      rules: { rankShares: Array(8).fill(12.5), paymentOrder: 'BET_FIRST', betLossFallback: 'TO_LOSER_TEAMS' },
    });

    assert.deepEqual(breakdown.teamShares.map((share) => share.amount), [13, 13, 13, 13, 12, 12, 12, 12]);
    assert.equal(breakdown.checks.teamTotal, 100);
    assert.equal(breakdown.undistributed, 0);
  });

  it('chia tiền cho thành viên không thừa không thiếu', () => {
    const breakdown = buildPaymentBreakdown({
      pot: 100,
      betUnit: 0,
      teams: [team('team_1', 1, 'WIN', ['A1']), team('team_2', 2, 'LOSS', ['B1', 'B2', 'B3'])],
      bettors: [],
      rules: rules('SQUAD'),
    });

    assert.equal(breakdown.teamShares[1].amount, 100);
    assert.deepEqual(breakdown.teamShares[1].members.map((member) => member.amount), [34, 33, 33]);
    for (const share of breakdown.teamShares) {
      assert.equal(sumMembers(share), share.amount);
    }
  });

  it('% tổng ≠ 100 thì bản tính từ chối thay vì tự chia lại', () => {
    const breakdown = buildPaymentBreakdown({
      pot: 300,
      betUnit: 0,
      teams: [team('team_1', 1, 'WIN', ['A1']), team('team_2', 2, 'LOSS', ['B1'])],
      bettors: [],
      rules: { rankShares: [0, 99.5], paymentOrder: 'BET_FIRST', betLossFallback: 'LEAVE_EMPTY' },
    });

    assert.equal(breakdown.ok, false);
    assert.match(breakdown.error, /phải bằng 100 \(đang là 99\.5%\)/);
  });

  it('dư làm tròn luôn được phát hết nên bản tính không còn tiền chưa phân bổ', () => {
    const tied = [
      team('a', 1, 'LOSS', ['A1'], [1, 3]),
      team('b', 2, 'LOSS', ['B1'], [1, 3]),
      team('c', 3, 'LOSS', ['C1'], [1, 3]),
    ];
    const base = {
      pot: 10,
      betUnit: 0,
      teams: tied,
      bettors: [],
      rules: { rankShares: [33.33, 33.33, 33.34], paymentOrder: 'BET_FIRST' },
    };
    const leftEmpty = buildPaymentBreakdown({ ...base, rules: { ...base.rules, betLossFallback: 'LEAVE_EMPTY' } });
    const toTeams = buildPaymentBreakdown({ ...base, rules: { ...base.rules, betLossFallback: 'TO_LOSER_TEAMS' } });

    assert.deepEqual(leftEmpty.teamShares.map((share) => share.amount), [4, 3, 3]);
    assert.deepEqual(toTeams.teamShares.map((share) => share.amount), [4, 3, 3]);
    assert.equal(leftEmpty.checks.teamTotal, 10);
    assert.equal(toTeams.checks.teamTotal, 10);
    assert.equal(leftEmpty.undistributed, 0);
    assert.equal(toTeams.undistributed, 0);
  });

  it('tổng bet vượt T thì báo lỗi thay vì âm tiền', () => {
    const breakdown = buildPaymentBreakdown({
      pot: 100_000,
      betUnit: 50_000,
      teams: squadTeams,
      bettors: bettorsOn('team_2', 3),
      rules: rules('SQUAD'),
    });

    assert.equal(breakdown.ok, false);
    assert.match(breakdown.error, /vượt T = 100\.000/);
  });

  it('mẫu số hạng không khớp số đội thì dừng và giải thích', () => {
    const breakdown = buildPaymentBreakdown({
      pot: 100_000,
      betUnit: 0,
      teams: [team('a', 1, 'WIN', ['A1']), team('b', 2, 'LOSS', ['B1'])],
      bettors: [],
      rules: rules('SOLO'),
    });

    assert.equal(breakdown.ok, false);
    assert.match(breakdown.error, /Mẫu 8 hạng không khớp trận 2 đội/);
  });

  it('chưa có đội hoặc T âm thì trả về bản trống', () => {
    assert.match(buildPaymentBreakdown({ pot: 100, teams: [], rules: rules('SQUAD') }).error, /Chưa có đội/);
    assert.match(
      buildPaymentBreakdown({
        pot: -5,
        teams: squadTeams,
        bettors: [],
        rules: rules('SQUAD'),
      }).error,
      /số nguyên không âm/
    );
  });
});

describe('admin config chia tiền', () => {
  it('mặc định ba thể thức và snapshot không dính tham chiếu', () => {
    const config = spinConfigService.get();

    assert.deepEqual(config.paymentRules.SQUAD.rankShares, [0, 100]);
    assert.deepEqual(config.paymentRules.DUO.rankShares, [0, 10, 30, 60]);
    assert.deepEqual(config.paymentRules.SOLO.rankShares, [0, 0, 0, 10, 15, 20, 25, 30]);
    assert.equal(config.paymentRules.SQUAD.paymentOrder, 'BET_FIRST');
    assert.equal(config.paymentRules.SQUAD.betLossFallback, 'TO_LOSER_TEAMS');

    const copy = spinConfigService.get();
    copy.paymentRules.SOLO.rankShares.push(1);
    assert.equal(spinConfigService.get().paymentRules.SOLO.rankShares.length, 8);
  });

  it('chặn tổng % ≠ 100, % ngoài phạm vi, số hạng sai, cách tính lạ', () => {
    const done = restorePaymentRules();
    try {
      assert.throws(() => spinConfigService.update({ paymentRules: { DUO: { rankShares: [0, 10, 30, 55] } } }), /Tổng % chia tiền DUO phải bằng 100 \(đang là 95%\)/);
      assert.throws(() => spinConfigService.update({ paymentRules: { SQUAD: { rankShares: [0, 101] } } }), /% hạng 2 của SQUAD phải từ 0 đến 100/);
      assert.throws(() => spinConfigService.update({ paymentRules: { SQUAD: { rankShares: [50, 50, 0] } } }), /Cần đúng 2 mức % cho 2 đội của SQUAD/);
      assert.throws(() => spinConfigService.update({ paymentRules: { SOLO: { paymentOrder: 'NOPE' } } }), /Cách tính tiền SOLO không hợp lệ/);
      assert.throws(() => spinConfigService.update({ paymentRules: { SOLO: { betLossFallback: 'NOPE' } } }), /Cách xử lý phần bet thua SOLO không hợp lệ/);
      assert.throws(() => spinConfigService.update({ paymentRules: 'nope' }), /Cấu hình chia tiền không hợp lệ/);
      assert.throws(() => spinConfigService.update({ paymentRules: { DUO: 5 } }), /Cấu hình chia tiền DUO không hợp lệ/);
    } finally {
      done();
    }
  });

  it('gửi thiếu thể thức thì giữ luật đang chạy', () => {
    const done = restorePaymentRules();
    try {
      spinConfigService.update({ paymentRules: { SQUAD: { rankShares: [40, 60], paymentOrder: 'SEPARATE' } } });

      assert.deepEqual(spinConfigService.get().paymentRules.SQUAD.rankShares, [40, 60]);
      assert.equal(spinConfigService.get().paymentRules.SQUAD.paymentOrder, 'SEPARATE');
      assert.deepEqual(spinConfigService.get().paymentRules.DUO.rankShares, [0, 10, 30, 60]);
    } finally {
      done();
    }
  });

  it('% bet đầu người lưu một chữ số và thể thức khác giữ nguyên', () => {
    const done = restorePaymentRules();
    try {
      spinConfigService.update({ paymentRules: { SQUAD: { betUnitPercent: 12.5 } } });

      assert.equal(spinConfigService.get().paymentRules.SQUAD.betUnitPercent, 12.5);
      assert.equal(spinConfigService.get().paymentRules.DUO.betUnitPercent, 5);
      assert.throws(
        () => spinConfigService.update({ paymentRules: { SOLO: { betUnitPercent: 101 } } }),
        /Mức bet đầu người SOLO phải từ 0 đến 100/
      );
      assert.throws(
        () => spinConfigService.update({ paymentRules: { SOLO: { betUnitPercent: -1 } } }),
        /Mức bet đầu người SOLO phải từ 0 đến 100/
      );
      assert.throws(
        () => spinConfigService.update({ paymentRules: { SOLO: { betUnitPercent: 'abc' } } }),
        /Mức bet đầu người SOLO phải từ 0 đến 100/
      );
    } finally {
      done();
    }
  });
});

describe('phòng và preset giữ mẫu chia tiền', () => {
  it('buildInitialConfig thừa kế mẫu chia tiền của admin', () => {
    const done = restorePaymentRules();
    try {
      spinConfigService.update({ paymentRules: { SQUAD: { rankShares: [30, 70] } } });
      const config = buildInitialConfig();

      assert.deepEqual(config.paymentRules.SQUAD.rankShares, [30, 70]);
      assert.equal(config.paymentRules.SQUAD.betUnitPercent, 5);

      const copy = cloneConfig(config);
      copy.paymentRules.SQUAD.rankShares[0] = 99;
      assert.equal(config.paymentRules.SQUAD.rankShares[0], 30);
    } finally {
      done();
    }
  });

  it('admin đổi thứ tự chip thì phòng tạo sau nhận đúng chip và cờ bet', () => {
    const done = restorePaymentRules();
    try {
      spinConfigService.update({
        paymentRules: { SQUAD: { calcSteps: ['EXCEPTION', 'BET', 'RANK'], betInPot: false } },
      });
      const config = buildInitialConfig();
      const room = { config: { ...config, teamFormat: 'SQUAD', resolvedTeamFormat: 'SQUAD' } };

      assert.deepEqual(config.paymentRules.SQUAD.calcSteps, ['EXCEPTION', 'BET', 'RANK']);
      assert.equal(config.paymentRules.SQUAD.betInPot, false);
      assert.equal(config.paymentRules.SQUAD.paymentOrder, 'SEPARATE');
      assert.deepEqual(roomPaymentRules(room).calcSteps, ['EXCEPTION', 'BET', 'RANK']);

      // Snapshot của trận là bản sao riêng nên đổi chip admin sau đó không làm lệch trận đã tạo.
      spinConfigService.update({ paymentRules: { SQUAD: { calcSteps: ['BET', 'RANK', 'EXCEPTION'] } } });
      assert.deepEqual(roomPaymentRules(room).calcSteps, ['EXCEPTION', 'BET', 'RANK']);
    } finally {
      done();
    }
  });

  it('đổi config admin sau khi tạo phòng không ảnh hưởng mẫu của phòng', () => {
    const done = restorePaymentRules();
    try {
      const roomConfig = buildInitialConfig();
      spinConfigService.update({ paymentRules: { SQUAD: { rankShares: [70, 30] } } });
      const merged = mergeConfig(roomConfig, { teamFormat: 'SQUAD', resolvedTeamFormat: 'SQUAD' });

      assert.deepEqual(merged.paymentRules.SQUAD.rankShares, [0, 100]);
    } finally {
      done();
    }
  });

  it('roomPaymentRules lấy đúng mẫu theo thể thức đã chốt và trả bản clone', () => {
    const byFormat = defaultPaymentRulesByFormat();
    const room = { config: { teamFormat: 'RANDOM', resolvedTeamFormat: 'DUO', paymentRules: byFormat } };
    const picked = roomPaymentRules(room);

    assert.deepEqual(picked.rankShares, [0, 10, 30, 60]);
    picked.rankShares[1] = 55;
    assert.equal(byFormat.DUO.rankShares[1], 10);

    assert.equal(roomPaymentRules({ config: {} }), undefined);
    assert.deepEqual(
      clonePaymentRulesSnapshot(byFormat).SOLO.rankShares,
      PAYMENT_RANK_SHARE_DEFAULTS.SOLO
    );
    assert.equal(paymentRulesForFormat(byFormat, 'SQUAD').paymentOrder, 'BET_FIRST');
  });

  it('trận cũ không có paymentRules vẫn tính được bằng mẫu hiện tại', () => {
    const legacy = { config: { teamFormat: 'SQUAD', resolvedTeamFormat: 'SQUAD' } };

    assert.equal(roomPaymentRules(legacy), undefined);
    const fallback = normalizePaymentRulesByFormat(undefined);
    assert.deepEqual(fallback.SQUAD.rankShares, [0, 100]);
    const breakdown = buildPaymentBreakdown({
      pot: 500_000,
      betUnit: 0,
      teams: [team('team_1', 1, 'WIN', ['A1', 'A2']), team('team_2', 2, 'LOSS', ['B1', 'B2'])],
      bettors: [],
      rules: fallback.SQUAD,
    });

    assert.equal(breakdown.teamShares[1].amount, 500_000);
    assert.equal(breakdown.checks.collected, 500_000);
  });

  it('host không patch được mẫu chia tiền, preset admin thì có', () => {
    assert.throws(
      () => validateDto(UpdateRoomConfigSchema, { paymentRules: { SQUAD: { rankShares: [50, 50] } } }),
      ValidationError
    );
    assert.throws(() => validateDto(UpdateRoomConfigSchema, { paymentRules: {} }), ValidationError);

    const preset = sanitizePresetConfig({
      teamFormat: 'SQUAD',
      paymentRules: { SQUAD: { rankShares: [20, 80], paymentOrder: 'RANK_FIRST' } },
      hacked: true,
    });

    assert.deepEqual(preset.paymentRules.SQUAD.rankShares, [20, 80]);
    assert.equal(preset.paymentRules.SQUAD.paymentOrder, 'RANK_FIRST');
    assert.equal(preset.hacked, undefined);
  });

  it('preset chặn % tổng ≠ 100', () => {
    assert.throws(
      () => sanitizePresetConfig({ paymentRules: { SQUAD: { rankShares: [10, 10] } } }),
      /Tổng % chia tiền SQUAD/
    );
  });
});

describe('bảng chia tiền public', () => {
  const rawPayload = () => ({
    format: 'SQUAD',
    roomCode: 'ab12cd',
    pot: '1000000',
    betUnit: 50000,
    tiePolicy: 'STRICT_ORDER',
    token: 'secret-token',
    email: 'owner@example.com',
    rules: { rankShares: [0, 100], paymentOrder: 'BET_FIRST', betLossFallback: 'TO_LOSER_TEAMS' },
    teams: [
      {
        teamId: 'internal-team-id',
        teamName: '  Một   ',
        rank: 1,
        betOutcome: 'WIN',
        members: [
          { displayName: 'A1', userId: 'secret-user', email: 'a@b.c' },
          'A2',
        ],
      },
      { teamId: 'internal-2', teamName: 'Hai', rank: 2, betOutcome: 'LOSS', members: ['B1'] },
    ],
    bettors: [
      { displayName: 'Bet1', teamIndex: 1, userId: 'secret-bettor' },
      { displayName: 'Bet2', teamIndex: 99 },
      { displayName: 'Bet3', teamIndex: -4 },
    ],
  });

  it('whitelist loại toàn bộ id, email, token khỏi payload', () => {
    const payload = sanitizePaymentSheetPayload(rawPayload());
    const serialized = JSON.stringify(payload);

    assert.equal(payload.roomCode, 'AB12CD');
    assert.equal(payload.pot, 1_000_000);
    assert.equal(payload.tiePolicy, 'STRICT_ORDER');
    assert.deepEqual(payload.teams[0].members, ['A1', 'A2']);
    assert.equal(payload.teams[0].teamName, 'Một');
    assert.deepEqual(payload.bettors, [
      { displayName: 'Bet1', teamIndex: 1 },
      { displayName: 'Bet2', teamIndex: 1 },
      { displayName: 'Bet3', teamIndex: 0 },
    ]);
    for (const leak of ['secret', 'example.com', 'userId', 'email', 'token', 'internal-team-id']) {
      assert.equal(serialized.includes(leak), false, `payload vẫn chứa ${leak}`);
    }
  });

  it('chặn payload rác: đội quá trần, số âm, dữ liệu không phải mảng', () => {
    const payload = sanitizePaymentSheetPayload({
      pot: -7,
      betUnit: Number.NaN,
      teams: Array.from({ length: 20 }, (_, index) => ({
        teamName: `Đ${index}`,
        rank: index + 1,
        members: Array.from({ length: 20 }, (__, m) => `M${m}`),
      })),
      bettors: 'nope',
      rules: { rankShares: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
    });

    assert.equal(payload.teams.length, 8);
    assert.equal(payload.teams[0].members.length, 8);
    assert.equal(payload.pot, 0);
    assert.equal(payload.betUnit, 0);
    assert.deepEqual(payload.bettors, []);
    assert.deepEqual(payload.rules.rankShares, [0, 100]);
  });

  it('bản tính từ payload chỉ đọc: không sửa payload và không đổi kết quả giữa hai lần tính', () => {
    const payload = sanitizePaymentSheetPayload(rawPayload());
    const snapshot = JSON.parse(JSON.stringify(payload));

    const first = paymentSheetToBreakdown(payload);
    first.teamShares[1].amount = 0;
    first.teamShares[1].members.length = 0;
    const second = paymentSheetToBreakdown(payload);

    assert.deepEqual(JSON.parse(JSON.stringify(payload)), snapshot);
    assert.equal(second.teamShares[1].amount, 900_000);
    assert.deepEqual(second.bettorShares.map((bettor) => bettor.amount), [50_000, 50_000]);
    assert.equal(second.bettorShares.length, 2);
    assert.equal(second.checks.collected, 1_000_000);
    assert.deepEqual(second.steps.map((step) => step.label), first.steps.map((step) => step.label));
  });
});

describe('mức bet đầu người theo % của T', () => {
  const sheetPayload = (patch = {}) =>
    sanitizePaymentSheetPayload({
      format: 'SQUAD',
      pot: 1_000_000,
      betUnit: 50_000,
      ...patch,
      rules: { rankShares: [0, 100], ...(patch.rules || {}) },
      teams: [
        { teamName: 'Một', rank: 1, betOutcome: 'WIN', members: ['A1'] },
        { teamName: 'Hai', rank: 2, betOutcome: 'LOSS', members: ['B1'] },
      ],
      bettors: patch.bettors === undefined ? [{ displayName: 'Bet1', teamIndex: 1 }] : patch.bettors,
    });

  it('mặc định 5% của T cho cả ba thể thức', () => {
    for (const format of FORMAT) {
      assert.equal(defaultPaymentRulesByFormat()[format].betUnitPercent, 5);
    }
    assert.equal(normalizePaymentRules({ rankShares: [0, 100] }, 'SQUAD').betUnitPercent, 5);
  });

  it('% rác quay về mặc định, % hợp lệ giữ một chữ số thập phân', () => {
    assert.equal(normalizePaymentRules({ betUnitPercent: 120 }, 'SQUAD').betUnitPercent, 5);
    assert.equal(normalizePaymentRules({ betUnitPercent: -3 }, 'SQUAD').betUnitPercent, 5);
    assert.equal(normalizePaymentRules({ betUnitPercent: 'nope' }, 'SQUAD').betUnitPercent, 5);
    assert.equal(normalizePaymentRules({ betUnitPercent: 7.55 }, 'SQUAD').betUnitPercent, 7.6);
    assert.equal(normalizePaymentRules({ betUnitPercent: 0 }, 'SQUAD').betUnitPercent, 0);
  });

  it('chỉ suy tiền từ % khi request gửi kèm %, sheet cũ betUnit 0 giữ nguyên 0', () => {
    assert.equal(sheetPayload({ betUnit: 0, rules: { betUnitPercent: 7 } }).betUnit, 70_000);
    assert.equal(sheetPayload({ betUnit: 0 }).betUnit, 0);
    assert.equal(sheetPayload({ pot: 0, betUnit: 0, rules: { betUnitPercent: 7 } }).betUnit, 0);
    assert.equal(sheetPayload({ betUnit: 120_000, rules: { betUnitPercent: 7 } }).betUnit, 120_000);
  });

  it('suy % hiển thị từ tiền đã lưu, T trống thì dùng % trong luật', () => {
    assert.equal(betUnitPercentOf(sheetPayload()), 5);
    assert.equal(betUnitPercentOf(sheetPayload({ betUnit: 150_000 })), 15);
    assert.equal(betUnitPercentOf(sheetPayload({ pot: 0, betUnit: 0, rules: { betUnitPercent: 8 } })), 8);
    assert.equal(betUnitFromPercent(1_000_000, 7.5), 75_000);
    assert.equal(betUnitFromPercent(-5, 50), 0);
  });

  it('gõ T theo từng chữ số vẫn giữ nguyên % đã chọn, không nuôi sai số làm tròn', () => {
    const typePot = (digits) => {
      let payload = sheetPayload({ pot: 0, betUnit: 0 });
      let typed = '';
      for (const key of String(digits)) {
        typed += key;
        payload = { ...payload, ...potChangeOf(payload, Number(typed)) };
      }
      return payload;
    };

    for (const digits of [100_000, 200_000, 500_000, 1_500_000]) {
      const payload = typePot(digits);
      assert.equal(betUnitPercentOf(payload), 5, `T=${digits}`);
      assert.equal(payload.betUnit, betUnitFromPercent(digits, 5), `T=${digits}`);
    }
  });

  it('đổi % trước rồi nhập T thì tiền theo % mới, % không nhảy khi sửa T', () => {
    const empty = sheetPayload({ pot: 0, betUnit: 0 });
    const base = { ...empty, rules: { ...empty.rules, betUnitPercent: 12 } };
    const payload = { ...base, ...potChangeOf(base, 250_000) };

    assert.equal(payload.betUnit, 30_000);
    assert.equal(betUnitPercentOf(payload), 12);
    assert.deepEqual(potChangeOf(payload, 900_000), { pot: 900_000, betUnit: 108_000 });
    assert.equal(betUnitPercentIntent(payload), 12);
  });

  it('% nhỏ vẫn giữ % ý định ở T làm tròn lệch, sheet cũ không có % thì suy từ tiền', () => {
    assert.deepEqual(potChangeOf(sheetPayload({ pot: 0, betUnit: 0 }), 10), { pot: 10, betUnit: 1 });
    assert.equal(betUnitPercentOf(sheetPayload({ pot: 10, betUnit: 1 })), 5);

    const legacy = sheetPayload({ betUnit: 150_000, rules: { betUnitPercent: 5 } });
    assert.equal(betUnitPercentOf(legacy), 15);
    assert.equal(betUnitPercentIntent(legacy), 5);
  });

  it('T rác hoặc âm bị kẹp về 0 và tiền theo đó cũng bằng 0', () => {
    const base = sheetPayload({ pot: 0, betUnit: 0 });
    assert.deepEqual(potChangeOf(base, -500_000), { pot: 0, betUnit: 0 });
    assert.deepEqual(potChangeOf(base, Number.NaN), { pot: 0, betUnit: 0 });
    assert.deepEqual(potChangeOf(base, 250_400.6), { pot: 250_401, betUnit: 12_520 });
  });

  it('bettorRows liệt kê cả người thắng kèo với 0% và xếp người phải nộp lên trước', () => {
    const breakdown = paymentSheetToBreakdown(
      sheetPayload({
        bettors: [
          { displayName: 'BetThang', teamIndex: 0 },
          { displayName: 'BetThua1', teamIndex: 1 },
          { displayName: 'BetThua2', teamIndex: 1 },
        ],
      })
    );

    assert.deepEqual(
      breakdown.bettorRows.map((row) => [row.displayName, row.percent, row.amount]),
      [
        ['BetThua1', 5, 50_000],
        ['BetThua2', 5, 50_000],
        ['BetThang', 0, 0],
      ]
    );
    assert.deepEqual(
      breakdown.bettorRows.map((row) => [row.teamName, row.betOutcome]),
      [
        ['Hai', 'LOSS'],
        ['Hai', 'LOSS'],
        ['Một', 'WIN'],
      ]
    );
    assert.equal(breakdown.bettorRows.length, 3);
    assert.equal(breakdown.bettorShares.length, 2);
  });

  it('không có ai bet thua thì mọi dòng 0% nhưng vẫn giữ % đã cấu hình khi T trống', () => {
    const breakdown = paymentSheetToBreakdown(sheetPayload({ betUnit: 0 }));
    assert.deepEqual(
      breakdown.bettorRows.map((row) => [row.percent, row.amount]),
      [[0, 0]]
    );
    assert.equal(betUnitPercentOf(sheetPayload({ betUnit: 0 })), 5);
  });
});


describe('chip thứ tự bước tính', () => {
  const squads = [
    team('t1', 1, 'WIN', ['A1']),
    team('t2', 2, 'LOSS', ['B1']),
  ];
  const run = (rules, patch = {}) =>
    buildPaymentBreakdown({
      pot: 1_000_000,
      betUnit: 50_000,
      teams: squads,
      bettors: bettorsOn('t2', 4),
      rules,
      ...patch,
    });

  it('thiếu calcSteps thì suy từ paymentOrder, tiền không đổi so với ba chế độ cũ', () => {
    for (const order of PAYMENT_ORDERS) {
      const legacy = run({ rankShares: [0, 100], paymentOrder: order, betLossFallback: 'TO_LOSER_TEAMS' });
      const explicit = run(
        withPaymentOrder({ rankShares: [0, 100], paymentOrder: order, betLossFallback: 'TO_LOSER_TEAMS' }, order)
      );
      assert.deepEqual(
        explicit.teamShares.map((share) => share.amount),
        legacy.teamShares.map((share) => share.amount)
      );
      assert.deepEqual(explicit.checks, legacy.checks);
      assert.deepEqual(
        explicit.steps.map((step) => step.label),
        legacy.steps.map((step) => step.label)
      );
    }
  });

  it('normalizePaymentRules hàn lại paymentOrder theo đúng bộ chip', () => {
    const moved = normalizePaymentRules(
      {
        rankShares: [0, 100],
        paymentOrder: 'BET_FIRST',
        calcSteps: ['RANK', 'BET', 'EXCEPTION'],
        betInPot: true,
      },
      'SQUAD'
    );
    assert.equal(moved.paymentOrder, 'RANK_FIRST');
    assert.deepEqual(moved.calcSteps, ['RANK', 'BET', 'EXCEPTION']);
    assert.equal(moved.betInPot, true);

    const outside = normalizePaymentRules(
      { rankShares: [0, 100], paymentOrder: 'BET_FIRST', betInPot: false },
      'SQUAD'
    );
    assert.equal(outside.paymentOrder, 'SEPARATE');
    assert.equal(outside.betInPot, false);
  });

  it('chip BET trước RANK nhưng ngoài T: đội nộp trọn T, bet cộng thêm', () => {
    const breakdown = run({
      rankShares: [0, 100],
      paymentOrder: 'BET_FIRST',
      betLossFallback: 'TO_LOSER_TEAMS',
      calcSteps: ['BET', 'RANK', 'EXCEPTION'],
      betInPot: false,
    });
    assert.equal(breakdown.rankPool, 1_000_000);
    assert.equal(breakdown.teamShares[1].amount, 1_000_000);
    assert.equal(breakdown.checks.collected, 1_200_000);
    assert.equal(breakdown.undistributed, 0);
  });

  it('chip rác (thiếu bước, trùng bước) quay về thứ tự của paymentOrder', () => {
    for (const bad of [['BET', 'RANK'], ['BET', 'BET', 'RANK'], ['NOPE', 'BET', 'RANK'], 'nope']) {
      const normalized = normalizePaymentRules(
        { rankShares: [0, 100], paymentOrder: 'RANK_FIRST', calcSteps: bad },
        'SQUAD'
      );
      assert.deepEqual(normalized.calcSteps, ['EXCEPTION', 'RANK', 'BET'], `bỏ qua ${JSON.stringify(bad)}`);
    }
  });

  it('admin lưu thứ tự chip và suy lại chế độ cũ kèm theo', () => {
    const done = restorePaymentRules();
    try {
      spinConfigService.update({
        paymentRules: { SQUAD: { calcSteps: ['EXCEPTION', 'BET', 'RANK'], betInPot: true } },
      });
      const saved = spinConfigService.get().paymentRules.SQUAD;
      assert.deepEqual(saved.calcSteps, ['EXCEPTION', 'BET', 'RANK']);
      assert.equal(saved.paymentOrder, 'BET_FIRST');

      spinConfigService.update({ paymentRules: { SQUAD: { paymentOrder: 'SEPARATE' } } });
      const reset = spinConfigService.get().paymentRules.SQUAD;
      assert.deepEqual(reset.calcSteps, ['EXCEPTION', 'RANK', 'BET']);
      assert.equal(reset.betInPot, false);

      assert.throws(
        () => spinConfigService.update({ paymentRules: { SQUAD: { calcSteps: ['BET', 'RANK'] } } }),
        /Thứ tự bước tính SQUAD không hợp lệ/
      );
      assert.throws(
        () => spinConfigService.update({ paymentRules: { SQUAD: { calcSteps: 'nope' } } }),
        /Thứ tự bước tính SQUAD không hợp lệ/
      );
    } finally {
      done();
    }
  });
});

describe('ngoại lệ trong bản chia tiền', () => {
  const squads = [
    team('t1', 1, 'WIN', ['A1']),
    team('t2', 2, 'LOSS', ['B1']),
  ];
  const baseRules = (patch = {}) => ({
    rankShares: [0, 100],
    paymentOrder: 'BET_FIRST',
    betLossFallback: 'LEAVE_EMPTY',
    ...patch,
  });
  const base = (patch = {}) =>
    buildPaymentBreakdown({ pot: 1_000_000, betUnit: 0, teams: squads, rules: baseRules(), ...patch });

  it('% tính trên T, tiền giữ nguyên, dòng rác bị bỏ', () => {
    const breakdown = base({
      exceptions: [
        { displayName: '  Mạnh ', mode: 'PERCENT', value: 5, direction: 'IN' },
        { displayName: 'Xoăn', mode: 'AMOUNT', value: 123456.7, direction: 'OUT' },
        { displayName: '', mode: 'AMOUNT', value: 1000, direction: 'IN' },
        { displayName: 'Âm', mode: 'PERCENT', value: -5, direction: 'IN' },
        { displayName: 'Sai hướng', mode: 'PERCENT', value: 5, direction: 'NOPE' },
        { displayName: 'Sai kiểu', mode: 'NOPE', value: 5, direction: 'IN' },
      ],
    });
    assert.deepEqual(
      breakdown.exceptionRows.map((row) => [row.displayName, row.amount, row.signed]),
      [
        ['Mạnh', 50_000, 50_000],
        ['Xoăn', 123_457, -123_457],
      ]
    );
    assert.equal(breakdown.exceptionNet, -73_457);
  });

  it('chip ngoại lệ trước RANK: nộp thêm thì đội chia ít đi, tổng vẫn khớp T', () => {
    const breakdown = base({
      exceptions: [{ displayName: 'Mạnh', mode: 'AMOUNT', value: 100_000, direction: 'IN' }],
    });
    assert.equal(breakdown.rankPool, 900_000);
    assert.equal(breakdown.teamShares[1].amount, 900_000);
    assert.equal(breakdown.checks.collected, 1_000_000);
    assert.equal(breakdown.undistributed, 0);
    const rankIndex = breakdown.steps.findIndex((step) => step.label === 'Phần chia theo hạng');
    const exceptionIndex = breakdown.steps.findIndex((step) => step.label.startsWith('Ngoại lệ'));
    assert.ok(exceptionIndex >= 0 && exceptionIndex < rankIndex, 'ngoại lệ phải được nói trước bước chia hạng');
    assert.equal(breakdown.steps[exceptionIndex].amount, 100_000);
  });

  it('chip ngoại lệ sau RANK: thành tiền dư ngoài T và đội không đổi phần chia', () => {
    const breakdown = base({
      rules: baseRules({ calcSteps: ['BET', 'RANK', 'EXCEPTION'], betInPot: true }),
      exceptions: [{ displayName: 'Mạnh', mode: 'PERCENT', value: 10, direction: 'IN' }],
    });
    assert.equal(breakdown.rankPool, 1_000_000);
    assert.equal(breakdown.teamShares[1].amount, 1_000_000);
    assert.equal(breakdown.exceptionNet, 100_000);
    assert.equal(breakdown.checks.collected, 1_100_000);
    assert.equal(breakdown.undistributed, -100_000);
    assert.equal(
      breakdown.steps.some((step) => step.label === 'Dư ngoài T'),
      true
    );
  });

  it('nhận ra trước bước chia thì phần của đội phình lên đúng số tiền rút', () => {
    const breakdown = base({
      exceptions: [{ displayName: 'Yếu', mode: 'AMOUNT', value: 200_000, direction: 'OUT' }],
    });
    assert.equal(breakdown.rankPool, 1_200_000);
    assert.equal(breakdown.teamShares[1].amount, 1_200_000);
    assert.equal(breakdown.exceptionNet, -200_000);
    assert.equal(breakdown.checks.collected, 1_000_000);
    assert.equal(breakdown.undistributed, 0);
  });

  it('không có ngoại lệ thì exceptionRows rỗng và tiền y như cũ', () => {
    const breakdown = base();
    assert.deepEqual(breakdown.exceptionRows, []);
    assert.equal(breakdown.exceptionNet, 0);
    assert.equal(breakdown.rankPool, 1_000_000);
    assert.equal(
      breakdown.steps.some((step) => step.label.startsWith('Ngoại lệ')),
      false
    );
  });
});

describe('whitelist ngoại lệ và QR trên payload chia sẻ', () => {
  const payloadWith = (patch = {}) =>
    sanitizePaymentSheetPayload({
      format: 'SQUAD',
      pot: 1_000_000,
      betUnit: 0,
      rules: { rankShares: [0, 100], paymentOrder: 'BET_FIRST' },
      teams: [
        { teamName: 'Một', rank: 1, betOutcome: 'WIN', members: ['A1'] },
        { teamName: 'Hai', rank: 2, betOutcome: 'LOSS', members: ['B1'] },
      ],
      ...patch,
    });

  it('giữ dòng ngoại lệ hợp lệ, bỏ dòng rác và kẹp % về 100', () => {
    const payload = payloadWith({
      exceptions: [
        { displayName: '  Mạnh ', mode: 'PERCENT', value: '12.5', direction: 'IN', userId: 'secret' },
        { displayName: 'Yếu', mode: 'AMOUNT', value: 300000, direction: 'OUT' },
        { displayName: '   ', mode: 'AMOUNT', value: 1000, direction: 'IN' },
        { displayName: 'Rác', mode: 'NOPE', value: 1000, direction: 'IN' },
        { displayName: 'Không hướng', mode: 'AMOUNT', value: 1000 },
        { displayName: 'Tràn', mode: 'PERCENT', value: 150, direction: 'IN' },
      ],
    });
    assert.deepEqual(payload.exceptions, [
      { displayName: 'Mạnh', mode: 'PERCENT', value: 12.5, direction: 'IN' },
      { displayName: 'Yếu', mode: 'AMOUNT', value: 300000, direction: 'OUT' },
      { displayName: 'Tràn', mode: 'PERCENT', value: 100, direction: 'IN' },
    ]);
    assert.equal(JSON.stringify(payload).includes('secret'), false);
  });

  it('trần 20 dòng ngoại lệ', () => {
    const payload = payloadWith({
      exceptions: Array.from({ length: 30 }, (_, index) => ({
        displayName: `N${index}`,
        mode: 'AMOUNT',
        value: 1000,
        direction: 'IN',
      })),
    });
    assert.equal(payload.exceptions.length, 20);
    assert.equal(payload.exceptions[19].displayName, 'N19');
  });

  it('chỉ nhận data URL ảnh cho QR, mọi chuỗi khác bị loại', () => {
    const png = `data:image/png;base64,${'A'.repeat(64)}`;
    assert.equal(payloadWith({ qr: png }).qr, png);
    for (const bad of [
      'https://example.com/qr.png',
      'data:text/html;base64,PHNjcmlwdD4=',
      'data:image/svg+xml;base64,AAAA',
      png.replace('image/png', 'image/gif'),
      'data:image/png;base64,not base64@@',
      42,
      '',
    ]) {
      assert.equal(payloadWith({ qr: bad }).qr, undefined, `nhận cả ${String(bad).slice(0, 32)}`);
    }
  });

  it('QR quá trần 400KB bị loại còn payload vẫn đọc được', () => {
    const huge = `data:image/png;base64,${'A'.repeat(SHEET_QR_LIMIT + 1)}`;
    const payload = payloadWith({ qr: huge, pot: 250_000 });
    assert.equal(payload.qr, undefined);
    assert.equal(payload.pot, 250_000);
  });

  it('link cũ không có exceptions/qr vẫn tính đúng và serialize gọn', () => {
    const payload = payloadWith();
    assert.equal('exceptions' in payload, false);
    assert.equal('qr' in payload, false);
    const breakdown = paymentSheetToBreakdown(payload);
    assert.equal(breakdown.ok, true);
    assert.deepEqual(breakdown.exceptionRows, []);
  });

  it('tách id tài khoản thẳng hàng với dòng ngoại lệ đã sạch', () => {
    const hex = '507f1f77bcf86cd799439011';
    const rows = [
      { displayName: 'Mạnh', mode: 'PERCENT', value: 10, direction: 'IN', userId: hex },
      { displayName: 'Yếu', mode: 'AMOUNT', value: 1000, direction: 'OUT' },
      // Dòng rác bị bỏ thì id của nó cũng phải biến mất để mảng không lệch.
      { displayName: 'Rác', mode: 'NOPE', value: 5, direction: 'IN', userId: hex },
      { displayName: '   ', mode: 'AMOUNT', value: 5, direction: 'IN', userId: hex },
      { displayName: 'Id rác', mode: 'AMOUNT', value: 5, direction: 'IN', userId: 'secret' },
      { displayName: 'Hoa', mode: 'AMOUNT', value: 5, direction: 'IN', userId: hex.toUpperCase() },
    ];
    assert.deepEqual(sanitizeSheetExceptionIds(rows), [hex, null, null, hex]);
    assert.deepEqual(payloadWith({ exceptions: rows }).exceptions, [
      { displayName: 'Mạnh', mode: 'PERCENT', value: 10, direction: 'IN' },
      { displayName: 'Yếu', mode: 'AMOUNT', value: 1000, direction: 'OUT' },
      { displayName: 'Id rác', mode: 'AMOUNT', value: 5, direction: 'IN' },
      { displayName: 'Hoa', mode: 'AMOUNT', value: 5, direction: 'IN' },
    ]);
  });

  it('payload chia sẻ không bao giờ mang id ngoại lệ', () => {
    const hex = '507f1f77bcf86cd799439011';
    const payload = payloadWith({
      exceptions: [{ displayName: 'Mạnh', mode: 'AMOUNT', value: 1000, direction: 'IN', userId: hex }],
    });
    const serialized = JSON.stringify(payload);
    assert.deepEqual(payload.exceptions, [
      { displayName: 'Mạnh', mode: 'AMOUNT', value: 1000, direction: 'IN' },
    ]);
    for (const leak of ['userId', hex, hex.toUpperCase()]) {
      assert.equal(serialized.includes(leak), false, `payload vẫn chứa ${leak}`);
    }
  });

  it('mảng id chịu cùng trần 20 dòng và trả rỗng khi dữ liệu rác', () => {
    const hex = '507f1f77bcf86cd799439011';
    const many = Array.from({ length: 30 }, (_, index) => ({
      displayName: `N${index}`,
      mode: 'AMOUNT',
      value: 1000,
      direction: 'IN',
      userId: hex,
    }));
    assert.equal(sanitizeSheetExceptionIds(many).length, 20);
    assert.deepEqual(sanitizeSheetExceptionIds('nope'), []);
    assert.deepEqual(sanitizeSheetExceptionIds(undefined), []);
  });
});

describe('ô % ⇄ ô tiền của dòng ngoại lệ', () => {
  const T = 1_000_000;

  it('suy tiền từ % và ngược lại', () => {
    assert.equal(exceptionAmountOf({ mode: 'PERCENT', value: 12.5 }, T), 125_000);
    assert.equal(exceptionAmountOf({ mode: 'AMOUNT', value: 125_000.4 }, T), 125_000);
    assert.equal(percentFromPotAmount(T, 125_000), 12.5);
    assert.equal(percentFromPotAmount(T, 333_333), 33.33);
  });

  it('T trống thì % bằng 0, tiền vượt T vẫn kẹp 100, tiền âm về 0', () => {
    assert.equal(percentFromPotAmount(0, 125_000), 0);
    assert.equal(percentFromPotAmount(T, 1_500_000), 100);
    assert.equal(percentFromPotAmount(T, -5), 0);
    assert.equal(exceptionAmountOf({ mode: 'AMOUNT', value: -5 }, T), 0);
  });

  it('% lẻ 2 chữ số nên tiền nạp nhỏ dưới 0,01% của T hiện 0%', () => {
    // Ô tiền vẫn là giá trị thật (mode = AMOUNT); chỉ ô % suy ra bị làm tròn về 0.
    assert.equal(percentFromPotAmount(T, 7), 0);
    assert.equal(exceptionAmountOf({ mode: 'AMOUNT', value: 7 }, T), 7);
  });

  it('tiền → % → tiền giữ nguyên khi trùng bậc làm tròn của %', () => {
    for (const amount of [100, 9_900, 333_300, 1_000_000]) {
      const percent = percentFromPotAmount(T, amount);
      assert.equal(betUnitFromPercent(T, percent), amount, `${amount} ↔ ${percent}%`);
    }
  });

  it('foldSheetName hạ chữ hoa trước nên Đ khớp d', () => {
    assert.equal(foldSheetName('Đội 1'), 'doi 1');
    assert.equal(foldSheetName('NGUYỄN Thị  A'), 'nguyen thi a');
  });
});

describe('bản văn bản thuần của bảng chia tiền', () => {
  const sheet = (patch = {}) =>
    sanitizePaymentSheetPayload({
      format: 'SQUAD',
      roomCode: 'qaduo1',
      pot: 1_000_000,
      betUnit: 50_000,
      rules: { rankShares: [60, 40] },
      teams: [
        { teamName: 'Một', rank: 1, betOutcome: 'WIN', members: ['A1', 'A2'] },
        { teamName: 'Hai', rank: 2, betOutcome: 'LOSS', members: ['B1'] },
      ],
      bettors: [
        { displayName: 'BetThua', teamIndex: 1 },
        { displayName: 'BetThang', teamIndex: 0 },
      ],
      ...patch,
    });

  it('có tiêu đề kèm mã trận, T và dòng tổng kết', () => {
    const text = paymentSheetToText(sheet());
    const head = text.split('\n')[0];
    assert.equal(head, 'BẢNG CHIA TIỀN THAM KHẢO · QADUO1');
    assert.match(text, /T 1\.000\.000 · bet thua 5%/);
    assert.match(text, /2 đội · 1 người bet thua/);
    assert.match(text, /Đội nhận 950\.000 · bet thua nộp 50\.000 · tổng thu 1\.000\.000/);
  });

  it('liệt kê từng đội kèm hạng, %, tiền và số của mỗi người', () => {
    const lines = paymentSheetToText(sheet()).split('\n');
    assert.ok(lines.includes('Hạng 1 · Một · 60% · 570.000'), lines.join('\n'));
    assert.ok(lines.includes('  - A1: 285.000'), lines.join('\n'));
    assert.ok(lines.includes('Hạng 2 · Hai · 40% · 380.000'), lines.join('\n'));
  });

  it('chỉ ghi người bet phải nộp, thắng kèo đứng ngoài', () => {
    const text = paymentSheetToText(sheet());
    assert.match(text, /BET THUA NỘP[\s\S]*BetThua \(Hai\) · 5% · 50\.000/);
    assert.equal(text.includes('BetThang'), false);
  });

  it('bảng không có người nộp thì dòng bet ghi rõ không có', () => {
    const text = paymentSheetToText(sheet({ bettors: [] }));
    assert.match(text, /BET THUA NỘP\n {2}không có/);
  });

  it('ngoại lệ có dấu cộng cho nộp thêm, trừ cho nhận ra', () => {
    const text = paymentSheetToText(
      sheet({ exceptions: [
        { displayName: 'Mạnh', mode: 'AMOUNT', value: 100_000, direction: 'IN' },
        { displayName: 'Lan', mode: 'PERCENT', value: 5, direction: 'OUT' },
      ] })
    );
    assert.match(text, /NGOẠI LỆ/);
    assert.match(text, /\+ Mạnh · Nộp thêm · 100\.000/);
    assert.match(text, /- Lan · Nhận ra · 50\.000/);
  });

  it('nhóm đồng điểm hiện dải hạng gộp', () => {
    const text = paymentSheetToText(
      sheet({
        teams: [
          { teamName: 'Một', rank: 1, rankFrom: 1, rankTo: 2, betOutcome: 'WIN', members: ['A1'] },
          { teamName: 'Hai', rank: 1, rankFrom: 1, rankTo: 2, betOutcome: 'WIN', members: ['B1'] },
        ],
        bettors: [],
      })
    );
    assert.ok(text.includes('Hạng 1=2'), text);
  });

  it('kèm các bước tính đúng số bước của bản breakdown', () => {
    const payload = sheet();
    const text = paymentSheetToText(payload);
    const steps = paymentSheetToBreakdown(payload).steps;
    assert.ok(text.includes('CÁCH TÍNH'));
    steps.forEach((step, index) => {
      assert.ok(
        text.includes(`  ${index + 1}. ${step.label}: ${step.formula} = `),
        `thiếu bước ${index + 1} trong bản text`
      );
    });
  });

  it('không lộ id tài khoản của dòng ngoại lệ', () => {
    const hex = '507f1f77bcf86cd799439011';
    const payload = sheet({
      exceptions: [{ displayName: 'Mạnh', mode: 'AMOUNT', value: 100_000, direction: 'IN', userId: hex }],
    });
    const text = paymentSheetToText(payload);
    assert.equal(text.toLowerCase().includes(hex), false);
    assert.equal(text.includes('userId'), false);
  });

  it('bảng vượt T trả dòng lỗi thay vì ném', () => {
    const text = paymentSheetToText(sheet({ pot: 100_000, betUnit: 900_000 }));
    assert.match(text, /^BẢNG CHIA TIỀN THAM KHẢO · QADUO1\nKhông tính được: /);
  });
});

describe('gợi ý ngoại lệ · tài khoản toàn hệ thống không có mặt trong phòng', () => {
  it('mặc định 5 % cho chip gợi ý', () => {
    assert.equal(EXCEPTION_SUGGEST_PERCENT, 5);
  });

  it('loại người có mặt trong phòng theo id tài khoản', () => {
    const outsiders = collectPaymentOutsiders(
      [
        { userId: 'u1', displayName: 'Một' },
        { userId: 'u2', displayName: 'Hai' },
      ],
      [{ userId: 'u1', displayName: 'Một' }]
    );
    assert.deepEqual(outsiders, [{ displayName: 'Hai', userId: 'u2' }]);
  });

  it('người thêm tay không có id thì khớp theo tên đã bỏ dấu', () => {
    const outsiders = collectPaymentOutsiders(
      [
        { displayName: 'Nguyen Manh Cuong' },
        { displayName: 'Trinh' },
      ],
      [{ displayName: 'nguyễn mạnh cương' }]
    );
    assert.deepEqual(outsiders, [{ displayName: 'Trinh' }]);
  });

  it('trùng tên trong phòng cũng loại dù id khác', () => {
    const outsiders = collectPaymentOutsiders(
      [{ userId: 'u5', displayName: 'Chín' }],
      [{ userId: 'u9', displayName: 'chín' }]
    );
    assert.deepEqual(outsiders, []);
  });

  it('bỏ tên trống và gom trùng theo id hoặc tên', () => {
    const outsiders = collectPaymentOutsiders(
      [
        { userId: 'u3', displayName: '  Ba  ' },
        { userId: 'u3', displayName: 'Ba' },
        { displayName: '   ' },
        { userId: 'u4', displayName: 'Bốn' },
      ],
      []
    );
    assert.deepEqual(outsiders, [
      { displayName: 'Ba', userId: 'u3' },
      { displayName: 'Bốn', userId: 'u4' },
    ]);
  });

  it('trả mảng rỗng khi danh sách tài khoản thiếu dữ liệu', () => {
    assert.deepEqual(collectPaymentOutsiders(undefined, undefined), []);
    assert.deepEqual(collectPaymentOutsiders([{ userId: 'u1', displayName: 'Một' }], undefined).length, 1);
  });
});

describe('miễn nộp cho người bet thua', () => {
  const squadTeams = [
    team('team_1', 1, 'WIN', ['A1', 'A2']),
    team('team_2', 2, 'LOSS', ['B1', 'B2']),
  ];
  const fiveLosers = bettorsOn('team_2', 5);

  const calc = (patch = {}) =>
    buildPaymentBreakdown({
      pot: 1_000_000,
      betUnit: 50_000,
      teams: squadTeams,
      bettors: fiveLosers,
      rules: rules('SQUAD'),
      ...patch,
    });

  it('miễn một người thì tổng bet bớt đúng một suất, người còn lại giữ nguyên B', () => {
    const plain = calc();
    const one = calc({ betExemptions: ['Bet3'] });

    assert.equal(plain.betPool, 250_000);
    assert.equal(one.betPool, 200_000);
    assert.equal(one.betLosers, 5);
    assert.equal(one.betPayers, 4);
    assert.equal(one.betExempted, 1);
    assert.equal(one.betSharePerPerson, plain.betSharePerPerson);
    // Suất bị miễn không dồn cho ai khác: phần thua thiếu bảng san theo chia hạng.
    assert.deepEqual(one.checks, { teamTotal: plain.checks.teamTotal + 50_000, betTotal: 200_000, collected: 1_000_000 });

    for (const row of one.bettorRows) {
      if (row.displayName === 'Bet3') {
        assert.equal(row.exempt, true);
        assert.equal(row.amount, 0);
        assert.equal(row.betOutcome, 'LOSS');
      } else {
        assert.equal(row.amount, 50_000);
      }
    }
    assert.deepEqual(
      one.bettorShares.map((share) => share.amount),
      [50_000, 50_000, 50_000, 50_000]
    );
  });

  it('B lẻ vẫn giữ nguyên từng người, không làm tròn dồn vào dòng đầu', () => {
    const b = calc({ betUnit: 10_001, bettors: bettorsOn('team_2', 3), betExemptions: ['Bet2'] });

    assert.equal(b.betPool, 20_002);
    assert.equal(b.betPayers, 2);
    assert.deepEqual(
      b.bettorRows
        .filter((row) => row.amount > 0)
        .map((row) => [row.displayName, row.amount]),
      [
        ['Bet1', 10_001],
        ['Bet3', 10_001],
      ]
    );
    assert.equal(b.bettorShares.reduce((sum, row) => sum + row.amount, 0), b.betPool);
  });

  it('miễn hết người bet thua thì phần bet về 0 và có dòng giải thích', () => {
    const all = calc({ betExemptions: ['Bet1', 'Bet2', 'Bet3', 'Bet4', 'Bet5'] });

    assert.equal(all.betPool, 0);
    assert.equal(all.betPayers, 0);
    assert.equal(all.betExempted, 5);
    assert.equal(all.checks.betTotal, 0);
    assert.deepEqual(all.bettorShares, []);
    assert.equal(all.bettorRows.filter((row) => row.amount > 0).length, 0);
    assert.ok(all.steps.some((step) => step.label === 'Bet thua được miễn hết'));
    // Không còn khoản bet nào thì hạng được chia trên toàn bộ T, không có tiền ảo đổ vào đội.
    assert.equal(all.rankPool, 1_000_000);
    assert.equal(all.undistributed, 0);
  });

  it('khóa miễn so theo tên đã bỏ dấu nên viết hoa hay thừa khoảng trắng vẫn khớp', () => {
    const b = calc({
      bettors: [
        { displayName: 'Hùng', teamId: 'team_2' },
        { displayName: 'hùng  ', teamId: 'team_2' },
      ],
      betExemptions: ['HÙNG'],
    });

    assert.equal(b.betLosers, 2);
    assert.equal(b.betExempted, 2);
    assert.equal(b.betPool, 0);
  });

  it('người bet đội thắng hoặc hòa nằm trong danh sách miễn thì không có gì xảy ra', () => {
    const b = calc({ bettors: bettorsOn('team_1', 2), betExemptions: ['Bet1'] });

    assert.equal(b.betLosers, 0);
    assert.equal(b.betExempted, 0);
    assert.equal(b.betPayers, 0);
    assert.equal(b.betPool, 0);
    assert.equal(b.steps.some((step) => step.label === 'Bet thua được miễn hết'), false);
  });

  it('cả ba thứ tự bước tính đều bớt một suất bet mà không tăng tiền ai', () => {
    for (const paymentOrder of PAYMENT_ORDERS) {
      const own = rules('SQUAD', { paymentOrder });
      const plain = calc({ rules: own });
      const one = calc({ rules: own, betExemptions: ['Bet3'] });

      assert.equal(one.betPool, 200_000, paymentOrder);
      assert.equal(plain.betPool - one.betPool, 50_000, paymentOrder);
      assert.equal(one.betSharePerPerson, plain.betSharePerPerson, paymentOrder);
      assert.deepEqual(
        one.bettorRows
          .filter((row) => !row.exempt)
          .map((row) => row.amount),
        [50_000, 50_000, 50_000, 50_000],
        paymentOrder
      );
      assert.equal(one.checks.betTotal, one.betPool, paymentOrder);
    }
  });

  it('không truyền danh sách miễn thì bản tính y hệt như trước', () => {
    assert.deepEqual(calc(), calc({ betExemptions: [] }));
  });

  it('dòng công thức đếm theo người còn nộp và nói rõ B không đổi', () => {
    const step = calc({ betExemptions: ['Bet3'] }).steps.find((entry) => entry.label.startsWith('Phần bet'));

    assert.match(step.formula, /4 người × 50\.000 = 200\.000/);
    assert.match(step.formula, /miễn 1 người, mỗi người vẫn 50\.000/);
    assert.equal(calc().steps.find((entry) => entry.label.startsWith('Phần bet')).formula.includes('miễn'), false);
  });
});

describe('khóa miễn nộp sống sót qua payload chia sẻ', () => {
  const sheetPayload = (patch = {}) => ({
    format: 'SQUAD',
    roomCode: 'EXEM1',
    pot: 1_000_000,
    betUnit: 50_000,
    rules: rules('SQUAD'),
    teams: [
      { teamName: 'Thắng', rank: 1, members: ['A1'] },
      { teamName: 'Thua', rank: 2, betOutcome: 'LOSS', members: ['B1'] },
    ],
    bettors: bettorsOn('sheet-2', 5).map((bettor) => ({ displayName: bettor.displayName, teamIndex: 1 })),
    ...patch,
  });

  it('sanitize fold, gom trùng và cắt theo trần số người bet', () => {
    const clean = sanitizePaymentSheetPayload(sheetPayload({ betExemptions: ['HÙNG', 'hùng ', '  ', 'Ba', 'bet3'] }));

    assert.deepEqual(clean.betExemptions, ['hung', 'ba', 'bet3']);
    const capped = sanitizePaymentSheetPayload(
      sheetPayload({ betExemptions: Array.from({ length: 60 }, (_, index) => `Người ${index}`) })
    );
    assert.equal(capped.betExemptions.length, 40);
  });

  it('bỏ dữ liệu rác và không sinh khóa khi bảng không miễn ai', () => {
    assert.equal(sanitizePaymentSheetPayload(sheetPayload()).betExemptions, undefined);
    assert.equal(sanitizePaymentSheetPayload(sheetPayload({ betExemptions: null })).betExemptions, undefined);
    assert.equal(sanitizePaymentSheetPayload(sheetPayload({ betExemptions: 'Bet3' })).betExemptions, undefined);
    assert.equal(sanitizePaymentSheetPayload(sheetPayload({ betExemptions: [{ a: 1 }, 5] })).betExemptions, undefined);
  });

  it('link chia sẻ dựng cùng bản tính như màn soạn', () => {
    const breakdown = paymentSheetToBreakdown(sheetPayload({ betExemptions: ['Bet3'] }));

    assert.equal(breakdown.ok, true);
    assert.equal(breakdown.betLosers, 5);
    assert.equal(breakdown.betPayers, 4);
    assert.equal(breakdown.betExempted, 1);
    assert.equal(breakdown.betPool, 200_000);
    assert.equal(breakdown.betSharePerPerson, 50_000);
    assert.equal(
      breakdown.bettorRows.filter((row) => row.exempt).map((row) => row.displayName).join(),
      'Bet3'
    );
  });

  it('bản văn bản liệt kê người đã miễn thay vì xóa họ khỏi bảng', () => {
    const text = paymentSheetToText(sheetPayload({ betExemptions: ['Bet3'] }));

    assert.match(text, /5 người bet thua · miễn 1, còn 4 nộp/);
    assert.match(text, /đã miễn nộp: Bet3/);
    // Bet3 không được xuất hiện ở khối "BET THUA NỘP" vì dòng đó nộp 0.
    const paying = text.split('BET THUA NỘP')[1].split('CÁCH TÍNH')[0];
    assert.equal(paying.includes('Bet3 ('), false);
    assert.equal(paymentSheetToText(sheetPayload()).includes('đã miễn nộp'), false);
  });
});
