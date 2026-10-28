/**
 * Seed dữ liệu QA cho leaderboard badges/sort và một trận có kèo.
 *
 *   node apps/server/scripts/seed-feature-test-data.cjs             # dry-run
 *   node apps/server/scripts/seed-feature-test-data.cjs --apply      # ghi + manifest
 *
 * Dọn:
 *   node apps/server/scripts/cleanup-test-data.cjs --manifest=../../../tmp/seed-feature-manifest.json --apply
 */
const path = require('path');
const fs = require('fs');

require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const mongoose = require('mongoose');
const { UserModel } = require('../dist/models/User.model');
const { RoomModel } = require('../dist/models/Room.model');
const { hashPassword } = require('../dist/utils/password');
const { buildOfflineRoom } = require('../dist/services/offlineMatch');
const { mongoStore } = require('../dist/store/mongoStore');

const APPLY = process.argv.includes('--apply');
const MANIFEST = path.resolve(__dirname, '../../../tmp/seed-feature-manifest.json');
const PASSWORD = 'QaSeed@2026';
const DAY = 24 * 60 * 60 * 1000;

const USERS = [
  {
    username: 'qa.badge01',
    displayName: 'QA Thắng',
    score: 10,
    manualRanking: { wins: 7, losses: 1, draws: 0, points: [2, 2, 2, 2, 2] },
  },
  {
    username: 'qa.badge02',
    displayName: 'QA Á Quân',
    score: 11,
    manualRanking: { wins: 6, losses: 0, draws: 1, points: [3, 3, 3, 3, 3] },
  },
  {
    username: 'qa.badge03',
    displayName: 'QA Thua',
    score: 12,
    manualRanking: { wins: 0, losses: 8, draws: 0, points: [9, 9, 9, 9, 9] },
  },
  {
    username: 'qa.badge04',
    displayName: 'QA Hòa',
    score: 13,
    manualRanking: { wins: 0, losses: 0, draws: 8, points: [6, 6, 6, 6, 6] },
  },
  {
    username: 'qa.badge05',
    displayName: 'QA Bền Bỉ',
    score: 14,
    manualRanking: { wins: 2, losses: 2, draws: 2, points: [5, 5, 5, 5, 5] },
  },
  {
    username: 'qa.badge06',
    displayName: 'QA Sáu',
    score: 15,
    manualRanking: { wins: 1, losses: 1, draws: 1, points: [7, 7, 7, 7, 7] },
  },
  {
    username: 'qa.badge07',
    displayName: 'QA Bảy',
    score: 16,
    manualRanking: { wins: 1, losses: 2, draws: 1, points: [8, 8, 8, 8, 8] },
  },
  {
    username: 'qa.badge08',
    displayName: 'QA Tám',
    score: 17,
    manualRanking: { wins: 0, losses: 3, draws: 1, points: [10, 10, 10, 10, 10] },
  },
];

const ROOM = {
  code: 'QABET01',
  playedAt: Date.now() - 3 * DAY,
};

const main = async () => {
  if (!process.env.DATABASE_URL) throw new Error('Thiếu DATABASE_URL trong apps/server/.env');

  const existingUsers = await UserModel.find({
    username: { $in: USERS.map((user) => user.username) },
  }).lean();
  const existingRoom = await RoomModel.findOne({ code: ROOM.code }).lean();
  if (existingUsers.length || existingRoom) {
    console.log(
      `Đã có ${existingUsers.length} tài khoản QA và phòng ${ROOM.code}. ` +
        'Chạy cleanup với manifest seed-feature trước khi seed lại.'
    );
    return;
  }

  console.log('Mật khẩu tài khoản QA:', PASSWORD);
  console.table(
    USERS.map((user) => ({
      username: user.username,
      displayName: user.displayName,
      score: user.score,
      W: user.manualRanking.wins,
      L: user.manualRanking.losses,
      D: user.manualRanking.draws,
    }))
  );
  console.log('Phòng bet:', ROOM.code, '| kết thúc:', new Date(ROOM.playedAt).toLocaleString('vi-VN'));

  if (!APPLY) {
    console.log('\nDry-run: chưa ghi gì. Thêm --apply để tạo dữ liệu.');
    return;
  }

  const passwordHash = await hashPassword(PASSWORD);
  const accounts = [];
  for (const user of USERS) {
    const created = await UserModel.create({
      username: user.username,
      displayName: user.displayName,
      score: user.score,
      passwordHash,
      role: 'PLAYER',
      manualRanking: user.manualRanking,
    });
    accounts.push({
      id: String(created._id),
      displayName: user.displayName,
      score: user.score,
      username: user.username,
    });
  }

  const teamKeys = (prefix, players) =>
    players.map((player, index) => ({
      key: `${prefix}${index + 1}`,
      displayName: player.displayName,
      userId: player.id,
      score: player.score,
      isCaptain: index === 0,
    }));
  const team1 = teamKeys('a', accounts.slice(0, 4));
  const team2 = teamKeys('b', accounts.slice(4, 8));
  const round1 = [...team1, ...team2];
  const round2 = [... [...round1].reverse()];
  const round3 = [team2[0], team1[0], team2[1], team1[1], team2[2], team1[2], team2[3], team1[3]];

  const room = buildOfflineRoom(
    {
      code: ROOM.code,
      hostId: accounts[0].id,
      hostName: accounts[0].displayName,
      playedAt: ROOM.playedAt,
      teams: [
        { name: 'QA Xanh', color: 'blue', players: team1 },
        { name: 'QA Đỏ', color: 'red', players: team2 },
      ],
      bets: [
        { displayName: 'Khán Giả A', teamId: 'team_1' },
        { displayName: 'Khán Giả B', teamId: 'team_2' },
        { displayName: 'Khán Giả C', teamId: 'team_2' },
      ],
      ranking: [
        { roundNumber: 1, playerKeys: round1.map((player) => player.key) },
        { roundNumber: 2, playerKeys: round2.map((player) => player.key) },
        { roundNumber: 3, playerKeys: round3.map((player) => player.key) },
      ],
    },
    new Map(accounts.map((account) => [account.id, account]))
  );

  await mongoStore.saveRoomWhenFinished(room);
  const roomDoc = await RoomModel.findOne({ code: ROOM.code }).select('_id').lean();
  if (!roomDoc) throw new Error('Không lưu được phòng seed');

  fs.mkdirSync(path.dirname(MANIFEST), { recursive: true });
  fs.writeFileSync(
    MANIFEST,
    JSON.stringify(
      {
        seededAt: new Date().toISOString(),
        password: PASSWORD,
        users: accounts.map(({ id, username, displayName }) => ({ id, username, displayName })),
        rooms: [{ id: String(roomDoc._id), code: ROOM.code }],
      },
      null,
      2
    ),
    'utf8'
  );

  console.log(`\nĐã tạo ${accounts.length} tài khoản và phòng ${ROOM.code}.`);
  console.log('Manifest:', MANIFEST);
  console.log(
    'DB này dùng cho kiểm thử nên có thể giữ dữ liệu; nếu cần dọn: cleanup-test-data.cjs --manifest=../../../tmp/seed-feature-manifest.json --apply'
  );
};

mongoose
  .connect(process.env.DATABASE_URL)
  .then(main)
  .then(() => mongoose.disconnect())
  .catch((err) => {
    console.error('Seed QA thất bại:', err.message);
    process.exitCode = 1;
    return mongoose.disconnect();
  });
