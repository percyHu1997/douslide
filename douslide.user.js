// ==UserScript==
// @name         抖滑 - 抖音网页版触屏手势增强
// @namespace    https://percyhu1997.github.io/douslide/
// @version      1.10.13
// @description  触屏电脑上下滑动切换抖音视频，长按加速（1.5×、1.75×、2×），下滑锁定，再次长按恢复，分区拖动进度，左右滑看作品，双指清屏缩放。
// @author       percyHu1997
// @homepageURL  https://percyhu1997.github.io/douslide/
// @supportURL   https://github.com/percyHu1997/douslide/issues
// @match        https://www.douyin.com/*
// @match        https://douyin.com/*
// @noframes
// @run-at       document-start
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_addStyle
// ==/UserScript==
(() => {
  'use strict';
  const loadOptions = async defaults => {
    const settings = GM_getValue('settings', {});
    return Object.fromEntries(Object.entries(defaults).map(([key,value]) =>
      [key, settings[key] ?? value]));
  };
  const saveOptions = async patch => GM_setValue('settings', {...GM_getValue('settings', {}), ...patch});
  function gestureBuild() { return {version:'1.10.13',build:'userscript'}; }
  async function readGestureLog() { return GM_getValue('localGestureLog',null); }
  async function saveGestureLog(data) {
    if (data) GM_setValue('localGestureLog',data);
    else GM_deleteValue('localGestureLog');
  }
  const updateLink = '';
  const updateControls = '<button id="resetScript">清除脚本设置</button>';
  function installUpdateMenu(ui) {
    ui.querySelector('#resetScript').onclick = () => {
      if (!confirm('清除抖滑脚本设置并刷新？')) return;
      GM_deleteValue('settings');
      GM_deleteValue('localGestureLog');
      location.reload();
    };
  }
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

const holdMs = 800;
const speedPercent = 20;
const wheelTailMs = 230;
const wheelIdleMs = 180;

function swipe(x, y, elapsed, threshold) {
  const ax = Math.abs(x),
    ay = Math.abs(y),
    d = Math.max(ax, ay);
  if (d < Math.max(24, threshold * (elapsed < 210 ? 0.64 : 1)) || d < 1.23 * Math.min(ax, ay))
    return '';
  return ay > ax ? (y < 0 ? 'next' : 'prev') : x < 0 ? 'right' : 'left';
}

// Measure reversals from the last action, not the last inertial packet.
// Releases may be echoed with the opposite sign by touchscreen drivers;
// a new pointerdown/touchstart clears that marker immediately.
function startsBurst(stream, at, total, delta, now) {
  const gap = now - at;
  if (!Number.isFinite(at) || gap > (stream.fired ? wheelTailMs : wheelIdleMs)) return true;
  const size = Math.abs(delta);
  const reverse = total * delta < 0 && size >= 7;
  if (!stream.fired) return reverse;
  const age = now - stream.firedAt;
  if (stream.released && age < wheelTailMs) return false;
  if (reverse && age >= 90) return true;
  if (age < wheelIdleMs) return false;
  return (
    (stream.quiet >= 2 && size >= 16) || (gap >= 85 && size >= 30 && size >= stream.previous * 3)
  );
}
function keepSample(stream, delta, reset) {
  if (reset) Object.assign(stream, { fired: false, released: false, quiet: 0 });
  stream.previous = Math.abs(delta);
  stream.quiet = stream.previous <= 6 ? stream.quiet + 1 : 0;
}
function panUnit(e) {
  return e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
}
function startsPan(stream, e, now) {
  if (stream.mode === 'seek') return now - stream.time > 200;
  return !stream.time || startsBurst(stream, stream.time, stream.x, e.deltaX * panUnit(e), now);
}
function panDirection(stream, e, now, threshold) {
  const scale = panUnit(e);
  const reset = startsPan(stream, e, now);
  if (reset) stream.x = stream.y = 0;
  keepSample(stream, e.deltaX * scale, reset);
  stream.time = now;
  if (stream.fired) return '';
  stream.x += e.deltaX * scale;
  stream.y += e.deltaY * scale;
  if (Math.abs(stream.x) < Math.abs(stream.y) * 1.15) return null;
  if (Math.abs(stream.x) < threshold) return '';
  stream.fired = true;
  stream.firedAt = now;
  return stream.x > 0 ? 'right' : 'left';
}

function flick(x, y, elapsed, threshold, velocity) {
  const vertical = Math.abs(y) > Math.abs(x);
  const travel = vertical ? y : x;
  if (
    Math.abs(travel) < Math.min(22, threshold * 0.65) ||
    Math.abs(travel) < 1.2 * Math.abs(vertical ? x : y)
  )
    return '';
  if (velocity * travel > 0 && Math.abs(velocity) > 0.48) threshold = Math.min(threshold, 22);
  return (
    swipe(x, y, elapsed, threshold) ||
    (threshold <= 22 && Math.abs(travel) >= 22
      ? vertical
        ? y < 0
          ? 'next'
          : 'prev'
        : x < 0
          ? 'right'
          : 'left'
      : '')
  );
}
function rubber(delta, size) {
  const limit = Math.max(90, size * 0.62);
  return limit * Math.tanh(delta / limit);
}
function pinchAmount(scale, start, dist) {
  return Math.max(1, Math.min(3, (scale * dist) / Math.max(1, start)));
}

// Smooth scheduling jitter. One delayed event should not set the pace.
function wheelPeriod(period, gap) {
  return (period + Math.min(20, gap)) / 2;
}
// Some touch drivers switch from display-paced inertia to a much faster
// stream on contact, without ever reaching zero. Look for a short break
// followed by sustained, accelerating motion, not just one delayed frame.
function renewedWheel(stream, dy, now, distance) {
  const gap = now - stream.at;
  // Inertia typically arrives at 60 Hz and contact at 120 Hz.
  const splitMs = 12;
  if (gap >= 2 * splitMs) {
    stream.pulse =
      stream.period >= splitMs
        ? { start: now, gap, low: Infinity, count: 0, strong: 0, lifts: 0, travel: 0, total: 0 }
        : null;
  }
  stream.period = wheelPeriod(stream.period, gap);
  const pulse = stream.pulse;
  if (!pulse) return 0;
  const span = now - pulse.start;
  if (span > 90) {
    stream.pulse = null;
    return 0;
  }
  const size = Math.abs(dy);
  pulse.low = Math.min(pulse.low, size);
  if (size >= Math.max(16, pulse.low + 8)) pulse.strong++;
  if (size >= Math.max(8, pulse.low * 1.25, pulse.low + 2)) pulse.lifts++;
  // Cap each contribution so a single coalesced packet cannot substitute
  // for sustained finger motion. A small first sample is normal on contact.
  pulse.travel += Math.min(size, 12);
  pulse.count++;
  pulse.total += dy;
  // A lighter second contact can stay below the strong-sample threshold.
  // Require a longer pause and sustained contact-rate movement in that case.
  const light =
    pulse.gap >= 64 &&
    gap <= splitMs &&
    pulse.count >= 6 &&
    pulse.lifts >= 2 &&
    pulse.travel >= Math.max(48, distance);
  if (
    pulse.count >= 5 &&
    ((span <= 65 && pulse.strong >= 2) || light) &&
    span >= 20 &&
    span <= (pulse.count - 1) * splitMs &&
    Math.abs(pulse.total) >= Math.max(48, distance)
  )
    return pulse.total;
  return 0;
}

// Group wheel samples into physical swipes. Keep timing separate from animation:
// an already consumed burst can outlive its visual rebound.
function verticalStep(stream, dy, now, distance, pixels = true) {
  const dt = now - stream.at;
  let reset = startsBurst(stream, stream.at, stream.dy, dy, now);
  // Several tiny packets at the start of a contact followed by one spike
  // are not independent evidence of a second swipe. Finish sampling it.
  if (
    reset &&
    stream.fired &&
    pixels &&
    stream.pulse?.count >= 3 &&
    stream.quiet >= 3 &&
    dy * stream.dy > 0 &&
    dt <= 12 &&
    now - stream.pulse.start <= 90
  )
    reset = false;
  let carry = 0;
  // A soft new swipe can accelerate through 3, 7, 12, 19… while the
  // previous inertial tail is still arriving. Require a sustained rise
  // from a low point so that an isolated spike can't advance twice.
  if (!reset && stream.fired) {
    const size = Math.abs(dy);
    const sameDirection = dy * stream.dy > 0;
    if (!pixels || !sameDirection) {
      stream.period = 0;
      stream.pulse = null;
    }
    const rising = stream.quiet > 0 || (stream.rising > 0 && size >= stream.previous);
    if (sameDirection && size > 6 && rising) {
      if (!stream.rising) stream.riseStart = size;
      stream.rising++;
      stream.impulse += dy;
    } else {
      stream.rising = stream.impulse = 0;
    }
    const age = now - stream.firedAt;
    const guard = stream.released ? wheelTailMs : 120;
    if (age >= guard) {
      // Equal deltas are a common flat section of a coasting wheel tail.
      const ramp = stream.rising >= 3 && size >= Math.max(12, stream.riseStart + 3);
      const distinct = dt >= 145 && size >= 32 && size >= stream.previous;
      const pulse =
        pixels && sameDirection && age >= wheelIdleMs ? renewedWheel(stream, dy, now, distance) : 0;
      reset = ramp || distinct || !!pulse;
      if (pulse || ramp) carry = (pulse || stream.impulse) - dy;
    }
  }
  if (reset) {
    stream.dy = carry;
    stream.rising = stream.impulse = 0;
    stream.period = 0;
    stream.pulse = null;
  }
  keepSample(stream, dy, reset);
  stream.at = now;
  if (stream.fired) return { reset, tail: true };
  stream.dy += dy;
  const speed = Math.abs(dy) / Math.max(8, Math.min(45, dt));
  const threshold = Math.max(24, distance * (speed > 0.6 ? 0.58 : 1));
  if (Math.abs(stream.dy) < threshold) return { reset };
  stream.fired = true;
  stream.firedAt = now;
  return { reset, complete: true, direction: stream.dy > 0 ? 'next' : 'prev' };
}

// Only explicit fields leave this module. Never serialize an event, DOM node,
// media URL, page text, keyboard input, or the browser profile.
function createGestureLog({ version, build, options, player, areaFor, changed }) {
  const start = performance.now();
  const rows = [],
    contacts = new Map(),
    wheels = new WeakMap();
  let discarded = 0,
    contactId = 0,
    turnId = 0,
    pending,
    closed = false;
  const elapsed = () => Math.round(performance.now() - start);
  function write(type, fields = {}) {
    if (closed) return;
    const row = { ms: elapsed(), type, ...fields };
    if (rows.length >= 3000) {
      rows.splice(0, 150);
      discarded += 150;
    }
    rows.push(row);
    changed();
    return row;
  }
  function snapshot() {
    return {
      format: 'douslide-gestures-v1',
      version,
      build,
      durationMs: elapsed(),
      discarded,
      rows: rows.slice(),
    };
  }
  write('start', {
    dist: options.dist,
    on: options.on,
    scrub: options.scrub,
    speed: options.speed,
  });
  function input(e) {
    const type = e.type;
    if (
      !e.isTrusted ||
      !/^(wheel|pointer(down|move|up|cancel)|touch(start|move|end|cancel)|lostpointercapture)$/.test(
        type,
      )
    )
      return;
    if (type === 'wheel') {
      const zone = areaFor(e.target);
      if (!zone) return;
      const row = write('wheel', {
        zone,
        dx: Math.round(e.deltaX * 10) / 10,
        dy: Math.round(e.deltaY * 10) / 10,
        mode: e.deltaMode,
      });
      wheels.set(e, row);
      return row;
    }
    const touch = type.startsWith('touch');
    const key = touch ? 'touch' : 'pointer';
    const pt = touch ? e.changedTouches?.[0] : e;
    if (!pt) return;
    const id = touch ? pt.identifier : e.pointerId;
    if (type === 'pointerdown' || type === 'touchstart') {
      const zone = areaFor(e.target);
      contacts.delete(key);
      if (!zone) return;
      const seq = ++contactId;
      contacts.set(key, {
        id,
        seq,
        x: pt.clientX,
        y: pt.clientY,
        time: elapsed(),
        sample: -Infinity,
      });
      const device = touch
        ? 'finger'
        : ['touch', 'mouse', 'pen'].includes(e.pointerType)
          ? e.pointerType
          : 'other';
      return write(type, { seq, device, zone });
    }
    const a = contacts.get(key);
    if (!a || id !== a.id) return;
    const now = elapsed();
    if (type.endsWith('move')) {
      if (now - a.sample < 40) return;
      a.sample = now;
    } else if (type !== 'lostpointercapture') contacts.delete(key);
    if (type.endsWith('cancel') || type === 'lostpointercapture')
      return write(type, { seq: a.seq, dt: now - a.time });
    return write(type, {
      seq: a.seq,
      dt: now - a.time,
      dx: Math.round(pt.clientX - a.x),
      dy: Math.round(pt.clientY - a.y),
    });
  }
  function wheel(e, reason, total) {
    const row = wheels.get(e);
    if (!row) return;
    row.decision = reason;
    if (Number.isFinite(total)) row.sum = Math.round(total);
  }
  // Check the outcome independently of command dispatch. Compare object
  // identities locally and persist only the kind of change observed.
  function observe(id, video, card) {
    pending?.('overlap');
    const sent = elapsed(),
      src = video?.currentSrc;
    let timer,
      attempt = 0;
    const delays = [0, 80, 150, 250, 360, 460];
    function inspect(end) {
      clearTimeout(timer);
      const { video: v, card: c } = player();
      const result =
        v && video && v !== video
          ? 'video'
          : c && card && c !== card
            ? 'card'
            : v && v === video && src && v.currentSrc && v.currentSrc !== src
              ? 'source'
              : null;
      if (result || end || attempt === delays.length) {
        pending = null;
        write('result', {
          id,
          dt: elapsed() - sent,
          change: result || end || (v ? 'unchanged' : 'unknown'),
        });
      } else timer = setTimeout(inspect, delays[attempt++]);
    }
    pending = inspect;
    timer = setTimeout(inspect, delays[attempt++]);
  }
  function request(dir) {
    const id = ++turnId;
    let previousReason;
    write('request', { id, dir });
    return {
      wait(reason) {
        if (reason !== previousReason) write('wait', { id, reason });
        previousReason = reason;
      },
      drop(reason) {
        write('drop', { id, reason });
      },
      send(method, v, c) {
        if (closed) return;
        observe(id, v, c);
        write('sent', { id, method, hasVideo: !!v, paused: v?.paused, ready: v?.readyState });
      },
    };
  }
  function finish(reason) {
    pending?.('interrupted');
    write('stop', { reason });
    closed = true;
    contacts.clear();
    return snapshot();
  }
  return { input, wheel, write, request, snapshot, finish };
}

function installGestureLog({ ui, menu, toast, player, options, areaFor }) {
  const $ = (s) => ui.querySelector(s);
  const record = $('#logRecord'),
    mark = $('#logMark'),
    exportLog = $('#logExport'),
    clear = $('#logClear'),
    status = $('#logStatus');
  let saved = null,
    flushTimer,
    stopTimer,
    revision = 0,
    count = 0,
    error = false;
  function render() {
    const running = !!gestureRecorder;
    record.textContent = running ? '结束并导出日志' : '开始记录手势';
    record.setAttribute('aria-pressed', String(running));
    mark.hidden = !running;
    exportLog.hidden = running || !saved;
    clear.hidden = !running && !saved;
    clear.textContent = running ? '停止并清除' : '清除记录';
    status.textContent = error
      ? '本地保存失败，请在离开前导出'
      : running
        ? '记录中 · 已标记 ' + count + ' 次 · 5 分钟后停止'
        : saved
          ? '已保留最近一次记录 · 重新开始将替换它'
          : '只在本机记录手势和翻页结果，最长 5 分钟';
  }
  function store(log) {
    const own = ++revision;
    saved = log;
    saveGestureLog(log).then(
      () => {
        if (own === revision && error) {
          error = false;
          render();
        }
      },
      () => {
        if (own === revision) {
          error = true;
          render();
        }
      },
    );
  }
  function flush() {
    clearTimeout(flushTimer);
    flushTimer = null;
    if (gestureRecorder) store(gestureRecorder.snapshot());
  }
  function dirty() {
    if (!flushTimer) flushTimer = setTimeout(flush, 1500);
  }
  function download() {
    if (!saved) return;
    const link = document.createElement('a');
    link.download = 'douslide-gestures-' + Date.now() + '.json';
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(saved)], { type: 'application/json' }),
    );
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    toast('已请求下载手势日志');
  }
  function stop(reason) {
    if (!gestureRecorder) return;
    const data = gestureRecorder.finish(reason);
    gestureRecorder = null;
    clearTimeout(stopTimer);
    clearTimeout(flushTimer);
    flushTimer = null;
    store(reason === 'discard' ? null : data);
    render();
  }
  record.onclick = (e) => {
    if (!e.isTrusted) return;
    if (gestureRecorder) {
      stop('user');
      download();
    } else {
      count = 0;
      error = false;
      const { version, build } = gestureBuild();
      gestureRecorder = createGestureLog({
        version,
        build,
        options: options(),
        player,
        areaFor,
        changed: dirty,
      });
      flush();
      stopTimer = setTimeout(() => {
        stop('limit');
        toast('手势记录已停止，可在菜单导出', 2200);
      }, 300000);
      render();
      toast('已开始记录 · 刷不动时点「标记卡顿」', 2400);
    }
    menu(false);
  };
  mark.onclick = (e) => {
    if (!gestureRecorder || !e.isTrusted) return;
    gestureRecorder.write('mark', { number: ++count });
    render();
    toast('已标记卡顿 ' + count);
  };
  exportLog.onclick = (e) => {
    if (e.isTrusted && !gestureRecorder) download();
  };
  clear.onclick = (e) => {
    if (!e.isTrusted) return;
    if (gestureRecorder) return stop('discard');
    store(null);
    render();
  };
  window.addEventListener('pagehide', () => stop('pagehide'));
  document.addEventListener('visibilitychange', () => {
    if (!gestureRecorder) return;
    gestureRecorder.write(document.hidden ? 'hidden' : 'visible');
    if (document.hidden) flush();
  });
  render();
  readGestureLog().then(
    (log) => {
      if (!revision && log?.format === 'douslide-gestures-v1' && Array.isArray(log.rows)) {
        saved = log;
        render();
      }
    },
    () => {
      if (!revision) {
        error = true;
        render();
      }
    },
  );
}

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

