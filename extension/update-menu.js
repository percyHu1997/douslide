const updateLink =
  '<a hidden id="getUpdate" href="https://percyhu1997.github.io/douslide/#update" target="_blank" rel="noopener noreferrer"></a>';
const updateControls =
  '<button id="checkVersion">检查更新<b id="localVersion"></b></button><button id="autoCheck">每日自动检查<b></b></button><p id="updateStatus" role="status"></p>';

function installUpdateMenu(ui, wake) {
  const $ = (s) => ui.querySelector(s);
  const button = $('#checkVersion'),
    link = $('#getUpdate'),
    auto = $('#autoCheck'),
    status = $('#updateStatus');
  const current = chrome.runtime.getManifest().version;
  $('#localVersion').textContent = 'v' + current;
  function showAuto(on) {
    auto.setAttribute('aria-pressed', String(on));
    auto.querySelector('b').textContent = on ? '开' : '关';
  }
  let generation = 0;
  async function run(manual = false) {
    const currentRun = ++generation;
    if (!chrome.runtime?.id) {
      status.textContent = '请刷新页面后重试';
      return;
    }
    button.disabled = true;
    if (manual) status.textContent = '正在检查 GitHub 发布版本…';
    try {
      const result = await douCall(chrome.runtime, 'sendMessage', {
        type: 'douslide-check',
        manual,
      });
      if (currentRun !== generation || result.disabled) return;
      if (result.failed && manual) {
        status.textContent = '检查失败，请稍后重试';
        return;
      }
      if (!result.failed) {
        status.textContent = manual && !result.available ? '当前已是最新版本' : '';
      }
      link.hidden = !result.available;
      $('#pill').toggleAttribute('data-update', result.available);
      if (result.available) {
        link.textContent = '发现 v' + result.version + ' · 查看手动更新步骤 ↗';
        if (manual || auto.getAttribute('aria-pressed') === 'true') wake();
      }
    } catch {
      if (manual && currentRun === generation) status.textContent = '检查失败，请刷新后重试';
    } finally {
      if (currentRun === generation) button.disabled = false;
    }
  }
  button.onclick = () => run(true);
  auto.onclick = async () => {
    if (auto.disabled) return;
    const on = auto.getAttribute('aria-pressed') !== 'true';
    auto.disabled = true;
    try {
      await saveOptions({ autoUpdateCheck: on });
    } catch {
      status.textContent = '未能保存自动检查设置，请重试';
      return;
    } finally {
      auto.disabled = false;
    }
    showAuto(on);
    if (on) {
      status.textContent = '';
      run();
    } else {
      generation++;
      button.disabled = false;
      status.textContent = '已关闭自动检查，仍可手动检查';
      link.hidden = true;
      $('#pill').removeAttribute('data-update');
    }
  };
  auto.disabled = true;
  loadOptions({ autoUpdateCheck: true })
    .then(
      ({ autoUpdateCheck: on }) => {
        showAuto(on);
        // A manual check may already have started while storage was loading.
        if (on && generation === 0) run();
      },
      () => {
        status.textContent = '未能读取自动检查设置，请刷新页面重试';
      },
    )
    .finally(() => {
      auto.disabled = false;
    });
}
