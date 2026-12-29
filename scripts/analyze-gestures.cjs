// Read only the exported, local DouSlide file. No browser access required.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
function latestFile() {
  const dir = path.join(os.homedir(), 'Downloads');
  const files = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((f) => f.isFile() && /^douslide-gestures-\d+(?: \(\d+\))?\.json$/.test(f.name))
    .map((f) => path.join(dir, f.name));
  files.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  return files[0];
}
// A rejected stroke never reaches the navigation queue. Report long runs
// of filtered wheel input separately from failed or delayed requests.
function longestInertia(rows) {
  let run = null,
    longest = null;
  for (const r of rows) {
    if (r.type === 'request' || r.type === 'touchstart' || r.type === 'pointerdown') run = null;
    if (r.type !== 'wheel') continue;
    if (r.decision === 'begin' || r.decision === 'accumulate') run = null;
    if (r.decision !== 'inertia' && r.decision !== 'inertia-control') continue;
    if (!run || r.ms - run.endMs > 230)
      run = { startMs: r.ms, endMs: r.ms, durationMs: 0, samples: 0, overControl: 0 };
    run.endMs = r.ms;
    run.durationMs = r.ms - run.startMs;
    run.samples++;
    if (r.decision === 'inertia-control') run.overControl++;
    if (!longest || run.durationMs > longest.durationMs) longest = run;
  }
  return longest;
}
function summarize(data) {
  if (
    data?.format !== 'douslide-gestures-v1' ||
    !Array.isArray(data.rows) ||
    data.rows.length > 3000
  )
    throw Error('请选择抖滑菜单导出的手势日志');
  const rows = data.rows;
  const turns = new Map();
  const closeTurns = [];
  let previousSent;
  const marks = [];
  const counts = (items) =>
    items.reduce((m, v) => {
      m[v] = (m[v] || 0) + 1;
      return m;
    }, Object.create(null));
  for (const r of rows) {
    if (r.type === 'mark') marks.push(r);
    if (r.type === 'request') turns.set(r.id, { id: r.id, ms: r.ms, dir: r.dir, wait: [] });
    const t = turns.get(r.id);
    if (!t) continue;
    if (r.type === 'wait') t.wait.push(r.reason);
    if (r.type === 'sent') {
      t.method = r.method;
      t.waitMs = r.ms - t.ms;
      // Compare actual deliveries. Requests may be deferred or cancelled.
      if (previousSent && previousSent.dir === t.dir && r.ms - previousSent.ms < 250) {
        closeTurns.push({
          first: previousSent.id,
          second: r.id,
          dir: t.dir,
          ms: r.ms,
          gapMs: r.ms - previousSent.ms,
        });
      }
      previousSent = { ms: r.ms, id: r.id, dir: t.dir };
    }
    if (r.type === 'drop') t.drop = r.reason;
    if (r.type === 'result') {
      t.change = r.change;
      t.observedMs = r.dt;
    }
  }
  const all = [...turns.values()];
  const wheels = rows.filter((r) => r.type === 'wheel');
  const nearMarks = marks.map((mark) => {
    const near = rows.filter((r) => r.ms >= mark.ms - 4000 && r.ms <= mark.ms + 300);
    const scroll = near.filter((r) => r.type === 'wheel');
    return {
      number: mark.number,
      ms: mark.ms,
      wheelDecisions: counts(scroll.map((r) => r.decision || r.route)),
      contacts: near.filter((r) =>
        /^(pointerdown|pointerup|pointercancel|touchstart|touchend|touchcancel|decision)$/.test(
          r.type,
        ),
      ),
      turns: all.filter((t) => t.ms >= mark.ms - 4000 && t.ms <= mark.ms + 300),
    };
  });
  return {
    version: data.version,
    build: data.build,
    durationMs: data.durationMs,
    discarded: data.discarded,
    events: rows.length,
    marks: marks.length,
    requests: all.length,
    sent: all.filter((t) => t.method).length,
    closeTurns,
    outcomes: counts(all.map((t) => t.change || t.drop || 'pending')),
    waits: counts(all.flatMap((t) => t.wait)),
    wheelDecisions: counts(wheels.map((r) => r.decision || r.route)),
    longestInertia: longestInertia(rows),
    problems: all.filter((t) => !['video', 'source', 'card'].includes(t.change)),
    nearMarks,
  };
}
module.exports = summarize;
if (require.main === module) {
  const file = process.argv[2] || latestFile();
  if (!file) throw Error('下载目录中还没有抖滑手势日志，可指定 JSON 文件路径');
  if (fs.statSync(file).size > 2 * 1024 * 1024) throw Error('日志大小超出预期');
  console.log(JSON.stringify(summarize(JSON.parse(fs.readFileSync(file, 'utf8'))), null, 2));
}
