import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { stoneSlabTexture } from '../siteKit';
import { AT, atlas, matting, planks, plaster, rnd, stoneWall, tiles, weeds } from './textures';

/**
 * 浣纱河样板的零件（2026-12-14，调研卡 docs/research/浣纱河.md）。
 * 所有零件先攒进 Bins，按材质合成一个网格：样板不管多少栋房子，一共就这 9 个网格（绘制次数不随房子增加）。
 * 设计页（design/huansha/main.ts）和主地图（landmarks/huanshaPlace.ts）共用。
 * 局部坐标（房子）：x 沿河，z = 0 是临河墙面、+z 朝河，y = 0 是岸面。
 */
export type Mat = 'stone' | 'slab' | 'plank' | 'plaster' | 'atlas' | 'tile' | 'mat' | 'plain' | 'weed';
const METERS: Record<Mat, number> = { stone: 3, slab: 4, plank: 3, plaster: 12, atlas: 1, tile: 1, mat: 0.5, plain: 1, weed: 1 };
const C = (c: string) => new THREE.Color(c);

export class Bins {
  private m = new Map<Mat, THREE.BufferGeometry[]>();
  private st = new THREE.Matrix4();
  at(x: number, y: number, z: number, ry = 0, sy = 1) { this.st.makeRotationY(ry).scale(new THREE.Vector3(1, sy, 1)).setPosition(x, y, z); return this; }
  /** 加一块几何：补顶点色、按当前位置变换 */
  add(mat: Mat, g0: THREE.BufferGeometry, tint: string | THREE.Color = '#ffffff') {
    const g = g0.index ? g0.toNonIndexed() : g0, n = g.getAttribute('position').count, c = typeof tint === 'string' ? C(tint) : tint;
    if (!g.getAttribute('color')) { const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); }
    g.applyMatrix4(this.st); (this.m.get(mat) ?? this.m.set(mat, []).get(mat)!).push(g);
  }
  /** 盒子，贴图坐标按米 */
  box(mat: Mat, w: number, h: number, d: number, x: number, y: number, z: number, tint: string | THREE.Color = '#ffffff', rot?: [number, number, number], uo = 0) {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(), p = g.getAttribute('position'), nn = g.getAttribute('normal'), uv = g.getAttribute('uv') as THREE.BufferAttribute, s = METERS[mat];
    const laid = mat === 'plank' && (w > h || d > h) && h < 0.35; // 横放的木料：木纹顺着长边
    for (let i = 0; i < p.count; i++) {
      const X = p.getX(i) + x, Y = p.getY(i) + y, Z = p.getZ(i) + z, ax = Math.abs(nn.getX(i)), ay = Math.abs(nn.getY(i));
      let u = ay > 0.5 ? X : ax > 0.5 ? Z : X, v = ay > 0.5 ? Z : Y; if (laid) { const t = u; u = v; v = t; if (ay > 0.5 && d > w) { const q = u; u = v; v = q; } }
      uv.setXY(i, (u + uo) / s, mat === 'plaster' ? Math.max(0, Y) / 7 : v / s);
    }
    if (rot) { g.rotateX(rot[0]); g.rotateY(rot[1]); g.rotateZ(rot[2]); }
    g.translate(x, y, z); this.add(mat, g, tint);
  }
  /** 门窗图集上的一块板（正面朝 +z），薄盒子；hinge 给了就绕左边（−1）或右边（1）往外开 */
  panel(rect: readonly [number, number, number, number], w: number, h: number, x: number, y: number, z: number, o: { tint?: string; open?: number; hinge?: -1 | 1; t?: number; uk?: number } = {}) {
    const t = o.t ?? 0.04, g = new THREE.BoxGeometry(w, h, t).toNonIndexed(), uv = g.getAttribute('uv') as THREE.BufferAttribute, uk = o.uk ?? 1;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, rect[0] + (rect[2] - rect[0]) * uk * uv.getX(i), rect[1] + (rect[3] - rect[1]) * uv.getY(i));
    if (o.open) { const s = o.hinge ?? -1; g.translate((-s * w) / 2, 0, 0); g.rotateY(s * o.open); g.translate((s * w) / 2, 0, 0); }
    g.translate(x, y, z); this.add('atlas', g, o.tint ?? '#ffffff');
  }
  /** 逐块取出（搬到别的 Bins） */
  each(f: (m: Mat, g: THREE.BufferGeometry) => void) { for (const [k, l] of this.m) for (const g of l) f(k, g); this.m.clear(); }
  build(): THREE.Group {
    const grp = new THREE.Group(), M = materials();
    for (const [k, list] of this.m) { const g = mergeGeometries(list.map((q) => { for (const n of Object.keys(q.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(n)) q.deleteAttribute(n); return q; }))!; const mesh = new THREE.Mesh(g, M[k]); mesh.name = `浣纱河-${k}`; mesh.castShadow = k !== 'weed'; mesh.receiveShadow = true; grp.add(mesh); }
    this.m.clear(); return grp;
  }
}

