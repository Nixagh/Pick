const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { getMiniGameDefinition } = require('@banpick/shared');

const { RoomService } = require('../dist/services/roomService');
const { mongoStore } = require('../dist/store/mongoStore');
const { cosmeticRewardService } = require('../dist/services/cosmetics/rewardService');
const { RoomRepository } = require('../dist/repositories/RoomRepository');
const { createMiniGameState } = require('../dist/services/room/minigame');

const originalSaveFinished = mongoStore.saveRoomWhenFinished;
const originalGrant = cosmeticRewardService.grantParticipation;

before(() => {
  mongoStore.saveRoomWhenFinished = async () => {};
  cosmeticRewardService.grantParticipation = async () => {};
});

after(() => {
  mongoStore.saveRoomWhenFinished = originalSaveFinished;
  cosmeticRewardService.grantParticipation = originalGrant;
});

const makeRoom = async () => {
  const service = new RoomService();
  const { room, hostPlayer } = service.createRoom({
    id: 'host-user',
    displayName: 'Host',
    score: 10,
  });
  const second = await service.joinRoom(room.code, 'Player 2', 'socket-2', 20, 'user-2');
  room.status = 'CAPTAIN_PICK';
  room.captains = [
    { playerId: hostPlayer.id, displayName: 'Host', teamIndex: 1, score: 10 },
    { playerId: second.player.id, displayName: 'Player 2', teamIndex: 2, score: 20 },
  ];
  return { service, room, hostPlayer, secondPlayer: second.player };
};

const playMath = ({ service, room, hostPlayer, secondPlayer }) => {
  room.minigame = createMiniGameState(getMiniGameDefinition('MATH'), 'FIRST_PICK');
  const game = room.minigame;
  service.submitMinigame(room.code, hostPlayer.id, {
    sessionId: game.id,
    elapsedMs: 1000,
    score: 3,
  });
  service.submitMinigame(room.code, secondPlayer.id, {
    sessionId: game.id,
    elapsedMs: 2000,
    score: 1,
  });
};

describe('P3: dữ liệu minigame và kèo', () => {
  it('ghi phiên minigame vào bộ đệm lịch sử khi phiên kết thúc', async () => {
    const context = await makeRoom();
    playMath(context);

    const history = context.room.minigameHistory;
    assert.equal(history.length, 1);
    const record = history[0];
    assert.equal(record.game, 'MATH');
    assert.equal(record.context, 'FIRST_PICK');
    assert.equal(record.winnerTeamIndex, 0);
    assert.equal(record.winnerPlayerId, context.hostPlayer.id);
    assert.ok(record.finishedAt > 0);
    assert.deepEqual(
      record.entries.map((entry) => entry.playerId),
      [context.hostPlayer.id, context.secondPlayer.id]
    );
    assert.equal(record.entries[0].score, 3);
    assert.equal(record.entries[1].score, 1);
  });

  it('chỉ giữ 40 phiên minigame gần nhất', async () => {
    const context = await makeRoom();
    context.room.minigameHistory = Array.from({ length: 45 }, (_, index) => ({
      game: 'REACTION',
      context: 'PICK',
      winnerTeamIndex: 0,
      winnerPlayerId: 'captain',
      finishedAt: index,
      entries: [],
    }));

    playMath(context);

    assert.equal(context.room.minigameHistory.length, 40);
    assert.equal(context.room.minigameHistory[39].game, 'MATH');
    assert.equal(context.room.minigameHistory[38].finishedAt, 44);
  });

  it('chép bộ đệm minigame vào matchSummary khi draft kết thúc', async () => {
    const context = await makeRoom();
    const { room, hostPlayer, secondPlayer } = context;
    playMath(context);

    room.teams = {
      team_1: {
        id: 'team_1',
        teamIndex: 1,
        name: 'Một',
        captainId: hostPlayer.id,
        players: [{ id: hostPlayer.id, displayName: 'Host', score: 10 }],
        totalScore: 0,
      },
      team_2: {
        id: 'team_2',
        teamIndex: 2,
        name: 'Hai',
        captainId: secondPlayer.id,
        players: [{ id: secondPlayer.id, displayName: 'Player 2', score: 20 }],
        totalScore: 0,
      },
    };
    room.draftState = {
      currentCaptainIndex: 0,
      currentTurnCaptainId: hostPlayer.id,
      picksRemainingInStep: 1,
      turnDeadlineMs: 0,
      history: [],
    };

    context.service.finishDraft(room.code, room);

    assert.equal(room.status, 'FINISHED');
    assert.equal(room.matchSummary.minigames.length, 1);
    assert.equal(room.matchSummary.minigames[0].game, 'MATH');
  });

  it('lớp mapping Mongo giữ minigames và userId của kèo', () => {
    const repository = new RoomRepository();
    const room = {
      code: 'ab12cd',
      hostId: 'host',
      hostDisplayName: 'Host',
      status: 'FINISHED',
      config: {},
      allPlayers: [],
      spinResultPlayerIds: [],
      availablePlayerIds: [],
      captains: [],
      teams: {},
      draftState: null,
      serverTimeMs: 1,
      matchSummary: {
        teams: [],
        teamScores: [],
        scoreDiff: 0,
        balanceTier: 'FAIR',
        finishedAt: 1,
        minigames: [
          {
            game: 'MATH',
            context: 'FIRST_PICK',
            winnerTeamIndex: 0,
            winnerPlayerId: 'p1',
            finishedAt: 2,
            entries: [{ playerId: 'p1', teamIndex: 0, score: 3, elapsedMs: 1000 }],
          },
        ],
      },
      bets: [
        { playerId: 'p1', userId: 'u1', displayName: 'Bet', teamId: 'team_1', timestamp: 3 },
      ],
    };

    const doc = repository.mapToMongoDoc(room);
    assert.equal(doc.matchSummary.minigames[0].game, 'MATH');
    assert.equal(doc.bets[0].userId, 'u1');

    const restored = repository.mapToRoomState({ ...doc, _id: 'id', teams: [], players: [] });
    assert.equal(restored.matchSummary.minigames[0].winnerPlayerId, 'p1');
    assert.equal(restored.bets[0].userId, 'u1');
  });
});
