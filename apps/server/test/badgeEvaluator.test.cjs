const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { evaluateRule } = require('../dist/services/badges/evaluator');
const { CreateBadgeSchema, UpdateBadgeSchema } = require('../dist/dtos/badge');

const match = (matchKey, points, result, lockedAt) => ({
  matchKey,
  points,
  result,
  lockedAt,
  rounds: 3,
});

const entry = (userId, matches, extra = {}) => ({
  userId,
  displayName: extra.displayName || userId,
  score: extra.score ?? 10,
  matches,
  ...extra,
});

const options = (overrides = {}) => ({
  limit: 1,
  tiePolicy: 'ALL_TIED',
  tieBreak: 'DISPLAY_NAME',
  ...overrides,
});

describe('badge evaluator', () => {
  it('TOP_METRIC trả về mọi người đồng hạng khi ALL_TIED và cắt đúng N khi CUT_AT_N', () => {
    const entries = [
      entry('u1', [match('m1', 5, 'WIN', 1)]),
      entry('u2', [match('m2', 6, 'WIN', 2)]),
      entry('u3', [match('m3', 9, 'WIN', 3)]),
    ];
    // wins của mỗi người = 1 → cả 3 đồng hạng
    const allTied = evaluateRule(
      {
        type: 'TOP_METRIC',
        metric: 'wins',
        order: 'DESC',
        window: { kind: 'ALL_TIME' },
      },
      entries,
      options({ limit: 1, tiePolicy: 'ALL_TIED' })
    );
    assert.equal(allTied.length, 3);

    const cut = evaluateRule(
      {
        type: 'TOP_METRIC',
        metric: 'wins',
        order: 'DESC',
        window: { kind: 'ALL_TIME' },
      },
      entries,
      options({ limit: 1, tiePolicy: 'CUT_AT_N' })
    );
    assert.equal(cut.length, 1);
  });

  it('TOP_METRIC loại người chưa đủ mẫu khi excludeProvisional', () => {
    const five = [1, 2, 3, 4, 5].map((i) => match(`m${i}`, 4, 'WIN', i));
    const four = [1, 2, 3, 4].map((i) => match(`n${i}`, 1, 'WIN', i));
    const result = evaluateRule(
      {
        type: 'TOP_METRIC',
        metric: 'avgPoints',
        order: 'ASC',
        window: { kind: 'LAST_N', size: 5 },
        minSample: 5,
        excludeProvisional: true,
      },
      [entry('u1', five), entry('u2', four)],
      options({ limit: 1 })
    );
    assert.deepEqual(result.map((item) => item.userId), ['u1']);
  });

  it('THRESHOLD lọc theo số trận tham gia', () => {
    const many = [1, 2, 3, 4, 5, 6].map((i) => match(`m${i}`, 5, 'WIN', i));
    const few = [1, 2, 3].map((i) => match(`n${i}`, 5, 'WIN', i));
    const result = evaluateRule(
      {
        type: 'THRESHOLD',
        metric: 'matches',
        comparator: 'GTE',
        value: 5,
        minSample: 0,
      },
      [entry('u1', many), entry('u2', few)],
      options({ limit: null })
    );
    assert.deepEqual(result.map((item) => item.userId), ['u1']);
  });

  it('STREAK tính chuỗi thắng dài nhất theo thứ tự thời gian', () => {
    const matches = [
      match('m1', 5, 'WIN', 1),
      match('m2', 4, 'WIN', 2),
      match('m3', 9, 'LOSS', 3),
      match('m4', 3, 'WIN', 4),
      match('m5', 2, 'WIN', 5),
      match('m6', 1, 'WIN', 6),
    ];
    const result = evaluateRule(
      { type: 'STREAK', result: 'WIN', count: 3 },
      [entry('u1', matches), entry('u2', matches.slice(0, 2))],
      options({ limit: null })
    );
    assert.deepEqual(result.map((item) => item.userId), ['u1']);
    assert.equal(result[0].metricValue, 3);
  });

  it('TOP1_COUNT đếm số lần có điểm thấp nhất trận, tính cả đồng hạng', () => {
    const entries = [
      entry('u1', [
        match('m1', 5, 'WIN', 1),
        match('m2', 2, 'WIN', 2),
        match('m3', 8, 'LOSS', 3),
      ]),
      entry('u2', [
        match('m1', 7, 'LOSS', 1),
        match('m2', 2, 'DRAW', 2),
        match('m3', 1, 'WIN', 3),
      ]),
    ];
    const result = evaluateRule(
      { type: 'TOP1_COUNT', count: 2, window: { kind: 'ALL_TIME' } },
      entries,
      options({ limit: null })
    );
    assert.deepEqual(
      result.map((item) => [item.userId, item.metricValue]),
      [
        ['u1', 2],
        ['u2', 2],
      ]
    );
  });
});

describe('badge DTO', () => {
  const valid = {
    code: 'STREAK_5',
    name: 'Chuỗi 5 trận thắng',
    description: 'Thắng 5 trận liên tiếp',
    iconType: 'EMOJI',
    iconValue: '🔥',
    color: '#f59e0b',
    rarity: 'RARE',
    awardMode: 'AUTO',
    rule: { type: 'STREAK', result: 'WIN', count: 5 },
    grantLimit: null,
    tiePolicy: 'ALL_TIED',
    tieBreak: 'DISPLAY_NAME',
    active: true,
    sortOrder: 0,
  };

  it('chấp nhận cấu hình hợp lệ', () => {
    const parsed = CreateBadgeSchema.parse(valid);
    assert.equal(parsed.code, 'STREAK_5');
    assert.equal(parsed.rule.type, 'STREAK');
  });

  it('từ chối huy hiệu tự động thiếu điều kiện', () => {
    assert.throws(
      () => CreateBadgeSchema.parse({ ...valid, rule: null }),
      /điều kiện/
    );
  });

  it('từ chối TOP_METRIC thiếu giới hạn người nhận', () => {
    assert.throws(
      () =>
        CreateBadgeSchema.parse({
          ...valid,
          rule: {
            type: 'TOP_METRIC',
            metric: 'wins',
            order: 'DESC',
            window: { kind: 'ALL_TIME' },
          },
          grantLimit: null,
        }),
      /giới hạn/
    );
  });

  it('từ chối glyph và ảnh không hợp lệ', () => {
    assert.throws(
      () =>
        CreateBadgeSchema.parse({
          ...valid,
          iconType: 'GLYPH',
          iconValue: 'not-a-glyph',
        }),
      /Glyph/
    );
    assert.throws(
      () =>
        CreateBadgeSchema.parse({
          ...valid,
          iconType: 'IMAGE',
          iconValue: 'https://evil.example/x.png',
        }),
      /tải lên/
    );
  });

  it('PATCH không cho gửi kèm code', () => {
    const { code, ...rest } = valid;
    assert.equal(UpdateBadgeSchema.parse(rest).name, valid.name);
    assert.throws(() => UpdateBadgeSchema.parse(valid));
  });
});
