// `node frontend/src/utils/diag.check.mjs` - ages shown in the diagnostics tab. Not imported by the app.
import assert from 'node:assert/strict';
import { ageMs, ageText, ageLevel } from './diag.js';

const diag = { now: 100_000, receivedAt: 5_000 }; // pushed at server time 100 s, arrived at local 5 s
assert.equal(ageMs(98_000, diag, 5_000), 2_000, 'age at the moment of the push');
assert.equal(ageMs(98_000, diag, 8_500), 5_500, 'keeps counting up on this device');
assert.equal(ageMs(0, diag), null, 'no timestamp = never');
assert.equal(ageMs(undefined, diag), null);
assert.equal(ageMs(98_000, null), null, 'no push yet');
assert.equal(ageMs(101_000, diag, 5_000), 0, 'never negative');

assert.equal(ageText(null), 'never'); // the check runs in English (no stored language)
assert.equal(ageText(400), '<1 s');
assert.equal(ageText(12_400), '12 s');
assert.equal(ageText(185_000), '3 min 05 s');
assert.equal(ageText(7_800_000), '2 h 10 min');

assert.equal(ageLevel(null, 5_000, 15_000), 'none');
assert.equal(ageLevel(4_999, 5_000, 15_000), 'ok');
assert.equal(ageLevel(5_000, 5_000, 15_000), 'warn');
assert.equal(ageLevel(15_000, 5_000, 15_000), 'bad');

console.log('diag.check.mjs: ok');
