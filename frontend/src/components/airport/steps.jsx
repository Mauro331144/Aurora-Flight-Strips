import { useState } from 'react';
import { Section, Segmented, Toggle, ListEditor } from '../settings/controls.jsx';
import { Row, TextBox, NumBox, Note, Button, INPUT, inputClass } from './ui.jsx';
import { t } from '../../i18n/index.js';
import { mark, allRunways, runwayNumbers, addPosition, renamePosition, removePosition, makeRule, setColumns } from '../../airport/draft.js';
import { addSid, removeSid, sidList, mergeSids, parseSids, parseClimb, parseStands, mergeStands, parseAirlineGates, airlineGatesText } from '../../airport/importTables.js';

// The pages of the setup wizard (SetupWizard.jsx), one component each. They get `s` = { draft, baseline }, `set(path, value)`
// for one value and `edit(fn)` for a change of several (fn: draft -> draft). What is fetched shows AUTO, what is guessed
// CHECK, what was changed by hand EDITED (airport/draft.js mark()).

// ---- cleaners of the list editors: one typed entry -> its clean form, or null ----
const upper = (x) => String(x ?? '').toUpperCase().trim();
const matching = (re) => (x) => {
  const v = upper(x);
  return re.test(v) ? v : null;
};
const runwayItem = (x) => {
  const v = upper(x).replace(/\s+/g, '');
  return /^(0[1-9]|[12]\d|3[0-6])[LCR]?$/.test(v) ? v : null;
};
const prefixItem = matching(/^[A-Z0-9]{2,4}$/);
const crossingItem = matching(/^[A-Z0-9]{1,8}$/);
const reportingItem = matching(/^[A-Z0-9 ]{1,12}$/);
const letterItem = matching(/^[A-Z]$/);
const typeItem = matching(/^[A-Z0-9]{1,4}$/);
const approachItem = matching(/^[A-Z0-9 ]{1,12}$/);
const stationRe = /^[A-Z0-9]{2,6}(_[A-Z0-9]{1,6}){1,3}$/;
const stationItem = matching(stationRe);
const baaItem = (x) => {
  const n = Number(String(x).trim());
  return Number.isInteger(n) && n >= 1 && n <= 99 ? n : null;
};
const facingItem = (x) => {
  const v = String(x ?? '').trim();
  return v && v.length <= 12 ? v : null;
};

const ZONES = typeof Intl.supportedValuesOf === 'function' ? ['UTC', ...Intl.supportedValuesOf('timeZone')] : ['UTC'];
// the list holds the canonical names only; the sanitizer takes whatever the runtime knows (Asia/Kolkata, Europe/Kiev ...)
const knownZone = (zone) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
};

const Intro = ({ children }) => <p className="px-4 pt-3 font-mono text-xs leading-snug text-neutral-300">{children}</p>;

// ---------------------------------------------------------------- 1 Airport
export function StepAirport({ s, set }) {
  const d = s.draft;
  const m = (path, key) => mark(s, path, key);
  return (
    <>
      <Intro>{t('Everything that could be looked up in public airport data is filled in. Look it over and change what is wrong.')}</Intro>
      <Section title={t('AIRPORT')}>
        <Row label={t('ICAO code')}>
          <span className="font-mono text-sm font-bold text-radar-cyan">{d.icao}</span>
        </Row>
        <Row label={t('Name')} mark={m('name')}>
          <TextBox value={d.name} onChange={(v) => set('name', v)} width="w-72" />
        </Row>
        <Row label={t('City')} mark={m('city')}>
          <TextBox value={d.city} onChange={(v) => set('city', v)} max={60} width="w-72" />
        </Row>
        <Row label={t('Country')} hint={t('Two letters, e.g. DE.')} mark={m('country')}>
          <TextBox value={d.country} onChange={(v) => set('country', v)} max={2} upper width="w-20" />
        </Row>
        <Row label={t('Position')} hint={t('Reference point of the airport in degrees. South and west are negative.')} mark={m('reference')}>
          <span className="flex flex-wrap gap-1.5">
            <NumBox value={d.reference?.lat} onChange={(v) => set('reference.lat', v)} min={-90} max={90} signed unit="N" />
            <NumBox value={d.reference?.lon} onChange={(v) => set('reference.lon', v)} min={-180} max={180} signed unit="E" />
          </span>
        </Row>
        <Row label={t('Elevation')} mark={m('elevationFt')}>
          <NumBox value={d.elevationFt} onChange={(v) => set('elevationFt', v)} min={-1500} max={15000} int unit="ft" />
        </Row>
      </Section>
      <Section title={t('TIME AND WEATHER')}>
        <Row
          label={t('Time zone')}
          hint={t('The local time at the airport. Countries with several zones start as UTC - pick yours (e.g. America/Chicago).')}
          mark={m('timezone')}
        >
          <input
            className={inputClass('w-64', !knownZone(d.timezone))}
            list="aurora-time-zones"
            value={d.timezone}
            onChange={(e) => set('timezone', e.target.value.trim())}
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="off"
          />
          <datalist id="aurora-time-zones">
            {ZONES.map((zone) => (
              <option key={zone} value={zone} />
            ))}
          </datalist>
        </Row>
        <Row
          label={t('Magnetic declination')}
          hint={t('Degrees, east is positive. Turns the METAR wind (true) into head, tail and crosswind on the runways. Calculated from the World Magnetic Model.')}
          mark={m('magneticDeclinationDeg')}
        >
          <NumBox value={d.magneticDeclinationDeg} onChange={(v) => set('magneticDeclinationDeg', v)} min={-180} max={180} signed unit="°" />
        </Row>
        <Row label={t('Transition altitude')} hint={t('Above it altitudes are shown as flight levels.')} mark={m('transitionAltitudeFt')}>
          <NumBox value={d.transitionAltitudeFt} onChange={(v) => set('transitionAltitudeFt', v)} min={0} max={30000} int unit="ft" />
        </Row>
        <Row label={t('METAR from')} hint={t('The airport whose METAR is shown. Use a neighbouring airport if this one has none.')} mark={m('metarIcao')}>
          <TextBox value={d.metarIcao} onChange={(v) => set('metarIcao', v)} max={4} upper width="w-24" />
        </Row>
      </Section>
    </>
  );
}

