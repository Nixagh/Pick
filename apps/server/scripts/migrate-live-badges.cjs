/**
 * Chuyển 6 huy hiệu danh hiệu hiện tại sang chế độ đương kim (LIVE).
 *
 *   node apps/server/scripts/migrate-live-badges.cjs             # dry-run
 *   node apps/server/scripts/migrate-live-badges.cjs --apply     # ghi DB + SYNC
 *
 * Chỉ đổi field tracking và chạy SYNC cho các badge LIVE.
 * Không ghi đè tên/mô tả/rule/limit hay award khác.
 */
const path = require('path');

require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const mongoose = require('mongoose');
const { BadgeDefinitionModel } = require('../dist/models/BadgeDefinition.model');
const { badgeService } = require('../dist/services/badges/badgeService');

const APPLY = process.argv.includes('--apply');

const LIVE_CODES = [
  'MOST_WINS',
  'MOST_LOSSES',
  'MOST_DRAWS',
  'MOST_MATCHES',
  'LOWEST_AVG',
  'AVG_TOP3',
];

const main = async () => {
  if (!APPLY) {
    console.log('[dry-run] Sẽ chuyển các huy hiệu sau sang LIVE (đương kim):');
    for (const code of LIVE_CODES) console.log(`- ${code}`);
    console.log('Chạy lại với --apply để ghi DB và SYNC người giữ hiện tại.');
    return;
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('Thiếu DATABASE_URL trong apps/server/.env hoặc biến môi trường.');
    process.exitCode = 1;
    return;
  }

  await mongoose.connect(databaseUrl);
  try {
    let matched = 0;
    let changed = 0;
    for (const code of LIVE_CODES) {
      const existing = await BadgeDefinitionModel.findOne({ code })
        .select({ tracking: 1 })
        .lean();
      if (!existing) {
        console.log(`! ${code}: không tìm thấy definition`);
        continue;
      }
      matched += 1;
      if (existing.tracking === 'LIVE') {
        console.log(`= ${code}`);
        continue;
      }
      const result = await BadgeDefinitionModel.updateOne(
        { _id: existing._id, tracking: { $ne: 'LIVE' } },
        { $set: { tracking: 'LIVE' } }
      );
      if (result.modifiedCount > 0) changed += 1;
      console.log(`${result.modifiedCount > 0 ? '~' : '='} ${code}`);
    }

    console.log(`Đã cập nhật ${changed}/${matched} definition tìm thấy.`);

    const sync = await badgeService.recalculateLiveBadges('MIGRATION');
    console.log(
      `SYNC LIVE: thêm ${sync.added}, thu hồi ${sync.revoked}, đánh giá ${sync.definitions} definition.`,
    );
  } finally {
    await mongoose.disconnect();
  }
};

main().catch((error) => {
  console.error('Migration LIVE badges thất bại:', error?.message || error);
  process.exitCode = 1;
});
