// Statistics of the relay (README "Statistics"): one line per finished session - start, end, airports. No address, no
// session ID, no callsign: nothing that says who it was. Every evening at 22:00 (Berlin) the owner gets the day, on the
// 1st the month before, as a mail (broker.js sends it, mailer.js). The day a session belongs to is the day it started.
const fs = require('node:fs');
const path = require('node:path');

const TZ = 'Europe/Berlin';
const KEEP_MS = 100 * 864e5; // the monthly report needs one month; the rest is deleted at start

const parts = (ms) => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit' })
      .formatToParts(ms)
      .map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, month: `${p.year}-${p.month}`, dom: +p.day, hour: +p.hour };
};
const prevMonth = (m) => {
  let [y, mo] = m.split('-').map(Number);
  mo -= 1;
  if (!mo) [y, mo] = [y - 1, 12];
  return `${y}-${String(mo).padStart(2, '0')}`;
};
const dur = (ms) => {
  const min = Math.round(ms / 60000);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`;
};
const German = (key) => key.split('-').reverse().join('.'); // 2026-12-09 -> 09.12.2026, 2026-11 -> 11.2026

function createStats({ dir, now = Date.now }) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'sessions.jsonl');
  const stateFile = path.join(dir, 'sent.json');
  let records = [];
  try {
    records = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
  } catch {
    // no file yet
  }
  records = records.filter((r) => r.end > now() - KEEP_MS);
  fs.writeFileSync(file, records.map((r) => `${JSON.stringify(r)}\n`).join(''));
  let state = {};
  try {
    state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  } catch {
    // nothing sent yet
  }
  let retryAt = 0;

  // live: the sessions that are still running ({ start, airports }) - counted up to now, so an evening report is not blind
  // to the controllers who are online at 22:00
  function summary(kind, key, live = []) {
    const all = [...records, ...live.map((s) => ({ ...s, end: now() }))].filter((r) => parts(r.start)[kind === 'day' ? 'date' : 'month'] === key);
    const lengths = all.map((r) => r.end - r.start);
    const airports = {};
    for (const r of all) for (const icao of r.airports.length ? r.airports : ['?']) airports[icao] = (airports[icao] || 0) + 1;
    return {
      count: all.length,
      running: live.filter((s) => parts(s.start)[kind === 'day' ? 'date' : 'month'] === key).length,
      longest: Math.max(0, ...lengths),
      average: lengths.length ? lengths.reduce((a, b) => a + b, 0) / lengths.length : 0,
      airports: Object.entries(airports).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
    };
  }

  function report(kind, key, live) {
    const s = summary(kind, key, live);
    const lines = [
      `Sitzungen: ${s.count}${s.running ? ` (davon ${s.running} noch aktiv, bis jetzt gezählt)` : ''}`,
      s.count ? `Längste Sitzung: ${dur(s.longest)}` : null,
      s.count ? `Durchschnitt: ${dur(s.average)}` : null,
      s.count ? `Flughäfen: ${s.airports.map(([icao, n]) => `${icao} ${n}`).join(', ')}` : 'Flughäfen: -',
    ].filter(Boolean);
    const title = kind === 'day' ? 'Tagesbericht' : 'Monatsbericht';
    return {
      subject: `[Aurora Relay] ${title} ${German(key)}: ${s.count} ${s.count === 1 ? 'Sitzung' : 'Sitzungen'}`,
      text: `${title} ${German(key)}\n\n${lines.join('\n')}\n\nEine Sitzung dauert vom Verbinden des Agents bis zu seinem letzten Trennen. Sie zählt zu dem Tag, an dem sie begann.`,
    };
  }

  return {
    add: ({ start, end, airports }) => {
      const r = { start, end, airports };
      records.push(r);
      fs.appendFileSync(file, `${JSON.stringify(r)}\n`);
    },
    summary,
    report,
    // which reports are due now: the day from 22:00 on, the month before on the 1st; after a failed send, wait 15 minutes
    due: () => {
      if (now() < retryAt) return [];
      const p = parts(now());
      const out = [];
      if (p.hour >= 22 && state.day !== p.date) out.push({ kind: 'day', key: p.date });
      if (p.dom === 1 && state.month !== prevMonth(p.month)) out.push({ kind: 'month', key: prevMonth(p.month) });
      return out;
    },
    sent: (kind, key) => {
      state[kind] = key;
      fs.writeFileSync(stateFile, JSON.stringify(state));
    },
    failed: () => {
      retryAt = now() + 15 * 60000;
    },
  };
}

module.exports = { createStats };

// `node src/relay/stats.js`
if (require.main === module) {
  const assert = require('node:assert/strict');
  const os = require('node:os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stats-'));
  const at = (iso) => Date.parse(iso);
  let clock = at('2026-12-09T20:00:00Z'); // 21:00 in Berlin
  const stats = createStats({ dir, now: () => clock });
  const min = 60000;

  stats.add({ start: at('2026-12-09T10:00:00Z'), end: at('2026-12-09T10:00:00Z') + 120 * min, airports: ['EDDF'] });
  stats.add({ start: at('2026-12-09T12:00:00Z'), end: at('2026-12-09T12:00:00Z') + 30 * min, airports: ['EDDF', 'EDDM'] });
  stats.add({ start: at('2026-12-09T22:30:00Z'), end: at('2026-12-09T22:30:00Z') + 30 * min, airports: ['EDDL'] }); // 23:30 Berlin, still the 9th
  stats.add({ start: at('2026-12-09T23:30:00Z'), end: at('2026-12-10T00:00:00Z'), airports: ['EDDL'] }); // 00:30 Berlin: the 10th
  stats.add({ start: at('2026-11-20T10:00:00Z'), end: at('2026-11-20T10:00:00Z') + 60 * min, airports: ['EDDF'] });

  const day = stats.summary('day', '2026-12-09');
  assert.equal(day.count, 3);
  assert.equal(day.longest, 120 * min);
  assert.equal(day.average, 60 * min);
  assert.deepEqual(day.airports, [['EDDF', 2], ['EDDL', 1], ['EDDM', 1]]);
  assert.equal(stats.summary('day', '2026-12-10').count, 1, 'after midnight Berlin time is the next day');
  assert.equal(stats.summary('month', '2026-11').count, 1);
  assert.equal(stats.summary('day', '2026-12-08').count, 0);

  // a session that is still running is counted up to now
  clock = at('2026-12-09T21:00:00Z');
  const live = stats.summary('day', '2026-12-09', [{ start: at('2026-12-09T20:00:00Z'), airports: [] }]);
  assert.equal(live.count, 4);
  assert.equal(live.running, 1);
  assert.deepEqual(live.airports.find(([i]) => i === '?'), ['?', 1], 'no airport known: a question mark, not a crash');

  const mail = stats.report('day', '2026-12-09');
  assert.match(mail.subject, /Tagesbericht 09\.12\.2026: 3 Sitzungen/);
  assert.ok(mail.text.includes('Längste Sitzung: 2 h 00 min') && mail.text.includes('Durchschnitt: 1 h 00 min') && mail.text.includes('EDDF 2, EDDL 1, EDDM 1'));
  assert.match(stats.report('day', '2026-01-01').text, /Sitzungen: 0\nFlughäfen: -/, 'a day without sessions is reported too');
  assert.match(stats.report('month', '2026-11').subject, /Monatsbericht 11\.2026: 1 Sitzung$/);

  // when is a report due: from 22:00 Berlin, once; the month on the 1st
  clock = at('2026-12-09T20:59:00Z'); // 21:59
  assert.deepEqual(stats.due(), []);
  clock = at('2026-12-09T21:00:00Z'); // 22:00
  assert.deepEqual(stats.due(), [{ kind: 'day', key: '2026-12-09' }]);
  stats.failed();
  assert.deepEqual(stats.due(), [], 'after a failed send it waits');
  clock += 16 * min;
  assert.equal(stats.due().length, 1);
  stats.sent('day', '2026-12-09');
  assert.deepEqual(stats.due(), [], 'sent once');
  clock = at('2026-12-31T23:30:00Z'); // 00:30 on 1 January, Berlin
  assert.deepEqual(stats.due(), [{ kind: 'month', key: '2026-12' }]);
  stats.sent('month', '2026-12');
  assert.deepEqual(stats.due(), []);

  // state and records survive a restart; old records are dropped
  fs.appendFileSync(path.join(dir, 'sessions.jsonl'), 'not json\n');
  stats.add({ start: at('2026-06-01T10:00:00Z'), end: at('2026-06-01T11:00:00Z'), airports: ['EDDF'] });
  const again = createStats({ dir, now: () => clock });
  assert.equal(again.summary('day', '2026-12-09').count, 3, 'records come back, the broken line is ignored');
  assert.equal(again.summary('month', '2026-06').count, 0, 'older than 100 days: gone');
  assert.deepEqual(again.due(), [], 'what was sent stays sent');
  fs.rmSync(dir, { recursive: true });
  console.log('relay/stats: ok');
}
