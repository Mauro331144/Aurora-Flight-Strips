// `node frontend/src/utils/flightLevels.check.mjs` - a petal's caption says exactly what its ring holds. Not imported by the app.
import assert from 'node:assert/strict';
import { PETAL_OPTIONS, rangeCaption } from './flightLevels.js';

assert.equal(rangeCaption(PETAL_OPTIONS.low), 'FL020–090');
assert.equal(rangeCaption(PETAL_OPTIONS.mid), 'FL100–190');
assert.equal(rangeCaption(PETAL_OPTIONS.top), 'FL400–660 · step 20', 'a step other than 10 is named, the range alone would claim every level'); // the check runs in English (no stored language)

// every ring: the caption's first/last/step are the ring's, the levels are evenly spaced and ascending, and the rings follow each other
let previousLast = null;
for (const [name, levels] of Object.entries(PETAL_OPTIONS)) {
  const [, from, to, stepText] = rangeCaption(levels).match(/^FL(\d{3})–(\d{3})(?: · step (\d+))?$/);
  const step = Number(stepText || 10);
  assert.equal(levels[0], Number(from), `${name}: first level`);
  assert.equal(levels[levels.length - 1], Number(to), `${name}: last level`);
  levels.forEach((l, i) => assert.equal(l, levels[0] + i * step, `${name}: level ${i} is on the caption's step`));
  if (previousLast !== null) assert.ok(levels[0] > previousLast, `${name}: starts above the previous ring`);
  previousLast = levels[levels.length - 1];
}
assert.ok(PETAL_OPTIONS.top.length <= 20, 'a ring stays small enough to tap');

console.log('flightLevels.check.mjs: ok');
