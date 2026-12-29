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
  chrome.storage.local.set = (_, cb) => {
    chrome.runtime.lastError = { message: 'storage unavailable' };
    cb();
    delete chrome.runtime.lastError;
  };
  await get('#autoCheck').onclick();
  assert.equal(get('#autoCheck').getAttribute('aria-pressed'), 'false');
  assert.equal(get('#autoCheck').disabled, false);
  assert.match(get('#updateStatus').textContent, /未能保存/);
  let loaded, done;
  const requests = [];
  chrome.storage.local.get = (_, cb) => {
    loaded = cb;
  };
  chrome.runtime.sendMessage = (msg, cb) => {
    requests.push(msg.manual);
    done = cb;
  };
  install({ querySelector: get }, () => {});
  const manual = get('#checkVersion').onclick();
  loaded({ autoUpdateCheck: true });
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(requests, [true], 'slow settings read must not supersede manual check');
  done({ available: false });
  await manual;
  assert.match(get('#updateStatus').textContent, /最新/);
  console.log('PASS update notice, preference, offline and current version UI');
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
