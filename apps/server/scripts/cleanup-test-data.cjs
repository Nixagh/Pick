/**
 * Dọn dữ liệu giả do seed-test-data.cjs hoặc simulate-match.cjs ghi vào.
 * Chỉ xóa đúng các _id/code liệt kê trong manifest — không có mẫu "seed.*" nào cả.
 *
 *   node apps/server/scripts/cleanup-test-data.cjs                                  # manifest seed mặc định
 *   node apps/server/scripts/cleanup-test-data.cjs --manifest=../../../tmp/sim-manifest.json
 *   node apps/server/scripts/cleanup-test-data.cjs --apply                           # xóa thật
 */
const path = require('path');
const fs = require('fs');

require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const mongoose = require('mongoose');
const { UserModel } = require('../dist/models/User.model');
const { RoomModel } = require('../dist/models/Room.model');

const APPLY = process.argv.includes('--apply');
const manifestArg = process.argv.find((arg) => arg.startsWith('--manifest='));
const MANIFEST = manifestArg
  ? path.resolve(__dirname, manifestArg.slice('--manifest='.length))
  : path.resolve(__dirname, '../../../tmp/seed-manifest.json');

const main = async () => {
  if (!fs.existsSync(MANIFEST)) {
    console.error(
      `Không tìm thấy manifest ở ${MANIFEST}. ` +
        'Từ chối xóa để tránh đụng dữ liệu thật — chỉ dọn được dữ liệu do seed ghi và liệt kê ở manifest.'
    );
    process.exitCode = 1;
    return;
  }

  const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
  const userIds = (manifest.users || []).map((u) => u.id).filter(Boolean);
  const roomIds = (manifest.rooms || []).map((r) => r.id).filter(Boolean);
  const roomCodes = (manifest.rooms || []).map((r) => r.code).filter(Boolean);

  console.log(`Manifest ${manifest.seededAt || '(không rõ thời điểm)'}: ${userIds.length} tài khoản, ${roomIds.length} phòng.`);

  const users = await UserModel.find({ _id: { $in: userIds } }).lean();
  const rooms = await RoomModel.find({ _id: { $in: roomIds } }).lean();

  console.table(users.map((u) => ({ _id: String(u._id), username: u.username })));
  console.table(rooms.map((r) => ({ _id: String(r._id), code: r.code, status: r.status })));

  if (!APPLY) {
    console.log('\nDry-run: chưa xóa gì. Thêm --apply để xóa.');
    return;
  }

  const delRooms = await RoomModel.deleteMany({ _id: { $in: roomIds } });
  const delUsers = await UserModel.deleteMany({ _id: { $in: userIds } });

  console.log(`\nĐã xóa ${delRooms.deletedCount} phòng, ${delUsers.deletedCount} tài khoản.`);

  const leftover = await RoomModel.countDocuments({ code: { $in: roomCodes } });
  if (leftover > 0) {
    console.log(`Còn ${leftover} phòng trùng mã seed chưa xóa được (không nằm trong manifest _id).`);
  }

  fs.unlinkSync(MANIFEST);
  console.log('Đã xóa manifest:', MANIFEST);
};

mongoose
  .connect(process.env.DATABASE_URL)
  .then(main)
  .then(() => mongoose.disconnect())
  .catch((err) => {
    console.error('Cleanup thất bại:', err.message);
    process.exitCode = 1;
    return mongoose.disconnect();
  });
