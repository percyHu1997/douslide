const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const script = require('../scripts/userscript.cjs')();
assert.equal(fs.readFileSync('docs/douslide.user.js', 'utf8'), script);
assert.equal(script.match(/^\/\/ @match/gm).length, 2);
assert(!/\bchrome\.|\bfetch\(|@require|@connect|@updateURL/.test(script));
let settings = {},
  mount,
  count = 0;
const test = {
  window: {
    removeEventListener() {
      count--;
    },
    addEventListener() {
      count++;
    },
  },
  document: {
    readyState: 'loading',
    addEventListener(name, cb) {
      assert.equal(name, 'DOMContentLoaded');
      mount = cb;
    },
    documentElement: { hasAttribute: () => true },
  },
  GM_setValue(k, v) {
    settings[k] = v;
  },
  GM_getValue(k, d) {
    return settings[k] ?? d;
  },
};
vm.runInNewContext(
  script.replace(
    '  function mount()',
    '  Object.assign(globalThis,{loadOptions,saveOptions}); function mount()',
  ),
  test,
);
assert(count > 5);
mount();
assert.equal(count, 0);
test.saveOptions({ on: false });
test.saveOptions({ zoneGuideSeen: true });
test.loadOptions({ on: true, dist: 52 }).then((o) => {
  assert.equal(o.on, false);
  assert.equal(o.dist, 52);
  assert.equal(settings.settings.zoneGuideSeen, true);
  assert(!('zoneGuideSeen' in o));
  console.log('PASS userscript startup, scope, storage and generated file');
});
