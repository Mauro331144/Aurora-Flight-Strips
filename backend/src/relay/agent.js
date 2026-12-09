// Aurora agent (README "Relay"): runs on the controller's PC next to Aurora and connects OUT to the
// relay - no router setup, no IP, no firewall question. It only passes bytes: Aurora's TCP
// interface (port 1130) <-> one WebSocket to the relay broker, where this controller's own
// connector process runs. On the way to Aurora only the commands this tool uses get through
// (common.js). Nothing to update for a new feature of the website, unless it needs a new command.
//
//   AuroraAgent.exe [--relay https://...] [--no-browser]     env: RELAY_URL, AURORA_HOST, AURORA_PORT
// Keeps its key in %APPDATA%\AuroraAgent\aurora-agent.json - not next to the exe, so a new agent
// version downloaded somewhere else keeps the same key = the same iPad address (Home Screen app).
const net = require('node:net');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { sessionIdFor, newAgentKey, createCommandFilter, AGENT_KEY, PROTOCOL_VERSION } = require('./common');

const VERSION = '1.0.0';
let defaults = {};
try {
  defaults = require('./agent-defaults.json'); // written by scripts/build-agent.js: the relay this exe belongs to
} catch {
  // a dev run without a build: --relay or RELAY_URL
}

const args = process.argv.slice(2);
const argValue = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const HOME =
  process.env.AGENT_HOME ||
  (process.platform === 'win32' && process.env.APPDATA ? path.join(process.env.APPDATA, 'AuroraAgent') : path.join(os.homedir(), '.aurora-agent'));
const CONFIG_FILE = path.join(HOME, 'aurora-agent.json');
const AURORA_HOST = process.env.AURORA_HOST || '127.0.0.1';
const AURORA_PORT = parseInt(process.env.AURORA_PORT || '1130', 10);
const OPEN_BROWSER = !args.includes('--no-browser');

// Plain ASCII only: Windows consoles often run in a non-UTF-8 code page (see index.js's banner).
const log = (msg) => console.log(`${new Date().toTimeString().slice(0, 8)}  ${msg}`);

function loadConfig() {
  try {
    return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
  } catch {
    return {};
  }
}

