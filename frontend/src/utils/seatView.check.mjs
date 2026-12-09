// `node frontend/src/utils/seatView.check.mjs` - what "AUTOMATISCH" resolves to per seat (top-down). Not imported by the app.
import assert from 'node:assert/strict';
import { seatDefaults, resolveSeatView } from './seatView.js';

const ALL = ['Delivery', 'Apron Gesamt', 'Apron East', 'Apron West', 'Tower Gesamt', 'Tower Nord', 'Tower Süd', 'Approach Gesamt', 'Nord Approach', 'Süd Approach', 'Arrival', 'Departure'];
const others = (...me) => ALL.filter((p) => !me.includes(p)); // everyone else is online
const show = (d) => `${d.gate ? 'gate' : 'nogate'} in:${d.inboundSort} out:${d.outboundSort}`;

assert.equal(show(seatDefaults('Delivery', others('Delivery'))), 'nogate in:callsign out:eobt', 'Delivery: the plain defaults');
assert.equal(show(seatDefaults('Apron West', others('Apron West'))), 'gate in:callsign out:eobt', 'Apron: gate shown, plain order - no grouping by stand/apron area');
assert.equal(show(seatDefaults('Tower Süd', others('Tower Süd'))), 'nogate in:runway out:runway', 'Tower: grouped by runway, no gate');
assert.equal(show(seatDefaults('Approach Gesamt', others('Approach Gesamt'))), 'nogate in:eto out:eobt', 'Approach: arrivals in landing order');
assert.equal(show(seatDefaults('Arrival', others('Arrival'))), 'nogate in:eto out:eobt');

// top-down: a seat that absorbs an unstaffed lower station takes over its view
assert.equal(show(seatDefaults('Tower Gesamt', ['Delivery'])), 'gate in:runway out:runway', 'Tower with nobody on Apron also shows the gate');
assert.equal(show(seatDefaults('Apron Gesamt', [])), 'gate in:callsign out:eobt', 'Apron covering Delivery too: still the Apron view');
// all Apron seats look the same - split or not, Delivery staffed or not - and never sort/group by stand
for (const seat of ['Apron Gesamt', 'Apron East', 'Apron West']) {
  for (const online of [others(seat), [], ['Delivery'], ['Delivery', 'Apron Gesamt', 'Apron East', 'Apron West'].filter((p) => p !== seat)]) {
    assert.equal(show(seatDefaults(seat, online)), 'gate in:callsign out:eobt', `${seat} with ${online.length} others online`);
  }
}
assert.equal(show(seatDefaults('Approach Gesamt', [])), 'gate in:runway out:runway', 'Approach alone covers everything: the Tower view wins');
assert.equal(show(seatDefaults('Approach Gesamt', ['Tower Gesamt'])), 'nogate in:eto out:eobt', 'Tower online covers Apron and Delivery below it - Approach keeps only its own view');

// explicit choices win, 'auto' follows the seat
const base = { position: 'Tower Süd', online: others('Tower Süd') };
let v = resolveSeatView({ ...base, gateSetting: 'auto', inboundSortSetting: 'auto', outboundSortSetting: 'auto' });
assert.deepEqual([v.gate, v.inboundSort, v.outboundSort], [false, 'runway', 'runway']);
v = resolveSeatView({ ...base, gateSetting: 'on', inboundSortSetting: 'callsign', outboundSortSetting: 'eobt' });
assert.deepEqual([v.gate, v.inboundSort, v.outboundSort], [true, 'callsign', 'eobt'], 'explicit choices override the seat');
v = resolveSeatView({ position: 'Apron East', online: others('Apron East'), gateSetting: 'off', inboundSortSetting: 'auto', outboundSortSetting: 'auto' });
assert.deepEqual([v.gate, v.outboundSort], [false, 'eobt'], '"AUS" beats the Apron default');
assert.equal(v.auto.gate, true, 'the auto values stay available (the menu shows them)');
assert.deepEqual(seatDefaults('???', []), { gate: false, inboundSort: 'callsign', outboundSort: 'eobt' }, 'an unrecognised position: the plain defaults');

console.log('seatView.check.mjs: ok');
