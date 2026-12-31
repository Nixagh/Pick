const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const { config } = require('../dist/config');
const {
  AVATAR_PUBLIC_PREFIX,
  deleteAvatarImage,
  isAvatarUrl,
  isValidAvatarValue,
  saveAvatarImage,
} = require('../dist/services/avatarStorage');
const { validateAvatarUrl } = require('../dist/services/room/players');

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(4)]);
const gif89 = Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'binary');
const gif87 = Buffer.from('GIF87a\x01\x00\x01\x00\x00\x00\x00;', 'binary');
const legacyDataUrl = 'data:image/png;base64,iVBORw0KGgo=';

const withTempDir = async (run) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'avatar-test-'));
  const previousDir = config.avatarUploadDir;
  const previousMax = config.avatarMaxFileBytes;
  config.avatarUploadDir = dir;
  try {
    return await run(dir);
  } finally {
    config.avatarUploadDir = previousDir;
    config.avatarMaxFileBytes = previousMax;
    await fs.rm(dir, { recursive: true, force: true });
  }
};

describe('kho lưu ảnh đại diện', () => {
  it('nhận PNG, JPEG, WebP, GIF87a/89a và ghi tệp đúng đuôi', async () => {
    await withTempDir(async (dir) => {
      const cases = [
        { data: png, mimeType: 'image/png', ext: '.png' },
        { data: jpeg, mimeType: 'image/jpeg', ext: '.jpg' },
        { data: webp, mimeType: 'image/webp', ext: '.webp' },
        { data: gif89, mimeType: 'image/gif', ext: '.gif' },
        { data: gif87, mimeType: 'image/gif', ext: '.gif' },
      ];
      for (const item of cases) {
        const url = await saveAvatarImage({ data: item.data, mimeType: item.mimeType });
        assert.ok(url.startsWith(AVATAR_PUBLIC_PREFIX), `${item.mimeType} trả URL đúng tiền tố`);
        assert.ok(url.endsWith(item.ext), `${item.mimeType} đúng đuôi tệp`);
        assert.equal(isAvatarUrl(url), true);
        const stat = await fs.stat(path.join(dir, path.basename(url)));
        assert.equal(stat.size, item.data.length);
      }
    });
  });

  it('từ chối tệp rỗng, định dạng lạ và nội dung không khớp magic bytes', async () => {
    await withTempDir(async () => {
      await assert.rejects(
        () => saveAvatarImage({ data: Buffer.alloc(0), mimeType: 'image/png' }),
        /rỗng hoặc không hợp lệ/
      );
      await assert.rejects(
        () => saveAvatarImage({ data: png, mimeType: 'image/svg+xml' }),
        /Chỉ nhận ảnh PNG, JPEG, WebP hoặc GIF/
      );
      await assert.rejects(
        () => saveAvatarImage({ data: Buffer.from('<svg></svg>'), mimeType: 'image/gif' }),
        /không khớp định dạng ảnh/
      );
      await assert.rejects(
        () => saveAvatarImage({ data: Buffer.from('GIF88a1234'), mimeType: 'image/gif' }),
        /không khớp định dạng ảnh/
      );
    });
  });

  it('từ chối tệp vượt trần dung lượng', async () => {
    await withTempDir(async () => {
      config.avatarMaxFileBytes = png.length;
      const big = Buffer.concat([png, Buffer.alloc(8)]);
      await assert.rejects(
        () => saveAvatarImage({ data: big, mimeType: 'image/png' }),
        /vượt quá giới hạn/
      );
    });
  });

  it('đổi ảnh thì xóa được tệp cũ, không đụng chuỗi khác', async () => {
    await withTempDir(async (dir) => {
      const url = await saveAvatarImage({ data: gif89, mimeType: 'image/gif' });
      await deleteAvatarImage(url);
      await assert.rejects(() => fs.stat(path.join(dir, path.basename(url))), /ENOENT/);

      // Không nằm trong /media/avatars thì bỏ qua, và xóa lần hai không ném lỗi.
      await deleteAvatarImage(legacyDataUrl);
      await deleteAvatarImage('https://example.com/a.png');
      await deleteAvatarImage(url);
      await deleteAvatarImage(undefined);
    });
  });
});

describe('giá trị avatar hợp lệ', () => {
  it('nhận URL file mới lẫn data URL base64 cũ', () => {
    assert.equal(isValidAvatarValue('/media/avatars/123-abc.gif'), true);
    assert.equal(isValidAvatarValue('/media/avatars/123-abc.jpg'), true);
    assert.equal(isValidAvatarValue(legacyDataUrl), true);
  });

  it('từ chối đường dẫn thoát thư mục và nguồn ngoài', () => {
    assert.equal(isValidAvatarValue('/media/avatars/../secret.png'), false);
    assert.equal(isValidAvatarValue('/media/avatars/a.svg'), false);
    assert.equal(isValidAvatarValue('/media/badges/a.png'), false);
    assert.equal(isValidAvatarValue('https://example.com/other.png'), false);
    assert.equal(isValidAvatarValue('javascript:alert(1)'), false);
    assert.equal(isValidAvatarValue(`data:image/png;base64,${'A'.repeat(200_001)}`), false);
  });

  it('validateAvatarUrl trong phòng nhận cả hai dạng và giữ chuỗi rỗng', () => {
    assert.equal(validateAvatarUrl(''), '');
    assert.equal(validateAvatarUrl('/media/avatars/123-abc.gif'), '/media/avatars/123-abc.gif');
    assert.equal(validateAvatarUrl(legacyDataUrl), legacyDataUrl);
    assert.throws(() => validateAvatarUrl('/media/avatars/../x.png'), /không hợp lệ/);
    assert.throws(() => validateAvatarUrl('https://example.com/other.png'), /không hợp lệ/);
  });
});
