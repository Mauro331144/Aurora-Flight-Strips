import { useState } from 'react';
import { createPortal } from 'react-dom';

import { t } from '../../i18n/index.js';
// "Security/Hijack" deliberately excluded - roleplaying a hijack/security
// threat is against IVAO network rules, not just an unlikely option to offer.
const NATURE_OPTIONS = [
  'Engine Failure',
  'Medical Emergency',
  'Fuel Emergency (MAYDAY)',
  'Fuel Emergency (PAN)',
  'Hydraulic Failure',
  'Pressurisation Failure',
  'Bird Strike',
  'Gear Malfunction',
  'Other',
];

const POB_MAX_DIGITS = 3;

// yesIsGood: which answer is the reassuring one - defaults to "no" being the
// safe answer (e.g. Dangerous Goods: JA is the alarming one, stays red) since
// that was this component's original/only use. Pass yesIsGood for a question
// where JA is instead the reassuring answer (e.g. "able to vacate runway?"),
// so that one shows green for JA / red for NEIN instead.
function YesNoSlider({ label, value, onChange, yesIsGood = false }) {
  return (
    <div className="flex items-center justify-between gap-2 py-1.5">
      <span className="font-mono text-xs text-neutral-300">{label}</span>
      <div className="flex border border-radar-line">
        {[
          { v: false, text: t('NO') },
          { v: true, text: t('YES') },
        ].map(({ v, text }) => (
          <button
            key={text}
            onClick={() => onChange(v)}
            className={`h-8 w-14 font-mono text-xs font-bold ${
              value === v
                ? v === yesIsGood
                  ? 'bg-green-500 text-white'
                  : 'bg-red-500 text-white'
                : 'bg-radar-inset text-neutral-500 active:bg-radar-hover'
            }`}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

function textInputClass() {
  return 'h-9 w-full border border-radar-line bg-radar-inset px-2 font-mono text-sm text-neutral-100 focus:border-radar-cyan focus:outline-none';
}

const PAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

// Touch numpad, same pattern as SpeedPicker/HeadingPicker's own popovers -
// max 3 digits per the brief (POB in the hundreds is already an extreme
// edge case for anything EDDF would see; 3 digits is generous headroom
// without allowing a stray extra keypress to produce a nonsense number).
function PobNumpad({ value, onCommit, onClose }) {
  const [digits, setDigits] = useState(value || '');

  function press(d) {
    setDigits((prev) => (prev.length < POB_MAX_DIGITS ? prev + d : prev));
  }

  // Portalled to <body>: each strip row is wrapped (see InboundOutboundBoard's
  // drag handle) in an opacity-60 div, and opacity<1 creates a new stacking
  // context - without the portal this fixed z-[60] popover gets trapped
  // inside that per-strip context, so any strip rendered later in the list
  // paints over it.
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70" onPointerDown={onClose}>
      <div className="w-64 border border-radar-line bg-radar-panel p-4" onPointerDown={(e) => e.stopPropagation()}>
        <div className="mb-3 text-center font-mono text-2xl font-bold tabular-nums text-radar-amber">
          {digits}
          <span className="text-neutral-700">{'-'.repeat(POB_MAX_DIGITS - digits.length)}</span>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {PAD_KEYS.map((d) => (
            <button
              key={d}
              className="h-12 border border-radar-line font-mono text-lg font-bold text-neutral-100 active:bg-radar-line"
              onClick={() => press(d)}
            >
              {d}
            </button>
          ))}
          <button
            className="h-12 border border-radar-line font-mono text-sm font-bold text-neutral-400 active:bg-radar-line"
            onClick={() => setDigits((prev) => prev.slice(0, -1))}
          >
            ⌫
          </button>
          <button
            className="h-12 border border-radar-line font-mono text-lg font-bold text-neutral-100 active:bg-radar-line"
            onClick={() => press('0')}
          >
            0
          </button>
          <button
            className="h-12 border border-radar-amber bg-radar-amber-solid font-mono text-sm font-bold text-black active:opacity-80"
            onClick={() => {
              onCommit(digits);
              onClose();
            }}
          >
            OK
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// All fields autosave on change via onPatch - there is no separate "submit",
// so "Save for later/Close" is always a safe no-op close, exactly as the
// brief asks (an incomplete emergency form must still be closeable). Every
// field lives under strip.emergencyData, patched locally only - Aurora has
// no emergency-data command, and this never touches the Aurora connection.
export default function EmergencyModal({ strip, onPatch, onNotifyAdjacent, onClose }) {
  const data = strip.emergencyData || {};
  const [natureOtherDraft, setNatureOtherDraft] = useState(data.natureOther || '');
  const [showPobPad, setShowPobPad] = useState(false);

  function setField(key, value) {
    onPatch({ emergencyData: { ...data, [key]: value } });
  }

  // The message that goes to the neighbour station: plain English on every airport (never translated).
  function summaryText() {
    const yesNo = (flag) => (flag ? 'YES' : 'NO');
    const nature = data.nature === 'Other' ? data.natureOther || 'Other' : data.nature || 'unknown';
    const fuel = [
      data.fuelTime && `${data.fuelTime} min`,
      data.fuelKg && `${data.fuelKg} kg`,
      data.fuelLbs && `${data.fuelLbs} lbs`,
    ]
      .filter(Boolean)
      .join(' / ') || 'unknown';
    const dg = data.dangerousGoods ? `YES (${data.dangerousGoodsDetail || 'no details'})` : 'NO';
    return (
      `EMERGENCY ${strip.callsign}: ${nature}. POB ${data.pob || '?'}. FUEL REMAINING: ${fuel}. ` +
      `DANGEROUS GOODS: ${dg}. FREQ CHANGE POSSIBLE: ${yesNo(data.canSwitchFreq)}. ` +
      `CAN VACATE RWY: ${yesNo(data.canVacateRunway)}. SECTOR CLOSED REQ: ${yesNo(data.sectorClosed)}.`
    );
  }

  // Portalled to <body>: each strip row is wrapped (see InboundOutboundBoard's
  // drag handle) in an opacity-60 div, and opacity<1 creates a new stacking
  // context - without the portal this fixed z-50 popover gets trapped inside
  // that per-strip context, so any strip rendered later in the list paints
  // over it.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onPointerDown={onClose}>
      <div
        className="max-h-[90vh] w-full max-w-md overflow-y-auto border-2 border-red-600 bg-radar-panel p-4"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-mono text-base font-bold tracking-wide text-red-500">
            {t('EMERGENCY –')} {strip.callsign}
          </h3>
          <div className="flex gap-1.5">
            <button
              className="h-8 border border-red-800 px-2 font-mono text-[11px] font-bold text-red-400 active:bg-red-950"
              onClick={() => {
                onPatch({ emergency: false });
                onClose();
              }}
            >
              {t('Cancel the emergency')}
            </button>
            <button
              className="h-8 border border-radar-line px-3 font-mono text-xs font-bold text-neutral-300 active:bg-radar-line"
              onClick={onClose}
            >
              Save/Close
            </button>
          </div>
        </div>

        <div className="mb-3">
          <span className="mb-1 block font-mono text-[11px] font-bold tracking-widest text-neutral-500">
            NATURE OF EMERGENCY
          </span>
          <div className="grid grid-cols-2 gap-1">
            {NATURE_OPTIONS.map((opt) => (
              <button
                key={opt}
                onClick={() => setField('nature', opt)}
                className={`h-9 border px-1 font-mono text-[11px] font-bold ${
                  data.nature === opt
                    ? 'border-red-500 bg-red-600 text-white'
                    : 'border-radar-line text-neutral-300 active:bg-radar-hover'
                }`}
              >
                {opt === 'Other' ? t('Other') : opt}
              </button>
            ))}
          </div>
          {data.nature === 'Other' && (
            <input
              className={`${textInputClass()} mt-1.5`}
              placeholder={t('Nature of the emergency...')}
              value={natureOtherDraft}
              onChange={(e) => setNatureOtherDraft(e.target.value)}
              onBlur={() => setField('natureOther', natureOtherDraft)}
            />
          )}
        </div>

        <div className="mb-3">
          <span className="mb-1 block font-mono text-[11px] font-bold tracking-widest text-neutral-500">
            PEOPLE ON BOARD
          </span>
          <button
            className={`${textInputClass()} text-left tabular-nums`}
            onClick={() => setShowPobPad(true)}
          >
            {data.pob || '---'}
          </button>
        </div>
        {showPobPad && (
          <PobNumpad
            value={data.pob || ''}
            onCommit={(digits) => setField('pob', digits)}
            onClose={() => setShowPobPad(false)}
          />
        )}

        <div className="mb-3">
          <span className="mb-1 block font-mono text-[11px] font-bold tracking-widest text-neutral-500">
            FUEL REMAINING
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            <input
              className={textInputClass()}
              placeholder="Time (min)"
              inputMode="numeric"
              value={data.fuelTime || ''}
              onChange={(e) => setField('fuelTime', e.target.value.replace(/[^\d]/g, ''))}
            />
            <input
              className={textInputClass()}
              placeholder="kg"
              inputMode="numeric"
              value={data.fuelKg || ''}
              onChange={(e) => setField('fuelKg', e.target.value.replace(/[^\d]/g, ''))}
            />
            <input
              className={textInputClass()}
              placeholder="lbs"
              inputMode="numeric"
              value={data.fuelLbs || ''}
              onChange={(e) => setField('fuelLbs', e.target.value.replace(/[^\d]/g, ''))}
            />
          </div>
        </div>

        <YesNoSlider
          label="Dangerous Goods"
          value={data.dangerousGoods || false}
          onChange={(v) => setField('dangerousGoods', v)}
        />
        {data.dangerousGoods && (
          <input
            className={`${textInputClass()} mb-1.5`}
            placeholder="Details..."
            value={data.dangerousGoodsDetail || ''}
            onChange={(e) => setField('dangerousGoodsDetail', e.target.value)}
          />
        )}
        <YesNoSlider
          label="Able to switch frequencies"
          value={data.canSwitchFreq || false}
          onChange={(v) => setField('canSwitchFreq', v)}
          yesIsGood
        />
        <YesNoSlider
          label="Able to vacate runway"
          value={data.canVacateRunway || false}
          onChange={(v) => setField('canVacateRunway', v)}
          yesIsGood
        />
        <YesNoSlider label="Sector closed" value={data.sectorClosed || false} onChange={(v) => setField('sectorClosed', v)} />

        <button
          className="mt-4 h-11 w-full border border-red-500 bg-red-950 font-mono text-sm font-bold tracking-wide text-red-300 active:bg-red-900"
          onClick={() => onNotifyAdjacent(summaryText())}
        >
          NOTIFY ADJACENT SECTORS
        </button>
      </div>
    </div>,
    document.body,
  );
}
