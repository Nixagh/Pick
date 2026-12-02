const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');

const { RoomService } = require('../dist/services/roomService');
const { mongoStore } = require('../dist/store/mongoStore');
const { RoomPresetModel } = require('../dist/models/RoomPreset.model');
const {
  roomPresetService,
  sanitizePresetConfig,
} = require('../dist/services/roomPresetService');
const { RoomPresetInputSchema } = require('../dist/dtos/roomPreset');
const { validateDto } = require('../dist/dtos/validation');

mongoStore.saveRoomWhenFinished = async () => {};

const originals = {
  find: RoomPresetModel.find,
  countDocuments: RoomPresetModel.countDocuments,
  create: RoomPresetModel.create,
  findById: RoomPresetModel.findById,
  findByIdAndUpdate: RoomPresetModel.findByIdAndUpdate,
  deleteOne: RoomPresetModel.deleteOne,
  deleteMany: RoomPresetModel.deleteMany,
};

const stubFindDocs = (docs) => {
  RoomPresetModel.find = () => ({ sort: () => ({ lean: async () => docs }) });
};
const stubFindById = (doc) => {
  RoomPresetModel.findById = () => ({ lean: async () => doc });
};

afterEach(() => {
  RoomPresetModel.find = originals.find;
  RoomPresetModel.countDocuments = originals.countDocuments;
  RoomPresetModel.create = originals.create;
  RoomPresetModel.findById = originals.findById;
  RoomPresetModel.findByIdAndUpdate = originals.findByIdAndUpdate;
  RoomPresetModel.deleteOne = originals.deleteOne;
  RoomPresetModel.deleteMany = originals.deleteMany;
});

function createRoom() {
  const service = new RoomService();
  const { room, hostPlayer } = service.createRoom(
    { displayName: 'Host', score: 10 },
    { numCaptains: 2, maxPlayers: 8, draftPattern: [1, 1, 1, 1], turnTimeout: 0 }
  );
  return { service, room, code: room.code, hostId: hostPlayer.id };
}

const FULL_CONFIG = {
  maxPlayers: 6,
  numCaptains: 3,
  captainSelectionMethod: 'HOST_SELECT',
  captainTierPickMode: 'TIER_1',
  teamAssignmentMode: 'AUTO_TIER',
  draftPattern: [1, 2, 1],
  turnTimeout: 15,
  firstPickCaptainIndex: 1,
  team1Name: 'Alpha',
  team2Name: 'Beta',
  teamNames: ['Alpha', 'Beta', 'Gamma'],
  teamColors: ['blue', 'red', 'emerald'],
  spinMode: 'NEW_V2',
  spinTheme: 'NIGHT',
  eventProbabilities: { ufo: 0.4, lightning: 0.1, sunbeam: 0.1, police: 0.1, tornado: 0.1, skibidi: 0.1, hunter: 0.1 },
  playerSelectionMode: 'UNIFORM',
  playerSelectionWindowSize: 3,
  playerSelectionFullWindowPolicy: 'REST',
  playerSelectionWeights: [80, 40, 20],
  playerSelectionZeroGuarantee: true,
  minigameEnabled: true,
  minigameMode: 'EACH_PICK',
  clanPickMode: 'CAPTAIN_PICK',
  clanPickAllowDuplicates: true,
};

describe('preset phòng: không còn preset mặc định', () => {
  it('DB trống thì danh sách rỗng', async () => {
    stubFindDocs([]);
    assert.deepEqual(await roomPresetService.list(), []);
  });

  it('DB có bản ghi thì map đúng, kèm toàn bộ config', async () => {
    stubFindDocs([
      { _id: '507f1f77bcf86cd799439011', name: 'Full', order: 0, config: FULL_CONFIG },
    ]);
    const list = await roomPresetService.list();
    assert.equal(list.length, 1);
    assert.equal(list[0].id, '507f1f77bcf86cd799439011');
    assert.equal(list[0].config.spinMode, 'NEW_V2');
    assert.deepEqual(list[0].config.playerSelectionWeights, [80, 40, 20]);
    assert.equal(list[0].config.eventProbabilities.ufo, 0.4);
  });

  it('id preset mặc định cũ không còn tồn tại', async () => {
    assert.equal(await roomPresetService.getById('default:2v2-nhanh'), null);
  });
});

