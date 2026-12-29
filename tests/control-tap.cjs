// Real dispatch order: finger releases, leaves, then taps an option without
// hovering over the trigger first. Model the site's hover-only open/close.
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
let now = 200,
  enabled = true;
const listeners = {},
  intervals = new Set(),
  later = [];
const video = {
  closest: () => null,
  isConnected: true,
  currentSrc: 'one',
  paused: false,
  playbackRate: 1,
  volume: 0.5,
  muted: false,
};
const scope = {
  innerWidth: 1000,
  innerHeight: 900,
  document: { createElement: (tag) => node(tag) },
  window: {
    addEventListener(type, fn) {
      (listeners[type] ??= []).push(fn);
    },
  },
  MouseEvent: class {
    constructor(type, values) {
      Object.assign(this, { type }, values);
    }
  },
  setInterval(fn) {
    intervals.add(fn);
    return fn;
  },
  clearInterval: (fn) => intervals.delete(fn),
  setTimeout(fn) {
    later.push(fn);
    return fn;
  },
  clearTimeout(fn) {
    const i = later.indexOf(fn);
    if (i !== -1) later.splice(i, 1);
  },
  performance: { now: () => now },
};
const js = ['early', 'seek', 'control-menu', 'control-tap']
  .map((n) => fs.readFileSync('extension/' + n + '.js', 'utf8'))
  .join('\n');
const install = vm.runInNewContext(js + ';installControlTap', scope);
const traces = [];
let active = video;
const host = node('host'),
  box = node('section', host);
const parts = new Map([['#touchMenu', box]]);
const ui = {
  host,
  querySelector(s) {
    if (!parts.has(s)) parts.set(s, node(s, host));
    return parts.get(s);
  },
};
let unlocked = 0;
const tap = install(
  () => enabled,
  () => active,
  (...label) => traces.push(label),
  ui,
  () => unlocked++,
  () => {},
);
const rect = { top: 730, bottom: 780, left: 400, right: 475, width: 75, height: 50 };
function node(selector, parentElement = null) {
  return {
    selector,
    parentElement,
    style: {},
    attrs: {},
    children: [],
    offsetWidth: 200,
    handlers: {},
    addEventListener(type, fn) {
      this.handlers[type] = fn;
    },
    append(el) {
      this.children.push(el);
    },
    replaceChildren() {
      this.children = [];
    },
    querySelectorAll() {
      return this.children;
    },
    isConnected: true,
    opened: false,
    events: [],
    getBoundingClientRect: () => rect,
    matches(q) {
      return q.split(',').includes(selector);
    },
    closest(q) {
      return this.matches(q) ? this : (parentElement?.closest(q) ?? null);
    },
    contains(t) {
      return !!t && (t === this || this.contains(t.parentElement));
    },
    setAttribute(k, v) {
      this.attrs[k] = v;
      this.awake = true;
    },
    removeAttribute(k) {
      delete this.attrs[k];
      this.awake = false;
    },
    dispatchEvent(e) {
      this.events.push(e.type);
      if (e.type === 'mouseenter') this.opened = true;
      if (e.type === 'mouseleave') this.opened = false;
    },
  };
}
const bar = node('xg-controls'),
  speed = node('.xgplayer-playback-setting', bar),
  label = node('span', speed),
  choice = node('.rate-item', speed),
  quality = node('.douyin-player-playclarity-setting', bar),
  gear = node('.gear', quality),
  qLabel = node('span', gear),
  qChoice = node('.gear .virtual > .item', gear),
  volume = node('.douyin-player-volume', bar),
  outside = node('video');
