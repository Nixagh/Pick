const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { RoomService } = require('../dist/services/roomService');
const { spinConfigService } = require('../dist/services/spinConfigService');
const { buildInitialConfig, cloneConfig } = require('../dist/services/room/config');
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
const { SpinConfigModel } = require('../dist/models/SpinConfig.model');
const mongoose = require('mongoose');
const {
  buildDefaultSelectionWeights,
  PLAYER_SELECTION_BALANCE_WINDOW,
  PLAYER_SELECTION_DECAY,
  PLAYER_SELECTION_MIN_WEIGHT,
  resizeSelectionWeights,
  resolvePlayerSelectionBalanceMultiplier,
  resolvePlayerSelectionWeight,
} = require('@banpick/shared');

mongoStore.saveRoomWhenFinished = async () => {};
mongoStore.findUserCreatedAtByUserIds = async () => new Map();

/** PRNG tái lập được; LCG thường lệch vì bit thấp tương quan nên dùng mulberry32. */
const makeSeededRandom = (seed) => {
  let state = seed >>> 0;
  return (maxExclusive) => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return Math.floor(((t ^ (t >>> 14)) >>> 0) / 4294967296 * maxExclusive);
  };
};

/** Sửa cấu hình admin rồi trả lại nguyên trạng, tránh rò rỉ sang test khác. */
const withSpinConfig = async (patch, fn) => {
  const before = spinConfigService.get();
  try {
    spinConfigService.update(patch);
    return await fn();
  } finally {
    spinConfigService.update({
      eventProbabilities: before.eventProbabilities,
      defaultSpinMode: before.defaultSpinMode,
      defaultTheme: before.defaultTheme,
      selectionHistoryWindow: before.selectionHistoryWindow,
      selectionFullWindowPolicy: before.selectionFullWindowPolicy,
      selectionWeights: before.selectionWeights,
      selectionZeroGuarantee: before.selectionZeroGuarantee,
      selectionLossStreakRest: before.selectionLossStreakRest,
      selectionLossStreakCount: before.selectionLossStreakCount,
      randomFormatWeights: before.randomFormatWeights,
    });
  }
};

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

  it('đếm theo userId xuyên các phòng cùng cửa sổ', () => {
    const rooms = [
      makeRoomDoc([{ id: 'old-a', userId: 'user-a', displayName: 'Renamed' }]),
      makeRoomDoc([{ id: 'old-b', userId: 'user-a', displayName: 'A' }]),
    ];
    const candidates = [
      makeCandidate({ id: 'now-a', userId: 'user-a', displayName: 'A', isManual: false }),
    ];

    const profiles = buildPlayerSelectionProfiles(candidates, rooms, config());
    const byId = new Map(profiles.map((profile) => [profile.playerId, profile]));

    assert.equal(byId.get('now-a').recentCount, 2);
    assert.equal(byId.get('now-a').weight, 0.4225);
  });

  it('giữ đúng danh tính hoa/thường cho DK/dk', () => {
    const rooms = [
      makeRoomDoc([{ id: 'old-dk', displayName: 'DK' }]),
      makeRoomDoc([{ id: 'old-DK', displayName: 'DK' }]),
      makeRoomDoc([{ id: 'old-dk2', displayName: 'dk' }]),
    ];
    const candidates = [
      makeCandidate({ id: 'now-dk', displayName: 'DK' }),
      makeCandidate({ id: 'now-dk-lower', displayName: 'dk' }),
    ];

    const profiles = buildPlayerSelectionProfiles(
      candidates,
      rooms,
      config({ playerSelectionWindowSize: 3 })
    );
    const byId = new Map(profiles.map((profile) => [profile.playerId, profile]));

    assert.equal(byId.get('now-dk').recentCount, 2);
    assert.equal(byId.get('now-dk-lower').recentCount, 1);
  });

  it('ngoài cửa sổ N không được tính vào recentCount', () => {
    const rooms = [
      makeRoomDoc([{ id: 'old-1', userId: 'user-a', displayName: 'A' }]),
      makeRoomDoc([{ id: 'old-2', userId: 'user-a', displayName: 'A' }]),
      makeRoomDoc([{ id: 'old-3', userId: 'user-a', displayName: 'A' }]),
    ];
    const candidates = [makeCandidate({ id: 'now-a', userId: 'user-a', displayName: 'A' })];

    const profiles = buildPlayerSelectionProfiles(candidates, rooms, config());

    assert.equal(profiles[0].recentCount, 2);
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

  it('uniform vẫn đọc lịch sử để xét nghỉ nhưng bỏ trọng số', async () => {
    let calls = 0;
    let requestedLimit;
    mongoStore.findRecentParticipationRooms = async (limit) => {
      calls += 1;
      requestedLimit = limit;
      return [];
    };
    const { service, room } = await createServiceRoom();
    room.config.playerSelectionMode = 'UNIFORM';

    const result = await selectTopPlayersWithHistory(room, room.allPlayers);

    assert.equal(result.topPlayers.length, 2);
    assert.equal(calls, 1);
    assert.equal(requestedLimit, room.config.playerSelectionWindowSize);
    assert.ok(requestedLimit < PLAYER_SELECTION_BALANCE_WINDOW);
    assert.ok(result.profiles.every((profile) => profile.weight === 1));
    assert.equal(service.getRoom(room.code), room);
  });

  it('UNIFORM vẫn loại người đủ N/N khỏi pool quay', async () => {
    const { service, room } = await createServiceRoom({ maxPlayers: 3, draftPattern: [1, 1, 1] });
    const candidates = service.getRoom(room.code).allPlayers;
    room.config.playerSelectionMode = 'UNIFORM';
    room.config.playerSelectionWindowSize = 2;
    room.config.playerSelectionFullWindowPolicy = 'REST';
    candidates[0].userId = 'u-resting';
    candidates[0].isSurePick = true;
    candidates.forEach((player, index) => {
      if (player.userId !== 'u-resting') player.userId = `u-free-${index}`;
    });

    mongoStore.findRecentParticipationRooms = async () => [
      makeRoomDoc([{ id: 'h1', userId: 'u-resting', displayName: candidates[0].displayName }]),
      makeRoomDoc([{ id: 'h2', userId: 'u-resting', displayName: candidates[0].displayName }]),
    ];

    const result = await selectTopPlayersWithHistory(room, candidates);

    assert.equal(result.profiles.find((profile) => profile.playerId === candidates[0].id).restReason, 'FULL_WINDOW');
    assert.ok(!result.topPlayers.some((player) => player.id === candidates[0].id));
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

describe('dãy trọng số admin chỉnh được', () => {
  it('mặc định N=5 sinh đúng dãy 65/42.25/27.46/17.85/15', () => {
    assert.deepEqual(buildDefaultSelectionWeights(5), [65, 42.25, 27.46, 17.85, 15]);
  });

  it('không truyền dãy thì weight y hệt công thức cũ', () => {
    const legacy = (k) =>
      Math.max(PLAYER_SELECTION_MIN_WEIGHT, Math.round(PLAYER_SELECTION_DECAY ** k * 10000) / 10000);
    const defaults = buildDefaultSelectionWeights(5);
    for (let k = 0; k <= 8; k += 1) {
      assert.equal(resolvePlayerSelectionWeight(k), legacy(k), `k=${k} không dãy`);
      assert.equal(resolvePlayerSelectionWeight(k, defaults), legacy(k), `k=${k} dãy mặc định`);
    }
  });

  it('dãy tùy chỉnh áp đúng theo k và kẹp ở ô cuối', () => {
    const weights = [90, 10, 10, 10, 10];
    assert.equal(resolvePlayerSelectionWeight(0, weights), 1);
    assert.equal(resolvePlayerSelectionWeight(1, weights), 0.9);
    assert.equal(resolvePlayerSelectionWeight(2, weights), 0.1);
    assert.equal(resolvePlayerSelectionWeight(7, weights), 0.1);
  });

  it('từ chối ô ngoài 1..100, ô không phải số và mảng rỗng', () => {
    assert.throws(() => spinConfigService.update({ selectionWeights: [] }), /mảng số/);
    assert.throws(() => spinConfigService.update({ selectionWeights: '65' }), /mảng số/);
    assert.throws(() => spinConfigService.update({ selectionWeights: [0, 50] }), /Trọng số k=1 không hợp lệ/);
    assert.throws(() => spinConfigService.update({ selectionWeights: [50, 101] }), /Trọng số k=2 không hợp lệ/);
    assert.throws(() => spinConfigService.update({ selectionWeights: [50, -5] }), /Trọng số k=2 không hợp lệ/);
    assert.throws(() => spinConfigService.update({ selectionWeights: [50, '20'] }), /Trọng số k=2 không hợp lệ/);
    assert.throws(() => spinConfigService.update({ selectionWeights: [50, NaN] }), /Trọng số k=2 không hợp lệ/);
    assert.throws(
      () => spinConfigService.update({ selectionZeroGuarantee: 'yes' }),
      /chắc chắn vào khi 0\/N không hợp lệ/
    );
  });

  it('độ dài lệch N thì co giãn: tăng lấy ô cuối, giảm cắt bớt', () => {
    assert.deepEqual(
      resizeSelectionWeights([90, 80, 70, 60, 50], 8),
      [90, 80, 70, 60, 50, 50, 50, 50]
    );
    assert.deepEqual(resizeSelectionWeights([90, 80, 70, 60, 50], 3), [90, 80, 70]);
    assert.deepEqual(resizeSelectionWeights(undefined, 2), [65, 42.25]);
    assert.deepEqual(resizeSelectionWeights([], 3), buildDefaultSelectionWeights(3));
  });

  it('đổi N trong cùng một lần lưu thì dãy co giãn theo N mới', async () => {
    await withSpinConfig(
      { selectionHistoryWindow: 5, selectionWeights: [90, 80, 70, 60, 50] },
      async () => {
        const grown = spinConfigService.update({ selectionHistoryWindow: 8 });
        assert.deepEqual(grown.selectionWeights, [90, 80, 70, 60, 50, 50, 50, 50]);
        const shrunk = spinConfigService.update({ selectionHistoryWindow: 3 });
        assert.deepEqual(shrunk.selectionWeights, [90, 80, 70]);
      }
    );
  });

  it('phòng mới snapshot dãy và toggle của admin', async () => {
    await withSpinConfig(
      {
        selectionHistoryWindow: 5,
        selectionWeights: [90, 20, 20, 20, 20],
        selectionZeroGuarantee: true,
      },
      async () => {
        const config = buildInitialConfig();
        assert.deepEqual(config.playerSelectionWeights, [90, 20, 20, 20, 20]);
        assert.equal(config.playerSelectionZeroGuarantee, true);
      }
    );
  });

  it('hydrate doc cũ chưa có dãy thì tự sinh theo N đã lưu', async () => {
    const before = spinConfigService.get();
    const originalFindOne = SpinConfigModel.findOne;
    const descriptor = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState');
    Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });
    SpinConfigModel.findOne = () => ({ lean: async () => ({ selectionHistoryWindow: 3 }) });
    try {
      await spinConfigService.hydrate();
      const config = spinConfigService.get();
      assert.equal(config.selectionHistoryWindow, 3);
      assert.deepEqual(config.selectionWeights, [65, 42.25, 27.46]);
      assert.equal(config.selectionZeroGuarantee, false);
    } finally {
      SpinConfigModel.findOne = originalFindOne;
      if (descriptor) Object.defineProperty(mongoose.connection, 'readyState', descriptor);
      else delete mongoose.connection.readyState;
      spinConfigService.update({ ...before });
    }
  });

  it('cloneConfig copy sâu dãy trọng số', () => {
    const base = buildInitialConfig();
    const copy = cloneConfig(base);
    assert.notEqual(copy.playerSelectionWeights, base.playerSelectionWeights);
    copy.playerSelectionWeights[0] = 1;
    assert.equal(base.playerSelectionWeights[0], 65);
  });

  it('host không patch được dãy trọng số hay toggle guarantee', () => {
    assert.throws(
      () => validateDto(UpdateRoomConfigSchema, { playerSelectionWeights: [90, 10] }),
      ValidationError
    );
    assert.throws(
      () => validateDto(UpdateRoomConfigSchema, { playerSelectionZeroGuarantee: true }),
      ValidationError
    );
  });
});

describe('guarantee chắc chắn vào khi 0/N', () => {
  const selectionConfig = (overrides = {}) => ({
    playerSelectionMode: 'RECENT_WINDOW',
    playerSelectionWindowSize: 2,
    playerSelectionFullWindowPolicy: 'ALLOW',
    playerSelectionWeights: buildDefaultSelectionWeights(2),
    playerSelectionZeroGuarantee: true,
    ...overrides,
  });

  const createRoom = async (overrides = {}) => {
    const service = new RoomService();
    const { room, hostPlayer } = service.createRoom(
      { displayName: 'Host', score: 10 },
      { numCaptains: 2, maxPlayers: 2, draftPattern: [1, 1], ...overrides }
    );
    for (let index = 0; index < 3; index += 1) {
      await service.joinRoom(room.code, `Player ${index + 1}`, `socket-${index + 1}`, 10);
    }
    return { service, room, hostPlayer };
  };

  it('người 0/N luôn vào Top qua 200 lần chạy', async () => {
    const { service, room } = await createRoom();
    const candidates = service.getRoom(room.code).allPlayers;
    Object.assign(room.config, selectionConfig());
    candidates.forEach((player, index) => {
      player.userId = `u-${index}`;
    });
    const busy = candidates.slice(1);
    const history = Array.from({ length: 2 }, (_, round) =>
      makeRoomDoc(busy.map((player, index) => ({
        id: `history-${round}-${index}`,
        userId: player.userId,
        displayName: `Busy ${index}`,
      })))
    );
    mongoStore.findRecentParticipationRooms = async () => history;

    const freshId = candidates[0].id;
    for (let run = 0; run < 200; run += 1) {
      const result = await selectTopPlayersWithHistory(room, candidates);
      assert.equal(result.topPlayers.length, 2);
      assert.ok(
        result.topPlayers.some((player) => player.id === freshId),
        `lần chạy ${run} thiếu người 0/N`
      );
    }

    const profiles = buildPlayerSelectionProfiles(candidates, history, room.config);
    assert.equal(profiles.find((profile) => profile.playerId === freshId).guaranteed, true);
    assert.ok(
      profiles.filter((profile) => profile.playerId !== freshId).every((profile) => !profile.guaranteed)
    );
  });

  it('danh tính mơ hồ không được guarantee', () => {
    const candidates = [
      makeCandidate({ id: 'same-1', displayName: 'Same' }),
      makeCandidate({ id: 'same-2', displayName: 'Same' }),
    ];
    const profiles = buildPlayerSelectionProfiles(
      candidates,
      [makeRoomDoc([{ id: 'old', displayName: 'Same' }])],
      selectionConfig()
    );

    assert.ok(profiles.every((profile) => profile.recentCount === 0));
    assert.ok(profiles.every((profile) => profile.ambiguousIdentity));
    assert.ok(profiles.every((profile) => profile.guaranteed === false));
  });

  it('UNIFORM bỏ qua guarantee nhưng vẫn dựng hồ sơ', async () => {
    let calls = 0;
    mongoStore.findRecentParticipationRooms = async () => {
      calls += 1;
      return [];
    };
    const { service, room } = await createRoom();
    Object.assign(room.config, selectionConfig({ playerSelectionMode: 'UNIFORM' }));

    const result = await selectTopPlayersWithHistory(room, service.getRoom(room.code).allPlayers);

    assert.equal(calls, 1);
    assert.equal(result.profiles.length, 4);
    assert.ok(result.profiles.every((profile) => profile.guaranteed === false));
    assert.equal(result.topPlayers.length, 2);
  });

  it('ALLOW + candidate vừa đủ slot vẫn đọc lịch sử khi guarantee bật', async () => {
    let calls = 0;
    mongoStore.findRecentParticipationRooms = async () => {
      calls += 1;
      return [];
    };
    const { service, room } = await createRoom({ maxPlayers: 4, draftPattern: [1, 1, 1, 1] });
    const candidates = service.getRoom(room.code).allPlayers;
    Object.assign(room.config, selectionConfig());
    assert.equal(candidates.length, 4);

    const withGuarantee = await selectTopPlayersWithHistory(room, candidates);
    assert.equal(calls, 1);
    assert.equal(withGuarantee.profiles.length, 4);

    // Tắt cả guarantee lẫn hai luật nghỉ thì mới bỏ hẳn việc đọc lịch sử.
    Object.assign(room.config, {
      playerSelectionZeroGuarantee: false,
      playerSelectionLossStreakRest: false,
    });
    const withoutGuarantee = await selectTopPlayersWithHistory(room, candidates);
    assert.equal(calls, 1);
    assert.deepEqual(withoutGuarantee.profiles, []);
  });

  it('nhóm ưu tiên vượt slot thì xáo đều, không thiên vị sure-pick', () => {
    const players = [
      ...['g1', 'g2', 'g3'].map((id) => makeCandidate({ id })),
      ...['s1', 's2'].map((id) => makeCandidate({ id, isSurePick: true })),
      ...['o1', 'o2', 'o3'].map((id) => makeCandidate({ id })),
    ];
    const weights = new Map(players.map((player) => [player.id, 1]));
    const guaranteedIds = new Set(['g1', 'g2', 'g3']);
    const counts = new Map(players.map((player) => [player.id, 0]));

    for (let run = 0; run < 400; run += 1) {
      const selected = selectTopPlayers(players, 2, {
        weights,
        guaranteedIds,
        nextInt: makeSeededRandom(run + 1),
      });
      assert.equal(selected.length, 2);
      assert.ok(selected.every((player) => guaranteedIds.has(player.id) || player.isSurePick === true));
      selected.forEach((player) => counts.set(player.id, counts.get(player.id) + 1));
    }

    for (const id of ['g1', 'g2', 'g3', 's1', 's2']) {
      assert.ok(counts.get(id) > 0, `${id} không bao giờ được chọn`);
      assert.ok(counts.get(id) < 300, `${id} bị thiên vị: ${counts.get(id)}/400`);
    }
    assert.ok(['o1', 'o2', 'o3'].every((id) => counts.get(id) === 0));
  });

  it('REST vẫn thắng guarantee: người đủ N/N không được ưu tiên', () => {
    const candidates = [makeCandidate({ id: 'busy', displayName: 'Busy', isSurePick: true })];
    const rooms = [
      makeRoomDoc([{ id: 'x', displayName: 'Busy' }]),
      makeRoomDoc([{ id: 'y', displayName: 'Busy' }]),
    ];
    const profiles = buildPlayerSelectionProfiles(
      candidates,
      rooms,
      selectionConfig({ playerSelectionFullWindowPolicy: 'REST' })
    );

    assert.equal(profiles[0].restRequired, true);
    assert.equal(profiles[0].eligible, false);
    assert.equal(profiles[0].guaranteed, false);
  });
});

describe('bonus bù người chơi ít theo lịch sử sau ngày tạo tài khoản', () => {
  const balanceConfig = (overrides = {}) => ({
    playerSelectionMode: 'RECENT_WINDOW',
    playerSelectionWindowSize: 5,
    playerSelectionWeights: buildDefaultSelectionWeights(5),
    playerSelectionFullWindowPolicy: 'ALLOW',
    playerSelectionZeroGuarantee: false,
    playerSelectionLossStreakRest: false,
    ...overrides,
  });
  const approx = (actual, expected, epsilon = 1e-9) => {
    assert.ok(Math.abs(actual - expected) <= epsilon, `${actual} != ${expected}`);
  };
  const makeHistoryRoom = (time, participants) => ({
    players: participants,
    spinResultPlayerIds: participants.map((player) => player.id),
    matchSummary: { finishedAt: time },
  });
  const named = (id, userId, displayName) => makeCandidate({
    id, userId, displayName, isManual: false,
  });

  it('hệ số bù kẹp [1,2], cộng 20% mỗi lượt thiếu và không phạt người vượt kỳ vọng', () => {
    approx(resolvePlayerSelectionBalanceMultiplier(0, 0), 1);
    approx(resolvePlayerSelectionBalanceMultiplier(10.6667, 6), 1.93334, 1e-5);
    approx(resolvePlayerSelectionBalanceMultiplier(10, 0), 2);
    approx(resolvePlayerSelectionBalanceMultiplier(2, 5), 1);
  });

  it('đủ W trận sau ngày tạo thì tái tạo công thức trung bình và chặn bonus ×2', () => {
    const candidates = [
      named('a', 'u-a', 'Alpha'),
      named('b', 'u-b', 'Beta'),
      named('c', 'u-c', 'Gamma'),
    ];
    const [a, b, c] = candidates;
    const rooms = Array.from({ length: PLAYER_SELECTION_BALANCE_WINDOW }, (_, index) => {
      const top = [a];
      if (index < 10) top.push(b);
      if (index >= 14) top.push(c);
      return makeHistoryRoom(10_000 - index, top);
    });
    const profiles = buildPlayerSelectionProfiles(
      candidates,
      rooms,
      balanceConfig(),
      new Map([['u-a', 1], ['u-b', 1], ['u-c', 1]])
    );
    const byId = new Map(profiles.map((profile) => [profile.playerId, profile]));

    assert.equal(byId.get('a').baseWeight, 0.15);
    assert.equal(byId.get('b').baseWeight, 0.15);
    assert.equal(byId.get('c').baseWeight, 1);
    assert.equal(byId.get('a').balanceObservedRooms, 20);
    assert.equal(byId.get('a').balanceCount, 20);
    assert.equal(byId.get('b').balanceCount, 10);
    assert.equal(byId.get('c').balanceCount, 6);
    approx(byId.get('a').balanceMeanRate, 0.6);
    approx(byId.get('a').balanceExpectedCount, 12);
    approx(byId.get('a').balanceMultiplier, 1);
    approx(byId.get('a').weight, 0.15);
    approx(byId.get('b').balanceMultiplier, 1.4);
    approx(byId.get('b').weight, 0.15 * 1.4);
    approx(byId.get('c').balanceMultiplier, 2);
    approx(byId.get('c').weight, 2);
    assert.ok(profiles.every((profile) => profile.weight <= profile.baseWeight * 2));
    assert.ok(profiles.every((profile) => profile.weight >= profile.baseWeight));
  });

  it('tài khoản mới chỉ so trên số trận sau ngày tạo; h=0 giữ ×1 và mốc bằng createdAt bị loại', () => {
    const candidates = [
      named('a', 'u-a', 'Alpha'),
      named('b', 'u-b', 'Beta'),
      named('c', 'u-c', 'Gamma'),
    ];
    const [a] = candidates;
    const rooms = Array.from({ length: PLAYER_SELECTION_BALANCE_WINDOW }, (_, index) =>
      makeHistoryRoom(1000 - index, [a])
    );
    const profiles = buildPlayerSelectionProfiles(
      candidates,
      rooms,
      balanceConfig(),
      new Map([['u-a', 0], ['u-b', 998], ['u-c', 1001]])
    );
    const byId = new Map(profiles.map((profile) => [profile.playerId, profile]));

    assert.equal(byId.get('a').balanceObservedRooms, 20);
    assert.equal(byId.get('b').balanceObservedRooms, 2);
    assert.equal(byId.get('b').balanceCount, 0);
    approx(byId.get('b').balanceMeanRate, 20 / 22);
    approx(byId.get('b').balanceExpectedCount, 40 / 22);
    approx(byId.get('b').balanceMultiplier, 1 + 0.2 * (40 / 22));
    assert.ok(byId.get('b').balanceMultiplier < 2);
    assert.equal(byId.get('c').balanceObservedRooms, 0);
    assert.equal(byId.get('c').balanceCount, 0);
    assert.equal(byId.get('c').balanceExpectedCount, 0);
    assert.equal(byId.get('c').balanceMultiplier, 1);
    assert.equal(byId.get('c').weight, byId.get('c').baseWeight);
  });

  it('thiếu ngày tạo hoặc danh tính mơ hồ thì giữ hệ số gốc và không ảnh hưởng tỷ lệ nhóm', () => {
    const candidate = named('a', 'u-a', 'Alpha');
    const rooms = Array.from({ length: 20 }, (_, index) => makeHistoryRoom(1000 - index, [candidate]));
    const profiles = buildPlayerSelectionProfiles(
      [candidate],
      rooms,
      balanceConfig(),
      new Map([['u-other', 1]])
    );

    assert.equal(profiles[0].balanceObservedRooms, null);
    assert.equal(profiles[0].balanceCount, null);
    assert.equal(profiles[0].balanceMeanRate, null);
    assert.equal(profiles[0].balanceExpectedCount, null);
    assert.equal(profiles[0].balanceMultiplier, 1);
    assert.equal(profiles[0].weight, profiles[0].baseWeight);

    const older = named('older', 'u-old', 'Older');
    const oldRooms = Array.from({ length: 20 }, (_, index) => makeHistoryRoom(1000 - index, [candidate, older]));
    const mixed = buildPlayerSelectionProfiles(
      [candidate, older],
      oldRooms,
      balanceConfig(),
      new Map([['u-old', 0]])
    );
    assert.equal(mixed[0].balanceCount, null);
    approx(mixed[1].balanceMeanRate, 1);
    assert.equal(mixed[1].balanceCount, 20);
    assert.equal(mixed[1].balanceMultiplier, 1);
  });

  it('fallback createdAt của phòng khi thiếu finishedAt và không tính trận trước ngày tạo', () => {
    const candidate = named('a', 'u-a', 'Alpha');
    const rooms = [
      { players: [candidate], spinResultPlayerIds: ['a'], createdAt: '2026-01-03T00:00:00.000Z' },
      { players: [candidate], spinResultPlayerIds: ['a'], createdAt: '2026-01-01T00:00:00.000Z' },
    ];
    const profiles = buildPlayerSelectionProfiles(
      [candidate],
      rooms,
      balanceConfig(),
      new Map([['u-a', Date.parse('2026-01-01T00:00:00.000Z')]])
    );
    assert.equal(profiles[0].balanceObservedRooms, 1);
    assert.equal(profiles[0].balanceCount, 1);
  });

  it('select và preview đọc createdAt theo lô, cùng bonus, và đọc đủ cửa sổ 20', async () => {
    const originalRecent = mongoStore.findRecentParticipationRooms;
    const originalCreated = mongoStore.findUserCreatedAtByUserIds;
    try {
      const service = new RoomService();
      const { room } = service.createRoom(
        { displayName: 'Host', score: 10 },
        { numCaptains: 2, maxPlayers: 2, draftPattern: [1, 1] }
      );
      for (let index = 0; index < 3; index += 1) {
        await service.joinRoom(room.code, `Player ${index + 1}`, `socket-${index + 1}`, 10);
      }
      const candidates = service.getRoom(room.code).allPlayers;
      candidates.forEach((player, index) => { player.userId = `u-${index}`; });
      Object.assign(room.config, balanceConfig());
      let recentLimit;
      let createdAtCalls = 0;
      let createdAtIds;
      const top = candidates[0];
      mongoStore.findRecentParticipationRooms = async (limit) => {
        recentLimit = limit;
        return Array.from({ length: 20 }, (_, index) =>
          makeHistoryRoom(1000 - index, [top])
        );
      };
      mongoStore.findUserCreatedAtByUserIds = async (ids) => {
        createdAtCalls += 1;
        createdAtIds = [...ids].sort();
        return new Map(ids.map((id) => [id, 0]));
      };

      const selection = await selectTopPlayersWithHistory(room, candidates);
      const preview = await getPlayerSelectionPreview(service.getRoom(room.code));

      assert.equal(recentLimit, PLAYER_SELECTION_BALANCE_WINDOW);
      assert.equal(createdAtCalls, 2);
      assert.deepEqual(createdAtIds, candidates.map((player) => player.userId).sort());
      assert.deepEqual(preview.profiles, selection.profiles);
      assert.equal(preview.balanceWindowSize, PLAYER_SELECTION_BALANCE_WINDOW);
      const topProfile = selection.profiles.find((profile) => profile.playerId === top.id);
      assert.equal(topProfile.balanceObservedRooms, 20);
      assert.equal(topProfile.balanceCount, 20);
      assert.equal(topProfile.balanceMultiplier, 1);
      const others = selection.profiles.filter((profile) => profile.playerId !== top.id);
      assert.ok(others.every((profile) => profile.balanceCount === 0));
      assert.ok(others.every((profile) => profile.balanceMultiplier === 2));
    } finally {
      mongoStore.findRecentParticipationRooms = originalRecent;
      mongoStore.findUserCreatedAtByUserIds = originalCreated;
    }
  });

  it('lỗi đọc ngày tạo làm preview unavailable và startSpin giữ WAITING', async () => {
    const originalRecent = mongoStore.findRecentParticipationRooms;
    const originalCreated = mongoStore.findUserCreatedAtByUserIds;
    try {
      const service = new RoomService();
      const { room, hostPlayer } = service.createRoom(
        { displayName: 'Host', score: 10 },
        { numCaptains: 2, maxPlayers: 2, draftPattern: [1, 1] }
      );
      for (let index = 0; index < 3; index += 1) {
        await service.joinRoom(room.code, `Player ${index + 1}`, `socket-${index + 1}`, 10);
      }
      for (const player of room.allPlayers) {
        if (!player.userId) player.userId = `u-err-${player.id}`;
      }
      Object.assign(room.config, balanceConfig());
      mongoStore.findRecentParticipationRooms = async () => [];
      mongoStore.findUserCreatedAtByUserIds = async () => {
        throw new Error('created time db down');
      };

      const preview = await getPlayerSelectionPreview(service.getRoom(room.code));
      assert.equal(preview.unavailable, true);
      await assert.rejects(
        () => service.startSpin(room.code, hostPlayer.id),
        /created time db down/
      );
      assert.equal(service.getRoom(room.code).status, 'WAITING');
    } finally {
      mongoStore.findRecentParticipationRooms = originalRecent;
      mongoStore.findUserCreatedAtByUserIds = originalCreated;
    }
  });
});
