const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  DEFAULT_SPIN_EVENT_PROBABILITIES,
  SPIN_EVENT_TYPES,
  SPIN_V2_TIMELINE,
  SPIN_V2_TIMELINE_OVERRIDES,
  getSpinV2DurationMs,
  normalizeEventProbabilities,
  spinTimelineFor,
} = require('@banpick/shared');
const { spinEngineService } = require('../dist/services/spinEngineService');

const sum = (probs) => SPIN_EVENT_TYPES.reduce((total, key) => total + probs[key], 0);

/** Chỉ định đủ mọi key để không bị normalizeEventProbabilities tự điền mặc định. */
const fullProbs = (overrides) => {
  const probs = {};
  for (const key of SPIN_EVENT_TYPES) probs[key] = overrides[key] ?? 0;
  return probs;
};

describe('registry sự kiện Spin V2', () => {
  it('danh sách sự kiện và cấu hình mặc định khớp nhau, tổng đúng 1.0', () => {
    assert.deepEqual([...SPIN_EVENT_TYPES], Object.keys(DEFAULT_SPIN_EVENT_PROBABILITIES));
    assert.ok(Math.abs(sum(DEFAULT_SPIN_EVENT_PROBABILITIES) - 1) < 1e-9);
  });

  it('cấu hình cũ 5 sự kiện vẫn đủ bộ 7 key và tổng bằng 1 sau chuẩn hoá', () => {
    const legacy = { ufo: 0.72, lightning: 0.07, sunbeam: 0.07, police: 0.07, tornado: 0.07 };
    const normalized = normalizeEventProbabilities(legacy);

    for (const key of SPIN_EVENT_TYPES) {
      assert.equal(typeof normalized[key], 'number', `${key} thiếu`);
      assert.ok(Number.isFinite(normalized[key]) && normalized[key] > 0, `${key} không dương`);
    }
    assert.ok(Math.abs(sum(normalized) - 1) < 1e-9);
    // tỉ lệ tương đối giữa 5 sự kiện cũ phải giữ nguyên
    assert.ok(normalized.ufo / normalized.lightning > 9 && normalized.ufo / normalized.lightning < 11);
  });

  it('thiếu key hoặc toàn 0 thì rơi về mặc định, không chia cho 0', () => {
    assert.deepEqual(normalizeEventProbabilities(null), DEFAULT_SPIN_EVENT_PROBABILITIES);
    assert.deepEqual(normalizeEventProbabilities({ ufo: -1, lightning: Number.NaN }), DEFAULT_SPIN_EVENT_PROBABILITIES);
    assert.deepEqual(
      normalizeEventProbabilities(fullProbs({ ufo: 0, lightning: 0, sunbeam: 0, police: 0, tornado: 0, skibidi: 0, hunter: 0 })),
      DEFAULT_SPIN_EVENT_PROBABILITIES
    );
  });

  it('tổng đã nằm trong dung sai 0.01 thì giữ nguyên, không chia lại', () => {
    const near = fullProbs({
      ufo: 0.5,
      lightning: 0.1,
      sunbeam: 0.1,
      police: 0.1,
      tornado: 0.05,
      skibidi: 0.1,
      hunter: 0.05,
    });
    assert.deepEqual(normalizeEventProbabilities(near), near);
  });

  it('rollEvent chỉ trả sự kiện có xác suất dương và tôn trọng sự kiện mới', () => {
    for (const key of SPIN_EVENT_TYPES) {
      assert.equal(spinEngineService.rollEvent(fullProbs({ [key]: 1 })), key);
    }

    const seen = new Set();
    for (let i = 0; i < 400; i += 1) {
      seen.add(spinEngineService.rollEvent(fullProbs({ skibidi: 0.5, hunter: 0.5 })));
    }
    assert.deepEqual([...seen].sort(), ['hunter', 'skibidi']);
  });

  it('rollEvent rỗng vẫn có kết quả hợp lệ', () => {
    assert.ok(SPIN_EVENT_TYPES.includes(spinEngineService.rollEvent(undefined)));
  });

  it('timeline theo sự kiện: skibidi cuốn lâu hơn, hunter khoá lâu hơn nhưng bắn nhanh hơn', () => {
    assert.deepEqual(spinTimelineFor(undefined), SPIN_V2_TIMELINE);
    assert.deepEqual(spinTimelineFor('ufo'), SPIN_V2_TIMELINE);

    const skibidi = spinTimelineFor('skibidi');
    assert.equal(skibidi.freeze, SPIN_V2_TIMELINE_OVERRIDES.skibidi.freeze);
    assert.ok(skibidi.winnerCapture > SPIN_V2_TIMELINE.winnerCapture);
    assert.equal(skibidi.intro, SPIN_V2_TIMELINE.intro, 'phase chung không được đổi');

    const hunter = spinTimelineFor('hunter');
    assert.ok(hunter.winnerLock > SPIN_V2_TIMELINE.winnerLock);
    assert.ok(hunter.winnerCapture < SPIN_V2_TIMELINE.winnerCapture);
  });

  it('thời lượng server chốt theo đúng timeline của sự kiện được quay', () => {
    const base = getSpinV2DurationMs(2, 3);
    assert.equal(base, getSpinV2DurationMs(2, 3, 'ufo'));
    assert.ok(getSpinV2DurationMs(2, 3, 'skibidi') > base);
    assert.ok(getSpinV2DurationMs(2, 3, 'hunter') !== base);

    // winner đầu dùng nhịp dài, các winner sau dùng nhịp reveal
    assert.ok(getSpinV2DurationMs(0, 1, 'skibidi') < getSpinV2DurationMs(0, 2, 'skibidi'));
  });

  it('cấu hình spin đang chạy exposing đủ 7 sự kiện cho admin', () => {
    const { spinConfigService } = require('../dist/services/spinConfigService');
    const config = spinConfigService.get();
    assert.deepEqual([...SPIN_EVENT_TYPES], Object.keys(config.eventProbabilities));
    assert.ok(Math.abs(sum(config.eventProbabilities) - 1) < 0.01);
  });

  it('update nhận sự kiện mới và vẫn chặn tổng lệch', () => {
    const { spinConfigService } = require('../dist/services/spinConfigService');
    const original = spinConfigService.get();

    try {
      const updated = spinConfigService.update({
        eventProbabilities: fullProbs({ ufo: 0.44, skibidi: 0.3, hunter: 0.06, lightning: 0.1, sunbeam: 0.05, police: 0.03, tornado: 0.02 }),
      });
      assert.equal(updated.eventProbabilities.skibidi, 0.3);
      assert.throws(
        () => spinConfigService.update({ eventProbabilities: fullProbs({ ufo: 1, skibidi: 1 }) }),
        /Tổng xác suất/
      );
    } finally {
      spinConfigService.update({ eventProbabilities: { ...original.eventProbabilities } });
    }
  });
});
