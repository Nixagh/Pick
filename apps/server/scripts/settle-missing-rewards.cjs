#!/usr/bin/env node
/**
 * Rà soát / cấp bù token thắng series và token bet cho các trận đã chốt đủ 3 đợt.
 *
 *   node apps/server/scripts/settle-missing-rewards.cjs
 *   node apps/server/scripts/settle-missing-rewards.cjs --limit=500
 *   node apps/server/scripts/settle-missing-rewards.cjs --code=ABCD123
 *   node apps/server/scripts/settle-missing-rewards.cjs --apply
 *
 * An toàn cho production:
 * - Dry-run mặc định, chỉ --apply mới ghi DB.
 * - --apply gọi thẳng cosmeticRewardService nên dedupeKey vẫn chặn cấp trùng; chạy lại nhiều lần vô hại.
 * - Không trừ token, không sửa giao dịch cũ; chỉ cộng thêm những ai còn thiếu.
 * - Trận offline (code bắt đầu bằng OFF) luôn bỏ qua theo luật hiện hành của rewardService.
 */

require('./env.cjs')();

const mongoose = require('mongoose');
const { settlementFromSeries, betOutcomeOf } = require('@banpick/shared');
const { RoomModel } = require('../dist/models/Room.model');
const {
  CosmeticTokenTransactionModel,
} = require('../dist/models/CosmeticTokenTransaction.model');
const { cosmeticRewardService } = require('../dist/services/cosmetics/rewardService');
const { cosmeticConfigService } = require('../dist/services/cosmetics/configService');

const APPLY = process.argv.includes('--apply');

const readArg = (name) => {
  const prefix = `--${name}=`;
  const arg = process.argv.find((value) => value.startsWith(prefix));
  return arg ? arg.slice(prefix.length).trim() : '';
};

const limit = Number(readArg('limit') || 200);
const onlyCode = readArg('code').toUpperCase();

const fail = (message) => {
  console.error(message);
  process.exitCode = 1;
};

/** rewardService đọc theo RoomState; Mongo lưu doc phẳng nên cần map tối giản. */
const toRewardRoom = (doc) => ({
  code: doc.code,
  status: doc.status,
  allPlayers: doc.players || [],
  bets: doc.bets || [],
  matchSummary: doc.matchSummary,
  // Luật kèo snapshot nằm trong config, thiếu thì settlement phải dùng luật cũ.
  config: doc.config,
});

/** Liệt kê dedupeKey lẽ ra phải tồn tại, theo đúng luật của cosmeticRewardService. */
/**
 * DedupeKey của kèo thắng: nhiều đội cùng thắng kèo nên nhận cả nhóm,
 * khớp với betOutcome mà settlementFromSeries đã tính.
 */
const expectedRewardKeys = (room, betWinTeamIds) => {
  const code = String(room.code);
  const keys = [];
  const userIds = new Set();

  for (const team of room.matchSummary?.teams || []) {
    for (const player of team.players || []) {
      if (player?.userId) userIds.add(String(player.userId));
    }
  }
  for (const userId of userIds) keys.push(`REWARD_PARTICIPATION:${code}:${userId}`);

  const winningTeamId = room.matchSummary?.ranking?.winningTeamId;
  if (winningTeamId) {
    const winnerIds = new Set(
      (room.matchSummary?.teams || [])
        .filter((team) => team.id === winningTeamId)
        .flatMap((team) => team.players || [])
        .map((player) => player?.userId)
        .filter(Boolean)
        .map((userId) => String(userId))
    );
    for (const userId of winnerIds) keys.push(`REWARD_WIN:${code}:${userId}`);
  }

  const finalizedAt = Number(room.matchSummary?.ranking?.finalizedAt);
  if (betWinTeamIds.size > 0 && finalizedAt > 0) {
    for (const bet of room.bets || []) {
      if (!betWinTeamIds.has(String(bet.teamId))) continue;
      if (Number(bet.timestamp) > finalizedAt) continue;
      const player = (room.allPlayers || []).find((entry) => entry.id === bet.playerId);
      if (!player?.userId) continue;
      keys.push(`REWARD_BET_WIN:${code}:${String(player.userId)}`);
    }
  }

  return keys;
};

