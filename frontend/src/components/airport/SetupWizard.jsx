import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Section, Toggle } from '../settings/controls.jsx';
import { Button, Note, Row, TextBox } from './ui.jsx';
import { StepAirport, StepRunways, StepStations, StepSeats, StepDetails, StepGoAround, StepVfr, StepTaxi, StepSidStar, StepStands, StepGates } from './steps.jsx';
import { STEPS, isDone, confirm, skip, setIn, problems, finish, stepOfError, describePublish } from '../../airport/draft.js';
import { t } from '../../i18n/index.js';

// The setup wizard: an airport is set up page by page - what could be fetched is filled in (AUTO), what is guessed says
// CHECK, everything can be changed. `initial` = { draft, baseline } from airport/draft.js startDraft(). At the end the
// profile is shared with everybody (the library on the relay) and made the airport of this connector.
const SAVED_KEY = 'aurora-connector.airportDraft';
const CONTRIBUTOR_KEY = 'aurora-connector.contributor';

const BODIES = {
  airport: StepAirport, runways: StepRunways, stations: StepStations, seats: StepSeats, details: StepDetails, 'go-around': StepGoAround, vfr: StepVfr, taxi: StepTaxi,
  'sid-star': StepSidStar, stands: StepStands, gates: StepGates,
};
const TITLES = {
  airport: () => t('Airport'),
  runways: () => t('Runways'),
  stations: () => t('Stations'),
  seats: () => t('Seats'),
  details: () => t('Runway details'),
  'go-around': () => t('Go-around'),
  vfr: () => t('VFR'),
  taxi: () => t('Taxi & pushback'),
  'sid-star': () => t('SID & STAR'),
  stands: () => t('Stands'),
  gates: () => t('Gates by airline'),
};

function stored(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null');
  } catch {
    return null;
  }
}
function store(key, value) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // private mode / storage off: no resuming, nothing else
  }
}

