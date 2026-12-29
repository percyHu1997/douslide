const seekBandHeight = 60;
const nativeTimeline =
  'xg-progress,.xgplayer-progress,.xgplayer-progress-outer,dy-progress,.douyin-player-progress';
const tapMenus = {
  倍速: '.xgplayer-playback-setting,.douyin-player-playback-setting,.xgplayer-playbackrate',
  画质: '.xgplayer-playclarity-setting,.douyin-player-playclarity-setting,.xgplayer-definition,[data-e2e="quality-selector"]',
  音量: '.xgplayer-volume,.douyin-player-volume,xg-volume',
  弹幕设置: '[data-e2e="danmaku-setting-icon"]',
};
const tapTriggers = Object.values(tapMenus).join(',');
const playerPopups =
  'xg-panel,.xgplayer-panel,.xgplayer-menu,[role=menu],[role=menuitem],[role=listbox],[role=option],[role=tooltip]';
const playerControls =
  'xg-controls,.xgplayer-controls,xg-icon,dy-controls,.douyin-player-controls,dy-icon,' +
  tapTriggers +
  ',' +
  playerPopups;

function withinSeekBand(rect, x, y) {
  return x >= rect.left && x <= rect.right && y >= rect.top - seekBandHeight && y < rect.top;
}
function seekFraction(x, rect) {
  return Math.max(0, Math.min(1, (x - rect.left) / rect.width));
}
function moveSeek(s, x, y) {
  const precision = y < s.y - (s.fine ? 42 : 68);
  const dx = (x - s.x) / s.rect.width;
  s.pos = Math.max(0, Math.min(1, s.pos + dx * (precision ? 0.2 : 1)));
  if (!precision && !s.fine && !s.adjusted) s.pos = seekFraction(x, s.rect);
  if (precision) s.adjusted = true;
  s.x = x;
  s.fine = precision;
}
function clockLabel(seconds) {
  const n = Math.max(0, Math.floor(seconds)),
    h = Math.floor(n / 3600);
  const pad = (v) => String(v).padStart(2, '0');
  return (h ? h + ':' : '') + pad(Math.floor(n / 60) % 60) + ':' + pad(n % 60);
}
function installSeek(ui, source, enabled, begin, trace, startedOutside = () => false) {
  const wrap = document.createElement('div');
  wrap.innerHTML = `<style>
 #seek{position:fixed;height:44px;pointer-events:none;touch-action:none;user-select:none;-webkit-touch-callout:none;outline-offset:-4px}
 #line{position:absolute;left:0;right:0;top:50%;height:3px;transform:translateY(-50%);background:#77798058;border-radius:8px;box-shadow:0 0 2px #1118}
 #line:before{content:"";display:block;width:var(--at);height:100%;background:#eceef1a8;border-radius:inherit}
 #line:after{content:"";position:absolute;left:clamp(7px,var(--at),100% - 7px);top:50%;transform:translate(-50%,-50%);background:#f4f5f6bc;width:10px;height:10px;border-radius:50%;box-shadow:0 1px 5px #0009}
 #seek.native:not(.drag):not(:focus-visible){opacity:0}
 #seek.drag #line{height:7px}
 #seek.drag #line:before{background:#edf0f3db}
 #seek.drag #line:after{background:#fff;width:22px;height:22px;left:clamp(12px,var(--at),100% - 12px)}
 #stamp{position:absolute;bottom:70px;left:50%;transform:translateX(-50%);font:600 18px/1.5 system-ui;font-variant-numeric:tabular-nums;white-space:nowrap;background:#11131bf0;padding:10px 20px;border-radius:16px;text-align:center;color:#fff;pointer-events:none}
 #stamp small{display:block;font-size:12px;color:#d1d6db}
 #seek:not(.drag) #stamp{display:none}
 </style><div id="seek" hidden tabindex="0" role="slider" aria-label="触控进度" aria-valuemin="0"><div id="line"></div><div id="stamp"><span></span><small></small></div></div>`;
  ui.append(wrap);
  const bar = wrap.querySelector('#seek'),
    time = bar.querySelector('span'),
    help = bar.querySelector('small');
  let player = null,
    current = null,
    s = null;
  function seekable(v) {
    return (
      v?.isConnected &&
      Number.isFinite(v.duration) &&
      v.duration >= 1 &&
      Number.isFinite(v.currentTime)
    );
  }
  function validDrag(a) {
    return enabled() && seekable(a.v) && a.v.currentSrc === a.src;
  }
  // A neighbouring video can stay connected. Check the active player at
  // each media write, without rescanning the page for every move sample.
  function writePosition(a) {
    if (!validDrag(a) || source() !== a.v) return false;
    a.v.currentTime = Math.min(a.v.duration - 0.05, a.pos * a.v.duration);
    return true;
  }
  function previewPosition() {
    const now = performance.now();
    if (now - s.previewAt < 105) return;
    s.previewAt = now;
    if (!writePosition(s)) finish(false);
  }
  let fraction, duration, seconds, label;
  function draw(v, pos) {
    const sec = Math.floor(pos * v.duration);
    if (fraction !== pos) {
      fraction = pos;
      bar.style.setProperty('--at', pos * 100 + '%');
    }
    if (duration !== v.duration || seconds !== sec) {
      if (duration !== v.duration) bar.setAttribute('aria-valuemax', Math.ceil(v.duration));
      if (seconds !== sec) bar.setAttribute('aria-valuenow', sec);
      seconds = sec;
      duration = v.duration;
      label = clockLabel(sec) + ' / ' + clockLabel(v.duration);
      bar.setAttribute('aria-valuetext', label);
    }
    if (s) {
      time.textContent = label;
      help.textContent = s.relative
        ? '从 ' + clockLabel(s.base) + ' 调节进度'
        : s.fine
          ? '精细调节 · 1/5 速度'
          : '向上移再横拖，可精细调节';
    }
  }
  function sync() {
    if (document.hidden) return;
    if (s) {
      if (!validDrag(s) || source() !== s.v) finish(false);
      return;
    }
    const v = enabled() && source();
    if (
      !seekable(v) ||
      v
        .closest('[data-e2e="feed-item"]')
        ?.querySelector('img[src*="aweme-images"],img[src*="aweme_images"]')
    ) {
      if (!bar.hidden) bar.hidden = true;
      current = null;
      return;
    }
    player = v.closest('.xgplayer,.douyin-player') || v.parentElement || v;
    const p = player.getBoundingClientRect();
    let track;
    for (const candidate of player.querySelectorAll(nativeTimeline)) {
      const b = candidate.getBoundingClientRect();
      if (
        b.width > p.width * 0.55 &&
        b.height > 0 &&
        b.height < 62 &&
        Math.abs(p.bottom - b.bottom) < 98
      ) {
        track = b;
        break;
      }
    }
    const r = track || p;
    const mid = track ? r.top + r.height / 2 : p.bottom - 46;
    if (
      p.height < 210 ||
      r.width < 240 ||
      mid > innerHeight + 1 ||
      mid < 100 ||
      p.top > innerHeight * 0.48 ||
      p.bottom < innerHeight * 0.55
    ) {
      if (!bar.hidden) bar.hidden = true;
      current = null;
      return;
    }
    current = v;
    const top = Math.min(innerHeight - 44, mid - 22);
    if (bar.style.left !== r.left + 'px') bar.style.left = r.left + 'px';
    if (bar.style.width !== r.width + 'px') bar.style.width = r.width + 'px';
    if (bar.style.top !== top + 'px') bar.style.top = top + 'px';
    if (bar.hidden) bar.hidden = false;
    draw(v, Math.min(1, v.currentTime / v.duration));
  }
  function finish(commit) {
    if (!s) return;
    clearTimeout(settle);
    const a = s;
    s = null;
    if (commit) commit = writePosition(a);
    trace(
      a.kind,
      !commit
        ? '取消调节'
        : a.relative
          ? '画面调节进度'
          : Math.abs(a.x - a.startX) > 3
            ? '拖动进度'
            : '点击进度',
    );
    bar.classList.remove('drag');
    try {
      if (bar.hasPointerCapture(a.id)) bar.releasePointerCapture(a.id);
    } catch {}
    if (commit && a.target) released = { target: a.target, until: performance.now() + 400 };
    sync();
  }
  let settle = 0;
  function start(x, y, id, kind, target) {
    if (s) finish(true);
    sync();
    if (!current || bar.hidden || !player.contains(target)) return false;
    begin();
    const rect = bar.getBoundingClientRect();
    s = {
      id,
      kind,
      v: current,
      src: current.currentSrc,
      rect,
      x,
      y,
      pos: seekFraction(x, rect),
      fine: false,
      startX: x,
      previewAt: -Infinity,
    };
    bar.classList.add('drag');
    draw(s.v, s.pos);
    return true;
  }
  function update(x, y) {
    if (!s || !Number.isFinite(x)) return;
    clearTimeout(settle);
    moveSeek(s, x, y);
    draw(s.v, s.pos);
    if (Math.abs(x - s.startX) > 3) previewPosition();
  }
  function commitLater(delay) {
    if (!s) return;
    clearTimeout(settle);
    settle = setTimeout(() => finish(true), delay);
  }
  // Paint the timeline without creating a second hover surface above the
  // site's buttons. Only take ownership when a drag starts on the track.
  function over(e) {
    if (!current || bar.hidden || !enabled()) return false;
    const point = e.touches?.[0] || e;
    const b = bar.getBoundingClientRect();
    const mid = b.top + b.height / 2;
    if (
      !(
        point.clientX >= b.left &&
        point.clientX <= b.right &&
        point.clientY >= b.top &&
        point.clientY <= mid + 4
      )
    )
      return false;
    const t = e.target;
    if (!t?.closest || !player.contains(t) || t.closest(playerPopups)) return false;
    if (t.closest(nativeTimeline)) return true;
    return !t.closest(
      playerControls +
        ',button,a,input,textarea,select,[role=button],[role=slider],[contenteditable=true]',
    );
  }
  function nativeHover(e) {
    if (!current || bar.hidden || s) return;
    const t = e.type === 'pointerout' || e.type === 'focusout' ? e.relatedTarget : e.target;
    const native = t?.closest?.(playerControls) && !t.closest(nativeTimeline);
    bar.classList.toggle('native', !!native);
  }
  for (const name of ['pointerover', 'pointerout', 'focusin', 'focusout'])
    window.addEventListener(name, nativeHover, true);
  window.addEventListener('blur', () => bar.classList.remove('native'));
  let released = null;
  trackSeek = (e) => {
    if (s && !validDrag(s)) {
      finish(false);
      return false;
    }
    if (e.type === 'click') {
      // Some mouse drivers deliver the click to the initial target even
      // after pointer capture. Never consume a later menu or keyboard click.
      const end = released;
      released = null;
      return !!end && e.detail > 0 && performance.now() < end.until && e.target === end.target;
    }
    if (e.type === 'pointerdown') {
      released = null;
      if (e.button !== 0 || e.ctrlKey || !e.isPrimary || ui.querySelector('#guide[open]')?.open)
        return false;
      // A new primary contact cannot be a continuation of an abandoned drag.
      // Commit a completed wheel burst, but discard an interrupted pointer.
      if (s && !s.relative) finish(!!s.wheel);
      if (!over(e)) return false;
      if (
        !start(
          e.clientX,
          e.clientY,
          e.pointerId,
          e.pointerType === 'touch' ? '触屏' : '指针',
          e.target,
        )
      )
        return false;
      s.target = e.target;
      try {
        bar.setPointerCapture(e.pointerId);
      } catch {}
      return true;
    }
    if (s?.relative || (!s && e.type !== 'wheel' && e.type !== 'touchstart')) return false;
    if (ui.querySelector('#guide[open]')?.open) return false;
    if (s?.wheel && e.type === 'touchstart') finish(true);
    if (e.type === 'wheel') {
      if (e.ctrlKey || (!s && startedOutside())) return false;
      if (s?.wheel && e.target?.closest?.(playerControls) && !e.target.closest(nativeTimeline)) {
        finish(true);
        return false;
      }
      if (!s && (!over(e) || Math.abs(e.deltaX) < Math.abs(e.deltaY) * 0.85 || !e.deltaX))
        return false;
      if (!s && !start(e.clientX, e.clientY, -1, '横向滚动', e.target)) return false;
      if (!s.wheel) {
        s.wheel = true;
        s.origin = s.x;
        s.total = 0;
      }
      s.kind = '横向滚动';
      s.total -= e.deltaX * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 300 : 1);
      const x = Math.abs(e.clientX - s.origin) > 4 ? e.clientX : s.origin + s.total;
      update(x, e.clientY);
      commitLater(180);
      return true;
    }
    if (e.type === 'touchstart') {
      if (e.touches.length !== 1) {
        if (s) finish(false);
        return false;
      }
      // The first touchstart may accompany pointerdown. A second single
      // touchstart means the previous finger left without a touchend.
      if (s?.finger !== undefined) finish(false);
      if (!s && !over(e)) return false;
      const p = e.touches[0];
      if (!s && !start(p.clientX, p.clientY, -1, '触屏', e.target)) return false;
      s.finger = p.identifier;
      s.kind = '触屏';
      return true;
    }
    if (e.type.startsWith('touch')) {
      const pt = [...e.changedTouches].find((t) => t.identifier === s.finger);
      if (!pt) return false;
      if (e.type !== 'touchcancel') update(pt.clientX, pt.clientY);
      if (e.type !== 'touchmove') finish(e.type === 'touchend');
      return true;
    }
    if (s.wheel) return true;
    if (e.pointerId !== undefined && e.pointerId !== s.id) return false;
    if (s.finger !== undefined) {
      if (e.type === 'pointerup' || e.type === 'pointercancel') commitLater(180);
      return true;
    }
    if (e.type === 'pointercancel') {
      commitLater(230);
      return true;
    }
    if (e.type === 'mousemove' && e.buttons === 0) {
      commitLater(160);
      return true;
    }
    update(e.clientX, e.clientY);
    if (e.type.endsWith('up')) finish(true);
    return true;
  };
  bar.onlostpointercapture = () => {
    if (s && !s.wheel) commitLater(220);
  };
  bar.oncontextmenu =
    bar.onclick =
    bar.ondblclick =
      (e) => {
        e.preventDefault();
        e.stopPropagation();
      };
  bar.onkeydown = (e) => {
    if (
      !enabled() ||
      !seekable(current) ||
      source() !== current ||
      !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)
    )
      return;
    e.preventDefault();
    e.stopPropagation();
    const t = {
      ArrowLeft: current.currentTime - 5,
      ArrowRight: current.currentTime + 5,
      Home: 0,
      End: current.duration,
    }[e.key];
    current.currentTime = Math.max(0, Math.min(current.duration - 0.05, t));
    sync();
  };
  window.addEventListener('blur', () => finish(false));
  window.addEventListener('resize', sync);
  document.addEventListener('visibilitychange', () => finish(false));
  setInterval(sync, 250);
  sync();
  // Record the playback position once, before classifying the swipe.
  return {
    cancel() {
      finish(false);
    },
    bounds() {
      return !bar.hidden && current ? bar.getBoundingClientRect() : null;
    },
    anchor(v, x, y) {
      if (s?.wheel) finish(true);
      if (!v || !enabled()) return null;
      if (v !== current) sync();
      if (v !== current || bar.hidden || !seekable(v)) return null;
      const rect = bar.getBoundingClientRect();
      if (!withinSeekBand(rect, x, y)) return null;
      return { v, src: v.currentSrc, base: v.currentTime, width: rect.width };
    },
    move(a, dx) {
      if (!a || !validDrag(a) || current !== a.v) return;
      if (!s) {
        s = { ...a, relative: a, kind: '画面', id: -1, previewAt: -Infinity };
        bar.classList.add('drag');
      }
      if (s.relative !== a) return;
      s.pos = Math.max(0, Math.min(1, a.base / a.v.duration + dx / a.width));
      draw(a.v, s.pos);
      previewPosition();
    },
    end(a, commit = true) {
      if (a && s?.relative === a) finish(commit);
    },
  };
}
