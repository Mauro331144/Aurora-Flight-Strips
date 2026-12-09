// Read-only probe of a RUNNING Aurora: sends the given read commands over its
// own connection and prints every raw reply with timing. The doc says "The
// server allows multi-client connections", so this doesn't disturb the
// connector. Use it to see what Aurora REALLY answers before trusting the doc
// - it has deviated from it four times already (#ATC frequencies are FSD-
// encoded, #FP sends flight rules before type, #METAR has no ICAO field, an
// empty #BAY answers "@BAY;No data in bay").
//
//   node backend/scripts/probeAurora.js "#BAY" "#METAR;EDDF" "#TR"
//
// Refuses anything that isn't a plain read command (nothing here can change
// traffic, labels or transfers). AURORA_HOST / AURORA_PORT override 127.0.0.1:1130.
const net = require('node:net');

const READ_ONLY = new Set(['#TR', '#FP', '#TRPOS', '#TRPATHL', '#TRPATHA', '#ATC', '#ATCT', '#METAR', '#BAY', '#CONN', '#CTRL', '#CTRLRWY']);
const commands = process.argv.slice(2);
const refused = commands.filter((c) => !READ_ONLY.has(c.split(';')[0].toUpperCase()));
if (commands.length === 0 || refused.length) {
  console.error(refused.length ? `Refused (not read-only): ${refused.join(', ')}` : 'Usage: node backend/scripts/probeAurora.js "#BAY" "#METAR;EDDF" ...');
  console.error(`Allowed: ${[...READ_ONLY].join(' ')}`);
  process.exit(1);
}

const t0 = Date.now();
const at = () => `${String(Date.now() - t0).padStart(6)}ms`;
const socket = net.createConnection({ host: process.env.AURORA_HOST || '127.0.0.1', port: parseInt(process.env.AURORA_PORT || '1130', 10) });
socket.setEncoding('ascii');
let buffer = '';
let onLine = null;
socket.on('data', (chunk) => {
  buffer += chunk;
  let i;
  while ((i = buffer.indexOf('\n')) !== -1) {
    const line = buffer.slice(0, i).replace(/\r$/, '');
    buffer = buffer.slice(i + 1);
    console.log(`${at()}  <- ${line.length > 300 ? `${line.slice(0, 300)}...(+${line.length - 300})` : line}`);
    if (onLine) onLine();
  }
});
socket.on('error', (err) => {
  console.error(`${at()}  ERROR ${err.message}`);
  process.exit(1);
});

socket.on('connect', async () => {
  for (const command of commands) {
    console.log(`${at()}  -> ${command}`);
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        console.log(`${at()}  (keine Antwort nach 8s)`);
        resolve();
      }, 8000);
      onLine = () => {
        clearTimeout(timer);
        resolve();
      };
      socket.write(`${command}\r\n`, 'ascii');
    });
    await new Promise((r) => setTimeout(r, 400)); // stay under the connector's own 4 commands/s
  }
  socket.end();
  setTimeout(() => process.exit(0), 200);
});
