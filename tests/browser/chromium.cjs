// One headless process per run. Parent/child CDP pipes only, no listening
// port, browser discovery, OS input, shared cookies, or persistent profile.
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: wait } = require('node:timers/promises');
const { once } = require('node:events');
const extension = path.resolve(__dirname, '../../extension');
const fixtureUrl = 'https://www.douyin.com/__douslide_offline_test__';
const fixture = fs.readFileSync(path.join(__dirname, 'feed.html')).toString('base64');

async function runBrowser(test, { userscript = false } = {}) {
  const binary =
    process.env.DOUSLIDE_TEST_BROWSER ||
    path.join(
      os.homedir(),
      'Library/Caches/douslide/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
    );
  if (!fs.existsSync(binary))
    throw Error('Set DOUSLIDE_TEST_BROWSER to Chrome for Testing. See docs/DEVELOPMENT.md.');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'douslide-test-'));
  const child = spawn(
    binary,
    [
      '--headless=new',
      '--remote-debugging-pipe',
      '--user-data-dir=' + profile,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--no-proxy-server',
      '--host-resolver-rules=MAP * ~NOTFOUND',
      '--disable-component-update',
      '--disable-sync',
      '--disable-default-apps',
      '--disable-breakpad',
      '--use-mock-keychain',
      '--password-store=basic',
      '--mute-audio',
      '--disable-gpu',
      ...(userscript
        ? ['--disable-extensions']
        : ['--disable-extensions-except=' + extension, '--load-extension=' + extension]),
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] },
  );
  let id = 0,
    stderr = '',
    buffer = '',
    session;
  const pending = new Map(),
    errors = [];
  const exited = once(child, 'close').catch(() => {});
  function rejectAll(error) {
    for (const req of pending.values()) req.reject(error);
    pending.clear();
  }
  child.on('close', () => rejectAll(Error('Headless browser exited. ' + stderr)));
  child.on('error', rejectAll);
  child.stderr.setEncoding('utf8').on('data', (s) => {
    stderr = (stderr + s).slice(-1800);
  });
  child.stdio[3].on('error', rejectAll);
  function send(method, params = {}, sessionId = session) {
    return new Promise((resolve, reject) => {
      if (child.exitCode != null || child.stdio[3].destroyed)
        return reject(Error('Browser stopped. ' + stderr));
      const n = ++id;
      const timeout = setTimeout(() => {
        pending.delete(n);
        reject(Error('Timeout ' + method + ' ' + stderr));
      }, 12000);
      pending.set(n, {
        resolve(value) {
          clearTimeout(timeout);
          resolve(value);
        },
        reject(e) {
          clearTimeout(timeout);
          reject(e);
        },
      });
      child.stdio[3].write(
        JSON.stringify({ id: n, method, params, sessionId: sessionId || undefined }) + '\0',
      );
    });
  }
  function receive(msg) {
    if (msg.id) {
      const req = pending.get(msg.id);
      if (!req) return;
      pending.delete(msg.id);
      if (msg.error) req.reject(Error(msg.error.message));
      else req.resolve(msg.result);
    } else if (msg.method === 'Fetch.requestPaused') {
      const { requestId, request } = msg.params;
      // Serve the fixture in memory at a URL matching the unmodified
      // manifest. No request is continued to the network.
      const main = request.url === fixtureUrl;
      send(
        'Fetch.fulfillRequest',
        {
          requestId,
          responseCode: main ? 200 : 204,
          responseHeaders: [{ name: 'Content-Type', value: 'text/html; charset=utf-8' }],
          body: main ? fixture : '',
        },
        msg.sessionId,
      ).catch((e) => errors.push(e.message));
    } else if (msg.method === 'Runtime.exceptionThrown') {
      const e = msg.params.exceptionDetails;
      errors.push(e.exception?.description || e.text);
    }
  }
  child.stdio[4].setEncoding('utf8').on('data', (chunk) => {
    buffer += chunk;
    let end;
    while ((end = buffer.indexOf('\0')) >= 0) {
      const line = buffer.slice(0, end);
      buffer = buffer.slice(end + 1);
      if (line) receive(JSON.parse(line));
    }
  });
  async function evaluate(expression) {
    const { result, exceptionDetails } = await send('Runtime.evaluate', {
      expression,
      returnByValue: true,
    });
    if (exceptionDetails)
      throw Error(exceptionDetails.exception?.description || exceptionDetails.text);
    return result.value;
  }
  try {
    const { product } = await send('Browser.getVersion');
    const downloads = path.join(profile, 'log-downloads');
    fs.mkdirSync(downloads);
    await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
    function readLog() {
      const file = fs
        .readdirSync(downloads)
        .filter((f) => /^douslide-gestures-\d+\.json$/.test(f))
        .sort()
        .at(-1);
      if (file) return JSON.parse(fs.readFileSync(path.join(downloads, file), 'utf8'));
    }
    const { targetInfos } = await send('Target.getTargets');
    const page =
      targetInfos.find((t) => t.type === 'page' && t.url === 'about:blank') ||
      (await send('Target.createTarget', { url: 'about:blank' }));
    ({ sessionId: session } = await send('Target.attachToTarget', {
      targetId: page.targetId,
      flatten: true,
    }));
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', {
      width: 1180,
      height: 820,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await send('Fetch.enable', { patterns: [{ urlPattern: 'http*' }] });
    if (userscript) {
      const source = fs.readFileSync(path.join(__dirname, '../../docs/douslide.user.js'), 'utf8');
      // Mimic GM preferences surviving a reload in this disposable test tab.
      const prelude = `
        function GM_getValue(k, fallback) { return JSON.parse(sessionStorage.getItem(k)) ?? fallback; }
        function GM_setValue(k, v) { sessionStorage.setItem(k, JSON.stringify(v)); }
        function GM_deleteValue(k) { sessionStorage.removeItem(k); }
        function GM_addStyle(css) {
          const style = document.createElement('style');
          style.textContent=css;
          document.head.append(style);
        }
`;
      await send('Page.addScriptToEvaluateOnNewDocument', {
        worldName: 'douslide-test-userscript',
        source: prelude + source,
      });
    }
    await send('Page.navigate', { url: fixtureUrl });
    await test({ send, evaluate, product, errors, readLog });
  } finally {
    if (child.exitCode === null) {
      send('Browser.close', {}, null).catch(() => {});
      await Promise.race([exited, wait(2000, null, { ref: false })]);
      if (child.exitCode === null && !child.signalCode) child.kill('SIGKILL');
    }
    await exited;
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
  }
}
module.exports = runBrowser;
