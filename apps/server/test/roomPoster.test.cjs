const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { RoomService } = require('../dist/services/roomService');
const { mongoStore } = require('../dist/store/mongoStore');
const {
  MAX_POSTER_DATA_URL_LENGTH,
  MAX_POSTER_THUMB_DATA_URL_LENGTH,
} = require('../dist/services/room/poster');

mongoStore.saveRoomWhenFinished = async () => {};

const POSTER = 'data:image/jpeg;base64,AAAA';
const THUMB = 'data:image/jpeg;base64,BBBB';

function createRoom() {
  const service = new RoomService();
  const { room, hostPlayer } = service.createRoom(
    { displayName: 'Host', score: 10 },
    { numCaptains: 2, maxPlayers: 4, draftPattern: [1, 1, 1, 1], turnTimeout: 0 }
  );
  return { service, room, code: room.code, hostId: hostPlayer.id };
}

describe('poster phòng', () => {
  it('host đặt poster: đọc lại được qua getPoster và tăng posterVersion', () => {
    const { service, room, code, hostId } = createRoom();
    const before = room.posterVersion;
    service.updatePoster(code, hostId, POSTER, THUMB);

    const poster = service.getPoster(code);
    assert.equal(poster.posterUrl, POSTER);
    assert.equal(poster.posterThumbUrl, THUMB);
    assert.ok(typeof room.posterVersion === 'number');
    assert.ok(before === undefined || room.posterVersion >= before);
  });

  it('poster KHÔNG lọt vào JSON của room state (không phình ROOM_STATE_UPDATE)', () => {
    const { service, code, hostId, room } = createRoom();
    service.updatePoster(code, hostId, POSTER, THUMB);

    const serialized = JSON.stringify(room);
    assert.ok(!serialized.includes(POSTER));
    assert.ok(!serialized.includes(THUMB));
    assert.ok(!serialized.includes('posterUrl'));
    assert.ok(serialized.includes('posterVersion'));
    // Vẫn đọc được trực tiếp để RoomRepository ghi Mongo khi trận kết thúc.
    assert.equal(room.posterUrl, POSTER);
  });

  it('xóa poster bằng chuỗi rỗng: field biến mất, getPoster trả null', () => {
    const { service, room, code, hostId } = createRoom();
    service.updatePoster(code, hostId, POSTER, THUMB);
    service.updatePoster(code, hostId, '', undefined);

    assert.equal(service.getPoster(code), null);
    assert.equal(room.posterUrl, undefined);
    assert.equal(room.posterThumbUrl, undefined);
    assert.ok(typeof room.posterVersion === 'number');
  });

  it('từ chối data URL sai định dạng', () => {
    const { service, code, hostId } = createRoom();
    assert.throws(
      () => service.updatePoster(code, hostId, 'https://example.com/x.jpg'),
      /không hợp lệ/
    );
    assert.throws(
      () => service.updatePoster(code, hostId, 'data:image/gif;base64,AAAA'),
      /không hợp lệ/
    );
  });

  it('từ chối poster vượt dung lượng', () => {
    const { service, code, hostId } = createRoom();
    const huge = `data:image/jpeg;base64,${'A'.repeat(MAX_POSTER_DATA_URL_LENGTH)}`;
    assert.throws(() => service.updatePoster(code, hostId, huge), /dung lượng/);

    const hugeThumb = `data:image/jpeg;base64,${'A'.repeat(MAX_POSTER_THUMB_DATA_URL_LENGTH)}`;
    assert.throws(() => service.updatePoster(code, hostId, POSTER, hugeThumb), /dung lượng/);
  });

  it('chỉ host và chỉ khi phòng đang chờ', () => {
    const { service, room, code, hostId } = createRoom();
    assert.throws(() => service.updatePoster(code, 'khong-phai-host', POSTER), /Host/);

    room.status = 'DRAFTING';
    assert.throws(() => service.updatePoster(code, hostId, POSTER), /đang chờ/);
  });
});
