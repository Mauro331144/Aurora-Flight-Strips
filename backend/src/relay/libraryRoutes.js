// The library on the relay's website (README "Airport library"):
//   GET  /library                 what is there: [{ icao, name, status, revision, contributor, ... }] - no profiles
//   GET  /library/EDDM            { ok, record } - the record of one airport, record null when there is none
//   POST /library/EDDM            publish: { profile, contributor } - answer { ok, result: created | updated | unchanged | pending }
//   GET  /library/review/<token>  the owner's page: what is different, [Freigeben] [Ablehnen]
//   POST /library/review/<token>  decision=approve|reject - buttons, not links: mail scanners open every link in a mail
// The token of a waiting change goes into the owner's mail and nowhere else - the publisher's answer never carries it.
const { createRateLimiter } = require('./library');

const MAX_BODY = 300 * 1024; // a profile is a few KB
const RETRY_MS = 15 * 60000;

function readBody(req, max) {
  return new Promise((resolve, reject) => {
    const tooLarge = () => Object.assign(new Error('too large'), { status: 413 });
    if (Number(req.headers['content-length']) > max) {
      reject(tooLarge());
      return;
    }
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > max) {
        reject(tooLarge());
        req.destroy();
      } else chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

// perHour / newPerDay: publishing from one internet address (clientIp), in total and for airports not there yet
function createLibraryRoutes({ library, notifier, page, esc, clientIp, log, perHour = 20, newPerDay = 5 }) {
  const publishLimit = createRateLimiter({ max: perHour, windowMs: 3600000 });
  const newAirportLimit = createRateLimiter({ max: newPerDay, windowMs: 86400000 });
  const json = (res, status, body) => {
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  };

  // one mail per waiting change; a mail that did not go out is tried again (resend)
  const announced = new Set();
  async function tell(token) {
    const entry = library.proposal(token);
    if (!entry) return;
    if (!notifier.enabled) {
      if (!announced.has(token)) log(`${entry.icao}: Änderung wartet auf Freigabe (${token.slice(0, 6)}…), E-Mail ist nicht eingerichtet - der Link steht nur in der Mail`);
      announced.add(token);
      return;
    }
    try {
      await notifier.proposal({ token, icao: entry.icao, name: entry.profile.name, contributor: entry.contributor, reasons: entry.reasons, changes: entry.changes });
      library.markNotified(token);
      log(`${entry.icao}: Freigabe-Mail gesendet`);
    } catch (err) {
      log(`${entry.icao}: Freigabe-Mail nicht gesendet (${err.message}) - neuer Versuch später`);
    }
  }
  const resend = () => library.unnotified().forEach((entry) => tell(entry.token));

  async function publish(req, res, icao) {
    const ip = clientIp(req);
    if (!publishLimit(ip)) return json(res, 429, { ok: false, error: 'Too many changes from this internet address - try again in an hour' });
    let body;
    try {
      body = JSON.parse(await readBody(req, MAX_BODY));
    } catch (err) {
      return json(res, err.status || 400, { ok: false, error: err.status === 413 ? 'The profile is too large' : 'JSON expected' });
    }
    if (!library.get(icao) && !newAirportLimit(ip)) return json(res, 429, { ok: false, error: 'Too many new airports from this internet address today' });
    const { token, ...answer } = library.submit(icao, body?.profile, { contributor: body?.contributor });
    if (answer.ok && answer.result === 'pending' && !answer.duplicate) tell(token);
    return json(res, answer.ok ? 200 : answer.status, answer);
  }

  function reviewPage(res, token) {
    const entry = library.proposal(token);
    if (!entry) return page(res, 404, 'Änderung nicht gefunden', '<p>Diese Änderung ist schon entschieden worden oder abgelaufen.</p>');
    const items = (lines) => `<ul>${lines.slice(0, 40).map((x) => `<li><code>${esc(x)}</code></li>`).join('')}${lines.length > 40 ? `<li>... und ${lines.length - 40} weitere</li>` : ''}</ul>`;
    const now = entry.current;
    const newer = now && now.revision !== entry.base
      ? `<p><b>Achtung:</b> ${esc(entry.icao)} wurde seit dieser Änderung schon weiter verändert (Revision ${entry.base} → ${now.revision}). Freigeben ersetzt diese neueren Änderungen; sie bleiben im Verlauf erhalten.</p>`
      : '';
    const button = 'font:inherit;padding:.5rem 1.2rem;margin-right:1rem;cursor:pointer';
    return page(
      res,
      200,
      `Änderung an ${entry.icao} prüfen`,
      `<p>${esc(entry.profile.name)} (${esc(entry.icao)}), eingereicht von <b>${esc(entry.contributor || 'ohne Namen')}</b> am ${esc(new Date(entry.createdAt).toLocaleString('de-DE', { timeZone: 'Europe/Berlin' }))}.</p>
<p>Warum sie deine Freigabe braucht:</p>${items(entry.reasons)}
${entry.changes.length ? `<p>Außerdem geändert:</p>${items(entry.changes)}` : ''}${newer}
<p>Bis zu deiner Entscheidung sehen alle anderen weiter die bisherige Fassung (Revision ${now ? now.revision : 0}).</p>
<form method="post" style="margin-top:1.5rem"><button name="decision" value="approve" style="${button}">Freigeben</button><button name="decision" value="reject" style="${button}">Ablehnen</button></form>`
    );
  }

  async function decision(req, res, token) {
    let choice = '';
    try {
      choice = new URLSearchParams(await readBody(req, 1024)).get('decision');
    } catch {
      // no readable form: refused below
    }
    if (choice !== 'approve' && choice !== 'reject') return page(res, 400, 'Nichts entschieden', '<p>Bitte „Freigeben“ oder „Ablehnen“ drücken.</p>');
    const result = library.decide(token, choice === 'approve');
    if (!result.ok) return page(res, 404, 'Änderung nicht gefunden', '<p>Diese Änderung ist schon entschieden worden oder abgelaufen.</p>');
    log(`${result.icao}: ${result.result === 'approved' ? `freigegeben (Revision ${result.revision})` : 'abgelehnt'}`);
    return page(
      res,
      200,
      result.result === 'approved' ? 'Freigegeben' : 'Abgelehnt',
      result.result === 'approved'
        ? `<p>${esc(result.icao)} ist jetzt in Revision ${result.revision} für alle sichtbar.</p>`
        : `<p>Die Änderung an ${esc(result.icao)} wurde verworfen. Alle behalten die bisherige Fassung.</p>`
    );
  }

  // true when the request was one of the library's
  async function handle(req, res, url) {
    const route = url.pathname.match(/^\/library(?:\/([A-Za-z]{4})|\/review\/([0-9a-f]{32}))?$/);
    if (!route) return false;
    const [, icao, token] = route;
    try {
      if (token && req.method === 'GET') reviewPage(res, token);
      else if (token && req.method === 'POST') await decision(req, res, token);
      else if (icao && req.method === 'GET') json(res, 200, { ok: true, record: library.get(icao) ?? null });
      else if (icao && req.method === 'POST') await publish(req, res, icao);
      else if (!icao && !token && req.method === 'GET') json(res, 200, { ok: true, airports: library.list() });
      else json(res, 405, { ok: false, error: 'Method not allowed' });
    } catch (err) {
      log(`Bibliothek: ${err.message}`);
      if (!res.headersSent) json(res, 500, { ok: false, error: 'The library failed' });
    }
    return true;
  }

  return { handle, resend };
}

module.exports = { createLibraryRoutes, RETRY_MS };

// `node src/relay/libraryRoutes.js` - the whole round over real HTTP: publish, read, a change that waits, the owner's page.
if (require.main === module) {
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const http = require('node:http');
  const os = require('node:os');
  const path = require('node:path');
  const { createLibrary } = require('./library');

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const page = (res, status, title, body) => {
    res.writeHead(status, { 'content-type': 'text/html; charset=utf-8' });
    res.end(`<h1>${esc(title)}</h1>${body}`);
  };
  const munich = (change) => {
    const p = {
      schema: 1, icao: 'EDDM', name: 'Munich', reference: { lat: 48.3538, lon: 11.7861 }, elevationFt: 1487,
      runways: { configs: [{ id: '26', runways: ['26L', '26R'] }], headings: [{ runway: '26', deg: 262 }] },
      taxi: { outStands: ['A1', 'A2', 'A3'] },
    };
    change?.(p);
    return p;
  };

  (async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-routes-'));
    const mails = [];
    const logged = [];
    const library = createLibrary({ dir, lookup: (icao) => (icao === 'EDDM' ? { lat: 48.3538, lon: 11.7861 } : null) });
    let notifier = { enabled: true, proposal: async (m) => mails.push(m) };
    const routes = createLibraryRoutes({
      library, notifier: { get enabled() { return notifier.enabled; }, proposal: (m) => notifier.proposal(m) },
      page, esc, log: (m) => logged.push(m), perHour: 8, newPerDay: 2,
      clientIp: (req) => req.headers['x-forwarded-for'] || req.socket.remoteAddress,
    });
    const server = http.createServer((req, res) => routes.handle(req, res, new URL(req.url, 'http://relay')).then((done) => done || res.writeHead(404).end('no')));
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const post = (route, body, headers = {}) => fetch(base + route, { method: 'POST', headers: { 'x-forwarded-for': '1.1.1.1', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
    const publish = async (change, ip = '1.1.1.1') => {
      const res = await post('/library/EDDM', { profile: munich(change), contributor: 'Max' }, { 'x-forwarded-for': ip });
      return { status: res.status, ...(await res.json()) };
    };
    try {
      assert.deepEqual((await (await fetch(`${base}/library`)).json()).airports, []);
      assert.deepEqual(await (await fetch(`${base}/library/EDDM`)).json(), { ok: true, record: null });

      let r = await publish();
      assert.deepEqual([r.status, r.result, r.revision], [200, 'created', 1]);
      r = await publish((p) => p.taxi.outStands.push('A4'));
      assert.deepEqual([r.status, r.result, r.revision], [200, 'updated', 2]);
      const record = (await (await fetch(`${base}/library/eddm`)).json()).record;
      assert.deepEqual([record.revision, record.contributor, record.profile.taxi.outStands], [2, 'Max', ['A1', 'A2', 'A3', 'A4']]);
      const list = (await (await fetch(`${base}/library`)).json()).airports;
      assert.deepEqual([list.length, list[0].icao, list[0].name, 'profile' in list[0]], [1, 'EDDM', 'Munich', false]);

      // a deletion waits - the publisher is told so, but never gets the token
      r = await publish((p) => (p.taxi.outStands = ['A1', 'A2']));
      assert.deepEqual([r.status, r.result, 'token' in r], [200, 'pending', false]);
      assert.ok(r.reasons[0].includes('deleted'));
      await new Promise((resolve) => setTimeout(resolve, 50));
      assert.equal(mails.length, 1, 'one mail to the owner');
      const token = mails[0].token;
      assert.match(token, /^[0-9a-f]{32}$/);
      assert.deepEqual([mails[0].icao, mails[0].contributor], ['EDDM', 'Max']);
      assert.equal((await publish((p) => (p.taxi.outStands = ['A1', 'A2']))).duplicate, true);
      await new Promise((resolve) => setTimeout(resolve, 50));
      assert.equal(mails.length, 1, 'the same change twice is one mail');
      assert.equal((await (await fetch(`${base}/library/EDDM`)).json()).record.revision, 2, 'everybody else keeps the old one');

      // the owner's page: a GET changes nothing
      let html = await (await fetch(`${base}/library/review/${token}`)).text();
      assert.ok(html.includes('taxi.outStands: 1 deleted (A3, A4)') || html.includes('deleted'), html);
      assert.ok(html.includes('value="approve"') && html.includes('value="reject"') && html.includes('method="post"'));
      await fetch(`${base}/library/review/${token}`);
      assert.equal((await (await fetch(`${base}/library/EDDM`)).json()).record.revision, 2, 'opening the page decides nothing');
      assert.equal((await post(`/library/review/${token}`, 'decision=maybe', { 'content-type': 'application/x-www-form-urlencoded' })).status, 400);
      const approved = await post(`/library/review/${token}`, 'decision=approve', { 'content-type': 'application/x-www-form-urlencoded' });
      assert.equal(approved.status, 200);
      assert.ok((await approved.text()).includes('Revision 3'));
      assert.equal((await (await fetch(`${base}/library/EDDM`)).json()).record.revision, 3);
      assert.equal((await fetch(`${base}/library/review/${token}`)).status, 404, 'decided once');
      assert.equal((await post(`/library/review/${token}`, 'decision=approve')).status, 404);

      // mail that is not set up: the change waits and the log has the page
      notifier = { enabled: false };
      r = await publish((p) => (p.taxi.outStands = ['A1']));
      assert.equal(r.result, 'pending');
      await new Promise((resolve) => setTimeout(resolve, 50));
      assert.ok(logged.some((l) => l.includes('E-Mail ist nicht eingerichtet')), logged.join('|'));
      assert.ok(!logged.some((l) => l.includes('/library/review/') || /[0-9a-f]{32}/.test(l)), 'the log never holds the review link or the whole token');

      // a mail that failed is tried again
      notifier = { enabled: true, proposal: async () => { throw new Error('smtp down'); } };
      r = await publish((p) => (p.taxi.outStands = ['A2']));
      await new Promise((resolve) => setTimeout(resolve, 50));
      assert.ok(logged.some((l) => l.includes('nicht gesendet')));
      notifier = { enabled: true, proposal: async (m) => mails.push(m) };
      routes.resend();
      await new Promise((resolve) => setTimeout(resolve, 50));
      assert.equal(mails.length, 3, 'the failed one and the one that waited without mail both go out now');
      assert.deepEqual(mails.slice(1).map((m) => m.reasons[0].includes('deleted')), [true, true]);

      // refused: broken input, too large, wrong method, other paths
      const careless = { 'x-forwarded-for': '4.4.4.4' };
      assert.equal((await post('/library/EDDM', 'not json', careless)).status, 400);
      assert.equal((await post('/library/EDDM', { profile: munich((p) => (p.icao = 'EDDF')) }, careless)).status, 400);
      assert.equal((await post('/library/EDDM', 'x'.repeat(400 * 1024), careless)).status, 413);
      assert.equal((await fetch(`${base}/library/EDDM`, { method: 'DELETE' })).status, 405);
      assert.equal((await fetch(`${base}/library/foo`)).status, 404);
      assert.equal((await fetch(`${base}/library/EDDM/x`)).status, 404);
      assert.equal((await fetch(`${base}/library/review/${'0'.repeat(32)}`)).status, 404);

      // limits per internet address: eight changes an hour, two new airports a day
      const other = '2.2.2.2';
      const results = [];
      for (let i = 0; i < 9; i += 1) results.push((await publish((p) => (p.elevationFt = 1500 + i), other)).status);
      assert.deepEqual(results.slice(-2), [200, 429], results.join());
      const newOne = async (icao) => (await post(`/library/${icao}`, { profile: munich((p) => (p.icao = icao)) }, { 'x-forwarded-for': '3.3.3.3' })).status;
      assert.deepEqual([await newOne('EDDF'), await newOne('EDDH'), await newOne('EDDK')], [400, 400, 429], 'unknown airports are refused; at most two tries a day for airports not there yet');
      console.log('relay/libraryRoutes: ok');
    } finally {
      server.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  })().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
