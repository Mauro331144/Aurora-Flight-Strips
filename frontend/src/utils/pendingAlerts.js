// What is still waiting for an answer, per alert kind. With "Wiederholen bis
// quittiert" switched on (settings, tab WARNUNGEN & TON) the tone is played
// again every N seconds for as long as the matching entry is true here - the
// first tone stays the event-driven one in App.jsx.
//
// - emergency: a flagged strip this device has not acknowledged yet (opening
//   the strip's emergency box, or the banner's QUITTIEREN). Per device on
//   purpose: the controller who flagged it already knows, the others have to
//   take notice themselves.
// - crossing: Apron's REQ CROSS that Tower has not answered (tower seats only,
//   like the chime itself) - answering IS the acknowledgement.
// - baylist: an incoming Baylist offer for a strip that has no answer yet
//   (approach seats only, like the ping) - the same condition under which
//   BaylistCoordControl still shows its ACC/REJ/ADJ box.
export function pendingAlerts({ strips, baylist, myGroup, ackedEmergencies }) {
  return {
    emergency: strips.some((s) => s.emergency && !ackedEmergencies.has(s.callsign)),
    crossing: myGroup === 'tower' && strips.some((s) => s.crossingStatus === 'requested'),
    baylist:
      myGroup === 'approach' &&
      (baylist || []).some((b) => {
        const strip = strips.find((s) => s.callsign === b.callsign);
        return Boolean(strip) && !strip.baylistStatus;
      }),
  };
}

// Emergencies a device has acknowledged stop mattering once the flag is gone -
// forgetting them lets the same strip alarm again if it is flagged a second time.
export function pruneAcks(acked, strips) {
  const flagged = new Set(strips.filter((s) => s.emergency).map((s) => s.callsign));
  const kept = [...acked].filter((cs) => flagged.has(cs));
  return kept.length === acked.size ? acked : new Set(kept);
}
