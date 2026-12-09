import { useState } from 'react';
import FlatDropdown from './FlatDropdown.jsx';

// Small generic "tap to open a flat list, tap an item to select" control -
// used for Runway and Approach Type, which are simple local-only picks
// (no Aurora command exists for either, see README known limitations).
export default function LabeledSelect({ value, options, placeholder = '---', onChange, disabledOptions, disabledTitle }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        className="h-8 min-w-[60px] whitespace-nowrap rounded-none border border-radar-line bg-radar-inset px-2 font-mono text-xs font-bold text-radar-cyan active:bg-radar-cyan/10"
        onClick={() => setOpen(true)}
      >
        {value || placeholder}
      </button>
      {open && (
        <FlatDropdown
          options={options}
          activeValue={value}
          disabledOptions={disabledOptions}
          disabledTitle={disabledTitle}
          onSelect={(v) => {
            onChange(v);
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
