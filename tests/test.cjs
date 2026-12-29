const fs = require('fs'),
  vm = require('vm'),
  assert = require('node:assert/strict');
const read = (s) => fs.readFileSync('extension/' + s, 'utf8');
const { swipe, flick, rubber, pinchAmount } = vm.runInNewContext(
  read('gesture.js') + ';({swipe,flick,rubber,pinchAmount})',
);
for (let [x, y, t, want] of [
  [0, -120, 400, 'next'],
  [0, 160, 200, 'prev'],
  [-100, 11, 210, 'right'],
  [120, 12, 230, 'left'],
  [25, 4, 190, ''],
  [20, -41, 170, 'next'],
  [14, 43, 400, ''],
  [102, 99, 200, ''],
  [0, 0, 120, ''],
])
  assert.equal(swipe(x, y, t, 52), want);
console.log('9 direction / threshold cases passed');
const handlers = {},
  win = { addEventListener: (n, f) => (handlers[n] = f) };
const video = {
  matches: () => true,
  closest: (s) => (s.includes('button') || s === 'xg-controls' ? null : video),
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 700, height: 800, bottom: 800 }),
  isConnected: true,
  paused: false,
  playbackRate: 1.25,
};
let hold,
  turns = [],
  tip = {};
const context = {
  activeVideo: () => video,
  pressHandlers: handlers,
  cancelInput() {
    context.stop(true);
  },
  layout() {},

  trace() {},

  locked: null,
  seekBandHeight: 60,
  screenSeek: { bounds: () => ({ top: 730, left: 0, width: 700 }) },
  pan: {},
  feedTurns: { cancel() {} },
  resetRoll() {},
  finishVertical: (d) => turns.push(d),
  ...{
    flick,
    pinching: null,
    onComment: () => false,
    settlePanel: () => false,
    followVideo() {},
    rebound() {},
    window: win,
    document: win,
    tip,
    performance,
    opts: { on: true, speed: true, rate: 2, dist: 52 },
    worksPanel: null,
    inWorks: () => false,
    gestureRecorder: null,
    host: {},
    area: 'video',
    exclude: 'button',
    playerControls: 'xg-controls',
    menu() {},
    toast() {},
    setTimeout: (f, ms) => {
      assert.equal(ms, context.expectedDelay ?? 800);
      return (hold = f);
    },
    clearTimeout: () => (hold = null),
    turn: (d) => turns.push(d),
    swipe,
    matchMedia: () => ({ matches: true }),
  },
};
const code = read('touch.js');
vm.runInNewContext(
  read('gesture.js') +
    '\n' +
    read('playback.js') +
    '\nlet g,block,guardHoldMenu;' +
    code.slice(code.indexOf('let recent ='), code.lastIndexOf('})()')),
  context,
);
const event = {
  target: video,
  isPrimary: true,
  button: 0,
  clientX: 120,
  clientY: 500,
  pointerId: 1,
};
for (const end of ['pointerup', 'pointercancel', 'blur', 'visibilitychange']) {
  handlers.pointerdown(event);
  hold();
  assert.equal(video.playbackRate, 2);
  if (end === 'visibilitychange') win.hidden = true;
  handlers[end](event);
  win.hidden = false;
  assert.equal(video.playbackRate, 1.25);
}
handlers.pointerdown(event);
handlers.pointermove({ ...event, clientY: 401 });
assert.equal(hold, null);
handlers.pointerup(event);
assert.deepEqual(turns, ['next']);
handlers.pointerdown(event);
handlers.pointerup({ ...event, clientY: 600 });
handlers.pointerdown(event);
handlers.pointermove({ ...event, clientY: 480 });
handlers.pointerup({ ...event, clientY: 384 });
assert.deepEqual(turns, ['next', 'prev', 'next']);
console.log('rate restore on up/cancel/blur/hidden and swipe cancellation of hold passed');
let prevented = 0;
const menu = {
  ...event,
  pointerType: 'touch',
  preventDefault() {
    prevented++;
  },
  stopImmediatePropagation() {},
};
const check = () => vm.runInNewContext('guardHoldMenu(evt)', Object.assign(context, { evt: menu }));
handlers.pointerdown(menu);
assert.equal(check(), true);
assert.equal(video.playbackRate, 1.25);
hold();
assert.equal(video.playbackRate, 2);
handlers.pointerup(menu);
assert.equal(video.playbackRate, 1.25);
assert.equal(check(), true);

context.locked = null;
let toggles = 0;
context.toggleFast = (v) => {
  assert.equal(v, video);
  toggles++;
};
const testEvent = (type, more = {}) =>
  vm.runInNewContext(
    'guardHoldMenu(evt)',
    Object.assign(context, { evt: { ...event, type, button: 2, clientX: 580, ...more } }),
  );
for (const type of ['pointerdown', 'mousedown', 'contextmenu', 'pointerup', 'mouseup', 'auxclick'])
  assert.equal(testEvent(type), true);
