const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { RoomService } = require('../dist/services/roomService');
const { spinConfigService } = require('../dist/services/spinConfigService');
const { buildInitialConfig } = require('../dist/services/room/config');
const {
  buildPlayerSelectionProfiles,
  extractRoomParticipantKeys,
  getPlayerSelectionPreview,
  selectTopPlayersWithHistory,
} = require('../dist/services/room/playerSelection');
const {
  sampleWeightedWithoutReplacement,
  selectTopPlayers,
} = require('../dist/services/room/spin');
const { spinEngineService } = require('../dist/services/spinEngineService');
const { mongoStore } = require('../dist/store/mongoStore');
const { UpdateRoomConfigSchema } = require('../dist/dtos/room');
const { validateDto, ValidationError } = require('../dist/dtos/validation');

mongoStore.saveRoomWhenFinished = async () => {};

const makeCandidate = (overrides = {}) => ({
  id: overrides.id || 'player',
  displayName: 'Player',
  score: 10,
  isManual: true,
  status: 'IN_WAITING',
  ...overrides,
});

const makeRoomDoc = (participants) => ({
  spinResultPlayerIds: participants.map((participant) => participant.id),
  players: participants,
});

describe('admin config cân bằng lượt chơi', () => {
  it('từ chối N ngoài khoảng 1..20 và policy không hợp lệ', () => {
    assert.throws(() => spinConfigService.update({ selectionHistoryWindow: 0 }), /số nguyên từ 1 đến 20/);
    assert.throws(() => spinConfigService.update({ selectionHistoryWindow: 21 }), /số nguyên từ 1 đến 20/);
    assert.throws(() => spinConfigService.update({ selectionFullWindowPolicy: 'SLEEP' }), /không hợp lệ/);
  });

  it('lưu N và policy vào cache service để snapshot phòng mới', () => {
    spinConfigService.update({ selectionHistoryWindow: 9, selectionFullWindowPolicy: 'REST' });
    const config = buildInitialConfig();

    assert.equal(spinConfigService.get().selectionHistoryWindow, 9);
    assert.equal(config.playerSelectionWindowSize, 9);
    assert.equal(config.playerSelectionFullWindowPolicy, 'REST');
  });

  it('host chỉ được patch mode, không patch N hoặc policy', () => {
    assert.doesNotThrow(() =>
      validateDto(UpdateRoomConfigSchema, { playerSelectionMode: 'UNIFORM' })
    );
    assert.throws(
      () => validateDto(UpdateRoomConfigSchema, { playerSelectionWindowSize: 3 }),
      ValidationError
    );
    assert.throws(
      () => validateDto(UpdateRoomConfigSchema, { playerSelectionFullWindowPolicy: 'REST' }),
      ValidationError
    );
  });
});