function fire(type, t, y = 752, changes = {}) {
  const p = { clientX: 433, clientY: y, identifier: 6 };
  const e = {
    target: t,
    type,
    clientX: p.clientX,
    clientY: p.clientY,
    buttons: 0,
    button: 0,
    isPrimary: true,
    pointerId: 8,
    pointerType: 'touch',
    cancelable: true,
    detail: 1,
    touches: type === 'touchend' ? [] : [p],
    changedTouches: [p],
    preventDefault() {
      this.prevented = true;
    },
    stopImmediatePropagation() {
      this.stopped = true;
    },
    ...changes,
  };
  for (const fn of listeners[type] || []) {
    fn(e);
    if (e.stopped) break;
  }
  return !!e.stopped;
}
function finger(t, y = 752) {
  for (const type of ['pointerdown', 'touchstart', 'pointerup']) assert(!fire(type, t, y));
  return fire('touchend', t, y);
}
function mouse(t) {
  for (const type of ['pointerdown', 'pointerup', 'click'])
    fire(type, t, 752, { pointerType: 'mouse' });
}
function pick(title) {
  const b = box.children.find((c) => c.textContent === title);
  assert(b, title);
  const path = { composedPath: () => [b, box, host] };
  for (const type of ['pointerdown', 'touchstart', 'pointerup', 'touchend', 'click'])
    assert(!fire(type, host, 680, path), type + ' must reach the touch panel');
  b.onclick();
}
assert(finger(label));
assert(!box.hidden && bar.awake);
assert.equal(traces.at(-1).join(' '), '触屏 展开倍速');
assert(fire('click', label), 'block compatibility click on the icon');
const moves = label.events.filter((e) => e === 'mousemove').length;
speed.opened = false;
for (const type of ['pointerout', 'pointerleave', 'mouseout', 'mouseleave'])
  fire(type, label, 752, { relatedTarget: null });
now += 3000;
intervals.forEach((fn) => fn());
fire('pointermove', outside, 600, { pointerType: 'mouse' });
assert.equal(
  label.events.filter((e) => e === 'mousemove').length,
  moves,
  'no periodic mouse movement',
);
assert(!box.hidden, 'panel survives the native flyout closing and the cursor snapping back');
pick('1.75×');
assert.equal(video.playbackRate, 1.75);
assert.equal(unlocked, 1);
assert(box.hidden && !bar.awake && intervals.size === 1);
console.log('PASS stable touch menu, native flyout loss, driver snap-back, delayed speed choice');

assert(!fire('touchstart', qLabel));
assert(fire('touchend', qLabel));
assert(quality.opened && box.hidden);
assert(fire('mouseleave', qLabel, 752, { relatedTarget: null }));
assert(!finger(qChoice, 735), 'quality option inside the icon bounds');
assert(!fire('click', qChoice, 735));
assert(finger(label));
later.shift()();
assert(!quality.opened && !box.hidden);
assert(finger(label));
assert(box.hidden);
assert(finger(volume));
assert(!box.hidden && !volume.opened);
assert.equal(video.muted, false, 'opening the volume control does not mute');
const range = box.children.find((c) => c.type === 'range');
range.value = '33';
range.oninput();
assert.equal(video.volume, 0.33);
pick('静音');
assert(video.muted);
pick('取消静音');
assert(!video.muted);
range.value = '0';
range.oninput();
assert(video.muted);
pick('取消静音');
assert.equal(video.volume, 0.33);
assert(!finger(outside));
assert(!box.hidden);
fire('wheel', outside, 600, { deltaY: 1 });
fire('click', outside, 600, { isTrusted: true });
assert(!box.hidden, 'stray release or scroll immediately after a tap must not dismiss');
now += 550;
fire('click', outside, 600, { isTrusted: true });
assert(box.hidden);
for (const s of [
  '.xgplayer-autoplay-setting',
  '.douyin-player-immersive-switch-setting',
  '.xgplayer-play',
  '.xgplayer-fullscreen',
  '.xgplayer-pip',
]) {
  const instant = node(s, bar);
  assert(!finger(instant));
  assert(!fire('click', instant));
}
console.log(
  'PASS native quality picker, volume slider, mute, outside dismissal and direct controls',
);

