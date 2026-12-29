const seekBandHeight = 60;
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
 #seek{position:fixed;height:44px;pointer-events:auto;touch-action:none;cursor:pointer;user-select:none;-webkit-touch-callout:none;outline-offset:-4px}
 #line{position:absolute;left:0;right:0;top:50%;height:3px;transform:translateY(-50%);background:#77798058;border-radius:8px;box-shadow:0 0 2px #1118}
 #line:before{content:"";display:block;width:var(--at);height:100%;background:#eceef1a8;border-radius:inherit}
 #line:after{content:"";position:absolute;left:clamp(7px,var(--at),100% - 7px);top:50%;transform:translate(-50%,-50%);background:#f4f5f6bc;width:10px;height:10px;border-radius:50%;box-shadow:0 1px 5px #0009}
 #seek.drag #line,#seek:hover #line{height:7px}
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
  let current = null,
    s = null;
  function draw(v, pos) {
    const sec = pos * v.duration;
    bar.style.setProperty('--at', pos * 100 + '%');
    bar.setAttribute('aria-valuemax', Math.ceil(v.duration));
    bar.setAttribute('aria-valuenow', Math.floor(sec));
    const label = clockLabel(sec) + ' / ' + clockLabel(v.duration);
    bar.setAttribute('aria-valuetext', label);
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
    if (s || document.hidden) return;
    const v = enabled() && source();
    if (
      !v ||
      !Number.isFinite(v.duration) ||
      v.duration < 1 ||
      v.closest('[data-e2e="feed-item"]')?.querySelector('img[src*="aweme-images"]')
    ) {
      bar.hidden = true;
      current = null;
      return;
    }
    const player = v.closest('.xgplayer') || v.parentElement;
    const p = player.getBoundingClientRect();
    const track = [
      ...player.querySelectorAll('xg-progress,.xgplayer-progress,.xgplayer-progress-outer'),
    ]
      .map((n) => n.getBoundingClientRect())
      .find(
        (r) =>
          r.width > p.width * 0.55 &&
          r.height > 0 &&
          r.height < 62 &&
          Math.abs(p.bottom - r.bottom) < 98,
      );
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
      bar.hidden = true;
      current = null;
      return;
    }
    current = v;
    bar.style.left = r.left + 'px';
    bar.style.width = r.width + 'px';
    bar.style.top = Math.min(innerHeight - 44, mid - 22) + 'px';
    bar.hidden = false;
    draw(v, Math.min(1, v.currentTime / v.duration));
  }
  function finish(commit) {
    if (!s) return;
    clearTimeout(settle);
    const a = s;
    s = null;
    trace(
      a.kind,
      a.relative ? '画面调节进度' : Math.abs(a.x - a.startX) > 3 ? '拖动进度' : '点击进度',
    );
    bar.classList.remove('drag');
    try {
      if (bar.hasPointerCapture(a.id)) bar.releasePointerCapture(a.id);
    } catch {}
    if (commit && a.v.isConnected && a.src === a.v.currentSrc && Number.isFinite(a.v.duration)) {
      a.v.currentTime = Math.min(a.v.duration - 0.05, a.pos * a.v.duration);
    }
    sync();
  }
  let settle = 0,
    preview = 0;
  function start(x, y, id, kind) {
    if (s) finish(true);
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
      at: performance.now(),
    };
    bar.classList.add('drag');
    draw(s.v, s.pos);
  }
  function update(x, y) {
    if (!s || !Number.isFinite(x)) return;
    clearTimeout(settle);
    moveSeek(s, x, y);
    draw(s.v, s.pos);
    const now = performance.now();
    if (
      Math.abs(x - s.startX) > 3 &&
      now - preview > 105 &&
      s.src === s.v.currentSrc &&
      s.v.isConnected
    ) {
      preview = now;
      s.v.currentTime = Math.min(s.v.duration - 0.05, s.pos * s.v.duration);
    }
  }
  function commitLater(delay) {
    clearTimeout(settle);
    settle = setTimeout(() => finish(true), delay);
  }
  function over(e) {
    if (!current || bar.hidden) return false;
    if (e.composedPath().includes(bar)) return true;
    const b = bar.getBoundingClientRect();
    return (
      e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom
    );
  }
  bar.onpointerdown = (e) => {
    if (e.button !== 0 || !e.isPrimary || !current) return;
    e.preventDefault();
    e.stopPropagation();
    start(e.clientX, e.clientY, e.pointerId, e.pointerType === 'touch' ? '触屏' : '指针');
    try {
      bar.setPointerCapture(e.pointerId);
    } catch {}
  };
  trackSeek = (e) => {
    if (s?.relative || ui.querySelector('#guide[open]')?.open) return false;
    if (s?.wheel && e.type === 'touchstart') finish(true);
    if (e.type === 'wheel') {
      if (e.ctrlKey || (!s && startedOutside())) return false;
      if (!s && (!over(e) || Math.abs(e.deltaX) < Math.abs(e.deltaY) * 0.85 || !e.deltaX))
        return false;
      if (!s) start(e.clientX, e.clientY, -1, '横向滚动');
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
      if (!over(e)) return false;
      const p = e.touches[0];
      if (!s) start(p.clientX, p.clientY, -1, '触屏');
      s.finger = p.identifier;
      s.kind = '触屏';
      return true;
    }
    if (!s) return false;
    if (e.type.startsWith('touch')) {
      const pt = [...e.changedTouches].find((t) => t.identifier === s.finger);
      if (!pt) return false;
      if (e.type !== 'touchcancel') update(pt.clientX, pt.clientY);
      if (e.type !== 'touchmove') finish(true);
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
    if (!current || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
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
    bounds() {
      return !bar.hidden && current ? bar.getBoundingClientRect() : null;
    },
    anchor(v, x, y) {
      if (s?.wheel) finish(true);
      if (!v || !enabled()) return null;
      if (v !== current) sync();
      if (v !== current || bar.hidden || !Number.isFinite(v.duration)) return null;
      const rect = bar.getBoundingClientRect();
      if (!withinSeekBand(rect, x, y)) return null;
      return { v, src: v.currentSrc, base: v.currentTime, width: rect.width };
    },
    move(a, dx) {
      if (
        !a ||
        !a.v.isConnected ||
        a.src !== a.v.currentSrc ||
        current !== a.v ||
        !Number.isFinite(a.v.duration)
      )
        return;
      if (!s) {
        s = { ...a, relative: a, kind: '画面', id: -1 };
        bar.classList.add('drag');
        preview = -Infinity;
      }
      if (s.relative !== a) return;
      s.pos = Math.max(0, Math.min(1, a.base / a.v.duration + dx / a.width));
      draw(a.v, s.pos);
      if (performance.now() - preview >= 105) {
        preview = performance.now();
        a.v.currentTime = Math.min(a.v.duration - 0.05, s.pos * a.v.duration);
      }
    },
    end(a, commit = true) {
      if (a && s?.relative === a) finish(commit);
    },
  };
}
