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

/** 2D 值噪声（格点哈希 + 平滑插值）和多尺度叠加 fbm，返回约 0–1 */
const hash2 = (i: number, j: number) => { let h = (i * 374761393 + j * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; h ^= h >>> 16; return (h >>> 0) / 4294967295; };
export function valueNoise(x: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash2(i, j), b = hash2(i + 1, j), c = hash2(i, j + 1), d = hash2(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x: number, z: number, oct = 4): number { let s = 0, w = 0.5, f = 1, n = 0; for (let k = 0; k < oct; k++) { s += w * valueNoise(x * f + k * 17.3, z * f - k * 9.1); n += w; w *= 0.5; f *= 2.03; } return s / n; }
/**
 * 地面明暗、冷暖（顶点色 r, g, b）：多尺度低频噪声——30 米一块的深浅、8 米一块的斑驳，再加干黄、湿绿两种色调斑。
 * 2026-12-04 第三轮用户："草地为什么这么假，没有草地的质感？"——第二轮为去斜条纹换成了几个正弦相乘、幅度只有 ±6%，一整片平平的浅绿；
 * 更早（蒋庄页）是单一平面波 sin(0.53x + 0.29z)，有起伏但在山坡上是一道道平行斜纹。现在用值噪声，没有方向性，幅度约 ±20%。
 */
export function groundTint(x: number, z: number): [number, number, number] {
  const big = fbm(x / 34, z / 34, 3), mid = fbm(x / 9 + 50, z / 9 - 20, 3), dry = fbm(x / 22 - 80, z / 22 + 40, 3);
  const v = 0.68 + 0.44 * big + 0.24 * (mid - 0.5);
  const d = Math.max(0, Math.min(1, (dry - 0.45) * 3)); // 干黄斑
  return [v * (1 + 0.1 * d), v * (1.0 - 0.02 * d), v * (0.92 - 0.14 * d)];
}
/** 草地上自然露泥的斑块（0–1）：给各页的 splat 用 */
export const mudPatches = (x: number, z: number) => Math.max(0, Math.min(1, (fbm(x / 7 + 13, z / 7 - 31, 3) - 0.6) * 3.2));
/** 兼容：旧名字（只要明暗） */
export const shadeNoise = (x: number, z: number) => groundTint(x, z)[1];
let texCache: Promise<THREE.Texture[]> | null = null;
export async function createTerrainPatch(o: PatchOpts): Promise<THREE.Mesh> {
  texCache ??= Promise.all(['grass', 'forest', 'rock', 'mud'].map((k) => loadTiled(`textures/ground/${k}.jpg`, 1)));
  const [tg, tf, tr, tm] = await texCache;
  const c = o.cell ?? 2, { x0, x1, z0, z1 } = o.box, nx = Math.round((x1 - x0) / c), nz = Math.round((z1 - z0) / c);
  const pos = new Float32Array((nx + 1) * (nz + 1) * 3), col = new Float32Array((nx + 1) * (nz + 1) * 3), spl = new Float32Array((nx + 1) * (nz + 1) * 4);
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const k = j * (nx + 1) + i, x = x0 + i * c, z = z0 + j * c, h = o.height(x, z), s = o.splat(x, z, h);
    pos.set([x, h, z], k * 3); spl.set(s, k * 4);
    const tint = groundTint(x, z), dk = (o.shade ? o.shade(x, z, s) : 1) * (1 - 0.45 * s[3]) * (1 - 0.25 * s[1]); /* 泥贴图偏浅，混进草里看不出，压暗（蒋庄设计页同） */
    col.set([tint[0] * dk, tint[1] * dk * 0.97, tint[2] * dk * 0.93], k * 3);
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

/**
 * 草丛（2026-12-04 第三轮"草地没有质感"）：交叉的草叶卡片（主场景堤上杂草同一张 bladeTexture），按 weight(x, z)（0–1）的疏密撒，
 * 成簇、大小高矮不一。只种在 weight > 0 的地方（草地），路、铺地、水边石岸、树下泥地由各页给 0。
 */
import { bladeTexture } from '../scene/weeds';
export function createGrassTufts(o: { box: { x0: number; x1: number; z0: number; z1: number }; count: number; weight: (x: number, z: number) => number; height: (x: number, z: number) => number; seed?: number }): THREE.InstancedMesh {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI, dx = Math.cos(a) * 0.5, dz = Math.sin(a) * 0.5, b = pos.length / 3; pos.push(-dx, 0, -dz, dx, 0, dz, dx, 1, dz, -dx, 1, -dz); uv.push(0, 0, 1, 0, 1, 1, 0, 1); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: pos.length / 3 }, () => [0, 1, 0]).flat(), 3)); g.setIndex(idx);
  const mat = new THREE.MeshStandardMaterial({ map: bladeTexture(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 1, color: '#7f8c5c' }); // 浅了像一撮撮塑料草
  let sd = o.seed ?? 11; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const mats: THREE.Matrix4[] = [], { x0, x1, z0, z1 } = o.box;
  for (let t = 0; t < o.count * 6 && mats.length < o.count; t++) {
    const cx = x0 + r() * (x1 - x0), cz = z0 + r() * (z1 - z0), w = o.weight(cx, cz) * (0.35 + 0.9 * fbm(cx / 6, cz / 6, 2));
    if (r() > w) continue;
    const n = 2 + Math.floor(r() * 5), rad = 0.4 + r() * 0.8;
    for (let k = 0; k < n; k++) {
      const x = cx + (r() - 0.5) * 2 * rad, z = cz + (r() - 0.5) * 2 * rad; if (o.weight(x, z) <= 0) continue;
      const s2 = 0.25 + r() * 0.35, h = 0.14 + r() * 0.22 + (r() < 0.06 ? 0.3 : 0);
      mats.push(new THREE.Matrix4().compose(new THREE.Vector3(x, o.height(x, z) - 0.02, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * Math.PI), new THREE.Vector3(s2, h, s2)));
    }
  }
  const im = new THREE.InstancedMesh(g, mat, mats.length); mats.forEach((m, i) => im.setMatrixAt(i, m)); im.name = '草丛'; im.receiveShadow = true;
  return im;
}
