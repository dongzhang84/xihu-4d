/// <reference lib="webworker" />
import { hillColorPixels, MASKS, EXCLUDES, type HillPixelJob } from './hillColorCore';
import { islandFieldGrid, type Ring } from '../landmarks/santanField';
import { wastePixels } from '../landmarks/xiaoyoutianGround';

/**
 * 开场前的纯算术放到另一个 CPU 核上算（2026-12-08 普通电脑优化 Part VI 第 9 节）：北山颜色图逐像素那一圈、三潭印月岛面的距离场。
 * 主线程同时在生成景点。算法和主线程那份是同一个函数，结果逐位相同。一个一个按收到的顺序算
 */
export type CalcJob =
  | { type: 'hill'; job: HillPixelJob; mask?: keyof typeof MASKS; exclude?: keyof typeof EXCLUDES }
  | { type: 'island'; outer: Ring; pond: Ring; holes: Ring[]; cell: number }
  | { type: 'xytGround' };

self.onmessage = (e: MessageEvent<{ id: number; job: CalcJob }>) => {
  const { id, job } = e.data, t0 = performance.timeOrigin + performance.now();
  const post = (r: unknown, tr: Transferable[]) => (self as unknown as Worker).postMessage({ id, r, t: [t0, performance.timeOrigin + performance.now()] }, tr);
  if (job.type === 'hill') {
    const d = new Uint8ClampedArray(job.job.cw * job.job.ch * 4);
    hillColorPixels(job.job, d, job.mask ? MASKS[job.mask] : undefined, job.exclude ? EXCLUDES[job.exclude] : undefined);
    post(d, [d.buffer]);
  } else if (job.type === 'xytGround') { // 小有天园荒园地面（12-14 v5）
    const d = wastePixels(); post(d, [d.buffer]);
  } else {
    const g = islandFieldGrid(job);
    post(g, [g.F.buffer]);
  }
};
