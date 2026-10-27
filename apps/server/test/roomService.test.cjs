const { describe, it, mock } = require('node:test');
const assert = require('node:assert/strict');

const { RoomService } = require('../dist/services/roomService');
const { RoomStore } = require('../dist/store/roomStore');
const { TimerManager } = require('../dist/services/timerManager');
const { UpdateRoomConfigSchema } = require('../dist/dtos/room');
const { validateDto, ValidationError } = require('../dist/dtos/validation');
const { mongoStore } = require('../dist/store/mongoStore');
const { pickTieredCaptainIds } = require('../dist/services/room/spin');

// Test không cần MongoDB: chặn lần lưu phòng FINISHED duy nhất chạm DB.
mongoStore.saveRoomWhenFinished = async () => {};
mongoStore.findRecentParticipationRooms = async () => [];

const roomStore = RoomStore.getInstance();
const timerManager = TimerManager.getInstance();

function createRoom(overrides = {}) {
  const service = new RoomService();
  const { room, hostPlayer } = service.createRoom(
    { displayName: 'Host', score: 10 },
    {
      numCaptains: 2,
      maxPlayers: 4,
      draftPattern: [1, 1, 1, 1],
      turnTimeout: 0,
      ...overrides,
    }
  );
  return { service, code: room.code, hostId: hostPlayer.id };
}

async function joinPlayers(service, code, count) {
  const players = [];
  for (let index = 0; index < count; index += 1) {
    const { player } = await service.joinRoom(code, `Player ${index + 1}`, `socket-${index + 1}`, 10);
    players.push(player);
  }
  return players;
}

function startTestDraft(service, code, hostId, onTimeout = () => {}) {
  const room = service.getRoom(code);
  room.status = 'CAPTAIN_PICK';
  room.spinResultPlayerIds = room.allPlayers.map((player) => player.id);
  const captainIds = room.allPlayers
    .filter((player) => player.id !== hostId)
    .slice(0, room.config.numCaptains)
    .map((player) => player.id);
  service.assignCaptains(code, hostId, captainIds);
  service.startDraft(code, hostId, onTimeout);
  return room;
}

function withMockTimers(t) {
  mock.timers.enable({ apis: ['setTimeout'] });
  // mock.timers.reset() không tự xóa Map nội bộ của TimerManager
  timerManager.timers.clear();
  t.after(() => {
    mock.timers.reset();
    timerManager.timers.clear();
  });
}

describe('vòng đời phòng', () => {
  it('chuyển quyền host khi host mất kết nối', async () => {
    const { service, code, hostId } = createRoom();
    const [nextHost] = await joinPlayers(service, code, 1);

    const result = service.handlePlayerDisconnect(code, hostId);

    assert.equal(result.removed, true);
    assert.ok(result.room);
    assert.equal(result.room.hostId, nextHost.id);
    assert.equal(result.room.hostDisplayName, nextHost.displayName);
    assert.equal(result.room.allPlayers.length, 1);
    assert.equal(roomStore.getPlayerToken(hostId), undefined);
  });

  it('chuyển quyền host khi host chủ động rời phòng', async () => {
    const { service, code, hostId } = createRoom();
    const [nextHost] = await joinPlayers(service, code, 1);

    const result = service.leaveRoom(code, hostId);

    assert.equal(result.removed, true);
    assert.ok(result.room);
    assert.equal(result.room.hostId, nextHost.id);
    assert.equal(service.getRoom(code).hostId, nextHost.id);
  });

  it('xóa phòng khi người cuối cùng rời đi', () => {
    const { service, code, hostId } = createRoom();

    const result = service.leaveRoom(code, hostId);

    assert.equal(result.removed, true);
    assert.equal(result.room, null);
    assert.equal(service.getRoom(code), undefined);
  });

  it('giữ người chơi manual khi mất kết nối', async () => {
    const { service, code, hostId } = createRoom();
    const { player } = service.addManualPlayer(code, hostId, 'Manual', 10);

    const result = service.handlePlayerDisconnect(code, player.id);

    assert.equal(result.removed, false);
    assert.equal(result.room.allPlayers.length, 2);
    assert.ok(result.room.allPlayers.some((entry) => entry.id === player.id));
  });

  it('không xóa người chơi đang draft khi mất kết nối', async (t) => {
    const { service, code, hostId } = createRoom();
    const players = await joinPlayers(service, code, 3);
    // Draft không giới hạn lượt hẹn auto-pick 15 giây; dọn để test process thoát ngay
    t.after(() => timerManager.clearTurnTimer(code));
    startTestDraft(service, code, hostId);

    const result = service.handlePlayerDisconnect(code, players[0].id);

    assert.equal(result.removed, false);
    assert.equal(result.room.allPlayers.length, 4);
  });

  it('bỏ qua người thủ công khi chuyển quyền host', async () => {
    const { service, code, hostId } = createRoom();
    service.addManualPlayer(code, hostId, 'Manual 1', 10);
    service.addManualPlayer(code, hostId, 'Manual 2', 10);
    const [realPlayer] = await joinPlayers(service, code, 1);

    const result = service.handlePlayerDisconnect(code, hostId);

    assert.equal(result.removed, true);
    assert.equal(result.room.hostId, realPlayer.id);
    assert.equal(result.room.hostDisplayName, realPlayer.displayName);
  });

  it('xóa phòng khi host rời mà chỉ còn người thủ công', () => {
    const { service, code, hostId } = createRoom();
    service.addManualPlayer(code, hostId, 'Manual', 10);

    const result = service.leaveRoom(code, hostId);

    assert.equal(result.removed, true);
    assert.equal(result.room, null);
    assert.equal(service.getRoom(code), undefined);
    assert.equal(roomStore.getPlayerToken(hostId), undefined);
  });
});

