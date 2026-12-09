const fs = require('node:fs');

// ICAO code -> { city, country } for the destination decoder of the outbound strips: the
// frontend only knows ~180 airports by their German names (constants/airportNames.js) and asks
// here for every other code - ICAO_Airports.json holds all ~19,800 airports of OurAirports
// (scripts/fetch-airports.js). `country` is the ISO code, the frontend turns it into a name.
function createAirportLookup(file) {
  let airports = {};
  try {
    airports = JSON.parse(fs.readFileSync(file, 'utf8')).airports || {};
  } catch {
    console.warn(`[airports] ${file} nicht lesbar - unbekannte Zielflughäfen bleiben "Unknown Airport" (npm run fetch:airports).`);
  }
  console.log(`[airports] ${Object.keys(airports).length} Flughäfen aus ${file}`);

  return (icao) => {
    const code = String(icao ?? '').trim().toUpperCase();
    const hit = /^[A-Z]{4}$/.test(code) ? airports[code] : null; // 4 letters: no way to hit a prototype key
    return hit ? { city: hit[0], country: hit[1] } : null;
  };
}

module.exports = { createAirportLookup };

// `node src/airports.js`
if (require.main === module) {
  const assert = require('node:assert/strict');
  const os = require('node:os');
  const path = require('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-airports-'));
  const file = path.join(dir, 'ICAO_Airports.json');
  try {
    fs.writeFileSync(file, JSON.stringify({ airports: { LPFR: ['Faro', 'PT'], BIKF: ['Reykjavík', 'IS'], ZZZA: ['Nowhere', ''] } }));
    const lookup = createAirportLookup(file);
    assert.deepEqual(lookup('LPFR'), { city: 'Faro', country: 'PT' });
    assert.deepEqual(lookup(' bikf '), { city: 'Reykjavík', country: 'IS' }, 'case and blanks do not matter');
    assert.equal(lookup('ZZZA').country, '', 'an airport without a country is still found');
    for (const junk of ['XXXX', '', 'EDD', 'EDDMM', '__proto__', 'toString', null, undefined, 42, {}]) {
      assert.equal(lookup(junk), null, `no hit for ${JSON.stringify(junk)}`);
    }
    // a missing / broken file is no reason to fail: every lookup just says "unknown"
    const warn = console.warn;
    console.warn = () => {};
    try {
      assert.equal(createAirportLookup(path.join(dir, 'missing.json'))('LPFR'), null);
      fs.writeFileSync(file, '{ not json');
      assert.equal(createAirportLookup(file)('LPFR'), null);
    } finally {
      console.warn = warn;
    }
    console.log('airports: ok');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
