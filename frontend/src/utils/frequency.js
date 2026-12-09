// Neighbor-station frequencies reach the UI as "XXX.XXX" strings: Aurora's
// #ATC/#ATCT values are decoded server-side (protocol.js's parseFrequency -
// real Aurora sends IVAO's FSD encoding, "25750" for 125.750, which this
// formatter's old purely positional reading turned into "257.500"), and the
// Whazzup tracker/chart values already come formatted. What's left here is
// only the display guard: strip everything but digits, first 3 = MHz, next up
// to 3 = kHz, right-padded with zeros - idempotent on an already-formatted
// "125.750", and '' for anything that isn't a frequency at all.
export function formatFrequency(raw) {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (digits.length < 3) return '';
  const whole = digits.slice(0, 3);
  const decimals = digits.slice(3, 6).padEnd(3, '0');
  return `${whole}.${decimals}`;
}
