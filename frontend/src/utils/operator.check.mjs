// `node frontend/src/utils/operator.check.mjs` - callsign -> operator decode. Not imported by the app, so it
// never reaches the bundle.
import assert from 'node:assert/strict';
import { decodeOperator } from './operator.js';

const airlines = { TUI: 'TUI JET', DLH: 'LUFTHANSA', BAW: 'SPEEDBIRD', DEA: 'SOME AIRLINE', TOM: 'TOMJET' };

// The reported case: the ICAO code TUI decodes to its radiotelephony callsign.
assert.equal(decodeOperator('TUI4AB', airlines), 'TUI JET');
assert.equal(decodeOperator('DLH9HG', airlines), 'LUFTHANSA');
assert.equal(decodeOperator('BAW16', airlines), 'SPEEDBIRD');
assert.equal(decodeOperator('tui4ab', airlines), 'TUI JET', 'callsigns are matched case-insensitively');
assert.equal(decodeOperator('TOM1TS', airlines), 'TOMJET', 'TUI Airways (UK) is a different designator than TUI');

// A registration / private callsign is not an airline callsign, even if its first three letters are a designator.
assert.equal(decodeOperator('DEABC', airlines), null);
assert.equal(decodeOperator('DEABC', airlines, 'RMK/CS/GECKO'), 'GECKO');
assert.equal(decodeOperator('N123AB', airlines), null);
assert.equal(decodeOperator('D-EABC', airlines), null);

// Unknown designator / nothing to go on.
assert.equal(decodeOperator('XYZ12', airlines), null);
assert.equal(decodeOperator('XYZ12', airlines, 'PBN/A1 DOF/261014 OPR/XYZ'), null);
assert.equal(decodeOperator('XYZ12', airlines, 'RMK/CS/skyfox'), 'SKYFOX');
assert.equal(decodeOperator('', airlines), null);
assert.equal(decodeOperator(null, null, null), null);
assert.equal(decodeOperator('TUI4AB', undefined), null, 'no table yet (socket not connected) is not an error');

console.log('operator.check.mjs: callsign decode ok');
