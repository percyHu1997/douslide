// Hand off each vertical gesture to the page exactly once. A second gesture
// can arrive before the first video changes or while the slide is animating.
// Wait only for evidence of that transition, with one pending slot.
function createVideoTurns({ activeVideo, find, active, list, enabled, sendKey, trace, recorder }) {
  let previous = null;
  let timer, waiting;
  function cancel() {
    clearTimeout(timer);
    waiting?.drop('cancelled');
    waiting = null;
    previous = null;
  }
  function moving(node) {
    if (!node) return false;
    if (node.getAttribute?.('aria-busy') === 'true') return true;
    return node.getAnimations?.().some((animation) => {
      if (animation.playState !== 'running') return false;
      const effect = animation.effect;
      if (effect?.getComputedTiming().endTime > 1200) return false;
      return (
        animation.transitionProperty === 'transform' ||
        animation.transitionProperty === 'translate' ||
        effect?.getKeyframes().some((frame) => frame.transform || frame.translate)
      );
    });
  }
  function request(dir, target) {
    clearTimeout(timer);
    waiting?.drop('superseded');
    const probe = (waiting = recorder?.()?.request(dir));
    const start = performance.now();
    const label = dir === 'next' ? '下一条' : '上一条';
    let blockedOn;
    let retryUntil = 0;
    function deliver() {
      const now = performance.now();
      if (!enabled() || now - start > 760) {
        probe?.drop(now - start > 760 ? 'timeout' : 'disabled');
        waiting = null;
        cancel();
        trace('翻页', '已取消等待');
        return;
      }
      const video = activeVideo();
      const card = video?.closest(active) || find(active);
      const feed = card?.closest?.(list + ',.swiper-wrapper,.dySwiper-wrapper');
      const src = video?.currentSrc;
      // If the site advanced on its own while its arrow was unavailable,
      // the queued gesture must not advance the newly visible video again.
      if (
        blockedOn &&
        ((blockedOn.video && video && blockedOn.video !== video) ||
          (blockedOn.card && card && blockedOn.card !== card) ||
          (blockedOn.src && src && blockedOn.src !== src))
      ) {
        probe?.drop('page-changed');
        waiting = null;
        previous = null;
        trace('翻页', '网页已换片');
        return;
      }
      const sameMedia =
        previous && previous.video === video && previous.src === src && previous.card === card;
      const age = sameMedia ? now - previous.at : Infinity;
      const waitingForMedia = age < 540;
      // A second same-direction swipe on a stalled card is often a retry.
      // Give the original click a short chance to finish. If it does, the
      // blockedOn check above consumes the retry instead of skipping a card.
      // A normal, fast second swipe still follows the first completed turn.
      if (
        !retryUntil &&
        !waitingForMedia &&
        age < 1400 &&
        previous.dir === dir &&
        (video || card)
      ) {
        retryUntil = Math.min(now + 240, start + 690);
      }
      const selector = '[data-e2e="video-switch-' + dir + '-arrow"]';
      // The buttons may be recreated as the slide settles. Resolve again on
      // every attempt, preferring the active card over cached neighbours.
      const arrow = (card && find(selector, card)) || find(selector);
      const reason = waitingForMedia
        ? 'same-media'
        : now < retryUntil
          ? 'retry-check'
          : arrow?.disabled || arrow?.getAttribute?.('aria-disabled') === 'true'
            ? 'arrow-disabled'
            : moving(card) || moving(feed)
              ? 'animation'
              : null;
      if (reason) {
        // A previous command still in flight is a separate gesture. Let it
        // finish before anchoring this one to the card blocked by the UI.
        if (!waitingForMedia) blockedOn ??= { video, card, src };
        probe?.wait(reason);
        trace('翻页', '等待' + label);
        timer = setTimeout(deliver, 32);
        return;
      }
      waiting = null;
      probe?.send(typeof arrow?.click === 'function' ? 'arrow' : 'key', video, card);
      previous = { video, src, card, at: now, dir };
      trace('翻页', label);
      if (typeof arrow?.click === 'function') arrow.click();
      else sendKey(dir, target.isConnected === false ? card || video || document : target);
    }
    deliver();
  }
  return { request, cancel };
}
