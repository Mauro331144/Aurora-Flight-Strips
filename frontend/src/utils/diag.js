
import { t } from '../i18n/index.js';
// Diagnostics tab of the settings menu: ages of the server's timestamps.
// diag.now is SERVER time at the moment of the push, diag.receivedAt this
// device's clock when it arrived - so an age is server-side (no clock skew
// between iPad and PC) and keeps counting up between two pushes.
export function ageMs(timestamp, diag, localNow = Date.now()) {
  if (!timestamp || !diag) return null;
  return Math.max(0, diag.now - timestamp + (localNow - diag.receivedAt));
}

// "<1 s", "12 s", "3 min 05 s", "2 h 10 min"; no timestamp = never.
export function ageText(ms) {
  if (ms === null || ms === undefined) return t('never');
  const s = Math.round(ms / 1000);
  if (ms < 1000) return '<1 s';
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
  return `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')} min`;
}

// 'ok' until warnMs, 'warn' until badMs, then 'bad'; 'none' without a value.
export function ageLevel(ms, warnMs, badMs) {
  if (ms === null || ms === undefined) return 'none';
  return ms < warnMs ? 'ok' : ms < badMs ? 'warn' : 'bad';
}
