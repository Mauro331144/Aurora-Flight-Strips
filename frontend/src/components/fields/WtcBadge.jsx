
// Wake Turbulence Category, straight from the Flight Plan Record's own
// "wakeTurbulence" field (Aurora-sourced, not inferred) - L/M/H/J. Styled as
// an identity/structural fact (cyan family, per the app's color semantics),
// weighted up for the categories that actually change separation minima.
const STYLES = {
  J: 'border-radar-cyan bg-radar-cyan-solid text-black',
  H: 'border-radar-cyan text-radar-cyan',
  M: 'border-radar-line text-neutral-400',
  L: 'border-radar-line text-neutral-500',
};

export default function WtcBadge({ value }) {
  if (!value) return null;
  const code = String(value).toUpperCase();
  return (
    <span
      className={`flex h-6 w-6 flex-shrink-0 items-center justify-center border font-mono text-xs font-bold ${
        STYLES[code] || 'border-radar-line text-neutral-500'
      }`}
      title={`Wake Turbulence Category: ${code}`}
    >
      {code}
    </span>
  );
}
