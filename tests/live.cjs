const assert = require('node:assert/strict'),
  vm = require('node:vm'),
  fs = require('node:fs');
const code = fs.readFileSync('extension/touch.js', 'utf8');
let live = false,
  exit = false,
  frames = [],
  closed = 0;
const ctx = {
  gestureRecorder: null,
  location: { pathname: '/live/123' },
  find: () => exit,
  visible: () => true,
  document: { querySelectorAll: () => frames },
  innerWidth: 1200,
  innerHeight: 800,
  host: { hasAttribute: () => live, toggleAttribute: (_, v) => (live = v) },
  root: { classList: { toggle() {} } },
  opts: { on: true },
  g: null,
  guide: { open: false },
  cleanBox: null,
  menu() {
    closed++;
  },
  unlock() {},
  resetZoom() {},
  cancelInput() {},
  tip: {},
};
vm.runInNewContext(
  code.slice(code.indexOf('function toolbarTop'), code.indexOf('function layout()')),
  ctx,
);
assert.equal(ctx.checkRoom(), true);
assert.equal(ctx.host.hidden, true);
assert.equal(closed, 1);
ctx.location.pathname = '/';
assert.equal(ctx.checkRoom(), false);
assert.equal(live, false);
exit = true;
assert.equal(ctx.checkRoom(), true);
exit = false;
frames = [{ getBoundingClientRect: () => ({ width: 1000, height: 700 }) }];
assert.equal(ctx.checkRoom(), true);
frames = [{ getBoundingClientRect: () => ({ width: 200, height: 180 }) }];
assert.equal(ctx.checkRoom(), false);
for (const top of [0, 64, 110]) assert(ctx.toolbarTop(top, 800) >= top + 80);
console.log('PASS live route, native exit, embedded room, preview, toolbar clearance');
