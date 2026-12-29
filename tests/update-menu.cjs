const assert = require('node:assert/strict'),
  vm = require('node:vm'),
  fs = require('node:fs');
const el = () => ({
  hidden: true,
  attrs: {},
  setAttribute(k, v) {
    this.attrs[k] = v;
  },
  getAttribute(k) {
    return this.attrs[k];
  },
  toggleAttribute(k, v) {
    this.attrs[k] = v;
  },
  removeAttribute(k) {
    delete this.attrs[k];
  },
  querySelector() {
    return this;
  },
});
const els = {},
  get = (s) => (els[s] ??= el());
let result = { available: true, version: '2.0.0' },
  setting = true;
const chrome = {
  runtime: {
    id: 'test',
    getManifest: () => ({ version: '1.9.0' }),
    sendMessage: (msg, cb) => cb(result),
  },
  storage: {
    local: {
      get: (defaults, cb) => cb({ autoUpdateCheck: setting }),
      set: (o, cb) => {
        setting = o.autoUpdateCheck;
        cb();
      },
    },
  },
};
const install = vm.runInNewContext(
  fs.readFileSync('extension/compat.js', 'utf8') +
    '\n' +
    fs.readFileSync('extension/update-menu.js', 'utf8') +
    ';installUpdateMenu',
  { chrome },
);
(async () => {
  install({ querySelector: get }, () => {});
  await new Promise((r) => setImmediate(r));
  assert(!get('#getUpdate').hidden);
  assert.match(get('#getUpdate').textContent, /2\.0\.0/);
  await get('#autoCheck').onclick();
  assert(!setting && get('#getUpdate').hidden);
  result = { failed: true };
  await get('#checkVersion').onclick();
  assert.match(get('#updateStatus').textContent, /失败/);
  result = { available: false };
  await get('#checkVersion').onclick();
  assert.match(get('#updateStatus').textContent, /最新/);
  assert(!get('#checkVersion').disabled);
  console.log('PASS update notice, preference, offline and current version UI');
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
