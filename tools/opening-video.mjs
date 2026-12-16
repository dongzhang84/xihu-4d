// 录开场循环视频（12-15 试验，opening-camera 分支）：加载期间放这段视频，不用主线程画 3D，后台再忙也不卡。
// 全部出齐以后再录：开场机位，镜头按原来那一下（绕断桥转 swing 度再转回来，(1−cos)/2）一帧一帧放好，
// 云和湖面的时间也一帧一帧往前推（__xihuFreezeAt），每帧画完再截，所以视频是完全匀速的。
// 首尾镜头一样，云和水不一样：多录 fade 秒，接头那段把"转完一圈以后"的画面淡到开头，循环起来没有接缝。
// 和开场照片一样按 2.4:1 截（铺满屏幕时只裁左右，和 3D 一样），按钮、提示都藏起来只留 3D 画面。
//   node tools/opening-video.mjs [--url http://localhost:4179/xihu-4d/] [--size 1920x800] [--lite] [--swing -35] [--sec 8] [--fade 1]
//        [--t0 100] [--crf 30] [--scale 1280x534] [--out public/opening.mp4]
// 定下来的：电脑 node tools/opening-video.mjs --scale 1280x534；手机 node tools/opening-video.mjs --lite --scale 960x400 --out public/opening-phone.mp4
// （1920×800 截再缩小，比直接小尺寸截细；水面波纹很占体积，crf 30 时电脑约 0.85 MB、手机约 0.5 MB）
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const flag = (k) => args.includes('--' + k);
const URL0 = opt('url', 'http://localhost:4179/xihu-4d/'), [W, H] = opt('size', '1920x800').split('x').map(Number);
const SWING = +opt('swing', '-35'), SEC = +opt('sec', '8'), FADE = +opt('fade', '1'), T0 = +opt('t0', '100'), CRF = opt('crf', '30'), SCALE = opt('scale', '');
const OUT = opt('out', 'public/opening.mp4'), FPS = 30, N = Math.round(SEC * FPS), F = Math.round(FADE * FPS);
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
const q = ['novideo', ...(flag('lite') ? ['lite'] : [])].join('&');
await send('Page.navigate', { url: URL0 + (URL0.includes('?') ? '&' : '?') + q });
for (let t = 0; t < 240 && !(await ev('!!window.__xihuReady')); t++) await sleep(1000);
if (!(await ev('!!window.__xihuReady'))) { console.error('没加载完'); done(3); }
await ev(`(() => { const s = document.createElement('style'); s.textContent = 'body *:not(canvas) { visibility: hidden !important; } canvas { visibility: visible !important; }'; document.head.appendChild(s); })()`);
const deg = (i) => SWING * (1 - Math.cos(2 * Math.PI * (i % N) / N)) / 2;
// 每帧：放镜头、定时间，等画完两帧再截
const put = (i) => ev(`new Promise((r) => { window.__xihuFreezeAt = ${T0 + i / FPS}; __xihu.attractAt(${deg(i)}); requestAnimationFrame(() => requestAnimationFrame(() => r(1))); })`);
await put(0); await sleep(3000); // 第一帧多等一会：阴影、倒影都稳下来
const t1 = Date.now();
for (let i = 0; i < N + F; i++) {
  await put(i);
  const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 95 });
  writeFileSync(join(frames, `f${String(i).padStart(4, '0')}.jpg`), Buffer.from(r.result.data, 'base64'));
  if (i % 60 === 0) process.stdout.write(`${i}/${N + F} `);
}
console.log(`\n截完 ${N + F} 帧，${((Date.now() - t1) / 1000).toFixed(0)} 秒`);
// 接头：输出第 k 帧（k < F）= 第 N+k 帧 ×(1−k/F) + 第 k 帧 ×(k/F)。镜头角度两者一样，只混云和水。第 F 帧起照原样
const ff = ['-loglevel', 'error', '-y',
  '-framerate', `${FPS}`, '-start_number', '0', '-i', join(frames, 'f%04d.jpg'),
  '-filter_complex',
  `[0]split=3[a][b][c];[a]trim=start_frame=0:end_frame=${F},setpts=PTS-STARTPTS[head];` +
  `[b]trim=start_frame=${N}:end_frame=${N + F},setpts=PTS-STARTPTS[tail];` +
  `[c]trim=start_frame=${F}:end_frame=${N},setpts=PTS-STARTPTS[body];` +
  `[head][tail]blend=all_expr='A*(N/${F})+B*(1-N/${F})'[mix];[mix][body]concat=n=2:v=1:a=0,${SCALE ? `scale=${SCALE.replace('x', ':')}:flags=lanczos,` : ''}format=yuv420p[v]`,
  '-map', '[v]', '-an', '-c:v', 'libx264', '-preset', 'veryslow', '-tune', 'film', '-crf', CRF, '-g', `${N}`, '-movflags', '+faststart', OUT];
execFileSync('ffmpeg', ff, { stdio: 'inherit' });
console.log(`开场视频 ${W}×${H}，${SEC} 秒循环，转 ${SWING} 度 → ${OUT}（${Math.round(statSync(OUT).size / 1024)} KB）`);
writeFileSync(OUT.replace(/\.mp4$/, '.json'), JSON.stringify({ swing: SWING, sec: SEC, t0: T0, frames: N }));
done(0);