let MATS: Record<Mat, THREE.MeshStandardMaterial> | null = null;
export function materials() {
  if (MATS) return MATS;
  const std = (map: THREE.Texture | null, o: THREE.MeshStandardMaterialParameters = {}, bump = 0) => new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.94, ...(bump ? { bumpMap: map, bumpScale: bump } : {}), ...o });
  return (MATS = {
    stone: std(stoneWall(), { color: '#aaa494' }, 2.6), slab: std(stoneSlabTexture(), { color: '#fffaf0', envMapIntensity: 0.45, userData: { envScale: 0.45 } }, 1.2), plank: std(planks(), {}, 1.4), plaster: std(plaster()), atlas: std(atlas(), { roughness: 0.8 }, 1.6),
    tile: std(tiles(), { side: THREE.DoubleSide, userData: { envScale: 0.25, roof: true } }), mat: std(matting(), { side: THREE.DoubleSide }, 1), plain: std(null, { side: THREE.DoubleSide }), weed: std(weeds(), { side: THREE.DoubleSide, alphaTest: 0.4 }),
  });
}

/** 一面瓦坡：从 (y0, z0) 屋脊到 (y1, z1) 檐口，长 L。近处每垄瓦是半圆（剪影、檐口都有起伏），low 只铺平面 */
function slope(b: Bins, L: number, cx: number, y0: number, z0: number, y1: number, z1: number, low = false) {
  const run = Math.hypot(z1 - z0, y1 - y0), n = Math.max(2, Math.round(L / 0.23)), w = L / n, s = Math.sign(z1 - z0) || 1;
  const N = new THREE.Vector3(0, Math.abs(z1 - z0) / run, (s * Math.abs(y1 - y0)) / run);
  const pos: number[] = [], uv: number[] = [], nor: number[] = [];
  const q = (a: number[], c: number[], d: number[], e: number[], na: number[], nb: number[], ua: number, ub: number) => { const V = [[a, na, ua, 0], [c, nb, ub, 0], [d, nb, ub, run], [a, na, ua, 0], [d, nb, ub, run], [e, na, ua, run]] as [number[], number[], number, number][]; for (const [p, nn, u, v] of s > 0 ? V : [V[0], V[2], V[1], V[3], V[5], V[4]]) { pos.push(...p); nor.push(...nn); uv.push(u, -v); } };
  if (low) q([cx + L / 2, y0, z0], [cx - L / 2, y0, z0], [cx - L / 2, y1, z1], [cx + L / 2, y1, z1], N.toArray(), N.toArray(), n, 0);
  else {
    const K = 4, rr = w * 0.5;
    for (let i = 0; i < n; i++) {
      const x = cx - L / 2 + (i + 0.5) * w;
      for (let k = 0; k < K; k++) { // 半圆瓦背
        const a0 = (Math.PI * k) / K, a1 = (Math.PI * (k + 1)) / K, P = (a: number, y: number, z: number) => { const h = Math.sin(a) * rr * 0.6; return [x + Math.cos(a) * rr, y + N.y * h, z + N.z * h]; }, M = (a: number) => new THREE.Vector3(Math.cos(a), 0, 0).addScaledVector(N, Math.sin(a) + 0.3).normalize().toArray();
        q(P(a0, y0, z0), P(a1, y0, z0), P(a1, y1, z1), P(a0, y1, z1), M(a0), M(a1), 1 - k / K, 1 - (k + 1) / K);
        pos.push(x, y1, z1, ...P(a0, y1, z1), ...P(a1, y1, z1)); for (let j = 0; j < 3; j++) { nor.push(0, 0, s); uv.push(0.1, 0.05); } // 瓦头
      }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); b.add('tile', g);
  // 望板（瓦下面一层木板）、檐口板、椽头
  const my = (y0 + y1) / 2, mz = (z0 + z1) / 2, ang = Math.atan2(y0 - y1, Math.abs(z1 - z0)) * s;
  b.box('plank', L - 0.04, 0.05, run - 0.02, cx, my - 0.05 * N.y - 0.01, mz - 0.05 * N.z, '#4a3a2e', [ang, 0, 0]);
  if (!low) { const m = Math.round(L / 0.42); for (let i = 0; i < m; i++) { const t = 1 - 0.45 / run; b.box('plank', 0.07, 0.08, 0.95, cx - L / 2 + ((i + 0.5) * L) / m, y0 + (y1 - y0) * t - 0.12, z0 + (z1 - z0) * t - 0.02 * s, '#5a4636', [ang, 0, 0]); } }
}

/** 两坡屋顶，脊沿 x；zF 前檐口、zB 后檐口、eave 檐墙处屋面高 */
function gableRoof(b: Bins, L: number, zF: number, zB: number, eave: number, rise: number, o: { over?: number; end?: number; low?: boolean; cx?: number } = {}) {
  const ov = o.over ?? 0.6, zc = (zF + zB) / 2, hd = (zF - zB) / 2, k = rise / hd, LL = L + (o.end ?? 0.25) * 2, cx = o.cx ?? 0, ry = eave + rise;
  slope(b, LL, cx, ry, zc, eave - ov * k, zF + ov, o.low); slope(b, LL, cx, ry, zc, eave - ov * k, zB - ov, o.low);
  b.box('tile', LL + 0.1, 0.2, 0.2, cx, ry + 0.08, zc, '#9a9a9a'); // 屋脊：竖瓦一条，两头微翘
  for (const s of [-1, 1]) b.box('tile', 0.5, 0.14, 0.18, cx + s * (LL / 2 - 0.15), ry + 0.22, zc, '#9a9a9a', [0, 0, s * 0.22]);
  return { ry, zc, k };
}
/** 山墙尖（三角） */
function gableTri(b: Bins, mat: Mat, x: number, zF: number, zB: number, eave: number, rise: number, t: number, tint: string) {
  const sh = new THREE.Shape([new THREE.Vector2(-zF, eave - 0.16), new THREE.Vector2(-zB, eave - 0.16), new THREE.Vector2(-(zF + zB) / 2, eave + rise - 0.14)]);
  const g = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false }); g.rotateY(Math.PI / 2); g.translate(x - t / 2, 0, 0);
  const p = g.getAttribute('position'), uv = g.getAttribute('uv') as THREE.BufferAttribute, s = METERS[mat]; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getZ(i) / s, p.getY(i) / (mat === 'plaster' ? 7 : s)); b.add(mat, g, tint);
}