fire('pointerover', label, 752, { pointerType: 'mouse' });
now += 380;
assert(box.hidden, 'hover by itself stays native');
mouse(label);
assert(!box.hidden, 'explicit click still opens the picker after 160ms of hover');
mouse(label);
assert(box.hidden);
fire('pointerdown', label);
fire('pointerup', label, 790);
assert(box.hidden);
fire('touchstart', label);
fire('touchcancel', label);
fire('touchend', label);
assert(box.hidden);
let native = 0;
const second = node('.rate-item', speed);
label.textContent = '1.25x';
video.paused = true;
video.playbackRate = 1;
choice.textContent = '1.25 x';
second.textContent = '2.0 x';
choice.getBoundingClientRect = second.getBoundingClientRect = () => ({ ...rect, top: 605 });
second.click = () => native++;
speed.children = [label, choice, second];
fire('pointerdown', label);
fire('pointerup', label);
assert(!box.hidden);
assert.equal(box.children.find((c) => c.textContent === '1.25×').attrs['aria-pressed'], 'true');
pick('2.0×');
assert.equal(native, 1);
assert.equal(video.playbackRate, 2);
assert(finger(volume));
video.currentSrc = 'next';
intervals.forEach((fn) => fn());
assert(box.hidden && intervals.size === 1);
range.value = '92';
range.oninput();
assert.equal(video.volume, 0.33, 'old menu cannot affect new video');
assert(finger(quality));
tap.reset();
assert(!bar.awake && intervals.size === 1);
enabled = false;
assert(!finger(label));
assert(box.hidden);
console.log(
  'PASS mouse hover, explicit press, cancellation, paused rate, source change, reset and disabled mode',
);

// Mimic the Mac driver over the new shadow buttons: one contact can emit
// pointerdown, touchstart, a cursor warp and a trailing click in that order.
enabled = true;
const rootPlayer = node('.xgplayer');
rootPlayer.getBoundingClientRect = () => ({ ...rect, top: 10, bottom: 790, height: 780 });
rootPlayer.querySelectorAll = (s) => [speed, volume].filter((el) => el.matches(s));
video.closest = (q) => (rootPlayer.matches(q) ? rootPlayer : null);
scope.document.elementsFromPoint = () => [host, bar];
const rateHit = ui.querySelector('#barRate'),
  volumeHit = ui.querySelector('#barVolume');
