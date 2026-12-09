// "ssrLabel" is the squawk the controller assigned, "ssrSet" the code the
// aircraft is transmitting right now (Traffic Position Record fields 8 and 7).
// A deviation only exists when both are known and differ - compared as 4-digit
// codes, so "123" and "0123" are the same squawk.
const code = (v) => String(v).padStart(4, '0');

export function squawkMismatch(assigned, live) {
  return Boolean(assigned) && Boolean(live) && code(assigned) !== code(live);
}
