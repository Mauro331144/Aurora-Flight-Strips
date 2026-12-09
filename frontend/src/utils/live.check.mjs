// `node frontend/src/utils/live.check.mjs` - which source the live altitude/speed come from. Not imported by the app.
import assert from 'node:assert/strict';
import { liveValue } from './live.js';

assert.equal(liveValue('24100', 24063), 24100, 'Aurora (fresh) beats the tracker');
assert.equal(liveValue('362', undefined), 362, 'Aurora strings are numbers');
assert.equal(liveValue('0', 12), 0, 'a real 0 (parked, speed 0) is a value, not "missing"');
assert.equal(liveValue('', 250), 250, 'empty Aurora field -> tracker');
assert.equal(liveValue(undefined, 250), 250);
assert.equal(liveValue('abc', 250), 250);
assert.equal(liveValue('', undefined), null, 'nothing known');
assert.equal(liveValue(undefined, null), null);
console.log('live.check.mjs: ok');
