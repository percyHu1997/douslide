(() => {
  'use strict';
  const root = document.documentElement,
    active = '[data-e2e="feed-active-video"]',
    list = '[data-e2e="slideList"]';
  const area = active + ',[data-e2e="feed-item"],.xgplayer,.dySwiperSlide,video';
  const exclude =
    'button,a,input,textarea,select,[role=slider],[role=button],[contenteditable=true],[data-e2e*="comment"],[role=dialog] input,' +
    playerControls +
    ',' +
    nativeTimeline;
  const visible = (n) => {
    const r = n.getBoundingClientRect();
    return (
      r.width > 0 &&
      r.height > 0 &&
      r.bottom > 0 &&
      r.top < innerHeight &&
      r.right > 0 &&
      r.left < innerWidth &&
      getComputedStyle(n).visibility !== 'hidden'
    );
  };
  const find = (s, p = document) => [...p.querySelectorAll(s)].find(visible);
  if (!claimPlayer(root)) return;
  const { host, ui } = mountPanel(root);
  const $ = (s) => ui.querySelector(s),
    panel = $('aside'),
    pill = $('#pill'),
    tip = $('output');
  let opts = { ...defaultOptions },
    g = null,
    timer,
    block = null;
  const historyLabels = [];
  function trace(type, result) {
    const label = type + ' · ' + result;
    if (historyLabels[0] === label) return;
    historyLabels.unshift(label);
    historyLabels.length = Math.min(historyLabels.length, 4);
    $('#lastInput').textContent = historyLabels.join(' / ');
  }
  function toast(msg, ms = 800) {
    clearTimeout(timer);
    tip.textContent = msg;
    tip.hidden = false;
    timer = setTimeout(() => (tip.hidden = true), ms);
  }
  function menu(show) {
    wake();
    if (show) showMore(false);
    panel.hidden = !show;
    pill.setAttribute('aria-expanded', String(show));
  }
  function showMore(show, keyboard = false) {
    panel.toggleAttribute('data-more', show);
    panel.scrollTop = 0;
    if (keyboard) $(show ? '#back' : '#more').focus();
  }
  $('#more').onclick = (e) => showMore(true, e.detail === 0);
  $('#back').onclick = (e) => showMore(false, e.detail === 0);
  function render() {
    root.classList.toggle('dt-on', opts.on && !host.hasAttribute('data-live'));
    renderPanel(ui, opts);
  }
  function persist(patch) {
    saveOptions(patch).catch(() => toast('设置未保存，请刷新页面重试', 1800));
  }
  function saveOptionsAndRender(patch) {
    // Other Douyin windows may have changed unrelated preferences.
    persist(patch);
    render();
    wake();
  }
  for (const button of ui.querySelectorAll('#rates button')) {
    button.onclick = () => {
      const rate = Number(button.dataset.rate);
      opts.speed = rate !== 0;
      if (rate) opts.rate = rate;
      if (locked) {
        if (!rate || !ownsSpeed(locked) || locked.v !== activeVideo()) unlock();
        else locked.v.playbackRate = locked.rate = rate;
      }
      saveOptionsAndRender({ speed: opts.speed, rate: opts.rate });
    };
  }
  for (const k of ['on', 'scrub', 'dist', 'hide'])
    $('#' + k).onclick = () => {
      if (k === 'on' || k === 'scrub') cancelInput();
      opts[k] = k === 'dist' ? { 36: 52, 52: 80, 80: 36 }[opts.dist] : !opts[k];
      gestureRecorder?.write('option', { name: k, value: opts[k] });
      saveOptionsAndRender({ [k]: opts[k] });
    };
  installUpdateMenu(ui, wake);
  const quick = $('#quick');
  let locked = null;
  function playing(scope = document) {
    let best;
    for (const candidate of scope.querySelectorAll('video')) {
      if (!visible(candidate)) continue;
      if (
        !best ||
        (best.paused && !candidate.paused) ||
        (best.paused === candidate.paused &&
          candidate.clientWidth * candidate.clientHeight > best.clientWidth * best.clientHeight)
      )
        best = candidate;
    }
    return best;
  }
  function unlock() {
    if (!locked) return;
    restoreSpeed(locked);
    locked = null;
    quick.setAttribute('aria-pressed', 'false');
  }
  quick.onclick = () => toggleFast(activeVideo());
  function toggleFast(v) {
    menu(false);
    if (locked && (locked.v !== v || !ownsSpeed(locked))) unlock();
    if (locked) {
      unlock();
      toast('已恢复原速');
      return;
    }
    if (!v || v.paused) return toast('请先播放视频');
    locked = applySpeed(v, opts.rate);
    quick.setAttribute('aria-pressed', 'true');
    toast('已开启 ' + opts.rate + '× · 再点恢复');
  }
  window.addEventListener('pagehide', unlock);
  pill.onclick = () => menu(panel.hidden);
  let pendingWebFull = false;
  $('#autoWebFull').onclick = () => {
    opts.autoWebFull = !opts.autoWebFull;
    pendingWebFull = opts.autoWebFull;
    saveOptionsAndRender({ autoWebFull: opts.autoWebFull });
    if (pendingWebFull) {
      menu(false);
      layout();
      if (pendingWebFull) toast('播放器就绪后将进入网页全屏', 1800);
    }
  };
  window.addEventListener(
    'click',
    (e) => {
      if (pendingWebFull && e.isTrusted && e.target?.closest?.(webFullSelector))
        pendingWebFull = false;
    },
    true,
  );
  $('#full').onclick = async () => {
    pendingWebFull = false;
    menu(false);
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await root.requestFullscreen();
    } catch {
      toast('请使用浏览器全屏');
    }
  };
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.isTrusted && ['Escape', 'y', 'Y'].includes(e.key)) pendingWebFull = false;
      if (e.isTrusted && ['Escape', 'ArrowUp', 'ArrowDown'].includes(e.key)) feedTurns.cancel();
      if (e.key === 'Escape') {
        if (controlTap.close()) {
          e.preventDefault();
          e.stopImmediatePropagation();
          return;
        }
        if (guide.open) {
          e.preventDefault();
          e.stopImmediatePropagation();
          guide.close();
          return;
        }
        if (!panel.hidden) menu(false);
        else if (zoomed) resetZoom();
        else if (cleanBox) clean(false);
        else if (commentsOpen()) closeComments();
      }
    },
    true,
  );
  // Use only the current player's visible nickname. Neighbouring cards may
  // already be mounted, so a document-wide first author link is ambiguous.
  function currentNick(t) {
    const scope =
      t?.closest?.(active + ',[data-e2e="feed-item"]') ||
      find(active) ||
      find(list) ||
      find('.xgplayer');
    if (!scope) return null;
    const picture = scope.querySelector('video') || scope;
    const r = picture.getBoundingClientRect();
    // Most layouts put the author inside this card. Search the wider feed
    // only when the site renders its caption in a sibling overlay.
    const local = findNickIn(scope, r);
    if (local) return local;
    const parent = scope.closest(list) || scope.parentElement;
    return parent && parent !== scope ? findNickIn(parent, r, scope) : null;
  }
  function findNickIn(search, r, skip) {
    const walker = document.createTreeWalker(search, NodeFilter.SHOW_TEXT);
    let best = null,
      score = Infinity;
    while (walker.nextNode()) {
      const n = walker.currentNode,
        label = n.nodeValue.trim();
      if (!/^[@＠]/.test(label) || label.length > 100) continue;
      const el = n.parentElement;
      if (
        !el ||
        skip?.contains(el) ||
        el.closest('a,button,[role=tab],[data-e2e*="comment"],[contenteditable=true]') ||
        !visible(el)
      )
        continue;
      const b = el.getBoundingClientRect();
      if (
        b.top < Math.max(0, r.top) + r.height * 0.38 ||
        b.top > r.bottom ||
        b.left > innerWidth * 0.56 ||
        b.height > 90
      )
        continue;
      const weight = Math.abs(b.top - (Math.min(innerHeight, r.bottom) - 90)) + b.left * 0.5;
      if (weight < score) {
        score = weight;
        best = el;
      }
    }
    return best;
  }
  let worksPanel = null,
    openedBy = null,
    worksChange = null;
  function inWorks(t) {
    // The site may create the drawer between the click and our layout pass.
    if (!worksPanel && t.closest('#relatedVideoCard')) syncWorks();
    if (t.closest('.dt-works')) return true;
    // The website may mount the scroll pane next to the tab strip.
    if (!worksPanel?.isConnected || !t.getBoundingClientRect) return false;
    const r = t.getBoundingClientRect(),
      tab = worksTab();
    return (
      !!tab &&
      r.left > innerWidth * 0.45 &&
      r.right > tab.getBoundingClientRect().left - 260 &&
      r.bottom > tab.getBoundingClientRect().top &&
      !t.closest('nav,header,input,textarea')
    );
  }
  // A click on the nickname toggles the drawer. During a transition the tab
  // still describes the old state, so remember the user's last intent and
  // wait for the first click to take effect before issuing another one.
  function cancelWorksChange() {
    if (worksChange) clearTimeout(worksChange.timer);
    worksChange = null;
  }
  function samePlayer(a) {
    return a.video === activeVideo() && a.src === a.video?.currentSrc;
  }
  function queueWorksSwipe() {
    if (!worksChange) return false;
    if (!samePlayer(worksChange)) {
      cancelWorksChange();
      return false;
    }
    worksChange.wanted = !worksChange.wanted;
    trace('作品列表', worksChange.wanted ? '待展开' : '待收起');
    return true;
  }
  function dismissSwipe() {
    if (queueWorksSwipe()) return true;
    if (!syncWorks()) return false;
    requestWorks(false);
    return true;
  }
  function worksAnimating(box) {
    // The tab can become visible before the drawer accepts another click.
    return [box, box?.parentElement].some((node) =>
      node
        ?.getAnimations?.()
        .some(
          (a) =>
            a.playState === 'running' &&
            /^(transform|translate|width|max-width|left|right)$/.test(a.transitionProperty),
        ),
    );
  }
  function requestWorks(open, t) {
    const nick =
      currentNick(t) ||
      (!open && openedBy?.nick.isConnected && samePlayer(openedBy) && visible(openedBy.nick)
        ? openedBy.nick
        : null);
    if (!nick) return toast(open ? '请在视频左下角点作者昵称' : '请点作者昵称收起作品');
    const video = activeVideo();
    const change = { video, src: video?.currentSrc, wanted: open };
    worksChange = change;
    openedBy = open ? { ...change, nick } : null;
    const start = performance.now();
    const previousBox = worksPanel;
    nick.click();
    trace('作品列表', open ? '展开' : '收起');
    function check() {
      if (worksChange !== change) return;
      if (document.hidden || !samePlayer(change)) return cancelWorksChange();
      const shown = syncWorks();
      const elapsed = performance.now() - start;
      // The compositor can finish before the site's transition-end handler
      // has re-enabled its toggle. Confirm idle on two consecutive samples.
      const ready = shown === open && elapsed >= 180 && !worksAnimating(worksPanel || previousBox);
      if (ready && change.ready) {
        cancelWorksChange();
        if (change.wanted !== shown) requestWorks(change.wanted);
      } else if (elapsed < 720) {
        change.ready = ready;
        change.timer = setTimeout(check, 40);
      } else {
        // Never blindly retry a toggle, which could undo a delayed open.
        cancelWorksChange();
        trace('作品列表', '未确认切换');
      }
    }
    syncWorks();
    requestAnimationFrame(check);
  }
  // Douyin keeps a collapsed panel mounted and clipped behind the player.
  // Check hit testing as well as layout bounds before intercepting a later tap.
  function exposed(n) {
    if (!n || !visible(n)) return false;
    const r = n.getBoundingClientRect();
    for (const x of [0.5, 0.28, 0.72]) {
      const hit = document.elementFromPoint(r.left + r.width * x, r.top + r.height / 2);
      if (hit && (hit === n || n.contains(hit))) return true;
    }
    return false;
  }
  function worksTab() {
    return [...document.querySelectorAll('[role="tab"]')].find(
      (n) =>
        n.getAttribute('aria-selected') !== 'false' &&
        /^(TA|他|她)的作品$/i.test(n.textContent.replace(/\s/g, '')) &&
        (exposed(n) || n.closest('.dt-follow')),
    );
  }
  function syncWorks() {
    const tab = worksTab();
    let box = tab;
    if (tab) {
      const r = tab.getBoundingClientRect();
      for (let n = tab.parentElement; n && n !== document.body; n = n.parentElement) {
        const b = n.getBoundingClientRect();
        if (b.width > innerWidth * 0.65 || b.left < innerWidth * 0.27) break;
        if (b.height > innerHeight * 0.35 && b.width > 180 && b.top <= r.top) box = n;
      }
    }
    if (worksPanel !== box) {
      worksPanel?.classList.remove('dt-works');
      worksPanel = box;
      box?.classList.add('dt-works');
    }
    return !!tab;
  }
  function showWorks(t) {
    requestWorks(true, t);
  }
  // Idle controls stay reachable by touch, keyboard, or a small pointer movement.
  let idleTimer = 0,
    idleAt = 0;
  function hideIfIdle() {
    idleTimer = 0;
    if (!opts.hide) return;
    const remaining = idleAt - performance.now();
    if (remaining > 0) {
      idleTimer = setTimeout(hideIfIdle, remaining);
      return;
    }
    if (!panel.hidden || g || ui.querySelector('.drag') || pinching) return wake();
    host.setAttribute('data-idle', '');
  }
  function wake() {
    if (host.hasAttribute('data-idle')) host.removeAttribute('data-idle');
    if (!opts.hide) return;
    idleAt = performance.now() + 3000;
    if (!idleTimer) idleTimer = setTimeout(hideIfIdle, 3000);
  }
  window.addEventListener('pointerdown', wake, true);
  window.addEventListener(
    'pointermove',
    (e) => {
      if (!e.buttons && e.pointerType === 'mouse') wake();
    },
    true,
  );
  window.addEventListener('keydown', wake, true);
  ui.addEventListener('focusin', wake);
  function activeVideo() {
    const current = find(active);
    return (current && playing(current)) || playing();
  }
  let cleanBox = null,
    cleanVideo = null,
    zoomed = null,
    zoomSrc = null,
    zoom = 1,
    pinching = null,
    multiUntil = 0;
  function resetZoom() {
    if (!zoomed) return;
    zoomed.classList.remove('dt-zoom');
    zoomed.style.removeProperty('--dt-scale');
    zoomed.style.removeProperty('--dt-origin');
    zoomed = null;
    zoomSrc = null;
    zoom = 1;
    $('#zoom b').textContent = '1×';
  }
  function zoomTo(v, scale, x, y) {
    if (!v) return;
    if (zoomed !== v || zoomSrc !== v.currentSrc) resetZoom();
    if (scale <= 1.025) {
      resetZoom();
      return;
    }
    if (!zoomed) {
      const b = v.getBoundingClientRect();
      v.style.setProperty(
        '--dt-origin',
        (x == null ? 50 : Math.max(0, Math.min(100, (100 * (x - b.left)) / b.width))) +
          '% ' +
          (y == null ? 50 : Math.max(0, Math.min(100, (100 * (y - b.top)) / b.height))) +
          '%',
      );
    }
    zoomed = v;
    zoomSrc = v.currentSrc;
    zoom = Math.min(3, scale);
    v.style.setProperty('--dt-scale', zoom);
    v.classList.add('dt-zoom');
  }
  function clean(on) {
    cleanBox?.classList.remove('dt-clean');
    cleanBox = null;
    cleanVideo = null;
    if (on) {
      const v = activeVideo();
      cleanBox = v?.closest(active + ',[data-e2e="feed-item"]') || v?.closest('.xgplayer');
      if (!cleanBox) return toast('请先打开视频');
      cleanVideo = { v, src: v.currentSrc };
      cleanBox.classList.add('dt-clean');
    }
    $('#clean b').textContent = cleanBox ? '开' : '关';
    if (cleanBox) {
      host.setAttribute('data-idle', '');
    }
  }
  $('#clean').onclick = () => {
    menu(false);
    clean(!cleanBox);
  };
  $('#zoom').onclick = () => {
    const v = activeVideo();
    if (!v) return toast('请先打开视频');
    zoomTo(v, zoom >= 2.9 ? 1 : zoom + 0.5);
    $('#zoom b').textContent = zoom + '×';
  };
  function multi(e) {
    if (
      e.type === 'wheel' &&
      e.ctrlKey &&
      !onComment(e.target) &&
      !inWorks(e.target) &&
      gestureTarget(e.target)
    ) {
      const v = activeVideo();
      if (!v) return false;
      zoomTo(v, zoom * Math.exp(-e.deltaY * 0.009), e.clientX, e.clientY);
      toast(Math.round(zoom * 100) + '%', 550);
      return true;
    }
    if (!e.touches) return false;
    const touches = e.touches;
    if (
      e.type === 'touchstart' &&
      touches.length === 2 &&
      gestureTarget(e.target) &&
      !onComment(e.target) &&
      !inWorks(e.target)
    ) {
      const v = activeVideo();
      if (!v) return false;
      const [a, b] = touches;
      fingerSwipe = null;
      stop(true);
      pinching = {
        v,
        time: performance.now(),
        scale: zoom,
        dist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
        x: (a.clientX + b.clientX) / 2,
        y: (a.clientY + b.clientY) / 2,
        moved: false,
      };
      multiUntil = performance.now() + 650;
      return true;
    }
    if (!pinching) return false;
    const p = pinching;
    if (e.type === 'touchmove' && touches.length === 2) {
      const [a, b] = touches,
        distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      const midY = (a.clientY + b.clientY) / 2;
      if (Math.abs(distance - p.dist) > 7 || p.moved) {
        p.moved = true;
        zoomTo(p.v, pinchAmount(p.scale, p.dist, distance), p.x, p.y);
        toast(Math.round(zoom * 100) + '%', 500);
      } else if (Math.abs(midY - p.y) > 48) p.twoSwipe = true;
    }
    if (e.type === 'touchcancel' || !touches.length) {
      pinching = null;
      multiUntil = performance.now() + 420;
      if (e.type !== 'touchcancel' && !p.moved && (p.twoSwipe || performance.now() - p.time < 340))
        clean(!cleanBox);
      $('#zoom b').textContent = zoom + '×';
    }
    return true;
  }
  function sideBox(tab) {
    if (!tab) return null;
    let box = tab;
    for (let n = tab.parentElement; n && n !== document.body; n = n.parentElement) {
      const b = n.getBoundingClientRect();
      if (b.width > innerWidth * 0.7 || b.left < innerWidth * 0.2) break;
      if (b.width >= 180 && b.height > innerHeight * 0.32) box = n;
    }
    return box;
  }
  let commentsBox = null,
    lastComment = -Infinity;
  function commentTab() {
    return [...document.querySelectorAll('[role="tab"],.semi-tabs-tab')].find(
      (n) =>
        n.textContent.includes('评论') &&
        exposed(n) &&
        (n.getAttribute('aria-selected') === 'true' ||
          n.matches('.semi-tabs-tab-active,[data-state="active"]')),
    );
  }
  function commentsOpen() {
    const card = find('#relatedVideoCard');
    const selected = commentTab();
    const found =
      selected ||
      [...document.querySelectorAll('[data-e2e="comment-list"]')].find(exposed) ||
      (exposed(card) && card.innerText.includes('全部评论') && !worksTab() ? card : null);
    const box = found?.closest('#relatedVideoCard') || sideBox(found);
    if (box !== commentsBox) {
      commentsBox?.classList.remove('dt-comments');
      commentsBox = box;
      box?.classList.add('dt-comments');
    }
    return !!box;
  }
  function closeComments() {
    if (!commentsOpen()) return false;
    const now = performance.now();
    if (now - lastComment < 450) return true;
    const card =
      commentsBox.closest('#relatedVideoCard') || find('#relatedVideoCard') || commentsBox;
    const tab = commentTab() || find('[role="tab"]', card);
    const x =
      find('svg path[d^="M22.133 23.776"]', card)?.closest('svg') ||
      find(
        '[aria-label="关闭评论"],[aria-label="关闭"],[title="关闭"],[data-e2e="close-comment"]',
        card,
      ) ||
      find('.semi-tabs + div svg', card) ||
      (tab &&
        [...card.querySelectorAll('svg')].find((n) => {
          const b = n.getBoundingClientRect(),
            r = tab.getBoundingClientRect(),
            edge = card.getBoundingClientRect().right;
          return (
            visible(n) &&
            b.width <= 50 &&
            b.left > edge - 68 &&
            Math.abs(b.top + b.height / 2 - r.top - r.height / 2) < 22 &&
            !n.closest('[role="tab"]')
          );
        }));
    if (!x) {
      trace('评论', '无关闭按钮');
      return false;
    }
    lastComment = now;
    const target = x.closest('button,[role=button]') || x;
    target.dispatchEvent(
      new MouseEvent('click', { view: window, bubbles: true, cancelable: true }),
    );
    trace('评论', '收起');
    setTimeout(commentsOpen, 380);
    return true;
  }
  function onComment(t) {
    return (
      !!t?.closest?.('.dt-comments,[data-e2e="comment-list"]') ||
      !!(commentsBox && t?.closest?.('#relatedVideoCard'))
    );
  }
  function commentGesture(direction) {
    if (!commentsOpen()) return false;
    if (direction === 'left') closeComments();
    return true;
  }
  function lockSpeed(a) {
    if (
      !a?.boost ||
      a.pinned ||
      locked ||
      !a.video.isConnected ||
      !ownsSpeed(a.boost) ||
      a.video !== activeVideo()
    )
      return;
    locked = a.boost;
    a.pinned = true;
    quick.setAttribute('aria-pressed', 'true');
    wake();
    toast('已锁定 ' + locked.rate + '× · 再次长按恢复', 1250);
  }
  const motionOK = () =>
    CSS.supports('translate', '0px') && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  function followVideo(a, dy) {
    if (!a.video || !motionOK()) return;
    const v = a.video;
    if (!a.anim) {
      a.anim = v.animate([{ translate: '0 -1000px' }, { translate: '0 1000px' }], {
        duration: 2000,
        fill: 'both',
      });
      a.anim.pause();
    }
    a.offset = rubber(dy, v.clientHeight || innerHeight);
    a.anim.currentTime = 1000 + a.offset;
  }
  function rebound(a, commit) {
    if (!a.anim) return;
    a.anim.cancel();
    if (!a.video?.isConnected || !motionOK()) return;
    const y = a.offset || 0;
    const frames = commit
      ? [
          { translate: '0 ' + y + 'px' },
          { translate: '0 ' + y * 1.18 + 'px' },
          { translate: '0 0' },
        ]
      : [
          { translate: '0 ' + y + 'px' },
          { translate: '0 ' + -y * 0.065 + 'px', offset: 0.74 },
          { translate: '0 0' },
        ];
    a.video.animate(frames, { duration: commit ? 155 : 248, easing: 'cubic-bezier(.2,.75,.23,1)' });
  }
  // A nickname click toggles the real drawer. Never click to preview an
  // unconfirmed swipe: a delayed rollback can close the next real gesture.
  // Only an already-open drawer follows the finger before release.
  function movePanel(a, dx) {
    if (!motionOK() || !a || a.holdTriggered || a.comment || commentsBox) return;
    // dt-follow disables CSS transitions. Applying it as the previous
    // drawer closes can cut that transition short and lose the next click.
    if (worksChange) return;
    if (!a.slide) {
      if (Math.abs(dx) < 18) return;
      const box = sideBox(worksTab());
      if (!box || box.getBoundingClientRect().width < 150) return;
      a.slide = { box };
    }
    const { box } = a.slide;
    const width = box.getBoundingClientRect().width;
    box.style.setProperty('--dt-panel', Math.min(width - 2, Math.abs(dx)) + 'px');
    box.classList.add('dt-follow');
  }
  function settlePanel(a, commit) {
    if (!a?.slide) return false;
    const { box } = a.slide;
    a.slide = null;
    const start = getComputedStyle(box).translate;
    box.classList.remove('dt-follow');
    box.style.removeProperty('--dt-panel');
    if (commit) dismissSwipe();
    else
      box.animate([{ translate: start }, { translate: '0px' }], {
        duration: 180,
        easing: 'ease-out',
      });
    return true;
  }

  // Keep the native back/exit row reachable even before a live overlay
  // finishes mounting, including unlabeled icon-only buttons.
  function toolbarTop(top, height) {
    return Math.max(80, Math.min(height - 55, top + 80));
  }
  function liveRoom() {
    if (/^\/(?:live|webcast)(?:\/|$)/.test(location.pathname)) return true;
    const exit = find(
      '[aria-label*="退出直播"],[title*="退出直播"],[aria-label*="从直播退出"],[title*="从直播退出"],[data-e2e="live-room"],[data-e2e="live-room-close"]',
    );
    if (exit) return true;
    return [...document.querySelectorAll('iframe[src*="live.douyin.com"]')].some((frame) => {
      const r = frame.getBoundingClientRect();
      return r.width >= innerWidth * 0.5 && r.height >= innerHeight * 0.5 && visible(frame);
    });
  }
  function checkRoom() {
    const live = liveRoom();
    if (live !== host.hasAttribute('data-live')) {
      host.toggleAttribute('data-live', live);
      gestureRecorder?.write('room', { active: live });
      root.classList.toggle('dt-on', opts.on && !live);
      if (live) {
        cancelInput();
        if (guide.open) guide.close();
        if (cleanBox) clean(false);
        resetZoom();
        menu(false);
        unlock();
        tip.hidden = true;
      }
    }
    if (live) host.hidden = true;
    return live;
  }
  function layout() {
    if (document.hidden || checkRoom()) return;
    // A cached neighbouring player can remain visible. The current one may
    // also reuse its video node, so check both identity and source.
    const v = g?.speedStart || locked || zoomed || cleanBox ? activeVideo() : null;
    // Switching cards cancels a hold, but the next vertical stroke can
    // already be in progress on an edge of the outgoing video.
    if (
      g?.speedStart &&
      (g.holdTriggered || g.axis !== 'y') &&
      (g.video !== v || v?.currentSrc !== g.src)
    )
      stop(true);
    if (locked && (locked.v !== v || !ownsSpeed(locked))) unlock();
    if (zoomed && (zoomed !== v || zoomSrc !== v.currentSrc)) resetZoom();
    if (
      cleanBox &&
      (!cleanBox.isConnected ||
        !visible(cleanBox) ||
        cleanVideo.v !== v ||
        cleanVideo.src !== v.currentSrc)
    )
      clean(false);
    commentsOpen();
    syncWorks();
    const p = find(active) || find('.xgplayer') || find(list) || find('video');
    if (!p) {
      if (!host.hidden) {
        host.hidden = true;
        cancelInput();
        if (guide.open) guide.close();
        if (!panel.hidden) menu(false);
      }
      return;
    }
    if (host.hidden) host.hidden = false;
    // The feed mounts asynchronously. Retry discovery only until its first
    // page-mode control is ready, then respect manual exits across card changes.
    if (pendingWebFull && !guide.open && !g) {
      const scope = find(active) || activeVideo()?.closest('.xgplayer,.douyin-player');
      pendingWebFull = !enterWebFullscreen(scope);
    }
    const r = p.getBoundingClientRect();
    host.style.setProperty('--x', Math.max(10, Math.min(innerWidth - 306, r.left + 14)) + 'px');
    host.style.setProperty('--y', toolbarTop(r.top, innerHeight) + 'px');
  }
  setInterval(layout, 900);
  const screenSeek = installSeek(
    ui,
    activeVideo,
    () => opts.scrub && !host.hidden && !cleanBox,
    () => {
      feedTurns.cancel();
      menu(false);
      stop(true);
      block = null;
      recent = null;
    },
    trace,
    () => !!g || performance.now() - pan.time < 200,
  );
  const guide = document.createElement('dialog');
  const controlTap = installControlTap(
    () => opts.on && !host.hidden && !cleanBox && !guide.open,
    activeVideo,
    trace,
    ui,
    unlock,
    () => menu(false),
  );
  guide.id = 'guide';
  guide.setAttribute('aria-labelledby', 'guideTitle');
  buildGuide(guide, speedPercent, seekBandHeight);
  ui.append(guide);
  let pendingGuide = false,
    guideReadyAt = 0;
  function positionGuide() {
    const b = screenSeek.bounds();
    const r = (find(active) || find('.xgplayer') || find('video'))?.getBoundingClientRect();
    const top = Math.max(0, r?.top || 0);
    const v = activeVideo();
    const player = v && (v.closest('.xgplayer') || v).getBoundingClientRect();
    const real = b && b.top - top > 330 && b.bottom <= innerHeight + 1;
    const map = $('#map');
    map.classList.toggle('sample', !real);
    Object.assign(map.style, {
      left: real ? (player || b).left + 'px' : '3vw',
      width: real ? (player || b).width + 'px' : '94vw',
      top: real ? top + 'px' : '2vh',
      height: real ? b.bottom - top + 'px' : '96vh',
    });
    $('#guideTitle').textContent = real ? '手势分区指南' : '手势分区指南 · 视频示意';
  }
  function showGuide() {
    if (guide.open) return;
    pendingGuide = false;
    cancelInput();
    menu(false);
    tip.hidden = true;
    positionGuide();
    guide.showModal();
    persist({ zoneGuideSeen: true });
  }
  $('#help').onclick = showGuide;
  $('#gotIt').onclick = () => guide.close();
  guide.onclose = () => wake();
  window.addEventListener('popstate', layout);
  window.navigation?.addEventListener('currententrychange', layout);
  loadOptions({ ...defaultOptions, zoneGuideSeen: false }).then(
    (stored) => {
      opts = normalizeOptions(stored);
      pendingWebFull = opts.autoWebFull;
      pendingGuide = !stored?.zoneGuideSeen;
      render();
      wake();
      layout();
    },
    () => {
      render();
      wake();
      toast('暂时无法读取设置，已使用默认值', 1800);
    },
  );
  setInterval(() => {
    if (document.hidden) return;
    if (guide.open) {
      positionGuide();
      return;
    }
    if (!pendingGuide || host.hidden || g || cleanBox || !panel.hidden || ui.querySelector('.drag'))
      return;
    if (!guideReadyAt) guideReadyAt = performance.now();
    if (screenSeek.bounds() || performance.now() - guideReadyAt >= 2500) showGuide();
  }, 500);

  installGestureLog({
    ui,
    menu,
    toast,
    options: () => opts,
    player: () => {
      const video = activeVideo();
      return { video, card: video?.closest(active) || find(active) };
    },
    areaFor(t) {
      if (
        host.hidden ||
        guide.open ||
        t === host ||
        !t?.closest ||
        t.closest('input,textarea,select,[contenteditable=true]')
      )
        return null;
      if (t.closest('[data-e2e="video-switch-next-arrow"],[data-e2e="video-switch-prev-arrow"]'))
        return 'arrow';
      if (t.closest('.dt-works,.dt-comments,#relatedVideoCard,[data-e2e="comment-list"]'))
        return 'sidebar';
      if (t.closest(nativeTimeline)) return 'timeline';
      if (t.closest(playerControls)) return 'controls';
      if (!t.closest(area + ',' + list)) return 'outside';
      if (
        t.closest(
          'a[href^="https://live.douyin.com/"],a[href^="//live.douyin.com/"],a[href^="/live/"]',
        )
      )
        return 'live-link';
      return t.closest(exclude) ? 'excluded' : 'player';
    },
  });
  const feedTurns = createVideoTurns({
    activeVideo,
    find,
    active,
    list,
    trace,
    sendKey,
    recorder: () => gestureRecorder,
    enabled: () => opts.on && !document.hidden && !host.hidden && !guide.open,
  });
  const roll = { at: -Infinity, dy: 0, video: null };
  function resetRoll() {
    clearTimeout(roll.end);
    roll.anim?.cancel();
    Object.assign(roll, {
      anim: null,
      video: null,
      at: -Infinity,
      dy: 0,
      fired: false,
      quiet: 0,
      rising: 0,
      impulse: 0,
      period: 0,
      pulse: null,
    });
  }
  function finishVertical(d, target) {
    // Pointer/touch won. Consume any matching wheel tail but let the next
    // real contact start immediately, even within the same animation.
    fingerSwipe = null;
    resetRoll();
    const now = performance.now();
    Object.assign(roll, {
      at: now,
      firedAt: now,
      dy: d === 'next' ? 1 : -1,
      fired: true,
      released: true,
    });
    turn(d, target);
  }
  function verticalWheel(e, now, overOverlay) {
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
    const step = verticalStep(roll, e.deltaY * unit, now, opts.dist, !e.deltaMode);
    gestureRecorder?.wheel(
      e,
      step.tail
        ? overOverlay
          ? 'inertia-control'
          : 'inertia'
        : step.direction || (step.reset ? 'begin' : 'accumulate'),
      roll.dy,
    );
    if (step.tail) return true;
    clearTimeout(roll.end);
    if (step.reset) {
      rebound(roll, false);
      roll.anim = null;
      roll.video = activeVideo();
    }
    if (!g?.axis) followVideo(roll, -roll.dy);
    if (step.complete) {
      if (pan.time) resetPan(false);
      roll.released = !!(g || fingerSwipe);
      // Until this point a small wheel packet may be touch-driver noise.
      if (g) stop(true);
      fingerSwipe = null;
      rebound(roll, true);
      roll.anim = null;
      roll.video = null;
      turn(step.direction, e.target);
    } else {
      roll.end = setTimeout(() => {
        rebound(roll, false);
        roll.anim = null;
        roll.video = null;
      }, wheelIdleMs);
    }
    return true;
  }

  const pan = {};
  let speedTail = 0;
  function anchorFor(v, point) {
    return opts.scrub && !worksPanel && !commentsBox
      ? screenSeek.anchor(v, point.clientX, point.clientY)
      : null;
  }
  function horizontalMode(a, dx) {
    if (!a.anchor) return 'swipe';
    a.mode = 'seek';
    screenSeek.move(a.anchor, dx);
    return a.mode;
  }
  function speedWheel(e, now) {
    if (now < speedTail && e.deltaY < 0) {
      return true;
    }
    // Some touch drivers emit tiny wheel deltas during a stationary press.
    if (g?.speedStart && !g.moved && !g.holdTriggered && !e.deltaMode) {
      g.wheelX = (g.wheelX || 0) + e.deltaX;
      g.wheelY = (g.wheelY || 0) + e.deltaY;
      if (Math.hypot(g.wheelX, g.wheelY) < 12) return true;
    }
    if (!g?.holdTriggered) return false;
    if (e.deltaY < 0 && -e.deltaY > Math.abs(e.deltaX)) {
      lockSpeed(g);
      speedTail = now + 240;
    }
    return true;
  }
  let fingerSwipe = null;
  // A real new contact is stronger evidence than a fixed debounce window.
  // Retire the last wheel burst and any uncommitted animation at its boundary.
  function resetPan(commitSeek = true) {
    clearTimeout(pan.idle);
    if (pan.slide) settlePanel(pan, false);
    if (pan.mode === 'seek') screenSeek.end(pan.anchor, commitSeek);
    Object.assign(pan, { time: 0, mode: null, anchor: null, fired: false, quiet: 0, x: 0, y: 0 });
  }
  function finishHorizontal(d) {
    fingerSwipe = null;
    // A driver may deliver a wheel tail and a touchend after pointerup.
    // Mark this stroke consumed without blocking the next pointerdown.
    resetPan();
    resetRoll();
    const now = performance.now();
    Object.assign(pan, {
      time: now,
      firedAt: now,
      x: d === 'right' ? 1 : -1,
      fired: true,
      released: true,
    });
  }
  function cancelInput() {
    feedTurns.cancel();
    cancelWorksChange();
    openedBy = null;
    controlTap.reset();
    stop(true);
    resetPan(false);
    resetRoll();
    fingerSwipe = pinching = recent = block = null;
    speedTail = multiUntil = 0;
    screenSeek.cancel();
  }
  function gestureTarget(t) {
    if (!t?.closest || t === host || t.closest('input,textarea,[contenteditable=true]'))
      return false;
    if (inWorks(t) || onComment(t)) return true;
    if (t.closest(exclude)) return false;
    const node = t.closest(area);
    return node && node.getBoundingClientRect().width > 210;
  }
  function otherAxisTail(stream, at, now, delta) {
    if (!stream.fired || now - at >= wheelIdleMs) return false;
    return now - stream.firedAt < (stream.released ? wheelTailMs : 100) || Math.abs(delta) < 18;
  }
  const wheelFields =
    'input,textarea,select,[contenteditable=true],[role=slider],[role=dialog],#relatedVideoCard';
  function overWheelCard(t) {
    return (
      t !== host && t?.closest?.(area) && !t.closest(nativeTimeline) && !t.closest(wheelFields)
    );
  }
  // Some previews use a card-sized link for entering a room. Only accept
  // vertical scrolling on that surface. Taps and small controls stay native.
  function feedCover(t) {
    const cover = t.closest('a,button,[role=button]');
    const card =
      cover && t.closest('[data-e2e="feed-active-video"],[data-e2e="feed-item"],.dySwiperSlide');
    if (!card) return false;
    const r = cover.getBoundingClientRect();
    const bounds = card.getBoundingClientRect();
    return (
      r.width >= Math.max(210, bounds.width / 2) && r.height >= Math.max(160, bounds.height / 2)
    );
  }
  // During a card change the same wheel stroke can land on the timeline,
  // bottom bar or bare feed. Letting those packets reach the page can turn
  // a second video. Never extend the time window from an intercepted echo.
  function wheelEcho(e, now) {
    if (
      !roll.fired ||
      now - roll.firedAt > wheelTailMs ||
      now - roll.at > 80 ||
      e.deltaY * roll.dy <= 0 ||
      Math.abs(e.deltaY) < Math.abs(e.deltaX)
    )
      return false;
    const t = e.target;
    if (
      t === host ||
      !t?.closest?.(area + ',' + list) ||
      t.closest(wheelFields + ',' + playerPopups) ||
      onComment(t) ||
      inWorks(t)
    )
      return false;
    gestureRecorder?.wheel(e, 'inertia-control');
    return true;
  }
  routeGesture = (e) => {
    if (host.hidden) return false;
    if (guide.open) return e.type === 'wheel';
    // Leave fresh interactions on native controls to the player.
    if (
      !g &&
      !pinching &&
      (e.type === 'touchstart' || e.type === 'wheel') &&
      e.target?.closest?.(playerControls)
    )
      return e.type === 'wheel' && opts.on && !e.ctrlKey && wheelEcho(e, performance.now());
    if (opts.on && multi(e)) return true;
    if (!opts.on || e.ctrlKey) return false;
    const now = performance.now();
    if (e.type === 'wheel') {
      if (speedWheel(e, now)) {
        gestureRecorder?.wheel(e, 'hold');
        return true;
      }
      const eligible = gestureTarget(e.target);
      const vertical = Math.abs(e.deltaY) > Math.abs(e.deltaX) * 1.25;
      // Once a vertical stroke has turned a video, its fading diagonal
      // samples must not start a second, native scroll on the new card.
      if (
        !vertical &&
        roll.fired &&
        e.deltaY * roll.dy > 0 &&
        Math.abs(e.deltaY) * 1.25 >= Math.abs(e.deltaX) &&
        now - roll.at <= wheelIdleMs &&
        pan.mode !== 'seek' &&
        overWheelCard(e.target) &&
        !onComment(e.target) &&
        !inWorks(e.target)
      ) {
        // Keep measuring cadence so the next contact can be recognized
        // even if the entire preceding tail was diagonal.
        roll.period = wheelPeriod(roll.period, now - roll.at);
        roll.at = now;
        gestureRecorder?.wheel(e, eligible ? 'inertia' : 'inertia-control');
        return true;
      }
      // A new card can put a link or button under an active scroll. Keep
      // classifying that stream, including new strokes over the overlay.
      // A full-card preview can also receive the first scroll after a pause.
      const overOverlay =
        vertical &&
        !eligible &&
        overWheelCard(e.target) &&
        (now - roll.at <= (roll.fired ? wheelTailMs : wheelIdleMs) || feedCover(e.target));
      if (!eligible && !overOverlay && !(pan.mode === 'seek' && now - pan.time < 200)) {
        if (wheelEcho(e, now)) return true;
        gestureRecorder?.wheel(e, 'excluded');
        return false;
      }
      if (vertical) {
        if (onComment(e.target) || inWorks(e.target) || e.target.closest('[data-e2e*="comment"]')) {
          gestureRecorder?.wheel(e, 'sidebar');
          return false;
        }
        if (
          (g?.axis === 'x' && now - (g.sampleAt ?? g.start) < 400) ||
          (fingerSwipe?.horizontal && now - fingerSwipe.sampleAt < 400) ||
          otherAxisTail(pan, pan.time, now, e.deltaY) ||
          (pan.mode === 'seek' && now - pan.time < wheelIdleMs)
        ) {
          gestureRecorder?.wheel(e, pan.mode === 'seek' ? 'seek' : 'horizontal-priority');
          return true;
        }
        return verticalWheel(e, now, overOverlay);
      }
      if (!e.deltaX) return false;
      if (g?.axis === 'y' || fingerSwipe?.vertical || otherAxisTail(roll, roll.at, now, e.deltaX))
        return true;
      if (startsPan(pan, e, now)) {
        resetPan();
        pan.anchor = g ? g.anchor : opts.scrub ? anchorFor(activeVideo(), e) : null;
        pan.mode = null;
      }
      const d = panDirection(pan, e, now, opts.dist * 0.6);
      gestureRecorder?.wheel(
        e,
        pan.anchor ? 'seek' : d === null ? 'ambiguous' : 'horizontal',
        pan.x,
      );
      if (d === null) return false;
      if (pan.anchor) {
        pan.mode = 'seek';
        pan.fired = false;
        if (g) stop(true);
        screenSeek.move(pan.anchor, -pan.x);
        clearTimeout(pan.idle);
        pan.idle = setTimeout(() => {
          screenSeek.end(pan.anchor);
          pan.time = 0;
          pan.mode = null;
        }, 200);
        return true;
      }
      // Small deltas often arrive between pointerdown and the final
      // pointermove. Do not cancel that stroke unless the wheel actually wins.
      if (!d) {
        if (!pan.fired && !g && !fingerSwipe && worksPanel) {
          movePanel(pan, -pan.x);
          clearTimeout(pan.idle);
          pan.idle = setTimeout(() => settlePanel(pan, false), wheelIdleMs);
        }
        return true;
      }
      pan.released = !!(g || fingerSwipe);
      resetRoll();
      fingerSwipe = null;
      clearTimeout(pan.idle);
      trace('横向滚动', d === 'right' ? '左滑' : '右滑');
      const owner = g?.slide ? g : pan;
      const settled = owner.slide && settlePanel(owner, true);
      if (g) stop(true);
      if (!settled) turn(d, e.target);
      return true;
    }
    if (e.type === 'touchstart') {
      const p = e.touches[0];
      const eligible = e.touches.length === 1 && gestureTarget(e.target);
      if (eligible) {
        if (pan.time) resetPan();
        resetRoll();
      }
      fingerSwipe = eligible
        ? {
            anchor: g ? g.anchor : opts.scrub ? anchorFor(activeVideo(), p) : null,
            t: e.target,
            id: p.identifier,
            x: p.clientX,
            y: p.clientY,
            start: now,
          }
        : null;
      return false;
    }
    const f = fingerSwipe;
    if (!f) return false;
    if (e.type === 'touchcancel') {
      if (f.mode === 'seek') screenSeek.end(f.anchor, false);
      fingerSwipe = null;
      return false;
    }
    let pt = [...e.changedTouches].find((p) => p.identifier === f.id);
    if (!pt) return false;
    // Some drivers report the initial coordinate again at lift. Use only
    // the latest move, so deliberately sliding back still cancels a swipe.
    if (e.type === 'touchmove') {
      f.sample = pt;
      f.sampleAt = now;
    } else if (f.sample && now - f.sampleAt < 120 && pt.clientX === f.x && pt.clientY === f.y) {
      pt = f.sample;
    }
    const dx = pt.clientX - f.x,
      dy = pt.clientY - f.y;
    const horizontal = Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.12;
    if (e.type === 'touchmove') {
      if (g?.holdTriggered) {
        checkLock(g, pt);
        return false;
      }
      f.horizontal = horizontal;
      f.vertical = Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx) * 1.12;
      if (g?.axis === 'x' || g?.slide) return false;
      if (!g && horizontal && horizontalMode(f, dx) === 'seek') return true;
      if (horizontal && !g?.holdTriggered && e.cancelable) e.preventDefault();
      return false;
    }
    fingerSwipe = null;
    if (f.anchor && !g?.holdTriggered && (f.mode === 'seek' || g?.mode === 'seek' || horizontal)) {
      if (g?.anchor) {
        g.cx = pt.clientX;
        g.cy = pt.clientY;
        g.moved = true;
        horizontalMode(g, dx);
        stop(false);
      } else {
        horizontalMode(f, dx);
        screenSeek.end(f.anchor);
      }
      return true;
    }
    // Touch-only drivers and cancelled pointer streams can skip pointerup.
    if (
      Math.abs(dy) > Math.abs(dx) &&
      !g?.holdTriggered &&
      !g?.drawer &&
      !g?.slide &&
      !g?.mode &&
      !onComment(f.t) &&
      !inWorks(f.t)
    ) {
      const vertical = swipe(dx, dy, now - f.start, opts.dist);
      gestureRecorder?.write('decision', {
        via: 'touch',
        dx: Math.round(dx),
        dy: Math.round(dy),
        dt: Math.round(now - f.start),
        result: vertical || 'below-threshold',
      });
      if (vertical) {
        if (g) stop(true);
        finishVertical(vertical, f.t);
        return true;
      }
    }
    const d = swipe(dx, dy, now - f.start, opts.dist * 0.8);
    if (!horizontal || !d || g?.holdTriggered) return false;
    const settled = g?.slide && settlePanel(g, true);
    if (g) stop(true);
    finishHorizontal(d);
    if (settled) return true;
    trace('触屏', dx < 0 ? '左滑' : '右滑');
    turn(d, f.t);
    return true;
  };

  function turn(dir, t) {
    const vert = dir === 'prev' || dir === 'next';
    if (vert) {
      cancelWorksChange();
      openedBy = null;
      resetZoom();
      if (cleanBox) clean(false);
      return feedTurns.request(dir, t);
    } else {
      feedTurns.cancel();
      // Classify the drawer once for all three input paths. A nickname click
      // toggles the site panel, so never repeat this decision in the caller.
      if (commentGesture(dir) || dismissSwipe() || inWorks(t)) return;
      const scope = t.closest(active + ', [data-e2e="feed-item"]') || t.closest('.xgplayer');
      const photos = scope?.querySelector('img[src*="aweme-images"],img[src*="aweme_images"]');
      if (!photos) return showWorks(t);
    }
    sendKey(dir, t);
  }
  function sendKey(dir, t) {
    if (t.isConnected === false) t = find(active) || activeVideo() || document;
    const [key, num] = {
      prev: ['ArrowUp', 38],
      next: ['ArrowDown', 40],
      right: ['ArrowRight', 39],
      left: ['ArrowLeft', 37],
    }[dir];
    for (const type of ['keydown', 'keyup'])
      t.dispatchEvent(
        new KeyboardEvent(type, {
          key,
          code: key,
          keyCode: num,
          which: num,
          bubbles: true,
          cancelable: true,
        }),
      );
  }
  let recent = null;
  function listenPress(type, handler) {
    pressHandlers[type] = handler;
  }
  function reportPress(a, status) {
    trace(
      a.secondary ? '右键' : '按压',
      status + ' ' + Math.round(performance.now() - a.start) + 'ms',
    );
  }
  function armPress(a) {
    a.src = a.video.currentSrc;
    reportPress(a, '开始');
    a.timer = setTimeout(() => startFast(a), a.delay ?? holdMs);
  }
  // Mac touch drivers can withhold the mouse button until native long-click
  // recognition. Estimate this invisible time only for secondary-only input.
  // Leave a short debounce window for brief secondary clicks.
  function secondaryDelay(e) {
    return /^Mac/.test(globalThis.navigator?.platform) &&
      e.button === 2 &&
      !e.ctrlKey &&
      e.pointerType !== 'touch'
      ? Math.max(100, holdMs - 750)
      : holdMs;
  }
  function speedStart(v, x, y) {
    const rect = (v.closest('.xgplayer') || v).getBoundingClientRect();
    const track = screenSeek.bounds();
    if (y < Math.max(0, rect.top) || y >= (track ? track.top - seekBandHeight : rect.bottom - 47))
      return false;
    const offset = x - rect.left;
    const side = (rect.width * speedPercent) / 100;
    return offset >= 0 && offset <= rect.width && (offset <= side || offset >= rect.width - side);
  }
  const holdSlop = 26;
  function checkLock(a, point) {
    if (!a.boost || a.pinned) return;
    const dy = point.clientY - a.fastY;
    if (dy >= 32 && dy > Math.abs(point.clientX - a.fastX)) lockSpeed(a);
  }
  function startFast(a) {
    if (a && g === a && a.video?.paused) reportPress(a, '视频暂停');
    if (
      !a ||
      g !== a ||
      !opts.on ||
      !a.speedStart ||
      a.holdTriggered ||
      a.moved ||
      !opts.speed ||
      !a.video ||
      a.video.paused ||
      !a.video.isConnected ||
      a.video.currentSrc !== a.src ||
      a.video !== activeVideo()
    )
      return;
    if (a.kind === 'touch') fingerSwipe = null;
    // Consume this press through release, including any trailing drag or wheel.
    if (locked && (locked.v !== a.video || !ownsSpeed(locked))) unlock();
    a.holdTriggered = true;
    if (locked) {
      unlock();
      a.restored = true;
      reportPress(a, '解锁');
      toast('已恢复原速');
      return;
    }
    reportPress(a, opts.rate + '×');
    a.fastX = a.cx;
    a.fastY = a.cy;
    a.boost = applySpeed(a.video, opts.rate);
    toast('快进  ' + opts.rate + '× · 下滑锁定', 60000);
  }
  function nearPress(a, e) {
    return a && Math.hypot(a.x - e.clientX, a.y - e.clientY) < 38;
  }
  function pressAt(t, point) {
    const { clientX: x, clientY: y, pointerId: id, pointerType: kind } = point;
    return { t, x, y, cx: x, cy: y, id, kind, start: performance.now() };
  }
  // A photo carousel is a valid swipe target even without a video.
  function playerAt(t, y) {
    if (!t?.closest || t === host || t.closest(exclude)) return null;
    const node = t.closest(area);
    if (!node) return null;
    const r = node.getBoundingClientRect();
    if (r.width < 210 || r.height < 185 || y > r.bottom - 47) return null;
    for (let n = t; n && n !== node; n = n.parentElement) {
      if (n.scrollHeight > n.clientHeight + 5 && /auto|scroll/.test(getComputedStyle(n).overflowY))
        return null;
    }
    if (node.matches('video')) return { video: node };
    let video = playing(node);
    if (!video) {
      const parent = t.closest(active + ',.xgplayer');
      if (parent && parent !== node) video = playing(parent);
    }
    return { video };
  }
  // Only a continuous press can establish the hold duration. A context
  // menu event alone is not evidence that a finger is still down.
  guardHoldMenu = (e) => {
    if (host.hidden || e.shiftKey || !opts.speed || !opts.on) return false;
    const up = e.type === 'pointerup' || e.type === 'mouseup';
    if (g?.video) {
      if (up && (g.secondary || (g.id === e.pointerId && e.buttons === 0))) {
        if (g.holdTriggered) checkLock(g, e);
        stop(true);
      }
      return true;
    }
    if (recent && performance.now() < recent.until && nearPress(recent, e)) return true;
    const video = playerAt(e.target, e.clientY)?.video;
    if (!video) return false;
    if (
      !g &&
      (e.type === 'pointerdown' || e.type === 'mousedown') &&
      speedStart(video, e.clientX, e.clientY)
    ) {
      const a = (g = {
        ...pressAt(e.target, e),
        video,
        secondary: true,
        delay: secondaryDelay(e),
        speedStart: true,
      });
      armPress(a);
    }
    return true;
  };
  function stop(cancel) {
    if (!g) return;
    const a = g;
    g = null;
    if (a.speedStart)
      reportPress(
        a,
        a.restored
          ? '恢复'
          : a.pinned
            ? '锁定'
            : a.holdTriggered
              ? '松开'
              : a.moved
                ? '移动'
                : cancel
                  ? '中断'
                  : '释放',
      );
    clearTimeout(a.timer);
    if (a.captureTimer) clearTimeout(a.captureTimer);
    if (a.holdTriggered || (!a.moved && a.video && performance.now() - a.start > 125)) {
      recent = { x: a.x, y: a.y, until: performance.now() + 650 };
    }
    if (a.boost && !a.pinned) {
      restoreSpeed(a.boost);
      tip.hidden = true;
    }
    if (a.moved || a.holdTriggered) {
      block = { x: a.cx, y: a.cy, until: performance.now() + 430 };
      const dx = a.cx - a.x,
        dy = a.cy - a.y;
      if (a.mode === 'seek') {
        screenSeek.end(a.anchor, !cancel);
        fingerSwipe = null;
        return;
      }
      const velocity = performance.now() - a.sampleAt < 120 ? a.velocity : 0;
      const d = flick(
        dx,
        dy,
        performance.now() - a.start,
        opts.dist * (Math.abs(dx) > Math.abs(dy) ? 0.78 : 1),
        velocity,
      );
      gestureRecorder?.write('decision', {
        via: 'pointer',
        dx: Math.round(dx),
        dy: Math.round(dy),
        dt: Math.round(performance.now() - a.start),
        result: a.holdTriggered
          ? 'hold'
          : cancel
            ? 'cancel'
            : a.drawer
              ? 'sidebar'
              : d || 'below-threshold',
      });
      rebound(a, !!d && !cancel);
      const horizontal = !cancel && !a.holdTriggered && (d === 'left' || d === 'right');
      if (horizontal) finishHorizontal(d);
      if (settlePanel(a, horizontal)) {
        if (horizontal) trace('作品列表', '滑动收起');
        return;
      }
      if (!cancel && !a.holdTriggered) {
        if (a.comment) {
          if (d === 'left') closeComments();
          return;
        }
        if (a.drawer) {
          if (d === 'left' || d === 'right') {
            trace('作品列表', d === 'right' ? '左滑' : '右滑');
            dismissSwipe();
          }
        } else if (d) {
          if (d === 'left' || d === 'right')
            trace(a.kind === 'touch' ? '触屏' : '指针', d === 'right' ? '左滑' : '右滑');
          if (d === 'next' || d === 'prev') finishVertical(d, a.t);
          else turn(d, a.t);
        }
      }
    }
  }
  listenPress('pointerdown', (e) => {
    // Marking a stall must not cancel the very turn being observed.
    if (gestureRecorder && e.target === host && e.composedPath?.().includes($('#logMark'))) return;
    if (e.target === host || e.target?.closest?.(exclude)) feedTurns.cancel();
    if (host.hidden || e.target === host) return;
    if (e.button !== 0 || e.ctrlKey) return;
    recent = null;
    trace('按下', e.pointerType || '指针');
    menu(false);
    if (pan.time) resetPan();
    resetRoll();
    if (g) stop(true);
    block = null;
    const t = e.target;
    if (!opts.on || !e.isPrimary || !t.closest || pinching) return;
    if (t.closest(playerControls)) return;
    const comment = onComment(t);
    if ((comment || inWorks(t)) && !t.closest('input,textarea,[contenteditable=true]')) {
      feedTurns.cancel();
      g = { ...pressAt(t, e), comment, drawer: true };
      return;
    }
    const player = playerAt(t, e.clientY);
    if (!player) return;
    const { video } = player;
    const a = (g = {
      ...pressAt(t, e),
      anchor: opts.scrub ? anchorFor(video, e) : null,
      video,
    });
    if (!video) trace('按下', '未找到视频');
    if (opts.speed && video) {
      a.speedStart = !a.anchor && speedStart(video, a.x, a.y);
      if (a.speedStart) armPress(a);
      else trace('按下', a.anchor ? '进度区' : '非两侧');
      if (e.pointerType === 'touch')
        try {
          t.setPointerCapture(e.pointerId);
        } catch {}
    }
  });
  // Keep the touch end available even when a native long press cancels the pointer.
  // Only retain a cancelled pointer while a matching touch is still live.
  function hasFinger(a) {
    return a?.finger != null && a.speedStart && (!a.moved || a.holdTriggered);
  }
  listenPress('touchstart', (e) => {
    if (host.hidden || !opts.on || !opts.speed || e.touches.length !== 1 || pinching) return;
    const pt = e.touches[0];
    if (!g) {
      // Some touchscreen drivers deliver only TouchEvents.
      if (onComment(e.target) || inWorks(e.target)) return;
      const x = pt.clientX,
        y = pt.clientY;
      const video = playerAt(e.target, y)?.video;
      if (!video || !speedStart(video, x, y)) return;
      const a = (g = {
        ...pressAt(e.target, pt),
        video,
        kind: 'touch',
        touchOnly: true,
        speedStart: true,
      });
      armPress(a);
    }
    if (g.speedStart && nearPress(g, pt)) g.finger = pt.identifier;
  });
  listenPress('touchmove', (e) => {
    if (!hasFinger(g)) return;
    const pt = [...e.changedTouches].find((t) => t.identifier === g.finger);
    if (!pt) return;
    if (g.touchOnly || g.holdTriggered) {
      g.cx = pt.clientX;
      g.cy = pt.clientY;
    }
    if (g.holdTriggered) {
      checkLock(g, pt);
      if (e.cancelable) e.preventDefault();
    } else if (Math.hypot(pt.clientX - g.x, pt.clientY - g.y) >= holdSlop) {
      clearTimeout(g.timer);
      reportPress(g, '触摸移动');
      g.speedStart = false;
      if (g.touchOnly) stop(true);
    }
  });
  function releaseFinger(e) {
    if (!hasFinger(g)) return;
    const pt = [...e.changedTouches].find((t) => t.identifier === g.finger);
    if (!pt) return;
    if (g.holdTriggered && e.type !== 'touchcancel') {
      checkLock(g, pt);
      if (e.cancelable) e.preventDefault();
    }
    stop(true);
  }
  listenPress('touchend', releaseFinger);
  listenPress('touchcancel', releaseFinger);
  listenPress('pointermove', (e) => {
    if (!g || g.id !== e.pointerId) return;
    const now = performance.now(),
      dt = Math.max(1, now - (g.sampleAt || g.start));
    if (g.speedStart && !g.moved && !g.holdTriggered && now - g.start >= (g.delay ?? holdMs))
      startFast(g);
    const vx = e.clientX - g.cx,
      vy = e.clientY - g.cy;
    g.velocity = 0.62 * ((Math.abs(vx) > Math.abs(vy) ? vx : vy) / dt) + 0.38 * (g.velocity || 0);
    g.sampleAt = now;
    const dx = (g.cx = e.clientX) - g.x,
      dy = (g.cy = e.clientY) - g.y;
    if (!g.moved && Math.hypot(dx, dy) < (g.speedStart ? holdSlop : 15)) return;
    g.moved = true;
    clearTimeout(g.timer);
    if (g.holdTriggered) {
      checkLock(g, e);
      return;
    }
    if (g.secondary) return;
    if (
      !g.axis &&
      Math.max(Math.abs(dx), Math.abs(dy)) > 1.22 * Math.min(Math.abs(dx), Math.abs(dy))
    )
      g.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    if (!g.axis || (g.drawer && g.axis === 'y')) return;
    if (e.cancelable) e.preventDefault();
    if (g.axis === 'x') {
      if (horizontalMode(g, dx) === 'swipe') movePanel(g, dx);
    } else followVideo(g, dy);
  });
  listenPress('pointerup', (e) => {
    if (g?.id === e.pointerId) {
      if (g.holdTriggered) checkLock(g, e);
      if (!g.holdTriggered && g.anchor && g.axis !== 'y' && Number.isFinite(e.clientX)) {
        const dx = e.clientX - g.x;
        if (
          g.mode === 'seek' ||
          (Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(e.clientY - g.y) * 1.22)
        ) {
          g.cx = e.clientX;
          g.cy = e.clientY;
          g.moved = true;
          horizontalMode(g, dx);
        }
      }
      // Use the final vertical sample when move events were coalesced.
      if (
        !g.holdTriggered &&
        !g.mode &&
        !g.slide &&
        Number.isFinite(e.clientY) &&
        Math.abs(e.clientY - g.y) >
          Math.max(22, Math.abs(g.cy - g.y), Math.abs(e.clientX - g.x) * 1.23)
      ) {
        g.cx = e.clientX;
        g.cy = e.clientY;
        g.moved = true;
      }
      // A short initial move can be the only one delivered before release.
      // Prefer the longer horizontal sample, just like the vertical path.
      if (
        !g.holdTriggered &&
        !g.mode &&
        Number.isFinite(e.clientX) &&
        Math.abs(e.clientX - g.x) >
          Math.max(21, Math.abs(g.cx - g.x), Math.abs(e.clientY - g.y) * 1.23)
      ) {
        g.cx = e.clientX;
        g.cy = e.clientY;
        g.moved = true;
      }
      stop(false);
    }
  });
  function pointerInterrupted(e) {
    if (!g || g.id !== e.pointerId) return;
    if (g.speedStart) reportPress(g, e.type);
    if (hasFinger(g)) {
      g.touchOnly = true;
      return;
    }
    if (e.type === 'lostpointercapture' && !g.holdTriggered && !g.secondary) {
      // A capture transfer is not a cancellation. Chrome on Mac can deliver
      // the final coordinates only on the pointerup immediately following it.
      const a = g;
      clearTimeout(a.timer);
      a.speedStart = false;
      clearTimeout(a.captureTimer);
      a.captureTimer = setTimeout(() => {
        if (g === a) stop(true);
      }, 350);
      return;
    }
    stop(true);
  }
  listenPress('pointercancel', pointerInterrupted);
  window.addEventListener('blur', cancelInput);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancelInput();
    else layout();
  });
  window.addEventListener(
    'dragstart',
    (e) => {
      if (g) e.preventDefault();
    },
    true,
  );
  listenPress('lostpointercapture', pointerInterrupted);
  window.addEventListener('pagehide', cancelInput);
  layout();
  for (const name of ['click', 'dblclick'])
    window.addEventListener(
      name,
      (e) => {
        if (host.hidden || !opts.on || e.target?.closest?.(playerControls)) return;
        if (e.isTrusted && e.target !== host && performance.now() < multiUntil) {
          e.preventDefault();
          e.stopImmediatePropagation();
          return;
        }
        if (
          e.isTrusted &&
          block &&
          performance.now() < block.until &&
          Math.hypot(block.x - e.clientX, block.y - e.clientY) < 50
        ) {
          e.preventDefault();
          e.stopImmediatePropagation();
          return;
        }
        if (
          name === 'click' &&
          e.isTrusted &&
          e.target !== host &&
          e.target.closest?.(area) &&
          !e.target.closest(
            exclude + ',[data-e2e*="icon"],[data-e2e*="author"],[data-e2e*="avatar"]',
          ) &&
          !onComment(e.target) &&
          !inWorks(e.target) &&
          closeComments()
        ) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      },
      true,
    );
})();
