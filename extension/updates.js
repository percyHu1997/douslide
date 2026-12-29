// Only public release metadata is read. Never use remote code or remote link targets.
importScripts('compat.js');
const latestAPI = 'https://api.github.com/repos/percyHu1997/douslide/releases/latest';
const day = 86400000;
const versionPattern = /^(?:0|[1-9]\d{0,4})\.(?:0|[1-9]\d{0,4})\.(?:0|[1-9]\d{0,4})$/;
function validVersion(value) {
  return typeof value === 'string' && versionPattern.test(value);
}
let pending;
function newer(candidate, current) {
  const a = candidate.split('.').map(Number),
    b = current.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}
function stableRelease(data) {
  const tag = data?.tag_name;
  const version = typeof tag === 'string' && tag.startsWith('v') ? tag.slice(1) : null;
  if (
    !validVersion(version) ||
    data.draft ||
    data.prerelease ||
    !data.assets?.some((a) => a.name === 'douslide-' + version + '.zip' && a.state === 'uploaded')
  )
    throw Error('No stable package');
  return version;
}
async function check(manual) {
  const { autoUpdateCheck, releaseCache: c } = await douCall(chrome.storage.local, 'get', {
    autoUpdateCheck: true,
    releaseCache: {},
  });
  if (!manual && !autoUpdateCheck) return { disabled: true };
  const previous = validVersion(c?.version) ? c.version : undefined;
  const age = Date.now() - c?.time;
  // A corrupt cache should be repairable. A genuine offline check still
  // counts towards the daily limit, even when no prior version is known.
  if (
    !manual &&
    Number.isFinite(c?.time) &&
    age >= 0 &&
    age < day &&
    (previous || c.failed === true)
  )
    return { time: c.time, failed: c.failed === true, version: previous };
  if (!pending) {
    pending = (async () => {
      let result;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const response = await fetch(latestAPI, {
          cache: 'no-store',
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          redirect: 'error',
          signal: controller.signal,
        });
        if (!response.ok) throw Error('Release lookup failed');
        result = { time: Date.now(), version: stableRelease(await response.json()) };
      } catch {
        result = { time: Date.now(), failed: true, version: previous };
      } finally {
        clearTimeout(timer);
      }
      await douCall(chrome.storage.local, 'set', { releaseCache: result });
      return result;
    })().finally(() => {
      pending = null;
    });
  }
  return pending;
}
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id || msg?.type !== 'douslide-check') return false;
  const current = chrome.runtime.getManifest().version;
  check(msg.manual === true)
    .then((r) => reply({ ...r, available: !!r.version && newer(r.version, current) }))
    .catch(() => reply({ failed: true }));
  return true;
});