const press = (button, type, detail = 1) => {
  const opts = {
    type,
    detail,
    composedPath: () => [button, host],
    touches: [{}],
    button: 0,
    stopPropagation() {},
    preventDefault() {},
  };
  fire(type, host, 752, opts);
  button.handlers[type](opts);
};
intervals.forEach((fn) => fn());
assert(!rateHit.hidden && !volumeHit.hidden);
assert.equal(rateHit.style.width, '75px');
press(rateHit, 'pointerdown');
assert(!box.hidden);
press(rateHit, 'touchstart');
fire('pointermove', outside, 350, { pointerType: 'mouse' });
press(rateHit, 'click');
assert.equal(box.attrs['data-kind'], '倍速');
assert(!box.hidden);
fire('wheel', outside, 300, { deltaY: 2 });
fire('click', outside, 300, { isTrusted: true });
now += 1800;
intervals.forEach((fn) => fn());
assert(!box.hidden, 'touch menu stayed open over the original icon');
press(volumeHit, 'pointerdown');
assert.equal(box.attrs['data-kind'], '音量');
assert(!box.hidden);
now += 800;
press(volumeHit, 'pointerdown');
assert(box.hidden);
function hover(target, type = 'pointerenter', changes = {}) {
  target.handlers[type]({ type, pointerType: 'mouse', buttons: 0, ...changes });
}
hover(rateHit, 'pointerenter', { pointerType: 'touch' });
hover(rateHit, 'pointerenter', { sourceCapabilities: { firesTouchEvents: true } });
hover(rateHit, 'pointerenter', { buttons: 1 });
assert.equal(later.length, 0);
hover(rateHit);
hover(rateHit, 'pointerleave');
assert.equal(later.length, 0, 'passing across an icon should not open a menu');
hover(rateHit);
later.shift()();
assert(!box.hidden && box.attrs['data-kind'] === '倍速');
hover(rateHit, 'pointerleave');
hover(box);
assert.equal(later.length, 0, 'cross the gap to pick a speed');
hover(box, 'pointerleave');
later.shift()();
assert(box.hidden);
hover(volumeHit);
later.shift()();
assert(!box.hidden && box.attrs['data-kind'] === '音量');
const slider = box.children.find((c) => c.type === 'range');
let sliderMeasures = 0;
slider.getBoundingClientRect = () => {
  sliderMeasures++;
  return { left: 100, width: 216 };
};
const track = { composedPath: () => [slider, box, host] };
const mouseTrack = { ...track, pointerType: 'mouse' };
let captured;
slider.setPointerCapture = (id) => (captured = id);
slider.hasPointerCapture = (id) => id === captured;
slider.releasePointerCapture = () => (captured = null);
hover(volumeHit, 'pointerleave');
hover(box);
assert(fire('pointerdown', host, 680, { ...mouseTrack, clientX: 208 }));
assert.equal(captured, 8);
assert.equal(video.volume, 0.5);
hover(box, 'pointerleave');
later.shift()();
assert(!box.hidden, 'hover should not close during a drag');
assert(fire('pointermove', outside, 600, { pointerType: 'mouse', buttons: 1, clientX: 278 }));
assert.equal(video.volume, 0.85);
assert(fire('pointerup', outside, 600, { pointerType: 'mouse', clientX: 320 }));
assert.equal(captured, null);
assert.equal(video.volume, 1);
assert.equal(sliderMeasures, 1, 'one fixed slider measurement per drag');
assert(!fire('pointermove', outside, 750, { clientX: 108 }));
assert.equal(video.volume, 1);
hover(box);
hover(box, 'pointerleave');
hover(volumeHit);
press(volumeHit, 'pointerdown');
hover(volumeHit, 'pointerleave');
hover(rateHit);
assert.equal(later.length, 0);
assert(
  box.children.includes(slider) && !box.hidden,
  'a press pins the existing preview without rebuilding',
);
console.log('PASS mouse preview, gap crossing, drag capture, auto-close and touch pinning');

// Chrome on macOS sometimes reports a capture transfer before the only
// event that includes the final coordinate, with no pointermove at all.
assert(fire('pointerdown', host, 680, { ...mouseTrack, clientX: 220 }));
assert(fire('lostpointercapture', host, 680, { ...mouseTrack, clientX: 220 }));
assert(fire('pointerup', outside, 650, { pointerType: 'mouse', clientX: 170 }));
assert.equal(video.volume, 0.31);
assert.equal(later.length, 0);
assert(fire('pointerdown', host, 680, { ...mouseTrack, clientX: 170 }));
assert(fire('lostpointercapture', host, 680, mouseTrack));
assert(fire('pointermove', outside, 680, { pointerType: 'mouse', buttons: 1, clientX: 190 }));
assert.equal(video.volume, 0.41);
assert(fire('mouseup', outside, 680, { pointerType: 'mouse', clientX: 220 }));
assert.equal(video.volume, 0.56);
assert.equal(later.length, 0);
assert(fire('pointerdown', host, 680, { ...mouseTrack, clientX: 220 }));
assert(fire('lostpointercapture', host, 680, mouseTrack));
later.shift()();
assert(!fire('pointermove', outside, 680, { pointerType: 'mouse', buttons: 1, clientX: 130 }));
assert.equal(video.volume, 0.56);
console.log('PASS early capture loss, release outside, mouse release fallback and abandoned drag');

