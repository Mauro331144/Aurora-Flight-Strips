// The parking positions ("stands") of an airport profile (airportProfile.js `stands`: [{ id, lat, lon }]): which one a
// parked aircraft is standing at, which one is drawn for an inbound, and where the list of an airport that has none can
// come from - OpenStreetMap, asked on an explicit click in the setup wizard (README "Airport profiles"). Frankfurt keeps
// its chart data (pdf/); this is for every other airport.
//
// The only thing that leaves the machine is the airport's position (reference point), in a query to the Overpass API.
const EARTH_RADIUS_NM = 3440.065;
const STAND_ID = /^[A-Z0-9][A-Z0-9 ._/-]{0,7}$/; // = what the strip's gate field takes (server.js: 8 characters)
const MAX_STANDS = 800;
const RADIUS_M = 4000;
// the public Overpass servers (OSM wiki "Overpass API/Overpass API instances"), asked in this order: the official one first
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];

function distanceNm(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return EARTH_RADIUS_NM * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

// The stand an aircraft at this position is standing at, or null: only a match within ~90 m counts (stands sit tens of
// metres apart - anything looser would name the neighbour instead of "still taxiing").
function nearestStand(stands, lat, lon, maxNm = 0.05) {
  let best = null;
  let bestNm = Infinity;
  for (const stand of stands) {
    const nm = distanceNm({ lat, lon }, stand);
    if (nm < bestNm) [best, bestNm] = [stand, nm];
  }
  return best && bestNm <= maxNm ? { id: best.id, distanceNm: bestNm } : null;
}

// A stand nobody uses at the moment (`taken` = the gates of the strips); when all are taken, any of them.
function drawStand(stands, taken = new Set(), random = Math.random) {
  const free = stands.filter((s) => !taken.has(s.id));
  const pool = free.length ? free : stands;
  return pool.length ? pool[Math.floor(random() * pool.length)].id : null;
}

function overpassQuery({ lat, lon }) {
  const around = `(around:${RADIUS_M},${lat.toFixed(5)},${lon.toFixed(5)})`;
  return `[out:json][timeout:20];(nwr["aeroway"="parking_position"]${around};nwr["aeroway"="gate"]${around};);out tags center;`;
}

// OpenStreetMap's answer as stands: the aircraft parking positions that carry a number ("ref"); only when there are
// none, the terminal gates. The first of two with the same number wins; the nearest MAX_STANDS to `point` are kept.
function standsFrom(json, point) {
  const found = { parking_position: new Map(), gate: new Map() };
  for (const el of Array.isArray(json?.elements) ? json.elements : []) {
    const where = found[el?.tags?.aeroway];
    const lat = Number(el.lat ?? el.center?.lat);
    const lon = Number(el.lon ?? el.center?.lon);
    const id = String(el.tags?.ref ?? '').split(';')[0].replace(/\s+/g, ' ').trim().toUpperCase();
    if (where && STAND_ID.test(id) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !where.has(id)) {
      where.set(id, { id, lat: Math.round(lat * 1e6) / 1e6, lon: Math.round(lon * 1e6) / 1e6 });
    }
  }
  const chosen = found.parking_position.size ? found.parking_position : found.gate;
  return [...chosen.values()].sort((a, b) => distanceNm(point, a) - distanceNm(point, b)).slice(0, MAX_STANDS);
}

// { ok: true, stands } | { ok: false, error } - never throws: no internet is an answer, not a crash. The public Overpass
// servers are often at capacity (the main one queued a request for 39 s, then refused the next with 502), so a server that
// is busy, slow or unreachable is skipped for the next; "no stands here" is a real answer and ends the search.
async function fetchStands(point, { urls = OVERPASS, fetchImpl = fetch, timeoutMs = 8000 } = {}) {
  let failure = '';
  for (const url of [].concat(urls)) {
    try {
      const res = await fetchImpl(url, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json', 'user-agent': 'aurora-connector' },
        body: `data=${encodeURIComponent(overpassQuery(point))}`,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        failure = `answered ${res.status}`;
        continue;
      }
      const json = await res.json();
      if (/runtime error/i.test(json?.remark ?? '')) {
        failure = 'could not answer in time'; // a 200 whose elements are cut short
        continue;
      }
      const stands = standsFrom(json, point);
      return stands.length ? { ok: true, stands } : { ok: false, error: 'OpenStreetMap has no numbered parking positions around this airport - enter the stands by hand or load a file' };
    } catch (err) {
      failure = err.name === 'TimeoutError' ? 'timeout' : err.name === 'SyntaxError' ? 'unreadable answer' : err.cause?.code || err.message;
    }
  }
  return { ok: false, error: `OpenStreetMap did not answer (${failure}) - try again in a minute` };
}

module.exports = { STAND_ID, MAX_STANDS, distanceNm, nearestStand, drawStand, standsFrom, fetchStands };

// `node src/stands.js`
if (require.main === module) {
  const assert = require('node:assert/strict');
  (async () => {
    const stands = [{ id: 'A1', lat: 48.35, lon: 11.78 }, { id: 'A2', lat: 48.3502, lon: 11.78 }, { id: 'B7', lat: 48.36, lon: 11.79 }];
    assert.equal(nearestStand(stands, 48.35001, 11.78).id, 'A1');
    assert.equal(nearestStand(stands, 48.35019, 11.78).id, 'A2', 'the closer of two neighbours');
    assert.equal(nearestStand(stands, 48.3515, 11.78), null, 'taxiing 145 m from the nearest stand is not "at a stand"');
    assert.equal(nearestStand([], 48.35, 11.78), null);

    assert.equal(drawStand(stands, new Set(['A1', 'A2']), () => 0.99), 'B7', 'taken stands are skipped');
    assert.ok(['A1', 'A2', 'B7'].includes(drawStand(stands, new Set(['A1', 'A2', 'B7']))), 'all taken: any');
    assert.equal(drawStand([], new Set()), null);

    const point = { lat: 48.35, lon: 11.78 };
    const el = (aeroway, ref, lat, lon, extra = {}) => ({ type: 'node', id: Math.random(), lat, lon, tags: { aeroway, ...(ref == null ? {} : { ref }) }, ...extra });
    const answer = {
      elements: [
        el('parking_position', 'a12', 48.351, 11.781),
        el('parking_position', 'A12', 48.352, 11.782), // same number again - the first wins
        el('parking_position', 'B 5;B6', 48.353, 11.783), // two numbers: the first
        el('parking_position', undefined, 48.354, 11.784), // no number
        el('parking_position', 'THIS IS WAY TOO LONG', 48.355, 11.785),
        el('parking_position', '__proto__', 48.356, 11.786),
        { type: 'way', id: 1, center: { lat: 48.3501, lon: 11.7801 }, tags: { aeroway: 'parking_position', ref: '101' } },
        el('gate', 'G1', 48.36, 11.79),
        el('parking_position', 'X9', 91, 11.78), // off the map
      ],
    };
    assert.deepEqual(standsFrom(answer, point).map((s) => s.id), ['101', 'A12', 'B 5'], 'numbered parking positions, nearest first');
    assert.deepEqual(standsFrom({ elements: [el('gate', 'G1', 48.36, 11.79), el('gate', 'G2', 48.361, 11.79)] }, point).map((s) => s.id), ['G1', 'G2'], 'no parking positions: the gates');
    assert.deepEqual(standsFrom({}, point), []);
    assert.deepEqual(standsFrom(null, point), []);
    assert.equal(standsFrom({ elements: Array.from({ length: 900 }, (_, i) => el('parking_position', `S${i}`, 48.35 + i * 1e-5, 11.78)) }, point).length, MAX_STANDS);

    // fetchStands: the query carries the position and nothing else; every failure is an answer
    const calls = [];
    const reply = (status, body) => async (url, init) => (calls.push({ url, init }), { ok: status === 200, status, json: async () => body });
    const good = await fetchStands(point, { fetchImpl: reply(200, answer) });
    assert.equal(good.ok, true);
    assert.equal(calls[0].init.method, 'POST');
    const query = decodeURIComponent(calls[0].init.body.slice('data='.length));
    assert.match(query, /around:4000,48\.35000,11\.78000/);
    assert.equal(JSON.stringify(calls[0]).includes('not-in-the-query'), false);
    assert.equal(calls.length, 1, 'a good answer from the first server ends the search');
    assert.equal(calls[0].url, 'https://overpass-api.de/api/interpreter', 'the official server is asked first');
    assert.match((await fetchStands(point, { urls: 'http://a', fetchImpl: reply(429, {}) })).error, /answered 429\) - try again/);
    assert.match((await fetchStands(point, { fetchImpl: reply(200, { elements: [] }) })).error, /no numbered parking positions/);
    assert.match((await fetchStands(point, { fetchImpl: async () => { throw Object.assign(new Error('x'), { cause: { code: 'ENOTFOUND' } }); } })).error, /did not answer \(ENOTFOUND\)/);
    assert.match((await fetchStands(point, { fetchImpl: async () => { throw Object.assign(new Error('x'), { name: 'TimeoutError' }); } })).error, /\(timeout\)/);
    assert.match((await fetchStands(point, { urls: 'http://a', fetchImpl: async () => { throw new SyntaxError('Unexpected token <'); } })).error, /unreadable answer/);

    // a busy / slow / cut-short server is skipped for the next one; an empty answer is final
    const order = [];
    const script = (...steps) => async (url) => {
      order.push(url);
      const step = steps[order.length - 1];
      if (step instanceof Error) throw step;
      return { ok: step.status === 200, status: step.status, json: async () => step.body };
    };
    const timeout = Object.assign(new Error('t'), { name: 'TimeoutError' });
    const next = await fetchStands(point, { urls: ['http://a', 'http://b', 'http://c'], fetchImpl: script({ status: 502, body: {} }, timeout, { status: 200, body: answer }) });
    assert.equal(next.ok, true, 'the third server answered');
    assert.deepEqual(order, ['http://a', 'http://b', 'http://c']);
    order.length = 0;
    const cut = await fetchStands(point, { urls: ['http://a', 'http://b'], fetchImpl: script({ status: 200, body: { remark: 'runtime error: Query timed out in "query" at line 1', elements: [] } }, { status: 200, body: answer }) });
    assert.equal(cut.ok, true, 'a 200 with a runtime-error remark is not an answer');
    order.length = 0;
    const empty = await fetchStands(point, { urls: ['http://a', 'http://b'], fetchImpl: script({ status: 200, body: { elements: [] } }, { status: 200, body: answer }) });
    assert.match(empty.error, /no numbered parking positions/);
    assert.deepEqual(order, ['http://a'], 'nothing here is an answer - the other servers are not asked');
    order.length = 0;
    const down = await fetchStands(point, { urls: ['http://a', 'http://b'], fetchImpl: script({ status: 502, body: {} }, { status: 503, body: {} }) });
    assert.match(down.error, /did not answer \(answered 503\) - try again in a minute/, 'all busy: the last reason');
    console.log('stands: ok');
  })().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
