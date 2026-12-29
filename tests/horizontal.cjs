// Replay the same physical stroke through the window's pointer, touch and
// horizontal wheel routes. The nickname toggles a single works drawer.
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const read = (name) => fs.readFileSync('extension/' + name + '.js', 'utf8');
const code = read('touch');
const between = (from, to) => code.slice(code.indexOf(from), code.indexOf(to, code.indexOf(from)));
function player(delay = 0, earlyTab = false) {
  let now = 1000,
    actions = [],
    open = false,
    animatingUntil = 0,
    changing = false;
  const listeners = {},
    timers = new Map();
  const panel = {
    isConnected: true,
    textContent: 'TA 的作品',
    getAttribute: () => 'true',
    closest: (s) => (s === '.dt-works' && open ? panel : null),
    contains: (t) => t === panel,
    getAnimations: () =>
      now < animatingUntil && earlyTab
        ? [{ playState: 'running', transitionProperty: 'transform' }]
        : [],
    style: { setProperty() {}, removeProperty() {} },
    classList: { add() {}, remove() {} },
    getBoundingClientRect: () => ({ top: 20, left: 650, width: 380, height: 720 }),
    animate() {},
  };
  const video = {
    isConnected: true,
    currentSrc: 'one',
    matches: (s) => s === 'video',
    closest: (s) => (s === 'video' ? video : null),
    querySelector: () => null,
    getBoundingClientRect: () => ({ width: 1050, height: 800, top: 0, bottom: 800 }),
  };
  const nick = {
    isConnected: true,
    click() {
      if (changing) return actions.push('ignored during animation');
      changing = true;
      // The compositor may finish a frame before the site unlocks the toggle.
      animatingUntil = now + delay - 25;
      actions.push(open ? 'close' : 'open');
      if (earlyTab) open = !open;
      const finish = () => {
        if (!earlyTab) open = !open;
        changing = false;
      };
      if (!delay) finish();
      else env.setTimeout(finish, delay);
    },
  };
  const env = {
    window: {
      addEventListener(type, fn) {
        (listeners[type] ??= []).push(fn);
      },
    },
    visible: () => true,
    innerWidth: 1050,
    innerHeight: 800,
    document: {
      addEventListener() {},
      querySelectorAll: () => [panel], // collapsed panels remain mounted
      elementFromPoint: () => (open ? panel : null),
    },
    requestAnimationFrame(fn) {
      return env.setTimeout(fn, 16);
    },
    performance: { now: () => now },
    setTimeout: (fn, ms) => {
      timers.set(fn, now + ms);
      return fn;
    },
    clearTimeout: (fn) => timers.delete(fn),
    cancelAnimationFrame() {},
    getComputedStyle: () => ({ translate: '1px' }),
    motionOK: () => true,
    sideBox: (tab) => tab,
    active: 'video',
    area: 'video',
    exclude: 'button',
    playerControls: 'xg-controls',
    pinching: null,
    host: {},
    guide: {},
    menu() {},
    layout() {},
    multi: () => false,
    trace() {},
    onComment: () => false,
    commentGesture: () => false,
    commentsBox: null,
    currentNick: () => nick,
    followVideo() {},
    rebound() {},
    activeVideo: () => video,
    cleanBox: null,
    resetZoom() {},
    $: () => ({}),
    list: 'feed',
    find: (s) =>
      s.includes('video-switch-')
        ? {
            click() {
              video.currentSrc += '.';
              actions.push('vertical');
            },
          }
        : null,
    screenSeek: {
      anchor: (v, x, y) => (y >= 680 ? {} : null),
      move() {},
      end: (a, commit) => {
        if (commit) actions.push('seek');
      },
    },
    opts: { on: true, scrub: true, speed: false, dist: 52 },
  };
  vm.runInNewContext(
    [
      read('early'),
      read('gesture'),
      read('navigation'),
      'let g = null, block;',
      between('let worksPanel =', '// Idle controls'),
      between('function movePanel(', '// Keep the native back'),
      code.slice(code.indexOf('const feedTurns ='), code.lastIndexOf('})()')),
    ].join('\n'),
    env,
  );
  function wait(ms) {
    const end = now + ms;
    for (;;) {
      const next = [...timers].sort((a, b) => a[1] - b[1])[0];
      if (!next || next[1] > end) break;
      now = next[1];
      timers.delete(next[0]);
      next[0]();
    }
    now = end;
  }
  function send(type, dx = 0, dy = 0, extra = {}) {
    wait(10);
    const p = { clientX: 500 + dx, clientY: 350 + dy, identifier: 9 };
    const e = {
      ...p,
      type,
      isPrimary: true,
      button: 0,
      buttons: type === 'pointerup' ? 0 : 1,
      pointerType: 'mouse',
      pointerId: 2,
      target: video,
      touches: type === 'touchend' ? [] : [p],
      changedTouches: [p],
      deltaX: dx,
      deltaY: dy,
      deltaMode: 0,
      cancelable: true,
      preventDefault() {},
      stopImmediatePropagation() {},
      ...extra,
    };
    for (const f of listeners[type] || []) f(e);
  }
  return { send, wait, actions, video, panel, shown: () => open };
}
function verify(name, events, expected) {
  const { send, wait, actions } = player();
  for (const row of events)
    if (typeof row === 'number') wait(row);
    else send(...row);
  wait(650);
  assert.deepEqual(actions, expected, name);
  console.log('PASS ' + name);
}
const down = ['pointerdown'],
  touch = ['touchstart'],
  swipe = ['pointerup', -120];
