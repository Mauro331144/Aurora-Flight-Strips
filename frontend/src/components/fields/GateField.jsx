import { useState } from 'react';
import { createPortal } from 'react-dom';
import { airport } from '../../airport/profile.js';
import { t } from '../../i18n/index.js';

// EDDF pier letters this connector actually assigns/knows about (see
// GateListParser.js's SOUTH_APRON_LETTERS and the wider terminal complex).
const GATE_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'V'];
const PAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
const MAX_DIGITS = 3;
// Optional letter AFTER the digits - real EDDF stands like A66A/A66B, F232A
// (EDDF-Gates.pdf). '' = none.
const GATE_SUFFIXES = ['', 'A', 'B'];
const ALPHABET = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];

// How a gate is typed. Frankfurt: a pier letter, up to 3 digits, an optional A/B. Any other airport: the letter in
// front is optional (Munich's stands are plain numbers) and the letters offered are the ones its own stands use
// (profile.stands) - any letter when the profile has none.
function gateShape() {
  const { icao, stands = [] } = airport();
  if (icao === 'EDDF') return { letters: GATE_LETTERS, optionalLetter: false, suffixes: GATE_SUFFIXES, maxDigits: MAX_DIGITS };
  const used = (pattern) => [...new Set(stands.map((s) => pattern.exec(s.id)?.[1]).filter(Boolean))].sort();
  const front = used(/^([A-Z])/);
  const back = used(/\d([A-Z])$/);
  return { letters: stands.length ? front : ALPHABET, optionalLetter: true, suffixes: ['', ...(back.length ? back : ['A', 'B'])], maxDigits: 4 };
}

