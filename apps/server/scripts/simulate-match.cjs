/**
 * Giả lập một trận đấu thật (draft xong -> host xếp hạng 3 đợt) và đo điểm trước/sau.
 * Mỗi bước khóa đợt đi qua đúng hàm server dùng (lockRankingRound + saveRoomWhenFinished),
 * rồi đọc lại MongoDB và tính lại leaderboard/y hệt API /api/accounts/me/stats.
 *
 *   node apps/server/scripts/simulate-match.cjs            # chỉ in kế hoạch, không ghi
 *   node apps/server/scripts/simulate-match.cjs --apply     # ghi vào DB đang cấu hình (Atlas chung)
 *
 * Dọn bằng node apps/server/scripts/cleanup-test-data.cjs --manifest=../../../tmp/sim-manifest.json --apply
 */
const path = require('path');
const fs = require('fs');

require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const mongoose = require('mongoose');
const { RoomModel } = require('../dist/models/Room.model');
const { UserRepository } = require('../dist/repositories/UserRepository');
const { lockRankingRound, saveRankingDraft } = require('../dist/services/room/ranking');
const { mongoStore } = require('../dist/store/mongoStore');
const {
  buildAccountLookup,
  buildAccountStats,
  buildLeaderboard,
  collectSeriesRecords,
  syncMmrForPlayers,
} = require('../dist/services/leaderboard');

const APPLY = process.argv.includes('--apply');
const MANIFEST = path.resolve(__dirname, '../../../tmp/sim-manifest.json');
const SEED_USERS = ['seed.test01', 'seed.test02', 'seed.test03', 'seed.test04', 'seed.test05', 'seed.test06'];
const WINDOW = 5;

// Thứ tự ưu tiên theo vị trí roster (placement 1 = tốt nhất) cho ba đợt của trận giả lập.
const ORDERS = [
  [4, 0, 2, 1, 5, 3],
  [4, 0, 2, 5, 1, 3],
  [4, 2, 0, 5, 1, 3],
];

const userRepository = new UserRepository();

/** Điểm đang hiển thị trong tài khoản, tính từ đúng dữ liệu MongoDB hiện có. */
const snapshot = async (rooms, accounts) => {
  const ranked = buildLeaderboard(rooms, accounts, WINDOW, 50);
  const rankOf = new Map(ranked.map((entry) => [entry.userId, entry.rank]));
  const fresh = await userRepository.findAccounts();
  const scoreOf = new Map(fresh.map((doc) => [String(doc.id), Number(doc.score)]));

  return [...accounts.byId.values()]
    .map((account) => {
      const stats = buildAccountStats(rooms, account, accounts, WINDOW);
      return {
        tàiKhoản: account.username,
        'MMR (score)': scoreOf.get(account.id),
        avg: stats.avgPoints,
        khớp: scoreOf.get(account.id) === stats.avgPoints ? '=' : '≠',
        trận: stats.windowMatches,
        'T/H/B': `${stats.wins}/${stats.draws}/${stats.losses}`,
        tổngTrận: stats.totalMatches,
        tính: stats.provisional ? 'tạm tính' : 'đủ cửa sổ',
        hạng: rankOf.get(account.id) || '-',
      };
    })
    .sort((a, b) => a.hạng - b.hạng || a.tàiKhoản.localeCompare(b.tàiKhoản));
};

const nextRoomCode = async () => {
  const codes = await RoomModel.find({ code: /^SIM\d+$/ }).select('code').lean();
  const used = new Set(codes.map((doc) => doc.code));
  for (let index = 1; index < 100; index += 1) {
    const code = `SIM${String(index).padStart(2, '0')}`;
    if (!used.has(code)) return code;
  }
  throw new Error('Quá nhiều phòng SIM trong DB');
};

