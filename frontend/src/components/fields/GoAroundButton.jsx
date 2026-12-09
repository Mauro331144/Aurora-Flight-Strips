// Inbound-only (see FlightStrip.jsx). Red outline rather than EMERG's filled/
// pulsing red - clearly "high alert" without diluting the Notfall signal
// EMERG already owns, per the brief's own "deutlich sichtbar, aber
// iCAS-konform" (not just reusing the loudest existing style wholesale).
export default function GoAroundButton({ onClick }) {
  return (
    <button
      className="h-8 flex-shrink-0 border-2 border-red-500 px-2 font-mono text-[11px] font-bold tracking-widest text-red-500 active:bg-red-950"
      onClick={onClick}
      title="Missed Approach / Go-Around"
    >
      GO AROUND
    </button>
  );
}
