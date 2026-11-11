const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { buildIdleRoster, IDLE_ROSTER_LIMIT } = require('../dist/services/room/idleRoster');

describe('Danh sách người chưa vào phòng', () => {
  const accounts = [
    { id: 'u1', displayName: 'Một' },
    { id: 'u2', displayName: 'Hai' },
    { id: 'u3', displayName: 'Ba' },
  ];

  it('trừ theo userId và giữ những người chưa vào', () => {
    const roster = buildIdleRoster(accounts, [{ userId: 'u1', displayName: 'Một' }]);

    assert.equal(roster.total, 2);
    assert.deepEqual(roster.entries.map((entry) => entry.id), ['u2', 'u3']);
    assert.equal(roster.truncated, false);
  });

  it('so tên đã chuẩn hoá khi bản ghi phòng thiếu userId', () => {
    const roster = buildIdleRoster(accounts, [{ displayName: '  hAi ' }]);

    assert.deepEqual(roster.entries.map((entry) => entry.id), ['u1', 'u3']);
  });

  it('cắt theo limit và báo truncated', () => {
    const many = Array.from({ length: 10 }, (_, index) => ({
      id: `u${index}`,
      displayName: `Người ${index}`,
    }));
    const roster = buildIdleRoster(many, [], 4);

    assert.equal(roster.total, 10);
    assert.equal(roster.entries.length, 4);
    assert.equal(roster.truncated, true);
    assert.equal(IDLE_ROSTER_LIMIT, 300);
  });

  it('userId lặp lại trong phòng không làm lệch phép trừ', () => {
    const roster = buildIdleRoster(accounts, [{ userId: 'u1' }, { userId: 'u1', displayName: 'Một' }]);

    assert.equal(roster.total, 2);
  });
});
