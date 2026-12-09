// `node frontend/src/utils/altitudeAlert.check.mjs` - when the altitude field blinks (1000 ft before the cleared altitude). Not imported by the app.
import assert from 'node:assert/strict';
import { clearedAltitudeFt, createAltitudeAlert, ALERT_DISTANCE_FT } from './altitudeAlert.js';

assert.equal(ALERT_DISTANCE_FT, 1000);

// The label is whole hundreds of feet; APP/LND/GA codes and nothing are no altitude.
assert.equal(clearedAltitudeFt(70), 7000);
assert.equal(clearedAltitudeFt('180'), 18000);
assert.equal(clearedAltitudeFt('040'), 4000);
assert.equal(clearedAltitudeFt(0), 0);
for (const none of [-1, -2, -3, '-1', '', null, undefined, 'APP', NaN]) assert.equal(clearedAltitudeFt(none), null, `${String(none)} is no altitude`);

// Feeds a sequence of live altitudes against one clearance, returns the indexes where it blinked.
const run = (clearedFt, altitudes) => {
  const alert = createAltitudeAlert();
  return altitudes.flatMap((ft, i) => (alert.update(clearedFt, ft) ? [i] : []));
};

// Climbing to FL100: blinks once, on the way in through 9000 ft - not before, not again.
assert.deepEqual(run(10000, [4000, 6000, 8000, 8900, 9000, 9100, 9500, 9900, 10000, 10000]), [4], 'blinks at 9000 ft (distance 1000)');
// Descending to 4000 ft: through 5000.
assert.deepEqual(run(4000, [9000, 7000, 5200, 5000, 4500, 4000]), [3]);
// Level flight at the cleared altitude: never.
assert.deepEqual(run(10000, [10000, 10010, 9990, 10000]), []);

// Already inside the band when first seen: no alert (nobody knows it was approaching).
assert.deepEqual(run(10000, [9300, 9600, 9900, 10000]), []);

// A 1000-ft step of a level aircraft: the aircraft never leaves the band.
{
  const alert = createAltitudeAlert();
  assert.equal(alert.update(10000, 10000), false);
  assert.equal(alert.update(11000, 10000), false, 'new clearance 1000 ft above: already inside the band');
  assert.equal(alert.update(11000, 10600), false);
  assert.equal(alert.update(11000, 11000), false);
}

// A bigger step: armed by the new clearance, blinks 1000 ft before it - and a new clearance while inside the band re-arms for the next approach.
{
  const alert = createAltitudeAlert();
  assert.equal(alert.update(10000, 8500), false, 'first sight 1500 ft away: armed, silent');
  assert.equal(alert.update(10000, 9000), true);
  assert.equal(alert.update(10000, 9500), false, 'once per approach');
  assert.equal(alert.update(14000, 9500), false, 'new clearance, 4500 ft away: armed, silent');
  assert.equal(alert.update(14000, 12000), false);
  assert.equal(alert.update(14000, 13000), true, '1000 ft before FL140');
}

// Jitter around the band edge blinks once; going back out by 1100 ft arms it again (a level-off and a new climb).
{
  const alert = createAltitudeAlert();
  assert.equal(alert.update(10000, 8000), false);
  assert.equal(alert.update(10000, 9000), true);
  assert.equal(alert.update(10000, 8990), false, 'jitter at the edge');
  assert.equal(alert.update(10000, 9010), false);
  assert.equal(alert.update(10000, 8950), false, 'out by 1050 ft: not yet armed again');
  assert.equal(alert.update(10000, 9020), false);
  assert.equal(alert.update(10000, 8800), false, 'out by 1200 ft: armed again');
  assert.equal(alert.update(10000, 9000), true, 'a new approach blinks again');
}

// Unknown values disarm: the clearance taken away, or no altitude to compare.
{
  const alert = createAltitudeAlert();
  assert.equal(alert.update(10000, 8000), false);
  assert.equal(alert.update(null, 8500), false, 'clearance removed');
  assert.equal(alert.update(10000, 9500), false, 'clearance back, already inside the band');
  const blind = createAltitudeAlert();
  assert.equal(blind.update(10000, 8000), false);
  assert.equal(blind.update(10000, null), false, 'live altitude unknown');
  assert.equal(blind.update(10000, 9000), false, 'disarmed while blind: no alert on a guess');
  assert.equal(blind.update(10000, 'x'), false);
}

// reset() starts over (a strip that is not mine any more).
{
  const alert = createAltitudeAlert();
  alert.update(10000, 8000);
  alert.reset();
  assert.equal(alert.update(10000, 9000), false, 'after reset the first sight is inside the band');
}

console.log('altitudeAlert.check.mjs: ok');
