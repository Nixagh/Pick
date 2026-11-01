#!/usr/bin/env node
/**
 * Seed catalogue ngoại trang + config mặc định.
 * Dry-run mặc định; thêm --apply để ghi DB.
 */
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const shared = require('@banpick/shared');
const manifest = require('./cosmetics-assets.json');

const APPLY = process.argv.includes('--apply');
const {
  CosmeticDefinitionModel,
} = require('../dist/models/CosmeticDefinition.model');
const { CosmeticConfigModel, COSMETIC_CONFIG_KEY } = require('../dist/models/CosmeticConfig.model');
const { DEFAULT_COSMETIC_CONFIG } = shared;

const PRESET_CATEGORIES = [
  {
    category: 'NAMEPLATE',
    presets: shared.NAMEPLATE_PRESETS,
  },
  {
    category: 'NAME_COLOR',
    presets: shared.NAME_COLOR_PRESETS,
  },
  {
    category: 'NAME_FONT',
    presets: shared.NAME_FONT_PRESETS,
  },
];

const buildDefinitions = () => {
  const definitions = [];
  let order = 0;

  for (const entry of manifest) {
    definitions.push({
      itemId: entry.itemId,
      name: entry.name,
      category: entry.category,
      rarity: entry.rarity,
      assetUrl: entry.assetUrl,
      active: true,
      sortOrder: (order += 1),
    });
  }

  for (const group of PRESET_CATEGORIES) {
    for (const preset of group.presets) {
      if (preset.rarity === 'FREE') continue;
      definitions.push({
        itemId: preset.key,
        name: preset.name,
        category: group.category,
        rarity: preset.rarity,
        styleKey: preset.key,
        active: true,
        sortOrder: (order += 1),
      });
    }
  }

  return definitions;
};

async function main() {
  const definitions = buildDefinitions();
  const seenNames = new Set();
  for (const definition of definitions) {
    const key = definition.name.trim().toLowerCase();
    if (seenNames.has(key)) {
      throw new Error(`Manifest còn tên trùng: "${definition.name}" (${definition.itemId})`);
    }
    seenNames.add(key);
  }
  const counts = definitions.reduce((acc, item) => {
    const key = `${item.category}_${item.rarity}`;
    acc[key] = (acc[key] || 0) + 1;
    acc[item.category] = (acc[item.category] || 0) + 1;
    return acc;
  }, {});

  console.log(`[cosmetics] Chuẩn bị seed ${definitions.length} definitions`);
  console.log('[cosmetics] Phân bổ:', counts);

  if (!APPLY) {
    console.log('[cosmetics] Dry-run. Thêm --apply để ghi DB.');
    return;
  }

  const uri = process.env.DATABASE_URL || process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('Thiếu DATABASE_URL/MONGODB_URI trong apps/server/.env');
  }

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  const { CosmeticOwnershipModel } = require('../dist/models/CosmeticOwnership.model');
  const { UserModel } = require('../dist/models/User.model');
  try {
    let created = 0;
    for (const definition of definitions) {
      const result = await CosmeticDefinitionModel.updateOne(
        { itemId: definition.itemId },
        { $setOnInsert: definition },
        { upsert: true },
      );
      if (result.upsertedCount > 0) created += 1;
    }

    const keepIds = definitions.map((definition) => definition.itemId);
    const orphanRows = await CosmeticDefinitionModel.find({
      assetUrl: { $regex: '^/media/cosmetics/' },
      itemId: { $nin: keepIds },
    }).select('itemId').lean();
    const orphanIds = orphanRows.map((row) => row.itemId);
    if (orphanIds.length > 0) {
      await CosmeticDefinitionModel.deleteMany({ itemId: { $in: orphanIds } });
      await CosmeticOwnershipModel.deleteMany({ itemId: { $in: orphanIds } });
      await UserModel.updateMany(
        { 'equippedCosmetics.frameId': { $in: orphanIds } },
        { $unset: { 'equippedCosmetics.frameId': 1 } },
      );
      await UserModel.updateMany(
        { 'equippedCosmetics.accessoryId': { $in: orphanIds } },
        { $unset: { 'equippedCosmetics.accessoryId': 1 } },
      );
    }

    const configResult = await CosmeticConfigModel.updateOne(
      { key: COSMETIC_CONFIG_KEY },
      { $setOnInsert: { key: COSMETIC_CONFIG_KEY, config: DEFAULT_COSMETIC_CONFIG } },
      { upsert: true },
    );

    console.log(`[cosmetics] Đã tạo ${created} definitions mới, giữ nguyên ${definitions.length - created} bản có sẵn.`);
    console.log(`[cosmetics] Đã xoá ${orphanIds.length} definitions trùng tên/không còn trong manifest.`);
    console.log(
      `[cosmetics] Config mặc định: ${configResult.upsertedCount > 0 ? 'đã tạo' : 'đã tồn tại, giữ nguyên'}.`,
    );
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  console.error('[cosmetics] Lỗi seed:', error.message);
  process.exit(1);
});