describe('preset phòng: toàn bộ cấu hình', () => {
  it('sanitize giữ cấu hình admin và bỏ field lạ', () => {
    const config = sanitizePresetConfig({ ...FULL_CONFIG, hacked: true });
    assert.equal(config.eventProbabilities.ufo, 0.4);
    assert.deepEqual(config.playerSelectionWeights, [80, 40, 20]);
    assert.equal(config.hacked, undefined);
  });

  it('DTO chấp nhận cấu hình admin nhưng chặn giá trị sai', () => {
    const ok = validateDto(RoomPresetInputSchema, { name: 'X', config: FULL_CONFIG });
    assert.equal(ok.config.playerSelectionZeroGuarantee, true);

    assert.throws(
      () =>
        validateDto(RoomPresetInputSchema, {
          name: 'X',
          config: { eventProbabilities: { ufo: 1.5 } },
        }),
      /không hợp lệ/i
    );
    assert.throws(
      () =>
        validateDto(RoomPresetInputSchema, {
          name: 'X',
          config: { playerSelectionWindowSize: 3, playerSelectionWeights: [80, 40] },
        }),
      /không hợp lệ/i
    );
  });

  it('preset có numCaptains > maxPlayers bị từ chối khi lưu', async () => {
    RoomPresetModel.countDocuments = async () => 0;
    await assert.rejects(
      () =>
        roomPresetService.create({
          name: 'Sai',
          config: { maxPlayers: 2, numCaptains: 4 },
        }),
      /lớn hơn/
    );
  });

  it('snapshot từ phòng giữ toàn bộ config và không dính tham chiếu', () => {
    const { room } = createRoom();
    const snapshot = roomPresetService.snapshotFromRoom(room);
    assert.equal(snapshot.code, room.code);
    assert.deepEqual(snapshot.config.playerSelectionWeights, room.config.playerSelectionWeights);
    assert.deepEqual(snapshot.config.eventProbabilities, room.config.eventProbabilities);

    snapshot.config.playerSelectionWeights.push(1);
    assert.notEqual(room.config.playerSelectionWeights.length, snapshot.config.playerSelectionWeights.length);
  });
});

describe('preset phòng: áp vào phòng', () => {
  it('áp preset full: cả cấu hình host lẫn admin (event %, trọng số, policy) được ghi đè', async () => {
    const { service, room, code, hostId } = createRoom();
    stubFindById({ _id: '507f1f77bcf86cd799439012', name: 'Full', order: 0, config: FULL_CONFIG });

    const { name } = await service.applyPreset(code, hostId, '507f1f77bcf86cd799439012');

    assert.equal(name, 'Full');
    assert.equal(room.config.maxPlayers, 6);
    assert.equal(room.config.captainSelectionMethod, 'HOST_SELECT');
    assert.equal(room.config.spinMode, 'NEW_V2');
    assert.equal(room.config.eventProbabilities.ufo, 0.4);
    assert.equal(room.config.playerSelectionWindowSize, 3);
    assert.equal(room.config.playerSelectionFullWindowPolicy, 'REST');
    assert.deepEqual(room.config.playerSelectionWeights, [80, 40, 20]);
    assert.equal(room.config.playerSelectionZeroGuarantee, true);
    // Clone sâu: sửa mảng trong preset không ảnh hưởng phòng
    assert.notEqual(room.config.playerSelectionWeights, FULL_CONFIG.playerSelectionWeights);
  });

  it('preset lạ, non-host hoặc phòng đã chạy đều bị từ chối', async () => {
    const { service, room, code, hostId } = createRoom();

    await assert.rejects(() => service.applyPreset(code, hostId, 'khong-phai-id'), /không tồn tại/);
    await assert.rejects(
      () => service.applyPreset(code, 'khong-phai-host', '507f1f77bcf86cd799439012'),
      /Host/
    );

    room.status = 'DRAFTING';
    await assert.rejects(
      () => service.applyPreset(code, hostId, '507f1f77bcf86cd799439012'),
      /đang chờ/
    );
  });
});
