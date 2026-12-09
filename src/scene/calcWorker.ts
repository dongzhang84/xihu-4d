import type { CalcJob } from './calc.worker';

/**
 * 开场前纯算术的 Web Worker（calc.worker.ts）的主线程这一头（2026-12-08 普通电脑优化 Part VI 第 9 节）。
 * Chrome 起 Worker 要等主线程空下来，生成景点时主线程一直忙，现起要白等好几秒（普通电脑模拟实测 4.7 秒），所以页面一开始、等下载时先 prewarmCalcWorker()。
 * 没有 Worker、起不来、算出错时 runCalc 返回 null，调用方在主线程自己算（同一个函数，结果一样）
 */
let worker: Worker | null = null, broken = false, nextId = 0;
const pending = new Map<number, { resolve: (r: unknown) => void; label: string; tPost: number }>();

export function prewarmCalcWorker(): void {
  if (worker || broken || typeof Worker === 'undefined') return;
  try { worker = new Worker(new URL('./calc.worker.ts', import.meta.url), { type: 'module' }); } catch { broken = true; return; }
  worker.onmessage = (e: MessageEvent<{ id: number; r: unknown; t: [number, number] }>) => {
    const p = pending.get(e.data.id); if (!p) return; pending.delete(e.data.id);
    const now = performance.timeOrigin + performance.now(), [a, b] = e.data.t;
    console.log(`[Worker] ${p.label}：发出到开始算 ${Math.round(a - p.tPost)} ms，算 ${Math.round(b - a)} ms，算完到主线程收到 ${Math.round(now - b)} ms`);
    p.resolve(e.data.r);
  };
  worker.onerror = (e) => { e.preventDefault(); console.warn('[Worker] 出错，改在主线程算', e.message); broken = true; worker?.terminate(); worker = null; for (const p of pending.values()) p.resolve(null); pending.clear(); };
}

/** 交给 Worker 算；返回 null 表示要在主线程自己算 */
export function runCalc<R>(label: string, job: CalcJob, transfer: Transferable[] = []): Promise<R | null> {
  prewarmCalcWorker();
  const w = worker; if (!w) return Promise.resolve(null);
  return new Promise((resolve) => {
    const id = ++nextId; pending.set(id, { resolve: resolve as (r: unknown) => void, label, tPost: performance.timeOrigin + performance.now() });
    try { w.postMessage({ id, job }, transfer); } catch { pending.delete(id); resolve(null); }
  });
}
