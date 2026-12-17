// 帧率、绘制次数、显存、材质种类测量（2026-12-06 性能诊断 Part II 第 0 步，docs/performance/性能诊断和优化-2026-12-06.md）
//   - 加载：能拖动（__xihu 出现）、全部生成完（__xihuReady）、最长卡顿（longtask）
//   - 全场：__xihu.memStats()（几何体、贴图、渲染目标、阴影图）、网格数、材质个数（按对象 / 按参数）、每块网格数和材质种类
//   - 逐个机位：__xihu.setCam 切过去，第一帧耗时，然后每帧 invalidate() 满档画 3 秒：帧率、帧时间中位数、最长一帧；每帧绘制调用、三角形
//
// 用法：
//   node tools/fps.mjs [--url http://localhost:4179/] [--dpr 2] [--views 断桥,吴山|all|key] [--json out.json] [--blocks]
//   --views key（默认）：全景 + 9 个代表机位；all：全部景点
//   --hash [--hashout f.json] [--hashonly]：几何指纹（每块一个哈希），只改速度的步骤前后必须相同
//   --gocity：出齐以后先把镜头飞到湖滨公园（电脑上杭州城等用户去了再生成，12-11），等城生成完再往下量
//   --budget：性能预算，超了退出码 1（新景点上线前跑，CLAUDE.md 第 15 条）
//   --passes / --cpu / --low / --profile：每遍调用、render 的 CPU 时间、降档时一次 render 多久、帧的 CPU 采样
//   --blocks：打印每块（scene 直接子物件）的网格数、材质对象数、材质参数种类
//   --thr 4：CPU 放慢几倍（普通电脑模拟，2026-12-08 Part VII），加载完以后才放慢（加载时间用 tools/loadtime.mjs 量），--thrload 从一开始就放慢
//   --size 1366x768：窗口大小。档位用网址指定（--url '...?quality=mid'）。倒影、阴影各占多少：网址加 dbg=norefl / noshadow / none
//   --toggle 'JS 表达式（用 v）' [--rounds 4]：每个机位在同一页面里把 v 设成 true / false 交替量 3 秒，轮数 rounds，各取平均（12-15 加：分开打开页面量，机器发热、别的程序抢显卡会把差别盖掉。例：--toggle '__wlmOut.group.visible = v'）
//   --byblock：每个机位一帧里绘制次数按“哪一遍（主画面 / 阴影 / 倒影）× 哪一块”分，列前 12
// 默认无头 Chrome + Metal，窗口 1728×1000、两倍像素（和用户的 Retina 笔记本一样）。
import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const flag = (k) => args.includes('--' + k);
const URL0 = opt('url', 'http://localhost:4179/');
const DPR = opt('dpr', '2');
const THR = +opt('thr', '1'), [WW, WH] = opt('size', '1728x1000').split('x');
const KEY = ['断桥', '三潭印月', '杭州城', '吴山', '北高峰', '郭庄', '龙井', '灵隐寺', '城站'];
const MAIN = ['断桥', '三潭印月', '吴山', '灵隐寺', '杭州城']; // Part VII 第 2 节的主要视角（加上全景）：--views main
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9600 + Math.floor(Math.random() * 150);
const profile = mkdtempSync(join(tmpdir(), 'xihu-fps-chrome-'));
const chrome = spawn(CHROME, ['--headless=new', '--use-angle=metal', '--enable-gpu', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, `--window-size=${WW},${WH}`, `--force-device-scale-factor=${DPR}`, '--no-first-run', '--disable-background-timer-throttling', 'about:blank'], { stdio: 'ignore' });
const killChrome = () => { try { chrome.kill('SIGKILL'); } catch {} try { rmSync(profile, { recursive: true, force: true }); } catch {} };
process.on('exit', killChrome);
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { killChrome(); process.exit(130); });
setTimeout(() => { console.error('超时，关掉 Chrome 退出'); killChrome(); process.exit(2); }, 25 * 60_000).unref();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let targets;
for (let i = 0; i < 80 && !targets; i++) { await sleep(250); try { targets = await (await fetch(`http://localhost:${PORT}/json`)).json(); } catch {} }
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = {};
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => { const d = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (d.result?.exceptionDetails) throw new Error(JSON.stringify(d.result.exceptionDetails).slice(0, 400)); return d.result?.result?.value; };