// Gate display + manual override, used for both directions. Inbound also
// gets a "draw" option (`onDraw`, the existing airline+Schengen-based random
// draw from GL_EDDF_AIRAC2606.pdf); outbound has no `onDraw` since its own
// automatic value already comes from something better than a random draw
// (live position against EDDF-Gates.pdf, see server.js's whazzup 'update'
// handler) - manual entry is still offered there as an escape hatch for a
// real stand this tool's own chart data doesn't know about. Either way, a
// manually-typed gate is tagged gateSource 'manual' server-side, so outbound
// auto-detection leaves it alone from then on.
//
// Manual entry is a two-step letter-then-numpad overlay, not a text <input>
// - a native text field opens iOs's own on-screen keyboard, which per the
// brief must never happen here (a full QWERTY keyboard for a value that's
// always "one pier letter + up to 3 digits + an optional A/B" is both the
// wrong tool and covers most of the strip while open).
export default function GateField({ value, source, onDraw, onSetManual }) {
  const [open, setOpen] = useState(false);
  const [letter, setLetter] = useState(null);
  const [digits, setDigits] = useState('');
  const [suffix, setSuffix] = useState('');
  const [pendingDraw, setPendingDraw] = useState(false);
  const shape = gateShape();

  function openPopover() {
    setLetter(shape.letters.length ? null : ''); // null = the letter is still to pick, '' = none (a stand that is a plain number)
    setDigits('');
    setSuffix('');
    setOpen(true);
  }

  function press(d) {
    setDigits((prev) => (prev.length < shape.maxDigits ? prev + d : prev));
  }

  function commit() {
    if (letter === null || !digits) return;
    onSetManual(`${letter}${digits}${suffix}`);
    setOpen(false);
  }

  function draw() {
    setPendingDraw(true);
    onDraw();
    setOpen(false);
    setTimeout(() => setPendingDraw(false), 600);
  }

  return (
    <>
      {/* data-unlocked: stays usable on a strip that is not mine yet (see
          StripAssignmentRow's lock). The gate is only a note of this tool -
          nothing of it goes to Aurora - and the draw/entry would be dead
          exactly while the controller prepares a flight it does not have yet. */}
      <button
        data-unlocked
        className="flex h-7 min-w-[68px] items-center justify-center gap-1 rounded-none border border-radar-cyan bg-radar-inset px-1.5 font-mono text-[11px] font-bold text-radar-cyan active:bg-radar-cyan/10"
        onClick={openPopover}
        disabled={pendingDraw}
        title={
          source === 'auto'
            ? t('Detected from the live position - tap to overwrite it by hand')
            : source === 'manual'
            ? t('Set by hand - tap to change it')
            : source === 'aurora'
            ? t('Taken over from Aurora - tap to change it')
            : t('Tap to set it')
        }
      >
        {value || '---'}
        {value && source === 'auto' && <span className="text-[9px] font-bold text-neutral-500">{t('AUTO')}</span>}
      </button>
      {open && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70" onPointerDown={() => setOpen(false)}>
          <div
            className="w-72 rounded-none border border-radar-line bg-radar-panel p-4"
            onPointerDown={(e) => e.stopPropagation()}
          >
            {letter === null ? (
              <>
                <div className="mb-3 text-center font-mono text-xs font-bold tracking-widest text-neutral-500">
                  {shape.optionalLetter ? t('GATE: LETTER IN FRONT') : t('GATE: CHOOSE PIER')}
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {shape.letters.map((l) => (
                    <button
                      key={l}
                      className="h-12 rounded-none border border-radar-cyan font-mono text-lg font-bold text-radar-cyan active:bg-radar-cyan/10"
                      onClick={() => setLetter(l)}
                    >
                      {l}
                    </button>
                  ))}
                  {shape.optionalLetter && (
                    <button
                      className="col-span-5 h-10 rounded-none border border-radar-line font-mono text-xs font-bold text-neutral-300 active:bg-radar-line"
                      onClick={() => setLetter('')}
                    >
                      {t('NO LETTER')}
                    </button>
                  )}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-1.5">
                  <button
                    className="h-10 rounded-none border border-radar-line font-mono text-xs font-bold text-neutral-300 active:bg-radar-line"
                    onClick={() => setOpen(false)}
                  >
                    {t('Cancel')}
                  </button>
                  {onDraw ? (
                    <button
                      className="h-10 rounded-none border border-radar-line font-mono text-[11px] font-bold text-neutral-400 active:bg-radar-line"
                      onClick={draw}
                      title={t('Draw a gate: by airline and Schengen status at Frankfurt, a free stand of the airport elsewhere')}
                    >
                      {t('DRAW INSTEAD')}
                    </button>
                  ) : (
                    <span />
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="mb-3 flex items-center justify-between">
                  {shape.letters.length ? (
                    <button
                      className="h-8 rounded-none border border-radar-line px-2 font-mono text-[11px] font-bold text-neutral-400 active:bg-radar-line"
                      onClick={() => setLetter(null)}
                    >
                      {t('← BACK')}
                    </button>
                  ) : (
                    <span />
                  )}
                  <span className="font-mono text-xs font-bold tracking-widest text-neutral-500">{t('GATE NUMBER')}</span>
                </div>
                <div className="mb-3 text-center font-mono text-2xl font-bold tabular-nums text-radar-cyan">
                  {letter}
                  {digits}
                  {suffix || <span className="text-neutral-700">{'-'.repeat(shape.maxDigits - digits.length)}</span>}
                </div>
                <div className="mb-1 text-center font-mono text-[10px] font-bold tracking-widest text-neutral-500">
                  {t('LETTER AFTER THE DIGITS')}
                </div>
                <div className="mb-3 grid grid-cols-3 gap-1.5" role="group" aria-label={t('Gate letter after the digits')}>
                  {shape.suffixes.map((s) => (
                    <button
                      key={s || 'none'}
                      className={`h-10 rounded-none border font-mono text-sm font-bold ${
                        suffix === s
                          ? 'border-radar-cyan bg-radar-cyan/20 text-radar-cyan'
                          : 'border-radar-line text-neutral-400 active:bg-radar-line'
                      }`}
                      aria-pressed={suffix === s}
                      onClick={() => setSuffix(s)}
                    >
                      {s || t('WITHOUT')}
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
                      digits
                        ? 'border-radar-cyan bg-radar-cyan-solid text-black active:opacity-80'
                        : 'border-neutral-800 text-neutral-700'
                    }`}
                    disabled={!digits}
                    onClick={commit}
                  >
                    OK
                  </button>
                </div>
              </>
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
