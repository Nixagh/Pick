const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const { RoomService } = require('../dist/services/roomService');
const { refreshRoomTiers } = require('../dist/services/room/tiers');
const {
  setGlobalTierMapForTests,
} = require('../dist/services/leaderboard/globalTiers');

const player = (id, userId, score) => ({
  id,
  userId,
  displayName: id,
  score,
  isManual: false,
  status: 'IN_WAITING',
});

const baseRoom = (players) => ({
  status: 'WAITING',
  allPlayers: players,
  lobbyParticipantIds: [],
  spinResultPlayerIds: [],
});

describe('Room tier lấy từ toàn bộ người dùng', () => {
  beforeEach(() => setGlobalTierMapForTests({}));

  it('dùng tier toàn cục theo userId, không tính theo score trong phòng', () => {
    setGlobalTierMapForTests({
      'user-p1': 'TIER_2',
      'user-p2': 'TIER_1',
      'user-outside': 'TIER_2',
    });
    const room = baseRoom([
      player('p1', 'user-p1', 999),
      player('p2', 'user-p2', 1),
      player('p3', 'user-missing', 5),
    ]);

    refreshRoomTiers(room);

    assert.deepEqual(room.tierByPlayerId, {
      p1: 'TIER_2',
      p2: 'TIER_1',
    });
  });

  it('bỏ chọn người tham gia quay hoặc quay xong không làm đổi tier', () => {
    setGlobalTierMapForTests({
      'user-p1': 'TIER_1',
      'user-p2': 'TIER_2',
      'user-p3': 'TIER_1',
      'user-p4': 'TIER_2',
    });
    const room = baseRoom([
      player('p1', 'user-p1', 5),
      player('p2', 'user-p2', 10),
      player('p3', 'user-p3', 15),
      player('p4', 'user-p4', 20),
    ]);
    refreshRoomTiers(room);
    const before = { ...room.tierByPlayerId };

    room.lobbyParticipantIds = ['p1'];
    refreshRoomTiers(room);
    assert.deepEqual(room.tierByPlayerId, before);

    room.status = 'SPINNING';
    room.spinResultPlayerIds = ['p1', 'p4'];
    refreshRoomTiers(room);
    assert.deepEqual(room.tierByPlayerId, before);
  });

  it('service create/join/chọn người dùng tier toàn cục và giữ nguyên khi bỏ chọn', async () => {
    setGlobalTierMapForTests({
      'host-user': 'TIER_2',
      'user-a': 'TIER_1',
      'user-b': 'TIER_2',
      'user-c': 'TIER_1',
    });
    const service = new RoomService();
    const { room, hostPlayer } = service.createRoom({
      id: 'host-user',
      displayName: 'Host',
      score: 999,
    });

    const first = await service.joinRoom(room.code, 'A', 'socket-a', 5, 'user-a');
    const second = await service.joinRoom(room.code, 'B', 'socket-b', 15, 'user-b');
    const third = await service.joinRoom(room.code, 'C', 'socket-c', 20, 'user-c');

    const allTiers = {
      [hostPlayer.id]: 'TIER_2',
      [first.player.id]: 'TIER_1',
      [second.player.id]: 'TIER_2',
      [third.player.id]: 'TIER_1',
    };
    assert.deepEqual(room.tierByPlayerId, allTiers);

    service.updateLobbySelection(room.code, hostPlayer.id, [
      first.player.id,
      hostPlayer.id,
      second.player.id,
    ]);
    assert.deepEqual(room.tierByPlayerId, allTiers);
  });
});
