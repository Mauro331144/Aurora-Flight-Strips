// Regenerates ICAO_Airports.json: ICAO code -> [city, country] for every airport
// of the OurAirports database (public domain), the fallback of the outbound
// strip's destination decoder for airports the frontend's own small German table
// (frontend/src/constants/airportNames.js: "EDDM - München") does not know -
// before this, anything else read "Unknown Airport". Run it by hand now and then:
//
//   npm run fetch:airports                    (downloads the list)
//   npm run fetch:airports -- airports.csv    (reads a copy you saved)
//
// Source: https://ourairports.com/data/ - one CSV, no registration, no page
// scraping (the airport list on opennav.com has no bulk download). The release
// build never touches the network: stage-release-assets.js copies the committed
// JSON, the connector answers lookups from it (backend/src/airports.js).
const fs = require('node:fs');
const path = require('node:path');

const URL = 'https://davidmegginson.github.io/ourairports-data/airports.csv';
const OUT = path.join(__dirname, '..', 'ICAO_Airports.json');
const ICAO = /^[A-Z]{4}$/;

// RFC 4180: quoted fields may hold commas, line breaks and doubled quotes.
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

// -> { ICAO: [city, country] }. The ICAO code is the `icao_code` column or, where that is empty, a
// four-letter `ident` (OurAirports idents of ICAO airports); closed airports are left out. The city is
// the municipality, the airport's own name where there is none.
function buildAirports(csv) {
  const [header, ...rows] = parseCsv(csv);
  const col = Object.fromEntries(header.map((name, i) => [name, i]));
  const airports = {};
  for (const r of rows) {
    if (r[col.type] === 'closed') continue;
    const code = ICAO.test(r[col.icao_code]) ? r[col.icao_code] : ICAO.test(r[col.ident]) ? r[col.ident] : null;
    if (!code || airports[code]) continue;
    const city = (r[col.municipality] || r[col.name] || '').trim();
    if (city) airports[code] = [city, r[col.iso_country] || ''];
  }
  return airports;
}

module.exports = { parseCsv, buildAirports };

if (process.argv.includes('--selftest')) {
  const assert = require('node:assert/strict');
  const csv = [
    '"id","ident","type","name","iso_country","municipality","icao_code"',
    '1,"EDDM","large_airport","Munich Airport","DE","Munich","EDDM"',
    '2,"00A","heliport","Total RF Heliport","US","Bensalem",',
    '3,"LPFR","medium_airport","Faro Airport","PT","Faro","LPFR"',
    '4,"XXXX","closed","Old Field","DE","Nowhere","XXXX"',
    '5,"ABCD","small_airport","Smith, John ""Field""","US","","ABCD"',
    '6,"K9X9","small_airport","Local Strip","US","Somewhere","K9X9"',
    '7,"ESSA","large_airport","Stockholm Arlanda","SE","Stockholm","ESSA"',
    '8,"ESSA","large_airport","Duplicate","SE","Elsewhere","ESSA"',
  ].join('\r\n');
  assert.deepEqual(parseCsv('a,"b,c","d ""e"""\nx,,y'), [['a', 'b,c', 'd "e"'], ['x', '', 'y']]);
  const airports = buildAirports(csv);
  assert.deepEqual(airports.EDDM, ['Munich', 'DE']);
  assert.deepEqual(airports.LPFR, ['Faro', 'PT']);
  assert.deepEqual(airports.ABCD, ['Smith, John "Field"', 'US'], 'no municipality: the airport name, quotes and comma intact');
  assert.equal(airports.XXXX, undefined, 'closed airports are left out');
  assert.equal(airports['00A'], undefined, 'a local code is no ICAO code');
  assert.equal(airports.K9X9, undefined, 'letters AND digits is no ICAO code');
  assert.deepEqual(airports.ESSA, ['Stockholm', 'SE'], 'the first row of a code wins');
  console.log('fetch-airports.js: ok');
  process.exit(0);
}

if (require.main === module) {
  (async () => {
    let csv;
    if (process.argv[2]) {
      csv = fs.readFileSync(process.argv[2], 'utf8');
    } else {
      const res = await fetch(URL);
      if (!res.ok) throw new Error(`OurAirports answered HTTP ${res.status} - save the file from ${URL} and pass its path: npm run fetch:airports -- airports.csv`);
      csv = await res.text();
    }
    const airports = buildAirports(csv);
    const count = Object.keys(airports).length;
    if (count < 5000 || !airports.EDDM || !airports.KJFK) throw new Error(`Unexpected content (${count} airports, EDDM=${airports.EDDM}) - column layout changed?`);
    const sorted = Object.fromEntries(Object.entries(airports).sort(([a], [b]) => a.localeCompare(b)));
    fs.writeFileSync(
      OUT,
      JSON.stringify({
        source: 'OurAirports airports.csv (public domain), ICAO airports that are not closed: ICAO -> [municipality or name, country]',
        url: URL,
        fetched: new Date().toISOString().slice(0, 10),
        airports: sorted,
      })
    );
    console.log(`${count} airports -> ${OUT} (${Math.round(fs.statSync(OUT).size / 1024)} KB)`);
  })().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