// ---------------------------------------------------------------- 2 Runways
export function StepRunways({ s, set, edit }) {
  const d = s.draft;
  const configs = d.runways.configs ?? [];
  const headings = d.runways.headings ?? [];
  const numbers = runwayNumbers(d);

  const setConfig = (index, patch) =>
    edit((x) => {
      const old = x.runways.configs[index];
      const next = { ...old, ...patch };
      if (next.centerRunway && !next.runways.includes(next.centerRunway)) next.centerRunway = null;
      return {
        ...x,
        runways: {
          ...x.runways,
          configs: x.runways.configs.map((c, i) => (i === index ? next : c)),
          defaultConfig: x.runways.defaultConfig === old.id ? next.id : x.runways.defaultConfig,
        },
      };
    });
  const addConfig = () => set('runways.configs', [...configs, { id: '', runways: [], centerRunway: null, crossingPoints: [], stars: [] }]);
  const removeConfig = (index) =>
    edit((x) => {
      const rest = x.runways.configs.filter((c, i) => i !== index);
      const was = x.runways.configs[index].id;
      return { ...x, runways: { ...x.runways, configs: rest, defaultConfig: x.runways.defaultConfig === was ? (rest[0]?.id ?? '') : x.runways.defaultConfig } };
    });
  const setHeading = (number, deg) =>
    set(
      'runways.headings',
      [...headings.filter((h) => h.runway !== number), ...(deg == null ? [] : [{ runway: number, deg }])].sort((a, b) => a.runway.localeCompare(b.runway))
    );
  const withoutHeading = configs.filter((c) => /^\d\d$/.test(c.id) && !headings.some((h) => h.runway === c.id));

  return (
    <>
      <Intro>
        {t('A configuration is one operating direction: the runways in use together, e.g. "26" for landings and departures on 26L and 26R. The one marked DEFAULT is active when the connector starts.')}
      </Intro>
      <Section title={t('CONFIGURATIONS')}>
        <BlockMark s={s} path="runways.configs" />
        {configs.map((c, i) => (
          <div key={i} className="flex flex-col gap-2 border border-radar-line p-2">
            <div className="flex flex-wrap items-center gap-2">
              <TextBox value={c.id} onChange={(v) => setConfig(i, { id: v.replace(/[^A-Za-z0-9]/g, '').toUpperCase() })} max={6} upper width="w-24" placeholder="26" />
              <Button kind={d.runways.defaultConfig === c.id ? 'go' : 'quiet'} onClick={() => set('runways.defaultConfig', c.id)}>
                {d.runways.defaultConfig === c.id ? t('DEFAULT ✓') : t('MAKE DEFAULT')}
              </Button>
              <Button kind="quiet" disabled={configs.length < 2} onClick={() => removeConfig(i)}>
                {t('REMOVE')}
              </Button>
            </div>
            <ListEditor items={c.runways} onChange={(list) => setConfig(i, { runways: list })} clean={runwayItem} placeholder="26L" emptyText={t('No runway yet.')} />
            {c.runways.length > 1 && (
              <Row label={t('Centre runway')} hint={t('Offered first for departures and crossings, if there is one (25C).')}>
                <Segmented
                  value={c.centerRunway ?? ''}
                  options={[{ value: '', label: t('NONE') }, ...c.runways.map((r) => ({ value: r, label: r }))]}
                  onChange={(v) => setConfig(i, { centerRunway: v || null })}
                  label={t('Centre runway')}
                />
              </Row>
            )}
          </div>
        ))}
        {configs.length < 6 && (
          <div>
            <Button kind="primary" onClick={addConfig}>
              {t('＋ ADD CONFIGURATION')}
            </Button>
          </div>
        )}
      </Section>
      <Section
        title={t('RUNWAY HEADINGS')}
        hint={t('Magnetic heading in degrees, as the charts print it (runway 25 is about 246°). The wind components need it; without a heading a runway shows none.')}
      >
        <BlockMark s={s} path="runways.headings" />
        {numbers.map((number) => (
          <Row key={number} label={t('Runway {number}', { number })}>
            <NumBox value={headings.find((h) => h.runway === number)?.deg ?? null} onChange={(v) => setHeading(number, v)} min={0} max={360} nullable unit="°" />
          </Row>
        ))}
        {withoutHeading.length > 0 && <Note tone="warn">{t('No heading for configuration {ids}: its wind components stay empty.', { ids: withoutHeading.map((c) => c.id).join(', ') })}</Note>}
      </Section>
    </>
  );
}

// the AUTO / CHECK / EDITED sign of a whole block, under its title
function BlockMark({ s, path }) {
  const kind = mark(s, path);
  if (!kind) return null;
  const text = { check: t('Fetched or guessed - please check.'), auto: t('Fetched from public data.'), edited: t('Changed by you.') }[kind];
  return <Note tone={kind === 'check' ? 'warn' : 'plain'}>{text}</Note>;
}

