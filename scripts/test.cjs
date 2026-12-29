const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
process.chdir(path.resolve(__dirname, '..'));
const manifest = require('../extension/manifest.json');
assert.deepEqual(manifest.permissions, ['storage']);
execFileSync(process.execPath, ['--check', 'extension/' + manifest.background.service_worker]);
for (const script of manifest.content_scripts) {
  assert.deepEqual(script.matches, ['https://www.douyin.com/*', 'https://douyin.com/*']);
  for (const name of script.js) execFileSync(process.execPath, ['--check', 'extension/' + name]);
  for (const name of script.css || []) assert.ok(fs.existsSync('extension/' + name));
}
for (const [size, file] of Object.entries(manifest.icons)) {
  const data = fs.readFileSync('extension/' + file);
  assert.equal(data.readUInt32BE(16), Number(size));
  assert.equal(data.readUInt32BE(20), Number(size));
}
for (const file of fs.readdirSync('tests').filter((f) => f.endsWith('.cjs'))) {
  execFileSync(process.execPath, ['tests/' + file], { stdio: 'inherit' });
}
// The default suite stays offline and requires only Node. The extended suite
// also runs both builds with trusted touch input in disposable profiles.
if (process.argv.includes('--touch')) {
  for (const extra of [[], ['--userscript']])
    execFileSync(process.execPath, ['scripts/touch-test.cjs', ...extra], { stdio: 'inherit' });
}
