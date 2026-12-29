// Bundle the same gesture engine without the extension update worker.
const fs = require('node:fs');
const path = require('node:path');
const dir = path.resolve(__dirname, '../extension');
const read = (name) => fs.readFileSync(path.join(dir, name), 'utf8');
const { version, content_scripts } = JSON.parse(read('manifest.json'));
const site = 'https://percyhu1997.github.io/douslide/';
function bundle() {
  const files = content_scripts.flatMap((g) => g.js);
  const core = files
    .filter((f) => !['compat.js', 'touch.js', 'update-menu.js'].includes(f))
    .map(read)
    .join('\n');
  const ui = read('touch.js')
    .replace(/<a hidden id="getUpdate".*?<\/a>/, '')
    .replace(/<button id="checkVersion".*?<\/p>/, '<button id="resetScript">清除脚本设置</button>')
    .replace(
      'installUpdateMenu(ui, wake);',
      `$('#resetScript').onclick = () => {
      if (!confirm('清除抖滑脚本设置并刷新？')) return;
      GM_deleteValue('settings');
      location.reload();
    };`,
    )
    .replaceAll("douCall(chrome.storage.local, 'get', ", 'loadOptions(')
    .replaceAll("if (chrome.runtime?.id) douCall(chrome.storage.local, 'set', ", 'saveOptions(');
  if (/chrome\.|douCall\(|installUpdateMenu\(/.test(ui)) throw Error('Unadapted extension API');
  return `// ==UserScript==
// @name         抖滑 - 抖音网页版触屏手势增强
// @namespace    ${site}
// @version      ${version}
// @description  触屏电脑上下滑动切换抖音视频，长按两倍速并下滑锁定，分区拖动进度，左滑看作品，双指清屏缩放。
// @author       percyHu1997
// @homepageURL  ${site}
// @supportURL   https://github.com/percyHu1997/douslide/issues
// @match        https://www.douyin.com/*
// @match        https://douyin.com/*
// @noframes
// @run-at       document-start
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_addStyle
// ==/UserScript==
(() => {
  'use strict';
  const loadOptions = async defaults => {
    const settings = GM_getValue('settings', {});
    return Object.fromEntries(Object.entries(defaults).map(([key,value]) =>
      [key, settings[key] ?? value]));
  };
  const saveOptions = patch => GM_setValue('settings', {...GM_getValue('settings', {}), ...patch});
${core}
  function mount() {
    const root = document.documentElement;
    if (root.hasAttribute('data-douslide-script') || root.classList.contains('dt-on')) return;
    root.setAttribute('data-douslide-script', '${version}');
    GM_addStyle(${JSON.stringify(read('touch.css'))});
${ui}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, {once:true});
  else mount();
})();
`;
}
module.exports = bundle;
if (require.main === module) fs.writeFileSync(path.join(dir, '../docs/douslide.user.js'), bundle());
