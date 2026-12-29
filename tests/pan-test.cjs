const vm = require('vm'),
  fs = require('fs'),
  assert = require('node:assert/strict');
const code = fs.readFileSync('extension/touch.js', 'utf8');
const gesture = fs.readFileSync('extension/gesture.js', 'utf8');
let t = 2000,
  direction,
  calls = [];
const target = {
  closest: (q) => (q === 'video' ? target : null),
  getBoundingClientRect: () => ({ width: 1200 }),
};
const context = {
  pinching: null,
  guide: { open: false },
  roll: {},
  secondary: null,
  onComment: () => false,
  multi: () => false,
  feedTurns: { cancel() {} },
  commentGesture: () => false,
  commentsBox: null,
  movePanel() {},
  clearTimeout,
  setTimeout,
  exclude: 'button',
  playerControls: 'xg-controls',
  area: 'video',
  worksPanel: null,
  dismissSwipe: () => false,
  inWorks: () => false,
  gestureRecorder: null,
  host: {},
  opts: { on: true, dist: 52 },
  performance: { now: () => t },
  trace(kind, result) {
    if (kind === '触屏' || kind === '横向滚动') direction = result;
  },
  active: 'video',
  showWorks: () => {
    calls.push(direction);
    direction = null;
  },
  g: null,
};
vm.runInNewContext(
  gesture + '\n' + code.slice(code.indexOf('const roll ='), code.indexOf('let recent =')),
  context,
);
function send(type, x, data = {}) {
  t += 40;
  const p = { clientX: x, clientY: 200, identifier: 6 };
  return context.routeGesture({ target, type, ...p, touches: [p], changedTouches: [p], ...data });
}
send('touchstart', 560);
send('touchmove', 532);
send('touchend', 465);
send('touchstart', 160);
send('touchend', 290);
send('touchstart', 160);
send('touchend', 169);
send('wheel', 140, { deltaX: 22, deltaY: 0 });
send('wheel', 140, { deltaX: 22, deltaY: 0 });
send('wheel', 140, { deltaX: 35, deltaY: 1 });
t += 400;
send('wheel', 140, { deltaX: -65, deltaY: 0 });
assert.deepEqual(calls, ['左滑', '右滑', '左滑', '右滑']);
console.log('touch and wheel left/right, tap and inertial dedup PASS');
let dismissed = 0;
context.worksPanel = {};
context.dismissSwipe = () => {
  dismissed++;
  return true;
};
context.inWorks = () => true;
t += 500;
send('touchstart', 220);
send('touchmove', 320);
send('touchend', 345);
assert.equal(dismissed, 1);
t += 500;
send('wheel', 800, { deltaX: -90, deltaY: 0 });
assert.equal(dismissed, 2);
console.log('right swipe from list via touch and wheel PASS');
t += 500;
send('touchstart', 640);
send('touchmove', 500);
send('touchend', 410);
assert.equal(dismissed, 3);
t += 500;
send('wheel', 650, { deltaX: 90, deltaY: 0 });
send('wheel', 640, { deltaX: 40, deltaY: 0 });
assert.equal(dismissed, 4);
console.log('left swipe again from list, no double action PASS');
context.worksPanel = null;
context.opts.scrub = true;
context.activeVideo = () => target;
let moves = [];
context.screenSeek = {
  anchor: (v, x, y) => (y === 200 ? {} : null),
  move: (a, x) => moves.push(x),
  end() {},
};
t += 500;
for (let i = 0; i < 10; i++) send('wheel', 210, { deltaX: 6, deltaY: 0 });
assert.equal(moves.at(-1), -60);
t += 500;
send('wheel', 210, { deltaX: 90, deltaY: 0 });
assert.equal(moves.at(-1), -90);
t += 500;
send('wheel', 210, { clientY: 100, deltaX: 90, deltaY: 0 });
assert.equal(dismissed, 5);
assert.equal(context.horizontalMode({ anchor: {} }, -60, 300), 'seek');
assert.equal(context.horizontalMode({ anchor: {} }, -60, 60), 'seek');
assert.equal(context.horizontalMode({}, -60, 300), 'swipe');
console.log('PASS position-based routing for slow and fast wheel and pointer');

assert(!code.includes('#works'));
let open = false;
const drawer = {
  performance: { now: () => t },
  active: 'video',
  feedTurns: { cancel() {} },
  commentGesture: () => false,
  inWorks: () => false,
  dismissSwipe: () => {
    if (!open) return false;
    open = false;
    return true;
  },
  showWorks: () => {
    open = true;
  },
};
vm.runInNewContext(
  gesture + '\n' + code.slice(code.indexOf('function turn('), code.indexOf('let recent =')),
  drawer,
);
for (const dir of ['left', 'right']) {
  t += 500;
  drawer.turn(dir, { closest: () => null });
  assert.equal(open, true);
  t += 500;
  drawer.turn(dir, { closest: () => null });
  assert.equal(open, false);
}
console.log('PASS no works button, both swipe directions open and dismiss');
