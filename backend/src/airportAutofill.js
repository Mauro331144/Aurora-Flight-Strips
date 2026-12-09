const fs = require('node:fs');
const { sanitize, genericSeats } = require('./airportProfile');
const { declination, decimalYear, MODEL } = require('./magneticVariation');

// "Type an ICAO code, get a first profile" - the autofill of the airport editor (README "Airport profiles").
// It starts from ICAO_Runways.json (OurAirports, `npm run fetch:runways`): name, position, elevation and the
// runways with their TRUE headings. The profile keeps MAGNETIC headings (what the charts print, 25 = 246; the
// wind code turns them back to true with the declination, because a METAR wind is true), so the declination
// of the place - World Magnetic Model, magneticVariation.js - is taken off. Everything else a profile needs is
// derived or left generic, and `meta.unverified` names what a human has to confirm (the editor shows it until
// they do).
//
// The runway configurations are the interesting part: every runway end belongs to one operating direction,
// ends within CLUSTER_DEG of each other are one (EDDM: 08L+08R and 26L+26R -> "08" and "26"). The longest
// direction comes first and becomes the default; at equal length the western one (larger heading), because
// westerly winds prevail over most of the airports the tool is meant for.
const CLUSTER_DEG = 20;
const MAX_CONFIGS = 6; // what the profile format allows
const MAX_RUNWAYS = 12; // per configuration, ditto

// Transition altitude: 5000 ft is only the assumption of the profile format; these are known nationwide values.
const TRANSITION_FT = { US: 18000, CA: 18000 };

