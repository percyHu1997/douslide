const vm = require('node:vm'),
  fs = require('node:fs'),
  assert = require('node:assert/strict');
const code = fs.readFileSync('extension/touch.js', 'utf8');
let now = 1000;
const turns = [];
const target = {
  closest: (q) => (q === 'video' ? target : null),
  getBoundingClientRect: () => ({ width: 600, height: 650 }),
};
const ctx = {
  gestureRecorder: null,
  host: {},
  pinching: null,
  guide: {},
  opts: { on: true, dist: 52 },
  area: 'video',
  list: 'feed',
  exclude: 'button',
  playerControls: 'xg-controls',
  playerPopups: '[role=menu]',
  nativeTimeline: 'xg-progress',
  g: null,

  performance: { now: () => now },
  onComment: () => false,
  inWorks: () => false,
  multi: () => false,
  activeVideo: () => target,
  rebound() {},
  followVideo() {},
  setTimeout() {},
  clearTimeout() {},
  trace() {},
  turn(d) {
    turns.push(d);
  },
};
vm.runInNewContext(
  fs.readFileSync('extension/gesture.js', 'utf8') +
    code.slice(code.indexOf('const roll ='), code.indexOf('function turn(')),
  ctx,
);
function touch(type, y) {
  const p = { clientX: 300, clientY: y, identifier: 1 };
  ctx.routeGesture({
    target,
    type,
    touches: type === 'touchstart' ? [p] : [],
    changedTouches: [p],
  });
}
touch('touchstart', 400);
now += 160;
touch('touchend', 250);
assert.deepEqual(turns, ['next']);
now += 500;
touch('touchstart', 300);
now += 170;
touch('touchend', 410);
assert.deepEqual(turns, ['next', 'prev']);
ctx.onComment = () => true;
now += 500;
touch('touchstart', 450);
touch('touchend', 320);
assert.equal(turns.length, 2);
ctx.onComment = () => false;
function wheel(dt, deltaY, node = target, deltaX = 0) {
  now += dt;
  return ctx.routeGesture({ target: node, type: 'wheel', deltaY, deltaX, deltaMode: 0 });
}
wheel(500, 72);
for (const dy of [38, 20, 13, 8, 5, 3, 2, 1]) wheel(45, dy);
assert.equal(turns.length, 3);
wheel(50, 62);
assert.equal(turns.length, 4);
wheel(40, 30);
assert.equal(turns.length, 4);
wheel(245, -65);
assert.equal(turns.at(-1), 'prev');
console.log('PASS touch-only vertical, comments, wheel inertia, fresh swipe and reversal');

// A single swipe with a gap in delivery or a spike mid-deceleration.
let before = turns.length;
wheel(600, 90);
wheel(70, 72);
wheel(65, 55);
wheel(120, 44);
wheel(36, 32);
assert.equal(turns.length, before + 1, 'a delayed packet is still part of the same swipe');
wheel(550, 90);
for (const dy of [66, 49, 38, 20, 15, 46, 21, 10]) wheel(42, dy);
assert.equal(turns.length, before + 2, 'a spike before settling is not a new swipe');
wheel(275, 75);
assert.equal(turns.length, before + 3, 'a separate quick swipe still advances');
now += 500;
touch('touchstart', 500);
wheel(40, 72);
const control = { closest: (q) => (q === 'button' || q === 'video' ? target : null) };
now += 60;
assert.equal(ctx.routeGesture({ target: control, type: 'wheel', deltaX: 0, deltaY: 42 }), true);
assert.equal(turns.length, before + 4);
now += 200;
touch('touchend', 250);
assert.equal(turns.length, before + 4, 'wheel and late touchend must not both advance');
console.log('PASS delayed wheel packets, uneven momentum, separate swipes, mixed input');
now += 500;
assert.equal(ctx.routeGesture({ target: control, type: 'wheel', deltaX: 0, deltaY: 42 }), false);
now += 500;
touch('touchstart', 450);
now += 120;
touch('touchend', 220);
wheel(90, 85);
wheel(150, 58);
assert.equal(turns.length, before + 5);
console.log('PASS control underneath swipe and delayed wheel after touch release');

