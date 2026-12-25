const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { RoomService } = require('../dist/services/roomService');
const { spinConfigService } = require('../dist/services/spinConfigService');
const {
  applyResolvedFormatLocks,
  buildInitialConfig,
  cloneConfig,
  resolveClanPickModeForFormat,
  resolveSelectionSettings,
} = require('../dist/services/room/config');
const {
  buildPlayerSelectionProfiles,
  selectTopPlayersWithHistory,
} = require('../dist/services/room/playerSelection');
const { mongoStore } = require('../dist/store/mongoStore');
const { UpdateRoomConfigSchema } = require('../dist/dtos/room');
const { validateDto, ValidationError } = require('../dist/dtos/validation');
const {
  LOSS_STREAK_REST_DEFAULT,
  normalizeRandomFormatWeights,
  pickWeightedTeamFormat,
  splitPlayersByScoreTier,
} = require('@banpick/shared');

mongoStore.saveRoomWhenFinished = async () => {};
mongoStore.findRecentParticipationRooms = async () => [];
mongoStore.findUserCreatedAtByUserIds = async () => new Map();

const TEAM_WINNER = 'team-winner';

/** Phòng đã chốt series: `win: false` ⇒ đội của người đó thua cả trận. */
const makeSeriesRoom = (entries) => {
  const hasWin = entries.some((entry) => entry.win);
  const winningTeamId = hasWin
    ? entries.find((entry) => entry.win).teamId
    : `${TEAM_WINNER}-none`;
  return {
    spinResultPlayerIds: entries.map((_, index) => `history-${index}`),
    players: entries.map((entry, index) => ({
      id: `history-${index}`,
      userId: entry.userId,
      displayName: entry.displayName,
    })),
    matchSummary: {
      finishedAt: Date.now(),
      ranking: {
        matches: [],
        finalizedAt: Date.now(),
        winningTeamId,
        playerResults: entries.map((entry, index) => ({
          playerId: `history-${index}`,
          userId: entry.userId,
          displayName: entry.displayName,
          teamId: entry.teamId,
          totalPoints: entry.win ? 0 : 6,
          wins: entry.win ? 3 : 0,
          losses: entry.win ? 0 : 3,
          draws: 0,
          matchesPlayed: 3,
        })),
      },
    },
  };
};

const streakConfig = (overrides = {}) => ({
  playerSelectionMode: 'RECENT_WINDOW',
  playerSelectionWindowSize: 2,
  playerSelectionFullWindowPolicy: 'ALLOW',
  playerSelectionLossStreakRest: true,
  playerSelectionLossStreakCount: 3,
  ...overrides,
});

const candidate = (id, overrides = {}) => ({
  id,
  displayName: `Player ${id}`,
  score: 10,
  status: 'IN_WAITING',
  ...overrides,
});

const lossOf = (userId, displayName) => ({
  userId,
  displayName,
  teamId: 'team-loser',
  win: false,
});
const winOf = (userId, displayName) => ({
  userId,
  displayName,
  teamId: 'team-winner',
  win: true,
});

