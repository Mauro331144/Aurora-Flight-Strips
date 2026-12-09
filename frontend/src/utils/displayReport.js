import { measureSafeTop, isIos, isIosStandalone, displayModeStandalone } from './safeArea.js';
import { getSettings } from '../settings/store.js';

// What this device does with the top of the page, as plain numbers: sent to the
// connector (socket 'client:display', App.jsx) so a layout problem on the iPad -
// the title bar under the status bar - can be read from the PC
// (GET /api/displays) instead of guessed. Where things sit is measured with
// getBoundingClientRect: a static element, the header and a probe that is
// `position: fixed; top: 0` should all agree - if they do not, the device offsets
// one of them.
export function displayReport() {
  const top = (el) => (el ? Math.round(el.getBoundingClientRect().top * 10) / 10 : null);
  const root = document.querySelector('[data-app-root]');
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;visibility:hidden';
  document.body.appendChild(probe);
  const fixedProbe = top(probe);
  probe.remove();
  const style = getComputedStyle(document.documentElement);
  const vv = window.visualViewport;
  return {
    ua: navigator.userAgent,
    platform: navigator.platform,
    touchPoints: navigator.maxTouchPoints,
    ios: isIos(),
    standalone: navigator.standalone ?? null,
    displayMode: displayModeStandalone(),
    iosStandalone: isIosStandalone(),
    safeTop: measureSafeTop(),
    minTop: style.getPropertyValue('--min-top').trim(),
    topInsetVar: style.getPropertyValue('--top-inset').trim(),
    topInsetSetting: getSettings().view.topInset,
    rootPaddingTop: root ? getComputedStyle(root).paddingTop : null,
    top: {
      html: top(document.documentElement),
      body: top(document.body),
      root: top(root),
      header: top(document.querySelector('header')),
      bar: top(document.querySelector('header > div')),
      fixedProbe,
    },
    scroll: { y: window.scrollY, page: window.pageYOffset, element: document.scrollingElement ? document.scrollingElement.scrollTop : null },
    viewport: {
      inner: [window.innerWidth, window.innerHeight],
      outer: [window.outerWidth, window.outerHeight],
      screen: [screen.width, screen.height],
      avail: [screen.availWidth, screen.availHeight],
      dpr: window.devicePixelRatio,
      visual: vv ? { width: vv.width, height: vv.height, offsetTop: vv.offsetTop, pageTop: vv.pageTop, scale: vv.scale } : null,
      orientation: screen.orientation ? screen.orientation.type : null,
    },
    build: typeof __BUILD_TIME__ !== 'undefined' ? __BUILD_TIME__ : null,
  };
}