const seekBandHeight = 60;
const nativeTimeline =
  'xg-progress,.xgplayer-progress,.xgplayer-progress-outer,dy-progress,.douyin-player-progress';
const tapMenus = {
  倍速: '.xgplayer-playback-setting,.douyin-player-playback-setting,.xgplayer-playbackrate',
  画质: '.xgplayer-playclarity-setting,.douyin-player-playclarity-setting,.xgplayer-definition,[data-e2e="quality-selector"]',
  音量: '.xgplayer-volume,.douyin-player-volume,xg-volume',
  弹幕设置: '[data-e2e="danmaku-setting-icon"]',
};
const tapTriggers = Object.values(tapMenus).join(',');
const playerPopups =
  'xg-panel,.xgplayer-panel,.xgplayer-menu,[role=menu],[role=menuitem],[role=listbox],[role=option],[role=tooltip]';
const playerControls =
  'xg-controls,.xgplayer-controls,xg-icon,dy-controls,.douyin-player-controls,dy-icon,' +
  tapTriggers +
  ',' +
  playerPopups;

function withinSeekBand(rect, x, y) {
  return x >= rect.left && x <= rect.right && y >= rect.top - seekBandHeight && y < rect.top;
}
function seekFraction(x, rect) {
  return Math.max(0, Math.min(1, (x - rect.left) / rect.width));
}
function moveSeek(s, x, y) {
  const precision = y < s.y - (s.fine ? 42 : 68);
  const dx = (x - s.x) / s.rect.width;
  s.pos = Math.max(0, Math.min(1, s.pos + dx * (precision ? 0.2 : 1)));
  if (!precision && !s.fine && !s.adjusted) s.pos = seekFraction(x, s.rect);
  if (precision) s.adjusted = true;
  s.x = x;
  s.fine = precision;
}
function clockLabel(seconds) {
  const n = Math.max(0, Math.floor(seconds)),
    h = Math.floor(n / 3600);
  const pad = (v) => String(v).padStart(2, '0');
  return (h ? h + ':' : '') + pad(Math.floor(n / 60) % 60) + ':' + pad(n % 60);
}
function installSeek(ui, source, enabled, begin, trace, startedOutside = () => false) {
  const wrap = document.createElement('div');
  wrap.innerHTML = `<style>
 #seek{position:fixed;height:44px;pointer-events:none;touch-action:none;user-select:none;-webkit-touch-callout:none;outline-offset:-4px}
 #line{position:absolute;left:0;right:0;top:50%;height:3px;transform:translateY(-50%);background:#77798058;border-radius:8px;box-shadow:0 0 2px #1118}
 #line:before{content:"";display:block;width:var(--at);height:100%;background:#eceef1a8;border-radius:inherit}
 #line:after{content:"";position:absolute;left:clamp(7px,var(--at),100% - 7px);top:50%;transform:translate(-50%,-50%);background:#f4f5f6bc;width:10px;height:10px;border-radius:50%;box-shadow:0 1px 5px #0009}
 #seek.native:not(.drag):not(:focus-visible){opacity:0}
 #seek.drag #line{height:7px}
 #seek.drag #line:before{background:#edf0f3db}
 #seek.drag #line:after{background:#fff;width:22px;height:22px;left:clamp(12px,var(--at),100% - 12px)}
 #stamp{position:absolute;bottom:70px;left:50%;transform:translateX(-50%);font:600 18px/1.5 system-ui;font-variant-numeric:tabular-nums;white-space:nowrap;background:#11131bf0;padding:10px 20px;border-radius:16px;text-align:center;color:#fff;pointer-events:none}
 #stamp small{display:block;font-size:12px;color:#d1d6db}
 #seek:not(.drag) #stamp{display:none}
 </style><div id="seek" hidden tabindex="0" role="slider" aria-label="触控进度" aria-valuemin="0"><div id="line"></div><div id="stamp"><span></span><small></small></div></div>`;
  ui.append(wrap);
  const bar = wrap.querySelector('#seek'),
    time = bar.querySelector('span'),
    help = bar.querySelector('small');
  let player = null,
    current = null,
    s = null;
  function seekable(v) {
    return (
      v?.isConnected &&
      Number.isFinite(v.duration) &&
      v.duration >= 1 &&
      Number.isFinite(v.currentTime)
    );
  }
  function validDrag(a) {
    return enabled() && seekable(a.v) && a.v.currentSrc === a.src;
  }
  // A neighbouring video can stay connected. Check the active player at
  // each media write, without rescanning the page for every move sample.
  function writePosition(a) {
    if (!validDrag(a) || source() !== a.v) return false;
    a.v.currentTime = Math.min(a.v.duration - 0.05, a.pos * a.v.duration);
    return true;
  }
  function previewPosition() {
    const now = performance.now();
    if (now - s.previewAt < 105) return;
    s.previewAt = now;
    if (!writePosition(s)) finish(false);
  }
  let fraction, duration, seconds, label;
  function draw(v, pos) {
    const sec = Math.floor(pos * v.duration);
    if (fraction !== pos) {
      fraction = pos;
      bar.style.setProperty('--at', pos * 100 + '%');
    }
    if (duration !== v.duration || seconds !== sec) {
      if (duration !== v.duration) bar.setAttribute('aria-valuemax', Math.ceil(v.duration));
      if (seconds !== sec) bar.setAttribute('aria-valuenow', sec);
      seconds = sec;
      duration = v.duration;
      label = clockLabel(sec) + ' / ' + clockLabel(v.duration);
      bar.setAttribute('aria-valuetext', label);
    }
    if (s) {
      time.textContent = label;
      help.textContent = s.relative
        ? '从 ' + clockLabel(s.base) + ' 调节进度'
        : s.fine
          ? '精细调节 · 1/5 速度'
          : '向上移再横拖，可精细调节';
    }
  }
  function sync() {
    if (document.hidden) return;
    if (s) {
      if (!validDrag(s) || source() !== s.v) finish(false);
      return;
    }
    const v = enabled() && source();
    if (
      !seekable(v) ||
      v
        .closest('[data-e2e="feed-item"]')
        ?.querySelector('img[src*="aweme-images"],img[src*="aweme_images"]')
    ) {
      if (!bar.hidden) bar.hidden = true;
      current = null;
      return;
    }
    player = v.closest('.xgplayer,.douyin-player') || v.parentElement || v;
    const p = player.getBoundingClientRect();
    let track;
    for (const candidate of player.querySelectorAll(nativeTimeline)) {
      const b = candidate.getBoundingClientRect();
      if (
        b.width > p.width * 0.55 &&
        b.height > 0 &&
        b.height < 62 &&
        Math.abs(p.bottom - b.bottom) < 98
      ) {
        track = b;
        break;
      }
    }
    const r = track || p;
    const mid = track ? r.top + r.height / 2 : p.bottom - 46;
    if (
      p.height < 210 ||
      r.width < 240 ||
      mid > innerHeight + 1 ||
      mid < 100 ||
      p.top > innerHeight * 0.48 ||
      p.bottom < innerHeight * 0.55
    ) {
      if (!bar.hidden) bar.hidden = true;
      current = null;
      return;
    }
    current = v;
    const top = Math.min(innerHeight - 44, mid - 22);
    if (bar.style.left !== r.left + 'px') bar.style.left = r.left + 'px';
    if (bar.style.width !== r.width + 'px') bar.style.width = r.width + 'px';
    if (bar.style.top !== top + 'px') bar.style.top = top + 'px';
    if (bar.hidden) bar.hidden = false;
    draw(v, Math.min(1, v.currentTime / v.duration));
  }
  function finish(commit) {
    if (!s) return;
    clearTimeout(settle);
    const a = s;
    s = null;
    if (commit) commit = writePosition(a);
    trace(
      a.kind,
      !commit
        ? '取消调节'
        : a.relative
          ? '画面调节进度'
          : Math.abs(a.x - a.startX) > 3
            ? '拖动进度'
            : '点击进度',
    );
    bar.classList.remove('drag');
    try {
      if (bar.hasPointerCapture(a.id)) bar.releasePointerCapture(a.id);
    } catch {}
    if (commit && a.target) released = { target: a.target, until: performance.now() + 400 };
    sync();
  }
  let settle = 0;
  function start(x, y, id, kind, target) {
    if (s) finish(true);
    sync();
    if (!current || bar.hidden || !player.contains(target)) return false;
    begin();
    const rect = bar.getBoundingClientRect();
    s = {
      id,
      kind,
      v: current,
      src: current.currentSrc,
      rect,
      x,
      y,
      pos: seekFraction(x, rect),
      fine: false,
      startX: x,
      previewAt: -Infinity,
    };
    bar.classList.add('drag');
    draw(s.v, s.pos);
    return true;
  }
  function update(x, y) {
    if (!s || !Number.isFinite(x)) return;
    clearTimeout(settle);
    moveSeek(s, x, y);
    draw(s.v, s.pos);
    if (Math.abs(x - s.startX) > 3) previewPosition();
  }
  function commitLater(delay) {
    if (!s) return;
    clearTimeout(settle);
    settle = setTimeout(() => finish(true), delay);
  }
  // Paint the timeline without creating a second hover surface above the
  // site's buttons. Only take ownership when a drag starts on the track.
  function over(e) {
    if (!current || bar.hidden || !enabled()) return false;
    const point = e.touches?.[0] || e;
    const b = bar.getBoundingClientRect();
    const mid = b.top + b.height / 2;
    if (
      !(
        point.clientX >= b.left &&
        point.clientX <= b.right &&
        point.clientY >= b.top &&
        point.clientY <= mid + 4
      )
    )
      return false;
    const t = e.target;
    if (!t?.closest || !player.contains(t) || t.closest(playerPopups)) return false;
    if (t.closest(nativeTimeline)) return true;
    return !t.closest(
      playerControls +
        ',button,a,input,textarea,select,[role=button],[role=slider],[contenteditable=true]',
    );
  }
  function nativeHover(e) {
    if (!current || bar.hidden || s) return;
    const t = e.type === 'pointerout' || e.type === 'focusout' ? e.relatedTarget : e.target;
    const native = t?.closest?.(playerControls) && !t.closest(nativeTimeline);
    bar.classList.toggle('native', !!native);
  }
  for (const name of ['pointerover', 'pointerout', 'focusin', 'focusout'])
    window.addEventListener(name, nativeHover, true);
  window.addEventListener('blur', () => bar.classList.remove('native'));
  let released = null;
  trackSeek = (e) => {
    if (s && !validDrag(s)) {
      finish(false);
      return false;
    }
    if (e.type === 'click') {
      // Some mouse drivers deliver the click to the initial target even
      // after pointer capture. Never consume a later menu or keyboard click.
      const end = released;
      released = null;
      return !!end && e.detail > 0 && performance.now() < end.until && e.target === end.target;
    }
    if (e.type === 'pointerdown') {
      released = null;
      if (e.button !== 0 || e.ctrlKey || !e.isPrimary || ui.querySelector('#guide[open]')?.open)
        return false;
      // A new primary contact cannot be a continuation of an abandoned drag.
      // Commit a completed wheel burst, but discard an interrupted pointer.
      if (s && !s.relative) finish(!!s.wheel);
      if (!over(e)) return false;
      if (
        !start(
          e.clientX,
          e.clientY,
          e.pointerId,
          e.pointerType === 'touch' ? '触屏' : '指针',
          e.target,
        )
      )
        return false;
      s.target = e.target;
      try {
        bar.setPointerCapture(e.pointerId);
      } catch {}
      return true;
    }
    if (s?.relative || (!s && e.type !== 'wheel' && e.type !== 'touchstart')) return false;
    if (ui.querySelector('#guide[open]')?.open) return false;
    if (s?.wheel && e.type === 'touchstart') finish(true);
    if (e.type === 'wheel') {
      if (e.ctrlKey || (!s && startedOutside())) return false;
      if (s?.wheel && e.target?.closest?.(playerControls) && !e.target.closest(nativeTimeline)) {
        finish(true);
        return false;
      }
      if (!s && (!over(e) || Math.abs(e.deltaX) < Math.abs(e.deltaY) * 0.85 || !e.deltaX))
        return false;
      if (!s && !start(e.clientX, e.clientY, -1, '横向滚动', e.target)) return false;
      if (!s.wheel) {
        s.wheel = true;
        s.origin = s.x;
        s.total = 0;
      }
      s.kind = '横向滚动';
      s.total -= e.deltaX * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 300 : 1);
      const x = Math.abs(e.clientX - s.origin) > 4 ? e.clientX : s.origin + s.total;
      update(x, e.clientY);
      commitLater(180);
      return true;
    }
    if (e.type === 'touchstart') {
      if (e.touches.length !== 1) {
        if (s) finish(false);
        return false;
      }
      // The first touchstart may accompany pointerdown. A second single
      // touchstart means the previous finger left without a touchend.
      if (s?.finger !== undefined) finish(false);
      if (!s && !over(e)) return false;
      const p = e.touches[0];
      if (!s && !start(p.clientX, p.clientY, -1, '触屏', e.target)) return false;
      s.finger = p.identifier;
      s.kind = '触屏';
      return true;
    }
    if (e.type.startsWith('touch')) {
      const pt = [...e.changedTouches].find((t) => t.identifier === s.finger);
      if (!pt) return false;
      if (e.type !== 'touchcancel') update(pt.clientX, pt.clientY);
      if (e.type !== 'touchmove') finish(e.type === 'touchend');
      return true;
    }
    if (s.wheel) return true;
    if (e.pointerId !== undefined && e.pointerId !== s.id) return false;
    if (s.finger !== undefined) {
      if (e.type === 'pointerup' || e.type === 'pointercancel') commitLater(180);
      return true;
    }
    if (e.type === 'pointercancel') {
      commitLater(230);
      return true;
    }
    if (e.type === 'mousemove' && e.buttons === 0) {
      commitLater(160);
      return true;
    }
    update(e.clientX, e.clientY);
    if (e.type.endsWith('up')) finish(true);
    return true;
  };
  bar.onlostpointercapture = () => {
    if (s && !s.wheel) commitLater(220);
  };
  bar.oncontextmenu =
    bar.onclick =
    bar.ondblclick =
      (e) => {
        e.preventDefault();
        e.stopPropagation();
      };
  bar.onkeydown = (e) => {
    if (
      !enabled() ||
      !seekable(current) ||
      source() !== current ||
      !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)
    )
      return;
    e.preventDefault();
    e.stopPropagation();
    const t = {
      ArrowLeft: current.currentTime - 5,
      ArrowRight: current.currentTime + 5,
      Home: 0,
      End: current.duration,
    }[e.key];
    current.currentTime = Math.max(0, Math.min(current.duration - 0.05, t));
    sync();
  };
  window.addEventListener('blur', () => finish(false));
  window.addEventListener('resize', sync);
  document.addEventListener('visibilitychange', () => finish(false));
  setInterval(sync, 250);
  sync();
  // Record the playback position once, before classifying the swipe.
  return {
    cancel() {
      finish(false);
    },
    bounds() {
      return !bar.hidden && current ? bar.getBoundingClientRect() : null;
    },
    anchor(v, x, y) {
      if (s?.wheel) finish(true);
      if (!v || !enabled()) return null;
      if (v !== current) sync();
      if (v !== current || bar.hidden || !seekable(v)) return null;
      const rect = bar.getBoundingClientRect();
      if (!withinSeekBand(rect, x, y)) return null;
      return { v, src: v.currentSrc, base: v.currentTime, width: rect.width };
    },
    move(a, dx) {
      if (!a || !validDrag(a) || current !== a.v) return;
      if (!s) {
        s = { ...a, relative: a, kind: '画面', id: -1, previewAt: -Infinity };
        bar.classList.add('drag');
      }
      if (s.relative !== a) return;
      s.pos = Math.max(0, Math.min(1, a.base / a.v.duration + dx / a.width));
      draw(a.v, s.pos);
      previewPosition();
    },
    end(a, commit = true) {
      if (a && s?.relative === a) finish(commit);
    },
  };
}

// Keep a touch panel in our own shadow root. The desktop player can hide
// its dropdown, move the mouse or replace its options without losing a tap.
function nativeRates(icon) {
  const rates = new Map();
  let selected;
  const top = icon.getBoundingClientRect().top;
  for (const el of icon.querySelectorAll('div, span, li, button, [role=option], [role=menuitem]')) {
    const match = /^\s*(\d(?:\.\d+)?)\s*[x×倍]\s*$/i.exec(el.textContent);
    if (!match || el.closest('[disabled],[aria-disabled=true],.disabled')) continue;
    const rate = Number(match[1]);
    if (rate < 0.25 || rate > 4) continue;
    // Exclude the label at the bottom of the icon (e.g. "1.0x").
    const bounds = el.getBoundingClientRect();
    if (bounds.height && bounds.top >= top) {
      selected = rate;
      continue;
    }
    rates.set(rate, el);
  }
  return { rates, selected };
}