const buildRoomState = (code, accounts) => {
  const teamNames = ['Đội Xanh', 'Đội Đỏ'];
  const players = accounts.map((account, position) => {
    const teamIndex = position < Math.ceil(accounts.length / 2) ? 1 : 2;
    return {
      id: `sim-${code.toLowerCase()}-p${position + 1}`,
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
  const finishedAt = Date.now();
  const teams = {
    team_1: { id: 'team_1', teamIndex: 1, name: teamNames[0], captainId: team1[0].id, players: team1, totalScore: totalScore(team1) },
    team_2: { id: 'team_2', teamIndex: 2, name: teamNames[1], captainId: team2[0].id, players: team2, totalScore: totalScore(team2) },
  };
  const scoreDiff = Math.abs(teams.team_1.totalScore - teams.team_2.totalScore);

  return {
    code,
    hostId: team1[0].id,
    hostDisplayName: team1[0].displayName,
    status: 'FINISHED',
    config: {
      maxPlayers: players.length,
      numCaptains: 2,
      captainSelectionMethod: 'RANDOM',
      draftPattern: [1, 2, 1, 1, 1],
      turnTimeout: 30,
      firstPickCaptainIndex: 0,
      team1Name: teamNames[0],
      team2Name: teamNames[1],
      teamColors: ['blue', 'red'],
      spinMode: 'TRADITIONAL',
      spinTheme: 'GLOOMY',
    },
    allPlayers: players,
    spinResultPlayerIds: players.map((p) => p.id),
    selectedCaptainIds: [teams.team_1.captainId, teams.team_2.captainId],
    availablePlayerIds: [],
    captains: [
      { playerId: teams.team_1.captainId, displayName: team1[0].displayName, teamIndex: 1, score: team1[0].score, teamId: 'team_1' },
      { playerId: teams.team_2.captainId, displayName: team2[0].displayName, teamIndex: 2, score: team2[0].score, teamId: 'team_2' },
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
      finishedAt,
      durationMs: 20 * 60 * 1000,
      draftHistory: [],
      clanResults: [1, 2, 3].map((rollNumber) => ({ rollNumber, clanIds: [], rolledAt: finishedAt + rollNumber * 60000 })),
      winningTeamId: null,
      ranking: { matches: [] },
    },
    bets: [],
    betsLocked: false,
    serverTimeMs: Date.now(),
  };
};

const main = async () => {
  if (!process.env.DATABASE_URL) throw new Error('Thiếu DATABASE_URL trong apps/server/.env');

  const docs = await userRepository.findAccounts();
  const accounts = SEED_USERS.map((username) => docs.find((doc) => doc.username === username)).filter(Boolean);
  if (accounts.length !== SEED_USERS.length) {
    console.error(`Cần đủ ${SEED_USERS.length} tài khoản seed trong DB; hiện tìm thấy ${accounts.length}. Chạy seed-test-data.cjs trước.`);
    process.exitCode = 1;
    return;
  }

  const lookup = buildAccountLookup(accounts);
  const roomsBefore = await mongoStore.getAllFinishedRankings();
  const recordsBefore = collectSeriesRecords(roomsBefore);

  console.log(`DB hiện có ${roomsBefore.length} phòng FINISHED, ${recordsBefore.length} record trận đã chốt.`);
  console.log('\nĐIỂM TRƯỚC KHI GIẢ LẬP (tính từ MongoDB, window 5 trận)');
  console.table(await snapshot(roomsBefore, lookup));

  const code = await nextRoomCode();
  const room = buildRoomState(code, accounts);
  console.log(`\nTrận giả lập: ${code} — ${room.allPlayers.length} người, ${room.matchSummary.teams.map((t) => t.name).join(' vs ')}`);
  console.table(
    ORDERS.map((order, index) => ({
      đợt: index + 1,
      'thứ tự (placement 1..6)': order.map((position) => accounts[position].displayName).join(' > '),
    }))
  );

  if (!APPLY) {
    console.log('Dry-run: chưa ghi gì. Thêm --apply để tạo phòng và khóa 3 đợt thật.');
    return;
  }

  const actor = accounts[0].id;
  for (let index = 0; index < ORDERS.length; index += 1) {
    const roundNumber = index + 1;
    const playerIds = ORDERS[index].map((position) => room.allPlayers[position].id);
    saveRankingDraft(room, roundNumber, playerIds, actor);
    lockRankingRound(room, roundNumber, playerIds, actor);
    await mongoStore.saveRoomWhenFinished(room);
    // Đúng bước roomService.persistRanking vẫn chạy sau khi lưu phòng xếp hạng.
    const synced = await syncMmrForPlayers(
      room.matchSummary.teams.flatMap((team) => team.players.map((player) => player.userId))
    );

    // Đọc lại từ DB như cách API tài khoản vẫn làm, không dùng object trong RAM.
    const roomsNow = await mongoStore.getAllFinishedRankings();
    const counted = collectSeriesRecords(roomsNow).filter((record) => record.roomCode === code).length;
    const ranking = room.matchSummary.ranking;

    console.log(
      `\n=== SAU KHI KHÓA ĐỢT ${roundNumber}/3 ===` +
        `\nfinalizedAt: ${ranking.finalizedAt ? new Date(ranking.finalizedAt).toISOString() : '(chưa chốt series)'}` +
        `\nphòng ${code} đóng góp ${counted} record vào leaderboard · đồng bộ MMR ${synced} người`
    );
    console.table(await snapshot(roomsNow, lookup));
  }

  const saved = await RoomModel.findOne({ code }).select('_id').lean();
  const manifest = fs.existsSync(MANIFEST)
    ? JSON.parse(fs.readFileSync(MANIFEST, 'utf8'))
    : { simulatedAt: new Date().toISOString(), rooms: [] };
  manifest.rooms.push({
    code,
    id: String(saved._id),
    players: room.allPlayers.map((p) => p.displayName),
    orders: ORDERS.map((order) => order.map((position) => accounts[position].username)),
  });
  fs.mkdirSync(path.dirname(MANIFEST), { recursive: true });
  fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2), 'utf8');

  console.log(`\nĐã ghi phòng ${code} (_id ${saved._id}) và cập nhật manifest: ${MANIFEST}`);
  const ranking = room.matchSummary.ranking;
  console.log(
    'Kết quả series:',
    ranking.teamResults.map((team) => `${team.teamName}=${team.totalPoints} (${team.result})`).join(', '),
    '| winningTeamId:',
    ranking.winningTeamId ?? 'DRAW'
  );
  console.table(
    ranking.playerResults.map((player) => ({
      người: player.displayName,
      điểm: player.totalPoints,
      đợt: player.matchesPlayed,
      T: player.wins,
      B: player.losses,
      H: player.draws,
      hạng: player.rank,
    }))
  );
};

mongoose
  .connect(process.env.DATABASE_URL)
  .then(main)
  .then(() => mongoose.disconnect())
  .catch((err) => {
    console.error('Giả lập thất bại:', err.message);
    process.exitCode = 1;
    return mongoose.disconnect();
  });
