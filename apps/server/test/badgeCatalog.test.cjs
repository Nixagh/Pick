const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { catalog } = require('../scripts/badge-catalog.cjs');
const { CreateBadgeSchema } = require('../dist/dtos/badge');
const { BADGE_RARITY_LABELS, BADGE_RARITY_WEIGHT } = require('@banpick/shared');

const LEGACY_CODES = new Set([
  'MOST_WINS',
  'MOST_LOSSES',
  'MOST_DRAWS',
  'LOWEST_AVG',
  'MOST_MATCHES',
]);

describe('badge catalogue seed production', () => {
  it('mọi definition hợp lệ với DTO và dùng icon ảnh dựng sẵn riêng', () => {
    const iconValues = new Set();
    for (const definition of catalog) {
      const parsed = CreateBadgeSchema.parse(definition);
      assert.equal(parsed.code, definition.code);
      assert.equal(parsed.iconType, 'IMAGE', `${definition.code} phải dùng icon ảnh`);
      assert.match(parsed.iconValue, /^\/media\/badges\/[a-z0-9_]+\.svg$/);
      assert.equal(iconValues.has(parsed.iconValue), false, `trùng icon ${parsed.iconValue}`);
      iconValues.add(parsed.iconValue);
    }
  });

  it('code duy nhất, không trùng 5 huy hiệu legacy và đúng định dạng', () => {
    const codes = new Set();
    for (const definition of catalog) {
      assert.match(definition.code, /^[A-Z0-9_]{3,40}$/);
      assert.equal(codes.has(definition.code), false, `trùng code ${definition.code}`);
      assert.equal(LEGACY_CODES.has(definition.code), false, `trùng legacy ${definition.code}`);
      codes.add(definition.code);
    }
  });

  it('có đủ nhóm rule, ít nhất 12 huy hiệu và có một huy hiệu trao tay', () => {
    assert.ok(catalog.length >= 12);
    const types = new Set(catalog.map((definition) => definition.rule?.type || 'MANUAL'));
    for (const type of ['TOP_METRIC', 'THRESHOLD', 'STREAK', 'TOP1_COUNT', 'MANUAL']) {
      assert.ok(types.has(type), `thiếu nhóm rule ${type}`);
    }
    assert.ok(catalog.some((definition) => definition.awardMode === 'MANUAL'));
  });

  it('có đủ các mốc tham gia 10/25/50/100 trận', () => {
    const codes = new Set(catalog.map((definition) => definition.code));
    for (const code of ['MATCHES_10', 'MATCHES_25', 'MATCHES_50', 'MATCHES_100']) {
      assert.ok(codes.has(code), `thiếu ${code}`);
    }
    const milestone = catalog.find((definition) => definition.code === 'MATCHES_25');
    assert.equal(milestone.rule.metric, 'matches');
    assert.equal(milestone.rule.value, 25);
  });

  it('mốc hiển thị bằng chữ suy ra đúng từ rule', () => {
    const milestoneOf = require('../dist/services/badges/badgeService').milestoneOf;
    const byCode = new Map(catalog.map((definition) => [definition.code, definition]));
    assert.equal(milestoneOf(byCode.get('MATCHES_100')), 100);
    assert.equal(milestoneOf(byCode.get('STREAK_WIN_5')), 5);
    assert.equal(milestoneOf(byCode.get('TOP1_10')), 10);
    assert.equal(milestoneOf(byCode.get('AVG_TOP3')), undefined, 'đương kim không có mốc');
    assert.equal(milestoneOf({ rule: null }), undefined);
  });

  it('TOP_METRIC luôn có giới hạn người nhận', () => {
    for (const definition of catalog) {
      if (definition.rule?.type === 'TOP_METRIC') {
        assert.ok(definition.grantLimit !== null && definition.grantLimit > 0);
      }
    }
  });

  it('sortOrder nằm sau 5 huy hiệu mặc định', () => {
    for (const definition of catalog) {
      assert.ok(definition.sortOrder >= 100);
    }
  });

  it('chấp nhận độ hiếm Thần thoại và Độc nhất, xếp trên Huyền thoại', () => {
    for (const rarity of ['MYTHIC', 'UNIQUE']) {
      const parsed = CreateBadgeSchema.parse({
        ...catalog[0],
        code: `RARITY_${rarity}`,
        rarity,
      });
      assert.equal(parsed.rarity, rarity);
    }

    assert.equal(BADGE_RARITY_LABELS.MYTHIC, 'Thần thoại');
    assert.equal(BADGE_RARITY_LABELS.UNIQUE, 'Độc nhất');
    assert.ok(BADGE_RARITY_WEIGHT.MYTHIC > BADGE_RARITY_WEIGHT.LEGENDARY);
    assert.ok(BADGE_RARITY_WEIGHT.UNIQUE > BADGE_RARITY_WEIGHT.MYTHIC);
  });
});
