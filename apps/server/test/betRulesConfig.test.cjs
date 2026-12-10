const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { spinConfigService } = require('../dist/services/spinConfigService');
const { buildInitialConfig, cloneConfig, mergeConfig } = require('../dist/services/room/config');
const { lockRankingRound, unlockRankingRound } = require('../dist/services/room/ranking');
const { cloneBetRulesSnapshot } = require('../dist/services/room/betRules');
const { sanitizePresetConfig } = require('../dist/services/roomPresetService');
const { UpdateRoomConfigSchema } = require('../dist/dtos/room');
const { validateDto, ValidationError } = require('../dist/dtos/validation');
const { defaultBetRulesByFormat } = require('@banpick/shared');

/** Trả admin config về mặc định để các it() không bẩn nhau. */
const restore = () => {
  const before = spinConfigService.get().betRules;
  return () => spinConfigService.update({ betRules: before });
};

const withAdminRules = (mutate) => {
  const done = restore();
  const base = defaultBetRulesByFormat();
  spinConfigService.update({ betRules: mutate(base) });
  return done;
};

describe('admin config luật kèo theo thể thức', () => {
  it('mặc định: Đơn top 3, Đôi/Đội hạng 1, chấp 0,5', () => {
    const config = spinConfigService.get();

    assert.deepEqual(config.betRules.SOLO.betWinRanks, [1, 2, 3]);
    assert.deepEqual(config.betRules.DUO.betWinRanks, [1]);
    assert.deepEqual(config.betRules.SQUAD.betWinRanks, [1]);
    assert.equal(config.betRules.SQUAD.handicapFactor, 0.5);
    assert.equal(config.betRules.SQUAD.betTiePolicy, 'MERGE_SPLIT');
  });

  it('cache trả về bản sao sâu, sửa không ảnh hưởng config đang chạy', () => {
    const first = spinConfigService.get();
    first.betRules.SOLO.betWinRanks.push(4);
    first.betRules.DUO.betEnabled = false;

    assert.deepEqual(spinConfigService.get().betRules.SOLO.betWinRanks, [1, 2, 3]);
    assert.equal(spinConfigService.get().betRules.DUO.betEnabled, true);
  });

  it('từ chối hạng ngoài số đội, hệ số > 5, policy và betEnabled sai kiểu', () => {
    const done = restore();
    try {
      // SQUAD có 2 đội nên hạng tối đa là 2; SOLO có 8 đội.
      assert.throws(() => spinConfigService.update({ betRules: { SQUAD: { betWinRanks: [3] } } }), /SQUAD phải từ 1 đến 2/);
      assert.throws(() => spinConfigService.update({ betRules: { DUO: { betWinRanks: [5] } } }), /DUO phải từ 1 đến 4/);
      assert.throws(() => spinConfigService.update({ betRules: { SOLO: { betWinRanks: [9] } } }), /SOLO phải từ 1 đến 8/);
      assert.throws(() => spinConfigService.update({ betRules: { DUO: { betWinRanks: [] } } }), /mảng không rỗng/);
      assert.throws(() => spinConfigService.update({ betRules: { DUO: { handicapFactor: 6 } } }), /Hệ số chấp DUO/);
      assert.throws(() => spinConfigService.update({ betRules: { DUO: { betTiePolicy: 'NOPE' } } }), /đồng điểm DUO/);
      assert.throws(() => spinConfigService.update({ betRules: { DUO: { betEnabled: 'yes' } } }), /betEnabled DUO/);
      assert.throws(() => spinConfigService.update({ betRules: { SQUAD: true } }), /không hợp lệ/);
    } finally {
      done();
    }
  });

  it('gửi thiếu thể thức thì giữ nguyên luật đang chạy', () => {
    const done = restore();
    try {
      spinConfigService.update({ betRules: { SQUAD: { betEnabled: false } } });

      assert.equal(spinConfigService.get().betRules.SQUAD.betEnabled, false);
      assert.deepEqual(spinConfigService.get().betRules.SOLO.betWinRanks, [1, 2, 3]);
      assert.equal(spinConfigService.get().betRules.DUO.betEnabled, true);
    } finally {
      done();
    }
  });
});

describe('phòng snapshot luật kèo', () => {
  it('buildInitialConfig thừa kế luật admin theo từng thể thức', () => {
    const done = withAdminRules((base) => ({
      ...base,
      SQUAD: { ...base.SQUAD, betWinRanks: [1], betEnabled: false },
      SOLO: { ...base.SOLO, handicapFactor: 1 },
    }));
    try {
      const config = buildInitialConfig();

      assert.equal(config.betRules.SQUAD.betEnabled, false);
      assert.equal(config.betRules.SOLO.handicapFactor, 1);

      const copy = cloneConfig(config);
      copy.betRules.SOLO.handicapFactor = 3;
      copy.betRules.SOLO.betWinRanks.push(7);
      assert.equal(config.betRules.SOLO.handicapFactor, 1);
      assert.deepEqual(config.betRules.SOLO.betWinRanks, [1, 2, 3]);
    } finally {
      done();
    }
  });

  it('đổi config admin sau khi tạo phòng không ảnh hưởng luật của phòng', () => {
    const done = restore();
    try {
      const roomConfig = buildInitialConfig();
      spinConfigService.update({ betRules: { ...defaultBetRulesByFormat(), DUO: { ...defaultBetRulesByFormat().DUO, betEnabled: false } } });
      const merged = mergeConfig(roomConfig, { teamFormat: 'DUO' });

      assert.equal(merged.betRules.DUO.betEnabled, true);
    } finally {
      done();
    }
  });

  it('host không patch được luật kèo', () => {
    assert.throws(
      () => validateDto(UpdateRoomConfigSchema, { betRules: { SQUAD: { betEnabled: false } } }),
      ValidationError
    );
    assert.throws(() => validateDto(UpdateRoomConfigSchema, { betRules: {} }), ValidationError);
  });

  it('cloneBetRulesSnapshot copy sâu mảng hạng', () => {
    const snapshot = cloneBetRulesSnapshot(defaultBetRulesByFormat());
    snapshot.SOLO.betWinRanks.push(4);

    assert.deepEqual(defaultBetRulesByFormat().SOLO.betWinRanks, [1, 2, 3]);
  });
});

