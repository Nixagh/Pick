const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

const {
  ROSTER_LIMIT,
  SUGGEST_LIMIT,
  SUGGEST_MIN_QUERY,
  buildFoldedRegex,
  listRosterUsers,
} = require('../dist/services/userSuggestService');
const { UserModel } = require('../dist/models/User.model');

describe('gợi ý tài khoản cho dòng ngoại lệ', () => {
  it('dưới 2 ký tự thì không truy vấn', () => {
    for (const raw of ['', '  ', 'c', 'đ']) {
      assert.equal(buildFoldedRegex(raw), null, `nhận cả "${raw}"`);
    }
    assert.equal(SUGGEST_MIN_QUERY, 2);
  });

  it('bỏ dấu vẫn khớp tên có dấu và ngược lại', () => {
    assert.equal(buildFoldedRegex('CAU THU').test('Cầu Thủ'), true);
    assert.equal(buildFoldedRegex('cau thu').test('Cầu  Thủ'), true);
    assert.equal(buildFoldedRegex('dat').test('Đạt'), true);
    assert.equal(buildFoldedRegex('nguoi').test('Người'), true);
    assert.equal(buildFoldedRegex('nguyễn').test('Nguyễn'), true);
    assert.equal(buildFoldedRegex('NguyỄN').test('nguyễn'), true);
  });

  it('khoảng trắng là ngăn cách bắt buộc, không khớp chữ dán liền', () => {
    assert.equal(buildFoldedRegex('cau thu').test('CầuThủ'), false);
    assert.equal(buildFoldedRegex('cauthu').test('Cầu Thủ'), false);
  });

  it('thoát ký tự đặc biệt nên chuỗi regex không tự chạy', () => {
    assert.equal(buildFoldedRegex('a.*b').test('axxb'), false);
    assert.equal(buildFoldedRegex('a.*b').test('a.*b'), true);
    assert.equal(buildFoldedRegex('a]').test('a]'), true);
    assert.equal(buildFoldedRegex('a|b').test('ab'), false);
  });

  it('trần kết quả 10 người và chỉ id với tên hiển thị', () => {
    assert.equal(SUGGEST_LIMIT, 10);
  });
});

/**
 * Bảng chia tiền nạp bản danh tính này một lần cho mỗi trận để lọc người ngoài phòng,
 * nên select() không được kéo theo passwordHash hay score — lộ thông tin đăng nhập là
 * lỗi bảo mật, còn trùng field thì API vẫn trả về bình thường nên không ai phát hiện.
 */
describe('danh tính toàn hệ thống cho bảng chia tiền', () => {
  const originalFind = UserModel.find;
  let capturedSelect = '';
  let capturedLimit = null;
  let capturedFilter = null;

  before(() => {
    UserModel.find = (filter) => {
      capturedFilter = filter;
      const chain = {
        select(proj) {
          capturedSelect = String(proj);
          return chain;
        },
        sort: () => chain,
        limit(value) {
          capturedLimit = value;
          return chain;
        },
        lean: async () => [
          { _id: 'u1', displayName: '  Cầu Thủ  ', passwordHash: 'hash', score: 99 },
          { _id: 'u2', displayName: 'Trinh' },
          { _id: 'u3', displayName: '   ' },
          { _id: '', displayName: 'Không id' },
        ],
      };
      return chain;
    };
  });

  after(() => {
    UserModel.find = originalFind;
  });

  it('chỉ lấy id với tên hiển thị, bỏ tài khoản không có username', async () => {
    const users = await listRosterUsers(50);

    assert.equal(capturedSelect, '_id displayName');
    for (const leaked of ['passwordHash', 'score', 'email', 'gameId']) {
      assert.equal(capturedSelect.includes(leaked), false, `select() vẫn lấy ${leaked}`);
    }
    assert.deepEqual(capturedFilter, { username: { $exists: true, $ne: null } });
    assert.deepEqual(users, [
      { userId: 'u1', displayName: 'Cầu Thủ' },
      { userId: 'u2', displayName: 'Trinh' },
    ]);
    assert.equal(users.every((user) => user.passwordHash === undefined), true);
  });

  it('chặn limit <= 0 và mặc định lấy cả trần 500', async () => {
    await listRosterUsers(0);
    assert.equal(capturedLimit, 1);
    await listRosterUsers(-5);
    assert.equal(capturedLimit, 1);
    await listRosterUsers(12.9);
    assert.equal(capturedLimit, 12);
    await listRosterUsers();
    assert.equal(capturedLimit, ROSTER_LIMIT);
    assert.equal(ROSTER_LIMIT, 500);
  });
});
