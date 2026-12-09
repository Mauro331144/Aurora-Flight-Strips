
import { t } from '../../i18n/index.js';

// Always visible on every strip, both directions. Purely local state
// (strip.emergency / emergencyData - see EmergencyModal.jsx) - Aurora has no
// emergency-flag command; this only affects how this tool displays/sorts the
// strip and what "Notify Adjacent Sectors" sends as free text.
export default function EmergencyButton({ active, onClick }) {
  return (
    <button
      className={`h-8 flex-shrink-0 border px-2 font-mono text-[11px] font-bold tracking-widest ${
        active
          ? 'animate-pulse border-red-500 bg-red-600 text-white'
          : 'border-red-800 text-red-500 active:bg-red-950'
      }`}
      onClick={onClick}
      title={t('Emergency')}
    >
      EMERG
    </button>
  );
}
