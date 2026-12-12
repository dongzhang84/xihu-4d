// 截开场照片（public/loading.webp）：打开以后先放这张，3D 好了再淡出换成 3D（2026-12-11，12-10 文档 Part VII 第 2 节）。
// 照片和 3D 要一样大，换的时候才看不出来。3D 在宽屏上是上下看到的范围不变、左右多看一些。照片铺满屏幕（object-fit: cover）时，
// 只要照片比屏幕宽，就只裁左右，和 3D 一样。所以按 2.4:1 截（原来 1.6:1，手机横屏 2.2:1 时照片被放大约 39%，切换时跳一下）。
// 全部出齐以后截，开场机位，不让镜头自己转（?noattract），按钮、提示都藏起来只留 3D 画面。
//   node tools/loading-still.mjs [--url http://localhost:4179/xihu-4d/] [--size 2400x1000] [--q 80] [--out public/loading.webp]
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const URL0 = opt('url', 'http://localhost:4179/xihu-4d/'), [W, H] = opt('size', '2400x1000').split('x').map(Number), Q = +opt('q', '80'), OUT = opt('out', 'public/loading.webp');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9300 + Math.floor(Math.random() * 100);
const profile = mkdtempSync(join(tmpdir(), 'xihu-still-'));
const chrome = spawn(CHROME, ['--headless=new', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, `--window-size=${W},${H}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const done = (code) => { try { chrome.kill('SIGKILL'); } catch {} try { rmSync(profile, { recursive: true, force: true }); } catch {} process.exit(code); };
setTimeout(() => { console.error('超时'); done(2); }, 5 * 60_000).unref();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let tg; for (let i = 0; i < 80 && !tg; i++) { await sleep(250); try { tg = await (await fetch(`http://localhost:${PORT}/json`)).json(); } catch {} }
const ws = new WebSocket(tg.find((t) => t.type === 'page').webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = {};
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => (await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true })).result?.result?.value;
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: URL0 + (URL0.includes('?') ? '&' : '?') + 'noattract' });
for (let t = 0; t < 180 && !(await ev('!!window.__xihuReady')); t++) await sleep(1000);
await ev(`(() => { const s = document.createElement('style'); s.textContent = 'body *:not(canvas) { visibility: hidden !important; } canvas { visibility: visible !important; }'; document.head.appendChild(s); __xihu.invalidate(); })()`);
await sleep(3000);
const r = await send('Page.captureScreenshot', { format: 'webp', quality: Q });
writeFileSync(OUT, Buffer.from(r.result.data, 'base64'));
console.log(`开场照片 ${W}×${H} → ${OUT}（${Math.round(Buffer.from(r.result.data, 'base64').length / 1024)} KB）`);
done(0);
