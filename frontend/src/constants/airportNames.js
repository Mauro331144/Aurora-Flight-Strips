// Curated ICAO -> "City" (or "City Airportname" for cities with more than one
// named airport, e.g. London/Paris/New York) lookup for the outbound strip's
// destination-code tooltip (FlightStrip.jsx / AirportCodeTooltip.jsx). Not an
// exhaustive worldwide database - a deliberately small, hand-picked set
// covering German/European airports plus the major intercontinental hubs
// realistic for EDDF traffic, in the same spirit as this project's other
// curated reference tables (eddfProcedures.js, atcPositions.js). These names
// win; every other code is asked from the connector (lookupAirportName below -
// its list of all ~19,800 ICAO airports, backend/src/airports.js) and only
// reads "Unknown Airport" when that does not know it either.
// The names are the English ones; a controller who chose German gets the German
// form from the dictionary (i18n/de.js) where it differs ("Munich" -> "München").
import { t, locale } from '../i18n/index.js';

export const AIRPORT_NAMES = {
  // Germany
  EDDF: 'Frankfurt',
  EDDM: 'Munich',
  EDDH: 'Hamburg',
  EDDL: 'Düsseldorf',
  EDDS: 'Stuttgart',
  EDDB: 'Berlin Brandenburg',
  EDDK: 'Cologne/Bonn',
  EDDN: 'Nuremberg',
  EDDW: 'Bremen',
  EDDC: 'Dresden',
  EDDE: 'Erfurt',
  EDDG: 'Münster/Osnabrück',
  EDDP: 'Leipzig/Halle',
  EDDR: 'Saarbrücken',
  EDDV: 'Hannover',
  EDLW: 'Dortmund',
  EDDT: 'Berlin Tegel (closed)',
  EDDI: 'Berlin Tempelhof (closed)',
  EDLP: 'Paderborn/Lippstadt',

  // Austria / Switzerland
  LOWW: 'Vienna',
  LOWS: 'Salzburg',
  LOWI: 'Innsbruck',
  LOWG: 'Graz',
  LSZH: 'Zurich',
  LSGG: 'Geneva',
  LSZB: 'Bern',
  LSZA: 'Lugano',

  // Benelux
  EHAM: 'Amsterdam Schiphol',
  EBBR: 'Brussels',
  EBLG: 'Liège',
  ELLX: 'Luxembourg',
  EHRD: 'Rotterdam',
  EHEH: 'Eindhoven',

  // UK / Ireland
  EGLL: 'London Heathrow',
  EGKK: 'London Gatwick',
  EGSS: 'London Stansted',
  EGGW: 'London Luton',
  EGLC: 'London City',
  EGCC: 'Manchester',
  EGBB: 'Birmingham',
  EGPH: 'Edinburgh',
  EGPF: 'Glasgow',
  EIDW: 'Dublin',
  EGNX: 'East Midlands',

  // France
  LFPG: 'Paris Charles de Gaulle',
  LFPO: 'Paris Orly',
  LFPB: 'Paris Le Bourget',
  LFML: 'Marseille',
  LFLL: 'Lyon',
  LFMN: 'Nice',
  LFBO: 'Toulouse',
  LFRS: 'Nantes',
  LFST: 'Strasbourg',

  // Iberia
  LEMD: 'Madrid',
  LEBL: 'Barcelona',
  LEPA: 'Palma de Mallorca',
  LEMG: 'Málaga',
  LEVC: 'Valencia',
  LEZL: 'Seville',
  LEAL: 'Alicante',
  LPPT: 'Lisbon',
  LPPR: 'Porto',
  LPFR: 'Faro',

  // Italy
  LIRF: 'Rome Fiumicino',
  LIRA: 'Rome Ciampino',
  LIMC: 'Milan Malpensa',
  LIML: 'Milan Linate',
  LIME: 'Bergamo',
  LIRN: 'Naples',
  LIRQ: 'Florence',
  LIPZ: 'Venice',
  LICJ: 'Palermo',
  LICC: 'Catania',
  LIRP: 'Pisa',
  LIPX: 'Verona',

  // Scandinavia / Nordics
  EKCH: 'Copenhagen',
  ESSA: 'Stockholm Arlanda',
  ESGG: 'Gothenburg',
  ENGM: 'Oslo',
  EFHK: 'Helsinki',
  BIKF: 'Reykjavík Keflavík',

  // Central / Eastern Europe
  EPWA: 'Warsaw',
  EPKK: 'Krakow',
  LKPR: 'Prague',
  LZIB: 'Bratislava',
  LHBP: 'Budapest',
  LROP: 'Bucharest',
  LBSF: 'Sofia',
  LDZA: 'Zagreb',
  LJLJ: 'Ljubljana',
  UKBB: 'Kyiv Boryspil',
  EYVI: 'Vilnius',
  EVRA: 'Riga',
  EETN: 'Tallinn',

  // Southeast Europe / Turkey / Greece
  LGAV: 'Athens',
  LGTS: 'Thessaloniki',
  LTFM: 'Istanbul',
  LTFJ: 'Istanbul Sabiha Gökçen',
  LTAI: 'Antalya',
  LTBA: 'Istanbul Atatürk (closed)',

  // Russia / CIS (as filed, apolitical geography reference only)
  UUEE: 'Moscow Sheremetyevo',
  UUDD: 'Moscow Domodedovo',
  ULLI: 'St. Petersburg',

  // Middle East
  OMDB: 'Dubai',
  OMAA: 'Abu Dhabi',
  OTHH: 'Doha',
  OERK: 'Riyadh',
  OEJN: 'Jeddah',
  OLBA: 'Beirut',
  LLBG: 'Tel Aviv',
  OJAI: 'Amman',
  OKBK: 'Kuwait',
  OBBI: 'Bahrain',

  // North America
  KJFK: 'New York JFK',
  KEWR: 'Newark',
  KLGA: 'New York LaGuardia',
  KORD: "Chicago O'Hare",
  KLAX: 'Los Angeles',
  KSFO: 'San Francisco',
  KIAD: 'Washington Dulles',
  KDCA: 'Washington National',
  KBOS: 'Boston',
  KMIA: 'Miami',
  KATL: 'Atlanta',
  KDFW: 'Dallas/Fort Worth',
  KIAH: 'Houston',
  KDEN: 'Denver',
  KSEA: 'Seattle',
  KPHX: 'Phoenix',
  KMCO: 'Orlando',
  KCLT: 'Charlotte',
  KPHL: 'Philadelphia',
  KDTW: 'Detroit',
  CYYZ: 'Toronto',
  CYUL: 'Montréal',
  CYVR: 'Vancouver',
  MMMX: 'Mexico City',

  // South America
  SBGR: 'São Paulo Guarulhos',
  SBGL: 'Rio de Janeiro Galeão',
  SAEZ: 'Buenos Aires Ezeiza',
  SCEL: 'Santiago de Chile',
  SKBO: 'Bogotá',
  SPJC: 'Lima',

  // Africa
  HECA: 'Cairo',
  FAOR: 'Johannesburg',
  FACT: 'Cape Town',
  GMMN: 'Casablanca',
  DNMM: 'Lagos',
  HAAB: 'Addis Ababa',
  DTTA: 'Tunis',
  HKJK: 'Nairobi',

  // Asia
  RJAA: 'Tokyo Narita',
  RJTT: 'Tokyo Haneda',
  RJBB: 'Osaka Kansai',
  RKSI: 'Seoul Incheon',
  ZBAA: 'Beijing Capital',
  ZBAD: 'Beijing Daxing',
  ZSPD: 'Shanghai Pudong',
  ZSSS: 'Shanghai Hongqiao',
  ZGGG: 'Guangzhou',
  ZGSZ: 'Shenzhen',
  VHHH: 'Hong Kong',
  RCTP: 'Taipei',
  WSSS: 'Singapore',
  WMKK: 'Kuala Lumpur',
  VTBS: 'Bangkok',
  WIII: 'Jakarta',
  RPLL: 'Manila',
  VABB: 'Mumbai',
  VIDP: 'Delhi',
  VOMM: 'Chennai',
  VOBL: 'Bangalore',
  OPKC: 'Karachi',
  OPLA: 'Lahore',
  UACC: 'Almaty',

  // Oceania
  YSSY: 'Sydney',
  YMML: 'Melbourne',
  YBBN: 'Brisbane',
  YPPH: 'Perth',
  NZAA: 'Auckland',
};