// ---------------------------------------------------------------- 3 Stations
export function StepStations({ s, set }) {
  const d = s.draft;
  return (
    <>
      <Intro>
        {t('Controllers of the stations next door - the centre above you, the neighbouring approach - have callsigns that start with their code (EDMM_N_CTR). Stations with a code from this list are offered for transfers and added automatically when they log in.')}
      </Intro>
      <Section title={t('STATION CODES')}>
        <BlockMark s={s} path="stationPrefixes" />
        <Row label={t('This airport')} hint={t('Always included.')}>
          <span className="font-mono text-sm font-bold text-radar-cyan">{d.icao}</span>
        </Row>
        <ListEditor
          items={d.stationPrefixes.filter((p) => p !== d.icao)}
          onChange={(list) => set('stationPrefixes', [d.icao, ...list])}
          clean={prefixItem}
          placeholder="EDMM"
          emptyText={t('No other codes yet.')}
        />
      </Section>
    </>
  );
}

// ---------------------------------------------------------------- 4 Seats
const COLUMNS = ['inbound', 'outbound'];

// one seat: its name is typed in place and applied when the field is left
function SeatRow({ name, canRemove, onRename, onRemove }) {
  const [text, setText] = useState(name);
  const apply = () => {
    if (text.trim() !== name) onRename(text);
  };
  return (
    <div className="flex gap-1.5">
      <input
        className={`${INPUT} min-w-0 flex-1`}
        value={text}
        maxLength={24}
        onChange={(e) => setText(e.target.value)}
        onBlur={apply}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        spellCheck={false}
        autoCorrect="off"
        autoCapitalize="off"
      />
      <Button kind="quiet" disabled={!canRemove} onClick={onRemove} aria-label={t('Remove seat {name}', { name })}>
        ✕
      </Button>
    </div>
  );
}

function AddSeat({ onAdd }) {
  const [text, setText] = useState('');
  const add = () => {
    if (text.trim()) {
      onAdd(text);
      setText('');
    }
  };
  return (
    <div className="flex gap-1.5">
      <input
        className={`${INPUT} min-w-0 flex-1`}
        value={text}
        maxLength={24}
        placeholder={t('New seat')}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && add()}
        spellCheck={false}
        autoCorrect="off"
        autoCapitalize="off"
      />
      <Button kind="primary" onClick={add}>
        {t('＋ ADD')}
      </Button>
    </div>
  );
}

export function StepSeats({ s, set }) {
  const seats = s.draft.seats;
  const [error, setError] = useState('');
  const all = seats.groups.flatMap((g) => g.positions);
  const apply = (result) => {
    setError(result.error ?? '');
    if (result.seats) set('seats', result.seats);
  };
  const [rule, setRule] = useState({ kind: 'has', words: '', position: all[0] });
  const rulePosition = all.includes(rule.position) ? rule.position : all[0]; // the seat may have been renamed or removed meanwhile
  const moveRule = (index, by) => {
    const rules = [...seats.callsignRules];
    [rules[index], rules[index + by]] = [rules[index + by], rules[index]];
    set('seats', { ...seats, callsignRules: rules });
  };
  const approach = seats.groups.find((g) => g.key === 'approach');

  return (
    <>
      <Intro>
        {t('The four groups are fixed. Which seats a group has is up to the airport: the first seat of a group stands for the whole group, the others are slices (north, west, arrival ...). Rename a seat by editing its name.')}
      </Intro>
      <Section title={t('SEATS')}>
        <BlockMark s={s} path="seats" />
        {error && <Note tone="bad">{error}</Note>}
        {seats.groups.map((g) => (
          <div key={g.key} className="flex flex-col gap-1.5 border border-radar-line p-2">
            <div className="font-mono text-[11px] font-bold tracking-widest text-neutral-400">{g.key.toUpperCase()}</div>
            {g.positions.map((p) => (
              <SeatRow key={p} name={p} canRemove={g.positions.length > 1} onRename={(to) => apply(renamePosition(seats, p, to))} onRemove={() => apply(removePosition(seats, p))} />
            ))}
            {g.positions.length < 8 && <AddSeat onAdd={(name) => apply(addPosition(seats, g.key, name))} />}
          </div>
        ))}
      </Section>
      <Section
        title={t('CALLSIGN RULES')}
        hint={t('Which seat is preselected from the callsign you log in with. The first rule that fits wins. A callsign with _N_ or _S_ goes to the north or south variant when the rule has one.')}
      >
        {seats.callsignRules.map((r, i) => (
          <div key={`${r.end ?? r.has.join()}-${i}`} className="flex flex-wrap items-center gap-1.5 border border-radar-line px-2 py-1 font-mono text-xs text-neutral-200">
            <span className="min-w-0 flex-1">
              {r.end ? t('ends with') : t('contains')} <b className="text-radar-cyan">{r.end ?? r.has.join(' ')}</b> → <b>{r.position}</b>
              {r.north && <span className="text-neutral-500"> · _N_ → {r.north}</span>}
              {r.south && <span className="text-neutral-500"> · _S_ → {r.south}</span>}
            </span>
            <Button kind="quiet" disabled={i === 0} onClick={() => moveRule(i, -1)} aria-label={t('Move rule up')}>
              ▲
            </Button>
            <Button kind="quiet" disabled={i === seats.callsignRules.length - 1} onClick={() => moveRule(i, 1)} aria-label={t('Move rule down')}>
              ▼
            </Button>
            <Button kind="quiet" onClick={() => set('seats', { ...seats, callsignRules: seats.callsignRules.filter((x, j) => j !== i) })} aria-label={t('Remove rule')}>
              ✕
            </Button>
          </div>
        ))}
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Segmented
              value={rule.kind}
              options={[{ value: 'has', label: t('CONTAINS') }, { value: 'end', label: t('ENDS WITH') }]}
              onChange={(kind) => setRule({ ...rule, kind })}
              label={t('Kind of rule')}
            />
            <TextBox value={rule.words} onChange={(words) => setRule({ ...rule, words })} max={60} upper width="w-40" placeholder="_GND _APR" />
          </div>
          <Segmented value={rulePosition} options={all.map((p) => ({ value: p, label: p }))} onChange={(position) => setRule({ ...rule, position })} label={t('Seat')} />
          <div>
            <Button
              kind="primary"
              onClick={() => {
                const made = makeRule({ ...rule, position: rulePosition });
                if (made.rule) set('seats', { ...seats, callsignRules: [...seats.callsignRules, made.rule] });
                setError(made.error ?? '');
                if (made.rule) setRule({ ...rule, words: '' });
              }}
            >
              {t('＋ ADD RULE')}
            </Button>
          </div>
        </div>
      </Section>
      <Section title={t('APPROACH SEATS')} hint={t('Which traffic an approach seat sees: arrivals (inbound), departures (outbound) or both.')}>
        {approach.positions.map((p) => {
          const on = seats.approachColumns[p] ?? [];
          return (
            <Row key={p} label={p}>
              <div className="flex border border-radar-line">
                {COLUMNS.map((column) => (
                  <button
                    key={column}
                    aria-pressed={on.includes(column)}
                    onClick={() => set('seats', setColumns(seats, p, COLUMNS.filter((c) => (c === column ? !on.includes(c) : on.includes(c)))))}
                    className={`h-9 px-3 font-mono text-xs font-bold tracking-wide ${on.includes(column) ? 'bg-radar-cyan-solid text-black' : 'bg-radar-inset text-radar-cyan active:bg-radar-cyan/10'}`}
                  >
                    {column === 'inbound' ? t('INBOUND') : t('OUTBOUND')}
                  </button>
                ))}
              </div>
            </Row>
          );
        })}
      </Section>
    </>
  );
}

