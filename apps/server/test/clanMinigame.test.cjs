const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

const { RoomService } = require('../dist/services/roomService');
const { ClanRepository } = require('../dist/repositories/ClanRepository');
const { mongoStore } = require('../dist/store/mongoStore');

const originalFindAll = ClanRepository.prototype.findAll;
const originalSaveFinished = mongoStore.saveRoomWhenFinished;

before(() => {
  mongoStore.saveRoomWhenFinished = async () => {};
});

after(() => {
  ClanRepository.prototype.findAll = originalFindAll;
  mongoStore.saveRoomWhenFinished = originalSaveFinished;
});

const makeRoom = async () => {
  const service = new RoomService();
  const { room, hostPlayer } = service.createRoom({ id: 'host-user', displayName: 'Host', score: 10 });
  const second = await service.joinRoom(room.code, 'Player 2', 'socket-2', 20, 'user-2');
  room.status = 'CAPTAIN_PICK';
  room.captains = [
    { playerId: hostPlayer.id, displayName: 'Host', teamIndex: 1, score: 10 },
    { playerId: second.player.id, displayName: 'Player 2', teamIndex: 2, score: 20 },
  ];
  return { service, room, hostPlayer, secondPlayer: second.player };
};

describe('Minigame trước Ban/Pick', () => {
  it('chọn game ngẫu nhiên, nhận submit và set first pick theo đội thắng', async () => {
    const { service, room, hostPlayer, secondPlayer } = await makeRoom();
    room.config.minigameEnabled = true;

    service.startMinigame(room.code, hostPlayer.id);
    const game = room.minigame;
    assert.ok(game);
    assert.ok(['REACTION', 'MATH'].includes(game.game));

    const elapsed = game.game === 'REACTION' ? (game.greenDelayMs || 0) + 100 : 1000;
    const first = service.submitMinigame(room.code, hostPlayer.id, {
      sessionId: game.id,
      elapsedMs: elapsed,
      score: 3,
    });
    assert.equal(first.finished, false);

    const second = service.submitMinigame(room.code, secondPlayer.id, {
      sessionId: game.id,
      elapsedMs: elapsed + 500,
      score: 0,
    });
    assert.equal(second.finished, true);
    assert.equal(room.minigame.status, 'FINISHED');
    assert.equal(room.minigame.winnerTeamIndex, 0);
    assert.equal(room.config.firstPickCaptainIndex, 0);
  });

  it('mỗi lượt pick: winner chọn, đội còn lại nhận người còn lại khi một đội đủ target', async () => {
    const service = new RoomService();
    const { room, hostPlayer } = service.createRoom({
      id: 'host-user',
      displayName: 'Host',
      score: 10,
    });
    const p2 = await service.joinRoom(room.code, 'P2', 'socket-2', 5, 'user-2');
    const p3 = await service.joinRoom(room.code, 'P3', 'socket-3', 15, 'user-3');
    const p4 = await service.joinRoom(room.code, 'P4', 'socket-4', 20, 'user-4');

    room.status = 'CAPTAIN_PICK';
    room.spinResultPlayerIds = [hostPlayer.id, p2.player.id, p3.player.id, p4.player.id];
    service.assignCaptains(room.code, hostPlayer.id, [hostPlayer.id, p2.player.id]);
    room.config.minigameEnabled = true;
    room.config.minigameMode = 'EACH_PICK';
    room.config.turnTimeout = 0;

    service.startDraft(room.code, hostPlayer.id, () => {});
    assert.equal(room.status, 'MINIGAME');
    const game = room.minigame;
    const elapsed = game.game === 'REACTION' ? (game.greenDelayMs || 0) + 100 : 1000;
    service.submitMinigame(room.code, hostPlayer.id, {
      sessionId: game.id,
      elapsedMs: elapsed,
      score: 3,
    });
    service.submitMinigame(room.code, p2.player.id, {
      sessionId: game.id,
      elapsedMs: elapsed + 500,
      score: 0,
    });
    assert.equal(room.minigame.status, 'FINISHED');

    service.continuePickMinigame(room.code, hostPlayer.id);
    assert.equal(room.status, 'DRAFTING');
    const winnerCaptainId = room.draftState.currentTurnCaptainId;
    assert.ok(winnerCaptainId);
    const pickedId = room.availablePlayerIds[0];
    const result = service.makePick(room.code, winnerCaptainId, pickedId, () => {});

    assert.equal(result.isComplete, true);
    assert.equal(room.status, 'FINISHED');
    assert.deepEqual(
      room.teams.team_1.players.map((player) => player.id).sort(),
      [hostPlayer.id, pickedId].sort()
    );
    assert.equal(room.teams.team_1.players.length + room.teams.team_2.players.length, 4);
  });
});