describe('chuỗi thua chắc chắn nghỉ', () => {
  it('thua đủ N series gần nhất ⇒ nghỉ vì LOSS_STREAK', () => {
    const candidates = [
      candidate('loser', { userId: 'u-loser', displayName: 'Loser' }),
      candidate('other', { userId: 'u-other', displayName: 'Other' }),
    ];
    const rooms = [
      makeSeriesRoom([lossOf('u-loser', 'Loser'), winOf('u-other', 'Other')]),
      makeSeriesRoom([lossOf('u-loser', 'Loser'), winOf('u-other', 'Other')]),
      makeSeriesRoom([lossOf('u-loser', 'Loser'), winOf('u-other', 'Other')]),
    ];

    const profiles = buildPlayerSelectionProfiles(candidates, rooms, streakConfig());
    const loser = profiles.find((profile) => profile.playerId === 'loser');
    const other = profiles.find((profile) => profile.playerId === 'other');

    assert.equal(loser.lossStreak, 3);
    assert.equal(loser.restRequired, true);
    assert.equal(loser.restReason, 'LOSS_STREAK');
    assert.equal(loser.eligible, false);
    assert.equal(other.eligible, true);
  });

  it('chưa đủ N series ⇒ chưa nghỉ', () => {
    const candidates = [candidate('loser', { userId: 'u-loser', displayName: 'Loser' })];
    const rooms = [
      makeSeriesRoom([lossOf('u-loser', 'Loser')]),
      makeSeriesRoom([lossOf('u-loser', 'Loser')]),
    ];

    const [profile] = buildPlayerSelectionProfiles(candidates, rooms, streakConfig());

    assert.equal(profile.lossStreak, 2);
    assert.equal(profile.restRequired, false);
    assert.equal(profile.eligible, true);
  });

  it('có trận thắng xen giữa ⇒ chuỗi đứt', () => {
    const candidates = [candidate('mix', { userId: 'u-mix', displayName: 'Mix' })];
    const rooms = [
      makeSeriesRoom([lossOf('u-mix', 'Mix')]),
      makeSeriesRoom([winOf('u-mix', 'Mix')]),
      makeSeriesRoom([lossOf('u-mix', 'Mix')]),
    ];

    const [profile] = buildPlayerSelectionProfiles(candidates, rooms, streakConfig());

    assert.equal(profile.lossStreak, 1);
    assert.equal(profile.restRequired, false);
  });

  it('hòa cũng cắt chuỗi', () => {
    const candidates = [candidate('draw', { userId: 'u-draw', displayName: 'Draw' })];
    const drawing = makeSeriesRoom([lossOf('u-draw', 'Draw')]);
    drawing.matchSummary.ranking.winningTeamId = null;
    const rooms = [
      makeSeriesRoom([lossOf('u-draw', 'Draw')]),
      drawing,
      makeSeriesRoom([lossOf('u-draw', 'Draw')]),
    ];

    const [profile] = buildPlayerSelectionProfiles(candidates, rooms, streakConfig());

    assert.equal(profile.lossStreak, 1);
    assert.equal(profile.restRequired, false);
  });

  it('vắng mặt một series ⇒ chuỗi đứt, không kẹt nghỉ vĩnh viễn', () => {
    const candidates = [candidate('gone', { userId: 'u-gone', displayName: 'Gone' })];
    const rooms = [
      makeSeriesRoom([lossOf('u-other', 'Other')]),
      makeSeriesRoom([lossOf('u-gone', 'Gone')]),
      makeSeriesRoom([lossOf('u-gone', 'Gone')]),
    ];

    const [profile] = buildPlayerSelectionProfiles(candidates, rooms, streakConfig());

    assert.equal(profile.lossStreak, 0);
    assert.equal(profile.restRequired, false);
  });

  it('thiếu dữ liệu kết quả ⇒ không cấm', () => {
    const candidates = [candidate('blind', { userId: 'u-blind', displayName: 'Blind' })];
    const rooms = Array.from({ length: 3 }, () => ({
      spinResultPlayerIds: ['history-1'],
      players: [{ id: 'history-1', userId: 'u-blind', displayName: 'Blind' }],
    }));

    const [profile] = buildPlayerSelectionProfiles(candidates, rooms, streakConfig());

    assert.equal(profile.lossStreak, 0);
    assert.equal(profile.restRequired, false);
  });

  it('UNIFORM vẫn áp dụng nghỉ thua liên tục', () => {
    const candidates = [candidate('loser', { userId: 'u-loser', displayName: 'Loser' })];
    const rooms = Array.from({ length: 3 }, () =>
      makeSeriesRoom([lossOf('u-loser', 'Loser')])
    );

    const [profile] = buildPlayerSelectionProfiles(
      candidates,
      rooms,
      streakConfig({ playerSelectionMode: 'UNIFORM' })
    );

    assert.equal(profile.weight, 1);
    assert.equal(profile.restRequired, true);
    assert.equal(profile.restReason, 'LOSS_STREAK');
  });

  it('tắt luật ⇒ chuỗi vẫn đo nhưng không nghỉ', () => {
    const candidates = [candidate('loser', { userId: 'u-loser', displayName: 'Loser' })];
    const rooms = Array.from({ length: 3 }, () =>
      makeSeriesRoom([lossOf('u-loser', 'Loser')])
    );

    const [profile] = buildPlayerSelectionProfiles(
      candidates,
      rooms,
      streakConfig({ playerSelectionLossStreakRest: false })
    );

    assert.equal(profile.lossStreak, 0);
    assert.equal(profile.restRequired, false);
    assert.equal(profile.eligible, true);
  });

  it('chuỗi nghỉ cắt sure-pick và guarantee', async () => {
    const service = new RoomService();
    const { room, hostPlayer } = service.createRoom(
      { displayName: 'Host', score: 10 },
      { numCaptains: 2, maxPlayers: 4, draftPattern: [1, 1, 1, 1], turnTimeout: 0 }
    );
    for (let index = 0; index < 3; index += 1) {
      await service.joinRoom(room.code, `Guest ${index + 1}`, `socket-${index}`, 10);
    }
    const candidates = service.getRoom(room.code).allPlayers;
    const loser = candidates[0];
    loser.userId = loser.userId || 'u-loser';
    loser.isSurePick = true;
    candidates.forEach((player, index) => {
      if (player !== loser && !player.userId) player.userId = `u-other-${index}`;
    });
    Object.assign(room.config, streakConfig({ playerSelectionWindowSize: 5 }));

    mongoStore.findRecentParticipationRooms = async () =>
      Array.from({ length: 3 }, () => makeSeriesRoom([lossOf(loser.userId, loser.displayName)]));

    const result = await selectTopPlayersWithHistory(room, candidates);

    assert.ok(!result.topPlayers.some((player) => player.id === loser.id));
    assert.equal(result.profiles.find((profile) => profile.playerId === loser.id).restReason, 'LOSS_STREAK');
  });

  it('thể thức 8 người thiếu ứng viên ⇒ báo lỗi nêu tên và lý do', async () => {
    const service = new RoomService();
    const { room } = service.createRoom(
      { displayName: 'Host', score: 10 },
      { numCaptains: 2, maxPlayers: 4, draftPattern: [1, 1, 1, 1], turnTimeout: 0 }
    );
    for (let index = 0; index < 3; index += 1) {
      await service.joinRoom(room.code, `Guest ${index + 1}`, `socket-${index}`, 10);
    }
    const candidates = service.getRoom(room.code).allPlayers;
    const loser = candidates[1];
    loser.userId = 'u-loser';
    room.config.teamFormat = 'SOLO';
    Object.assign(room.config, streakConfig({ playerSelectionWindowSize: 5 }));

    mongoStore.findRecentParticipationRooms = async () =>
      Array.from({ length: 3 }, () => makeSeriesRoom([lossOf('u-loser', loser.displayName)]));

    await assert.rejects(
      () => selectTopPlayersWithHistory(room, candidates),
      /Chỉ còn 3\/4 người đủ điều kiện quay; cần tối thiểu 4\. Đang phải nghỉ: .*nghỉ: thua 3 series liên tiếp/
    );
  });
});

