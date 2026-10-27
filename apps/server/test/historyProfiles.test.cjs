const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  applyCurrentHistoryProfiles,
  collectHistoryProfileIds,
} = require('../dist/services/historyProfiles');

describe('hồ sơ hiện tại trong lịch sử trận đấu', () => {
  it('lấy tên và avatar mới nhất trên các bản sao, nhưng giữ nguyên điểm snapshot', () => {
    const room = {
      hostId: 'user-a',
      hostDisplayName: 'Tên cũ',
      allPlayers: [
        { id: 'player-a', userId: 'user-a', displayName: 'Tên cũ', avatarUrl: 'old.png', score: 7.5 },
        { id: 'manual-a', displayName: 'Người nhập tay', avatarUrl: 'manual.png', score: 12 },
      ],
      teams: {
        team_1: {
          players: [
            { id: 'player-a', userId: 'user-a', displayName: 'Tên cũ', avatarUrl: 'old.png', score: 7.5 },
          ],
        },
      },
      bets: [{ playerId: 'player-a', displayName: 'Tên cũ', avatarUrl: 'old.png', teamId: 'team_1' }],
      matchSummary: {
        teams: [{ players: [{ id: 'player-a', userId: 'user-a', displayName: 'Tên cũ', score: 7.5 }] }],
        ranking: {
          playerResults: [
            { playerId: 'player-a', userId: 'user-a', displayName: 'Tên cũ', avatarUrl: 'old.png', totalPoints: 55 },
          ],
        },
      },
    };

    const refreshed = applyCurrentHistoryProfiles(room, [
      { id: 'user-a', displayName: 'Tên mới', avatarUrl: 'new.png' },
    ]);
    const updated = refreshed.allPlayers[0];
    assert.equal(refreshed.hostDisplayName, 'Tên mới');
    assert.equal(updated.score, 7.5);
    assert.equal(refreshed.allPlayers[0].displayName, 'Tên mới');
    assert.equal(refreshed.allPlayers[0].avatarUrl, 'new.png');
    assert.equal(refreshed.teams.team_1.players[0].displayName, 'Tên mới');
    assert.equal(refreshed.bets[0].displayName, 'Tên mới');
    assert.equal(refreshed.matchSummary.ranking.playerResults[0].avatarUrl, 'new.png');
    assert.equal(refreshed.matchSummary.ranking.playerResults[0].totalPoints, 55);
    assert.equal(refreshed.allPlayers[1].displayName, 'Người nhập tay');
    assert.equal(refreshed.allPlayers[1].avatarUrl, 'manual.png');
  });

  it('xóa avatar cũ khi tài khoản hiện tại không còn avatar', () => {
    const refreshed = applyCurrentHistoryProfiles(
      { allPlayers: [{ userId: 'user-a', displayName: 'Cũ', avatarUrl: 'old.png' }] },
      [{ id: 'user-a', displayName: 'Mới' }]
    );

    assert.equal(refreshed.allPlayers[0].displayName, 'Mới');
    assert.equal(Object.hasOwn(refreshed.allPlayers[0], 'avatarUrl'), false);
  });

  it('thu thập danh tính tài khoản từ host, người chơi và kết quả xếp hạng', () => {
    const ids = collectHistoryProfileIds({
      hostId: 'user-a',
      allPlayers: [{ userId: 'user-b' }],
      matchSummary: { ranking: { playerResults: [{ userId: 'user-c' }] } },
    });

    assert.deepEqual(new Set(ids), new Set(['user-a', 'user-b', 'user-c']));
  });
});
