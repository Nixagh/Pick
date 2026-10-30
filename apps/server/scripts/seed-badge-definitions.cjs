/**
 * Seed 5 huy hiệu mặc định vào BadgeDefinition và backfill award cho người đang đạt.
 *
 *   node apps/server/scripts/seed-badge-definitions.cjs             # dry-run
 *   node apps/server/scripts/seed-badge-definitions.cjs --apply     # ghi DB + backfill
 *
 * Không ghi đè definition admin đã sửa: chỉ dùng $setOnInsert theo code.
 */
const path = require('path');

require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const mongoose = require('mongoose');
const { BadgeDefinitionModel } = require('../dist/models/BadgeDefinition.model');
const { badgeService } = require('../dist/services/badges/badgeService');

const APPLY = process.argv.includes('--apply');

const definitions = [
  {
    code: 'MOST_WINS',
    name: 'Thắng nhiều nhất',
    description: 'Số trận thắng nhiều nhất trong toàn bộ lịch sử',
    iconType: 'GLYPH',
    iconValue: 'trophy',
    color: '#f59e0b',
    rarity: 'EPIC',
    awardMode: 'AUTO',
    tracking: 'LIVE',
    rule: {
      type: 'TOP_METRIC',
      metric: 'wins',
      order: 'DESC',
      window: { kind: 'ALL_TIME' },
      minSample: 1,
      includeManualMatches: true,
    },
    grantLimit: 1,
    tiePolicy: 'ALL_TIED',
    tieBreak: 'DISPLAY_NAME',
    active: true,
    sortOrder: 10,
    seasonId: 'ALL',
  },
  {
    code: 'LOWEST_AVG',
    name: 'Điểm thấp nhất',
    description: 'Điểm trung bình thấp nhất trong cửa sổ 5 trận gần nhất (điểm thấp là tốt)',
    iconType: 'GLYPH',
    iconValue: 'shield',
    color: '#10b981',
    rarity: 'EPIC',
    awardMode: 'AUTO',
    tracking: 'LIVE',
    rule: {
      type: 'TOP_METRIC',
      metric: 'avgPoints',
      order: 'ASC',
      window: { kind: 'LAST_N', size: 5 },
      minSample: 5,
      excludeProvisional: true,
      includeManualMatches: true,
    },
    grantLimit: 1,
    tiePolicy: 'ALL_TIED',
    tieBreak: 'DISPLAY_NAME',
    active: true,
    sortOrder: 20,
    seasonId: 'ALL',
  },
  {
    code: 'MOST_MATCHES',
    name: 'Chiến binh bền bỉ',
    description: 'Số trận tham gia nhiều nhất',
    iconType: 'GLYPH',
    iconValue: 'flame',
    color: '#8b5cf6',
    rarity: 'RARE',
    awardMode: 'AUTO',
    tracking: 'LIVE',
    rule: {
      type: 'TOP_METRIC',
      metric: 'matches',
      order: 'DESC',
      window: { kind: 'ALL_TIME' },
      minSample: 1,
      includeManualMatches: true,
    },
    grantLimit: 1,
    tiePolicy: 'ALL_TIED',
    tieBreak: 'DISPLAY_NAME',
    active: true,
    sortOrder: 30,
    seasonId: 'ALL',
  },
  {
    code: 'MOST_DRAWS',
    name: 'Vua cầu hòa',
    description: 'Số trận hòa nhiều nhất trong toàn bộ lịch sử',
    iconType: 'GLYPH',
    iconValue: 'handshake',
    color: '#0ea5e9',
    rarity: 'COMMON',
    awardMode: 'AUTO',
    tracking: 'LIVE',
    rule: {
      type: 'TOP_METRIC',
      metric: 'draws',
      order: 'DESC',
      window: { kind: 'ALL_TIME' },
      minSample: 1,
      includeManualMatches: true,
    },
    grantLimit: 1,
    tiePolicy: 'ALL_TIED',
    tieBreak: 'DISPLAY_NAME',
    active: true,
    sortOrder: 40,
    seasonId: 'ALL',
  },
  {
    code: 'MOST_LOSSES',
    name: 'Thua nhiều nhất',
    description: 'Số trận thua nhiều nhất trong toàn bộ lịch sử',
    iconType: 'GLYPH',
    iconValue: 'skull',
    color: '#f43f5e',
    rarity: 'COMMON',
    awardMode: 'AUTO',
    tracking: 'LIVE',
    rule: {
      type: 'TOP_METRIC',
      metric: 'losses',
      order: 'DESC',
      window: { kind: 'ALL_TIME' },
      minSample: 1,
      includeManualMatches: true,
    },
    grantLimit: 1,
    tiePolicy: 'ALL_TIED',
    tieBreak: 'DISPLAY_NAME',
    active: true,
    sortOrder: 50,
    seasonId: 'ALL',
  },
];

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
