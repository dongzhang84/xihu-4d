// 画面回归截图（2026-12-03 加载优化：只改速度，画面一个像素不许变）。
// 冻住云和湖面（__xihuFrozen），在一组固定机位截 PNG；再和另一组逐像素比。
//   node tools/snap.mjs shoot <目录>            本地 http://localhost:4179 截一组
//   node tools/snap.mjs diff <目录A> <目录B>    逐张比：不同像素数、最大通道差（报到终端，差异图存在 <目录B>/diff-*.png）
// 机位：景点标签的预设视角 + 杭州城几处（湖上看城、城里、中河边、山上城墙、俯视）。
import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync, mkdtempSync, rmSync, mkdirSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [cmd, A, B] = process.argv.slice(2);
if (cmd === 'diff') {
  // 用 python（PIL）比，免得 node 装图片库
  const py = `
import sys, os
from PIL import Image, ImageChops
a, b = sys.argv[1], sys.argv[2]
tot = 0
for f in sorted(os.listdir(a)):
    if not f.endswith('.png') or f.startswith('diff-'): continue
    pa, pb = os.path.join(a, f), os.path.join(b, f)
    if not os.path.exists(pb): print(f'{f}: B 里没有'); continue
    ia, ib = Image.open(pa).convert('RGB'), Image.open(pb).convert('RGB')
    d = ImageChops.difference(ia, ib)
    px = d.convert('L').point(lambda v: 255 if v > 2 else 0)
    n = sum(1 for v in px.getdata() if v)
    mx = max(c[1] for c in d.getextrema())
    tot += n
    if n: d.point(lambda v: min(255, v * 8)).save(os.path.join(b, 'diff-' + f))
    print(f'{f}: 不同像素 {n}（差 > 2），最大通道差 {mx}')
print(f'合计不同像素 {tot}')
`;
  const r = spawnSync('/usr/local/bin/python3', ['-c', py, A, B], { encoding: 'utf8' });
  process.stdout.write(r.stdout + r.stderr);
  process.exit(0);
}
if (cmd !== 'shoot' || !A) { console.log('用法：node tools/snap.mjs shoot <目录> | diff <目录A> <目录B>'); process.exit(1); }
mkdirSync(A, { recursive: true });
const URL0 = process.env.URL0 || 'http://localhost:4179/?cityall'; // ?cityall：回归截图要整座杭州城（12-11 起电脑上城等用户去了再生成）
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9950 + Math.floor(Math.random() * 40);
const W = 1000, H = 640;
const profile = mkdtempSync(join(tmpdir(), 'xihu-snap-chrome-'));
const chrome = spawn(CHROME, ['--headless=new', '--use-angle=metal', '--enable-gpu', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, `--window-size=${W},${H}`, '--hide-scrollbars', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
// 不留没人管的 Chrome（2026-12-04，docs/proposals/proposal-gpu-2026-12-04.md 3.8）：进程退出、被中断时都关掉；总超时 15 分钟，卡住自动关掉退出
const killChrome = () => { try { chrome.kill('SIGKILL'); } catch {} };
process.on('exit', killChrome);
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { killChrome(); process.exit(130); });
setTimeout(() => { console.error('超时 15 分钟，关掉 Chrome 退出'); killChrome(); process.exit(2); }, 15 * 60_000).unref();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let targets;
for (let i = 0; i < 80 && !targets; i++) { await sleep(250); try { targets = await (await fetch(`http://localhost:${PORT}/json`)).json(); } catch {} }
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = {};
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => { const d = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); return d.result?.result?.value; };
const frames = (n = 4) => ev(`window.__xihu?.invalidate?.(), new Promise((r) => { let k = 0; const f = () => (++k >= ${n} ? setTimeout(r, 200) : requestAnimationFrame(f)); requestAnimationFrame(f); })`);
try {
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send('Page.enable');
  await send('Page.navigate', { url: URL0 });
  // JUMP=分组/标签（2026-12-07，?stream 小步 6）：能拖动以后马上点这个标签，让它插队先补，再等全部补完截图，查插队打乱顺序以后画面对不对
  if (process.env.JUMP) {
    for (let i = 0; i < 600; i++) { await sleep(50); if (await ev('!!window.__xihu').catch(() => false)) break; }
    await sleep(300);
    const [grp, tab] = process.env.JUMP.split('/');
    await ev(`(() => { const f = (t) => [...document.querySelectorAll('#tabs button')].find((e) => e.textContent.trim() === t); f(${JSON.stringify(grp)})?.click(); f(${JSON.stringify(tab)})?.click(); })()`);
  }
  for (let i = 0; i < 600; i++) { await sleep(200); const ok = await ev('!!window.__xihu && (!("__xihuReady" in window) || !!window.__xihuReady)').catch(() => false); if (ok) break; }
  await sleep(1000);
  await ev(`for (const id of ['tabs','compass','hud','toast','loading','loading-msg']) { const e = document.getElementById(id); if (e) e.style.display = 'none'; } window.__xihuFreezeAt = 12;`);
  const lms = JSON.parse(await ev('JSON.stringify(window.__xihu.landmarks)'));
  const views = lms.map((l) => [l.name, l.view.position, l.view.target]).concat([
    ['城-湖上看城', [-700, 650, 2900], [1900, 0, 700]], ['城-城里', [1500, 180, 1500], [1900, 0, 1000]], ['城-中河边', [2075, 4.5, -1010], [2073, 1.5, -970]],
    ['城-山上城墙', [1000, 420, 2950], [1000, 40, 3330]], ['城-清泰门', [3330, 6, 1212], [3250, 4, 1206]], ['全景俯视', [600, 3500, 1800], [600, 0, 900]],
  ]);
  for (const [name, p, t] of views) {
    await ev(`window.__xihu.setCam(${JSON.stringify(p)}, ${JSON.stringify(t)})`);
    await frames(6);
    const d = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(A, `${name}.png`), Buffer.from(d.result.data, 'base64'));
  }
  console.log(`截了 ${views.length} 张 → ${A}（${readdirSync(A).length} 个文件）`);
  console.log('自动降档：' + (await ev('JSON.stringify(window.__autoTier || null)')) + ' 档位 ' + (await ev('window.__quality')));
} finally { chrome.kill(); try { rmSync(profile, { recursive: true, force: true }); } catch {} process.exit(0); }
