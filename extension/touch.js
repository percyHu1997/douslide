(() => {
  'use strict';
  const root = document.documentElement,
    active = '[data-e2e="feed-active-video"]',
    list = '[data-e2e="slideList"]';
  const area = active + ',[data-e2e="feed-item"],.xgplayer,.dySwiperSlide,video';
  const exclude =
    'button,a,input,textarea,select,[role=slider],[role=button],[contenteditable=true],xg-controls,.xgplayer-controls,.xgplayer-progress,[data-e2e*="comment"],[role=dialog] input';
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
  const host = document.createElement('div'),
    ui = host.attachShadow({ mode: 'open' });
  host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none';
  root.append(host);
  ui.innerHTML = `<style>
*{box-sizing:border-box}button,aside,output{font:500 15px/1.4 system-ui;color:white;pointer-events:auto}
button,aside,output{border:1px solid #ffffff26;background:#191b23ed;box-shadow:0 5px 22px #0002;backdrop-filter:blur(18px)}
button{min-height:44px;border-radius:22px;padding:0 15px;cursor:pointer;touch-action:manipulation}
button:hover{background:#32333d}button:active{transform:scale(.97)}
#pill,#quick,#works{color:rgba(255,255,255,.78);background:rgba(12,14,18,.47);border:1px solid #ffffff14;box-shadow:none;backdrop-filter:blur(10px);text-shadow:0 1px 3px #0007;transition:background .16s,color .16s,opacity .26s}
:host([data-idle]) :is(#pill,#quick,#works){opacity:0;pointer-events:none}
:host([data-idle]) :is(#pill,#quick,#works):focus-visible{opacity:1;pointer-events:auto}
#pill:hover,#quick:hover,#works:hover{background:rgba(12,14,18,.68);color:#fff}
#quick{margin-left:84px;font-weight:650;min-width:52px}#quick[aria-pressed=true]{background:rgba(21,49,46,.63);color:#c4e4da}
#works{margin-left:146px;font-size:14px}
#works,#quick,#pill,aside{position:absolute;left:var(--x,16px);top:var(--y,80px)}
#pill{display:flex;gap:8px;align-items:center;font-size:14px}
i{width:9px;height:9px;border-radius:50%;background:#94bbaeaa}i.off{background:#aaa}
aside{margin-top:50px;width:min(288px,90vw);border-radius:22px;padding:16px;max-height:65vh;overflow:auto}
aside button{display:flex;align-items:center;justify-content:space-between;width:100%;background:#ffffff0b;border:0;border-radius:12px;margin:5px 0;box-shadow:none}
b{color:#77e7d7;font-size:14px}p{font-size:13px;color:#c2c4ce;line-height:1.7;margin:12px 4px 4px}
output{position:absolute;left:50%;top:16%;transform:translateX(-50%);padding:10px 22px;border-radius:22px;pointer-events:none}
#pill[data-update]:after{content:"";position:absolute;right:1px;top:1px;background:#5cf4cd;height:9px;width:9px;border-radius:50%}
#pill[data-update] i{background:#5cf4cd;box-shadow:0 0 0 3px #5cf4cd42}
#getUpdate{display:block;padding:10px 8px;margin:4px;background:#74f4d21a;color:#92ffe7;border-radius:10px;font-size:14px;text-decoration:none}
#updateStatus:empty{display:none}
[hidden]{display:none!important}</style>
<button id="pill" aria-expanded="false"><i></i>抖滑</button><button id="quick" aria-label="切换 2 倍速" aria-pressed="false">2×</button>
<button id="works">作者作品</button>
<aside hidden><a hidden id="getUpdate" href="https://percyhu1997.github.io/douslide/#update" target="_blank" rel="noopener noreferrer"></a><button id="help">手势分区指南<b>›</b></button><button id="full">全屏显示<b>⛶</b></button>
<button id="clean">清屏播放<b>关</b></button><button id="zoom">画面缩放<b>1×</b></button><button id="hide">自动隐藏按钮<b></b></button><button id="on">滑动切换<b></b></button><button id="speed">两侧长按倍速<b></b></button><button id="scrub">触控进度条<b></b></button><button id="dist">滑动灵敏度<b></b></button>
<button id="checkVersion">检查更新<b id="localVersion"></b></button><button id="autoCheck">每日自动检查<b></b></button><p id="updateStatus" role="status"></p>
<p>进度条上方横拖微调 · 条上直接定位<br>左滑看作者作品 · 再左滑或右滑收起<br>上下滑切视频 · 图文左右翻页<br>两侧按住 1.5 秒进入 2×，下滑锁定 · 点 2× 恢复<br>双指轻点清屏 · 张合缩放<br>右滑或点画面收起评论<br>Shift + 右键打开原菜单</p><p id="panelState"></p><p id="lastInput">输入检测 · 等待手势</p></aside><output hidden></output>`;
  const $ = (s) => ui.querySelector(s),
    panel = $('aside'),
    pill = $('#pill'),
    tip = $('output');
  let opts = { hide: true, on: true, speed: true, scrub: true, dist: 52 },
    g = null,
    timer,
    block = null,
    last = 0;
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
    panel.hidden = !show;
    pill.setAttribute('aria-expanded', String(show));
  }
  function render() {
    root.classList.toggle('dt-on', opts.on);
    $('i').classList.toggle('off', !opts.on);
    $('#hide b').textContent = opts.hide ? '3 秒' : '关';
    $('#on b').textContent = opts.on ? '开' : '关';
    $('#speed b').textContent = opts.speed ? '2×' : '关';
    $('#scrub b').textContent = opts.scrub ? '开' : '关';
    $('#dist b').textContent = { 36: '高', 52: '标准', 80: '低' }[opts.dist];
  }
  douCall(chrome.storage.local, 'get', opts).then((o) => {
    opts = o;
    render();
    wake();
    layout();
  });
  for (const k of ['on', 'speed', 'scrub', 'dist', 'hide'])
    $('#' + k).onclick = () => {
      opts[k] = k === 'dist' ? { 36: 52, 52: 80, 80: 36 }[opts.dist] : !opts[k];
      if (chrome.runtime?.id) douCall(chrome.storage.local, 'set', opts);
      render();
      wake();
    };
  installUpdateMenu(ui, wake);
  const quick = $('#quick');
  let locked = null;
  function playing(scope = document) {
    return [...scope.querySelectorAll('video')]
      .filter(visible)
      .sort(
        (a, b) =>
          Number(a.paused) - Number(b.paused) ||
          b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight,
      )[0];
  }
  function unlock() {
    if (!locked) return;
    if (locked.v.playbackRate === 2) locked.v.playbackRate = locked.old;
    locked = null;
    quick.setAttribute('aria-pressed', 'false');
  }
  quick.onclick = () => toggleFast(playing());
  function toggleFast(v) {
    menu(false);
    if (locked) {
      unlock();
      toast('已恢复原速');
      return;
    }
    if (!v || v.paused) return toast('请先播放视频');
    locked = { v, old: v.playbackRate, src: v.currentSrc };
    v.playbackRate = 2;
    quick.setAttribute('aria-pressed', 'true');
    toast('已开启 2× · 再点恢复');
  }
  window.addEventListener('pagehide', unlock);
  pill.onclick = () => {
    menu(panel.hidden);
    if (!panel.hidden) {
      const card = find('#relatedVideoCard');
      $('#panelState').textContent = commentsOpen()
        ? '评论区已展开'
        : worksTab()
          ? '作品列表已展开'
          : card
            ? '侧栏已展开'
            : '';
    }
  };
  $('#full').onclick = async () => {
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
      if (e.key === 'Escape') {
        if (guide.open) {
          e.preventDefault();
          e.stopImmediatePropagation();
          guide.close();
          return;
        }
        if (!panel.hidden) menu(false);
        else if (zoomed) {
          resetZoom();
          $('#zoom b').textContent = '1×';
        } else if (cleanBox) clean(false);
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
    const search = scope.closest(list) || scope.parentElement || scope;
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
    closeAt = -Infinity;
  function inWorks(t) {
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
  // Each completed horizontal gesture performs only one panel transition.
  function dismissSwipe() {
    if (!worksTab()) return false;
    closeWorks();
    return true;
  }
  function closeWorks() {
    const now = performance.now();
    if (now - closeAt < 380 || !syncWorks()) return;
    closeAt = last = now;
    const nick = openedBy?.isConnected && visible(openedBy) ? openedBy : currentNick(null);
    if (nick) nick.click();
    else toast('请点作者昵称收起作品');
    setTimeout(syncWorks, 320);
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
        (exposed(n) || n.closest('.dt-follow')) &&
        /^(TA|他|她)的作品$/i.test(n.textContent.replace(/\s/g, '')) &&
        n.getAttribute('aria-selected') !== 'false',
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
    $('#works').textContent = tab ? '收起作品' : '作者作品';
    return !!tab;
  }
  function showWorks(t, want) {
    if (!want) return closeWorks();
    const open = syncWorks();
    if (open === want) return;
    const nick = currentNick(t);
    if (!nick) return toast('请在视频左下角点作者昵称');
    openedBy = nick;
    nick.click();
    setTimeout(syncWorks, 320);
  }
  $('#works').onclick = () => {
    menu(false);
    showWorks(null, !syncWorks());
  };

  // Idle controls stay reachable by touch, keyboard, or a small pointer movement.
  let idleTimer = 0,
    idle = false;
  function wake() {
    idle = false;
    host.removeAttribute('data-idle');
    clearTimeout(idleTimer);
    if (!opts.hide) return;
    idleTimer = setTimeout(() => {
      if (!panel.hidden || g || ui.querySelector('.drag') || pinching) return wake();
      idle = true;
      host.setAttribute('data-idle', '');
    }, 3000);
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
    return playing(find(active) || document) || playing();
  }
  let cleanBox = null,
    zoomed = null,
    zoom = 1,
    pinching = null,
    multiUntil = 0;
  function resetZoom() {
    zoomed?.classList.remove('dt-zoom');
    zoomed?.style.removeProperty('--dt-scale');
    zoomed?.style.removeProperty('--dt-origin');
    zoomed = null;
    zoom = 1;
  }
  function zoomTo(v, scale, x, y) {
    if (!v) return;
    if (zoomed !== v) resetZoom();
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
    zoom = Math.min(3, scale);
    v.style.setProperty('--dt-scale', zoom);
    v.classList.add('dt-zoom');
  }
  function clean(on) {
    cleanBox?.classList.remove('dt-clean');
    cleanBox = null;
    if (on) {
      const v = activeVideo();
      cleanBox = v?.closest(active + ',[data-e2e="feed-item"]') || v?.closest('.xgplayer');
      if (!cleanBox) return toast('请先打开视频');
      cleanBox.classList.add('dt-clean');
    }
    $('#clean b').textContent = cleanBox ? '开' : '关';
    if (cleanBox) {
      idle = true;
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
        exposed(n) &&
        n.textContent.includes('评论') &&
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
    lastComment = last = now;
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
    if (!a?.rate || a.pinned || locked) return;
    locked = { v: a.video, old: a.rate, src: a.video.currentSrc };
    a.pinned = true;
    quick.setAttribute('aria-pressed', 'true');
    wake();
    toast('已锁定 2× · 点 2× 恢复', 1250);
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
  function movePanel(a, dx) {
    if (!motionOK() || !a || a.rate || a.comment || commentsBox) return;
    if (!a.slide) {
      if (Math.abs(dx) < 18) return;
      const open = syncWorks();
      if (!open) {
        if (
          dx > 0 ||
          a.t
            .closest(active + ',.xgplayer')
            ?.querySelector('img[src*="aweme-images"],img[src*="aweme_images"]')
        )
          return;
        const nick = currentNick(a.t);
        if (!nick) return;
        openedBy = nick;
        nick.click();
      }
      a.slide = { open };
    }
    const slide = a.slide;
    slide.dx = dx;
    function follow() {
      if (slide.ended) return;
      const box = sideBox(worksTab());
      if (!box || box.getBoundingClientRect().width < 150) {
        if (performance.now() - a.start < 850) slide.raf = requestAnimationFrame(follow);
        return;
      }
      slide.box = box;
      const width = box.getBoundingClientRect().width;
      const x = slide.open ? Math.abs(slide.dx) : width + Math.min(0, slide.dx);
      box.style.setProperty('--dt-panel', Math.max(0, Math.min(width - 2, x)) + 'px');
      box.classList.add('dt-follow');
    }
    cancelAnimationFrame(slide.raf);
    follow();
  }
  function settlePanel(a, commit) {
    const s = a?.slide;
    if (!s) return false;
    s.ended = true;
    cancelAnimationFrame(s.raf);
    const box = s.box;
    const hide = s.open ? commit : !commit;
    if (box) {
      const start = getComputedStyle(box).translate;
      box.classList.remove('dt-follow');
      box.style.removeProperty('--dt-panel');
      if (!hide)
        box.animate([{ translate: start }, { translate: '0px' }], {
          duration: 180,
          easing: 'ease-out',
        });
    }
    last = performance.now();
    if (hide) {
      if (worksTab()) closeWorks();
      else
        setTimeout(() => {
          if (worksTab()) closeWorks();
        }, 220);
    }
    setTimeout(syncWorks, 280);
    return true;
  }

  function layout() {
    commentsOpen();
    if (zoomed && (!zoomed.isConnected || !visible(zoomed) || zoomed !== activeVideo())) {
      resetZoom();
      $('#zoom b').textContent = '1×';
    }
    if (cleanBox && (!cleanBox.isConnected || !visible(cleanBox))) clean(false);
    syncWorks();
    if (
      locked &&
      (!locked.v.isConnected ||
        !visible(locked.v) ||
        locked.v.currentSrc !== locked.src ||
        locked.v.playbackRate !== 2)
    )
      unlock();
    const p = find(active) || find('.xgplayer') || find(list) || find('video');
    host.hidden = !p;
    if (!p) return;
    const r = p.getBoundingClientRect();
    host.style.setProperty('--x', Math.max(10, Math.min(innerWidth - 306, r.left + 14)) + 'px');
    host.style.setProperty('--y', Math.max(12, Math.min(innerHeight * 0.22, r.top + 14)) + 'px');
  }
  layout();
  setInterval(layout, 900);
  const screenSeek = installSeek(
    ui,
    () => playing(find(active) || document) || playing(),
    () => opts.scrub && !host.hidden && !cleanBox,
    () => {
      menu(false);
      stop(true);
      block = null;
      recent = null;
    },
    trace,
    () => !!g || performance.now() - pan.time < 200,
  );
  const speedPercent = 20;
  const guide = document.createElement('dialog');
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
    const real = b && b.top - top > 330 && b.bottom <= innerHeight + 1;
    const map = $('#map');
    map.classList.toggle('sample', !real);
    Object.assign(map.style, {
      left: real ? b.left + 'px' : '3vw',
      width: real ? b.width + 'px' : '94vw',
      top: real ? top + 'px' : '2vh',
      height: real ? b.bottom - top + 'px' : '96vh',
    });
    $('#guideTitle').textContent = real ? '手势分区指南' : '手势分区指南 · 视频示意';
  }
  function showGuide() {
    if (guide.open) return;
    pendingGuide = false;
    stop(true);
    menu(false);
    tip.hidden = true;
    positionGuide();
    guide.showModal();
    if (chrome.runtime?.id) douCall(chrome.storage.local, 'set', { zoneGuideSeen: true });
  }
  $('#help').onclick = showGuide;
  $('#gotIt').onclick = () => guide.close();
  guide.onclose = () => wake();
  douCall(chrome.storage.local, 'get', { zoneGuideSeen: false }).then(
    (o) => (pendingGuide = !o.zoneGuideSeen),
  );
  setInterval(() => {
    if (guide.open) {
      positionGuide();
      return;
    }
    if (
      !pendingGuide ||
      document.hidden ||
      host.hidden ||
      g ||
      cleanBox ||
      !panel.hidden ||
      ui.querySelector('.drag')
    )
      return;
    if (!guideReadyAt) guideReadyAt = performance.now();
    if (screenSeek.bounds() || performance.now() - guideReadyAt >= 2500) showGuide();
  }, 500);

  const roll = { at: -Infinity, dy: 0, video: null };
  function verticalWheel(e, now) {
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
    const dy = e.deltaY * unit;
    const dt = now - roll.at;
    if (dt > 180 || (dt > 65 && roll.dy * dy < 0)) {
      rebound(roll, false);
      roll.anim = null;
      roll.dy = 0;
      roll.fired = false;
      roll.video = activeVideo();
    }
    roll.at = now;
    roll.dy += dy;
    clearTimeout(roll.end);
    roll.end = setTimeout(() => {
      rebound(roll, false);
      roll.anim = null;
      roll.at = -Infinity;
    }, 180);
    if (!roll.fired) {
      followVideo(roll, -roll.dy);
      if (
        Math.abs(roll.dy) >=
        Math.max(24, opts.dist * (Math.abs(dy) / Math.max(8, Math.min(45, dt)) > 0.6 ? 0.58 : 1))
      ) {
        roll.fired = true;
        rebound(roll, true);
        roll.anim = null;
        turn(roll.dy > 0 ? 'next' : 'prev', e.target);
      }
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
    if (now < speedTail) {
      speedTail = now + 210;
      return true;
    }
    if (!g?.rate) return false;
    if (e.deltaY < 0 && -e.deltaY > Math.abs(e.deltaX)) {
      if (g?.rate) lockSpeed(g);
      speedTail = now + 240;
    }
    return true;
  }
  let fingerSwipe = null,
    panUntil = 0;
  function gestureTarget(t) {
    if (!t?.closest || t === host || t.closest('input,textarea,[contenteditable=true]'))
      return false;
    if (inWorks(t) || onComment(t)) return true;
    if (t.closest(exclude)) return false;
    const node = t.closest(area);
    return node && node.getBoundingClientRect().width > 210;
  }
  routeGesture = (e) => {
    if (guide.open) return e.type === 'wheel';
    if (opts.on && multi(e)) return true;
    if (!opts.on || e.ctrlKey) return false;
    const now = performance.now();
    if (e.type === 'wheel') {
      if (speedWheel(e, now)) return true;
      if (!gestureTarget(e.target) && !(pan.mode === 'seek' && now - pan.time < 200)) return false;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX) * 1.25) {
        if (onComment(e.target) || inWorks(e.target) || e.target.closest('[data-e2e*="comment"]'))
          return false;
        if (g) stop(true);
        return verticalWheel(e, now);
      }
      if (!e.deltaX) return false;
      if (
        !pan.time ||
        now - pan.time > 240 ||
        (pan.fired && pan.x * e.deltaX < 0 && now - pan.time > 75)
      ) {
        if (pan.mode === 'seek') {
          clearTimeout(pan.idle);
          screenSeek.end(pan.anchor);
        }
        pan.anchor = g ? g.anchor : opts.scrub ? anchorFor(activeVideo(), e) : null;
        pan.mode = null;
      }
      const d = panDirection(pan, e, now, opts.dist * 0.6);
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
      if (g?.slide) {
        stop(false);
        pan.fired = true;
        return true;
      }
      if (g) stop(true);
      if (!d && !pan.fired && !commentsBox && (pan.x > 0 || worksPanel) && !pan.slide) {
        pan.t = e.target;
        pan.start = now;
      }
      if (!commentsBox && !pan.fired && pan.t) movePanel(pan, -pan.x);
      clearTimeout(pan.idle);
      pan.idle = setTimeout(() => {
        if (pan.slide) settlePanel(pan, false);
        pan.slide = null;
        pan.t = null;
      }, 180);
      if (d) {
        panUntil = now + 400;
        trace('横向滚动', d === 'right' ? '左滑' : '右滑');
        if (pan.slide) {
          settlePanel(pan, true);
          pan.slide = null;
          pan.t = null;
        } else if (!commentGesture(d) && !dismissSwipe() && !inWorks(e.target)) turn(d, e.target);
      }
      return true;
    }
    if (e.type === 'touchstart') {
      const p = e.touches[0];
      fingerSwipe =
        e.touches.length === 1 && gestureTarget(e.target)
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
    const pt = [...e.changedTouches].find((p) => p.identifier === f.id);
    if (!pt) return false;
    const dx = pt.clientX - f.x,
      dy = pt.clientY - f.y;
    const horizontal = Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.12;
    if (e.type === 'touchmove') {
      if (g?.rate) {
        if (dy > 42 && Math.abs(dy) > Math.abs(dx)) lockSpeed(g);
        return false;
      }
      if (g?.axis === 'x' || g?.slide || f.slide) return false;
      if (!g && horizontal && horizontalMode(f, dx) === 'seek') return true;
      if (horizontal && !g?.rate && e.cancelable) e.preventDefault();
      if (
        horizontal &&
        Math.abs(dx) > Math.max(32, opts.dist * 0.8) &&
        worksPanel &&
        !g?.rate &&
        now - last >= 280
      ) {
        if (g) stop(true);
        fingerSwipe = null;
        trace('触屏', dx < 0 ? '左滑收起' : '右滑收起');
        closeWorks();
        return true;
      }
      return false;
    }
    fingerSwipe = null;
    if (!g && f.anchor && (f.mode === 'seek' || horizontal) && horizontalMode(f, dx) === 'seek') {
      screenSeek.end(f.anchor);
      return true;
    }
    const d = swipe(dx, dy, now - f.start, opts.dist * 0.8);
    if (g?.slide) {
      stop(false);
      return true;
    }
    if (!horizontal || !d || g?.rate || now < panUntil || now - last < 280) return false;
    if (g) stop(true);
    trace('触屏', dx < 0 ? '左滑' : '右滑');
    if (!commentGesture(d) && !dismissSwipe() && !inWorks(f.t)) turn(d, f.t);
    return true;
  };

  function turn(dir, t) {
    const vert = dir === 'prev' || dir === 'next',
      now = performance.now();
    if (now - last < (vert ? 330 : 230)) return;
    if (!vert && (commentGesture(dir) || dismissSwipe())) return;
    if (vert) {
      resetZoom();
      $('#zoom b').textContent = '1×';
      if (cleanBox) clean(false);
    }
    if (!vert) {
      const scope = t.closest(active + ', [data-e2e="feed-item"]') || t.closest('.xgplayer');
      const photos = scope?.querySelector('img[src*="aweme-images"],img[src*="aweme_images"]');
      if (!photos || worksTab()) {
        last = now;
        // 'right' is the next slide key, generated by a leftward finger motion.
        return showWorks(t, dir === 'right');
      }
    }
    last = now;
    const arrow = vert && find('[data-e2e="video-switch-' + dir + '-arrow"]');
    if (arrow) {
      arrow.click();
      return;
    }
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
  const holdMs = 1500;
  function speedStart(v, x, y) {
    const rect = (v.closest('.xgplayer') || v).getBoundingClientRect();
    const track = screenSeek.bounds();
    const bounds = track || rect;
    if (y < Math.max(0, rect.top) || y >= (track ? track.top - seekBandHeight : rect.bottom - 47))
      return false;
    const offset = x - bounds.left;
    const side = (bounds.width * speedPercent) / 100;
    return (
      offset >= 0 && offset <= bounds.width && (offset <= side || offset >= bounds.width - side)
    );
  }
  function startFast(a) {
    if (
      !a ||
      g !== a ||
      !opts.on ||
      !a.speedStart ||
      a.rate ||
      a.moved ||
      !opts.speed ||
      !a.video ||
      a.video.paused ||
      !a.video.isConnected
    )
      return;
    a.rate = a.video.playbackRate;
    a.video.playbackRate = 2;
    toast('快进  2× · 下滑锁定', 60000);
  }
  function nearPress(a, e) {
    return a && Math.hypot(a.x - e.clientX, a.y - e.clientY) < 38;
  }
  // A Mac touchscreen can deliver only a secondary click, with no preceding
  // primary pointer. In that case there may be no physical release event.
  function videoAt(t, x, y) {
    if (!t?.closest || t === host || t.closest(exclude)) return null;
    const areaNode = t.closest(area);
    if (!areaNode) return null;
    const r = areaNode.getBoundingClientRect();
    if (r.width < 210 || r.height < 185 || y > r.bottom - 47) return null;
    for (let n = t; n && n !== areaNode; n = n.parentElement) {
      if (n.scrollHeight > n.clientHeight + 5 && /auto|scroll/.test(getComputedStyle(n).overflowY))
        return null;
    }
    if (areaNode.matches('video')) return areaNode;
    return playing(areaNode) || playing(t.closest(active + ',.xgplayer') || areaNode);
  }
  // Only a continuous press can establish the hold duration. A context
  // menu event alone is not evidence that a finger is still down.
  guardHoldMenu = (e) => {
    if (e.shiftKey || !opts.speed || !opts.on) return false;
    const up = e.type === 'pointerup' || e.type === 'mouseup';
    if (g?.video) {
      if (up && (g.secondary || (g.id === e.pointerId && e.buttons === 0))) stop(true);
      return true;
    }
    if (recent && performance.now() < recent.until && nearPress(recent, e)) return true;
    const video = videoAt(e.target, e.clientX, e.clientY);
    if (!video) return false;
    if (
      !g &&
      (e.type === 'pointerdown' || e.type === 'mousedown') &&
      speedStart(video, e.clientX, e.clientY)
    ) {
      const a = (g = {
        video,
        t: e.target,
        secondary: true,
        speedStart: true,
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        cx: e.clientX,
        cy: e.clientY,
        start: performance.now(),
      });
      a.timer = setTimeout(() => startFast(a), holdMs);
    }
    return true;
  };
  function stop(cancel) {
    if (!g) return;
    const a = g;
    g = null;
    clearTimeout(a.timer);
    if (a.rate || (!a.moved && a.video && performance.now() - a.start > 125)) {
      recent = { x: a.x, y: a.y, until: performance.now() + 650 };
    }
    if (a.rate && !a.pinned) {
      a.video.playbackRate = a.rate;
      tip.hidden = true;
    }
    if (a.moved || a.rate) {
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
      rebound(a, !!d && !cancel);
      if (settlePanel(a, !cancel && (d === 'left' || d === 'right'))) return;
      if (!cancel && !a.rate) {
        if (a.comment) {
          if (d === 'left') closeComments();
          return;
        }
        if (a.drawer) {
          if (d === 'left' || d === 'right') {
            trace('作品列表', d === 'right' ? '左滑' : '右滑');
            closeWorks();
          }
        } else if (d) {
          if (d === 'left' || d === 'right')
            trace(a.kind === 'touch' ? '触屏' : '指针', d === 'right' ? '左滑' : '右滑');
          turn(d, a.t);
        }
      }
    }
  }
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (e.target === host) return;
      if (e.button !== 0 || e.ctrlKey) return;
      if (e.button === 0) {
        recent = null;
      }
      menu(false);
      if (pan.mode === 'seek') {
        clearTimeout(pan.idle);
        screenSeek.end(pan.anchor);
        pan.time = 0;
        pan.mode = null;
      }
      if (g) stop(true);
      block = null;
      const t = e.target;
      if (!opts.on || !e.isPrimary || e.button !== 0 || !t.closest || pinching) return;
      if (onComment(t) && !t.closest('input,textarea,[contenteditable=true]')) {
        g = {
          t,
          comment: true,
          drawer: true,
          id: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          cx: e.clientX,
          cy: e.clientY,
          start: performance.now(),
        };
        return;
      }
      if (inWorks(t) && !t.closest('input,textarea,[contenteditable=true]')) {
        g = {
          t,
          drawer: true,
          id: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          cx: e.clientX,
          cy: e.clientY,
          start: performance.now(),
        };
        return;
      }
      if (t.closest(exclude)) return;
      const player = t.closest(area);
      if (!player) return;
      for (let n = t; n && n !== player; n = n.parentElement)
        if (
          n.scrollHeight > n.clientHeight + 5 &&
          /auto|scroll/.test(getComputedStyle(n).overflowY)
        )
          return;
      const r = player.getBoundingClientRect();
      if (r.width < 210 || r.height < 185 || e.clientY > r.bottom - 47) return;
      const video = player.matches('video')
        ? player
        : playing(player) || playing(t.closest(active + ',.xgplayer') || player);
      const a = (g = {
        anchor: opts.scrub ? anchorFor(video, e) : null,
        t,
        video,
        kind: e.pointerType,
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        cx: e.clientX,
        cy: e.clientY,
        start: performance.now(),
      });
      if (opts.speed && video) {
        a.speedStart = speedStart(video, a.x, a.y);
        if (a.speedStart) a.timer = setTimeout(() => startFast(a), holdMs);
        if (e.pointerType === 'touch')
          try {
            t.setPointerCapture(e.pointerId);
          } catch {}
      }
    },
    true,
  );
  // Keep the touch end available even when a native long press cancels the pointer.
  let finger = null;
  window.addEventListener(
    'touchstart',
    (e) => {
      if (!g?.video || !opts.speed || e.touches.length !== 1) return;
      finger = e.touches[0].identifier;
    },
    { capture: true, passive: true },
  );
  function releaseFinger(e) {
    if (finger === null || ![...e.changedTouches].some((t) => t.identifier === finger)) return;
    finger = null;
    if (g?.rate || (g?.speedStart && !g.moved)) {
      if (g.rate && e.cancelable) e.preventDefault();
      stop(true);
    }
  }
  window.addEventListener('touchend', releaseFinger, { capture: true, passive: false });
  window.addEventListener('touchcancel', releaseFinger, true);
  window.addEventListener(
    'pointermove',
    (e) => {
      if (!g || g.id !== e.pointerId) return;
      const now = performance.now(),
        dt = Math.max(1, now - (g.sampleAt || g.start));
      const vx = e.clientX - g.cx,
        vy = e.clientY - g.cy;
      g.velocity = 0.62 * ((Math.abs(vx) > Math.abs(vy) ? vx : vy) / dt) + 0.38 * (g.velocity || 0);
      g.sampleAt = now;
      const dx = (g.cx = e.clientX) - g.x,
        dy = (g.cy = e.clientY) - g.y;
      if (!g.moved && Math.hypot(dx, dy) < 15) return;
      g.moved = true;
      clearTimeout(g.timer);
      if (g.rate) {
        if (dy > 42 && Math.abs(dy) > Math.abs(dx) * 1.2) lockSpeed(g);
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
    },
    { capture: true, passive: false },
  );
  window.addEventListener(
    'pointerup',
    (e) => {
      if (g?.id === e.pointerId) {
        if (g.rate && e.clientY - g.y > 42 && e.clientY - g.y > Math.abs(e.clientX - g.x))
          lockSpeed(g);
        if (!g.rate && g.anchor && g.axis !== 'y' && Number.isFinite(e.clientX)) {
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
        if (Number.isFinite(e.clientX) && !g.moved && Math.abs(e.clientX - g.x) > 22) {
          g.cx = e.clientX;
          g.cy = e.clientY;
          g.moved = true;
        }
        stop(false);
      }
    },
    true,
  );
  window.addEventListener('pointercancel', () => stop(true), true);
  window.addEventListener('blur', () => stop(true));
  document.addEventListener('visibilitychange', () => stop(true));
  window.addEventListener(
    'dragstart',
    (e) => {
      if (g) e.preventDefault();
    },
    true,
  );
  window.addEventListener(
    'lostpointercapture',
    (e) => {
      if (g?.id === e.pointerId) stop(true);
    },
    true,
  );
  window.addEventListener('pagehide', () => stop(true));
  for (const name of ['click', 'dblclick'])
    window.addEventListener(
      name,
      (e) => {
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