await send('Page.enable');
if (THR > 1 && flag('thrload')) await send('Emulation.setCPUThrottlingRate', { rate: THR });
// 页面脚本跑之前：长任务观察；three.js 的 devtools 钩子拿 scene、renderer（只读，不改场景）
await send('Page.addScriptToEvaluateOnNewDocument', { source: `
  window.__perf = { long: [] };
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__perf.long.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true }); } catch {}
  window.__THREE_DEVTOOLS__ = new EventTarget();
  window.__three = { scenes: [], renderers: [] };
  window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { const o = e.detail; if (o && o.isScene) window.__three.scenes.push(o); else if (o && o.isWebGLRenderer) window.__three.renderers.push(o); });` });
// 带 keepcpu（2026-12-07）：全部出齐以后程序会放掉 JS 里的几何数据和画布（省内存），几何指纹、显存估算要读它们
// 带 noattract（12-11）：开场镜头会自己绕断桥转，手机版远处的树按离镜头远近换，指纹得在开场机位量
await send('Page.navigate', { url: URL0 + (URL0.includes('?') ? '&' : '?') + 'keepcpu&noattract' });
const t0 = Date.now();
let drag = null;
while (!(await ev('!!window.__xihuReady'))) { if (drag === null && (await ev('!!window.__xihu'))) drag = Date.now() - t0; await sleep(200); if (Date.now() - t0 > 300e3 * Math.max(1, THR / 2)) throw new Error('没生成完'); }
if (flag('gocity')) {
  const tc = Date.now();
  await ev(`(() => { const l = __xihu.landmarks.find((x) => x.name === '湖滨公园'); const a = (v) => (Array.isArray(v) ? v : [v.x, v.y, v.z]); __xihu.setCam(a(l.view.position), a(l.view.target)); })()`);
  while (!(await ev('!!window.__xihuCityDone'))) { await sleep(300); if (Date.now() - tc > 300e3) throw new Error('杭州城没生成完'); }
  await sleep(5000); // 合并、传贴图
  console.log(`杭州城：镜头飞过去以后 ${((Date.now() - tc - 5000) / 1000).toFixed(1)} 秒生成完`);
}
const ready = Date.now() - t0;
if (THR > 1 && !flag('thrload')) await send('Emulation.setCPUThrottlingRate', { rate: THR });
await sleep(1500);
const long = await ev('window.__perf.long');
const longest = long.reduce((m, l) => Math.max(m, l[1]), 0);
if (flag('long')) console.log('长任务（开始毫秒, 时长）> 500：' + JSON.stringify(long.filter((l) => l[1] > 500)) + ' · 能拖动在 ' + drag + ' 毫秒左右');
console.log(`页面 ${URL0}（${DPR} 倍像素，窗口 ${WW}×${WH}${THR > 1 ? `，CPU 放慢 ${THR} 倍` : ''}，档位 ${await ev('window.__quality')}）`);
console.log(`能拖动 ${(drag / 1000).toFixed(1)} 秒 · 全部生成完 ${(ready / 1000).toFixed(1)} 秒 · 最长卡顿 ${longest} 毫秒（共 ${long.length} 个长任务）`);
const ms = await ev('window.__mergeStats ?? null'); if (ms) console.log('合并：' + JSON.stringify(ms));

