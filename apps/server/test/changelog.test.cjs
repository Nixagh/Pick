const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  compareAppVersions,
  countChangelogPoints,
  formatAppVersion,
  formatChangelogDate,
  parseAppVersion,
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

  it('nhãn trục đứng trước tên nhóm bị tách khỏi tiêu đề hiển thị', () => {
    const blocks = parseChangelogMarkdown(['## Giao diện · Mới', '- đổi header', '', '## Chức năng · Sửa', '- sửa kèo'].join('\n'));
    assert.deepEqual(
      blocks.map((b) => [b.kind, b.title, b.track]),
      [['group', 'Mới', 'ui'], ['bullets', undefined, undefined], ['group', 'Sửa', 'func'], ['bullets', undefined, undefined]],
    );
  });

  it('nhóm không có nhãn mặc định là chức năng, nhãn đứng một mình vẫn lấy được tên', () => {
    assert.deepEqual(parseChangelogMarkdown('## Cải tiến')[0], { kind: 'group', title: 'Cải tiến', track: 'func' });
    assert.deepEqual(parseChangelogMarkdown('## Giao diện')[0], { kind: 'group', title: 'Giao diện', track: 'ui' });
    // Route /changelog/v1.5.1 có dấu chấm nhưng không phải tiêu đề nhóm.
    assert.deepEqual(parseChangelogMarkdown('mở /changelog/v1.5.1')[0].kind, 'text');
  });

  it('đếm số ý cho nhãn thẻ gập', () => {
    const blocks = parseChangelogMarkdown(['- a', '- b', '', '1. c', '', '> ghi chú'].join('\n'));
    assert.equal(countChangelogPoints(blocks), 3);
    assert.equal(countChangelogPoints([]), 0);
  });
});

describe('số phiên bản của app', () => {
  it('đọc version có hoặc không có chữ v', () => {
    assert.deepEqual(parseAppVersion('v1.4.0'), { major: 1, minor: 4, patch: 0 });
    assert.deepEqual(parseAppVersion(' 1.15.10 '), { major: 1, minor: 15, patch: 10 });
    assert.equal(parseAppVersion('v1.4'), null);
    assert.equal(parseAppVersion('1.4.0-beta'), null);
    assert.equal(parseAppVersion(''), null);
    assert.equal(parseAppVersion(undefined), null);
  });

  it('semver quyết định thứ tự, bản vá sau ngày cũ hơn vẫn thắng', () => {
    assert.ok(compareAppVersions('v1.3.1', 'v1.3.0') > 0);
    assert.ok(compareAppVersions('v1.4.0', 'v1.10.0') < 0);
    assert.equal(compareAppVersions('v1.4.0', '1.4.0'), 0);
    // Chuỗi rác không được làm đảo danh sách: coi như bằng nhau rồi dựa vào ngày.
    assert.equal(compareAppVersions('n/a', 'v1.0.0'), 0);
    assert.equal(compareAppVersions(undefined, 'v1.0.0'), 0);
  });

  it('version thắng ngày khi xếp mốc', () => {
    const sorted = sortChangelogEntries([
      { id: 'x', title: 'X', date: '2026-12-20', file: 'x.md', version: 'v1.2.0' },
      { id: 'y', title: 'Y', date: '2026-11-01', file: 'y.md', version: 'v1.3.0' },
      { id: 'z', title: 'Z', date: '2026-12-31', file: 'z.md' },
    ]);
    assert.deepEqual(sorted.map((e) => e.id), ['z', 'y', 'x']);
  });

  it('giữ nguyên nhãn version không theo semver', () => {
    assert.equal(formatAppVersion('1.4.0'), 'v1.4.0');
    assert.equal(formatAppVersion('v1.4.0'), 'v1.4.0');
    assert.equal(formatAppVersion('beta'), 'beta');
    assert.equal(formatAppVersion(null), '');
  });
});

const CHANGELOG_DIR = path.resolve(__dirname, '..', '..', '..', 'apps', 'web', 'public', 'changelog');
const WEB_PKG_PATH = path.resolve(__dirname, '..', '..', '..', 'apps', 'web', 'package.json');
const isSafeMarkdown = (file) => /^[\w.-]+\.md$/.test(file) && fs.existsSync(path.join(CHANGELOG_DIR, file));

describe('dữ liệu changelog thật', () => {
  const index = JSON.parse(fs.readFileSync(path.join(CHANGELOG_DIR, 'index.json'), 'utf8'));
  const entries = index.entries;

  it('mọi mốc có version hợp lệ, duy nhất và đúng định dạng route', () => {
    assert.ok(Array.isArray(entries) && entries.length > 0);
    const seen = new Set();
    for (const entry of entries) {
      assert.ok(parseAppVersion(entry.version), `${entry.id} thiếu version hợp lệ`);
      assert.ok(!seen.has(entry.version), `trùng version ${entry.version}`);
      assert.ok(/^[\w.-]+$/.test(entry.version), `version ${entry.version} không đặt được trên URL`);
      seen.add(entry.version);
    }
  });

  it('tệp nội dung của mọi mốc tồn tại và route không trùng tệp tĩnh', () => {
    for (const entry of entries) {
      assert.ok(isSafeMarkdown(entry.file), `${entry.id} trỏ tệp sai: ${entry.file}`);
      // express.static ưu tiên tệp thật, nên /changelog/<version> chết nếu trùng tên một tệp.
      assert.equal(fs.existsSync(path.join(CHANGELOG_DIR, entry.version)), false, `tệp chặn route ${entry.version}`);
    }
  });

  it('danh sách trong tệp đã xếp đúng thứ tự hiển thị', () => {
    assert.deepEqual(sortChangelogEntries(entries).map((e) => e.id), entries.map((e) => e.id));
  });

  it('version cao nhất khớp package.json của web để header không nói dối', () => {
    const newest = sortChangelogEntries(entries)[0];
    const pkg = JSON.parse(fs.readFileSync(WEB_PKG_PATH, 'utf8'));
    assert.equal(newest.version, `v${pkg.version}`);
  });
});
