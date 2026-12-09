import { useEffect, useState } from 'react';
import { Section, Field, Segmented, Toggle, ToggleField, Slider, ListEditor } from './controls.jsx';
import PcProfileSection from './PcProfileSection.jsx';
import { useSetting, setSetting, settingsStore } from '../../settings/store.js';
import { DEFAULT_SETTINGS, speedItem, textItem, waypointItem, procedureItem, exportProfile, parseProfile } from '../../settings/schema.js';
import { SOUNDS, playSound } from '../../audio/alertSounds.js';
import { ageMs, ageText, ageLevel } from '../../utils/diag.js';
import { onBoard } from '../../utils/boardFilter.js';
import { IOS_APP_TOP_PX, displayModeStandalone, isIosStandalone, measureSafeTop, minTopInset } from '../../utils/safeArea.js';
import { t, locale } from '../../i18n/index.js';

const set =(path) => (value) => setSetting(path, value);
const opts = (pairs) => pairs.map(([value, label]) => ({ value, label }));

// ---- ANSICHT ---------------------------------------------------------------

const COLUMNS = opts([['auto', t('AUTOMATIC')], ['both', t('BOTH')], ['inbound', t('INBOUND ONLY')], ['outbound', t('OUTBOUND ONLY')]]);
const LAYOUTS = opts([['auto', t('AUTOMATIC')], ['side', t('SIDE BY SIDE')], ['stacked', t('STACKED')], ['tabs', t('TABS')]]);
const SIZES = opts([['compact', t('COMPACT')], ['normal', 'NORMAL'], ['large', t('LARGE')]]);
const WINDOWS = opts([[15, '15 MIN'], [30, '30 MIN'], [45, '45 MIN'], [60, '60 MIN']]);
const RADII = opts([[50, '50 NM'], [100, '100 NM'], [200, '200 NM']]);
const INBOUND_SORTS = opts([['auto', t('AUTOMATIC')], ['callsign', 'CALLSIGN'], ['eto', 'ETO'], ['runway', t('RUNWAY')]]);
const OUTBOUND_SORTS = opts([['auto', t('AUTOMATIC')], ['eobt', 'EOBT'], ['callsign', 'CALLSIGN'], ['runway', t('RUNWAY')]]);
const GATE_CHOICES = opts([['auto', t('AUTOMATIC')], ['on', t('ON')], ['off', t('OFF')]]);
const TOP_INSETS = opts([['auto', t('AUTOMATIC')], [0, '0 PX'], [24, '24 PX'], [32, '32 PX'], [40, '40 PX'], [44, '44 PX'], [48, '48 PX'], [56, '56 PX'], [64, '64 PX'], [80, '80 PX'], [96, '96 PX']]);
const SORT_NAME = { callsign: 'Callsign', eto: 'ETO', runway: t('RUNWAY'), eobt: 'EOBT' };
// every language names itself - whoever cannot read the current one still finds theirs
const LANGUAGES = opts([['en', 'ENGLISH'], ['de', 'DEUTSCH']]);

