// Only explicit fields leave this module. Never serialize an event, DOM node,
// media URL, page text, keyboard input, or the browser profile.
function createGestureLog({ version, build, options, player, areaFor, changed }) {
  const start = performance.now();
  const rows = [],
    contacts = new Map(),
    wheels = new WeakMap();
  let discarded = 0,
    contactId = 0,
    turnId = 0,
    pending,
    closed = false;
  const elapsed = () => Math.round(performance.now() - start);
  function write(type, fields = {}) {
    if (closed) return;
    const row = { ms: elapsed(), type, ...fields };
    if (rows.length >= 3000) {
      rows.splice(0, 150);
      discarded += 150;
    }
    rows.push(row);
    changed();
    return row;
  }
  function snapshot() {
    return {
      format: 'douslide-gestures-v1',
      version,
      build,
      durationMs: elapsed(),
      discarded,
      rows: rows.slice(),
    };
  }
  write('start', {
    dist: options.dist,
    on: options.on,
    scrub: options.scrub,
    speed: options.speed,
  });
  function input(e) {
    const type = e.type;
    if (
      !e.isTrusted ||
      !/^(wheel|pointer(down|move|up|cancel)|touch(start|move|end|cancel)|lostpointercapture)$/.test(
        type,
      )
    )
      return;
    if (type === 'wheel') {
      const zone = areaFor(e.target);
      if (!zone) return;
      const row = write('wheel', {
        zone,
        dx: Math.round(e.deltaX * 10) / 10,
        dy: Math.round(e.deltaY * 10) / 10,
        mode: e.deltaMode,
      });
      wheels.set(e, row);
      return row;
    }
    const touch = type.startsWith('touch');
    const key = touch ? 'touch' : 'pointer';
    const pt = touch ? e.changedTouches?.[0] : e;
    if (!pt) return;
    const id = touch ? pt.identifier : e.pointerId;
    if (type === 'pointerdown' || type === 'touchstart') {
      const zone = areaFor(e.target);
      contacts.delete(key);
      if (!zone) return;
      const seq = ++contactId;
      contacts.set(key, {
        id,
        seq,
        x: pt.clientX,
        y: pt.clientY,
        time: elapsed(),
        sample: -Infinity,
      });
      const device = touch
        ? 'finger'
        : ['touch', 'mouse', 'pen'].includes(e.pointerType)
          ? e.pointerType
          : 'other';
      return write(type, { seq, device, zone });
    }
    const a = contacts.get(key);
    if (!a || id !== a.id) return;
    const now = elapsed();
    if (type.endsWith('move')) {
      if (now - a.sample < 40) return;
      a.sample = now;
    } else if (type !== 'lostpointercapture') contacts.delete(key);
    if (type.endsWith('cancel') || type === 'lostpointercapture')
      return write(type, { seq: a.seq, dt: now - a.time });
    return write(type, {
      seq: a.seq,
      dt: now - a.time,
      dx: Math.round(pt.clientX - a.x),
      dy: Math.round(pt.clientY - a.y),
    });
  }
  function wheel(e, reason, total) {
    const row = wheels.get(e);
    if (!row) return;
    row.decision = reason;
    if (Number.isFinite(total)) row.sum = Math.round(total);
  }
  // Check the outcome independently of command dispatch. Compare object
  // identities locally and persist only the kind of change observed.
  function observe(id, video, card) {
    pending?.('overlap');
    const sent = elapsed(),
      src = video?.currentSrc;
    let timer,
      attempt = 0;
    const delays = [0, 80, 150, 250, 360, 460];
    function inspect(end) {
      clearTimeout(timer);
      const { video: v, card: c } = player();
      const result =
        v && video && v !== video
          ? 'video'
          : c && card && c !== card
            ? 'card'
            : v && v === video && src && v.currentSrc && v.currentSrc !== src
              ? 'source'
              : null;
      if (result || end || attempt === delays.length) {
        pending = null;
        write('result', {
          id,
          dt: elapsed() - sent,
          change: result || end || (v ? 'unchanged' : 'unknown'),
        });
      } else timer = setTimeout(inspect, delays[attempt++]);
    }
    pending = inspect;
    timer = setTimeout(inspect, delays[attempt++]);
  }
  function request(dir) {
    const id = ++turnId;
    let previousReason;
    write('request', { id, dir });
    return {
      wait(reason) {
        if (reason !== previousReason) write('wait', { id, reason });
        previousReason = reason;
      },
      drop(reason) {
        write('drop', { id, reason });
      },
      send(method, v, c) {
        if (closed) return;
        observe(id, v, c);
        write('sent', { id, method, hasVideo: !!v, paused: v?.paused, ready: v?.readyState });
      },
    };
  }
  function finish(reason) {
    pending?.('interrupted');
    write('stop', { reason });
    closed = true;
    contacts.clear();
    return snapshot();
  }
  return { input, wheel, write, request, snapshot, finish };
}