const codeOf = (icao) => (icao || '').trim().toUpperCase();

// The curated name in the interface language, or null.
export const knownAirportName = (icao) => {
  const name = AIRPORT_NAMES[codeOf(icao)];
  return name ? t(name /* i18n-dynamic: the German forms are dictionary entries */) : null;
};

// The connector's list gives the country as an ISO code; the browser knows the names in the interface language.
const regions = (() => {
  try {
    return new Intl.DisplayNames([locale], { type: 'region' });
  } catch {
    return null;
  }
})();
const countryName = (iso) => {
  try {
    return regions?.of(iso) || iso;
  } catch {
    return iso;
  }
};

const asked = new Map(); // ICAO -> Promise<"Faro (Portugal)" | null>

// For a code the table above lacks: the connector's answer as "Faro (Portugal)", or null when it does not
// know the code either. `lookup` is actions.lookupAirport. Asked once per code; no answer at all (connector
// unreachable) is not remembered, the next tap asks again.
export function lookupAirportName(icao, lookup) {
  const code = codeOf(icao);
  if (!asked.has(code)) {
    const answer = lookup(code).then((hit) => (hit ? (hit.country ? `${hit.city} (${countryName(hit.country)})` : hit.city) : null));
    asked.set(code, answer);
    answer.catch(() => asked.delete(code));
  }
  return asked.get(code);
}