export interface HouseOpt { L: number; D?: number; seed?: number; tint?: string; low?: boolean; door?: number; lane?: boolean }

/** 木楼（照 UMN 1913–1925 木楼照片）：石脚、底层竖板墙、二层挑出 0.5 米、花格栏板、成排格子窗。shut = 楼上一间封板（第二种） */
export function woodHouse(b: Bins, o: HouseOpt & { shut?: boolean }) {
  const { L, D = 8, low } = o, r = rnd((o.seed ?? 1) * 977 + 3), tint = o.tint ?? '#d8cfc4', J = 0.5, y1 = 2.95, y2 = 5.55, rise = 2.0, bays = Math.max(2, Math.round(L / 3.7)), bw = L / bays;
  const dk = '#8d7a6a', pl = '#e6e0d4';
  b.box('stone', L + 0.1, 0.79, D + 0.1, 0, 0.305, -D / 2, '#c9c4b8'); // 石脚 0.7
  b.box('plank', L, y1 - 0.7, D, 0, 0.7 + (y1 - 0.7) / 2, -D / 2, tint, undefined, r() * 3);
  b.box('plank', L, y2 - y1 - 0.14, D + J, 0, (y1 + y2 - 0.14) / 2, (J - D) / 2, tint, undefined, r() * 3);
  for (const s of [-1, 1]) gableTri(b, 'plank', s * (L / 2 - 0.06), J, -D, y2, rise, 0.1, tint);
  gableRoof(b, L, J, -D, y2, rise, { over: 0.7, low });
  if (low) { for (let i = 0; i < bays; i++) b.panel(AT.casement, bw * 0.8, 1.3, -L / 2 + (i + 0.5) * bw, 4.65, J + 0.02, { uk: 1 }); return; }
  for (let i = 0; i <= bays; i++) { const x = -L / 2 + i * bw; b.box('plank', 0.2, y1 - 0.7, 0.2, x, 0.7 + (y1 - 0.7) / 2, -0.02, dk); b.box('plank', 0.16, y2 - y1, 0.16, x, (y1 + y2) / 2, J - 0.01, dk); b.box('plank', 0.1, 0.12, 0.75, x, y1 - 0.3, 0.22, dk, [-0.75, 0, 0]); /* 斜撑 */ }
  b.box('plank', L + 0.2, 0.16, 0.14, 0, y1 + 0.02, J + 0.03, dk); b.box('plank', L + 0.2, 0.12, 0.12, 0, y2 - 0.12, J + 0.03, dk); // 楼板边梁、檐枋
  for (let x = -L / 2 + 0.3; x < L / 2; x += 0.55) b.box('plank', 0.1, 0.12, 0.6, x, y1 - 0.1, J / 2, '#6b5848'); // 楼板搁栅头
  for (let i = 0; i < bays; i++) {
    const cx = -L / 2 + (i + 0.5) * bw, iw = bw - 0.2;
    // 楼上
    if (o.shut && i === 0) { b.panel(AT.small, 0.8, 0.7, cx, 4.5, J + 0.02); b.box('plank', 1.1, 0.04, 0.6, cx, 5.0, J + 0.26, dk, [0.5, 0, 0]); for (const yy of [3.5, 4.0, 5.2]) b.box('plank', iw, 0.06, 0.05, cx, yy, J + 0.02, dk); }
    else {
      b.panel(AT.fret, iw, 0.78, cx, y1 + 0.5, J + 0.015, { uk: 1 });
      b.box('plank', iw, 0.08, 0.16, cx, y1 + 0.95, J + 0.05, '#b8a68e');
      const nw = 4, ww = iw / nw; b.panel(AT.dark, iw, 1.36, cx, 4.65, J + 0.004, { t: 0.012 });
      for (let k = 0; k < nw; k++) { const op = r(), hinge: -1 | 1 = k % 2 ? 1 : -1; b.panel(AT.casement, ww - 0.02, 1.36, cx - iw / 2 + (k + 0.5) * ww, 4.65, J + 0.035, { open: op < 0.28 ? 0.7 + r() * 0.8 : 0, hinge, tint: pl }); }
    }
    // 楼下：门、窗板、格子窗
    const door = i === (o.door ?? 1) % bays;
    if (door) { b.panel(AT.door, 1.35, 2.0, cx, 0.72 + 1.0, 0.03); b.box('slab', 1.7, 0.2, 0.42, cx, 0.575, 0.2, '#a9a292'); b.box('slab', 1.9, 0.5, 0.75, cx, 0.15, 0.4, '#9c9585'); }
    else if (r() < 0.5) { b.panel(AT.shutter, 1.7, 1.25, cx, 1.85, 0.03, { tint: '#d9cdbf' }); b.box('plank', 1.95, 0.09, 0.14, cx, 1.18, 0.05, dk); }
    else { b.panel(AT.dark, 1.5, 1.2, cx, 1.85, 0.012, { t: 0.02 }); b.panel(AT.casement, 0.74, 1.2, cx - 0.38, 1.85, 0.03, { tint: pl }); b.panel(AT.casement, 0.74, 1.2, cx + 0.38, 1.85, 0.03, { open: r() < 0.5 ? 1.0 : 0, hinge: 1, tint: pl }); b.box('plank', 1.8, 0.09, 0.14, cx, 1.2, 0.05, dk); }
  }
}

