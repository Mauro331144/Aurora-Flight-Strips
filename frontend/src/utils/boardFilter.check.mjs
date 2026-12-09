// `node frontend/src/utils/boardFilter.check.mjs` - which strips the active board shows, and what REAKTIVIEREN does.
// Not imported by the app, so it never reaches the bundle.
import assert from 'node:assert/strict';
import { isInbound, isOutbound, onBoard, displayDirection, boardDirectionFor, reactivatePatch } from './boardFilter.js';

// last-fix ETO (HHMM, UTC) the given number of minutes from now
const etoIn = (min) => {
  const d = new Date(Date.now() + min * 60000);
  return String(d.getUTCHours()).padStart(2, '0') + String(d.getUTCMinutes()).padStart(2, '0');
};

// --- the board rules as before: EDDF arrival inside the 30 min window / EDDF departure ---
assert.equal(isInbound({ arrival: 'EDDF', lastFixEto: etoIn(10) }), true);
assert.equal(isInbound({ arrival: 'EDDF', lastFixEto: etoIn(90) }), false, 'more than 30 min out: not on the board');
assert.equal(isInbound({ arrival: 'EDDF' }), true, 'no path data: fail open');
assert.equal(isOutbound({ departure: 'EDDF' }), true);
assert.equal(onBoard({ departure: 'EDLL', arrival: 'EGLL' }), false);
assert.equal(onBoard({ departure: '', arrival: '' }), false, 'a strip whose flight plan never arrived is on no board');
assert.equal(onBoard({ departure: 'EDDF', archived: true }), false, 'archived stays off the board');

// --- the reported case: a flight to Frankfurt whose plan is missing - the controller puts it on the board ---
const planless = { callsign: 'DLH1AB', departure: '', arrival: '' };
assert.equal(boardDirectionFor(planless), null, 'no EDDF side known -> the controller chooses');
const forced = { ...planless, ...reactivatePatch(planless, 'inbound') };
assert.deepEqual(reactivatePatch(planless, 'inbound'), { archived: false, boardOverride: 'inbound' });
assert.equal(isInbound(forced), true);
assert.equal(onBoard(forced), true);
assert.equal(displayDirection(forced), 'inbound');
assert.equal(isInbound({ ...forced, archived: true }), false, 'the strip\'s ✕ still wins over the override');

// --- an inbound the window hides: REAKTIVIEREN forces it ---
const far = { callsign: 'LH2', arrival: 'EDDF', lastFixEto: etoIn(90) };
assert.equal(boardDirectionFor(far), 'inbound');
assert.equal(onBoard(far), false);
assert.equal(isInbound({ ...far, ...reactivatePatch(far, 'inbound') }), true);

// --- ... but a plain archived strip the rules show again gets NO override (it must leave by itself later) ---
const archived = { callsign: 'LH3', departure: 'EDDF', archived: true };
assert.deepEqual(reactivatePatch(archived, 'outbound'), { archived: false, boardOverride: null });
assert.deepEqual(reactivatePatch({ ...archived, boardOverride: 'outbound' }, 'outbound'), { archived: false, boardOverride: null }, 'a stale override is dropped');
assert.deepEqual(reactivatePatch({ callsign: 'LH4', arrival: 'EDDF', lastFixEto: etoIn(5), archived: true }, 'inbound'), { archived: false, boardOverride: null });

// --- the inbound window is a setting (15/30/45/60 min), 30 stays the default ---
const in40 = { arrival: 'EDDF', lastFixEto: etoIn(40) };
assert.equal(isInbound(in40), false, '40 min out is outside the default 30');
assert.equal(isInbound(in40, 45), true, '... but inside a 45 min window');
assert.equal(isInbound({ arrival: 'EDDF', lastFixEto: etoIn(20) }, 15), false, '20 min out is outside a 15 min window');
assert.equal(isInbound({ arrival: 'EDDF', lastFixEto: etoIn(10) }, 15), true);
assert.equal(isInbound({ arrival: 'EDDF', lastFixEto: etoIn(-10) }, 15), true, 'the 15 min grace after the ETO is not part of the setting');
assert.equal(onBoard(in40, 60), true);
assert.equal(onBoard(in40), false);
assert.deepEqual(reactivatePatch({ ...in40, archived: true }, 'inbound', 60), { archived: false, boardOverride: null }, 'inside a wider window the rules show it again');
assert.deepEqual(reactivatePatch({ ...in40, archived: true }, 'inbound', 30), { archived: false, boardOverride: 'inbound' });

console.log('boardFilter.check.mjs: ok');
