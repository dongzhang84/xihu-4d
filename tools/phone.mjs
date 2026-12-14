// 模拟手机量内存（2026-12-09 手机精简 3D 和加载 Part IV 第 1 步）。按用户的三星 Galaxy S20：Chrome 里横屏 800×360（12-13 起，原来竖屏 360×800）、3 倍像素、触屏、安卓 UA，CPU 放慢 6 倍。
// 内存按系统实际计费（footprint，含显卡），分页面进程（renderer）和显卡进程（gpu），在画面出来、西湖出齐、全部出齐三个时刻各记一次。
// 再加 keepcpu 开一次，读程序自己的估算（__xihu.memStats）：几何体、贴图、倒影、阴影、画布，各块几何体。
//   node tools/phone.mjs [--url http://localhost:4179/xihu-4d/] [--q force3d] [--thr 6] [--nostats]
//   --core：只量画面出来时（网址配 coreonly，不补别的景点），8 秒后回收垃圾再量。做开关实验用：--q 'force3d&coreonly&dbg=none'
//   --tour：全部出齐以后每个景点飞过去看几帧再量（看过的才传上显卡，这才是逛完以后的内存）
//   --tourskip 正则：逛的时候跳过名字对得上的景点（12-11 第 7 步：电脑上不进城，--tourskip '杭州城|鼓楼|吴山|城站|湖滨|铁路|胡|钱王祠|柳浪|昭庆'）。
//     逛的途中杭州城开始生成了（镜头进了城），等它生成完再逛一圈，城里的贴图看过了才算
//   --base：不进 3D（手机第 0 步的样子），8 秒后量一次，看浏览器本身占多少
//   网址自动加 ?force3d（第 0 步以后手机默认不进 3D）
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const flag = (k) => args.includes('--' + k);
// --pc：普通电脑（12-11，12-10 文档第 11 节第 6 条）：1366×768、1 倍像素、不是触屏、电脑 UA，CPU 慢 4 倍，网址不加 force3d（走完整版）
const PC = flag('pc');
const BASE = opt('url', 'http://localhost:4179/xihu-4d/'), Q = opt('q', PC ? '' : 'force3d'), THR = +opt('thr', PC ? '4' : '6');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MB = (b) => Math.round(b / 1048576);