// Time zone of the country's main part. Countries that span several (US, CA, AU, BR, RU, MX, ID ...) are left
// out and get UTC - there is no rule that picks the right one without a map. The timezone is always listed as
// unverified anyway.
const ZONES = {
  'Europe/London': 'GB GG JE IM', 'Europe/Dublin': 'IE', 'Atlantic/Reykjavik': 'IS', 'Europe/Lisbon': 'PT', 'Europe/Madrid': 'ES',
  'Europe/Paris': 'FR MC', 'Europe/Brussels': 'BE', 'Europe/Amsterdam': 'NL', 'Europe/Luxembourg': 'LU', 'Europe/Berlin': 'DE',
  'Europe/Zurich': 'CH LI', 'Europe/Vienna': 'AT', 'Europe/Rome': 'IT VA SM MT', 'Europe/Andorra': 'AD',
  'Europe/Copenhagen': 'DK', 'Europe/Oslo': 'NO', 'Europe/Stockholm': 'SE', 'Europe/Helsinki': 'FI',
  'Europe/Tallinn': 'EE', 'Europe/Riga': 'LV', 'Europe/Vilnius': 'LT', 'Europe/Warsaw': 'PL', 'Europe/Prague': 'CZ',
  'Europe/Bratislava': 'SK', 'Europe/Budapest': 'HU', 'Europe/Ljubljana': 'SI', 'Europe/Zagreb': 'HR', 'Europe/Belgrade': 'RS XK',
  'Europe/Sarajevo': 'BA', 'Europe/Podgorica': 'ME', 'Europe/Skopje': 'MK', 'Europe/Tirane': 'AL',
  'Europe/Athens': 'GR', 'Asia/Nicosia': 'CY', 'Europe/Sofia': 'BG', 'Europe/Bucharest': 'RO', 'Europe/Chisinau': 'MD',
  'Europe/Kiev': 'UA', 'Europe/Minsk': 'BY', 'Europe/Istanbul': 'TR',
  'Asia/Jerusalem': 'IL', 'Asia/Amman': 'JO', 'Asia/Beirut': 'LB', 'Asia/Damascus': 'SY', 'Asia/Baghdad': 'IQ', 'Asia/Tehran': 'IR',
  'Asia/Riyadh': 'SA YE', 'Asia/Kuwait': 'KW', 'Asia/Qatar': 'QA', 'Asia/Bahrain': 'BH', 'Asia/Dubai': 'AE', 'Asia/Muscat': 'OM',
  'Asia/Yerevan': 'AM', 'Asia/Baku': 'AZ', 'Asia/Tbilisi': 'GE',
  'Asia/Kolkata': 'IN', 'Asia/Karachi': 'PK', 'Asia/Kabul': 'AF', 'Asia/Dhaka': 'BD', 'Asia/Colombo': 'LK', 'Asia/Kathmandu': 'NP',
  'Indian/Maldives': 'MV', 'Asia/Thimphu': 'BT', 'Asia/Yangon': 'MM', 'Asia/Bangkok': 'TH', 'Asia/Phnom_Penh': 'KH',
  'Asia/Vientiane': 'LA', 'Asia/Ho_Chi_Minh': 'VN', 'Asia/Kuala_Lumpur': 'MY', 'Asia/Singapore': 'SG', 'Asia/Brunei': 'BN',
  'Asia/Manila': 'PH', 'Asia/Dili': 'TL', 'Asia/Shanghai': 'CN', 'Asia/Hong_Kong': 'HK', 'Asia/Macau': 'MO', 'Asia/Taipei': 'TW',
  'Asia/Tokyo': 'JP', 'Asia/Seoul': 'KR', 'Asia/Pyongyang': 'KP', 'Asia/Tashkent': 'UZ', 'Asia/Bishkek': 'KG',
  'Asia/Dushanbe': 'TJ', 'Asia/Ashgabat': 'TM',
  'Africa/Cairo': 'EG', 'Africa/Tripoli': 'LY', 'Africa/Tunis': 'TN', 'Africa/Algiers': 'DZ', 'Africa/Casablanca': 'MA',
  'Africa/Khartoum': 'SD', 'Africa/Juba': 'SS', 'Africa/Addis_Ababa': 'ET', 'Africa/Nairobi': 'KE', 'Africa/Dar_es_Salaam': 'TZ',
  'Africa/Kampala': 'UG', 'Africa/Lagos': 'NG', 'Africa/Accra': 'GH', 'Africa/Abidjan': 'CI', 'Africa/Dakar': 'SN',
  'Africa/Luanda': 'AO', 'Africa/Maputo': 'MZ', 'Africa/Harare': 'ZW', 'Africa/Lusaka': 'ZM', 'Africa/Windhoek': 'NA',
  'Africa/Gaborone': 'BW', 'Africa/Johannesburg': 'ZA', 'Indian/Mauritius': 'MU', 'Indian/Antananarivo': 'MG',
  'America/Argentina/Buenos_Aires': 'AR', 'America/Santiago': 'CL', 'America/Bogota': 'CO', 'America/Lima': 'PE',
  'America/Caracas': 'VE', 'America/Montevideo': 'UY', 'America/La_Paz': 'BO', 'America/Asuncion': 'PY', 'America/Guayaquil': 'EC',
  'America/Panama': 'PA', 'America/Costa_Rica': 'CR', 'America/Guatemala': 'GT', 'America/Tegucigalpa': 'HN',
  'America/Managua': 'NI', 'America/El_Salvador': 'SV', 'America/Belize': 'BZ', 'America/Havana': 'CU',
  'America/Santo_Domingo': 'DO', 'America/Port-au-Prince': 'HT', 'America/Jamaica': 'JM', 'America/Puerto_Rico': 'PR',
  'America/Nassau': 'BS',
  'Pacific/Auckland': 'NZ', 'Pacific/Fiji': 'FJ', 'Pacific/Port_Moresby': 'PG', 'Pacific/Noumea': 'NC', 'Pacific/Tahiti': 'PF',
};
const ZONE_OF = Object.fromEntries(Object.entries(ZONES).flatMap(([zone, countries]) => countries.split(' ').map((c) => [c, zone])));

const angleBetween = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
const round1 = (x) => Math.round(x * 10) / 10;
// mean of headings that may straddle north (358 and 2 -> 0)
function meanHeading(degs) {
  const rad = Math.PI / 180;
  const x = degs.reduce((sum, d) => sum + Math.cos(d * rad), 0);
  const y = degs.reduce((sum, d) => sum + Math.sin(d * rad), 0);
  return (Math.atan2(y, x) / rad + 360) % 360;
}

