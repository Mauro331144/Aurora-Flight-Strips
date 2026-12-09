// node frontend/src/airport/importTables.check.mjs - SID and stand files as the setup wizard reads them
import assert from 'node:assert/strict';
import { parseSidName, parseClimb, addSid, removeSid, mergeSids, sidList, parseSids, parseStands, mergeStands, MAX_STANDS, parseAirlineGates, airlineGatesText } from './importTables.js';

const known = ['26L', '26R', '08L', '08R'];

// SID names: waypoint + counter + designator
assert.deepEqual(parseSidName(' aneki2l '), { waypoint: 'ANEKI', counter: '2', designator: 'L' });
assert.deepEqual(parseSidName('DKB12AB'), { waypoint: 'DKB', counter: '12', designator: 'AB' });
for (const junk of ['', 'ANEKI', '2L', 'AN2L', 'ANEKI2', 'ANEKI2LMN', 'ANE KI2L', 'ANEKI-2L']) assert.equal(parseSidName(junk), null, junk);

// the climb: feet, a level, or hundreds of feet
assert.deepEqual([parseClimb('4000'), parseClimb('FL070'), parseClimb('fl 70'), parseClimb('40'), parseClimb(''), parseClimb('7000 ft')], [{ climb: 40 }, { climb: 70 }, { climb: 70 }, { climb: 40 }, { climb: null }, { climb: 70 }]);
for (const junk of ['abc', '5', '99999', '4050.5', 'FL1']) assert.ok(parseClimb(junk).error, junk);

// one SID in / replaced / out
let table = {};
let r = addSid(table, { name: 'aneki2l', runways: ['26L', '26L'], climb: 40 }, known);
assert.deepEqual(r.table, { ANEKI: [{ designator: 'L', counter: '2', runways: ['26L'], climb: 40 }] });
table = r.table;
table = addSid(table, { name: 'ANEKI2L', runways: ['26R'], climb: null }, known).table;
assert.deepEqual(table.ANEKI, [{ designator: 'L', counter: '2', runways: ['26R'], climb: null }], 'the same name is replaced');
table = addSid(table, { name: 'ANEKI3N', runways: ['08L'] }, known).table;
assert.deepEqual(sidList(table).map((s) => s.name), ['ANEKI2L', 'ANEKI3N']);
assert.ok(addSid(table, { name: 'ANEKI2', runways: ['26L'] }, known).error);
assert.ok(addSid(table, { name: 'ANEKI4A', runways: [] }, known).error);
assert.match(addSid(table, { name: 'ANEKI4A', runways: ['09'] }, known).error, /09/);
assert.deepEqual(addSid(table, { name: 'ANEKI4A', runways: ['09'] }, known).table, undefined, 'a refused SID changes nothing');
assert.deepEqual(sidList(removeSid(removeSid(table, 'ANEKI2L'), 'ANEKI3N')), [], 'the last SID of a waypoint takes the waypoint along');
assert.deepEqual(sidList(removeSid(table, 'ANEKI2L')).map((s) => s.name), ['ANEKI3N']);
const full = Array.from({ length: 12 }, (_, i) => ({ designator: 'A', counter: String(i), runways: ['26L'], climb: null }));
assert.match(addSid({ ANEKI: full }, { name: 'ANEKI9Z', runways: ['26L'] }, known).error, /at most 12/);

// a text file: ; or tab or comma, header, comments, decimal and level forms
let parsed = parseSids('sid;runways;climb\n# Munich\nANEKI2L;26L 26R;4000\nBIBTA1A; 08L/08R ;FL070\nKOLUS3N;26L;\n');
assert.deepEqual(parsed.problems, []);
assert.deepEqual(parsed.rows, [
  { name: 'ANEKI2L', runways: ['26L', '26R'], climb: 40 },
  { name: 'BIBTA1A', runways: ['08L', '08R'], climb: 70 },
  { name: 'KOLUS3N', runways: ['26L'], climb: null },
]);
parsed = parseSids('ANEKI2L,26L,4000\nBAD,26L,\nBIBTA1A,26X,\nKOLUS3N,26L,abc');
assert.deepEqual(parsed.rows.map((x) => x.name), ['ANEKI2L']);
assert.equal(parsed.problems.length, 3);
assert.match(parsed.problems[0], /^Line 2: /);

// JSON: the profile's own table, a whole profile, or a list
const cells = { ANEKI: [{ designator: 'L', counter: '2', runways: ['26L'], climb: 40 }] };
assert.deepEqual(parseSids(JSON.stringify(cells)).rows, [{ name: 'ANEKI2L', runways: ['26L'], climb: 40 }]);
assert.deepEqual(parseSids(JSON.stringify({ procedures: { sidTable: cells } })).rows.map((x) => x.name), ['ANEKI2L']);
assert.deepEqual(parseSids(JSON.stringify([{ sid: 'BIBTA1A', runways: ['08L'], climb: 5000 }])).rows, [{ name: 'BIBTA1A', runways: ['08L'], climb: 50 }]);
assert.equal(parseSids('{ nope').problems.length, 1);
assert.deepEqual(parseSids('').rows, []);

