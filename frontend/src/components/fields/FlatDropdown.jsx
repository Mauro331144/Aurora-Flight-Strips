import { createPortal } from 'react-dom';
import { t } from '../../i18n/index.js';

// Shared flat/sharp-edged popover used by every "tap to open a list of values"
// field (Flight Level, Speed). Deliberately square - see the design language
// note in styles/index.css (@theme --radius-* is cleared project-wide).
//
// onToggleFavorite (optional - the SID/STAR picker passes it): every row gets
// a ★ that adds/removes that option from `favorites`; the caller sorts the
// favourites to the top.
export default function FlatDropdown({
  options,
  activeValue,
  onSelect,
  onClose,
  formatLabel,
  disabledOptions,
  disabledTitle,
  header,
  favorites,
  onToggleFavorite,
}) {
  // Portalled to <body>: each strip row is wrapped (see InboundOutboundBoard's
  // drag handle) in an opacity-60 div, and opacity<1 creates a new stacking
  // context - without the portal this fixed z-50 popover gets trapped inside
  // that per-strip context, so any strip rendered later in the list paints
  // over it. FlatDropdown backs most list-style fields, so this one fix
  // covers all of them.
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70"
      onPointerDown={onClose}
    >
      <div
        className="max-h-[60vh] w-52 overflow-y-auto rounded-none border border-radar-line bg-radar-panel"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {header && (
          <div className="border-b border-radar-line bg-radar-inset-strong px-3 py-2 font-mono text-[10px] leading-snug text-neutral-500">
            {header}
          </div>
        )}
        {options.map((opt) => {
          const isDisabled = disabledOptions?.includes(opt);
          const row = (
            <button
              key={opt}
              disabled={isDisabled}
              title={isDisabled ? disabledTitle : undefined}
              className={`block w-full border-b border-radar-line px-4 py-3 text-left font-mono text-base font-semibold tabular-nums last:border-b-0 ${
                isDisabled
                  ? 'cursor-not-allowed text-neutral-700 line-through'
                  : opt === activeValue
                  ? 'bg-radar-amber-solid text-black'
                  : 'text-neutral-200 active:bg-radar-line'
              }`}
              onClick={() => !isDisabled && onSelect(opt)}
            >
              {formatLabel ? formatLabel(opt) : opt}
            </button>
          );
          if (!onToggleFavorite) return row;
          const fav = favorites?.includes(opt);
          return (
            <div key={opt} className="flex border-b border-radar-line last:border-b-0">
              <div className="min-w-0 flex-1 [&>button]:border-b-0">{row}</div>
              <button
                className={`w-12 flex-shrink-0 border-l border-radar-line text-lg active:bg-radar-line ${
                  fav ? 'text-radar-amber' : 'text-neutral-600'
                }`}
                onClick={() => onToggleFavorite(opt)}
                aria-label={fav ? t('Remove {option} from the favourites', { option: opt }) : t('Add {option} to the favourites', { option: opt })}
                aria-pressed={Boolean(fav)}
              >
                {fav ? '★' : '☆'}
              </button>
            </div>
          );
        })}
      </div>
    </div>,
    document.body,
  );
}
