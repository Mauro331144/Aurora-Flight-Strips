import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useSetting } from '../../settings/store.js';

import { t } from '../../i18n/index.js';
const PAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
const MIN_SPEED = 0;
const MAX_SPEED = 480;
const VAPP_RE = /\s*\bVAPP\b\s*/i;

// VAPP rides as a " VAPP" text suffix on the speed label (see
// useAuroraSocket's toggleVapp) - split it off before parsing/building the
// numeric value so a numpad commit or preset tap never silently drops it.
function splitVapp(raw) {
  const str = raw || '';
  return { base: str.replace(VAPP_RE, '').trim(), hasVapp: VAPP_RE.test(str) };
}

function parseSpeedValue(raw) {
  const { base } = splitVapp(raw);
  if (!base) return { number: null, modifier: null };
  const match = base.match(/^(\d+)([+-])?$/);
  if (!match) return { number: null, modifier: null };
  return { number: parseInt(match[1], 10), modifier: match[2] || null };
}

function buildSpeedValue(number, modifier, currentRaw) {
  const { hasVapp } = splitVapp(currentRaw);
  const base = `${String(number).padStart(3, '0')}${modifier || ''}`;
  return hasVapp ? `${base} VAPP` : base;
}

// Speed is entered via presets or a free numpad, both feeding the same
// pending +/- modifier (see padModifier below) so either path can produce a
// qualified value in one popover visit. The modifier is appended directly to
// the number with no spelled-out word (e.g. "250-", "220+") and synced
// exactly as that string via #LBSPD - Aurora's protocol documents that field
// as a plain integer, so this is unconfirmed the same way T&G/LAPP are for
// altitude (see README known limitations), only more clearly non-numeric now.
// liveGroundSpeed: the aircraft's current speed in kt (utils/live.js - Aurora's
// own #TRPOS speed, the IVAO tracker's groundSpeed as fallback) - moved here
// from FlightLevelPicker per the second live-test round ("GS gehört ins
// Speed-Feld, nicht ins Höhen-Feld"). Aurora's own value since the "zu träge"
// report: it is seconds old, the tracker's 30 s+. The doc names no unit; the
// backend's [live] log line compares both sources so a wrong one shows up.
export default function SpeedPicker({ value, vappAssigned, liveGroundSpeed, onChange, onToggleVapp }) {
  // The preset buttons are the controller's own list (settings menu, tab SCHNELLWAHL).
  const presets = useSetting((s) => s.quick.speedPresets);
  const [open, setOpen] = useState(false);
  const [digits, setDigits] = useState('');
  const [padModifier, setPadModifier] = useState(null);
  const parsed = parseSpeedValue(value);

  const pending = digits.length === 3 ? parseInt(digits, 10) : null;
  const valid = pending !== null && pending >= MIN_SPEED && pending <= MAX_SPEED;

  function openPad() {
    setDigits('');
    setPadModifier(parsed.modifier);
    setOpen(true);
  }

  function press(d) {
    setDigits((prev) => (prev.length < 3 ? prev + d : prev));
  }

  function backspace() {
    setDigits((prev) => prev.slice(0, -1));
  }

  function closePad() {
    setDigits('');
    setPadModifier(null);
    setOpen(false);
  }

  // Value-then-modifier, auto-close: once a valid 3-digit value is already
  // showing (typed or from a preset), tapping +/- is itself the final act -
  // it commits with that modifier and closes in the same tap, no separate OK
  // needed. Before any valid value exists, +/- can't commit anything yet
  // (there's no base number), so it just pre-arms the modifier as before,
  // picked up whenever a value does land (digits or a preset) and OK is
  // pressed.
  function pressModifier(kind) {
    if (valid) {
      onChange(buildSpeedValue(pending, kind, value));
      closePad();
      return;
    }
    setPadModifier((prev) => (prev === kind ? null : kind));
  }

  // Fills the display exactly like typing the same 3 digits on the numpad -
  // does NOT commit by itself. Value-then-modifier is the required order
  // (a controller picks the base speed first, the +/- qualifier second): a
  // preset used to commit+close immediately, which forced the modifier to be
  // set BEFORE tapping a preset (the popover was already gone by the time
  // you could tap +/- afterwards) - now OK is the one common commit path for
  // both presets and free digit entry, so +/- always works after the value
  // regardless of which of the two ways it was entered.
  function selectPreset(preset) {
    setDigits(preset);
  }

  function commit() {
    if (!valid) return;
    onChange(buildSpeedValue(pending, padModifier, value));
    closePad();
  }

  // Fully clears the assignment (Aurora field emptied, VAPP suffix included)
  // - lives in the popover now that the closed state has no room for a
  // dedicated button of its own (see the compact render below).
  function clearSpeed() {
    onChange('');
    closePad();
  }

  return (
    // Compact closed state: just the value + a small VAPP badge - the +/-
    // modifier toggle and the clear/aufheben action moved into the popover
    // (see below) to keep this cell's footprint small now that the whole
    // strip has to fit without horizontal scrolling (see FlightStrip.jsx).
    <div className="flex items-center gap-0.5">
      <button
        className="flex h-9 min-w-[48px] flex-col items-center justify-center rounded-none border border-radar-line bg-radar-inset px-1 active:bg-radar-amber/10"
        onClick={openPad}
      >
        <span className="font-mono text-[11px] font-bold tabular-nums text-radar-amber">
          {value ? value.replace(VAPP_RE, '') : '---'}
        </span>
        {liveGroundSpeed != null && (
          <span className="font-mono text-[10px] tabular-nums text-radar-green-dim">{Math.round(liveGroundSpeed)}kt</span>
        )}
      </button>

      <button
        className={`h-7 w-5 flex-shrink-0 rounded-none border font-mono text-[9px] font-bold ${
          vappAssigned
            ? 'border-radar-amber bg-radar-amber-solid text-black'
            : 'border-radar-line bg-radar-inset text-neutral-500 active:bg-radar-hover'
        }`}
        onClick={onToggleVapp}
        title={t('VAPP: minimum approach speed assigned (reminder, not an Aurora value)')}
      >
        V
      </button>

      {/* Portalled to <body>: each strip row is wrapped (see
          InboundOutboundBoard's drag handle) in an opacity-60 div, and
          opacity<1 creates a new stacking context - without the portal this
          fixed z-50 popover gets trapped inside that per-strip context, so
          any strip rendered later in the list paints over it (found while
          testing the taller preset+modifier popover added here; the old
          3-row numpad was just short enough to rarely reach a sibling). */}
      {open && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70" onPointerDown={closePad}>
          <div
            className="w-72 rounded-none border border-radar-line bg-radar-panel p-4"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-center gap-3">
              <button
                className={`h-9 w-9 rounded-none border font-mono text-base font-bold ${
                  padModifier === '-' ? 'border-radar-amber bg-radar-amber-solid text-black' : 'border-radar-line text-radar-amber active:bg-radar-line'
                }`}
                onClick={() => pressModifier('-')}
                title={t('Append \'or less\' and apply')}
              >
                −
              </button>
              <div className="text-center font-mono text-2xl font-bold tabular-nums text-radar-amber">
                {digits}
                <span className="text-neutral-700">{'-'.repeat(3 - digits.length)}</span>
              </div>
              <button
                className={`h-9 w-9 rounded-none border font-mono text-base font-bold ${
                  padModifier === '+' ? 'border-radar-amber bg-radar-amber-solid text-black' : 'border-radar-line text-radar-amber active:bg-radar-line'
                }`}
                onClick={() => pressModifier('+')}
                title={t('Append \'or greater\' and apply')}
              >
                +
              </button>
            </div>

            <div className="mb-2 grid grid-cols-4 gap-1.5">
              {presets.map((preset) => (
                <button
                  key={preset}
                  className={`h-10 rounded-none border font-mono text-sm font-bold tabular-nums ${
                    digits === preset
                      ? 'border-radar-amber bg-radar-amber-solid text-black'
                      : 'border-radar-line text-neutral-100 active:bg-radar-line'
                  }`}
                  onClick={() => selectPreset(preset)}
                >
                  {preset}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {PAD_KEYS.map((d) => (
                <button
                  key={d}
                  className="h-12 rounded-none border border-radar-line font-mono text-lg font-bold text-neutral-100 active:bg-radar-line"
                  onClick={() => press(d)}
                >
                  {d}
                </button>
              ))}
              <button
                className="h-12 rounded-none border border-radar-line font-mono text-sm font-bold text-neutral-400 active:bg-radar-line"
                onClick={backspace}
              >
                ⌫
              </button>
              <button
                className="h-12 rounded-none border border-radar-line font-mono text-lg font-bold text-neutral-100 active:bg-radar-line"
                onClick={() => press('0')}
              >
                0
              </button>
              <button
                className={`h-12 rounded-none border font-mono text-sm font-bold ${
                  valid
                    ? 'border-radar-amber bg-radar-amber-solid text-black active:opacity-80'
                    : 'border-neutral-800 text-neutral-700'
                }`}
                disabled={!valid}
                onClick={commit}
              >
                OK
              </button>
            </div>

            {value && (
              <button
                className="mt-1.5 block w-full border border-radar-line px-2 py-2 text-center font-mono text-[11px] font-bold text-neutral-400 active:bg-radar-line"
                onClick={clearSpeed}
                title={t('Clear the speed assignment completely (incl. VAPP)')}
              >
                {t('✕ CLEAR')}
              </button>
            )}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
