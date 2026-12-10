import test from 'node:test';
import assert from 'node:assert/strict';
import { dealMatchCards, dealMatchStages } from '../src/utils/matchStages.js';

test('selected pairs appear once, with balanced mobile and desktop stages', () => {
  const pool = Array.from({ length: 65 }, (_, i) => [`word ${i}`, `meaning ${i}`]);
  for (const capacity of [4, 8]) {
    for (let count = 2; count <= pool.length; count++) {
      const stages = dealMatchStages(pool, count, capacity);
      assert.equal(stages.length, Math.ceil(count / capacity));
      assert.equal(new Set(stages.flat()).size, count);
      assert.equal(stages.flat().length, count);
      for (const pairs of stages) {
        assert.ok(pairs.length >= 2 && pairs.length <= capacity);
        const cards = dealMatchCards(pairs);
        assert.equal(new Set(cards.map(card => card.id)).size, pairs.length * 2);
        pairs.forEach((texts, i) => {
          assert.deepEqual(cards.filter(card => card.pair === i).map(card => card.text).sort(), [...texts].sort());
        });
      }
    }
  }
  assert.deepEqual(pool[0], ['word 0', 'meaning 0']);
});
