const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { RoomService } = require('../dist/services/roomService');
const { buildInitialConfig, applyTeamFormatConstraints } = require('../dist/services/room/config');
const { mongoStore } = require('../dist/store/mongoStore');

mongoStore.saveRoomWhenFinished = async () => {};
mongoStore.findRecentParticipationRooms = async () => [];

function makeRoom(overrides = {}) {
  const service = new RoomService();
  const { room, hostPlayer } = service.createRoom(
    { displayName: 'Host', score: 10 },
    { turnTimeout: 0, ...overrides }
  );
  return { service, room, code: room.code, hostId: hostPlayer.id };
}

function fillPlayers(room, count) {
  for (let index = 0; index < count; index += 1) {
    room.allPlayers.push({
      id: `p${index + 1}`,
      displayName: `Player ${index + 1}`,
      score: 5 + index,
      isManual: false,
      status: 'IN_WAITING',
    });
  }
}

describe('thể thức 8 người: chuẩn hóa cấu hình', () => {
  it('SOLO ép 8 đội / 8 người / tự động / captain ngẫu nhiên', () => {
    const config = buildInitialConfig({ teamFormat: 'SOLO', captainSelectionMethod: 'HOST_SELECT' });
    assert.equal(config.numCaptains, 8);
    assert.equal(config.maxPlayers, 8);
    assert.equal(config.teamAssignmentMode, 'AUTO_TIER');
    assert.equal(config.captainSelectionMethod, 'RANDOM');
    assert.equal(config.resolvedTeamFormat, 'SOLO');
    assert.equal(config.teamNames.length, 8);
    assert.equal(config.teamColors.length, 8);
  });

  it('DUO giữ lựa chọn chia đội/captain của host, đặt 4 đội', () => {
    const config = buildInitialConfig({
      teamFormat: 'DUO',
      teamAssignmentMode: 'CAPTAIN_DRAFT',
      captainSelectionMethod: 'HOST_SELECT',
    });
    assert.equal(config.numCaptains, 4);
    assert.equal(config.maxPlayers, 8);
    assert.equal(config.teamAssignmentMode, 'CAPTAIN_DRAFT');
    assert.equal(config.captainSelectionMethod, 'HOST_SELECT');
    assert.equal(config.resolvedTeamFormat, 'DUO');
    assert.equal(config.minigameEnabled, false);
  });

  it('RANDOM khóa tự động + ngẫu nhiên, chưa có resolved', () => {
    const config = buildInitialConfig({
      teamFormat: 'RANDOM',
      teamAssignmentMode: 'CAPTAIN_DRAFT',
      captainSelectionMethod: 'HOST_SELECT',
    });
    assert.equal(config.teamAssignmentMode, 'AUTO_TIER');
    assert.equal(config.captainSelectionMethod, 'RANDOM');
    assert.equal(config.maxPlayers, 8);
    assert.equal(config.resolvedTeamFormat, undefined);
  });

  it('không có teamFormat thì không đổi gì (legacy)', () => {
    const base = { ...buildInitialConfig(), numCaptains: 3, maxPlayers: 6 };
    delete base.teamFormat;
    delete base.resolvedTeamFormat;
    const constrained = applyTeamFormatConstraints(base);
    assert.equal(constrained.numCaptains, 3);
    assert.equal(constrained.maxPlayers, 6);
  });

  it('host đổi thể thức qua updateConfig: field xung đột bị ép lại', () => {
    const { service, room, code, hostId } = makeRoom({ teamFormat: 'SQUAD' });
    assert.equal(room.config.numCaptains, 2);
    service.updateConfig(code, hostId, { teamFormat: 'SOLO', numCaptains: 3, maxPlayers: 6 });
    assert.equal(room.config.numCaptains, 8);
    assert.equal(room.config.maxPlayers, 8);
  });
});

describe('thể thức 8 người: luồng quay và chia đội', () => {
  it('thiếu 8 người thì từ chối bắt đầu quay', async () => {
    const { service, room, code, hostId } = makeRoom({ teamFormat: 'SOLO' });
    fillPlayers(room, 6); // host + 6 = 7 người
    await assert.rejects(() => service.startSpin(code, hostId), /8 người/);
    assert.equal(room.status, 'WAITING');
  });

  it('SOLO: 8 đội × 1 người, kết thúc ngay sau quay', async () => {
    const { service, room, code, hostId } = makeRoom({ teamFormat: 'SOLO' });
    fillPlayers(room, 8);
    await service.startSpin(code, hostId);
    assert.equal(room.status, 'SPINNING');
    assert.equal(room.spinResultPlayerIds.length, 8);
    service.completeSpin(code);
    assert.equal(room.status, 'FINISHED');
    const teams = Object.values(room.teams);
    assert.equal(teams.length, 8);
    assert.ok(teams.every((team) => team.players.length === 1));
    assert.equal(room.captains.length, 8);
    assert.equal(room.draftState, null);
  });

  it('DUO + tự động: 4 đội × 2, chia T1/T2 đều', async () => {
    const { service, room, code, hostId } = makeRoom({
      teamFormat: 'DUO',
      teamAssignmentMode: 'AUTO_TIER',
    });
    fillPlayers(room, 8);
    await service.startSpin(code, hostId);
    service.completeSpin(code);
    assert.equal(room.status, 'FINISHED');
    const teams = Object.values(room.teams);
    assert.equal(teams.length, 4);
    assert.ok(teams.every((team) => team.players.length === 2));
    const ids = teams.flatMap((team) => team.players.map((player) => player.id));
    assert.equal(new Set(ids).size, 8);
  });

  it('RANDOM: sau quay luôn chốt đúng 1 trong 3 cách chia', async () => {
    const seen = new Set();
    for (let round = 0; round < 30; round += 1) {
      const { service, room, code, hostId } = makeRoom({ teamFormat: 'RANDOM' });
      fillPlayers(room, 8);
      await service.startSpin(code, hostId);
      const resolved = room.config.resolvedTeamFormat;
      assert.ok(['SOLO', 'DUO', 'SQUAD'].includes(resolved));
      const expectedCaptains = resolved === 'SOLO' ? 8 : resolved === 'DUO' ? 4 : 2;
      assert.equal(room.config.numCaptains, expectedCaptains);
      assert.equal(room.spinResultPlayerIds.length, 8);
      seen.add(resolved);
    }
    assert.equal(seen.size, 3);
  });
});
