
import { t } from '../../i18n/index.js';

// QDM/distance tool: tap this on any two different strips to start a live
// distance+bearing readout between them (see QdmBanner.jsx). Purely a
// measurement aid - no Aurora command, no patchLocal, nothing broadcast to
// other devices; the selected pair is local React state in App.jsx, same
// treatment as the Locate button.
export default function QdmButton({ active, onClick }) {
  return (
    <button
      className={`flex h-5 w-5 flex-shrink-0 items-center justify-center border text-[11px] leading-none ${
        active
          ? 'border-radar-amber bg-radar-amber-solid text-black'
          : 'border-radar-line text-neutral-500 active:bg-radar-hover'
      }`}
      onClick={onClick}
      title={t('Measure the QDM/distance to a second aircraft')}
    >
      ⚓
    </button>
  );
}