function installGestureLog({ ui, menu, toast, player, options, areaFor }) {
  const $ = (s) => ui.querySelector(s);
  const record = $('#logRecord'),
    mark = $('#logMark'),
    exportLog = $('#logExport'),
    clear = $('#logClear'),
    status = $('#logStatus');
  let saved = null,
    flushTimer,
    stopTimer,
    revision = 0,
    count = 0,
    error = false;
  function render() {
    const running = !!gestureRecorder;
    record.textContent = running ? '结束并导出日志' : '开始记录手势';
    record.setAttribute('aria-pressed', String(running));
    mark.hidden = !running;
    exportLog.hidden = running || !saved;
    clear.hidden = !running && !saved;
    clear.textContent = running ? '停止并清除' : '清除记录';
    status.textContent = error
      ? '本地保存失败，请在离开前导出'
      : running
        ? '记录中 · 已标记 ' + count + ' 次 · 5 分钟后停止'
        : saved
          ? '已保留最近一次记录 · 重新开始将替换它'
          : '只在本机记录手势和翻页结果，最长 5 分钟';
  }
  function store(log) {
    const own = ++revision;
    saved = log;
    saveGestureLog(log).then(
      () => {
        if (own === revision && error) {
          error = false;
          render();
        }
      },
      () => {
        if (own === revision) {
          error = true;
          render();
        }
      },
    );
  }
  function flush() {
    clearTimeout(flushTimer);
    flushTimer = null;
    if (gestureRecorder) store(gestureRecorder.snapshot());
  }
  function dirty() {
    if (!flushTimer) flushTimer = setTimeout(flush, 1500);
  }
  function download() {
    if (!saved) return;
    const link = document.createElement('a');
    link.download = 'douslide-gestures-' + Date.now() + '.json';
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(saved)], { type: 'application/json' }),
    );
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    toast('已请求下载手势日志');
  }
  function stop(reason) {
    if (!gestureRecorder) return;
    const data = gestureRecorder.finish(reason);
    gestureRecorder = null;
    clearTimeout(stopTimer);
    clearTimeout(flushTimer);
    flushTimer = null;
    store(reason === 'discard' ? null : data);
    render();
  }
  record.onclick = (e) => {
    if (!e.isTrusted) return;
    if (gestureRecorder) {
      stop('user');
      download();
    } else {
      count = 0;
      error = false;
      const { version, build } = gestureBuild();
      gestureRecorder = createGestureLog({
        version,
        build,
        options: options(),
        player,
        areaFor,
        changed: dirty,
      });
      flush();
      stopTimer = setTimeout(() => {
        stop('limit');
        toast('手势记录已停止，可在菜单导出', 2200);
      }, 300000);
      render();
      toast('已开始记录 · 刷不动时点「标记卡顿」', 2400);
    }
    menu(false);
  };
  mark.onclick = (e) => {
    if (!gestureRecorder || !e.isTrusted) return;
    gestureRecorder.write('mark', { number: ++count });
    render();
    toast('已标记卡顿 ' + count);
  };
  exportLog.onclick = (e) => {
    if (e.isTrusted && !gestureRecorder) download();
  };
  clear.onclick = (e) => {
    if (!e.isTrusted) return;
    if (gestureRecorder) return stop('discard');
    store(null);
    render();
  };
  window.addEventListener('pagehide', () => stop('pagehide'));
  document.addEventListener('visibilitychange', () => {
    if (!gestureRecorder) return;
    gestureRecorder.write(document.hidden ? 'hidden' : 'visible');
    if (document.hidden) flush();
  });
  render();
  readGestureLog().then(
    (log) => {
      if (!revision && log?.format === 'douslide-gestures-v1' && Array.isArray(log.rows)) {
        saved = log;
        render();
      }
    },
    () => {
      if (!revision) {
        error = true;
        render();
      }
    },
  );
}