export function ViewTab({ atcPosition, columns, seatView }) {
  const view = useSetting((s) => s.view);
  const board = useSetting((s) => s.board);
  const now = [columns.inbound && 'Inbound', columns.outbound && 'Outbound'].filter(Boolean).join(' + ');
  const auto = seatView.auto;
  const [device] = useState(() => ({ app: isIosStandalone(), safeTop: measureSafeTop() }));
  // In the iPad app this is the one setting that has to be found (the title bar sits
  // under the translucent top bar until it is right): first on the tab there, last
  // everywhere else.
  const topInset = (
    <Section title={t('TOP MARGIN (IPAD AS APP)')}>
      <Field
        label={t('Minimum top margin')}
        hint={t('The iPad draws a translucent bar (clock, battery - Liquid Glass) over the top of the page, and it covers more than iOS reports. If the title bar is still cut off, pick a higher level; if there is too much room above it, a lower one. Automatic: {px} px in the app, otherwise 0. This device: app mode {app}, iOS reports {safe} px.', {
          px: IOS_APP_TOP_PX,
          app: device.app ? t('yes') : t('no'),
          safe: device.safeTop,
        })}
      >
        <Segmented value={view.topInset} options={TOP_INSETS} onChange={set('view.topInset')} label={t('Minimum top margin')} />
      </Field>
    </Section>
  );
  return (
    <>
      {device.app && topInset}
      <Section title={t('LANGUAGE')}>
        <Field label={t('Language')} hint={t('The page reloads when the language changes.')}>
          <Segmented value={view.language} options={LANGUAGES} onChange={set('view.language')} label={t('Language')} />
        </Field>
      </Section>
      <Section title={t('COLUMNS')}>
        <Field
          label={t('Columns')}
          hint={t('Automatic follows your seat and the staffed neighbour stations (top-down): Delivery → Outbound, Apron/Tower → both, Approach → Inbound, plus Outbound as long as nobody is online as "Departure". Currently ({position}): {now}.', { position: atcPosition, now })}
        >
          <Segmented value={view.columns} options={COLUMNS} onChange={set('view.columns')} label={t('Columns')} />
        </Field>
        <Field label="Layout" hint={t('Side by side/stacked/tabs only apply when both columns are visible.')}>
          <Segmented value={view.layout} options={LAYOUTS} onChange={set('view.layout')} label="Layout" />
        </Field>
        <ToggleField
          label={t('Only my strips')}
          hint={t('Only the strips you have taken over - emergencies always stay visible. Quick switch: ONLY MINE in the header menu.')}
          value={view.onlyMine}
          onChange={set('view.onlyMine')}
        />
      </Section>
      <Section title={t('STRIPS')}>
        <Field label={t('Size')} hint={t('Font and touch targets of the strip view (the header stays).')}>
          <Segmented value={view.size} options={SIZES} onChange={set('view.size')} label={t('Size')} />
        </Field>
        <ToggleField
          label={t('Collapse once a squawk is assigned')}
          hint={t('The strip folds shut as soon as a squawk is assigned (tap to open it again).')}
          value={view.autoCollapse}
          onChange={set('view.autoCollapse')}
        />
        <Field
          label={t('Show the gate on outbounds too')}
          hint={t('The stand field (detected automatically from the live position) next to the ground status bar. Automatic: wherever your seat covers Apron (for your seat: {state}).', { state: auto.gate ? t('on') : t('off') })}
        >
          <Segmented value={view.gateOnOutbound} options={GATE_CHOICES} onChange={set('view.gateOnOutbound')} label={t('Gate on outbounds')} />
        </Field>
      </Section>
      <Section title={t('BOARD RULES')}>
        <Field label={t('Inbound window')} hint={t('An inbound appears as soon as the ETO of its last waypoint is at most this far away.')}>
          <Segmented value={board.inboundWindowMin} options={WINDOWS} onChange={set('board.inboundWindowMin')} label={t('Inbound window')} />
        </Field>
        <Field label={t('Radius of the global list')} hint={t('For "Show Traffic within … NM".')}>
          <Segmented value={board.radiusNm} options={RADII} onChange={set('board.radiusNm')} label="Radius" />
        </Field>
        <Field
          label={t('Inbound sorting')}
          hint={t('Default order; "Runway" groups with headings. Moving by hand takes precedence. Automatic by seat: Tower → Runway, Approach → ETO, otherwise Callsign (for your seat: {sort}).', { sort: SORT_NAME[auto.inboundSort] })}
        >
          <Segmented value={board.inboundSort} options={INBOUND_SORTS} onChange={set('board.inboundSort')} label={t('Inbound sorting')} />
        </Field>
        <Field
          label={t('Outbound sorting')}
          hint={t('"Runway" groups with headings. Automatic by seat: Tower → Runway, otherwise EOBT - all Apron seats see all flights, nothing is grouped by stand or area (for your seat: {sort}).', { sort: SORT_NAME[auto.outboundSort] })}
        >
          <Segmented value={board.outboundSort} options={OUTBOUND_SORTS} onChange={set('board.outboundSort')} label={t('Outbound sorting')} />
        </Field>
      </Section>
      {!device.app && topInset}
    </>
  );
}

