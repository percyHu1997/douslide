const vm = require('node:vm'),
  fs = require('node:fs'),
  assert = require('node:assert/strict');
let time = 1000;
const listeners = {},
  window = {
    addEventListener(n, f) {
      (listeners[n] ??= []).push(f);
    },
  };
const rect = { top: 660, bottom: 704, left: 30, right: 1030, width: 1000, height: 44 };
let captured = false;
const el = {
  append() {},
  style: { setProperty() {} },
  setAttribute() {},
  classList: { add() {}, remove() {} },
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
    querySelectorAll: () => [],
    getBoundingClientRect: () => ({ top: 40, bottom: 728, height: 688, width: 1000, left: 30 }),
  },
};
const cx = {
  innerHeight: 800,
  document,
  window,
  setInterval() {},
  setTimeout,
  clearTimeout,
  performance: { now: () => time },
};
const source = ['early', 'seek']
  .map((n) => fs.readFileSync('extension/' + n + '.js', 'utf8'))
  .join('\n');
vm.runInNewContext(source + ';this.install=installSeek', cx);
const seek = cx.install(
  el,
  () => media,
  () => true,
  () => {},
  (...event) => logs.push(event),
);
function fire(type, x, extra = {}) {
  time += 115;
  const pt = { identifier: 8, clientX: x, clientY: 680 };
  const e = {
    ...pt,
    type,
    button: 0,
    isPrimary: true,
    cancelable: true,
    touches: [pt],
    changedTouches: [pt],
    composedPath: () => [el],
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
  if (!e.stopped) el['on' + type]?.(e);
}
const pointer = { pointerId: 5, pointerType: 'touch' };
(async () => {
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
  console.log('PASS', logs);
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
  console.log('PASS relative seek from 90s independent of start X');
})();
