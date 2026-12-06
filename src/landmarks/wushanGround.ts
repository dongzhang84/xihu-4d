import * as THREE from 'three';
import { valueNoise } from '../scene/hillPlanting';
import { WS_BOX, WS_TEMPLE } from './wushan';

/**
 * 吴山地面着色（2026-12-05 用户："吴山要不要按照宝石山的方式渲染一下？"——"做吧"）。
 * 照 1911 年吴山其一到其四：荒草坡（偏黄的草）、陡坡上一片片杂木灌丛、山顶一带灰色石灰岩露头、路边房前踩出来的土。
 * 宝石山是一张颜色图叠在主地形上（setTerrainOverlay，主地形只有一张）；吴山自己有 0.5 米局部地面，直接改它每个顶点的
 * 地表权重（splat：草、林地 = 灌丛、岩石、泥 = 踩出来的土）和顶点色（草偏黄、灌丛压深、岩石偏灰），设计页和主地图同一个函数。
 * 范围：WS_BOX 里海拔 24 米以上（往下 6 米、框边 25 米内渐变回原来的），山脚城里不动。
 */
const ss = THREE.MathUtils.smoothstep;

export function wushanCover(H: (x: number, z: number) => number, trodden: (x: number, z: number) => boolean, x: number, z: number) {
  const y = H(x, z);
  const edge = Math.min(x - WS_BOX.x0, WS_BOX.x1 - x, z - WS_BOX.z0, WS_BOX.z1 - z);
  const a = ss(y, 24, 30) * ss(edge, 0, 25);
  const sl = Math.hypot(H(x + 4, z) - H(x - 4, z), H(x, z + 4) - H(x, z - 4)) / 8;
  const R = 18, vl = Math.max(-1, Math.min(1, ((H(x + R, z) + H(x - R, z) + H(x, z + R) + H(x, z - R)) / 4 - y) / 4)); // >0 凹、<0 凸
  const patch = valueNoise(x / 40, z / 40, 71), fine = valueNoise(x / 6, z / 6, 72);
  const dT = Math.hypot(x - WS_TEMPLE.x, z - WS_TEMPLE.z);
  // 石灰岩露头：凸处、山顶一带成片，小庙旁边最多（吴山其四）
  const rock = Math.min(1, ss(valueNoise(x / 22, z / 22, 73) + 0.3 * Math.max(0, -vl) + 0.1 * ss(y, 50, 80), 0.8, 0.95) * (0.5 + 0.6 * fine) + 0.7 * (1 - ss(dT, 8, 24)) * ss(fine, 0.35, 0.65));
  // 杂木灌丛：陡坡、凹处成片（吴山其一右下）
  // 12-05 晚用户："深绿一块块和补丁一样"——地上不画灌丛了（灌丛改成立体的，wushan.ts），这里只留给岩石让位的计算
  let scrub = 0 * Math.min(1, ss(sl, 0.12, 0.3) * (0.3 + 1.0 * patch) + 0.8 * ss(vl, 0.05, 0.4) * patch + 0.9 * ss(patch, 0.55, 0.72)) * (1 - rock);
  // 踩出来的土：路、房子、台基一带外放 1 米，再往外 2 米渐变
  let dirt = 0;
  if (trodden(x, z)) dirt = 1;
  else for (const [r, w] of [[0.8, 0.6], [1.6, 0.25]] as const) {
    if ([0, 1, 2, 3, 4, 5, 6, 7].some((k) => trodden(x + r * Math.cos(k * 0.785), z + r * Math.sin(k * 0.785)))) { dirt = w; break; }
  }
  dirt = Math.max(dirt, 0.7 * (1 - ss(dT, 6, 14))); // 小庙门前一片土
  scrub *= 1 - dirt;
  return { a, rock: rock * (1 - dirt * 0.8), scrub, dirt, patch, fine };
}

/** 改几何体的 splat、color（顶点已是整平后的地面高度）。H 原地形高，trodden 路和房子占的地方（createWushan 的 userData.trodden） */
export function paintWushanGround(g: THREE.BufferGeometry, H: (x: number, z: number) => number, trodden: (x: number, z: number) => boolean): void {
  const pos = g.getAttribute('position') as THREE.BufferAttribute, spl = g.getAttribute('splat') as THREE.BufferAttribute, col = g.getAttribute('color') as THREE.BufferAttribute;
  for (let k = 0; k < pos.count; k++) {
    const x = pos.getX(k), z = pos.getZ(k);
    if (x < WS_BOX.x0 || x > WS_BOX.x1 || z < WS_BOX.z0 || z > WS_BOX.z1) continue;
    const c = wushanCover(H, trodden, x, z);
    if (c.a <= 0) continue;
    const wg = (1 - c.scrub) * (1 - c.rock) * (1 - c.dirt), ws = c.scrub, wr = c.rock * (1 - c.dirt), wm = c.dirt;
    const s = wg + ws + wr + wm;
    const base = [0, 1, 2, 3].map((i) => spl.getComponent(k, i)), bs = base.reduce((p, q) => p + q, 0) || 1;
    const nw = [wg / s, ws / s, wr / s, wm / s];
    for (let i = 0; i < 4; i++) spl.setComponent(k, i, (base[i] / bs) * (1 - c.a) + nw[i] * c.a);
    // 顶点色：草偏黄（荒草坡，深浅成片）、灌丛压深、岩石偏灰、土偏暖
    const v = 0.95 + 0.07 * c.patch + 0.05 * (c.fine - 0.5); // 深浅收小（原来 0.9–1.1 大块，远看一片片）
    const grass = [1.07 * v, 0.97 * v, 0.8 * v] /* 12-05 晚：原来 1.16/0.93/0.68 太黄，山脚和城里的绿草之间一道分界 */, scrub = [0.42, 0.5, 0.36], rock = [1.08, 0.98, 0.86], dirt = [1.2, 1.08, 0.92];
    for (let i = 0; i < 3; i++) {
      const t = (grass[i] * wg + scrub[i] * ws + rock[i] * wr + dirt[i] * wm) / s;
      col.setComponent(k, i, col.getComponent(k, i) * (1 - c.a) + t * c.a * 0.9);
    }
  }
  spl.needsUpdate = true; col.needsUpdate = true;
}
