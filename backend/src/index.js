const os = require('node:os');
const createServer = require('./server');
const config = require('./config');

// Every non-internal IPv4 address across every adapter (WiFi, Ethernet, VPN,
// ...) - a PC commonly has more than one (see README), so this lists all of
// them rather than guessing a single "the" LAN address that might be wrong
// for this specific network.
function localIPv4Addresses() {
  const interfaces = os.networkInterfaces();
  const addresses = [];
  for (const ifaceList of Object.values(interfaces)) {
    for (const iface of ifaceList || []) {
      if (iface.family === 'IPv4' && !iface.internal) addresses.push(iface.address);
    }
  }
  return addresses;
}

// Standalone .exe release (see README "Standalone .exe Release"): the whole
// point is that the end user never opens a terminal or edits config - this
// banner is the one thing they actually need to read in the console window
// that pops up, so it's deliberately loud/boxed rather than one log line
// among many.
function printReadyBanner(port) {
  const addresses = localIPv4Addresses();
  const line = '='.repeat(60);
  console.log(`\n${line}`);
  console.log('   Aurora iPad Connector is running!');
  console.log(line);
  console.log('1. Make sure IVAO Aurora is running.');
  console.log('2. Open Safari on your iPad and go to:\n');
  if (addresses.length === 0) {
    console.log(`   http://localhost:${port}`);
    console.log('\n   (No network IP found - this PC does not seem to be connected to a');
    console.log('   LAN/WiFi. The iPad needs the real network IP, not "localhost".)');
  } else {
    console.log(`   http://${addresses[0]}:${port}`);
    if (addresses.length > 1) {
      console.log(`\n   (other network IPs found, in case the first one does not work:`);
      console.log(`   ${addresses.slice(1).join(', ')})`);
    }
  }
  console.log(`${line}\n`);
}

const server = createServer();

// As PID 1 of a container Node gets no default action for SIGTERM, `docker stop` would wait ten
// seconds and kill it. There is nothing to flush (profiles are written on every save): just leave.
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => process.exit(0));

server.listen(config.port, config.host, () => {
  console.log(`Aurora Connector backend listening on http://${config.host || '0.0.0.0'}:${config.port}`);
  console.log(`Expecting Aurora 3rd Party Integration at ${config.auroraHost}:${config.auroraPort}`);
  // a session process of the relay (relay/broker.js) has no iPad address of its own to show
  if (process.env.CONNECTOR_BANNER !== '0') printReadyBanner(config.port);
});
