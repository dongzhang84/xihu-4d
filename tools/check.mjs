// 景点自查（新景点标准流程第 ④ 步，docs/proposals/proposal-scaleup.md 第 5 节）：固定机位截图；自动检查屋顶颜色、屋面戳出、叠面闪烁、树穿房子、
// 相机离地；按景点里有哪几类构件，从 docs/踩坑清单.md 挑出要人看的条目，配好截图；全局亮度参照点。
//
// 先 npm run build && npx vite preview --port 4179，然后：
//   node tools/check.mjs 平湖秋月            → checks/平湖秋月/：主机位、东南西北四面、俯视、远看截图；屋顶颜色检查；report.md
//   node tools/check.mjs --global            → checks/_global/：泥土路、草地、桥向阳墙、桥背光墙亮度，和 tools/check-baseline.json 比
//   node tools/check.mjs --global --update-baseline   → 认可当前亮度，写进基准
//   --gpu   用本机显卡（开窗口，快）；默认无头软件渲染
//
// 以后每发现一类新问题，就在这里加一项检查（贴合、闪烁、地形……）。
import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync, mkdtempSync, rmSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (k) => args.includes('--' + k);
const name = args.find((a) => !a.startsWith('--'));
const W = 1200, H = 800;
const URL0 = 'http://localhost:4179/?nostage&nomerge'; // nomerge：自查按一栋栋房子（userData.kind）找，合并网格后找不到（2026-12-06 性能第 2 步）。一口气生成（12-03 分阶段出图以后：软件渲染下每段之间画一帧要好几秒）
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9400 + Math.floor(Math.random() * 400);
if (!name && !flag('global')) { console.log('用法：node tools/check.mjs <景点名> | --global [--update-baseline] [--gpu]'); process.exit(1); }

