// Touch has no persistent hover between taps. Route a complete tap once,
// regardless of whether the driver sends pointer, touch or both streams.
function installControlTap(enabled, source, trace, ui, unlock, dismissSettings) {
  let pinned = null,
    down = null,
    echo = null,
    hover = null;
  const leave = new Set(['pointerout', 'pointerleave', 'mouseout', 'mouseleave']);
  // The quality trigger and its options share .gear on some player builds.
  const options =
    playerPopups + ',.gear .virtual > .item,.xgplayer-slider,[role=slider],input,select';
  const controls = 'xg-controls,.xgplayer-controls,dy-controls,.douyin-player-controls';
  const panel = mountControlMenu(ui, current, close, enter, trace, unlock);
  let hoverTimer;
  function onHover(e, open) {
    if (e.pointerType !== 'mouse' || e.sourceCapabilities?.firesTouchEvents) return;
    clearTimeout(hoverTimer);
    if (pinned && !pinned.preview) return;
    if (e.type === 'pointerleave') {
      // Leave time to cross the gap between the toolbar and its flyout.
      if (pinned)
        hoverTimer = setTimeout(() => {
          if (pinned?.preview && !panel.dragging()) close('鼠标移开');
        }, 260);
    } else if (open && !e.buttons) {
      hoverTimer = setTimeout(() => open(true), 180);
    }
  }
  function pinPreview() {
    clearTimeout(hoverTimer);
    pinned.preview = false;
    pinned.at = performance.now();
  }
  const hitsTarget = installControlTargets(
    ui,
    enabled,
    source,
    (name, icon, rect, shortcut, preview, video) => {
      clearTimeout(hoverTimer);
      if (pinned && (pinned.video !== video || pinned.src !== video.currentSrc)) close('切换视频');
      if (preview && pinned && (!pinned.preview || pinned.name === name)) return;
      down = echo = null;
      if (!preview && pinned?.preview && pinned.name === name) return pinPreview();
      if (pinned?.name === name && performance.now() - pinned.at < 350) return;
      toggle({
        icon,
        video,
        name,
        rect,
        target: icon,
        independent: true,
        preview,
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
        kind: preview ? '悬浮' : shortcut ? '菜单' : '触控层',
      });
    },
    dismissSettings,
    onHover,
  );
  function mediaFor(icon) {
    // A paused video and an autoplay preview can be present at the same time.
    const player = icon.closest('.xgplayer,.douyin-player');
    return player?.querySelector('video') || source();
  }
  function current(a) {
    if (pinned !== a) return false;
    if (
      enabled() &&
      a.video.isConnected &&
      a.src === a.video.currentSrc &&
      (a.independent || !a.icon.isConnected ? source() : mediaFor(a.icon)) === a.video &&
      (!a.feed || a.feed.matches('[data-e2e="feed-active-video"]'))
    )
      return true;
    reset('切换视频');
    return false;
  }
  function hoverEvent(a, type, target = a.target) {
    target.dispatchEvent(
      new MouseEvent(type, {
        view: window,
        bubbles: !type.endsWith('enter') && !type.endsWith('leave'),
        composed: true,
        clientX: a.x,
        clientY: a.y,
        relatedTarget: null,
      }),
    );
  }
  function enter(a) {
    // React listens for the bubbling over event. Player plugins may instead
    // listen for non-bubbling enter on an inner wrapper or on the icon.
    hoverEvent(a, 'mouseover');
    for (const node of a.path.slice().reverse()) hoverEvent(a, 'mouseenter', node);
    hoverEvent(a, 'mousemove');
  }
  function close(reason = '收起') {
    clearTimeout(hoverTimer);
    const a = pinned;
    if (!a) return false;
    pinned = null;
    clearInterval(a.timer);
    if (a.independent) {
      panel.hide();
      trace(a.name, reason);
    }
    a.bar?.removeAttribute('data-dt-menu');
    if (a.icon.isConnected && a.icon !== a.video) {
      hoverEvent(a, 'mouseout');
      for (const node of a.path) hoverEvent(a, 'mouseleave', node);
    }
    a.icon.removeAttribute('data-dt-clip');
    return true;
  }
  function reset(reason) {
    down = echo = hover = null;
    close(typeof reason === 'string' ? reason : '重置');
  }
  function toggle(a) {
    const same = pinned?.name === a.name;
    close(same ? '再次点按' : '切换面板');
    if (same || !a.icon.isConnected || !enabled()) return;
    a.video ??= a.icon.matches('video') ? a.icon : mediaFor(a.icon);
    if (!a.video) return;
    a.feed = a.icon.closest('[data-e2e="feed-active-video"]');
    a.src = a.video.currentSrc;
    a.path = [];
    for (let n = a.target; n; n = n.parentElement) {
      a.path.push(n);
      if (n === a.icon) break;
    }
    a.bar = a.icon.closest(controls);
    a.bar?.setAttribute('data-dt-menu', '');
    a.at = performance.now();
    pinned = a;
    trace(a.kind, '展开' + a.name);
    if (a.independent) {
      if (a.icon !== a.video) a.icon.setAttribute('data-dt-clip', '');
      panel.show(a);
    } else enter(a);
    // No synthetic movement for the touch panel. Losing native hover or
    // moving the cursor back to its old position must not dismiss it.
    a.timer = setInterval(() => {
      if (!current(a) || a.independent) return;
      if (!a.icon.isConnected) return reset();
      if (!a.icon.contains(a.target)) {
        a.path = [a.icon];
        a.target = a.icon;
      }
      hoverEvent(a, 'mousemove');
    }, 850);
  }
  function trigger(t, p) {
    const icon = t?.closest?.(tapTriggers);
    if (!icon?.getBoundingClientRect || t.closest(options)) return null;
    // Options often live *inside* the icon in the DOM, above its real box.
    const r = icon.getBoundingClientRect();
    if (
      !r.width ||
      !r.height ||
      p.clientY < r.top ||
      p.clientY > r.bottom ||
      p.clientX < r.left ||
      p.clientX > r.right
    )
      return null;
    return icon;
  }
  function start(e, p, touch) {
    const t = e.target;
    const icon = trigger(t, p);
    down = echo = null;
    if (
      pinned &&
      pinned.icon !== icon &&
      (pinned.independent
        ? icon || t === ui.host || t?.closest?.(playerControls)
        : !pinned.icon.contains(t) && !t?.closest?.(playerPopups))
    )
      close();
    if (!icon || !enabled()) return;
    const name = Object.keys(tapMenus).find((k) => icon.matches(tapMenus[k]));
    const independent = name === '倍速' || name === '音量';
    // Preserve the existing native quality picker. For the other controls a
    // tap can arrive as a mouse press even after a long hover on this driver.
    if (
      name === '画质' &&
      !touch &&
      hover?.icon === icon &&
      performance.now() - hover.at >= 160 &&
      !pinned
    ) {
      trace('底栏', '鼠标悬浮');
      return;
    }
    down = {
      icon,
      name,
      independent,
      rect: icon.getBoundingClientRect(),
      target: t,
      x: p.clientX,
      y: p.clientY,
      id: p.identifier ?? e.pointerId,
      type: e.type,
      kind: touch ? '触屏' : '点按',
    };
  }
  routeControl = (e) => {
    const { type, target: t } = e;
    if (
      pinned?.preview &&
      panel.contains(e) &&
      (type === 'touchstart' || (type === 'pointerdown' && e.pointerType !== 'mouse'))
    )
      pinPreview();
    if (panel.handle(e)) return true;
    if (hitsTarget(e)) return false;
    if (pinned?.independent && panel.contains(e)) return false;
    if (type === 'pointerover' && e.pointerType === 'mouse') {
      const icon = t?.closest?.(tapTriggers);
      if (icon !== hover?.icon) hover = icon ? { icon, at: performance.now() } : null;
    }
    if (leave.has(type)) {
      if (!pinned || pinned.independent || !pinned.icon.contains(t)) return false;
      return !pinned.icon.contains(e.relatedTarget);
    }
    if (
      type === 'pointermove' &&
      pinned &&
      pinned.name === '画质' &&
      e.pointerType === 'mouse' &&
      !e.buttons &&
      performance.now() - pinned.at > 450 &&
      !pinned.icon.contains(t) &&
      !t?.closest?.(playerPopups)
    )
      close();
    if (type === 'pointerdown' && e.isPrimary && e.button === 0 && !e.ctrlKey) {
      start(
        e,
        e,
        e.pointerType === 'touch' ||
          e.pointerType === 'pen' ||
          e.sourceCapabilities?.firesTouchEvents,
      );
    } else if (type === 'touchstart') {
      if (e.touches.length === 1) start(e, e.touches[0], true);
      else reset();
    } else if (
      type === 'touchcancel' ||
      (type === 'pointercancel' && down?.type === 'pointerdown')
    ) {
      down = null;
    } else if (down && (type === 'touchend' || type === 'pointerup')) {
      const a = down;
      const touch = a.type === 'touchstart';
      if (touch !== (type === 'touchend')) return false;
      const p = touch ? [...e.changedTouches].find((pt) => pt.identifier === a.id) : e;
      if (!p || (!touch && p.pointerId !== a.id)) return false;
      down = null;
      if (Math.hypot(p.clientX - a.x, p.clientY - a.y) > 12 || !enabled()) return false;
      toggle(a);
      echo = { icon: a.icon, until: performance.now() + 550 };
      // Prevent the compatibility click on the trigger only, not the second
      // tap on the option. The next real press clears the echo immediately.
      return touch || a.independent;
    } else if (type === 'click') {
      const last = echo;
      echo = null;
      if (
        last &&
        e.detail > 0 &&
        performance.now() < last.until &&
        last.icon.contains(t) &&
        !t.closest(options)
      )
        return true;
      const a = pinned;
      if (
        a?.independent &&
        !a.preview &&
        e.isTrusted &&
        e.detail > 0 &&
        t !== ui.host &&
        !t?.closest?.(playerControls)
      ) {
        if (performance.now() - a.at > 450) close('点按外部');
        return true;
      }
      if (a && a.name === '画质' && (a.icon.contains(t) || t?.closest?.(playerPopups))) {
        // Let the site process the option before dispatching leave.
        setTimeout(() => {
          if (pinned === a) close();
        }, 0);
      }
    } else if (
      type === 'wheel' &&
      pinned &&
      !pinned.independent &&
      !pinned.icon.contains(t) &&
      !t?.closest?.(playerPopups)
    ) {
      close();
    }
    return false;
  };
  window.addEventListener('resize', reset);
  return { close, reset };
}
