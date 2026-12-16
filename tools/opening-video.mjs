// 录开场视频（12-15/16 试验，opening-camera 分支，电脑用）：照片淡出以后放这段视频代替原来 3D 实时转的那一下（后台补景点时一转就卡）。
// 用户定的转法：12 秒，转出去 12 度（5 秒，缓起缓停）、停 2 秒、转回来（5 秒），最后一帧回到开场机位，接回 3D。
// 全部出齐以后再录：镜头一帧一帧放好，云和湖面的时间也一帧一帧往前推（__xihuFreezeAt），每帧画完再截，所以视频是完全匀速的。
// 和开场照片一样按 2.4:1 截（铺满屏幕时只裁左右，和 3D 一样），按钮、提示都藏起来只留 3D 画面。
//   node tools/opening-video.mjs [--url http://localhost:4179/xihu-4d/] [--size 2880x1200] [--deg -12] [--out-sec 5] [--hold 2]
//        [--t0 100] [--crf 32] [--also 30,32] [--out public/opening.mp4]
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const flag = (k) => args.includes('--' + k);
const URL0 = opt('url', 'http://localhost:4179/xihu-4d/'), [W, H] = opt('size', '2880x1200').split('x').map(Number);
const DEG = +opt('deg', '-12'), OUTS = +opt('out-sec', '5'), HOLD = +opt('hold', '2'), SEC = 2 * OUTS + HOLD, T0 = +opt('t0', '100'), CRF = opt('crf', '32'), X264 = opt('x264', 'aq-mode=3:aq-strength=1.3:psy-rd=1.2,0.3'), // 12-16：转动时湖面波纹、倒影最费数据，默认设置下 crf 32 把湖面抹平（用户看着诡异），aq-mode 3 + psy-rd 把数据多分给它们，3.5 MB 接近 crf 28（5.9 MB）
  SCALE = opt('scale', '');
const OUT = opt('out', 'public/opening.mp4'), FPS = 30, N = Math.round(SEC * FPS);
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9400 + Math.floor(Math.random() * 100);
const profile = mkdtempSync(join(tmpdir(), 'xihu-ovid-')), frames = mkdtempSync(join(tmpdir(), 'xihu-ovid-f-'));
const chrome = spawn(CHROME, ['--headless=new', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, `--window-size=${W},${H}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const done = (code) => { try { chrome.kill('SIGKILL'); } catch {} for (const d of [profile, frames]) try { rmSync(d, { recursive: true, force: true }); } catch {} process.exit(code); };
setTimeout(() => { console.error('超时'); done(2); }, 20 * 60_000).unref();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let tg; for (let i = 0; i < 80 && !tg; i++) { await sleep(250); try { tg = await (await fetch(`http://localhost:${PORT}/json`)).json(); } catch {} }
const ws = new WebSocket(tg.find((t) => t.type === 'page').webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = {};
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => (await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true })).result?.result?.value;
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
const q = 'novideo';
await send('Page.navigate', { url: URL0 + (URL0.includes('?') ? '&' : '?') + q });
for (let t = 0; t < 240 && !(await ev('!!window.__xihuReady')); t++) await sleep(1000);
if (!(await ev('!!window.__xihuReady'))) { console.error('没加载完'); done(3); }
await ev(`(() => { const s = document.createElement('style'); s.textContent = 'body *:not(canvas) { visibility: hidden !important; } canvas { visibility: visible !important; }'; document.head.appendChild(s); })()`);
// 转出去（0 → DEG，(1−cos)/2 缓起缓停）、停住、转回来；第 N 帧（最后一帧）正好回到 0
const deg = (i) => { const t = i / FPS; const e = (u) => (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, u)))) / 2;
  return t <= OUTS ? DEG * e(t / OUTS) : t <= OUTS + HOLD ? DEG : DEG * (1 - e((t - OUTS - HOLD) / OUTS)); };
// 每帧：放镜头、定时间，等画完两帧再截
const put = (i) => ev(`new Promise((r) => { window.__xihuFreezeAt = ${T0 + i / FPS}; __xihu.attractAt(${deg(i)}); requestAnimationFrame(() => requestAnimationFrame(() => r(1))); })`);
await put(0); await sleep(3000); // 第一帧多等一会：阴影、倒影都稳下来
const t1 = Date.now();
for (let i = 0; i <= N; i++) {
  await put(i);
  const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 95 });
  writeFileSync(join(frames, `f${String(i).padStart(4, '0')}.jpg`), Buffer.from(r.result.data, 'base64'));
  if (i % 60 === 0) process.stdout.write(`${i}/${N} `);
}
console.log(`\n截完 ${N + 1} 帧，${((Date.now() - t1) / 1000).toFixed(0)} 秒`);
const ff = ['-loglevel', 'error', '-y', '-framerate', `${FPS}`, '-start_number', '0', '-i', join(frames, 'f%04d.jpg'),
  '-vf', `${SCALE ? `scale=${SCALE.replace('x', ':')}:flags=lanczos,` : ''}format=yuv420p`,
  '-an', '-c:v', 'libx264', '-preset', 'veryslow', '-tune', 'film', '-crf', CRF, '-x264-params', X264, '-movflags', '+faststart', OUT];
execFileSync('ffmpeg', ff, { stdio: 'inherit' });
// --also 30,32：同一批帧再压几档画质（比大小用），文件名加 -crf30 这样的后缀
for (const c of (opt('also', '') || '').split(',').filter(Boolean)) {
  const o2 = OUT.replace(/\.mp4$/, `-crf${c}.mp4`), f2 = [...ff]; f2[f2.indexOf(CRF, f2.indexOf('-crf'))] = c; f2[f2.length - 1] = o2;
  execFileSync('ffmpeg', f2, { stdio: 'inherit' }); console.log(`  crf ${c} → ${o2}（${Math.round(statSync(o2).size / 1024)} KB）`);
}
console.log(`开场视频 ${W}×${H}，${SEC} 秒（转出 ${DEG} 度 ${OUTS} 秒、停 ${HOLD} 秒、转回 ${OUTS} 秒）→ ${OUT}（${Math.round(statSync(OUT).size / 1024)} KB）`);
writeFileSync(OUT.replace(/\.mp4$/, '.json'), JSON.stringify({ deg: DEG, outSec: OUTS, hold: HOLD, sec: SEC, t0: T0, frames: N }));
done(0);