const config = loadConfig();
let firstRun = false;
if (!AGENT_KEY.test(String(config.key))) {
  config.key = newAgentKey();
  firstRun = true;
  fs.mkdirSync(HOME, { recursive: true });
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));
}
const relay = (argValue('--relay') || process.env.RELAY_URL || config.relayUrl || defaults.relayUrl || '').replace(/\/+$/, '');
if (!/^(https?|wss?):\/\/[^\s"'<>]+$/.test(relay)) {
  console.log('Keine Relay-Adresse. Start mit:  AuroraAgent.exe --relay https://dein-relay.example');
  setTimeout(() => process.exit(1), 15000);
  return;
}
const httpBase = relay.replace(/^ws/, 'http');
const agentUrl = `${relay.replace(/^http/, 'ws')}/agent`;
const session = sessionIdFor(config.key);
const ipadUrl = `${httpBase}/s/${session}/`;
const pairUrl = `${httpBase}/pair/${session}`;

function openPairPage() {
  const opener = { win32: 'explorer.exe', darwin: 'open' }[process.platform] || 'xdg-open';
  execFile(opener, [pairUrl], () => {}); // explorer.exe <url> = the default browser
}

console.log('============================================================');
console.log(`   Aurora Agent ${VERSION}`);
console.log('============================================================');
console.log(` Relay:        ${httpBase}`);
console.log(` Aurora:       ${AURORA_HOST}:${AURORA_PORT}  (in Aurora: 3rd Party Software Access = YES)`);
console.log(' iPad-Adresse (dein Zugang, nicht weitergeben):');
console.log(`   ${ipadUrl}`);
console.log(' ENTER oeffnet die Seite mit dem QR-Code fuer das iPad.');
console.log(` Neue Adresse noetig (Link weitergegeben)? Diese Datei loeschen:\n   ${CONFIG_FILE}`);
console.log(' Fenster offen lassen, solange du lotst.');
console.log('============================================================');
if (process.stdin.isTTY) {
  process.stdin.on('data', openPairPage);
}

let ws = null;
let welcomed = false;
let retryMs = 1000;
let aurora = null;
let auroraUp = false;
let auroraTimer = null;

const sendJson = (msg) => ws?.readyState === 1 && ws.send(JSON.stringify(msg));

// --- Aurora --------------------------------------------------------------------------------

function connectAurora(delayMs = 0) {
  clearTimeout(auroraTimer);
  auroraTimer = setTimeout(() => {
    if (aurora || !welcomed) return;
    const filter = createCommandFilter(); // per connection: no half line from the last one
    const sock = net.createConnection({ host: AURORA_HOST, port: AURORA_PORT });
    aurora = sock;
    sock.filter = filter;
    sock.on('connect', () => {
      auroraUp = true;
      sendJson({ t: 'aurora', up: true });
      log('Aurora verbunden');
    });
    sock.on('data', (data) => ws?.readyState === 1 && ws.send(data));
    sock.on('error', () => {});
    sock.on('close', () => {
      if (aurora !== sock) return;
      aurora = null;
      if (auroraUp) {
        auroraUp = false;
        sendJson({ t: 'aurora', up: false });
        log('Aurora getrennt - neuer Versuch alle 3 s (laeuft Aurora? 3rd Party Software Access an?)');
      }
      connectAurora(3000);
    });
  }, delayMs);
}

function dropAurora() {
  clearTimeout(auroraTimer);
  const sock = aurora;
  aurora = null;
  auroraUp = false;
  sock?.destroy();
}

function toAurora(bytes) {
  if (!aurora || !auroraUp) return;
  const { pass, blocked } = aurora.filter(Buffer.from(bytes).toString('latin1'));
  if (pass) aurora.write(pass, 'latin1');
  for (const code of blocked) {
    log(`Befehl ${code} nicht an Aurora weitergegeben (nicht erlaubt)`);
    if (ws?.readyState === 1) ws.send(Buffer.from(`@ERR;${code};blocked by Aurora agent\r\n`, 'latin1'));
  }
}

// --- relay ---------------------------------------------------------------------------------

function connectRelay() {
  welcomed = false;
  ws = new WebSocket(agentUrl);
  ws.binaryType = 'arraybuffer';
  ws.onopen = () => {
    retryMs = 1000;
    ws.send(JSON.stringify({ t: 'hello', key: config.key, v: PROTOCOL_VERSION, agent: VERSION }));
  };
  ws.onmessage = (event) => {
    if (typeof event.data !== 'string') {
      toAurora(event.data);
      return;
    }
    let msg;
    try {
      msg = JSON.parse(event.data);
    } catch {
      return;
    }
    if (msg.t === 'welcome') {
      welcomed = true;
      log('Relay verbunden');
      if (firstRun && OPEN_BROWSER) openPairPage();
      firstRun = false;
      connectAurora();
    } else if (msg.t === 'reset') {
      // the connector on the relay reconnects: a fresh Aurora connection for it as well
      dropAurora();
      sendJson({ t: 'aurora', up: false });
      connectAurora(500);
    } else if (msg.t === 'error') {
      log(`Relay: ${msg.msg}`);
    }
  };
  ws.onclose = (event) => {
    if (welcomed) log(`Relay getrennt (${event.code}) - neuer Versuch in ${Math.round(retryMs / 1000)} s`);
    welcomed = false;
    dropAurora();
    setTimeout(connectRelay, retryMs);
    retryMs = Math.min(retryMs * 2, 30000);
  };
  ws.onerror = () => {}; // onclose follows
}

log(`Verbinde mit ${httpBase} ...`);
connectRelay();