describe('admin config chuỗi thua và tỉ lệ thể thức', () => {
  const restore = () => {
    const before = spinConfigService.get();
    return () =>
      spinConfigService.update({
        selectionLossStreakRest: before.selectionLossStreakRest,
        selectionLossStreakCount: before.selectionLossStreakCount,
        randomFormatWeights: before.randomFormatWeights,
        randomSquadCaptainDraft: before.randomSquadCaptainDraft,
      });
  };

  it('mặc định bật nghỉ thua liên tục với N = 3 và 20/30/50', () => {
    const config = spinConfigService.get();

    assert.equal(config.selectionLossStreakRest, true);
    assert.equal(config.selectionLossStreakCount, LOSS_STREAK_REST_DEFAULT);
    assert.deepEqual(config.randomFormatWeights, { SOLO: 20, DUO: 30, SQUAD: 50 });
  });

  it('từ chối N ngoài khoảng 2..10 và tổng tỉ lệ khác 100', () => {
    const done = restore();
    try {
      assert.throws(() => spinConfigService.update({ selectionLossStreakCount: 1 }), /2 đến 10/);
      assert.throws(() => spinConfigService.update({ selectionLossStreakCount: 11 }), /2 đến 10/);
      assert.throws(
        () => spinConfigService.update({ randomFormatWeights: { SOLO: 20, DUO: 30, SQUAD: 40 } }),
        /bằng 100%/
      );
    } finally {
      done();
    }
  });

  it('phòng mới snapshot N, toggle và tỉ lệ thể thức từ config admin', () => {
    const done = restore();
    try {
      spinConfigService.update({
        selectionLossStreakCount: 5,
        selectionLossStreakRest: false,
        randomFormatWeights: { SOLO: 50, DUO: 25, SQUAD: 25 },
      });
      const config = buildInitialConfig();

      assert.equal(config.playerSelectionLossStreakCount, 5);
      assert.equal(config.playerSelectionLossStreakRest, false);
      assert.deepEqual(config.randomFormatWeights, { SOLO: 50, DUO: 25, SQUAD: 25 });

      const copy = cloneConfig(config);
      copy.randomFormatWeights.SOLO = 10;
      assert.equal(config.randomFormatWeights.SOLO, 50);
    } finally {
      done();
    }
  });

  it('host không patch được N, toggle hay tỉ lệ thể thức', () => {
    for (const patch of [
      { playerSelectionLossStreakCount: 1 },
      { playerSelectionLossStreakRest: false },
      { randomFormatWeights: { SOLO: 100, DUO: 0, SQUAD: 0 } },
      { randomSquadCaptainDraft: true },
    ]) {
      assert.throws(() => validateDto(UpdateRoomConfigSchema, patch), ValidationError);
    }
  });

  it('snapshot phòng giữ nguyên N đã lưu khi config admin đổi', () => {
    const snapshot = resolveSelectionSettings(
      { ...spinConfigService.get(), selectionLossStreakCount: 4, selectionZeroGuarantee: true },
      { playerSelectionMode: 'UNIFORM', playerSelectionLossStreakCount: 2 }
    );

    assert.equal(snapshot.playerSelectionMode, 'UNIFORM');
    assert.equal(snapshot.playerSelectionLossStreakCount, 2);
  });

  it('cờ đội trưởng pick cho "Đội" ngẫu nhiên mặc định bật và lưu được cả hai chiều', () => {
    const done = restore();
    try {
      assert.equal(spinConfigService.get().randomSquadCaptainDraft, true, 'mặc định ra Đội ⇒ draft');
      assert.equal(buildInitialConfig().randomSquadCaptainDraft, true);

      spinConfigService.update({ randomSquadCaptainDraft: false });
      assert.equal(spinConfigService.get().randomSquadCaptainDraft, false, 'false phải ghi đè được true');
      assert.equal(buildInitialConfig().randomSquadCaptainDraft, false);

      spinConfigService.update({ randomSquadCaptainDraft: true });
      assert.equal(spinConfigService.get().randomSquadCaptainDraft, true, 'true phải ghi đè được false');
      assert.equal(buildInitialConfig().randomSquadCaptainDraft, true);
    } finally {
      done();
    }
  });

  it('cờ phòng thắng cấu hình admin, thiếu thì kế thừa admin', () => {
    const inherits = resolveSelectionSettings(
      { ...spinConfigService.get(), randomSquadCaptainDraft: true },
      {}
    );
    const roomWins = resolveSelectionSettings(
      { ...spinConfigService.get(), randomSquadCaptainDraft: true },
      { randomSquadCaptainDraft: false }
    );
    const adminOff = resolveSelectionSettings(
      { ...spinConfigService.get(), randomSquadCaptainDraft: false },
      {}
    );

    assert.equal(inherits.randomSquadCaptainDraft, true);
    assert.equal(roomWins.randomSquadCaptainDraft, false);
    assert.equal(adminOff.randomSquadCaptainDraft, false);
  });
});