/** 墙上小窗：木棂窗、石窗台、瓦窗罩 */
function smallWin(b: Bins, x: number, y: number, w = 0.85, h = 0.95, hood = true) {
  b.panel(AT.small, w, h, x, y, 0.0, { t: 0.06 }); b.box('slab', w + 0.2, 0.09, 0.16, x, y - h / 2 - 0.045, 0.05, '#a8a192');
  if (hood) { slope(b, w + 0.5, x, y + h / 2 + 0.34, 0.0, y + h / 2 + 0.16, 0.38, false); b.box('plaster', w + 0.4, 0.1, 0.1, x, y + h / 2 + 0.4, 0.04); }
}
/** 马头墙：一段段平顶，中间高两头低，每段压瓦 */
function horseHead(b: Bins, x: number, zF: number, zB: number, eave: number, rise: number, tint: string, uo: number) {
  const D = zF - zB, n = 5, seg = D / n, t = 0.34;
  for (let i = 0; i < n; i++) {
    const k = 1 - Math.abs(i - 2) / 2, top = eave + 0.35 + k * (rise + 0.15), z = zF - (i + 0.5) * seg;
    b.box('plaster', t, top, seg + (i === 2 ? 0 : 0.0), x, top / 2, z, tint, undefined, uo);
    b.box('tile', t + 0.36, 0.1, seg + 0.3, x, top + 0.035 + i * 0.002, z, '#8e8e8e'); b.box('tile', 0.2, 0.16, seg + 0.24, x, top + 0.18 + i * 0.002, z, '#a0a0a0'); // 瓦檐、瓦脊
    const out = i < 2 ? 1 : i > 2 ? -1 : 0; if (out) b.box('tile', 0.18, 0.14, 0.42, x, top + 0.33, z + out * (seg / 2 + 0.02), '#a0a0a0', [-out * 0.45, 0, 0]); // 翘头
  }
}
/** 后门：石框、两扇板门、小瓦檐 */
function backDoor(b: Bins, x: number, hood = true) {
  for (const s of [-1, 1]) b.box('slab', 0.18, 2.2, 0.2, x + s * 0.68, 1.2, 0.04, '#b0a999'); b.box('slab', 1.54, 0.2, 0.22, x, 2.39, 0.045, '#b0a999');
  b.panel(AT.door, 1.18, 2.1, x, 1.22, 0.0, { t: 0.06 }); b.box('slab', 1.6, 0.3, 0.6, x, 0.03, 0.26, '#a19a8a');
  if (hood) { slope(b, 2.0, x, 3.05, 0.0, 2.78, 0.62, false); for (const s of [-1, 1]) b.box('plank', 0.08, 0.08, 0.7, x + s * 0.8, 2.66, 0.22, '#7a6656', [-0.6, 0, 0]); }
}