// ---------------------------------------------------------------- 5 Runway details
function StarRow({ star, onChange, onRemove }) {
  return (
    <div className="flex gap-1.5">
      <TextBox value={star.code} onChange={(code) => onChange({ ...star, code })} max={3} upper width="w-16" placeholder="A" />
      <TextBox value={star.routing} onChange={(routing) => onChange({ ...star, routing })} max={20} width="min-w-0 flex-1" placeholder={t('Routing, e.g. North')} />
      <Button kind="quiet" onClick={onRemove} aria-label={t('Remove STAR')}>
        ✕
      </Button>
    </div>
  );
}

export function StepDetails({ s, set, edit }) {
  const d = s.draft;
  const R = d.runways;
  const runways = allRunways(d);
  const numbers = runwayNumbers(d);
  const watch = R.tailwindWatch;
  const restricted = R.restricted;
  const setConfig = (index, patch) => set('runways.configs', R.configs.map((c, i) => (i === index ? { ...c, ...patch } : c)));

  return (
    <>
      <Intro>{t('Everything on this page is optional - leave out what your airport does not have.')}</Intro>
      <Section title={t('INDEPENDENT RUNWAYS')} hint={t('Runways whose departures run independently of the active configuration (Frankfurt: 18). They are always offered next to the configuration\'s runways.')}>
        <ListEditor items={R.independent ?? []} onChange={(list) => set('runways.independent', list)} clean={runwayItem} placeholder="18" emptyText={t('None.')} />
      </Section>
      <Section title={t('TAILWIND WATCH')} hint={t('Warns when the tailwind on one runway gets strong (header, and its SIDs stop leading the list at the limit).')}>
        <Row label={t('Watch a runway')}>
          <Toggle
            value={Boolean(watch)}
            onChange={(on) => set('runways.tailwindWatch', on ? { runway: numbers[0] ?? '', cautionKt: 10, limitKt: 15 } : null)}
            label={t('Watch a runway')}
          />
        </Row>
        {watch && (
          <>
            <Row label={t('Runway')}>
              <Segmented value={watch.runway} options={numbers.map((n) => ({ value: n, label: n }))} onChange={(runway) => set('runways.tailwindWatch', { ...watch, runway })} label={t('Runway')} />
            </Row>
            <Row label={t('Caution from')} hint={t('Yellow.')}>
              <NumBox value={watch.cautionKt} onChange={(v) => set('runways.tailwindWatch', { ...watch, cautionKt: v })} min={0} max={60} int unit="kt" />
            </Row>
            <Row label={t('Limit from')} hint={t('Red.')}>
              <NumBox value={watch.limitKt} onChange={(v) => set('runways.tailwindWatch', { ...watch, limitKt: v })} min={0} max={60} int unit="kt" />
            </Row>
          </>
        )}
      </Section>
      <Section title={t('RESTRICTED RUNWAY')} hint={t('A runway closed to VFR traffic and to certain aircraft types (Frankfurt: the north-west runway for the largest types).')}>
        <Row label={t('Restrict a runway')}>
          <Toggle
            value={Boolean(restricted)}
            onChange={(on) => set('runways.restricted', on ? { runways: [], typePrefixes: [], vfr: true } : null)}
            label={t('Restrict a runway')}
          />
        </Row>
        {restricted && (
          <>
            <Row label={t('Runways')}>
              <span />
            </Row>
            <ListEditor items={restricted.runways} onChange={(list) => set('runways.restricted', { ...restricted, runways: list })} clean={runwayItem} placeholder="07L" emptyText={t('None.')} />
            <Row label={t('Closed to VFR')}>
              <Toggle value={restricted.vfr} onChange={(vfr) => set('runways.restricted', { ...restricted, vfr })} label={t('Closed to VFR')} />
            </Row>
            <Row label={t('Closed to aircraft types')} hint={t('The start of the type code counts: B74 covers B744 and B748.')}>
              <span />
            </Row>
            <ListEditor items={restricted.typePrefixes} onChange={(list) => set('runways.restricted', { ...restricted, typePrefixes: list })} clean={typeItem} placeholder="A388" emptyText={t('None.')} />
          </>
        )}
      </Section>
      {R.configs.map((c, i) => (
        <Section
          key={`${c.id}-${i}`}
          title={t('CONFIGURATION {id}', { id: c.id || '?' })}
          hint={i === 0 ? t('Crossing points: where aircraft cross a runway of this configuration. STAR letters: the arrival designators and where each one leads.') : undefined}
        >
          <Row label={t('Crossing points')}>
            <span />
          </Row>
          <ListEditor items={c.crossingPoints ?? []} onChange={(list) => setConfig(i, { crossingPoints: list })} clean={crossingItem} placeholder="M8" emptyText={t('None.')} />
          <Row label={t('STAR letters')}>
            <span />
          </Row>
          {(c.stars ?? []).map((star, j) => (
            <StarRow
              key={j}
              star={star}
              onChange={(next) => setConfig(i, { stars: c.stars.map((x, k) => (k === j ? next : x)) })}
              onRemove={() => setConfig(i, { stars: c.stars.filter((x, k) => k !== j) })}
            />
          ))}
          {(c.stars ?? []).length < 8 && (
            <div>
              <Button kind="primary" onClick={() => setConfig(i, { stars: [...(c.stars ?? []), { code: '', routing: '' }] })}>
                {t('＋ ADD STAR')}
              </Button>
            </div>
          )}
        </Section>
      ))}
    </>
  );
}

