const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  applyAutoAssignedTeams,
  buildBalancedTeamSlots,
  splitPlayersByTier,
} = require('../dist/services/room/autoTeams');
const { RoomService } = require('../dist/services/roomService');
const { mongoStore } = require('../dist/store/mongoStore');
const { UpdateRoomConfigSchema } = require('../dist/dtos/room');
const { validateDto, ValidationError } = require('../dist/dtos/validation');

mongoStore.saveRoomWhenFinished = async () => {};
mongoStore.findRecentParticipationRooms = async () => [];

// Điểm thấp = mạnh; dải 1..N tương ứng Tier 1 (mạnh) và Tier 2 (yếu) đúng quy ước UI.
const makePlayers = (scores) =>
  scores.map((score, index) => ({
    id: `p${index + 1}`,
    displayName: `Player ${String(index + 1).padStart(2, '0')}`,
    score,
    isManual: false,
    status: 'IN_SPIN_RESULT',
  }));

const teamSignature = (slots) =>
  slots
    .map((players) => players.map((player) => player.id).sort().join(','))
    .sort()
    .join('|');

const countTier = (players, tier1Ids) =>
  players.filter((player) => tier1Ids.has(player.id)).length;

describe('chia đội tự động theo Tier', () => {
  it('tách Tier 1 (điểm thấp) và Tier 2 (điểm cao) đúng nửa danh sách', () => {
    const { tier1, tier2 } = splitPlayersByTier(makePlayers([1, 2, 3, 4, 5, 6, 7, 8]));

    assert.equal(tier1.length, 4);
    assert.equal(tier2.length, 4);
    assert.deepEqual(
      tier1.map((player) => player.score).sort((a, b) => a - b),
      [1, 2, 3, 4]
    );
    assert.deepEqual(
      tier2.map((player) => player.score).sort((a, b) => a - b),
      [5, 6, 7, 8]
    );
  });

  it('giữ người bằng điểm cùng tier và ưu tiên số lượng Tier 1 chẵn', () => {
    const participants = makePlayers([1, 2, 3, 4, 5, 6, 6, 8, 9, 10, 11, 12]);
    const { tier1, tier2 } = splitPlayersByTier(participants);

    assert.equal(tier1.length % 2, 0);
    assert.equal(tier1.length, 4);
    assert.ok(tier2.filter((player) => player.score === 6).length === 2);
  });

  it('chuyển trọn cụm bằng điểm vào Tier 1 nếu vẫn gần mức chia đều và chẵn', () => {
    const participants = makePlayers([1, 2, 3, 4, 5, 5, 6, 7, 8, 9, 10, 11]);
    const { tier1 } = splitPlayersByTier(participants);

    assert.equal(tier1.length, 6);
    assert.equal(tier1.filter((player) => player.score === 5).length, 2);
  });

  it('nếu không có ranh giới chẵn ngoài cụm bằng điểm thì chia gần giữa nhất', () => {
    const participants = makePlayers(Array(12).fill(5));
    const { tier1, tier2 } = splitPlayersByTier(participants);

    assert.equal(tier1.length, 6);
    assert.equal(tier2.length, 6);
  });

  it('4vs4: mỗi đội có 2 Tier 1 và 2 Tier 2', () => {
    const participants = makePlayers([1, 2, 3, 4, 5, 6, 7, 8]);
    const { tier1 } = splitPlayersByTier(participants);
    const tier1Ids = new Set(tier1.map((player) => player.id));
    const slots = buildBalancedTeamSlots(participants, 2);

    assert.deepEqual(slots.map((players) => players.length), [4, 4]);
    slots.forEach((players) => {
      assert.equal(countTier(players, tier1Ids), 2);
      assert.equal(players.length - countTier(players, tier1Ids), 2);
    });

    const assignedIds = slots.flat().map((player) => player.id);
    assert.equal(new Set(assignedIds).size, participants.length);
  });

  it('2vs2vs2vs2: mỗi đội có 1 Tier 1 và 1 Tier 2', () => {
    const participants = makePlayers([1, 2, 3, 4, 5, 6, 7, 8]);
    const { tier1 } = splitPlayersByTier(participants);
    const tier1Ids = new Set(tier1.map((player) => player.id));
    const slots = buildBalancedTeamSlots(participants, 4);

    assert.deepEqual(slots.map((players) => players.length), [2, 2, 2, 2]);
    slots.forEach((players) => {
      assert.equal(countTier(players, tier1Ids), 1);
      assert.equal(players.length - countTier(players, tier1Ids), 1);
    });
  });

  it('10 người / 3 đội: lệch sĩ số tối đa 1 và tier rải đều nhất có thể', () => {
    const participants = makePlayers([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const { tier1 } = splitPlayersByTier(participants);
    const tier1Ids = new Set(tier1.map((player) => player.id));
    const slots = buildBalancedTeamSlots(participants, 3);

    assert.deepEqual(slots.map((players) => players.length).sort(), [3, 3, 4]);
    const tier1Counts = slots.map((players) => countTier(players, tier1Ids));
    assert.ok(Math.max(...tier1Counts) - Math.min(...tier1Counts) <= 1);

    const assignedIds = slots.flat().map((player) => player.id).sort();
    assert.deepEqual(assignedIds, participants.map((player) => player.id).sort());
  });

  it('phân bổ ngẫu nhiên giữa các lần chia', () => {
    const participants = makePlayers([1, 2, 3, 4, 5, 6, 7, 8]);
    const signatures = new Set();
    for (let run = 0; run < 40; run += 1) {
      signatures.add(teamSignature(buildBalancedTeamSlots(participants, 2)));
    }
    assert.ok(signatures.size > 1);
  });

  it('báo lỗi khi số người ít hơn số đội', () => {
    assert.throws(() => buildBalancedTeamSlots(makePlayers([1, 2]), 3), /Cần tối thiểu 3 người/);
  });
});

describe('áp đội hình tự động vào phòng', () => {
  it('gán đội, màu, đội trưởng mạnh nhất và chốt đội hình 2vs2vs2vs2', () => {
    const participants = makePlayers([1, 2, 3, 4, 5, 6, 7, 8]);
    const room = {
      config: { numCaptains: 4, teamNames: ['A', 'B', 'C', 'D'], teamColors: ['blue', 'red', 'emerald', 'amber'] },
      spinResultPlayerIds: participants.map((player) => player.id),
      teams: {},
      captains: [],
      selectedCaptainIds: [],
      availablePlayerIds: ['p1'],
      draftState: { currentStepIndex: 0 },
    };

    applyAutoAssignedTeams(room, participants);

    assert.equal(Object.keys(room.teams).length, 4);
    assert.equal(room.captains.length, 4);
    assert.deepEqual(room.availablePlayerIds, []);
    assert.equal(room.draftState, null);

    participants.forEach((player) => {
      assert.ok(player.teamId);
      assert.ok(player.teamColor);
      assert.ok(['CAPTAIN', 'PICKED'].includes(player.status));
    });

    Object.values(room.teams).forEach((team) => {
      assert.equal(team.players.length, 2);
      assert.equal(team.name, room.config.teamNames[team.teamIndex - 1]);
      const captain = team.players.find((player) => player.id === team.captainId);
      assert.ok(captain?.isCaptain);
      const weakestScore = Math.min(...team.players.map((player) => player.score));
      assert.equal(captain.score, weakestScore);
      assert.equal(team.players.filter((player) => player.isCaptain).length, 1);
    });
  });
});

describe('completeSpin với chế độ AUTO_TIER', () => {
  it('chốt trận ngay, chia đủ đội và không tạo draftState', async () => {
    const service = new RoomService();
    const { room, hostPlayer } = service.createRoom(
      { displayName: 'Host', score: 1 },
      {
        numCaptains: 2,
        maxPlayers: 8,
        teamAssignmentMode: 'AUTO_TIER',
        draftPattern: [1, 1, 1, 1, 1, 1],
        turnTimeout: 0,
      }
    );

    for (let index = 0; index < 7; index += 1) {
      await service.joinRoom(room.code, `Guest ${index + 1}`, `socket-auto-${index + 1}`, index + 2);
    }

    await service.startSpin(room.code, hostPlayer.id);
    const finished = service.completeSpin(room.code);

    assert.equal(finished.status, 'FINISHED');
    assert.equal(finished.draftState, null);
    assert.ok(finished.matchSummary);
    assert.equal(finished.matchSummary.draftHistory.length, 0);
    assert.equal(Object.keys(finished.teams).length, 2);
    assert.deepEqual(
      Object.values(finished.teams).map((team) => team.players.length).sort(),
      [4, 4]
    );

    const assignedIds = Object.values(finished.teams)
      .flatMap((team) => team.players.map((player) => player.id))
      .sort();
    assert.deepEqual(assignedIds, finished.spinResultPlayerIds.slice().sort());
  });
});

describe('validate cấu hình chia đội', () => {
  it('chấp nhận AUTO_TIER và từ chối giá trị lạ', () => {
    const parsed = validateDto(UpdateRoomConfigSchema, { teamAssignmentMode: 'AUTO_TIER' });
    assert.equal(parsed.teamAssignmentMode, 'AUTO_TIER');
    assert.throws(
      () => validateDto(UpdateRoomConfigSchema, { teamAssignmentMode: 'RANDOM_TEAMS' }),
      ValidationError
    );
  });
});