/** 白墙河房（一）：两层，脊顺河，两头马头墙，小窗带瓦窗罩 */
export function whiteHouse(b: Bins, o: HouseOpt) {
  const { L, D = 8.5, low } = o, r = rnd((o.seed ?? 1) * 613 + 7), tint = o.tint ?? '#ffffff', uo = r() * 12, H = 5.7, rise = 2.1;
  b.box('stone', L + 0.08, 0.64, D + 0.08, 0, 0.23, -D / 2, '#bdb8ac'); b.box('plaster', L, H - 0.14, D, 0, (H - 0.14) / 2 + 0.02, -D / 2, tint, undefined, uo);
  gableRoof(b, L - 0.5, 0, -D, H, rise, { over: 0.42, end: 0, low });
  for (const s of [-1, 1]) horseHead(b, s * (L / 2 - 0.1), 0.06, -D - 0.06, H, rise, tint, uo + s * 3);
  b.box('plaster', L - 0.5, 0.16, 0.12, 0, H - 0.3, 0.05, tint, undefined, uo); // 檐下叠涩
  const n = Math.max(2, Math.round(L / 3)); for (let i = 0; i < n; i++) { const x = -L / 2 + ((i + 0.5) * L) / n; smallWin(b, x, 4.35, 0.85, 1.0, !low); if (i === (o.door ?? 0) % n) backDoor(b, x, !low); else if (r() < 0.65) smallWin(b, x, 1.95, 0.7, 0.7, false); }
}
/** 白墙河房（二）：山墙朝河，人字顶，底下一道通长披檐 */
export function gableHouse(b: Bins, o: HouseOpt) {
  const { L, D = 10, low } = o, r = rnd((o.seed ?? 1) * 331 + 11), tint = o.tint ?? '#ffffff', uo = r() * 12, H = 5.0, rise = L * 0.31;
  b.box('stone', L + 0.08, 0.64, D + 0.08, 0, 0.23, -D / 2, '#bdb8ac'); b.box('plaster', L, H - 0.14, D, 0, (H - 0.14) / 2 + 0.02, -D / 2, tint, undefined, uo);
  const q = new Bins(); // 脊沿 z：用转 90° 的小组攒好再搬过来
  gableRoof(q, D, L / 2, -L / 2, H, rise, { over: 0.45, end: 0.35, low }); for (const s of [-1, 1]) gableTri(q, 'plaster', s * (D / 2 - 0.15), L / 2, -L / 2, H, rise, 0.3, tint);
  const rot = new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(0, 0, -D / 2); q.each((m, g) => { g.applyMatrix4(rot); b.add(m, g); });
  const n = Math.max(2, Math.round(L / 2.8));
  smallWin(b, 0, H + 0.25, 0.8, 0.8, false); for (let i = 0; i < n; i++) { const x = -L / 2 + ((i + 0.5) * L) / n; smallWin(b, x, 3.85, 0.8, 0.85, false); if (i === (o.door ?? 0) % n) backDoor(b, x, false); else smallWin(b, x, 1.9, 0.8, 0.8, false); }
  if (!low) { slope(b, L + 0.2, 0, 3.22, 0.0, 2.72, 0.95, false); b.box('plank', L + 0.1, 0.1, 0.1, 0, 2.66, 0.8, '#6f5c4c'); for (let i = 0; i <= n; i++) b.box('plank', 0.08, 0.08, 1.05, -L / 2 + 0.15 + (i * (L - 0.3)) / n, 2.5, 0.38, '#6f5c4c', [-0.55, 0, 0]); }
}