describe('hồ sơ cân bằng lượt chơi', () => {
  const config = (overrides = {}) => ({
    playerSelectionMode: 'RECENT_WINDOW',
    playerSelectionWindowSize: 2,
    playerSelectionFullWindowPolicy: 'ALLOW',
    ...overrides,
  });

  it('đếm theo userId và giữ đúng danh tính hoa/thường cho DK/dk', () => {
    const rooms = [
      makeRoomDoc([{ id: 'old-a', userId: 'user-a', displayName: 'Renamed' }]),
      makeRoomDoc([{ id: 'old-b', userId: 'user-a', displayName: 'A' }]),
      makeRoomDoc([{ id: 'old-dk', displayName: 'DK' }]),
      makeRoomDoc([{ id: 'old-DK', displayName: 'DK' }]),
      makeRoomDoc([{ id: 'old-dk2', displayName: 'dk' }]),
    ];
    const candidates = [
      makeCandidate({ id: 'now-a', userId: 'user-a', displayName: 'A', isManual: false }),
      makeCandidate({ id: 'now-dk', displayName: 'DK' }),
      makeCandidate({ id: 'now-dk-lower', displayName: 'dk' }),
    ];

    const profiles = buildPlayerSelectionProfiles(candidates, rooms, config());
    const byId = new Map(profiles.map((profile) => [profile.playerId, profile]));

    assert.equal(byId.get('now-a').recentCount, 2);
    assert.equal(byId.get('now-a').weight, 0.4225);
    assert.equal(byId.get('now-dk').recentCount, 2);
    assert.equal(byId.get('now-dk-lower').recentCount, 1);
  });

  it('mỗi phòng chỉ đếm một lần dù danh sách Top trùng ID', () => {
    const room = {
      spinResultPlayerIds: ['p1', 'p1'],
      players: [{ id: 'p1', userId: 'u1', displayName: 'One' }],
    };
    const profiles = buildPlayerSelectionProfiles(
      [makeCandidate({ id: 'room-p1', userId: 'u1', displayName: 'One' })],
      [room],
      config()
    );

    assert.equal(profiles[0].recentCount, 1);
  });

  it('policy REST loại người đủ N/N nhưng ALLOW vẫn giữ minWeight', () => {
    const candidates = [makeCandidate({ id: 'busy', displayName: 'Busy' })];
    const rooms = [makeRoomDoc([{ id: 'x', displayName: 'Busy' }]), makeRoomDoc([{ id: 'y', displayName: 'Busy' }])];

    const allowed = buildPlayerSelectionProfiles(candidates, rooms, config());
    const rested = buildPlayerSelectionProfiles(
      candidates,
      rooms,
      config({ playerSelectionFullWindowPolicy: 'REST' })
    );

    assert.equal(allowed[0].recentCount, 2);
    assert.equal(allowed[0].eligible, true);
    assert.equal(allowed[0].weight, 0.4225);
    assert.equal(rested[0].eligible, false);
    assert.equal(rested[0].restRequired, true);
  });

  it('trùng tên thủ công không đủ tin cậy để phạt', () => {
    const candidates = [
      makeCandidate({ id: 'same-1', displayName: 'Same' }),
      makeCandidate({ id: 'same-2', displayName: 'Same' }),
    ];
    const profiles = buildPlayerSelectionProfiles(
      candidates,
      [makeRoomDoc([{ id: 'old', displayName: 'Same' }])],
      config()
    );

    assert.equal(profiles[0].recentCount, 0);
    assert.equal(profiles[1].recentCount, 0);
    assert.equal(profiles[0].ambiguousIdentity, true);
    assert.equal(profiles[1].ambiguousIdentity, true);
  });

  it('chỉ lấy người có trong spinResultPlayerIds', () => {
    const keys = extractRoomParticipantKeys({
      spinResultPlayerIds: ['included'],
      players: [
        { id: 'included', displayName: 'In' },
        { id: 'bench', displayName: 'Bench' },
      ],
    });

    assert.deepEqual([...keys], ['legacy:In']);
  });
});

describe('weighted sampling', () => {
  it('không trùng, đủ số lượng và luôn là tập con', () => {
    const players = [makeCandidate({ id: 'a' }), makeCandidate({ id: 'b' }), makeCandidate({ id: 'c' })];
    const selected = selectTopPlayers(players, 2, {
      weights: new Map([['a', 1], ['b', 0.5], ['c', 0.2]]),
      nextInt: () => 123_456_789,
    });

    assert.equal(selected.length, 2);
    assert.equal(new Set(selected.map((player) => player.id)).size, 2);
    assert.ok(selected.every((player) => players.some((candidate) => candidate.id === player.id)));
  });

  it('trọng số cao thắng key khi cùng nguồn random', () => {
    const weighted = sampleWeightedWithoutReplacement(
      [makeCandidate({ id: 'low' }), makeCandidate({ id: 'high' })],
      1,
      new Map([['low', 0.15], ['high', 1]]),
      () => 500_000_000
    );

    assert.deepEqual(weighted.map((player) => player.id), ['high']);
  });

  it('sure-pick ưu tiên và không bị trọng số giảm cơ hội', () => {
    const players = [
      makeCandidate({ id: 'sure', isSurePick: true }),
      makeCandidate({ id: 'first' }),
      makeCandidate({ id: 'second' }),
    ];
    const selected = selectTopPlayers(players, 2, {
      weights: new Map([['sure', 0.15], ['first', 1], ['second', 1]]),
      nextInt: () => 1,
    });

    assert.equal(selected.length, 2);
    assert.ok(selected.some((player) => player.id === 'sure'));
  });
});

