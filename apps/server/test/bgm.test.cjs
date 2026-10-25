const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  normalizeAudioUpload,
  normalizeBgmRemoteUrl,
  normalizeBgmTrackName,
  parseBgmConfigUpdate,
} = require('../dist/services/bgm/bgmValidation');

const objectId = (char) => char.repeat(24);

describe('BGM validation', () => {
  it('chuẩn hóa tên bài nhạc và từ chối tên rỗng', () => {
    assert.equal(normalizeBgmTrackName('  Lobby   Theme  '), 'Lobby Theme');
    assert.equal(normalizeBgmTrackName('a'.repeat(120)).length, 80);
    assert.throws(() => normalizeBgmTrackName('   '), /không được để trống/);
    assert.throws(() => normalizeBgmTrackName(123), /không hợp lệ/);
  });

  it('chỉ chấp nhận URL http/https hợp lệ', () => {
    assert.equal(
      normalizeBgmRemoteUrl('https://cdn.example.com/a.mp3'),
      'https://cdn.example.com/a.mp3',
    );
    assert.equal(
      normalizeBgmRemoteUrl('http://cdn.example.com/a.mp3?x=1'),
      'http://cdn.example.com/a.mp3?x=1',
    );
    assert.throws(() => normalizeBgmRemoteUrl('ftp://cdn.example.com/a.mp3'), /http hoặc https/);
    assert.throws(() => normalizeBgmRemoteUrl('javascript:alert(1)'), /không hợp lệ|http hoặc https/);
    assert.throws(
      () => normalizeBgmRemoteUrl('https://user:pass@example.com/a.mp3'),
      /thông tin đăng nhập/,
    );
  });

  it('nhận diện tệp âm thanh theo phần mở rộng hoặc MIME', () => {
    assert.deepEqual(normalizeAudioUpload('song.MP3', ''), {
      extension: '.mp3',
      mimeType: 'application/octet-stream',
    });
    assert.deepEqual(normalizeAudioUpload('', 'audio/mpeg'), {
      extension: '.mp3',
      mimeType: 'audio/mpeg',
    });
    assert.deepEqual(normalizeAudioUpload('track.bin', 'audio/ogg'), {
      extension: '.ogg',
      mimeType: 'audio/ogg',
    });
    assert.equal(normalizeAudioUpload('../../evil.mp3', 'audio/mpeg').extension, '.mp3');
    assert.throws(() => normalizeAudioUpload('document.txt', 'text/plain'), /Định dạng tệp/);
  });

  it('làm sạch cấu hình slot, bỏ mã trùng và giữ thứ tự', () => {
    const parsed = parseBgmConfigUpdate({
      slots: {
        lobby: {
          mode: 'shuffle',
          trackIds: [objectId('a'), objectId('a'), objectId('b')],
        },
      },
    });

    assert.deepEqual(parsed, {
      lobby: { mode: 'shuffle', trackIds: [objectId('a'), objectId('b')] },
    });
  });

  it('từ chối cấu hình slot sai', () => {
    assert.throws(() => parseBgmConfigUpdate(null), /không hợp lệ/);
    assert.throws(() => parseBgmConfigUpdate({}), /Thiếu cấu hình slots/);
    assert.throws(
      () => parseBgmConfigUpdate({ slots: { lobby: { mode: 'loop', trackIds: [] } } }),
      /Chế độ phát/,
    );
    assert.throws(
      () => parseBgmConfigUpdate({ slots: { draft: { mode: 'single', trackIds: ['bad-id'] } } }),
      /Mã bài nhạc/,
    );
    assert.throws(
      () => parseBgmConfigUpdate({ slots: { summary: { mode: 'single' } } }),
      /Danh sách bài nhạc/,
    );
    assert.throws(() => parseBgmConfigUpdate({ slots: {} }), /Không có cấu hình/);
  });
});
