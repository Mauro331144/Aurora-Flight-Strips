import { useState } from 'react';
import { squawkMismatch } from '../../utils/squawk.js';

import { t } from '../../i18n/index.js';
// Traffic Position Record has two related fields: "ssrLabel" (the assigned
// squawk shown on the strip, what tapping this button requests a fresh one
// for) and "ssrSet" (shown dimmed underneath) - interpreted here as the
// code the aircraft is actually transmitting live, by analogy with Aurora's
// own "SSR Assigned" vs "SSR" label distinction documented in its Advanced
// Functions manual. Not independently confirmed against a live Aurora
// instance, same caveat as live altitude (see README).
export default function SquawkButton({ value, liveValue, onRequest }) {
  const [pending, setPending] = useState(false);

  // Both fields populated and actually different -> the aircraft isn't
  // squawking what it was assigned. Orange rather than the palette's amber,
  // since amber already has a fixed meaning here (an ATC-assigned value) and
  // this is a deviation *from* one, not the value itself.
  const mismatch = squawkMismatch(value, liveValue);

  function handleClick() {
    setPending(true);
    onRequest();
    // Brief tap feedback; the actual value updates reactively once Aurora
    // responds and the backend broadcasts the updated strip.
    setTimeout(() => setPending(false), 600);
  }

  return (
    <button
      className={`flex h-9 min-w-[58px] flex-shrink-0 flex-col items-center justify-center border bg-radar-field px-1.5 ${
        mismatch ? 'border-orange-500' : 'border-radar-line'
      } ${pending ? 'opacity-50' : 'active:bg-radar-green/10'}`}
      onClick={handleClick}
      disabled={pending}
      title={mismatch ? t('Live squawk differs from the assigned code') : undefined}
    >
      <span
        className={`font-mono text-sm font-bold tabular-nums tracking-wide ${
          mismatch ? 'text-orange-400' : 'text-radar-green'
        }`}
      >
        {value ? String(value).padStart(4, '0') : '----'}
      </span>
      {liveValue !== undefined && liveValue !== '' && (
        <span
          className={`font-mono text-[10px] tabular-nums ${mismatch ? 'text-orange-500' : 'text-radar-green-dim'}`}
        >
          {String(liveValue).padStart(4, '0')}
        </span>
      )}
    </button>
  );
}
