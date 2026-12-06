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

/** 规则网格上的场：box 模糊（可重复）、双线性取样。格子化的边（12-05 晚用户截图"这样的格子化的去掉，要smooth边界"）都是逐格硬取值造成的 */
class Field {
  a: Float32Array; constructor(public x0: number, public z0: number, public c: number, public w: number, public h: number) { this.a = new Float32Array(w * h); }
  blur(r: number, passes = 2) {
    const { w, h } = this, t = new Float32Array(w * h);
    for (let p = 0; p < passes; p++) {
      for (let j = 0; j < h; j++) { let acc = 0; for (let i = -r; i <= r; i++) acc += this.a[j * w + Math.min(w - 1, Math.max(0, i))];
        for (let i = 0; i < w; i++) { t[j * w + i] = acc / (2 * r + 1); acc += this.a[j * w + Math.min(w - 1, i + r + 1)] - this.a[j * w + Math.max(0, i - r)]; } }
      for (let i = 0; i < w; i++) { let acc = 0; for (let j = -r; j <= r; j++) acc += t[Math.min(h - 1, Math.max(0, j)) * w + i];
        for (let j = 0; j < h; j++) { this.a[j * w + i] = acc / (2 * r + 1); acc += t[Math.min(h - 1, j + r + 1) * w + i] - t[Math.max(0, j - r) * w + i]; } }
    }
    return this;
  }
  at(x: number, z: number) {
    const fi = Math.min(this.w - 1.001, Math.max(0, (x - this.x0) / this.c)), fj = Math.min(this.h - 1.001, Math.max(0, (z - this.z0) / this.c)), i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j, k = j * this.w + i;
    return this.a[k] * (1 - u) * (1 - v) + this.a[k + 1] * u * (1 - v) + this.a[k + this.w] * (1 - u) * v + this.a[k + this.w + 1] * u * v;
  }
}
const grid = (c: number, pad = 0) => new Field(WS_BOX.x0 - pad, WS_BOX.z0 - pad, c, Math.ceil((WS_BOX.x1 - WS_BOX.x0 + 2 * pad) / c) + 1, Math.ceil((WS_BOX.z1 - WS_BOX.z0 + 2 * pad) / c) + 1);

export type WushanCover = { a: number; rock: number; scrub: number; dirt: number; patch: number; fine: number; bush: number };

/**
 * 吴山地面场（createWushan 放完房子、路以后建一次，地面着色和种树都用它）。
 * - 坡度、凹凸：4 米一格算、模糊 8 米再双线性取（DEM 一格一格的折面直接取坡度，墨绿带边上一段段直线）；
 * - 房子四周：到最近房子的距离 2 米一格、模糊后双线性取；
 * - 踩出来的土：路和房子占的 0.5 米格当 1，模糊 1.5 米（两遍）再取，边是圆滑的（原来按 0.8、1.6 米两圈硬判，一格一格的台阶）。
 */