// ---------------------------------------------------------------- 6 Go-around
// one value per runway: a label or a station (empty = none)
function PerRunway({ title, hint, runways, values, onChange, valid, placeholder }) {
  return (
    <Section title={title} hint={hint}>
      {runways.map((r) => (
        <Row key={r} label={r}>
          <TextBox
            value={values[r] ?? ''}
            onChange={(v) => {
              const { [r]: removed, ...rest } = values;
              onChange(v.trim() ? { ...rest, [r]: v.toUpperCase() } : rest);
            }}
            max={24}
            upper
            width="w-56"
            bad={Boolean(values[r]) && !valid(values[r])}
            placeholder={placeholder}
          />
        </Row>
      ))}
    </Section>
  );
}

export function StepGoAround({ s, set }) {
  const d = s.draft;
  const G = d.goAround ?? {};
  const runways = allRunways(d);
  return (
    <>
      <Intro>{t('What the go-around button does: which altitude and waypoint the strip gets, and which station is told first. Leave out what your airport does not specify.')}</Intro>
      <Section title={t('GO-AROUND')}>
        <Row label={t('Altitude')} hint={t('In hundreds of feet (50 = 5000 ft). Empty: the button sets no altitude.')}>
          <NumBox value={G.altitude ?? null} onChange={(v) => set('goAround.altitude', v)} min={0} max={20000} int nullable unit={t('× 100 ft')} />
        </Row>
      </Section>
      <PerRunway
        title={t('MISSED-APPROACH WAYPOINT')}
        hint={t('Written into the strip for a go-around on this landing runway: a fix name or a note like RWY TRACK.')}
        runways={runways}
        values={G.waypoints ?? {}}
        onChange={(v) => set('goAround.waypoints', v)}
        valid={(v) => /^[A-Z0-9 ]{1,16}$/.test(v)}
        placeholder="RWY TRACK"
      />
      <PerRunway
        title={t('FIRST STATION TO TELL')}
        hint={t('The approach sector a go-around on this runway is coordinated with first, e.g. EDDM_N_APP.')}
        runways={runways}
        values={G.sectors ?? {}}
        onChange={(v) => set('goAround.sectors', v)}
        valid={(v) => stationRe.test(v)}
        placeholder="EDDM_N_APP"
      />
      <Section title={t('IF NOBODY IS THERE')} hint={t('Tried in this order when the first station is not online.')}>
        <Row label={t('Second station')}>
          <TextBox value={G.secondary ?? ''} onChange={(v) => set('goAround.secondary', v)} max={24} upper width="w-56" bad={Boolean(G.secondary) && !stationRe.test(G.secondary)} placeholder="EDDM_APP" />
        </Row>
        <Row label={t('Arrival station')} hint={t('Own station for arrivals next to the general approach. Asked before it.')}>
          <TextBox value={G.arrival ?? ''} onChange={(v) => set('goAround.arrival', v)} max={24} upper width="w-56" bad={Boolean(G.arrival) && !stationRe.test(G.arrival)} placeholder="EDDM_A_APP" />
        </Row>
        <Row label={t('Then these stations')} hint={t('For example the centre above.')}>
          <span />
        </Row>
        <ListEditor items={G.fallback ?? []} onChange={(list) => set('goAround.fallback', list)} clean={stationItem} placeholder="EDMM_CTR" emptyText={t('None.')} />
      </Section>
    </>
  );
}