describe('tên hiển thị khác hoa thường', () => {
  it('cho phép DK và dk là hai tài khoản khác nhau', async () => {
    const { service, code } = createRoom();

    const first = await service.joinRoom(code, 'DK', 'socket-dk', 10, 'user-dk');
    const second = await service.joinRoom(code, 'dk', 'socket-dk-2', 10, 'user-dk-2');

    assert.notEqual(first.player.id, second.player.id);
    assert.equal(service.getRoom(code).allPlayers.length, 3);
  });

  it('vẫn chặn tên hiển thị trùng y hệt từ tài khoản khác', async () => {
    const { service, code } = createRoom();
    await service.joinRoom(code, 'DK', 'socket-dk', 10, 'user-dk');

    await assert.rejects(
      () => service.joinRoom(code, 'DK', 'socket-other', 10, 'user-other'),
      /đã được sử dụng/
    );
  });

  it('cùng tài khoản vào lại với tên khác không tạo bản sao', async () => {
    const { service, code } = createRoom();
    const first = await service.joinRoom(code, 'DK', 'socket-dk', 10, 'user-dk');
    const again = await service.joinRoom(code, 'Dk', 'socket-dk-new', 10, 'user-dk');

    assert.equal(again.player.id, first.player.id);
    assert.equal(service.getRoom(code).allPlayers.length, 2);
  });
});

describe('cập nhật hồ sơ trong phòng', () => {
  it('chỉ cập nhật avatar/sure-pick, không đổi tên hoặc điểm', async () => {
    const { service, code, hostId } = createRoom();
    const [target] = await joinPlayers(service, code, 1);
    const before = service.getRoom(code).allPlayers.find((player) => player.id === target.id);

    const updated = service.updatePlayerProfile(code, hostId, target.id, {
      avatarUrl: 'data:image/png;base64,iVBORw0KGgo=',
      surePick: true,
      // Legacy client fields phải bị bỏ qua ở runtime, không làm đổi dữ liệu.
      score: 29,
      displayName: 'Renamed by client',
    });

    const after = updated.allPlayers.find((player) => player.id === target.id);
    assert.equal(after.score, before.score);
    assert.equal(after.displayName, before.displayName);
    assert.equal(after.avatarUrl, 'data:image/png;base64,iVBORw0KGgo=');
    assert.equal(after.isSurePick, true);
  });

  it('từ chối payload chỉ có tên/điểm và thao tác của non-host lên người khác', async () => {
    const { service, code, hostId } = createRoom();
    const players = await joinPlayers(service, code, 2);

    assert.throws(
      () => service.updatePlayerProfile(code, hostId, players[0].id, {}),
      /Không có thông tin nào để cập nhật/
    );
    assert.throws(
      () => service.updatePlayerProfile(code, players[0].id, players[1].id, {
        avatarUrl: 'https://example.com/other.png',
      }),
      /chính mình hoặc phải là Host/
    );
  });

  it('chỉ Host được đổi sure-pick và chỉ khi phòng đang chờ', async () => {
    const { service, code, hostId } = createRoom();
    const [player] = await joinPlayers(service, code, 1);

    assert.throws(
      () => service.updatePlayerProfile(code, player.id, player.id, { surePick: true }),
      /Chỉ có Host/
    );

    service.updatePlayerProfile(code, hostId, player.id, { surePick: true });
    service.getRoom(code).status = 'DRAFTING';
    assert.throws(
      () => service.updatePlayerProfile(code, hostId, player.id, { surePick: false }),
      /phòng đang chờ/
    );
  });
});

