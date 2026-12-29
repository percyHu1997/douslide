// Install in the capture phase before the site's player code runs.
let guardHoldMenu = () => false;
for (const name of [
  'pointerdown',
  'pointerup',
  'mousedown',
  'mouseup',
  'auxclick',
  'contextmenu',
  'click',
]) {
  window.addEventListener(
    name,
    (e) => {
      if (name !== 'contextmenu' && e.button !== 2 && !(e.ctrlKey && e.button === 0)) return;
      if (!guardHoldMenu(e)) return;
      if (e.cancelable) e.preventDefault();
      e.stopImmediatePropagation();
    },
    { capture: true, passive: false },
  );
}
// Track an active scrub even when the pointer leaves the track or the
// underlying player takes pointer capture.
let trackSeek = () => false;
for (const name of [
  'pointermove',
  'pointerup',
  'pointercancel',
  'mousemove',
  'mouseup',
  'touchstart',
  'touchmove',
  'wheel',
  'touchend',
  'touchcancel',
]) {
  window.addEventListener(
    name,
    (e) => {
      if (!trackSeek(e)) return;
      if (e.cancelable) e.preventDefault();
      e.stopImmediatePropagation();
    },
    { capture: true, passive: false },
  );
}
let routeGesture = () => false;
for (const name of ['wheel', 'touchstart', 'touchmove', 'touchend', 'touchcancel']) {
  window.addEventListener(
    name,
    (e) => {
      if (!routeGesture(e)) return;
      if (e.cancelable) e.preventDefault();
      e.stopImmediatePropagation();
    },
    { capture: true, passive: false },
  );
}
