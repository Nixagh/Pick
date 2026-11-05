const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ASSET_DIR = path.resolve(__dirname, '../assets/badges');
const BUILD_SCRIPT = path.resolve(__dirname, '../scripts/build-badge-icons.cjs');
const manifest = require('../scripts/badge-icons.json');
const { catalog } = require('../scripts/badge-catalog.cjs');
const { catalog: legacyCatalog } = require('../scripts/badge-legacy-catalog.cjs');

const allDefinitions = [...legacyCatalog, ...catalog];

describe('badge icon assets', () => {
  it('mọi huy hiệu trong catalogue có đúng một icon', () => {
    const codes = manifest.map((entry) => entry.code).sort();
    const expected = allDefinitions.map((definition) => definition.code).sort();
    assert.deepEqual(codes, expected);
    assert.equal(new Set(manifest.map((entry) => entry.assetUrl)).size, manifest.length);
  });

  it('file ảnh tồn tại, là SVG 64x64 và đủ nhẹ để hiển thị ở 14px', () => {
    for (const entry of manifest) {
      const file = path.join(ASSET_DIR, entry.file);
      assert.ok(fs.existsSync(file), `thiếu ${entry.file} — chạy npm run badges:assets`);
      const svg = fs.readFileSync(file, 'utf8');
      assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 64 64"/);
      assert.equal(svg.includes('{{'), false, `${entry.file} còn token màu chưa thay`);
      assert.ok(entry.bytes < 4096, `${entry.file} nặng ${entry.bytes} bytes, vượt 4KB`);
    }
  });

  it('catalogue và ảnh khớp nhau (mỗi icon trỏ tới file thật)', () => {
    for (const definition of allDefinitions) {
      const entry = manifest.find((item) => item.code === definition.code);
      assert.equal(definition.iconType, 'IMAGE', `${definition.code} chưa chuyển sang ảnh`);
      assert.equal(definition.iconValue, entry.assetUrl, `${definition.code} lệch iconValue`);
      assert.ok(fs.existsSync(path.join(ASSET_DIR, entry.file)));
    }
  });

  it('build --check không phát hiện ảnh lệch so với badge-art', () => {
    const output = execFileSync(process.execPath, [BUILD_SCRIPT, '--check'], { encoding: 'utf8' });
    assert.match(output, /icon khớp manifest/);
  });
});