describe('snapshot luật kèo vào kết quả series', () => {
  const player = (id, teamId, userId) => ({ id, teamId, userId, displayName: id, avatarUrl: undefined });
  const rounds = () => [1, 2, 3].map((rollNumber) => ({ rollNumber, clanIds: [] }));

  const makeRoom = (betRules) => ({
    code: 'BETSNAP',
    status: 'FINISHED',
    hostId: 'host-1',
    config: { ...buildInitialConfig(), teamFormat: 'SQUAD', resolvedTeamFormat: 'SQUAD', betRules },
    matchSummary: {
      finishedAt: 1000,
      clanResults: rounds(),
      teams: [
        { id: 'team_1', name: 'Một', teamIndex: 1, players: [player('a1', 'team_1', 'u-a'), player('a2', 'team_1', 'u-a2')] },
        { id: 'team_2', name: 'Hai', teamIndex: 2, players: [player('b1', 'team_2', 'u-b'), player('b2', 'team_2', 'u-b2')] },
      ],
    },
  });

  const lockAllRounds = (room) => {
    const orders = [
      ['a1', 'a2', 'b1', 'b2'],
      ['a1', 'a2', 'b1', 'b2'],
      ['a1', 'a2', 'b1', 'b2'],
    ];
    orders.forEach((playerIds, index) =>
      lockRankingRound(room, index + 1, playerIds, 'admin', { requireClanReveal: false, timestamp: 1000 + index })
    );
  };

  it('chốt series thì đóng băng luật của phòng', () => {
    const rules = { ...defaultBetRulesByFormat(), SQUAD: { ...defaultBetRulesByFormat().SQUAD, betTiePolicy: 'VOID_GROUP' } };
    const room = makeRoom(rules);

    lockAllRounds(room);

    assert.ok(room.matchSummary.ranking.finalizedAt);
    assert.equal(room.matchSummary.ranking.betRules.betTiePolicy, 'VOID_GROUP');
    assert.deepEqual(room.matchSummary.ranking.betRules.betWinRanks, [1]);
  });

  it('chưa đủ 3 đợt thì chưa có snapshot luật', () => {
    const room = makeRoom(defaultBetRulesByFormat());
    lockRankingRound(room, 1, ['a1', 'a2', 'b1', 'b2'], 'admin', { requireClanReveal: false, timestamp: 1 });

    assert.equal(room.matchSummary.ranking.betRules, undefined);
  });

  it('mở khóa đợt ⇒ xóa snapshot để không quyết kèo bằng luật cũ', () => {
    const room = makeRoom(defaultBetRulesByFormat());
    lockAllRounds(room);
    assert.ok(room.matchSummary.ranking.betRules);

    unlockRankingRound(room, 1, 'admin');

    assert.equal(room.matchSummary.ranking.betRules, undefined);
    assert.equal(room.matchSummary.ranking.finalizedAt, undefined);
  });

  it('luật snapshot không đổi khi admin sửa cấu hình về sau', () => {
    const done = restore();
    try {
      const rules = defaultBetRulesByFormat();
      const room = makeRoom(rules);
      lockAllRounds(room);

      spinConfigService.update({ betRules: { ...defaultBetRulesByFormat(), SQUAD: { ...defaultBetRulesByFormat().SQUAD, betEnabled: false } } });

      assert.equal(room.matchSummary.ranking.betRules.betEnabled, true);
    } finally {
      done();
    }
  });
});

describe('preset mang theo cấu hình kèo và thể thức ngẫu nhiên', () => {
  it('giữ betRules, randomFormatWeights, luật nghỉ thua liên tục', () => {
    const config = sanitizePresetConfig({
      teamFormat: 'RANDOM',
      playerSelectionLossStreakRest: true,
      playerSelectionLossStreakCount: 4,
      randomFormatWeights: { SOLO: 20, DUO: 30, SQUAD: 50 },
      betRules: { SQUAD: { betEnabled: false, betWinRanks: [1], handicapFactor: 0, betTiePolicy: 'VOID_GROUP' } },
    });

    assert.equal(config.playerSelectionLossStreakCount, 4);
    assert.deepEqual(config.randomFormatWeights, { SOLO: 20, DUO: 30, SQUAD: 50 });
    assert.equal(config.betRules.SQUAD.betEnabled, false);
    assert.equal(config.betRules.SQUAD.handicapFactor, 0);
  });

  it('chặn tổng tỉ lệ thể thức khác 100, hạng ảo và field lạ', () => {
    assert.throws(
      () => sanitizePresetConfig({ randomFormatWeights: { SOLO: 20, DUO: 30, SQUAD: 40 } }),
      /bằng 100%/
    );
    assert.throws(
      () => sanitizePresetConfig({ betRules: { SQUAD: { betWinRanks: [9] } } }),
      /Preset không hợp lệ/
    );
    assert.throws(() => sanitizePresetConfig({ betRules: { RANDOM: { betEnabled: false } } }), /Preset không hợp lệ/);
  });
});