/** 下水石阶，顺岸走：从岸面 top 一级级下到 bottom，伸进河里 w 宽；每级从河底砌起。局部：z = 0 岸墙面、+z 河里、往 +x 下 */
export function waterSteps(b: Bins, top: number, bottom: number, w = 1.15, rise = 0.19, run = 0.32, bed = -1.6) {
  const n = Math.round((top - bottom) / rise); for (let i = 0; i < n; i++) { const y = top - (i + 1) * rise, j = ((i * 7) % 5) * 0.012; b.box('stone', run, y - 0.1 - bed, w, i * run, (y - 0.1 + bed) / 2, w / 2, '#8f8a7c'); b.box('slab', run + 0.04, 0.12, w + 0.04 + j, i * run + 0.033, y - 0.06 + (i % 3) * 0.004, w / 2 + j / 2, y < 0.35 ? '#8b8a72' : '#bdb7a8'); }
  return n * run;
}

export function bucket(b: Bins, x: number, y: number, z: number, s = 1, water = true) {
  const h = 0.34 * s, r1 = 0.2 * s, r0 = 0.16 * s, g = new THREE.CylinderGeometry(r1, r0, h, 14, 1, true); g.translate(x, y + h / 2, z); const uv = g.getAttribute('uv') as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.45, uv.getY(i) * 0.12); b.add('plank', g, '#d9c4a4');
  for (const k of [0.2, 0.75]) { const t = new THREE.CylinderGeometry(r0 + (r1 - r0) * k + 0.008, r0 + (r1 - r0) * k + 0.006, 0.03, 14, 1, true); t.translate(x, y + h * k, z); b.add('plain', t, '#3b3026'); }
  const d = new THREE.CircleGeometry(r1 * 0.95, 14).rotateX(-Math.PI / 2); d.translate(x, y + (water ? h * 0.8 : h * 0.15), z); b.add('plain', d, water ? '#39443f' : '#4d3c2c');
  for (const s2 of [-1, 1]) b.box('plank', 0.035, 0.2 * s, 0.05, x + s2 * r1 * 0.96, y + h + 0.06, z, '#b59c7c'); b.box('plank', r1 * 2, 0.03, 0.035, x, y + h + 0.15 * s, z, '#b59c7c');
}
/** 一捆柴，轴沿 x */
export function faggot(b: Bins, x: number, y: number, z: number, r: () => number, L = 0.75) {
  for (let k = 0; k < 11; k++) { const a = k * 2.4, d = 0.135 * Math.sqrt(k / 11) * 1.05, g = new THREE.CylinderGeometry(0.036 + r() * 0.01, 0.036 + r() * 0.01, L * (0.94 + r() * 0.1), 6).rotateZ(Math.PI / 2); g.translate(x + (r() - 0.5) * 0.05, y + 0.16 + Math.sin(a) * d, z + Math.cos(a) * d); const v = 0.75 + r() * 0.5; b.add('plain', g, new THREE.Color(0.1 * v, 0.066 * v, 0.038 * v)); }
  for (const k of [-0.28, 0.28]) { const g = new THREE.CylinderGeometry(0.178, 0.178, 0.025, 12, 1, true).rotateZ(Math.PI / 2); g.translate(x + k * L, y + 0.16, z); b.add('plain', g, '#6d5c3a'); }
}
/** 晾衣竹竿：从楼上窗口伸到河上，竿沿 +z；挂几件衣裳、一条被单 */
export function dryingPole(b: Bins, x: number, y: number, z0: number, L: number, seed: number) {
  const r = rnd(seed), g = new THREE.CylinderGeometry(0.018, 0.028, L, 7).rotateX(Math.PI / 2); g.translate(x, y, z0 + L / 2); b.add('plain', g, '#9c8a58');
  const cols = ['#343a42', '#b4ad9c', '#34322f', '#4d5358', '#a39b88']; let z = z0 + 0.75;
  while (z < z0 + L - 0.35) {
    const w = 0.45 + r() * 0.45, h = 0.55 + r() * 0.5, c = cols[Math.floor(r() * cols.length)], p = new THREE.PlaneGeometry(w, h, 6, 5).toNonIndexed(); if (z + w > z0 + L - 0.05) break;
    const a = p.getAttribute('position') as THREE.BufferAttribute; for (let i = 0; i < a.count; i++) { const t = (h / 2 - a.getY(i)) / h; a.setZ(i, Math.sin(a.getX(i) * 13 + seed) * 0.035 * (0.3 + t) + t * t * 0.05); a.setX(i, a.getX(i) * (1 - 0.12 * t)); } p.computeVertexNormals(); p.rotateY(-Math.PI / 2); p.translate(x, y - h / 2 + 0.01, z + w / 2); b.add('plain', p, c); z += w + 0.06 + r() * 0.25;
  }
}

