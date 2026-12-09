// `node frontend/src/utils/airborne.check.mjs` - when an outbound counts as airborne. Not imported by the app.
import assert from 'node:assert/strict';
import { isAirborne, isOnGround, FIELD_ELEVATION_FT } from './airborne.js';

assert.equal(FIELD_ELEVATION_FT, 361, 'EDDF field elevation (A004 in Aurora)');
for (const onGround of [362, 364, 361, 400, 449, 461]) assert.equal(isAirborne(onGround), false, `${onGround} ft: still on the ground`);
for (const flying of [462, 500, 1500, 13500]) assert.equal(isAirborne(flying), true, `${flying} ft: airborne`);
for (const unknown of [null, undefined, NaN, '', 'x']) assert.equal(isAirborne(unknown), false, `${String(unknown)}: unknown altitude keeps the buttons`);
assert.equal(isAirborne('13500'), true, 'a numeric string is read as feet');

// An inbound on the ground: Aurora's flag, or field-level altitude AND slow.
assert.equal(isOnGround({ onGround: '1' }), true, 'Aurora says on the ground');
assert.equal(isOnGround({ onGround: '1', altitude: null, speed: null }), true, 'the flag needs no numbers');
assert.equal(isOnGround({ onGround: '0', altitude: 364, speed: 0 }), true, 'flag says 0, but 364 ft and standing: on the ground');
assert.equal(isOnGround({ onGround: '', altitude: 364, speed: 30 }), true);
assert.equal(isOnGround({ onGround: '0', altitude: 400, speed: 140 }), false, 'the last 100 ft of the final are fast: still flying');
assert.equal(isOnGround({ onGround: '0', altitude: 3000, speed: 200 }), false);
assert.equal(isOnGround({ onGround: '', altitude: 461, speed: 49 }), true, 'limits: 461 ft and below 50 kt');
assert.equal(isOnGround({ onGround: '', altitude: 461, speed: 50 }), false, '50 kt is not slower than 50');
assert.equal(isOnGround({ onGround: '', altitude: 462, speed: 0 }), false);
for (const unknown of [null, undefined, '']) {
  assert.equal(isOnGround({ onGround: '', altitude: unknown, speed: 0 }), false, `altitude ${String(unknown)}: unknown never counts`);
  assert.equal(isOnGround({ onGround: '', altitude: 364, speed: unknown }), false, `speed ${String(unknown)}: unknown never counts`);
}
assert.equal(isOnGround({}), false);

console.log('airborne.check.mjs: ok');
