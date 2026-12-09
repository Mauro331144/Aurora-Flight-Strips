const fs = require('node:fs');
const path = require('node:path');
require('dotenv').config();

// Packaged .exe builds (see README "Standalone .exe Release") stage a copy of the data files
// (telephony, airport and runway lists, airports/*.json) into backend/assets/ (see
// scripts/stage-release-assets.js) - pkg can only bundle assets that live inside the package root it
// builds from. existsSync makes this self-configuring rather than needing a build-time env var:
// absent in every normal dev checkout (falls through to the project root), present only inside a
// staged/packaged build.
const stagedChartsDir = path.join(__dirname, '..', 'assets');
const defaultChartsDir = fs.existsSync(stagedChartsDir) ? stagedChartsDir : path.resolve(__dirname, '..', '..');

module.exports = {
  port: parseInt(process.env.SERVER_PORT || '4000', 10),
  // unset = every interface (the exe, reachable from the iPad); the relay broker runs its
  // session processes on 127.0.0.1 only (relay/broker.js)
  host: process.env.SERVER_HOST || undefined,
  auroraHost: process.env.AURORA_HOST || '127.0.0.1',
  auroraPort: parseInt(process.env.AURORA_PORT || '1130', 10),
  // Ground-status sync between controllers' connectors (sync.js, relay/hub.js): ws(s)://relay-host/hub, the team key
  // (HUB_KEY of the relay) and the airport room. Unset = no sync, every connector keeps its own buttons.
  syncUrl: process.env.SYNC_URL || '',
  syncKey: process.env.SYNC_KEY || '',
  // empty = the ICAO code of the airport profile (airportProfile.js); only set to join another room on purpose
  syncAirport: (process.env.SYNC_AIRPORT || '').toUpperCase(),
  trafficIntervalMs: parseInt(process.env.TRAFFIC_INTERVAL_MS || '4000', 10),
  positionIntervalMs: parseInt(process.env.POSITION_INTERVAL_MS || '2000', 10),
  waypointBroadcastMs: parseInt(process.env.WAYPOINT_BROADCAST_MS || '15000', 10),

  // The data files (the JSON lists below) live in the project root (one level up from backend/) in a
  // normal checkout - see stagedChartsDir above for the packaged-build exception.
  eddfChartsDir: process.env.EDDF_CHARTS_DIR || defaultChartsDir,
  // ICAO designator -> radiotelephony callsign (regenerated with `npm run fetch:telephony`, see
  // scripts/fetch-telephony.js); staged/bundled like the other data files.
  telephonyFile: process.env.EDDF_TELEPHONY_FILE || 'FAA_ICAO_Telephony.json',
  // ICAO code -> city/country of all airports (OurAirports; `npm run fetch:airports`, see
  // scripts/fetch-airports.js) - the destination decoder's fallback (airports.js). Lives next
  // to the charts and is staged/bundled the same way.
  airportsFile: process.env.EDDF_AIRPORTS_FILE || 'ICAO_Airports.json',

  // The airport's own METAR, polled for LVP detection (see aurora/metarLvp.js) and
  // the header's wind/QNH. EDDF issues one at :20 and :50 and it reaches
  // Aurora ~10 min later (measured) - 60s keeps our own extra lag under a
  // minute for one tiny read command per minute. Empty = the profile's metarIcao.
  metarIcao: (process.env.METAR_ICAO || process.env.EDDF_METAR_ICAO || '').toUpperCase(),
  metarIntervalMs: parseInt(process.env.METAR_INTERVAL_MS || '60000', 10),
  baylistIntervalMs: parseInt(process.env.BAYLIST_INTERVAL_MS || '10000', 10),

  // Background cache for the Transfer/COORD "who's online" dropdowns (Aurora
  // #ATC/#ATCT) - per the brief, these must open with zero perceived latency,
  // so the real Aurora round-trip happens here in the background instead of
  // on every dropdown tap. 10-15s per the brief (IVAO's own update rate).
  neighborAtcIntervalMs: parseInt(process.env.NEIGHBOR_ATC_INTERVAL_MS || '12000', 10),

  // How often the settings menu's diagnostics tab gets fresh numbers.
  diagIntervalMs: parseInt(process.env.DIAG_INTERVAL_MS || '3000', 10),

  // The iPads' settings profiles (profiles.js), kept next to the exe - an exe swap
  // replaces the exe only, the profiles stay. In a dev checkout: next to src/.
  // PROFILES_FILE moves it (the isolated test runs must not touch the real one).
  profilesFile:
    process.env.PROFILES_FILE ||
    path.join(process.pkg ? path.dirname(process.execPath) : path.join(__dirname, '..'), 'aurora-connector-profiles.json'),

  // The airport this connector works for (airportProfile.js): the profile chosen in the settings is kept next
  // to the profiles file (AIRPORT_FILE moves it - isolated test runs must not touch the real one); the shipped
  // profiles are airports/*.json (staged into backend/assets/airports for the exe and the relay image).
  // AIRPORT_ICAO starts with one of the shipped airports instead of the saved one.
  airportFile:
    process.env.AIRPORT_FILE ||
    path.join(process.pkg ? path.dirname(process.execPath) : path.join(__dirname, '..'), 'aurora-connector-airport.json'),
  // (a checkout's own airports/ wins over a staged copy left behind by an earlier build; inside the exe only the
  // staged one exists)
  airportsDir:
    process.env.AIRPORTS_DIR ||
    (fs.existsSync(path.resolve(__dirname, '..', '..', 'airports')) ? path.resolve(__dirname, '..', '..', 'airports') : path.join(stagedChartsDir, 'airports')),
  airportIcao: (process.env.AIRPORT_ICAO || '').toUpperCase(),
  // ICAO code -> position and runways of all airports (OurAirports; `npm run fetch:runways`) - what the autofill
  // of a new airport starts from (airportAutofill.js). Staged/bundled like the other data files.
  runwaysFile: process.env.AIRPORT_RUNWAYS_FILE || 'ICAO_Runways.json',
  // The shared airport library on the relay (relay/library.js, libraryClient.js): where airports others set up are
  // fetched from and ours are published to - asked only when somebody opens the airport chooser or publishes. The
  // relay's own sessions get the address from the broker; LIBRARY_URL= (empty) switches the library off.
  libraryUrl: process.env.LIBRARY_URL ?? 'https://aurora-flight-strips.duckdns.org',
  libraryForwardIp: process.env.LIBRARY_FORWARD_IP || '',
  // Where the setup wizard fetches the parking positions of an airport from (stands.js): OpenStreetMap's public Overpass
  // servers, asked only on a click, with nothing but the airport's position. OVERPASS_URL = only that server (an own
  // instance, the isolated tests); empty = the built-in list of public servers.
  overpassUrl: process.env.OVERPASS_URL || '',
};