// The touchscreen driver may send pointer + touch for the same contact,
// or horizontal wheel deltas with a stationary cursor. Own only drags that
// begin on the slider, even when the finger leaves the panel.
function volumeInput(slider, apply) {
  let drag = null;
  function cancel() {
    if (!drag) return;
    clearTimeout(drag.timeout);
    const id = drag.id;
    drag = null;
    if (id != null && slider.hasPointerCapture?.(id)) slider.releasePointerCapture(id);
  }
  // Chrome can transfer capture away from a range input before it delivers
  // the final position. Keep listening at window level until release, with
  // a short inactivity timeout in case the pointer left the window.
  function waitForRelease() {
    clearTimeout(drag.timeout);
    drag.timeout = setTimeout(cancel, 350);
  }
  function move(x) {
    // Ignore a stationary or snapped-back release after wheel input. A real
    // movement still wins over stray scroll noise from the same contact.
    if (drag.level != null && Math.abs(x - drag.x) < 4) return;
    // The panel stays fixed for the drag. Resize closes it and cancels input.
    drag.rect ??= slider.getBoundingClientRect();
    const { left, width } = drag.rect;
    // Range thumb centres stop half a thumb from each end.
    if (width <= 16 || !Number.isFinite(x)) return;
    drag.x = x;
    drag.level = null;
    apply(Math.round(100 * Math.max(0, Math.min(1, (x - left - 8) / (width - 16)))));
  }
  function handle(e) {
    const type = e.type;
    const onTrack = e.composedPath?.().includes(slider);
    if (type === 'wheel' && !e.ctrlKey && (drag || onTrack)) {
      if (e.deltaX && Math.abs(e.deltaX) >= Math.abs(e.deltaY)) {
        const width = (drag?.rect ?? slider.getBoundingClientRect()).width - 16;
        if (width <= 0) return false;
        const step = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? width : 1;
        const base = drag?.level ?? Number(slider.value);
        const level = Math.max(0, Math.min(100, base - (100 * e.deltaX * step) / width));
        if (drag) drag.level = level;
        apply(Math.round(level));
        return true;
      }
      return !!drag;
    }
    if (type === 'pointerdown' && e.isPrimary) {
      cancel();
      if (!onTrack) return false;
      if (e.button !== 0 || e.ctrlKey) return false;
      drag = { id: e.pointerId, mouse: e.pointerType === 'mouse' };
      try {
        slider.setPointerCapture(e.pointerId);
      } catch {
        waitForRelease();
      }
      slider.focus?.({ preventScroll: true });
      move(e.clientX);
      return true;
    }
    if (type === 'touchstart') {
      if (e.touches.length !== 1) {
        cancel();
        return false;
      }
      if (!onTrack && !drag) return false;
      const p = e.touches[0];
      drag ??= {};
      clearTimeout(drag.timeout);
      drag.finger = p.identifier;
      move(p.clientX);
      return true;
    }
    if (!drag) return onTrack && type === 'click' && e.detail > 0;
    if (type.startsWith('touch')) {
      const p = [...e.changedTouches].find((pt) => pt.identifier === drag.finger);
      if (!p) return false;
      if (type !== 'touchcancel') move(p.clientX);
      if (type !== 'touchmove') cancel();
      return true;
    }
    if (type === 'mouseup' && drag.mouse && drag.finger == null && e.button === 0) {
      move(e.clientX);
      cancel();
      return true;
    }
    if (e.pointerId == null || e.pointerId !== drag.id) return false;
    // Once touchstart arrives, touchend is authoritative. Some drivers send
    // pointercancel before the first touchmove, or a stale pointerup position.
    if (type === 'pointermove' || type === 'pointerup') {
      if (drag.finger == null) {
        if (type === 'pointermove' && drag.timeout != null) {
          if (!e.buttons) return false;
          waitForRelease();
        }
        move(e.clientX);
        if (type === 'pointerup') cancel();
      }
      return true;
    }
    if (type === 'lostpointercapture') {
      if (drag.finger == null) waitForRelease();
      return true;
    }
    if (type === 'pointercancel') {
      if (drag.finger == null) cancel();
      return true;
    }
    return false;
  }
  return { handle, cancel, active: () => !!drag };
}

function mountControlMenu(ui, current, close, requestOptions, trace, unlock) {
  const box = ui.querySelector('#touchMenu');
  const host = ui.host;
  let input;
  const create = (tag, text) => {
    const el = document.createElement(tag);
    el.textContent = text;
    box.append(el);
    return el;
  };
  function hide() {
    input?.cancel();
    input = null;
    box.hidden = true;
    host.removeAttribute('data-choosing');
    box.replaceChildren();
  }
  function position(a) {
    const r = a.rect;
    const above = r.top > 180;
    const space = above ? r.top : innerHeight - r.bottom;
    box.style.maxHeight = Math.max(96, space - 18) + 'px';
    box.style.bottom = above ? Math.max(8, innerHeight - r.top + 6) + 'px' : 'auto';
    box.style.top = above ? 'auto' : r.bottom + 6 + 'px';
    const x = r.left + (r.width - box.offsetWidth) / 2;
    box.style.left = Math.max(8, Math.min(innerWidth - box.offsetWidth - 8, x)) + 'px';
  }
  function volume(a) {
    const v = a.video;
    const label = create('header', '');
    const slider = create('input', '');
    slider.type = 'range';
    slider.min = '0';
    slider.max = '100';
    slider.step = '1';
    slider.setAttribute('aria-label', '视频音量');
    const mute = create('button', '');
    let previous = v.volume || 0.5;
    function update() {
      const level = Math.round(v.volume * 100);
      const value = String(v.muted ? 0 : level);
      if (slider.value !== value) slider.value = value;
      const title = '音量  ' + value + '%';
      const action = v.muted ? '取消静音' : '静音';
      if (label.textContent !== title) label.textContent = title;
      if (mute.textContent !== action) mute.textContent = action;
    }
    function apply(value) {
      if (!current(a)) return;
      if (value > 0) previous = value / 100;
      if (v.volume !== value / 100) v.volume = value / 100;
      if (v.muted !== (value === 0)) v.muted = value === 0;
      update();
    }
    slider.oninput = () => apply(Number(slider.value));
    input = volumeInput(slider, apply);
    mute.onclick = () => {
      if (!current(a)) return;
      if (v.muted && v.volume === 0) v.volume = previous;
      v.muted = !v.muted;
      update();
    };
    update();
  }
  function playback(a) {
    create('header', '播放速度');
    const v = a.video;
    // Ask once for the native choices, then keep the touch targets stable.
    // Some player builds only attach the list after a hover delay.
    let choices = nativeRates(a.icon);
    if (a.icon !== v && choices.rates.size < 2) {
      requestOptions(a);
      choices = nativeRates(a.icon);
    }
    const { rates, selected } = choices;
    // When playback hasn't started the site's chosen rate can already be
    // displayed even though the paused media element still reports 1.
    const activeRate = v.paused ? (selected ?? v.playbackRate) : v.playbackRate;
    const values =
      rates.size > 1 ? [...rates.keys()].sort((x, y) => x - y) : [0.75, 1, 1.25, 1.5, 1.75, 2, 3];
    for (const rate of values) {
      const b = create('button', (Number.isInteger(rate) ? rate.toFixed(1) : rate) + '×');
      b.setAttribute('aria-pressed', String(activeRate === rate));
      b.onclick = () => {
        if (!current(a)) return;
        // A manual choice ends a long-press lock. A late release must not
        // restore the old speed over the selected rate.
        unlock();
        const item = nativeRates(a.icon).rates.get(rate);
        if (item?.isConnected) item.click();
        if (v.currentSrc === a.src && v.playbackRate !== rate) v.playbackRate = rate;
        trace('倍速', rate + '×');
        close('已选择');
      };
    }
  }
  function show(a) {
    host.setAttribute('data-choosing', '');
    box.setAttribute('data-kind', a.name);
    box.setAttribute('aria-label', a.name + '触控选项');
    box.replaceChildren();
    box.hidden = false;
    position(a);
    if (a.name === '音量') volume(a);
    else playback(a);
  }
  // Retargeting outside the shadow root exposes only the host, so test the
  // composed path before treating a tap as an outside dismissal.
  for (const type of [
    'click',
    'dblclick',
    'pointerdown',
    'pointerup',
    'touchstart',
    'touchend',
    'wheel',
    'keydown',
  ])
    box.addEventListener(type, (e) => e.stopPropagation());
  return {
    show,
    hide,
    contains: (e) => e.composedPath?.().includes(box),
    handle: (e) => input?.handle(e),
    dragging: () => input?.active(),
  };
}

// Place a real button over just the two native icons. If the desktop player
// hides its controls between contact and release, the touch still belongs to
// this button. Never put an invisible hit area across the whole toolbar.
function installControlTargets(ui, enabled, source, activate, dismissSettings, hover) {
  const host = ui.host;
  const tools = ui.querySelector('#playerTools');
  const entries = [
    ['倍速', '#barRate', '#openRate'],
    ['音量', '#barVolume', '#openVolume'],
  ].map(([name, id, extra]) => ({
    name,
    button: ui.querySelector(id),
    shortcut: ui.querySelector(extra),
  }));
  function locate(v, name) {
    const scope =
      v?.closest('.xgplayer,.douyin-player') ||
      v?.closest('[data-e2e="feed-active-video"],[data-e2e="feed-item"]');
    if (!scope) return;
    const player = scope.getBoundingClientRect();
    for (const icon of scope.querySelectorAll(tapMenus[name])) {
      const r = icon.getBoundingClientRect();
      if (
        r.width < 10 ||
        r.width > 140 ||
        r.height < 8 ||
        r.height > 85 ||
        r.bottom < player.bottom - 105 ||
        r.top > player.bottom ||
        r.right < 0 ||
        r.left > innerWidth ||
        r.top < 0 ||
        r.bottom > innerHeight + 1
      )
        continue;
      const h = Math.min(44, Math.max(36, r.height));
      const y = Math.max(r.top + (r.height - h) / 2, player.bottom - 48);
      const top = Math.min(innerHeight - h, y);
      const w = Math.min(80, Math.max(32, r.width));
      const left = r.left + (r.width - w) / 2;
      return {
        video: v,
        src: v.currentSrc,
        icon,
        rect: { top, left, width: w, height: h, right: left + w, bottom: top + h },
      };
    }
  }
  function sync() {
    if (document.hidden) return;
    const v = enabled() && source();
    // Measure both icons before changing any styles, avoiding a forced layout
    // between the two hit tests. A covered icon must not retain a hit target.
    for (const entry of entries) {
      const hit = v && locate(v, entry.name);
      entry.hit = hit;
      if (!hit) continue;
      const r = hit.rect;
      const x = r.left + r.width / 2,
        y = r.top + r.height / 2;
      const under = document.elementsFromPoint(x, y).find((el) => el !== host);
      if (
        !under ||
        (!hit.icon.contains(under) &&
          !under.closest('xg-controls,dy-controls,.xgplayer-controls,.douyin-player-controls'))
      ) {
        entry.hit = null;
      }
    }
    if (tools.hidden !== !v) tools.hidden = !v;
    for (const { button, hit } of entries) {
      if (button.hidden !== !hit) button.hidden = !hit;
      if (!hit) continue;
      for (const prop of ['top', 'left', 'width', 'height']) {
        const value = hit.rect[prop] + 'px';
        if (button.style[prop] !== value) button.style[prop] = value;
      }
    }
  }
  const box = ui.querySelector('#touchMenu');
  box.addEventListener('pointerenter', (e) => hover(e));
  box.addEventListener('pointerleave', (e) => hover(e));
  for (const entry of entries) {
    for (const button of [entry.button, entry.shortcut]) {
      let lastPress = -Infinity;
      const shortcut = button === entry.shortcut;
      const open = (preview = false) => {
        const v = enabled() && source();
        if (!v || (preview && button.hidden)) return;
        const cached = entry.hit;
        const hit =
          locate(v, entry.name) ||
          (cached?.video === v && cached.src === v.currentSrc ? cached : null);
        const rect = shortcut ? button.getBoundingClientRect() : hit?.rect;
        if (!rect) return;
        if (shortcut) dismissSettings();
        activate(entry.name, hit?.icon || v, rect, shortcut, preview, v);
      };
      if (!shortcut) {
        button.addEventListener('pointerenter', (e) => hover(e, open));
        button.addEventListener('pointerleave', (e) => hover(e));
      }
      const press = (e) => {
        if (!enabled() || e.button > 0 || e.ctrlKey || e.isPrimary === false) return;
        e.preventDefault();
        e.stopPropagation();
        const now = performance.now();
        if (e.type === 'click' && e.detail > 0 && now - lastPress < 700) return;
        if (e.type === 'touchstart' && (e.touches.length !== 1 || now - lastPress < 300)) return;
        lastPress = now;
        open();
      };
      button.addEventListener('pointerdown', press);
      button.addEventListener('touchstart', press, { passive: false });
      button.addEventListener('click', press);
    }
  }
  setInterval(sync, 350);
  window.addEventListener('resize', sync);
  sync();
  return (e) =>
    e.target === host && entries.some((entry) => e.composedPath?.().includes(entry.button));
}

