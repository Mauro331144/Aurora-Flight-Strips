// The strips' live altitude/speed come from Aurora's own #TRPOS (seconds old,
// instead of the IVAO tracker's 30s+) - and the protocol doc names no unit for
// either (altitude is feet - a real record shows 362 at a stand in EDDF, field
// elevation 364 ft; speed is assumed to be the groundspeed in knots). So every
// tracker poll compares both for airborne traffic: a wrong unit (hundreds of
// feet, km/h, IAS instead of GS, ...) shows up as a huge median deviation, a
// right one stays within the tracker's age (hundreds of ft, a few kt).

const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const num = (v) => (v === '' || v == null ? NaN : Number(v));

// strips: StripStore records, pilots: WhazzupClient.getPilotsSnapshot().
// Returns { n, altitudeFt, groundSpeedKt } (median |Aurora - tracker|) or null
// while fewer than 3 airborne strips can be compared.
function liveDeviation(strips, pilots) {
  const alt = [];
  const gs = [];
  for (const s of strips) {
    const p = pilots[s.callsign];
    if (!p || p.onGround || s.onGround !== '0') continue;
    if (Number.isFinite(num(s.altitude)) && Number.isFinite(p.altitude)) alt.push(Math.abs(num(s.altitude) - p.altitude));
    if (Number.isFinite(num(s.speed)) && Number.isFinite(p.groundSpeed)) gs.push(Math.abs(num(s.speed) - p.groundSpeed));
  }
  if (alt.length < 3 || gs.length < 3) return null;
  return { n: alt.length, altitudeFt: median(alt), groundSpeedKt: median(gs) };
}

module.exports = { liveDeviation };

// `node src/aurora/liveCheck.js`
if (require.main === module) {
  const assert = require('node:assert/strict');
  const flying = (callsign, altitude, speed) => ({ callsign, onGround: '0', altitude, speed });
  const tracker = (altitude, groundSpeed, onGround = false) => ({ altitude, groundSpeed, onGround });
  const strips = [flying('A1', '24100', '420'), flying('A2', '9000', '250'), flying('A3', '3500', '180'), flying('G1', '364', '0')];
  const good = { A1: tracker(24063, 418), A2: tracker(9150, 252), A3: tracker(3400, 179), G1: tracker(364, 0, true) };
  assert.deepEqual(liveDeviation(strips, good), { n: 3, altitudeFt: 100, groundSpeedKt: 2 }, 'matching units: small deviation, parked aircraft ignored');
  // Aurora altitude in hundreds of feet would be off by ~tens of thousands
  const hundreds = [flying('A1', '241', '420'), flying('A2', '90', '250'), flying('A3', '35', '180')];
  assert.ok(liveDeviation(hundreds, good).altitudeFt > 5000, 'wrong altitude unit is visible');
  assert.equal(liveDeviation(strips.slice(0, 2), good), null, 'fewer than 3 comparable strips: no statement');
  assert.equal(liveDeviation([flying('A1', '', ''), flying('A2', '', ''), flying('A3', '', '')], good), null, 'empty Aurora fields are not 0');
  assert.equal(liveDeviation(strips, {}), null, 'no tracker data');
  console.log('liveCheck.js: ok');
}