describe('selectTopPlayersWithHistory', () => {
  const createServiceRoom = async (overrides = {}) => {
    const service = new RoomService();
    const { room, hostPlayer } = service.createRoom(
      { displayName: 'Host', score: 10 },
      {
        numCaptains: 2,
        maxPlayers: 2,
        draftPattern: [1, 1],
        ...overrides,
      }
    );
    for (let index = 0; index < 3; index += 1) {
      await service.joinRoom(room.code, `Player ${index + 1}`, `socket-${index + 1}`, 10);
    }
    return { service, room, hostPlayer };
  };

  it('uniform không đọc lịch sử', async () => {
    let calls = 0;
    mongoStore.findRecentParticipationRooms = async () => {
      calls += 1;
      return [];
    };
    const { service, room } = await createServiceRoom();
    room.config.playerSelectionMode = 'UNIFORM';

    const result = await selectTopPlayersWithHistory(room, room.allPlayers);

    assert.equal(result.topPlayers.length, 2);
    assert.equal(calls, 0);
    assert.equal(service.getRoom(room.code), room);
  });

  it('REST lọc ứng viên N/N trước cả sure-pick', async () => {
    const { service, room } = await createServiceRoom();
    const candidates = service.getRoom(room.code).allPlayers;
    room.config.playerSelectionMode = 'RECENT_WINDOW';
    room.config.playerSelectionWindowSize = 2;
    room.config.playerSelectionFullWindowPolicy = 'REST';
    candidates[0].isSurePick = true;
    candidates[1].isSurePick = true;

    const restingId = candidates[1].id;
    mongoStore.findRecentParticipationRooms = async () => [
      makeRoomDoc([{ id: 'history-resting', userId: 'u-resting', displayName: 'P2' }]),
      makeRoomDoc([{ id: 'history-resting-2', userId: 'u-resting', displayName: 'P2' }]),
    ];
    candidates[1].id = restingId;
    candidates[1].userId = 'u-resting';

    const result = await selectTopPlayersWithHistory(room, candidates);

    assert.equal(result.topPlayers.length, 2);
    assert.ok(!result.topPlayers.some((player) => player.id === restingId));
    assert.ok(result.profiles.some((profile) => profile.playerId === restingId && profile.restRequired));
  });

  it('báo lỗi rõ khi REST làm phòng không còn đủ captain', async () => {
    const { service, room } = await createServiceRoom();
    const candidates = service.getRoom(room.code).allPlayers;
    room.config.playerSelectionMode = 'RECENT_WINDOW';
    room.config.playerSelectionWindowSize = 2;
    room.config.playerSelectionFullWindowPolicy = 'REST';

    const restingIds = ['u-resting-1', 'u-resting-2', 'u-resting-3'];
    candidates.slice(1).forEach((candidate, index) => {
      candidate.userId = restingIds[index];
    });

    mongoStore.findRecentParticipationRooms = async () =>
      Array.from({ length: 2 }, (_, roomIndex) =>
        makeRoomDoc(restingIds.map((userId, index) => ({
          id: `history-${roomIndex}-${index}`,
          userId,
          displayName: `Resting ${index}`,
        })))
      );

    await assert.rejects(
      () => selectTopPlayersWithHistory(room, candidates),
      /Chỉ còn 1\/4 người đủ điều kiện quay/
    );
  });

  it('preview trả unavailable khi repo lỗi, không làm sập lobby', async () => {
    const { service, room } = await createServiceRoom();
    room.config.playerSelectionMode = 'RECENT_WINDOW';
    mongoStore.findRecentParticipationRooms = async () => {
      throw new Error('db down');
    };

    const preview = await getPlayerSelectionPreview(service.getRoom(room.code));

    assert.equal(preview.mode, 'RECENT_WINDOW');
    assert.equal(preview.unavailable, true);
    assert.deepEqual(preview.profiles, []);
  });
});

