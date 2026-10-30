const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  LeaderboardSourceCache,
} = require('../dist/services/leaderboard/sourceCache');

describe('LeaderboardSourceCache', () => {
  it('cache hit trong TTL, hết TTL thì tải lại và invalidate xóa cache', async () => {
    let now = 1_000;
    let roomLoads = 0;
    let userLoads = 0;
    const cache = new LeaderboardSourceCache(
      async () => {
        roomLoads += 1;
        return [{ code: 'ROOM' }];
      },
      async () => {
        userLoads += 1;
        return [{ id: 'USER' }];
      },
      60_000,
      () => now
    );

    const first = await cache.get();
    const second = await cache.get();
    assert.equal(roomLoads, 1);
    assert.equal(userLoads, 1);
    assert.equal(first, second);
    assert.deepEqual(first.rooms, [{ code: 'ROOM' }]);

    now += 60_001;
    await cache.get();
    assert.equal(roomLoads, 2);
    assert.equal(userLoads, 2);

    cache.invalidate();
    await cache.get();
    assert.equal(roomLoads, 3);
  });

  it('gộp request đồng thời và không cache kết quả của lần tải bị invalidate', async () => {
    let resolveRooms;
    let resolveUsers;
    let roomLoads = 0;
    const cache = new LeaderboardSourceCache(
      () => {
        roomLoads += 1;
        return new Promise((resolve) => {
          resolveRooms = resolve;
        });
      },
      () =>
        new Promise((resolve) => {
          resolveUsers = resolve;
        })
    );

    const first = cache.get();
    const second = cache.get();
    assert.equal(roomLoads, 1);

    cache.invalidate();
    resolveRooms([{ code: 'OLD' }]);
    resolveUsers([{ id: 'OLD_USER' }]);
    await Promise.all([first, second]);

    // Lần tải cũ không được ghi vào cache sau invalidate.
    let resolveRooms2;
    let resolveUsers2;
    const third = cache.get();
    assert.equal(roomLoads, 2);
    resolveRooms2 = resolveRooms;
    resolveUsers2 = resolveUsers;
    resolveRooms2([{ code: 'NEW' }]);
    resolveUsers2([{ id: 'NEW_USER' }]);
    const loaded = await third;
    assert.deepEqual(loaded.rooms, [{ code: 'NEW' }]);
  });
});
