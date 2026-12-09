// `node frontend/src/utils/runwayStage.check.mjs` - the LINEUP -> TO -> reset cycle of the shared button. Not imported by the app.
import assert from 'node:assert/strict';
import { runwayStage, nextRunwayStagePatch } from './runwayStage.js';

// A strip as the store has it: neither flag set yet (fields simply absent).
let strip = { callsign: 'DLH400' };
const tap = () => { strip = { ...strip, ...nextRunwayStagePatch(strip) }; return runwayStage(strip); };

assert.equal(runwayStage(strip), 'none');
assert.equal(tap(), 'lineup', '1st tap: line up');
assert.equal(strip.takeoff, false);
assert.equal(tap(), 'takeoff', '2nd tap: cleared for take-off');
assert.equal(strip.lineup, true, 'a TO strip always carries lineup too');
assert.equal(tap(), 'none', '3rd tap: back to the start');
assert.deepEqual([strip.lineup, strip.takeoff], [false, false]);

// A direct take-off clearance (no line-up) is simply two taps in a row.
strip = { callsign: 'DLH222' };
tap();
assert.equal(tap(), 'takeoff');

// Flags in any shape the store can hold map to a stage, and no tap ever leaves "TO without lineup".
assert.equal(runwayStage({ lineup: true }), 'lineup');
assert.equal(runwayStage({ lineup: false, takeoff: false }), 'none');
assert.equal(runwayStage({ takeoff: true }), 'takeoff', 'a lone TO flag still reads as TO');
for (const start of [{}, { lineup: true }, { takeoff: true }, { lineup: true, takeoff: true }]) {
  const next = nextRunwayStagePatch(start);
  assert.ok(!next.takeoff || next.lineup, `TO without lineup after a tap from ${JSON.stringify(start)}`);
}
assert.deepEqual(nextRunwayStagePatch({ takeoff: true }), { lineup: false, takeoff: false }, 'TO -> reset');

// Who sees what: the Tower seat works the button, APP/DEP only see TO (read-only) once it is granted - never LINEUP.
import { runwayButtonView } from './runwayStage.js';
const seat = (owner, follower) => ({ owner, follower });
for (const stage of ['none', 'lineup', 'takeoff']) {
  assert.equal(runwayButtonView(stage, seat(true, false)), 'edit', `Tower, stage ${stage}`);
  assert.equal(runwayButtonView(stage, seat(true, true)), 'edit', `APP that absorbed the Tower, stage ${stage}`);
  assert.equal(runwayButtonView(stage, seat(false, false)), null, `Delivery/Apron, stage ${stage}`);
}
assert.equal(runwayButtonView('none', seat(false, true)), null, 'APP/DEP: nothing before the clearance');
assert.equal(runwayButtonView('lineup', seat(false, true)), null, 'APP/DEP never see LINEUP');
assert.equal(runwayButtonView('takeoff', seat(false, true)), 'view', 'APP/DEP see TO once it is granted - read-only');

console.log('runwayStage.check.mjs: ok');
