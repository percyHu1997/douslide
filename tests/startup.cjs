// Exercise both shipped entry points, not just code fragments. Each has a
// separate JS context, the same DOM and the same capture-phase event stream.
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const manifest = require('../extension/manifest.json');
const read = (name) => fs.readFileSync('extension/' + name, 'utf8');

function target() {
  const listeners = new Map();
  return {
    addEventListener(name, fn) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(fn);
    },
    removeEventListener(name, fn) {
      listeners.get(name)?.delete(fn);
    },
    emit(type, values = {}) {
      const e = {
        type,
        cancelable: true,
        preventDefault() {},
        stopImmediatePropagation() {
          this.stopped = true;
        },
        ...values,
      };
      for (const fn of listeners.get(type) || []) {
        fn(e);
        if (e.stopped) break;
      }
      return e;
    },
    count(name) {
      return listeners.get(name)?.size || 0;
    },
  };
}
function element() {
  const attrs = new Map(),
    children = new Map(),
    classes = new Set();
  return {
    ...target(),
    classList: {
      toggle(key, on) {
        if (on) classes.add(key);
        else classes.delete(key);
      },
      add: (key) => classes.add(key),
      remove: (key) => classes.delete(key),
      contains: (key) => classes.has(key),
    },
    style: { setProperty() {}, removeProperty() {} },
    dataset: {},
    append() {},
    querySelectorAll: () => [],
    querySelector(s) {
      if (s === '#guide[open]' || s === '.drag') return null;
      if (!children.has(s)) children.set(s, element());
      if (s === '#seek')
        children.get(s).getBoundingClientRect = () => ({
          left: 0,
          right: 1000,
          width: 1000,
          top: 720,
          bottom: 764,
          height: 44,
        });
      return children.get(s);
    },
    setAttribute: (k, v) => attrs.set(k, v),
    getAttribute: (k) => attrs.get(k),
    hasAttribute: (k) => attrs.has(k),
    removeAttribute: (k) => attrs.delete(k),
    toggleAttribute: (k, v) => (v ? attrs.set(k, '') : attrs.delete(k)),
    getBoundingClientRect: () => ({
      left: 0,
      top: 0,
      right: 1000,
      bottom: 800,
      width: 1000,
      height: 800,
    }),
  };
}
async function run(first) {
  let now = 1000,
    turns = 0,
    mounts = 0,
    scans = 0,
    persisted = {
      rate: 1.75,
      dist: 999,
      hide: true,
      on: true,
      autoUpdateCheck: false,
      zoneGuideSeen: true,
    };
  const ui = element(),
    root = element(),
    win = target(),
    arrow = element(),
    video = element(),
    card = element();
  let videos = [video];
  const rates = ['1.5', '1.75', '2', '0'].map((rate) => ({ ...element(), dataset: { rate } }));
  ui.querySelectorAll = (s) => (s === '#rates button' ? rates : []);
  root.append = () => mounts++;
  arrow.click = () => {
    video.currentSrc = 'clip-' + ++turns;
  };
  Object.assign(video, {
    isConnected: true,
    currentSrc: 'clip',
    paused: false,
    playbackRate: 1.25,
    duration: 200,
    currentTime: 16,
    contains: (t) => t.inPlayer || t === video,
    matches: (s) => s === 'video',
    closest: (s) => {
      if (s === 'video' || s.endsWith(',video')) return video;
      if (s.startsWith('[data-e2e="feed-active-video"],[data-e2e="feed-item"]')) return card;
      return null;
    },
  });
  card.isConnected = true;
  const doc = {
    ...target(),
    readyState: 'complete',
    documentElement: root,
    createElement: () => ({ ...element(), attachShadow: () => ui }),
    querySelectorAll(s) {
      scans++;
      if (s === 'video') return videos;
      if (s.includes('video-switch-next-arrow')) return [arrow];
      return [];
    },
  };
  const intervals = [],
    timers = new Map();
  const common = {
    window: win,
    document: doc,
    performance: { now: () => now },
    innerHeight: 900,
    innerWidth: 1000,
    CSS: { supports: () => false },
    location: { pathname: '/' },
    getComputedStyle: () => ({ visibility: 'visible' }),
    MouseEvent: class {
      constructor(type, init) {
        Object.assign(this, init, { type });
      }
    },
    setInterval(fn) {
      intervals.push(fn);
      return fn;
    },
    clearInterval: (fn) => {
      const i = intervals.indexOf(fn);
      if (i >= 0) intervals.splice(i, 1);
    },
    setTimeout(fn, ms) {
      timers.set(fn, ms);
      return fn;
    },
    clearTimeout: (fn) => timers.delete(fn),
  };
  const ext = vm.createContext({
    ...common,
    chrome: {
      runtime: { id: 'test', getManifest: () => manifest },
      storage: {
        local: {
          get(def, cb) {
            cb({ ...def, ...persisted });
          },
          set(p, cb) {
            Object.assign(persisted, p);
            cb();
          },
        },
      },
    },
  });
  function extension() {
    for (const group of manifest.content_scripts)
      for (const file of group.js) vm.runInContext(read(file), ext, { filename: file });
  }
  function script() {
    vm.runInNewContext(fs.readFileSync('docs/douslide.user.js', 'utf8'), {
      ...common,
      GM_addStyle() {},
      GM_getValue: () => persisted,
      GM_setValue(k, v) {
        persisted = v;
      },
    });
  }
  const [a, b] = first === 'extension' ? [extension, script] : [script, extension];
  a();
  await new Promise((r) => setImmediate(r));
  assert.equal(ui.querySelector('#quick').textContent, '1.75×');
  assert.equal(ui.querySelector('#dist b').textContent, '标准');
  assert(ui.innerHTML.includes('0.8 秒'));
  assert(!ui.innerHTML.includes('id="works"'));
  assert.equal(ui.innerHTML.includes('id="resetScript"'), first === 'userscript');
  ui.querySelector('#on').onclick();
  assert.equal(persisted.on, false);
  b();
  assert.equal(mounts, 1);
  assert.equal(win.count('wheel'), 1);
  ui.querySelector('#on').onclick();
  persisted.dist = 80; // changed by another open window
  rates[0].onclick();
  assert.equal(persisted.rate, 1.5);
  assert.equal(persisted.dist, 80, 'changing speed must preserve another window’s sensitivity');
  assert.equal(persisted.zoneGuideSeen, true);
  const point = {
    target: video,
    isPrimary: true,
    pointerId: 1,
    pointerType: 'mouse',
    button: 0,
    clientX: 90,
    clientY: 360,
  };
  win.emit('pointerdown', point);
  const hold = [...timers].find(([, ms]) => ms === 800);
  assert(hold);
  now += 800;
  hold[0]();
  assert.equal(video.playbackRate, 1.5);
  win.emit('blur');
  assert.equal(video.playbackRate, 1.25);
  for (const dy of [84, 53, 36, 24, 14, 8, 3, 1]) {
    now += 42;
    win.emit('wheel', {
      target: video,
      clientX: 300,
      clientY: 340,
      deltaX: 0,
      deltaY: dy,
      deltaMode: 0,
      composedPath: () => [video],
    });
  }
  assert.equal(turns, 1);
  for (const selector of [
    'xg-controls',
    '.xgplayer-volume',
    '.xgplayer-playbackrate',
    '[role=menuitem]',
    '[role=option]',
  ]) {
    const control = {
      inPlayer: true,
      closest: (s) => (s.split(',').includes(selector) ? control : null),
    };
    const e = { ...point, target: control, clientX: 900, clientY: 742, detail: 1, isTrusted: true };
    const finger = { identifier: 2, clientX: e.clientX, clientY: e.clientY };
    for (const type of ['pointerdown', 'touchstart', 'pointerup', 'touchend', 'click', 'wheel']) {
      const result = win.emit(type, {
        ...e,
        touches: [finger],
        changedTouches: [finger],
        deltaY: 6,
        deltaX: 0,
      });
      assert(!result.stopped, selector + ' ' + type + ' must reach the native control');
    }
  }
  assert.equal(video.currentTime, 16);
  assert.equal(turns, 1);
  // The second tap lands on an item rendered over the progress strip.
  // Neither the seek handler nor the previous wheel sequence should own it.
  let open = false;
  const icon = {
    ...element(),
    isConnected: true,
    inPlayer: true,
    matches: (s) => s.includes('.douyin-player-playclarity-setting'),
    closest: (s) => (icon.matches(s) ? icon : null),
    contains: (el) => el === icon || el === option,
    getBoundingClientRect: () => ({
      left: 810,
      right: 880,
      width: 70,
      top: 746,
      bottom: 790,
      height: 44,
    }),
    dispatchEvent(e) {
      if (e.type === 'mouseenter') open = true;
      if (e.type === 'mouseleave') open = false;
    },
  };
  const option = {
    inPlayer: true,
    closest: (s) => (s.includes('.gear .virtual > .item') ? option : icon.closest(s)),
  };
  function tapBottom(target, clientY) {
    const f = { clientX: 850, clientY, identifier: 4 };
    const e = {
      ...point,
      target,
      clientX: 850,
      clientY,
      pointerType: 'touch',
      detail: 1,
      isTrusted: true,
    };
    win.emit('pointerdown', e);
    win.emit('touchstart', { ...e, touches: [f], changedTouches: [f] });
    win.emit('pointerup', e);
    win.emit('touchend', { ...e, touches: [], changedTouches: [f] });
    return !!win.emit('click', e).stopped;
  }
  assert(tapBottom(icon, 765));
  assert(open);
  assert(win.emit('pointerout', { target: icon, relatedTarget: null }).stopped);
  now += 2300;
  assert.equal(tapBottom(option, 739), false);
  for (const [fn, delay] of [...timers]) if (delay === 0) fn();
  assert(!open);
  assert.equal(video.currentTime, 16);
  assert.equal(turns, 1);
  console.log('PASS bottom menu choice over timeline with ' + first + ' first');
  const p = { identifier: 1, clientX: 450, clientY: 460 };
  win.emit('touchstart', { target: video, touches: [p], composedPath: () => [video] });
  doc.hidden = true;
  doc.emit('visibilitychange');
  const before = scans;
  intervals.forEach((fn) => fn());
  assert.equal(scans, before, 'no player scanning in a hidden document');
  doc.hidden = false;
  doc.emit('visibilitychange');
  now += 500;
  win.emit('touchend', { target: video, touches: [], changedTouches: [{ ...p, clientY: 110 }] });
  assert.equal(turns, 1, 'stale swipe cannot advance after returning');
  // Replay overlapping event families through the complete dispatcher.
  // Alternate which event reports the motion first on every contact.
  for (let i = 0; i < 10; i++) {
    const start = { ...point, ...p, pointerId: 10 + i, pointerType: 'touch' };
    const end = { ...p, clientY: 290 };
    const wheel = (deltaY) => win.emit('wheel', { ...start, deltaX: 0, deltaMode: 0, deltaY });
    now += 58;
    win.emit('pointerdown', start);
    win.emit('touchstart', { ...start, touches: [p], changedTouches: [p] });
    now += 24;
    wheel(i % 2 ? 58 : 2);
    now += 30;
    win.emit('pointermove', { ...start, ...end });
    win.emit('touchmove', { ...start, touches: [end], changedTouches: [end] });
    win.emit('pointerup', { ...start, ...end });
    win.emit('touchend', { ...start, touches: [], changedTouches: [end] });
    now += 30;
    wheel(53);
    assert.equal(turns, i + 2, 'exactly one turn per contact, including wheel echoes');
  }
  console.log('PASS ten rapid mixed-input swipes with ' + first + ' first');
  // A partially visible neighbour may be retained after the player switches.
  const next = { ...video, currentSrc: 'next', playbackRate: 1 };
  const scan = () => [...intervals].forEach((fn) => fn());
  ui.querySelector('#quick').onclick();
  assert.equal(video.playbackRate, 1.5);
  videos = [next, video];
  scan();
  assert.equal(video.playbackRate, 1.25, 'release a lock left on a visible neighbour');
  assert.equal(next.playbackRate, 1);
  assert.equal(ui.querySelector('#quick').getAttribute('aria-pressed'), 'false');
  videos = [video];
  scan();
  win.emit('pointerdown', point);
  const pending = [...timers].find(([, ms]) => ms === 800);
  assert(pending);
  videos = [next, video];
  pending[0]();
  assert.equal(video.playbackRate, 1.25, 'do not start a delayed hold on a previous player');
  win.emit('pointerup', point);
  videos = [video];
  scan();
  ui.querySelector('#zoom').onclick();
  ui.querySelector('#clean').onclick();
  assert(video.classList.contains('dt-zoom') && card.classList.contains('dt-clean'));
  video.currentSrc = 'reused';
  scan();
  assert(
    !video.classList.contains('dt-zoom') && !card.classList.contains('dt-clean'),
    'the next source on the same element starts at normal scale with controls',
  );
  assert.equal(ui.querySelector('#zoom b').textContent, '1×');
  assert.equal(ui.querySelector('#clean b').textContent, '关');
  ui.querySelector('#zoom').onclick();
  common.location.pathname = '/live/123';
  scan();
  assert(!video.classList.contains('dt-zoom'), 'entering a live room resets zoom');
  common.location.pathname = '/';
  scan();
  console.log(
    'PASS player switch, reused element, active speed and live cleanup with ' + first + ' first',
  );
  console.log(
    'PASS startup, one active controller, playback and lifecycle with ' + first + ' first',
  );
}
(async () => {
  await run('extension');
  await run('userscript');
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