describe('giới hạn phòng', () => {
  it('từ chối người thứ 21 khi lobby đã đầy', async () => {
    const { service, code } = createRoom();
    await joinPlayers(service, code, 19);

    await assert.rejects(
      () => service.joinRoom(code, 'Player 20', 'socket-20', 10),
      /đủ 20 người/
    );
  });

  it('chặn thêm người manual khi lobby đã đầy', async () => {
    const { service, code, hostId } = createRoom();
    await joinPlayers(service, code, 19);

    assert.throws(
      () => service.addManualPlayer(code, hostId, 'Manual', 10),
      /đủ 20 người/
    );
  });

  it('nhập hàng loạt chỉ thêm trong số chỗ còn trống', async () => {
    const { service, code, hostId } = createRoom();
    await joinPlayers(service, code, 18);

    assert.throws(
      () => service.addManualPlayersBulk(code, hostId, 'A 10\nB 10'),
      /còn 1 chỗ trống/
    );
    assert.equal(service.getRoom(code).allPlayers.length, 19);

    const result = service.addManualPlayersBulk(code, hostId, 'A 10');
    assert.equal(result.addedCount, 1);
    assert.equal(service.getRoom(code).allPlayers.length, 20);
  });

  it('giữ nguyên tên nhiều từ và đọc điểm ở cuối dòng', () => {
    const { service, code, hostId } = createRoom();

    const result = service.addManualPlayersBulk(
      code,
      hostId,
      'Nguyễn Văn A 10\nTrần Bích\nLê C 9.5'
    );

    assert.equal(result.addedCount, 3);
    assert.deepEqual(
      result.players.map((p) => [p.displayName, p.score]),
      [
        ['Nguyễn Văn A', 10],
        ['Trần Bích', 15],
        ['Lê C', 9.5],
      ]
    );
  });

  it('không thêm dòng nào nếu một dòng không hợp lệ', () => {
    const { service, code, hostId } = createRoom();

    assert.throws(
      () => service.addManualPlayersBulk(code, hostId, `A 10\n${'X'.repeat(51)} 12`),
      /Dòng 2: tên người chơi tối đa 50 ký tự/
    );
    assert.equal(service.getRoom(code).allPlayers.length, 1);
  });
});

describe('cấu hình spin mặc định', () => {
  it('phòng mới nhận cấu hình admin và override của host được ưu tiên', () => {
    const { spinConfigService } = require('../dist/services/spinConfigService');
    const original = spinConfigService.get();

    try {
      spinConfigService.update({
        eventProbabilities: { ufo: 0.5, lightning: 0.1, sunbeam: 0.1, police: 0.1, tornado: 0.2 },
        defaultSpinMode: 'NEW_V2',
        defaultTheme: 'NIGHT',
      });

      const { service, code } = createRoom();
      const config = service.getRoom(code).config;
      assert.equal(config.spinMode, 'NEW_V2');
      assert.equal(config.spinTheme, 'NIGHT');
      assert.equal(config.eventProbabilities.ufo, 0.5);

      const { room: overrideRoom } = service.createRoom(
        { displayName: 'Host 2', score: 10 },
        {
          spinMode: 'TRADITIONAL',
          eventProbabilities: { ufo: 0.72, lightning: 0.07, sunbeam: 0.07, police: 0.07, tornado: 0.07 },
        }
      );
      assert.equal(overrideRoom.config.spinMode, 'TRADITIONAL');
      assert.equal(overrideRoom.config.eventProbabilities.ufo, 0.72);
    } finally {
      spinConfigService.update(original);
    }
  });

  it('từ chối cấu hình có tổng xác suất khác 1', () => {
    const { spinConfigService } = require('../dist/services/spinConfigService');
    assert.throws(
      () => spinConfigService.update({ eventProbabilities: { ufo: 0.9 } }),
      /Tổng xác suất/
    );
  });
});

