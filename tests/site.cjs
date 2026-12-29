const fs = require('node:fs'),
  assert = require('node:assert/strict'),
  vm = require('node:vm');
const read = (f) => fs.readFileSync('docs/' + f, 'utf8');
const site = 'https://percyhu1997.github.io/douslide/';
const sitemap = read('sitemap.xml');
for (const name of ['index.html', 'speed.html', 'touch.html', 'seek.html', 'fullscreen.html']) {
  const html = read(name),
    url = site + (name === 'index.html' ? '' : name);
  assert(sitemap.includes('<loc>' + url + '</loc>'));
  assert(html.includes('rel="canonical" href="' + url + '"'));
  assert.equal(JSON.parse(html.match(/application\/ld\+json">([\s\S]*?)<\/script>/)[1]).url, url);
  for (const [, file] of html.matchAll(/(?:src|href|poster)="([^"]+)"/g)) {
    if (file.startsWith('https:')) continue;
    const target = new URL(file, url);
    const local = target.pathname.slice('/douslide/'.length) || 'index.html';
    assert(fs.existsSync('docs/' + local), file);
    if (target.hash) assert(read(local).includes('id="' + target.hash.slice(1) + '"'), file);
  }
}
const script = read('site.js');
const hint = vm.runInNewContext(
  script.slice(script.indexOf('function recommendation'), script.indexOf('const [hint,')) +
    ';recommendation',
);
assert.equal(hint('Chrome/100 Edg/100')[1], 'edge://extensions/');
assert.equal(hint('Chrome/102')[1], 'chrome://extensions/');
assert.match(hint('Chrome/102 Quark/2')[0], /夸克/);
assert.match(hint('Android Chrome/102')[0], /手机/);
console.log('PASS sitemap, structured data, local links and browser hints');

const html = read('index.html');
const prompt = html.match(/id="ai-prompt">([^<]+)</)[1].trim();
assert(fs.readFileSync('README.md', 'utf8').includes('> ' + prompt));
assert(prompt.includes(site + 'INSTALL.md'));
for (const file of ['INSTALL.md', 'downloads.json', 'douslide.zip', 'douslide.user.js']) {
  assert(read('llms.txt').includes(site + file));
  assert(fs.existsSync('docs/' + file));
}
const button = { hidden: true };
let copied;
vm.runInNewContext(script.slice(script.indexOf('const aiCopy =')), {
  document: { querySelector: (s) => (s === '#ai-copy' ? button : { textContent: prompt }) },
  navigator: { clipboard: { writeText: (text) => (copied = text) } },
  setTimeout() {},
});
assert.equal(button.hidden, false);
button.onclick().then(() => {
  assert.equal(copied, prompt);
  console.log('PASS matching README and website AI prompt, copy button and install links');
});

const { version } = require('../extension/manifest.json');
assert(
  html.includes('class="version">v' + version + '<'),
  'fallback download label differs from manifest',
);
assert(fs.readFileSync('PRIVACY.md', 'utf8').includes('适用于 ' + version + ' '));
console.log('PASS website and privacy versions match manifest');

const { createHash } = require('node:crypto');
const metadata = JSON.parse(read('downloads.json'));
assert.equal(metadata.version, version);
for (const name of ['douslide.zip', 'douslide.user.js']) {
  const digest = createHash('sha256')
    .update(fs.readFileSync('docs/' + name))
    .digest('hex');
  assert.equal(digest, metadata.sha256[name], name);
}
assert.equal(
  JSON.parse(html.match(/application\/ld\+json">([\s\S]*?)<\/script>/)[1]).mainEntity
    .softwareVersion,
  version,
);
for (const file of ['README.md', 'docs/INSTALL.md', 'docs/llms.txt']) {
  assert(fs.readFileSync(file, 'utf8').includes(version), file);
}
assert(read('player.svg').includes('0.8 秒'));
assert(html.includes('打开时自动网页全屏'));
assert(read('fullscreen.html').includes('打开时自动网页全屏'));
for (const [, label] of html.matchAll(/class="version">([^<]*)</g))
  assert.equal(label, 'v' + version);

function release(v, extra = {}) {
  return {
    tag_name: 'v' + v,
    assets: [{ name: 'douslide-' + v + '.zip', state: 'uploaded' }],
    ...extra,
  };
}
async function checkDownloads(data, expected) {
  const link = { href: 'douslide.zip' },
    label = { textContent: 'v1.10.13' };
  const task = vm.runInNewContext(
    script.slice(script.indexOf('function compareTags'), script.indexOf('const aiCopy =')),
    {
      base: 'https://github.com/percyHu1997/douslide/releases',
      document: {
        querySelector: (s) => (s === '.version' ? label : {}),
        querySelectorAll: (s) => (s === '.version' ? [label] : [link]),
      },
      fetch: async () => {
        if (!data) throw Error('offline');
        return { json: () => data };
      },
    },
  );
  await task;
  assert.equal(label.textContent, 'v' + (expected || '1.10.13'));
  assert.equal(
    link.href,
    expected
      ? 'https://github.com/percyHu1997/douslide/releases/download/v' +
          expected +
          '/douslide-' +
          expected +
          '.zip'
      : 'douslide.zip',
  );
}
Promise.all([
  checkDownloads(null),
  checkDownloads([]),
  checkDownloads([
    release('1.9.1'),
    release('2.0.0', { draft: true }),
    release('1.11.0', { prerelease: true }),
    release('1.12.0', { assets: [] }),
  ]),
  checkDownloads([release('1.10.13')], '1.10.13'),
  checkDownloads([release('1.9.9'), release('1.11.0'), release('1.10.14')], '1.11.0'),
])
  .then(() => console.log('PASS download hashes, release priority and offline fallback'))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