// Slow delivery should not multiply turns. A second distinct burst must
// still work at all three sensitivity settings and in both directions.
let sequences = 0;
for (const distance of [36, 52, 80]) {
  for (const sign of [-1, 1]) {
    for (const frames of [5, 15, 35, 75]) {
      for (const gap of [8, 16, 33, 65, 122, 177]) {
        let at = 1000;
        const directions = [],
          stream = { at: -Infinity, dy: 0 };
        for (let j = 0; j < 2; j++) {
          for (let i = 0; i < frames; i++) {
            at += gap;
            const step = ctx.verticalStep(stream, sign * 98 * Math.pow(0.87, i), at, distance);
            if (step.direction) {
              directions.push(step.direction);
            }
          }
          at += 245;
        }
        assert.deepEqual(directions, Array(2).fill(sign > 0 ? 'next' : 'prev'));
        sequences++;
      }
    }
  }
}
console.log('PASS', sequences, 'simulated pairs of scroll bursts at all sensitivities');
before = turns.length;
wheel(500, 77);
wheel(80, 31);
wheel(60, 13);
wheel(121, 79);
wheel(50, 31);
wheel(52, 10);
wheel(36, -57);
assert.deepEqual(
  turns.slice(before),
  ['next', 'next', 'prev'],
  'new impulse and immediate reversal',
);
console.log('PASS fast same-direction wheel burst followed by a reversal');

// Some Mac displays send only wheel packets. Each stroke starts softly,
// even when no quiet interval is long enough for the stream to time out.
for (const distance of [36, 52, 80]) {
  for (const sign of [1, -1]) {
    const stream = { at: -Infinity, dy: 0 };
    let clock = 1000;
    for (let stroke = 0; stroke < 6; stroke++) {
      const once = [];
      for (const dy of [2, 6, 12, 19, 31, 45, 21, 8, 5, 3, 1]) {
        clock += 24;
        const d = ctx.verticalStep(stream, sign * dy, clock, distance).direction;
        if (d) once.push(d);
      }
      assert.deepEqual(
        once,
        [sign > 0 ? 'next' : 'prev'],
        'smooth wheel burst ' + (stroke + 1) + ' at ' + distance,
      );
      clock += 68;
    }
  }
}
console.log('PASS six consecutive soft starts in both directions at all sensitivities');
for (const series of [
  [87, 66, 41, 29, 15, 11, 6, 4, 3, 8, 4, 6, 3, 1, 0],
  [92, 53, 32, 27, 16, 11, 6, 4, 9, 32, 12, 6, 4, 1],
  [90, 54, 35, 17, 12, 7, 4, 3, 7, 5, 4, 3, 9, 5, 3, 1],
]) {
  const stream = { at: -Infinity, dy: 0 };
  let actions = 0;
  series.forEach((dy, i) => {
    if (ctx.verticalStep(stream, dy, i * 37 + 1234, 52).direction) actions++;
  });
  assert.equal(actions, 1, 'one uneven tail must not trigger a second turn');
}
console.log('PASS uneven vertical tails after settling');
for (const [spacing, pattern] of [
  [35, [2, 6, 12, 19, 31, 45, 21, 8, 5, 3, 1]],
  [85, [3, 9, 16, 28, 43, 19, 12, 6]],
  [157, [89]],
]) {
  const stream = { at: -Infinity, dy: 0 };
  let t = 2000;
  const actions = [];
  for (let i = 0; i < 6; i++) {
    for (const dy of pattern) {
      t += 11;
      if (ctx.verticalStep(stream, dy, t, 52).complete) actions.push(i);
    }
    t += spacing;
  }
  assert.deepEqual(actions, [0, 1, 2, 3, 4, 5], 'repeat with a ' + spacing + 'ms break');
}
console.log('PASS short gaps, one low sample and distinct wheel ticks');

// Model a touch driver alternating slower inertia and faster contact. The
// deltas never settle to zero and each fresh stroke starts during momentum.
for (const dist of [36, 52, 80]) {
  ctx.opts.dist = dist;
  for (const sign of [1, -1]) {
    before = turns.length;
    wheel(500, sign * 88);
    for (let n = 0; n < 12; n++) {
      const node = n % 4 === 0 ? target : control;
      for (const dy of [73, 69, 62, 61, 57, 51, 52, 48, 46, 44, 40, 42, 38, 36, 33, 32])
        wheel(dy === 33 ? 10 : dy === 36 ? 23 : 17, sign * dy, node, -9);
      const wave = n % 2 ? [12, 26, 14, 25, 29, 34, 23] : [31, 19, 11, 17, 22, 26, 31];
      for (const [i, dy] of wave.entries())
        wheel(i ? 8 + (i % 3) : 32 + n * 2, sign * dy, node, -5);
      assert.equal(turns.length, before + n + 2, 'one action per renewed stroke');
    }
    assert.deepEqual(turns.slice(before), Array(13).fill(sign > 0 ? 'next' : 'prev'));
  }
}
ctx.opts.dist = 52;
console.log(
  'PASS continuous scroll over video and overlays at all sensitivities in both directions',
);

