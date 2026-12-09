// `node frontend/src/utils/taxiIntersection.check.mjs` - the letter + up to two digits of the taxi intersection. Not imported by the app.
import assert from 'node:assert/strict';
import { isTaxiIntersection, nextIntersection, TAXI_LETTERS } from './taxiIntersection.js';

assert.deepEqual(TAXI_LETTERS, ['M', 'R', 'L', 'S', 'W']);
for (const ok of ['M', 'R', 'L', 'S', 'W', 'S2', 'W10', 'M99', 'L7']) assert.equal(isTaxiIntersection(ok), true, ok);
for (const bad of ['', 'A', 'S123', '2', 'S2A', 's2', 'S 2', ' ', null, undefined, 'MM', '12']) assert.equal(isTaxiIntersection(bad), false, String(bad));

// typing: letter first, then digits
const type = (...keys) => keys.reduce(nextIntersection, '');
assert.equal(type('S'), 'S');
assert.equal(type('S', '2'), 'S2');
assert.equal(type('W', '1', '0'), 'W10');
assert.equal(type('2'), '', 'a digit needs a letter first');
assert.equal(type('S', '1', '2', '3'), 'S12', 'at most two digits');
assert.equal(type('S', '0'), 'S', 'no leading zero');
assert.equal(type('S', '1', '0'), 'S10', 'a zero after a digit is fine');
assert.equal(type('S', '2', 'W'), 'W2', 'another letter replaces the letter and keeps the digits');
assert.equal(type('S', '2', 'back'), 'S');
assert.equal(type('S', 'back'), '');
assert.equal(type('back'), '');
assert.equal(type('X', 'S', 'Q'), 'S', 'unknown keys do nothing');
for (const done of ['S', 'S2', 'W10', 'M', 'L99']) assert.equal(isTaxiIntersection(done), true);
console.log('taxiIntersection.check.mjs: ok');
