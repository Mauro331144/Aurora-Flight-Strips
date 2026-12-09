// `node frontend/src/utils/geo.check.mjs` - coordinate parsing. Not imported by the app.
import assert from 'node:assert/strict';
import { parseCoord } from './geo.js';

assert.equal(parseCoord('50.047797'), 50.047797, 'real Aurora: signed decimal degrees');
assert.equal(parseCoord('8.564934'), 8.564934);
assert.equal(parseCoord('-0.454295'), -0.454295, 'west of Greenwich');
assert.equal(parseCoord('50.0379N'), 50.0379, 'doc style with hemisphere letter');
assert.equal(parseCoord('008.5622E'), 8.5622);
assert.equal(parseCoord('51.4700S'), -51.47);
assert.equal(parseCoord('000.4543W'), -0.4543);
assert.equal(parseCoord(''), null);
assert.equal(parseCoord(undefined), null);
assert.equal(parseCoord('abc'), null);
console.log('geo.check.mjs: ok');
