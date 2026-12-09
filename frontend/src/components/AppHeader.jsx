import { useEffect, useState } from 'react';
import { ChevronUp, ChevronDown } from 'lucide-react';
import ATCPositionSelector from './ATCPositionSelector.jsx';
import OnlineStationsMenu from './OnlineStationsMenu.jsx';
import TransferVisibilityMenu from './TransferVisibilityMenu.jsx';
import RunwayConfigToggle from './RunwayConfigToggle.jsx';
import WindComponents from './WindComponents.jsx';
import SoundSettingsMenu from './SoundSettingsMenu.jsx';
import { parseMetarWeather, formatWind, formatQnh, visibilityCondition } from '../utils/metar.js';
import { useSetting, setSetting } from '../settings/store.js';

import { t } from '../i18n/index.js';
import { airport } from '../airport/profile.js';
// Zulu clock (settings: header.utc) - ticks on its own so only this span
// re-renders every second, not the header.
function UtcClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  const pad = (n) => String(n).padStart(2, '0');
  return (
    <span className="flex flex-shrink-0 items-baseline gap-1.5" title={t('Zulu time (UTC)')}>
      <span className="text-[10px] font-bold tracking-widest text-neutral-500">UTC</span>
      <span className="tabular-nums text-neutral-100">
        {pad(now.getUTCHours())}:{pad(now.getUTCMinutes())}:{pad(now.getUTCSeconds())}
      </span>
    </span>
  );
}

// UTC clock + ATIS information letter + wind + QNH of EDDF - each item is
// switchable (settings menu, tab KOPFZEILE & FARBEN), QNH in hPa or inHg.
// Wind/QNH come from the latest METAR (server.js broadcasts it with
// lvp:status), the letter from the IVAO tracker (atis:info). "—" until the
// first value arrives. The METAR's own day/time group stays next to the values
// so a stale METAR (Aurora not answering) can't pass for the current QNH; the
// full METAR text is the tooltip (the ATIS item's tooltip names the station
// and recording time).
function WeatherReadout({ metar, atis }) {
  const show = useSetting((s) => s.header);
  const { wind, qnh, time } = parseMetarWeather(metar);
  const item = (label, value, title) => (
    <span className="flex flex-shrink-0 items-baseline gap-1.5" title={title}>
      <span className="text-[10px] font-bold tracking-widest text-neutral-500">{label}</span>
      <span className="text-neutral-100">{value ?? '—'}</span>
    </span>
  );
  if (!show.utc && !show.atis && !show.wind && !show.qnh) return null;
  const recorded = atis && !Number.isNaN(Date.parse(atis.timestamp)) ? new Date(atis.timestamp).toISOString().slice(11, 16).replace(':', '') : null;
  const atisTitle = atis
    ? recorded
      ? t('ATIS {letter} from {station}, recorded {time}z', { letter: atis.letter, station: atis.station, time: recorded })
      : t('ATIS {letter} from {station}', { letter: atis.letter, station: atis.station })
    : t('No ATIS published for {icao}', { icao: airport().icao });
  return (
    <div
      className="flex flex-wrap items-baseline gap-x-4 font-mono text-sm"
      title={metar || t('No METAR received yet')}
    >
      {show.utc && <UtcClock />}
      {show.atis && item('ATIS', atis?.letter, atisTitle)}
      {show.wind && item('WIND', formatWind(wind))}
      {show.qnh && item('QNH', formatQnh(qnh, show.qnhUnit), show.qnhUnit === 'inhg' ? `${qnh ?? '—'} hPa` : undefined)}
      {show.metarTime && time && <span className="text-[10px] text-neutral-500">{time}</span>}
    </div>
  );
}

// VMC or IMC of the control zone out of the METAR (utils/metar.js visibilityCondition): shown
// whenever there is a METAR with a visibility, independent of the weather switches - it says
// which procedures apply. Nothing while the METAR is missing or has no visibility group.
function VisibilityStatus({ metar }) {
  const condition = visibilityCondition(metar);
  if (!condition) return null;
  const vmc = condition === 'VMC';
  return (
    <span
      className={`inline-flex h-7 flex-shrink-0 items-center rounded-none border px-2 font-mono text-[11px] font-bold tracking-wide ${
        vmc ? 'border-radar-green/60 bg-radar-green/10 text-radar-green' : 'border-radar-amber bg-radar-amber/10 text-radar-amber'
      }`}
      title={t('{condition} in the control zone: {rule}', {
        condition,
        rule: vmc ? t('Visibility 5000 m or more and no BKN/OVC below 1500 ft') : t('Visibility below 5000 m or BKN/OVC below 1500 ft'),
      })}
    >
      {condition}
    </span>
  );
}

