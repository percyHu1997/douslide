const vm = require('node:vm'),
  fs = require('node:fs'),
  assert = require('node:assert/strict');
let thisSync,
  time = 1000;
const listeners = {},
  window = {
    addEventListener(n, f) {
      (listeners[n] ??= []).push(f);
    },
  };
const rect = { top: 660, bottom: 704, left: 30, right: 1030, width: 1000, height: 44 };
let captured = false,
  writes = 0;
function mockTarget(selector) {
  return {
    closest(query) {
      return query.split(',').includes(selector) ? this : null;
    },
  };
}
const track = mockTarget('xg-progress'),
  nativeButton = mockTarget('xg-controls'),
  popup = mockTarget('[role=menuitem]'),
  outside = mockTarget('portal');
const classes = new Set();
const el = {
  append() {},
  style: new Proxy(
    {
      setProperty() {
        writes++;
      },
    },
    {
      set(target, key, value) {
        writes++;
        target[key] = value;
        return true;
      },
    },
  ),
  setAttribute() {
    writes++;
  },
  classList: {
    add(n) {
      classes.add(n);
    },
    remove(n) {
      classes.delete(n);
    },
    toggle(n, on) {
      if (on) classes.add(n);
      else classes.delete(n);
    },
  },
  getBoundingClientRect: () => rect,
  setPointerCapture() {
    captured = true;
  },
  hasPointerCapture() {
    return captured;
  },
  releasePointerCapture() {
    captured = false;
  },
  querySelector() {
    return el;
  },
};
let logs = [];
const document = { ...window, createElement: () => el };
const media = {
  duration: 200,
  currentTime: 10,
  currentSrc: 'video',
  isConnected: true,
  closest: () => null,
  parentElement: {
    contains: (t) => t !== outside,
    querySelectorAll: () => [],
    getBoundingClientRect: () => ({ top: 40, bottom: 728, height: 688, width: 1000, left: 30 }),
  },
};
const cx = {
  innerHeight: 800,
  document,
  window,
  setInterval(fn) {
    thisSync = fn;
  },
  setTimeout,
  clearTimeout,
  performance: { now: () => time },
};
const source = ['early', 'seek']
  .map((n) => fs.readFileSync('extension/' + n + '.js', 'utf8'))
  .join('\n');
