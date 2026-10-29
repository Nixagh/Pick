/**
 * Seed catalogue huy hiệu gợi ý cho production.
 *
 *   node apps/server/scripts/seed-badge-catalog.cjs                      # dry-run
 *   node apps/server/scripts/seed-badge-catalog.cjs --apply              # thêm definition còn thiếu
 *   node apps/server/scripts/seed-badge-catalog.cjs --apply --backfill   # thêm + trao cho người đang đạt
 *   node apps/server/scripts/seed-badge-catalog.cjs --apply --only=STREAK_WIN_5,TOP1_10
 *
 * An toàn cho production:
 * - Mặc định chỉ dry-run, không ghi DB.
 * - Chỉ dùng $setOnInsert theo code: không ghi đè definition admin đã sửa.
 * - Không xóa definition/award nào.
 * - Backfill mặc định tắt; khi bật chỉ thêm award còn thiếu (ADD_ONLY).
 */
const path = require('path');

require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const mongoose = require('mongoose');
const { catalog } = require('./badge-catalog.cjs');
const { CreateBadgeSchema } = require('../dist/dtos/badge');
const { BadgeDefinitionModel } = require('../dist/models/BadgeDefinition.model');
const { badgeService } = require('../dist/services/badges/badgeService');

const APPLY = process.argv.includes('--apply');
const BACKFILL = process.argv.includes('--backfill');
const ONLY_ARG = process.argv.find((arg) => arg.startsWith('--only='));
const ONLY = ONLY_ARG
  ? new Set(
      ONLY_ARG.slice('--only='.length)
        .split(',')
        .map((code) => code.trim().toUpperCase())
        .filter(Boolean),
    )
  : null;

const fail = (message) => {
  console.error(message);
  process.exitCode = 1;
};

const main = async () => {
  if (BACKFILL && !APPLY) {
    fail('--backfill chỉ dùng cùng --apply. Chạy dry-run trước để xem danh sách.');
    return;
  }

  const knownCodes = new Set(catalog.map((definition) => definition.code));
  if (ONLY) {
    const unknown = [...ONLY].filter((code) => !knownCodes.has(code));
    if (unknown.length > 0) {
      fail(`Mã không có trong catalogue: ${unknown.join(', ')}`);
      return;
    }
    if (ONLY.size === 0) {
      fail('--only không có mã hợp lệ.');
      return;
    }
  }

  const selected = ONLY
    ? catalog.filter((definition) => ONLY.has(definition.code))
    : catalog;

  const validated = [];
  for (const definition of selected) {
    const result = CreateBadgeSchema.safeParse(definition);
    if (!result.success) {
      const detail = result.error.issues
        .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
        .join('; ');
      fail(`Catalogue không hợp lệ ở ${definition.code}: ${detail}`);
      return;
    }
    validated.push({ ...result.data, seasonId: 'ALL' });
  }

  if (!APPLY) {
    console.log(`[dry-run] ${validated.length} definition sẽ được thêm nếu chưa có:`);
    for (const definition of validated) {
      console.log(`- ${definition.code}: ${definition.name}`);
    }
    console.log(
      'Chạy lại với --apply để ghi DB. Thêm --backfill nếu muốn trao ngay cho người đang đạt.',
    );
    return;
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    fail('Thiếu DATABASE_URL trong apps/server/.env hoặc biến môi trường.');
    return;
  }

  await mongoose.connect(databaseUrl);
  try {
    let created = 0;
    let skipped = 0;
    for (const definition of validated) {
      const result = await BadgeDefinitionModel.updateOne(
        { code: definition.code },
        { $setOnInsert: definition },
        { upsert: true },
      );
      if (result.upsertedCount > 0) {
        created += 1;
        console.log(`+ ${definition.code}: ${definition.name}`);
      } else {
        skipped += 1;
        console.log(`= ${definition.code}: đã tồn tại, giữ nguyên`);
      }
    }

    console.log(`Hoàn tất: thêm ${created}, giữ nguyên ${skipped}.`);

    if (BACKFILL) {
      const result = await badgeService.recalculateAll('ADD_ONLY', 'SEED_CATALOG');
      console.log(
        `Backfill: ${result.added} award mới, ${result.definitions} definition được đánh giá.`,
      );
    } else {
      console.log(
        'Chưa backfill. Huy hiệu sẽ được trao khi trận tiếp theo chốt ranking hoặc khi admin bấm Tính lại.',
      );
    }
  } finally {
    await mongoose.disconnect();
  }
};

main().catch((error) => {
  console.error('Seed catalogue huy hiệu thất bại:', error?.message || error);
  process.exitCode = 1;
});
