// Relay broker (README "Relay"): the website several controllers use, each with the Aurora on
// their own PC. The agent there (agent.js) connects out to this broker over one WebSocket; the
// broker starts ONE process of the normal connector backend (src/index.js, unchanged) per agent -
// "a session is a process" - and connects its Aurora socket to that agent and the iPad to its
// web UI under /s/<session>/. Nothing of one session can reach another; a crash takes one down.
//
//   RELAY_PORT    port of this broker (8080)            DATA_DIR      settings profiles per session
//   MAX_SESSIONS  sessions at the same time (40)        IDLE_MINUTES  a session without agent ends after (10)
//   AGENT_FILE    AuroraAgent.exe offered at /download   MAX_PER_IP    agents from one address at a time (5)
//   LEGAL_DIR     impressum.html / datenschutz.html, linked at the bottom of every page
//   HUB_KEY       team key (16+ characters) of the ground-status sync at /hub (relay/hub.js): the sessions use it by
//                 themselves, connectors of controllers with their own Aurora (the exe) join with it as SYNC_KEY
//   The airport library at /library (relay/library.js): profiles of airports somebody set up. A change that needs the
//   owner's decision comes to him as a mail (relay/mailer.js, Gmail + app password):
//   SMTP_USER, SMTP_PASS (+ SMTP_HOST, SMTP_PORT)   NOTIFY_TO (default SMTP_USER)   PUBLIC_URL (https://<domain>, for the
//   link in the mail)   LIBRARY_MAX_PER_HOUR (publishing from one address, 20)
const http = require('node:http');
const net = require('node:net');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createHash } = require('node:crypto');
const { WebSocketServer } = require('ws');
const QRCode = require('qrcode');
const { sessionIdFor, AGENT_KEY, PROTOCOL_VERSION } = require('./common');
const { createHub } = require('./hub');
const config = require('../config');
const { createAutofill } = require('../airportAutofill');
const { createLibrary } = require('./library');
const { createLibraryRoutes, RETRY_MS } = require('./libraryRoutes');
const { createNotifier } = require('./mailer');
const { createStats } = require('./stats');

const PORT = parseInt(process.env.RELAY_PORT || '8080', 10);
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', '..', 'relay-data');
const MAX_SESSIONS = parseInt(process.env.MAX_SESSIONS || '40', 10);
const IDLE_MS = parseFloat(process.env.IDLE_MINUTES || '10') * 60000;
const AGENT_FILE = process.env.AGENT_FILE || '';
const MAX_PER_IP = parseInt(process.env.MAX_PER_IP || '5', 10);
const LEGAL_DIR = process.env.LEGAL_DIR || '';
const HUB_KEY = process.env.HUB_KEY || '';
const hub = HUB_KEY.length >= 16 ? createHub({ key: HUB_KEY }) : null;
const LEGAL = { impressum: 'Impressum', datenschutz: 'Datenschutz' };
const WORKER = path.join(__dirname, '..', 'index.js');

