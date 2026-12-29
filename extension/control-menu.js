// Keep a touch panel in our own shadow root. The desktop player can hide
// its dropdown, move the mouse or replace its options without losing a tap.
function nativeRates(icon) {
  const rates = new Map();
  let selected;
  const top = icon.getBoundingClientRect().top;
  for (const el of icon.querySelectorAll('div, span, li, button, [role=option], [role=menuitem]')) {
    const match = /^\s*(\d(?:\.\d+)?)\s*[x×倍]\s*$/i.exec(el.textContent);
    if (!match || el.closest('[disabled],[aria-disabled=true],.disabled')) continue;
    const rate = Number(match[1]);
    if (rate < 0.25 || rate > 4) continue;
    // Exclude the label at the bottom of the icon (e.g. "1.0x").
    const bounds = el.getBoundingClientRect();
    if (bounds.height && bounds.top >= top) {
      selected = rate;
      continue;
    }
    rates.set(rate, el);
  }
  return { rates, selected };
}

// The touchscreen driver may send pointer + touch for the same contact,
// or horizontal wheel deltas with a stationary cursor. Own only drags that
// begin on the slider, even when the finger leaves the panel.
function volumeInput(slider, apply) {
  let drag = null;
  function cancel() {
    if (!drag) return;
    clearTimeout(drag.timeout);
    const id = drag.id;
    drag = null;
    if (id != null && slider.hasPointerCapture?.(id)) slider.releasePointerCapture(id);
  }
  // Chrome can transfer capture away from a range input before it delivers
  // the final position. Keep listening at window level until release, with
  // a short inactivity timeout in case the pointer left the window.
  function waitForRelease() {
    clearTimeout(drag.timeout);
    drag.timeout = setTimeout(cancel, 350);
  }
  function move(x) {
    // Ignore a stationary or snapped-back release after wheel input. A real
    // movement still wins over stray scroll noise from the same contact.
    if (drag.level != null && Math.abs(x - drag.x) < 4) return;
    // The panel stays fixed for the drag. Resize closes it and cancels input.
    drag.rect ??= slider.getBoundingClientRect();
    const { left, width } = drag.rect;
    // Range thumb centres stop half a thumb from each end.
    if (width <= 16 || !Number.isFinite(x)) return;
    drag.x = x;
    drag.level = null;
    apply(Math.round(100 * Math.max(0, Math.min(1, (x - left - 8) / (width - 16)))));
  }
  function handle(e) {
    const type = e.type;
    const onTrack = e.composedPath?.().includes(slider);
    if (type === 'wheel' && !e.ctrlKey && (drag || onTrack)) {
      if (e.deltaX && Math.abs(e.deltaX) >= Math.abs(e.deltaY)) {
        const width = (drag?.rect ?? slider.getBoundingClientRect()).width - 16;
        if (width <= 0) return false;
        const step = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? width : 1;
        const base = drag?.level ?? Number(slider.value);
        const level = Math.max(0, Math.min(100, base - (100 * e.deltaX * step) / width));
        if (drag) drag.level = level;
        apply(Math.round(level));
        return true;
      }
      return !!drag;
    }
    if (type === 'pointerdown' && e.isPrimary) {
      cancel();
      if (!onTrack) return false;
      if (e.button !== 0 || e.ctrlKey) return false;
      drag = { id: e.pointerId, mouse: e.pointerType === 'mouse' };
      try {
        slider.setPointerCapture(e.pointerId);
      } catch {
        waitForRelease();
      }
      slider.focus?.({ preventScroll: true });
      move(e.clientX);
      return true;
    }
    if (type === 'touchstart') {
      if (e.touches.length !== 1) {
        cancel();
        return false;
      }
      if (!onTrack && !drag) return false;
      const p = e.touches[0];
      drag ??= {};
      clearTimeout(drag.timeout);
      drag.finger = p.identifier;
      move(p.clientX);
      return true;
    }
    if (!drag) return onTrack && type === 'click' && e.detail > 0;
    if (type.startsWith('touch')) {
      const p = [...e.changedTouches].find((pt) => pt.identifier === drag.finger);
      if (!p) return false;
      if (type !== 'touchcancel') move(p.clientX);
      if (type !== 'touchmove') cancel();
      return true;
    }
    if (type === 'mouseup' && drag.mouse && drag.finger == null && e.button === 0) {
      move(e.clientX);
      cancel();
      return true;
    }
    if (e.pointerId == null || e.pointerId !== drag.id) return false;
    // Once touchstart arrives, touchend is authoritative. Some drivers send
    // pointercancel before the first touchmove, or a stale pointerup position.
    if (type === 'pointermove' || type === 'pointerup') {
      if (drag.finger == null) {
        if (type === 'pointermove' && drag.timeout != null) {
          if (!e.buttons) return false;
          waitForRelease();
        }
        move(e.clientX);
        if (type === 'pointerup') cancel();
      }
      return true;
    }
    if (type === 'lostpointercapture') {
      if (drag.finger == null) waitForRelease();
      return true;
    }
    if (type === 'pointercancel') {
      if (drag.finger == null) cancel();
      return true;
    }
    return false;
  }
  return { handle, cancel, active: () => !!drag };
}

