// `node frontend/src/utils/windComponents.check.mjs` - head/cross/tailwind per runway and the runway-18 tailwind limits. Not imported by the app.
import assert from 'node:assert/strict';
import { RUNWAY_HEADINGS, windReport, formatRunwayWind, tailSeverity, tailwind } from './windComponents.js';

const near = (a, b, what) => assert.ok(Math.abs(a - b) < 0.01, `${what}: ${a} is not ${b}`);
const metar = (wind) => `EDDF 131350Z ${wind} 9999 FEW030 18/12 Q1015 NOSIG`;

assert.deepEqual(RUNWAY_HEADINGS, { 25: 246, '07': 66, 18: 180 }, 'magnetic headings, as the charts print them');

// The headings are magnetic, a METAR wind is true: the runway is turned by the declination first (EDDF +3.6),
// so 25 points 249.6 true, 07 069.6, 18 183.6.
// 270/08: from the right on 25 (20.4 degrees off), tailwind from the left on 07, almost a pure crosswind on 18.
let r = windReport(metar('27008KT'), '25');
near(r.active.mean.head, 7.498, '25 headwind');
near(r.active.mean.cross, 2.789, '25 crosswind (positive = from the right)');
assert.equal(formatRunwayWind(r.active), 'HW 7 · TW – · XW 3R');
assert.equal(formatRunwayWind(r.all[1]), 'HW – · TW 7 · XW 3L', 'all[1] is runway 07');
assert.equal(formatRunwayWind(r.rwy18, 1), 'HW 0.5 · TW – · XW 8.0R', '270 is 86.4 degrees off 183.6: no tailwind on 18');
assert.equal(r.severity18, null);
assert.equal(r.avoidRwy18, false);
assert.equal(windReport(metar('27008KT'), 7).active, null, 'an unknown direction has no components');

// The active direction follows the config, a number or a string alike; 07 points 066 magnetic = 069.6 true, so
// a 070 wind blows straight down it (compared with 066 as before it was 4 degrees off: 19.95 kt, not 20).
r = windReport(metar('07020KT'), '07');
near(r.active.mean.head, 20, '07 headwind in a 070 wind');
assert.equal(r.active.runway, '07');
assert.equal(windReport(metar('07020KT'), 25).active.runway, '25');
near(-windReport(metar('07020KT'), 25).active.mean.head, 20, '25 tailwind in the same wind');

// Runway 18 tailwind: wind from the north (360) is a tailwind on 18 - 3.6 degrees off its axis (183.6 true),
// so 16 kt are 15.97 kt of tailwind and 1.0 kt of crosswind from the right.
r = windReport(metar('36016KT'), '25');
near(tailwind(r.rwy18), 15.97, '18 tailwind');
assert.equal(formatRunwayWind(r.rwy18, 1), 'HW – · TW 16.0 · XW 1.0R');
assert.equal(r.severity18, 'limit');
assert.equal(r.avoidRwy18, true, 'from 15.0 kt: SIDs of 18 stop leading, the header warns');
assert.equal(windReport(metar('36015KT'), '25').avoidRwy18, true, '14.97 kt of tailwind show as 15.0 - already the limit');
assert.equal(windReport(metar('36014KT'), '25').severity18, 'caution');
assert.equal(windReport(metar('36014KT'), '25').avoidRwy18, false);
assert.equal(windReport(metar('36010KT'), '25').severity18, 'caution', '10.0 kt is the first caution');
assert.equal(windReport(metar('36009KT'), '25').severity18, null);
assert.equal(windReport(metar('18020KT'), '25').severity18, null, 'a headwind on 18 is no tailwind at all');

// The bands as the display rounds them (0.1 kt).
for (const [kt, expected] of [[0, null], [9.94, null], [10, 'caution'], [14.9, 'caution'], [14.94, 'caution'], [15, 'limit'], [25, 'limit']]) {
  assert.equal(tailSeverity(kt), expected, `${kt} kt`);
}

// A gust counts when it is the worse tailwind; brackets show it.
r = windReport(metar('36010G18KT'), '25');
near(tailwind(r.rwy18), 17.96, 'gust tailwind');
assert.equal(r.avoidRwy18, true);
assert.equal(formatRunwayWind(r.rwy18, 1), 'HW – · TW 10.0 (18.0) · XW 0.6R (1.1)');
assert.equal(formatRunwayWind(windReport(metar('27008G15KT'), '25').active), 'HW 7 (14) · TW – · XW 3R (5)');

// Variable wind is judged at its worst; calm is zero; m/s is converted.
assert.equal(windReport(metar('VRB05KT'), '25').severity18, null);
assert.equal(windReport(metar('VRB16KT'), '25').avoidRwy18, true, 'no direction: worst case is a full tailwind');
r = windReport(metar('00000KT'), '25');
assert.equal(formatRunwayWind(r.active), 'HW 0 · TW – · XW 0');
assert.equal(r.avoidRwy18, false);
assert.equal(windReport(metar('36008MPS'), '25').avoidRwy18, true, '8 m/s = 15.6 kt');

// No METAR (yet), or none with a wind group.
assert.equal(windReport('', '25'), null);
assert.equal(windReport(null, '25'), null);
assert.equal(windReport('EDDF 131350Z AUTO CAVOK Q1015', '25'), null);

console.log('windComponents.check.mjs: ok');
