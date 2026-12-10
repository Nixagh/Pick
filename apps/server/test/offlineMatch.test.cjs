const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { buildOfflineRoom } = require('../dist/services/offlineMatch');
const { collectSeriesRecords } = require('../dist/services/leaderboard/seriesRecords');
const { AdminService } = require('../dist/services/adminService');
const {
  defaultBetRulesByFormat,
  defaultPaymentRulesByFormat,
  settlementFromSeries,
} = require('@banpick/shared');

const accountsById = new Map([
  ['user-a', { id: 'user-a', displayName: 'Alpha', score: 10, gameId: 'GAAA' }],
  ['user-b', { id: 'user-b', displayName: 'Beta', score: 12 }],
]);

function makeTeamNames(count) {
  return Array.from({ length: count }, (_, index) => `Đội ${index + 1}`);
}

function makeTeams(count, playersPerTeam = 2) {
  return Array.from({ length: count }, (_, teamIndex) => ({
    name: makeTeamNames(count)[teamIndex],
    color: ['blue', 'red', 'emerald', 'amber'][teamIndex],
    players: Array.from({ length: playersPerTeam }, (_, playerIndex) => {
      const key = `t${teamIndex + 1}p${playerIndex + 1}`;
      if (teamIndex === 0 && playerIndex === 0) {
        return { key, displayName: 'Alpha', userId: 'user-a', score: 9, isCaptain: true };
      }
      return { key, displayName: `Player ${teamIndex + 1}-${playerIndex + 1}`, score: 15 };
    }),
  }));
}

function makeRanking(teams) {
  const keys = teams.flatMap((team) => team.players.map((player) => player.key));
  // Đợt 3 đảo thứ tự trong từng đội để đội 1 thắng chung cuộc, không hòa.
  const swappedInTeam = teams.flatMap((team) =>
    [...team.players].reverse().map((player) => player.key)
  );
  return [
    { roundNumber: 1, playerKeys: keys },
    { roundNumber: 2, playerKeys: [...keys].reverse() },
    { roundNumber: 3, playerKeys: swappedInTeam },
  ];
}

function buildInput(overrides = {}) {
  const teams = overrides.teams || makeTeams(2);
  return {
    code: 'OFFAAA',
    hostId: 'ADMIN',
    hostName: 'Admin',
    playedAt: 1_700_000_000_000,
    teams,
    ranking: overrides.ranking || makeRanking(teams),
    ...overrides,
  };
}

