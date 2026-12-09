// Regenerates ICAO_Runways.json: position, elevation and runways of every airport of the OurAirports
// database (public domain) - what the autofill of a NEW airport starts from (backend/src/airportAutofill.js:
// "type the ICAO code, get a first profile"). Run it by hand now and then:
//
//   npm run fetch:runways                                   (downloads both lists)
//   npm run fetch:runways -- airports.csv runways.csv       (reads copies you saved)
//
// Source: https://ourairports.com/data/ - two CSVs, no registration. The release build never touches the
// network: stage-release-assets.js copies the committed JSON.
//
// Per airport: { n: name, c: city, k: country, la/lo: position, e: elevation ft, r: [[end, true heading,
// end, true heading, length ft], ...] }. The headings are TRUE (METAR wind is true too); where OurAirports
// has none, the bearing between the two thresholds is used, and only then the runway number times ten.
const fs = require('node:fs');
const path = require('node:path');
const { parseCsv } = require('./fetch-airports');

const BASE = 'https://davidmegginson.github.io/ourairports-data/';
const OUT = path.join(__dirname, '..', 'ICAO_Runways.json');
const ICAO = /^[A-Z]{4}$/;
const SKIP_TYPES = new Set(['closed', 'heliport', 'seaplane_base', 'balloonport']);

const table = (csv) => {
  const [header, ...rows] = parseCsv(csv);
  const col = Object.fromEntries(header.map((name, i) => [name, i]));
  return { col, rows };
};

// "9" -> "09", "26l" -> "26L"; anything that is no runway end (helipads "H1", "NE", "03/21") -> null
function endName(ident) {
  const m = /^(\d{1,2})([LCR]?)$/.exec(String(ident || '').trim().toUpperCase());
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 1 && n <= 36 ? `${String(n).padStart(2, '0')}${m[2]}` : null;
}

// initial great-circle bearing from point 1 to point 2, degrees true
function bearing(lat1, lon1, lat2, lon2) {
  const rad = Math.PI / 180;
  const y = Math.sin((lon2 - lon1) * rad) * Math.cos(lat2 * rad);
  const x = Math.cos(lat1 * rad) * Math.sin(lat2 * rad) - Math.sin(lat1 * rad) * Math.cos(lat2 * rad) * Math.cos((lon2 - lon1) * rad);
  return ((Math.atan2(y, x) / rad) + 360) % 360;
}

function buildRunways(airportsCsv, runwaysCsv) {
  const a = table(airportsCsv);
  const airports = {};
  const byRef = new Map(); // OurAirports id -> ICAO code
  for (const r of a.rows) {
    if (SKIP_TYPES.has(r[a.col.type])) continue;
    const code = ICAO.test(r[a.col.icao_code]) ? r[a.col.icao_code] : ICAO.test(r[a.col.ident]) ? r[a.col.ident] : null;
    if (!code || airports[code]) continue;
    const lat = Number(r[a.col.latitude_deg]);
    const lon = Number(r[a.col.longitude_deg]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || r[a.col.latitude_deg] === '') continue;
    airports[code] = {
      n: (r[a.col.name] || '').trim(),
      c: (r[a.col.municipality] || '').trim(),
      k: r[a.col.iso_country] || '',
      la: Math.round(lat * 1e5) / 1e5,
      lo: Math.round(lon * 1e5) / 1e5,
      e: r[a.col.elevation_ft] === '' ? 0 : Math.round(Number(r[a.col.elevation_ft])) || 0,
      r: [],
    };
    byRef.set(r[a.col.id], code);
  }

  const t = table(runwaysCsv);
  const get = (row, name) => row[t.col[name]];
  for (const row of t.rows) {
    const code = byRef.get(get(row, 'airport_ref'));
    if (!code || get(row, 'closed') === '1' || /water/i.test(get(row, 'surface') || '')) continue;
    const le = endName(get(row, 'le_ident'));
    const he = endName(get(row, 'he_ident'));
    if (!le || !he) continue;
    const heading = (side, ident) => {
      const given = Number(get(row, `${side}_heading_degT`));
      if (get(row, `${side}_heading_degT`) !== '' && Number.isFinite(given)) return Math.round(given * 10) / 10;
      const [fromLat, fromLon, toLat, toLon] = ['le_latitude_deg', 'le_longitude_deg', 'he_latitude_deg', 'he_longitude_deg'].map((k) => Number(get(row, k)));
      const both = [fromLat, fromLon, toLat, toLon].every(Number.isFinite) && get(row, 'le_latitude_deg') !== '' && get(row, 'he_latitude_deg') !== '';
      if (both) return Math.round((side === 'le' ? bearing(fromLat, fromLon, toLat, toLon) : bearing(toLat, toLon, fromLat, fromLon)) * 10) / 10;
      return Number(ident.slice(0, 2)) * 10;
    };
    airports[code].r.push([le, heading('le', le), he, heading('he', he), Math.round(Number(get(row, 'length_ft')) || 0)]);
  }
  for (const [code, airport] of Object.entries(airports)) if (airport.r.length === 0) delete airports[code];
  return airports;
}

