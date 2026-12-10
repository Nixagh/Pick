/**
 * Seed dữ liệu QA đã chốt kết quả cho 3 thể thức Đơn/Đôi/Đội, kèm phòng RANDOM
 * và phòng luật cũ, để kiểm các chức năng đợt "format-stats-bet-payment":
 * W-L-S/Skip, modal phong độ, tab đối đầu, kèo theo hạng + snapshot, tab Chia tiền,
 * bản tính /payment và link chia sẻ.
 *
 *   node apps/server/scripts/seed-qa-formats.cjs            # dry-run: dựng phòng + nghiệm thu, không ghi
 *   node apps/server/scripts/seed-qa-formats.cjs --apply    # ghi users + rooms + manifest
 *
 * Dọn:
 *   node apps/server/scripts/cleanup-test-data.cjs --manifest=../../../tmp/seed-qa-formats-<stamp>.json --apply
 *
 * Các con số nghiệm thu lấy từ chính engine shared (settlementFromSeries +
 * buildPaymentBreakdown), nên dry-run fail nghĩa là dữ liệu không đạt kịch bản.
 */
const path = require('path');
const fs = require('fs');

require('./env.cjs')();

const mongoose = require('mongoose');
const { UserModel } = require('../dist/models/User.model');
const { RoomModel } = require('../dist/models/Room.model');
const { hashPassword } = require('../dist/utils/password');
const { buildOfflineRoom } = require('../dist/services/offlineMatch');
const { collectSeriesRecords } = require('../dist/services/leaderboard/seriesRecords');
const { mongoStore } = require('../dist/store/mongoStore');
const {
  LEGACY_BET_RULES,
  buildPaymentBreakdown,
  clonePaymentRules,
  defaultBetRulesByFormat,
  defaultPaymentRulesByFormat,
  describeBetRules,
  settlementFromSeries,
} = require('@banpick/shared');

const APPLY = process.argv.includes('--apply');
const PASSWORD = 'QaSeed@2026';
const DAY = 24 * 60 * 60 * 1000;
const STAMP = new Date().toISOString().replace(/[-:]/g, '').replace('.', '-').slice(0, 15);
const MANIFEST = path.resolve(__dirname, `../../../tmp/seed-qa-formats-${STAMP}.json`);

const GROUP1 = [
  { key: 'p01', username: 'qa.fmt01', name: 'QA Mina', score: 28 },
  { key: 'p02', username: 'qa.fmt02', name: 'QA Zion', score: 26 },
  { key: 'p03', username: 'qa.fmt03', name: 'QA Kai', score: 24 },
  { key: 'p04', username: 'qa.fmt04', name: 'QA Rin', score: 22 },
  { key: 'p05', username: 'qa.fmt05', name: 'QA Nova', score: 20 },
  { key: 'p06', username: 'qa.fmt06', name: 'QA Sky', score: 18 },
  { key: 'p07', username: 'qa.fmt07', name: 'QA Fenrir', score: 16 },
  { key: 'p08', username: 'qa.fmt08', name: 'QA Yuuki', score: 14 },
];

const GROUP2 = [
  { key: 'p09', username: 'qa.fmt09', name: 'QA Bảo', score: 27 },
  { key: 'p10', username: 'qa.fmt10', name: 'QA Cường', score: 25 },
  { key: 'p11', username: 'qa.fmt11', name: 'QA Đức', score: 23 },
  { key: 'p12', username: 'qa.fmt12', name: 'QA Hương', score: 21 },
  { key: 'p13', username: 'qa.fmt13', name: 'QA Kiên', score: 19 },
  { key: 'p14', username: 'qa.fmt14', name: 'QA Loan', score: 17 },
  { key: 'p15', username: 'qa.fmt15', name: 'QA Minh', score: 15 },
  { key: 'p16', username: 'qa.fmt16', name: 'QA Ninh', score: 13 },
];

/** Tài khoản khán giả: không chơi series nào để cột Skip bằng đúng tổng trận toàn hệ thống. */
const OUTSIDER = { key: 'p00', username: 'qa.fmt00', name: 'QA Khán Giả', score: 20 };