// ---- KOPFZEILE & FARBEN ----------------------------------------------------

const QNH_UNITS = opts([['hpa', 'hPa'], ['inhg', 'inHg']]);
const CONTRASTS = opts([['normal', 'NORMAL'], ['high', t('HIGH')]]);
const PALETTES = opts([['standard', 'STANDARD'], ['colorblind', t('COLOR-BLIND SAFE')]]);
const DIMS = opts([['off', t('OFF')], ['light', t('LIGHT')], ['strong', t('STRONG')]]);

export function HeaderTab() {
  const header = useSetting((s) => s.header);
  const colors = useSetting((s) => s.colors);
  return (
    <>
      <Section title={t('HEADER')} hint={t('What the slim bar at the top shows (server/Aurora status and the menu always stay).')}>
        <ToggleField label={t('UTC clock')} value={header.utc} onChange={set('header.utc')} />
        <ToggleField label={t('ATIS information letter')} value={header.atis} onChange={set('header.atis')} />
        <ToggleField label="Wind" value={header.wind} onChange={set('header.wind')} />
        <ToggleField
          label={t('Wind components')}
          hint={t('Head/tail and crosswind for the active runway direction and the watched runway. The tailwind warning of that runway always stays on.')}
          value={header.windComponents}
          onChange={set('header.windComponents')}
        />
        <ToggleField label="QNH" value={header.qnh} onChange={set('header.qnh')} />
        <ToggleField label={t('METAR time group')} hint={t('Shows the age of the METAR, e.g. 141350Z.')} value={header.metarTime} onChange={set('header.metarTime')} />
        <ToggleField label={t('Flight count')} hint={t('"12 flights" in the collapsible header menu.')} value={header.flightCount} onChange={set('header.flightCount')} />
        <Field label={t('QNH unit')}>
          <Segmented value={header.qnhUnit} options={QNH_UNITS} onChange={set('header.qnhUnit')} label={t('QNH unit')} />
        </Field>
      </Section>
      <Section title={t('COLORS')}>
        <Field label={t('Contrast')} hint={t('Brighter dividing lines and stronger secondary text.')}>
          <Segmented value={colors.contrast} options={CONTRASTS} onChange={set('colors.contrast')} label={t('Contrast')} />
        </Field>
        <Field
          label={t('Color palette')}
          hint={t('Color-blind safe: live/granted blue, assigned orange, identity white, squawk deviation magenta, emergency red - tuned for red/green and blue/yellow deficiency (simulated, not tested by people affected).')}
        >
          <Segmented value={colors.palette} options={PALETTES} onChange={set('colors.palette')} label={t('Color palette')} />
        </Field>
        <div className="flex flex-wrap gap-2 font-mono text-[11px] font-bold">
          <span className="border border-radar-line px-2 py-1 text-radar-green">{t('LIVE / GRANTED')}</span>
          <span className="border border-radar-line px-2 py-1 text-radar-amber">{t('ASSIGNED')}</span>
          <span className="border border-radar-line px-2 py-1 text-radar-cyan">{t('IDENTITY')}</span>
          <span className="border border-radar-line px-2 py-1 text-orange-400">{t('SQUAWK DEVIATION')}</span>
          <span className="border border-red-500 px-2 py-1 text-red-400">{t('EMERGENCY')}</span>
        </div>
        <Field label={t('Dimming (night operation)')} hint={t('Puts a dark veil over the whole display.')}>
          <Segmented value={colors.dim} options={DIMS} onChange={set('colors.dim')} label={t('Dimming')} />
        </Field>
      </Section>
    </>
  );
}

// ---- SCHNELLWAHL -----------------------------------------------------------