describe('nhập trận offline', () => {
  it('dựng trận FINISHED với 2 đội và chốt series ngay', () => {
    const room = buildOfflineRoom(buildInput(), accountsById);

    assert.equal(room.status, 'FINISHED');
    assert.equal(room.config.numCaptains, 2);
    assert.equal(room.matchSummary.finishedAt, 1_700_000_000_000);
    assert.equal(room.matchSummary.winningTeamId, null);
    assert.equal(room.matchSummary.ranking.matches.length, 3);
    assert.ok(room.matchSummary.ranking.matches.every((match) => match.status === 'LOCKED'));
    assert.equal(room.matchSummary.ranking.finalizedAt, 1_700_000_000_000);
    assert.ok(
      room.matchSummary.ranking.matches.every(
        (match) =>
          match.lockedAt === 1_700_000_000_000 && match.updatedAt === 1_700_000_000_000
      )
    );
    const records = collectSeriesRecords([room]);
    assert.equal(records.length, 4);
    assert.ok(records.every((record) => record.lockedAt === 1_700_000_000_000));
    assert.equal(room.matchSummary.ranking.teamResults.length, 2);
    assert.equal(room.matchSummary.ranking.playerResults.length, 4);

    const team1 = room.teams.team_1;
    const alpha = team1.players.find((player) => player.userId === 'user-a');
    assert.equal(alpha.displayName, 'Alpha');
    assert.equal(alpha.gameId, 'GAAA');
    assert.equal(alpha.isManual, false);
    assert.equal(alpha.teamId, 'team_1');
    assert.equal(team1.captainId, alpha.id);
    assert.equal(team1.players.filter((player) => player.isCaptain).length, 1);
    assert.equal(room.teams.team_2.captainId, room.teams.team_2.players[0].id);
  });

  it('đội thắng series là đội có tổng điểm hạng thấp nhất', () => {
    const room = buildOfflineRoom(buildInput(), accountsById);
    const ranking = room.matchSummary.ranking;
    assert.ok(ranking.winningTeamId);
    const winner = ranking.teamResults.find((team) => team.teamId === ranking.winningTeamId);
    const minPoints = Math.min(...ranking.teamResults.map((team) => team.totalPoints));
    assert.equal(winner.totalPoints, minPoints);
  });

  it('bỏ trống kèo và Tộc/Hệ vẫn hợp lệ', () => {
    const room = buildOfflineRoom(buildInput(), accountsById);
    assert.equal(room.bets.length, 0);
    assert.equal(room.betsLocked, false);
    assert.deepEqual(room.matchSummary.clanResults, []);
  });

  it('nhận kèo và Tộc/Hệ tùy chọn', () => {
    const room = buildOfflineRoom(
      buildInput({
        bets: [{ displayName: 'Beta', userId: 'user-b', teamId: 'team_2' }],
        clanResults: [{ rollNumber: 1, clanIds: ['clan-a', 'clan-b'] }],
      }),
      accountsById
    );
    assert.equal(room.bets.length, 1);
    assert.equal(room.bets[0].teamId, 'team_2');
    assert.equal(room.bets[0].playerId, 'user-b');
    assert.equal(room.betsLocked, true);
    assert.equal(room.matchSummary.clanResults.length, 1);
    assert.deepEqual(room.matchSummary.clanResults[0].clanIds, ['clan-a', 'clan-b']);
  });

  it('dựng được 4 đội 2vs2vs2vs2 bằng cùng engine xếp hạng', () => {
    const teams = makeTeams(4);
    const room = buildOfflineRoom(buildInput({ teams }), accountsById);

    assert.equal(Object.keys(room.teams).length, 4);
    assert.equal(room.config.numCaptains, 4);
    assert.equal(room.config.teamColors.length, 4);
    assert.equal(room.matchSummary.teams.length, 4);
    assert.equal(room.matchSummary.ranking.teamResults.length, 4);
    assert.equal(room.matchSummary.ranking.playerResults.length, 8);
  });

  it('từ chối thiếu thứ hạng, trùng mã người chơi và kèo sai đội', () => {
    const teams = makeTeams(2);
    assert.throws(
      () =>
        buildOfflineRoom(
          buildInput({
            teams,
            ranking: [
              { roundNumber: 1, playerKeys: ['t1p1', 't1p2'] },
              { roundNumber: 2, playerKeys: ['t1p1', 't1p2', 't2p1', 't2p2'] },
              { roundNumber: 3, playerKeys: ['t1p1', 't1p2', 't2p1', 't2p2'] },
            ],
          }),
          accountsById
        ),
      /đủ thứ hạng/
    );

    const duplicateKeys = makeTeams(2);
    duplicateKeys[1].players[0].key = duplicateKeys[0].players[0].key;
    assert.throws(
      () => buildOfflineRoom(buildInput({ teams: duplicateKeys }), accountsById),
      /Mã người chơi bị trùng/
    );

    assert.throws(
      () =>
        buildOfflineRoom(
          buildInput({ teams, bets: [{ displayName: 'Beta', teamId: 'team_9' }] }),
          accountsById
        ),
      /đội không hợp lệ/
    );
  });

  it('từ chối tài khoản không tồn tại hoặc xuất hiện ở hai đội', () => {
    const missing = makeTeams(2);
    missing[0].players[0].userId = 'user-missing';
    assert.throws(
      () => buildOfflineRoom(buildInput({ teams: missing }), accountsById),
      /Không tìm thấy tài khoản/
    );

    const duplicated = makeTeams(2);
    duplicated[1].players[0].userId = 'user-a';
    duplicated[1].players[0].displayName = 'Alpha clone';
    assert.throws(
      () => buildOfflineRoom(buildInput({ teams: duplicated }), accountsById),
      /xuất hiện ở nhiều đội/
    );
  });

  it('admin sửa ranking không reset ngày trận đã chốt', async () => {
    const room = buildOfflineRoom(buildInput(), accountsById);
    room._id = 'offline-room-id';
    const oldFinalizedAt = room.matchSummary.ranking.finalizedAt;
    const oldLockedAt = room.matchSummary.ranking.matches[0].lockedAt;
    const ids = room.allPlayers.map((player) => player.id);

    const service = new AdminService();
    let savedRanking = null;
    service.roomRepository = {
      findFinishedRoomById: async () => room,
      updateRanking: async (_id, ranking) => {
        savedRanking = ranking;
        return true;
      },
    };

    const ranking = await service.updateHistoricalRanking('offline-room-id', 1, [...ids].reverse());
    const updatedRound = savedRanking.matches.find((match) => match.roundNumber === 1);

    assert.equal(ranking.finalizedAt, oldFinalizedAt);
    assert.equal(updatedRound.lockedAt, oldLockedAt);
    assert.notEqual(updatedRound.updatedAt, oldLockedAt);
  });

  it('chấp nhận đội 1 người khi thể thức Đơn và đóng băng luật kèo/chia tiền', () => {
    // Mẫu % của Đơn cố định 8 hạng nên trận Đơn phải đủ 8 đội một người.
    const solo = Array.from({ length: 8 }, (_, index) => ({
      name: `Ô ${index + 1}`,
      players: [{ key: `s${index + 1}`, displayName: `Solo ${index + 1}`, score: 20 - index }],
    }));
    const keys = solo.map((team) => team.players[0].key);
    const shares = [0, 0, 5, 10, 15, 20, 25, 25];
    const room = buildOfflineRoom(
      buildInput({
        teams: solo,
        teamFormat: 'SOLO',
        ranking: [1, 2, 3].map((roundNumber) => ({ roundNumber, playerKeys: [...keys].reverse() })),
        betRules: { SOLO: { ...defaultBetRulesByFormat().SOLO, handicapFactor: 0 } },
        paymentRules: { SOLO: { ...defaultPaymentRulesByFormat().SOLO, rankShares: shares } },
      }),
      accountsById
    );

    assert.equal(room.config.teamFormat, 'SOLO');
    assert.equal(room.config.betRules.SOLO.handicapFactor, 0);
    assert.deepEqual(room.matchSummary.ranking.paymentRules.rankShares, shares);
    assert.equal(room.matchSummary.ranking.betRules.handicapFactor, 0);
    assert.equal(
      settlementFromSeries({
        ranking: room.matchSummary.ranking,
        teams: Object.values(room.teams).map((team) => ({
          id: team.id,
          name: team.name,
          totalScore: team.totalScore,
        })),
        config: room.config,
      }).rulesSource,
      'SNAPSHOT'
    );

    // % không đủ 100 thì dùng mặc định thể thức, bản tính mới không lệch luật đã lưu.
    const broken = buildOfflineRoom(
      buildInput({
        teams: solo,
        teamFormat: 'SOLO',
        ranking: [1, 2, 3].map((roundNumber) => ({ roundNumber, playerKeys: keys })),
        paymentRules: { SOLO: { ...defaultPaymentRulesByFormat().SOLO, rankShares: [0, 0, 0, 0, 0, 0, 0, 50] } },
      }),
      accountsById
    );
    assert.deepEqual(
      broken.matchSummary.ranking.paymentRules.rankShares,
      defaultPaymentRulesByFormat().SOLO.rankShares
    );

    // Không khai báo thể thức thì vẫn là chặn 2 người/đội như trận cũ.
    assert.throws(
      () => buildOfflineRoom(buildInput({ teams: solo }), accountsById),
      /cần ít nhất 2 người chơi/
    );
  });
});