const SIDE = { L: 0, C: 1, R: 2 };
const byName = (a, b) => a.slice(0, 2).localeCompare(b.slice(0, 2)) || (SIDE[a[2]] ?? 3) - (SIDE[b[2]] ?? 3);

// rows: [[end, true heading, end, true heading, length ft], ...] -> the operating directions, longest first
function operatingDirections(rows) {
  const ends = new Map(); // a runway end listed twice counts once
  for (const [a, headingA, b, headingB, length] of rows) {
    for (const [name, deg] of [[a, headingA], [b, headingB]]) {
      if (!ends.has(name) || length > ends.get(name).length) ends.set(name, { name, deg, length });
    }
  }
  const flows = [];
  for (const end of [...ends.values()].sort((x, y) => y.length - x.length || byName(x.name, y.name))) {
    const flow = flows.find((f) => angleBetween(f.deg, end.deg) <= CLUSTER_DEG);
    if (flow) flow.ends.push(end);
    else flows.push({ deg: end.deg, ends: [end] });
  }
  // the id is the runway number carrying most length; two directions with the same number are one
  const byId = new Map();
  for (const flow of flows) {
    const sums = new Map();
    for (const end of flow.ends) sums.set(end.name.slice(0, 2), (sums.get(end.name.slice(0, 2)) ?? 0) + end.length);
    flow.id = [...sums].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))[0][0];
    if (byId.has(flow.id)) byId.get(flow.id).ends.push(...flow.ends);
    else byId.set(flow.id, flow);
  }
  return [...byId.values()]
    .map((f) => ({ ...f, total: f.ends.reduce((sum, e) => sum + e.length, 0) }))
    .sort((x, y) => y.total - x.total || y.deg - x.deg)
    .slice(0, MAX_CONFIGS);
}

// What is certain about an airport the list does not know (its code) and the generic rest - see build({ blank })
function blankProfile(code) {
  return {
    schema: 1, icao: code, name: code, city: '', country: '', timezone: 'UTC',
    reference: { lat: 0, lon: 0 }, elevationFt: 0, magneticDeclinationDeg: 0, transitionAltitudeFt: 5000,
    stationPrefixes: [code],
    runways: { defaultConfig: '', configs: [], headings: [] },
    seats: genericSeats(),
    meta: { source: 'manual', unverified: [] },
  };
}