export function QuickTab() {
  const quick = useSetting((s) => s.quick);
  return (
    <>
      <Section title="SPEED-PRESETS" hint={t('The keys in the speed field (3 digits, up to 480).')}>
        <ListEditor
          items={quick.speedPresets}
          onChange={set('quick.speedPresets')}
          clean={speedItem}
          inputMode="numeric"
          placeholder={t('e.g. 210')}
          defaults={DEFAULT_SETTINGS.quick.speedPresets}
        />
      </Section>
      <Section title={t('TEXT MACROS')} hint={t('Standard instructions sent by private message (or on the primary frequency for /T pilots).')}>
        <ListEditor
          items={quick.macros}
          onChange={set('quick.macros')}
          clean={textItem}
          rows
          placeholder={t('e.g. CONTACT TOWER 119.900')}
          defaults={DEFAULT_SETTINGS.quick.macros}
        />
      </Section>
      <Section title={t('FAVORITE WAYPOINTS')} hint={t('Appear in the waypoint field as soon as it is opened or cleared (★).')}>
        <ListEditor items={quick.favoriteWaypoints} onChange={set('quick.favoriteWaypoints')} clean={waypointItem} placeholder={t('e.g. DEBHI')} />
      </Section>
      <Section title={t('FAVORITE SIDs / STARs')} hint={t('Moved to the top of the SID/STAR suggestion. Easier: tap ☆ in the suggestion itself.')}>
        <ListEditor
          items={quick.favoriteProcedures}
          onChange={set('quick.favoriteProcedures')}
          clean={procedureItem}
          placeholder={t('e.g. MARUN4W')}
        />
      </Section>
    </>
  );
}

// ---- WARNUNGEN & TON -------------------------------------------------------

const REPEATS = opts([[0, t('ONCE')], [10, '10 S'], [20, '20 S'], [30, '30 S']]);
const SOUND_OPTIONS = Object.entries(SOUNDS).map(([value, s]) => ({ value, label: s.label.toUpperCase() }));

// Event -> its sound/repeat setting; category = the on/off switch of Sound Management.
const EVENTS = [
  { key: 'emergency', label: t('Emergency'), category: 'emergency', sound: 'emergencySound', repeat: 'repeatEmergency' },
  { key: 'crossing', label: t('Crossing request (REQ CROSS)'), category: 'coord', sound: 'crossingSound', repeat: 'repeatCrossing' },
  { key: 'baylist', label: t('Baylist request'), category: 'coord', sound: 'baylistSound', repeat: 'repeatBaylist' },
  { key: 'transfer', label: t('Transfer ping (new inbound)'), category: 'transfer', sound: 'transferSound', repeat: null },
];