describe('cấu hình phòng', () => {
  it('merge đúng cấu hình lồng nhau và giữ field không gửi', () => {
    const { service, code, hostId } = createRoom();
    const originalSpinMode = service.getRoom(code).config.spinMode;

    const updated = service.updateConfig(code, hostId, {
      eventProbabilities: { ufo: 0.5, lightning: 0.1, sunbeam: 0.1, police: 0.1, tornado: 0.2 },
    });

    assert.equal(updated.config.spinMode, originalSpinMode);
    assert.equal(updated.config.eventProbabilities.ufo, 0.5);
    assert.equal(updated.config.eventProbabilities.tornado, 0.2);
  });

  it('tự bù tên đội gợi ý khi tăng số đội', () => {
    const { service, code, hostId } = createRoom({ maxPlayers: 8 });

    const three = service.updateConfig(code, hostId, { numCaptains: 3 });
    assert.deepEqual(three.config.teamNames, ['Team Xanh', 'Team Đỏ', 'Team Xanh Lá']);
    assert.equal(three.config.team1Name, 'Team Xanh');
    assert.equal(three.config.team2Name, 'Team Đỏ');

    const four = service.updateConfig(code, hostId, { numCaptains: 4 });
    assert.deepEqual(four.config.teamNames, [
      'Team Xanh',
      'Team Đỏ',
      'Team Xanh Lá',
      'Team Vàng',
    ]);
  });

  it('giữ tên đội host đã nhập khi tăng số đội', () => {
    const { service, code, hostId } = createRoom({ maxPlayers: 8 });

    service.updateConfig(code, hostId, { teamNames: ['Alpha', 'Beta'] });
    const updated = service.updateConfig(code, hostId, { numCaptains: 3 });

    assert.deepEqual(updated.config.teamNames, ['Alpha', 'Beta', 'Team Xanh Lá']);
  });

  it('từ chối số đội trưởng lớn hơn số người vào draft', () => {
    const { service, code, hostId } = createRoom();

    assert.throws(
      () => service.updateConfig(code, hostId, { maxPlayers: 4, numCaptains: 5 }),
      /không được vượt quá/
    );
    assert.equal(service.getRoom(code).config.numCaptains, 2);
  });

  it('zod từ chối cấu hình sai kiểu hoặc ngoài khoảng', () => {
    assert.throws(() => validateDto(UpdateRoomConfigSchema, { maxPlayers: 1 }), /maxPlayers/);
    assert.throws(() => validateDto(UpdateRoomConfigSchema, { turnTimeout: -1 }), /turnTimeout/);
    assert.throws(
      () => validateDto(UpdateRoomConfigSchema, { teamColors: ['blue'] }),
      /teamColors/
    );
    assert.throws(() => validateDto(UpdateRoomConfigSchema, { maxPlayers: '8' }), /maxPlayers/);
    assert.deepEqual(
      validateDto(UpdateRoomConfigSchema, { captainTierPickMode: 'TIER_2' }),
      { captainTierPickMode: 'TIER_2' }
    );
    assert.throws(
      () => validateDto(UpdateRoomConfigSchema, { captainTierPickMode: 'TIER_3' }),
      /captainTierPickMode/
    );
  });

  it('zod từ chối field lạ và object rỗng', () => {
    assert.throws(() => validateDto(UpdateRoomConfigSchema, { hack: true }), ValidationError);
    assert.throws(() => validateDto(UpdateRoomConfigSchema, {}), /Dữ liệu không hợp lệ/);
  });
});

