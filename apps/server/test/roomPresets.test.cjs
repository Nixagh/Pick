const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');

const { RoomService } = require('../dist/services/roomService');
const { mongoStore } = require('../dist/store/mongoStore');
const { RoomPresetModel } = require('../dist/models/RoomPreset.model');
const {
  DEFAULT_ROOM_PRESETS,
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
  RoomPresetModel.find = () => ({
    sort: () => ({ lean: async () => docs }),
  });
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

describe('preset phòng: danh sách mặc định', () => {
  it('DB trống thì trả 3 preset mặc định từ code', async () => {
    stubFindDocs([]);
    const list = await roomPresetService.list();
    assert.equal(list.length, 3);
    assert.ok(list.every((preset) => preset.id.startsWith('default:')));
    assert.deepEqual(
      list.map((preset) => preset.name),
      DEFAULT_ROOM_PRESETS.map((preset) => preset.name)
    );
  });

  it('DB có bản ghi thì chỉ trả bản ghi (id là ObjectId string)', async () => {
    stubFindDocs([
      {
        _id: '507f1f77bcf86cd799439011',
        name: 'Custom',
        order: 0,
        config: { maxPlayers: 4, numCaptains: 2 },
      },
    ]);
    const list = await roomPresetService.list();
    assert.equal(list.length, 1);
    assert.equal(list[0].id, '507f1f77bcf86cd799439011');
    assert.equal(list[0].name, 'Custom');
  });
});

describe('preset phòng: whitelist field', () => {
  it('sanitize bỏ field ngoài quyền host (event %, trọng số chọn Top)', () => {
    const config = sanitizePresetConfig({
      maxPlayers: 6,
      numCaptains: 3,
      eventProbabilities: { ufo: 1 },
      playerSelectionWeights: [90, 10],
      playerSelectionZeroGuarantee: true,
    });
    assert.equal(config.maxPlayers, 6);
    assert.equal(config.numCaptains, 3);
    assert.equal(config.eventProbabilities, undefined);
    assert.equal(config.playerSelectionWeights, undefined);
    assert.equal(config.playerSelectionZeroGuarantee, undefined);
  });

  it('DTO preset từ chối field lạ thay vì âm thầm bỏ', () => {
    assert.throws(
      () =>
        validateDto(RoomPresetInputSchema, {
          name: 'X',
          config: { eventProbabilities: { ufo: 1 } },
        }),
      /không hợp lệ/i
    );
    assert.throws(
      () =>
        validateDto(RoomPresetInputSchema, {
          name: 'X',
          config: { playerSelectionWeights: [90, 10] },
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
});

describe('preset phòng: áp vào phòng', () => {
  it('host áp preset mặc định: field thay đổi, snapshot admin giữ nguyên', async () => {
    const { service, room, code, hostId } = createRoom();
    const eventBefore = JSON.stringify(room.config.eventProbabilities);
    const weightsBefore = JSON.stringify(room.config.playerSelectionWeights);
    const windowBefore = room.config.playerSelectionWindowSize;

    const { name } = await service.applyPreset(code, hostId, 'default:2v2-nhanh');

    assert.equal(name, '2v2 nhanh');
    assert.equal(room.config.maxPlayers, 4);
    assert.equal(room.config.numCaptains, 2);
    assert.equal(room.config.turnTimeout, 20);
    assert.equal(JSON.stringify(room.config.eventProbabilities), eventBefore);
    assert.equal(JSON.stringify(room.config.playerSelectionWeights), weightsBefore);
    assert.equal(room.config.playerSelectionWindowSize, windowBefore);
  });

  it('preset lạ, non-host hoặc phòng đã chạy đều bị từ chối', async () => {
    const { service, room, code, hostId } = createRoom();

    await assert.rejects(
      () => service.applyPreset(code, hostId, 'default:khong-ton-tai'),
      /không tồn tại/
    );
    await assert.rejects(
      () => service.applyPreset(code, 'khong-phai-host', 'default:2v2-nhanh'),
      /Host/
    );

    room.status = 'DRAFTING';
    await assert.rejects(
      () => service.applyPreset(code, hostId, 'default:2v2-nhanh'),
      /đang chờ/
    );
  });

  it('preset nhiều đội cập nhật teamNames/teamColors trong config', async () => {
    const { service, room, code, hostId } = createRoom();
    await service.applyPreset(code, hostId, 'default:4-doi-8-nguoi');
    assert.equal(room.config.numCaptains, 4);
    assert.equal(room.config.maxPlayers, 8);
    assert.deepEqual(room.config.teamNames, ['Team 1', 'Team 2', 'Team 3', 'Team 4']);
    assert.equal(room.config.teamColors.length, 4);
  });
});
