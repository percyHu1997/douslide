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