function procs(dir) {
  const out = execFileSync('ps', ['-axo', 'pid=,args='], { encoding: 'utf8' }).split('\n').filter((l) => l.includes(dir));
  return out.map((l) => { const m = l.trim().match(/^(\d+)\s+(.*)$/); const a = m[2]; return { pid: +m[1], type: /--type=renderer/.test(a) ? 'renderer' : /--type=gpu-process/.test(a) ? 'gpu' : /--type=/.test(a) ? 'other' : 'browser' }; });
}
function footprint(pid) {
  try { const t = execFileSync('footprint', ['-f', 'bytes', String(pid)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); const m = t.match(/phys_footprint:\s*(\d+)/); return m ? +m[1] : 0; } catch { return 0; }
}
function mem(dir) {
  const r = { renderer: 0, gpu: 0, other: 0, browser: 0 };
  for (const p of procs(dir)) r[p.type] += footprint(p.pid);
  return r;
}

async function run(keepcpu) {
  const dir = mkdtempSync(join(tmpdir(), 'xihu-phone-'));
  const port = 9600 + Math.floor(Math.random() * 300);
  const ch = spawn(CHROME, ['--headless=new', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, '--disable-background-timer-throttling', 'about:blank'], { stdio: 'ignore' });
  let tg; for (let i = 0; i < 80 && !tg; i++) { await sleep(250); try { tg = await (await fetch(`http://localhost:${port}/json`)).json(); } catch {} }
  const ws = new WebSocket(tg.find((t) => t.type === 'page').webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const pend = {}; ws.onmessage = (m) => { const d = JSON.parse(m.data); if (pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  const evp = async (e) => (await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true })).result?.result?.value;
  const ev = async (e) => { const d = (await send('Runtime.evaluate', { expression: e, returnByValue: true })).result; if (d?.exceptionDetails) console.error('页面里出错：', JSON.stringify(d.exceptionDetails).slice(0, 300)); return d?.result?.value; };
  if (PC) await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false, screenWidth: 1366, screenHeight: 768 });
  else {
  await send('Emulation.setDeviceMetricsOverride', { width: 800, height: 360, deviceScaleFactor: 3, mobile: true, screenWidth: 800, screenHeight: 360 }); // 12-13 SOP 定稿：和 loadtime --phone 统一成横屏（原来竖屏 360×800）
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  }
  if (!PC) await send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-G981U) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' });
  if (THR > 1) await send('Emulation.setCPUThrottlingRate', { rate: THR });
  await send('Page.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__THREE_DEVTOOLS__ = new EventTarget(); window.__three = { scenes: [] };
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { const o = e.detail; if (o && o.isScene) window.__three.scenes.push(o); });
    // 显卡上实际申请了多少（包一层 WebGL2 的分配函数）：贴图按 texStorage2D / texImage2D 的尺寸，缓冲按 bufferData，渲染缓冲按 renderbufferStorage(Multisample)
    (() => { const G = WebGL2RenderingContext.prototype, B = window.__glBytes = { tex: 0, texN: 0, buf: 0, bufN: 0, rb: 0, big: [] };
      const bpp = (f) => ({ 0x8058: 4, 0x8C43: 4, 0x1908: 4, 0x8814: 16, 0x881A: 8, 0x822E: 4, 0x8230: 8, 0x8229: 1, 0x822B: 2, 0x88F0: 4, 0x81A6: 3, 0x8CAC: 4, 0x8CAD: 5, 0x81A5: 2, 0x8D48: 1 }[f] || 4);
      const ts = G.texStorage2D; G.texStorage2D = function (t, lv, f, w, h) { let b = 0, ww = w, hh = h; for (let i = 0; i < lv; i++) { b += ww * hh * bpp(f); ww = Math.max(1, ww >> 1); hh = Math.max(1, hh >> 1); } B.tex += b; B.texN++; if (b > 8e6) B.big.push([w, h, lv, f.toString(16), Math.round(b / 1048576)]); return ts.apply(this, arguments); };
      const ts3 = G.texStorage3D; G.texStorage3D = function (t, lv, f, w, h, d) { const b = w * h * d * bpp(f) * (lv > 1 ? 4 / 3 : 1); B.tex += b; B.texN++; if (b > 8e6) B.big.push([w, h, d, lv, Math.round(b / 1048576)]); return ts3.apply(this, arguments); };
      const ti = G.texImage2D; G.texImage2D = function (t, lv, f) { const a = arguments; let w = 0, h = 0; if (a.length >= 8) { w = a[3]; h = a[4]; } else { const s = a[5]; w = s?.width || s?.videoWidth || 0; h = s?.height || s?.videoHeight || 0; } if (lv === 0) { const b = w * h * 4; B.tex += b; B.texN++; if (b > 8e6) B.big.push(['img', w, h, Math.round(b / 1048576)]); } return ti.apply(this, a); };
      // 现存（减去释放的）：记下每个缓冲对象当前的大小，deleteBuffer 时减掉
      B.live = 0; const cur = new Map(), sz = new Map();
      const bb = G.bindBuffer; G.bindBuffer = function (t, o) { cur.set(t, o); return bb.apply(this, arguments); };
      const db = G.deleteBuffer; G.deleteBuffer = function (o) { B.live -= sz.get(o) || 0; sz.delete(o); return db.apply(this, arguments); };
      const bd = G.bufferData; G.bufferData = function (t, d) { const b = typeof d === 'number' ? d : d?.byteLength || 0; B.buf += b; B.bufN++; const o = cur.get(t); if (o) { B.live += b - (sz.get(o) || 0); sz.set(o, b); } return bd.apply(this, arguments); };
      const rs = G.renderbufferStorageMultisample; G.renderbufferStorageMultisample = function (t, sm, f, w, h) { B.rb += w * h * bpp(f) * Math.max(1, sm); return rs.apply(this, arguments); };
      const r1 = G.renderbufferStorage; G.renderbufferStorage = function (t, f, w, h) { B.rb += w * h * bpp(f); return r1.apply(this, arguments); };
    })();` });
  const qs = [Q, keepcpu ? 'keepcpu' : ''].filter(Boolean).join('&');
  const url = BASE + (qs ? (BASE.includes('?') ? '&' : '?') + qs : '');
  const t0 = Date.now(); await send('Page.navigate', { url });
  const marks = [], at = (s) => ((Date.now() - t0) / 1000).toFixed(1);
  if (flag('base')) { await sleep(8000); const m = mem(dir); ch.kill('SIGKILL'); return { marks: [['不进 3D（8 秒后）', at(), m]], peak: { renderer: m.renderer, gpu: m.gpu, sum: m.renderer + m.gpu } }; }
  let peak = { renderer: 0, gpu: 0, sum: 0 };
  const sample = () => { const m = mem(dir); const s = m.renderer + m.gpu; if (s > peak.sum) peak = { renderer: m.renderer, gpu: m.gpu, sum: s }; return m; };
  let stage = 0, first = null, heapEnd = 0, glEnd = null;
  for (let i = 0; i < 1200; i++) {
    await sleep(1000);
    const alive = await Promise.race([ev('1'), sleep(15000).then(() => null)]);
    if (alive !== 1) { marks.push(['页面没反应或被关掉', at(), sample()]); break; }
    const m = sample();
    if (stage === 0 && (await ev('!!window.__xihu'))) {
      marks.push(['画面出来', at(), m]); stage = 1;
      if (flag('core')) { // 只量画面出来时（配 ?coreonly）：等 8 秒，回收垃圾，再量
        await sleep(8000); await send('HeapProfiler.collectGarbage'); await sleep(1500);
        marks.push(['画面出来 8 秒后、回收垃圾', at(), sample()]); heapEnd = await ev('performance.memory?.usedJSHeapSize');
        first = await ev('JSON.stringify({ s: window.__xihu?.memStats?.(), d: (' + deep.toString() + ')(), heap: performance.memory?.usedJSHeapSize, gl: window.__glBytes })');
        break;
      }
      if (!keepcpu && !flag('nostats')) first = await ev('JSON.stringify({ s: window.__xihu?.memStats?.(), d: (' + deep.toString() + ')(), heap: performance.memory?.usedJSHeapSize })');
    }
    if (stage === 1 && (await ev('(window.__timing||[]).some(([l]) => l === "净慈寺外、清树" || l === "后台补景点完")'))) { marks.push(['西湖出齐', at(), m]); stage = 2; }
    if (await ev('!!window.__xihuAllDone')) { await sleep(3000); marks.push(['全部出齐（3 秒后）', at(), sample()]);
      if (flag('tour')) { // 逛一圈：每个景点的机位看几帧（看过的才传上显卡），模拟用户到处转过以后
        const n = await ev('__xihu.landmarks.length');
        const skip = opt('tourskip') ? new RegExp(opt('tourskip')) : null, names = JSON.parse(await ev('JSON.stringify(__xihu.landmarks.map((l) => l.name))'));
        const cityStarted = () => ev('(window.__timing || []).some((x) => /开始生成杭州城/.test(x[0]))'), cityBefore = await cityStarted();
        for (let pass = 0; pass < 2; pass++) {
        for (let k = 0; k < n; k++) { if (skip?.test(names[k])) continue; if (k % 10 === 0) console.error("逛到", k, "/", n, at()); await evp(`new Promise((r) => { const l = __xihu.landmarks[${k}]; __xihu.setCam(l.view.position, l.view.target); let i = 0; const f = () => { __xihu.invalidate(); if (++i < 4) requestAnimationFrame(f); else r(1); }; f(); })`); }
        if (pass === 1 || cityBefore || !(await cityStarted())) break;
        for (let w = 0; w < 600 && !(await ev('!!window.__xihuCityDone')); w++) await sleep(500); await sleep(5000); console.error('杭州城逛的途中生成完', at(), '，再逛一圈');
        }
        await sleep(2000); marks.push([`逛完 ${n} 个景点`, at(), sample()]);
      } await send('HeapProfiler.collectGarbage'); await sleep(1000); heapEnd = await ev('performance.memory?.usedJSHeapSize'); marks.push(['回收垃圾以后', at(), sample()]); glEnd = await ev('JSON.stringify(window.__glBytes)'); break; }
  }
  let stats = null;
  if (keepcpu) stats = await ev('JSON.stringify({ q: window.__quality, s: window.__xihu?.memStats?.(), d: (' + deep.toString() + ')() })'); // 拼字符串：deep 里有模板字符串，不能套在外层模板里
  ch.kill('SIGKILL'); await sleep(500); try { rmSync(dir, { recursive: true, force: true }); } catch {}
  if (keepcpu) console.error('keepcpu 这次：', marks.map((m) => m[0] + ' ' + m[1]).join('，'));
  return { marks, peak, stats: stats && JSON.parse(stats), first: first && JSON.parse(first), heapEnd, glEnd: glEnd && JSON.parse(glEnd) };
}

// 按种类拆（在页面里跑）：几何体分“实例化（树、草、石头这类重复的）”和“普通”，按名字粗分树木植被；贴图分程序画的（画布）、照片文件、数据贴图，列最大的几张
function deep() {
  const scene = window.__three.scenes.sort((a, b) => b.children.length - a.children.length)[0];
  const gB = (g) => { let b = g.index ? g.index.array.byteLength : 0; for (const k in g.attributes) b += g.attributes[k].array ? g.attributes[k].array.byteLength : 0; return b; };
  const seenG = new Set(), seenT = new Map(), cat = {};
  const add = (k, b) => { cat[k] = (cat[k] || 0) + b; };
  const veg = /树|tree|Tree|叶|leaf|veg|草|grass|柳|竹|松|bush|灌|林|forest|花/;
  scene.traverse((o) => {
    if (!o.geometry) return;
    let path = ''; for (let p = o; p && p !== scene; p = p.parent) path = (p.name || '') + '/' + path;
    const g = o.geometry;
    const kind = o.isInstancedMesh ? '实例化' : '普通';
    const v = veg.test(path) || veg.test(g.name || '') ? '树木植被' : '其他';
    if (!seenG.has(g)) { seenG.add(g); add(`几何体·${kind}·${v}`, gB(g)); }
    if (o.isInstancedMesh) add(`几何体·实例矩阵·${v}`, o.instanceMatrix.array.byteLength);
    if (o === scene.children.find((c) => c.isMesh && c.geometry?.attributes?.position?.count > 500000)) add('其中主地形', gB(g));
    for (const m of [].concat(o.material)) { if (!m) continue; for (const k in m) { const t = m[k]; if (t && t.isTexture && !seenT.has(t)) seenT.set(t, path); } }
  });
  const tex = [];
  for (const [t, path] of seenT) {
    const im = t.image || {}; const w = im.width || 0, h = im.height || 0;
    const b = w * h * 4 * (t.generateMipmaps !== false && !t.isRenderTargetTexture ? 4 / 3 : 1);
    const kind = t.isRenderTargetTexture ? '渲染目标' : t.isCompressedTexture ? '压缩' : t.isDataTexture ? '数据' : (im instanceof HTMLCanvasElement || (typeof OffscreenCanvas !== 'undefined' && im instanceof OffscreenCanvas) || t.isCanvasTexture) ? '程序画的' : '照片文件';
    add('贴图·' + kind, b);
    tex.push([Math.round(b / 1048576 * 10) / 10, kind, `${w}×${h}`, (t.userData?.srcKey || t.name || (im.src || '').split('/').pop() || '').slice(0, 30), path.split('/').filter(Boolean).slice(0, 2).join('/')]);
  }
  tex.sort((a, b) => b[0] - a[0]);
  const MB = (b) => Math.round(b / 1048576);
  // 同一张照片（同一个图片对象或同一个文件名）建了几次贴图：three.js 每个贴图对象各传一份上显卡
  const byImg = new Map(), byName = new Map();
  for (const [t] of seenT) { const im = t.image; if (!im || !im.src) continue; const n = im.src.split('/').pop().split('?')[0], im0 = im;
    const w = im.width || 0, h = im.height || 0, b = w * h * 4 * (t.generateMipmaps !== false ? 4 / 3 : 1);
    const r = byName.get(n) || { n: 0, b: 0, imgs: new Set(), sig: new Set() }; r.n++; r.b += b; r.imgs.add(im0); r.sig.add([t.wrapS, t.wrapT, t.minFilter, t.magFilter, t.anisotropy, t.colorSpace, t.generateMipmaps, t.flipY, t.format, t.type].join('/')); byName.set(n, r); }
  const dup = [...byName].map(([n, r]) => [n, r.n, r.imgs.size, Math.round(r.b / 1048576), [...r.sig].join(' | ')]).sort((a, b) => b[3] - a[3]);
  return { 照片按文件: dup.slice(0, 20), cat: Object.fromEntries(Object.entries(cat).map(([k, v]) => [k, MB(v)])), 贴图张数: seenT.size, 最大的贴图: tex.slice(0, 25) };
}

console.log(PC ? `模拟普通电脑（1366×768、1 倍像素，CPU 放慢 ${THR} 倍）· ${BASE} ?${Q}` : `模拟三星 Galaxy S20（360×800、3 倍像素、触屏，CPU 放慢 ${THR} 倍）· ${BASE} ?${Q}`);
const a = await run(false);
console.log('时刻\t秒\t页面进程 MB\t显卡进程 MB\t合计 MB');
for (const [k, s, m] of a.marks) console.log(`${k}\t${s}\t${MB(m.renderer)}\t${MB(m.gpu)}\t${MB(m.renderer + m.gpu)}`);
console.log(`最高\t\t${MB(a.peak.renderer)}\t${MB(a.peak.gpu)}\t${MB(a.peak.sum)}`);
console.log(`JS 堆：全部出齐、回收垃圾以后 ${MB(a.heapEnd)} MB`);
if (a.glEnd) { const g = a.glEnd; console.log(`全部出齐时显卡上申请的（累计）：贴图 ${MB(g.tex)} MB（${g.texN} 次）、缓冲 ${MB(g.buf)} MB（${g.bufN} 次，现存 ${MB(g.live ?? 0)} MB）、渲染缓冲 ${MB(g.rb)} MB`); }
if (a.first?.gl) { const g = a.first.gl; console.log(`显卡上申请的（累计，没减去释放的）：贴图 ${MB(g.tex)} MB（${g.texN} 次）、缓冲 ${MB(g.buf)} MB（${g.bufN} 次）、渲染缓冲 ${MB(g.rb)} MB · 大的：${JSON.stringify(g.big.slice(0, 15))}`); }
if (a.first) { console.log(`画面出来那一刻：JS 堆 ${MB(a.first.heap)} MB，程序估算`, JSON.stringify(a.first.s)); console.log('  按种类：', JSON.stringify(a.first.d?.cat), '贴图', a.first.d?.贴图张数, '张'); console.log('  照片按文件：', JSON.stringify(a.first.d?.照片按文件?.slice(0, 8))); console.log('  最大的贴图：', JSON.stringify(a.first.d?.最大的贴图?.slice(0, 12))); }
if (!flag('nostats')) {
  const b = await run(true);
  console.log('程序自己的估算（keepcpu，全部出齐）：', JSON.stringify(b.stats?.s));
  console.log('按种类：', JSON.stringify(b.stats?.d?.cat), '贴图', b.stats?.d?.贴图张数, '张');
  console.log('照片按文件（文件、贴图个数、图片对象个数、合计 MB）：'); for (const r of b.stats?.d?.照片按文件 ?? []) console.log('  ' + r.join('  '));
  console.log('最大的贴图（MB、种类、尺寸、名字、所在块）：'); for (const r of b.stats?.d?.最大的贴图 ?? []) console.log('  ' + r.join('  '));
}
