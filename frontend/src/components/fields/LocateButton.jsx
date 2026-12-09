import { useState } from 'react';

import { t } from '../../i18n/index.js';
// Crosshair icon - centers/selects the aircraft on Aurora's own radar screen
// (#ZSTR). Pure side effect on the controller's desktop, no strip data changes.
export default function LocateButton({ onLocate }) {
  const [pending, setPending] = useState(false);

  function handleClick() {
    setPending(true);
    onLocate();
    setTimeout(() => setPending(false), 500);
  }

  return (
    <button
      className={`flex h-8 w-8 items-center justify-center rounded-none border border-radar-line text-radar-green ${
        pending ? 'opacity-50' : 'active:bg-radar-green/10'
      }`}
      onClick={handleClick}
      title={t('Show on radar')}
      aria-label={t('Show on radar')}
    >
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="12" cy="12" r="7" />
        <line x1="12" y1="1" x2="12" y2="5" />
        <line x1="12" y1="19" x2="12" y2="23" />
        <line x1="1" y1="12" x2="5" y2="12" />
        <line x1="19" y1="12" x2="23" y2="12" />
      </svg>
    </button>
  );
}
