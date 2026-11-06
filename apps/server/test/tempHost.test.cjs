const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { RoomService } = require('../dist/services/roomService');
const { mongoStore } = require('../dist/store/mongoStore');
const hostAccess = require('../dist/services/room/access');

// Test không cần MongoDB: chặn duy nhất một chỗ lưu phòng chạm DB.
mongoStore.saveRoomWhenFinished = async () => {};

function createRoom() {
  const service = new RoomService();
  const { room, hostPlayer } = service.createRoom(
    { displayName: 'Host', score: 10 },
    { numCaptains: 2, maxPlayers: 4, draftPattern: [1, 1, 1, 1], turnTimeout: 0 }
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

describe('host tạm thời', () => {
  it('người chơi thường thao tác được như host mà không đổi host thật', async () => {
    const { service, code, hostId } = createRoom();
    const [player] = await joinPlayers(service, code, 1);

    const updated = service.claimTempHost(code, player.id);

    assert.equal(updated.tempHostPlayerId, player.id);
    assert.ok(Number(updated.tempHostGrantedAt) > 0);
    assert.equal(updated.hostId, hostId, 'hostId gốc phải giữ nguyên');
    assert.ok(hostAccess.canActAsHost(updated, player.id));

    // Qua được guard của một hành động dành riêng cho host.
    assert.doesNotThrow(() => service.updateConfig(code, player.id, {}));
  });

  it('host thật không cần nhận quyền tạm thời', async () => {
    const { service, code, hostId } = createRoom();

    assert.throws(() => service.claimTempHost(code, hostId), /đang là Host/);
  });

  it('chỉ một người giữ quyền tại một thời điểm', async () => {
    const { service, code } = createRoom();
    const [first, second] = await joinPlayers(service, code, 2);

    service.claimTempHost(code, first.id);

    assert.throws(() => service.claimTempHost(code, second.id), /Đang có host tạm thời: Player 1/);
    assert.equal(service.getRoom(code).tempHostPlayerId, first.id);
  });

  it('hết TTL thì mất quyền và người khác nhận được', async () => {
    const { service, code } = createRoom();
    const [first, second] = await joinPlayers(service, code, 2);

    service.claimTempHost(code, first.id);
    service.getRoom(code).tempHostGrantedAt = Date.now() - hostAccess.TEMP_HOST_TTL_MS - 1;
    const stale = service.getRoom(code);

    assert.equal(hostAccess.activeTempHostPlayerId(stale), null);
    assert.equal(hostAccess.canActAsHost(stale, first.id), false);

    const updated = service.claimTempHost(code, second.id);
    assert.equal(updated.tempHostPlayerId, second.id);
  });

  it('host thật thu hồi được, người lạ thì không', async () => {
    const { service, code, hostId } = createRoom();
    const [tempHost, stranger] = await joinPlayers(service, code, 2);

    service.claimTempHost(code, tempHost.id);

    assert.throws(() => service.releaseTempHost(code, stranger.id), /Chỉ Host thật hoặc host tạm thời/);
    assert.equal(service.getRoom(code).tempHostPlayerId, tempHost.id);

    const released = service.releaseTempHost(code, hostId);
    assert.equal(released.tempHostPlayerId, undefined);
    assert.equal(hostAccess.canActAsHost(released, tempHost.id), false);
  });

  it('temp host tự nhả quyền của mình', async () => {
    const { service, code } = createRoom();
    const [tempHost] = await joinPlayers(service, code, 1);

    service.claimTempHost(code, tempHost.id);
    const released = service.releaseTempHost(code, tempHost.id);

    assert.equal(released.tempHostPlayerId, undefined);
  });

  it('expireTempHost chỉ trả phòng khi đang có quyền', async () => {
    const { service, code } = createRoom();
    const [tempHost] = await joinPlayers(service, code, 1);

    assert.equal(service.expireTempHost(code), null, 'chưa có quyền thì không có gì để hết hạn');

    service.claimTempHost(code, tempHost.id);
    const expired = service.expireTempHost(code);

    assert.ok(expired);
    assert.equal(expired.tempHostPlayerId, undefined);
    assert.equal(expired.tempHostGrantedAt, undefined);
    assert.equal(service.expireTempHost(code), null);
  });

  it('admin thu hồi mà không cần là người chơi trong phòng', async () => {
    const { service, code } = createRoom();
    const [tempHost] = await joinPlayers(service, code, 1);

    service.claimTempHost(code, tempHost.id);
    const released = service.releaseTempHost(code);

    assert.equal(released.tempHostPlayerId, undefined);
  });

  it('quyền tạm thời không tự lan sang người khác trong danh sách', async () => {
    const { service, code } = createRoom();
    const [tempHost, other] = await joinPlayers(service, code, 2);

    const updated = service.claimTempHost(code, tempHost.id);

    assert.equal(hostAccess.canActAsHost(updated, other.id), false);
    assert.throws(() => service.updateConfig(code, other.id, {}), /Chỉ có Host/);
  });
});
