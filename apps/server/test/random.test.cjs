const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { shuffle } = require('../dist/utils/random');
const { spinEngineService } = require('../dist/services/spinEngineService');

describe('shuffle', () => {
  it('chạy đúng Fisher-Yates với nguồn ngẫu nhiên cho trước', () => {
    // Lần lượt chọn vị trí 0 cho cả hai bước
    assert.deepEqual(shuffle(['A', 'B', 'C'], () => 0), ['B', 'C', 'A']);
    // Luôn chọn chính nó thì giữ nguyên thứ tự
    assert.deepEqual(shuffle(['A', 'B', 'C'], (max) => max - 1), ['A', 'B', 'C']);
  });

  it('giữ nguyên phần tử và không sửa mảng gốc', () => {
    const input = Object.freeze([1, 2, 3, 4, 5, 6]);

    const output = shuffle(input);

    assert.notEqual(output, input);
    assert.deepEqual([...output].sort((a, b) => a - b), [1, 2, 3, 4, 5, 6]);
    assert.deepEqual(input, [1, 2, 3, 4, 5, 6]);
  });

  it('selectWinners trả đúng số lượng, không trùng và không sửa đầu vào', () => {
    const ids = ['a', 'b', 'c', 'd', 'e'];

    const winners = spinEngineService.selectWinners(ids, 3);

    assert.equal(winners.length, 3);
    assert.equal(new Set(winners).size, 3);
    winners.forEach((id) => assert.ok(ids.includes(id)));
    assert.deepEqual(ids, ['a', 'b', 'c', 'd', 'e']);
  });
});
