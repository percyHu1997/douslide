const fs = require('node:fs'),
  assert = require('node:assert/strict'),
  vm = require('node:vm');
const read = (f) => fs.readFileSync('docs/' + f, 'utf8');
const site = 'https://percyhu1997.github.io/douslide/';
const sitemap = read('sitemap.xml');
for (const name of ['index.html', 'speed.html', 'touch.html', 'seek.html']) {
  const html = read(name),
    url = site + (name === 'index.html' ? '' : name);
  assert(sitemap.includes('<loc>' + url + '</loc>'));
  assert(html.includes('rel="canonical" href="' + url + '"'));
  assert.equal(JSON.parse(html.match(/application\/ld\+json">([\s\S]*?)<\/script>/)[1]).url, url);
  for (const [, file] of html.matchAll(/(?:src|href|poster)="([^"]+)"/g)) {
    if (!/^(https:|#|\.\/)/.test(file)) assert(fs.existsSync('docs/' + file), file);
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
