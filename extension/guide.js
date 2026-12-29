// Build the onboarding dialog in the isolated extension world.
function buildGuide(guide, speedPercent, seekBandHeight) {
  const sideHint =
    '<div class="speedZone"><strong>按住 1.5 秒</strong><span>2× 播放</span><span>↓ 下滑锁定</span></div>';
  guide.innerHTML = `<style>
#guide{position:fixed;inset:0;margin:0;border:0;padding:0;width:100vw;height:100dvh;max-width:none;max-height:none;background:transparent;color:#fff;font:500 15px/1.5 system-ui;pointer-events:auto;touch-action:none}
#guide::backdrop{background:#080b10aa}
#map{position:absolute;display:grid;grid-template-rows:1fr ${seekBandHeight}px 44px;overflow:hidden;border-radius:18px;box-shadow:inset 0 0 0 1px #ffffff30;text-align:center;text-shadow:0 1px 5px #0009}
#mainZone{display:grid;grid-template-columns:${speedPercent}% 1fr ${speedPercent}%;align-items:center;justify-items:center;min-height:0;min-width:0;background:#10131a45;container-type:inline-size}
.speedZone{align-self:stretch;width:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;background:#355b866e;border-right:1px dashed #c2def199;color:#e4f4ff}
.speedZone:last-child{border-right:0;border-left:1px dashed #c2def199}
.speedZone strong{font-size:clamp(15px,2cqw,22px)}
.speedZone span{font-size:clamp(12px,1.6cqw,16px)}
@container(max-width:720px){#guideCard{padding:10px 5px;font-size:13px}#guideTitle{font-size:16px}#guideCard button{padding:0 12px}#guideCard small{display:none}}

#guideCard{background:#11151ddb;border:1px solid #ffffff21;border-radius:22px;padding:clamp(10px,3vh,28px) clamp(14px,4vw,44px);backdrop-filter:blur(14px);max-width:96%;max-height:100%;overflow:auto;touch-action:pan-y}
#guideTitle{font-size:21px;font-weight:650;margin:0 0 12px}
#guideCard div{margin:6px 0}
#guideCard small{display:block;color:#bfc6d0;font-size:13px}
#guideCard button{background:#d8eee9;color:#14231f;padding:0 36px;margin:16px 0 8px;font-weight:650}
#bandZone,#barZone{display:grid;place-items:center;background:#244f4bd9;border-block:1px dashed #afe5d3aa}
#barZone{background:#191c25dc;border:0;position:relative}
#barZone:before{content:'';position:absolute;inset:50% 2% auto;height:3px;background:#ffffff73}
#barZone span{background:#21242d;border-radius:18px;padding:4px 14px;z-index:1}
#map.sample{grid-template-rows:1fr 60px 44px}
@media(max-height:480px){#guideCard{font-size:13px;padding:6px 15px}#guideCard div,#guideTitle,#guideCard button{margin:2px 0}#guideCard small{display:none}}
</style><div id="map"><div id="mainZone">${sideHint}<div id="guideCard">
<h2 id="guideTitle">手势分区指南</h2>
<div>← 左滑看作者作品 · 左右滑收起</div>
<div>↕ 上下滑切换视频</div>
<div>两侧各占 ${speedPercent}% · 点 2× 恢复原速</div>
<small>双指轻点清屏 · 双指张合缩放</small>
<button id="gotIt" autofocus>知道了</button>
<small>可在「抖滑」菜单中再次查看</small>
</div>${sideHint}</div>
<div id="bandZone">↔ 从这里横拖，按当前进度快退或快进</div>
<div id="barZone"><span>点按或拖动进度条，直接定位</span></div></div>`;
}