describe('quay số', () => {
  it('giữ đủ người sure pick trong Top và không vượt maxPlayers', async () => {
    const { service, code, hostId } = createRoom({ maxPlayers: 4 });
    const players = await joinPlayers(service, code, 5);
    players[0].isSurePick = true;
    players[3].isSurePick = true;

    const { topPlayers } = await service.startSpin(code, hostId);

    assert.equal(topPlayers.length, 4);
    assert.ok(topPlayers.some((player) => player.id === players[0].id));
    assert.ok(topPlayers.some((player) => player.id === players[3].id));
    assert.equal(service.getRoom(code).spinResultPlayerIds.length, 4);
  });

  it('RANDOM_SAME_TIER chọn captain đầu từ cả danh sách và captain thứ hai cùng tier', async () => {
    const players = [4, 6, 10, 12, 18, 20].map((score, index) => ({
      id: `player-${index}`,
      displayName: `Player ${index}`,
      score,
    }));

    // Fisher-Yates không đổi thứ tự: captain đầu thuộc nửa điểm thấp.
    const lowTierCaptains = pickTieredCaptainIds(players, 2, 'RANDOM', (max) => max - 1);
    assert.deepEqual(lowTierCaptains, ['player-0', 'player-1']);

    // Đưa người cuối danh sách lên đầu lần xáo đầu tiên: captain đầu thuộc nửa điểm cao.
    const highTierCaptains = pickTieredCaptainIds(
      players,
      2,
      'RANDOM',
      (max) => (max === 6 ? 0 : max - 1)
    );
    assert.deepEqual(highTierCaptains, ['player-5', 'player-2']);

    // Nếu tier của captain đầu chỉ có một người, vẫn lấy captain khác từ tier đối diện.
    const smallPool = players.slice(0, 3);
    const singletonTierCaptains = pickTieredCaptainIds(
      smallPool,
      2,
      'RANDOM',
      (max) => (max === 3 ? 0 : max - 1)
    );
    assert.equal(new Set(singletonTierCaptains).size, 2);
  });

  it('TIER_1 và TIER_2 chỉ chọn Captain từ đúng nhóm điểm', () => {
    const players = [4, 6, 10, 12, 18, 20].map((score, index) => ({
      id: `player-${index}`,
      displayName: `Player ${index}`,
      score,
    }));

    const tier1Captains = pickTieredCaptainIds(players, 2, 'TIER_1', (max) => max - 1);
    const tier2Captains = pickTieredCaptainIds(players, 2, 'TIER_2', (max) => max - 1);

    assert.deepEqual(tier1Captains, ['player-0', 'player-1']);
    assert.deepEqual(tier2Captains, ['player-2', 'player-3']);
    assert.throws(() => pickTieredCaptainIds(players.slice(0, 3), 2, 'TIER_2'), /Tier 2/);
  });

  it('không bắt đầu quay nếu tier đã chọn không đủ Captain', async () => {
    const { service, code, hostId } = createRoom({
      captainSelectionMethod: 'RANDOM_SAME_TIER',
      captainTierPickMode: 'TIER_2',
      maxPlayers: 6,
    });
    await joinPlayers(service, code, 2);

    await assert.rejects(() => service.startSpin(code, hostId), /Tier 2/);
    const room = service.getRoom(code);
    assert.equal(room.status, 'WAITING');
    assert.ok(room.allPlayers.every((player) => player.status === 'IN_WAITING'));
  });

  it('RANDOM_SAME_TIER bốc captain từ cùng nửa điểm khi nhóm có đủ người', async () => {
    const { service, code, hostId } = createRoom({
      captainSelectionMethod: 'RANDOM_SAME_TIER',
      maxPlayers: 6,
    });
    const scores = [4, 20, 6, 18, 12];
    for (const [index, score] of scores.entries()) {
      await service.joinRoom(code, `Player ${index + 1}`, `socket-${index + 1}`, score);
    }
    await service.startSpin(code, hostId);

    const room = service.completeSpin(code);

    assert.equal(room.status, 'CAPTAIN_PICK');
    assert.equal(room.captains.length, 2);
    const { splitPlayersByTier } = require('../dist/services/room/autoTeams');
    const selectedPlayers = room.allPlayers.filter((player) =>
      room.spinResultPlayerIds.includes(player.id)
    );
    const { tier1, tier2 } = splitPlayersByTier(selectedPlayers);
    const captainsShareTier = [tier1, tier2].some((tier) =>
      room.captains.every((captain) => tier.some((player) => player.id === captain.playerId))
    );
    assert.equal(captainsShareTier, true);
  });
});

