import { useState } from 'react';
import { createPortal } from 'react-dom';

import { t } from '../i18n/index.js';
const CATEGORIES = [
  { key: 'emergency', label: t('Warnings (emergency)') },
  { key: 'coord', label: 'Intercom / COORD (Crossing, Baylist)' },
  { key: 'transfer', label: t('Transfer pings') },
];

// Sits alongside the master SOUND ON/OFF button (App.jsx) rather than
// replacing it - that button still does the one thing only it can do
// (unlockAudio() must run from inside a real tap for iOS to allow audio at
// all) and remains the true "everything off" switch. This menu is a finer
// per-category filter on top of it - see useAudioAlerts.js.
export default function SoundSettingsMenu({ categories, onSetCategory }) {
  const [open, setOpen] = useState(false);
  const activeCount = CATEGORIES.filter((c) => categories[c.key]).length;

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className={`h-8 border px-3 font-mono text-xs font-bold tracking-wide ${
          activeCount < CATEGORIES.length
            ? 'border-radar-cyan bg-radar-cyan/10 text-radar-cyan'
            : 'border-radar-line text-neutral-500 active:bg-radar-hover'
        }`}
        title={t('Which sound categories should be audible?')}
      >
        ⚙ SOUNDS
      </button>

      {open && createPortal(
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70"
          onPointerDown={() => setOpen(false)}
        >
          <div
            className="w-72 rounded-none border border-radar-line bg-radar-panel"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="border-b border-radar-line px-3 py-2 text-xs font-bold tracking-widest text-neutral-500">
              SOUND MANAGEMENT
            </div>
            {CATEGORIES.map((c) => (
              <button
                key={c.key}
                onClick={() => onSetCategory(c.key, !categories[c.key])}
                className="flex w-full items-center justify-between border-b border-radar-line px-3 py-3 text-left last:border-b-0 active:bg-radar-line"
              >
                <span className="font-mono text-sm text-neutral-200">{c.label}</span>
                <span
                  className={`flex h-6 w-6 flex-shrink-0 items-center justify-center border font-mono text-xs font-bold ${
                    categories[c.key]
                      ? 'border-radar-green bg-radar-green/20 text-radar-green'
                      : 'border-neutral-700 text-neutral-700'
                  }`}
                >
                  {categories[c.key] ? '✓' : ''}
                </span>
              </button>
            ))}
            <button
              className="block w-full border-t border-radar-line px-4 py-3 text-center font-mono text-xs font-bold text-neutral-400 active:bg-radar-line"
              onClick={() => setOpen(false)}
            >
              {t('Close')}
            </button>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