// 全场：显存估算、网格数、材质个数（对象 / 参数）
const census = await ev(`(() => {
  const scene = window.__three.scenes.sort((a, b) => b.children.length - a.children.length)[0];
  const tex = (t) => t ? t.uuid : '';
  const sig = (m) => [m.type, m.color?.getHexString(), m.emissive?.getHexString(), m.roughness, m.metalness, tex(m.map), tex(m.normalMap), tex(m.roughnessMap), tex(m.aoMap), tex(m.alphaMap), tex(m.bumpMap), m.alphaTest, m.transparent, m.opacity, m.side, m.vertexColors, m.flatShading, m.polygonOffset, m.polygonOffsetFactor, m.depthWrite, m.envMapIntensity, JSON.stringify(m.userData || {})].join('|');
  const allObj = new Set(), allSig = new Set(); let meshes = 0, inst = 0;
  const blocks = [];
  for (const ch of scene.children) {
    const o1 = new Set(), s1 = new Set(); let n = 0;
    ch.traverse((o) => { if (!o.isMesh) return; n++; meshes++; if (o.isInstancedMesh) inst++; for (const m of [].concat(o.material)) { if (!m) continue; o1.add(m); s1.add(sig(m)); allObj.add(m); allSig.add(sig(m)); } });
    if (n) blocks.push({ name: ch.name || ch.type, meshes: n, mats: o1.size, kinds: s1.size });
  }
  blocks.sort((a, b) => b.meshes - a.meshes);
  const r = window.__three.renderers[0];
  return { meshes, inst, mats: allObj.size, kinds: allSig.size, blocks, gl: r ? { geometries: r.info.memory.geometries, textures: r.info.memory.textures, programs: r.info.programs?.length } : null, mem: window.__xihu.memStats() };
})()`);
const m = census.mem;
console.log(`显存估算：几何体 ${m.几何体MB} MB（${m.几何体个数} 个）、贴图 ${m.贴图MB} MB（${m.贴图个数} 张）、倒影渲染目标 ${m.倒影渲染目标MB} MB、阴影图 ${m.阴影图MB} MB · 已上传：几何体 ${census.gl?.geometries}、贴图 ${census.gl?.textures}、着色器 ${census.gl?.programs}`);
console.log(`网格 ${census.meshes} 个（实例化 ${census.inst}）· 材质对象 ${census.mats} 个 · 按参数 ${census.kinds} 种`);
if (flag('blocks')) { console.log('块\t网格\t材质对象\t材质参数种类'); for (const b of census.blocks.slice(0, 60)) console.log(`${b.name}\t${b.meshes}\t${b.mats}\t${b.kinds}`); }

// --hash：几何指纹（2026-12-06）。每块（scene 直接子物件）把所有网格的世界矩阵、顶点属性、索引、实例矩阵按遍历顺序做 FNV 哈希。
// 只改速度不改结果的步骤（第 1、3 步）前后指纹必须逐块相同
if (flag('hash')) {
  const h = await ev(`(() => {
    const scene = window.__three.scenes.sort((a, b) => b.children.length - a.children.length)[0];
    scene.updateMatrixWorld(true);
    const fnv = (h, arr) => { const u = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength); for (let i = 0; i < u.length; i++) { h ^= u[i]; h = Math.imul(h, 16777619) >>> 0; } return h; };
    const out = {}; let all = 2166136261;
    for (const ch of scene.children) {
      let hh = 2166136261, n = 0;
      ch.traverse((o) => { if (!o.isMesh && !o.isLine && !o.isPoints) return; n++; hh = fnv(hh, new Float32Array(o.matrixWorld.elements)); const g = o.geometry; for (const k of Object.keys(g.attributes).sort()) hh = fnv(hh, g.attributes[k].array); if (g.index) hh = fnv(hh, g.index.array); if (o.isInstancedMesh) hh = fnv(hh, o.instanceMatrix.array); });
      const key = (ch.name || ch.type) + '#' + n; out[key] = (out[key] ? out[key] + ',' : '') + hh.toString(16); if (ch.name !== '积云') all = Math.imul(all ^ hh, 16777619) >>> 0; // 云随时间飘，不进总指纹
    }
    return { all: all.toString(16), out };
  })()`);
  console.log('几何指纹 ' + h.all);
  if (opt('hashout')) writeFileSync(opt('hashout'), JSON.stringify(h, null, 1));
  if (flag('hashonly')) { killChrome(); process.exit(0); }
}