const ACCOUNTS = [OUTSIDER, ...GROUP1, ...GROUP2];
const KEYS = ACCOUNTS.map((account) => account.key);
const ALL_KEYS = [...GROUP1, ...GROUP2].map((account) => account.key);
const accountByKey = new Map(ACCOUNTS.map((account) => [account.key, account]));

const BETTOR_NAMES = [
  'QA Kèo Một', 'QA Kèo Hai', 'QA Kèo Ba', 'QA Kèo Bốn',
  'QA Kèo Năm', 'QA Kèo Sáu', 'QA Kèo Bảy', 'QA Kèo Tám',
  'QA Kèo Chín', 'QA Kèo Mười', 'QA Kèo Mười Một', 'QA Kèo Mười Hai',
];

const teamName = (format, index, keys) => {
  if (format === 'SOLO') return accountByKey.get(keys[0]).name;
  if (format === 'SQUAD') return index === 0 ? 'QA Xanh' : 'QA Đỏ';
  return `Đội ${String.fromCharCode(65 + index)}`;
};

const mulberry32 = (seed) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const shuffle = (items, rnd) => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

/**
 * Sáu trận kịch bản: mỗi trận nhắm một nhánh của luật kèo/chia tiền.
 * Thứ tự trong `rounds` là thứ hạng của đợt đó (phần tử đầu = hạng 1).
 */
