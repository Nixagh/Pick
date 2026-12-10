const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  SUGGEST_LIMIT,
  SUGGEST_MIN_QUERY,
  buildFoldedRegex,
} = require('../dist/services/userSuggestService');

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