// --texdup：贴图内容重复（2026-12-06 诊断）：每张贴图缩成 8×8 取指纹，按“尺寸 + 指纹”分组，看有多少张其实是同一种
if (flag('texdup')) {
  const r = await ev(`(() => {
    const scene = window.__three.scenes.sort((a, b) => b.children.length - a.children.length)[0];
    const texs = new Set(); scene.traverse((o) => { const ms = [].concat(o.material || []); for (const m of ms) for (const k in m) { const v = m[k]; if (v && v.isTexture) texs.add(v); } });
    const c = document.createElement('canvas'); c.width = c.height = 8; const g = c.getContext('2d', { willReadFrequently: true });
    const groups = new Map(); let n = 0, srcs = new Set();
    for (const t of texs) { const im = t.image; if (!im || !(im.width > 0)) continue; n++; srcs.add(t.source.uuid);
      let fp = ''; try { g.clearRect(0, 0, 8, 8); g.drawImage(im, 0, 0, 8, 8); fp = Array.from(g.getImageData(0, 0, 8, 8).data).join(','); } catch (e) { fp = 'x' + t.uuid; }
      const k = im.width + 'x' + im.height + '|' + fp; const e = groups.get(k) || { n: 0, src: new Set(), name: t.name || (t.userData && t.userData.srcKey) || '', size: im.width + 'x' + im.height, users: new Set() }; e.n++; e.src.add(t.source.uuid); groups.set(k, e); t.__grp = e; }
    scene.traverse((o) => { const ms = [].concat(o.material || []); for (const m of ms) for (const k in m) { const v = m[k]; if (v && v.isTexture && v.__grp && v.__grp.users.size < 6) v.__grp.users.add(k + ':' + (o.name || o.parent?.name || '') + '/' + (m.name || m.color?.getHexString())); } });
    const top = [...groups.values()].filter((e) => e.src.size > 1).sort((a, b) => b.src.size - a.src.size).slice(0, 12).map((e) => [e.src.size, e.size, e.name, [...e.users].join(' ; ')]);
    return { 贴图: n, 不同Source: srcs.size, 按内容分组: groups.size, 重复最多的: top };
  })()`);
  console.log('贴图内容重复：' + JSON.stringify(r));
}