// ---------------------------------------------------------------- 7 VFR
export function StepVfr({ s, set }) {
  const V = s.draft.vfr ?? {};
  return (
    <>
      <Intro>{t('For VFR traffic the SID/STAR field offers the reporting points of the airport instead.')}</Intro>
      <Section title={t('VFR')}>
        <Row label={t('Reporting points')} hint={t('As they should fit on a strip: N, L, R1, S.')}>
          <span />
        </Row>
        <ListEditor items={V.reportingPoints ?? []} onChange={(list) => set('vfr.reportingPoints', list)} clean={reportingItem} placeholder="N" emptyText={t('None.')} />
        <Row label={t('Cleared altitude')} hint={t('In hundreds of feet (15 = 1500 ft), the ceiling of the control zone. Empty: none.')}>
          <NumBox value={V.clearedAltitude ?? null} onChange={(v) => set('vfr.clearedAltitude', v)} min={0} max={999} int nullable unit={t('× 100 ft')} />
        </Row>
      </Section>
    </>
  );
}

// ---------------------------------------------------------------- 8 Taxi and pushback
export function StepTaxi({ s, set }) {
  const d = s.draft;
  return (
    <>
      <Intro>{t('Small things the strips offer: taxiways for the intersection field, pushback areas, approach types.')}</Intro>
      <Section title={t('TAXIWAYS')} hint={t('The letters of the taxiways, offered in the intersection field. Empty: every letter.')}>
        <ListEditor items={d.taxi?.letters ?? []} onChange={(list) => set('taxi.letters', list)} clean={letterItem} placeholder="M" emptyText={t('Every letter.')} />
      </Section>
      <Section title={t('PUSHBACK')} hint={t('Break-away areas (BAA) as numbers; an airport without them leaves the list empty. Facings are the directions a pushback can end in.')}>
        <ListEditor items={d.pushback?.baa ?? []} onChange={(list) => set('pushback.baa', list)} clean={baaItem} placeholder="1" emptyText={t('No break-away areas.')} />
        <ListEditor items={d.pushback?.facings ?? []} onChange={(list) => set('pushback.facings', list)} clean={facingItem} placeholder="North" emptyText={t('None.')} />
      </Section>
      <Section title={t('APPROACH TYPES')} hint={t('What an approach clearance can name: ILS, RNP, RNAV, VOR ... (add a letter for variants: ILS Z).')}>
        <ListEditor items={d.approachTypes ?? []} onChange={(list) => set('approachTypes', list)} clean={approachItem} placeholder="ILS" emptyText={t('None.')} />
      </Section>
    </>
  );
}

// ---------------------------------------------------------------- 9 SIDs and STARs, 10 stands
const fixItem = matching(/^[A-Z0-9]{2,7}$/);

// a file the controller picks, handed over as text (a CSV or JSON of SIDs or stands)
const LoadButton = ({ onText, accept }) => (
  <label className="flex h-9 cursor-pointer items-center border border-radar-amber px-3 font-mono text-xs font-bold tracking-wide text-radar-amber active:bg-radar-amber/10">
    {t('LOAD FILE')}
    <input
      type="file"
      accept={accept}
      className="hidden"
      onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (file) file.text().then(onText);
      }}
    />
  </label>
);

// what an import or an entry did, and the lines that were left out and why (the first few)
function Outcome({ note }) {
  if (!note.text) return null;
  return (
    <div className="flex flex-col gap-1">
      <Note tone={note.bad ? 'bad' : 'plain'}>{note.text}</Note>
      {note.problems?.slice(0, 5).map((line) => (
        <Note key={line} tone="warn">
          {line}
        </Note>
      ))}
      {note.problems?.length > 5 && <Note tone="warn">{t('... and {n} more.', { n: note.problems.length - 5 })}</Note>}
    </div>
  );
}
const NO_NOTE = { text: '', bad: false, problems: [] };

