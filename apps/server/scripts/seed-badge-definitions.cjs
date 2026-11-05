/**
 * Seed 5 huy hiệu mặc định vào BadgeDefinition và backfill award cho người đang đạt.
 *
 *   node apps/server/scripts/seed-badge-definitions.cjs             # dry-run
 *   node apps/server/scripts/seed-badge-definitions.cjs --apply     # ghi DB + backfill
 *
 * Không ghi đè definition admin đã sửa: chỉ dùng $setOnInsert theo code.
 */

require('./env.cjs')();

const mongoose = require('mongoose');
const { BadgeDefinitionModel } = require('../dist/models/BadgeDefinition.model');
const { badgeService } = require('../dist/services/badges/badgeService');
const { catalog } = require('./badge-legacy-catalog.cjs');

const APPLY = process.argv.includes('--apply');

const definitions = catalog;

const main = async () => {
  if (!APPLY) {
    console.log('[dry-run] Sẽ upsert các definition sau (chỉ thêm nếu chưa có):');
    for (const definition of definitions) {
      console.log(`- ${definition.code}: ${definition.name}`);
    }
    console.log('Chạy lại với --apply để ghi DB và backfill award.');
    return;
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('Thiếu DATABASE_URL trong apps/server/.env');
    process.exitCode = 1;
    return;
  }

  await mongoose.connect(databaseUrl);
  try {
    let created = 0;
    for (const definition of definitions) {
      const result = await BadgeDefinitionModel.updateOne(
        { code: definition.code },
        { $setOnInsert: definition },
        { upsert: true },
      );
      if (result.upsertedCount > 0) created += 1;
    }
    console.log(`Đã thêm ${created} definition mới, giữ nguyên ${definitions.length - created} definition đã có.`);

    const result = await badgeService.recalculateAll('ADD_ONLY', 'SEED');
    console.log(
      `Backfill huy hiệu: ${result.added} award mới, ${result.definitions} definition được đánh giá.`,
    );
  } finally {
    await mongoose.disconnect();
  }
};

if (require.main === module) {
  main().catch((error) => {
    console.error('Seed huy hiệu thất bại:', error?.message || error);
    process.exitCode = 1;
  });
}

module.exports = { definitions };