export default function SetupWizard({ initial, actions, onClose }) {
  const [s, setS] = useState(initial);
  const [page, setPage] = useState(0);
  const [resume, setResume] = useState(() => {
    const saved = stored(SAVED_KEY);
    return saved?.icao === initial.draft.icao ? saved : null;
  });
  const [blocked, setBlocked] = useState([]);
  const [share, setShare] = useState(true);
  const [contributor, setContributor] = useState(() => String(stored(CONTRIBUTOR_KEY) ?? ''));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState({ text: '', bad: false });
  const body = useRef(null);

  const set = (path, value) => setS((cur) => ({ ...cur, draft: setIn(cur.draft, path, value) }));
  const edit = (fn) => setS((cur) => ({ ...cur, draft: fn(cur.draft) }));

  // an unfinished setup survives a reload (another device saved an airport, the page was closed)
  useEffect(() => {
    if (!resume && s !== initial) store(SAVED_KEY, { icao: s.draft.icao, savedAt: new Date().toISOString(), s, page });
  }, [s, page, resume, initial]);
  useEffect(() => {
    body.current?.scrollTo(0, 0); // no return value: an effect may only return its clean-up
  }, [page]);

  const last = STEPS.length; // the page after the steps: finish
  const step = STEPS[page];
  const found = problems(s.draft);
  const open = STEPS.filter((x) => x.required && !isDone(s.draft, x.id));
  const canSave = found.length === 0 && open.length === 0 && !busy;

  const go = (to) => {
    setBlocked([]);
    setMessage({ text: '', bad: false });
    setPage(to);
  };
  const next = () => {
    const mine = found.filter((p) => p.step === step.id);
    if (step.required && mine.length) return setBlocked(mine.map((p) => p.text));
    setS((cur) => ({ ...cur, draft: confirm(cur.draft, step.id) }));
    return go(page + 1);
  };
  const later = () => {
    setS((cur) => ({ ...cur, draft: skip(cur.draft, step.id) }));
    go(page + 1);
  };

  async function save() {
    setBusy(true);
    setMessage({ text: '', bad: false });
    const profile = finish(s.draft);
    try {
      if (share) {
        const name = contributor.trim();
        const published = await actions.publishAirport(profile, name);
        store(CONTRIBUTOR_KEY, name || null);
        if (!published.ok) {
          // nothing is saved yet: the controller decides - fix it, or keep the airport on this connector only
          setShare(false);
          setMessage({ text: `${describePublish(published)} ${t('You can save the airport for this connector only, or fix the problem and try again.')}`, bad: true });
          return;
        }
        setMessage({ text: describePublish(published), bad: false });
      }
      const saved = await actions.saveAirport(profile);
      if (!saved.ok) {
        setMessage({ text: saved.error, bad: true });
        const where = STEPS.findIndex((x) => x.id === stepOfError(saved.error));
        if (where >= 0) setPage(where);
        return;
      }
      store(SAVED_KEY, null);
      setMessage((cur) => ({ text: `${cur.text} ${t('Saved - the page reloads.')}`.trim(), bad: false })); // the connector tells every device to reload
    } catch (err) {
      setMessage({ text: err.message, bad: true });
    } finally {
      setBusy(false);
    }
  }

  const stepButtons = [...STEPS.map((x, i) => ({ id: x.id, label: TITLES[x.id](), to: i })), { id: 'finish', label: t('Finish'), to: last }];
  const stateOf = (id) => (id === 'finish' ? '' : isDone(s.draft, id) ? 'done' : STEPS.find((x) => x.id === id).required ? 'open' : 'later');

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/85 p-3" style={{ paddingTop: 'calc(var(--top-inset) + 0.75rem)' }}>
      <div className="flex max-h-full w-full max-w-3xl flex-col border border-radar-line bg-radar-panel" style={{ height: 'min(48rem, 100%)' }} role="dialog" aria-label={t('Airport setup')}>
        <div className="flex flex-shrink-0 items-center justify-between border-b border-radar-line px-4 py-2">
          <h2 className="font-mono text-sm font-bold tracking-widest text-radar-cyan">
            {t('AIRPORT SETUP')} · {s.draft.icao}
          </h2>
          <button className="h-8 w-8 border border-radar-line font-mono text-sm text-neutral-300 active:bg-radar-line" onClick={onClose} aria-label={t('Close')}>
            ✕
          </button>
        </div>

        {!resume && (
          <div className="flex flex-shrink-0 flex-wrap border-b border-radar-line" role="tablist">
            {stepButtons.map((b) => {
              const state = stateOf(b.id);
              return (
                <button
                  key={b.id}
                  role="tab"
                  aria-selected={page === b.to}
                  onClick={() => go(b.to)}
                  className={`h-9 flex-1 whitespace-nowrap px-1.5 font-mono text-[11px] font-bold tracking-wide ${
                    page === b.to ? 'bg-radar-cyan-solid text-black' : `bg-radar-inset active:bg-radar-cyan/10 ${state === 'done' ? 'text-radar-green' : state === 'open' ? 'text-radar-amber' : state === 'later' ? 'text-neutral-500' : 'text-radar-cyan'}`
                  }`}
                >
                  {b.label}
                </button>
              );
            })}
          </div>
        )}

        <div ref={body} className="min-h-0 flex-1 overflow-y-auto" role="tabpanel">
          {resume ? (
            <Section title={t('UNFINISHED SETUP')} hint={t('There is a setup of {icao} from {time} that was not finished.', { icao: resume.icao, time: new Date(resume.savedAt).toLocaleString() })}>
              <div className="flex flex-wrap gap-2">
                <Button
                  kind="go"
                  onClick={() => {
                    setS(resume.s);
                    setPage(Math.min(resume.page, last));
                    setResume(null);
                  }}
                >
                  {t('CONTINUE IT')}
                </Button>
                <Button
                  kind="quiet"
                  onClick={() => {
                    store(SAVED_KEY, null);
                    setResume(null);
                  }}
                >
                  {t('START OVER')}
                </Button>
              </div>
            </Section>
          ) : page < last ? (
            <>
              {page === 0 && <Legend />}
              {(() => {
                const Body = BODIES[step.id];
                return <Body s={s} set={set} edit={edit} actions={actions} />;
              })()}
            </>
          ) : (
            <Finish
              s={s}
              found={found}
              open={open}
              go={go}
              share={share}
              setShare={setShare}
              contributor={contributor}
              setContributor={setContributor}
              message={message}
            />
          )}
        </div>

        {!resume && (
          <div className="flex flex-shrink-0 flex-col gap-1 border-t border-radar-line px-4 py-2">
            {blocked.map((text) => (
              <Note key={text} tone="bad">
                {text}
              </Note>
            ))}
            <div className="flex items-center justify-between gap-2">
              <Button kind="quiet" disabled={page === 0} onClick={() => go(page - 1)}>
                {t('◀ BACK')}
              </Button>
              {page < last ? (
                <div className="flex gap-2">
                  {!step.required && (
                    <Button kind="quiet" onClick={later}>
                      {t('SKIP FOR NOW')}
                    </Button>
                  )}
                  <Button kind="go" onClick={next}>
                    {step.required ? t('CONFIRM & NEXT ▶') : t('DONE & NEXT ▶')}
                  </Button>
                </div>
              ) : (
                <Button kind="go" disabled={!canSave} onClick={save}>
                  {busy ? t('SAVING ...') : share ? t('SHARE, SAVE AND USE') : t('SAVE AND USE')}
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

const Legend = () => (
  <p className="px-4 pt-3 font-mono text-[11px] leading-snug text-neutral-500">
    <b className="text-radar-cyan">{t('AUTO')}</b> {t('fetched from public data')} · <b className="text-radar-amber">{t('CHECK')}</b> {t('fetched or guessed - please look at it')} ·{' '}
    <b className="text-radar-green">{t('EDITED')}</b> {t('changed by you')}
  </p>
);

function Finish({ s, found, open, go, share, setShare, contributor, setContributor, message }) {
  const skipped = s.draft.meta.skipped ?? [];
  return (
    <>
      <Section title={t('SUMMARY')} hint={t('Pages you skip are marked on the profile as incomplete - anybody can finish them later (settings → Airport → Review).')}>
        {STEPS.map((x, i) => (
          <Row key={x.id} label={TITLES[x.id]()}>
            <span className="flex items-center gap-2 font-mono text-xs">
              <span className={isDone(s.draft, x.id) ? 'text-radar-green' : x.required ? 'text-radar-amber' : 'text-neutral-500'}>
                {isDone(s.draft, x.id) ? t('done') : x.required ? t('to confirm') : skipped.includes(x.id) ? t('skipped') : t('open')}
              </span>
              <Button kind="quiet" onClick={() => go(i)}>
                {t('OPEN')}
              </Button>
            </span>
          </Row>
        ))}
        {found.map((p) => (
          <Note key={p.text} tone="bad">
            {p.text}
          </Note>
        ))}
        {open.length > 0 && found.length === 0 && <Note tone="warn">{t('Confirm the pages marked "to confirm" first.')}</Note>}
      </Section>
      <Section
        title={t('SHARE')}
        hint={t('Everybody who works at this airport can then use your setup instead of doing it again. Only the airport profile is sent to the shared library on the relay server - nothing else. Changes that delete or rebuild something wait for the owner\'s approval.')}
      >
        <Row label={t('Share with everybody')}>
          <Toggle value={share} onChange={setShare} label={t('Share with everybody')} />
        </Row>
        {share && (
          <Row label={t('Your name or IVAO VID')} hint={t('Optional. Shown with the airport to everybody who uses it. Leave it empty to stay anonymous.')}>
            <TextBox value={contributor} onChange={setContributor} max={40} width="w-56" placeholder={t('e.g. 123456')} />
          </Row>
        )}
        {message.text && <Note tone={message.bad ? 'bad' : 'plain'}>{message.text}</Note>}
      </Section>
    </>
  );
}