describe('Chọn Tộc/Hệ ở Summary', () => {
  it('đổi sang 3 đội tự tắt minigame không hợp lệ', async () => {
    const service = new RoomService();
    const { room, hostPlayer } = service.createRoom({
      displayName: 'Host',
      score: 10,
    });
    room.config.minigameEnabled = true;
    room.config.minigameMode = 'EACH_PICK';

    service.updateConfig(room.code, hostPlayer.id, { numCaptains: 3 });
    assert.equal(room.config.minigameEnabled, false);
    assert.equal(room.config.minigameMode, 'FIRST_PICK');
  });

  it('chọn từ toàn bộ danh sách, đội MMR cao hơn (yếu hơn) chọn trước và tự sang đợt', async () => {
    ClanRepository.prototype.findAll = async () =>
      Array.from({ length: 12 }, (_, index) => ({ id: `clan-${index + 1}` }));

    const { service, room, hostPlayer, secondPlayer } = await makeRoom();
    room.status = 'FINISHED';
    room.betsLocked = true;
    room.config.clanPickMode = 'CAPTAIN_PICK';
    room.matchSummary = {
      teams: [
        { teamIndex: 1, totalScore: 15 },
        { teamIndex: 2, totalScore: 20 },
      ],
    };

    await service.rollClanRound(room.code, hostPlayer.id);
    assert.equal(room.clanDraft.status, 'PICKING');
    assert.equal(room.clanDraft.currentTurnTeamIndex, 1);
    const firstPool = room.clanDraft.rounds[0].clanIds;
    assert.equal(firstPool.length, 12);

    await assert.rejects(
      () => service.pickClan(room.code, hostPlayer.id, firstPool[0]),
      /Chưa đến lượt/
    );
    await service.pickClan(room.code, secondPlayer.id, firstPool[0]);
    assert.equal(room.clanDraft.currentTurnTeamIndex, 0);
    await service.pickClan(room.code, hostPlayer.id, firstPool[1]);
    assert.equal(room.clanDraft.status, 'PICKING');
    assert.equal(room.clanDraft.rounds.length, 2);
    assert.equal(room.clanDraft.currentRound, 1);
    assert.equal(room.clanDraft.currentTurnTeamIndex, 1);

    const secondPool = room.clanDraft.rounds[1].clanIds;
    assert.equal(secondPool.length, 10);
    assert.equal(secondPool.includes(firstPool[0]), false);
    assert.equal(secondPool.includes(firstPool[1]), false);
  });

  it('cho phép trùng giữa các đợt nhưng chặn trùng trong cùng đợt', async () => {
    ClanRepository.prototype.findAll = async () =>
      Array.from({ length: 12 }, (_, index) => ({ id: `clan-${index + 1}` }));

    const { service, room, hostPlayer, secondPlayer } = await makeRoom();
    room.status = 'FINISHED';
    room.betsLocked = true;
    room.config.clanPickMode = 'CAPTAIN_PICK';
    room.config.clanPickAllowDuplicates = true;
    room.matchSummary = {
      teams: [
        { teamIndex: 1, totalScore: 15 },
        { teamIndex: 2, totalScore: 20 },
      ],
    };

    await service.rollClanRound(room.code, hostPlayer.id);
    const firstRound = room.clanDraft.rounds[0];
    await service.pickClan(room.code, secondPlayer.id, firstRound.clanIds[0]);
    await assert.rejects(
      () => service.pickClan(room.code, hostPlayer.id, firstRound.clanIds[0]),
      /đội còn lại/
    );
    await service.pickClan(room.code, hostPlayer.id, firstRound.clanIds[1]);

    const secondRound = room.clanDraft.rounds[1];
    assert.equal(secondRound.clanIds.length, 12);
    assert.equal(secondRound.clanIds.includes(firstRound.clanIds[0]), true);
    await service.pickClan(room.code, secondPlayer.id, firstRound.clanIds[0]);
    assert.equal(room.clanDraft.currentTurnTeamIndex, 0);
  });
});