const TUNED = [
  {
    code: 'QASOLO1',
    format: 'SOLO',
    scenario: 'Đơn 8×1 — KHÔNG chấp điểm, hạng 1-2-3 thắng kèo, có nhóm đồng hạng 3-4',
    pot: 1_000_000,
    betUnit: 50_000,
    daysAgo: 1,
    clan: true,
    betRules: { SOLO: { betEnabled: true, handicapFactor: 0, betWinRanks: [1, 2, 3], betTiePolicy: 'MERGE_SPLIT' } },
    paymentRules: {
      SOLO: { rankShares: [0, 0, 0, 10, 15, 20, 25, 30], paymentOrder: 'BET_FIRST', betLossFallback: 'TO_LOSER_TEAMS' },
    },
    teams: GROUP1.map((account) => [account.key]),
    rounds: [
      ['p01', 'p02', 'p03', 'p04', 'p05', 'p06', 'p07', 'p08'],
      ['p07', 'p08', 'p01', 'p02', 'p03', 'p04', 'p05', 'p06'],
      ['p04', 'p05', 'p06', 'p08', 'p07', 'p01', 'p02', 'p03'],
    ],
    // đội thua kèo: team_5, team_8 (nhóm hạng 5-6), team_3 (hạng 7), team_6 (hạng 8)
    bets: [
      ['p05', 5], ['p05', 5], ['p05', 5],
      ['p08', 8], ['p08', 8], ['p08', 8],
      ['p03', 3], ['p03', 3],
      ['p06', 6], ['p06', 6],
      ['p01', 1], ['p02', 2], ['p04', 4], ['p07', 7],
    ],
    expect: {
      rulesSource: 'SNAPSHOT',
      describeStart: 'Không chấp điểm',
      winners: ['team_1', 'team_2', 'team_4', 'team_7'],
      drawers: [],
      ranks: { team_1: [1, 1], team_4: [2, 2], team_2: [3, 4], team_7: [3, 4], team_5: [5, 6], team_8: [5, 6], team_3: [7, 7], team_6: [8, 8] },
      betPoints: { team_1: 10, team_4: 11, team_2: 13, team_7: 13, team_5: 14, team_8: 14, team_3: 16, team_6: 17 },
      payment: {
        betLosers: 10,
        betPool: 500_000,
        rankPool: 500_000,
        collected: 1_000_000,
        amounts: { team_1: 0, team_4: 0, team_2: 25_000, team_7: 25_000, team_5: 87_500, team_8: 87_500, team_3: 125_000, team_6: 150_000 },
      },
    },
  },
  {
    code: 'QADUO1',
    format: 'DUO',
    scenario: 'Đôi 4×2 — chấp 0,5, STRICT_ORDER tách hạng phụ theo MMR, RANK_FIRST trừ bet ngược vào đội nộp',
    pot: 2_000_000,
    betUnit: 150_000,
    daysAgo: 3,
    clan: true,
    betRules: { DUO: { betEnabled: true, handicapFactor: 0.5, betWinRanks: [1], betTiePolicy: 'STRICT_ORDER' } },
    paymentRules: {
      DUO: { rankShares: [0, 10, 30, 60], paymentOrder: 'RANK_FIRST', betLossFallback: 'TO_LOSER_TEAMS' },
    },
    teams: [['p01', 'p02'], ['p03', 'p04'], ['p05', 'p06'], ['p07', 'p08']],
    rounds: [
      ['p05', 'p06', 'p03', 'p04', 'p01', 'p02', 'p07', 'p08'],
      ['p05', 'p03', 'p06', 'p04', 'p01', 'p07', 'p02', 'p08'],
      ['p03', 'p01', 'p02', 'p05', 'p07', 'p08', 'p06', 'p04'],
    ],
    bets: [
      ['p03', 3], ['p03', 3], ['p03', 3],
      ['p07', 4], ['p07', 4],
      ['p01', 1],
      ['p02', 2], ['p02', 2],
    ],
    expect: {
      rulesSource: 'SNAPSHOT',
      winners: ['team_2'],
      drawers: [],
      // B(22+4=26) thắng team_3 (18+8=26) nhờ MMR cao hơn dù đội C thắng series.
      betPoints: { team_2: 26, team_3: 26, team_1: 28, team_4: 52 },
      ranks: { team_2: [1, 1], team_3: [2, 2], team_1: [3, 3], team_4: [4, 4] },
      seriesWinner: 'team_3',
      payment: {
        betLosers: 6,
        betPool: 900_000,
        rankPool: 2_000_000,
        collected: 2_000_000,
        amounts: { team_2: 0, team_3: 200_000, team_1: 600_000, team_4: 300_000 },
        credits: { team_4: 900_000 },
      },
    },
  },
  {
    code: 'QASQUAD1',
    format: 'SQUAD',
    scenario: 'Đội 2×4 — không chấp điểm, hai đội bằng điểm kèo → VOID_GROUP hòa kèo, SEPARATE cộng bet ngoài T',
    pot: 1_600_000,
    betUnit: 200_000,
    daysAgo: 5,
    clan: true,
    betRules: { SQUAD: { betEnabled: true, handicapFactor: 0, betWinRanks: [1], betTiePolicy: 'VOID_GROUP' } },
    paymentRules: {
      SQUAD: { rankShares: [0, 100], paymentOrder: 'SEPARATE', betLossFallback: 'TO_LOSER_TEAMS' },
    },
    teams: [['p01', 'p02', 'p07', 'p08'], ['p03', 'p04', 'p05', 'p06']],
    rounds: [
      ['p01', 'p02', 'p03', 'p04', 'p05', 'p06', 'p07', 'p08'],
      ['p01', 'p03', 'p07', 'p05', 'p06', 'p02', 'p04', 'p08'],
      ['p01', 'p03', 'p04', 'p02', 'p05', 'p07', 'p08', 'p06'],
    ],
    bets: [['p03', 2], ['p04', 2], ['p01', 1], ['p02', 1]],
    expect: {
      rulesSource: 'SNAPSHOT',
      winners: [],
      drawers: ['team_1', 'team_2'],
      betPoints: { team_1: 54, team_2: 54 },
      ranks: { team_1: [1, 2], team_2: [1, 2] },
      payment: {
        betLosers: 0,
        betPool: 0,
        rankPool: 1_600_000,
        collected: 1_600_000,
        amounts: { team_1: 800_000, team_2: 800_000 },
        perPerson: { team_1: 200_000, team_2: 200_000 },
      },
    },
  },
  {
    code: 'QARNDOM',
    format: 'RANDOM',
    resolved: 'SQUAD',
    scenario: 'RANDOM → Đội (đã quay) — snapshot theo resolvedTeamFormat, có Tộc/Hệ 3 đợt, kèo khác đội thắng series',
    pot: 900_000,
    betUnit: 100_000,
    daysAgo: 7,
    clan: true,
    betRules: { SQUAD: { betEnabled: true, handicapFactor: 0.5, betWinRanks: [1], betTiePolicy: 'MERGE_SPLIT' } },
    paymentRules: {
      SQUAD: { rankShares: [0, 100], paymentOrder: 'BET_FIRST', betLossFallback: 'TO_LOSER_TEAMS' },
    },
    teams: [['p09', 'p10', 'p11', 'p12'], ['p13', 'p14', 'p15', 'p16']],
    rounds: [
      ['p13', 'p09', 'p14', 'p15', 'p10', 'p11', 'p12', 'p16'],
      ['p09', 'p13', 'p14', 'p15', 'p10', 'p16', 'p11', 'p12'],
      ['p13', 'p14', 'p09', 'p10', 'p11', 'p15', 'p12', 'p16'],
    ],
    bets: [['p13', 2], ['p14', 2], ['p15', 2], ['p16', 2], ['p09', 1], ['p10', 1]],
    expect: {
      rulesSource: 'SNAPSHOT',
      winners: ['team_1'],
      drawers: [],
      betPoints: { team_1: 60, team_2: 64 },
      ranks: { team_1: [1, 1], team_2: [2, 2] },
      seriesWinner: 'team_2',
      payment: {
        betLosers: 4,
        betPool: 400_000,
        rankPool: 500_000,
        collected: 900_000,
        amounts: { team_1: 0, team_2: 500_000 },
      },
    },
  },
  {
    code: 'QATIEDU',
    format: 'DUO',
    scenario: 'Đôi 4×2 MMR bằng nhau — MERGE_SPLIT gộp hạng 1-2 nên cả hai đội cùng thắng kèo, % gộp chia đôi',
    pot: 1_200_000,
    betUnit: 100_000,
    daysAgo: 9,
    clan: false,
    betRules: { DUO: { betEnabled: true, handicapFactor: 0.5, betWinRanks: [1], betTiePolicy: 'MERGE_SPLIT' } },
    paymentRules: {
      DUO: { rankShares: [0, 10, 30, 60], paymentOrder: 'BET_FIRST', betLossFallback: 'TO_LOSER_TEAMS' },
    },
    teams: [['p01', 'p08'], ['p02', 'p07'], ['p03', 'p06'], ['p04', 'p05']],
    rounds: [
      ['p01', 'p08', 'p02', 'p07', 'p03', 'p06', 'p04', 'p05'],
      ['p02', 'p07', 'p01', 'p08', 'p04', 'p05', 'p03', 'p06'],
      ['p01', 'p02', 'p03', 'p04', 'p07', 'p08', 'p05', 'p06'],
    ],
    bets: [['p03', 3], ['p03', 3], ['p03', 3], ['p04', 4], ['p04', 4], ['p01', 1], ['p01', 1]],
    expect: {
      rulesSource: 'SNAPSHOT',
      winners: ['team_1', 'team_2'],
      drawers: [],
      betPoints: { team_1: 17, team_2: 17, team_3: 37, team_4: 37 },
      ranks: { team_1: [1, 2], team_2: [1, 2], team_3: [3, 4], team_4: [3, 4] },
      payment: {
        betLosers: 5,
        betPool: 500_000,
        rankPool: 700_000,
        collected: 1_200_000,
        amounts: { team_1: 35_000, team_2: 35_000, team_3: 315_000, team_4: 315_000 },
      },
    },
  },
  {
    code: 'QALEGAC',
    format: null,
    scenario: 'Trận cũ KHÔNG có snapshot — UI phải báo "dùng luật kèo cũ" và settlement chạy LEGACY_BET_RULES',
    pot: 800_000,
    betUnit: 100_000,
    daysAgo: 13,
    clan: true,
    teams: [['p01', 'p04', 'p09', 'p12'], ['p05', 'p08', 'p13', 'p16']],
    rounds: [
      ['p01', 'p04', 'p05', 'p08', 'p13', 'p16', 'p09', 'p12'],
      ['p01', 'p05', 'p08', 'p13', 'p16', 'p04', 'p09', 'p12'],
      ['p01', 'p05', 'p08', 'p13', 'p04', 'p16', 'p09', 'p12'],
    ],
    bets: [['p05', 2], ['p08', 2], ['p13', 2], ['p16', 2], ['p01', 1], ['p04', 1]],
    expect: {
      rulesSource: 'LEGACY',
      rules: LEGACY_BET_RULES,
      winners: ['team_1'],
      drawers: [],
      betPoints: { team_1: 61, team_2: 63 },
      ranks: { team_1: [1, 1], team_2: [2, 2] },
      seriesWinner: 'team_2',
      payment: null,
    },
  },
];

