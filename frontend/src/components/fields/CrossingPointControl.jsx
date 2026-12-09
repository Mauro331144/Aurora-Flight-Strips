import { useState } from 'react';
import FlatDropdown from './FlatDropdown.jsx';
import { crossingPointsForConfig } from '../../constants/eddfProcedures.js';

import { t } from '../../i18n/index.js';
// Apron<->Tower coordination for Centerbahn crossings. Purely local state
// (patchLocal: crossingPoint, crossingStatus) - Aurora has no such concept.
// strip.apronArea ('nord'/'sued') comes from GateListParser.apronAreaForGate
// once a gate has been assigned (see GateField) - shown here as a hint, but
// the crossing *point* itself (which of T/M8/M30/Y is "correct" for Nord vs
// Süd) isn't picked automatically: neither source document states that
// mapping, so guessing it would be fabricating data. Apron still picks the
// point manually, now with the area labeled for context.
//
// effectiveGroups (top-down, see constants/topDown.js): when one seat has
// absorbed BOTH Apron and Tower (nobody separately staffing either), the
// normal request/approve dance has nobody on the other end to coordinate
// with - selfCoordinating below collapses it to a single direct point-picker
// instead of showing a confusing self-addressed request.
// data-unlocked on both roots: stays usable on a strip that is not mine - Apron requests a crossing from Tower while Tower still
// has the aircraft assumed (StripAssignmentRow locks everything else of such a strip).
export default function CrossingPointControl({ strip, effectiveGroups, runwayConfig, onSetPoint, onRequest, onRespond, onOverride }) {
  const [open, setOpen] = useState(false);
  const [overrideOpen, setOverrideOpen] = useState(false);
  const hasApron = effectiveGroups.has('apron');
  const hasTower = effectiveGroups.has('tower');
  const selfCoordinating = hasApron && hasTower;
  const isApron = hasApron && !selfCoordinating;
  const isTower = hasTower && !selfCoordinating;
  const status = strip.crossingStatus;
  const point = strip.crossingPoint;

  if (!hasApron && !hasTower) return null;
  // An airport profile without crossing points for this runway configuration has nothing to coordinate.
  if (crossingPointsForConfig(runwayConfig).length === 0) return null;

  if (selfCoordinating) {
    return (
      <div data-unlocked className="flex items-center gap-1">
        <span className="text-[10px] font-bold tracking-widest text-neutral-500">XING</span>
        {strip.apronArea && (
          <span className="font-mono text-[10px] font-bold text-neutral-500" title={t('Derived from the assigned gate')}>
            ({strip.apronArea === 'sued' ? 'S' : 'N'})
          </span>
        )}
        <button
          className="h-8 min-w-[52px] rounded-none border border-radar-cyan bg-radar-inset px-2 font-mono text-xs font-bold text-radar-cyan active:bg-radar-cyan/10"
          onClick={() => setOpen(true)}
          title={t('Apron and Tower are combined at your seat - set the point directly, no request needed')}
        >
          {point || '---'}
        </button>
        {open && (
          <FlatDropdown
            options={crossingPointsForConfig(runwayConfig)}
            activeValue={point}
            onSelect={(v) => {
              onSetPoint(v);
              setOpen(false);
            }}
            onClose={() => setOpen(false)}
          />
        )}
      </div>
    );
  }

  return (
    <div data-unlocked className="flex items-center gap-1">
      <span className="text-[10px] font-bold tracking-widest text-neutral-500">XING</span>
      {strip.apronArea && (
        <span
          className="font-mono text-[10px] font-bold text-neutral-500"
          title={t('Derived from the assigned gate')}
        >
          ({strip.apronArea === 'sued' ? 'S' : 'N'})
        </span>
      )}

      {isApron && (
        <>
          <button
            className="h-8 min-w-[52px] rounded-none border border-radar-cyan bg-radar-inset px-2 font-mono text-xs font-bold text-radar-cyan active:bg-radar-cyan/10"
            onClick={() => setOpen(true)}
          >
            {point || '---'}
          </button>
          <button
            disabled={!point || status === 'requested'}
            onClick={onRequest}
            className={`h-8 rounded-none border px-2 font-mono text-[11px] font-bold tracking-wide ${
              status === 'requested'
                ? 'animate-pulse border-radar-amber text-radar-amber'
                : status === 'approved'
                ? 'border-radar-green text-radar-green'
                : point
                ? 'border-radar-cyan text-radar-cyan active:bg-radar-cyan/10'
                : 'border-neutral-800 text-neutral-700'
            }`}
          >
            {status === 'requested' ? t('REQUESTED') : status === 'approved' ? 'OK' : 'REQ CROSS'}
          </button>
        </>
      )}

      {isTower && (
        <>
          <span className="font-mono text-xs font-bold text-radar-cyan">{point || '---'}</span>
          {status === 'requested' && (
            <>
              {/* Deliberately no plain "reject" option: GND has no real
                  alternative here in practice, so Tower is forced to a
                  concrete decision - either accept exactly what was
                  requested, or hand back a specific alternative point (which
                  itself becomes GND's final clearance, see onOverride). */}
              <span className="animate-pulse font-mono text-[11px] font-bold text-radar-amber">{t('REQUEST!')}</span>
              <button
                className="h-8 rounded-none border border-radar-green bg-radar-green/20 px-2 font-mono text-[11px] font-bold text-radar-green active:bg-radar-green/30"
                onClick={() => onRespond('approved')}
                title={t('Approve exactly the requested point ({point})', { point: point || '---' })}
              >
                ACCEPT
              </button>
              <button
                className="h-8 rounded-none border border-radar-amber px-2 font-mono text-[11px] font-bold text-radar-amber active:bg-radar-amber/10"
                onClick={() => setOverrideOpen(true)}
                title={t('Assign an alternative crossing point as the final clearance')}
              >
                ALTERNATIVE
              </button>
              {overrideOpen && (
                <FlatDropdown
                  options={crossingPointsForConfig(runwayConfig)}
                  activeValue={point}
                  onSelect={(v) => {
                    onOverride(v);
                    setOverrideOpen(false);
                  }}
                  onClose={() => setOverrideOpen(false)}
                />
              )}
            </>
          )}
        </>
      )}

      {open && (
        <FlatDropdown
          options={crossingPointsForConfig(runwayConfig)}
          activeValue={point}
          onSelect={(v) => {
            onSetPoint(v);
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}
