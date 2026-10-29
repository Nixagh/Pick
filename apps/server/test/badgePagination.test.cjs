const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { BadgeDefinitionModel } = require('../dist/models/BadgeDefinition.model');
const { BadgeRepository } = require('../dist/repositories/BadgeRepository');

const withPaginationStubs = async (total, run) => {
  const originals = {
    countDocuments: BadgeDefinitionModel.countDocuments,
    find: BadgeDefinitionModel.find,
  };
  const captured = { skip: null, limit: null, sort: null };

  BadgeDefinitionModel.countDocuments = async () => total;
  BadgeDefinitionModel.find = () => {
    const query = {
      sort(value) {
        captured.sort = value;
        return query;
      },
      skip(value) {
        captured.skip = value;
        return query;
      },
      limit(value) {
        captured.limit = value;
        return Promise.resolve([{ code: 'MATCHES_10' }]);
      },
    };
    return query;
  };

  try {
    await run(captured);
  } finally {
    BadgeDefinitionModel.countDocuments = originals.countDocuments;
    BadgeDefinitionModel.find = originals.find;
  }
};

describe('admin badge pagination', () => {
  it('tính totalPages và kẹp page vượt quá về trang cuối', async () => {
    await withPaginationStubs(23, async (captured) => {
      const repository = new BadgeRepository();

      const page2 = await repository.listDefinitionsPaginated(2, 10);
      assert.equal(page2.total, 23);
      assert.equal(page2.page, 2);
      assert.equal(page2.totalPages, 3);
      assert.equal(page2.definitions.length, 1);
      assert.equal(captured.skip, 10);
      assert.equal(captured.limit, 10);
      assert.deepEqual(captured.sort, { sortOrder: 1, createdAt: 1 });

      const clamped = await repository.listDefinitionsPaginated(99, 10);
      assert.equal(clamped.page, 3);
      assert.equal(clamped.totalPages, 3);
      assert.equal(captured.skip, 20);
    });
  });

  it('kẹp limit trong khoảng 1..100 và page tối thiểu là 1', async () => {
    await withPaginationStubs(5, async (captured) => {
      const repository = new BadgeRepository();

      const huge = await repository.listDefinitionsPaginated(0, 500);
      assert.equal(huge.page, 1);
      assert.equal(huge.totalPages, 1);
      assert.equal(captured.skip, 0);
      assert.equal(captured.limit, 100);

      const negative = await repository.listDefinitionsPaginated(1, -5);
      assert.equal(negative.page, 1);
      assert.equal(negative.totalPages, 5);
      assert.equal(captured.limit, 1);
    });
  });
});