// Lives in the always-visible slim header bar now (not the collapsible
// section) - connection health stays reachable even in zen mode, so this
// is deliberately compact rather than the old full-height badge.
function StatusBadge({ ok, okLabel, badLabel }) {
  return (
    <span
      className={`inline-flex h-7 flex-shrink-0 items-center gap-1.5 rounded-none border px-2 font-mono text-[11px] font-semibold ${
        ok ? 'border-radar-green/60 bg-radar-green/10 text-radar-green' : 'border-red-800 bg-red-950 text-red-300'
      }`}
      title={ok ? okLabel : badLabel}
    >
      <span className={`h-2 w-2 flex-shrink-0 ${ok ? 'bg-radar-green-solid' : 'bg-red-400'}`} />
      {ok ? okLabel : badLabel}
    </span>
  );
}

// Extracted verbatim from App.jsx (no behavior/markup change) purely to keep
// that file under a readable size - see App.jsx's own remaining comments
// (safe-area wrapper, CSS Grid 0fr/1fr collapse trick) for the "why" behind
// pieces that stayed there instead.
export default function AppHeader({
  isMenuExpanded,
  toggleMenuExpanded,
  socketConnected,
  auroraConnected,
  atcPosition,
  setAtcPosition,
  onlineStations,
  actions,
  visibleStations,
  updateVisibleStations,
  neighborAtc,
  partialCoverage,
  mySlices,
  runwayConfig,
  audio,
  theme,
  showFallback,
  setShowFallback,
  stripCount,
  atisSuggestion,
  atisInfo,
  metar,
  windReport,
  onOpenSettings,
}) {
  const showFlightCount = useSetting((s) => s.header.flightCount);
  const onlyMine = useSetting((s) => s.view.onlyMine);
  return (
    <header className="border-b border-radar-line bg-radar-panel">
      {/* Always-visible slim bar: identity + connection health (safety-
          relevant, stays reachable even in zen mode) + the one collapse
          toggle. Everything else - all "setup" controls - lives in the
          collapsible block below, per the brief's own split. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
        {/* No visible title any more ("AURORA · EDDF"): what it took is what lets
            the weather, the wind components and the connection badges share ONE
            row - less of the page under the iPad's top bar. Still there for
            screen readers; the portrait hint stays. */}
        <h1 className="sr-only">{`Aurora Flight Strips · ${airport().icao}`}</h1>
        <span className="hidden text-[10px] font-semibold text-radar-amber portrait:inline">{t('(landscape recommended)')}</span>
        <WeatherReadout metar={metar} atis={atisInfo} />
        <VisibilityStatus metar={metar} />
        <WindComponents report={windReport} runwayConfig={runwayConfig} />
        {/* The Betriebsrichtung the wind components (and the SID suggestions) follow
            is the BR button's - and it falls back to 25 at every restart of the
            connector while the ATIS may say 07. Said here, in the bar that is always
            visible (the old banner sat inside the collapsed block): one tap takes
            over the ATIS's direction. */}
        {atisSuggestion && atisSuggestion !== runwayConfig && (
          <button
            className="h-7 flex-shrink-0 rounded-none border border-radar-amber bg-radar-amber/10 px-2 font-mono text-[11px] font-bold tracking-wide text-radar-amber active:bg-radar-amber/20"
            onClick={() => actions.setRunwayConfig(atisSuggestion)}
            title={t('The ATIS reports runway direction {atis}, but RWY {current} is set - wind components and SID suggestions follow that setting. Tap to take over RWY {atis}.', {
              atis: atisSuggestion,
              current: runwayConfig,
            })}
          >
            {t('ATIS: RWY {atis} ▸', { atis: atisSuggestion })}
          </button>
        )}
        <div className="ml-auto flex items-center gap-1.5">
          <StatusBadge ok={socketConnected} okLabel={t('Server connected')} badLabel={t('Server disconnected')} />
          <StatusBadge ok={auroraConnected} okLabel={t('Aurora connected')} badLabel={t('Aurora not connected')} />
          <button
            onClick={onOpenSettings}
            className="flex h-7 flex-shrink-0 items-center gap-1 border border-radar-line px-2 font-mono text-[11px] font-bold tracking-wide text-neutral-300 active:bg-radar-hover"
            title={t('Settings: View, Header & colors, Quick select, Warnings & sound, Operation & team, Airport, Diagnostics')}
          >
            {t('⚙ MENU')}
          </button>
          <button
            onClick={toggleMenuExpanded}
            className="flex h-7 w-7 flex-shrink-0 items-center justify-center border border-radar-line text-xs text-neutral-400 active:bg-radar-hover"
            title={isMenuExpanded ? t('Collapse the menu (more room for strips)') : t('Expand the menu')}
            aria-expanded={isMenuExpanded}
          >
            {isMenuExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
      </div>

      {/* CSS Grid 0fr/1fr trick: the only way to animate smoothly to/from
          an intrinsic ("auto") height with pure CSS - a plain max-height
          transition would need a made-up fixed cap, and height can't be
          transitioned to/from auto at all. overflow-hidden on the inner
          wrapper clips the content while the track is shrinking/growing. */}
      <div
        className="grid transition-[grid-template-rows] duration-300 ease-in-out"
        style={{ gridTemplateRows: isMenuExpanded ? '1fr' : '0fr' }}
      >
        <div className="overflow-hidden">
          <div className="flex flex-wrap items-start justify-between gap-3 border-t border-radar-line px-6 py-3">
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <ATCPositionSelector value={atcPosition} onChange={setAtcPosition} />
                <OnlineStationsMenu onlineStations={onlineStations} onChange={actions.setOnlineStations} />
                <TransferVisibilityMenu
                  visibleStations={visibleStations}
                  onChange={updateVisibleStations}
                  neighborAtc={neighborAtc}
                />
              </div>
              {partialCoverage && (
                <div className="font-mono text-[11px] text-neutral-500">
                  {t('You cover:')} {[...mySlices].join(', ')}
                </div>
              )}
            </div>
            <div className="flex flex-col items-end gap-2 text-sm">
              <div className="flex flex-wrap items-center justify-end gap-3">
                <RunwayConfigToggle value={runwayConfig} onChange={actions.setRunwayConfig} />
                <button
                  onClick={audio.toggle}
                  className={`h-8 border px-3 font-mono text-xs font-bold tracking-wide ${
                    audio.enabled
                      ? 'border-radar-green bg-radar-green/10 text-radar-green'
                      : 'border-radar-line text-neutral-500 active:bg-radar-hover'
                  }`}
                  title={t('Audio alerts on/off (Web Audio - needs a tap to unlock)')}
                >
                  {audio.enabled ? '🔊 SOUND ON' : '🔇 SOUND OFF'}
                </button>
                <SoundSettingsMenu categories={audio.categories} onSetCategory={audio.setCategory} />
                <button
                  onClick={theme.toggle}
                  className="h-8 border border-radar-line px-3 font-mono text-xs font-bold tracking-wide text-neutral-500 active:bg-radar-hover"
                  title={theme.dark ? t('Switch to light mode') : t('Switch to dark mode')}
                >
                  {theme.dark ? '☀ LIGHT MODE' : '● DARK MODE'}
                </button>
                <button
                  onClick={() => setShowFallback((v) => !v)}
                  className={`h-8 border px-3 font-mono text-xs font-bold tracking-wide ${
                    showFallback
                      ? 'border-radar-cyan bg-radar-cyan/10 text-radar-cyan'
                      : 'border-radar-line text-neutral-500 active:bg-radar-hover'
                  }`}
                >
                  {t('GLOBAL LIST')}
                </button>
                {/* Quick switch for the settings menu's "Nur meine Streifen". */}
                <button
                  onClick={() => setSetting('view.onlyMine', !onlyMine)}
                  className={`h-8 border px-3 font-mono text-xs font-bold tracking-wide ${
                    onlyMine
                      ? 'border-radar-cyan bg-radar-cyan/10 text-radar-cyan'
                      : 'border-radar-line text-neutral-500 active:bg-radar-hover'
                  }`}
                  aria-pressed={onlyMine}
                  title={t('Show only the strips I have taken over (and emergencies)')}
                >
                  {t('ONLY MINE')}
                </button>
                {showFlightCount && <span className="font-mono text-neutral-500">{stripCount} {t('flights')}</span>}
              </div>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
