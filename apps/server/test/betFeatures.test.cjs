const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  calculateBetSettlement,
  getPlayersAwaitingBet,
  isPlayerEligibleToBet,
} = require('@banpick/shared');

const team = (id, totalScore) => ({ id, name: id.toUpperCase(), totalScore });
const result = (teamId, totalPoints) => ({ teamId, teamName: teamId.toUpperCase(), totalPoints });

describe('calculateBetSettlement', () => {
  it('áp handicap cho đội MMR thấp hơn ở cả hai kết quả đấu', () => {
    const first = calculateBetSettlement({
      finalizedAt: 1,
      teams: [team('team_1', 60.4), team('team_2', 57.8)],
      teamResults: [result('team_1', 56), result('team_2', 52)],
    });
    assert.equal(first.state, 'READY');
    assert.equal(first.teams.find((line) => line.teamId === 'team_2').handicap, 1.3);
    assert.equal(first.teams.find((line) => line.teamId === 'team_2').betPoints, 53.3);
    assert.equal(first.winningTeamId, 'team_2');

    const second = calculateBetSettlement({
      finalizedAt: 1,
      teams: [team('team_1', 60.4), team('team_2', 57.8)],
      teamResults: [result('team_1', 52), result('team_2', 56)],
    });
    assert.equal(second.teams.find((line) => line.teamId === 'team_2').betPoints, 57.3);
    assert.equal(second.winningTeamId, 'team_1');
  });

  it('làm tròn handicap theo phần mười', () => {
    const settlement = calculateBetSettlement({
      finalizedAt: 1,
      teams: [team('team_1', 60), team('team_2', 57.5)],
      teamResults: [result('team_1', 50), result('team_2', 50)],
    });
    assert.equal(settlement.teams.find((line) => line.teamId === 'team_2').handicap, 1.3);
  });

  it('hòa kèo khi điểm sau điều chỉnh bằng nhau', () => {
    const settlement = calculateBetSettlement({
      finalizedAt: 1,
      teams: [team('team_1', 60), team('team_2', 58)],
      teamResults: [result('team_1', 53), result('team_2', 52)],
    });
    assert.equal(settlement.isDraw, true);
    assert.equal(settlement.winningTeamId, null);
  });

  it('hỗ trợ nhiều đội với baseline MMR cao nhất', () => {
    const settlement = calculateBetSettlement({
      finalizedAt: 1,
      teams: [team('team_1', 60), team('team_2', 58), team('team_3', 56)],
      teamResults: [result('team_1', 50), result('team_2', 50), result('team_3', 50)],
    });
    assert.deepEqual(
      settlement.teams.map((line) => [line.teamId, line.handicap, line.betPoints]),
      [
        ['team_1', 0, 50],
        ['team_2', 1, 51],
        ['team_3', 2, 52],
      ]
    );
    assert.equal(settlement.winningTeamId, 'team_1');
  });

  it('chưa finalized hoặc thiếu dữ liệu thì không tuyên bố winner', () => {
    assert.equal(
      calculateBetSettlement({ teams: [team('team_1', 60)], teamResults: [result('team_1', 50)] }).state,
      'PENDING'
    );
    assert.equal(
      calculateBetSettlement({ finalizedAt: 1, teams: [team('team_1', 60)], teamResults: [] }).state,
      'PENDING'
    );
    assert.equal(
      calculateBetSettlement({ finalizedAt: 1, teams: [team('team_1', 60)], teamResults: [result('team_2', 50)] }).state,
      'UNAVAILABLE'
    );
  });
});

describe('bet eligibility', () => {
  const player = (id, overrides = {}) => ({
    id,
    displayName: id,
    score: 10,
    isManual: false,
    status: 'BENCH',
    ...overrides,
  });
  const room = {
    allPlayers: [
      player('captain', { isCaptain: true }),
      player('team-player', { teamId: 'team_1' }),
      player('pool-player'),
      player('manual', { isManual: true }),
      player('eligible'),
    ],
    captains: [{ playerId: 'captain' }],
    availablePlayerIds: ['pool-player'],
    spinResultPlayerIds: ['captain', 'team-player', 'pool-player'],
    bets: [{ playerId: 'eligible', teamId: 'team_1' }],
  };

  it('chỉ người đủ điều kiện mới có thể bet', () => {
    assert.equal(isPlayerEligibleToBet(room, 'eligible'), true);
    for (const id of ['captain', 'team-player', 'pool-player', 'manual', 'missing']) {
      assert.equal(isPlayerEligibleToBet(room, id), false, id);
    }
  });

  it('người đã bet biến khỏi danh sách chưa bet', () => {
    assert.deepEqual(getPlayersAwaitingBet(room).map((entry) => entry.id), []);
    const pendingRoom = { ...room, bets: [] };
    assert.deepEqual(getPlayersAwaitingBet(pendingRoom).map((entry) => entry.id), ['eligible']);
  });
});
