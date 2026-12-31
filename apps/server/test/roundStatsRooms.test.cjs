const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  buildFinishedHistoryQuery,
  buildRoomsWithPvpIdQuery,
} = require('../dist/repositories/RoomRepository');

describe('danh sách phòng có pvpId cho Round statistics', () => {
  it('chỉ lấy phòng FINISHED có đợt mang pvpId chuỗi không rỗng (dùng $elemMatch cho mảng)', () => {
    const query = buildRoomsWithPvpIdQuery(null, '');
    assert.equal(query.status, 'FINISHED');
    assert.deepEqual(query['matchSummary.ranking.matches'], {
      $elemMatch: { pvpId: { $type: 'string', $ne: '' } },
    });
    assert.equal(query['matchSummary.ranking.matches.pvpId'], undefined);
    assert.equal(query.$or, undefined);
    assert.equal(query['matchSummary.finishedAt'], undefined);
  });

  it('áp cửa sổ mùa giống lịch sử trận, kể cả mùa mở vô hạn', () => {
    const bounded = buildRoomsWithPvpIdQuery({ start: 1000, end: 2000 });
    assert.deepEqual(bounded['matchSummary.finishedAt'], { $gte: 1000, $lt: 2000 });
    const open = buildRoomsWithPvpIdQuery({ start: 1000, end: Number.POSITIVE_INFINITY });
    assert.deepEqual(open['matchSummary.finishedAt'], { $gte: 1000 });
    assert.deepEqual(buildFinishedHistoryQuery(null), { status: 'FINISHED' });
  });

  it('tìm theo mã trận/tên đội/host và escape ký tự regex', () => {
    const query = buildRoomsWithPvpIdQuery(null, '  A+B(1)  ');
    assert.equal(query.$or.length, 4);
    const fields = query.$or.map((clause) => Object.keys(clause)[0]);
    assert.deepEqual(fields, ['code', 'config.team1Name', 'config.team2Name', 'hostDisplayName']);
    const rx = query.$or[0].code;
    assert.ok(rx instanceof RegExp);
    assert.equal(rx.flags, 'i');
    assert.equal(rx.source, 'A\\+B\\(1\\)');
    assert.ok(!rx.test('AXB'), 'ký tự đặc biệt không được hoạt động như regex');
    assert.ok(rx.test('mã A+B(1) xyz'));
  });

  it('từ khóa trống hoặc toàn khoảng trắng thì không thêm điều kiện $or', () => {
    assert.equal(buildRoomsWithPvpIdQuery(null, '   ').$or, undefined);
    assert.equal(buildRoomsWithPvpIdQuery(null, null).$or, undefined);
    assert.equal(buildRoomsWithPvpIdQuery().$or, undefined);
  });
});