function mountControlMenu(ui, current, close, requestOptions, trace, unlock) {
  const box = ui.querySelector('#touchMenu');
  const host = ui.host;
  let input;
  const create = (tag, text) => {
    const el = document.createElement(tag);
    el.textContent = text;
    box.append(el);
    return el;
  };
  function hide() {
    input?.cancel();
    input = null;
    box.hidden = true;
    host.removeAttribute('data-choosing');
    box.replaceChildren();
  }
  function position(a) {
    const r = a.rect;
    const above = r.top > 180;
    const space = above ? r.top : innerHeight - r.bottom;
    box.style.maxHeight = Math.max(96, space - 18) + 'px';
    box.style.bottom = above ? Math.max(8, innerHeight - r.top + 6) + 'px' : 'auto';
    box.style.top = above ? 'auto' : r.bottom + 6 + 'px';
    const x = r.left + (r.width - box.offsetWidth) / 2;
    box.style.left = Math.max(8, Math.min(innerWidth - box.offsetWidth - 8, x)) + 'px';
  }
  function volume(a) {
    const v = a.video;
    const label = create('header', '');
    const slider = create('input', '');
    slider.type = 'range';
    slider.min = '0';
    slider.max = '100';
    slider.step = '1';
    slider.setAttribute('aria-label', '视频音量');
    const mute = create('button', '');
    let previous = v.volume || 0.5;
    function update() {
      const level = Math.round(v.volume * 100);
      const value = String(v.muted ? 0 : level);
      if (slider.value !== value) slider.value = value;
      const title = '音量  ' + value + '%';
      const action = v.muted ? '取消静音' : '静音';
      if (label.textContent !== title) label.textContent = title;
      if (mute.textContent !== action) mute.textContent = action;
    }
    function apply(value) {
      if (!current(a)) return;
      if (value > 0) previous = value / 100;
      if (v.volume !== value / 100) v.volume = value / 100;
      if (v.muted !== (value === 0)) v.muted = value === 0;
      update();
    }
    slider.oninput = () => apply(Number(slider.value));
    input = volumeInput(slider, apply);
    mute.onclick = () => {
      if (!current(a)) return;
      if (v.muted && v.volume === 0) v.volume = previous;
      v.muted = !v.muted;
      update();
    };
    update();
  }
  function playback(a) {
    create('header', '播放速度');
    const v = a.video;
    // Ask once for the native choices, then keep the touch targets stable.
    // Some player builds only attach the list after a hover delay.
    let choices = nativeRates(a.icon);
    if (a.icon !== v && choices.rates.size < 2) {
      requestOptions(a);
      choices = nativeRates(a.icon);
    }
    const { rates, selected } = choices;
    // When playback hasn't started the site's chosen rate can already be
    // displayed even though the paused media element still reports 1.
    const activeRate = v.paused ? (selected ?? v.playbackRate) : v.playbackRate;
    const values =
      rates.size > 1 ? [...rates.keys()].sort((x, y) => x - y) : [0.75, 1, 1.25, 1.5, 1.75, 2, 3];
    for (const rate of values) {
      const b = create('button', (Number.isInteger(rate) ? rate.toFixed(1) : rate) + '×');
      b.setAttribute('aria-pressed', String(activeRate === rate));
      b.onclick = () => {
        if (!current(a)) return;
        // A manual choice ends a long-press lock. A late release must not
        // restore the old speed over the selected rate.
        unlock();
        const item = nativeRates(a.icon).rates.get(rate);
        if (item?.isConnected) item.click();
        if (v.currentSrc === a.src && v.playbackRate !== rate) v.playbackRate = rate;
        trace('倍速', rate + '×');
        close('已选择');
      };
    }
  }
  function show(a) {
    host.setAttribute('data-choosing', '');
    box.setAttribute('data-kind', a.name);
    box.setAttribute('aria-label', a.name + '触控选项');
    box.replaceChildren();
    box.hidden = false;
    position(a);
    if (a.name === '音量') volume(a);
    else playback(a);
  }
  // Retargeting outside the shadow root exposes only the host, so test the
  // composed path before treating a tap as an outside dismissal.
  for (const type of [
    'click',
    'dblclick',
    'pointerdown',
    'pointerup',
    'touchstart',
    'touchend',
    'wheel',
    'keydown',
  ])
    box.addEventListener(type, (e) => e.stopPropagation());
  return {
    show,
    hide,
    contains: (e) => e.composedPath?.().includes(box),
    handle: (e) => input?.handle(e),
    dragging: () => input?.active(),
  };
}