// 逐个机位
const all = await ev('__xihu.landmarks.map((l) => l.name)');
const vs = opt('views', 'key');
const views = ['全景', ...(vs === 'all' ? all : vs === 'key' ? KEY : vs === 'main' ? MAIN : vs.split(','))];
const rows = [];
console.log('机位\t第一帧ms\t帧率\t中位ms\t最长ms\t每帧调用\t三角形(万)');
for (const n of views) {
  const first = await ev(`new Promise((res) => { const l = __xihu.landmarks.find((x) => x.name === ${JSON.stringify(n)}); const v = l ? l.view : { position: [700, 2200, 3000], target: [-600, 0, 1300] }; const a = performance.now(); __xihu.setCam(v.position, v.target); requestAnimationFrame(() => requestAnimationFrame(() => res(Math.round(performance.now() - a)))); })`);
  if (flag('profile')) { await send('Profiler.enable'); await send('Profiler.setSamplingInterval', { interval: 200 }); await send('Profiler.start'); }
  const f = await ev(`new Promise((res) => { const d = []; let last = performance.now(); const end = last + 3000; const step = () => { __xihu.invalidate(); const n = performance.now(); d.push(n - last); last = n; if (n < end) requestAnimationFrame(step); else { d.shift(); d.sort((a, b) => a - b); res({ fps: +(1000 * d.length / 3000).toFixed(1), p50: +d[d.length >> 1].toFixed(1), max: Math.round(d[d.length - 1]) }); } }; requestAnimationFrame(step); })`);
  if (opt('toggle')) {
    const R = +opt('rounds', '4'), acc = { true: [], false: [] };
    for (let k = 0; k < R; k++) for (const v of k % 2 ? [false, true] : [true, false]) {
      await ev(`(() => { const v = ${v}; ${opt('toggle')}; __xihu.invalidate(); })()`); await sleep(800);
      acc[v].push(await ev(`new Promise((res) => { const d = []; let last = performance.now(); const end = last + 3000; const step = () => { __xihu.invalidate(); const n = performance.now(); d.push(n - last); last = n; if (n < end) requestAnimationFrame(step); else { d.shift(); d.sort((a, b) => a - b); res({ fps: +(1000 * d.length / 3000).toFixed(1), p50: +d[d.length >> 1].toFixed(1), max: Math.round(d[d.length - 1]) }); } }; requestAnimationFrame(step); })`));
    }
    const avg = (a, k) => +(a.reduce((x, y) => x + y[k], 0) / a.length).toFixed(1);
    console.log(`   开关对照 ${n}（${R} 轮，交替）：开 帧率 ${acc.true.map((x) => x.fps).join(' / ')} 平均 ${avg(acc.true, 'fps')}、中位 ${avg(acc.true, 'p50')} ms · 关 帧率 ${acc.false.map((x) => x.fps).join(' / ')} 平均 ${avg(acc.false, 'fps')}、中位 ${avg(acc.false, 'p50')} ms · 开比关 ${(100 * (avg(acc.true, 'fps') / avg(acc.false, 'fps') - 1)).toFixed(1)}%`);
    await ev(`(() => { const v = true; ${opt('toggle')}; })()`);
  }
  if (flag('profile')) {
    const { result } = await send('Profiler.stop'); const p = result.profile, by = new Map(p.nodes.map((x) => [x.id, x])), self = new Map(); let tot = 0;
    for (let k = 0; k < p.samples.length; k++) { const nd = by.get(p.samples[k]), dt = (p.timeDeltas[k + 1] ?? 0) / 1000; tot += dt; const key = `${nd.callFrame.functionName || '(匿名)'} ${nd.callFrame.url.split('/').pop()}:${nd.callFrame.lineNumber + 1}`; self.set(key, (self.get(key) ?? 0) + dt); }
    console.log('   CPU 自身耗时前 12（共 ' + Math.round(tot) + ' ms）：' + [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${Math.round(v)} ${k}`).join(' | '));
  }
  const fi = await ev('__xihu.framePasses()');
  if (flag('passes')) console.log('   ' + JSON.stringify(fi.passes));
  if (flag('low')) { // 降档（只画主画面，不画倒影、阴影）时一次 render 多久：先停 1.2 秒等它降档
    await sleep(1200); const lt = await ev(`new Promise((res) => { const r = window.__three.renderers[0], r0 = r.render, times = []; let depth = 0; r.render = function (...a) { depth++; const t = performance.now(); r0.apply(this, a); depth--; if (!depth) times.push(+(performance.now() - t).toFixed(1)); }; setTimeout(() => { r.render = r0; res(times.slice(0, 12)); }, 2500); })`); console.log('   降档时每次 render（毫秒）：' + JSON.stringify(lt) + '，档位 ' + (await ev('__xihu.idleMode()')));
  }
  if (flag('cpu')) { // 一帧里 renderer.render 在 CPU 上花多久（含阴影、倒影）：接近帧时间 = CPU 卡；远小于 = 显卡卡
    const c = await ev(`new Promise((res) => { const r = window.__three.renderers[0], r0 = r.render; let acc = 0, n = 0; r.render = function (...a) { const t = performance.now(); r0.apply(this, a); acc += performance.now() - t; }; const d = []; let last = performance.now(); const step = () => { __xihu.invalidate(); const now = performance.now(); d.push([now - last, acc]); acc = 0; last = now; if (d.length < 40) requestAnimationFrame(step); else { r.render = r0; d.splice(0, 2); res({ frame: +(d.reduce((s, x) => s + x[0], 0) / d.length).toFixed(1), cpu: +(d.reduce((s, x) => s + x[1], 0) / d.length).toFixed(1) }); } }; requestAnimationFrame(step); })`);
    console.log(`   帧 ${c.frame} ms，其中 renderer.render 在 CPU 上 ${c.cpu} ms`);
  }
  if (flag('byblock')) { // 一帧里每次绘制记到“哪一遍 × 哪一块”：遍按相机分（阴影是正交相机、倒影是镜子相机），块是 scene 直接子物件
    const bb = await ev(`new Promise((res) => {
      const r = window.__three.renderers[0], scene = window.__three.scenes.sort((a, b) => b.children.length - a.children.length)[0], f0 = r.renderBufferDirect, cnt = new Map();
      const top = (o) => { while (o.parent && o.parent !== scene) o = o.parent; return o.name || o.type; };
      r.renderBufferDirect = function (cam, sc, geo, mat, obj, grp) { const pass = cam.isOrthographicCamera ? '阴影' : cam.name ? '倒影·' + cam.name : (r.getRenderTarget() ? '倒影/离屏' : '主画面'); const k = pass + '|' + top(obj); cnt.set(k, (cnt.get(k) || 0) + 1); return f0.apply(this, arguments); };
      requestAnimationFrame(() => { cnt.clear(); __xihu.invalidate(); requestAnimationFrame(() => { r.renderBufferDirect = f0; const byPass = {}; for (const [k, v] of cnt) { const p = k.split('|')[0]; byPass[p] = (byPass[p] || 0) + v; } res({ byPass, top: [...cnt.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12) }); }); });
    })`);
    console.log('   每遍调用：' + JSON.stringify(bb.byPass) + '\n   前 12（遍|块 次数）：' + bb.top.map(([k, v]) => k + ' ' + v).join('，'));
  }
  if (flag('who')) { // --who：阴影、倒影里次数最多的东西，按从 scene 往下三层的名字分（找能合并、能不画的）
    const bb = await ev(`new Promise((res) => {
      const r = window.__three.renderers[0], scene = window.__three.scenes.sort((a, b) => b.children.length - a.children.length)[0], f0 = r.renderBufferDirect, cnt = new Map();
      const path = (o) => { const p = []; while (o && o !== scene) { p.unshift(o.name || o.type); o = o.parent; } return p.slice(0, 3).join('/') + (p.length > 3 ? '/…' : ''); };
      r.renderBufferDirect = function (cam, sc, geo, mat, obj, grp) { const pass = cam.isOrthographicCamera ? '阴影' : (r.getRenderTarget() ? '倒影' + cam.layers.mask + (r.getRenderTarget().width) : '主画面'); const k = pass + '|' + path(obj) + '|' + (obj.isInstancedMesh ? '实例' : obj.type); cnt.set(k, (cnt.get(k) || 0) + 1); return f0.apply(this, arguments); };
      requestAnimationFrame(() => { cnt.clear(); __xihu.invalidate(); requestAnimationFrame(() => { r.renderBufferDirect = f0; res([...cnt.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40)); }); });
    })`);
    console.log(bb.map(([k, v]) => '   ' + v + '\t' + k).join('\n'));
  }
  if (flag('tier')) console.log('   自动降档：' + JSON.stringify(await ev('window.__autoTier')));
  const row = { view: n, first, ...f, calls: fi.total.calls, mtris: +(fi.total.ktris / 10).toFixed(0) };
  rows.push(row);
  console.log([n, first, f.fps, f.p50, f.max, row.calls, row.mtris].join('\t'));
}
// --budget：性能预算（2026-12-06 性能第 4 步，docs/performance/性能诊断和优化-2026-12-06.md）。12-04 到 12-06 景点一个个加、没人看总量，每帧调用从 1 万涨到 6 万。
// 新景点上线前跑一次（CLAUDE.md 第 15 条），超了就报错（退出码 1）
const BUDGET = { 每帧调用: 20000, 网格: 4500, 显卡贴图: 800, 能拖动秒: 14 };
if (flag('budget')) {
  const bad = [];
  for (const r of rows) if (r.calls > BUDGET.每帧调用) bad.push(`${r.view} 每帧调用 ${r.calls} > ${BUDGET.每帧调用}`);
  if (census.meshes > BUDGET.网格) bad.push(`网格 ${census.meshes} > ${BUDGET.网格}（新景点的网格没合并？看 console 的 [合并] 那行）`);
  if ((census.gl?.textures ?? 0) > BUDGET.显卡贴图) bad.push(`显卡上的贴图 ${census.gl.textures} > ${BUDGET.显卡贴图}（同一种贴图每次重画？用 generators/texMemo.ts）`);
  if (drag / 1000 > BUDGET.能拖动秒) bad.push(`能拖动 ${(drag / 1000).toFixed(1)} 秒 > ${BUDGET.能拖动秒}（本地生产构建）`);
  console.log(bad.length ? '✗ 超预算：\n  ' + bad.join('\n  ') : `✓ 预算内（每帧调用 ≤ ${BUDGET.每帧调用}、网格 ≤ ${BUDGET.网格}、显卡贴图 ≤ ${BUDGET.显卡贴图}、能拖动 ≤ ${BUDGET.能拖动秒} 秒）`);
  if (bad.length) { killChrome(); process.exit(1); }
}
if (opt('json')) writeFileSync(opt('json'), JSON.stringify({ url: URL0, dpr: DPR, drag, ready, longest, census, rows }, null, 1));
killChrome();
process.exit(0);