/** 船：头尾翘、平底。局部 x 沿船长，水面 y = 0。kind：wupeng 乌篷（三节篷）、firewood 柴船（一节篷 + 柴捆） */
export function boat(b: Bins, kind: 'wupeng' | 'firewood', seed = 1) {
  const r = rnd(seed * 71), L = kind === 'wupeng' ? 6.6 : 7.4, W = kind === 'wupeng' ? 1.5 : 1.8, N = 18, tint = kind === 'wupeng' ? '#5d5148' : '#8d7b68', H0 = 0.42;
  const sec = (t: number) => { const e = Math.abs(t * 2 - 1), k = Math.pow(1 - Math.pow(e, 3.2), 0.6) * 0.86 + 0.14, u = Math.pow(e, 3); return { w: (W / 2) * k, f: (W / 2) * k * 0.72, h: H0 + 0.42 * u, b: -0.2 + 0.5 * u, x: (t - 0.5) * L }; };
  const pos: number[] = [], uv: number[] = []; const quad = (a: number[], c: number[], d: number[], e: number[], u0: number, u1: number, v0: number, v1: number) => { pos.push(...a, ...c, ...d, ...a, ...d, ...e); uv.push(v0, u0, v0, u1, v1, u1, v0, u0, v1, u1, v1, u0); };
  for (let i = 0; i < N; i++) {
    const A = sec(i / N), B = sec((i + 1) / N), u0 = A.x / 3, u1 = B.x / 3;
    for (const s of [1, -1]) { const p = (S: typeof A, up: boolean, inn = 0): number[] => [S.x, up ? S.h : S.b, s * ((up ? S.w : S.f) - inn)]; const a = p(A, false), c = p(B, false), d = p(B, true), e = p(A, true); if (s > 0) quad(a, c, d, e, u0, u1, 0, 0.22); else quad(c, a, e, d, u1, u0, 0, 0.22);
      const ia = p(A, true, 0.06), ib = p(B, true, 0.06), fa = [A.x, Math.max(0.1, A.b + 0.14), s * (A.f * 0.98)], fb = [B.x, Math.max(0.1, B.b + 0.14), s * (B.f * 0.98)]; if (s > 0) { quad(fb, fa, ia, ib, u1, u0, 0, 0.2); } else quad(fa, fb, ib, ia, u0, u1, 0, 0.2); }
    const fy = (S: typeof A) => Math.max(0.1, S.b + 0.14); quad([A.x, fy(A), A.f], [B.x, fy(B), B.f], [B.x, fy(B), -B.f], [A.x, fy(A), -A.f], u0, u1, 0, 0.5);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); b.add('plank', g, tint);
  for (let i = 0; i < N; i++) for (const s of [1, -1]) { const A = sec(i / N), B = sec((i + 1) / N), dx = B.x - A.x, dy = B.h - A.h, dz = s * (B.w - A.w), l = Math.hypot(dx, dy, dz); b.box('plank', l + 0.03, 0.06, 0.1, (A.x + B.x) / 2, (A.h + B.h) / 2, (s * (A.w + B.w)) / 2 - s * 0.03, kind === 'wupeng' ? '#74665a' : '#b09a80', [0, -Math.atan2(dz, dx), Math.atan2(dy, Math.hypot(dx, dz))]); }
  for (const e of [0, 1]) { const S = sec(e); b.box('plank', 0.12, S.h - S.b + 0.06, S.w * 2 + 0.04, S.x, (S.h + S.b) / 2, 0, tint); const D = sec(e ? 0.93 : 0.07); b.box('plank', 0.95, 0.04, D.w * 1.75, e ? L / 2 - 0.52 : -L / 2 + 0.52, D.h - 0.02, 0, '#a08d78', [0, 0, (e ? 1 : -1) * 0.2]); }
  const hood = (x: number, len: number, rad: number, hh: number, c: string) => { const K = 14, q: number[] = [], q2: number[] = []; for (let i = 0; i < K; i++) { const a = (Math.PI * i) / K, a2 = (Math.PI * (i + 1)) / K, y = (t: number) => 0.36 + Math.sin(t) * hh, z = (t: number) => Math.cos(t) * rad, m = rad * 2.6; const P = [[x - len / 2, y(a), z(a)], [x + len / 2, y(a), z(a)], [x + len / 2, y(a2), z(a2)], [x - len / 2, y(a2), z(a2)]]; for (const k of [0, 1, 2, 0, 2, 3]) { q.push(...P[k]); q2.push((k === 0 || k === 3 ? 0 : len) / 0.5, ((k < 2 ? i : i + 1) / K) * m * 2); } }
    const h = new THREE.BufferGeometry(); h.setAttribute('position', new THREE.Float32BufferAttribute(q, 3)); h.setAttribute('uv', new THREE.Float32BufferAttribute(q2, 2)); h.computeVertexNormals(); b.add('mat', h, c);
    for (const s of [-1, 1]) for (let i = 0; i < K; i++) { const a = (Math.PI * (i + 0.5)) / K, l = Math.hypot(rad, hh) * (Math.PI / K) * 0.82; b.box('plain', 0.05, 0.07, l, x + (s * len) / 2, 0.36 + Math.sin(a) * (hh + 0.01), Math.cos(a) * (rad + 0.01), '#5a4b30', [Math.atan2(Math.cos(a) * hh, Math.sin(a) * rad), 0, 0]); } };
  if (kind === 'wupeng') { const c = '#4a4742'; hood(-1.15, 1.35, 0.7, 0.92, c); hood(0.1, 1.35, 0.77, 1.0, c); hood(1.35, 1.35, 0.7, 0.92, c); }
  else { hood(-1.9, 1.5, 0.82, 0.98, '#cbb68c'); for (let lay = 0; lay < 3; lay++) for (let i = 0; i < 4; i++) for (let j = 0; j < 4 - lay; j++) faggot(b, -0.45 + i * 0.78 + (lay % 2) * 0.08, 0.12 + lay * 0.28, (j - (3 - lay) / 2) * 0.33, r, 0.74); }
  const ol = 3.6; b.box('plank', ol, 0.05, 0.07, L / 2 - 0.4, 0.62, 0.35, '#b59c7c', [0, 0.16, -0.2]); // 橹
}

