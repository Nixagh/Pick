const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { clanIdsForRound } = require('@banpick/shared');

describe('clanIdsForRound', () => {
  it('đội trưởng pick: chỉ trả clan đã chọn, bỏ qua pool quay và khử trùng', () => {
    const round = {
      rollNumber: 1,
      clanIds: ['warlock', 'knight', 'wizard', 'assassin', 'druid'],
      teamClanIds: ['warlock', 'knight', 'warlock'],
      rolledAt: 1,
    };
    assert.deepEqual(clanIdsForRound(round), ['warlock', 'knight']);
  });

  it('đội trưởng pick nhưng chưa chọn gì: không lộ pool quay', () => {
    const round = {
      rollNumber: 2,
      clanIds: ['warlock', 'knight'],
      teamClanIds: ['', ''],
      rolledAt: 1,
    };
    assert.deepEqual(clanIdsForRound(round), []);
  });

  it('host pick: trả đúng ba clan đã quay', () => {
    const round = { rollNumber: 3, clanIds: ['demon', 'mage', 'human'], rolledAt: 1 };
    assert.deepEqual(clanIdsForRound(round), ['demon', 'mage', 'human']);
  });

  it('bản ghi cũ chỉ có team1ClanId/team2ClanId: dùng hai clan đó', () => {
    const round = { rollNumber: 1, team1ClanId: 'elf', team2ClanId: 'orc', rolledAt: 1 };
    assert.deepEqual(clanIdsForRound(round), ['elf', 'orc']);
  });
});
