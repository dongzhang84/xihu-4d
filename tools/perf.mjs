// 加载性能测量（2026-12-03，加载优化）：打开页面，记录
//   - 长任务（PerformanceObserver longtask）：最长一个、总时长、个数
//   - 第一帧：包装 WebGL drawElements / drawArrays，第一次画东西的时间
//   - 能拖动：window.__xihu 出现（交互就绪）的时间；全部生成完：window.__xihuReady
//   - 页面里的分段计时 window.__timing / window.__cityTiming
//   - CPU 采样（--cpu）：按自身耗时排前 15 的函数（要看函数名，先 npx vite build --minify false --outDir dist-prof，再 --prof 用它）
//   - 下载：每个资源的大小、开始、耗时
//
// 用法：
//   node tools/perf.mjs                  本地（先 npm run build && npx vite preview --port 4179）
//   node tools/perf.mjs --live           线上 GitHub Pages
//   node tools/perf.mjs --cpu            加 CPU 采样（本地未压缩版：先 npx vite build --minify false --outDir dist-prof，再 npx vite preview --outDir dist-prof --port 4181，用 --prof）
//   node tools/perf.mjs --slow           模拟一般网速（20 Mbps 下行、40 毫秒延迟，关缓存），看下载的影响
//   node tools/perf.mjs --json out.json  结果另存一份 JSON（docs/加载优化-2026-12-03.md 记数字用）
//   node tools/perf.mjs --url http://localhost:4182/xihu-4d/   量任意地址（2026-12-06 加）
//   node tools/perf.mjs --cpu --cpuprofile p.cpuprofile  另存原始 CPU 采样（开发者工具 Performance 面板能打开）
// 默认无头 Chrome + Metal（和用户的机器接近）；--soft 用软件渲染。
import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const flag = (k) => args.includes('--' + k);
const opt = (k) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : undefined; };
const URL0 = opt('url') ? opt('url') : flag('live') ? `https://dongzhang84.github.io/xihu-4d/?nc=${Date.now()}` : flag('prof') ? 'http://localhost:4181/xihu-4d/' : 'http://localhost:4179/xihu-4d/';
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9800 + Math.floor(Math.random() * 150);
const profile = mkdtempSync(join(tmpdir(), 'xihu-perf-chrome-'));
const gpu = flag('soft') ? ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] : ['--use-angle=metal', '--enable-gpu'];
const chrome = spawn(CHROME, ['--headless=new', ...gpu, `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--window-size=1400,900', '--no-first-run', '--disable-background-timer-throttling', 'about:blank'], { stdio: 'ignore' });
// 不留没人管的 Chrome（2026-12-04，docs/proposal-gpu-2026-12-04.md 3.8）：进程退出、被中断时都关掉；总超时 10 分钟，卡住自动关掉退出
const killChrome = () => { try { chrome.kill('SIGKILL'); } catch {} };
process.on('exit', killChrome);
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { killChrome(); process.exit(130); });
setTimeout(() => { console.error('超时 10 分钟，关掉 Chrome 退出'); killChrome(); process.exit(2); }, 10 * 60_000).unref();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cleanup = () => { chrome.kill(); try { rmSync(profile, { recursive: true, force: true }); } catch {} };

let targets;
for (let i = 0; i < 80 && !targets; i++) { await sleep(250); try { targets = await (await fetch(`http://localhost:${PORT}/json`)).json(); } catch {} }
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = {};
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => { const d = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); return d.result?.result?.value; };

try {
  await send('Page.enable');
  await send('Runtime.enable');
  // 页面脚本跑之前注入：长任务观察、第一次 WebGL 绘制
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.__perf = { long: [], firstDraw: null };
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__perf.long.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true }); } catch {}
    for (const C of [WebGLRenderingContext, WebGL2RenderingContext]) for (const fn of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
      const o = C.prototype[fn]; if (!o) continue;
      C.prototype[fn] = function (...a) { if (window.__perf.firstDraw === null) window.__perf.firstDraw = Math.round(performance.now()); return o.apply(this, a); };
    }` });
  if (flag('slow')) { await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true }); await send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: (20e6 / 8), uploadThroughput: (5e6 / 8) }); }
  if (flag('cpu')) { await send('Profiler.enable'); await send('Profiler.setSamplingInterval', { interval: 200 }); await send('Profiler.start'); }
  await send('Page.navigate', { url: URL0 });
  const t0 = Date.now();
  // 能拖动 = window.__xihu 出现；全部生成完 = window.__xihuReady 为真（分阶段出图以后才有；没有这个标记就等于能拖动）
  let interactive = null, ready = null;
  for (let i = 0; i < 600 && ready === null; i++) {
    await sleep(100);
    const st = await ev('JSON.stringify([!!window.__xihu, "__xihuReady" in window, !!window.__xihuReady, Math.round(performance.now())])').catch(() => null);
    if (!st) continue;
    const [a, hasFlag, b, now] = JSON.parse(st);
    if (a && interactive === null) interactive = now;
    if ((hasFlag && b) || (a && !hasFlag)) ready = now;
  }
  void t0;
  await sleep(1500);
  const perf = JSON.parse(await ev('JSON.stringify(window.__perf)'));
  const timing = JSON.parse((await ev('JSON.stringify(window.__timing || null)')) || 'null');
  const cityTiming = JSON.parse((await ev('JSON.stringify(window.__cityTiming || null)')) || 'null');
  const res = JSON.parse(await ev(`JSON.stringify(performance.getEntriesByType('resource').map((r) => [r.name.split('/').slice(-2).join('/').split('?')[0], Math.round(r.transferSize / 1024), Math.round(r.startTime), Math.round(r.duration)]))`));
  const longest = perf.long.reduce((m, x) => Math.max(m, x[1]), 0), longSum = perf.long.reduce((s, x) => s + x[1], 0);
  const out = { url: URL0, date: new Date().toISOString(), firstDraw: perf.firstDraw, interactive, ready, longest, longSum, longCount: perf.long.length, downloadKB: res.reduce((s, r) => s + r[1], 0), downloadEnd: res.reduce((m, r) => Math.max(m, r[2] + r[3]), 0), timing, cityTiming };
  console.log(`页面 ${URL0}`);
  console.log(`第一次画东西 ${perf.firstDraw} ms · 能拖动（__xihu）${interactive} ms · 全部生成完 ${ready} ms`);
  console.log(`长任务：最长 ${longest} ms，共 ${perf.long.length} 个、${longSum} ms`);
  console.log(`下载：${out.downloadKB} KB，最后一个下完 ${out.downloadEnd} ms`);
  if (timing) console.log('分段：\n' + timing.map(([l, ms], i, a) => `  ${String(ms).padStart(6)} ms  +${String(i ? ms - a[i - 1][1] : ms).padStart(5)}  ${l}`).join('\n'));
  if (cityTiming) console.log('杭州城内部：' + cityTiming.map(([l, ms], i, a) => `${l} +${i ? ms - a[i - 1][1] : ms}`).join('，'));
  if (flag('cpu')) {
    const { result } = await send('Profiler.stop');
    const prof = result.profile, self = new Map(), dt = new Map();
    if (opt('cpuprofile')) writeFileSync(opt('cpuprofile'), JSON.stringify(prof)); // 原始采样（2026-12-06 加）：Chrome 开发者工具能直接打开，也能自己算含子调用的耗时
    const byId = new Map(prof.nodes.map((n) => [n.id, n]));
    for (let k = 0; k < prof.samples.length; k++) { const n = byId.get(prof.samples[k]); const key = `${n.callFrame.functionName || '(匿名)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber + 1}`; self.set(key, (self.get(key) ?? 0) + (prof.timeDeltas[k] ?? 0) / 1000); }
    void dt;
    out.cpuTop = [...self.entries()].filter(([k]) => !k.startsWith('(idle)') && !k.startsWith('(program)')).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => [k, Math.round(v)]);
    console.log('CPU 自身耗时前 15：\n' + out.cpuTop.map(([k, v]) => `  ${String(v).padStart(6)} ms  ${k}`).join('\n'));
  }
  if (opt('json')) writeFileSync(opt('json'), JSON.stringify(out, null, 1));
} finally { cleanup(); process.exit(0); }