for (const sign of [-1, 1]) {
  verify(
    'coalesced last horizontal sample ' + sign,
    [down, ['pointermove', sign * 19], ['pointerup', sign * 120]],
    ['open'],
  );
  verify(
    'capture loss before release ' + sign,
    [down, ['lostpointercapture'], ['pointerup', sign * 100]],
    ['open'],
  );
  verify(
    'new horizontal contact after vertical ' + sign,
    [down, ['pointerup', 0, -100], 60, down, ['pointerup', sign * 92]],
    ['vertical', 'open'],
  );
  verify(
    'wheel and late touch belong to one swipe ' + sign,
    [
      down,
      touch,
      ['pointermove', sign * 19],
      ['wheel', -sign * 5],
      ['wheel', -sign * 54],
      ['pointerup', sign * 92],
      430,
      ['touchend', sign * 92],
    ],
    ['open'],
  );
  verify(
    'mouse tail cannot toggle again ' + sign,
    [down, ['pointerup', sign * 92], ['wheel', -sign * 58], ['wheel', -sign * 41]],
    ['open'],
  );
}
verify(
  'distinct rapid contacts and dual releases',
  [down, touch, swipe, ['touchend', -120], 80, down, touch, ['pointerup', 115], ['touchend', 115]],
  ['open', 'close'],
);
verify(
  'short aborted swipe does not click nickname',
  [down, ['pointermove', -19], 270, ['pointerup', -19]],
  [],
);
verify('cancel never opens', [down, ['pointermove', -68], ['pointercancel']], []);
verify(
  'touch fallback survives pointercancel',
  [down, touch, ['pointermove', -23], ['pointercancel'], ['touchmove', -72], ['touchend', -93]],
  ['open'],
);
verify(
  'seek stays in the bottom strip',
  [
    ['pointerdown', 0, 355],
    ['pointermove', -21, 355],
    ['pointerup', -102, 355],
  ],
  ['seek'],
);
verify(
  'horizontal wheel noise before pointer release',
  [down, ['pointermove', 21], ['wheel', -3], ['pointerup', 92]],
  ['open'],
);
verify(
  'normal wheel inertia and second swipe',
  [['wheel', 60], ['wheel', 25], ['wheel', 6], ['wheel', 3], 350, ['wheel', -52]],
  ['open', 'close'],
);
verify(
  'vertical wheel jitter while dragging',
  [down, ['pointermove', -24], ['wheel', 0, 3], swipe],
  ['open'],
);
verify(
  'touch-only horizontal with vertical noise',
  [touch, ['touchmove', 24], ['wheel', 0, 2], ['touchend', 91]],
  ['open'],
);
verify(
  'repeated wheel-only swipe after settling',
  [['wheel', 50], 40, ['wheel', 24], 50, ['wheel', 5], 60, ['wheel', 2], 72, ['wheel', 65]],
  ['open', 'close'],
);
verify(
  'lift over the relative seek band before pointerup',
  [
    ['pointerdown', 0, 355],
    ['touchstart', 0, 355],
    ['pointermove', -21, 355],
    ['touchend', -110, 355],
    ['pointerup', -110, 355],
  ],
  ['seek'],
);
verify('late pointerup without capture expires', [down, ['lostpointercapture'], 450, swipe], []);
verify(
  'quick close with small initial movement',
  [down, swipe, 95, down, ['pointermove', -20], swipe],
  ['open', 'close'],
);
verify(
  'diagonal does not open or advance',
  [down, ['pointermove', 21, 23], ['pointerup', 84, 80]],
  [],
);

