// 演示片逐帧渲染：打开 ?demo=frames，按时间逐帧调用 window.renderAt(t) 截图，ffmpeg 合成 MP4。
// 画面完全由 t 决定（镜头、湖面、云），不依赖实时播放，不会掉帧。
//
// 用法（在项目根目录，先 npm run build && npx vite preview --port 4179）：
//   node videos/code/render_demo.mjs --stills 2,8,15,20,32,45,56,66   → 只出这几个时刻的 PNG（检查构图）
//   node videos/code/render_demo.mjs                                  → 全片，输出 videos/00-初步演示/xihu-demo.mp4（1920×1080、30 帧/秒）
//   --gpu      用本机显卡、开窗口渲染（快很多；无头模式只能软件渲染，每帧几秒）
//   --hgpu     无窗口、用本机显卡（--gpu 开不出页面时用）
//   --url http://localhost:4179/   --w 1920 --h 1080 --fps 30 --dir 帧目录
//   --part 0/4 … 3/4   只渲染第 i 份（帧号 % n == i），几个进程并行分摊（软件渲染时用）；帧存 --dir
//   --encode           不渲染，只把 --dir 里的帧合成 MP4（--dur 片长秒数）
//   --film shijing     视频系列第一集西湖十景（2026-12-05），输出默认 videos/01-西湖十景/xihu-shijing.mp4；mingyuan → 02-西湖名园，hangzhou → 03-杭州城；不给 = 12-01 的老演示片（00-初步演示）
// 需要本机装有 Google Chrome 和 ffmpeg。
import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync, mkdtempSync, rmSync, mkdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const flag = (k) => process.argv.includes('--' + k);
const W = +arg('w', 1920), H = +arg('h', 1080), FPS = +arg('fps', 30);
const URL0 = arg('url', 'http://localhost:4179/');
const FILM = arg('film', null);
// 成片按集放（2026-12-06 用户定：videos 下按集分文件夹，00-初步演示、01-西湖十景、02-西湖名园、03-杭州城）
const EP = { shijing: '01-西湖十景', mingyuan: '02-西湖名园', hangzhou: '03-杭州城', trailer: '04-宣传片' };
const out = arg('out', FILM ? `videos/${EP[FILM] ?? FILM}/xihu-${FILM}.mp4` : 'videos/00-初步演示/xihu-demo.mp4'), stills = arg('stills', null);
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9400 + Math.floor(Math.random() * 400);

const part = arg('part', null), encodeOnly = flag('encode');
const encode = (dir, dur) => {
  mkdirSync(dirname(out), { recursive: true }); // 成片按集放，文件夹不在就建
  const r = spawnSync('ffmpeg', ['-y', '-framerate', String(FPS), '-i', join(dir, 'f%05d.png'), '-frames:v', String(Math.round(dur * FPS) + 1),
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'slow', '-movflags', '+faststart', out], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error('ffmpeg 失败');
  console.log('输出', out);
};
if (encodeOnly) { encode(arg('dir', 'frames'), +arg('dur', 77)); process.exit(0); }

const profile = mkdtempSync(join(tmpdir(), 'xihu-demo-chrome-'));
// --hgpu：无窗口、但用本机显卡（12-06：Chrome 自动更新后 --gpu 开窗口模式开不出页面，脚本一直等；无窗口 + metal 和截检查图同一种方式）
const gpuArgs = flag('hgpu') ? ['--headless=new', '--use-angle=metal', '--enable-gpu'] : flag('gpu') ? ['--use-angle=metal', '--enable-gpu-rasterization'] : ['--headless=new', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'];
const chrome = spawn(CHROME, [...gpuArgs, `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  `--window-size=${W},${H}`, '--hide-scrollbars', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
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

try {
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send('Page.enable');
  await send('Page.navigate', { url: URL0 + '?demo=frames' + (FILM ? `&film=${FILM}` : '') });
  let dur = 0;
  for (let i = 0; i < 600 && !dur; i++) { await sleep(500); try { dur = await ev('window.DURATION || 0'); } catch {} }
  if (!dur) throw new Error('页面没有准备好（window.DURATION 一直是 0）');
  console.log(`片长 ${dur} 秒`);
  // ?demo 不分批，拿到片长时已经一口气生成完（12-16 查过：演示模式不会标 __xihuAllDone，这里最多等 10 秒）
  for (let i = 0; i < 20; i++) { if (await ev('!!window.__xihuAllDone')) break; await sleep(500); }
  console.log('全部出齐，画质', await ev('window.__quality || ""'));
  const shot = async (t, file) => {
    await ev(`window.renderAt(${t}); new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`);
    const d = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(file, Buffer.from(d.result.data, 'base64'));
  };
  // 预热：第一帧要编译着色器、建阴影
  await shot(0, join(tmpdir(), 'xihu-warm.png'));
  const from = arg('from', null), to = arg('to', null);
  if (from !== null) {
    // --from 秒 --to 秒：只渲染这一段出小片子（12-16：改镜头先给用户看改动那一段，认可了再录整片）。可以给几段：--from 0,40 --to 8,54
    const dir = arg('dir', mkdtempSync(join(tmpdir(), 'xihu-seg-')));
    mkdirSync(dir, { recursive: true });
    const fs = from.split(',').map(Number), ts = to.split(',').map(Number);
    let k = 0;
    for (let j = 0; j < fs.length; j++) for (let f = Math.round(fs[j] * FPS); f <= Math.round(ts[j] * FPS); f++) await shot(f / FPS, join(dir, `f${String(k++).padStart(5, '0')}.png`));
    encode(dir, (k - 1) / FPS);
  } else if (stills) {
    const dir = arg('dir', 'demo-stills');
    mkdirSync(dir, { recursive: true });
    for (const s of stills.split(',').map(Number)) {
      const f = join(dir, `still_${String(s).replace('.', '_')}s.png`);
      await shot(s, f);
      console.log(f);
    }
  } else {
    const dir = arg('dir', mkdtempSync(join(tmpdir(), 'xihu-demo-frames-')));
    mkdirSync(dir, { recursive: true });
    const N = Math.round(dur * FPS);
    const [pi, pn] = part ? part.split('/').map(Number) : [0, 1];
    const t0 = Date.now();
    let done = 0;
    for (let k = pi; k <= N; k += pn) {
      const f = join(dir, `f${String(k).padStart(5, '0')}.png`);
      if (existsSync(f)) continue; // 断了可以接着渲
      await shot(k / FPS, f);
      if (++done % 20 === 0) console.log(`[${pi}/${pn}] ${k}/${N} 帧，已用 ${((Date.now() - t0) / 1000).toFixed(0)} 秒`);
    }
    if (!part) encode(dir, dur);
  }
} finally {
  cleanup();
}