export function makeWushanField(H: (x: number, z: number) => number, trodden: (x: number, z: number) => boolean, houseXZ: [number, number][]): (x: number, z: number) => WushanCover {
  const SL = grid(4, 8), VL = grid(4, 8);
  for (let j = 0; j < SL.h; j++) for (let i = 0; i < SL.w; i++) {
    const x = SL.x0 + i * 4, z = SL.z0 + j * 4, y = H(x, z), R = 18;
    SL.a[j * SL.w + i] = Math.hypot(H(x + 6, z) - H(x - 6, z), H(x, z + 6) - H(x, z - 6)) / 12;
    VL.a[j * VL.w + i] = Math.max(-1, Math.min(1, ((H(x + R, z) + H(x - R, z) + H(x, z + R) + H(x, z - R)) / 4 - y) / 4));
  }
  SL.blur(1); VL.blur(1);
  const HD = grid(2); HD.a.fill(30);
  for (const [hx, hz] of houseXZ) for (let j = Math.max(0, Math.floor((hz - 30 - HD.z0) / 2)); j <= Math.min(HD.h - 1, Math.ceil((hz + 30 - HD.z0) / 2)); j++) for (let i = Math.max(0, Math.floor((hx - 30 - HD.x0) / 2)); i <= Math.min(HD.w - 1, Math.ceil((hx + 30 - HD.x0) / 2)); i++) {
    const d = Math.hypot(HD.x0 + i * 2 - hx, HD.z0 + j * 2 - hz), k = j * HD.w + i; if (d < HD.a[k]) HD.a[k] = d;
  }
  HD.blur(1);
  const TR = grid(0.5);
  for (let j = 0; j < TR.h; j++) for (let i = 0; i < TR.w; i++) TR.a[j * TR.w + i] = trodden(TR.x0 + i * 0.5, TR.z0 + j * 0.5) ? 1 : 0;
  TR.blur(3, 2);
  return (x, z) => {
    const y = H(x, z);
    const edge = Math.min(x - WS_BOX.x0, WS_BOX.x1 - x, z - WS_BOX.z0, WS_BOX.z1 - z);
    const a = ss(y, 24, 30) * ss(edge, 0, 25);
    const sl = SL.at(x, z), vl = VL.at(x, z);
    const patch = valueNoise(x / 40, z / 40, 71), fine = valueNoise(x / 6, z / 6, 72);
    const dT = Math.hypot(x - WS_TEMPLE.x, z - WS_TEMPLE.z);
    // 石灰岩露头：凸处、山顶一带，小庙旁边最多（吴山其四）；12-05 晚墨绿带里零星的灰色椭圆像破洞，收少
    const rock = Math.min(1, ss(valueNoise(x / 22, z / 22, 73) + 0.3 * Math.max(0, -vl) + 0.1 * ss(y, 50, 80), 0.9, 1.02) * (0.5 + 0.6 * fine) + 0.7 * (1 - ss(dT, 8, 24)) * ss(fine, 0.35, 0.65));
    // 墨绿灌丛带（12-05 晚用户选 B："照宝石山铺墨绿"）：顺山势连成带——山脊民居两侧的陡坡；山脊、房子四周、山顶小庙一带、山脚留荒草
    const band = ss(sl + 0.05 * (valueNoise(x / 60, z / 60, 74) - 0.5) + 0.03 * (fine - 0.5), 0.11, 0.16);
    const fringe = ss(edge + 40 * (valueNoise(x / 35, z / 35, 76) - 0.5), 25, 60); // 框边按撕毛的边提前收掉（不然俯视一条直边）
    const nearHouse = 1 - ss(HD.at(x, z), 12, 19);
    const dirt = Math.max(ss(TR.at(x, z), 0.1, 0.55), 0.7 * (1 - ss(dT, 6, 14))); // 小庙门前一片土
    const scrub = band * fringe * ss(y, 27, 32) * (1 - nearHouse) * ss(dT, 25, 40) * (1 - rock) * (1 - dirt);
    const bush = valueNoise(x / 2.2, z / 2.2, 75); // 一丛丛的灌木冠：亮顶、暗缝（同宝石山）
    return { a, rock: rock * (1 - dirt * 0.8), scrub, dirt, patch, fine, bush };
  };
}

/** 改几何体的 splat、color（顶点已是整平后的地面高度）。cover = createWushan 的 userData.cover（makeWushanField） */
export function paintWushanGround(g: THREE.BufferGeometry, cover: (x: number, z: number) => WushanCover): void {
  const pos = g.getAttribute('position') as THREE.BufferAttribute, spl = g.getAttribute('splat') as THREE.BufferAttribute, col = g.getAttribute('color') as THREE.BufferAttribute;
  for (let k = 0; k < pos.count; k++) {
    const x = pos.getX(k), z = pos.getZ(k);
    if (x < WS_BOX.x0 || x > WS_BOX.x1 || z < WS_BOX.z0 || z > WS_BOX.z1) continue;
    const c = cover(x, z);
    if (c.a <= 0) continue;
    const wg = (1 - c.scrub) * (1 - c.rock) * (1 - c.dirt), ws = c.scrub, wr = c.rock * (1 - c.dirt), wm = c.dirt;
    const s = wg + ws + wr + wm;
    const base = [0, 1, 2, 3].map((i) => spl.getComponent(k, i)), bs = base.reduce((p, q) => p + q, 0) || 1;
    const nw = [wg / s, ws / s, wr / s, wm / s];
    for (let i = 0; i < 4; i++) spl.setComponent(k, i, (base[i] / bs) * (1 - c.a) + nw[i] * c.a);
    // 顶点色：草偏黄（荒草坡，深浅成片）、灌丛压深、岩石偏灰、土偏暖
    const v = 0.95 + 0.07 * c.patch + 0.05 * (c.fine - 0.5); // 深浅收小（原来 0.9–1.1 大块，远看一片片）
    const sb = 0.36 * (1 + (c.bush - 0.5) * 0.7) * (0.85 + 0.3 * c.patch); // 灌丛压深（宝石山的墨绿），冠顶亮、缝暗
    const grass = [1.07 * v, 0.97 * v, 0.8 * v] /* 12-05 晚：原来 1.16/0.93/0.68 太黄，山脚和城里的绿草之间一道分界 */, scrub = [0.5 * sb, 0.85 * sb, 0.42 * sb], rock = [1.08, 0.98, 0.86], dirt = [1.2, 1.08, 0.92];
    for (let i = 0; i < 3; i++) {
      const t = (grass[i] * wg + scrub[i] * ws + rock[i] * wr + dirt[i] * wm) / s;
      col.setComponent(k, i, col.getComponent(k, i) * (1 - c.a) + t * c.a * 0.9);
    }
  }
  spl.needsUpdate = true; col.needsUpdate = true;
}