// merging: file in, same name twice adds up, unknown runways named, existing replaced
const merged = mergeSids({}, [
  { name: 'ANEKI2L', runways: ['26L'], climb: 40 },
  { name: 'ANEKI2L', runways: ['26R'], climb: null },
  { name: 'BIBTA1A', runways: ['99'], climb: null },
  { name: 'KOLUS3N', runways: ['08L'], climb: 50 },
], known);
assert.deepEqual([merged.added, merged.changed, merged.problems.length], [2, 0, 1]);
assert.deepEqual(merged.table.ANEKI[0], { designator: 'L', counter: '2', runways: ['26L', '26R'], climb: 40 }, 'runways add up, the climb that was given stays');
assert.match(merged.problems[0], /^BIBTA1A: .*99/);
const again = mergeSids(merged.table, [{ name: 'ANEKI2L', runways: ['08L'], climb: 60 }], known);
assert.deepEqual([again.added, again.changed, again.table.ANEKI[0].runways, again.table.ANEKI[0].climb], [0, 1, ['08L'], 60], 'a name the table has is replaced');

// stands
const ref = { lat: 48.35, lon: 11.78 };
let stands = parseStands('id;lat;lon\nA12;48.3512;11.7861\nb7;48,3520;11,7870\n101\t48.3501\t11.7802', ref);
assert.deepEqual(stands.problems, []);
assert.deepEqual(stands.stands, [{ id: 'A12', lat: 48.3512, lon: 11.7861 }, { id: 'B7', lat: 48.352, lon: 11.787 }, { id: '101', lat: 48.3501, lon: 11.7802 }]);
stands = parseStands('A12,48.3512,11.7861\nA12,48.36,11.78\nB7,48.3,\nWAYTOOLONGNAME,48.35,11.78\nC1,51.5,11.78\nD1,abc,11.78', ref);
assert.deepEqual(stands.stands.map((s) => s.id), ['A12']);
assert.equal(stands.problems.length, 5, stands.problems.join(' | '));
assert.ok(stands.problems.some((p) => /more than 12 NM/.test(p)));
assert.ok(stands.problems.some((p) => /twice/.test(p)));
// JSON: a list, { stands }, a whole profile; other key names
assert.deepEqual(parseStands(JSON.stringify([{ id: 'A1', lat: 48.35, lon: 11.78 }, { ref: 'b2', latitude: 48.351, longitude: 11.781 }, { name: 'C3', lat: 48.352, lng: 11.782 }]), ref).stands.map((s) => s.id), ['A1', 'B2', 'C3']);
assert.equal(parseStands(JSON.stringify({ stands: [{ id: 'A1', lat: 48.35, lon: 11.78 }] }), ref).stands.length, 1);
assert.equal(parseStands('[{"id": "A1"', ref).problems.length, 1);
assert.deepEqual(parseStands('', ref).stands, []);
assert.equal(parseStands('A12;48.3512;11.7861', { lat: 0, lon: 0 }).stands.length, 1, 'no airport position yet: no distance check');
const many = Array.from({ length: MAX_STANDS + 5 }, (_, i) => `S${i};48.35;11.78`).join('\n');
const capped = parseStands(many, ref);
assert.equal(capped.stands.length, MAX_STANDS);
assert.equal(capped.problems.length, 1, 'one note, not one per stand');

// merging stands
const have = [{ id: 'A12', lat: 48.35, lon: 11.78 }];
let m = mergeStands(have, [{ id: 'A12', lat: 48.4, lon: 11.8 }, { id: 'B7', lat: 48.351, lon: 11.781 }]);
assert.deepEqual([m.added, m.changed, m.stands.find((s) => s.id === 'A12').lat], [1, 0, 48.35], 'a known stand keeps its position');
m = mergeStands(have, [{ id: 'A12', lat: 48.351, lon: 11.78 }, { id: 'B7', lat: 48.351, lon: 11.781 }], { overwrite: true });
assert.deepEqual([m.added, m.changed, m.stands.find((s) => s.id === 'A12').lat], [1, 1, 48.351]);
assert.equal(mergeStands(have, [{ id: 'A12', lat: 48.35, lon: 11.78 }], { overwrite: true }).changed, 0, 'the same position is no change');

// airline gate preferences: a line per airline, the name optional, marks /S /N /R
let air = parseAirlineGates('# my airport\ndlh Lufthansa: a15-25, B20 h10/s\nTUI: H, J/n;V106-270/r\nKLM Royal Dutch: K2\n');
assert.deepEqual(air.problems, []);
assert.deepEqual(air.airlines, {
  DLH: { name: 'Lufthansa', gates: ['A15-25', 'B20', 'H10/S'] },
  TUI: { name: '', gates: ['H', 'J/N', 'V106-270/R'] },
  KLM: { name: 'Royal Dutch', gates: ['K2'] },
});
assert.equal(airlineGatesText(air.airlines), 'DLH Lufthansa: A15-25, B20, H10/S\nKLM Royal Dutch: K2\nTUI: H, J/N, V106-270/R');
assert.deepEqual(parseAirlineGates(airlineGatesText(air.airlines)).airlines, air.airlines, 'what is shown is what is read');
air = parseAirlineGates('DLH: A1\nDLH Lufthansa: B2\nxx\nAB: A#1\nCD: A25-15\nEF: A1/X\nGH:\nIJ K: ');
assert.deepEqual(air.airlines, { DLH: { name: 'Lufthansa', gates: ['B2'] } }, 'the last line of an airline counts, bad lines are left out');
assert.equal(air.problems.length, 6);
assert.deepEqual(parseAirlineGates('').airlines, {});

console.log('importTables: ok');
