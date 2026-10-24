const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const XLSX = require('xlsx');

const { findBestNameMatch, parseExcelBuffer } = require('../dist/utils/excelParser');

function buildWorkbook(rows) {
  const workbook = XLSX.utils.book_new();
  const worksheet = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Players');
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
}

describe('excel parser', () => {
  it('đọc điểm hợp lệ, bỏ điểm không hợp lệ và bỏ dòng không có tên', () => {
    const buffer = buildWorkbook([
      { Name: 'Nguyễn Văn A', Score: 10 },
      { Name: 'Trần Bích', Score: '12.5' },
      { Name: 'Lê C', Score: 'không phải số' },
      { Name: '   ' },
    ]);

    const rows = parseExcelBuffer(buffer);

    assert.deepEqual(rows.map((row) => row.name), ['Nguyễn Văn A', 'Trần Bích', 'Lê C']);
    assert.equal(rows[0].score, 10);
    assert.equal(rows[1].score, 12.5);
    assert.equal(rows[2].score, undefined);
  });

  it('đọc được header tiếng Việt', () => {
    const buffer = buildWorkbook([{ 'Tên': 'Nguyễn Văn A', 'Điểm': 9 }]);

    assert.deepEqual(parseExcelBuffer(buffer), [{ name: 'Nguyễn Văn A', score: 9 }]);
  });

  it('khớp chính xác sau chuẩn hóa Unicode và khoảng trắng', () => {
    const players = [{ displayName: 'Nguyễn Văn Ánh', id: 'u1' }];
    const input = '  nguyễn   văn ánh '.normalize('NFD');

    const match = findBestNameMatch(input, players);

    assert.equal(match?.player.id, 'u1');
    assert.equal(match?.confidence, 100);
  });

  it('không khớp người khác khi chỉ trùng từ đầu', () => {
    const players = [{ displayName: 'Nguyễn Văn B', id: 'u2' }];

    assert.equal(findBestNameMatch('Nguyễn Văn A', players), null);
    assert.equal(findBestNameMatch('Nguyễn', players), null);
  });

  it('trả null khi có nhiều người cùng tên sau chuẩn hóa', () => {
    const players = [
      { displayName: 'An', id: 'u1' },
      { displayName: ' an ', id: 'u2' },
    ];

    assert.equal(findBestNameMatch('An', players), null);
  });
});
