const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { resolveEffectiveMatchResult } = require('@banpick/shared');

describe('resolveEffectiveMatchResult', () => {
  it('ranking đã chốt thắng legacy khác đội', () => {
    assert.deepEqual(
      resolveEffectiveMatchResult({
        ranking: { finalized: true, winner: 'team_1' },
        winningTeamId: 'team_2',
      }),
      { state: 'WINNER', teamId: 'team_1', source: 'ranking' }
    );
  });

  it('ranking hòa thắng legacy winner', () => {
    assert.deepEqual(
      resolveEffectiveMatchResult({
        ranking: { finalizedAt: 123, winningTeamId: null },
        winningTeamId: 'team_2',
      }),
      { state: 'DRAW', source: 'ranking' }
    );
  });

  it('ranking chưa chốt không fallback legacy', () => {
    assert.deepEqual(
      resolveEffectiveMatchResult({
        ranking: { finalized: false, winner: 'team_1' },
        winningTeamId: 'team_2',
      }),
      { state: 'PENDING' }
    );
  });

  it('không có ranking thì dùng legacy team hoặc DRAW', () => {
    assert.deepEqual(
      resolveEffectiveMatchResult({ winningTeamId: 'team_2' }),
      { state: 'WINNER', teamId: 'team_2', source: 'legacy' }
    );
    assert.deepEqual(
      resolveEffectiveMatchResult({ winningTeamId: ' draw ' }),
      { state: 'DRAW', source: 'legacy' }
    );
    assert.deepEqual(resolveEffectiveMatchResult({ winningTeamId: null }), { state: 'NONE' });
  });

  it('suy ra winner duy nhất từ teamResults khi ranking chốt thiếu winner', () => {
    assert.deepEqual(
      resolveEffectiveMatchResult({
        ranking: {
          finalized: true,
          teamResults: [
            { teamId: 'team_1', totalPoints: 10 },
            { teamId: 'team_2', totalPoints: 14 },
          ],
        },
      }),
      { state: 'WINNER', teamId: 'team_1', source: 'ranking' }
    );
  });
});
