// 演示片逐帧渲染：打开 ?demo=frames，按时间逐帧调用 window.renderAt(t) 截图，ffmpeg 合成 MP4。
// 画面完全由 t 决定（镜头、湖面、云），不依赖实时播放，不会掉帧。
//
// 用法（先 npm run build && npx vite preview --port 4179）：
//   node tools/render_demo.mjs --stills 2,8,15,20,32,45,56,66      → 只出这几个时刻的 PNG（检查构图）
//   node tools/render_demo.mjs --out demo.mp4                       → 全片（默认 1920×1080、30 帧/秒）
//   --gpu      用本机显卡、开窗口渲染（快很多；无头模式只能软件渲染，每帧几秒）
//   --url http://localhost:4179/xihu-4d/   --w 1920 --h 1080 --fps 30 --dir 帧目录
// 需要本机装有 Google Chrome 和 ffmpeg。
import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync, mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const flag = (k) => process.argv.includes('--' + k);
const W = +arg('w', 1920), H = +arg('h', 1080), FPS = +arg('fps', 30);
const URL0 = arg('url', 'http://localhost:4179/xihu-4d/');
const out = arg('out', 'demo.mp4'), stills = arg('stills', null);
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9400 + Math.floor(Math.random() * 400);

const profile = mkdtempSync(join(tmpdir(), 'xihu-demo-chrome-'));
const gpuArgs = flag('gpu') ? ['--use-angle=metal', '--enable-gpu-rasterization'] : ['--headless=new', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'];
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
  await send('Page.navigate', { url: URL0 + '?demo=frames' });
  let dur = 0;
  for (let i = 0; i < 600 && !dur; i++) { await sleep(500); try { dur = await ev('window.DURATION || 0'); } catch {} }
  if (!dur) throw new Error('页面没有准备好（window.DURATION 一直是 0）');
  console.log(`片长 ${dur} 秒`);
  const shot = async (t, file) => {
    await ev(`window.renderAt(${t}); new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`);
    const d = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(file, Buffer.from(d.result.data, 'base64'));
  };
  // 预热：第一帧要编译着色器、建阴影
  await shot(0, join(tmpdir(), 'xihu-warm.png'));
  if (stills) {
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
    const t0 = Date.now();
    for (let k = 0; k <= N; k++) {
      await shot(k / FPS, join(dir, `f${String(k).padStart(5, '0')}.png`));
      if (k % 30 === 0) console.log(`${k}/${N} 帧，已用 ${((Date.now() - t0) / 1000).toFixed(0)} 秒`);
    }
    const r = spawnSync('ffmpeg', ['-y', '-framerate', String(FPS), '-i', join(dir, 'f%05d.png'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-movflags', '+faststart', out], { stdio: 'inherit' });
    if (r.status !== 0) throw new Error('ffmpeg 失败');
    console.log('输出', out);
  }
} finally {
  cleanup();
}
