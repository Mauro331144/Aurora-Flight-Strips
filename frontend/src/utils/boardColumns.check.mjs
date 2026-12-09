// `node frontend/src/utils/boardColumns.check.mjs` - which board columns a seat sees (top-down logic) and the
// emergency exception. Not imported by the app, so it never reaches the bundle.
import assert from 'node:assert/strict';
import { autoColumns, visibleColumns } from './boardColumns.js';

const cols = (c) => `${c.inbound ? 'IN' : '--'}/${c.outbound ? 'OUT' : '---'}`;
const ALL_BUT = (...except) =>
  ['Delivery', 'Apron Gesamt', 'Apron East', 'Apron West', 'Tower Gesamt', 'Tower Nord', 'Tower Süd', 'Approach Gesamt', 'Nord Approach', 'Süd Approach', 'Arrival', 'Departure'].filter((p) => !except.includes(p));

// --- the reported rule: the approach seat takes the departures over while nobody is on "Departure" ---
const everyoneElse = ALL_BUT('Approach Gesamt', 'Departure');
assert.equal(cols(autoColumns('Approach Gesamt', everyoneElse)), 'IN/OUT', 'no Departure online -> Approach Gesamt also works the departures');
assert.equal(cols(autoColumns('Approach Gesamt', [...everyoneElse, 'Departure'])), 'IN/---', 'Departure staffed -> Approach Gesamt has arrivals only');
assert.equal(cols(autoColumns('Departure', ALL_BUT('Departure'))), '--/OUT', 'the Departure seat itself: departures only');
assert.equal(cols(autoColumns('Arrival', ALL_BUT('Arrival'))), 'IN/---', 'the Arrival seat: arrivals only');
assert.equal(cols(autoColumns('Nord Approach', ALL_BUT('Nord Approach'))), 'IN/---');
assert.equal(cols(autoColumns('Süd Approach', ALL_BUT('Süd Approach'))), 'IN/---');

// --- lower stations follow the same top-down inheritance as the buttons ---
assert.equal(cols(autoColumns('Delivery', ALL_BUT('Delivery'))), '--/OUT', 'Delivery: outbound only');
assert.equal(cols(autoColumns('Apron East', ALL_BUT('Apron East'))), 'IN/OUT');
// no Apron seat is narrowed to "its" part of the apron: Gesamt/East/West see the same columns, Delivery staffed or not
for (const seat of ['Apron Gesamt', 'Apron East', 'Apron West']) {
  for (const online of [ALL_BUT(seat), ALL_BUT(seat, 'Delivery'), []]) {
    assert.equal(cols(autoColumns(seat, online)), 'IN/OUT', `${seat} with ${online.length} others online`);
  }
}
assert.equal(cols(autoColumns('Tower Süd', ALL_BUT('Tower Süd'))), 'IN/OUT');
assert.equal(cols(autoColumns('Tower Gesamt', ALL_BUT('Tower Gesamt'))), 'IN/OUT');
// a lone seat does everything below it: Approach on its own absorbs Tower/Apron/Delivery -> both columns
assert.equal(cols(autoColumns('Approach Gesamt', [])), 'IN/OUT');
assert.equal(cols(autoColumns('Departure', [])), 'IN/OUT', 'alone, the highest seat covers every level below it');
// Approach with Tower online but Apron/Delivery unstaffed: Tower covers those, Approach keeps its own arrivals
assert.equal(cols(autoColumns('Approach Gesamt', ['Tower Gesamt', 'Departure'])), 'IN/---');
assert.equal(cols(autoColumns('Approach Gesamt', ['Tower Gesamt'])), 'IN/OUT');
assert.equal(cols(autoColumns('Delivery', [])), '--/OUT', 'nothing below Delivery to absorb');
assert.equal(cols(autoColumns('???', [])), 'IN/OUT', 'an unrecognised position sees both');

// --- the setting overrides, an emergency never hides ---
const strips = [{ callsign: 'A1', departure: 'EDDF' }, { callsign: 'B2', arrival: 'EDDF' }];
const base = { position: 'Delivery', online: ALL_BUT('Delivery'), windowMin: 30 };
assert.deepEqual(visibleColumns({ ...base, setting: 'auto', strips }), { inbound: false, outbound: true, hidden: ['inbound'] });
assert.deepEqual(visibleColumns({ ...base, setting: 'both', strips }), { inbound: true, outbound: true, hidden: [] });
assert.deepEqual(visibleColumns({ ...base, setting: 'inbound', strips }), { inbound: true, outbound: false, hidden: ['outbound'] });
assert.deepEqual(visibleColumns({ ...base, setting: 'outbound', strips }), { inbound: false, outbound: true, hidden: ['inbound'] });
const withEmergency = [...strips, { callsign: 'C3', arrival: 'EDDF', emergency: true }];
assert.deepEqual(visibleColumns({ ...base, setting: 'auto', strips: withEmergency }), { inbound: true, outbound: true, hidden: [] }, 'an inbound emergency reveals the hidden Inbound column');
assert.equal(
  visibleColumns({ ...base, setting: 'auto', strips: [...strips, { callsign: 'D4', arrival: 'EDDF', archived: true, emergency: true }] }).inbound,
  false,
  'an archived strip is off the board, its flag reveals nothing'
);

// whatever the seat logic says, the board is never left with no column at all
assert.deepEqual(visibleColumns({ ...base, setting: 'auto', position: 'Delivery', online: [], strips: [] }), { inbound: false, outbound: true, hidden: ['inbound'] });

console.log('boardColumns.check.mjs: ok');
