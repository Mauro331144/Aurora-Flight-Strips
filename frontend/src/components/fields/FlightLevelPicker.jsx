import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatAltitudeOrFL } from '../../constants/eddfProcedures.js';
import { PETAL_OPTIONS as LEVEL_OPTIONS, rangeCaption } from '../../utils/flightLevels.js';

import { t } from '../../i18n/index.js';
// Tower's VFR/approach reminder buttons - MUST send exactly one of Aurora's
// own documented altitude-label integers (confirmed against the official
// protocol doc, wiki.ivao.aero: "Altitude: Integer value. >=0: altitude,
// -1: APP, -2: LND, -3: GA"). This used to also offer "T&G"/"LAPP" as
// literal text values - Aurora's #LBALT has no text mode at all, only that
// fixed integer set, so both silently produced a malformed command Aurora
// timed out on ("time out error: :LBALT", the first live-test bug report).
// T&G (touch-and-go) maps to GA (-3), the closest real match - a touch-and-
// go IS a go-around after touching down.
//
// LAPP (low approach, no touchdown) was removed for the same reason and re-
// added by explicit request in the third live-test round - still no exact
// equivalent among APP/LND/GA, but re-mapped to APP (-1) as the closest
// honest fit (a low approach IS an approach, just one flown without landing
// - closer to that than to LND, which implies touchdown, or GA, which
// implies a missed approach after one). Same "map to the nearest real code,
// documented, never invent a text value" pattern as T&G above.
const VFR_STATUS_VALUES = {
  LND: -2,
  APP: -1,
  'T&G': -3,
  LAPP: -1,
};

// The 6 top-level petals per the brief - deliberately split into six
// reasonably-sized bands (~9-10 values each, 14 at most) rather than fewer,
// coarser ones: a single "High" band spanning FL200-660 would have needed 47
// wedges in one ring, forcing wedges too thin to comfortably tap - exactly
// the "Tortenstücke groß genug für den Finger" problem splitting into
// Low/Mid/High 1/High 2/Top up front avoids without adding another menu
// level. The levels behind the numeric petals live in utils/flightLevels.js;
// each petal's caption is built from them (what it says is what it holds).
const PETAL_OPTIONS = { runway: Object.keys(VFR_STATUS_VALUES), ...LEVEL_OPTIONS };
const TOP_PETALS = [
  { key: 'runway', label: 'RUNWAY', sub: PETAL_OPTIONS.runway.join(' · ') },
  { key: 'low', label: 'LOW', sub: rangeCaption(PETAL_OPTIONS.low) },
  { key: 'mid', label: 'MID', sub: rangeCaption(PETAL_OPTIONS.mid) },
  { key: 'high1', label: 'HIGH 1', sub: rangeCaption(PETAL_OPTIONS.high1) },
  { key: 'high2', label: 'HIGH 2', sub: rangeCaption(PETAL_OPTIONS.high2) },
  { key: 'top', label: 'TOP', sub: rangeCaption(PETAL_OPTIONS.top) },
];

// True pie/wedge geometry (SVG donut-segment paths), not just radially
// POSITIONED squares - the brief is explicit that sub-values must also
// arrange circularly rather than opening as a standard list, specifically so
// touch muscle-memory (fixed angular position -> fixed value) carries all
// the way down, not just at the top level. The same ring geometry serves
// both the 6-way top level and every sub-level - with every category capped
// at 20 options, one ring is always enough, no concentric-band splitting
// needed anywhere.
const SIZE = 300;
const CX = SIZE / 2;
const CY = SIZE / 2;
const RING_INNER = 56;
const RING_OUTER = 145;
const CENTER_R = 46;

function polar(r, angleDeg) {
  const rad = (angleDeg * Math.PI) / 180;
  return { x: CX + r * Math.sin(rad), y: CY - r * Math.cos(rad) };
}

