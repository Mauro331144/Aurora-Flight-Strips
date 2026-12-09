import { useState } from 'react';
import FlatDropdown from './FlatDropdown.jsx';

import { t } from '../../i18n/index.js';
const REASONS = ['IFR Clearance', 'Startup', 'Pushback', 'Taxi', 'Other'];
// The queue stores the English reason (shared by all clients); each client shows it in its own language.
export const reasonLabel = (reason) => (reason === 'Other' ? t('Other') : reason);

// Pushes this strip's callsign into the shared Standby Queue with a reason -
// see StandbyQueuePanel.jsx, which looks the callsign back up in the normal
// strips list rather than storing a real duplicate record (Aurora strips are
// keyed by callsign, so a literal second copy isn't representable - the
// Queue is a tagged reference onto the same strip data instead).
export default function StandbyButton({ queued, onAdd, onRemove }) {
  const [open, setOpen] = useState(false);

  if (queued) {
    return (
      <button
        className="h-8 flex-shrink-0 border border-radar-amber bg-radar-amber/10 px-2 font-mono text-[11px] font-bold tracking-wide text-radar-amber active:bg-radar-amber/20"
        onClick={onRemove}
        title={t('Remove from the standby queue')}
      >
        IN QUEUE
      </button>
    );
  }

  return (
    <>
      <button
        className="h-8 flex-shrink-0 border border-radar-line px-2 font-mono text-[11px] font-bold tracking-wide text-neutral-400 active:bg-radar-hover"
        onClick={() => setOpen(true)}
        title={t('Add to the standby queue')}
      >
        → QUEUE
      </button>
      {open && (
        <FlatDropdown
          options={REASONS}
          formatLabel={reasonLabel}
          activeValue={null}
          onSelect={(reason) => {
            onAdd(reason);
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