/** Chín trận biến thể: xoay cầu thủ giữa hai nhóm, xếp hạng ngẫu nhiên có seed, phủ lịch sử 20 ngày. */
const buildVariety = () => {
  const formats = ['SOLO', 'DUO', 'SQUAD'];
  const rooms = [];
  for (let index = 0; index < 9; index += 1) {
    const format = formats[index % 3];
    const offset = (index * 5) % ALL_KEYS.length;
    const ring = [...ALL_KEYS.slice(offset), ...ALL_KEYS.slice(0, offset)];
    const roster = ring.slice(0, 8);
    const size = format === 'SOLO' ? 1 : format === 'DUO' ? 2 : 4;
    const teams = [];
    for (let t = 0; t < roster.length / size; t += 1) {
      teams.push(roster.slice(t * size, (t + 1) * size));
    }
    const rnd = mulberry32(20_260_100 + index);
    const rounds = [shuffle(roster, rnd), shuffle(roster, rnd), shuffle(roster, rnd)];

    // Hai phòng cố ý biên: tắt kèo cho thể thức và phòng không có kèo nào.
    const betDisabled = format === 'SOLO' && index === 2;
    const noBets = index === 4;
    const betRules = defaultBetRulesByFormat();
    if (betDisabled) betRules.SOLO = { ...betRules.SOLO, betEnabled: false };

    const bets = [];
    if (!betDisabled && !noBets) {
      const count = 3 + Math.floor(rnd() * 6);
      for (let b = 0; b < count; b += 1) {
        bets.push([null, 1 + Math.floor(rnd() * teams.length), BETTOR_NAMES[b % BETTOR_NAMES.length]]);
      }
      bets.push([OUTSIDER.key, 1 + Math.floor(rnd() * teams.length), 'QA Kèo Nhà']);
    }

    rooms.push({
      code: `QAVAR${String(index + 1).padStart(2, '0')}`,
      format,
      scenario: betDisabled
        ? 'Biến thể — kèo TẮT cho thể thức Đơn (UI phải ẩn nút đặt kèo)'
        : noBets
          ? 'Biến thể — mở kèo nhưng chưa ai đặt (panel rỗng, không có "Xem chi tiết")'
          : `Biến thể ${format} — luật mặc định theo thể thức`,
      pot: 1_000_000,
      betUnit: noBets ? 0 : 100_000,
      daysAgo: 2 + index * 2,
      clan: index % 2 === 0,
      betRules: betDisabled ? betRules : defaultBetRulesByFormat(),
      paymentRules: defaultPaymentRulesByFormat(),
      teams,
      rounds,
      bets,
      expect: betDisabled ? { rulesSource: 'SNAPSHOT', betEnabled: false } : null,
    });
  }
  return rooms;
};

