const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { CreateBadgeSchema } = require('../dist/dtos/badge');
const { BadgeRepository } = require('../dist/repositories/BadgeRepository');
const { UserRepository } = require('../dist/repositories/UserRepository');
const { BadgeAwardModel } = require('../dist/models/BadgeAward.model');
const { mongoStore } = require('../dist/store/mongoStore');
const { badgeService } = require('../dist/services/badges/badgeService');
const { dataEvents, emitDataChanged } = require('../dist/services/dataEvents');
const { catalog } = require('../scripts/badge-catalog.cjs');
const { definitions: legacyDefinitions } = require('../scripts/seed-badge-definitions.cjs');

const baseDefinition = {
  code: 'LIVE_PROBE',
  name: 'Đương kim thử',
  description: '',
  iconType: 'GLYPH',
  iconValue: 'trophy',
  color: '#f59e0b',
  rarity: 'COMMON',
  awardMode: 'AUTO',
  rule: { type: 'THRESHOLD', metric: 'matches', comparator: 'GTE', value: 1 },
  grantLimit: null,
  tiePolicy: 'ALL_TIED',
  tieBreak: 'DISPLAY_NAME',
  active: true,
  sortOrder: 1,
};

const fakeLiveDefinition = {
  _id: '507f1f77bcf86cd799439011',
  code: 'LIVE_PROBE',
  name: 'Đương kim thử',
  description: '',
  iconType: 'GLYPH',
  iconValue: 'trophy',
  color: '#f59e0b',
  rarity: 'COMMON',
  awardMode: 'AUTO',
  tracking: 'LIVE',
  rule: baseDefinition.rule,
  grantLimit: null,
  tiePolicy: 'ALL_TIED',
  tieBreak: 'DISPLAY_NAME',
  active: true,
  sortOrder: 1,
  seasonId: 'ALL',
  createdAt: new Date(),
  updatedAt: new Date(),
};

const withStubs = async (stubs, run) => {
  const originals = stubs.map(({ target, key }) => ({ target, key, value: target[key] }));
  for (const { target, key, value } of stubs) target[key] = value;
  try {
    return await run();
  } finally {
    for (const { target, key, value } of originals) target[key] = value;
  }
};

describe('LIVE badge DTO', () => {
  it('mặc định là PERMANENT và nhận LIVE khi AUTO có rule', () => {
    const permanent = CreateBadgeSchema.parse({ ...baseDefinition });
    assert.equal(permanent.tracking, 'PERMANENT');

    const live = CreateBadgeSchema.parse({ ...baseDefinition, tracking: 'LIVE' });
    assert.equal(live.tracking, 'LIVE');
  });

  it('chặn LIVE khi trao tay hoặc thiếu rule', () => {
    const manual = CreateBadgeSchema.safeParse({
      ...baseDefinition,
      tracking: 'LIVE',
      awardMode: 'MANUAL',
      rule: null,
    });
    assert.equal(manual.success, false);
    assert.ok(manual.error.issues.some((issue) => issue.path[0] === 'tracking'));

    const both = CreateBadgeSchema.safeParse({
      ...baseDefinition,
      tracking: 'LIVE',
      awardMode: 'BOTH',
    });
    assert.equal(both.success, false);

    const noRule = CreateBadgeSchema.safeParse({
      ...baseDefinition,
      tracking: 'LIVE',
      rule: null,
    });
    assert.equal(noRule.success, false);
    assert.ok(noRule.error.issues.some((issue) => issue.path[0] === 'rule'));
  });
});

describe('LIVE badge seeds', () => {
  it('5 huy hiệu mặc định đều là đương kim', () => {
    assert.equal(legacyDefinitions.length, 5);
    for (const definition of legacyDefinitions) {
      assert.equal(definition.tracking, 'LIVE', `${definition.code} phải LIVE`);
    }
  });

  it('catalogue production chỉ AVG_TOP3 là đương kim', () => {
    const liveCodes = catalog
      .filter((definition) => definition.tracking === 'LIVE')
      .map((definition) => definition.code);
    assert.deepEqual(liveCodes, ['AVG_TOP3']);
    for (const definition of catalog) {
      if (definition.code === 'AVG_TOP3') continue;
      assert.notEqual(definition.tracking, 'LIVE', `${definition.code} không được LIVE`);
    }
  });
});