/** 岸缝草 */
export function tuft(b: Bins, x: number, y: number, z: number, s: number, a: number, tint = '#8f9468') { for (const k of [0, 1.2]) { const g = new THREE.PlaneGeometry(s, s); g.translate(0, s / 2 - 0.03, 0); g.rotateY(a + k); g.translate(x, y, z); b.add('weed', g, tint); } }
/** 院墙：石脚、抹灰、压瓦；墙沿 x 居中，+z 朝外；door = 门在 x 的位置（石框板门，墙头抬高一段） */
export function yardWall(b: Bins, L: number, H: number, tint: string, uo = 0, door?: number) {
  b.box('stone', L + 0.06, 0.9, 0.4, 0, -0.05, 0, '#bdb8ac', undefined, uo); b.box('plaster', L, H - 0.3, 0.3, 0, (H + 0.3) / 2, 0, tint, undefined, uo);
  b.box('tile', L + 0.12, 0.1, 0.66, 0, H + 0.035, 0, '#8e8e8e'); b.box('tile', L + 0.08, 0.16, 0.2, 0, H + 0.16, 0, '#a0a0a0');
  if (door !== undefined) { const q = new Bins(); q.box('plaster', 2.3, 2.95, 0.46, 0, 1.475, -0.05, tint, undefined, uo + 3); q.box('tile', 2.7, 0.1, 0.84, 0, 2.985, -0.05, '#8e8e8e'); q.box('tile', 2.62, 0.16, 0.2, 0, 3.11, -0.05, '#a0a0a0'); backDoor(q, 0, false); q.each((m, g) => { g.translate(door, 0, m === 'plaster' || m === 'tile' ? 0.06 : 0.235); b.add(m, g); }); }
}
/** 竹篱笆：篾片一面、几根桩、一道横竿 */
export function matFence(b: Bins, L: number, H: number, sd: number) {
  const r = rnd(sd * 91 + 3), n = Math.max(1, Math.round(L / 1.5)); for (let i = 0; i < n; i++) { const w = L / n, h = H * (0.9 + r() * 0.16); const g = new THREE.PlaneGeometry(w - 0.03, h), v = g.getAttribute('uv') as THREE.BufferAttribute; for (let k = 0; k < 4; k++) v.setXY(k, (v.getX(k) * w) / 0.5, (v.getY(k) * h) / 0.5); g.rotateY((r() - 0.5) * 0.012); g.translate(-L / 2 + (i + 0.5) * w, h / 2 - 0.12, 0); b.add('mat', g, r() < 0.5 ? '#b3a27c' : '#a39472'); }
  for (let i = 0; i <= n; i++) b.box('plain', 0.06, H + 0.35, 0.06, -L / 2 + (i * L) / n, (H + 0.35) / 2 - 0.25, -0.06, '#75674a', [0, 0, (r() - 0.5) * 0.06]);
  b.box('plain', L, 0.045, 0.045, 0, H * 0.72, 0.045, '#8d7c56');
}