vm.runInNewContext(source + ';this.install=installSeek', cx);
let playing = media;
const seek = cx.install(
  el,
  () => playing,
  () => true,
  () => {},
  (...event) => logs.push(event),
);
function fire(type, x, extra = {}) {
  time += 115;
  const pt = { identifier: 8, clientX: x, clientY: extra.clientY ?? 680 };
  const e = {
    ...pt,
    target: track,
    type,
    button: 0,
    isPrimary: true,
    cancelable: true,
    touches: [pt],
    changedTouches: [pt],
    composedPath: () => [extra.target ?? track],
    preventDefault() {},
    stopImmediatePropagation() {
      this.stopped = true;
    },
    stopPropagation() {},
    ...extra,
  };
  for (const f of listeners[type] || []) {
    f(e);
    if (e.stopped) break;
  }
  return !!e.stopped;
}
const pointer = { pointerId: 5, pointerType: 'touch' };
(async () => {
  assert.match(el.innerHTML, /#seek\{[^}]*pointer-events:none/);
  for (const target of [nativeButton, popup, outside]) {
    for (const clientY of [670, 682, 698]) {
      const point = { ...pointer, clientY, target };
      for (const type of ['pointerdown', 'touchstart', 'pointerup', 'touchend', 'click'])
        assert.equal(fire(type, 530, point), false, 'let the native control receive ' + type);
      assert.equal(fire('wheel', 530, { ...point, deltaX: 40, deltaY: 1 }), false);
    }
  }
  assert.equal(captured, false);
  assert.equal(media.currentTime, 10);
  assert.equal(
    fire('pointerdown', 430, { ...pointer, clientY: 690 }),
    false,
    'leave area below line untouched',
  );
  fire('pointerover', 530, { target: nativeButton });
  assert(classes.has('native'));
  fire('pointerover', 530, { target: track });
  assert(!classes.has('native'));
  console.log('PASS menu triggers, popup options, external overlays and lower control row');
  fire('pointerdown', 130, pointer);
  fire('touchstart', 130);
  fire('pointercancel', 130, pointer);
  fire('touchmove', 430);
  assert.equal(media.currentTime, 80);
  fire('touchmove', 630);
  assert.equal(media.currentTime, 120);
  fire('touchend', 730);
  assert.equal(media.currentTime, 140);
  fire('touchstart', 830);
  fire('touchmove', 330);
  fire('touchend', 330);
  assert.equal(media.currentTime, 60);
  fire('wheel', 530, { deltaX: 120, deltaY: 0 });
  assert.equal(media.currentTime, 76);
  fire('wheel', 530, { deltaX: 80, deltaY: 1 });
  assert.equal(media.currentTime, 60);
  await new Promise((r) => setTimeout(r, 215));
  assert.equal(logs.length, 3);
  fire('pointerdown', 230, pointer);
  fire('pointermove', 530, pointer);
  assert.equal(media.currentTime, 100);
  fire('pointerup', 830, pointer);
  assert.equal(media.currentTime, 160);
  fire('pointerdown', 430, pointer);
  fire('pointerup', 430, pointer);
  assert.equal(media.currentTime, 80);
  assert.equal(fire('click', 430, { detail: 1 }), true, 'suppress only the seek click');
  assert.equal(fire('click', 430, { detail: 1, target: popup }), false);
  assert(fire('pointerdown', 430, pointer));
  assert(fire('pointermove', 630, { ...pointer, clientY: 710, target: nativeButton }));
  assert(fire('pointerup', 730, { ...pointer, clientY: 710, target: nativeButton }));
  assert.equal(media.currentTime, 140, 'an existing drag can still cross the control row');
  assert.equal(fire('pointerdown', 530, { ...pointer, clientY: 690, target: nativeButton }), false);
  assert.equal(fire('click', 530, { detail: 1, target: nativeButton }), false);
  console.log('PASS direct drag across controls, release and immediate menu tap');
  media.currentTime = 90;
  for (const y of [599, 660, 680, 800]) assert.equal(seek.anchor(media, 200, y), null);
  for (const y of [600, 620, 659]) assert.ok(seek.anchor(media, 200, y));
  assert.equal(seek.anchor(media, 20, 620), null);
  const a = seek.anchor(media, 200, 620);
  media.currentTime = 91;
  seek.move(a, 100);
  assert(Math.abs(media.currentTime - 110) < 1e-6);
  seek.move(a, -100);
  seek.end(a);
  assert.equal(media.currentTime, 70);
  fire('pointerdown', 430, pointer);
  media.currentSrc = 'next';
  media.currentTime = 20;
  thisSync();
  fire('pointermove', 900, pointer);
  assert.equal(captured, false, 'cancel lost drag on source replacement');
  assert.equal(media.currentTime, 20);
  const fresh = seek.anchor(media, 200, 620);
  seek.move(fresh, 100);
  seek.end(fresh);
  assert.equal(media.currentTime, 40, 'new video accepts a fresh drag');
  fire('pointerdown', 430, pointer);
  media.duration = Infinity;
  fire('pointermove', 800, pointer);
  assert.equal(media.currentTime, 40, 'invalid media cannot accept a preview');
  assert.equal(captured, false);
  console.log('PASS relative seek from 90s independent of start X');
  media.duration = 200;
  media.currentTime = 40;
  thisSync();
  const next = { ...media, currentSrc: 'other', currentTime: 12 };
  fire('pointerdown', 330, pointer);
  playing = next;
  fire('pointermove', 730, pointer);
  fire('pointerup', 730, pointer);
  assert.equal(media.currentTime, 40, 'a drag preview must not write to an inactive player');
  assert.equal(next.currentTime, 12);
  assert(!captured);
  playing = media;
  thisSync();
  const band = seek.anchor(media, 220, 620);
  playing = next;
  time += 125;
  seek.move(band, 230);
  seek.end(band);
  assert.equal(media.currentTime, 40, 'relative preview rejected on a player switch');
  assert.equal(next.currentTime, 12);
  thisSync();
  const baseline = writes;
  for (let i = 0; i < 20; i++) thisSync();
  assert.equal(writes, baseline, 'no redundant timeline or ARIA writes while paused');
  next.currentTime++;
  thisSync();
  assert(writes > baseline, 'resume rendering after playback advances');
  // A lost up event must not let the old drag capture the next control.
  assert(fire('pointerdown', 830, pointer));
  assert(!fire('pointerdown', 500, { ...pointer, target: nativeButton }));
  assert(!fire('pointerup', 500, { ...pointer, target: nativeButton }));
  assert(!captured);
  assert.equal(next.currentTime, 13);
  assert(fire('touchstart', 830));
  assert(!fire('touchstart', 500, { target: nativeButton }), 'let a new touch reach the toolbar');
  assert(!fire('touchend', 500, { target: nativeButton }));
  assert.equal(next.currentTime, 13, 'an abandoned touch must not change playback');
  assert(fire('touchstart', 830));
  assert(fire('touchstart', 130));
  assert(fire('touchend', 130));
  assert.equal(next.currentTime, 20, 'a new touch can seek from a different starting point');
  console.log('PASS fresh button press after a missing seek release');
  console.log('PASS inactive timeline protection and unchanged playback rendering');
})();
