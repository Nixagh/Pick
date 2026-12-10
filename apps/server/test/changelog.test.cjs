const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  countChangelogPoints,
  formatChangelogDate,
  parseChangelogInline,
  parseChangelogMarkdown,
  sortChangelogEntries,
} = require('@banpick/shared');

describe('nội tuyến markdown của tab cập nhật', () => {
  it('tách chữ đậm và code', () => {
    assert.deepEqual(
      parseChangelogInline('Thêm tab **Change Log** với `/changelog`'),
      [
        { text: 'Thêm tab ' },
        { text: 'Change Log', bold: true },
        { text: ' với ' },
        { text: '/changelog', code: true },
      ],
    );
  });

  it('chuỗi không có ký hiệu đặc biệt trả một đoạn', () => {
    assert.deepEqual(parseChangelogInline('chữ thường'), [{ text: 'chữ thường' }]);
  });

  it('cặp ký hiệu lộn xộn không bị nuốt chữ', () => {
    assert.deepEqual(parseChangelogInline('a * b ` c'), [{ text: 'a * b ` c' }]);
  });

  it('đổi ngày sang dd/MM/yyyy và giữ nguyên chuỗi lạ', () => {
    assert.equal(formatChangelogDate('2026-12-10'), '10/12/2026');
    assert.equal(formatChangelogDate(' 2026-12-10 '), '10/12/2026');
    assert.equal(formatChangelogDate('v4'), 'v4');
    assert.equal(formatChangelogDate('2026-13-45'), '2026-13-45');
  });

  it('xếp mốc mới nhất lên trước, ngày bằng nhau lấy id', () => {
    const sorted = sortChangelogEntries([
      { id: 'b', title: 'B', date: '2026-11-01', file: 'b.md' },
      { id: 'z', title: 'Z', date: '2026-12-10', file: 'z.md' },
      { id: 'a', title: 'A', date: '2026-11-01', file: 'a.md' },
    ]);
    assert.deepEqual(sorted.map((e) => e.id), ['z', 'a', 'b']);
  });

  it('gạch đầu dòng liên tiếp thành một khối', () => {
    const blocks = parseChangelogMarkdown(['- một', '- hai', '', '- ba'].join('\n'));
    assert.deepEqual(
      blocks.map((b) => b.kind),
      ['bullets', 'bullets'],
    );
    assert.equal(blocks[0].items.length, 2);
    assert.equal(blocks[1].items.length, 1);
  });

  it('đọc nhóm, bước, ghi chú và bỏ tiêu đề cấp một', () => {
    const blocks = parseChangelogMarkdown(
      ['# Bảng cập nhật', '', '## Mới', '- thêm tab', '', '1. mở trang', '2) bấm nút', '', '> bản tính tham khảo'].join('\n'),
    );
    assert.deepEqual(
      blocks.map((b) => b.kind),
      ['group', 'bullets', 'steps', 'note'],
    );
    assert.equal(blocks[0].title, 'Mới');
    assert.equal(blocks[2].items.length, 2);
    assert.deepEqual(blocks[3].segments, [{ text: 'bản tính tham khảo' }]);
  });

  it('bước xen kẽ gạch đầu dòng cắt thành hai khối', () => {
    const blocks = parseChangelogMarkdown(['- a', '1. b', '- c'].join('\n'));
    assert.deepEqual(
      blocks.map((b) => b.kind),
      ['bullets', 'steps', 'bullets'],
    );
  });

  it('dòng lạ thành đoạn văn chứ không bỏ', () => {
    const blocks = parseChangelogMarkdown('giới thiệu chung');
    assert.deepEqual(blocks, [{ kind: 'text', segments: [{ text: 'giới thiệu chung' }] }]);
  });

  it('chấp nhận CRLF và khoảng trắng đầu dòng', () => {
    const blocks = parseChangelogMarkdown('## Mới\r\n   - thêm tab\r\n');
    assert.equal(blocks[0].title, 'Mới');
    assert.equal(blocks[1].items.length, 1);
  });

  it('không render HTML — thẻ lạ nằm nguyên trong chữ', () => {
    const blocks = parseChangelogMarkdown('- <img src=x onerror=alert(1)>');
    assert.equal(blocks[0].items[0][0].text, '<img src=x onerror=alert(1)>');
  });

  it('đếm số ý cho nhãn thẻ gập', () => {
    const blocks = parseChangelogMarkdown(['- a', '- b', '', '1. c', '', '> ghi chú'].join('\n'));
    assert.equal(countChangelogPoints(blocks), 3);
    assert.equal(countChangelogPoints([]), 0);
  });
});