// Touch has no persistent hover between taps. Route a complete tap once,
// regardless of whether the driver sends pointer, touch or both streams.
function installControlTap(enabled, source, trace, ui, unlock, dismissSettings) {
  let pinned = null,
    down = null,
    echo = null,
    hover = null;
  const leave = new Set(['pointerout', 'pointerleave', 'mouseout', 'mouseleave']);
  // The quality trigger and its options share .gear on some player builds.
  const options =
    playerPopups + ',.gear .virtual > .item,.xgplayer-slider,[role=slider],input,select';
  const controls = 'xg-controls,.xgplayer-controls,dy-controls,.douyin-player-controls';
  const panel = mountControlMenu(ui, current, close, enter, trace, unlock);
  let hoverTimer;
  function onHover(e, open) {
    if (e.pointerType !== 'mouse' || e.sourceCapabilities?.firesTouchEvents) return;
    clearTimeout(hoverTimer);
    if (pinned && !pinned.preview) return;
    if (e.type === 'pointerleave') {
      // Leave time to cross the gap between the toolbar and its flyout.
      if (pinned)
        hoverTimer = setTimeout(() => {
          if (pinned?.preview && !panel.dragging()) close('鼠标移开');
        }, 260);
    } else if (open && !e.buttons) {
      hoverTimer = setTimeout(() => open(true), 180);
    }
  }
  function pinPreview() {
    clearTimeout(hoverTimer);
    pinned.preview = false;
    pinned.at = performance.now();
  }
  const hitsTarget = installControlTargets(
    ui,
    enabled,
    source,
    (name, icon, rect, shortcut, preview, video) => {
      clearTimeout(hoverTimer);
      if (pinned && (pinned.video !== video || pinned.src !== video.currentSrc)) close('切换视频');
      if (preview && pinned && (!pinned.preview || pinned.name === name)) return;
      down = echo = null;
      if (!preview && pinned?.preview && pinned.name === name) return pinPreview();
      if (pinned?.name === name && performance.now() - pinned.at < 350) return;
      toggle({
        icon,
        video,
        name,
        rect,
        target: icon,
        independent: true,
        preview,
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
        kind: preview ? '悬浮' : shortcut ? '菜单' : '触控层',
      });
    },
    dismissSettings,
    onHover,
  );
  function mediaFor(icon) {
    // A paused video and an autoplay preview can be present at the same time.
    const player = icon.closest('.xgplayer,.douyin-player');
    return player?.querySelector('video') || source();
  }
  function current(a) {
    if (pinned !== a) return false;
    if (
      enabled() &&
      a.video.isConnected &&
      a.src === a.video.currentSrc &&
      (a.independent || !a.icon.isConnected ? source() : mediaFor(a.icon)) === a.video &&
      (!a.feed || a.feed.matches('[data-e2e="feed-active-video"]'))
    )
      return true;
    reset('切换视频');
    return false;
  }
  function hoverEvent(a, type, target = a.target) {
    target.dispatchEvent(
      new MouseEvent(type, {
        view: window,
        bubbles: !type.endsWith('enter') && !type.endsWith('leave'),
        composed: true,
        clientX: a.x,
        clientY: a.y,
        relatedTarget: null,
      }),
    );
  }
  function enter(a) {
    // React listens for the bubbling over event. Player plugins may instead
    // listen for non-bubbling enter on an inner wrapper or on the icon.
    hoverEvent(a, 'mouseover');
    for (const node of a.path.slice().reverse()) hoverEvent(a, 'mouseenter', node);
    hoverEvent(a, 'mousemove');
  }
  function close(reason = '收起') {
    clearTimeout(hoverTimer);
    const a = pinned;
    if (!a) return false;
    pinned = null;
    clearInterval(a.timer);
    if (a.independent) {
      panel.hide();
      trace(a.name, reason);
    }
    a.bar?.removeAttribute('data-dt-menu');
    if (a.icon.isConnected && a.icon !== a.video) {
      hoverEvent(a, 'mouseout');
      for (const node of a.path) hoverEvent(a, 'mouseleave', node);
    }
    a.icon.removeAttribute('data-dt-clip');
    return true;
  }
  function reset(reason) {
    down = echo = hover = null;
    close(typeof reason === 'string' ? reason : '重置');
  }
  function toggle(a) {
    const same = pinned?.name === a.name;
    close(same ? '再次点按' : '切换面板');
    if (same || !a.icon.isConnected || !enabled()) return;
    a.video ??= a.icon.matches('video') ? a.icon : mediaFor(a.icon);
    if (!a.video) return;
    a.feed = a.icon.closest('[data-e2e="feed-active-video"]');
    a.src = a.video.currentSrc;
    a.path = [];
    for (let n = a.target; n; n = n.parentElement) {
      a.path.push(n);
      if (n === a.icon) break;
    }
    a.bar = a.icon.closest(controls);
    a.bar?.setAttribute('data-dt-menu', '');
    a.at = performance.now();
    pinned = a;
    trace(a.kind, '展开' + a.name);
    if (a.independent) {
      if (a.icon !== a.video) a.icon.setAttribute('data-dt-clip', '');
      panel.show(a);
    } else enter(a);
    // No synthetic movement for the touch panel. Losing native hover or
    // moving the cursor back to its old position must not dismiss it.
    a.timer = setInterval(() => {
      if (!current(a) || a.independent) return;
      if (!a.icon.isConnected) return reset();
      if (!a.icon.contains(a.target)) {
        a.path = [a.icon];
        a.target = a.icon;
      }
      hoverEvent(a, 'mousemove');
    }, 850);
  }
  function trigger(t, p) {
    const icon = t?.closest?.(tapTriggers);
    if (!icon?.getBoundingClientRect || t.closest(options)) return null;
    // Options often live *inside* the icon in the DOM, above its real box.
    const r = icon.getBoundingClientRect();
    if (
      !r.width ||
      !r.height ||
      p.clientY < r.top ||
      p.clientY > r.bottom ||
      p.clientX < r.left ||
      p.clientX > r.right
    )
      return null;
    return icon;
  }
  function start(e, p, touch) {
    const t = e.target;
    const icon = trigger(t, p);
    down = echo = null;
    if (
      pinned &&
      pinned.icon !== icon &&
      (pinned.independent
        ? icon || t === ui.host || t?.closest?.(playerControls)
        : !pinned.icon.contains(t) && !t?.closest?.(playerPopups))
    )
      close();
    if (!icon || !enabled()) return;
    const name = Object.keys(tapMenus).find((k) => icon.matches(tapMenus[k]));
    const independent = name === '倍速' || name === '音量';
    // Preserve the existing native quality picker. For the other controls a
    // tap can arrive as a mouse press even after a long hover on this driver.
    if (
      name === '画质' &&
      !touch &&
      hover?.icon === icon &&
      performance.now() - hover.at >= 160 &&
      !pinned
    ) {
      trace('底栏', '鼠标悬浮');
      return;
    }
    down = {
      icon,
      name,
      independent,
      rect: icon.getBoundingClientRect(),
      target: t,
      x: p.clientX,
      y: p.clientY,
      id: p.identifier ?? e.pointerId,
      type: e.type,
      kind: touch ? '触屏' : '点按',
    };
  }
  routeControl = (e) => {
    const { type, target: t } = e;
    if (
      pinned?.preview &&
      panel.contains(e) &&
      (type === 'touchstart' || (type === 'pointerdown' && e.pointerType !== 'mouse'))
    )
      pinPreview();
    if (panel.handle(e)) return true;
    if (hitsTarget(e)) return false;
    if (pinned?.independent && panel.contains(e)) return false;
    if (type === 'pointerover' && e.pointerType === 'mouse') {
      const icon = t?.closest?.(tapTriggers);
      if (icon !== hover?.icon) hover = icon ? { icon, at: performance.now() } : null;
    }
    if (leave.has(type)) {
      if (!pinned || pinned.independent || !pinned.icon.contains(t)) return false;
      return !pinned.icon.contains(e.relatedTarget);
    }
    if (
      type === 'pointermove' &&
      pinned &&
      pinned.name === '画质' &&
      e.pointerType === 'mouse' &&
      !e.buttons &&
      performance.now() - pinned.at > 450 &&
      !pinned.icon.contains(t) &&
      !t?.closest?.(playerPopups)
    )
      close();
    if (type === 'pointerdown' && e.isPrimary && e.button === 0 && !e.ctrlKey) {
      start(
        e,
        e,
        e.pointerType === 'touch' ||
          e.pointerType === 'pen' ||
          e.sourceCapabilities?.firesTouchEvents,
      );
    } else if (type === 'touchstart') {
      if (e.touches.length === 1) start(e, e.touches[0], true);
      else reset();
    } else if (
      type === 'touchcancel' ||
      (type === 'pointercancel' && down?.type === 'pointerdown')
    ) {
      down = null;
    } else if (down && (type === 'touchend' || type === 'pointerup')) {
      const a = down;
      const touch = a.type === 'touchstart';
      if (touch !== (type === 'touchend')) return false;
      const p = touch ? [...e.changedTouches].find((pt) => pt.identifier === a.id) : e;
      if (!p || (!touch && p.pointerId !== a.id)) return false;
      down = null;
      if (Math.hypot(p.clientX - a.x, p.clientY - a.y) > 12 || !enabled()) return false;
      toggle(a);
      echo = { icon: a.icon, until: performance.now() + 550 };
      // Prevent the compatibility click on the trigger only, not the second
      // tap on the option. The next real press clears the echo immediately.
      return touch || a.independent;
    } else if (type === 'click') {
      const last = echo;
      echo = null;
      if (
        last &&
        e.detail > 0 &&
        performance.now() < last.until &&
        last.icon.contains(t) &&
        !t.closest(options)
      )
        return true;
      const a = pinned;
      if (
        a?.independent &&
        !a.preview &&
        e.isTrusted &&
        e.detail > 0 &&
        t !== ui.host &&
        !t?.closest?.(playerControls)
      ) {
        if (performance.now() - a.at > 450) close('点按外部');
        return true;
      }
      if (a && a.name === '画质' && (a.icon.contains(t) || t?.closest?.(playerPopups))) {
        // Let the site process the option before dispatching leave.
        setTimeout(() => {
          if (pinned === a) close();
        }, 0);
      }
    } else if (
      type === 'wheel' &&
      pinned &&
      !pinned.independent &&
      !pinned.icon.contains(t) &&
      !t?.closest?.(playerPopups)
    ) {
      close();
    }
    return false;
  };
  window.addEventListener('resize', reset);
  return { close, reset };
}

// Build the onboarding dialog in the isolated extension world.
function buildGuide(guide, speedPercent, seekBandHeight) {
  const sideHint = `<div class="speedZone"><strong>按住 ${holdMs / 1000} 秒</strong><span>2× 播放</span><span>↓ 下滑锁定</span></div>`;
  guide.innerHTML = `<style>
#guide{position:fixed;inset:0;margin:0;border:0;padding:0;width:100vw;height:100dvh;max-width:none;max-height:none;background:transparent;color:#fff;font:500 15px/1.5 system-ui;pointer-events:auto;touch-action:none}
#guide::backdrop{background:#080b10aa}
#map{position:absolute;display:grid;grid-template-rows:1fr ${seekBandHeight}px 44px;overflow:hidden;border-radius:18px;box-shadow:inset 0 0 0 1px #ffffff30;text-align:center;text-shadow:0 1px 5px #0009}
#mainZone{display:grid;grid-template-columns:${speedPercent}% 1fr ${speedPercent}%;align-items:center;justify-items:center;min-height:0;min-width:0;background:#10131a45;container-type:inline-size}
.speedZone{align-self:stretch;width:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;background:#355b866e;border-right:1px dashed #c2def199;color:#e4f4ff}
.speedZone:last-child{border-right:0;border-left:1px dashed #c2def199}
.speedZone strong{font-size:clamp(15px,2cqw,22px)}
.speedZone span{font-size:clamp(12px,1.6cqw,16px)}
#guideCard{background:#11151ddb;border:1px solid #ffffff21;border-radius:22px;padding:clamp(10px,3vh,28px) clamp(14px,4vw,44px);backdrop-filter:blur(14px);max-width:96%;max-height:100%;overflow:auto;touch-action:pan-y}
#guideTitle{font-size:21px;font-weight:650;margin:0 0 12px}
#guideCard div{margin:6px 0}
#guideCard small{display:block;color:#bfc6d0;font-size:13px}
#guideCard button{background:#d8eee9;color:#14231f;padding:0 36px;margin:16px 0 8px;font-weight:650}
#bandZone,#barZone{display:grid;place-items:center;background:#244f4bd9;border-block:1px dashed #afe5d3aa}
#barZone{background:#191c25dc;border:0;position:relative}
#barZone:before{content:'';position:absolute;inset:50% 2% auto;height:3px;background:#ffffff73}
#barZone span{background:#21242d;border-radius:18px;padding:4px 14px;z-index:1}
@container(max-width:720px){#guideCard{padding:10px 5px;font-size:13px}#guideTitle{font-size:16px}#guideCard button{padding:0 12px}#guideCard small{display:none}}
@media(max-height:480px){#guideCard{font-size:13px;padding:6px 15px}#guideCard div,#guideTitle,#guideCard button{margin:2px 0}#guideCard small{display:none}}
</style><div id="map"><div id="mainZone">${sideHint}<div id="guideCard">
<h2 id="guideTitle">手势分区指南</h2>
<div>↔ 左右滑看作者作品 · 再滑收起</div>
<div>↕ 上下滑切换视频</div>
<div>两侧各占 ${speedPercent}% · 再次长按或点倍速按钮恢复</div>
<small>双指轻点清屏 · 双指张合缩放</small>
<button id="gotIt" autofocus>知道了</button>
<small>可在「抖滑」菜单中再次查看</small>
</div>${sideHint}</div>
<div id="bandZone">↔ 从这里横拖，按当前进度快退或快进</div>
<div id="barZone"><span>点按或拖动进度条，直接定位</span></div></div>`;
}

const defaultOptions = Object.freeze({
  hide: true,
  autoWebFull: false,
  on: true,
  speed: true,
  rate: 2,
  scrub: true,
  dist: 52,
});
function normalizeOptions(stored) {
  const options = { ...defaultOptions };
  for (const key of ['hide', 'on', 'speed', 'scrub', 'autoWebFull']) {
    if (typeof stored?.[key] === 'boolean') options[key] = stored[key];
  }
  if ([1.5, 1.75, 2].includes(stored?.rate)) options.rate = stored.rate;
  if ([36, 52, 80].includes(stored?.dist)) options.dist = stored.dist;
  return options;
}