export function WarningsTab({ audio }) {
  const warnings = useSetting((s) => s.warnings);
  const sound = useSetting((s) => s.sound);
  // The test needs the audio unlocked inside this very tap: switch it on if the
  // header's SOUND button is still off (iOS only allows audio after a gesture).
  const test = (name) => {
    if (!audio.enabled) audio.toggle();
    playSound(name);
  };
  return (
    <>
      <Section title={t('SQUAWK WARNING')} hint={t('Warns before the clearance if the squawk set is not the assigned one (both known). One tap still continues.')}>
        <ToggleField label={t('before PUSH')} value={warnings.squawkPush} onChange={set('warnings.squawkPush')} />
        <ToggleField label={t('before TAXI')} value={warnings.squawkTaxi} onChange={set('warnings.squawkTaxi')} />
        <ToggleField label={t('before LINEUP')} value={warnings.squawkLineup} onChange={set('warnings.squawkLineup')} />
        <ToggleField label={t('before TO (take-off clearance)')} value={warnings.squawkTakeoff} onChange={set('warnings.squawkTakeoff')} />
      </Section>
      <Section title={t('CONFIRMATION')} hint={t('A confirmation prompt before the clearance is set (in one window together with the squawk warning).')}>
        <ToggleField label={t('Confirm TO (take-off clearance)')} value={warnings.confirmTakeoff} onChange={set('warnings.confirmTakeoff')} />
        <ToggleField label={t('Confirm CLRD APP (approach clearance)')} value={warnings.confirmApproach} onChange={set('warnings.confirmApproach')} />
      </Section>
      <Section title={t('SOUND')} hint={t('The SOUND switch in the header stays the main switch. ▶ turns it on if it is off.')}>
        <Field label={t('Volume')} hint={t('100 % = the sounds as before.')}>
          <Slider value={sound.volume} min={0} max={200} step={10} onChange={set('sound.volume')} format={(v) => `${v} %`} label={t('Volume')} />
        </Field>
        {EVENTS.map((ev) => (
          <div key={ev.key} className="flex flex-col gap-1.5 border border-radar-line bg-radar-inset-weak p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-sm font-bold text-neutral-200">{ev.label}</span>
              <Toggle value={sound.categories[ev.category]} onChange={set(`sound.categories.${ev.category}`)} label={t('{event} sound', { event: ev.label })} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Segmented value={sound[ev.sound]} options={SOUND_OPTIONS} onChange={set(`sound.${ev.sound}`)} label={t('{event} tone', { event: ev.label })} />
              <button
                className="h-9 w-10 border border-radar-line font-mono text-sm text-radar-green active:bg-radar-green/10"
                onClick={() => test(sound[ev.sound])}
                aria-label={t('{event}: play the tone', { event: ev.label })}
                title={t('Play')}
              >
                ▶
              </button>
            </div>
            {ev.repeat && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[11px] text-neutral-500">{t('Repeat until acknowledged:')}</span>
                <Segmented value={sound[ev.repeat]} options={REPEATS} onChange={set(`sound.${ev.repeat}`)} label={t('{event} repeat', { event: ev.label })} />
              </div>
            )}
          </div>
        ))}
        <p className="font-mono text-[11px] leading-snug text-neutral-500">
          {t('Acknowledged means: emergency - tap the strip or ACKNOWLEDGE in the red banner (this device only); crossing - Tower answers; baylist - ACC/REJ/ADJ on the strip. COORD (crossing + baylist) share one on/off switch.')}
        </p>
      </Section>
    </>
  );
}

// ---- BEDIENUNG & TEAM ------------------------------------------------------

