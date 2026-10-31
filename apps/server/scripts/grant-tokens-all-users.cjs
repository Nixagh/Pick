#!/usr/bin/env node
/**
 * Cấp token hàng loạt cho toàn bộ tài khoản hiện có.
 *
 *   node apps/server/scripts/grant-tokens-all-users.cjs --amount=100
 *   node apps/server/scripts/grant-tokens-all-users.cjs --amount=100 --batch=2026-10-31-gift
 *   node apps/server/scripts/grant-tokens-all-users.cjs --amount=100 --batch=2026-10-31-gift --apply
 *
 * An toàn cho production:
 * - Dry-run mặc định, chỉ --apply mới ghi DB.
 * - Mỗi user nhận tối đa 1 lần cho mỗi --batch (dedupeKey + transaction ADMIN_ADJUST).
 * - Không sửa/xóa token hay giao dịch cũ; chỉ cộng thêm.
 * - Nên chạy dry-run trước để xem số người và tổng token sẽ cấp.
 */
const path = require('path');

require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const mongoose = require('mongoose');
const { UserModel } = require('../dist/models/User.model');
const {
  CosmeticTokenTransactionModel,
} = require('../dist/models/CosmeticTokenTransaction.model');
const { cosmeticRepository } = require('../dist/repositories/CosmeticRepository');

const APPLY = process.argv.includes('--apply');

const readArg = (name) => {
  const prefix = `--${name}=`;
  const arg = process.argv.find((value) => value.startsWith(prefix));
  return arg ? arg.slice(prefix.length) : '';
};

const amount = Number(readArg('amount'));
const rawBatch = readArg('batch').trim();
const batch = (rawBatch || `bulk-${new Date().toISOString().slice(0, 10)}-${amount || 0}`).slice(
  0,
  80,
);
const rawNote = readArg('note').trim();
const note = `${rawNote ? `${rawNote} ` : ''}[batch:${batch}]`.slice(0, 300);

const fail = (message) => {
  console.error(message);
  process.exitCode = 1;
};

const printUsage = () => {
  console.log(
    'Dùng: node apps/server/scripts/grant-tokens-all-users.cjs --amount=<số dương> [--batch=<id>] [--note="..."] [--apply]',
  );
  console.log('Ví dụ dry-run: --amount=100 --batch=2026-10-31-gift');
};

const main = async () => {
  if (!Number.isInteger(amount) || amount <= 0 || amount > 1_000_000) {
    fail('--amount phải là số nguyên dương (tối đa 1.000.000).');
    printUsage();
    return;
  }
  if (!/^[A-Za-z0-9._:-]+$/.test(batch)) {
    fail('--batch chỉ được chứa chữ, số và các ký tự . _ : -');
    printUsage();
    return;
  }

  const databaseUrl = process.env.DATABASE_URL || process.env.MONGODB_URI;
  if (!databaseUrl) {
    fail('Thiếu DATABASE_URL/MONGODB_URI trong apps/server/.env hoặc biến môi trường.');
    return;
  }

  await mongoose.connect(databaseUrl, { serverSelectionTimeoutMS: 15_000 });
  try {
    const users = await UserModel.find({})
      .select({ _id: 1, username: 1, displayName: 1, gachaTokens: 1 })
      .lean();
    console.log(`[tokens] Batch: ${batch} | Mỗi người: +${amount} token | Tổng user: ${users.length}`);
    console.log(`[tokens] Note giao dịch: ${note}`);

    if (users.length === 0) {
      console.log('[tokens] Không có user nào để cấp.');
      return;
    }

    const userIds = users.map((user) => user._id.toString());
    const dedupeKeys = userIds.map((userId) => `bulk-token:${batch}:${userId}`);
    const existing = await CosmeticTokenTransactionModel.find({
      dedupeKey: { $in: dedupeKeys },
    })
      .select('dedupeKey')
      .lean();
    const grantedKeys = new Set(existing.map((row) => row.dedupeKey));
    const pending = users.filter(
      (user) => !grantedKeys.has(`bulk-token:${batch}:${user._id.toString()}`),
    );

    console.log(
      `[tokens] Đã cấp trước đó: ${users.length - pending.length} | Sẽ cấp: ${pending.length} | Tổng token cộng thêm: ${pending.length * amount}`,
    );
    if (pending.length > 0) {
      const preview = pending.slice(0, 10);
      console.log(
        '[tokens] Ví dụ:',
        preview
          .map((user) => `${user.username || user.displayName || user._id} (+${amount})`)
          .join(', ') + (pending.length > preview.length ? `, ... +${pending.length - preview.length} người` : ''),
      );
    }

    if (!APPLY) {
      console.log('[tokens] Dry-run. Thêm --apply để ghi DB (giữ nguyên --batch để chống cấp trùng).');
      return;
    }

    let granted = 0;
    let skipped = 0;
    let failed = 0;

    for (const user of pending) {
      const userId = user._id.toString();
      const dedupeKey = `bulk-token:${batch}:${userId}`;
      const reserved = await cosmeticRepository.recordTransaction({
        userId,
        kind: 'ADMIN_ADJUST',
        amount,
        note,
        dedupeKey,
      });
      if (!reserved) {
        skipped += 1;
        continue;
      }

      const tokensAfter = await cosmeticRepository.addTokens(userId, amount);
      if (tokensAfter === null) {
        await CosmeticTokenTransactionModel.deleteOne({ dedupeKey });
        failed += 1;
        console.error(`[tokens] ! Không cộng được token cho user ${userId}`);
        continue;
      }

      granted += 1;
      if (granted % 50 === 0) {
        console.log(`[tokens] Đã cấp ${granted}/${pending.length} user...`);
      }
    }

    console.log(
      `[tokens] Hoàn tất: cấp ${granted}, bỏ qua ${skipped}, lỗi ${failed}. Tổng token đã cộng: ${granted * amount}.`,
    );
    console.log('[tokens] Người chơi cần tải lại trang/đăng nhập lại để thấy số token mới.');
    if (failed > 0) process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

main().catch((error) => {
  console.error('[tokens] Script thất bại:', error?.message || error);
  process.exitCode = 1;
});
