// Fake only the page and clock. Test the same scheduler used in both builds.
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const timers = new Map();
let now = 0,
  enabled = true;
const { createVideoTurns } = vm.runInNewContext(
  fs.readFileSync('extension/navigation.js', 'utf8') + ';({createVideoTurns})',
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
function wait(ms) {
  const end = now + ms;
  while (timers.size) {
    assert.equal(timers.size, 1, 'at most one pending navigation');
    const [fn, time] = [...timers][0];
    if (time > end) break;
    now = time;
    timers.delete(fn);
    fn();
  }
  now = end;
}
const card = { closest: () => null };
const video = { closest: () => card, currentSrc: 'a' };
const events = [];
let disabled = true;
const nav = createVideoTurns({
  activeVideo: () => video,
  active: 'active',
  list: 'feed',
  enabled: () => enabled,
  find(s, scope) {
    if (!scope)
      return {
        click() {
          throw Error('stale button outside the active card');
        },
      };
    const direction = s.includes('prev') ? 'prev' : 'next';
    return {
      disabled,
      click() {
        events.push(direction);
      },
    };
  },
  sendKey() {
    throw Error('never reissue an arrow click as a keyboard event');
  },
  trace() {},
});
const turn = (d) => nav.request(d, video);
turn('next');
wait(100);
turn('prev');
wait(100);
disabled = false;
wait(50);
assert.deepEqual(events, ['prev'], 'keep the most recent intention while disabled');
turn('next');
wait(180);
assert.equal(events.length, 1);
video.currentSrc = 'b';
wait(60);
assert.deepEqual(events, ['prev', 'next'], 'flush as soon as a reused video changes source');
wait(1200);
assert.equal(events.length, 2, 'no timed retry');
disabled = true;
turn('next');
wait(900);
disabled = false;
wait(200);
assert.equal(timers.size, 0, 'never navigate after a long block');
for (const cancel of [
  () => nav.cancel(),
  () => {
    enabled = false;
  },
]) {
  disabled = true;
  turn('next');
  wait(90);
  cancel();
  disabled = false;
  wait(300);
  enabled = true;
  assert.equal(timers.size, 0);
}
assert.equal(events.length, 2, 'discard deferred actions after cancellation');
turn('next');
assert.deepEqual(events, ['prev', 'next', 'next']);
console.log('PASS active arrow, pending reversal, bounded waits, cancellation and no retries');

nav.cancel();
disabled = true;
turn('next');
wait(150);
video.currentSrc = 'native-change';
disabled = false;
wait(850);
assert.equal(events.length, 3, 'page advanced during the stall, do not send the queued click');
turn('next');
assert.equal(events.length, 4, 'the next real swipe is still available');
disabled = true;
turn('next');
wait(100);
video.currentSrc = 'first-command-completed';
wait(55);
disabled = false;
wait(70);
assert.equal(events.length, 5, 'a previous command completing does not cancel a separate swipe');
console.log('PASS page turn while blocked and distinct input during a previous transition');

for (const dir of ['next', 'prev']) {
  for (const pause of [650, 900, 1200]) {
    nav.cancel();
    const before = events.length;
    turn(dir);
    wait(pause);
    turn(dir);
    wait(130);
    assert.equal(events.length, before + 1, 'same card still waiting on the first swipe');
    video.currentSrc += '-late';
    wait(450);
    assert.equal(events.length, before + 1, 'late change satisfies a retry');
    turn(dir);
    assert.equal(events.length, before + 2, 'new card accepts a fresh swipe immediately');
  }
}
nav.cancel();
const startCount = events.length;
turn('next');
wait(850);
turn('next');
wait(320);
assert.equal(events.length, startCount + 2, 'allow retry when the page really ignored the first');
wait(1800);
assert.equal(events.length, startCount + 2, 'no automatic fallback click');
console.log('PASS stalled media, retry on a late change, and a genuine missed click');
