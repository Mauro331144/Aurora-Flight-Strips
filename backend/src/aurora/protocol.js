// Aurora 3rd Party Integration protocol (TCP, ASCII, port 1130).
// Source: https://wiki.ivao.aero/en/home/devops/manuals/Aurora-3rd-parties-documentation
//
// Packet = 1 byte identifier ('#') + 2-5 byte command + ';'-separated arguments, CR/LF terminated.
// Client -> Server request and Server -> Client success response share the same command code,
// the response simply echoes the request fields followed by the requested data.

const COMMANDS = {
  TRAFFIC_IN_RANGE: '#TR',
  FLIGHT_PLAN: '#FP',
  SELECTED_TRAFFIC: '#SELTFC',
  TRAFFIC_POSITION: '#TRPOS',
  ASSUME_TRAFFIC: '#TRAS',
  RELEASE_TRAFFIC: '#TRRE',
  TRANSFER_TRAFFIC: '#TRTR',
  SET_WAYPOINT_LABEL: '#LBWP',
  SET_ALTITUDE_LABEL: '#LBALT',
  SET_SPEED_LABEL: '#LBSPD',
  SET_SQUAWK_LABEL: '#LBSQK',
  // "Gate assignment": the doc gives no argument list, only the success echo
  // #LBGTE;CALLSIGN;GATE - sent like the other label commands (CALLSIGN;value).
  SET_GATE_LABEL: '#LBGTE',
  GENERATE_SQUAWK: '#TRSQK',
  ROUTE_FIXES_REMAINING: '#TRPATHL',
  ROUTE_FIXES_ALL: '#TRPATHA',
  ATC_IN_RANGE: '#ATC',
  ATC_TRANSFER_LIST: '#ATCT',
  ZOOM_SELECT_TRAFFIC: '#ZSTR',
  SEND_PRIVATE_MESSAGE: '#MSGPM',
  SEND_PRIMARY_FREQUENCY: '#MSGFR',
  REQUEST_METAR: '#METAR',
  REQUEST_BAYLIST: '#BAY',
  RETURN_CONNECTED_CALLSIGN: '#CONN',
};

// Flight Plan Record: 15 fields, in order, as returned after "#FP;CALLSIGN;..."
const FLIGHT_PLAN_FIELDS = [
  'departure',
  'arrival',
  'alternate',
  'eobt',
  'aircraftType',
  'wakeTurbulence',
  // Rules BEFORE type, ICAO item-8 order ("I", then "S") - what real Aurora
  // actually sends (confirmed on live strips: field 7 = "I", field 8 = "S").
  // The protocol doc lists them the other way round, which is how the strip's
  // "flight rule" ended up showing the type-of-flight letter "S".
  'flightRules',
  'flightType',
  'equipment',
  'cruiseAltitude',
  'cruiseSpeed',
  'endurance',
  'estimatedFlightTime',
  'route',
  'remarks',
];

// Traffic Position Record: 21 fields, in order, as returned after "#TRPOS;CALLSIGN;..."
const TRAFFIC_POSITION_FIELDS = [
  'heading',
  'track',
  'altitude',
  'speed',
  'latitude',
  'longitude',
  'ssrSet',
  'ssrLabel',
  'waypointLabel',
  'altitudeLabel',
  'speedLabel',
  'assumedStation',
  'nextStation',
  'onGround',
  'isSelected',
  'wasSelected',
  'currentGate',
  'voice',
  'transferAltitude',
  'verticalSpeed',
  'assignedGate',
];

function parseRecord(fieldNames, rawFields) {
  const record = {};
  fieldNames.forEach((name, i) => {
    record[name] = rawFields[i] !== undefined ? rawFields[i] : '';
  });
  return record;
}

// Client must not send raw semicolons or line breaks - they are the packet's own delimiters.
function sanitizeField(value) {
  return String(value).replace(/[;\r\n]/g, '');
}

// Real Aurora passes IVAO's FSD frequency encoding through unchanged: MHz
// minus 100, no decimal point ("25750" = 125.750, "19905" = 119.905) - seen
// live as "EHAA_CTR:25750" while the Whazzup tracker lists that same station
// at 125.75. The protocol doc's own "118.500" example (see parseAtcList) is
// not what it actually sends. Dotted MHz ("125.75") and full kHz ("125750")
// are accepted too. Anything outside the VHF comm band (118-137 MHz, e.g.
// FSD's "99998" no-frequency placeholder) becomes '' rather than a made-up
// number - a wrong frequency on a strip is worse than a blank one.
function parseFrequency(raw) {
  const s = String(raw ?? '').trim();
  let khz = NaN;
  if (s.includes('.')) khz = Math.round(parseFloat(s) * 1000);
  else if (/^\d{5}$/.test(s)) khz = 100000 + Number(s);
  else if (/^\d{6}$/.test(s)) khz = Number(s);
  if (!(khz >= 118000 && khz <= 137000)) return '';
  return `${Math.floor(khz / 1000)}.${String(khz % 1000).padStart(3, '0')}`;
}

// "#ATC"/"#ATCT" responses look like "#ATC;EDDF_TWR:118.500;EDDM_APP:120.750;..."
// per the doc, but "#ATC;EDDF_TWR:19905;EHAA_CTR:25750;..." in practice - see
// parseFrequency. freq is always "XXX.XXX" or '' by the time it leaves here.
function parseAtcList(entries) {
  return entries
    .filter(Boolean)
    .map((entry) => {
      const [station, freq] = entry.split(':');
      return { station, freq: parseFrequency(freq) };
    })
    .filter((e) => e.station);
}

// Baylist record: 7 '|'-separated fields per entry (sender, receiver,
// callsign, text1, text2, time, state 0-3). The response packet uses ';' to
// separate whole records from each other (and from the leading "#BAY"),
// consistent with every other command here.
const BAYLIST_FIELDS = ['sender', 'receiver', 'callsign', 'text1', 'text2', 'time', 'state'];

function parseBaylist(entries) {
  return entries
    .filter(Boolean)
    .map((entry) => parseRecord(BAYLIST_FIELDS, entry.split('|')));
}

module.exports = {
  COMMANDS,
  FLIGHT_PLAN_FIELDS,
  TRAFFIC_POSITION_FIELDS,
  BAYLIST_FIELDS,
  parseRecord,
  sanitizeField,
  parseAtcList,
  parseFrequency,
  parseBaylist,
};

// `node src/aurora/protocol.js` - fails loudly if the frequency decoding breaks.
if (require.main === module) {
  const assert = require('node:assert/strict');
  const cases = {
    25750: '125.750', // EHAA_CTR as real Aurora sends it
    19905: '119.905', // EDDF_TWR
    36500: '136.500',
    18000: '118.000',
    '125.75': '125.750', // dotted MHz (Whazzup-style)
    '120.805': '120.805',
    119905: '119.905', // full kHz
    99998: '', // FSD "no frequency" placeholder = 199.998
    12345: '', // 112.345 is not a comm frequency
    '': '',
    abc: '',
  };
  for (const [raw, want] of Object.entries(cases)) assert.equal(parseFrequency(raw), want, `parseFrequency(${raw})`);
  assert.deepEqual(parseAtcList(['EHAA_CTR:25750', 'EDDF_TWR', ':19905']), [
    { station: 'EHAA_CTR', freq: '125.750' },
    { station: 'EDDF_TWR', freq: '' },
  ]);
  console.log('protocol.js: frequency checks ok');
}
