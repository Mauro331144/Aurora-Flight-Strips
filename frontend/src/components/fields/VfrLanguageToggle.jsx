
import { t } from '../../i18n/index.js';

// Purely local note (like VfrIfrToggle) - which language a VFR pilot is
// actually transmitting in, so a controller handing off or coordinating
// doesn't have to rediscover it by ear first. Never sent to Aurora.
export default function VfrLanguageToggle({ strip, onPatch }) {
  const lang = strip.vfrLanguage || 'DE';

  return (
    <button
      onClick={() => onPatch({ vfrLanguage: lang === 'DE' ? 'EN' : 'DE' })}
      className="h-8 flex-shrink-0 border border-radar-line px-2 font-mono text-[11px] font-bold tracking-wide text-neutral-400 active:bg-radar-hover"
      title={t('Radio language of the pilot (VFR) - a local note only, not synchronised with Aurora')}
    >
      🗣 {lang}
    </button>
  );
}
