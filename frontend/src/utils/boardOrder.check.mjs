// `node frontend/src/utils/boardOrder.check.mjs` - board ordering + assumedAt key handling. Not imported by
// the app, so it never reaches the bundle.
import assert from 'node:assert/strict';
import { computeDisplayOrder, assumedKeyPatches, reorder, callsignSort, eobtSort, sortFor, groupLabelFor, withGroupHeaders } from './boardOrder.js';

const ME = 'EDDF_APP';
const s = (callsign, extra = {}) => ({ callsign, ...extra });
const names = (list) => list.map((x) => x.callsign);
const apply = (list, patches) => list.map((x) => ({ ...x, ...(patches.find((p) => p.callsign === x.callsign) || {}) }));

// --- the reported case: strips assumed before a restart (no stamp yet / stamped at startup) + one assumed now ---
let strips = [
  s('AAA1', { assumedStation: ME, assumedAt: 1000 }),
  s('BBB2', { assumedStation: ME, assumedAt: 2000 }),
  s('CCC3'), // not assumed
  s('NEW9', { assumedStation: ME, assumedAt: 9000 }), // assumed just now
];
let o = computeDisplayOrder(strips, [], callsignSort, ME);
assert.deepEqual(names(o.mine), ['AAA1', 'BBB2', 'NEW9'], 'newly assumed strip must land BELOW the ones already assumed');
assert.deepEqual(names(o.rest), ['CCC3']);
assert.deepEqual(names(o.emergency), []);

// --- mine without stamps still forms the group (sorted by callsign), a stamped one goes after them ---
strips = [s('ZZZ', { assumedStation: ME }), s('AAA', { assumedStation: ME }), s('NEW', { assumedStation: ME, assumedAt: 5 })];
assert.deepEqual(names(computeDisplayOrder(strips, [], callsignSort, ME).mine), ['AAA', 'ZZZ', 'NEW']);

// --- someone else's strips and unknown ownCallsign are never "mine" ---
strips = [s('OTH1', { assumedStation: 'EDDF_TWR', assumedAt: 1 }), s('ME1', { assumedStation: ME, assumedAt: 2 })];
assert.deepEqual(names(computeDisplayOrder(strips, [], callsignSort, ME).mine), ['ME1']);
assert.deepEqual(names(computeDisplayOrder(strips, [], callsignSort, null).mine), []);

// --- emergency always on top and never part of mine/rest ---
strips = [s('EMG1', { emergency: true, assumedStation: ME, assumedAt: 3 }), s('ME1', { assumedStation: ME, assumedAt: 4 }), s('R1')];
o = computeDisplayOrder(strips, [], callsignSort, ME);
assert.deepEqual([names(o.emergency), names(o.mine), names(o.rest)], [['EMG1'], ['ME1'], ['R1']]);

// --- rest: manual order wins, newcomers by default sort after it ---
strips = [s('B', { eobt: '1200' }), s('A', { eobt: '1100' }), s('C', { eobt: '1000' })];
assert.deepEqual(names(computeDisplayOrder(strips, ['B', 'A'], eobtSort, ME).rest), ['B', 'A', 'C']);
assert.deepEqual(names(computeDisplayOrder(strips, ['GONE', 'A'], eobtSort, ME).rest), ['A', 'C', 'B']);

// --- moving inside "mine": keys are re-dealt, key SET unchanged, only changed strips patched ---
const mine = [s('A', { assumedAt: 100 }), s('B', { assumedAt: 200 }), s('C', { assumedAt: 300 })];
let patches = assumedKeyPatches(mine, 2, 1); // C up one
assert.deepEqual(patches, [{ callsign: 'C', assumedAt: 200 }, { callsign: 'B', assumedAt: 300 }]);
assert.deepEqual(names(computeDisplayOrder(apply(mine, patches).map((x) => ({ ...x, assumedStation: ME })), [], callsignSort, ME).mine), ['A', 'C', 'B']);
patches = assumedKeyPatches(mine, 2, 0); // C to top
assert.deepEqual(names(apply(mine, patches).sort((x, y) => x.assumedAt - y.assumedAt)), ['C', 'A', 'B']);
patches = assumedKeyPatches(mine, 0, 99); // A to bottom (clamped)
assert.deepEqual(names(apply(mine, patches).sort((x, y) => x.assumedAt - y.assumedAt)), ['B', 'C', 'A']);
assert.deepEqual(assumedKeyPatches(mine, 0, 0), [], 'no-op move patches nothing');
assert.deepEqual(assumedKeyPatches(mine, 2, 99), [], 'already at the bottom');