describe('LIVE badge service', () => {
  it('luôn SYNC khi bấm tính lại, thu hồi cả award trao tay không còn giữ', async () => {
    const calls = [];
    const emitted = [];
    const onChanged = (scopes) => emitted.push(scopes);
    dataEvents.on('changed', onChanged);

    try {
      await withStubs(
        [
          {
            target: BadgeRepository.prototype,
            key: 'findDefinitionById',
            value: async () => fakeLiveDefinition,
          },
          {
            target: BadgeRepository.prototype,
            key: 'revokeAllAwardsNotIn',
            value: async (...args) => {
              calls.push(args);
              return 3;
            },
          },
          {
            target: BadgeRepository.prototype,
            key: 'revokeAutoAwardsNotIn',
            value: async () => {
              throw new Error('LIVE không được dùng revokeAutoAwardsNotIn');
            },
          },
          { target: UserRepository.prototype, key: 'findAccounts', value: async () => [] },
          { target: mongoStore, key: 'getAllFinishedRankings', value: async () => [] },
        ],
        async () => {
          const result = await badgeService.recalculate(
            fakeLiveDefinition._id,
            'ADD_ONLY',
            'TEST'
          );
          assert.equal(result.added, 0);
          assert.equal(result.revoked, 3);
          assert.equal(calls.length, 1);
          const [, , keepUserIds, actor, reason] = calls[0];
          assert.deepEqual(keepUserIds, []);
          assert.equal(actor, 'TEST');
          assert.match(reason, /đương kim/);
        }
      );
    } finally {
      dataEvents.off('changed', onChanged);
    }

    assert.deepEqual(emitted, [['leaderboard', 'account']]);
  });

  it('bật lại award cho người trở lại vị trí đương kim', async () => {
    const activated = [];
    const mmrDefinition = {
      ...fakeLiveDefinition,
      rule: { type: 'THRESHOLD', metric: 'mmr', comparator: 'GTE', value: 0 },
    };
    await withStubs(
      [
        {
          target: BadgeRepository.prototype,
          key: 'findDefinitionById',
          value: async () => mmrDefinition,
        },
        {
          target: BadgeRepository.prototype,
          key: 'activateAutoAward',
          value: async (...args) => {
            activated.push(args);
            return true;
          },
        },
        {
          target: BadgeRepository.prototype,
          key: 'insertAutoAwardIfMissing',
          value: async () => {
            throw new Error('LIVE phải dùng activateAutoAward');
          },
        },
        {
          target: BadgeRepository.prototype,
          key: 'revokeAllAwardsNotIn',
          value: async () => 0,
        },
        {
          target: UserRepository.prototype,
          key: 'findAccounts',
          value: async () => [
            {
              id: 'user-1',
              username: 'user1',
              displayName: 'Người chơi 1',
              score: 5,
            },
          ],
        },
        { target: mongoStore, key: 'getAllFinishedRankings', value: async () => [] },
      ],
      async () => {
        const result = await badgeService.recalculate(mmrDefinition._id, 'ADD_ONLY', 'TEST');
        assert.equal(result.added, 1);
        assert.equal(activated.length, 1);
        assert.equal(activated[0][1], 'user-1');
      }
    );
  });

  it('chặn trao tay và thu hồi tay với huy hiệu LIVE', async () => {
    await withStubs(
      [
        {
          target: BadgeRepository.prototype,
          key: 'findDefinitionById',
          value: async () => fakeLiveDefinition,
        },
      ],
      async () => {
        await assert.rejects(
          () => badgeService.grant(fakeLiveDefinition._id, { userId: 'user-1' }),
          /không hỗ trợ trao tay/
        );
        await assert.rejects(
          () => badgeService.revoke(fakeLiveDefinition._id, 'user-1'),
          /không thu hồi tay/
        );
      }
    );
  });

  it('recalculateLiveBadges chỉ đánh giá definition LIVE', async () => {
    const revokedCalls = [];
    await withStubs(
      [
        {
          target: BadgeRepository.prototype,
          key: 'listActiveDefinitions',
          value: async () => [
            fakeLiveDefinition,
            { ...fakeLiveDefinition, code: 'PERMANENT_PROBE', tracking: 'PERMANENT' },
          ],
        },
        {
          target: BadgeRepository.prototype,
          key: 'revokeAllAwardsNotIn',
          value: async (...args) => {
            revokedCalls.push(args);
            return 0;
          },
        },
        {
          target: BadgeRepository.prototype,
          key: 'revokeAutoAwardsNotIn',
          value: async () => 0,
        },
        { target: UserRepository.prototype, key: 'findAccounts', value: async () => [] },
        { target: mongoStore, key: 'getAllFinishedRankings', value: async () => [] },
      ],
      async () => {
        const result = await badgeService.recalculateLiveBadges('TEST');
        assert.equal(result.definitions, 1);
        assert.equal(revokedCalls.length, 1);
      }
    );
  });
});

