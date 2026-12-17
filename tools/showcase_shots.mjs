// 杭州城房子样板页截图（design/houses.html，原 showcase.html）+ 几何自查（叠面、墙顶露出屋面、三角形数）。
//
// 先 npm run build && npx vite preview --port 4180，然后：
//   node tools/showcase_shots.mjs            → checks/showcase/：all、T1…T5、top、far 截图（png），check.json（自查结果）
//   node tools/showcase_shots.mjs --jpg      → 另外拼好 design/杭城房屋/yuanluo-3d-*.jpg（overview = 斜看全部 + 俯视，far = 50° + 16° 长焦，都是上下拼）
//   --gpu   用本机显卡（开窗口，快）；默认无头软件渲染
import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync, mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (k) => args.includes('--' + k);
const W = 1600, H = 1000;
const URL0 = process.env.URL0 || 'http://localhost:4179/design/houses.html';
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9400 + Math.floor(Math.random() * 400);
const OUT = join(ROOT, 'checks', 'showcase');
mkdirSync(OUT, { recursive: true });

const profile = mkdtempSync(join(tmpdir(), 'xihu-showcase-chrome-'));
const gpuArgs = flag('gpu') ? ['--use-angle=metal', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] : ['--headless=new', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'];
const chrome = spawn(CHROME, [...gpuArgs, `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, `--window-size=${W},${H}`, '--hide-scrollbars', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
// 不留没人管的 Chrome（2026-12-04，docs/proposals/proposal-gpu-2026-12-04.md 3.8）：进程退出、被中断时都关掉；总超时 15 分钟，卡住自动关掉退出
const killChrome = () => { try { chrome.kill('SIGKILL'); } catch {} };
process.on('exit', killChrome);
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { killChrome(); process.exit(130); });
setTimeout(() => { console.error('超时 15 分钟，关掉 Chrome 退出'); killChrome(); process.exit(2); }, 15 * 60_000).unref();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cleanup = () => { chrome.kill(); try { rmSync(profile, { recursive: true, force: true }); } catch {} };

let targets;
for (let i = 0; i < 80 && !targets; i++) { await sleep(250); try { targets = await (await fetch(`http://localhost:${PORT}/json`)).json(); } catch {} }
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = {};
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => {
  const d = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (d.result?.exceptionDetails) throw new Error(d.result.exceptionDetails.exception?.description || 'evaluate failed');
  return d.result.result.value;
};
const frames = () => ev('window.__xihu?.invalidate?.(), new Promise((r) => { let n = 0; const f = () => (++n < 20 ? requestAnimationFrame(f) : setTimeout(r, 200)); requestAnimationFrame(f); })');
const shot = async (file) => { await frames(); const d = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(file, Buffer.from(d.result.data, 'base64')); };

try {
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send('Page.enable');
  await send('Page.navigate', { url: URL0 });
  let ok = false;
  for (let i = 0; i < 200 && !ok; i++) { await sleep(300); try { ok = await ev('!!window.__showcase'); } catch {} }
  if (!ok) throw new Error('页面没有准备好（window.__showcase 不存在）');
  await ev(`for (const id of ['views','hud']) document.getElementById(id).style.display = 'none'`);
  const views = ['all', 'T1', 'T2', 'T3', 'T4', 'T5', 'top', 'far', 'far2', 'gate', 'corner', 'back', 'eave'];
  for (const v of views) { await ev(`window.__showcase.setView('${v}')`); await shot(join(OUT, `${v}.png`)); console.log('截图', v); }
  const check = await ev('window.__showcase.check()');
  const stats = await ev('window.__showcase.stats');
  const town = await ev('window.__showcase.townStats');
  console.log('远看的城：', JSON.stringify(town));
  writeFileSync(join(OUT, 'check.json'), JSON.stringify({ check, stats, town }, null, 1));
  for (const [k, c] of Object.entries(check)) console.log(k, '三角形', c.triangles, '叠面', c.coplanar.length, '墙顶露出', c.exposed.length, c.coplanar.slice(0, 3).join('；'), c.exposed.slice(0, 3).join('；'));
} finally { cleanup(); }

if (flag('jpg')) {
  const py = `
import sys
from PIL import Image
src, dst = sys.argv[1], sys.argv[2]
def save(im, name):
    im.convert('RGB').save(f'{dst}/{name}', quality=86, optimize=True)
a, b = Image.open(f'{src}/all.png'), Image.open(f'{src}/top.png')
ov = Image.new('RGB', (a.width, a.height + b.height + 8), (255, 255, 255))
ov.paste(a, (0, 0)); ov.paste(b, (0, a.height + 8))
save(ov.resize((ov.width * 3 // 4, ov.height * 3 // 4), Image.LANCZOS), 'yuanluo-3d-overview.jpg')
for t in ['T1', 'T2', 'T3', 'T4', 'T5']: save(Image.open(f'{src}/{t}.png'), f'yuanluo-3d-{t}.jpg')
a, b = Image.open(f'{src}/far.png'), Image.open(f'{src}/far2.png')
fr = Image.new('RGB', (a.width, a.height + b.height + 8), (255, 255, 255))
fr.paste(a, (0, 0)); fr.paste(b, (0, a.height + 8))
save(fr.resize((fr.width * 3 // 4, fr.height * 3 // 4), Image.LANCZOS), 'yuanluo-3d-far.jpg')
`;
  spawnSync(process.env.PYTHON || 'python3.12', ['-I', '-c', py, OUT, join(ROOT, 'design', '杭城房屋')], { stdio: 'inherit' });
}
