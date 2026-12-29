const assert = require('node:assert/strict'),
  vm = require('node:vm'),
  fs = require('node:fs');
let request,
  count = 0,
  cache = {},
  failed = false;
const release = {
  tag_name: 'v1.10.0',
  assets: [{ name: 'douslide-1.10.0.zip', state: 'uploaded' }],
};
const chrome = {
  runtime: {
    id: 'test',
    getManifest: () => ({ version: '1.9.0' }),
    onMessage: {
      addListener(fn) {
        request = fn;
      },
    },
  },
  storage: {
    local: {
      get: (defaults, cb) => cb({ ...defaults, ...cache }),
      set: (value, cb) => {
        Object.assign(cache, value);
        cb();
      },
    },
  },
};
const fetch = async (url, opts) => {
  count++;
  assert.equal(url, 'https://api.github.com/repos/percyHu1997/douslide/releases/latest');
  assert.equal(opts.credentials, 'omit');
  assert.equal(opts.referrerPolicy, 'no-referrer');
  return { ok: !failed, json: async () => release };
};
const { stableRelease, newer } = vm.runInNewContext(
  fs.readFileSync('extension/compat.js', 'utf8') +
    '\n' +
    fs.readFileSync('extension/updates.js', 'utf8') +
    ';({stableRelease,newer})',
  { chrome, fetch, AbortController, setTimeout, clearTimeout, importScripts() {} },
);
assert(!newer('1.8.0', '1.9.0'));
assert(!newer('1.9.0', '1.9.0'));
assert(newer('1.10.0', '1.9.9'));
for (const bad of [
  { prerelease: true },
  { draft: true },
  { assets: [] },
  { tag_name: 'v2.0.0-rc.1' },
])
  assert.throws(() => stableRelease({ ...release, ...bad }));
function check(manual = false) {
  return new Promise((resolve) =>
    request({ type: 'douslide-check', manual }, { id: 'test' }, resolve),
  );
}
(async () => {
  const results = await Promise.all([check(), check()]);
  assert(results.every((r) => r.available));
  assert.equal(count, 1);
  await check();
  assert.equal(count, 1);
  cache.releaseCache.time -= 86400001;
  await check();
  assert.equal(count, 2);
  cache.autoUpdateCheck = false;
  assert((await check()).disabled);
  assert.equal(count, 2);
  failed = true;
  assert((await check(true)).failed);
  assert.equal(count, 3);
  failed = false;
  assert((await check(true)).available);
  assert.equal(count, 4);
  cache.autoUpdateCheck = true;
  for (const invalid of [
    null,
    { time: Date.now(), version: 3 },
    { time: Date.now(), version: '3.0.0-beta' },
  ]) {
    cache.releaseCache = invalid;
    const repaired = await check();
    assert(repaired.available);
    assert.equal(repaired.version, '1.10.0');
  }
  assert.equal(count, 7);
  cache.releaseCache = { time: Date.now(), failed: true };
  assert((await check()).failed);
  assert.equal(count, 7, 'a valid cached failure should not cause a request loop');
  console.log(
    'PASS stable releases, concurrent checks, 24-hour cache, offline recovery and opt-out',
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