const SPECS = [...TUNED, ...buildVariety()];

/** So sánh nội dung, không phụ thuộc thứ tự khóa — Object.fromEntries lấy theo thứ tự engine trả về. */
const canonical = (value) =>
  Array.isArray(value)
    ? value.map(canonical)
    : value && typeof value === 'object'
      ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]))
      : value;
const sameJson = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
const money = (value) => Math.round(Number(value) || 0).toLocaleString('vi-VN');

const buildSpec = (spec, clanIds, accountsById) => {
  const teams = spec.teams.map((keys, index) => ({
    name: teamName(spec.format, index, keys),
    players: keys.map((key) => {
      const account = accountByKey.get(key);
      return {
        key,
        displayName: account.name,
        userId: accountsById.get(account.username)?.id,
        score: account.score,
      };
    }),
  }));

  const bettorSeq = new Map();
  const bets = (spec.bets || []).map(([playerKey, teamIndex, literalName]) => {
    if (playerKey) {
      const account = accountByKey.get(playerKey);
      return { displayName: account.name, teamId: `team_${teamIndex}`, userId: accountsById.get(account.username)?.id };
    }
    const seq = (bettorSeq.get(literalName) || 0) + 1;
    bettorSeq.set(literalName, seq);
    return { displayName: seq > 1 ? `${literalName} ${seq}` : literalName, teamId: `team_${teamIndex}` };
  });

  const clanResults = spec.clan && clanIds.length
    ? [1, 2, 3].map((rollNumber) => ({
        rollNumber,
        clanIds: [0, 1, 2].map((shift) => clanIds[(rollNumber * 3 + shift + spec.code.length) % clanIds.length]),
      }))
    : undefined;

  const room = buildOfflineRoom(
    {
      code: spec.code,
      hostId: 'QA-SEED',
      hostName: 'QA Seed',
      playedAt: Date.now() - spec.daysAgo * DAY,
      teams,
      bets,
      clanResults,
      ranking: spec.rounds.map((keys, index) => ({ roundNumber: index + 1, playerKeys: keys })),
      ...(spec.format ? { teamFormat: spec.format } : {}),
      ...(spec.resolved ? { resolvedTeamFormat: spec.resolved } : {}),
      ...(spec.betRules ? { betRules: spec.betRules } : {}),
      ...(spec.paymentRules ? { paymentRules: spec.paymentRules } : {}),
    },
    new Map(
      [...accountsById.values()].map((account) => [
        account.id,
        { id: account.id, displayName: account.displayName, score: account.score },
      ])
    )
  );

  // Host phải là người chơi thật trong phòng thì UI lịch sử mới hiện nhãn "Host" và huy hiệu tổ chức đếm được.
  const hostPlayer = room.allPlayers.find((player) => player.userId) || room.allPlayers[0];
  if (hostPlayer) {
    room.hostId = hostPlayer.id;
    room.hostDisplayName = hostPlayer.displayName;
  }
  return room;
};

