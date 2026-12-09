// The iPad home-screen app lays the page UNDER a translucent top bar (clock,
// battery - Liquid Glass), and that bar covers more than iOS says: the controller's
// iPad (iPadOS 27, Safari 27.2) reports env(safe-area-inset-top) = 32 px, yet the
// header was still partly hidden - the real value is between 40 and 48 px (his
// reading). The page therefore keeps a MINIMUM spacing at the top (CSS:
// --top-inset, styles/index.css):
//   'auto'  48 px in the iOS home-screen app, nothing elsewhere (a desktop browser
//           or an installed desktop app has no such bar)
//   number  exactly that minimum - the calibration knob if 'auto' is not right for
//           a device (settings menu, ANSICHT; first section there in the iPad app)
export const IOS_APP_TOP_PX = 48;

export const minTopInset = (setting, iosStandalone) =>
  typeof setting === 'number' ? setting : iosStandalone ? IOS_APP_TOP_PX : 0;

// iPhone, iPad - and an iPad that calls itself a Mac (iPadOS' desktop-class Safari:
// platform "MacIntel", but with a touch screen).
export const isIos = () =>
  typeof navigator !== 'undefined' &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

export const displayModeStandalone = () =>
  typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches;

// The home-screen app. navigator.standalone exists, and is true, only there; newer
// iPadOS also reports it through the display-mode media query (the manifest says
// "standalone"), so either counts - but the media query alone only on iOS, because a
// desktop app installed from Chrome matches it too and has its own title bar.
export const isIosStandalone = () =>
  typeof navigator !== 'undefined' && (navigator.standalone === true || (isIos() && displayModeStandalone()));

// What the device reports as env(safe-area-inset-top), in px. CSS env() cannot be
// read from JS directly - a hidden probe element carries it as padding.
export function measureSafeTop() {
  if (typeof document === 'undefined') return 0;
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;top:0;left:0;visibility:hidden;padding-top:env(safe-area-inset-top, 0px)';
  document.body.appendChild(probe);
  const px = parseFloat(getComputedStyle(probe).paddingTop) || 0;
  probe.remove();
  return px;
}