describe('RoomService spin integration', () => {
  const createRoom = async (overrides = {}) => {
    const service = new RoomService();
    const { room, hostPlayer } = service.createRoom(
      { displayName: 'Host', score: 10 },
      { numCaptains: 2, maxPlayers: 4, draftPattern: [1, 1, 1, 1], ...overrides }
    );
    for (let index = 0; index < 3; index += 1) {
      await service.joinRoom(room.code, `Guest ${index + 1}`, `socket-${index + 1}`, 10);
    }
    return { service, room, hostPlayer };
  };

  it('cả truyền thống và Spin V2 cùng dùng một weighted Top N', async () => {
    mongoStore.findRecentParticipationRooms = async () => [];

    for (const spinMode of ['TRADITIONAL', 'NEW_V2']) {
      const { service, room, hostPlayer } = await createRoom({
        spinMode,
        maxPlayers: 3,
        draftPattern: [1, 1, 1],
      });
      room.config.playerSelectionMode = 'RECENT_WINDOW';
      const { room: started, topPlayers } = await service.startSpin(room.code, hostPlayer.id);

      assert.equal(started.spinResultPlayerIds.length, 3);
      assert.deepEqual(started.spinResultPlayerIds, topPlayers.map((player) => player.id));
      if (spinMode === 'TRADITIONAL') {
        assert.equal(started.spinState, undefined);
      } else {
        assert.deepEqual(started.spinState.spinResult.winnerIds, topPlayers.map((player) => player.id));
        assert.ok(
          started.spinState.spinResult.feints.every(
            (feint) => !started.spinResultPlayerIds.includes(feint.targetId)
          )
        );
      }
    }
  });

  it('lỗi repository giữ phòng WAITING', async () => {
    const { service, room, hostPlayer } = await createRoom({
      numCaptains: 2,
      maxPlayers: 2,
      draftPattern: [1, 1],
    });
    room.config.playerSelectionMode = 'RECENT_WINDOW';
    mongoStore.findRecentParticipationRooms = async () => {
      throw new Error('db down');
    };

    await assert.rejects(() => service.startSpin(room.code, hostPlayer.id), /db down/);
    assert.equal(service.getRoom(room.code).status, 'WAITING');
    assert.ok(service.getRoom(room.code).allPlayers.every((player) => player.status === 'IN_WAITING'));
  });

  it('chống double-click khi đang chờ lịch sử', async () => {
    const { service, room, hostPlayer } = await createRoom({
      numCaptains: 2,
      maxPlayers: 2,
      draftPattern: [1, 1],
    });
    room.config.playerSelectionMode = 'RECENT_WINDOW';
    let release;
    mongoStore.findRecentParticipationRooms = () =>
      new Promise((resolve) => {
        release = resolve;
      });

    const first = service.startSpin(room.code, hostPlayer.id);
    await assert.rejects(
      () => service.startSpin(room.code, hostPlayer.id),
      /Đang chuẩn bị quay/
    );
    release([]);
    await first;

    assert.equal(service.getRoom(room.code).status, 'SPINNING');
  });

  it('candidate host đã chọn không bị ứng viên ngoài danh sách chiếm slot', async () => {
    const { service, room, hostPlayer } = await createRoom({ maxPlayers: 2 });
    const all = service.getRoom(room.code).allPlayers;
    const chosen = [all[0].id, all[1].id, all[2].id];
    room.config.playerSelectionMode = 'RECENT_WINDOW';
    mongoStore.findRecentParticipationRooms = async () => [];

    const { topPlayers } = await service.startSpin(room.code, hostPlayer.id, chosen);

    assert.equal(topPlayers.length, 2);
    assert.ok(topPlayers.every((player) => chosen.includes(player.id)));
  });
});

describe('feint Spin V2', () => {
  it('decoy không phải winner và không lặp lại', () => {
    const winnerIds = ['w1', 'w2', 'w3'];
    const candidateIds = ['w1', 'w2', 'w3', 'd1', 'd2', 'd3'];
    const randomValues = [0.1, 0, 0.1, 0.1, 0.2];
    let cursor = 0;
    const feints = spinEngineService.generateFeints(
      winnerIds,
      candidateIds,
      () => randomValues[cursor++]
    );

    assert.ok(feints.length > 0);
    assert.equal(new Set(feints.map((feint) => feint.targetId)).size, feints.length);
    assert.ok(feints.every((feint) => !winnerIds.includes(feint.targetId)));
    assert.ok(feints.every((feint) => candidateIds.includes(feint.targetId)));
    assert.ok(feints.every((feint) => feint.isPlotTwist === false));
  });

  it('hết decoy hợp lệ thì dừng an toàn', () => {
    const feints = spinEngineService.generateFeints(
      ['w1', 'w2', 'w3'],
      ['w1', 'w2', 'w3', 'd1'],
      () => 0.1
    );

    assert.equal(feints.length, 1);
    assert.equal(feints[0].targetId, 'd1');
  });

  it('toàn bộ candidate là winner thì không có feint', () => {
    assert.deepEqual(
      spinEngineService.generateFeints(['w1', 'w2'], ['w1', 'w2'], () => 0),
      []
    );
  });
});