// Place a real button over just the two native icons. If the desktop player
// hides its controls between contact and release, the touch still belongs to
// this button. Never put an invisible hit area across the whole toolbar.
function installControlTargets(ui, enabled, source, activate, dismissSettings, hover) {
  const host = ui.host;
  const tools = ui.querySelector('#playerTools');
  const entries = [
    ['倍速', '#barRate', '#openRate'],
    ['音量', '#barVolume', '#openVolume'],
  ].map(([name, id, extra]) => ({
    name,
    button: ui.querySelector(id),
    shortcut: ui.querySelector(extra),
  }));
  function locate(v, name) {
    const scope =
      v?.closest('.xgplayer,.douyin-player') ||
      v?.closest('[data-e2e="feed-active-video"],[data-e2e="feed-item"]');
    if (!scope) return;
    const player = scope.getBoundingClientRect();
    for (const icon of scope.querySelectorAll(tapMenus[name])) {
      const r = icon.getBoundingClientRect();
      if (
        r.width < 10 ||
        r.width > 140 ||
        r.height < 8 ||
        r.height > 85 ||
        r.bottom < player.bottom - 105 ||
        r.top > player.bottom ||
        r.right < 0 ||
        r.left > innerWidth ||
        r.top < 0 ||
        r.bottom > innerHeight + 1
      )
        continue;
      const h = Math.min(44, Math.max(36, r.height));
      const y = Math.max(r.top + (r.height - h) / 2, player.bottom - 48);
      const top = Math.min(innerHeight - h, y);
      const w = Math.min(80, Math.max(32, r.width));
      const left = r.left + (r.width - w) / 2;
      return {
        video: v,
        src: v.currentSrc,
        icon,
        rect: { top, left, width: w, height: h, right: left + w, bottom: top + h },
      };
    }
  }
  function sync() {
    if (document.hidden) return;
    const v = enabled() && source();
    // Measure both icons before changing any styles, avoiding a forced layout
    // between the two hit tests. A covered icon must not retain a hit target.
    for (const entry of entries) {
      const hit = v && locate(v, entry.name);
      entry.hit = hit;
      if (!hit) continue;
      const r = hit.rect;
      const x = r.left + r.width / 2,
        y = r.top + r.height / 2;
      const under = document.elementsFromPoint(x, y).find((el) => el !== host);
      if (
        !under ||
        (!hit.icon.contains(under) &&
          !under.closest('xg-controls,dy-controls,.xgplayer-controls,.douyin-player-controls'))
      ) {
        entry.hit = null;
      }
    }
    if (tools.hidden !== !v) tools.hidden = !v;
    for (const { button, hit } of entries) {
      if (button.hidden !== !hit) button.hidden = !hit;
      if (!hit) continue;
      for (const prop of ['top', 'left', 'width', 'height']) {
        const value = hit.rect[prop] + 'px';
        if (button.style[prop] !== value) button.style[prop] = value;
      }
    }
  }
  const box = ui.querySelector('#touchMenu');
  box.addEventListener('pointerenter', (e) => hover(e));
  box.addEventListener('pointerleave', (e) => hover(e));
  for (const entry of entries) {
    for (const button of [entry.button, entry.shortcut]) {
      let lastPress = -Infinity;
      const shortcut = button === entry.shortcut;
      const open = (preview = false) => {
        const v = enabled() && source();
        if (!v || (preview && button.hidden)) return;
        const cached = entry.hit;
        const hit =
          locate(v, entry.name) ||
          (cached?.video === v && cached.src === v.currentSrc ? cached : null);
        const rect = shortcut ? button.getBoundingClientRect() : hit?.rect;
        if (!rect) return;
        if (shortcut) dismissSettings();
        activate(entry.name, hit?.icon || v, rect, shortcut, preview, v);
      };
      if (!shortcut) {
        button.addEventListener('pointerenter', (e) => hover(e, open));
        button.addEventListener('pointerleave', (e) => hover(e));
      }
      const press = (e) => {
        if (!enabled() || e.button > 0 || e.ctrlKey || e.isPrimary === false) return;
        e.preventDefault();
        e.stopPropagation();
        const now = performance.now();
        if (e.type === 'click' && e.detail > 0 && now - lastPress < 700) return;
        if (e.type === 'touchstart' && (e.touches.length !== 1 || now - lastPress < 300)) return;
        lastPress = now;
        open();
      };
      button.addEventListener('pointerdown', press);
      button.addEventListener('touchstart', press, { passive: false });
      button.addEventListener('click', press);
    }
  }
  setInterval(sync, 350);
  window.addEventListener('resize', sync);
  sync();
  return (e) =>
    e.target === host && entries.some((entry) => e.composedPath?.().includes(entry.button));
}
