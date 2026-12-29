// Run with node scripts/touch-test.cjs. Tests use trusted Chromium input,
// never synthetic DOM events or controls on a user's desktop.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { setTimeout: wait } = require('node:timers/promises');
const runBrowser = require('../tests/browser/chromium.cjs');
const { version } = require('../extension/manifest.json');
const userscript = process.argv.includes('--userscript');
const rounds = process.argv.includes('--stress') ? 4 : 1;
const mode = userscript ? 'userscript' : 'extension';
const output = path.resolve(__dirname, '../dist/touch-tests', mode);
fs.mkdirSync(output, { recursive: true });

runBrowser(
  async ({ send, evaluate, product, errors, readLog }) => {
    const report = {
      product,
      version,
      mode,
      rounds,
      started: new Date().toISOString(),
      cases: [],
      errors,
    };
    let name = 'initialization',
      finger = 0;
    const state = () => evaluate('typeof snapshot === "function" ? snapshot() : null');
    async function until(check, reason, timeout = 1800) {
      const end = Date.now() + timeout;
      do {
        const s = await state();
        if (s && check(s)) return s;
        await wait(35);
      } while (Date.now() < end);
      throw Error('Timed out waiting for ' + reason);
    }
    const center = (b) => [b.x + b.w / 2, b.y + b.h / 2];
    async function contact(type, x, y) {
      if (type === 'touchStart') finger++;
      const touchPoints =
        x === undefined ? [] : [{ x, y, id: finger, radiusX: 6, radiusY: 6, force: 0.6 }];
      await send('Input.dispatchTouchEvent', { type, touchPoints });
    }
    async function swipe(x, y, dx, dy, steps = 5, hold = 0, cancel = false) {
      await contact('touchStart', x, y);
      if (hold) await wait(hold);
      for (let n = 1; n <= steps; n++) {
        await wait(9);
        await contact('touchMove', x + (dx * n) / steps, y + (dy * n) / steps);
      }
      await contact(cancel ? 'touchCancel' : 'touchEnd');
    }
    async function tap(box) {
      assert(box, 'missing tap target');
      await contact('touchStart', ...center(box));
      await wait(38);
      await contact('touchEnd');
    }
    async function wheel(dx, dy, y = 387) {
      await send('Input.dispatchMouseEvent', {
        type: 'mouseWheel',
        x: 535,
        y,
        deltaX: dx,
        deltaY: dy,
      });
    }
    async function twoFingers(spread) {
      const first = ++finger,
        second = ++finger;
      const points = (dx) => [
        { id: first, x: 448 - dx, y: 386 },
        { id: second, x: 658 + dx, y: 386 },
      ];
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(0) });
      await wait(38);
      if (spread) {
        for (const dx of [12, 24, 38, 52, 64]) {
          await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(dx) });
          await wait(12);
        }
      }
      await contact('touchEnd');
    }
    async function check(title, body) {
      name = title;
      const start = Date.now();
      const before = await state();
      const expected = await body(before);
      const after = await state();
      const actions = after.actions.slice(before.actions.length).map((a) => a.type);
      assert.deepEqual(actions, expected, title);
      assert.deepEqual(errors, [], 'uncaught page or extension error');
      report.cases.push({
        title,
        ms: Date.now() - start,
        actions,
        contacts: after.trusted - before.trusted,
      });
      console.log('PASS', title);
    }
    try {
      console.log(product, mode, version);
      const first = await until(
        (s) => s.guide && s.seek && s.duration === 120 && !s.paused,
        'loaded extension, guide and local media',
        6500,
      );
      assert.equal(first.version, userscript ? 'userscript' : 'v' + version);
      await tap(first.guide);
      await until((s) => !s.guide, 'guide dismissed');
      await check('automatic webpage fullscreen, reload and manual exit', async (s) => {
        const reload = async () => {
          await evaluate('window.beforeReload=true');
          await send('Page.reload', { ignoreCache: true });
          await wait(160);
          for (let n = 0; n < 80 && (await evaluate('!!window.beforeReload')); n++) await wait(30);
          await until((t) => t.pill && !t.guide && t.seek, 'player after reload', 4500);
        };
        assert.equal(s.webPreference, 'false');
        assert.equal(s.webClicks, 0);
        await tap(s.pill);
        await tap((await until((t) => t.autoWebFull, 'page mode preference')).autoWebFull);
        const enabled = await until((t) => t.pageFull, 'enable page mode');
        assert.equal(enabled.webPreference, 'true');
        assert(!enabled.browserClicks && !enabled.systemFull);
        await reload();
        const entered = await until((t) => t.pageFull, 'late page mode button', 3200);
        assert.equal(entered.webClicks, 1);
        assert(!entered.browserClicks && !entered.systemFull);
        await evaluate("document.querySelector('.xgplayer-icon').click(); change(0)");
        await wait(1050);
        const manual = await state();
        assert.equal(manual.webClicks, 2, 'manual exit survives a player replacement');
        assert(!manual.pageFull && !manual.systemFull && !manual.browserClicks);
        await tap(manual.pill);
        await tap((await until((t) => t.autoWebFull, 'toggle page mode off')).autoWebFull);
        await until((t) => t.webPreference === 'false', 'preference off');
        await reload();
        await wait(1100);
        const off = await state();
        assert(!off.webClicks && !off.pageFull && !off.systemFull && !off.browserClicks);
        return [];
      });
      async function moreSettings() {
        await tap((await state()).pill);
        const home = await until((t) => t.more, 'compact menu');
        assert(home.autoWebFull && !home.logRecord && !home.browserFull);
        await tap(home.more);
        return until((t) => t.back && t.logRecord && t.browserFull && !t.more, 'more settings');
      }
      await check('compact menu, secondary controls and return', async () => {
        const secondary = await moreSettings();
        await tap(secondary.back);
        const home = await until((t) => t.more && !t.back, 'return to compact menu');
        await tap(home.pill);
        return [];
      });
      await check('record, mark a stall, export local JSON and clear', async (s) => {
        assert(!s.mark);
        const panel = await moreSettings();
        assert(!panel.clear && !panel.logExport);
        await tap(panel.logRecord);
        await until((t) => t.mark, 'diagnostics enabled');
        await evaluate("navigationMode='disabled'");
        await swipe(526, 432, 0, -150, 4);
        await swipe(526, 334, 0, 140, 4);
        await tap((await state()).mark);
        await until(
          (t) => !t.blocked && t.index === s.index,
          'deferred turn survives a stall marker',
        );
        await evaluate("navigationMode='normal'");
        await wheel(0, 80);
        await wheel(0, 24);
        await wait(210);
        await tap((await state()).pill);
        await tap((await until((t) => t.logRecord, 'stop recording')).logRecord);
        await until(() => readLog(), 'JSON download');
        const log = readLog();
        assert.equal(log.format, 'douslide-gestures-v1');
        assert.equal(log.version, version);
        assert.equal(log.build, mode);
        const summary = require('./analyze-gestures.cjs')(log);
        assert.equal(summary.sent, 3);
        assert.equal(summary.nearMarks[0].turns.length, 2);
        assert.equal(summary.waits['arrow-disabled'], 1);
        assert.equal(summary.problems.length, 0);
        report.diagnostics = {
          requests: summary.requests,
          outcomes: summary.outcomes,
          marks: summary.marks,
        };
        assert.equal(log.rows.filter((r) => r.type === 'mark').length, 1);
        assert(log.rows.some((r) => r.type === 'wait' && r.reason === 'arrow-disabled'));
        assert(log.rows.some((r) => r.type === 'wheel' && r.decision === 'inertia'));
        assert.equal(log.rows.filter((r) => r.type === 'result' && r.change === 'video').length, 3);
        assert(!/https?:|blob:|@手势测试|clientX|clientY/.test(JSON.stringify(log)));
        assert.equal(log.rows.at(-1).type, 'stop');
        const done = await state();
        assert(!done.mark);
        await moreSettings();
        const saved = await until((t) => t.clear && t.logExport, 'log retained');
        await tap(saved.clear);
        await until((t) => !t.clear && !t.logExport, 'log cleared');
        await tap(saved.pill);
        await wait(270);
        return ['next', 'prev', 'next'];
      });
      await check('six soft wheel swipes with a reversal', async () => {
        const expected = [];
        for (const sign of [1, -1]) {
          for (let cycle = 0; cycle < 3; cycle++) {
            for (const amount of [2, 6, 12, 19, 31, 45, 21, 8, 5, 3, 1]) {
              await wheel(0, sign * amount);
              await wait(12);
            }
            expected.push(sign > 0 ? 'next' : 'prev');
            await wait(52);
          }
        }
        await wait(260);
        return expected;
      });
      await check(
        'continue scrolling when a new card places a button under the pointer',
        async () => {
          await wheel(0, 85);
          await evaluate("document.querySelector('.xgplayer').setAttribute('role', 'button')");
          try {
            assert(
              await evaluate(`!!document.elementFromPoint(535,387).closest('[role="button"]')`),
            );
            for (const dy of [54, 30, 21, 14, 9, 5, 3, 2, 64, 35, 20, 13, 8, 5, 3, -75, -30, -16]) {
              await wait(24);
              await wheel(0, dy);
            }
          } finally {
            await evaluate("document.querySelector('.xgplayer').removeAttribute('role')");
          }
          await wait(260);
          return ['next', 'next', 'prev'];
        },
      );
      await check(
        'preview link accepts vertical scrolling and still opens the live room on tap',
        async () => {
          await evaluate(`(() => {
          const link = document.createElement('a');
          link.id = 'preview';
          link.href = 'https://live.douyin.com/offline';
          link.style.cssText = 'position:absolute;inset:0';
          link.onclick = e => {
            e.preventDefault();
            link.remove();
            const exit = document.createElement('button');
            exit.dataset.e2e = 'live-room-close';
            exit.style.cssText = 'position:fixed;left:10px;top:12px;width:110px;height:48px';
            exit.textContent = '退出直播';
            exit.onclick = () => exit.remove();
            document.body.appendChild(exit);
          };
          document.querySelector('.xgplayer').appendChild(link);
        })()`);
          await wait(300);
          assert.equal(await evaluate('document.elementFromPoint(535,387).id'), 'preview');
          await wheel(0, 75);
          await wait(350);
          await wheel(0, -80);
          await wait(350);
          await tap({ x: 510, y: 375, w: 50, h: 24 });
          await until((t) => !t.pill, 'live room hides extension');
          assert(await evaluate("!!document.querySelector('[data-e2e=live-room-close]')"));
          await wheel(0, 70);
          await tap({ x: 10, y: 12, w: 110, h: 48 });
          await until((t) => t.pill, 'native exit restores feed');
          await wheel(0, 71);
          await wait(270);
          return ['next', 'prev', 'next'];
        },
      );
      await check('one turn when wheel momentum crosses the native bottom bar', async () => {
        // Model a page that also responds to uncancelled wheel events.
        await evaluate(`window.siteScroll = e => {
          if (Math.abs(e.deltaY) > 30) change(Math.sign(e.deltaY));
        }; window.addEventListener('wheel', siteScroll)`);
        try {
          assert(await evaluate("!!document.elementFromPoint(535,800).closest('xg-controls')"));
          await wheel(0, 90);
          await wheel(0, 61, 800);
          await wait(310);
          await wheel(0, -50, 800); // after a pause the site owns this new input
          await wait(300);
        } finally {
          await evaluate("window.removeEventListener('wheel', siteScroll)");
        }
        return ['next', 'prev'];
      });
      await check('fading diagonal momentum cannot also trigger native scrolling', async () => {
        await evaluate(`window.siteScroll = e => {
          if (e.deltaY > 18) change(1);
        }; window.addEventListener('wheel', siteScroll)`);
        try {
          await wheel(5, 75);
          for (let y = 32; y >= 17; y--) await wheel(y - 3, y);
          await wait(270);
        } finally {
          await evaluate("window.removeEventListener('wheel', siteScroll)");
        }
        return ['next'];
      });
      await check('page advances while blocked, next swipe still turns only once', async () => {
        await evaluate("lockNavigation(390, 'disabled')");
        await wheel(0, 85);
        await wait(70);
        await evaluate('change(1)');
        await wait(520);
        await wheel(0, 80);
        await wheel(0, 35);
        await wait(800);
        return ['next', 'next'];
      });
      for (const mode of ['disabled', 'transition']) {
        await check('next gesture during ' + mode + ' and arrow replacement', async (s) => {
          await evaluate('navigationMode=' + JSON.stringify(mode));
          await swipe(510, 441, 0, -170, 4);
          assert((await state()).blocked);
          await swipe(510, 320, 0, 170, 4);
          await until(
            (t) => !t.blocked && t.index === s.index,
            'return to starting video after ' + mode,
          );
          await evaluate("navigationMode='normal'");
          return ['next', 'prev'];
        });
      }
      await check('late change is never retried', async (s) => {
        await evaluate("navigationMode='late'");
        await swipe(540, 440, 0, -160);
        await wait(1100);
        await evaluate("navigationMode='normal'");
        return ['next'];
      });
      await check('immediate repeat during delayed video replacement', async (s) => {
        await evaluate("navigationMode='late'");
        await swipe(510, 440, 0, -170, 4);
        await swipe(510, 440, 0, -170, 4);
        await until((t) => t.index === s.index + 2, 'two distinct advances');
        await wait(260);
        await evaluate("navigationMode='normal'");
        return ['next', 'next'];
      });
      await check(
        'second swipe while a stalled first turn finishes advances just once',
        async (s) => {
          // Hold only the first click. The second one would be accepted immediately.
          await evaluate(`card.addEventListener('click', e => {
          e.stopImmediatePropagation();
          setTimeout(() => change(1), 1000);
        }, {capture:true, once:true})`);
          await wheel(0, 80);
          await wait(850);
          assert.equal((await state()).index, s.index);
          await wheel(0, 85);
          await wait(650);
          assert.equal((await state()).index, s.index + 1);
          return ['next'];
        },
      );
      await check('one fresh swipe can recover a genuinely ignored click', async (s) => {
        await evaluate(`card.addEventListener('click', e => e.stopImmediatePropagation(),
          {capture:true, once:true})`);
        await wheel(0, -85);
        await wait(840);
        assert.equal((await state()).index, s.index);
        await wheel(0, -82);
        await until((t) => t.index === s.index - 1, 'retry after an ignored click', 650);
        await wait(360);
        return ['prev'];
      });
      await check(
        5 * rounds + ' left-open / right-close cycles during 300ms transitions',
        async () => {
          const expected = [];
          for (let i = 0; i < 5 * rounds; i++) {
            await swipe(640, 327, -238, 6);
            await until((s) => s.open && !s.busy && s.offset < 800, 'drawer open ' + i);
            expected.push('open');
            const fromDrawer = i % 2 === 0;
            await swipe(fromDrawer ? 849 : 411, 335, fromDrawer ? 176 : 234, 3);
            await until((s) => !s.open, 'close started ' + i);
            expected.push('close');
            // No artificial pause before the next stroke.
          }
          await until((s) => !s.busy && !s.open, 'drawer closed');
          return expected;
        },
      );
      await check('close from the list, immediately advance on the video', async (s) => {
        await swipe(638, 347, -245, 1);
        await until((t) => t.open && !t.busy, 'drawer open');
        const top = (await state()).scroll;
        await swipe(932, 528, 2, -178);
        await until((t) => t.scroll > top, 'native list scroll');
        await swipe(850, 335, 204, 0);
        await swipe(570, 482, 5, -215);
        await until((t) => t.index === s.index + 1 && !t.busy, 'one advance');
        return ['open', 'close', 'next'];
      });
      await check(10 * rounds + ' rapid vertical swipes with reversals', async (s) => {
        if (rounds > 1) {
          await tap((await moreSettings()).logRecord);
          await until((t) => t.mark, 'stress capture');
        }
        const expected = [];
        let index = s.index;
        const sequence = [-1, -1, -1, -1, 1, 1, 1, -1, -1, -1];
        for (let i = 0; i < sequence.length * rounds; i++) {
          const sign = sequence[i % sequence.length];
          await swipe(524, 405, 4, sign * 162, 4);
          index -= sign;
          expected.push(sign < 0 ? 'next' : 'prev');
          assert.equal((await state()).index, index, 'one video per release');
        }
        await wait(260);
        if (rounds > 1) {
          await tap((await state()).pill);
          await tap((await until((t) => t.logRecord, 'export stress log')).logRecord);
          await until(
            () => readLog()?.rows.filter((r) => r.type === 'sent').length === expected.length,
            'all stress gestures in exported log',
          );
          const capture = readLog();
          const stats = require('./analyze-gestures.cjs')(capture);
          assert.equal(stats.problems.length, 0);
          assert.equal(stats.outcomes.video, expected.length);
          assert.deepEqual(
            capture.rows.filter((r) => r.type === 'request').map((r) => r.dir),
            expected,
          );
          report.loggedTurns = stats.sent;
        }
        return expected;
      });
      await check('mixed touch and wheel echoes advance once per contact', async () => {
        for (let i = 0; i < 3; i++) {
          await swipe(540, 490, -1, -172);
          await wheel(0, 59);
          await wheel(0, 22);
          await wheel(0, 4);
        }
        await wait(250);
        return ['next', 'next', 'next'];
      });
      await check('wheel-only touchscreen, inertia and reversal', async () => {
        for (const dy of [75, 44, 22, 14, 6, 3, -68, -34, -17, -8, -4]) {
          await wheel(0, dy);
          await wait(36);
        }
        await wait(245);
        return ['next', 'prev'];
      });
      await check('aborted and diagonal gestures do not navigate', async () => {
        await swipe(600, 375, -122, 0, 4, 0, true);
        await swipe(536, 444, 3, -154, 5, 0, true);
        await swipe(523, 416, -91, -91);
        await wait(260);
        return [];
      });
      await check('absolute seek and relative adjustment remain separate', async (s) => {
        const b = s.seek,
          mid = b.y + b.h / 2;
        await swipe(b.x + 0.25 * b.w, mid, 0.35 * b.w, 0, 8);
        const t = (await state()).time;
        assert(Math.abs(t - 72) < 2, 'absolute seek to 60%, got ' + t);
        await swipe(b.x + 0.22 * b.w, b.y - 31, 0.1 * b.w, 0, 6);
        const delta = (await state()).time - t;
        assert(Math.abs(delta - 12) < 2, 'relative change of 12s, got ' + delta);
        return [];
      });
      await check('800ms hold, drag down to lock, hold again to restore', async () => {
        await swipe(102, 310, 0, 83, 5, 910);
        assert.equal((await state()).rate, 2, 'locked');
        await swipe(1070, 401, 0, 0, 0, 910);
        assert.equal((await state()).rate, 1, 'restored');
        return [];
      });
      await check('two-finger taps, pinch and zoom reset on the next video', async () => {
        await twoFingers(false);
        assert((await state()).clean, 'clean mode on');
        await twoFingers(false);
        assert(!(await state()).clean, 'clean mode off');
        await twoFingers(true);
        assert((await state()).zoom > 1.3, 'pinch zoom');
        await swipe(571, 512, 1, -180);
        await until((s) => s.zoom === 1 && !s.paused, 'new media after pinch');
        return ['next'];
      });
      await check('tap volume, then drag slider horizontally', async () => {
        const ready = await until((s) => s.volumeTarget, 'toolbar');
        await tap(ready.volumeTarget);
        const { slider } = await until((s) => s.slider, 'volume slider');
        await swipe(slider.x + 0.8 * slider.w, slider.y + slider.h / 2, -0.56 * slider.w, 0, 7);
        const s = await state();
        assert(!s.muted && s.volume > 0.14 && s.volume < 0.34, 'volume after drag ' + s.volume);
        return [];
      });
      const end = await state();
      assert(end.trusted >= 20 && end.touch >= 20, 'expected trusted pointer and touch input');
      if (!userscript) {
        name = 'reload retains log and never resumes recording';
        await tap((await moreSettings()).logRecord);
        await tap((await until((t) => t.mark, 'new capture')).mark);
        await tap((await state()).mark);
        await wait(1700);
        report.end = await state();
        report.input = await evaluate('input');
        await evaluate('window.beforeReload=true');
        await send('Page.reload', { ignoreCache: true });
        await wait(150);
        for (let n = 0; n < 100 && (await evaluate('!!window.beforeReload')); n++) await wait(30);
        const reloaded = await until((t) => t.pill && t.version === first.version, 'fresh page');
        assert(!reloaded.mark, 'logging must stay off on reload');
        await moreSettings();
        const restored = await until((t) => t.logExport, 'recover saved session');
        await tap(restored.logExport);
        await until(
          () => readLog()?.rows.filter((r) => r.type === 'mark').length === 2,
          'recover both marks',
        );
        await tap(restored.clear);
        await until((t) => !t.logExport, 'clear after reload');
        console.log('PASS', name);
        report.restoredAfterReload = true;
      }
      report.ok = true;
      console.log(
        'PASS',
        end.trusted,
        'trusted touch pointer presses,',
        end.touch,
        'touchstart events',
      );
    } catch (e) {
      report.ok = false;
      report.failure = { name, reason: e.message };
      const image = await send('Page.captureScreenshot', { format: 'png' }).catch(() => null);
      if (image)
        fs.writeFileSync(path.join(output, 'failure.png'), Buffer.from(image.data, 'base64'));
      throw e;
    } finally {
      report.end ??= await state().catch(() => null);
      report.input ??= await evaluate('typeof input !== "undefined" ? input : []').catch(() => []);
      const file = path.join(
        output,
        report.ok ? (rounds > 1 ? 'stress.json' : 'latest.json') : 'failure.json',
      );
      fs.writeFileSync(file, JSON.stringify(report, null, 2) + '\n');
      console.log('Report', file);
    }
  },
  { userscript },
).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
