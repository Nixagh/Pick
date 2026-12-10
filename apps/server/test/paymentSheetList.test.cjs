const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  buildSheetListFilter,
  clampListQuery,
  deriveRoomCode,
  parseDateQuery,
  toListItem,
} = require('../dist/services/paymentSheetService');

const baseDoc = (over = {}) => ({
  shareCode: 'ABCDEFGHJKLMNPQRSTUVWXYZ23',
  ownerId: 'u1',
  title: 'Chia tiền QADUO1',
  createdAt: new Date('2026-12-10T03:00:00Z'),
  updatedAt: new Date('2026-12-10T04:00:00Z'),
  viewCount: 7,
  payload: {
    format: 'DUO',
    roomCode: 'QADUO1',
    pot: 1000000,
    betUnit: 50000,
    tiePolicy: 'STRICT_ORDER',
    rules: { rankShares: [0, 10, 30, 60] },
    teams: [{ teamName: 'Đội A', rank: 1, members: ['X', 'Y'] }],
    exceptions: [{ displayName: 'Mạnh', mode: 'AMOUNT', value: 50000, direction: 'IN' }],
    qr: 'data:image/png;base64,AAAA',
    ...over,
  },
});

describe('suy roomCode và kẹp phân trang', () => {
  it('viết hoa, cắt khoảng trắng, rỗng thì không có cột', () => {
    assert.equal(deriveRoomCode({ roomCode: ' qaDuO1 ' }), 'QADUO1');
    assert.equal(deriveRoomCode({ roomCode: '' }), undefined);
    assert.equal(deriveRoomCode({}), undefined);
    assert.equal(deriveRoomCode({ roomCode: 'X'.repeat(40) }), 'X'.repeat(16));
  });

  it('page/limit kẹp trong khoảng hợp lệ', () => {
    assert.deepEqual(clampListQuery({}), { page: 1, limit: 20 });
    assert.deepEqual(clampListQuery({ page: '0', limit: '9999' }), { page: 1, limit: 100 });
    assert.deepEqual(clampListQuery({ page: '-5', limit: 'abc' }), { page: 1, limit: 20 });
    assert.deepEqual(clampListQuery({ page: '3', limit: '5' }), { page: 3, limit: 5 });
  });
});

describe('chuỗi tìm kiếm của kho link chia sẻ', () => {
  it('rỗng thì không lọc', () => {
    assert.deepEqual(buildSheetListFilter(''), {});
    assert.deepEqual(buildSheetListFilter('   '), {});
    assert.deepEqual(buildSheetListFilter(undefined), {});
  });

  it('khớp mã trận hoặc tiêu đề, escape ký tự regex', () => {
    const filter = buildSheetListFilter('qa.duo');
    assert.equal(filter.$or.length, 2);
    assert.equal(filter.$or[0].title.$options, 'i');
    assert.equal(filter.$or[0].title.$regex, 'qa\\.duo');
    assert.equal(filter.$or[1].roomCode.$regex, 'qa\\.duo');
  });

  it('chuỗi ra ngày thì thêm điều kiện khoảng createdAt', () => {
    const filter = buildSheetListFilter('10/12/2026');
    assert.equal(filter.$or.length, 3);
    assert.equal(filter.$or[2].createdAt.$gte instanceof Date, true);
  });

  it('ngày kiểu iso, ngày/tháng/năm và tháng/năm đều ra khoảng', () => {
    const day = parseDateQuery('2026-12-10');
    assert.equal(day.from.getDate(), 10);
    assert.equal(day.to.getTime() - day.from.getTime(), 86_400_000);

    const vn = parseDateQuery('10/12/2026');
    assert.equal(vn.from.getFullYear(), 2026);
    assert.equal(vn.from.getMonth(), 11);
    assert.equal(vn.from.getDate(), 10);

    const short = parseDateQuery('1/2/26');
    assert.equal(short.from.getFullYear(), 2026);
    assert.equal(short.from.getMonth(), 1);

    const month = parseDateQuery('12/2026');
    assert.equal(month.from.getDate(), 1);
    assert.equal(month.from.getMonth(), 11);
    assert.equal(month.to.getMonth(), 0);
    assert.equal(month.to.getFullYear(), 2027);
  });

  it('từ không phải ngày, ngày ảo và mã trận đều trả null', () => {
    for (const raw of ['QADUO1', '2026', '12', '32/13/2026', '2026-02-30', '1/1/1900', 'abc']) {
      assert.equal(parseDateQuery(raw), null, `nhận cả "${raw}"`);
    }
  });
});

describe('dòng danh sách chỉ mang siêu dữ liệu', () => {
  it('đếm đội/ngoại lệ/có QR và gắn cờ theo người xem', () => {
    const row = toListItem(baseDoc(), 'u1');
    assert.equal(row.roomCode, 'QADUO1');
    assert.equal(row.teams, 1);
    assert.equal(row.exceptions, 1);
    assert.equal(row.hasQr, true);
    assert.equal(row.viewCount, 7);
    assert.equal(row.isMine, true);
    assert.equal(row.canEdit, true);
    assert.equal(row.ownerName, undefined);
    assert.equal('payload' in row, false);
    assert.equal('ownerId' in row, false);
    assert.equal('exceptionUserIds' in row, false);
  });

  it('người khác không sửa được, admin có tên chủ', () => {
    const row = toListItem(baseDoc(), 'u2', 'Nixagh');
    assert.equal(row.isMine, false);
    assert.equal(row.canEdit, false);
    assert.equal(row.ownerName, 'Nixagh');
  });

  it('actor admin bật canEdit cho mọi bảng vì route admin sửa hộ được', () => {
    const row = toListItem(baseDoc(), '', 'Nixagh', { adminActor: true });
    assert.equal(row.isMine, false);
    assert.equal(row.canEdit, true);
  });

  it('doc cũ chưa có cột roomCode thì suy lại từ payload', () => {
    const doc = baseDoc();
    delete doc.roomCode;
    assert.equal(toListItem(doc, 'u1').roomCode, 'QADUO1');
  });

  it('payload rác vẫn ra dòng an toàn, không nổ', () => {
    const doc = baseDoc({ teams: 'no', exceptions: [{ displayName: '' }], qr: 'http://x/y.png' });
    const row = toListItem(doc, 'u1');
    assert.equal(row.teams, 0);
    assert.equal(row.exceptions, 0);
    assert.equal(row.hasQr, false);
  });
});
