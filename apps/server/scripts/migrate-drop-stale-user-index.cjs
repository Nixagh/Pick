/**
 * Xóa index mồ côi trên collection users.
 *
 * `externalId` đã bị bỏ khi gỡ luồng liên kết hồ sơ cũ, nhưng Atlas vẫn giữ index
 * `externalId_1` UNIQUE không sparse. Tài khoản đầu tiên (không có field này) chiếm
 * giá trị null, nên mọi lần đăng ký thứ hai đều fail E11000.
 * Schema hiện tại không khai báo field này nữa, Mongoose không tự xóa index cũ.
 *
 *   node apps/server/scripts/migrate-drop-stale-user-index.cjs           # chỉ kiểm tra
 *   node apps/server/scripts/migrate-drop-stale-user-index.cjs --apply   # xóa index
 */
const path = require('path');

require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const mongoose = require('mongoose');

const STALE_INDEX = 'externalId_1';
const APPLY = process.argv.includes('--apply');

const main = async () => {
  const collection = mongoose.connection.db.collection('users');
  const indexes = await collection.indexes();
  const stale = indexes.filter((idx) => idx.name !== '_id_' && idx.key && 'externalId' in idx.key);

  if (stale.length === 0) {
    console.log(`Không còn index mồ côi nào. Index hiện có: ${indexes.map((i) => i.name).join(', ')}`);
    return;
  }

  console.table(stale.map((idx) => ({ name: idx.name, key: JSON.stringify(idx.key), unique: !!idx.unique })));

  if (!APPLY) {
    console.log('\nDry-run: chưa xóa gì. Thêm --apply để xóa index trên DB hiện cấu hình.');
    return;
  }

  for (const idx of stale) {
    await collection.dropIndex(idx.name);
    console.log(`Đã xóa index ${idx.name}`);
  }

  const after = await collection.indexes();
  console.log('Index còn lại:', after.map((i) => i.name).join(', '));
};

mongoose
  .connect(process.env.DATABASE_URL)
  .then(main)
  .then(() => mongoose.disconnect())
  .catch((err) => {
    console.error('Migration thất bại:', err.message);
    process.exitCode = 1;
    return mongoose.disconnect();
  });