const main = async () => {
  if (!Number.isInteger(limit) || limit <= 0 || limit > 2_000) {
    fail('--limit phải là số nguyên dương (tối đa 2.000).');
    return;
  }

  const databaseUrl = process.env.DATABASE_URL || process.env.MONGODB_URI;
  if (!databaseUrl) {
    fail('Thiếu DATABASE_URL/MONGODB_URI trong apps/server/.env hoặc biến môi trường.');
    return;
  }

  await mongoose.connect(databaseUrl, { serverSelectionTimeoutMS: 15_000 });
  try {
    const config = await cosmeticConfigService.getConfig();
    const query = onlyCode
      ? { code: onlyCode, status: 'FINISHED' }
      : {
          status: 'FINISHED',
          'matchSummary.ranking.finalizedAt': { $exists: true, $gt: 0 },
        };

    const docs = await RoomModel.find(query)
      .sort({ 'matchSummary.finishedAt': -1, createdAt: -1 })
      .limit(limit)
      .lean();

    console.log(
      `[rewards] Quét ${docs.length} trận${onlyCode ? ` (code ${onlyCode})` : ''} | ` +
        `thưởng: tham gia ${config.rewards.participation}, thắng ${config.rewards.win}, bet ${config.rewards.betWin}`
    );

    if (docs.length === 0) {
      console.log('[rewards] Không tìm thấy trận nào khớp điều kiện.');
      return;
    }

    let skipped = 0;
    let complete = 0;
    let roomsNeeding = 0;
    let missingParticipation = 0;
    let missingWin = 0;
    let missingBet = 0;
    let missingTokens = 0;
    const needingRows = [];

    for (const doc of docs) {
      const room = toRewardRoom(doc);
      const code = String(room.code || '').toUpperCase();

      // Trận offline không được cấp token theo luật hiện hành; trận chưa chốt series thì chưa tới hạn.
      if (code.startsWith('OFF') || !room.matchSummary) {
        skipped += 1;
        continue;
      }

      const ranking = room.matchSummary?.ranking;
      const settlement = settlementFromSeries({
        ranking,
        teams: (room.matchSummary?.teams || []).map((team) => ({
          id: team.id,
          name: team.name,
          totalScore: team.totalScore,
        })),
        config: room.config,
      });
      const betWinTeamIds = new Set(
        settlement.state === 'READY'
          ? settlement.teams
              .filter((line) => betOutcomeOf(settlement, line.teamId) === 'WIN')
              .map((line) => String(line.teamId))
          : []
      );
      const expected = expectedRewardKeys(room, betWinTeamIds);
      if (expected.length === 0) {
        skipped += 1;
        continue;
      }

      const existing = await CosmeticTokenTransactionModel.find({
        dedupeKey: { $in: expected },
      })
        .select('dedupeKey')
        .lean();
      const grantedKeys = new Set(existing.map((row) => row.dedupeKey));
      const missing = expected.filter((key) => !grantedKeys.has(key));
      if (missing.length === 0) {
        complete += 1;
        continue;
      }

      const countOf = (kind) => missing.filter((key) => key.startsWith(`${kind}:`)).length;
      const lackParticipation = countOf('REWARD_PARTICIPATION');
      const lackWin = countOf('REWARD_WIN');
      const lackBet = countOf('REWARD_BET_WIN');
      const roomTokens =
        lackParticipation * config.rewards.participation +
        lackWin * config.rewards.win +
        lackBet * config.rewards.betWin;

      roomsNeeding += 1;
      missingParticipation += lackParticipation;
      missingWin += lackWin;
      missingBet += lackBet;
      missingTokens += roomTokens;
      needingRows.push(
        `  ${code} · thiếu ${missing.length}/${expected.length} ` +
          `(tham gia ${lackParticipation}, thắng ${lackWin}, bet ${lackBet}) = +${roomTokens} token`
      );
    }

    console.log(
      `[rewards] Đủ thưởng: ${complete} | Thiếu: ${roomsNeeding} | Bỏ qua (offline/chưa chốt): ${skipped}`
    );
    console.log(
      `[rewards] Tổng giao dịch còn thiếu: ${missingParticipation + missingWin + missingBet} ` +
        `(tham gia ${missingParticipation}, thắng ${missingWin}, bet ${missingBet}) = +${missingTokens} token`
    );
    if (needingRows.length > 0) {
      console.log(needingRows.slice(0, 25).join('\n'));
      if (needingRows.length > 25) {
        console.log(`  ... còn ${needingRows.length - 25} trận nữa (dùng --code=<CODE> để xem lẻ)`);
      }
    }

    if (!APPLY) {
      console.log('[rewards] Dry-run. Thêm --apply để cấp bù (dedupeKey vẫn chặn cấp trùng).');
      return;
    }

    if (roomsNeeding === 0) {
      console.log('[rewards] Không có gì để cấp.');
      return;
    }

    let appliedRooms = 0;
    let grantedParticipation = 0;
    let grantedWin = 0;
    let grantedBet = 0;

    for (const doc of docs) {
      const room = toRewardRoom(doc);
      const code = String(room.code || '').toUpperCase();
      if (code.startsWith('OFF') || !room.matchSummary) continue;

      const before = await CosmeticTokenTransactionModel.countDocuments({ roomCode: code });
      const participation = await cosmeticRewardService.grantParticipation(room);
      const { winners, bettors } = await cosmeticRewardService.grantFinalizedRewards(room);
      if (participation + winners + bettors === 0) continue;

      appliedRooms += 1;
      grantedParticipation += participation;
      grantedWin += winners;
      grantedBet += bettors;
      const after = await CosmeticTokenTransactionModel.countDocuments({ roomCode: code });
      console.log(
        `[rewards] ${code}: +${participation} tham gia, +${winners} thắng, +${bettors} bet ` +
          `(giao dịch trận: ${before} -> ${after})`
      );
    }

    console.log(
      `[rewards] Hoàn tất: ${appliedRooms} trận được cấp bù ` +
        `(${grantedParticipation} tham gia, ${grantedWin} thắng, ${grantedBet} bet).`
    );
    console.log(
      `[rewards] Ước tính token đã cộng: ` +
        `${grantedParticipation * config.rewards.participation +
          grantedWin * config.rewards.win +
          grantedBet * config.rewards.betWin}`
    );
    console.log('[rewards] Người chơi cần tải lại trang/đăng nhập lại để thấy token mới.');
  } finally {
    await mongoose.disconnect();
  }
};

main().catch((error) => {
  console.error('[rewards] Script thất bại:', error?.message || error);
  process.exitCode = 1;
});
