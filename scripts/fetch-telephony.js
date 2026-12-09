// Regenerates FAA_ICAO_Telephony.json: ICAO three-letter airline designator ->
// radiotelephony designator ("TUI" -> "TUI JET", "BAW" -> "SPEEDBIRD"), the
// table the strip header decodes callsigns with. A controller needs what is
// SAID on frequency, not the airline's commercial name (the gate chart's
// "TUI fly" was exactly that mistake).
//
// Primary source: FAA JO 7340.2 "Contractions", Chapter 3 Section 3 - the US
// publication of ICAO Doc 8585's decode table (US government publication,
// public domain). Run it by hand when the FAA publishes a new edition:
//
//   npm run fetch:telephony
//
// Gap fill: the FAA table lists ~540 designators WITHOUT a telephony entry
// (SXS SunExpress, MSC Air Cairo, ...). For exactly those, and only when
// Wikipedia's "List of airline codes" names the SAME airline for that code
// (the word sets of the FAA company name and Wikipedia's airline name must be
// identical - Wikipedia alone is not trusted: for codes both lists cover, its
// call sign differs from the FAA's one in ~1 of 5 cases, mostly defunct
// airlines whose code was reassigned), Wikipedia's call sign is added. Never
// overrides an FAA telephony, and every added entry is listed with both names
// under "supplement" in the output. (123atc.com/call-signs was checked too:
// it is a mirror of the FAA list and says "None assigned" for the same codes.)
//
// The release build never touches the network - stage-release-assets.js just
// copies the committed JSON, prebuildChartData.js folds it into chart-data.json.
const fs = require('node:fs');
const path = require('node:path');

const URL = 'https://www.faa.gov/air_traffic/publications/atpubs/cnt_html/chap3_section_3.html';
const WIKI_URL = 'https://en.wikipedia.org/w/api.php?action=parse&page=List_of_airline_codes&prop=text%7Crevid&format=json&formatversion=2&redirects=1';
const WIKI_PAGE = 'https://en.wikipedia.org/wiki/List_of_airline_codes';
const OUT = path.join(__dirname, '..', 'FAA_ICAO_Telephony.json');

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const text = (html) =>
  html
    .replace(/<sup[\s\S]*?<\/sup>/g, '') // footnote markers
    .replace(/<[^>]*>/g, '')
    .replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (m, dec, hex, name) =>
      dec ? String.fromCodePoint(Number(dec)) : hex ? String.fromCodePoint(parseInt(hex, 16)) : ENTITIES[name.toLowerCase()] ?? m
    )
    .replace(/\s+/g, ' ')
    .trim();

const tableRows = (html) =>
  [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((row) => [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => text(m[1])));

// Each FAA row is <tr class="row"><td>CODE</td><td>COMPANY</td><td>COUNTRY</td><td>TELEPHONY</td></tr>
// (the telephony cell is empty for some).
function parseFaaRows(html) {
  return tableRows(html)
    .filter((c) => c.length >= 4 && /^[A-Z]{3}$/.test(c[0]))
    .map((c) => ({ code: c[0], company: c[1], telephony: c[3] }));
}

function parseDesignators(html) {
  return Object.fromEntries(parseFaaRows(html).filter((r) => r.telephony).map((r) => [r.code, r.telephony]));
}

// Wikipedia row: IATA | ICAO | Airline | Telephony Designator | Country/Region | Comments.
// Only a plain single call sign counts ("n/a", "Multiple", "A / B" do not), and
// rows marked as gone are skipped.
const GONE = /defunct|no longer|ceased|merged|code in use/i;
function parseWikipedia(html) {
  return tableRows(html)
    .filter((c) => c.length >= 5 && /^[A-Z]{3}$/.test(c[1]) && c[3] && !/^(n\/a|multiple|none|-)$/i.test(c[3]) && !/[/,()]/.test(c[3]) && !GONE.test(`${c[2]} ${c[5] || ''}`))
    .map((c) => ({ code: c[1], airline: c[2], telephony: c[3].toUpperCase() }));
}

// The distinctive words of a company name - legal forms and generic aviation
// words dropped, so "GUNES EKSPRES HAVACILIK A.S. (SUNEXPRESS)" can be compared
// with "SunExpress" via its bracketed trade name.
const GENERIC = new Set(
  'AIR AIRLINE AIRLINES AIRWAYS AVIATION CARGO EXPRESS JET CHARTER AERO TRANSPORT TRANSPORTS SERVICES SERVICE INTERNATIONAL FLIGHT GROUP HOLDING COMPANY LIMITED LTD PTY LLC INC CORP CORPORATION GMBH THE OF AND DE DEL LA LE DES DO DA HAVACILIK HAVAYOLLARI HAVAYOLU HAVA TASIMACILIGI TASIMACILIK TICARET SANAYI TURIZM VE'.split(' ')
);
const words = (s) =>
  new Set(
    s.toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length >= 3 && !GENERIC.has(w))
  );
const sameWords = (a, b) => a.size > 0 && a.size === b.size && [...a].every((w) => b.has(w));
const nameVariants = (company) => [company, company.replace(/\([^)]*\)/g, ''), ...[...company.matchAll(/\(([^)]+)\)/g)].map((m) => m[1])];

// code -> { telephony, faaCompany, wikipedia } for FAA codes without telephony.
function supplementFrom(faaRows, wikiRows) {
  const supplement = {};
  for (const faa of faaRows.filter((r) => !r.telephony)) {
    const variants = nameVariants(faa.company).map(words);
    const hits = wikiRows.filter((w) => w.code === faa.code && variants.some((v) => sameWords(v, words(w.airline))));
    if (new Set(hits.map((w) => w.telephony)).size === 1) {
      supplement[faa.code] = { telephony: hits[0].telephony, faaCompany: faa.company, wikipedia: hits[0].airline };
    }
  }
  return supplement;
}

