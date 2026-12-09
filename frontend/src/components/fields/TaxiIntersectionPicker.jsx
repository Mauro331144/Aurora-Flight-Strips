import { useState } from 'react';
import { createPortal } from 'react-dom';
import { TAXI_LETTERS, nextIntersection, isTaxiIntersection } from '../../utils/taxiIntersection.js';

import { t } from '../../i18n/index.js';
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'back', '0'];

// Second tap on TAXI: the intersection the departure starts from - a taxiway letter and up to
// two digits ("S2", "W10"). ÜBERNEHMEN stores it (the TAXI button then reads "TAXI S2" on every
// iPad), "OHNE" keeps the taxi clearance without one, "TAXI ZURÜCK" takes the clearance back.
// Portalled like the other pickers: a strip row's opacity creates a stacking context.
export default function TaxiIntersectionPicker({ current, onSet, onWithdraw, onClose }) {
  const [value, setValue] = useState(current || '');
  const key = (k) => setValue((v) => nextIntersection(v, k));
  const keyClass = 'h-12 rounded-none border border-radar-line font-mono text-xl font-bold text-neutral-100 active:bg-radar-hover';

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70" onPointerDown={onClose}>
      <div className="w-72 rounded-none border border-radar-line bg-radar-panel p-3" onPointerDown={(e) => e.stopPropagation()}>
        <div className="mb-2 flex items-baseline justify-between">
          <span className="font-mono text-[10px] font-bold tracking-widest text-neutral-500">INTERSECTION</span>
          <span className="font-mono text-3xl font-bold tracking-wide text-radar-cyan">{value || '—'}</span>
        </div>

        <div className="grid grid-cols-5 gap-2">
          {TAXI_LETTERS.map((letter) => (
            <button
              key={letter}
              className={`h-12 rounded-none border font-mono text-xl font-bold ${
                value.startsWith(letter) ? 'border-radar-cyan bg-radar-cyan-solid text-black' : 'border-radar-cyan text-radar-cyan active:bg-radar-cyan/10'
              }`}
              onClick={() => key(letter)}
            >
              {letter}
            </button>
          ))}
        </div>

        <div className="mt-2 grid grid-cols-3 gap-2">
          {KEYS.map((k) => (
            <button key={k} className={`${keyClass} ${k === '0' ? 'col-start-2' : ''}`} onClick={() => key(k)} aria-label={k === 'back' ? t('Delete') : undefined}>
              {k === 'back' ? '⌫' : k}
            </button>
          ))}
        </div>

        <button
          disabled={!isTaxiIntersection(value) || !value}
          className={`mt-3 h-11 w-full rounded-none border font-mono text-sm font-bold tracking-wide ${
            isTaxiIntersection(value) && value ? 'border-radar-green bg-radar-green-solid text-black active:opacity-80' : 'border-neutral-800 text-neutral-700'
          }`}
          onClick={() => onSet(value)}
        >
          {t('APPLY')}{value ? ` ${value}` : ''}
        </button>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button className="h-9 rounded-none border border-radar-line font-mono text-[11px] font-bold text-neutral-400 active:bg-radar-hover" onClick={() => onSet('')}>
            {t('NO INTERSECTION')}
          </button>
          <button className="h-9 rounded-none border border-red-800 font-mono text-[11px] font-bold text-red-500 active:bg-red-950" onClick={onWithdraw}>
            {t('CANCEL TAXI')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