describe('timer draft', () => {
  it('tự động pick sau 15 giây khi captain offline và không giới hạn lượt', async (t) => {
    withMockTimers(t);
    const { service, code, hostId } = createRoom({ turnTimeout: 0 });
    await joinPlayers(service, code, 3);

    let fired = 0;
    startTestDraft(service, code, hostId, () => {
      fired += 1;
    });

    assert.equal(timerManager.timers.size, 1);
    mock.timers.tick(14999);
    assert.equal(fired, 0);
    mock.timers.tick(1);
    assert.equal(fired, 1);
  });

  it('hủy auto-pick nếu captain vào lại trước khi hết 15 giây', async (t) => {
    withMockTimers(t);
    const { service, code, hostId } = createRoom({ turnTimeout: 0 });
    await joinPlayers(service, code, 3);

    let fired = 0;
    const room = startTestDraft(service, code, hostId, () => {
      fired += 1;
    });
    const currentCaptainId = room.draftState.currentTurnCaptainId;
    roomStore.registerSocket('late-captain-socket', code, currentCaptainId);

    mock.timers.tick(15000);

    assert.equal(fired, 0);
    roomStore.unregisterSocket('late-captain-socket');
  });

  it('không hẹn auto-pick khi captain đang online', async (t) => {
    withMockTimers(t);
    const { service, code, hostId } = createRoom({ turnTimeout: 0 });
    await joinPlayers(service, code, 3);

    const room = service.getRoom(code);
    room.status = 'CAPTAIN_PICK';
    room.spinResultPlayerIds = room.allPlayers.map((player) => player.id);
    const captainIds = room.allPlayers
      .filter((player) => player.id !== hostId)
      .slice(0, room.config.numCaptains)
      .map((player) => player.id);
    service.assignCaptains(code, hostId, captainIds);
    room.captains.forEach((captain, index) => {
      roomStore.registerSocket(`captain-socket-${index}`, code, captain.playerId);
    });

    let fired = 0;
    service.startDraft(code, hostId, () => {
      fired += 1;
    });

    mock.timers.tick(15000);

    assert.equal(fired, 0);
    assert.equal(timerManager.timers.size, 0);
    room.captains.forEach((_captain, index) => {
      roomStore.unregisterSocket(`captain-socket-${index}`);
    });
  });

  it('xóa timer khi draft kết thúc', async (t) => {
    withMockTimers(t);
    const { service, code, hostId } = createRoom({ turnTimeout: 30 });
    await joinPlayers(service, code, 3);

    const room = startTestDraft(service, code, hostId);
    assert.equal(timerManager.timers.size, 1);

    const firstCaptainId = room.draftState.currentTurnCaptainId;
    const firstPick = room.availablePlayerIds[0];
    service.makePick(code, firstCaptainId, firstPick, () => {});
    assert.equal(service.getRoom(code).status, 'DRAFTING');

    const secondRoom = service.getRoom(code);
    service.makePick(code, secondRoom.draftState.currentTurnCaptainId, secondRoom.availablePlayerIds[0], () => {});

    assert.equal(service.getRoom(code).status, 'FINISHED');
    assert.equal(timerManager.timers.size, 0);
  });

  it('auto-pick chọn người điểm thấp nhất (mạnh nhất) còn lại', async (t) => {
    withMockTimers(t);
    const { service, code, hostId } = createRoom();
    await service.joinRoom(code, 'Mạnh', 'socket-1', 5);
    await service.joinRoom(code, 'Yếu', 'socket-2', 20);
    await service.joinRoom(code, 'Vừa', 'socket-3', 12);
    // Captain là Mạnh (5) và Yếu (20); còn lại Host (10) và Vừa (12).
    startTestDraft(service, code, hostId);

    const result = service.autoPick(code, () => {});

    assert.equal(result.pickedPlayer.displayName, 'Host');
    assert.equal(result.pickedPlayer.score, 10);
  });

  it('auto-pick kết thúc an toàn khi pool đã rỗng', async (t) => {
    withMockTimers(t);
    const { service, code, hostId } = createRoom();
    await joinPlayers(service, code, 3);
    const room = startTestDraft(service, code, hostId);
    room.availablePlayerIds = [];

    const result = service.autoPick(code, () => {});

    assert.equal(result.isComplete, true);
    assert.equal(result.pickedPlayer, undefined);
    assert.equal(service.getRoom(code).status, 'FINISHED');
    assert.equal(timerManager.timers.size, 0);
  });
});

