// The connector's side of the shared airport library (relay/library.js, README "Airport library"): what is there,
// one airport, publish one. A relay that cannot be reached is an answer, not a crash: { ok: false, error } - the
// connector then simply works with the profiles it has. Only asked for when somebody opens the airport chooser or
// publishes, never by itself at start.
//
// forwardIp: the relay's own sessions run next to the library and publish in the name of their agent's internet
// address (broker.js sets LIBRARY_FORWARD_IP), so the library's limit counts per person, not per server.
function createLibraryClient({ url, forwardIp = '', timeoutMs = 8000 }) {
  const base = String(url || '').replace(/\/+$/, '');

  async function call(method, route, body) {
    if (!base) return { ok: false, error: 'The shared library is switched off (LIBRARY_URL is empty)' };
    try {
      const res = await fetch(base + route, {
        method,
        headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(forwardIp ? { 'x-forwarded-for': forwardIp } : {}) },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
      // the library always answers JSON; anything else is a relay without library (older) or a proxy error page
      return (await res.json().catch(() => null)) ?? { ok: false, error: `The library answered ${res.status}` };
    } catch (err) {
      return { ok: false, error: `The shared library is not reachable (${err.name === 'TimeoutError' ? 'timeout' : err.cause?.code || err.message})` };
    }
  }
  const airport = (icao) => `/library/${encodeURIComponent(String(icao ?? '').trim())}`;

  return {
    list: () => call('GET', '/library'), // { ok, airports: [{ icao, name, status, revision, contributor, ... }] }
    get: (icao) => call('GET', airport(icao)), // { ok, record } - record is null when the airport is not there
    publish: (icao, profile, contributor) => call('POST', airport(icao), { profile, contributor }), // { ok, result, ... }
  };
}

module.exports = { createLibraryClient };

// `node src/libraryClient.js`
if (require.main === module) {
  const assert = require('node:assert/strict');
  const http = require('node:http');
  (async () => {
    const seen = [];
    const server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        seen.push({ method: req.method, url: req.url, forwarded: req.headers['x-forwarded-for'], body });
        if (req.url === '/library/SLOW') return; // never answers
        if (req.url === '/library/HTML') return res.writeHead(502).end('<html>Bad gateway</html>');
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, record: null, airports: [] }));
      });
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${server.address().port}/`;
    try {
      const client = createLibraryClient({ url, forwardIp: '5.6.7.8', timeoutMs: 300 });
      assert.deepEqual(await client.list(), { ok: true, record: null, airports: [] });
      assert.equal((await client.get(' eddm ')).ok, true);
      assert.equal((await client.publish('EDDM', { icao: 'EDDM' }, 'Max')).ok, true);
      assert.deepEqual(seen.map((s) => [s.method, s.url, s.forwarded]), [['GET', '/library', '5.6.7.8'], ['GET', '/library/eddm', '5.6.7.8'], ['POST', '/library/EDDM', '5.6.7.8']]);
      assert.deepEqual(JSON.parse(seen[2].body), { profile: { icao: 'EDDM' }, contributor: 'Max' });
      await client.get('../../x');
      assert.equal(seen[3].url, '/library/..%2F..%2Fx', 'a code is no path');

      assert.match((await client.get('SLOW')).error, /not reachable \(timeout\)/);
      assert.match((await client.get('HTML')).error, /answered 502/);
      assert.match((await createLibraryClient({ url: 'http://127.0.0.1:9', timeoutMs: 300 }).list()).error, /not reachable/);
      assert.match((await createLibraryClient({ url: '' }).list()).error, /switched off/);
      console.log('libraryClient: ok');
    } finally {
      server.closeAllConnections();
      server.close();
    }
  })().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
