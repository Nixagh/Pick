const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { QueryCache } = require('@banpick/shared');

describe('shared QueryCache', () => {
  it('get/set/isFresh, invalidate theo prefix và clear', () => {
    const cache = new QueryCache();
    cache.set('leaderboard:1', { value: 1 });
    cache.set('leaderboard:2', { value: 2 });
    cache.set('history:1', { value: 3 });

    assert.deepEqual(cache.get('leaderboard:1').data, { value: 1 });
    assert.equal(cache.isFresh('leaderboard:1', 60_000), true);
    assert.equal(cache.isFresh('leaderboard:1', -1), false);

    cache.invalidate('leaderboard:');
    assert.equal(cache.get('leaderboard:1'), null);
    assert.equal(cache.get('leaderboard:2'), null);
    assert.deepEqual(cache.get('history:1').data, { value: 3 });

    cache.clear();
    assert.equal(cache.get('history:1'), null);
    assert.equal(cache.size(), 0);
  });

  it('gộp request đồng thời theo key', async () => {
    const cache = new QueryCache();
    let calls = 0;
    let resolveFetch;
    const fetcher = () => {
      calls += 1;
      return new Promise((resolve) => {
        resolveFetch = resolve;
      });
    };

    const first = cache.fetch('leaderboard:1', fetcher);
    const second = cache.fetch('leaderboard:1', fetcher);
    assert.equal(calls, 1);

    resolveFetch({ players: ['A'] });
    const [a, b] = await Promise.all([first, second]);
    assert.deepEqual(a.data, { players: ['A'] });
    assert.equal(b, a);
    assert.deepEqual(cache.get('leaderboard:1').data, { players: ['A'] });
  });

  it('invalidate/clear không để request đang bay ghi đè cache', async () => {
    const cache = new QueryCache();
    let resolveFetch;
    const fetcher = () =>
      new Promise((resolve) => {
        resolveFetch = resolve;
      });

    const pending = cache.fetch('leaderboard:1', fetcher);
    cache.invalidate('leaderboard:');
    resolveFetch({ data: 'old' });
    await pending;
    assert.equal(cache.get('leaderboard:1'), null);

    let resolveSecond;
    const second = cache.fetch('leaderboard:2', () =>
      new Promise((resolve) => {
        resolveSecond = resolve;
      })
    );
    cache.clear();
    resolveSecond({ data: 'old' });
    await second;
    assert.equal(cache.get('leaderboard:2'), null);
  });

  it('giữ tối đa maxEntries và loại key cũ nhất (LRU)', () => {
    const cache = new QueryCache({ maxEntries: 2 });
    cache.set('a', 1);
    cache.set('b', 2);
    cache.get('a'); // touch a
    cache.set('c', 3);

    assert.equal(cache.get('a').data, 1);
    assert.equal(cache.get('b'), null);
    assert.equal(cache.get('c').data, 3);
    assert.equal(cache.size(), 2);
  });
});