module.exports = { parseDesignators, parseFaaRows, parseWikipedia, supplementFrom };

// `node scripts/fetch-telephony.js --selftest` - offline check of the matching rules.
if (require.main === module && process.argv[2] === '--selftest') {
  const assert = require('node:assert/strict');
  const faa = [
    { code: 'SXS', company: 'GUNES EKSPRES HAVACILIK A.S. (SUNEXPRESS)', telephony: '' },
    { code: 'MSC', company: 'AIR CAIRO', telephony: '' },
    { code: 'SKS', company: 'SKY LINK AVIATION SERVICES', telephony: '' }, // "Sky Service" is another airline
    { code: 'AHN', company: 'AVIA GROUP HANDLING LLC', telephony: '' }, // code reassigned since Air Hungaria
    { code: 'TUI', company: 'TUIFLY GMBH', telephony: 'TUI JET' }, // FAA telephony is never touched
  ];
  const wiki = [
    { code: 'SXS', airline: 'SunExpress', telephony: 'SUNEXPRESS' },
    { code: 'MSC', airline: 'Air Cairo', telephony: 'AIR CAIRO' },
    { code: 'SKS', airline: 'Sky Service', telephony: 'SKY SERVICE' },
    { code: 'AHN', airline: 'Air Hungaria', telephony: 'AIR HUNGARIA' },
    { code: 'TUI', airline: 'TUIFLY GMBH', telephony: 'TUI FLY' },
  ];
  assert.deepEqual(Object.keys(supplementFrom(faa, wiki)), ['SXS', 'MSC']);
  assert.equal(supplementFrom(faa, wiki).SXS.telephony, 'SUNEXPRESS');
  assert.deepEqual(supplementFrom(faa, [...wiki, { code: 'MSC', airline: 'AIR CAIRO', telephony: 'CAIRO' }]).MSC, undefined, 'two different call signs for one code = ambiguous');
  const row = (cells) => `<tr>${cells.map((c) => `<td>${c}\n</td>`).join('')}</tr>`;
  const html =[row(['XQ', 'SXS', '<a href="x">SunExpress</a>', 'SunExpress', 'Turkey', '']), row(['', 'EVY', 'Squadron', 'Multiple', '', '']), row(['AB', 'ABC', 'Old Air', 'OLD', 'X', 'defunct'])].join('');
  assert.deepEqual(parseWikipedia(html), [{ code: 'SXS', airline: 'SunExpress', telephony: 'SUNEXPRESS' }]);
  console.log('fetch-telephony.js: matching checks ok');
  process.exit(0);
}

if (require.main === module) {
  (async () => {
    // `npm run fetch:telephony` fetches the page; `npm run fetch:telephony -- page.html` reads a copy
    // saved from a browser instead (the FAA site sometimes answers scripts with HTTP 403).
    let html;
    if (process.argv[2]) {
      html = fs.readFileSync(process.argv[2], 'utf8');
    } else {
      const res = await fetch(URL, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36' } });
      if (!res.ok) throw new Error(`FAA page answered HTTP ${res.status} - save the page from a browser and pass the file path: npm run fetch:telephony -- page.html`);
      html = await res.text();
    }
    const faaRows = parseFaaRows(html);
    const designators = parseDesignators(html);
    const count = Object.keys(designators).length;
    if (count < 4000 || designators.TUI !== 'TUI JET') throw new Error(`Unexpected content (${count} designators, TUI=${designators.TUI}) - page layout changed?`);
    const edition = (html.match(/7340\.2[A-Z]/) || ['?'])[0];

    // Wikimedia asks scripts for a descriptive User-Agent.
    const wikiRes = await fetch(WIKI_URL, { headers: { 'User-Agent': 'iPad-Aurora-Connector/1.0 (hobby ATC tool) node-fetch' } });
    if (!wikiRes.ok) throw new Error(`Wikipedia API answered HTTP ${wikiRes.status}`);
    const wiki = (await wikiRes.json()).parse;
    const wikiRows = parseWikipedia(wiki.text);
    if (wikiRows.length < 3000) throw new Error(`Unexpected Wikipedia content (${wikiRows.length} usable rows) - page layout changed?`);
    const supplement = supplementFrom(faaRows, wikiRows);
    for (const code of Object.keys(supplement)) designators[code] = supplement[code].telephony;

    const sorted = Object.fromEntries(Object.entries(designators).sort(([a], [b]) => a.localeCompare(b)));
    fs.writeFileSync(
      OUT,
      JSON.stringify({
        source: `FAA JO ${edition}, Chapter 3 Section 3 (public domain), gaps filled from Wikipedia - see supplement`,
        url: URL,
        fetched: new Date().toISOString().slice(0, 10),
        supplement: {
          source: `Wikipedia "List of airline codes" (CC BY-SA 4.0), revision ${wiki.revid}: only codes the FAA lists without telephony whose airline name Wikipedia confirms`,
          url: WIKI_PAGE,
          entries: Object.fromEntries(Object.entries(supplement).sort(([a], [b]) => a.localeCompare(b))),
        },
        designators: sorted,
      })
    );
    console.log(`${count} FAA designators (JO ${edition}) + ${Object.keys(supplement).length} from Wikipedia (rev ${wiki.revid}) -> ${OUT}`);
    console.log(Object.entries(supplement).map(([c, s]) => `  ${c} = ${s.telephony}  (FAA: ${s.faaCompany} | Wikipedia: ${s.wikipedia})`).join('\n'));
  })().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