const derive = (room, spec) => {
  const settlement = settlementFromSeries({
    ranking: room.matchSummary.ranking,
    teams: Object.values(room.teams).map((team) => ({
      id: team.id,
      name: team.name,
      totalScore: Number(team.totalScore) || 0,
    })),
    config: room.config,
  });

  const format = spec.resolved || spec.format;
  const rules =
    room.matchSummary.ranking.paymentRules
      ? clonePaymentRules(room.matchSummary.ranking.paymentRules)
      : defaultPaymentRulesByFormat()[format || 'SQUAD'];

  const breakdown = buildPaymentBreakdown({
    pot: spec.pot,
    betUnit: spec.betUnit,
    rules,
    tiePolicy: settlement.rules.betTiePolicy,
    teams: settlement.teams.map((line) => {
      const team = room.teams[line.teamId];
      return {
        teamId: line.teamId,
        teamName: line.teamName,
        rank: line.rank,
        rankFrom: line.rankFrom,
        rankTo: line.rankTo,
        tiedWith: line.tiedWith,
        betOutcome: line.betOutcome,
        members: (team?.players || []).map((player) => ({
          displayName: player.displayName,
          userId: player.userId,
        })),
      };
    }),
    bettors: (room.bets || []).map((bet) => ({ displayName: bet.displayName, teamId: bet.teamId })),
  });

  // Đi qua đúng hàm đọc lịch sử của leaderboard để chắc nhãn Host/Đội trưởng còn sống sau projection.
  const records = collectSeriesRecords([room]);

  return { settlement, breakdown, rules, records };
};