export function TeamTab({ actions }) {
  const settings = useSetting((s) => s);
  const interaction = useSetting((s) => s.interaction);
  const [text, setText] = useState('');
  const [message, setMessage] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const json = exportProfile(settings);

  function download() {
    try {
      const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'aurora-profil.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage(t('Profile saved: {file}', { file: a.download }));
    } catch {
      setMessage(t('Saving is not possible - please use "Copy as text".'));
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(json);
      setMessage(t('Profile copied to the clipboard.'));
    } catch {
      setText(json);
      setMessage(t('Copying is blocked - the text is below, please select and copy it by hand.'));
    }
  }

  function applyProfile(raw) {
    const parsed = parseProfile(raw);
    if (!parsed) {
      setMessage(t('That is not a valid profile.'));
      return;
    }
    settingsStore.replace(parsed);
    setText('');
    setMessage(t('Profile applied.'));
  }

  return (
    <>
      <Section title={t('OPERATION')}>
        <ToggleField
          label={t('Left-handed layout')}
          hint={t('The sort arrows sit to the right of the strip instead of the left.')}
          value={interaction.leftHanded}
          onChange={set('interaction.leftHanded')}
        />
        <ToggleField
          label={t('Show sort arrows')}
          hint={t('⏫ ▲ ▼ ⏬ left/right of every strip; switched off, the strip gets the full width.')}
          value={interaction.reorderButtons}
          onChange={set('interaction.reorderButtons')}
        />
      </Section>
      <PcProfileSection actions={actions} />
      <Section
        title={t('TEAM PROFILE')}
        hint={t('All settings of this menu as a file or text - for setting up more iPads (AirDrop/message). ATC position and light/dark stay on the device.')}
      >
        <div className="flex flex-wrap gap-2">
          <button className="h-9 border border-radar-cyan px-3 font-mono text-xs font-bold tracking-wide text-radar-cyan active:bg-radar-cyan/10" onClick={download}>
            {t('SAVE AS FILE')}
          </button>
          <button className="h-9 border border-radar-cyan px-3 font-mono text-xs font-bold tracking-wide text-radar-cyan active:bg-radar-cyan/10" onClick={copy}>
            {t('COPY AS TEXT')}
          </button>
          <label className="flex h-9 cursor-pointer items-center border border-radar-amber px-3 font-mono text-xs font-bold tracking-wide text-radar-amber active:bg-radar-amber/10">
            {t('LOAD FILE')}
            <input
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) file.text().then(applyProfile);
              }}
            />
          </label>
        </div>
        <textarea
          className="h-24 w-full border border-radar-line bg-radar-inset p-2 font-mono text-[11px] text-neutral-200 focus:border-radar-cyan focus:outline-none"
          placeholder={t('Paste the profile text here and apply it ...')}
          value={text}
          onChange={(e) => setText(e.target.value)}
          spellCheck={false}
        />
        <div className="flex flex-wrap items-center gap-2">
          <button
            disabled={!text.trim()}
            className={`h-9 border px-3 font-mono text-xs font-bold tracking-wide ${
              text.trim() ? 'border-radar-green text-radar-green active:bg-radar-green/10' : 'border-neutral-800 text-neutral-700'
            }`}
            onClick={() => applyProfile(text)}
          >
            {t('APPLY TEXT')}
          </button>
          {message && <span className="font-mono text-xs text-neutral-300">{message}</span>}
        </div>
      </Section>
      <Section title={t('RESET')}>
        <div className="flex items-center gap-2">
          <button
            className={`h-9 border px-3 font-mono text-xs font-bold tracking-wide ${
              confirmReset ? 'border-red-500 bg-red-950 text-red-200' : 'border-radar-line text-neutral-400 active:bg-radar-line'
            }`}
            onClick={() => {
              if (!confirmReset) {
                setConfirmReset(true);
                return;
              }
              settingsStore.resetAll();
              setConfirmReset(false);
              setMessage(t('All settings are back to default.'));
            }}
          >
            {confirmReset ? t('REALLY RESET EVERYTHING?') : t('RESET ALL SETTINGS')}
          </button>
          {confirmReset && (
            <button className="h-9 border border-radar-line px-3 font-mono text-xs font-bold text-neutral-400 active:bg-radar-line" onClick={() => setConfirmReset(false)}>
              {t('NO')}
            </button>
          )}
        </div>
      </Section>
    </>
  );
}

// ---- DIAGNOSE --------------------------------------------------------------

const LEVEL_CLASS = { ok: 'text-radar-green', warn: 'text-radar-amber', bad: 'text-red-400', none: 'text-neutral-500' };