// a later real assumption (newer stamp than every key) still lands last after reshuffling
const reshuffled = apply(mine, assumedKeyPatches(mine, 2, 0)).map((x) => ({ ...x, assumedStation: ME }));
const withNew = [...reshuffled, s('NEW', { assumedStation: ME, assumedAt: 400 })];
assert.deepEqual(names(computeDisplayOrder(withNew, [], callsignSort, ME).mine), ['C', 'A', 'B', 'NEW']);

// missing / tied keys -> fresh distinct keys (all in the past), order still correct
const tied = [s('A'), s('B'), s('C')];
patches = assumedKeyPatches(tied, 2, 0);
const keysByCallsign = Object.fromEntries(patches.map((p) => [p.callsign, p.assumedAt]));
assert.equal(patches.length, 3);
assert.ok(keysByCallsign.C < keysByCallsign.A && keysByCallsign.A < keysByCallsign.B, 'C must sort before A before B');
assert.ok(Math.max(...patches.map((p) => p.assumedAt)) < Date.now(), 'fresh keys must be older than the next real stamp');

// reorder() contract: same array back when nothing moves, a new one otherwise
const same = [1, 2, 3];
assert.equal(reorder(same, 0, 0), same);
assert.equal(reorder(same, 2, 99), same);
assert.deepEqual(reorder(same, 0, 2), [2, 3, 1]);

// --- settings: default sorts (ETO / runway / apron area) and group headers ---
const etoIn = (min) => {
  const d = new Date(Date.now() + min * 60000);
  return String(d.getUTCHours()).padStart(2, '0') + String(d.getUTCMinutes()).padStart(2, '0');
};
const inbound = [s('LATE', { lastFixEto: etoIn(25) }), s('NOPATH'), s('SOON', { lastFixEto: etoIn(5) }), s('AAA', { lastFixEto: etoIn(5) })];
assert.deepEqual(names([...inbound].sort(sortFor('eto', callsignSort))), ['AAA', 'SOON', 'LATE', 'NOPATH'], 'ETO: earliest first, ties by callsign, no path data last');
assert.deepEqual(names([...inbound].sort(sortFor('callsign', callsignSort))), ['AAA', 'LATE', 'NOPATH', 'SOON']);
const onRunways = [s('C', { runway: '25C', eobt: '1200' }), s('N', { eobt: '1000' }), s('A', { runway: '18', eobt: '1300' }), s('B', { runway: '25C', eobt: '1100' })];
assert.deepEqual(names([...onRunways].sort(sortFor('runway', eobtSort))), ['A', 'B', 'C', 'N'], 'by runway, ties by EOBT, strips without runway last');
// no sort/grouping by stand or apron area: that mode is gone, whatever apronArea a strip carries
// (by area the order would be B, A, C - by callsign it is A, B, C)
const onApron = [s('C'), s('A', { apronArea: 'sued' }), s('B', { apronArea: 'nord' })];
assert.deepEqual(names([...onApron].sort(sortFor('apron', callsignSort))), ['A', 'B', 'C'], 'an "apron" mode no longer exists - plain callsign order');
assert.equal(sortFor('apron', callsignSort), callsignSort);
assert.equal(sortFor('eobt', callsignSort), eobtSort);
assert.equal(sortFor('something-else', callsignSort), callsignSort, 'unknown mode -> callsign');

const runwayLabel = groupLabelFor('runway');
assert.equal(runwayLabel(s('A', { runway: '25C' })), 'RUNWAY 25C');
assert.equal(runwayLabel(s('A')), 'NO RUNWAY');
assert.equal(groupLabelFor('apron'), null, 'no group headers by apron area');
assert.equal(groupLabelFor('callsign'), null, 'no grouping for the plain sorts');
const sortedByRunway = [...onRunways].sort(sortFor('runway', eobtSort));
assert.deepEqual(
  withGroupHeaders(sortedByRunway, runwayLabel).map((e) => [e.strip.callsign, e.header]),
  [['A', 'RUNWAY 18'], ['B', 'RUNWAY 25C'], ['C', undefined], ['N', 'NO RUNWAY']],
  'a header wherever the group changes'
);
assert.deepEqual(
  withGroupHeaders([s('B', { runway: '25C' }), s('A', { runway: '18' }), s('C', { runway: '25C' })], runwayLabel).map((e) => e.header),
  ['RUNWAY 25C', 'RUNWAY 18', 'RUNWAY 25C'],
  'after a manual move the headers describe what is really adjacent'
);
assert.deepEqual(withGroupHeaders([s('A'), s('B')], null).map((e) => e.header), [undefined, undefined]);

console.log('boardOrder.check.mjs: board ordering + assumedAt keys ok');
