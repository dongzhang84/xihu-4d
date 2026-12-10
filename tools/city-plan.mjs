// 杭州城布局记录（2026-12-08 普通电脑优化 Part VI 第 9 节，src/landmarks/cityTape.ts）：录一遍存成 public/data/city-plan.json。
//   node tools/city-plan.mjs          指纹对不上就重录（要先 vite build，dist 里的程序和现在的代码是同一个指纹）
//   node tools/city-plan.mjs --auto   npm run build 最后一步：GitHub 上（CI）或本机没有 Chrome 时只提醒不录；记录过期时程序自己现算，结果一样，只是慢
//   node tools/city-plan.mjs --force  指纹对得上也重录
// 指纹管 src/、data/、public/data/、index.html、package-lock.json（tools/city-plan-key.mjs），改了任何一个都要重录、和代码一起提交
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cityPlanKey, PLAN_FILE } from './city-plan-key.mjs';

const args = process.argv.slice(2), AUTO = args.includes('--auto'), FORCE = args.includes('--force');
const root = new URL('..', import.meta.url).pathname;
const key = cityPlanKey(root);
const old = existsSync(join(root, PLAN_FILE)) ? JSON.parse(readFileSync(join(root, PLAN_FILE), 'utf8')) : null;
if (old?.key === key && old?.aged && !FORCE) { console.log(`[杭州城布局记录] 是最新的（指纹 ${key}）`); process.exit(0); }
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
if (AUTO && (process.env.CI || !existsSync(CHROME))) {
  console.warn(`\n[杭州城布局记录] 过期了（记录 ${old?.key ?? '没有'}，现在 ${key}）。这里不能重录（${process.env.CI ? 'CI' : '没有 Chrome'}），网页会现算杭州城（结果一样，慢几秒）。在本机跑 npm run build 会自动重录，记得把 ${PLAN_FILE} 一起提交\n`);
  process.exit(0);
}
// dist 里的程序要是现在这份代码构建的（编进去的指纹一样）
const assets = join(root, 'dist/assets');
if (!existsSync(assets) || !readdirSync(assets).some((f) => f.endsWith('.js') && readFileSync(join(assets, f), 'utf8').includes(key))) { console.error('[杭州城布局记录] dist 不是现在这份代码构建的，先跑 npx vite build'); process.exit(1); }

console.log(`[杭州城布局记录] 重录（记录 ${old?.key ?? '没有'} → ${key}）……`);
const PORT = 4300 + Math.floor(Math.random() * 50), CDP = 9300 + Math.floor(Math.random() * 50);
const pv = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--bypass-lock'], { cwd: root, stdio: 'ignore' }); // --bypass-lock：本机已经开着一个 vite preview（量帧率用）时，vite 默认不让再开第二个，录不了（2026-12-08 两次“没录到”就是这个）
const prof = mkdtempSync(join(tmpdir(), 'xihu-cityplan-'));
const ch = spawn(CHROME, ['--headless=new', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', `--remote-debugging-port=${CDP}`, `--user-data-dir=${prof}`, '--window-size=1000,640', '--disable-background-timer-throttling', 'about:blank'], { stdio: 'ignore' });
const done = (c) => { try { ch.kill('SIGKILL'); } catch {} try { pv.kill(); } catch {} try { rmSync(prof, { recursive: true, force: true }); } catch {} process.exit(c); };
setTimeout(() => { console.error('[杭州城布局记录] 10 分钟没录完，放弃'); done(AUTO ? 0 : 1); }, 600_000).unref();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let tg; for (let i = 0; i < 80 && !tg; i++) { await sleep(250); try { tg = await (await fetch(`http://localhost:${CDP}/json`)).json(); } catch {} }
let up = false; for (let i = 0; i < 80 && !up; i++) { await sleep(250); try { up = (await fetch(`http://localhost:${PORT}/xihu-4d/`)).ok; } catch {} }
if (!up) { console.error('[杭州城布局记录] 预览服务器没起来'); done(AUTO ? 0 : 1); }
const ws = new WebSocket(tg.find((t) => t.type === 'page').webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = {}; ws.onmessage = (m) => { const d = JSON.parse(m.data); if (pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => (await send('Runtime.evaluate', { expression: e, returnByValue: true })).result?.result?.value;
await send('Page.navigate', { url: `http://localhost:${PORT}/xihu-4d/?cityplan=record` });
let plan = null;
for (let i = 0; i < 1100 && !plan; i++) { await sleep(500); const v = await ev('window.__cityPlan && window.__cityPlan.key ? JSON.stringify(window.__cityPlan) : ""'); if (v) plan = JSON.parse(v); }
if (!plan || plan.key !== key) { console.error('[杭州城布局记录] 没录到', plan?.key); done(AUTO ? 0 : 1); }
// 做旧墙清单（12-09 第 2 步 A）：等全部出齐，读第一次用到的顺序，后台线程下次照单先画
for (let i = 0; i < 600; i++) { if (await ev('!!window.__xihuAllDone')) break; await sleep(500); }
plan.aged = await ev('JSON.stringify(window.__aged?.order ?? [])').then((v) => JSON.parse(v || '[]'));
const txt = JSON.stringify(plan);
writeFileSync(join(root, PLAN_FILE), txt);
if (existsSync(join(root, 'dist/data'))) writeFileSync(join(root, 'dist/data/city-plan.json'), txt);
console.log(`[杭州城布局记录] 录好了：${Object.entries(plan.streams).map(([k, s]) => `${k} ${s.n} 次`).join('，')}，做旧墙 ${plan.aged.length} 种，文件 ${(txt.length / 1024).toFixed(1)} KB → ${PLAN_FILE}（和代码一起提交）`);
done(0);
