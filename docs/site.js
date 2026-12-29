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
fetch('https://api.github.com/repos/percyHu1997/douslide/releases/latest', {
  credentials: 'omit',
  referrerPolicy: 'no-referrer',
})
  .then((r) => r.json())
  .then((data) => {
    const tag = data.tag_name;
    if (!/^v\d+\.\d+\.\d+$/.test(tag) || data.prerelease || data.draft) return;
    const zip = 'douslide-' + tag.slice(1) + '.zip';
    if (!data.assets?.some((a) => a.name === zip && a.state === 'uploaded')) return;
    document.querySelectorAll('.version').forEach((el) => (el.textContent = tag));
    document.querySelectorAll('.download').forEach((el) => (el.href = base + '/download/' + tag + '/' + zip));
  })
  .catch(() => {}); // The static links go to the latest release even if the API is unavailable.