// Where the data comes from and how fresh it is - so "why is this slow?" has
// numbers instead of a feeling. Ages are server-side (see utils/diag.js).
export function DiagnosticsTab({ diag, strips, windowMin }) {
  const topInset = useSetting((s) => s.view.topInset);
  const [safeTop] = useState(() => measureSafeTop());
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, []);
  if (!diag) {
    return <Section title={t('DIAGNOSTICS')}><p className="font-mono text-sm text-neutral-500">{t('No data received from the server yet.')}</p></Section>;
  }
  const age = (ts) => ageMs(ts, diag);
  const a = diag.aurora;
  const sweepS = a.sweep.at ? a.sweep.ms / 1000 : null;
  const rows = [
    ['Aurora', a.connected ? (a.ownCallsign ? t('connected ({callsign})', { callsign: a.ownCallsign }) : t('connected')) : t('NOT connected'), a.connected ? 'ok' : 'bad'],
    [t('Position data (#TRPOS)'), ageText(age(a.lastPositionAt)), ageLevel(age(a.lastPositionAt), 5000, 15000)],
    [
      t('Position sweep'),
      sweepS === null
        ? t('none yet')
        : a.queue > 1
        ? t('{count} strips in {seconds} s - backlog {queue}', { count: a.sweep.polled, seconds: sweepS.toFixed(1), queue: a.queue })
        : t('{count} strips in {seconds} s', { count: a.sweep.polled, seconds: sweepS.toFixed(1) }),
      sweepS === null ? 'none' : sweepS < 5 ? 'ok' : sweepS < 10 ? 'warn' : 'bad',
    ],
    [t('Traffic sync (#TR)'), t('{age} - {count} aircraft in range', { age: ageText(age(a.lastTrafficAt)), count: a.trafficCount }), ageLevel(age(a.lastTrafficAt), 10000, 30000)],
    [t('Flight plan last read'), ageText(age(a.lastPlanAt)), 'none'],
    [
      'IVAO Tracker (Whazzup)',
      diag.tracker.error ? t('{age} - error: {error}', { age: ageText(age(diag.tracker.lastOkAt)), error: diag.tracker.error }) : ageText(age(diag.tracker.lastOkAt)),
      diag.tracker.error ? 'bad' : ageLevel(age(diag.tracker.lastOkAt), 45000, 120000),
    ],
    ['METAR (#METAR)', ageText(age(diag.metarAt)), ageLevel(age(diag.metarAt), 150000, 600000)],
    ['Baylist (#BAY)', ageText(age(diag.baylistAt)), ageLevel(age(diag.baylistAt), 30000, 90000)],
    [t('Neighbour ATC (#ATC)'), ageText(age(diag.neighborAt)), ageLevel(age(diag.neighborAt), 40000, 120000)],
    [
      t('Sync with other controllers'),
      !diag.sync ? t('off (not set up)') : diag.sync.connected ? t('connected - {n} other connector(s)', { n: diag.sync.peers }) : t('NOT connected'),
      !diag.sync ? 'none' : diag.sync.connected ? 'ok' : 'bad',
    ],
    [
      t('Live values Aurora ↔ Tracker'),
      diag.live
        ? t('n={n}: altitude avg. {alt} ft, GS avg. {gs} kt deviation', { n: diag.live.n, alt: diag.live.altitudeFt, gs: diag.live.groundSpeedKt })
        : t('too few flying strips to compare'),
      diag.live ? (diag.live.altitudeFt < 1500 && diag.live.groundSpeedKt < 30 ? 'ok' : 'warn') : 'none',
    ],
    [
      t('Strips'),
      t('{total} known, {board} on the board, {archived} archived', {
        total: diag.strips.total,
        board: strips.filter((s) => onBoard(s, windowMin)).length,
        archived: diag.strips.archived,
      }),
      'none',
    ],
    [t('Server running for'), ageText(diag.uptimeS * 1000), 'none'],
    // the build this device really runs - the PWA service worker may keep serving an older one
    [t('Interface built'), new Date(__BUILD_TIME__).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'medium' }), 'none'],
    // what the top spacing is judged by (Einstellungen, ANSICHT: Mindestabstand oben)
    [
      t('Display'),
      t('{mode} (standalone {standalone}, display-mode {display}) · iOS top margin {safe} px · minimum margin {min} px · {size}', {
        mode: isIosStandalone() ? t('iPad app') : 'Browser',
        standalone: String(navigator.standalone),
        display: displayModeStandalone() ? 'standalone' : 'browser',
        safe: safeTop,
        min: minTopInset(topInset, isIosStandalone()),
        size: `${window.innerWidth}×${window.innerHeight}`,
      }),
      'none',
    ],
  ];
  return (
    <Section
      title={t('DIAGNOSTICS')}
      hint={t('Age of the last real answer per source (green/yellow/red by what each polling interval expects). Updates itself.')}
    >
      <div className="border border-radar-line">
        {rows.map(([label, value, level]) => (
          <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-radar-line px-3 py-2 last:border-b-0">
            <span className="font-mono text-xs text-neutral-400">{label}</span>
            <span className={`font-mono text-sm font-bold ${LEVEL_CLASS[level]}`}>{value}</span>
          </div>
        ))}
      </div>
    </Section>
  );
}
