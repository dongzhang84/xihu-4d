// 加载时间和加载时卡不卡（2026-12-08 Part VII 第 1、2 步）。口径按 Part VII 第 2 节：画面出来（第一帧真画完）、西湖出齐、全部出齐，
// 都从开始打开网址算（含下载）。加载过程中每帧都请程序重画（像用户一直在拖），记帧间隔：中位数、超过 0.2 / 0.5 秒的停顿，
// 每次停顿对到当时正在做的那一步（__timing 里停顿开始以后的第一笔；杭州城里面按 __cityTiming 再细分）。
//   node tools/loadtime.mjs [--url http://localhost:4179/xihu-4d/ | --online] [--thr 4] [--size 1366x768] [--dpr 1] [--quality mid] [--runs 2] [--stalls] [--mobile] [--net 4g|3g]
//   --online：从线上 https://dongzhang84.github.io/xihu-4d/ 打开
//   --stalls：列出每次超过 0.2 秒的停顿和对到的那一步
//   --phone：统一的手机模拟（S20 横屏 800×360、3 倍、触屏、安卓 UA、CPU 慢 6 倍、4G），并确认真走了手机精简版（12-13 SOP 定稿）
//   --dumptm f.json：每一步的计时（__timing）存成 f-1.json、f-2.json……（12-13 加，按步比新旧版）
//   --idle：不请程序重画（像打开以后人不动，12-09 第 2 步加）。这时帧间隔只是程序自己画的帧，不代表拖起来卡不卡
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const flag = (k) => args.includes('--' + k);
let URL0 = flag('online') ? 'https://dongzhang84.github.io/xihu-4d/' : opt('url', 'http://localhost:4179/xihu-4d/');
if (opt('quality')) URL0 += (URL0.includes('?') ? '&' : '?') + 'quality=' + opt('quality');
// --phone（12-13 性能验收 SOP 定稿）：统一的手机模拟，按用户的 S20 横屏：800×360、3 倍像素、触屏、安卓 UA、CPU 慢 6 倍、4G。
//   打开以后确认 __phone、__xihuLite（12-13 以前的版本是网址里的 ?lite）都是真的（真走了手机精简版），不是就算测试无效、退出码 2
const PHONE = flag('phone');
const THR = +opt('thr', PHONE ? '6' : '1'), [W, H] = opt('size', PHONE ? '800x360' : '1366x768').split('x').map(Number), DPR = +opt('dpr', PHONE ? '3' : '1'), RUNS = +opt('runs', '1');
const MOBILE = PHONE || flag('mobile'), NET = opt('net', PHONE ? '4g' : '');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function once() {
  const PORT = 9400 + Math.floor(Math.random() * 300), prof = mkdtempSync(join(tmpdir(), 'xihu-lt-'));
  const ch = spawn(CHROME, ['--headless=new', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', `--remote-debugging-port=${PORT}`, `--user-data-dir=${prof}`, `--window-size=${W},${H}`, '--disable-background-timer-throttling', '--disable-cache', 'about:blank'], { stdio: 'ignore' });
  const end = () => { try { ch.kill('SIGKILL'); } catch {} try { rmSync(prof, { recursive: true, force: true }); } catch {} };
  try {
    let tg; for (let i = 0; i < 80 && !tg; i++) { await sleep(250); try { tg = await (await fetch(`http://localhost:${PORT}/json`)).json(); } catch {} }
    const ws = new WebSocket(tg.find((t) => t.type === 'page').webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
    let id = 0; const pend = {}; ws.onmessage = (m) => { const d = JSON.parse(m.data); if (pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
    const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); setTimeout(() => r({}), 60000); });
    const ev = async (e) => { const r = (await send('Runtime.evaluate', { expression: e, returnByValue: true })).result; if (r?.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 300)); return r?.result?.value; };
    await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: DPR, mobile: MOBILE, screenWidth: W, screenHeight: H });
    if (PHONE) await send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-G981U) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' });
    if (MOBILE) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    // --net 4g：手机 4G 网络（下行 12 Mbps、上行 3 Mbps、来回 70 毫秒，12-10 加），--net 3g：下行 1.6 Mbps、来回 150 毫秒
    { const N = { '4g': [12, 3, 70], '3g': [1.6, 0.75, 150] }[NET]; if (N) await send('Network.emulateNetworkConditions', { offline: false, downloadThroughput: N[0] * 125000, uploadThroughput: N[1] * 125000, latency: N[2] }); }
    if (THR > 1) await send('Emulation.setCPUThrottlingRate', { rate: THR });
    // 帧间隔记录：程序挂上 __xihu 以后，每个 rAF 请它重画一次（像用户一直在拖），记 rAF 时刻
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      window.__lt = { f: [] };${flag('idle') ? ' window.__ltIdle = true;' : ''}
      const step = (t) => { if (window.__xihu) { window.__lt.f.push(t); if (!window.__ltIdle) try { window.__xihu.invalidate(); } catch {} } if (!window.__xihuReady || !window.__lt.stop) requestAnimationFrame(step); };
      requestAnimationFrame(step);` });
    await send('Page.navigate', { url: URL0 });
    const T0 = Date.now();
    for (;;) { await sleep(500); if (await ev('!!window.__xihuReady')) break; if (Date.now() - T0 > 40 * 60_000) throw new Error('40 分钟没出齐'); }
    await sleep(300);
    if (PHONE) { const f = await ev("JSON.stringify([!!window.__phone, !!window.__xihuLite || new URLSearchParams(location.search).has('lite')])"); if (f !== '[true,true]') { console.error(`测试无效：没走手机精简版（__phone、__xihuLite = ${f}）`); process.exit(2); } }
    const d = JSON.parse(await ev('window.__lt.stop = 1, JSON.stringify({ f: window.__lt.f, tm: window.__timing, city: window.__cityTiming || null, q: window.__quality, plan: window.__cityPlan || null, auto: window.__autoTier || null })'));
    return d;
  } finally { end(); }
}

const fmt = (ms) => (ms / 1000).toFixed(1);
for (let k = 0; k < RUNS; k++) {
  const d = await once();
  if (opt('dumptm')) (await import('node:fs')).writeFileSync(opt('dumptm').replace('.json', `-${k + 1}.json`), JSON.stringify(d.tm)); // --dumptm f.json：每一步的计时存下来（12-13 按步比新旧版）
  const tm = new Map(d.tm), at = (n) => tm.get(n);
  const first = at('第一帧画完'), lake = at('净慈寺外、清树') ?? at('后台补景点完'), all = at('后台补景点完') ?? at('杭州城');
  // 帧间隔：第一帧画完到全部出齐；分西湖段、杭州城段
  const f = d.f.filter((t) => t >= first - 1);
  const gaps = []; for (let i = 1; i < f.length; i++) gaps.push([f[i - 1], f[i] - f[i - 1]]);
  const stat = (g) => { if (!g.length) return '—'; const s = g.map((x) => x[1]).sort((a, b) => a - b); return `中位 ${Math.round(s[s.length >> 1])} ms，>0.2 秒 ${s.filter((x) => x > 200).length} 次，>0.5 秒 ${s.filter((x) => x > 500).length} 次，最长 ${fmt(s[s.length - 1])} 秒`; };
  const cityStart = at('开始生成杭州城（西湖已能拖动）');
  console.log(`[${k + 1}] ${URL0}（CPU ${THR} 倍，${W}×${H}×${DPR}，档位 ${d.q}${d.plan ? `，杭州城记录 ${d.plan.used ? '用上' : '没用：' + d.plan.why}` : ''}）`);
  console.log(`    画面出来 ${fmt(first)} 秒 · 西湖出齐 ${fmt(lake)} 秒 · 全部出齐 ${fmt(all)} 秒`);
  if (d.auto?.log?.length) console.log(`    自动降档：${d.auto.log.join('，')}（最后 ${d.auto.tier}）`);
  console.log(`    加载时帧间隔：西湖段 ${stat(gaps.filter((g) => g[0] < (cityStart ?? Infinity)))} · 杭州城段 ${stat(gaps.filter((g) => g[0] >= (cityStart ?? Infinity)))}`);
  if (flag('stalls')) {
    // 停顿对到那一步：停顿开始以后第一笔 __timing（这一笔结束时那一步才做完），杭州城里面再按城内分段
    const marks = d.tm.slice().sort((a, b) => a[1] - b[1]);
    const cityMarks = d.city && cityStart != null ? d.city.map(([n, ms]) => [n, cityStart + ms]) : [];
    const by = new Map();
    for (const [t0, g] of gaps) {
      if (g <= 200) continue;
      let name = (marks.find(([, ms]) => ms >= t0) ?? ['（之后）'])[0];
      if (name === '城站' || name === '杭州城') { const cm = cityMarks.find(([, ms]) => ms >= t0); if (cm) name = '杭州城·' + cm[0]; }
      const e = by.get(name) ?? { n: 0, sum: 0, max: 0 }; e.n++; e.sum += g; e.max = Math.max(e.max, g); by.set(name, e);
    }
    console.log('    超过 0.2 秒的停顿，按那一步合计（次数、合计秒、最长秒）：');
    for (const [n, e] of [...by.entries()].sort((a, b) => b[1].sum - a[1].sum)) console.log(`      ${n}\t${e.n}\t${fmt(e.sum)}\t${fmt(e.max)}`);
  }
}
process.exit(0);