// A second stroke may start on the drawer before the next layout interval.
// Check both synchronous and asynchronously mounted site panels.
for (const deferred of [false, true]) {
  const tab = {
    classList: {
      add() {
        tab.ready = true;
      },
      remove() {
        tab.ready = false;
      },
    },
    getBoundingClientRect: () => ({ left: 720, top: 45, width: 100, height: 30 }),
    getAttribute: () => 'true',
    textContent: 'TA 的作品',
    contains: () => false,
    closest: (q) => (q === '#relatedVideoCard' || (q === '.dt-works' && tab.ready) ? tab : null),
  };
  let shown = false;
  const frames = [];
  const context = {
    activeVideo: () => null,
    trace() {},
    performance: { now: () => 2000 },
    setTimeout() {},
    requestAnimationFrame: (fn) => frames.push(fn),
    document: {
      querySelectorAll: () => (shown ? [tab] : []),
      elementFromPoint: () => (shown ? tab : null),
    },
    currentNick: () => ({
      click() {
        if (!deferred) shown = !shown;
      },
    }),
    visible: () => true,
    innerWidth: 1050,
  };
  vm.runInNewContext(between('let worksPanel =', '// Idle controls'), context);
  context.showWorks();
  if (deferred) shown = true;
  assert(context.inWorks(tab));
  assert(tab.ready);
  frames.forEach((fn) => fn());
  assert(tab.ready);
}
console.log('PASS immediate swipe on newly mounted works drawer');

// The adjacent card can have a caption closer to the historical screen
// position than the author on the current card. Prefer the current subtree.
{
  const scanned = [];
  function name(text, top) {
    return {
      nodeValue: '@' + text,
      parentElement: {
        closest: () => null,
        getBoundingClientRect: () => ({ height: 26, top, left: 44 }),
      },
    };
  }
  const own = name('current', 630),
    other = name('neighbour', 710);
  const list = { nodes: [other, own] };
  const card = {
    querySelector: () => null,
    closest: () => list,
    getBoundingClientRect: () => ({ top: 0, bottom: 800, height: 800 }),
    contains: (el) => card.nodes.some((n) => n.parentElement === el),
    nodes: [own],
  };
  const ctx = {
    active: 'active',
    list: 'feed',
    innerHeight: 800,
    innerWidth: 1200,
    NodeFilter: { SHOW_TEXT: 4 },
    visible: () => true,
    find: () => card,
    document: {
      createTreeWalker(scope) {
        scanned.push(scope);
        const it = scope.nodes.values();
        return {
          nextNode() {
            this.currentNode = it.next().value;
            return this.currentNode;
          },
        };
      },
    },
  };
  vm.runInNewContext(between('function currentNick(', 'let worksPanel ='), ctx);
  assert.equal(ctx.currentNick(null), own.parentElement);
  assert.deepEqual(scanned, [card], 'no full feed scan when the local caption is present');
  card.nodes = [];
  list.nodes = [own];
  assert.equal(
    ctx.currentNick(null),
    own.parentElement,
    'support a caption mounted beside the player',
  );
  assert.deepEqual(scanned, [card, card, list]);
  console.log('PASS active nickname lookup and sibling caption fallback');
}

