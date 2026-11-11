const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  SPIN_DIALOGUE,
  dialogueSeedFor,
  pickDialogueLine,
  speakDialogue,
  spinDialogueLines,
} = require('@banpick/shared');

const EVENTS = Object.keys(SPIN_DIALOGUE);

describe('Thoại Spin V2', () => {
  it('mỗi sự kiện có đủ bốn nhóm câu và không rỗng', () => {
    for (const event of EVENTS) {
      for (const moment of ['picked', 'feint', 'tease', 'reveal']) {
        const lines = spinDialogueLines(event, moment);
        assert.ok(lines.length > 0, `${event}.${moment} trống`);
      }
    }
  });

  it('cùng seed cho cùng một câu trên mọi máy', () => {
    const first = speakDialogue('ufo', 'picked', 12345);
    const second = speakDialogue('ufo', 'picked', 12345);
    assert.equal(first, second);
    assert.ok(SPIN_DIALOGUE.ufo.picked.includes(first));
  });

  it('seed theo người chơi ổn định và phân tán', () => {
    const a = dialogueSeedFor(999, 'player-1');
    assert.equal(a, dialogueSeedFor(999, 'player-1'));
    assert.notEqual(a, dialogueSeedFor(999, 'player-2'));
  });

  it('câu công bố thay {name} bằng tên thật', () => {
    const withName = speakDialogue('tornado', 'reveal', 7, 'Nam');
    assert.ok(!withName.includes('{name}'), withName);
    assert.ok(withName.includes('Nam'), withName);
  });

  it('danh sách trống trả chuỗi rỗng thay vì lỗi', () => {
    assert.equal(pickDialogueLine(3, []), '');
    assert.equal(speakDialogue('ufo', 'reveal', 3), pickDialogueLine(3, SPIN_DIALOGUE.ufo.reveal));
  });
});
