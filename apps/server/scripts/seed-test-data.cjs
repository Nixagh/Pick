/**
 * Seed tài khoản + trận giả để thử luồng xếp hạng/leaderboard.
 * Ghi vào MongoDB mà apps/server/.env trỏ tới (mặc định là Atlas chung — dữ liệu thật).
 *
 *   node apps/server/scripts/seed-test-data.cjs           # chỉ in những gì sẽ tạo
 *   node apps/server/scripts/seed-test-data.cjs --apply    # ghi thật + viết manifest
 *
 * Dọn bằng node apps/server/scripts/cleanup-test-data.cjs --apply
 */
const path = require('path');
const fs = require('fs');

require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const mongoose = require('mongoose');
const { UserModel } = require('../dist/models/User.model');
const { RoomModel } = require('../dist/models/Room.model');
const { hashPassword } = require('../dist/utils/password');
const { lockRankingRound } = require('../dist/services/room/ranking');
const { mongoStore } = require('../dist/store/mongoStore');

const APPLY = process.argv.includes('--apply');
const MANIFEST = path.resolve(__dirname, '../../../tmp/seed-manifest.json');

// Tài khoản test dùng mật khẩu chung, dễ nhận diện; chỉ dùng cho dữ liệu giả.
const PASSWORD = 'SeedTest@2026';
const USERS = [
  { username: 'seed.test01', displayName: 'Seed One', score: 12 },
  { username: 'seed.test02', displayName: 'Seed Two', score: 18 },
  { username: 'seed.test03', displayName: 'Seed Three', score: 9 },
  { username: 'seed.test04', displayName: 'Seed Four', score: 21 },
  { username: 'seed.test05', displayName: 'Seed Five', score: 15 },
  { username: 'seed.test06', displayName: 'Seed Six', score: 15 },
];

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;

/** Mỗi phòng: 6 người/4 người, thứ tự xếp hạng 3 đợt là hoán vị cố định để kết quả tái lập được. */
const ROOMS = [
  {
    code: 'SEED01',
    teamNames: ['Đội Xanh', 'Đội Đỏ'],
    hostIndex: 0,
    roster: [0, 1, 2, 3, 4, 5],
    // Chỉ số roster theo thứ tự ưu tiên của từng đợt (placement 1 = tốt nhất)
    orders: [
      [0, 1, 2, 3, 4, 5],
      [2, 0, 4, 1, 5, 3],
      [1, 5, 0, 4, 2, 3],
    ],
    finishedAt: Date.now() - 2 * DAY,
  },
  {
    code: 'SEED02',
    teamNames: ['Team A', 'Team B'],
    hostIndex: 2,
    roster: [0, 1, 2, 3],
    orders: [
      [0, 1, 2, 3],
      [3, 2, 1, 0],
      [1, 3, 0, 2],
    ],
    finishedAt: Date.now() - 5 * DAY,
  },
  {
    code: 'SEED03',
    teamNames: ['Xanh Lá', 'Đỏ Cam'],
    hostIndex: 4,
    roster: [2, 3, 4, 5, 0, 1],
    orders: [
      [4, 3, 2, 1, 0, 5],
      [0, 2, 4, 1, 3, 5],
      [3, 0, 1, 2, 5, 4],
    ],
    finishedAt: Date.now() - 9 * DAY,
  },
];

const buildRoomState = (spec, accounts) => {
  const players = spec.roster.map((rosterIndex, position) => {
    const account = accounts[rosterIndex];
    const teamIndex = position < Math.ceil(spec.roster.length / 2) ? 1 : 2;
    return {
      id: `seed-${spec.code.toLowerCase()}-p${position + 1}`,
      userId: account.id,
      displayName: account.displayName,
      score: account.score,
      isManual: false,
      status: 'PICKED',
      isCaptain: false,
      teamId: `team_${teamIndex}`,
      teamColor: teamIndex === 1 ? 'blue' : 'red',
    };
  });

  const team1 = players.filter((p) => p.teamId === 'team_1');
  const team2 = players.filter((p) => p.teamId === 'team_2');
  team1[0].isCaptain = true;
  team2[0].isCaptain = true;

  const totalScore = (list) => Math.round(list.reduce((sum, p) => sum + p.score, 0) * 10) / 10;
  const teams = {
    team_1: {
      id: 'team_1',
      teamIndex: 1,
      name: spec.teamNames[0],
      captainId: team1[0].id,
      players: team1,
      totalScore: totalScore(team1),
    },
    team_2: {
      id: 'team_2',
      teamIndex: 2,
      name: spec.teamNames[1],
      captainId: team2[0].id,
      players: team2,
      totalScore: totalScore(team2),
    },
  };

  const scoreDiff = Math.abs(teams.team_1.totalScore - teams.team_2.totalScore);
  const host = players[spec.hostIndex];

  return {
    code: spec.code,
    hostId: host.id,
    hostDisplayName: host.displayName,
    status: 'FINISHED',
    config: {
      maxPlayers: players.length,
      numCaptains: 2,
      captainSelectionMethod: 'RANDOM',
      draftPattern: [1, 2, 1, 1, 1],
      turnTimeout: 30,
      firstPickCaptainIndex: 0,
      team1Name: spec.teamNames[0],
      team2Name: spec.teamNames[1],
      teamColors: ['blue', 'red'],
      spinMode: 'TRADITIONAL',
      spinTheme: 'GLOOMY',
    },
    allPlayers: players,
    spinResultPlayerIds: players.map((p) => p.id),
    selectedCaptainIds: [teams.team_1.captainId, teams.team_2.captainId],
    availablePlayerIds: [],
    captains: [
      {
        playerId: teams.team_1.captainId,
        displayName: teams.team_1.players[0].displayName,
        teamIndex: 1,
        score: teams.team_1.players[0].score,
        teamId: 'team_1',
      },
      {
        playerId: teams.team_2.captainId,
        displayName: teams.team_2.players[0].displayName,
        teamIndex: 2,
        score: teams.team_2.players[0].score,
        teamId: 'team_2',
      },
    ],
    teams,
    matchSummary: {
      teams: Object.values(teams),
      teamScores: [
        { teamIndex: 1, name: teams.team_1.name, score: teams.team_1.totalScore },
        { teamIndex: 2, name: teams.team_2.name, score: teams.team_2.totalScore },
      ],
      scoreDiff,
      balanceTier: scoreDiff < 2 ? 'FAIR' : scoreDiff <= 5 ? 'BALANCED' : 'SKILL_GAP',
      finishedAt: spec.finishedAt,
      durationMs: 20 * 60 * 1000,
      draftHistory: [],
      clanResults: [1, 2, 3].map((rollNumber) => ({
        rollNumber,
        clanIds: [],
        rolledAt: spec.finishedAt + rollNumber * HOUR,
      })),
      winningTeamId: null,
      ranking: { matches: [] },
    },
    bets: [],
    betsLocked: false,
    serverTimeMs: Date.now(),
  };
};