function wedgePath(r0, r1, a0, a1) {
  const outerStart = polar(r1, a0);
  const outerEnd = polar(r1, a1);
  const innerEnd = polar(r0, a1);
  const innerStart = polar(r0, a0);
  const large = a1 - a0 > 180 ? 1 : 0;
  return [
    `M ${outerStart.x.toFixed(2)} ${outerStart.y.toFixed(2)}`,
    `A ${r1} ${r1} 0 ${large} 1 ${outerEnd.x.toFixed(2)} ${outerEnd.y.toFixed(2)}`,
    `L ${innerEnd.x.toFixed(2)} ${innerEnd.y.toFixed(2)}`,
    `A ${r0} ${r0} 0 ${large} 0 ${innerStart.x.toFixed(2)} ${innerStart.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

// One wedge per item, evenly dividing the full circle starting at 12
// o'clock going clockwise. Used for BOTH the 6-way top level and every
// sub-level ring - only the item list and radius band differ. Wide wedges
// (>=60°, i.e. <=6 items) keep upright horizontal labels; thinner ones
// rotate the label to point radially outward instead (like the numerals on
// a clock face) so text still fits, flipped 180° on the lower half of the
// circle so it never renders upside down.
function ringLayout(items, r0, r1) {
  const n = items.length;
  const step = 360 / n;
  const upright = step >= 60;
  return items.map((item, i) => {
    const a0 = i * step;
    const a1 = a0 + step;
    const mid = (a0 + a1) / 2;
    const pos = polar((r0 + r1) / 2, mid);
    let rotate = mid;
    if (mid > 90 && mid < 270) rotate += 180;
    return {
      item,
      path: wedgePath(r0, r1, a0, a1),
      labelX: pos.x,
      labelY: pos.y,
      rotate: upright ? 0 : rotate,
    };
  });
}

// Altitude label semantics per Aurora protocol: >=0 is a flight level,
// -1/-2/-3 are the special APP/LND/GA labels. Always FLxxx (3-digit,
// zero-padded) for a numeric flight level, even one that isn't a round
// multiple of 5/10/20 - the pie menu's own wedges only *offer* those steps,
// but a real value can still be an odd one (assigned natively in Aurora
// before this tool touched it, or typed free-form via the center numpad),
// and it must still render as a proper flight level, not silently drop its
// "FL" prefix.
export function formatFL(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  const num = Number(raw);
  if (Number.isFinite(num)) {
    if (num >= 0) return `FL${String(num).padStart(3, '0')}`;
    if (num === -1) return 'APP';
    if (num === -2) return 'LND';
    if (num === -3) return 'GA';
  }
  return String(raw);
}

const PAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

// liveAltitude: the aircraft's current altitude in plain feet (see
// utils/live.js - Aurora's own #TRPOS value, the IVAO tracker's as fallback),
// shown through the EDDF-Transition-Altitude-aware FL/plain-altitude
// formatting, e.g. 24063 -> "FL241", 4521 -> "045" (eddfProcedures.
// formatAltitudeOrFL), per the brief's own worked examples. Feet for both
// sources: the tracker's lastTrack.altitude was confirmed against the live
// endpoint (2026-09-14), Aurora's #TRPOS field 3 reads 362 for an aircraft
// parked at EDDF (field elevation 364 ft) - the earlier "hundreds of feet"
// reading only ever came from the mock server's invented values. The backend
// logs how far both sources deviate from each other ([live] ... in server.js),
// so a wrong unit would show up immediately.
//
// alertKey: goes up each time the aircraft is 1000 ft from its cleared altitude
// (hooks/useAltitudeAlert.js) - the field then blinks yellow five times (CSS
// .altitude-alert, styles/index.css), and drops the class when the animation ends.
export default function FlightLevelPicker({ value, liveAltitude, alertKey = 0, onChange }) {
  const [open, setOpen] = useState(false);
  const [blinking, setBlinking] = useState(false);
  useEffect(() => {
    if (alertKey > 0) setBlinking(true);
  }, [alertKey]);
  // 'radial' | 'runway' | 'low' | 'mid' | 'high1' | 'high2' | 'top' | 'numpad'
  const [view, setView] = useState('radial');
  const [digits, setDigits] = useState('');
  const formatted = formatFL(value);
  const liveFormatted = liveAltitude != null ? formatAltitudeOrFL(liveAltitude) : null;

  function closeAll() {
    setOpen(false);
    setView('radial');
    setDigits('');
  }

  function selectValue(v) {
    onChange(v in VFR_STATUS_VALUES ? VFR_STATUS_VALUES[v] : Number(v));
    closeAll();
  }

  function isActive(opt) {
    return view === 'runway' ? VFR_STATUS_VALUES[opt] === value : Number(value) === opt;
  }

  function press(d) {
    setDigits((prev) => (prev.length < 3 ? prev + d : prev));
  }

  const numpadValue = digits.length === 3 ? parseInt(digits, 10) : null;
  const numpadValid = numpadValue !== null && numpadValue >= 0 && numpadValue <= 660;

  function commitNumpad() {
    if (!numpadValid) return;
    onChange(numpadValue);
    closeAll();
  }

  const activePetal = TOP_PETALS.find((p) => p.key === view);
  const topLayout = ringLayout(TOP_PETALS, RING_INNER, RING_OUTER);
  const subLayout = activePetal
    ? ringLayout(PETAL_OPTIONS[activePetal.key], RING_INNER, RING_OUTER)
    : null;

  function formatSubLabel(opt) {
    return view === 'runway' ? opt : `FL${String(opt).padStart(3, '0')}`;
  }

  return (
    <>
      <button
        className={`flex h-9 min-w-[62px] flex-shrink-0 flex-col items-center justify-center rounded-none border border-radar-line bg-radar-inset px-1.5 active:bg-radar-amber/10 ${blinking ? 'altitude-alert' : ''}`}
        onClick={() => setOpen(true)}
        onAnimationEnd={() => setBlinking(false)}
      >
        <span className="font-mono text-sm font-bold tabular-nums text-radar-amber">
          {formatted ?? '---'}
        </span>
        {/* Ground speed lives in SpeedPicker now, not here - see the second
            live-test round's "GS gehört ins Speed-Feld" request. */}
        {liveFormatted && (
          <span className="font-mono text-[10px] tabular-nums text-radar-green-dim">{liveFormatted}</span>
        )}
      </button>

      {/* Portalled to <body>: each strip row is wrapped (see
          InboundOutboundBoard's drag handle) in an opacity-60 div, and
          opacity<1 creates a new stacking context - without the portal this
          fixed z-50 popover gets trapped inside that per-strip context, so
          any strip rendered later in the list paints over it. */}
      {open && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70" onPointerDown={closeAll}>
          <div
            className="rounded-none border border-radar-line bg-radar-panel p-4"
            onPointerDown={(e) => e.stopPropagation()}
          >
            {view === 'numpad' ? (
              <div style={{ width: SIZE }}>
                <div className="mb-2 flex items-center justify-between">
                  <button
                    className="h-8 border border-radar-line px-2 font-mono text-[11px] font-bold text-neutral-400 active:bg-radar-line"
                    onClick={() => {
                      setView('radial');
                      setDigits('');
                    }}
                  >
                    {t('← BACK')}
                  </button>
                  <span className="font-mono text-xs font-bold tracking-widest text-neutral-500">{t('FREE FL ENTRY')}</span>
                </div>
                <div className="mb-3 text-center font-mono text-2xl font-bold tabular-nums text-radar-amber">
                  FL{digits}
                  <span className="text-neutral-700">{'-'.repeat(3 - digits.length)}</span>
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
                    onClick={() => setDigits((prev) => prev.slice(0, -1))}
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
                      numpadValid
                        ? 'border-radar-amber bg-radar-amber-solid text-black active:opacity-80'
                        : 'border-neutral-800 text-neutral-700'
                    }`}
                    disabled={!numpadValid}
                    onClick={commitNumpad}
                  >
                    OK
                  </button>
                </div>
              </div>
            ) : (
              <div className="relative" style={{ width: SIZE, height: SIZE }}>
                <svg viewBox={`0 0 ${SIZE} ${SIZE}`} width={SIZE} height={SIZE} className="absolute inset-0">
                  {view === 'radial'
                    ? topLayout.map((w) => (
                        <path
                          key={w.item.key}
                          d={w.path}
                          className="cursor-pointer fill-radar-inset stroke-radar-line active:fill-radar-cyan/20"
                          strokeWidth={1}
                          onClick={() => setView(w.item.key)}
                        />
                      ))
                    : subLayout.map((w) => (
                        <path
                          key={w.item}
                          d={w.path}
                          className={`cursor-pointer stroke-radar-line ${
                            isActive(w.item) ? 'fill-radar-amber-solid/80' : 'fill-radar-inset active:fill-radar-cyan/20'
                          }`}
                          strokeWidth={1}
                          onClick={() => selectValue(w.item)}
                        />
                      ))}
                </svg>

                {/* Labels as a separate, non-interactive HTML layer on top of
                    the SVG - the <path> elements underneath own the actual
                    hit-testing, this is purely visual. */}
                <div className="pointer-events-none absolute inset-0">
                  {view === 'radial'
                    ? topLayout.map((w) => (
                        <div
                          key={w.item.key}
                          className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center text-center"
                          style={{ left: w.labelX, top: w.labelY }}
                        >
                          <span className="font-mono text-[11px] font-bold tracking-wide text-radar-cyan">{w.item.label}</span>
                          <span className="font-mono text-[8px] text-neutral-500">{w.item.sub}</span>
                        </div>
                      ))
                    : subLayout.map((w) => (
                        <span
                          key={w.item}
                          className={`absolute font-mono text-[10px] font-bold tabular-nums ${
                            isActive(w.item) ? 'text-black' : 'text-neutral-100'
                          }`}
                          style={{
                            left: w.labelX,
                            top: w.labelY,
                            transform: `translate(-50%, -50%) rotate(${w.rotate}deg)`,
                          }}
                        >
                          {formatSubLabel(w.item)}
                        </span>
                      ))}
                </div>

                {/* Center: free-entry numpad at the top level, "back" once
                    inside a category - real border-radius here (and on the
                    wedges' visual roundness via the ring itself) is a
                    deliberate, scoped exception to this project's otherwise
                    strict no-rounded-corners rule (see styles/index.css) -
                    a genuine pie menu needs actual circular geometry for the
                    touch muscle-memory it's built for; nothing else in the
                    app follows suit. */}
                <button
                  className="absolute flex flex-col items-center justify-center border-2 border-radar-amber bg-radar-amber/10 font-mono active:bg-radar-amber/20"
                  style={{
                    left: CX,
                    top: CY,
                    width: CENTER_R * 2,
                    height: CENTER_R * 2,
                    borderRadius: '50%',
                    transform: 'translate(-50%, -50%)',
                  }}
                  onClick={() => (view === 'radial' ? setView('numpad') : setView('radial'))}
                  title={view === 'radial' ? t('Free FL entry with the number pad') : t('Back')}
                >
                  {view === 'radial' ? (
                    <>
                      <span className="text-base font-bold tabular-nums text-radar-amber">{formatted ?? '---'}</span>
                      <span className="text-[9px] font-bold tracking-widest text-neutral-500">{t('FREE')}</span>
                    </>
                  ) : (
                    <>
                      <span className="text-lg text-radar-amber">←</span>
                      <span className="text-[9px] font-bold tracking-widest text-neutral-500">{activePetal?.label}</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