const profile = mkdtempSync(join(tmpdir(), 'xihu-check-chrome-'));
const gpuArgs = flag('gpu') ? ['--use-angle=metal', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] : ['--headless=new', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'];
const chrome = spawn(CHROME, [...gpuArgs, `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, `--window-size=${W},${H}`, '--hide-scrollbars', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
// 不留没人管的 Chrome（2026-12-04，docs/proposals/proposal-gpu-2026-12-04.md 3.8）：进程退出、被中断时都关掉；总超时 20 分钟，卡住自动关掉退出
const killChrome = () => { try { chrome.kill('SIGKILL'); } catch {} };
process.on('exit', killChrome);
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { killChrome(); process.exit(130); });
setTimeout(() => { console.error('超时 20 分钟，关掉 Chrome 退出'); killChrome(); process.exit(2); }, 20 * 60_000).unref();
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
const frames = () => ev('window.__xihu?.invalidate?.(), new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 300))))');
const shot = async (file) => { await frames(); const d = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(file, Buffer.from(d.result.data, 'base64')); };
const cam = async (p, t) => { await ev(`window.__xihu.setCam(${JSON.stringify(p)}, ${JSON.stringify(t)})`); };

try {
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send('Page.enable');
  await send('Page.navigate', { url: URL0 });
  let ok = false;
  const tLoad = Date.now(); // 页面加载时间（2026-12-02：河道距离计算没建索引，页面要 64 秒才起来，用户以为打不开）
  for (let i = 0; i < 600 && !ok; i++) { await sleep(250); try { ok = await ev('!!window.__xihu && (!("__xihuReady" in window) || !!window.__xihuReady)'); } catch {} }
  const loadSeconds = +((Date.now() - tLoad) / 1000).toFixed(1);
  console.log(`页面加载 ${loadSeconds} 秒`);
  if (!ok) throw new Error('页面没有准备好（window.__xihu 不存在）');
  await ev(`for (const id of ['tabs','compass','hud','toast']) { const e = document.getElementById(id); if (e) e.style.display = 'none'; }`);
  await ev('window.__xihuFrozen = true'); // 冻住云和湖面，几张对比图之间画面不动

  if (flag('global')) {
    // 全局亮度参照点：机位和像素框（1200×800）。改了灯光、天空、色调就跑这个
    const refs = [
      { key: '泥土路', cam: [[-566, 6, 698], [-537, 3, 724]], box: [300, 612, 900, 625], stat: 'mean' },
      { key: '草地', cam: [[-280, 5, 470], [-324, 3, 433]], box: [900, 435, 1100, 455], stat: 'mean' },
      { key: '桥向阳墙', cam: [[-280, 5, 470], [-324, 3, 433]], box: [470, 410, 560, 440], stat: 'mean' },
      { key: '桥背光墙', cam: [[-370, 5, 400], [-324, 3, 433]], box: [380, 405, 560, 435], stat: 'median' },
    ];
    const dir = join(ROOT, 'checks', '_global');
    mkdirSync(dir, { recursive: true });
    for (const r of refs) { await cam(...r.cam); await shot(join(dir, `${r.key}.png`)); }
    writeFileSync(join(dir, 'refs.json'), JSON.stringify(refs));
    const py = spawnSync(process.env.PYTHON || 'python3.12', ['-I', join(ROOT, 'tools', 'check_analyze.py'), 'global', dir, join(ROOT, 'tools', 'check-baseline.json'), flag('update-baseline') ? '1' : '0'], { stdio: 'inherit' });
    process.exitCode = py.status ?? 1;
  } else {
    const lms = await ev('window.__xihu.landmarks');
    const lm = lms.find((l) => l.name === name);
    if (!lm) throw new Error(`没有这个景点：${name}（已有：${lms.map((l) => l.name).join('、')}）`);
    const [tx, ty, tz] = lm.view.target, [px, py0, pz] = lm.view.position;
    const r = Math.max(40, Math.hypot(px - tx, pz - tz) * 0.9);
    const views = [['主机位', [px, py0, pz], [tx, ty, tz]]];
    for (const [k, a] of [['北面', -Math.PI / 2], ['东面', 0], ['南面', Math.PI / 2], ['西面', Math.PI]]) views.push([k, [tx + r * Math.cos(a), ty + r * 0.35, tz + r * Math.sin(a)], [tx, ty, tz]]);
    views.push(['俯视', [tx, ty + r * 1.6, tz + 0.5], [tx, ty, tz]]);
    const d = Math.hypot(px - tx, pz - tz) || 1;
    views.push(['远看', [tx + ((px - tx) / d) * 600, 120, tz + ((pz - tz) / d) * 600], [tx, ty, tz]]);
    const dir = join(ROOT, 'checks', name);
    mkdirSync(dir, { recursive: true });
    const meta = [];
    for (const [k, p, t] of views) {
      await cam(p, t);
      await ev(`window.__xihu.show('all')`); await shot(join(dir, `${k}.png`));
      await ev(`window.__xihu.show('roof')`); await shot(join(dir, `_roof_${k}.png`));
      await ev(`window.__xihu.show('none')`); await shot(join(dir, `_sky_${k}.png`));
      // 不画植被：查屋面戳出、叠面闪烁时，树叶会干扰
      await ev(`window.__xihu.show('novege')`); await shot(join(dir, `_nv_${k}.png`));
      // 叠面闪烁：镜头挪 2 厘米再拍一张（主机位和两个侧面），两个面叠在一起的地方会一下这个一下那个
      if (['主机位', '东面', '西面'].includes(k)) {
        await cam([p[0] + 0.02, p[1] + 0.01, p[2] + 0.02], t); await shot(join(dir, `_nv2_${k}.png`)); await cam(p, t);
      }
      await ev(`window.__xihu.show('all')`);
      const ground = await ev(`Math.max(window.__xihu.heightAt(${p[0]}, ${p[2]}), 0)`);
      meta.push({ view: k, cam: p, target: t, camAboveGround: +(p[1] - ground).toFixed(2) });
      console.log(k);
    }
    // 檐角近景：每栋房屋、亭的四个檐角，斜下方 6 米往上看，镜头挪 2 厘米再拍一张（叠面闪烁；2026-12-02 硬山房墀头和封檐板同平面，固定机位查不出）
    {
      const corners = await ev(`window.__xihu.eaveCorners(${tx}, ${tz}, ${Math.max(30, lm.radius * 1.5)})`);
      await ev(`window.__xihu.show('novege')`);
      let i = 0;
      for (const [, c, d] of corners) {
        const p = [c[0] + d[0] * 5, c[1] - 1.2, c[2] + d[2] * 5];
        await cam(p, c); await shot(join(dir, `_nv_檐角${i}.png`));
        await cam([p[0] + 0.02, p[1] + 0.01, p[2] + 0.02], c); await shot(join(dir, `_nv2_檐角${i}.png`));
        i++;
      }
      await ev(`window.__xihu.show('all')`);
      writeFileSync(join(dir, 'eaves.json'), JSON.stringify(corners, null, 1));
      console.log(`檐角 ${i} 处`);
    }
    const near = Math.max(30, lm.radius * 1.5);
    const kinds = await ev(`window.__xihu.kindsNear(${tx}, ${tz}, ${near})`);
    const clash = await ev(`window.__xihu.treeClash(${tx}, ${tz}, ${near})`);
    const joints = await ev(`window.__xihu.bridgeJoints ? window.__xihu.bridgeJoints() : []`);
    const railJ = await ev(`window.__xihu.railJoints ? window.__xihu.railJoints() : []`);
    const revet = await ev(`window.__xihu.revetBottoms ? window.__xihu.revetBottoms() : []`);
    const heads = await ev(`window.__xihu.headCheck ? window.__xihu.headCheck() : []`);
    const yudai = await ev(`window.__xihu.yudaiCheck ? window.__xihu.yudaiCheck() : []`);
    const coplanar = await ev(`window.__xihu.coplanar ? window.__xihu.coplanar(${tx}, ${tz}, ${Math.max(30, lm.radius * 1.5)}) : []`);
    writeFileSync(join(dir, 'views.json'), JSON.stringify(meta, null, 1));
    writeFileSync(join(dir, 'scene.json'), JSON.stringify({ kinds, treeClash: clash, bridgeJoints: joints, railJoints: railJ, revetBottoms: revet, headCheck: heads, yudaiCheck: yudai, coplanar, loadSeconds }, null, 1));
    const py = spawnSync(process.env.PYTHON || 'python3.12', ['-I', join(ROOT, 'tools', 'check_analyze.py'), 'landmark', dir, name], { stdio: 'inherit' });
    process.exitCode = py.status ?? 1;
  }
} finally {
  cleanup();
}
