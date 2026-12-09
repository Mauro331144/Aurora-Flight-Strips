import { useEffect, useState } from 'react';
import { t } from '../../i18n/index.js';

// Building blocks of the airport setup - same look as settings/controls.jsx (square, mono, radar palette, 36px tap targets);
// Section, Field, Segmented, Toggle and ListEditor come from there.

// one border colour per state - two border-colour classes on one element would leave the winner to the stylesheet's order
export const inputClass = (extra = '', bad = false) =>
  `h-9 min-w-0 border ${bad ? 'border-red-500' : 'border-radar-line'} bg-radar-inset px-2 font-mono text-sm text-neutral-100 focus:border-radar-cyan focus:outline-none ${extra}`;
export const INPUT = inputClass();

const BUTTON = 'h-9 border px-3 font-mono text-xs font-bold tracking-wide';
const BUTTONS = {
  primary: `${BUTTON} border-radar-cyan text-radar-cyan active:bg-radar-cyan/10`,
  go: `${BUTTON} border-radar-green text-radar-green active:bg-radar-green/10`,
  warn: `${BUTTON} border-radar-amber text-radar-amber active:bg-radar-amber/10`,
  quiet: `${BUTTON} border-radar-line text-neutral-400 active:bg-radar-line`,
  danger: `${BUTTON} border-red-500 bg-red-950 text-red-200`,
  off: `${BUTTON} border-neutral-800 text-neutral-700`,
};

export function Button({ kind = 'primary', disabled = false, className = '', ...props }) {
  return <button disabled={disabled} className={`${BUTTONS[disabled ? 'off' : kind]} ${className}`} {...props} />;
}

// What a value is: fetched and taken as it is (AUTO), fetched or guessed and nobody confirmed it (CHECK), changed by hand (EDITED)
const MARKS = {
  check: ['border-radar-amber text-radar-amber', () => t('CHECK')],
  auto: ['border-radar-cyan text-radar-cyan', () => t('AUTO')],
  edited: ['border-radar-green text-radar-green', () => t('EDITED')],
};
export function Mark({ kind }) {
  if (!kind) return null;
  const [style, label] = MARKS[kind];
  return <span className={`ml-2 border px-1 align-middle font-mono text-[10px] font-bold tracking-wide ${style}`}>{label()}</span>;
}

// Label (+ mark, hint) on the left, the control on the right; wraps on a narrow screen
export function Row({ label, hint, mark, children }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
      <div className="min-w-0 flex-1 basis-52">
        <div className="font-mono text-sm text-neutral-200">
          {label}
          <Mark kind={mark} />
        </div>
        {hint && <div className="font-mono text-[11px] leading-snug text-neutral-500">{hint}</div>}
      </div>
      <div className="max-w-full flex-shrink-0">{children}</div>
    </div>
  );
}

export function TextBox({ value, onChange, width = 'w-56', max = 80, upper = false, bad = false, ...rest }) {
  return (
    <input
      className={inputClass(width, bad)}
      value={value ?? ''}
      maxLength={max}
      onChange={(e) => onChange(upper ? e.target.value.toUpperCase() : e.target.value)}
      spellCheck={false}
      autoCorrect="off"
      autoComplete="off"
      autoCapitalize={upper ? 'characters' : 'off'}
      {...rest}
    />
  );
}

// A number the controller types: the text stays as typed ("48." on the way to "48.35"), the value only follows when it is one
// in range. `signed`: the iPad's decimal keyboard has no minus sign, so those fields get the normal one.
export function NumBox({ value, onChange, min = -Infinity, max = Infinity, int = false, nullable = false, signed = false, width = 'w-28', unit }) {
  const [text, setText] = useState(value == null ? '' : String(value));
  useEffect(() => {
    const shown = text.trim() === '' ? null : Number(text.replace(',', '.'));
    if (shown !== (value ?? null)) setText(value == null ? '' : String(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a value from outside (autofill, import) replaces what is typed
  }, [value]);
  const number = Number(text.replace(',', '.'));
  const empty = text.trim() === '';
  const valid = empty ? nullable : Number.isFinite(number) && number >= min && number <= max && (!int || Number.isInteger(number));
  const edit = (raw) => {
    setText(raw);
    const n = Number(raw.replace(',', '.'));
    if (raw.trim() === '') {
      if (nullable) onChange(null);
    } else if (Number.isFinite(n) && n >= min && n <= max && (!int || Number.isInteger(n))) onChange(n);
  };
  return (
    <span className="inline-flex items-center gap-1.5">
      <input
        className={inputClass(width, !valid)}
        value={text}
        inputMode={signed ? undefined : int ? 'numeric' : 'decimal'}
        onChange={(e) => edit(e.target.value)}
        spellCheck={false}
        autoCorrect="off"
        autoComplete="off"
      />
      {unit && <span className="font-mono text-xs text-neutral-500">{unit}</span>}
    </span>
  );
}

// A line of text under a section: a problem (red), a warning (amber) or a note
export const Note = ({ children, tone = 'plain' }) => (
  <p className={`font-mono text-[11px] leading-snug ${tone === 'bad' ? 'text-red-300' : tone === 'warn' ? 'text-radar-amber' : 'text-neutral-400'}`}>{children}</p>
);
