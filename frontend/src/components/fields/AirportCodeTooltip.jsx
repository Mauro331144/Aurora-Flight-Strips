import { useEffect, useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { knownAirportName, lookupAirportName } from '../../constants/airportNames.js';
import { t } from '../../i18n/index.js';

const AUTO_CLOSE_MS = 3500;

// Destination-code decoder for outbound strips (per the brief: only the
// outbound "Zielflughafen" is in scope, not the inbound origin side). Built
// on @radix-ui/react-popover instead of a hand-rolled ref/getBoundingClientRect/
// document-pointerdown-listener construct: Radix's DismissableLayer already
// handles outside-click/Escape dismissal and its Popper-based positioning
// already handles viewport-edge collision, both of which the previous
// custom version had to (and didn't fully) do by hand. Controlled (open/
// onOpenChange) rather than letting Radix own the open state entirely,
// purely so the original 3-4s auto-close timeout from the brief can still
// sit on top of Radix's own dismissal logic instead of being lost.
//
// "EDDM - Munich": the curated names (constants/airportNames.js) win;
// a code that table lacks is asked from the connector when the chip opens
// ("LPFR - Faro (Portugal)", `lookup` = actions.lookupAirport) - "Unknown
// Airport" only if that does not know it either.
export default function AirportCodeTooltip({ icao, lookup }) {
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState(undefined); // undefined: still asking, null: nobody knows it
  const curated = knownAirportName(icao);

  useEffect(() => {
    if (!open || curated || !lookup) return undefined;
    let current = true;
    setFound(undefined);
    lookupAirportName(icao, lookup).then(
      (name) => current && setFound(name),
      () => current && setFound(null)
    );
    return () => {
      current = false;
    };
  }, [open, icao, curated, lookup]);

  useEffect(() => {
    if (!open) return undefined;
    const closeTimer = setTimeout(() => setOpen(false), AUTO_CLOSE_MS);
    return () => clearTimeout(closeTimer);
  }, [open]);

  if (!icao) {
    return <span className="flex-shrink-0 font-mono text-[11px] text-neutral-400">----</span>;
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger className="flex-shrink-0 font-mono text-[11px] text-neutral-400 underline decoration-dotted decoration-neutral-600 underline-offset-2 active:text-radar-cyan">
        {icao}
      </Popover.Trigger>

      {/* Fixed dark chip regardless of light/dark mode, and actually rounded
          (not rounded-none) - both deliberate, scoped exceptions to this
          app's usual theme-token/no-rounded-corners rules (see
          styles/index.css), same kind of one-off as FlightLevelPicker's
          circular pie menu. A native-tooltip-style chip reads as "subtle" by
          looking different from this app's own square radar-panel pickers,
          not by matching them. */}
      <Popover.Portal>
        <Popover.Content
          side="top"
          sideOffset={6}
          className="z-50 whitespace-nowrap bg-gray-800 px-2.5 py-1.5 text-xs text-white shadow-md outline-none"
          style={{ borderRadius: '6px' }}
        >
          {icao} - {curated ?? (lookup && found === undefined ? '…' : found || t('Unknown Airport'))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