module.exports = { buildRunways, endName, bearing };

// (not "--selftest": fetch-airports.js, required above, answers to that one itself and exits)
if (process.argv.includes('--selftest-runways')) {
  const assert = require('node:assert/strict');
  assert.equal(endName('9'), '09');
  assert.equal(endName('26l'), '26L');
  assert.equal(endName('H1'), null);
  assert.equal(endName('NE'), null);
  assert.equal(endName('37'), null);
  assert.ok(Math.abs(bearing(50, 8, 50, 9) - 89.6) < 0.5, 'east-ish');
  const airportsCsv = [
    '"id","ident","type","name","latitude_deg","longitude_deg","elevation_ft","iso_country","municipality","icao_code"',
    '1,"EDDM","large_airport","Munich Airport",48.353802,11.7861,1487,"DE","Munich","EDDM"',
    '2,"EDHX","heliport","Pad",50,8,10,"DE","Somewhere","EDHX"',
    '3,"EDXX","small_airport","No Runway",50,8,10,"DE","Nowhere","EDXX"',
    '4,"EDXY","small_airport","Closed Only",50,8,10,"DE","Nowhere","EDXY"',
    '5,"EDXZ","small_airport","Heading From Thresholds",50,8,100,"DE","Town","EDXZ"',
  ].join('\n');
  const runwaysCsv = [
    '"id","airport_ref","length_ft","surface","closed","le_ident","le_latitude_deg","le_longitude_deg","le_heading_degT","he_ident","he_latitude_deg","he_longitude_deg","he_heading_degT"',
    '10,1,13123,"ASP",0,"08L",48.34,11.76,82.1,"26R",48.35,11.82,262.1',
    '11,1,13123,"ASP",0,"08R",48.36,11.76,82.1,"26L",48.37,11.82,262.1',
    '12,1,500,"ASP",0,"H1",,,,"",,,',
    '13,4,3000,"ASP",1,"09",,,,"27",,,',
    '14,5,3000,"GRS",0,"9",50,8,,"27",50,8.05,',
    '15,5,900,"WATER",0,"09W",,,,"27W",,,',
  ].join('\n');
  const airports = buildRunways(airportsCsv, runwaysCsv);
  assert.deepEqual(Object.keys(airports).sort(), ['EDDM', 'EDXZ'], 'heliports, airports without usable runways and closed ones are left out');
  assert.deepEqual(airports.EDDM.r, [['08L', 82.1, '26R', 262.1, 13123], ['08R', 82.1, '26L', 262.1, 13123]]);
  assert.deepEqual([airports.EDDM.n, airports.EDDM.c, airports.EDDM.k, airports.EDDM.la, airports.EDDM.lo, airports.EDDM.e], ['Munich Airport', 'Munich', 'DE', 48.3538, 11.7861, 1487]);
  const [le, hdgLe, he, hdgHe] = airports.EDXZ.r[0];
  assert.deepEqual([le, he], ['09', '27']);
  assert.ok(Math.abs(hdgLe - 90) < 1 && Math.abs(hdgHe - 270) < 1, 'no heading given: the bearing between the thresholds');
  console.log('fetch-runways.js: ok');
  process.exit(0);
}

if (require.main === module) {
  (async () => {
    const read = async (arg, name) => {
      if (arg) return fs.readFileSync(arg, 'utf8');
      const res = await fetch(BASE + name);
      if (!res.ok) throw new Error(`OurAirports answered HTTP ${res.status} for ${name} - save the file from ${BASE}${name} and pass its path`);
      return res.text();
    };
    const airports = buildRunways(await read(process.argv[2], 'airports.csv'), await read(process.argv[3], 'runways.csv'));
    const count = Object.keys(airports).length;
    if (count < 3000 || !airports.EDDM || !airports.KJFK || !airports.EDDF) throw new Error(`Unexpected content (${count} airports) - column layout changed?`);
    const sorted = Object.fromEntries(Object.entries(airports).sort(([x], [y]) => x.localeCompare(y)));
    fs.writeFileSync(
      OUT,
      JSON.stringify({
        source: 'OurAirports airports.csv + runways.csv (public domain), ICAO airports with at least one usable runway',
        url: BASE,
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