const sessions = new Map(); // session id -> session
const short = (id) => id.slice(0, 6); // never the whole id in a log: it is the iPad's access
const log = (...args) => console.log(new Date().toISOString().slice(11, 19), '[relay]', ...args);
const send = (ws, data) => ws?.readyState === 1 && ws.send(typeof data === 'string' ? data : data, { binary: typeof data !== 'string' });
const sendJson = (ws, msg) => send(ws, JSON.stringify(msg));
// X-Forwarded-For counts only when it comes from our own proxy (Caddy on this machine, the Docker network), never from outside
const fromProxy = (a) => /^(::1$|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::ffff:(127|10|192\.168|172\.(1[6-9]|2\d|3[01]))\.)/.test(a || '');
const clientIp = (req) => (fromProxy(req.socket.remoteAddress) && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress;
const running = () => [...sessions.values()].filter((s) => s.child).length;

const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = net.createServer().once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
const portOpen = (port) =>
  new Promise((resolve) => {
    const s = net.connect(port, '127.0.0.1');
    s.once('connect', () => {
      s.destroy();
      resolve(true);
    });
    s.once('error', () => resolve(false));
  });

// --- sessions ----------------------------------------------------------------------------

function newSession(id) {
  const session = { id, agent: null, auroraUp: false, child: null, ready: false, httpPort: 0, auroraPort: 0, loop: null, idleTimer: null, restarts: 0, startedAt: Date.now(), lastLeft: 0, airports: new Set() };
  // The worker's AuroraClient connects here as if this were Aurora. Listening only while the
  // agent reports its Aurora connection up - otherwise the worker gets "connection refused" and
  // shows "Aurora getrennt", exactly like the exe next to a closed Aurora.
  session.auroraServer = net.createServer((sock) => {
    if (session.loop || !session.agent || !session.auroraUp) {
      sock.destroy();
      return;
    }
    session.loop = sock;
    sock.on('data', (data) => send(session.agent, data));
    sock.on('error', () => {});
    // The worker hung up (it reconnects by itself): a new connection is a new Aurora session for
    // it, so the agent starts over too - no late answer of the old one lands in the new one.
    sock.on('close', () => {
      if (session.loop !== sock) return;
      session.loop = null;
      sendJson(session.agent, { t: 'reset' });
    });
  });
  session.auroraServer.maxConnections = 1;
  session.auroraServer.on('error', (err) => log(`${short(id)}: Aurora-Port ${session.auroraPort}: ${err.message}`));
  return session;
}

function auroraUp(session) {
  if (session.auroraPort && !session.auroraServer.listening) session.auroraServer.listen(session.auroraPort, '127.0.0.1');
}
function auroraDown(session) {
  const loop = session.loop;
  session.loop = null;
  loop?.destroy();
  if (session.auroraServer.listening) session.auroraServer.close();
}

async function startWorker(session) {
  session.ready = false;
  session.httpPort = await freePort();
  session.auroraPort = await freePort();
  fs.mkdirSync(path.join(DATA_DIR, 'sessions'), { recursive: true });
  const child = spawn(process.execPath, [WORKER], {
    env: {
      ...process.env,
      SERVER_PORT: String(session.httpPort),
      SERVER_HOST: '127.0.0.1',
      AURORA_HOST: '127.0.0.1',
      AURORA_PORT: String(session.auroraPort),
      PROFILES_FILE: path.join(DATA_DIR, 'sessions', `${session.id}.json`),
      // every session has its own airport (it joins the hub room of that airport by itself, see server.js)
      AIRPORT_FILE: path.join(DATA_DIR, 'sessions', `${session.id}.airport.json`),
      CONNECTOR_BANNER: '0',
      // all sessions of an airport share their ground status through the hub in this process
      SYNC_URL: hub ? `ws://127.0.0.1:${PORT}/hub` : '',
      SYNC_KEY: hub ? HUB_KEY : '',
      // the airport library is in this process; the session publishes in the name of its agent's internet address
      LIBRARY_URL: `http://127.0.0.1:${PORT}`,
      LIBRARY_FORWARD_IP: session.agent?.ip || '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  session.child = child;
  for (const stream of [child.stdout, child.stderr]) {
    let rest = '';
    stream.setEncoding('utf8').on('data', (chunk) => {
      const lines = (rest + chunk).split('\n');
      rest = lines.pop();
      // "connection refused" every 3 s is just the worker waiting for an agent (see auroraUp)
      for (const line of lines) if (line.trim() && !line.includes('ECONNREFUSED')) console.log(`[${short(session.id)}]`, line);
    });
  }
  child.on('exit', (code, signal) => {
    if (session.child !== child) return;
    log(`${short(session.id)}: Prozess beendet (${signal || code})`);
    session.child = null;
    session.ready = false;
    auroraDown(session);
    // a crash while the agent is there: start again, but not in an endless loop
    if (session.agent && !shuttingDown && (session.restarts += 1) <= 5) setTimeout(() => startWorker(session), 2000);
  });
  for (let i = 0; i < 100 && session.child === child; i += 1) {
    if (await portOpen(session.httpPort)) {
      session.ready = true;
      pollAirport(session);
      if (session.auroraUp) auroraUp(session);
      log(`${short(session.id)}: bereit`);
      return;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
}

function scheduleEnd(session) {
  clearTimeout(session.idleTimer);
  session.idleTimer = setTimeout(() => {
    if (session.agent) return;
    log(`${short(session.id)}: ${IDLE_MS / 60000} min ohne Agent - Sitzung beendet`);
    recordEnd(session);
    sessions.delete(session.id);
    session.child?.kill();
  }, IDLE_MS);
}

// --- agents ------------------------------------------------------------------------------

const wss = new WebSocketServer({ noServer: true, maxPayload: 1 << 20 });

wss.on('connection', (ws, req) => {
  let session = null;
  ws.ip = clientIp(req);
  ws.alive = true;
  ws.on('pong', () => {
    ws.alive = true;
  });
  const helloTimer = setTimeout(() => ws.close(4001, 'hello expected'), 10000);

  ws.on('message', (data, isBinary) => {
    if (session) {
      if (session.agent !== ws) return;
      if (isBinary) {
        session.loop?.write(data);
        return;
      }
      let msg;
      try {
        msg = JSON.parse(data);
      } catch {
        return;
      }
      if (msg.t === 'aurora') {
        session.auroraUp = Boolean(msg.up);
        if (session.auroraUp) auroraUp(session);
        else auroraDown(session);
        log(`${short(session.id)}: Aurora ${session.auroraUp ? 'verbunden' : 'getrennt'}`);
      }
      return;
    }

    let msg = null;
    try {
      msg = isBinary ? null : JSON.parse(data);
    } catch {
      // not a hello
    }
    if (msg?.t !== 'hello' || !AGENT_KEY.test(String(msg.key))) {
      ws.close(4002, 'bad hello');
      return;
    }
    clearTimeout(helloTimer);
    if (msg.v !== PROTOCOL_VERSION) {
      sendJson(ws, { t: 'error', msg: 'Diese Agent-Version passt nicht zum Relay - bitte den Agent neu herunterladen.' });
      ws.close(4003, 'version');
      return;
    }
    const id = sessionIdFor(msg.key);
    // A public relay: without this, anyone could fill all places with made-up keys.
    if ([...sessions.values()].filter((x) => x.id !== id && x.agent?.ip === ws.ip).length >= MAX_PER_IP) {
      sendJson(ws, { t: 'error', msg: 'Zu viele Agents von dieser Internet-Adresse.' });
      ws.close(4006, 'too many from this address');
      return;
    }
    let s = sessions.get(id);
    if (!s) {
      if (running() >= MAX_SESSIONS) {
        sendJson(ws, { t: 'error', msg: 'Das Relay ist gerade voll - bitte später noch einmal versuchen.' });
        ws.close(4005, 'full');
        return;
      }
      s = newSession(id);
      sessions.set(id, s);
    }
    clearTimeout(s.idleTimer);
    const previous = s.agent;
    s.agent = ws; // first, so the old connection's close below does not count as "agent gone"
    s.auroraUp = false;
    s.restarts = 0;
    auroraDown(s);
    previous?.close(4004, 'replaced');
    session = s;
    sendJson(ws, { t: 'welcome', session: id });
    log(`${short(id)}: Agent verbunden (${msg.agent || '?'})`);
    if (!s.child) startWorker(s);
  });

  ws.on('close', () => {
    clearTimeout(helloTimer);
    if (!session || session.agent !== ws) return;
    session.agent = null;
    session.lastLeft = Date.now();
    session.auroraUp = false;
    auroraDown(session);
    scheduleEnd(session);
    log(`${short(session.id)}: Agent getrennt`);
  });
  ws.on('error', () => {});
});

// a dead agent connection (sleeping PC, lost network) is noticed within a minute
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) ws.terminate();
    else {
      ws.alive = false;
      ws.ping();
    }
  }
}, 30000).unref();

// --- browsers ----------------------------------------------------------------------------

function proxyHttp(req, res, port, target) {
  const upstream = http.request(
    { host: '127.0.0.1', port, method: req.method, path: target, headers: { ...req.headers, 'x-forwarded-for': req.socket.remoteAddress } },
    (r) => {
      res.writeHead(r.statusCode, r.headers);
      r.pipe(res);
    }
  );
  upstream.on('error', () => {
    if (!res.headersSent) res.writeHead(502);
    res.end();
  });
  req.pipe(upstream);
}

function proxyUpgrade(req, socket, head, port, target) {
  const upstream = net.connect(port, '127.0.0.1', () => {
    const lines = [`${req.method} ${target} HTTP/${req.httpVersion}`];
    for (let i = 0; i < req.rawHeaders.length; i += 2) lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
    upstream.write(`${lines.join('\r\n')}\r\n\r\n`);
    if (head?.length) upstream.write(head);
    socket.pipe(upstream).pipe(socket);
  });
  upstream.on('error', () => socket.destroy());
  socket.on('error', () => upstream.destroy());
}

// the manuals (docs/MANUAL.<lang>.pdf, npm run build:manuals) lie next to the agent; '' when there is none
const manualFile = (lang) => {
  const file = AGENT_FILE ? path.join(path.dirname(AGENT_FILE), `MANUAL.${lang}.pdf`) : '';
  return file && fs.existsSync(file) ? file : '';
};
const legalFile = (name) => (LEGAL_DIR ? path.join(LEGAL_DIR, `${name}.html`) : '');
// The public pages are English; ?lang=de switches (nothing is stored). The owner's review pages are German (res.lang = 'de').
const TEXT = {
  en: {
    legal: { impressum: 'Legal notice', datenschutz: 'Privacy' },
    contactProblems: 'Problems', contactIdeas: 'Feature requests', home: 'Back to the start page',
    notFound: 'Page not found',
    lead: 'Flight strips for IVAO Aurora, on your iPad.',
    step1: 'Start AuroraAgent.exe on the PC where Aurora runs',
    step1b: 'In Aurora, set <code>3rd Party Software Access</code> to <b>YES</b>.',
    download: 'Download AuroraAgent.exe',
    manual: 'Manual (PDF)',
    smart: 'Windows may say "Windows protected your PC" the first time, because the file is not signed. Choose <b>More info → Run anyway</b>.',
    step2: 'Scan the QR code with the iPad',
    step2b: 'The agent opens a page with the code. That is all.',
    verify: 'Verify the download',
    verifyHow: 'In PowerShell, <code>Get-FileHash .\\AuroraAgent.exe</code> must show the same value.',
    waitTitle: 'No Aurora agent connected',
    waitBody: 'Start the Aurora agent on the PC where Aurora runs. This page reloads every 5 seconds.',
    pairTitle: 'Connect your iPad',
    pair1: 'Scan this code with the iPad camera, or open the link in Safari.',
    pair2: 'In Safari, choose <b>Share → Add to Home Screen</b>. The address stays the same as long as the agent runs on this PC.',
    pairWarn: 'The link is your access to your Aurora. Do not share it.',
    errTitle: 'Something went wrong', qrFailed: 'The QR code could not be created.',
  },
  de: {
    legal: { impressum: 'Impressum', datenschutz: 'Datenschutz' },
    contactProblems: 'Probleme', contactIdeas: 'Wünsche für neue Funktionen', home: 'Zur Startseite',
    notFound: 'Nicht gefunden',
    lead: 'Flugstreifen für IVAO Aurora auf dem iPad.',
    step1: 'AuroraAgent.exe auf dem PC starten, auf dem Aurora läuft',
    step1b: 'In Aurora <code>3rd Party Software Access</code> auf <b>YES</b> stellen.',
    download: 'AuroraAgent.exe herunterladen',
    manual: 'Handbuch (PDF)',
    smart: 'Beim ersten Start meldet Windows evtl. „Der Computer wurde durch Windows geschützt“, weil die Datei nicht signiert ist. Wähle <b>Weitere Informationen → Trotzdem ausführen</b>.',
    step2: 'Den QR-Code mit dem iPad scannen',
    step2b: 'Der Agent öffnet eine Seite mit dem Code. Mehr ist nicht nötig.',
    verify: 'Download prüfen',
    verifyHow: 'In PowerShell muss <code>Get-FileHash .\\AuroraAgent.exe</code> denselben Wert zeigen.',
    waitTitle: 'Kein Aurora-Agent verbunden',
    waitBody: 'Starte den Aurora-Agent auf dem PC, auf dem Aurora läuft. Diese Seite lädt sich alle 5 Sekunden neu.',
    pairTitle: 'iPad verbinden',
    pair1: 'Diesen Code mit der Kamera des iPads scannen oder den Link in Safari öffnen.',
    pair2: 'In Safari <b>Teilen → Zum Home-Bildschirm</b> wählen. Die Adresse bleibt gleich, solange der Agent auf diesem PC läuft.',
    pairWarn: 'Der Link ist dein Zugang zu deinem Aurora - nicht weitergeben.',
    errTitle: 'Fehler', qrFailed: 'QR-Code konnte nicht erzeugt werden.',
  },
};
const langOf = (url) => (url.searchParams.get('lang') === 'de' ? 'de' : 'en');
const tx = (res) => TEXT[res.lang === 'de' ? 'de' : 'en'];
const legalFooter = (res) => {
  const links = Object.entries(LEGAL).filter(([name]) => legalFile(name) && fs.existsSync(legalFile(name)));
  return links.length ? links.map(([name]) => `<a href="/${name}${res.lang === 'de' ? '?lang=de' : ''}">${tx(res).legal[name]}</a>`).join('') : '';
};
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
// Same look as the app (styles/index.css): slate page, white panels, cyan structure, no rounded corners, monospace.
const PAGE_CSS = `:root{color-scheme:light dark;--bg:#e8e8ec;--panel:#fff;--line:#cdced6;--ink:#1c2024;--dim:#60646c;--cyan:#0f6d84;--solid:#00a2c7;--inset:#f0f0f3}
@media(prefers-color-scheme:dark){:root{--bg:#0a0f0d;--panel:#101613;--line:#1f2c27;--ink:#e5e5e5;--dim:#9aa5a0;--cyan:#4dd8e6;--solid:#4dd8e6;--inset:#0a0f0d}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.6 ui-monospace,"SF Mono",Menlo,Consolas,monospace}
header,main,footer{max-width:40rem;margin:0 auto;padding:0 1.25rem}
header{display:flex;justify-content:space-between;align-items:center;padding-top:1.5rem;padding-bottom:1rem;border-bottom:1px solid var(--line);margin-bottom:2rem;max-width:none;padding-left:max(1.25rem,calc((100vw - 40rem)/2 + 1.25rem));padding-right:max(1.25rem,calc((100vw - 40rem)/2 + 1.25rem))}
.mark{color:var(--cyan);font-weight:700;letter-spacing:.02em;text-decoration:none}
.lang a{color:var(--dim);text-decoration:none;padding:.25rem .4rem}.lang a[aria-current]{color:var(--ink);font-weight:700}
h1{font-size:1.35rem;line-height:1.3;margin:0 0 1.5rem;font-weight:700}
a{color:var(--cyan);overflow-wrap:anywhere}
.lang a,footer nav a,summary,button,.btn{min-height:44px;display:inline-flex;align-items:center}
.lang a{padding:0 .6rem}.lang{display:flex}footer nav{gap:.4rem}footer nav a{padding-right:.8rem}summary{display:flex}
a:focus-visible,button:focus-visible,summary:focus-visible{outline:2px solid var(--cyan);outline-offset:2px}
code{background:var(--inset);border:1px solid var(--line);padding:.05rem .3rem;font-size:.9em}
ol.steps{list-style:none;margin:0 0 1.5rem;padding:0;counter-reset:step}
ol.steps>li{counter-increment:step;background:var(--panel);border:1px solid var(--line);padding:1rem 1.1rem 1rem 3.2rem;position:relative;margin-bottom:.6rem}
ol.steps>li::before{content:counter(step);position:absolute;left:1.1rem;top:1rem;color:var(--cyan);font-weight:700}
ol.steps h2{font-size:1rem;margin:0 0 .35rem}ol.steps p{margin:.35rem 0}
.note{color:var(--dim);font-size:.9rem}
.btn{display:inline-block;margin:.5rem 0 .25rem;padding:.55rem 1rem;background:var(--solid);color:#000;border:1px solid var(--cyan);font:inherit;font-weight:700;text-decoration:none;cursor:pointer}
.btn:hover{filter:brightness(.95)}
details{margin:0 0 1.5rem;color:var(--dim)}summary{cursor:pointer;color:var(--ink)}
.hash{word-break:break-all}
.qr{background:#fff;padding:1rem;width:16rem;max-width:100%;border:1px solid var(--line);margin:1rem 0}
.panel{background:var(--panel);border:1px solid var(--line);padding:1rem 1.1rem;margin-bottom:.6rem}
ul{padding-left:1.2rem}li{margin:.25rem 0}
button{font:inherit;color:var(--ink);background:var(--inset);border:1px solid var(--line);padding:.5rem 1.2rem;cursor:pointer}button:hover{background:var(--line)}
footer{margin-top:3rem;padding-top:1rem;padding-bottom:2rem;border-top:1px solid var(--line);color:var(--dim);font-size:.85rem}
footer p{margin:.2rem 0}footer nav{margin-top:.6rem;display:flex;gap:1.2rem}
@media(max-width:30rem){body{font-size:14px}ol.steps>li{padding-left:2.6rem}}`;
function page(res, status, title, body, refreshSeconds, { contact = false } = {}) {
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  const t = tx(res);
  const where = res.where || '/';
  const other = res.lang === 'de' ? 'en' : 'de';
  const here = (l) => `${where}${l === 'de' ? '?lang=de' : ''}`;
  const legalLinks = legalFooter(res);
  res.end(`<!doctype html><html lang="${res.lang === 'de' ? 'de' : 'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
${refreshSeconds ? `<meta http-equiv="refresh" content="${refreshSeconds}">` : ''}<title>${esc(title)}</title><style>${PAGE_CSS}</style>
</head><body><header><a class="mark" href="/${res.lang === 'de' ? '?lang=de' : ''}">Aurora Connector</a>
${res.noSwitch ? '' : `<span class="lang"><a href="${here('en')}"${other === 'de' ? ' aria-current="true"' : ''}>EN</a><a href="${here('de')}"${other === 'en' ? ' aria-current="true"' : ''}>DE</a></span>`}</header>
<main><h1>${esc(title)}</h1>${body}</main>
<footer>${contact ? `<p>${t.contactProblems}: <a href="mailto:support@lineupandwait.de">support@lineupandwait.de</a></p>
<p>${t.contactIdeas}: <a href="mailto:featurerequest@lineupandwait.de">featurerequest@lineupandwait.de</a></p>` : ''}${legalLinks ? `<nav>${legalLinks}</nav>` : ''}</footer></body></html>`);
}

const publicBase = (req) => `${req.headers['x-forwarded-proto'] || 'http'}://${req.headers['x-forwarded-host'] || req.headers.host}`;

// --- the airport library (library.js) --------------------------------------------------------

const airportList = createAutofill(path.join(config.eddfChartsDir, config.runwaysFile));
// without the airport list nothing can be checked: publishing is refused (undefined -> null) instead of waved through
if (airportList.lookup('EDDM') === undefined) log('WARNUNG: Flughafenliste fehlt - Veröffentlichungen in die Bibliothek werden abgelehnt');
const library = createLibrary({
  dir: path.join(DATA_DIR, 'library'),
  shippedDir: config.airportsDir,
  lookup: (icao) => airportList.lookup(icao) ?? null,
});
const notifier = createNotifier({
  user: process.env.SMTP_USER,
  pass: process.env.SMTP_PASS,
  host: process.env.SMTP_HOST || undefined,
  port: parseInt(process.env.SMTP_PORT || '465', 10),
  to: process.env.NOTIFY_TO,
  publicUrl: process.env.PUBLIC_URL,
});
// --- statistics (stats.js): sessions per day and month, mailed to the owner ------------------------

const stats = createStats({ dir: path.join(DATA_DIR, 'stats') });
function recordEnd(s) {
  stats.add({ start: s.startedAt, end: s.agent ? Date.now() : s.lastLeft || Date.now(), airports: [...s.airports] });
}
// the airport of a session is the one its worker has loaded; asked every minute because it can be changed in the settings
async function pollAirport(s) {
  try {
    const res = await fetch(`http://127.0.0.1:${s.httpPort}/api/health`, { signal: AbortSignal.timeout(3000) });
    const { airport } = await res.json();
    if (airport) s.airports.add(airport);
  } catch {
    // worker busy or gone: next minute
  }
}
setInterval(() => {
  for (const s of sessions.values()) if (s.ready) pollAirport(s);
}, 60000).unref();
setInterval(async () => {
  if (!notifier.enabled) return;
  const live = [...sessions.values()].filter((s) => s.agent).map((s) => ({ start: s.startedAt, airports: [...s.airports] }));
  for (const { kind, key } of stats.due()) {
    try {
      await notifier.report(stats.report(kind, key, live));
      stats.sent(kind, key);
      log(`Statistik: ${kind === 'day' ? 'Tagesbericht' : 'Monatsbericht'} ${key} verschickt`);
    } catch (err) {
      stats.failed();
      log(`Statistik-Mail ${key} nicht verschickt (${err.message}) - neuer Versuch in 15 Minuten`);
    }
  }
}, 60000).unref();

const libraryRoutes = createLibraryRoutes({ library, notifier, page, esc, clientIp, log, perHour: parseInt(process.env.LIBRARY_MAX_PER_HOUR || '20', 10) });
setInterval(libraryRoutes.resend, RETRY_MS).unref(); // a mail that did not go out is tried again
setTimeout(libraryRoutes.resend, 15000).unref();

async function pairPage(req, res, id) {
  const link = `${publicBase(req)}/s/${id}/`;
  const svg = await QRCode.toString(link, { type: 'svg', margin: 1 });
  const t = tx(res);
  page(
    res,
    200,
    t.pairTitle,
    `<ol class="steps"><li><p>${t.pair1}</p><div class="qr">${svg}</div><p class="note"><a href="${esc(link)}">${esc(link)}</a></p></li>
<li><p>${t.pair2}</p></li></ol>
<p class="note">${t.pairWarn}</p>`
  );
}

// SHA-256 of the offered agent exe for the start page: recomputed when the file is replaced (size/mtime), not per request.
let agentHash = { key: '', sha256: '' };
async function agentSha256() {
  const { size, mtimeMs } = fs.statSync(AGENT_FILE);
  const key = `${size}:${mtimeMs}`;
  if (agentHash.key !== key) {
    const hash = createHash('sha256');
    for await (const chunk of fs.createReadStream(AGENT_FILE)) hash.update(chunk);
    agentHash = { key, sha256: hash.digest('hex') };
  }
  return agentHash.sha256;
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://relay');
  res.lang = langOf(url);
  res.where = url.pathname;
  const s = url.pathname.match(/^\/s\/([0-9a-f]{32})(\/.*)?$/);
  if (s) {
    if (!s[2]) {
      res.writeHead(301, { location: `/s/${s[1]}/${url.search}` });
      res.end();
      return;
    }
    const session = sessions.get(s[1]);
    if (session?.ready) {
      proxyHttp(req, res, session.httpPort, s[2] + url.search);
      return;
    }
    page(res, 503, tx(res).waitTitle, `<p>${tx(res).waitBody}</p>`, 5);
    return;
  }
  const pair = url.pathname.match(/^\/pair\/([0-9a-f]{32})$/);
  if (pair) {
    pairPage(req, res, pair[1]).catch(() => page(res, 500, tx(res).errTitle, `<p>${tx(res).qrFailed}</p>`));
    return;
  }
  const legal = url.pathname.match(/^\/(impressum|datenschutz)$/);
  if (legal && legalFile(legal[1]) && fs.existsSync(legalFile(legal[1]))) {
    page(res, 200, tx(res).legal[legal[1]], fs.readFileSync(legalFile(legal[1]), 'utf8')); // the operator's own HTML
    return;
  }
  if (url.pathname === '/library' || url.pathname.startsWith('/library/')) {
    res.lang = 'de'; // the review pages are the owner's (German, no language switch); /library itself is JSON
    res.noSwitch = true;
    libraryRoutes.handle(req, res, url).then((handled) => handled || page(res, 404, tx(res).notFound, `<p><a href="/">${tx(res).home}</a></p>`));
    return;
  }
  if (url.pathname === '/healthz') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, sessions: running() }));
    return;
  }
  if (url.pathname === '/download/AuroraAgent.exe' && AGENT_FILE && fs.existsSync(AGENT_FILE)) {
    res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename="AuroraAgent.exe"' });
    fs.createReadStream(AGENT_FILE).pipe(res);
    return;
  }
  const manual = url.pathname.match(/^\/manual\/(en|de)$/);
  if (manual && manualFile(manual[1])) {
    res.writeHead(200, { 'content-type': 'application/pdf', 'content-disposition': `inline; filename="AuroraFlightStrips-Manual-${manual[1].toUpperCase()}.pdf"` });
    fs.createReadStream(manualFile(manual[1])).pipe(res);
    return;
  }
  if (url.pathname === '/') {
    const download = AGENT_FILE && fs.existsSync(AGENT_FILE);
    (download ? agentSha256().catch(() => '') : Promise.resolve('')).then((sha256) =>
      page(
        res,
        200,
        tx(res).lead,
        `<ol class="steps">
<li><h2>${tx(res).step1}</h2><p>${tx(res).step1b}</p>${download ? `<a class="btn" href="/download/AuroraAgent.exe">${tx(res).download}</a>` : ''}
<p class="note">${tx(res).smart}</p></li>
<li><h2>${tx(res).step2}</h2><p>${tx(res).step2b}</p></li></ol>${
          ['en', 'de'].some(manualFile) ? `<p>${tx(res).manual}: ${['en', 'de'].filter(manualFile).map((l) => `<a href="/manual/${l}">${l === 'en' ? 'English' : 'Deutsch'}</a>`).join(' · ')}</p>` : ''
        }${
          sha256
            ? `<details><summary>${tx(res).verify}</summary>
<p>SHA-256: <code class="hash">${sha256}</code></p><p>${tx(res).verifyHow}</p></details>`
            : ''
        }`,
        undefined,
        { contact: true }
      )
    );
    return;
  }
  page(res, 404, tx(res).notFound, `<p><a href="/">${tx(res).home}</a></p>`);
});

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, 'http://relay');
  if (url.pathname === '/agent') {
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
    return;
  }
  if (url.pathname === '/hub' && hub) {
    hub.handleUpgrade(req, socket, head);
    return;
  }
  const s = url.pathname.match(/^\/s\/([0-9a-f]{32})(\/.*)$/);
  const session = s && sessions.get(s[1]);
  if (!session?.ready) {
    socket.destroy();
    return;
  }
  proxyUpgrade(req, socket, head, session.httpPort, s[2] + url.search);
});
server.on('clientError', (err, socket) => socket.destroy());

let shuttingDown = false;
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    shuttingDown = true;
    for (const s of sessions.values()) {
      recordEnd(s);
      s.child?.kill();
    }
    process.exit(0);
  });
}

server.listen(PORT, () => {
  log(`hört auf Port ${PORT}, höchstens ${MAX_SESSIONS} Sitzungen, Daten in ${DATA_DIR}, Abgleich ${hub ? 'an' : 'aus (HUB_KEY fehlt oder hat unter 16 Zeichen)'}`);
  log(`Flughafen-Bibliothek: ${library.list().length} Flughäfen, Freigabe-Mail ${notifier.enabled ? 'an' : 'aus (SMTP_USER, SMTP_PASS oder PUBLIC_URL fehlen) - Änderungen warten, den Prüf-Link gibt es nur per Mail'}`);
});