describe('xếp hạng: danh tính theo tài khoản', () => {
  function prepareFinishedRoom(service, code) {
    const room = service.getRoom(code);
    const half = Math.ceil(room.allPlayers.length / 2);
    room.status = 'FINISHED';
    room.matchSummary = {
      teams: [
        { id: 'team_1', name: 'Đội 1', color: 'blue', players: room.allPlayers.slice(0, half) },
        { id: 'team_2', name: 'Đội 2', color: 'red', players: room.allPlayers.slice(half) },
      ],
      teamScores: [
        { teamIndex: 0, name: 'Đội 1', score: 10 },
        { teamIndex: 1, name: 'Đội 2', score: 8 },
      ],
      scoreDiff: 2,
      balanceTier: 'BALANCED',
      finishedAt: Date.now(),
      clanResults: [1, 2, 3].map((rollNumber) => ({ rollNumber, clanIds: [] })),
      ranking: { matches: [] },
    };
    return room;
  }

  it('khóa đợt xếp hạng lưu userId vào entry và playerResults', async () => {
    const { service, code, hostId } = createRoom();
    const joined = [];
    for (let index = 0; index < 3; index += 1) {
      const { player } = await service.joinRoom(
        code,
        `Player ${index + 1}`,
        `rank-socket-${index + 1}`,
        10,
        `u${index + 1}`
      );
      joined.push(player);
    }
    prepareFinishedRoom(service, code);

    const order = service
      .getRoom(code)
      .allPlayers.map((player) => player.id);
    for (let roundNumber = 1; roundNumber <= 3; roundNumber += 1) {
      await service.lockRankedMatch(code, roundNumber, order, hostId);
    }

    const ranking = service.getRoom(code).matchSummary.ranking;
    const userIdByPlayerId = new Map(joined.map((player) => [player.id, player.userId]));

    ranking.matches[0].entries.forEach((entry) => {
      assert.equal(entry.userId, userIdByPlayerId.get(entry.playerId));
    });
    assert.deepEqual(
      ranking.playerResults.map((result) => result.userId).filter(Boolean).sort(),
      ['u1', 'u2', 'u3']
    );
    assert.equal(
      ranking.matches.every((match) => match.status === 'LOCKED'),
      true
    );
  });
});

describe('quay Tộc/Hệ cần chốt kèo trước', () => {
  function prepareFinishedRoom(service, code) {
    const room = service.getRoom(code);
    room.status = 'FINISHED';
    room.matchSummary = {
      teams: [],
      teamScores: [],
      scoreDiff: 0,
      balanceTier: 'BALANCED',
      finishedAt: Date.now(),
      clanResults: [],
      ranking: { matches: [] },
    };
    return room;
  }

  const roll = (rollNumber) => ({ rollNumber, clanIds: ['clan-1', 'clan-2'] });

  it('từ chối mở Tộc/Hệ khi host chưa chốt kèo', async () => {
    const { service, code, hostId } = createRoom();
    await joinPlayers(service, code, 3);
    prepareFinishedRoom(service, code);

    await assert.rejects(
      () => service.finishClanReroll(code, hostId, roll(1)),
      /Cần chốt kèo trước khi mở Tộc\/Hệ/
    );
    assert.equal(service.getRoom(code).matchSummary.clanResults.length, 0);
  });

  it('cho phép mở Tộc/Hệ sau khi host chốt kèo', async () => {
    const { service, code, hostId } = createRoom();
    await joinPlayers(service, code, 3);
    prepareFinishedRoom(service, code);

    service.lockBets(code, hostId);
    const updated = await service.finishClanReroll(code, hostId, roll(1));

    assert.equal(updated.betsLocked, true);
    assert.deepEqual(updated.matchSummary.clanResults, [roll(1)]);
  });
});
