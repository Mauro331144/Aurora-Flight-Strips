// `node frontend/src/constants/airportNames.check.mjs` - the destination decoder: curated name first, then the connector's list. Not imported by the app.
// The check runs in English (no stored language); the German forms are dictionary entries keyed by the English name.
import assert from 'node:assert/strict';
import { AIRPORT_NAMES, knownAirportName, lookupAirportName } from './airportNames.js';
import { DE } from '../i18n/de.js';

// curated names win and are found whatever the case/blanks
assert.equal(knownAirportName('EDDM'), 'Munich');
assert.equal(knownAirportName(' eddm '), 'Munich');
assert.equal(DE[AIRPORT_NAMES.EDDM], 'München', 'German: the table value is the dictionary key');
assert.equal(DE[AIRPORT_NAMES.LOWW], 'Wien');
assert.equal(AIRPORT_NAMES.EDDH, 'Hamburg', 'a name that is the same in German has no dictionary entry');
assert.equal(DE.Hamburg, undefined);
assert.equal(knownAirportName('GCLP'), null, 'not in the small table - the connector is asked');
for (const none of ['', null, undefined, 'constructor', '__proto__']) assert.equal(knownAirportName(none), null);

// the connector's answer: city + country name in the interface language, asked once per code
const calls = [];
const lookup = async (code) => {
  calls.push(code);
  return { GCLP: { city: 'Las Palmas', country: 'ES' }, LIEE: { city: 'Cagliari', country: 'IT' }, ZZZA: { city: 'Nowhere', country: '' } }[code] ?? null;
};
assert.equal(await lookupAirportName('GCLP', lookup), 'Las Palmas (Spain)');
assert.equal(await lookupAirportName('gclp', lookup), 'Las Palmas (Spain)', 'same code, same answer');
assert.deepEqual(calls, ['GCLP'], 'asked once, then remembered');
assert.equal(await lookupAirportName('LIEE', lookup), 'Cagliari (Italy)');
assert.equal(await lookupAirportName('ZZZA', lookup), 'Nowhere', 'no country: just the city');
assert.equal(await lookupAirportName('QQQQ', lookup), null, 'the connector does not know it either');

// no answer at all (connector unreachable) is not remembered: the next tap asks again
let up = false;
const flaky = async () => {
  if (!up) throw new Error('Keine Verbindung zum Connector');
  return { city: 'Bergen', country: 'NO' };
};
await assert.rejects(lookupAirportName('ENBR', flaky), /Keine Verbindung/);
up = true;
assert.equal(await lookupAirportName('ENBR', flaky), 'Bergen (Norway)', 'asked again after the failure');

console.log('airportNames.check.mjs: ok');
