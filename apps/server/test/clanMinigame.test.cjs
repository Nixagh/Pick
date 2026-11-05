const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const {
  buildStopTarget,
  buildTypingPhrase,
  gamesForContext,
  getMiniGameDefinition,
} = require('@banpick/shared');

const { RoomService } = require('../dist/services/roomService');
const { ClanRepository } = require('../dist/repositories/ClanRepository');
const { mongoStore } = require('../dist/store/mongoStore');
const {
  createMiniGameState,
  pickMiniGameDefinition,
} = require('../dist/services/room/minigame');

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

const forceMinigame = (room, gameId, context = 'FIRST_PICK') => {
  room.minigame = createMiniGameState(getMiniGameDefinition(gameId), context);
  return room.minigame;
};

describe('Minigame trước Ban/Pick', () => {
  it('catalogue lọc trò theo chế độ và fallback khi trò không hỗ trợ', () => {
    const firstPickIds = gamesForContext('FIRST_PICK').map((definition) => definition.id);
    const pickIds = gamesForContext('PICK').map((definition) => definition.id);

    assert.equal(firstPickIds.length, 5);
    assert.equal(firstPickIds.includes('TYPING'), true);
    assert.equal(pickIds.length, 4);
    assert.equal(pickIds.includes('TYPING'), false);

    assert.equal(pickMiniGameDefinition('FIRST_PICK', 'TYPING').id, 'TYPING');
    assert.notEqual(pickMiniGameDefinition('PICK', 'TYPING').id, 'TYPING');
  });

  it('bắt đầu minigame bằng trò ngẫu nhiên phù hợp FIRST_PICK, chấm theo điểm', async () => {
    const { service, room, hostPlayer, secondPlayer } = await makeRoom();
    room.config.minigameEnabled = true;

    service.startMinigame(room.code, hostPlayer.id);
    const started = room.minigame;
    assert.ok(started);
    assert.ok(
      gamesForContext('FIRST_PICK').some((definition) => definition.id === started.game)
    );

    const game = forceMinigame(room, 'MATH');
    const first = service.submitMinigame(room.code, hostPlayer.id, {
      sessionId: game.id,
      elapsedMs: 1000,
      score: 3,
    });
    assert.equal(first.finished, false);

    const second = service.submitMinigame(room.code, secondPlayer.id, {
      sessionId: game.id,
      elapsedMs: 2000,
      score: 1,
    });
    assert.equal(second.finished, true);
    assert.equal(room.minigame.status, 'FINISHED');
    assert.equal(room.minigame.winnerTeamIndex, 0);
    assert.equal(room.config.firstPickCaptainIndex, 1);

    // Host bấm "Vào Ban/Pick" kèm giá trị cũ của client cũng không ghi đè được thứ tự do minigame quyết.
    service.startDraft(room.code, hostPlayer.id, () => {}, 0);
    assert.equal(room.config.firstPickCaptainIndex, 1);
    assert.equal(room.draftState.currentTurnCaptainId, room.captains[1].playerId);
  });

  it('đội thắng minigame đầu draft tự chọn pick trước hoặc nhường pick trước', async () => {
    const { service, room, hostPlayer, secondPlayer } = await makeRoom();
    room.config.minigameEnabled = true;
    service.startMinigame(room.code, hostPlayer.id);
    const game = forceMinigame(room, 'MATH');
    service.submitMinigame(room.code, hostPlayer.id, {
      sessionId: game.id,
      elapsedMs: 1000,
      score: 9,
    });
    service.submitMinigame(room.code, secondPlayer.id, {
      sessionId: game.id,
      elapsedMs: 2000,
      score: 1,
    });

    // Mặc định đội thắng nhường (chọn sau) cho tới khi tự đổi.
    assert.equal(room.config.firstPickCaptainIndex, 1);
    assert.throws(
      () => service.choosePickOrder(room.code, secondPlayer.id, true),
      /Chỉ đội trưởng đội thắng/
    );

    service.choosePickOrder(room.code, hostPlayer.id, true);
    assert.equal(room.config.firstPickCaptainIndex, 0);

    service.choosePickOrder(room.code, hostPlayer.id, false);
    assert.equal(room.config.firstPickCaptainIndex, 1);
  });

  it('không chọn quyền pick khi minigame chưa kết thúc', async () => {
    const { service, room, hostPlayer } = await makeRoom();
    room.config.minigameEnabled = true;
    service.startMinigame(room.code, hostPlayer.id);
    assert.throws(
      () => service.choosePickOrder(room.code, hostPlayer.id, true),
      /chưa kết thúc/
    );
  });

  it('xếp hạng TUG theo số lần bấm và STOP_BAR theo sai số thấp', async () => {
    const tugRoom = await makeRoom();
    forceMinigame(tugRoom.room, 'TUG');
    const tugGame = tugRoom.room.minigame;
    tugRoom.service.submitMinigame(tugRoom.room.code, tugRoom.hostPlayer.id, {
      sessionId: tugGame.id,
      elapsedMs: tugGame.durationMs,
      score: 10,
    });
    tugRoom.service.submitMinigame(tugRoom.room.code, tugRoom.secondPlayer.id, {
      sessionId: tugGame.id,
      elapsedMs: tugGame.durationMs,
      score: 25,
    });
    assert.equal(tugRoom.room.minigame.winnerTeamIndex, 1);
    assert.equal(tugRoom.room.config.firstPickCaptainIndex, 0);

    const stopRoom = await makeRoom();
    forceMinigame(stopRoom.room, 'STOP_BAR');
    const stopGame = stopRoom.room.minigame;
    stopRoom.service.submitMinigame(stopRoom.room.code, stopRoom.hostPlayer.id, {
      sessionId: stopGame.id,
      elapsedMs: 4000,
      score: 30,
      value: 40,
    });
    stopRoom.service.submitMinigame(stopRoom.room.code, stopRoom.secondPlayer.id, {
      sessionId: stopGame.id,
      elapsedMs: 6000,
      score: 5,
      value: 75,
    });
    assert.equal(stopRoom.room.minigame.winnerTeamIndex, 1);
  });

  it('TYPING kiểm tra cụm từ sinh từ seed và xếp theo thời gian', async () => {
    const { service, room, hostPlayer, secondPlayer } = await makeRoom();
    const game = forceMinigame(room, 'TYPING');
    const phrase = buildTypingPhrase(game.seed);

    assert.throws(
      () =>
        service.submitMinigame(room.code, hostPlayer.id, {
          sessionId: game.id,
          elapsedMs: 3000,
          score: 1,
          answer: 'SAI CỤM TỪ',
        }),
      /Cụm từ chưa chính xác/
    );

    service.submitMinigame(room.code, hostPlayer.id, {
      sessionId: game.id,
      elapsedMs: 3000,
      score: 1,
      answer: phrase.toLowerCase(),
    });
    service.submitMinigame(room.code, secondPlayer.id, {
      sessionId: game.id,
      elapsedMs: 5000,
      score: 1,
      answer: phrase,
    });
    assert.equal(room.minigame.winnerTeamIndex, 0);
  });

  it('kẹp tiến độ theo từng trò và bỏ qua REACTION', async () => {
    const { service, room, hostPlayer } = await makeRoom();

    const typing = forceMinigame(room, 'TYPING');
    const typingEntries = service.updateMinigameProgress(room.code, hostPlayer.id, {
      sessionId: typing.id,
      value: 9,
    });
    assert.equal(typingEntries[0].value, 1);

    const stop = forceMinigame(room, 'STOP_BAR');
    const stopEntries = service.updateMinigameProgress(room.code, hostPlayer.id, {
      sessionId: stop.id,
      value: 150,
    });
    assert.equal(stopEntries[0].value, 100);

    const reaction = forceMinigame(room, 'REACTION');
    const reactionEntries = service.updateMinigameProgress(room.code, hostPlayer.id, {
      sessionId: reaction.id,
      value: 1,
    });
    assert.equal(reactionEntries.length, 0);
  });

  it('cập nhật tiến độ bị kẹp biên, chỉ captain và không nhận sau khi submit', async () => {
    const { service, room, hostPlayer, secondPlayer } = await makeRoom();
    const game = forceMinigame(room, 'TUG');

    const entries = service.updateMinigameProgress(room.code, hostPlayer.id, {
      sessionId: game.id,
      value: 9999,
    });
    const hostEntry = entries.find((entry) => entry.playerId === hostPlayer.id);
    assert.equal(hostEntry.value, getMiniGameDefinition('TUG').maxScore);
    assert.equal(hostEntry.status, 'PLAYING');

    assert.throws(
      () =>
        service.updateMinigameProgress(room.code, 'not-a-captain', {
          sessionId: game.id,
          value: 1,
        }),
      /đội trưởng/
    );

    service.submitMinigame(room.code, hostPlayer.id, {
      sessionId: game.id,
      elapsedMs: game.durationMs,
      score: 12,
    });
    const doneEntry = room.minigame.progress.find(
      (entry) => entry.playerId === hostPlayer.id
    );
    assert.equal(doneEntry.status, 'DONE');
    assert.equal(doneEntry.value, 12);

    assert.throws(
      () =>
        service.updateMinigameProgress(room.code, hostPlayer.id, {
          sessionId: game.id,
          value: 20,
        }),
      /hoàn thành/
    );

    service.updateMinigameProgress(room.code, secondPlayer.id, {
      sessionId: game.id,
      value: 7,
    });
    assert.equal(
      room.minigame.progress.find((entry) => entry.playerId === secondPlayer.id).value,
      7
    );
  });

  it('tự chốt TUG/STOP_BAR khi hết giờ bằng tiến độ gần nhất', async () => {
    const tugRoom = await makeRoom();
    forceMinigame(tugRoom.room, 'TUG');
    const tugGame = tugRoom.room.minigame;
    tugRoom.service.updateMinigameProgress(tugRoom.room.code, tugRoom.hostPlayer.id, {
      sessionId: tugGame.id,
      value: 50,
    });
    tugRoom.service.updateMinigameProgress(tugRoom.room.code, tugRoom.secondPlayer.id, {
      sessionId: tugGame.id,
      value: 10,
    });
    tugRoom.service.submitMinigame(tugRoom.room.code, tugRoom.hostPlayer.id, {
      sessionId: tugGame.id,
      elapsedMs: tugGame.durationMs,
      score: 60,
    });
    tugRoom.service.finishMinigame(tugRoom.room.code);
    const secondTug = tugRoom.room.minigame.submissions.find(
      (submission) => submission.playerId === tugRoom.secondPlayer.id
    );
    assert.equal(secondTug.autoCompleted, true);
    assert.equal(secondTug.score, 10);
    assert.equal(tugRoom.room.minigame.winnerTeamIndex, 0);

    const stopRoom = await makeRoom();
    forceMinigame(stopRoom.room, 'STOP_BAR');
    const stopGame = stopRoom.room.minigame;
    const target = buildStopTarget(stopGame.seed);
    stopRoom.service.updateMinigameProgress(stopRoom.room.code, stopRoom.hostPlayer.id, {
      sessionId: stopGame.id,
      value: target + 5,
    });
    stopRoom.service.finishMinigame(stopRoom.room.code);
    const hostStop = stopRoom.room.minigame.submissions.find(
      (submission) => submission.playerId === stopRoom.hostPlayer.id
    );
    const secondStop = stopRoom.room.minigame.submissions.find(
      (submission) => submission.playerId === stopRoom.secondPlayer.id
    );
    assert.equal(hostStop.autoCompleted, true);
    assert.equal(hostStop.score, 5);
    assert.equal(secondStop.score, 100);
    assert.equal(stopRoom.room.minigame.winnerTeamIndex, 0);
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
    assert.equal(gamesForContext('PICK').some((definition) => definition.id === room.minigame.game), true);

    const game = forceMinigame(room, 'MATH', 'PICK');
    service.submitMinigame(room.code, hostPlayer.id, {
      sessionId: game.id,
      elapsedMs: 1000,
      score: 3,
    });
    service.submitMinigame(room.code, p2.player.id, {
      sessionId: game.id,
      elapsedMs: 2000,
      score: 1,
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

  it('công bố Tộc/Hệ ngay mỗi đợt để bảng xếp hạng mở dần thay vì chờ đủ 3 đợt', async () => {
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
    const firstPool = room.clanDraft.rounds[0].clanIds;
    await service.pickClan(room.code, secondPlayer.id, firstPool[0]);
    assert.equal(room.matchSummary.clanResults, undefined);
    await service.pickClan(room.code, hostPlayer.id, firstPool[1]);

    assert.equal(room.clanDraft.status, 'PICKING');
    assert.equal(room.matchSummary.clanResults.length, 1);
    assert.equal(room.matchSummary.clanResults[0].rollNumber, 1);
    assert.deepEqual(room.matchSummary.clanResults[0].teamClanIds, [firstPool[1], firstPool[0]]);

    const secondPool = room.clanDraft.rounds[1].clanIds;
    await service.pickClan(room.code, secondPlayer.id, secondPool[0]);
    assert.equal(room.matchSummary.clanResults.length, 1);
    await service.pickClan(room.code, hostPlayer.id, secondPool[1]);
    assert.equal(room.matchSummary.clanResults.length, 2);
    assert.deepEqual(
      room.matchSummary.clanResults.map((result) => result.rollNumber),
      [1, 2]
    );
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
