// Static ICAO-region-prefix -> Schengen-area classification. Unlike SID/gate
// data, this is stable public geopolitical fact (not aviation-chart data
// that rotates with AIRAC), so it's fine to hardcode rather than parse from
// anything. Used to decide H (Schengen) vs J (Non-Schengen) gate assignment
// for inbound flights, based on their *origin* airport.
const SCHENGEN_PREFIXES = [
  'ED', 'ET', // Germany
  'EH', // Netherlands
  'EB', // Belgium
  'EL', // Luxembourg
  'LF', // France
  'LE', // Spain
  'LP', // Portugal
  'LI', // Italy
  'LO', // Austria
  'LS', // Switzerland (non-EU, Schengen)
  'LK', // Czechia
  'LZ', // Slovakia
  'LH', // Hungary
  'LJ', // Slovenia
  'EP', // Poland
  'EK', // Denmark
  'EN', // Norway (non-EU, Schengen)
  'ES', // Sweden
  'EF', // Finland
  'EE', // Estonia
  'EV', // Latvia
  'EY', // Lithuania
  'LG', // Greece
  'LM', // Malta
  'LD', // Croatia
  'LB', // Bulgaria (air/sea borders since March 2024)
  'LR', // Romania (air/sea borders since March 2024)
  'BI', // Iceland (non-EU, Schengen)
];

// Returns true/false, or null if the ICAO code doesn't look like a real
// 4-letter airport code at all (never guesses in that case).
function isSchengenAirport(icao) {
  const code = (icao || '').toUpperCase();
  if (!/^[A-Z]{4}$/.test(code)) return null;
  return SCHENGEN_PREFIXES.some((p) => code.startsWith(p));
}

module.exports = { isSchengenAirport };
