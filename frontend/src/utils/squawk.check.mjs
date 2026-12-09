// `node frontend/src/utils/squawk.check.mjs` - when a squawk counts as deviating. Not imported by the app.
import assert from 'node:assert/strict';
import { squawkMismatch } from './squawk.js';

assert.equal(squawkMismatch('1234', '2000'), true, 'transmitting 2000 instead of the assigned 1234');
assert.equal(squawkMismatch('1234', '1234'), false);
assert.equal(squawkMismatch('0123', '123'), false, 'leading zeros do not make a deviation');
assert.equal(squawkMismatch(1234, '1234'), false, 'number vs string');
assert.equal(squawkMismatch('', '2000'), false, 'nothing assigned yet - nothing to deviate from');
assert.equal(squawkMismatch('1234', ''), false, 'live code unknown');
assert.equal(squawkMismatch(undefined, undefined), false);
console.log('squawk.check.mjs: ok');
