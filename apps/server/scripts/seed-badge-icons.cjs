/**
 * Đồng bộ icon ảnh dựng sẵn cho các huy hiệu đã tồn tại trong DB.
 *
 *   node apps/server/scripts/seed-badge-icons.cjs                        # dry-run
 *   node apps/server/scripts/seed-badge-icons.cjs --apply                # ghi icon mới
 *   node apps/server/scripts/seed-badge-icons.cjs --apply --only=TOP1_10 # chỉ vài mã
 *   node apps/server/scripts/seed-badge-icons.cjs --apply --revert        # trả về glyph cũ
 *
 * An toàn cho production:
 * - Mặc định chỉ dry-run, không ghi DB.
 * - Chỉ $set iconType/iconValue; không chạm tên, màu, độ hiếm, điều kiện, award.
 * - Bỏ qua (và báo cáo) huy hiệu admin tạo tay không có trong manifest.
 * - Từ chối ghi khi file SVG chưa được sinh ra bởi build-badge-icons.cjs.
 */
const fs = require('fs');
const path = require('path');

require('./env.cjs')();

const mongoose = require('mongoose');
const { BadgeDefinitionModel } = require('../dist/models/BadgeDefinition.model');
const manifest = require('./badge-icons.json');

const APPLY = process.argv.includes('--apply');
const REVERT = process.argv.includes('--revert');
const ASSET_DIR = path.resolve(__dirname, '../assets/badges');
const ONLY_ARG = process.argv.find((arg) => arg.startsWith('--only='));
const ONLY = ONLY_ARG
  ? new Set(
      ONLY_ARG.slice('--only='.length)
        .split(',')
        .map((code) => code.trim().toUpperCase())
        .filter(Boolean),
    )
  : null;

const byCode = new Map(manifest.map((entry) => [entry.code, entry]));

const fail = (message) => {
  console.error(message);
  process.exitCode = 1;
};

const desiredOf = (entry) =>
  REVERT
    ? { iconType: 'GLYPH', iconValue: entry.fallbackGlyph }
    : { iconType: 'IMAGE', iconValue: entry.assetUrl };

const main = async () => {
  if (REVERT && !APPLY) {
    fail('--revert chỉ dùng cùng --apply. Chạy dry-run trước để xem danh sách.');
    return;
  }
  if (ONLY) {
    const unknown = [...ONLY].filter((code) => !byCode.has(code));
    if (unknown.length > 0) {
      fail(`Mã không có trong manifest icon: ${unknown.join(', ')}`);
      return;
    }
    if (ONLY.size === 0) {
      fail('--only không có mã hợp lệ.');
      return;
    }
  }

  if (!REVERT) {
    const missing = manifest.filter((entry) => !fs.existsSync(path.join(ASSET_DIR, entry.file)));
    if (missing.length > 0) {
      fail(
        `Thiếu ${missing.length} file icon (${missing.slice(0, 5).map((entry) => entry.file).join(', ')}). ` +
          'Chạy npm run badges:assets trước rồi deploy ảnh lên server.'
      );
      return;
    }
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    fail('Thiếu DATABASE_URL trong apps/server/.env hoặc biến môi trường.');
    return;
  }

  await mongoose.connect(databaseUrl);
  try {
    const rows = await BadgeDefinitionModel.find().sort({ sortOrder: 1 }).lean();
    const pending = [];
    const alreadyOk = [];
    const unmapped = [];

    for (const row of rows) {
      const entry = byCode.get(row.code);
      if (!entry) {
        unmapped.push(row);
        continue;
      }
      if (ONLY && !ONLY.has(row.code)) continue;

      const desired = desiredOf(entry);
      const changed = row.iconType !== desired.iconType || row.iconValue !== desired.iconValue;
      if (changed) {
        pending.push({ row, desired });
      } else {
        alreadyOk.push(row.code);
      }
    }

    const mode = REVERT ? 'trả glyph cũ' : 'nạp icon ảnh';
    console.log(`Huy hiệu trong DB: ${rows.length} | manifest: ${manifest.length} | chế độ: ${mode}`);
    for (const { row, desired } of pending) {
      console.log(`~ ${row.code}: ${row.iconType} ${row.iconValue}  →  ${desired.iconType} ${desired.iconValue}`);
    }
    if (alreadyOk.length) console.log(`= ${alreadyOk.length} huy hiệu đã đúng icon, giữ nguyên.`);
    if (unmapped.length) {
      console.log(`? ${unmapped.length} huy hiệu không có icon riêng, giữ nguyên:`);
      for (const row of unmapped) console.log(`  - ${row.code} (${row.iconType} ${row.iconValue})`);
    }

    if (!APPLY) {
      console.log('Chưa ghi DB. Chạy lại với --apply để cập nhật icon.');
      return;
    }

    if (pending.length === 0) {
      console.log('Không có gì phải đổi.');
      return;
    }

    for (const { row, desired } of pending) {
      await BadgeDefinitionModel.updateOne({ _id: row._id }, { $set: desired });
    }
    console.log(`Đã cập nhật icon cho ${pending.length} huy hiệu. Tải lại trang để thấy icon mới.`);
  } finally {
    await mongoose.disconnect();
  }
};

main().catch((error) => {
  console.error('Cập nhật icon huy hiệu thất bại:', error?.message || error);
  process.exitCode = 1;
});