const checkSpec = (spec, ctx) => {
  const e = spec.expect;
  if (!e) return [];
  const { settlement, breakdown } = ctx;
  const rows = [];
  const add = (label, actual, expected) =>
    rows.push({ 'tiêu chí': label, 'thực tế': JSON.stringify(actual), 'kỳ vọng': JSON.stringify(expected), 'đạt': sameJson(actual, expected) });

  add('nguồn luật', settlement.rulesSource, e.rulesSource);
  if (e.rules) add('bản luật cũ', settlement.rules, e.rules);
  if (e.betEnabled !== undefined) add('betEnabled', settlement.rules.betEnabled, e.betEnabled);
  if (e.describeStart) add('mô tả luật', describeBetRules(settlement).slice(0, e.describeStart.length), e.describeStart);
  if (e.winners) add('đội thắng kèo', [...settlement.winningTeamIds].sort(), [...e.winners].sort());
  if (e.drawers) add('đội hòa kèo', [...settlement.drawnTeamIds].sort(), [...e.drawers].sort());
  if (e.betPoints) {
    add('điểm kèo', Object.fromEntries(settlement.teams.map((l) => [l.teamId, l.betPoints])), e.betPoints);
  }
  if (e.ranks) {
    add('hạng [rank, rankTo]', Object.fromEntries(settlement.teams.map((l) => [l.teamId, [l.rank, l.rankTo]])), e.ranks);
  }
  if (e.seriesWinner) add('đội thắng series', settlement.teams.find((l) => l.finalPoints === Math.min(...settlement.teams.map((t) => t.finalPoints)))?.teamId, e.seriesWinner);
  add('bản ghi leaderboard', ctx.records.length, spec.teams.reduce((sum, t) => sum + t.length, 0));
  add('nhãn Host', ctx.records.filter((record) => record.isHost).length, 1);
  add('nhãn Đội trưởng', ctx.records.filter((record) => record.isCaptain).length, spec.teams.length);
  add('đủ 3 đợt', [...new Set(ctx.records.map((record) => record.rounds))], [3]);
  if (e.payment) {
    add('số người bet thua', breakdown.betLosers, e.payment.betLosers);
    add('betPool', breakdown.betPool, e.payment.betPool);
    add('rankPool', breakdown.rankPool, e.payment.rankPool);
    add('tổng thu = T', breakdown.checks.collected, e.payment.collected);
    add('tiền từng đội nộp', Object.fromEntries(breakdown.teamShares.map((s) => [s.teamId, s.amount])), e.payment.amounts);
    if (e.payment.credits) {
      add('betCredit (RANK_FIRST)', Object.fromEntries(breakdown.teamShares.filter((s) => s.betCredit).map((s) => [s.teamId, s.betCredit])), e.payment.credits);
    }
    if (e.payment.perPerson) {
      add('mỗi người nộp', Object.fromEntries(breakdown.teamShares.map((s) => [s.teamId, s.perPerson])), e.payment.perPerson);
    }
  }
  return rows;
};