assert.equal(toggles, 0);
assert.equal(testEvent('contextmenu', { shiftKey: true }), false);
assert.equal(testEvent('contextmenu', { clientX: 579, target: { closest: () => true } }), false);
assert.equal(testEvent('contextmenu', { clientX: 680, ctrlKey: true }), true);
assert.equal(toggles, 0);
assert.equal(hold, null);
testEvent('pointerdown', { clientX: 685 });
testEvent('contextmenu', { clientX: 685 });
assert.equal(video.playbackRate, 1.25);
hold();
assert.equal(video.playbackRate, 2);
testEvent('pointerup', { clientX: 685 });
assert.equal(video.playbackRate, 1.25);
for (const x of [141, 350, 559]) {
  const center = { ...event, clientX: x };
  handlers.pointerdown(center);
  assert.equal(hold, null);
  assert.equal(testEvent('contextmenu', { clientX: x }), true);
  handlers.pointerup(center);
  assert.equal(testEvent('contextmenu', { clientX: x }), true);
  assert.equal(video.playbackRate, 1.25);
}
assert.equal(toggles, 0);
for (const x of [0, 140, 560, 700]) {
  assert(context.speedStart(video, x, 669));
  assert(!context.speedStart(video, x, 670));
}
console.log('PASS both speed zones, center suppression, seek strip exclusion');
handlers.pointerdown(menu);
hold();
handlers.lostpointercapture(menu);
assert.equal(video.playbackRate, 1.25);
console.log('early, late, isolated, Ctrl, Shift, comments, dedup and capture tests passed');
const { moveSeek, clockLabel, seekFraction } = vm.runInNewContext(
  read('seek.js') + ';({moveSeek,clockLabel,seekFraction})',
);
const drag = { x: 510, y: 400, rect: { left: 10, width: 1000 }, pos: 0.5 };
moveSeek(drag, 610, 411);
assert.equal(drag.pos, 0.6);
moveSeek(drag, 710, 300);
assert.equal(drag.pos, 0.62);
assert(drag.fine);
moveSeek(drag, 710, 400);
assert.equal(drag.pos, 0.62);
moveSeek(drag, 2000, 400);
assert.equal(drag.pos, 1);
assert.equal(seekFraction(-3, drag.rect), 0);
assert.equal(clockLabel(3781), '1:03:01');
console.log('seek position, fine control, hysteresis, limits and clock passed');
const { panDirection } = vm.runInNewContext(read('gesture.js') + ';({panDirection})');
const stream = {};
for (const [dx, dy, t, result] of [
  [3, 35, 1, null],
  [22, 0, 400, ''],
  [20, 1, 411, 'right'],
  [90, 0, 430, ''],
  [-55, 3, 810, 'left'],
])
  assert.equal(panDirection(stream, { deltaX: dx, deltaY: dy }, t, 30), result);
console.log('wheel swipe, direction, vertical exclusion and inertia tests passed');
assert.equal(flick(3, -27, 320, 52, -0.95), 'next');
assert.equal(flick(3, -27, 320, 52, -0.1), '');
assert.equal(flick(59, 58, 175, 52, 0.7), '');
assert(Math.abs(rubber(1200, 500)) < 310);
assert.equal(pinchAmount(1, 50, 250), 3);
assert.equal(pinchAmount(2, 100, 20), 1);
const keys = {},
  widget = {
    classList: {
      add(k) {
        keys[k] = true;
      },
      remove(k) {
        delete keys[k];
      },
    },
    style: { setProperty() {}, removeProperty() {} },
    setAttribute() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 500 }),
  };