function createAutofill(file) {
  let airports; // read at the first request: most starts never autofill anything
  const load = () => {
    if (airports === undefined) {
      try {
        airports = JSON.parse(fs.readFileSync(file, 'utf8')).airports || null;
      } catch {
        airports = null;
        console.warn(`[autofill] ${file} not readable - an airport can only be entered by hand (npm run fetch:runways).`);
      }
    }
    return airports;
  };

  // { ok, profile } (checked by sanitize, not saved) or { ok: false, error }.
  // blank: for an airport the list does not know the setup wizard still wants a start - { ok, blank: true, profile } with the
  // code and the generic rest, NOT a valid profile yet (no runway): the wizard fills it in, the sanitizer checks it at saving.
  function build(icao, { blank = false } = {}) {
    const code = String(icao ?? '').trim().toUpperCase();
    if (!/^[A-Z]{4}$/.test(code)) return { ok: false, error: 'icao: four letters expected' };
    const all = load();
    const a = all?.[code];
    if (!a) {
      if (blank) return { ok: true, blank: true, profile: blankProfile(code) };
      return { ok: false, error: all ? `${code} is not in the airport list - enter the airport by hand` : 'The airport list (ICAO_Runways.json) is missing - enter the airport by hand' };
    }

    const flows = operatingDirections(a.r);
    const configs = flows.map((flow) => {
      const runways = flow.ends.slice(0, MAX_RUNWAYS).map((e) => e.name).sort(byName);
      const center = runways.length >= 3 ? runways.find((r) => r.endsWith('C')) : null;
      return { id: flow.id, runways, centerRunway: center ?? null };
    });
    // OurAirports' headings are TRUE, the profile keeps them MAGNETIC (see the top). Where OurAirports only has the
    // runway number times ten (EDDF 18/36: 180/360), that already is a magnetic estimate: kept as it is, and listed.
    const declinationDeg = round1(declination(a.la, a.lo));
    const degsOfNumber = new Map();
    let estimated = false;
    for (const flow of flows) {
      for (const end of flow.ends) {
        const number = end.name.slice(0, 2);
        const guess = end.deg === Number(number) * 10;
        estimated ||= guess;
        degsOfNumber.set(number, [...(degsOfNumber.get(number) ?? []), guess ? end.deg : end.deg - declinationDeg]);
      }
    }

    const country = a.k || '';
    const unverified = ['timezone', 'stationPrefixes', 'runways.configs', 'seats'];
    if (estimated) unverified.push('runways.headings');
    if (!TRANSITION_FT[country]) unverified.push('transitionAltitudeFt');
    // the model is good for five years; after that the figure is a guess again
    if (decimalYear(new Date()) >= MODEL.epoch + 5) unverified.push('magneticDeclinationDeg');

    return sanitize({
      schema: 1,
      icao: code,
      name: a.n.slice(0, 80) || code,
      city: a.c.slice(0, 60),
      country,
      timezone: ZONE_OF[country] ?? 'UTC',
      reference: { lat: a.la, lon: a.lo },
      elevationFt: a.e,
      magneticDeclinationDeg: declinationDeg,
      transitionAltitudeFt: TRANSITION_FT[country] ?? 5000,
      stationPrefixes: [code],
      runways: {
        defaultConfig: configs[0].id,
        configs,
        headings: [...degsOfNumber].sort(([x], [y]) => x.localeCompare(y)).map(([runway, degs]) => ({ runway, deg: round1(meanHeading(degs)) })),
      },
      meta: { source: 'autofill', unverified },
    });
  }

  // { lat, lon } of an airport of the list; null when it is not in it; undefined when there is no list at all
  // (the shared library's check that a profile sits where its airport is, relay/library.js)
  function lookup(icao) {
    const all = load();
    if (!all) return undefined;
    const code = String(icao ?? '').toUpperCase();
    return Object.hasOwn(all, code) ? { lat: all[code].la, lon: all[code].lo } : null;
  }

  return { build, lookup };
}

module.exports = { createAutofill, operatingDirections, ZONES };

