const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const listeners = {};
const scope = {
  window: {
    addEventListener(name, fn, options) {
      assert.equal(options.capture, true);
      (listeners[name] ??= []).push(fn);
    },
  },
};
vm.runInNewContext(fs.readFileSync('extension/early.js', 'utf8'), scope);
const seen = [];
scope.record = (e) => seen.push(e.type);
function dispatch(type, button = 0) {
  let stopped = false;
  for (const handle of listeners[type]) {
    handle({
      type,
      button,
      stopImmediatePropagation() {
        stopped = true;
      },
    });
    if (stopped) break;
  }
}
dispatch('pointerdown');
vm.runInNewContext(
  `
for (const name of ['pointerdown','pointermove','pointerup','touchstart','touchend'])
  pressHandlers[name]=record;
guardHoldMenu=()=>true;
trackSeek=e=>e.type==='pointermove';
routeGesture=e=>e.type==='touchstart';
`,
  scope,
);
listeners.pointerdown.push((e) => e.stopImmediatePropagation());
dispatch('pointerdown');
dispatch('pointerdown', 2);
dispatch('touchstart');
dispatch('pointermove');
dispatch('pointerup');
dispatch('touchend');
assert.deepEqual(seen, ['pointerdown', 'pointerup', 'touchend']);
console.log('PASS early press dispatch, secondary, seek and multitouch priority');
