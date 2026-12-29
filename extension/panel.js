const defaultOptions = Object.freeze({
  hide: true,
  autoWebFull: false,
  on: true,
  speed: true,
  rate: 2,
  scrub: true,
  dist: 52,
});
function normalizeOptions(stored) {
  const options = { ...defaultOptions };
  for (const key of ['hide', 'on', 'speed', 'scrub', 'autoWebFull']) {
    if (typeof stored?.[key] === 'boolean') options[key] = stored[key];
  }
  if ([1.5, 1.75, 2].includes(stored?.rate)) options.rate = stored.rate;
  if ([36, 52, 80].includes(stored?.dist)) options.dist = stored.dist;
  return options;
}

function mountPanel(root) {
  const host = document.createElement('div'),
    ui = host.attachShadow({ mode: 'open' });
  host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none';
  root.append(host);
  ui.innerHTML = `<style>
:host([hidden]),:host([data-live]){display:none!important}*{box-sizing:border-box}button,aside,output{font:500 15px/1.4 system-ui;color:white;pointer-events:auto}
button,aside,output{border:1px solid #ffffff26;background:#191b23ed;box-shadow:0 5px 22px #0002;backdrop-filter:blur(18px)}
button{min-height:44px;border-radius:22px;padding:0 15px;cursor:pointer;touch-action:manipulation}
button:hover{background:#32333d}button:active{transform:scale(.97)}
#pill,#quick,#logMark{color:rgba(255,255,255,.78);background:rgba(12,14,18,.47);border:1px solid #ffffff14;box-shadow:none;backdrop-filter:blur(10px);text-shadow:0 1px 3px #0007;transition:background .16s,color .16s,opacity .26s}
:host([data-idle]) :is(#pill,#quick){opacity:0;pointer-events:none}
:host([data-idle]) :is(#pill,#quick):focus-visible{opacity:1;pointer-events:auto}
#pill:hover,#quick:hover{background:rgba(12,14,18,.68);color:#fff}
#quick{margin-left:84px;padding:0 6px;font-variant-numeric:tabular-nums;font-weight:650;min-width:52px}#quick[aria-pressed=true]{background:rgba(21,49,46,.63);color:#c4e4da}
#quick,#pill,aside{position:absolute;left:var(--x,16px);top:var(--y,80px)}
#logMark{margin-left:145px;padding:0 11px;display:flex;align-items:center;gap:6px;font-size:13px;touch-action:manipulation}
#logMark::before{content:"";width:7px;height:7px;background:#ffae72;border-radius:50%}
#logRecord[aria-pressed=true]{color:#ffbc87}
#logStatus{margin:5px 6px 9px;font-size:12px;line-height:1.45}
#logActions{display:flex;gap:6px}
#logActions button{margin:0 0 6px;justify-content:center;font-size:13px}
#pill{display:flex;gap:8px;align-items:center;font-size:14px}
i{width:9px;height:9px;border-radius:50%;background:#94bbaeaa}i.off{background:#aaa}
aside{margin-top:50px;width:min(288px,90vw);border-radius:20px;padding:10px;max-height:min(65vh,calc(100vh - var(--y,80px) - 64px));overflow:auto;overscroll-behavior:contain}
aside button{display:flex;align-items:center;justify-content:space-between;width:100%;background:transparent;border:0;border-radius:11px;box-shadow:none;backdrop-filter:none;padding:0 11px}
aside button:hover,aside button:focus-visible{background:#ffffff0d}
aside:not([data-more]) .secondary,aside:not([data-more]) #logRecord:not([aria-pressed=true]),aside[data-more] #home{display:none}
#speed{padding:11px 8px 12px;border-block:1px solid #ffffff16;margin:6px 0}
#speed span{margin-left:3px;color:#d5d7df;font-size:14px}
#rates{display:grid;grid-template-columns:repeat(4,1fr);gap:3px;margin-top:9px;background:#0003;padding:3px;border-radius:12px}
#rates button{margin:0;justify-content:center;padding:0;font-size:14px;border-radius:9px}
#rates button[aria-pressed=true]{color:#9ff5df;background:#67e4d022;box-shadow:inset 0 0 0 1px #77e7d766}
#autoWebFull b{display:flex;align-items:center;width:38px;height:23px;border-radius:14px;background:#ffffff30;padding:3px;font-size:0}
#autoWebFull b:before{content:"";width:17px;height:17px;border-radius:50%;background:white}
#autoWebFull[aria-checked=true] b{background:#64d9c4;justify-content:flex-end}
#autoWebFull[aria-checked=true] b:before{background:#13332f}
#more b,#help b,#back b{color:#b9bfca;font:22px system-ui}
#back{justify-content:flex-start;gap:9px}
.pairs{display:grid;grid-template-columns:1fr 1fr;gap:5px;margin:5px 0}
.pairs button{background:#ffffff0b;font-size:14px;padding:0 9px}
aside details{padding:10px 11px;cursor:pointer;color:#c2c4ce;font-size:13px}
b{color:#77e7d7;font-size:14px}p{font-size:13px;color:#c2c4ce;line-height:1.7;margin:12px 4px 4px}
output{position:absolute;left:50%;top:16%;transform:translateX(-50%);padding:10px 22px;border-radius:22px;pointer-events:none}
#pill[data-update]:after{content:"";position:absolute;right:1px;top:1px;background:#5cf4cd;height:9px;width:9px;border-radius:50%}
#pill[data-update] i{background:#5cf4cd;box-shadow:0 0 0 3px #5cf4cd42}
#getUpdate{display:block;padding:10px 8px;margin:4px;background:#74f4d21a;color:#92ffe7;border-radius:10px;font-size:14px;text-decoration:none}
#updateStatus:empty{display:none}
.barTap{position:fixed;min-height:0;border:0;background:transparent!important;padding:0;box-shadow:none;backdrop-filter:none;touch-action:none;border-radius:6px;outline-offset:-2px;transform:none!important}
.barTap:focus-visible{outline:2px solid #99f2da}
#playerTools button{justify-content:center}
#touchMenu{position:fixed;z-index:2;pointer-events:auto;box-sizing:border-box;width:min(200px,94vw);padding:8px;border:1px solid #ffffff26;border-radius:18px;background:#17181df7;color:#fff;box-shadow:0 8px 30px #0005;font:500 15px/1.4 system-ui;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;user-select:none}
#touchMenu header{color:#c7c8d0;font-size:13px;padding:6px 10px 7px}
#touchMenu button{border:none;box-shadow:none;background:transparent;border-radius:11px;display:flex;align-items:center;justify-content:space-between;width:100%;min-height:46px;text-align:left;padding:6px 10px;gap:6px}
#touchMenu button[aria-pressed=true]{color:#99f2da;background:#63d4b81c}
#touchMenu button[aria-pressed=true]::after{content:"✓"}
#touchMenu button:hover,#touchMenu button:active{background-color:#ffffff1c}
#touchMenu button:disabled{opacity:.5}
#touchMenu input{width:calc(100% - 20px);margin:2px 10px;height:44px;touch-action:none;accent-color:#92e5d1}
#touchMenu input::-webkit-slider-thumb{scale:1.45}
#touchMenu[data-kind="音量"]{width:min(260px,94vw)}
:host([data-choosing]) #seek:not(.drag){opacity:0}
[hidden]{display:none!important}</style>
<section id="touchMenu" role="group" hidden></section>
<button id="barRate" class="barTap" hidden aria-label="选择播放速度" aria-controls="touchMenu"></button>
<button id="barVolume" class="barTap" hidden aria-label="调整视频音量" aria-controls="touchMenu"></button>
<button id="pill" aria-expanded="false"><i></i>抖滑</button>
<button id="quick" aria-label="切换 2 倍速" aria-pressed="false">2×</button>
<button hidden id="logMark" aria-label="标记卡顿">标记卡顿</button>
<aside hidden aria-label="抖滑设置">
<div id="home">
<button id="help">手势指南<b aria-hidden="true">›</b></button>
<button id="autoWebFull" role="switch" aria-checked="false">打开时自动网页全屏<b aria-hidden="true"></b></button>
<div id="speed" role="group" aria-labelledby="speedLabel" title="在视频两侧长按 ${holdMs / 1000} 秒"><span id="speedLabel">长按倍速</span><div id="rates"><button data-rate="1.5">1.5×</button>
<button data-rate="1.75">1.75×</button>
<button data-rate="2">2×</button>
<button data-rate="0">关</button></div></div>
<button id="more">更多设置<b aria-hidden="true">›</b></button>
</div>
<div class="secondary">
<button id="back" aria-label="返回主菜单"><b aria-hidden="true">‹</b>返回</button>
<div class="pairs">
<button id="on">滑动切换<b></b></button><button id="dist">灵敏度<b></b></button>
<button id="scrub">进度条<b></b></button><button id="hide">自动隐藏<b></b></button>
<button id="clean">清屏<b>关</b></button><button id="zoom">缩放<b>1×</b></button>
</div>
<div id="playerTools" class="pairs"><button id="openRate">播放速度</button><button id="openVolume">视频音量</button></div>
<button id="full">浏览器全屏<b>⛶</b></button>
</div>
<button id="logRecord" aria-describedby="logStatus">开始记录手势</button>
<div class="secondary">
<p id="logStatus" role="status"></p>
<div id="logActions"><button hidden id="logExport">导出上次记录</button><button hidden id="logClear">清除记录</button></div>
<details><summary>最近手势</summary><p id="lastInput">暂无记录</p></details>
${updateLink}
${updateControls}
</div></aside><output hidden></output>`;
  return { host, ui };
}
function renderPanel(ui, opts) {
  const $ = (selector) => ui.querySelector(selector);
  const quick = $('#quick');
  $('i').classList.toggle('off', !opts.on);
  $('#hide b').textContent = opts.hide ? '3 秒' : '关';
  $('#autoWebFull').setAttribute('aria-checked', String(opts.autoWebFull));
  $('#on b').textContent = opts.on ? '开' : '关';
  for (const button of ui.querySelectorAll('#rates button'))
    button.setAttribute(
      'aria-pressed',
      String(Number(button.dataset.rate) === (opts.speed ? opts.rate : 0)),
    );
  quick.textContent = opts.rate + '×';
  quick.setAttribute('aria-label', '切换 ' + opts.rate + ' 倍速');
  for (const label of ui.querySelectorAll('.speedZone span:first-of-type'))
    label.textContent = opts.speed ? opts.rate + '× 播放' : '长按已关闭';
  for (const hint of ui.querySelectorAll('.speedZone span:last-of-type'))
    hint.textContent = opts.speed ? '↓ 下滑锁定' : '可在菜单开启';
  $('#scrub b').textContent = opts.scrub ? '开' : '关';
  $('#dist b').textContent = { 36: '高', 52: '标准', 80: '低' }[opts.dist];
}
