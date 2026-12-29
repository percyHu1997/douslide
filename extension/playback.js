// The feed can reuse a <video> for a new source. Only undo changes we still
// own, including when the site or the viewer has adjusted playback speed.
function applySpeed(v, rate) {
  const change = { v, src: v.currentSrc, old: v.playbackRate, rate };
  v.playbackRate = rate;
  return change;
}

function ownsSpeed(change) {
  return !!change && change.v.currentSrc === change.src && change.v.playbackRate === change.rate;
}

function restoreSpeed(change) {
  if (ownsSpeed(change)) change.v.playbackRate = change.old;
}

// Only the website's page-mode control is eligible. A neighbouring player
// or the browser fullscreen control must never receive the startup click.
const webFullSelector = [
  '[data-e2e="xgplayer-page-full-screen"]',
  '.xgplayer-page-full-screen',
  '.douyin-player-page-full-screen',
  '.xgplayer-cssfullscreen',
  'xg-cssfullscreen',
  '[aria-label="网页全屏"]',
  '[title="网页全屏"]',
].join(',');

function enterWebFullscreen(scope) {
  if (document.fullscreenElement) return true;
  if (!scope) return false;
  const active = '[class*="isCssFullScreen"],.xgplayer-is-cssfullscreen,.xgplayer-css-fullscreen';
  if (scope.closest(active)) return true;
  const control = scope.querySelector(webFullSelector);
  if (!control || control.matches(':disabled,[aria-disabled="true"]')) return false;
  const label = [control.getAttribute('aria-label'), control.title, control.textContent].join(' ');
  if (
    control.closest(active) ||
    control.getAttribute('aria-pressed') === 'true' ||
    /退出网页全屏|取消网页全屏/.test(label)
  )
    return true;
  const icon = control.querySelector('.xgplayer-icon,.douyin-player-icon');
  const target = typeof icon?.click === 'function' ? icon : control;
  if (typeof target.click !== 'function') return false;
  target.click();
  return true;
}