Object.assign(context, {
  active: 'video',
  idle: false,
  quick: widget,
  wake() {},
  pinchAmount,
  gestureTarget: () => true,
  $: () => widget,
  host: widget,
  fingerSwipe: null,
});
widget.closest = () => widget;
vm.runInNewContext(
  code.slice(code.indexOf('let cleanBox'), code.indexOf('function sideBox')) +
    code.slice(code.indexOf('function unlock()'), code.indexOf('quick.onclick')) +
    code.slice(code.indexOf('function lockSpeed'), code.indexOf('const motionOK')),
  context,
);
handlers.pointerdown(event);
hold();
handlers.pointermove({ ...event, clientX: 155, clientY: 591 });
handlers.pointerup(event);
assert.equal(video.playbackRate, 2);
assert.equal(context.locked.old, 1.25);
const resetRate = () => {
  context.locked = null;
  video.playbackRate = 1.25;
};
resetRate();
context.navigator = { platform: 'MacIntel' };
context.expectedDelay = 100;
testEvent('pointerdown', { pointerType: 'mouse', clientX: 670 });
testEvent('contextmenu', { clientX: 670 });
hold();
assert.equal(video.playbackRate, 2);
testEvent('pointerup', { clientX: 670, clientY: 555 });
assert.equal(context.locked.old, 1.25);
resetRate();
testEvent('pointerdown', { clientX: 590 });
testEvent('pointerup', { clientX: 590 });
assert.equal(hold, null);
assert.equal(video.playbackRate, 1.25);
context.expectedDelay = 800;
handlers.pointerdown(event);
handlers.pointerup(event);
console.log('PASS Mac secondary hold, final position lock, short right click and normal hold');
for (const rate of [1.5, 1.75, 2]) {
  context.opts.rate = rate;
  handlers.pointerdown(event);
  hold();
  assert.equal(video.playbackRate, rate);
  handlers.pointerup(event);
  assert.equal(video.playbackRate, 1.25);
  handlers.pointerdown(event);
  hold();
  handlers.pointermove({ ...event, clientY: 580 });
  handlers.pointerup(event);
  assert.equal(context.locked.rate, rate);
  context.expectedDelay = 100;
  testEvent('pointerdown', { clientX: 680 });
  hold();
  assert.equal(context.locked, null);
  assert.equal(video.playbackRate, 1.25);
  handlers.pointermove({ ...event, clientX: 680, clientY: 580 });
  testEvent('pointerup', { clientX: 680, clientY: 580 });
  assert.equal(context.locked, null);
  assert.equal(video.playbackRate, 1.25);
  context.expectedDelay = 800;
}
context.opts.speed = false;
handlers.pointerdown(event);
assert.equal(hold, null);
handlers.pointerup(event);
context.opts.speed = true;
console.log('PASS selectable rates, release, lock, Mac re-hold to restore, trailing drag and off');
// Douyin may retarget a video element before the timer or release.
video.currentSrc = 'first';
handlers.pointerdown(event);
video.currentSrc = 'second';
hold();
assert.equal(video.playbackRate, 1.25, 'a pending press must not speed up a different video');
handlers.pointerup(event);
handlers.pointerdown(event);
hold();
video.playbackRate = 1.5;
handlers.pointerup(event);
assert.equal(video.playbackRate, 1.5, 'preserve native changes during a hold');
handlers.pointerdown(event);
hold();
video.currentSrc = 'third';
handlers.pointermove({ ...event, clientY: 570 });
handlers.pointerup(event);
assert.equal(context.locked, null, 'stale gesture must not lock a different source');
assert.equal(video.playbackRate, 2, 'do not write an old speed into a reused video');
resetRate();
handlers.pointerdown(event);
hold();
handlers.pointermove({ ...event, clientY: 570 });
handlers.pointerup(event);
video.currentSrc = 'fourth';
context.unlock();
assert.equal(video.playbackRate, 2, 'stale lock must not overwrite new media');
resetRate();
console.log('PASS reused video during pending hold, release, lock and unlock');
const fingerEvent = (y, type = 'touchstart') => {
  const touch = { ...menu, identifier: 0, clientY: y };
  return { type, target: video, touches: [touch], changedTouches: [touch] };
};
for (const interrupt of ['lostpointercapture', 'pointercancel']) {
  handlers.pointerdown(menu);
  handlers.touchstart(fingerEvent(500));
  handlers.pointermove({ ...menu, clientY: 520 });
  handlers[interrupt](menu);
  hold();
  assert.equal(video.playbackRate, 2);
  handlers.touchend(fingerEvent(554, 'touchend'));
  assert.equal(context.locked.old, 1.25);
  assert.equal(video.playbackRate, 2);
  resetRate();
}
handlers.touchstart(fingerEvent(500));
hold();
handlers.touchmove(fingerEvent(537, 'touchmove'));
handlers.touchend(fingerEvent(537, 'touchend'));
assert.equal(context.locked.old, 1.25);
resetRate();
handlers.touchstart(fingerEvent(500));
handlers.touchmove(fingerEvent(450, 'touchmove'));
assert.equal(hold, null);
handlers.pointerdown(menu);
handlers.touchstart(fingerEvent(500));
handlers.pointercancel(menu);
hold();
handlers.touchcancel(fingerEvent(600, 'touchcancel'));
assert.equal(context.locked, null);
assert.equal(video.playbackRate, 1.25);
handlers.pointerdown(menu);
handlers.pointercancel({ ...menu, pointerId: 99 });
hold();
handlers.pointerup(menu);
assert.equal(video.playbackRate, 1.25);
console.log(
  'PASS touch-only hold, jitter, capture loss, final lock, cancellation, unrelated pointer',
);
context.activeVideo = () => widget;
let multi = (type, ...xs) =>
  context.multi({ type, touches: xs.map((x) => ({ clientX: x, clientY: 50 })) });
multi('touchstart', 10, 80);
multi('touchmove', 10, 150);
multi('touchend');
assert(keys['dt-zoom']);
assert.equal(vm.runInNewContext('zoom', context), 2);
multi('touchstart', 10, 80);
multi('touchend');
assert(keys['dt-clean']);
multi('touchstart', 10, 80);
multi('touchend');
assert(!keys['dt-clean']);
console.log('pinch, double-finger clean toggle, speed lock and rebound PASS');
