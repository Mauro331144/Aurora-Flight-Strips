import { useSetting } from '../settings/store.js';
import { formatWind } from '../utils/metar.js';
import { formatRunwayWind, TAIL_CAUTION_KT, TAIL_LIMIT_KT } from '../utils/windComponents.js';

import { t } from '../i18n/index.js';
// Wind components per runway for the header's slim bar (utils/windComponents.js):
// the active direction (25 or 07, the shared Betriebsrichtung) and runway 18,
// head/tail and cross wind in knots, a value in brackets is the gust. The tooltip
// has all three directions. Runway 18's tailwind is judged: from 10.0 kt yellow,
// from 15.0 kt red - and then a warning of its own, which the switch (settings,
// KOPFZEILE) does not hide.
const SEVERITY_CLASS = {
  caution: 'border border-yellow-500 bg-yellow-950/60 px-1.5 text-yellow-300',
  limit: 'border border-red-600 bg-red-950 px-1.5 text-red-300',
};

function Chip({ label, text, severity }) {
  return (
    <span className={`flex flex-shrink-0 items-baseline gap-1.5 ${severity ? SEVERITY_CLASS[severity] : ''}`}>
      <span className={`text-[10px] font-bold tracking-widest ${severity ? '' : 'text-neutral-500'}`}>{label}</span>
      <span className={severity ? '' : 'text-neutral-100'}>{text}</span>
    </span>
  );
}

const pad3 = (n) => String(n).padStart(3, '0');

function tooltip(report) {
  const lines = report.all.map(
    (rw) => `RWY ${rw.runway} (${pad3(rw.heading)}°): ${formatRunwayWind(rw, 1)}`
  );
  return [
    t('Wind from the METAR: {wind}', {
      wind: formatWind({ dir: report.wind.dir, speed: Math.round(report.wind.speed), gust: report.wind.gust && Math.round(report.wind.gust), unit: 'KT' }),
    }),
    ...lines,
    t('HW headwind · TW tailwind · XW crosswind (R from the right, L from the left) · brackets: gusts'),
    ...(report.rwy18
      ? [t('Runway {runway}: tailwind from {caution} kt yellow, from {limit} kt red (gusts count).', {
          runway: report.rwy18.runway,
          caution: TAIL_CAUTION_KT.toFixed(1),
          limit: TAIL_LIMIT_KT.toFixed(1),
        })]
      : []),
  ].join('\n');
}

export default function WindComponents({ report, runwayConfig }) {
  const show = useSetting((s) => s.header.windComponents);
  if (!report) return null;
  return (
    <>
      {show && (
        <div className="flex flex-wrap items-baseline gap-x-4 font-mono text-xs" title={tooltip(report)}>
          {report.active && <Chip label={`RWY ${runwayConfig}`} text={formatRunwayWind(report.active)} />}
          {report.rwy18 && <Chip label={`RWY ${report.rwy18.runway}`} text={formatRunwayWind(report.rwy18, 1)} severity={report.severity18} />}
        </div>
      )}
      {report.avoidRwy18 && (
        <span
          className="flex-shrink-0 animate-pulse border border-red-600 bg-red-950 px-2 py-0.5 font-mono text-[11px] font-bold tracking-wide text-red-300"
          title={t('Tailwind on runway {runway} has reached the limit: its SIDs are at the bottom of the SID suggestion, the alternatives of the other runways at the top.', { runway: report.rwy18.runway })}
        >
          ⚠ RWY {report.rwy18.runway} {t('TAILWIND')} {report.tail18.toFixed(1)} KT
        </span>
      )}
    </>
  );
}
