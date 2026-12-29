const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const summarize = require('../scripts/analyze-gestures.cjs');
let now = 0;
const timers = new Map();
const { createGestureLog } = vm.runInNewContext(
  fs.readFileSync('extension/diagnostics.js', 'utf8') + ';({createGestureLog})',
  {
    performance: { now: () => now },
    setTimeout(fn, ms) {
      timers.set(fn, now + ms);
      return fn;
    },
    clearTimeout(fn) {
      timers.delete(fn);
    },
  },
);
function tick(ms) {
  const end = now + ms;
  while (timers.size) {
    const [fn, at] = [...timers].sort((a, b) => a[1] - b[1])[0];
    if (at > end) break;
    now = at;
    timers.delete(fn);
    fn();
  }
  now = end;
}
const video = { currentSrc: 'https://example.com/private-token', paused: false, readyState: 4 };
const card = { id: 'private-card' };
const init = () =>
  createGestureLog({
    version: 'test',
    build: 'extension',
    options: { dist: 52, on: true, speed: true, scrub: true, secret: 'private' },
    changed() {},
    player: () => ({ video, card }),
    areaFor: (t) => (t.form ? null : 'player'),
  });
const log = init();
const event = {
  type: 'pointerdown',
  isTrusted: true,
  target: { id: 'private', innerText: 'private' },
  pointerId: 44,
  pointerType: 'touch',
  clientX: 719,
  clientY: 671,
};
assert(!log.input({ ...event, isTrusted: false }));
assert(!log.input({ ...event, target: { form: true } }));
assert(!log.input({ ...event, type: 'keydown' }));
log.input(event);
tick(12);
log.input({ ...event, type: 'pointermove', clientY: 611 });
tick(63);
const up = log.input({ ...event, type: 'pointerup', clientY: 540 });
assert.equal(up.dy, -131);
const wheel = { ...event, type: 'wheel', deltaX: 0, deltaY: 60, deltaMode: 0 };
log.input(wheel);
log.wheel(wheel, 'inertia', 61);
const first = log.request('next');
first.wait('animation');
first.wait('animation');
tick(180);
first.send('arrow', video, card);
tick(1350);
log.write('mark', { number: 1 });
const second = log.request('prev');
second.send('key', video, card);
video.currentSrc = 'blob:private-change';
tick(100);
log.request('next').drop('superseded');
const end = log.finish('user');
assert(!JSON.stringify(end).match(/719|671|https|private|blob|innerText|clientX|clientY/));
const report = summarize(end);
assert.equal(report.sent, 2);
assert.equal(report.requests, 3);
assert.equal(report.waits.animation, 1);
assert.equal(report.wheelDecisions.inertia, 1);
assert.equal(report.nearMarks[0].turns[0].waitMs, 180);
assert.equal(report.outcomes.unchanged, 1);
assert.equal(report.outcomes.source, 1);
assert.equal(report.outcomes.superseded, 1);
assert.equal(timers.size, 0);
assert.throws(() => summarize({ rows: [] }));
const tails = [0, 20, 42, 60, 150, 180, 670, 680].map((ms, i) => ({
  ms,
  type: 'wheel',
  decision: i % 2 ? 'inertia-control' : 'inertia',
}));
tails.splice(4, 0, { type: 'request', ms: 85, dir: 'next', id: 1 });
assert.deepEqual(summarize({ ...end, rows: tails }).longestInertia, {
  startMs: 0,
  endMs: 60,
  durationMs: 60,
  samples: 4,
  overControl: 2,
});
assert.equal(summarize({ ...end, rows: [] }).longestInertia, null);
const pairs = [
  { ms: 0, type: 'request', id: 1, dir: 'next' },
  { ms: 400, type: 'sent', id: 1, method: 'arrow' },
  { ms: 460, type: 'request', id: 2, dir: 'next' },
  { ms: 480, type: 'drop', id: 2, reason: 'page-changed' },
  { ms: 520, type: 'request', id: 3, dir: 'next' },
  { ms: 570, type: 'sent', id: 3, method: 'arrow' },
  { ms: 690, type: 'request', id: 4, dir: 'prev' },
  { ms: 690, type: 'sent', id: 4, method: 'arrow' },
];
assert.deepEqual(summarize({ ...end, rows: pairs }).closeTurns, [
  { first: 1, second: 3, ms: 570, gapMs: 170, dir: 'next' },
]);
console.log(
  'PASS diagnostic privacy, wait reason, no-op result, media replacement and marker analysis',
);
const ring = init();
for (let i = 0; i < 4100; i++) ring.input(wheel);
const last = ring.request('next');
last.send('arrow', video, card);
tick(40);
const closed = ring.finish('pagehide');
assert(closed.rows.length <= 3000);
assert(closed.discarded > 0);
assert.equal(timers.size, 0);
assert.equal(closed.rows.at(-2).change, 'interrupted');
assert.equal(closed.rows.at(-1).type, 'stop');
console.log('PASS diagnostic retention limit and teardown with an outstanding video check');
