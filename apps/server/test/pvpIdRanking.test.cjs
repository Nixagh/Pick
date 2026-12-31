const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { DEFAULT_COSMETIC_CONFIG } = require('@banpick/shared');

const { RoomService } = require('../dist/services/roomService');
const { AdminService } = require('../dist/services/adminService');
const { mongoStore } = require('../dist/store/mongoStore');
const { cosmeticRepository } = require('../dist/repositories/CosmeticRepository');
const { cosmeticConfigService } = require('../dist/services/cosmetics/configService');
const { badgeService } = require('../dist/services/badges/badgeService');
const mmrModule = require('../dist/services/leaderboard/mmr');

mongoStore.saveRoomWhenFinished = async () => {};
mongoStore.findRecentParticipationRooms = async () => [];
cosmeticConfigService.getConfig = async () => DEFAULT_COSMETIC_CONFIG;
cosmeticRepository.recordTransaction = async () => true;
cosmeticRepository.addTokens = async () => 0;
mmrModule.syncMmrForPlayers = async () => {};
badgeService.recalculateAll = async () => ({ added: 0, revoked: 0, definitions: 0 });

const PVP_1 = 'pvp-round-0001';
const PVP_2 = 'pvp-round-0002';

function createFinishedRoom() {
  const service = new RoomService();
  const { room, hostPlayer } = service.createRoom(
    { displayName: 'Host', score: 10 },
    { numCaptains: 2, maxPlayers: 4, draftPattern: [1, 1, 1, 1], turnTimeout: 0 }
  );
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
  return { service, code: room.code, hostId: hostPlayer.id };
}

describe('pvpId lưu theo từng đợt xếp hạng trong phòng', () => {
  it('mỗi đợt giữ pvpId riêng; thiếu pvpId thì giữ nguyên giá trị cũ', async () => {
    const { service, code, hostId } = createFinishedRoom();
    const order = service.getRoom(code).allPlayers.map((player) => player.id);

    await service.lockRankedMatch(code, 1, order, hostId, PVP_1);
    await service.saveRankedMatch(code, 2, order, hostId, PVP_2);
    await service.lockRankedMatch(code, 3, order, hostId);

    let matches = service.getRoom(code).matchSummary.ranking.matches;
    assert.equal(matches.find((m) => m.roundNumber === 1).pvpId, PVP_1);
    assert.equal(matches.find((m) => m.roundNumber === 2).pvpId, PVP_2);
    assert.equal(matches.find((m) => m.roundNumber === 3).pvpId, undefined);

    // Lưu lại đợt 2 không kèm pvpId (vd sau reload chưa sync lại) → không mất pvpId cũ.
    await service.saveRankedMatch(code, 2, order, hostId);
    matches = service.getRoom(code).matchSummary.ranking.matches;
    assert.equal(matches.find((m) => m.roundNumber === 2).pvpId, PVP_2);

    // Sync lại đợt 2 ra pvpId khác → cập nhật theo round đó, không đụng đợt khác.
    await service.lockRankedMatch(code, 2, order, hostId, PVP_1);
    matches = service.getRoom(code).matchSummary.ranking.matches;
    assert.equal(matches.find((m) => m.roundNumber === 2).pvpId, PVP_1);
    assert.equal(matches.find((m) => m.roundNumber === 1).pvpId, PVP_1);
  });

  it('pvpId sai định dạng bị từ chối và không ghi đè giá trị đã lưu', async () => {
    const { service, code, hostId } = createFinishedRoom();
    const order = service.getRoom(code).allPlayers.map((player) => player.id);

    await service.lockRankedMatch(code, 1, order, hostId, PVP_1);
    await assert.rejects(
      () => service.lockRankedMatch(code, 2, order, hostId, 'bad id'),
      /pvpId không hợp lệ/
    );
    const matches = service.getRoom(code).matchSummary.ranking.matches;
    assert.equal(matches.find((m) => m.roundNumber === 1).pvpId, PVP_1);
    assert.equal(matches.find((m) => m.roundNumber === 2), undefined);
  });
});

describe('admin sửa pvpId theo đợt trong trận lịch sử', () => {
  const ORDER = ['p1', 'p2'];

  function buildService(initialMatches = []) {
    let stored = {
      _id: 'room-id',
      code: 'ROOM01',
      status: 'FINISHED',
      allPlayers: [
        { id: 'p1', userId: 'user1', displayName: 'user1' },
        { id: 'p2', userId: 'user2', displayName: 'user2' },
      ],
      matchSummary: {
        finishedAt: 1_000,
        teams: [
          { id: 'team_1', name: 'Team 1', totalScore: 100, players: [{ id: 'p1', userId: 'user1', displayName: 'user1' }] },
          { id: 'team_2', name: 'Team 2', totalScore: 100, players: [{ id: 'p2', userId: 'user2', displayName: 'user2' }] },
        ],
        ranking: { matches: initialMatches },
      },
    };
    const service = new AdminService();
    service.roomRepository = {
      findFinishedRoomById: async () => structuredClone(stored),
      updateRanking: async (_id, ranking) => {
        stored = { ...stored, matchSummary: { ...stored.matchSummary, ranking } };
        return true;
      },
    };
    return service;
  }

  it('không gửi pvpId = giữ cũ; gửi chuỗi = đặt mới; gửi rỗng = xoá; chuỗi rác bị chặn', async () => {
    const service = buildService();
    const first = await service.updateHistoricalRanking('room-id', 1, ORDER, 'ADMIN', { pvpId: PVP_1 });
    assert.equal(first.matches.find((m) => m.roundNumber === 1).pvpId, PVP_1);

    // Không gửi field → giữ nguyên.
    const kept = await service.updateHistoricalRanking('room-id', 1, ORDER, 'ADMIN');
    assert.equal(kept.matches.find((m) => m.roundNumber === 1).pvpId, PVP_1);

    // Đổi sang giá trị mới.
    const changed = await service.updateHistoricalRanking('room-id', 1, ORDER, 'ADMIN', { pvpId: PVP_2 });
    assert.equal(changed.matches.find((m) => m.roundNumber === 1).pvpId, PVP_2);

    // Gửi chuỗi rỗng → xoá.
    const cleared = await service.updateHistoricalRanking('room-id', 1, ORDER, 'ADMIN', { pvpId: '' });
    assert.equal(cleared.matches.find((m) => m.roundNumber === 1).pvpId, undefined);

    // Gửi null → xoá; chuỗi sai định dạng → lỗi.
    await service.updateHistoricalRanking('room-id', 1, ORDER, 'ADMIN', { pvpId: PVP_1 });
    const clearedNull = await service.updateHistoricalRanking('room-id', 1, ORDER, 'ADMIN', { pvpId: null });
    assert.equal(clearedNull.matches.find((m) => m.roundNumber === 1).pvpId, undefined);
    await assert.rejects(
      () => service.updateHistoricalRanking('room-id', 1, ORDER, 'ADMIN', { pvpId: 'bad id' }),
      /pvpId không hợp lệ/
    );

    // Đợt 2 lưu riêng, không kéo theo đợt 1.
    const second = await service.updateHistoricalRanking('room-id', 2, ORDER, 'ADMIN', { pvpId: PVP_2 });
    assert.equal(second.matches.find((m) => m.roundNumber === 2).pvpId, PVP_2);
    assert.equal(second.matches.find((m) => m.roundNumber === 1).pvpId, undefined);
  });
});
