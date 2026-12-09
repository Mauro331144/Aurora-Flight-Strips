import { useState } from 'react';
import { t } from '../../i18n/index.js';

// Building blocks of the settings menu - same look as the rest of the app
// (square, mono, radar palette, 36px tap targets), no native <select>.

export function Section({ title, hint, children }) {
  return (
    <section className="border-b border-radar-line px-4 py-3 last:border-b-0">
      {title && <h3 className="mb-1 font-mono text-[11px] font-bold tracking-widest text-neutral-400">{title}</h3>}
      {hint && <p className="mb-2 font-mono text-[11px] leading-snug text-neutral-500">{hint}</p>}
      <div className="flex flex-col gap-3">{children}</div>
    </section>
  );
}

// Label (+ hint) on the left, the control on the right; wraps on a narrow screen.
export function Field({ label, hint, children }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
      <div className="min-w-0 flex-1 basis-52">
        <div className="font-mono text-sm text-neutral-200">{label}</div>
        {hint && <div className="font-mono text-[11px] leading-snug text-neutral-500">{hint}</div>}
      </div>
      <div className="max-w-full flex-shrink-0">{children}</div>
    </div>
  );
}

// options: [{ value, label }]
export function Segmented({ value, options, onChange, label }) {
  return (
    <div className="flex flex-wrap border border-radar-line" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={`h-9 px-3 font-mono text-xs font-bold tracking-wide ${
            o.value === value ? 'bg-radar-cyan-solid text-black' : 'bg-radar-inset text-radar-cyan active:bg-radar-cyan/10'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ value, onChange, label }) {
  return (
    <button
      role="switch"
      aria-checked={value}
      aria-label={label}
      onClick={() => onChange(!value)}
      className={`h-9 w-16 border font-mono text-xs font-bold tracking-wide ${
        value
          ? 'border-radar-green bg-radar-green/20 text-radar-green'
          : 'border-neutral-700 bg-radar-inset text-neutral-500 active:bg-radar-hover'
      }`}
    >
      {value ? t('ON') : t('OFF')}
    </button>
  );
}

export function ToggleField({ label, hint, value, onChange }) {
  return (
    <Field label={label} hint={hint}>
      <Toggle value={value} onChange={onChange} label={label} />
    </Field>
  );
}

export function Slider({ value, min, max, step, onChange, format = (v) => v, label }) {
  return (
    <div className="flex items-center gap-3">
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-9 w-40 accent-[var(--color-radar-cyan)]"
      />
      <span className="w-14 text-right font-mono text-sm tabular-nums text-neutral-200">{format(value)}</span>
    </div>
  );
}

// A list the controller edits: removable chips (or rows) plus one input.
// `clean` is the schema's own cleaner for that kind of entry (null = reject);
// `defaults` adds a "restore the default list" button.
export function ListEditor({ items, onChange, clean, placeholder, inputMode, rows = false, defaults, emptyText = t('Empty.') }) {
  const [text, setText] = useState('');
  const add = () => {
    const value = clean(text);
    if (!value || items.includes(value)) {
      setText('');
      return;
    }
    onChange([...items, value]);
    setText('');
  };
  return (
    <div className="w-full">
      <div className={`mb-2 flex gap-1.5 ${rows ? 'flex-col' : 'flex-wrap'}`}>
        {items.length === 0 && <span className="font-mono text-xs text-neutral-600">{emptyText}</span>}
        {items.map((item) => (
          <span key={item} className="flex items-stretch border border-radar-line bg-radar-inset font-mono text-xs text-neutral-200">
            <span className="min-w-0 flex-1 break-words px-2 py-1.5">{item}</span>
            <button
              className="w-9 flex-shrink-0 border-l border-radar-line text-neutral-500 active:bg-red-950 active:text-red-300"
              onClick={() => onChange(items.filter((i) => i !== item))}
              aria-label={t('Remove {item}', { item })}
            >
              ✕
            </button>
          </span>
        ))}
      </div>
      <div className="flex gap-1.5">
        <input
          className="h-9 min-w-0 flex-1 border border-radar-line bg-radar-inset px-2 font-mono text-sm text-neutral-100 focus:border-radar-cyan focus:outline-none"
          value={text}
          placeholder={placeholder}
          inputMode={inputMode}
          autoCorrect="off"
          autoComplete="off"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
        />
        <button
          className="h-9 border border-radar-cyan px-3 font-mono text-xs font-bold tracking-wide text-radar-cyan active:bg-radar-cyan/10"
          onClick={add}
        >
          {t('＋ ADD')}
        </button>
        {defaults && (
          <button
            className="h-9 border border-radar-line px-2 font-mono text-[11px] font-bold tracking-wide text-neutral-400 active:bg-radar-line"
            onClick={() => onChange(defaults)}
            title={t('Restore the original list')}
          >
            {t('DEFAULT')}
          </button>
        )}
      </div>
    </div>
  );
}