describe('thể thức ngẫu nhiên theo tỉ lệ', () => {
  it('tổng khác 100 hay dữ liệu rác ⇒ dùng mặc định 20/30/50', () => {
    assert.deepEqual(normalizeRandomFormatWeights({ SOLO: 20, DUO: 30, SQUAD: 40 }), {
      SOLO: 20,
      DUO: 30,
      SQUAD: 50,
    });
    assert.deepEqual(normalizeRandomFormatWeights(null), { SOLO: 20, DUO: 30, SQUAD: 50 });
    assert.deepEqual(normalizeRandomFormatWeights({ SOLO: 0, DUO: 0, SQUAD: 100 }), {
      SOLO: 0,
      DUO: 0,
      SQUAD: 100,
    });
  });

  it('bốc theo cumulative % đã snapshot', () => {
    const weights = { SOLO: 20, DUO: 30, SQUAD: 50 };
    assert.equal(pickWeightedTeamFormat(weights, () => 0), 'SOLO');
    assert.equal(pickWeightedTeamFormat(weights, () => 0.2), 'DUO');
    assert.equal(pickWeightedTeamFormat(weights, () => 0.5), 'SQUAD');
    assert.equal(pickWeightedTeamFormat(weights, () => 0.999999), 'SQUAD');
    assert.equal(pickWeightedTeamFormat({ SOLO: 0, DUO: 0, SQUAD: 100 }, () => 0.01), 'SQUAD');
  });

  it('ra Đội ⇒ đội trưởng chọn Tộc/Hệ, ra Đơn/Đôi ⇒ host quay', () => {
    assert.equal(resolveClanPickModeForFormat('SQUAD'), 'CAPTAIN_PICK');
    assert.equal(resolveClanPickModeForFormat('SOLO'), 'HOST_REROLL');
    assert.equal(resolveClanPickModeForFormat('DUO'), 'HOST_REROLL');
    assert.equal(resolveClanPickModeForFormat(undefined), undefined);
  });

  it('chỉ khóa khi teamFormat = RANDOM đã resolve', () => {
    const locked = applyResolvedFormatLocks({
      ...buildInitialConfig({ teamFormat: 'RANDOM' }),
      resolvedTeamFormat: 'SQUAD',
      clanPickMode: 'HOST_REROLL',
    });
    assert.equal(locked.clanPickMode, 'CAPTAIN_PICK');

    const fixed = applyResolvedFormatLocks({
      ...buildInitialConfig({ teamFormat: 'SQUAD' }),
      clanPickMode: 'HOST_REROLL',
    });
    assert.equal(fixed.clanPickMode, 'HOST_REROLL');
  });

  it('Ngẫu nhiên ra "Đội": cờ bật đưa phòng về luồng đội trưởng cùng Tier pick', () => {
    const base = {
      ...buildInitialConfig({ teamFormat: 'RANDOM' }),
      resolvedTeamFormat: 'SQUAD',
      clanPickMode: 'HOST_REROLL',
    };
    assert.equal(base.teamAssignmentMode, 'AUTO_TIER', 'lobby đã khóa chia theo bậc trước khi quay');

    const on = applyResolvedFormatLocks({
      ...base,
      randomSquadCaptainDraft: true,
      captainTierPickMode: 'TIER_1',
    });
    assert.equal(on.teamAssignmentMode, 'CAPTAIN_DRAFT');
    assert.equal(on.captainSelectionMethod, 'RANDOM_SAME_TIER');
    assert.equal(on.captainTierPickMode, 'RANDOM', 'không kế thừa TIER_1/TIER_2 cũ từ phòng khác');
    assert.equal(on.clanPickMode, 'CAPTAIN_PICK', 'quyền chọn Tộc/Hệ vẫn theo thể thức');
    // Dãy pick mặc định đủ 6 lượt cho 2 đội × 4 nên luồng draft chạy được mà không phải chỉnh dãy.
    assert.equal(on.draftPattern.reduce((sum, step) => sum + step, 0), 6);

    // Lobby ẩn khối draft khi đang chọn Ngẫu nhiên, nên dãy có thể còn sót của phòng 3–4 đội cũ.
    const stale = applyResolvedFormatLocks({
      ...base,
      randomSquadCaptainDraft: true,
      draftPattern: [1, 1, 1],
    });
    assert.deepEqual(stale.draftPattern, [1, 2, 1, 1, 1], 'dãy thiếu lượt phải về dãy chuẩn của "Đội"');
    const custom = applyResolvedFormatLocks({
      ...base,
      randomSquadCaptainDraft: true,
      draftPattern: [2, 2, 2],
    });
    assert.deepEqual(custom.draftPattern, [2, 2, 2], 'dãy đã đủ 6 lượt thì giữ ý host');

    const off = applyResolvedFormatLocks({ ...base, randomSquadCaptainDraft: false });
    assert.equal(off.teamAssignmentMode, 'AUTO_TIER', 'tắt cờ thì ở lại chia theo bậc');
    assert.equal(off.captainSelectionMethod, 'RANDOM');
  });

  it('cờ bật chỉ áp dụng cho "Đội", không đổi "Đơn"/"Đôi"', () => {
    for (const resolvedTeamFormat of ['SOLO', 'DUO']) {
      const locked = applyResolvedFormatLocks({
        ...buildInitialConfig({ teamFormat: 'RANDOM' }),
        resolvedTeamFormat,
        randomSquadCaptainDraft: true,
      });
      assert.equal(locked.teamAssignmentMode, 'AUTO_TIER', `${resolvedTeamFormat} vẫn chia theo bậc`);
      assert.equal(locked.captainSelectionMethod, 'RANDOM');
    }
  });

  it('startSpin + completeSpin: Ngẫu nhiên ra Đội bốc 2 đội trưởng cùng Tier', async () => {
    for (let round = 0; round < 15; round += 1) {
      const service = new RoomService();
      const { room, hostPlayer } = service.createRoom(
        { displayName: 'Host', score: 1 },
        { teamFormat: 'RANDOM', turnTimeout: 0 }
      );
      for (let index = 0; index < 7; index += 1) {
        room.allPlayers.push({
          id: `p${index}`,
          userId: `u${index}`,
          displayName: `Player ${index}`,
          score: index + 2,
          status: 'IN_WAITING',
        });
      }
      room.config.randomFormatWeights = { SOLO: 0, DUO: 0, SQUAD: 100 };

      await service.startSpin(room.code, hostPlayer.id);
      assert.equal(room.config.teamFormat, 'RANDOM');
      assert.equal(room.config.resolvedTeamFormat, 'SQUAD');
      assert.equal(room.config.numCaptains, 2);
      assert.equal(room.config.captainSelectionMethod, 'RANDOM_SAME_TIER');
      assert.equal(room.config.captainTierPickMode, 'RANDOM');
      assert.equal(room.config.clanPickMode, 'CAPTAIN_PICK');

      service.completeSpin(room.code);
      assert.equal(room.status, 'CAPTAIN_PICK');
      assert.equal(room.captains.length, 2);

      const topPlayers = room.spinResultPlayerIds.map((id) =>
        room.allPlayers.find((player) => player.id === id)
      );
      const { tier1, tier2 } = splitPlayersByScoreTier(topPlayers);
      const tier1Ids = new Set(tier1.map((player) => player.id));
      const tier2Ids = new Set(tier2.map((player) => player.id));
      const captainIds = room.captains.map((captain) => captain.playerId);
      const bothTier1 = captainIds.every((id) => tier1Ids.has(id));
      const bothTier2 = captainIds.every((id) => tier2Ids.has(id));
      assert.ok(bothTier1 || bothTier2, '2 đội trưởng phải thuộc cùng một Tier');
    }
  });

  it('resetRoom đưa phòng RANDOM vừa ra Đội về lại trạng thái chờ sạch', async () => {
    const service = new RoomService();
    const { room, hostPlayer } = service.createRoom(
      { displayName: 'Host', score: 1 },
      { teamFormat: 'RANDOM', turnTimeout: 0 }
    );
    for (let index = 0; index < 7; index += 1) {
      room.allPlayers.push({
        id: `p${index}`,
        userId: `u${index}`,
        displayName: `Player ${index}`,
        score: index + 2,
        status: 'IN_WAITING',
      });
    }
    room.config.randomFormatWeights = { SOLO: 0, DUO: 0, SQUAD: 100 };
    await service.startSpin(room.code, hostPlayer.id);
    room.status = 'FINISHED';

    const nextRoom = service.resetRoom(room.code, hostPlayer.id);
    assert.equal(nextRoom.config.teamFormat, 'RANDOM');
    assert.equal(nextRoom.config.resolvedTeamFormat, undefined);
    assert.equal(nextRoom.config.teamAssignmentMode, 'AUTO_TIER');
    assert.equal(nextRoom.config.captainSelectionMethod, 'RANDOM');
  });
});