const main = async () => {
  if (!process.env.DATABASE_URL) throw new Error('Thiếu DATABASE_URL trong .env');

  const existingUsers = await UserModel.find({ username: { $in: ACCOUNTS.map((a) => a.username) } }).lean();
  if (existingUsers.length) {
    console.log(
      `Đã có ${existingUsers.length}/${ACCOUNTS.length} tài khoản qa.fmt* trong DB. ` +
        'Chạy cleanup-test-data.cjs theo manifest của lần seed trước rồi seed lại.'
    );
    return;
  }
  const takenCodes = [];
  for (const spec of SPECS) {
    if (await RoomModel.findOne({ code: spec.code }).lean()) takenCodes.push(spec.code);
  }
  if (takenCodes.length) {
    console.log(`Trùng mã trận đã tồn tại: ${takenCodes.join(', ')} — abort để không ghi đè dữ liệu cũ.`);
    return;
  }

  const clanDocs = await mongoose.connection.db.collection('clans').find({}).project({ name: 1 }).limit(60).toArray();
  const clanIds = clanDocs.map((doc) => String(doc._id));
  console.log(`Clan thật trong DB: ${clanIds.length} — dùng cho Tộc/Hệ của các trận có cờ "clan".`);

  const accountsById = new Map();
  ACCOUNTS.forEach((account, index) => {
    accountsById.set(account.username, {
      id: APPLY ? '' : `local-${index}`,
      username: account.username,
      displayName: account.name,
      score: account.score,
    });
  });

  // Dry-run dùng id giả, chỉ --apply mới gán id thật sau khi tạo user.
  const buildAll = (ids) => {
    const map = new Map();
    for (const account of ACCOUNTS) map.set(account.username, ids ? ids.get(account.username) : accountsById.get(account.username));
    return map;
  };

  const failures = [];
  const summary = [];

  for (const spec of SPECS) {
    const room = buildSpec(spec, clanIds, buildAll(null));
    const ctx = derive(room, spec);
    const rows = checkSpec(spec, ctx);
    const bad = rows.filter((row) => !row['đạt']);
    failures.push(...bad.map((row) => ({ 'trận': spec.code, ...row })));

    summary.push({
      code: spec.code,
      'thể thức': room.config.teamFormat || '(cũ)',
      'luật kèo': `${ctx.settlement.rulesSource === 'LEGACY' ? 'LUẬT CŨ' : describeBetRules(ctx.settlement)}`,
      'thắng series': room.matchSummary.ranking.winningTeamId || '(hòa)',
      'đội nộp': ctx.breakdown.ok ? money(ctx.breakdown.checks.teamTotal) : 'LỖI',
      'bet thua': ctx.breakdown.betLosers,
      'tổng thu': ctx.breakdown.ok ? money(ctx.breakdown.checks.collected) : '-',
    });

    console.log(`\n=== ${spec.code} (${spec.format || 'legacy'}) ===`);
    console.log(spec.scenario);
    console.log('  ' + ctx.settlement.teams.map((line) => `${line.teamName} ${line.finalPoints}đ +${line.handicap} = ${line.betPoints} → H${line.rank} ${line.betOutcome}`).join('\n  '));
    console.log('  luật: ' + describeBetRules(ctx.settlement) + ' | nguồn: ' + ctx.settlement.rulesSource);
    if (ctx.breakdown.ok) {
      console.log(
        `  chia tiền (${ctx.rules.paymentOrder}, T=${money(spec.pot)}, B=${money(spec.betUnit)}): ` +
          ctx.breakdown.teamShares.map((s) => `${s.teamName} ${money(s.amount)} (${money(s.perPerson)}/người)`).join(' | ') +
          ` → bet thua ${ctx.breakdown.betLosers} người = ${money(ctx.breakdown.betPool)}`
      );
      if (ctx.breakdown.bettorShares.length) {
        console.log('  khán giả nộp: ' + ctx.breakdown.bettorShares.map((b) => `${b.displayName} ${money(b.amount)}`).join(', '));
      }
      if (ctx.breakdown.undistributed) {
        console.log('  chưa phân bổ: ' + money(ctx.breakdown.undistributed));
      }
    } else {
      console.log('  chia tiền lỗi: ' + ctx.breakdown.error);
    }
    if (rows.length) {
      console.table(rows);
    }
  }

  console.table(summary);

  if (failures.length) {
    console.log('\nNGHIỆM THU FAIL — không ghi gì xuống DB:');
    console.table(failures);
    process.exitCode = 1;
    return;
  }
  console.log('\nNghiệm thu: tất cả kịch bản khớp engine.');

  if (!APPLY) {
    console.log('Dry-run: chưa ghi gì. Thêm --apply để tạo ' + ACCOUNTS.length + ' tài khoản và ' + SPECS.length + ' trận.');
    return;
  }

  const passwordHash = await hashPassword(PASSWORD);
  const ids = new Map();
  for (const account of ACCOUNTS) {
    const created = await UserModel.create({
      username: account.username,
      displayName: account.name,
      score: account.score,
      passwordHash,
      role: 'PLAYER',
    });
    ids.set(account.username, { id: String(created._id), username: account.username, displayName: account.name, score: account.score });
  }

  const rooms = [];
  for (const spec of SPECS) {
    const room = buildSpec(spec, clanIds, buildAll(ids));
    await mongoStore.saveRoomWhenFinished(room);
    const doc = await RoomModel.findOne({ code: room.code }).select('_id').lean();
    if (!doc) throw new Error(`Không lưu được phòng ${room.code}`);
    rooms.push({ id: String(doc._id), code: room.code });
  }

  fs.mkdirSync(path.dirname(MANIFEST), { recursive: true });
  fs.writeFileSync(
    MANIFEST,
    JSON.stringify(
      {
        seededAt: new Date().toISOString(),
        password: PASSWORD,
        // cleanup-test-data.cjs đọc manifest.users[].id, nên giữ đúng tên khóa đó.
        users: ACCOUNTS.map((account) => ({ ...ids.get(account.username) })),
        rooms,
      },
      null,
      2
    ),
    'utf8'
  );

  console.log(`\nĐã tạo ${ids.size} tài khoản và ${rooms.length} trận QA.`);
  console.log('Manifest:', MANIFEST);
  console.log('Dọn: node apps/server/scripts/cleanup-test-data.cjs --manifest=../../../tmp/' + path.basename(MANIFEST) + ' --apply');
};

mongoose
  .connect(process.env.DATABASE_URL, { serverSelectionTimeoutMS: 10_000 })
  .then(main)
  .then(() => mongoose.disconnect())
  .catch((err) => {
    console.error('Seed QA formats thất bại:', err.message);
    process.exitCode = 1;
    return mongoose.disconnect();
  });