// Packet timing alone is not a gesture. Neither a faster decay, a single
// large packet, nor a momentary pause on a steady stream should navigate.
for (const samples of [
  [42, 40, 36, 32, 29, 27, 23, 21],
  [15, 16, 17, 56, 16, 14, 12, 10],
  [21, 20, 21, 22, 20, 22, 21, 20],
]) {
  before = turns.length;
  wheel(500, 90);
  for (let n = 0; n < 18; n++) wheel(17, 75 - n * 2);
  samples.forEach((dy, i) => wheel(i ? 8 : 47, dy, control));
  assert.equal(turns.length, before + 1, 'uneven inertia stays consumed over a button');
}
for (const selector of [
  'xg-controls',
  'xg-progress',
  'input',
  'select',
  '[role=slider]',
  '#relatedVideoCard',
]) {
  const node = { closest: (q) => (q.split(',').includes(selector) ? node : control.closest(q)) };
  assert.equal(wheel(10, -82, node), false, 'do not navigate in ' + selector);
}
assert.equal(wheel(450, 78, control), false, 'fresh interaction over a button stays native');
console.log('PASS fast decays, isolated spikes, steady motion and protected controls');

// Even when the page also turns on wheel, one swipe must cause one turn.
const over = (selector) => ({
  closest(q) {
    return q === 'video,feed' || q.split(',').includes(selector) ? this : null;
  },
});
for (const sign of [1, -1]) {
  before = turns.length;
  wheel(800, sign * 87);
  for (const target of ['xg-controls', 'xg-progress', 'feed']) {
    assert(wheel(38, sign * 45, over(target)), 'do not leak a tail to ' + target);
    wheel(14, sign * 38);
  }
  assert.equal(turns.length, before + 1);
  assert.equal(wheel(10, -sign * 60, over('xg-controls')), false, 'independent reverse input');
  assert.equal(
    wheel(100, sign * 60, over('xg-controls')),
    false,
    'recent echoes cannot extend the window',
  );
}
console.log('PASS no handoff to native navigation on a single swipe across the bottom bar');

for (const sign of [-1, 1]) {
  before = turns.length;
  wheel(500, 68 * sign);
  for (const y of [44, 28, 22, 17, 8, 5, 3, 13, 13, 13, 13, 12, 11]) wheel(17, y * sign);
  assert.equal(turns.length, before + 1, 'flat momentum after a dip is not an accelerating swipe');
  for (const y of [10, 9, 8, 8, 7, 7]) wheel(17, y * sign);
  wheel(95, sign * 12);
  for (const y of [10, 11, 10, 14, 15, 14]) wheel(8, y * sign);
  assert.equal(turns.length, before + 2, 'a new light stroke during inertia');
  for (let i = 0; i < 24; i++)
    assert(
      wheel(i ? 16 : 105, sign * (32 - i), target, 29 - i),
      'keep diagonal momentum off the page',
    );
  assert.equal(turns.length, before + 2);
}
console.log('PASS flat inertia, renewed light strokes and fading diagonal momentum');

// A link covers a feed preview. Repeated light contacts can start with
// one very small packet or have a low packet in the middle of a swipe.
const preview = {
  closest(q) {
    if (q === 'video' || q.includes('feed-active-video')) return target;
    return q.split(',').includes('button') ? this : null;
  },
  getBoundingClientRect: () => ({ width: 600, height: 650 }),
};
for (const sign of [-1, 1]) {
  before = turns.length;
  assert(wheel(700, 67 * sign, preview), 'first stroke after a pause on a preview');
  let expected = before + 1;
  for (const wave of [
    [11, 15, 6, 12, 13, 14, 11, 11],
    [3, 17, 14, 12, 12, 11, 11, 10],
    [1, 15, 14, 13, 12, 11, 11, 11],
    [10, 24, 17, 14, 12, 10, 10, 11],
    [15, 13, 14, 6, 11, 12, 14, 5],
  ]) {
    for (let i = 0; i < 26; i++) wheel(17, sign * (33 - i), preview, 3);
    wave.forEach((y, i) => wheel(i ? 8 : 90, sign * y, preview));
    assert.equal(turns.length, ++expected, 'one turn within each contact');
  }
  assert.deepEqual(turns.slice(before), Array(6).fill(sign > 0 ? 'next' : 'prev'));
  for (const wave of [
    [30, 26, 23, 22, 19, 18, 13, 11],
    [19, 20, 21, 19, 20, 21, 19, 21],
    [3, 4, 5, 46, 3, 4, 4, 3],
  ]) {
    for (let i = 0; i < 22; i++) wheel(17, sign * (32 - i), target);
    wave.forEach((y, i) => wheel(i ? 8 : 90, sign * y, preview));
  }
  assert.equal(turns.length, before + 6, 'elapsed time and isolated spikes cannot trigger a turn');
}
console.log('PASS full-card preview, repeated light swipes and noisy tails');
