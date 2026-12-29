// Chromium forks may expose callback-only extension APIs.
function douCall(api, method, value) {
  return new Promise((resolve, reject) => {
    api[method](value, (result) => {
      const error = chrome.runtime.lastError;
      if (error) reject(new Error(error.message));
      else resolve(result);
    });
  });
}

async function loadOptions(defaults) {
  return douCall(chrome.storage.local, 'get', defaults);
}
async function saveOptions(patch) {
  return douCall(chrome.storage.local, 'set', patch);
}

function gestureBuild() {
  return { version: chrome.runtime.getManifest().version, build: 'extension' };
}
async function readGestureLog() {
  return (await loadOptions({ localGestureLog: null })).localGestureLog;
}
async function saveGestureLog(data) {
  return saveOptions({ localGestureLog: data });
}