export function StepSidStar({ s, set }) {
  const d = s.draft;
  const known = allRunways(d);
  const table = d.procedures?.sidTable ?? {};
  const list = sidList(table);
  const [form, setForm] = useState({ name: '', runways: [], climb: '' });
  const [note, setNote] = useState(NO_NOTE);

  const toggle = (runway) => setForm((f) => ({ ...f, runways: f.runways.includes(runway) ? f.runways.filter((r) => r !== runway) : [...f.runways, runway] }));
  function add() {
    const climb = parseClimb(form.climb);
    const result = climb.error ? { error: climb.error } : addSid(table, { name: form.name, runways: form.runways, climb: climb.climb }, known);
    if (result.error) return setNote({ text: result.error, bad: true, problems: [] });
    set('procedures.sidTable', result.table);
    setForm((f) => ({ ...f, name: '', climb: '' })); // the runways stay: SIDs of one runway come in a row
    return setNote({ text: t('{name} saved.', { name: form.name.trim().toUpperCase() }), bad: false, problems: [] });
  }
  function load(text) {
    const parsed = parseSids(text);
    const merged = mergeSids(table, parsed.rows, known);
    set('procedures.sidTable', merged.table);
    setNote({ text: t('Added {added}, updated {changed}.', { added: merged.added, changed: merged.changed }), bad: false, problems: [...parsed.problems, ...merged.problems] });
  }

  return (
    <>
      <Intro>{t('With the SIDs of the airport a departure strip suggests the SID that starts at the first waypoint of the flight plan. Enter them here or load a file.')}</Intro>
      {known.length === 0 && (
        <div className="px-4 pt-2">
          <Note tone="warn">{t('A SID starts from a runway - set up the runways first (page Runways).')}</Note>
        </div>
      )}
      <Section title={t('SIDS')} hint={t('One entry per SID: its name, the runways it can be flown from and, if you like, its initial climb.')}>
        <Row label={t('SID name')} hint={t('Waypoint, number and letter, like ANEKI2L.')}>
          <TextBox value={form.name} onChange={(v) => setForm((f) => ({ ...f, name: v }))} upper max={9} width="w-40" placeholder="ANEKI2L" />
        </Row>
        <Row label={t('Runways')}>
          <span className="flex flex-wrap justify-end gap-1.5">
            {known.map((runway) => (
              <button
                key={runway}
                aria-pressed={form.runways.includes(runway)}
                onClick={() => toggle(runway)}
                className={`h-9 min-w-[3rem] border px-2 font-mono text-xs font-bold ${
                  form.runways.includes(runway) ? 'border-radar-cyan bg-radar-cyan-solid text-black' : 'border-radar-line bg-radar-inset text-radar-cyan active:bg-radar-cyan/10'
                }`}
              >
                {runway}
              </button>
            ))}
          </span>
        </Row>
        <Row label={t('Initial climb')} hint={t('Optional: a height like 4000 or FL070.')}>
          <TextBox value={form.climb} onChange={(v) => setForm((f) => ({ ...f, climb: v }))} upper max={8} width="w-28" placeholder="4000" />
        </Row>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={add}>{t('SAVE SID')}</Button>
          <LoadButton accept=".csv,.txt,.json,text/csv,text/plain,application/json" onText={load} />
        </div>
        <Note>{t('A file has one SID per line: name;runways;climb - like ANEKI2L;26L 26R;4000 - or is the JSON of this table.')}</Note>
        <Outcome note={note} />
        <Note>{t('SIDs: {sids} · waypoints: {waypoints}', { sids: list.length, waypoints: Object.keys(table).length })}</Note>
        {list.length > 0 && (
          <div className="max-h-64 overflow-y-auto border border-radar-line">
            {list.map((sid) => (
              <div key={sid.name} className="flex items-stretch border-b border-radar-line font-mono text-xs text-neutral-200 last:border-b-0">
                <button
                  className="min-w-0 flex-1 px-2 py-1.5 text-left active:bg-radar-cyan/10"
                  title={t('Tap to change it')}
                  onClick={() => setForm({ name: sid.name, runways: sid.runways, climb: sid.climb ? String(sid.climb * 100) : '' })}
                >
                  <b>{sid.name}</b> · {sid.runways.join(' ')}
                  {sid.climb ? ` · ${sid.climb * 100} ft` : ''}
                </button>
                <button
                  className="w-9 flex-shrink-0 border-l border-radar-line text-neutral-500 active:bg-red-950 active:text-red-300"
                  onClick={() => set('procedures.sidTable', removeSid(table, sid.name))}
                  aria-label={t('Remove {item}', { item: sid.name })}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}
      </Section>
      <Section
        title={t('STAR ENTRY FIXES')}
        hint={t('The fixes where arrivals come in. When the last waypoint of an inbound is one of them, the STAR field offers the STARs of the active runway configuration (set per configuration on page Runways).')}
      >
        <ListEditor items={d.procedures?.starTransitions ?? []} onChange={(list) => set('procedures.starTransitions', list)} clean={fixItem} placeholder="DEBHI" emptyText={t('None.')} />
      </Section>
    </>
  );
}

const SHOWN_STANDS = 12;

export function StepStands({ s, set, actions }) {
  const d = s.draft;
  const stands = d.stands ?? [];
  const reference = d.reference ?? { lat: 0, lon: 0 };
  const placed = Number.isFinite(reference.lat) && Number.isFinite(reference.lon) && !(reference.lat === 0 && reference.lon === 0);
  const [form, setForm] = useState({ id: '', lat: null, lon: null });
  const [note, setNote] = useState(NO_NOTE);
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  function add() {
    const parsed = parseStands(`${form.id};${form.lat};${form.lon}`, reference);
    if (!parsed.stands.length) return setNote({ text: parsed.problems[0] ?? t('Enter a name and a position.'), bad: true, problems: [] });
    set('stands', mergeStands(stands, parsed.stands, { overwrite: true }).stands);
    setForm({ id: '', lat: null, lon: null });
    return setNote({ text: t('{name} saved.', { name: parsed.stands[0].id }), bad: false, problems: [] });
  }
  function load(text) {
    const parsed = parseStands(text, reference);
    const merged = mergeStands(stands, parsed.stands, { overwrite: true });
    set('stands', merged.stands);
    setNote({ text: t('Added {added}, moved {changed}.', { added: merged.added, changed: merged.changed }), bad: false, problems: parsed.problems });
  }
  async function fromOsm() {
    setBusy(true);
    setNote(NO_NOTE);
    try {
      const answer = await actions.fetchStands(reference.lat, reference.lon);
      if (!answer.ok) return setNote({ text: answer.error, bad: true, problems: [] });
      const merged = mergeStands(stands, answer.stands);
      set('stands', merged.stands);
      return setNote({ text: t('OpenStreetMap has {found} stands around the airport, {added} of them new.', { found: answer.stands.length, added: merged.added }), bad: false, problems: [] });
    } catch (err) {
      return setNote({ text: err.message, bad: true, problems: [] });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Intro>{t('With the stands of the airport a strip shows the gate its aircraft is standing at, and a gate can be drawn for an inbound. Without them gates are typed in by hand.')}</Intro>
      <Section
        title={t('FROM OPENSTREETMAP')}
        hint={t('Looks up the numbered parking positions around the airport. Only the position of the airport is sent, to public OpenStreetMap servers (they see the IP address of this computer, like any website you open). Stand data: © OpenStreetMap contributors (ODbL).')}
      >
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={busy || !placed} onClick={fromOsm}>
            {busy ? t('LOOKING ...') : t('FETCH STANDS')}
          </Button>
          <LoadButton accept=".csv,.txt,.json,text/csv,text/plain,application/json" onText={load} />
        </div>
        {!placed && <Note tone="warn">{t('Set the position of the airport first (page Airport).')}</Note>}
        <Note>{t('A file has one stand per line: name;latitude;longitude - like A12;48.3512;11.7861 - or is a JSON list of them.')}</Note>
        <Outcome note={note} />
      </Section>
      <Section title={t('STANDS')}>
        <Row label={t('Stand')} hint={t('A name of up to 8 characters and its position.')}>
          <span className="flex flex-wrap justify-end gap-1.5">
            <TextBox value={form.id} onChange={(v) => setForm((f) => ({ ...f, id: v }))} upper max={8} width="w-20" placeholder="A12" />
            <NumBox value={form.lat} onChange={(v) => setForm((f) => ({ ...f, lat: v }))} min={-90} max={90} signed nullable unit="N" width="w-28" />
            <NumBox value={form.lon} onChange={(v) => setForm((f) => ({ ...f, lon: v }))} min={-180} max={180} signed nullable unit="E" width="w-28" />
          </span>
        </Row>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={add}>{t('SAVE STAND')}</Button>
          {stands.length > 0 &&
            (confirmClear ? (
              <>
                <Button
                  kind="danger"
                  onClick={() => {
                    set('stands', []);
                    setConfirmClear(false);
                  }}
                >
                  {t('REMOVE ALL {n}', { n: stands.length })}
                </Button>
                <Button kind="quiet" onClick={() => setConfirmClear(false)}>
                  {t('CANCEL')}
                </Button>
              </>
            ) : (
              <Button kind="quiet" onClick={() => setConfirmClear(true)}>
                {t('REMOVE ALL')}
              </Button>
            ))}
        </div>
        <Note>{t('Stands: {n}', { n: stands.length })}</Note>
        {stands.length > 0 && (
          <div className="max-h-64 overflow-y-auto border border-radar-line">
            {(all ? stands : stands.slice(0, SHOWN_STANDS)).map((stand) => (
              <div key={stand.id} className="flex items-stretch border-b border-radar-line font-mono text-xs text-neutral-200 last:border-b-0">
                <span className="min-w-0 flex-1 px-2 py-1.5">
                  <b>{stand.id}</b> · {stand.lat.toFixed(5)} {stand.lon.toFixed(5)}
                </span>
                <button
                  className="w-9 flex-shrink-0 border-l border-radar-line text-neutral-500 active:bg-red-950 active:text-red-300"
                  onClick={() => set('stands', stands.filter((x) => x.id !== stand.id))}
                  aria-label={t('Remove {item}', { item: stand.id })}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}
        {stands.length > SHOWN_STANDS && (
          <div>
            <Button kind="quiet" onClick={() => setAll((x) => !x)}>
              {all ? t('SHOW FEWER') : t('SHOW ALL {n}', { n: stands.length })}
            </Button>
          </div>
        )}
      </Section>
    </>
  );
}

// ---------------------------------------------------------------- 11 gates by airline

export function StepGates({ s, set }) {
  const airlines = s.draft.gates?.airlines ?? {};
  const [text, setText] = useState(() => airlineGatesText(airlines));
  const [note, setNote] = useState(NO_NOTE);

  function apply(source) {
    const parsed = parseAirlineGates(source);
    const { airlines: _old, ...rest } = s.draft.gates ?? {};
    const next = Object.keys(parsed.airlines).length ? { ...rest, airlines: parsed.airlines } : rest;
    set('gates', Object.keys(next).length ? next : undefined);
    setText(airlineGatesText(parsed.airlines));
    setNote({ text: t('Airlines: {n}', { n: Object.keys(parsed.airlines).length }), bad: false, problems: parsed.problems });
  }

  return (
    <>
      <Intro>
        {t('Which gates an airline uses. Drawing a gate for an inbound then takes one of these - snapped to a stand of the Stands page when there are some. Without this page an airport draws from all its stands, one nobody uses. Optional: the more you write, the better the draw.')}
      </Intro>
      <Section
        title={t('GATES BY AIRLINE')}
        hint={t('One airline per line: its three-letter code, the name (optional), a colon and its gates - like DLH Lufthansa: A15-25, B20. A gate is a stand (J6), a block (A15-25) or a whole pier (H). Add /S for a gate used for flights from Schengen airports and /N for non-Schengen ones (only when the airline has both), /R for a remote stand that is used only when there is nothing else.')}
      >
        <textarea
          className={inputClass('h-72 w-full resize-y py-1.5 text-xs leading-5')}
          value={text}
          onChange={(e) => setText(e.target.value)}
          spellCheck={false}
          autoCapitalize="characters"
          placeholder={'DLH Lufthansa: A15-25, B20, H10/S, J2-4/N\nUAE Emirates: J6-9'}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => apply(text)}>{t('SAVE GATES')}</Button>
          <LoadButton accept=".txt,.csv,text/plain" onText={(loaded) => apply(loaded)} />
        </div>
        <Outcome note={note} />
      </Section>
    </>
  );
}
