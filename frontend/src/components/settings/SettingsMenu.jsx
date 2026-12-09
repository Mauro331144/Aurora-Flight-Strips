import { useState } from 'react';
import { createPortal } from 'react-dom';
import { ViewTab, HeaderTab, QuickTab, WarningsTab, TeamTab, DiagnosticsTab } from './tabs.jsx';
import AirportTab from '../airport/AirportTab.jsx';
import { settingsStore } from '../../settings/store.js';
import { t } from '../../i18n/index.js';

// The menu behind the header's ⚙ MENÜ: per-device settings (localStorage, see
// settings/store.js) in seven tabs - the airport (components/airport/) is the connector's, not the device's.
// `resets` = the settings sections a tab owns - "REITER AUF STANDARD" puts exactly those back.
const TABS = [
  { key: 'view', label: t('VIEW'), resets: ['view', 'board'] },
  { key: 'header', label: t('HEADER & COLORS'), resets: ['header', 'colors'] },
  { key: 'quick', label: t('QUICK SELECT'), resets: ['quick'] },
  { key: 'warnings', label: t('WARNINGS & SOUND'), resets: ['warnings', 'sound'] },
  { key: 'team', label: t('OPERATION & TEAM'), resets: ['interaction'] },
  { key: 'airport', label: t('AIRPORT'), resets: [] },
  { key: 'diag', label: t('DIAGNOSTICS'), resets: [] },
];

// start: the tab to open with (the airport banner opens 'airport')
export default function SettingsMenu({ onClose, start = 'view', audio, diag, strips, atcPosition, columns, seatView, windowMin, actions }) {
  const [tab, setTab] = useState(start);
  const active = TABS.find((item) => item.key === tab);

  // Portalled to <body> like every popover here, above the strip popovers (z-50/60).
  return createPortal(
    // paddingTop: the dialog is nearly as tall as the screen - on an iPad home-
    // screen app its title row would sit under the status bar (--top-inset).
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-3"
      style={{ paddingTop: 'calc(var(--top-inset) + 0.75rem)' }}
      onPointerDown={onClose}
    >
      <div
        className="flex max-h-full w-full max-w-3xl flex-col border border-radar-line bg-radar-panel"
        style={{ height: 'min(46rem, 100%)' }}
        onPointerDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={t('Settings')}
      >
        <div className="flex flex-shrink-0 items-center justify-between border-b border-radar-line px-4 py-2">
          <h2 className="font-mono text-sm font-bold tracking-widest text-radar-cyan">{t('SETTINGS')}</h2>
          <button
            className="h-8 w-8 border border-radar-line font-mono text-sm text-neutral-300 active:bg-radar-line"
            onClick={onClose}
            aria-label={t('Close')}
          >
            ✕
          </button>
        </div>

        <div className="flex flex-shrink-0 flex-wrap border-b border-radar-line" role="tablist">
          {TABS.map((item) => (
            <button
              key={item.key}
              role="tab"
              aria-selected={tab === item.key}
              onClick={() => setTab(item.key)}
              className={`h-10 flex-1 whitespace-nowrap px-2 font-mono text-[11px] font-bold tracking-wide ${
                tab === item.key ? 'bg-radar-cyan-solid text-black' : 'bg-radar-inset text-radar-cyan active:bg-radar-cyan/10'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto" role="tabpanel">
          {tab === 'view' && <ViewTab atcPosition={atcPosition} columns={columns} seatView={seatView} />}
          {tab === 'header' && <HeaderTab />}
          {tab === 'quick' && <QuickTab />}
          {tab === 'warnings' && <WarningsTab audio={audio} />}
          {tab === 'team' && <TeamTab actions={actions} />}
          {tab === 'airport' && <AirportTab actions={actions} />}
          {tab === 'diag' && <DiagnosticsTab diag={diag} strips={strips} windowMin={windowMin} />}
        </div>

        <div className="flex flex-shrink-0 items-center justify-between gap-2 border-t border-radar-line px-4 py-2">
          {active.resets.length > 0 ? (
            <button
              className="h-9 border border-radar-line px-3 font-mono text-[11px] font-bold tracking-wide text-neutral-400 active:bg-radar-line"
              onClick={() => active.resets.forEach((section) => settingsStore.resetSection(section))}
              title={t('Resets only the settings of this tab')}
            >
              {t('TAB TO DEFAULT')}
            </button>
          ) : (
            <span />
          )}
          <button
            className="h-9 border border-radar-cyan px-4 font-mono text-xs font-bold tracking-wide text-radar-cyan active:bg-radar-cyan/10"
            onClick={onClose}
          >
            {t('CLOSE')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
