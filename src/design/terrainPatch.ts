import * as THREE from 'three';
import { createSplatMaterial } from '../scene/terrain';
import { loadTiled } from '../scene/textures';

/**
 * 设计页的一块地形（2026-12-04 刘庄、灵隐寺）：主场景 heightAt 按规则网格取样存在景点数据里（`terrain`），
 * 这里用 Catmull-Rom 插值成细网格（默认 2 米），再按景点给的 `edit(x, z, h)` 改高（台地、园地削平），按 `splat(x, z, h)` 混草、林、岩、泥。
 * 材质是全场地形同一套（createSplatMaterial + 主场景地面贴图）。蒋庄设计页是平地 + 岸线，这里是带山的。
 */
export interface HeightGrid { x0: number; z0: number; step: number; nx: number; nz: number; h: number[] }

/** 网格取样 → 连续高度（双三次 Catmull-Rom，边上夹住） */
export function gridSampler(g: HeightGrid): (x: number, z: number) => number {
  const at = (i: number, j: number) => g.h[Math.max(0, Math.min(g.nz - 1, j)) * g.nx + Math.max(0, Math.min(g.nx - 1, i))];
  const cr = (p0: number, p1: number, p2: number, p3: number, t: number) => 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
  return (x, z) => {
    const fx = (x - g.x0) / g.step, fz = (z - g.z0) / g.step, i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
    const row = (jj: number) => cr(at(i - 1, jj), at(i, jj), at(i + 1, jj), at(i + 2, jj), tx);
    return cr(row(j - 1), row(j), row(j + 1), row(j + 2), tz);
  };
}

export interface PatchOpts {
  box: { x0: number; x1: number; z0: number; z1: number };
  cell?: number;
  height: (x: number, z: number) => number;
  splat: (x: number, z: number, h: number) => [number, number, number, number];
  /** 顶点颜色（明暗），默认按泥、林压暗 */
  shade?: (x: number, z: number, s: [number, number, number, number]) => number;
}

/** 地面明暗起伏：几个不同方向、不同尺度的正弦相乘再加，低幅度。原来照蒋庄页用一个平面波 sin(0.53x + 0.29z)，周期约 10 米，
 *  在山坡上就是一道道平行斜纹（2026-12-04 用户看灵隐寺设计页指出，查出来是它） */
export function shadeNoise(x: number, z: number): number {
  return 0.93 + 0.035 * Math.sin(x * 0.071 + Math.sin(z * 0.043) * 2.1) * Math.sin(z * 0.083 + Math.sin(x * 0.037) * 1.7) + 0.025 * Math.sin(x * 0.29 + z * 0.17 + Math.sin(x * 0.11 - z * 0.13) * 3) * Math.sin(z * 0.31 - x * 0.07);
}
let texCache: Promise<THREE.Texture[]> | null = null;
export async function createTerrainPatch(o: PatchOpts): Promise<THREE.Mesh> {
  texCache ??= Promise.all(['grass', 'forest', 'rock', 'mud'].map((k) => loadTiled(`textures/ground/${k}.jpg`, 1)));
  const [tg, tf, tr, tm] = await texCache;
  const c = o.cell ?? 2, { x0, x1, z0, z1 } = o.box, nx = Math.round((x1 - x0) / c), nz = Math.round((z1 - z0) / c);
  const pos = new Float32Array((nx + 1) * (nz + 1) * 3), col = new Float32Array((nx + 1) * (nz + 1) * 3), spl = new Float32Array((nx + 1) * (nz + 1) * 4);
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const k = j * (nx + 1) + i, x = x0 + i * c, z = z0 + j * c, h = o.height(x, z), s = o.splat(x, z, h);
    pos.set([x, h, z], k * 3); spl.set(s, k * 4);
    const v = o.shade ? o.shade(x, z, s) : shadeNoise(x, z) * (1 - 0.45 * s[3]) * (1 - 0.25 * s[1]); /* 泥贴图偏浅，混进草里看不出，压暗（蒋庄设计页同） */
    col.set([v, v * 0.97, v * 0.93], k * 3);
  }
  const idx: number[] = [];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, d = a + nx + 1, e = d + 1; idx.push(a, d, b, b, d, e); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('splat', new THREE.BufferAttribute(spl, 4));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, createSplatMaterial({ grass: tg, forest: tf, rock: tr, mud: tm }));
  m.receiveShadow = true; m.name = '地形';
  return m;
}

/** 点在多边形里 */
export function inPoly(poly: [number, number][], x: number, z: number): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if ((poly[i][1] > z) !== (poly[j][1] > z) && x < ((poly[j][0] - poly[i][0]) * (z - poly[i][1])) / (poly[j][1] - poly[i][1]) + poly[i][0]) c = !c;
  return c;
}
/** 点到多边形边的距离 */
export function polyDist(poly: [number, number][], x: number, z: number): number {
  let d = 1e9;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j], [bx, bz] = poly[i], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
    d = Math.min(d, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return d;
}
