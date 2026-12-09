import { airport } from '../airport/profile.js';
import { t } from '../i18n/index.js';

// One button per runway configuration of the airport profile (EDDF: 25 / 07).
const CONFIGS = airport().runways.configs.map((c) => c.id);

// Global/shared (see useAuroraSocket's runwayConfig + server.js) - a short row
// of buttons needs no popover at all, so it's trivially flat already.
export default function RunwayConfigToggle({ value, onChange }) {
  return (
    <div className="flex border border-radar-line">
      {CONFIGS.map((cfg) => (
        <button
          key={cfg}
          onClick={() => onChange(cfg)}
          className={`h-8 px-3 font-mono text-xs font-bold tracking-wide ${
            value === cfg ? 'bg-radar-amber-solid text-black' : 'bg-radar-inset text-radar-amber active:bg-radar-amber/10'
          }`}
        >
          {t('RWY')} {cfg}
        </button>
      ))}
    </div>
  );
}
