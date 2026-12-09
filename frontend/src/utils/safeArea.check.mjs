// `node frontend/src/utils/safeArea.check.mjs` - the minimum top spacing per setting and device, and what counts as
// the iPad home-screen app. Not imported by the app.
import assert from 'node:assert/strict';
import { minTopInset, IOS_APP_TOP_PX, isIosStandalone } from './safeArea.js';

assert.equal(IOS_APP_TOP_PX, 48, 'the top bar of the controller\'s iPad covers 40-48 px although iOS reports 32');
assert.equal(minTopInset('auto', true), 48, 'iOS home-screen app: keep the top bar free');
assert.equal(minTopInset('auto', false), 0, 'browser tab, desktop: nothing to keep free');
for (const standalone of [true, false]) {
  assert.equal(minTopInset(40, standalone), 40, 'a chosen value is the minimum everywhere');
  assert.equal(minTopInset(0, standalone), 0, '0 really means 0, also in the iOS app');
}

// What counts as the home-screen app: navigator.standalone, or - on iOS only - the display-mode media query.
const realNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
const device = (navigatorValue, displayModeMatches) => {
  Object.defineProperty(globalThis, 'navigator', { value: navigatorValue, configurable: true, writable: true });
  globalThis.matchMedia = displayModeMatches === undefined ? undefined : () => ({ matches: displayModeMatches });
  return isIosStandalone();
};
const IPAD = { userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)', platform: 'iPad', maxTouchPoints: 5 };
const IPAD_AS_MAC = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 5 };
try {
  assert.equal(device({ ...IPAD, standalone: true }, undefined), true, 'classic: navigator.standalone');
  assert.equal(device({ ...IPAD, standalone: false }, false), false, 'iPad in a Safari tab');
  assert.equal(device(IPAD, true), true, 'iPad app that only the display-mode query reports');
  assert.equal(device(IPAD_AS_MAC, true), true, 'iPadOS desktop-class Safari: a Mac with a touch screen');
  assert.equal(device({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', platform: 'Win32', maxTouchPoints: 0 }, true), false, 'a desktop PWA has its own title bar');
  assert.equal(device({ ...IPAD_AS_MAC, maxTouchPoints: 0 }, true), false, 'a real Mac is no iPad');
  assert.equal(device({ userAgent: 'Node.js' }, undefined), false, 'no media query at all');
} finally {
  Object.defineProperty(globalThis, 'navigator', realNavigator);
  delete globalThis.matchMedia;
}

console.log('safeArea.check.mjs: ok');