const point = (clientX) => ({ identifier: 6, clientX, clientY: 680 });
assert(fire('pointerdown', host, 680, { ...track, clientX: 208 }));
assert(fire('touchstart', host, 680, { ...track, touches: [point(208)] }));
assert(fire('pointercancel', host, 680, track));
assert(fire('touchmove', host, 680, { ...track, changedTouches: [point(158)] }));
assert.equal(video.volume, 0.25);
assert.equal(slider.value, '25');
assert(fire('touchend', host, 680, { ...track, changedTouches: [point(90)] }));
assert(video.muted && video.volume === 0);
assert(fire('touchstart', host, 680, { ...track, touches: [point(208)] }));
assert(fire('touchmove', host, 680, { ...track, changedTouches: [point(242)] }));
assert(fire('touchcancel', host, 680, track));
assert.equal(video.volume, 0.67);
assert(fire('pointerdown', host, 680, { ...track, clientX: 208 }));
assert(fire('wheel', host, 680, { ...track, deltaX: -50, deltaY: 0 }));
assert(fire('pointerup', host, 680, { ...track, clientX: 208 }));
assert.equal(video.volume, 0.75, 'stationary release after horizontal scroll');
assert(fire('wheel', host, 680, { ...track, deltaX: 20, deltaY: 0 }));
assert(!fire('wheel', host, 680, { ...track, deltaX: 20, deltaY: 0, ctrlKey: true }));
assert.equal(video.volume, 0.65);
assert(fire('pointerdown', host, 680, { ...track, clientX: 208 }));
assert(fire('wheel', host, 680, { ...track, deltaX: 1, deltaY: 0 }));
assert(fire('pointermove', host, 680, { ...track, clientX: 268 }));
assert.equal(video.volume, 0.8, 'a small wheel tick must not disable direct dragging');
assert(fire('pointerup', host, 680, { ...track, clientX: 268 }));
assert(fire('pointerdown', host, 680, { ...track, clientX: 208 }));
video.currentSrc = 'another';
assert(fire('pointermove', host, 680, { ...track, clientX: 275 }));
assert(box.hidden && !captured && video.volume === 0.5, 'abort and release on video change');
hover(rateHit);
tap.reset();
assert.equal(later.length, 0);
console.log(
  'PASS direct touch drag, cancelled pointer, horizontal wheel fallback and source change',
);
scope.document.elementsFromPoint = () => [node('dialog')];
intervals.forEach((fn) => fn());
assert(rateHit.hidden && volumeHit.hidden, 'do not overlay other dialogs');
press(ui.querySelector('#openRate'), 'click', 0);
assert(!box.hidden && box.attrs['data-kind'] === '倍速');
tap.reset();
assert(box.hidden);
console.log(
  'PASS aligned toolbar buttons, mixed driver sequences, native overlay and settings shortcut',
);
// During a transition the previous icon and video can both remain connected.
const oldClosest = volume.closest.bind(volume);
volume.closest = (q) => (rootPlayer.matches(q) ? rootPlayer : oldClosest(q));
rootPlayer.querySelector = () => video;
scope.document.elementsFromPoint = () => [host, bar];
intervals.forEach((fn) => fn());
now += 800;
press(volumeHit, 'pointerdown');
const stale = box.children.find((c) => c.type === 'range');
assert(stale);
active = { ...video, currentSrc: 'next-player', volume: 0.45, closest: () => null };
stale.value = '7';
stale.oninput();
assert.equal(video.volume, 0.5, 'old icon must not keep controlling the previous video');
assert.equal(active.volume, 0.45);
assert(box.hidden);
now += 800;
press(volumeHit, 'pointerdown');
assert(box.hidden, 'an overlay still awaiting synchronization cannot use an earlier video');
console.log('PASS stale volume menu and toolbar hit ignored across players');
