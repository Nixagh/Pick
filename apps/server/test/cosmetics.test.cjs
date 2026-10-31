const test = require('node:test');
const assert = require('node:assert');
const shared = require('@banpick/shared');
const { normalizeCosmeticConfig } = require('../dist/services/cosmetics/configService');
const { pickGachaDefinition } = require('../dist/services/cosmetics/gachaService');

const definition = (id, category, rarity) => ({
  id,
  name: id,
  category,
  rarity,
  active: true,
  sortOrder: 0,
});

test('cosmetic config defaults', () => {
  const config = normalizeCosmeticConfig({});
  assert.equal(config.rewards.participation, 10);
  assert.equal(config.rewards.win, 20);
  assert.equal(config.rewards.betWin, 10);
  assert.equal(config.gacha.singleCost, 20);
  assert.equal(config.gacha.tenPullCost, 180);
  assert.equal(config.gacha.pity.legendaryAfter, 50);
  assert.equal(config.gacha.pity.mythicAfter, 120);
});

test('cosmetic config clamps negative values and validates price relation', () => {
  const config = normalizeCosmeticConfig({
    rewards: { participation: -5, win: 12.7 },
    gacha: { singleCost: 20, tenPullCost: 200 },
  });
  assert.equal(config.rewards.participation, 0);
  assert.equal(config.rewards.win, 12);

  assert.throws(
    () => normalizeCosmeticConfig({ gacha: { singleCost: 10, tenPullCost: 200 } }),
    /Giá 10 lượt/,
  );
});

test('cosmetic config rejects empty weights and refund above single cost', () => {
  assert.throws(
    () =>
      normalizeCosmeticConfig({
        gacha: {
          categoryWeights: { FRAME: 0, ACCESSORY: 0, NAMEPLATE: 0, NAME_COLOR: 0, NAME_FONT: 0 },
        },
      }),
    /Tổng trọng số nhóm/,
  );
  assert.throws(
    () =>
      normalizeCosmeticConfig({
        gacha: { singleCost: 20, duplicateRefund: { COMMON: 0, RARE: 2, EPIC: 4, LEGENDARY: 8, MYTHIC: 21 } },
      }),
    /Hoàn token trùng/,
  );
});

test('style preset validation', () => {
  assert.equal(shared.isKnownStyleKey('NAMEPLATE', 'np_gold'), true);
  assert.equal(shared.isKnownStyleKey('NAMEPLATE', 'not-a-preset'), false);
  assert.equal(shared.isKnownStyleKey('FRAME', undefined), true);
  assert.equal(shared.isKnownStyleKey('NAME_COLOR', 'nc_default'), true);
  assert.equal(shared.resolveNameplateStyle({ nameplateId: 'np_gold' }).animation, 'shimmer');
  assert.equal(shared.resolveNameColor({ nameColorId: 'nc_gold' }).color, '#fde047');
});

test('gacha respects category and rarity weights', () => {
  const config = normalizeCosmeticConfig({
    gacha: {
      categoryWeights: { FRAME: 1, ACCESSORY: 0, NAMEPLATE: 0, NAME_COLOR: 0, NAME_FONT: 0 },
      rarityWeights: { COMMON: 0, RARE: 0, EPIC: 1, LEGENDARY: 0, MYTHIC: 0 },
    },
  });
  const pool = [
    definition('FRAME_COMMON', 'FRAME', 'COMMON'),
    definition('FRAME_EPIC', 'FRAME', 'EPIC'),
    definition('ACC_EPIC', 'ACCESSORY', 'EPIC'),
  ];
  const picked = pickGachaDefinition(pool, config, () => 0.01);
  assert.equal(picked.id, 'FRAME_EPIC');
});

test('gacha forced rarity falls back safely', () => {
  const config = normalizeCosmeticConfig({});
  const pool = [definition('FRAME_COMMON', 'FRAME', 'COMMON')];
  const picked = pickGachaDefinition(pool, config, () => 0.5, 'LEGENDARY_PLUS');
  assert.equal(picked.id, 'FRAME_COMMON');

  const poolWithMythic = [
    definition('FRAME_COMMON', 'FRAME', 'COMMON'),
    definition('FRAME_MYTHIC', 'FRAME', 'MYTHIC'),
  ];
  const mythic = pickGachaDefinition(poolWithMythic, config, () => 0.5, 'MYTHIC');
  assert.equal(mythic.id, 'FRAME_MYTHIC');
});