describe('LIVE badge repository', () => {
  it('activateAutoAward không đụng award đang hiệu lực', async () => {
    const calls = [];
    await withStubs(
      [
        {
          target: BadgeAwardModel,
          key: 'updateOne',
          value: async (filter, update) => {
            calls.push({ filter, update });
            return { matchedCount: 1, modifiedCount: 0, upsertedCount: 0 };
          },
        },
      ],
      async () => {
        const repository = new BadgeRepository();
        const activated = await repository.activateAutoAward('MOST_WINS', 'user-1', 'ALL', 7);
        assert.equal(activated, false);
      }
    );
    assert.equal(calls.length, 1);
    assert.equal(calls[0].filter.revokedAt, null);
    assert.equal(calls[0].update.$setOnInsert, undefined);
  });

  it('activateAutoAward bật lại award đã thu hồi và ghi đè nguồn AUTO', async () => {
    const calls = [];
    await withStubs(
      [
        {
          target: BadgeAwardModel,
          key: 'updateOne',
          value: async (filter, update) => {
            calls.push({ filter, update });
            if (calls.length === 1) {
              return { matchedCount: 0, modifiedCount: 0, upsertedCount: 0 };
            }
            return { matchedCount: 1, modifiedCount: 1, upsertedCount: 0 };
          },
        },
      ],
      async () => {
        const repository = new BadgeRepository();
        const activated = await repository.activateAutoAward('MOST_WINS', 'user-1', 'ALL', 9);
        assert.equal(activated, true);
      }
    );
    assert.equal(calls.length, 2);
    const revive = calls[1];
    assert.equal(revive.update.$set.revokedAt, null);
    assert.equal(revive.update.$set.source, 'AUTO');
    assert.equal(revive.update.$set.metricValue, 9);
    assert.deepEqual(revive.update.$unset, { revokedBy: 1, revokeReason: 1 });
    assert.equal(revive.filter.revokedAt, undefined);
  });

  it('revokeAllAwardsNotIn thu hồi mọi nguồn, giữ nguyên người đang giữ', async () => {
    let captured = null;
    await withStubs(
      [
        {
          target: BadgeAwardModel,
          key: 'updateMany',
          value: async (filter, update) => {
            captured = { filter, update };
            return { modifiedCount: 2 };
          },
        },
      ],
      async () => {
        const repository = new BadgeRepository();
        const count = await repository.revokeAllAwardsNotIn(
          'most_wins',
          'ALL',
          ['user-1'],
          'SYSTEM',
          'Không còn là người giữ đương kim'
        );
        assert.equal(count, 2);
      }
    );

    assert.equal(captured.filter.badgeCode, 'MOST_WINS');
    assert.equal(captured.filter.seasonId, 'ALL');
    assert.equal(captured.filter.revokedAt, null);
    assert.equal(captured.filter.source, undefined);
    assert.deepEqual(captured.filter.userId, { $nin: ['user-1'] });
  });
});

describe('dataEvents', () => {
  it('chỉ phát khi có scope', () => {
    const received = [];
    const listener = (scopes) => received.push(scopes);
    dataEvents.on('changed', listener);
    try {
      emitDataChanged([]);
      emitDataChanged(['history']);
    } finally {
      dataEvents.off('changed', listener);
    }
    assert.deepEqual(received, [['history']]);
  });
});
