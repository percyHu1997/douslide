const base = 'https://github.com/percyHu1997/douslide/releases';
document.querySelectorAll('.copy').forEach((b) => {
  b.onclick = async () => {
    try {
      await navigator.clipboard.writeText(b.dataset.address);
      b.querySelector('span').textContent = '已复制';
    } catch {
      window.prompt('请复制以下地址', b.dataset.address);
    }
    setTimeout(() => (b.querySelector('span').textContent = '复制'), 2000);
  };
});
// UA hints only select instructions. They cannot prove MV3 or touch support.
function recommendation(ua, mobile) {
  if (mobile || /Android|iPhone|iPad|Mobile/i.test(ua))
    return ['请在触屏电脑上打开本页安装。手机或 iPad 可复制网址发到电脑。'];
  const browsers = [
    [/Edg\//, 'Edge', 'edge://extensions/'],
    [/QQBrowser/i, 'QQ 浏览器'],
    [/Quark/i, '夸克'],
    [/2345Explorer/i, '2345'],
    [/360SE|360EE|QIHU/i, '360'],
    [/MetaSr|Sogou/i, '搜狗'],
    [/OPR\//, 'Opera'],
    [/Chrome\//, 'Chrome 或兼容浏览器', 'chrome://extensions/'],
  ];
  const match = browsers.find(([re]) => re.test(ua));
  if (!match) return ['请先确认浏览器支持本地扩展或油猴脚本。'];
  return [
    '当前可能使用 ' +
      match[1] +
      '。' +
      (match[2] ? '第 2 步可试用 ' + match[2] : '在浏览器菜单中查找扩展管理。'),
    match[2],
  ];
}
const [hint, address] = recommendation(navigator.userAgent, navigator.userAgentData?.mobile);
document.querySelector('#recommend').textContent = hint + ' 扩展和脚本只启用一个，避免重复触发。';
document
  .querySelectorAll('.copy')
  .forEach((b) => b.classList.toggle('recommended', b.dataset.address === address));
if (navigator.userAgentData?.mobile || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)) {
  const copy = document.createElement('button');
  copy.className = 'secondary';
  copy.textContent = '复制电脑安装网址';
  copy.onclick = async () => {
    const url = 'https://percyhu1997.github.io/douslide/#install';
    try {
      await navigator.clipboard.writeText(url);
      copy.textContent = '网址已复制';
    } catch {
      window.prompt('复制网址到电脑打开', url);
    }
  };
  document.querySelector('.intro .download').replaceWith(copy);
}
// Pages and Releases can deploy in either order. Never point to an older ZIP.
function compareTags(a, b) {
  const right = b.slice(1).split('.');
  const diff = a
    .slice(1)
    .split('.')
    .map((n, i) => Number(n) - Number(right[i]));
  return diff.find((n) => n !== 0) || 0;
}
const siteTag = document.querySelector('.version').textContent.trim();
fetch('https://api.github.com/repos/percyHu1997/douslide/releases?per_page=100', {
  credentials: 'omit',
  referrerPolicy: 'no-referrer',
})
  .then((r) => r.json())
  .then((data) => {
    if (!Array.isArray(data)) return;
    let downloads = 0,
      current;
    for (const release of data) {
      const tag = release.tag_name;
      if (!/^v\d+\.\d+\.\d+$/.test(tag) || release.prerelease || release.draft) continue;
      const zip = 'douslide-' + tag.slice(1) + '.zip';
      const file = release.assets?.find((a) => a.name === zip && a.state === 'uploaded');
      if (!file) continue;
      downloads += Number(file.download_count) || 0;
      if (!current || compareTags(tag, current.tag) > 0) current = { tag, zip };
    }
    if (!current) return;
    document.querySelector('#totals').textContent =
      'GitHub 发布包下载 ' + downloads.toLocaleString('zh-CN') + ' 次';
    if (compareTags(current.tag, siteTag) < 0) return;
    document.querySelectorAll('.version').forEach((el) => (el.textContent = current.tag));
    document
      .querySelectorAll('.download')
      .forEach((el) => (el.href = base + '/download/' + current.tag + '/' + current.zip));
  })
  .catch(() => {});

const aiCopy = document.querySelector('#ai-copy');
aiCopy.hidden = false;
aiCopy.onclick = async () => {
  const prompt = document.querySelector('#ai-prompt').textContent.trim();
  try {
    await navigator.clipboard.writeText(prompt);
    aiCopy.textContent = '已复制，粘贴给 AI 助手';
    setTimeout(() => (aiCopy.textContent = '复制安装指令'), 2500);
  } catch {
    window.prompt('请复制安装指令', prompt);
  }
};