function mountPanel(root) {
  const host = document.createElement('div'),
    ui = host.attachShadow({ mode: 'open' });
  host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none';
  root.append(host);
  ui.innerHTML = `<style>
:host([hidden]),:host([data-live]){display:none!important}*{box-sizing:border-box}button,aside,output{font:500 15px/1.4 system-ui;color:white;pointer-events:auto}
button,aside,output{border:1px solid #ffffff26;background:#191b23ed;box-shadow:0 5px 22px #0002;backdrop-filter:blur(18px)}
button{min-height:44px;border-radius:22px;padding:0 15px;cursor:pointer;touch-action:manipulation}
button:hover{background:#32333d}button:active{transform:scale(.97)}
#pill,#quick,#logMark{color:rgba(255,255,255,.78);background:rgba(12,14,18,.47);border:1px solid #ffffff14;box-shadow:none;backdrop-filter:blur(10px);text-shadow:0 1px 3px #0007;transition:background .16s,color .16s,opacity .26s}
:host([data-idle]) :is(#pill,#quick){opacity:0;pointer-events:none}
:host([data-idle]) :is(#pill,#quick):focus-visible{opacity:1;pointer-events:auto}
#pill:hover,#quick:hover{background:rgba(12,14,18,.68);color:#fff}
#quick{margin-left:84px;padding:0 6px;font-variant-numeric:tabular-nums;font-weight:650;min-width:52px}#quick[aria-pressed=true]{background:rgba(21,49,46,.63);color:#c4e4da}
#quick,#pill,aside{position:absolute;left:var(--x,16px);top:var(--y,80px)}
#logMark{margin-left:145px;padding:0 11px;display:flex;align-items:center;gap:6px;font-size:13px;touch-action:manipulation}
#logMark::before{content:"";width:7px;height:7px;background:#ffae72;border-radius:50%}
#logRecord[aria-pressed=true]{color:#ffbc87}
#logStatus{margin:5px 6px 9px;font-size:12px;line-height:1.45}
#logActions{display:flex;gap:6px}
#logActions button{margin:0 0 6px;justify-content:center;font-size:13px}
#pill{display:flex;gap:8px;align-items:center;font-size:14px}
i{width:9px;height:9px;border-radius:50%;background:#94bbaeaa}i.off{background:#aaa}
aside{margin-top:50px;width:min(288px,90vw);border-radius:20px;padding:10px;max-height:min(65vh,calc(100vh - var(--y,80px) - 64px));overflow:auto;overscroll-behavior:contain}
aside button{display:flex;align-items:center;justify-content:space-between;width:100%;background:transparent;border:0;border-radius:11px;box-shadow:none;backdrop-filter:none;padding:0 11px}
aside button:hover,aside button:focus-visible{background:#ffffff0d}
aside:not([data-more]) .secondary,aside:not([data-more]) #logRecord:not([aria-pressed=true]),aside[data-more] #home{display:none}
#speed{padding:11px 8px 12px;border-block:1px solid #ffffff16;margin:6px 0}
#speed span{margin-left:3px;color:#d5d7df;font-size:14px}
#rates{display:grid;grid-template-columns:repeat(4,1fr);gap:3px;margin-top:9px;background:#0003;padding:3px;border-radius:12px}
#rates button{margin:0;justify-content:center;padding:0;font-size:14px;border-radius:9px}
#rates button[aria-pressed=true]{color:#9ff5df;background:#67e4d022;box-shadow:inset 0 0 0 1px #77e7d766}
#autoWebFull b{display:flex;align-items:center;width:38px;height:23px;border-radius:14px;background:#ffffff30;padding:3px;font-size:0}
#autoWebFull b:before{content:"";width:17px;height:17px;border-radius:50%;background:white}
#autoWebFull[aria-checked=true] b{background:#64d9c4;justify-content:flex-end}
#autoWebFull[aria-checked=true] b:before{background:#13332f}
#more b,#help b,#back b{color:#b9bfca;font:22px system-ui}
#back{justify-content:flex-start;gap:9px}
.pairs{display:grid;grid-template-columns:1fr 1fr;gap:5px;margin:5px 0}
.pairs button{background:#ffffff0b;font-size:14px;padding:0 9px}
aside details{padding:10px 11px;cursor:pointer;color:#c2c4ce;font-size:13px}
b{color:#77e7d7;font-size:14px}p{font-size:13px;color:#c2c4ce;line-height:1.7;margin:12px 4px 4px}
output{position:absolute;left:50%;top:16%;transform:translateX(-50%);padding:10px 22px;border-radius:22px;pointer-events:none}
#pill[data-update]:after{content:"";position:absolute;right:1px;top:1px;background:#5cf4cd;height:9px;width:9px;border-radius:50%}
#pill[data-update] i{background:#5cf4cd;box-shadow:0 0 0 3px #5cf4cd42}
#getUpdate{display:block;padding:10px 8px;margin:4px;background:#74f4d21a;color:#92ffe7;border-radius:10px;font-size:14px;text-decoration:none}
#updateStatus:empty{display:none}
.barTap{position:fixed;min-height:0;border:0;background:transparent!important;padding:0;box-shadow:none;backdrop-filter:none;touch-action:none;border-radius:6px;outline-offset:-2px;transform:none!important}
.barTap:focus-visible{outline:2px solid #99f2da}
#playerTools button{justify-content:center}
#touchMenu{position:fixed;z-index:2;pointer-events:auto;box-sizing:border-box;width:min(200px,94vw);padding:8px;border:1px solid #ffffff26;border-radius:18px;background:#17181df7;color:#fff;box-shadow:0 8px 30px #0005;font:500 15px/1.4 system-ui;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;user-select:none}
#touchMenu header{color:#c7c8d0;font-size:13px;padding:6px 10px 7px}
#touchMenu button{border:none;box-shadow:none;background:transparent;border-radius:11px;display:flex;align-items:center;justify-content:space-between;width:100%;min-height:46px;text-align:left;padding:6px 10px;gap:6px}
#touchMenu button[aria-pressed=true]{color:#99f2da;background:#63d4b81c}
#touchMenu button[aria-pressed=true]::after{content:"✓"}
#touchMenu button:hover,#touchMenu button:active{background-color:#ffffff1c}
#touchMenu button:disabled{opacity:.5}
#touchMenu input{width:calc(100% - 20px);margin:2px 10px;height:44px;touch-action:none;accent-color:#92e5d1}
#touchMenu input::-webkit-slider-thumb{scale:1.45}
#touchMenu[data-kind="音量"]{width:min(260px,94vw)}
:host([data-choosing]) #seek:not(.drag){opacity:0}
[hidden]{display:none!important}</style>
<section id="touchMenu" role="group" hidden></section>
<button id="barRate" class="barTap" hidden aria-label="选择播放速度" aria-controls="touchMenu"></button>
<button id="barVolume" class="barTap" hidden aria-label="调整视频音量" aria-controls="touchMenu"></button>
<button id="pill" aria-expanded="false"><i></i>抖滑</button>
<button id="quick" aria-label="切换 2 倍速" aria-pressed="false">2×</button>
<button hidden id="logMark" aria-label="标记卡顿">标记卡顿</button>
<aside hidden aria-label="抖滑设置">
<div id="home">
<button id="help">手势指南<b aria-hidden="true">›</b></button>
<button id="autoWebFull" role="switch" aria-checked="false">打开时自动网页全屏<b aria-hidden="true"></b></button>
<div id="speed" role="group" aria-labelledby="speedLabel" title="在视频两侧长按 ${holdMs / 1000} 秒"><span id="speedLabel">长按倍速</span><div id="rates"><button data-rate="1.5">1.5×</button>
<button data-rate="1.75">1.75×</button>
<button data-rate="2">2×</button>
<button data-rate="0">关</button></div></div>
<button id="more">更多设置<b aria-hidden="true">›</b></button>
</div>
<div class="secondary">
<button id="back" aria-label="返回主菜单"><b aria-hidden="true">‹</b>返回</button>
<div class="pairs">
<button id="on">滑动切换<b></b></button><button id="dist">灵敏度<b></b></button>
<button id="scrub">进度条<b></b></button><button id="hide">自动隐藏<b></b></button>
<button id="clean">清屏<b>关</b></button><button id="zoom">缩放<b>1×</b></button>
</div>
<div id="playerTools" class="pairs"><button id="openRate">播放速度</button><button id="openVolume">视频音量</button></div>
<button id="full">浏览器全屏<b>⛶</b></button>
</div>
<button id="logRecord" aria-describedby="logStatus">开始记录手势</button>
<div class="secondary">
<p id="logStatus" role="status"></p>
<div id="logActions"><button hidden id="logExport">导出上次记录</button><button hidden id="logClear">清除记录</button></div>
<details><summary>最近手势</summary><p id="lastInput">暂无记录</p></details>
${updateLink}
${updateControls}
</div></aside><output hidden></output>`;
  return { host, ui };
}
function renderPanel(ui, opts) {
  const $ = (selector) => ui.querySelector(selector);
  const quick = $('#quick');
  $('i').classList.toggle('off', !opts.on);
  $('#hide b').textContent = opts.hide ? '3 秒' : '关';
  $('#autoWebFull').setAttribute('aria-checked', String(opts.autoWebFull));
  $('#on b').textContent = opts.on ? '开' : '关';
  for (const button of ui.querySelectorAll('#rates button'))
    button.setAttribute(
      'aria-pressed',
      String(Number(button.dataset.rate) === (opts.speed ? opts.rate : 0)),
    );
  quick.textContent = opts.rate + '×';
  quick.setAttribute('aria-label', '切换 ' + opts.rate + ' 倍速');
  for (const label of ui.querySelectorAll('.speedZone span:first-of-type'))
    label.textContent = opts.speed ? opts.rate + '× 播放' : '长按已关闭';
  for (const hint of ui.querySelectorAll('.speedZone span:last-of-type'))
    hint.textContent = opts.speed ? '↓ 下滑锁定' : '可在菜单开启';
  $('#scrub b').textContent = opts.scrub ? '开' : '关';
  $('#dist b').textContent = { 36: '高', 52: '标准', 80: '低' }[opts.dist];
}

  function mount() {
    const root = document.documentElement;
    if (!root.hasAttribute('data-douslide-mounted')) GM_addStyle("html.dt-on\n  :is([data-e2e='feed-active-video'], [data-e2e='feed-item'], .xgplayer, video, .dySwiperSlide) {\n  touch-action: pinch-zoom;\n  -webkit-user-select: none;\n  user-select: none;\n}\nhtml.dt-on :is([data-e2e='feed-active-video'], .xgplayer) img {\n  -webkit-user-drag: none;\n}\nhtml.dt-on :is([data-e2e='video-switch-next-arrow'], [data-e2e='video-switch-prev-arrow']) {\n  min-width: 44px;\n  min-height: 44px;\n  display: grid;\n  place-items: center;\n}\nhtml.dt-on :is(.xgplayer, video, xg-video-container) {\n  -webkit-touch-callout: none;\n  -webkit-user-select: none !important;\n}\nhtml.dt-on .dt-works {\n  touch-action: pan-y pinch-zoom;\n  overscroll-behavior-x: contain;\n}\nhtml.dt-on {\n  overscroll-behavior-x: none;\n}\nhtml.dt-on .dt-comments {\n  touch-action: pan-y pinch-zoom;\n  overscroll-behavior: contain;\n}\nhtml.dt-on :is(.xgplayer, video, xg-video-container) {\n  touch-action: none;\n}\n.dt-follow {\n  translate: var(--dt-panel) 0 !important;\n  transition: none !important;\n  will-change: translate;\n}\nvideo.dt-zoom {\n  scale: var(--dt-scale) !important;\n  transform-origin: var(--dt-origin) !important;\n}\n:where(.xgplayer, xg-video-container):has(video.dt-zoom) {\n  overflow: hidden !important;\n}\n.dt-clean\n  :is(\n    .xgplayer-controls,\n    .douyin-player-controls,\n    dy-controls,\n    xg-controls,\n    [data-e2e='video-desc'],\n    [data-e2e='video-author-name'],\n    [data-e2e='feed-video-desc'],\n    [data-e2e='video-player-sidebar']\n  ) {\n  visibility: hidden !important;\n  pointer-events: none !important;\n}\n.dt-clean :not(:has(video)):not(video):not(:has([role='tab'])) {\n  visibility: hidden !important;\n  pointer-events: none !important;\n}\n.dt-clean video {\n  visibility: visible !important;\n  pointer-events: auto !important;\n}\n/* The site's transient flyout can stay mounted for its own event handlers.\n   Clip it to the original trigger while the touch panel is in front. */\nhtml.dt-on [data-dt-clip] {\n  clip-path: inset(0) !important;\n}\n@supports not (scale: 1) {\n  video.dt-zoom {\n    transform: scale(var(--dt-scale)) !important;\n  }\n}\n/* Keep the site's controls visible between the first tap and the choice. */\nhtml.dt-on\n  :is(xg-controls, .xgplayer-controls, dy-controls, .douyin-player-controls)[data-dt-menu] {\n  opacity: 1 !important;\n  visibility: visible !important;\n  pointer-events: auto !important;\n}\n");
(() => {
  'use strict';
  const root = document.documentElement,
    active = '[data-e2e="feed-active-video"]',
    list = '[data-e2e="slideList"]';
  const area = active + ',[data-e2e="feed-item"],.xgplayer,.dySwiperSlide,video';
  const exclude =
    'button,a,input,textarea,select,[role=slider],[role=button],[contenteditable=true],[data-e2e*="comment"],[role=dialog] input,' +
    playerControls +
    ',' +
    nativeTimeline;
  const visible = (n) => {
    const r = n.getBoundingClientRect();
    return (
      r.width > 0 &&
      r.height > 0 &&
      r.bottom > 0 &&
      r.top < innerHeight &&
      r.right > 0 &&
      r.left < innerWidth &&
      getComputedStyle(n).visibility !== 'hidden'
    );
  };
  const find = (s, p = document) => [...p.querySelectorAll(s)].find(visible);
  if (!claimPlayer(root)) return;
  const { host, ui } = mountPanel(root);
  const $ = (s) => ui.querySelector(s),
    panel = $('aside'),
    pill = $('#pill'),
    tip = $('output');
  let opts = { ...defaultOptions },
    g = null,
    timer,
    block = null;
  const historyLabels = [];
  function trace(type, result) {
    const label = type + ' · ' + result;
    if (historyLabels[0] === label) return;
    historyLabels.unshift(label);
    historyLabels.length = Math.min(historyLabels.length, 4);
    $('#lastInput').textContent = historyLabels.join(' / ');
  }
  function toast(msg, ms = 800) {
    clearTimeout(timer);
    tip.textContent = msg;
    tip.hidden = false;
    timer = setTimeout(() => (tip.hidden = true), ms);
  }
  function menu(show) {
    wake();
    if (show) showMore(false);
    panel.hidden = !show;
    pill.setAttribute('aria-expanded', String(show));
  }
  function showMore(show, keyboard = false) {
    panel.toggleAttribute('data-more', show);
    panel.scrollTop = 0;
    if (keyboard) $(show ? '#back' : '#more').focus();
  }
  $('#more').onclick = (e) => showMore(true, e.detail === 0);
  $('#back').onclick = (e) => showMore(false, e.detail === 0);
  function render() {
    root.classList.toggle('dt-on', opts.on && !host.hasAttribute('data-live'));
    renderPanel(ui, opts);
  }
  function persist(patch) {
    saveOptions(patch).catch(() => toast('设置未保存，请刷新页面重试', 1800));
  }
  function saveOptionsAndRender(patch) {
    // Other Douyin windows may have changed unrelated preferences.
    persist(patch);
    render();
    wake();
  }
  for (const button of ui.querySelectorAll('#rates button')) {
    button.onclick = () => {
      const rate = Number(button.dataset.rate);
      opts.speed = rate !== 0;
      if (rate) opts.rate = rate;
      if (locked) {
        if (!rate || !ownsSpeed(locked) || locked.v !== activeVideo()) unlock();
        else locked.v.playbackRate = locked.rate = rate;
      }
      saveOptionsAndRender({ speed: opts.speed, rate: opts.rate });
    };
  }
  for (const k of ['on', 'scrub', 'dist', 'hide'])
    $('#' + k).onclick = () => {
      if (k === 'on' || k === 'scrub') cancelInput();
      opts[k] = k === 'dist' ? { 36: 52, 52: 80, 80: 36 }[opts.dist] : !opts[k];
      gestureRecorder?.write('option', { name: k, value: opts[k] });
      saveOptionsAndRender({ [k]: opts[k] });
    };
  installUpdateMenu(ui, wake);
  const quick = $('#quick');
  let locked = null;
  function playing(scope = document) {
    let best;
    for (const candidate of scope.querySelectorAll('video')) {
      if (!visible(candidate)) continue;
      if (
        !best ||
        (best.paused && !candidate.paused) ||
        (best.paused === candidate.paused &&
          candidate.clientWidth * candidate.clientHeight > best.clientWidth * best.clientHeight)
      )
        best = candidate;
    }
    return best;
  }
  function unlock() {
    if (!locked) return;
    restoreSpeed(locked);
    locked = null;
    quick.setAttribute('aria-pressed', 'false');
  }
  quick.onclick = () => toggleFast(activeVideo());
  function toggleFast(v) {
    menu(false);
    if (locked && (locked.v !== v || !ownsSpeed(locked))) unlock();
    if (locked) {
      unlock();
      toast('已恢复原速');
      return;
    }
    if (!v || v.paused) return toast('请先播放视频');
    locked = applySpeed(v, opts.rate);
    quick.setAttribute('aria-pressed', 'true');
    toast('已开启 ' + opts.rate + '× · 再点恢复');
  }
  window.addEventListener('pagehide', unlock);
  pill.onclick = () => menu(panel.hidden);
  let pendingWebFull = false;
  $('#autoWebFull').onclick = () => {
    opts.autoWebFull = !opts.autoWebFull;
    pendingWebFull = opts.autoWebFull;
    saveOptionsAndRender({ autoWebFull: opts.autoWebFull });
    if (pendingWebFull) {
      menu(false);
      layout();
      if (pendingWebFull) toast('播放器就绪后将进入网页全屏', 1800);
    }
  };
  window.addEventListener(
    'click',
    (e) => {
      if (pendingWebFull && e.isTrusted && e.target?.closest?.(webFullSelector))
        pendingWebFull = false;
    },
    true,
  );
  $('#full').onclick = async () => {
    pendingWebFull = false;
    menu(false);
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await root.requestFullscreen();
    } catch {
      toast('请使用浏览器全屏');
    }
  };
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.isTrusted && ['Escape', 'y', 'Y'].includes(e.key)) pendingWebFull = false;
      if (e.isTrusted && ['Escape', 'ArrowUp', 'ArrowDown'].includes(e.key)) feedTurns.cancel();
      if (e.key === 'Escape') {
        if (controlTap.close()) {
          e.preventDefault();
          e.stopImmediatePropagation();
          return;
        }
        if (guide.open) {
          e.preventDefault();
          e.stopImmediatePropagation();
          guide.close();
          return;
        }
        if (!panel.hidden) menu(false);
        else if (zoomed) resetZoom();
        else if (cleanBox) clean(false);
        else if (commentsOpen()) closeComments();
      }
    },
    true,
  );
  // Use only the current player's visible nickname. Neighbouring cards may
  // already be mounted, so a document-wide first author link is ambiguous.
  function currentNick(t) {
    const scope =
      t?.closest?.(active + ',[data-e2e="feed-item"]') ||
      find(active) ||
      find(list) ||
      find('.xgplayer');
    if (!scope) return null;
    const picture = scope.querySelector('video') || scope;
    const r = picture.getBoundingClientRect();
    // Most layouts put the author inside this card. Search the wider feed
    // only when the site renders its caption in a sibling overlay.
    const local = findNickIn(scope, r);
    if (local) return local;
    const parent = scope.closest(list) || scope.parentElement;
    return parent && parent !== scope ? findNickIn(parent, r, scope) : null;
  }
  function findNickIn(search, r, skip) {
    const walker = document.createTreeWalker(search, NodeFilter.SHOW_TEXT);
    let best = null,
      score = Infinity;
    while (walker.nextNode()) {
      const n = walker.currentNode,
        label = n.nodeValue.trim();
      if (!/^[@＠]/.test(label) || label.length > 100) continue;
      const el = n.parentElement;
      if (
        !el ||
        skip?.contains(el) ||
        el.closest('a,button,[role=tab],[data-e2e*="comment"],[contenteditable=true]') ||
        !visible(el)
      )
        continue;
      const b = el.getBoundingClientRect();
      if (
        b.top < Math.max(0, r.top) + r.height * 0.38 ||
        b.top > r.bottom ||
        b.left > innerWidth * 0.56 ||
        b.height > 90
      )
        continue;
      const weight = Math.abs(b.top - (Math.min(innerHeight, r.bottom) - 90)) + b.left * 0.5;
      if (weight < score) {
        score = weight;
        best = el;
      }
    }
    return best;
  }
  let worksPanel = null,
    openedBy = null,
    worksChange = null;
  function inWorks(t) {
    // The site may create the drawer between the click and our layout pass.
    if (!worksPanel && t.closest('#relatedVideoCard')) syncWorks();
    if (t.closest('.dt-works')) return true;
    // The website may mount the scroll pane next to the tab strip.
    if (!worksPanel?.isConnected || !t.getBoundingClientRect) return false;
    const r = t.getBoundingClientRect(),
      tab = worksTab();
    return (
      !!tab &&
      r.left > innerWidth * 0.45 &&
      r.right > tab.getBoundingClientRect().left - 260 &&
      r.bottom > tab.getBoundingClientRect().top &&
      !t.closest('nav,header,input,textarea')
    );
  }
  // A click on the nickname toggles the drawer. During a transition the tab
  // still describes the old state, so remember the user's last intent and
  // wait for the first click to take effect before issuing another one.
  function cancelWorksChange() {
    if (worksChange) clearTimeout(worksChange.timer);
    worksChange = null;
  }
  function samePlayer(a) {
    return a.video === activeVideo() && a.src === a.video?.currentSrc;
  }
  function queueWorksSwipe() {
    if (!worksChange) return false;
    if (!samePlayer(worksChange)) {
      cancelWorksChange();
      return false;
    }
    worksChange.wanted = !worksChange.wanted;
    trace('作品列表', worksChange.wanted ? '待展开' : '待收起');
    return true;
  }
  function dismissSwipe() {
    if (queueWorksSwipe()) return true;
    if (!syncWorks()) return false;
    requestWorks(false);
    return true;
  }
  function worksAnimating(box) {
    // The tab can become visible before the drawer accepts another click.
    return [box, box?.parentElement].some((node) =>
      node
        ?.getAnimations?.()
        .some(
          (a) =>
            a.playState === 'running' &&
            /^(transform|translate|width|max-width|left|right)$/.test(a.transitionProperty),
        ),
    );
  }
  function requestWorks(open, t) {
    const nick =
      currentNick(t) ||
      (!open && openedBy?.nick.isConnected && samePlayer(openedBy) && visible(openedBy.nick)
        ? openedBy.nick
        : null);
    if (!nick) return toast(open ? '请在视频左下角点作者昵称' : '请点作者昵称收起作品');
    const video = activeVideo();
    const change = { video, src: video?.currentSrc, wanted: open };
    worksChange = change;
    openedBy = open ? { ...change, nick } : null;
    const start = performance.now();
    const previousBox = worksPanel;
    nick.click();
    trace('作品列表', open ? '展开' : '收起');
    function check() {
      if (worksChange !== change) return;
      if (document.hidden || !samePlayer(change)) return cancelWorksChange();
      const shown = syncWorks();
      const elapsed = performance.now() - start;
      // The compositor can finish before the site's transition-end handler
      // has re-enabled its toggle. Confirm idle on two consecutive samples.
      const ready = shown === open && elapsed >= 180 && !worksAnimating(worksPanel || previousBox);
      if (ready && change.ready) {
        cancelWorksChange();
        if (change.wanted !== shown) requestWorks(change.wanted);
      } else if (elapsed < 720) {
        change.ready = ready;
        change.timer = setTimeout(check, 40);
      } else {
        // Never blindly retry a toggle, which could undo a delayed open.
        cancelWorksChange();
        trace('作品列表', '未确认切换');
      }
    }
    syncWorks();
    requestAnimationFrame(check);
  }
  // Douyin keeps a collapsed panel mounted and clipped behind the player.
  // Check hit testing as well as layout bounds before intercepting a later tap.
  function exposed(n) {
    if (!n || !visible(n)) return false;
    const r = n.getBoundingClientRect();
    for (const x of [0.5, 0.28, 0.72]) {
      const hit = document.elementFromPoint(r.left + r.width * x, r.top + r.height / 2);
      if (hit && (hit === n || n.contains(hit))) return true;
    }
    return false;
  }
  function worksTab() {
    return [...document.querySelectorAll('[role="tab"]')].find(
      (n) =>
        n.getAttribute('aria-selected') !== 'false' &&
        /^(TA|他|她)的作品$/i.test(n.textContent.replace(/\s/g, '')) &&
        (exposed(n) || n.closest('.dt-follow')),
    );
  }
  function syncWorks() {
    const tab = worksTab();
    let box = tab;
    if (tab) {
      const r = tab.getBoundingClientRect();
      for (let n = tab.parentElement; n && n !== document.body; n = n.parentElement) {
        const b = n.getBoundingClientRect();
        if (b.width > innerWidth * 0.65 || b.left < innerWidth * 0.27) break;
        if (b.height > innerHeight * 0.35 && b.width > 180 && b.top <= r.top) box = n;
      }
    }
    if (worksPanel !== box) {
      worksPanel?.classList.remove('dt-works');
      worksPanel = box;
      box?.classList.add('dt-works');
    }
    return !!tab;
  }
  function showWorks(t) {
    requestWorks(true, t);
  }
  // Idle controls stay reachable by touch, keyboard, or a small pointer movement.
  let idleTimer = 0,
    idleAt = 0;
  function hideIfIdle() {
    idleTimer = 0;
    if (!opts.hide) return;
    const remaining = idleAt - performance.now();
    if (remaining > 0) {
      idleTimer = setTimeout(hideIfIdle, remaining);
      return;
    }
    if (!panel.hidden || g || ui.querySelector('.drag') || pinching) return wake();
    host.setAttribute('data-idle', '');
  }
  function wake() {
    if (host.hasAttribute('data-idle')) host.removeAttribute('data-idle');
    if (!opts.hide) return;
    idleAt = performance.now() + 3000;
    if (!idleTimer) idleTimer = setTimeout(hideIfIdle, 3000);
  }
  window.addEventListener('pointerdown', wake, true);
  window.addEventListener(
    'pointermove',
    (e) => {
      if (!e.buttons && e.pointerType === 'mouse') wake();
    },
    true,
  );
  window.addEventListener('keydown', wake, true);
  ui.addEventListener('focusin', wake);
  function activeVideo() {
    const current = find(active);
    return (current && playing(current)) || playing();
  }
  let cleanBox = null,
    cleanVideo = null,
    zoomed = null,
    zoomSrc = null,
    zoom = 1,
    pinching = null,
    multiUntil = 0;
  function resetZoom() {
    if (!zoomed) return;
    zoomed.classList.remove('dt-zoom');
    zoomed.style.removeProperty('--dt-scale');
    zoomed.style.removeProperty('--dt-origin');
    zoomed = null;
    zoomSrc = null;
    zoom = 1;
    $('#zoom b').textContent = '1×';
  }
  function zoomTo(v, scale, x, y) {
    if (!v) return;
    if (zoomed !== v || zoomSrc !== v.currentSrc) resetZoom();
    if (scale <= 1.025) {
      resetZoom();
      return;
    }
    if (!zoomed) {
      const b = v.getBoundingClientRect();
      v.style.setProperty(
        '--dt-origin',
        (x == null ? 50 : Math.max(0, Math.min(100, (100 * (x - b.left)) / b.width))) +
          '% ' +
          (y == null ? 50 : Math.max(0, Math.min(100, (100 * (y - b.top)) / b.height))) +
          '%',
      );
    }
    zoomed = v;
    zoomSrc = v.currentSrc;
    zoom = Math.min(3, scale);
    v.style.setProperty('--dt-scale', zoom);
    v.classList.add('dt-zoom');
  }
  function clean(on) {
    cleanBox?.classList.remove('dt-clean');
    cleanBox = null;
    cleanVideo = null;
    if (on) {
      const v = activeVideo();
      cleanBox = v?.closest(active + ',[data-e2e="feed-item"]') || v?.closest('.xgplayer');
      if (!cleanBox) return toast('请先打开视频');
      cleanVideo = { v, src: v.currentSrc };
      cleanBox.classList.add('dt-clean');
    }
    $('#clean b').textContent = cleanBox ? '开' : '关';
    if (cleanBox) {
      host.setAttribute('data-idle', '');
    }
  }
  $('#clean').onclick = () => {
    menu(false);
    clean(!cleanBox);
  };
  $('#zoom').onclick = () => {
    const v = activeVideo();
    if (!v) return toast('请先打开视频');
    zoomTo(v, zoom >= 2.9 ? 1 : zoom + 0.5);
    $('#zoom b').textContent = zoom + '×';
  };
  function multi(e) {
    if (
      e.type === 'wheel' &&
      e.ctrlKey &&
      !onComment(e.target) &&
      !inWorks(e.target) &&
      gestureTarget(e.target)
    ) {
      const v = activeVideo();
      if (!v) return false;
      zoomTo(v, zoom * Math.exp(-e.deltaY * 0.009), e.clientX, e.clientY);
      toast(Math.round(zoom * 100) + '%', 550);
      return true;
    }
    if (!e.touches) return false;
    const touches = e.touches;
    if (
      e.type === 'touchstart' &&
      touches.length === 2 &&
      gestureTarget(e.target) &&
      !onComment(e.target) &&
      !inWorks(e.target)
    ) {
      const v = activeVideo();
      if (!v) return false;
      const [a, b] = touches;
      fingerSwipe = null;
      stop(true);
      pinching = {
        v,
        time: performance.now(),
        scale: zoom,
        dist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
        x: (a.clientX + b.clientX) / 2,
        y: (a.clientY + b.clientY) / 2,
        moved: false,
      };
      multiUntil = performance.now() + 650;
      return true;
    }
    if (!pinching) return false;
    const p = pinching;
    if (e.type === 'touchmove' && touches.length === 2) {
      const [a, b] = touches,
        distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      const midY = (a.clientY + b.clientY) / 2;
      if (Math.abs(distance - p.dist) > 7 || p.moved) {
        p.moved = true;
        zoomTo(p.v, pinchAmount(p.scale, p.dist, distance), p.x, p.y);
        toast(Math.round(zoom * 100) + '%', 500);
      } else if (Math.abs(midY - p.y) > 48) p.twoSwipe = true;
    }
    if (e.type === 'touchcancel' || !touches.length) {
      pinching = null;
      multiUntil = performance.now() + 420;
      if (e.type !== 'touchcancel' && !p.moved && (p.twoSwipe || performance.now() - p.time < 340))
        clean(!cleanBox);
      $('#zoom b').textContent = zoom + '×';
    }
    return true;
  }
  function sideBox(tab) {
    if (!tab) return null;
    let box = tab;
    for (let n = tab.parentElement; n && n !== document.body; n = n.parentElement) {
      const b = n.getBoundingClientRect();
      if (b.width > innerWidth * 0.7 || b.left < innerWidth * 0.2) break;
      if (b.width >= 180 && b.height > innerHeight * 0.32) box = n;
    }
    return box;
  }
  let commentsBox = null,
    lastComment = -Infinity;
  function commentTab() {
    return [...document.querySelectorAll('[role="tab"],.semi-tabs-tab')].find(
      (n) =>
        n.textContent.includes('评论') &&
        exposed(n) &&
        (n.getAttribute('aria-selected') === 'true' ||
          n.matches('.semi-tabs-tab-active,[data-state="active"]')),
    );
  }
  function commentsOpen() {
    const card = find('#relatedVideoCard');
    const selected = commentTab();
    const found =
      selected ||
      [...document.querySelectorAll('[data-e2e="comment-list"]')].find(exposed) ||
      (exposed(card) && card.innerText.includes('全部评论') && !worksTab() ? card : null);
    const box = found?.closest('#relatedVideoCard') || sideBox(found);
    if (box !== commentsBox) {
      commentsBox?.classList.remove('dt-comments');
      commentsBox = box;
      box?.classList.add('dt-comments');
    }
    return !!box;
  }
  function closeComments() {
    if (!commentsOpen()) return false;
    const now = performance.now();
    if (now - lastComment < 450) return true;
    const card =
      commentsBox.closest('#relatedVideoCard') || find('#relatedVideoCard') || commentsBox;
    const tab = commentTab() || find('[role="tab"]', card);
    const x =
      find('svg path[d^="M22.133 23.776"]', card)?.closest('svg') ||
      find(
        '[aria-label="关闭评论"],[aria-label="关闭"],[title="关闭"],[data-e2e="close-comment"]',
        card,
      ) ||
      find('.semi-tabs + div svg', card) ||
      (tab &&
        [...card.querySelectorAll('svg')].find((n) => {
          const b = n.getBoundingClientRect(),
            r = tab.getBoundingClientRect(),
            edge = card.getBoundingClientRect().right;
          return (
            visible(n) &&
            b.width <= 50 &&
            b.left > edge - 68 &&
            Math.abs(b.top + b.height / 2 - r.top - r.height / 2) < 22 &&
            !n.closest('[role="tab"]')
          );
        }));
    if (!x) {
      trace('评论', '无关闭按钮');
      return false;
    }
    lastComment = now;
    const target = x.closest('button,[role=button]') || x;
    target.dispatchEvent(
      new MouseEvent('click', { view: window, bubbles: true, cancelable: true }),
    );
    trace('评论', '收起');
    setTimeout(commentsOpen, 380);
    return true;
  }
  function onComment(t) {
    return (
      !!t?.closest?.('.dt-comments,[data-e2e="comment-list"]') ||
      !!(commentsBox && t?.closest?.('#relatedVideoCard'))
    );
  }
  function commentGesture(direction) {
    if (!commentsOpen()) return false;
    if (direction === 'left') closeComments();
    return true;
  }
  function lockSpeed(a) {
    if (
      !a?.boost ||
      a.pinned ||
      locked ||
      !a.video.isConnected ||
      !ownsSpeed(a.boost) ||
      a.video !== activeVideo()
    )
      return;
    locked = a.boost;
    a.pinned = true;
    quick.setAttribute('aria-pressed', 'true');
    wake();
    toast('已锁定 ' + locked.rate + '× · 再次长按恢复', 1250);
  }
  const motionOK = () =>
    CSS.supports('translate', '0px') && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  function followVideo(a, dy) {
    if (!a.video || !motionOK()) return;
    const v = a.video;
    if (!a.anim) {
      a.anim = v.animate([{ translate: '0 -1000px' }, { translate: '0 1000px' }], {
        duration: 2000,
        fill: 'both',
      });
      a.anim.pause();
    }
    a.offset = rubber(dy, v.clientHeight || innerHeight);
    a.anim.currentTime = 1000 + a.offset;
  }
  function rebound(a, commit) {
    if (!a.anim) return;
    a.anim.cancel();
    if (!a.video?.isConnected || !motionOK()) return;
    const y = a.offset || 0;
    const frames = commit
      ? [
          { translate: '0 ' + y + 'px' },
          { translate: '0 ' + y * 1.18 + 'px' },
          { translate: '0 0' },
        ]
      : [
          { translate: '0 ' + y + 'px' },
          { translate: '0 ' + -y * 0.065 + 'px', offset: 0.74 },
          { translate: '0 0' },
        ];
    a.video.animate(frames, { duration: commit ? 155 : 248, easing: 'cubic-bezier(.2,.75,.23,1)' });
  }
  // A nickname click toggles the real drawer. Never click to preview an
  // unconfirmed swipe: a delayed rollback can close the next real gesture.
  // Only an already-open drawer follows the finger before release.
  function movePanel(a, dx) {
    if (!motionOK() || !a || a.holdTriggered || a.comment || commentsBox) return;
    // dt-follow disables CSS transitions. Applying it as the previous
    // drawer closes can cut that transition short and lose the next click.
    if (worksChange) return;
    if (!a.slide) {
      if (Math.abs(dx) < 18) return;
      const box = sideBox(worksTab());
      if (!box || box.getBoundingClientRect().width < 150) return;
      a.slide = { box };
    }
    const { box } = a.slide;
    const width = box.getBoundingClientRect().width;
    box.style.setProperty('--dt-panel', Math.min(width - 2, Math.abs(dx)) + 'px');
    box.classList.add('dt-follow');
  }
  function settlePanel(a, commit) {
    if (!a?.slide) return false;
    const { box } = a.slide;
    a.slide = null;
    const start = getComputedStyle(box).translate;
    box.classList.remove('dt-follow');
    box.style.removeProperty('--dt-panel');
    if (commit) dismissSwipe();
    else
      box.animate([{ translate: start }, { translate: '0px' }], {
        duration: 180,
        easing: 'ease-out',
      });
    return true;
  }

  // Keep the native back/exit row reachable even before a live overlay
  // finishes mounting, including unlabeled icon-only buttons.
  function toolbarTop(top, height) {
    return Math.max(80, Math.min(height - 55, top + 80));
  }
  function liveRoom() {
    if (/^\/(?:live|webcast)(?:\/|$)/.test(location.pathname)) return true;
    const exit = find(
      '[aria-label*="退出直播"],[title*="退出直播"],[aria-label*="从直播退出"],[title*="从直播退出"],[data-e2e="live-room"],[data-e2e="live-room-close"]',
    );
    if (exit) return true;
    return [...document.querySelectorAll('iframe[src*="live.douyin.com"]')].some((frame) => {
      const r = frame.getBoundingClientRect();
      return r.width >= innerWidth * 0.5 && r.height >= innerHeight * 0.5 && visible(frame);
    });
  }
  function checkRoom() {
    const live = liveRoom();
    if (live !== host.hasAttribute('data-live')) {
      host.toggleAttribute('data-live', live);
      gestureRecorder?.write('room', { active: live });
      root.classList.toggle('dt-on', opts.on && !live);
      if (live) {
        cancelInput();
        if (guide.open) guide.close();
        if (cleanBox) clean(false);
        resetZoom();
        menu(false);
        unlock();
        tip.hidden = true;
      }
    }
    if (live) host.hidden = true;
    return live;
  }
  function layout() {
    if (document.hidden || checkRoom()) return;
    // A cached neighbouring player can remain visible. The current one may
    // also reuse its video node, so check both identity and source.
    const v = g?.speedStart || locked || zoomed || cleanBox ? activeVideo() : null;
    // Switching cards cancels a hold, but the next vertical stroke can
    // already be in progress on an edge of the outgoing video.
    if (
      g?.speedStart &&
      (g.holdTriggered || g.axis !== 'y') &&
      (g.video !== v || v?.currentSrc !== g.src)
    )
      stop(true);
    if (locked && (locked.v !== v || !ownsSpeed(locked))) unlock();
    if (zoomed && (zoomed !== v || zoomSrc !== v.currentSrc)) resetZoom();
    if (
      cleanBox &&
      (!cleanBox.isConnected ||
        !visible(cleanBox) ||
        cleanVideo.v !== v ||
        cleanVideo.src !== v.currentSrc)
    )
      clean(false);
    commentsOpen();
    syncWorks();
    const p = find(active) || find('.xgplayer') || find(list) || find('video');
    if (!p) {
      if (!host.hidden) {
        host.hidden = true;
        cancelInput();
        if (guide.open) guide.close();
        if (!panel.hidden) menu(false);
      }
      return;
    }
    if (host.hidden) host.hidden = false;
    // The feed mounts asynchronously. Retry discovery only until its first
    // page-mode control is ready, then respect manual exits across card changes.
    if (pendingWebFull && !guide.open && !g) {
      const scope = find(active) || activeVideo()?.closest('.xgplayer,.douyin-player');
      pendingWebFull = !enterWebFullscreen(scope);
    }
    const r = p.getBoundingClientRect();
    host.style.setProperty('--x', Math.max(10, Math.min(innerWidth - 306, r.left + 14)) + 'px');
    host.style.setProperty('--y', toolbarTop(r.top, innerHeight) + 'px');
  }
  setInterval(layout, 900);
  const screenSeek = installSeek(
    ui,
    activeVideo,
    () => opts.scrub && !host.hidden && !cleanBox,
    () => {
      feedTurns.cancel();
      menu(false);
      stop(true);
      block = null;
      recent = null;
    },
    trace,
    () => !!g || performance.now() - pan.time < 200,
  );
  const guide = document.createElement('dialog');
  const controlTap = installControlTap(
    () => opts.on && !host.hidden && !cleanBox && !guide.open,
    activeVideo,
    trace,
    ui,
    unlock,
    () => menu(false),
  );
  guide.id = 'guide';
  guide.setAttribute('aria-labelledby', 'guideTitle');
  buildGuide(guide, speedPercent, seekBandHeight);
  ui.append(guide);
  let pendingGuide = false,
    guideReadyAt = 0;
  function positionGuide() {
    const b = screenSeek.bounds();
    const r = (find(active) || find('.xgplayer') || find('video'))?.getBoundingClientRect();
    const top = Math.max(0, r?.top || 0);
    const v = activeVideo();
    const player = v && (v.closest('.xgplayer') || v).getBoundingClientRect();
    const real = b && b.top - top > 330 && b.bottom <= innerHeight + 1;
    const map = $('#map');
    map.classList.toggle('sample', !real);
    Object.assign(map.style, {
      left: real ? (player || b).left + 'px' : '3vw',
      width: real ? (player || b).width + 'px' : '94vw',
      top: real ? top + 'px' : '2vh',
      height: real ? b.bottom - top + 'px' : '96vh',
    });
    $('#guideTitle').textContent = real ? '手势分区指南' : '手势分区指南 · 视频示意';
  }
  function showGuide() {
    if (guide.open) return;
    pendingGuide = false;
    cancelInput();
    menu(false);
    tip.hidden = true;
    positionGuide();
    guide.showModal();
    persist({ zoneGuideSeen: true });
  }
  $('#help').onclick = showGuide;
  $('#gotIt').onclick = () => guide.close();
  guide.onclose = () => wake();
  window.addEventListener('popstate', layout);
  window.navigation?.addEventListener('currententrychange', layout);
  loadOptions({ ...defaultOptions, zoneGuideSeen: false }).then(
    (stored) => {
      opts = normalizeOptions(stored);
      pendingWebFull = opts.autoWebFull;
      pendingGuide = !stored?.zoneGuideSeen;
      render();
      wake();
      layout();
    },
    () => {
      render();
      wake();
      toast('暂时无法读取设置，已使用默认值', 1800);
    },
  );
  setInterval(() => {
    if (document.hidden) return;
    if (guide.open) {
      positionGuide();
      return;
    }
    if (!pendingGuide || host.hidden || g || cleanBox || !panel.hidden || ui.querySelector('.drag'))
      return;
    if (!guideReadyAt) guideReadyAt = performance.now();
    if (screenSeek.bounds() || performance.now() - guideReadyAt >= 2500) showGuide();
  }, 500);

  installGestureLog({
    ui,
    menu,
    toast,
    options: () => opts,
    player: () => {
      const video = activeVideo();
      return { video, card: video?.closest(active) || find(active) };
    },
    areaFor(t) {
      if (
        host.hidden ||
        guide.open ||
        t === host ||
        !t?.closest ||
        t.closest('input,textarea,select,[contenteditable=true]')
      )
        return null;
      if (t.closest('[data-e2e="video-switch-next-arrow"],[data-e2e="video-switch-prev-arrow"]'))
        return 'arrow';
      if (t.closest('.dt-works,.dt-comments,#relatedVideoCard,[data-e2e="comment-list"]'))
        return 'sidebar';
      if (t.closest(nativeTimeline)) return 'timeline';
      if (t.closest(playerControls)) return 'controls';
      if (!t.closest(area + ',' + list)) return 'outside';
      if (
        t.closest(
          'a[href^="https://live.douyin.com/"],a[href^="//live.douyin.com/"],a[href^="/live/"]',
        )
      )
        return 'live-link';
      return t.closest(exclude) ? 'excluded' : 'player';
    },
  });
  const feedTurns = createVideoTurns({
    activeVideo,
    find,
    active,
    list,
    trace,
    sendKey,
    recorder: () => gestureRecorder,
    enabled: () => opts.on && !document.hidden && !host.hidden && !guide.open,
  });
  const roll = { at: -Infinity, dy: 0, video: null };
  function resetRoll() {
    clearTimeout(roll.end);
    roll.anim?.cancel();
    Object.assign(roll, {
      anim: null,
      video: null,
      at: -Infinity,
      dy: 0,
      fired: false,
      quiet: 0,
      rising: 0,
      impulse: 0,
      period: 0,
      pulse: null,
    });
  }
  function finishVertical(d, target) {
    // Pointer/touch won. Consume any matching wheel tail but let the next
    // real contact start immediately, even within the same animation.
    fingerSwipe = null;
    resetRoll();
    const now = performance.now();
    Object.assign(roll, {
      at: now,
      firedAt: now,
      dy: d === 'next' ? 1 : -1,
      fired: true,
      released: true,
    });
    turn(d, target);
  }
  function verticalWheel(e, now, overOverlay) {
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
    const step = verticalStep(roll, e.deltaY * unit, now, opts.dist, !e.deltaMode);
    gestureRecorder?.wheel(
      e,
      step.tail
        ? overOverlay
          ? 'inertia-control'
          : 'inertia'
        : step.direction || (step.reset ? 'begin' : 'accumulate'),
      roll.dy,
    );
    if (step.tail) return true;
    clearTimeout(roll.end);
    if (step.reset) {
      rebound(roll, false);
      roll.anim = null;
      roll.video = activeVideo();
    }
    if (!g?.axis) followVideo(roll, -roll.dy);
    if (step.complete) {
      if (pan.time) resetPan(false);
      roll.released = !!(g || fingerSwipe);
      // Until this point a small wheel packet may be touch-driver noise.
      if (g) stop(true);
      fingerSwipe = null;
      rebound(roll, true);
      roll.anim = null;
      roll.video = null;
      turn(step.direction, e.target);
    } else {
      roll.end = setTimeout(() => {
        rebound(roll, false);
        roll.anim = null;
        roll.video = null;
      }, wheelIdleMs);
    }
    return true;
  }

  const pan = {};
  let speedTail = 0;
  function anchorFor(v, point) {
    return opts.scrub && !worksPanel && !commentsBox
      ? screenSeek.anchor(v, point.clientX, point.clientY)
      : null;
  }
  function horizontalMode(a, dx) {
    if (!a.anchor) return 'swipe';
    a.mode = 'seek';
    screenSeek.move(a.anchor, dx);
    return a.mode;
  }
  function speedWheel(e, now) {
    if (now < speedTail && e.deltaY < 0) {
      return true;
    }
    // Some touch drivers emit tiny wheel deltas during a stationary press.
    if (g?.speedStart && !g.moved && !g.holdTriggered && !e.deltaMode) {
      g.wheelX = (g.wheelX || 0) + e.deltaX;
      g.wheelY = (g.wheelY || 0) + e.deltaY;
      if (Math.hypot(g.wheelX, g.wheelY) < 12) return true;
    }
    if (!g?.holdTriggered) return false;
    if (e.deltaY < 0 && -e.deltaY > Math.abs(e.deltaX)) {
      lockSpeed(g);
      speedTail = now + 240;
    }
    return true;
  }
  let fingerSwipe = null;
  // A real new contact is stronger evidence than a fixed debounce window.
  // Retire the last wheel burst and any uncommitted animation at its boundary.
  function resetPan(commitSeek = true) {
    clearTimeout(pan.idle);
    if (pan.slide) settlePanel(pan, false);
    if (pan.mode === 'seek') screenSeek.end(pan.anchor, commitSeek);
    Object.assign(pan, { time: 0, mode: null, anchor: null, fired: false, quiet: 0, x: 0, y: 0 });
  }
  function finishHorizontal(d) {
    fingerSwipe = null;
    // A driver may deliver a wheel tail and a touchend after pointerup.
    // Mark this stroke consumed without blocking the next pointerdown.
    resetPan();
    resetRoll();
    const now = performance.now();
    Object.assign(pan, {
      time: now,
      firedAt: now,
      x: d === 'right' ? 1 : -1,
      fired: true,
      released: true,
    });
  }
  function cancelInput() {
    feedTurns.cancel();
    cancelWorksChange();
    openedBy = null;
    controlTap.reset();
    stop(true);
    resetPan(false);
    resetRoll();
    fingerSwipe = pinching = recent = block = null;
    speedTail = multiUntil = 0;
    screenSeek.cancel();
  }
  function gestureTarget(t) {
    if (!t?.closest || t === host || t.closest('input,textarea,[contenteditable=true]'))
      return false;
    if (inWorks(t) || onComment(t)) return true;
    if (t.closest(exclude)) return false;
    const node = t.closest(area);
    return node && node.getBoundingClientRect().width > 210;
  }
  function otherAxisTail(stream, at, now, delta) {
    if (!stream.fired || now - at >= wheelIdleMs) return false;
    return now - stream.firedAt < (stream.released ? wheelTailMs : 100) || Math.abs(delta) < 18;
  }
  const wheelFields =
    'input,textarea,select,[contenteditable=true],[role=slider],[role=dialog],#relatedVideoCard';
  function overWheelCard(t) {
    return (
      t !== host && t?.closest?.(area) && !t.closest(nativeTimeline) && !t.closest(wheelFields)
    );
  }
  // Some previews use a card-sized link for entering a room. Only accept
  // vertical scrolling on that surface. Taps and small controls stay native.
  function feedCover(t) {
    const cover = t.closest('a,button,[role=button]');
    const card =
      cover && t.closest('[data-e2e="feed-active-video"],[data-e2e="feed-item"],.dySwiperSlide');
    if (!card) return false;
    const r = cover.getBoundingClientRect();
    const bounds = card.getBoundingClientRect();
    return (
      r.width >= Math.max(210, bounds.width / 2) && r.height >= Math.max(160, bounds.height / 2)
    );
  }
  // During a card change the same wheel stroke can land on the timeline,
  // bottom bar or bare feed. Letting those packets reach the page can turn
  // a second video. Never extend the time window from an intercepted echo.
  function wheelEcho(e, now) {
    if (
      !roll.fired ||
      now - roll.firedAt > wheelTailMs ||
      now - roll.at > 80 ||
      e.deltaY * roll.dy <= 0 ||
      Math.abs(e.deltaY) < Math.abs(e.deltaX)
    )
      return false;
    const t = e.target;
    if (
      t === host ||
      !t?.closest?.(area + ',' + list) ||
      t.closest(wheelFields + ',' + playerPopups) ||
      onComment(t) ||
      inWorks(t)
    )
      return false;
    gestureRecorder?.wheel(e, 'inertia-control');
    return true;
  }
  routeGesture = (e) => {
    if (host.hidden) return false;
    if (guide.open) return e.type === 'wheel';
    // Leave fresh interactions on native controls to the player.
    if (
      !g &&
      !pinching &&
      (e.type === 'touchstart' || e.type === 'wheel') &&
      e.target?.closest?.(playerControls)
    )
      return e.type === 'wheel' && opts.on && !e.ctrlKey && wheelEcho(e, performance.now());
    if (opts.on && multi(e)) return true;
    if (!opts.on || e.ctrlKey) return false;
    const now = performance.now();
    if (e.type === 'wheel') {
      if (speedWheel(e, now)) {
        gestureRecorder?.wheel(e, 'hold');
        return true;
      }
      const eligible = gestureTarget(e.target);
      const vertical = Math.abs(e.deltaY) > Math.abs(e.deltaX) * 1.25;
      // Once a vertical stroke has turned a video, its fading diagonal
      // samples must not start a second, native scroll on the new card.
      if (
        !vertical &&
        roll.fired &&
        e.deltaY * roll.dy > 0 &&
        Math.abs(e.deltaY) * 1.25 >= Math.abs(e.deltaX) &&
        now - roll.at <= wheelIdleMs &&
        pan.mode !== 'seek' &&
        overWheelCard(e.target) &&
        !onComment(e.target) &&
        !inWorks(e.target)
      ) {
        // Keep measuring cadence so the next contact can be recognized
        // even if the entire preceding tail was diagonal.
        roll.period = wheelPeriod(roll.period, now - roll.at);
        roll.at = now;
        gestureRecorder?.wheel(e, eligible ? 'inertia' : 'inertia-control');
        return true;
      }
      // A new card can put a link or button under an active scroll. Keep
      // classifying that stream, including new strokes over the overlay.
      // A full-card preview can also receive the first scroll after a pause.
      const overOverlay =
        vertical &&
        !eligible &&
        overWheelCard(e.target) &&
        (now - roll.at <= (roll.fired ? wheelTailMs : wheelIdleMs) || feedCover(e.target));
      if (!eligible && !overOverlay && !(pan.mode === 'seek' && now - pan.time < 200)) {
        if (wheelEcho(e, now)) return true;
        gestureRecorder?.wheel(e, 'excluded');
        return false;
      }
      if (vertical) {
        if (onComment(e.target) || inWorks(e.target) || e.target.closest('[data-e2e*="comment"]')) {
          gestureRecorder?.wheel(e, 'sidebar');
          return false;
        }
        if (
          (g?.axis === 'x' && now - (g.sampleAt ?? g.start) < 400) ||
          (fingerSwipe?.horizontal && now - fingerSwipe.sampleAt < 400) ||
          otherAxisTail(pan, pan.time, now, e.deltaY) ||
          (pan.mode === 'seek' && now - pan.time < wheelIdleMs)
        ) {
          gestureRecorder?.wheel(e, pan.mode === 'seek' ? 'seek' : 'horizontal-priority');
          return true;
        }
        return verticalWheel(e, now, overOverlay);
      }
      if (!e.deltaX) return false;
      if (g?.axis === 'y' || fingerSwipe?.vertical || otherAxisTail(roll, roll.at, now, e.deltaX))
        return true;
      if (startsPan(pan, e, now)) {
        resetPan();
        pan.anchor = g ? g.anchor : opts.scrub ? anchorFor(activeVideo(), e) : null;
        pan.mode = null;
      }
      const d = panDirection(pan, e, now, opts.dist * 0.6);
      gestureRecorder?.wheel(
        e,
        pan.anchor ? 'seek' : d === null ? 'ambiguous' : 'horizontal',
        pan.x,
      );
      if (d === null) return false;
      if (pan.anchor) {
        pan.mode = 'seek';
        pan.fired = false;
        if (g) stop(true);
        screenSeek.move(pan.anchor, -pan.x);
        clearTimeout(pan.idle);
        pan.idle = setTimeout(() => {
          screenSeek.end(pan.anchor);
          pan.time = 0;
          pan.mode = null;
        }, 200);
        return true;
      }
      // Small deltas often arrive between pointerdown and the final
      // pointermove. Do not cancel that stroke unless the wheel actually wins.
      if (!d) {
        if (!pan.fired && !g && !fingerSwipe && worksPanel) {
          movePanel(pan, -pan.x);
          clearTimeout(pan.idle);
          pan.idle = setTimeout(() => settlePanel(pan, false), wheelIdleMs);
        }
        return true;
      }
      pan.released = !!(g || fingerSwipe);
      resetRoll();
      fingerSwipe = null;
      clearTimeout(pan.idle);
      trace('横向滚动', d === 'right' ? '左滑' : '右滑');
      const owner = g?.slide ? g : pan;
      const settled = owner.slide && settlePanel(owner, true);
      if (g) stop(true);
      if (!settled) turn(d, e.target);
      return true;
    }
    if (e.type === 'touchstart') {
      const p = e.touches[0];
      const eligible = e.touches.length === 1 && gestureTarget(e.target);
      if (eligible) {
        if (pan.time) resetPan();
        resetRoll();
      }
      fingerSwipe = eligible
        ? {
            anchor: g ? g.anchor : opts.scrub ? anchorFor(activeVideo(), p) : null,
            t: e.target,
            id: p.identifier,
            x: p.clientX,
            y: p.clientY,
            start: now,
          }
        : null;
      return false;
    }
    const f = fingerSwipe;
    if (!f) return false;
    if (e.type === 'touchcancel') {
      if (f.mode === 'seek') screenSeek.end(f.anchor, false);
      fingerSwipe = null;
      return false;
    }
    let pt = [...e.changedTouches].find((p) => p.identifier === f.id);
    if (!pt) return false;
    // Some drivers report the initial coordinate again at lift. Use only
    // the latest move, so deliberately sliding back still cancels a swipe.
    if (e.type === 'touchmove') {
      f.sample = pt;
      f.sampleAt = now;
    } else if (f.sample && now - f.sampleAt < 120 && pt.clientX === f.x && pt.clientY === f.y) {
      pt = f.sample;
    }
    const dx = pt.clientX - f.x,
      dy = pt.clientY - f.y;
    const horizontal = Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.12;
    if (e.type === 'touchmove') {
      if (g?.holdTriggered) {
        checkLock(g, pt);
        return false;
      }
      f.horizontal = horizontal;
      f.vertical = Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx) * 1.12;
      if (g?.axis === 'x' || g?.slide) return false;
      if (!g && horizontal && horizontalMode(f, dx) === 'seek') return true;
      if (horizontal && !g?.holdTriggered && e.cancelable) e.preventDefault();
      return false;
    }
    fingerSwipe = null;
    if (f.anchor && !g?.holdTriggered && (f.mode === 'seek' || g?.mode === 'seek' || horizontal)) {
      if (g?.anchor) {
        g.cx = pt.clientX;
        g.cy = pt.clientY;
        g.moved = true;
        horizontalMode(g, dx);
        stop(false);
      } else {
        horizontalMode(f, dx);
        screenSeek.end(f.anchor);
      }
      return true;
    }
    // Touch-only drivers and cancelled pointer streams can skip pointerup.
    if (
      Math.abs(dy) > Math.abs(dx) &&
      !g?.holdTriggered &&
      !g?.drawer &&
      !g?.slide &&
      !g?.mode &&
      !onComment(f.t) &&
      !inWorks(f.t)
    ) {
      const vertical = swipe(dx, dy, now - f.start, opts.dist);
      gestureRecorder?.write('decision', {
        via: 'touch',
        dx: Math.round(dx),
        dy: Math.round(dy),
        dt: Math.round(now - f.start),
        result: vertical || 'below-threshold',
      });
      if (vertical) {
        if (g) stop(true);
        finishVertical(vertical, f.t);
        return true;
      }
    }
    const d = swipe(dx, dy, now - f.start, opts.dist * 0.8);
    if (!horizontal || !d || g?.holdTriggered) return false;
    const settled = g?.slide && settlePanel(g, true);
    if (g) stop(true);
    finishHorizontal(d);
    if (settled) return true;
    trace('触屏', dx < 0 ? '左滑' : '右滑');
    turn(d, f.t);
    return true;
  };

  function turn(dir, t) {
    const vert = dir === 'prev' || dir === 'next';
    if (vert) {
      cancelWorksChange();
      openedBy = null;
      resetZoom();
      if (cleanBox) clean(false);
      return feedTurns.request(dir, t);
    } else {
      feedTurns.cancel();
      // Classify the drawer once for all three input paths. A nickname click
      // toggles the site panel, so never repeat this decision in the caller.
      if (commentGesture(dir) || dismissSwipe() || inWorks(t)) return;
      const scope = t.closest(active + ', [data-e2e="feed-item"]') || t.closest('.xgplayer');
      const photos = scope?.querySelector('img[src*="aweme-images"],img[src*="aweme_images"]');
      if (!photos) return showWorks(t);
    }
    sendKey(dir, t);
  }
  function sendKey(dir, t) {
    if (t.isConnected === false) t = find(active) || activeVideo() || document;
    const [key, num] = {
      prev: ['ArrowUp', 38],
      next: ['ArrowDown', 40],
      right: ['ArrowRight', 39],
      left: ['ArrowLeft', 37],
    }[dir];
    for (const type of ['keydown', 'keyup'])
      t.dispatchEvent(
        new KeyboardEvent(type, {
          key,
          code: key,
          keyCode: num,
          which: num,
          bubbles: true,
          cancelable: true,
        }),
      );
  }
  let recent = null;
  function listenPress(type, handler) {
    pressHandlers[type] = handler;
  }
  function reportPress(a, status) {
    trace(
      a.secondary ? '右键' : '按压',
      status + ' ' + Math.round(performance.now() - a.start) + 'ms',
    );
  }
  function armPress(a) {
    a.src = a.video.currentSrc;
    reportPress(a, '开始');
    a.timer = setTimeout(() => startFast(a), a.delay ?? holdMs);
  }
  // Mac touch drivers can withhold the mouse button until native long-click
  // recognition. Estimate this invisible time only for secondary-only input.
  // Leave a short debounce window for brief secondary clicks.
  function secondaryDelay(e) {
    return /^Mac/.test(globalThis.navigator?.platform) &&
      e.button === 2 &&
      !e.ctrlKey &&
      e.pointerType !== 'touch'
      ? Math.max(100, holdMs - 750)
      : holdMs;
  }
  function speedStart(v, x, y) {
    const rect = (v.closest('.xgplayer') || v).getBoundingClientRect();
    const track = screenSeek.bounds();
    if (y < Math.max(0, rect.top) || y >= (track ? track.top - seekBandHeight : rect.bottom - 47))
      return false;
    const offset = x - rect.left;
    const side = (rect.width * speedPercent) / 100;
    return offset >= 0 && offset <= rect.width && (offset <= side || offset >= rect.width - side);
  }
  const holdSlop = 26;
  function checkLock(a, point) {
    if (!a.boost || a.pinned) return;
    const dy = point.clientY - a.fastY;
    if (dy >= 32 && dy > Math.abs(point.clientX - a.fastX)) lockSpeed(a);
  }
  function startFast(a) {
    if (a && g === a && a.video?.paused) reportPress(a, '视频暂停');
    if (
      !a ||
      g !== a ||
      !opts.on ||
      !a.speedStart ||
      a.holdTriggered ||
      a.moved ||
      !opts.speed ||
      !a.video ||
      a.video.paused ||
      !a.video.isConnected ||
      a.video.currentSrc !== a.src ||
      a.video !== activeVideo()
    )
      return;
    if (a.kind === 'touch') fingerSwipe = null;
    // Consume this press through release, including any trailing drag or wheel.
    if (locked && (locked.v !== a.video || !ownsSpeed(locked))) unlock();
    a.holdTriggered = true;
    if (locked) {
      unlock();
      a.restored = true;
      reportPress(a, '解锁');
      toast('已恢复原速');
      return;
    }
    reportPress(a, opts.rate + '×');
    a.fastX = a.cx;
    a.fastY = a.cy;
    a.boost = applySpeed(a.video, opts.rate);
    toast('快进  ' + opts.rate + '× · 下滑锁定', 60000);
  }
  function nearPress(a, e) {
    return a && Math.hypot(a.x - e.clientX, a.y - e.clientY) < 38;
  }
  function pressAt(t, point) {
    const { clientX: x, clientY: y, pointerId: id, pointerType: kind } = point;
    return { t, x, y, cx: x, cy: y, id, kind, start: performance.now() };
  }
  // A photo carousel is a valid swipe target even without a video.
  function playerAt(t, y) {
    if (!t?.closest || t === host || t.closest(exclude)) return null;
    const node = t.closest(area);
    if (!node) return null;
    const r = node.getBoundingClientRect();
    if (r.width < 210 || r.height < 185 || y > r.bottom - 47) return null;
    for (let n = t; n && n !== node; n = n.parentElement) {
      if (n.scrollHeight > n.clientHeight + 5 && /auto|scroll/.test(getComputedStyle(n).overflowY))
        return null;
    }
    if (node.matches('video')) return { video: node };
    let video = playing(node);
    if (!video) {
      const parent = t.closest(active + ',.xgplayer');
      if (parent && parent !== node) video = playing(parent);
    }
    return { video };
  }
  // Only a continuous press can establish the hold duration. A context
  // menu event alone is not evidence that a finger is still down.
  guardHoldMenu = (e) => {
    if (host.hidden || e.shiftKey || !opts.speed || !opts.on) return false;
    const up = e.type === 'pointerup' || e.type === 'mouseup';
    if (g?.video) {
      if (up && (g.secondary || (g.id === e.pointerId && e.buttons === 0))) {
        if (g.holdTriggered) checkLock(g, e);
        stop(true);
      }
      return true;
    }
    if (recent && performance.now() < recent.until && nearPress(recent, e)) return true;
    const video = playerAt(e.target, e.clientY)?.video;
    if (!video) return false;
    if (
      !g &&
      (e.type === 'pointerdown' || e.type === 'mousedown') &&
      speedStart(video, e.clientX, e.clientY)
    ) {
      const a = (g = {
        ...pressAt(e.target, e),
        video,
        secondary: true,
        delay: secondaryDelay(e),
        speedStart: true,
      });
      armPress(a);
    }
    return true;
  };
  function stop(cancel) {
    if (!g) return;
    const a = g;
    g = null;
    if (a.speedStart)
      reportPress(
        a,
        a.restored
          ? '恢复'
          : a.pinned
            ? '锁定'
            : a.holdTriggered
              ? '松开'
              : a.moved
                ? '移动'
                : cancel
                  ? '中断'
                  : '释放',
      );
    clearTimeout(a.timer);
    if (a.captureTimer) clearTimeout(a.captureTimer);
    if (a.holdTriggered || (!a.moved && a.video && performance.now() - a.start > 125)) {
      recent = { x: a.x, y: a.y, until: performance.now() + 650 };
    }
    if (a.boost && !a.pinned) {
      restoreSpeed(a.boost);
      tip.hidden = true;
    }
    if (a.moved || a.holdTriggered) {
      block = { x: a.cx, y: a.cy, until: performance.now() + 430 };
      const dx = a.cx - a.x,
        dy = a.cy - a.y;
      if (a.mode === 'seek') {
        screenSeek.end(a.anchor, !cancel);
        fingerSwipe = null;
        return;
      }
      const velocity = performance.now() - a.sampleAt < 120 ? a.velocity : 0;
      const d = flick(
        dx,
        dy,
        performance.now() - a.start,
        opts.dist * (Math.abs(dx) > Math.abs(dy) ? 0.78 : 1),
        velocity,
      );
      gestureRecorder?.write('decision', {
        via: 'pointer',
        dx: Math.round(dx),
        dy: Math.round(dy),
        dt: Math.round(performance.now() - a.start),
        result: a.holdTriggered
          ? 'hold'
          : cancel
            ? 'cancel'
            : a.drawer
              ? 'sidebar'
              : d || 'below-threshold',
      });
      rebound(a, !!d && !cancel);
      const horizontal = !cancel && !a.holdTriggered && (d === 'left' || d === 'right');
      if (horizontal) finishHorizontal(d);
      if (settlePanel(a, horizontal)) {
        if (horizontal) trace('作品列表', '滑动收起');
        return;
      }
      if (!cancel && !a.holdTriggered) {
        if (a.comment) {
          if (d === 'left') closeComments();
          return;
        }
        if (a.drawer) {
          if (d === 'left' || d === 'right') {
            trace('作品列表', d === 'right' ? '左滑' : '右滑');
            dismissSwipe();
          }
        } else if (d) {
          if (d === 'left' || d === 'right')
            trace(a.kind === 'touch' ? '触屏' : '指针', d === 'right' ? '左滑' : '右滑');
          if (d === 'next' || d === 'prev') finishVertical(d, a.t);
          else turn(d, a.t);
        }
      }
    }
  }
  listenPress('pointerdown', (e) => {
    // Marking a stall must not cancel the very turn being observed.
    if (gestureRecorder && e.target === host && e.composedPath?.().includes($('#logMark'))) return;
    if (e.target === host || e.target?.closest?.(exclude)) feedTurns.cancel();
    if (host.hidden || e.target === host) return;
    if (e.button !== 0 || e.ctrlKey) return;
    recent = null;
    trace('按下', e.pointerType || '指针');
    menu(false);
    if (pan.time) resetPan();
    resetRoll();
    if (g) stop(true);
    block = null;
    const t = e.target;
    if (!opts.on || !e.isPrimary || !t.closest || pinching) return;
    if (t.closest(playerControls)) return;
    const comment = onComment(t);
    if ((comment || inWorks(t)) && !t.closest('input,textarea,[contenteditable=true]')) {
      feedTurns.cancel();
      g = { ...pressAt(t, e), comment, drawer: true };
      return;
    }
    const player = playerAt(t, e.clientY);
    if (!player) return;
    const { video } = player;
    const a = (g = {
      ...pressAt(t, e),
      anchor: opts.scrub ? anchorFor(video, e) : null,
      video,
    });
    if (!video) trace('按下', '未找到视频');
    if (opts.speed && video) {
      a.speedStart = !a.anchor && speedStart(video, a.x, a.y);
      if (a.speedStart) armPress(a);
      else trace('按下', a.anchor ? '进度区' : '非两侧');
      if (e.pointerType === 'touch')
        try {
          t.setPointerCapture(e.pointerId);
        } catch {}
    }
  });
  // Keep the touch end available even when a native long press cancels the pointer.
  // Only retain a cancelled pointer while a matching touch is still live.
  function hasFinger(a) {
    return a?.finger != null && a.speedStart && (!a.moved || a.holdTriggered);
  }
  listenPress('touchstart', (e) => {
    if (host.hidden || !opts.on || !opts.speed || e.touches.length !== 1 || pinching) return;
    const pt = e.touches[0];
    if (!g) {
      // Some touchscreen drivers deliver only TouchEvents.
      if (onComment(e.target) || inWorks(e.target)) return;
      const x = pt.clientX,
        y = pt.clientY;
      const video = playerAt(e.target, y)?.video;
      if (!video || !speedStart(video, x, y)) return;
      const a = (g = {
        ...pressAt(e.target, pt),
        video,
        kind: 'touch',
        touchOnly: true,
        speedStart: true,
      });
      armPress(a);
    }
    if (g.speedStart && nearPress(g, pt)) g.finger = pt.identifier;
  });
  listenPress('touchmove', (e) => {
    if (!hasFinger(g)) return;
    const pt = [...e.changedTouches].find((t) => t.identifier === g.finger);
    if (!pt) return;
    if (g.touchOnly || g.holdTriggered) {
      g.cx = pt.clientX;
      g.cy = pt.clientY;
    }
    if (g.holdTriggered) {
      checkLock(g, pt);
      if (e.cancelable) e.preventDefault();
    } else if (Math.hypot(pt.clientX - g.x, pt.clientY - g.y) >= holdSlop) {
      clearTimeout(g.timer);
      reportPress(g, '触摸移动');
      g.speedStart = false;
      if (g.touchOnly) stop(true);
    }
  });
  function releaseFinger(e) {
    if (!hasFinger(g)) return;
    const pt = [...e.changedTouches].find((t) => t.identifier === g.finger);
    if (!pt) return;
    if (g.holdTriggered && e.type !== 'touchcancel') {
      checkLock(g, pt);
      if (e.cancelable) e.preventDefault();
    }
    stop(true);
  }
  listenPress('touchend', releaseFinger);
  listenPress('touchcancel', releaseFinger);
  listenPress('pointermove', (e) => {
    if (!g || g.id !== e.pointerId) return;
    const now = performance.now(),
      dt = Math.max(1, now - (g.sampleAt || g.start));
    if (g.speedStart && !g.moved && !g.holdTriggered && now - g.start >= (g.delay ?? holdMs))
      startFast(g);
    const vx = e.clientX - g.cx,
      vy = e.clientY - g.cy;
    g.velocity = 0.62 * ((Math.abs(vx) > Math.abs(vy) ? vx : vy) / dt) + 0.38 * (g.velocity || 0);
    g.sampleAt = now;
    const dx = (g.cx = e.clientX) - g.x,
      dy = (g.cy = e.clientY) - g.y;
    if (!g.moved && Math.hypot(dx, dy) < (g.speedStart ? holdSlop : 15)) return;
    g.moved = true;
    clearTimeout(g.timer);
    if (g.holdTriggered) {
      checkLock(g, e);
      return;
    }
    if (g.secondary) return;
    if (
      !g.axis &&
      Math.max(Math.abs(dx), Math.abs(dy)) > 1.22 * Math.min(Math.abs(dx), Math.abs(dy))
    )
      g.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    if (!g.axis || (g.drawer && g.axis === 'y')) return;
    if (e.cancelable) e.preventDefault();
    if (g.axis === 'x') {
      if (horizontalMode(g, dx) === 'swipe') movePanel(g, dx);
    } else followVideo(g, dy);
  });
  listenPress('pointerup', (e) => {
    if (g?.id === e.pointerId) {
      if (g.holdTriggered) checkLock(g, e);
      if (!g.holdTriggered && g.anchor && g.axis !== 'y' && Number.isFinite(e.clientX)) {
        const dx = e.clientX - g.x;
        if (
          g.mode === 'seek' ||
          (Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(e.clientY - g.y) * 1.22)
        ) {
          g.cx = e.clientX;
          g.cy = e.clientY;
          g.moved = true;
          horizontalMode(g, dx);
        }
      }
      // Use the final vertical sample when move events were coalesced.
      if (
        !g.holdTriggered &&
        !g.mode &&
        !g.slide &&
        Number.isFinite(e.clientY) &&
        Math.abs(e.clientY - g.y) >
          Math.max(22, Math.abs(g.cy - g.y), Math.abs(e.clientX - g.x) * 1.23)
      ) {
        g.cx = e.clientX;
        g.cy = e.clientY;
        g.moved = true;
      }
      // A short initial move can be the only one delivered before release.
      // Prefer the longer horizontal sample, just like the vertical path.
      if (
        !g.holdTriggered &&
        !g.mode &&
        Number.isFinite(e.clientX) &&
        Math.abs(e.clientX - g.x) >
          Math.max(21, Math.abs(g.cx - g.x), Math.abs(e.clientY - g.y) * 1.23)
      ) {
        g.cx = e.clientX;
        g.cy = e.clientY;
        g.moved = true;
      }
      stop(false);
    }
  });
  function pointerInterrupted(e) {
    if (!g || g.id !== e.pointerId) return;
    if (g.speedStart) reportPress(g, e.type);
    if (hasFinger(g)) {
      g.touchOnly = true;
      return;
    }
    if (e.type === 'lostpointercapture' && !g.holdTriggered && !g.secondary) {
      // A capture transfer is not a cancellation. Chrome on Mac can deliver
      // the final coordinates only on the pointerup immediately following it.
      const a = g;
      clearTimeout(a.timer);
      a.speedStart = false;
      clearTimeout(a.captureTimer);
      a.captureTimer = setTimeout(() => {
        if (g === a) stop(true);
      }, 350);
      return;
    }
    stop(true);
  }
  listenPress('pointercancel', pointerInterrupted);
  window.addEventListener('blur', cancelInput);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancelInput();
    else layout();
  });
  window.addEventListener(
    'dragstart',
    (e) => {
      if (g) e.preventDefault();
    },
    true,
  );
  listenPress('lostpointercapture', pointerInterrupted);
  window.addEventListener('pagehide', cancelInput);
  layout();
  for (const name of ['click', 'dblclick'])
    window.addEventListener(
      name,
      (e) => {
        if (host.hidden || !opts.on || e.target?.closest?.(playerControls)) return;
        if (e.isTrusted && e.target !== host && performance.now() < multiUntil) {
          e.preventDefault();
          e.stopImmediatePropagation();
          return;
        }
        if (
          e.isTrusted &&
          block &&
          performance.now() < block.until &&
          Math.hypot(block.x - e.clientX, block.y - e.clientY) < 50
        ) {
          e.preventDefault();
          e.stopImmediatePropagation();
          return;
        }
        if (
          name === 'click' &&
          e.isTrusted &&
          e.target !== host &&
          e.target.closest?.(area) &&
          !e.target.closest(
            exclude + ',[data-e2e*="icon"],[data-e2e*="author"],[data-e2e*="avatar"]',
          ) &&
          !onComment(e.target) &&
          !inWorks(e.target) &&
          closeComments()
        ) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      },
      true,
    );
})();

  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, {once:true});
  else mount();
})();
