import { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSetting } from '../../settings/store.js';

export default function WaypointInput({ value, suggestions, onChange }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value || '');
  const [menuRect, setMenuRect] = useState(null);
  const inputRef = useRef(null);
  // The controller's favourite waypoints (settings menu, tab SCHNELLWAHL): all of
  // them as soon as the field opens or is emptied, matching ones first while typing.
  const favorites = useSetting((s) => s.quick.favoriteWaypoints);

  const filtered = useMemo(() => {
    const upper = text.toUpperCase();
    const untouched = text === (value || ''); // just opened - nothing typed yet
    const favs = !text || untouched ? favorites : favorites.filter((wp) => wp.startsWith(upper));
    if (!text) return favs.slice(0, 8);
    const rest = suggestions.filter((wp) => wp.startsWith(upper) && !favs.includes(wp));
    return [...favs, ...rest].slice(0, 8);
  }, [text, value, suggestions, favorites]);

  function startEditing() {
    setText(value || '');
    setEditing(true);
    setTimeout(() => {
      inputRef.current?.focus();
      setMenuRect(inputRef.current?.getBoundingClientRect() ?? null);
    }, 0);
  }

  function commit(finalValue) {
    const clean = (finalValue ?? text).trim().toUpperCase();
    setEditing(false);
    if (clean && clean !== value) onChange(clean);
  }

  if (!editing) {
    return (
      <button
        className="h-7 max-w-[96px] flex-shrink-0 truncate whitespace-nowrap rounded-none border border-radar-line bg-radar-inset px-1.5 font-mono text-xs font-bold text-radar-amber active:bg-radar-amber/10"
        onClick={startEditing}
        title={value || undefined}
      >
        {value || '—'}
      </button>
    );
  }

  return (
    <div className="w-[96px] flex-shrink-0">
      <input
        ref={inputRef}
        className="h-7 w-full rounded-none border-2 border-radar-cyan bg-radar-field px-1.5 font-mono text-xs font-bold uppercase text-radar-cyan outline-none"
        value={text}
        maxLength={12}
        autoCapitalize="characters"
        autoCorrect="off"
        autoComplete="off"
        onChange={(e) => setText(e.target.value.toUpperCase())}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') setEditing(false);
        }}
        onBlur={() => commit()}
      />
      {/* Portalled to <body>, positioned from the input's own measured rect
          (see startEditing) instead of `absolute` inside the strip - the
          strip's fixed-width grid cells (see FlightStrip.jsx) now sit inside
          a horizontally-scrolling, opacity-reduced row wrapper, and an
          absolutely/fixed-positioned child of that gets trapped in its local
          stacking context (opacity<1 makes a new one) so a strip lower in
          the list would paint over this dropdown - same class of bug fixed
          in SpeedPicker.jsx. Not re-measured on scroll (a brief suggestion
          list, not worth tracking scroll for). */}
      {filtered.length > 0 && menuRect && createPortal(
        <ul
          className="fixed z-20 max-h-56 overflow-y-auto rounded-none border border-radar-line bg-radar-panel"
          style={{ top: menuRect.bottom, left: menuRect.left, width: menuRect.width }}
        >
          {filtered.map((wp) => (
            <li key={wp} className="border-b border-radar-line last:border-b-0">
              {/* pointerdown (not click) fires before the input's blur, so the
                  tap/pencil-tap registers before commit() runs from onBlur */}
              <button
                className="block w-full truncate whitespace-nowrap px-3 py-2 text-left font-mono text-base font-semibold text-neutral-200 active:bg-radar-line"
                onPointerDown={(e) => {
                  e.preventDefault();
                  commit(wp);
                }}
              >
                {favorites.includes(wp) && <span className="mr-1.5 text-radar-amber">★</span>}
                {wp}
              </button>
            </li>
          ))}
        </ul>,
        document.body,
      )}
    </div>
  );
}