// A real nickname click is a toggle, and the tab can keep its old hit
// region throughout the site's animation. No second click is accepted then.
for (const lag of [0, 210, 310]) {
  const p = player(lag);
  const expected = [];
  for (let j = 0; j < 5; j++) {
    p.send('pointerdown');
    p.send('pointerup', -110);
    p.wait(Math.max(370, lag * 2 + 50));
    assert.equal(p.shown(), true, 'opening in cycle ' + j + ' at ' + lag + 'ms');
    expected.push('open');
    const start = { target: j % 2 ? p.panel : p.video };
    p.send('pointerdown', 0, 0, start);
    p.send('pointermove', 45, 0, start);
    p.send('pointerup', 113, 0, start);
    expected.push('close');
    if (j < 4) p.wait(95);
  }
  p.wait(950);
  assert.deepEqual(p.actions, expected, 'repeat while closing at ' + lag + 'ms');
  assert(!p.shown());
  console.log('PASS repeated left/right starting on video and drawer at', lag, 'ms');
}
verify(
  'vertical after closing drawer',
  [down, swipe, 450, down, ['pointerup', 115], 65, down, ['pointerup', 0, -105]],
  ['open', 'close', 'vertical'],
);
verify(
  'two distinct vertical contacts',
  [down, ['pointerup', 0, -105], 110, down, ['pointerup', 0, -105]],
  ['vertical', 'vertical'],
);
verify(
  'wheel and release on distinct contacts',
  [
    down,
    ['wheel', 0, 57],
    ['pointerup', 0, -110],
    130,
    down,
    ['wheel', 0, 69],
    ['pointerup', 0, -108],
  ],
  ['vertical', 'vertical'],
);
verify(
  'small wheel packet before vertical lift',
  [down, ['wheel', 0, 3], ['pointerup', 0, -105]],
  ['vertical'],
);
verify('small wheel packet before horizontal lift', [down, ['wheel', 0, 3], swipe], ['open']);
verify(
  'opposite swipe immediately after inertia',
  [
    ['wheel', 62],
    90,
    ['wheel', 21],
    55,
    ['wheel', 6],
    42,
    ['wheel', -60],
    72,
    ['wheel', -27],
    55,
    ['wheel', -4],
    50,
    ['wheel', 81],
  ],
  ['open', 'close', 'open'],
);
verify(
  'vertical jitter while sliding horizontally',
  [down, ['pointermove', -43, 2], ['wheel', 0, 17], swipe],
  ['open'],
);
verify(
  'horizontal jitter while sliding vertically',
  [down, ['pointermove', 0, -55], ['wheel', 42, 0], ['pointerup', 0, -120]],
  ['vertical'],
);

verify(
  'opposite-signed wheel echo after vertical release',
  [down, ['pointerup', 0, -120], 112, ['wheel', 0, -52]],
  ['vertical'],
);
verify(
  'opposite-signed wheel echo after horizontal release',
  [down, swipe, 115, ['wheel', -52]],
  ['open'],
);
verify(
  'touch-only driver snaps back on release',
  [touch, ['touchmove', -85], ['touchend'], 140, touch, ['touchmove', 110], ['touchend']],
  ['open', 'close'],
);
verify(
  'touch-only driver snaps back after a vertical swipe',
  [touch, ['touchmove', 0, 122], ['touchend']],
  ['vertical'],
);
verify(
  'touch intentionally returns to origin',
  [touch, ['touchmove', 0, 122], ['touchmove', 0, 2], ['touchend']],
  [],
);
verify(
  'delayed close cannot reopen on a different video',
  [down, swipe, 45, down, ['pointerup', 112], 40, down, ['pointerup', 0, -120]],
  ['open', 'vertical'],
);
verify(
  'wheel-only change of axis after the drawer',
  [['wheel', 73], 80, ['wheel', 19], 70, ['wheel', 3], 85, ['wheel', 0, 94]],
  ['open', 'vertical'],
);
for (const early of [false, true]) {
  const p = player(320, early);
  p.send('pointerdown');
  p.send('pointerup', -112);
  p.wait(55);
  p.send('pointerdown');
  p.send('pointerup', 118);
  p.wait(900);
  assert.deepEqual(
    p.actions,
    ['open', 'close'],
    'wait for native animation even when tab changed early',
  );
  assert(!p.shown());
}
console.log('PASS immediate right swipe during opening, with early and late tab changes');
{
  const p = player(235);
  p.send('touchstart');
  p.send('touchend', -98);
  p.wait(70);
  p.send('touchstart');
  p.send('touchend', 98);
  p.video.currentSrc = 'two';
  p.wait(500);
  assert.deepEqual(p.actions, ['open'], 'never deliver a queued gesture to a new source');
}
console.log('PASS drawer change cancelled on video replacement');
verify(
  'a lost horizontal release cannot block later vertical wheel gestures',
  [down, touch, ['pointermove', -40], ['touchmove', -40], 700, ['wheel', 0, 80]],
  ['vertical'],
);