// `node src/airportAutofill.js`
if (require.main === module) {
  const assert = require('node:assert/strict');
  const os = require('node:os');
  const path = require('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-autofill-'));
  const file = path.join(dir, 'ICAO_Runways.json');
  try {
    // every zone of the table is one the runtime knows
    for (const zone of Object.keys(ZONES)) new Intl.DateTimeFormat('en', { timeZone: zone });

    const synthetic = {
      EDDM: { n: 'Munich Airport', c: 'Munich', k: 'DE', la: 48.3538, lo: 11.7861, e: 1487, r: [['08L', 83.4, '26R', 263.4, 13123], ['08R', 83.4, '26L', 263.4, 13123]] },
      // three parallel runways + a crossing one: the C runway is the config's centre runway
      EDTR: { n: 'Triple', c: 'Town', k: 'DE', la: 50, lo: 8, e: 361, r: [['07C', 69.6, '25C', 249.6, 13123], ['07L', 69.6, '25R', 249.6, 9186], ['07R', 69.6, '25L', 249.6, 13123], ['18', 180, '36', 360, 13123]] },
      // a heading across north is one direction, not two
      EDNO: { n: 'North', c: '', k: 'NO', la: 60, lo: 10, e: 700, r: [['36L', 358, '18R', 178, 8000], ['36R', 2, '18L', 182, 8000]] },
      // two runways numbered alike are one direction; a country with several zones gets UTC; the US have 18000 ft
      KDUP: { n: 'Dup', c: 'Somewhere', k: 'US', la: 40, lo: -100, e: 2000, r: [['09', 90, '27', 270, 6000], ['09', 92, '27', 272, 9000]] },
      // more directions than a profile holds: the longest six stay
      KSTR: { n: 'Star', c: '', k: 'US', la: 41, lo: -87, e: 650, r: Array.from({ length: 8 }, (_, i) => [String(i * 4 + 1).padStart(2, '0'), i * 22.5, String(i * 4 + 19).padStart(2, '0'), i * 22.5 + 180, 5000 + i * 1000]) },
      EDLG: { n: 'x'.repeat(200), c: 'y'.repeat(200), k: '', la: 10, lo: 10, e: 5, r: [['09', 90, '27', 270, 3000]] },
    };
    fs.writeFileSync(file, JSON.stringify({ airports: synthetic }));
    const autofill = createAutofill(file);
    const profile = (icao) => {
      const result = autofill.build(icao);
      assert.equal(result.ok, true, `${icao}: ${result.error}`);
      return result.profile;
    };

    const munich = profile(' eddm ');
    assert.deepEqual(munich.runways.configs.map((c) => [c.id, c.runways, c.centerRunway]), [['26', ['26L', '26R'], null], ['08', ['08L', '08R'], null]]);
    assert.equal(munich.runways.defaultConfig, '26', 'equal length: the western direction leads');
    // OurAirports has TRUE headings, the profile keeps the MAGNETIC ones the charts print: the declination comes off
    const magnetic = (trueDeg, p) => Math.round(((((trueDeg - p.magneticDeclinationDeg) % 360) + 360) % 360) * 10) / 10;
    assert.deepEqual(munich.runways.headings, [{ runway: '08', deg: magnetic(83.4, munich) }, { runway: '26', deg: magnetic(263.4, munich) }]);
    assert.ok(munich.runways.headings[1].deg < 263.4 - 3, 'Munich is about 4 degrees east: magnetic is smaller than true');
    assert.deepEqual([munich.name, munich.country, munich.timezone, munich.elevationFt, munich.stationPrefixes], ['Munich Airport', 'DE', 'Europe/Berlin', 1487, ['EDDM']]);
    assert.ok(munich.magneticDeclinationDeg > 3 && munich.magneticDeclinationDeg < 5.5, `declination ${munich.magneticDeclinationDeg}`);
    assert.equal(munich.meta.source, 'autofill');
    assert.deepEqual(munich.meta.unverified, ['timezone', 'stationPrefixes', 'runways.configs', 'seats', 'transitionAltitudeFt']);
    assert.equal(munich.seats.groups[3].positions[0], 'Approach', 'generic seats');

    const triple = profile('EDTR');
    assert.deepEqual(triple.runways.configs.map((c) => [c.id, c.centerRunway]), [['25', '25C'], ['07', '07C'], ['36', null], ['18', null]]);
    assert.deepEqual(triple.runways.configs[0].runways, ['25C', '25L', '25R'].sort((x, y) => byName(x, y)));

    const north = profile('EDNO');
    assert.deepEqual(north.runways.configs.map((c) => [c.id, c.runways]), [['36', ['36L', '36R']], ['18', ['18L', '18R']]], 'both sides of north are one direction');
    assert.deepEqual(north.runways.headings.map((h) => h.runway), ['18', '36']);
    assert.deepEqual(north.runways.headings, [{ runway: '18', deg: magnetic(180, north) }, { runway: '36', deg: magnetic(360, north) }], '358 and 2 average to north, then the declination comes off');

    const dup = profile('KDUP');
    assert.deepEqual(dup.runways.configs.map((c) => c.id), ['27', '09']);
    assert.equal(dup.timezone, 'UTC');
    assert.equal(dup.transitionAltitudeFt, 18000);
    assert.ok(!dup.meta.unverified.includes('transitionAltitudeFt'));

    const star = profile('KSTR');
    assert.equal(star.runways.configs.length, MAX_CONFIGS);
    assert.ok(star.runways.configs.every((c) => c.runways.length <= MAX_RUNWAYS));

    const long = profile('EDLG');
    assert.deepEqual([long.name.length, long.city.length, long.country], [80, 60, ''], 'over-long names are cut, a missing country stays empty');
    assert.deepEqual(long.runways.headings, [{ runway: '09', deg: 90 }, { runway: '27', deg: 270 }], 'only the runway number x 10: kept, not corrected');
    assert.ok(long.meta.unverified.includes('runways.headings'), 'and listed as an estimate');

    for (const junk of ['', 'EDD', 'EDDMM', 'ED1M', '__proto__', null, undefined, 42, {}]) assert.equal(autofill.build(junk).ok, false, `${JSON.stringify(junk)} is no airport`);
    assert.match(autofill.build('ZZZZ').error, /not in the airport list/);
    // an airport the list does not know still gets a start for the wizard - never for a code that is no code
    const empty = autofill.build('zzzz', { blank: true });
    assert.deepEqual([empty.ok, empty.blank, empty.profile.icao, empty.profile.runways.configs, empty.profile.seats], [true, true, 'ZZZZ', [], genericSeats()]);
    assert.equal(sanitize(empty.profile).ok, false, 'no runway yet: not a valid profile');
    assert.equal(sanitize({ ...empty.profile, runways: { configs: [{ id: '09', runways: ['09'] }] } }).ok, true, 'one runway makes it one');
    assert.equal(autofill.build('EDD', { blank: true }).ok, false);
    assert.equal(autofill.build('EDDM', { blank: true }).blank, undefined, 'a known airport is autofilled, not blanked');
    assert.deepEqual(autofill.lookup('eddm'), { lat: 48.3538, lon: 11.7861 });
    assert.deepEqual([autofill.lookup('ZZZZ'), autofill.lookup('__proto__'), autofill.lookup(null)], [null, null, null]);
    const quiet = console.warn;
    console.warn = () => {};
    try {
      assert.match(createAutofill(path.join(dir, 'missing.json')).build('EDDM').error, /missing/);
      assert.equal(createAutofill(path.join(dir, 'missing.json')).build('EDDM', { blank: true }).blank, true, 'without a list: a blank start');
      assert.equal(createAutofill(path.join(dir, 'missing.json')).lookup('EDDM'), undefined, 'no list: nothing to compare with');
    } finally {
      console.warn = quiet;
    }

    // the real list: Frankfurt comes out like the hand-made profile, and EVERY airport of the list makes a valid profile
    const real = path.join(__dirname, '..', '..', 'ICAO_Runways.json');
    let note = '';
    if (fs.existsSync(real)) {
      const all = createAutofill(real);
      const eddf = all.build('EDDF').profile;
      assert.deepEqual(eddf.runways.configs.slice(0, 2).map((c) => [c.id, c.runways, c.centerRunway]), [['25', ['25L', '25C', '25R'], '25C'], ['07', ['07L', '07C', '07R'], '07C']]);
      assert.equal(eddf.runways.defaultConfig, '25');
      // its headings come out like the hand-made profile's (246 / 066 / 180), 18/36 being the number x 10 only
      const deg = (p, n) => p.runways.headings.find((h) => h.runway === n).deg;
      assert.ok(Math.abs(deg(eddf, '25') - 246) < 0.5 && Math.abs(deg(eddf, '07') - 66) < 0.5 && deg(eddf, '18') === 180, JSON.stringify(eddf.runways.headings));
      assert.ok(eddf.meta.unverified.includes('runways.headings'));
      assert.equal(all.build('KJFK').profile.runways.configs.length, 4);
      assert.equal(all.build('EDDM').profile.timezone, 'Europe/Berlin');
      const codes = Object.keys(JSON.parse(fs.readFileSync(real, 'utf8')).airports);
      const started = Date.now();
      const failed = codes.map((code) => [code, all.build(code)]).filter(([, r]) => !r.ok);
      assert.deepEqual(failed.slice(0, 3).map(([code, r]) => `${code}: ${r.error}`), [], `${failed.length} airports do not make a valid profile`);
      note = ` (${codes.length} airports in ${Date.now() - started} ms)`;
    }
    console.log(`airportAutofill: ok${note}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
