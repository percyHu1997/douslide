// Install at document_start. Bind the actual handlers once the player UI is ready.
let gestureRecorder = null;
let guardHoldMenu = () => false;
let routeControl = () => false;
let trackSeek = () => false;
let routeGesture = () => false;
const pressHandlers = Object.create(null);

const detachInputs = (() => {
  const secondary = new Set([
    'pointerdown',
    'pointerup',
    'mousedown',
    'mouseup',
    'auxclick',
    'contextmenu',
    'click',
  ]);
  const gesture = new Set(['wheel', 'touchstart', 'touchmove', 'touchend', 'touchcancel']);
  const seek = new Set([
    ...gesture,
    'pointerdown',
    'click',
    'pointermove',
    'pointerup',
    'pointercancel',
    'mousemove',
    'mouseup',
  ]);
  const types = new Set([
    ...secondary,
    ...seek,
    'lostpointercapture',
    'pointerover',
    'pointerout',
    'pointerleave',
    'mouseout',
    'mouseleave',
  ]);
  function dispatch(e) {
    const type = e.type;
    const menu =
      secondary.has(type) &&
      (type === 'contextmenu' || e.button === 2 || (e.ctrlKey && e.button === 0));
    // A captured drag owns its remaining events even outside the original track.
    // Multi-touch and wheel handling precede the single-finger recognizer.
    const row = gestureRecorder?.input(e);
    const route = routeControl(e)
      ? 'controls'
      : menu && guardHoldMenu(e)
        ? 'hold'
        : seek.has(type) && trackSeek(e)
          ? 'seek'
          : gesture.has(type) && routeGesture(e)
            ? 'gesture'
            : null;
    if (row) row.route = route || (pressHandlers[type] ? 'press' : 'pass');
    if (route) {
      if (e.cancelable) e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    pressHandlers[type]?.(e);
  }
  for (const type of types)
    window.addEventListener(type, dispatch, { capture: true, passive: false });
  return () => {
    for (const type of types) window.removeEventListener(type, dispatch, true);
  };
})();

// The extension and userscript have separate JS worlds but share the DOM.
// This marker is independent of the user's gesture toggle and live-room mode.
function claimPlayer(root) {
  if (root.hasAttribute('data-douslide-mounted') || root.hasAttribute('data-douslide-script')) {
    detachInputs();
    return false;
  }
  root.setAttribute('data-douslide-mounted', '');
  return true;
}