/** Khóa 3 đợt bằng đúng hàm server dùng, nên ranking/playerResults/teamResults giống trận thật. */
const lockAllRounds = (room, spec) => {
  const actor = room.allPlayers.find((p) => p.id === room.hostId);
  spec.orders.forEach((order, index) => {
    const playerIds = order.map((position) => room.allPlayers[position].id);
    lockRankingRound(room, index + 1, playerIds, actor ? actor.userId : 'seed');
  });
};

const main = async () => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('Thiếu DATABASE_URL trong apps/server/.env');

  const existingUsers = await UserModel.find({ username: { $in: USERS.map((u) => u.username) } }).lean();
  const existingRooms = await RoomModel.find({ code: { $in: ROOMS.map((r) => r.code) } }).lean();

  console.log('Mật khẩu tài khoản test:', PASSWORD);
  console.table(
    USERS.map((u) => ({ username: u.username, displayName: u.displayName, điểm: u.score }))
  );
  console.table(
    ROOMS.map((r) => ({
      code: r.code,
      người: r.roster.length,
      'đội 1': r.teamNames[0],
      'đội 2': r.teamNames[1],
      'kết thúc (cách đây)': Math.round((Date.now() - r.finishedAt) / DAY) + ' ngày',
    }))
  );

  if (existingUsers.length || existingRooms.length) {
    console.log(
      `\nĐã có ${existingUsers.length} tài khoản và ${existingRooms.length} phòng trùng tên seed.` +
        ' Chạy cleanup-test-data.cjs --apply trước nếu muốn tạo lại.'
    );
    return;
  }

  if (!APPLY) {
    console.log('\nDry-run: chưa ghi gì. Thêm --apply để ghi vào DB hiện cấu hình.');
    return;
  }

  const passwordHash = await hashPassword(PASSWORD);
  const accounts = [];
  for (const user of USERS) {
    const created = await UserModel.create({ ...user, passwordHash, role: 'PLAYER' });
    accounts.push({ ...user, id: String(created._id) });
  }

  const rooms = [];
  for (const spec of ROOMS) {
    const room = buildRoomState(spec, accounts);
    lockAllRounds(room, spec);
    const ranking = room.matchSummary.ranking;
    if (!ranking.finalizedAt) throw new Error(`Phòng ${spec.code} chưa chốt đủ 3 đợt`);
    room.matchSummary.winningTeamId = ranking.winningTeamId ?? null;
    await mongoStore.saveRoomWhenFinished(room);
    const doc = await RoomModel.findOne({ code: spec.code }).select('_id').lean();
    rooms.push({ code: spec.code, id: String(doc._id), điểm: ranking.playerResults.map((p) => `${p.displayName}:${p.totalPoints}`).join(', ') });
  }

  fs.mkdirSync(path.dirname(MANIFEST), { recursive: true });
  fs.writeFileSync(
    MANIFEST,
    JSON.stringify(
      {
        seededAt: new Date().toISOString(),
        password: PASSWORD,
        users: accounts.map(({ id, username, displayName }) => ({ id, username, displayName })),
        rooms,
      },
      null,
      2
    ),
    'utf8'
  );

  console.log('\nĐã ghi:', rooms.length, 'phòng và', accounts.length, 'tài khoản.');
  console.log('Manifest:', MANIFEST);
  console.log(
    rooms.map((r) => `${r.code}: ${r.điểm}`).join('\n')
  );
};

mongoose
  .connect(process.env.DATABASE_URL)
  .then(main)
  .then(() => mongoose.disconnect())
  .catch((err) => {
    console.error('Seed thất bại:', err.message);
    process.exitCode = 1;
    return mongoose.disconnect();
  });
