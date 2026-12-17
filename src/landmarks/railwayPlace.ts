import * as THREE from 'three';
import RAIL from '../../data/geo/railway-1915.json';
import { pip } from '../geo/pip';
import { recomputeTerrainNormals } from '../scene/terrainNormals';
import { ballastBed, buildMeshes, railwayMaterials, RAIL_NAMES, RAIL_UV, semaphore, smallStation, sweepBox, type P2 } from './railway';
import { czToL } from './chengzhanPlace';
import { downRayIndex } from '../geo/downRay';

/**
 * 1915 年沪杭 / 江墅铁路杭州段进主地图（2026-12-06，railway 分支。用户："新开一个branch，然后在上面按照既定路线铺设铁路，把模型放上去"）。
 * 路线（用户认可，docs/research/铁路.md）：艮山门站 → 城东贴沙河外侧往南（今天笕杭线线位）→ 清泰门北约 170 米钢板梁桥斜跨贴沙河、斜穿城墙豁口进城
 * → 城里贴城墙里侧往南经城站（正线 = 城站局部 z −14.2 那股，会让线 = −24.6 那股）→ 望江门西南约 280 米穿墙出城 → 今天沪昆绕行线线位 → 南星桥站。
 * 中线 data/geo/railway-1915.json（tools/railway_1915.py 生成：每 2 米一点，拐角圆弧半径 300 米），全长约 8.35 公里。
 * 构件用设计稿 1（railway.ts）：股道、钢板梁桥（这里按跨分段，弯道上每跨一根直梁）、小车站（艮山门、南星桥共用）、臂板信号机；城墙豁口在 city.ts 里断墙（wallBreaks）。
 *
 * 纵断面：道床底面高 Y(s)（局部 y = 0；道砟顶 +0.12、轨顶 +0.39）。
 * - 城外：Y ≥ 道床两侧 ±2.6 米内看得见的地面（主地形三角面精确高、河边岸带），再限坡 0.8%（上包络）——平地上铁路不跟着地形抖；低处做路基（梯形土堤）。主地形不压（12.5 米格压一个点就是一道沟）。
 * - 城里：城内地面是 G′ + 0.12 的平地，同样取上包络；城站那段固定在城站地坪 Y0（两头按 0.8% 顺下来，比地面高的城内地面、主地形压到道床下面）。
 * - 桥上平：两岸地面取高 + 0.2；车站一段平：站场范围里地面最高 + 0.05，下面垫一块站场土台。
 * 城里院落、巷子让开铁路带（铁路两侧 9 米，铁路和城墙之间整条）；城外道床两侧 7 米（车站 28 米）的随机树、灌木缩成 0；街道和铁路相交处路面压到轨顶（平交道口）。
 */
type PathPt = [number, number];
const PATH = (RAIL as unknown as { path: PathPt[] }).path;
const STATIONS = (RAIL as unknown as { stations: Record<string, [number, number, number, number]> }).stations;
const S: number[] = [0];
for (let i = 1; i < PATH.length; i++) S.push(S[i - 1] + Math.hypot(PATH[i][0] - PATH[i - 1][0], PATH[i][1] - PATH[i - 1][1]));
const LEN = S[S.length - 1];
const TAN: P2[] = PATH.map((_, i) => { const a = PATH[Math.max(0, i - 1)], b = PATH[Math.min(PATH.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; });
/** 左法线（行车方向左手） */
const NL: P2[] = TAN.map(([tx, tz]) => [-tz, tx]);

// ---- 最近点查询：中线外接框 ± 60 米、8 米一格的格子（每格记落在格里的点下标）----
const HC = 8;
let BX0 = Infinity, BX1 = -Infinity, BZ0 = Infinity, BZ1 = -Infinity;
for (const [x, z] of PATH) { BX0 = Math.min(BX0, x); BX1 = Math.max(BX1, x); BZ0 = Math.min(BZ0, z); BZ1 = Math.max(BZ1, z); }
BX0 -= 60; BZ0 -= 60; BX1 += 60; BZ1 += 60;
const GNX = Math.ceil((BX1 - BX0) / HC), GNZ = Math.ceil((BZ1 - BZ0) / HC);
const CELL: (number[] | undefined)[] = new Array(GNX * GNZ);
PATH.forEach(([x, z], i) => { const k = Math.floor((z - BZ0) / HC) * GNX + Math.floor((x - BX0) / HC); (CELL[k] ??= []).push(i); });
/** 离中线最近的点：返回 [下标, 距离]（只找 r 米内，找不到距离 Infinity） */
export function railNearest(x: number, z: number, r = 30): [number, number] {
  if (x < BX0 + 60 - r || x > BX1 - 60 + r || z < BZ0 + 60 - r || z > BZ1 - 60 + r) return [-1, Infinity];
  const n = Math.ceil(r / HC), ci = Math.floor((x - BX0) / HC), cj = Math.floor((z - BZ0) / HC); let bi = -1, bd = Infinity;
  for (let dj = -n; dj <= n; dj++) { const jj = cj + dj; if (jj < 0 || jj >= GNZ) continue;
    for (let di = -n; di <= n; di++) { const ii = ci + di; if (ii < 0 || ii >= GNX) continue; const l = CELL[jj * GNX + ii]; if (!l) continue; for (const i of l) { const d = Math.hypot(PATH[i][0] - x, PATH[i][1] - z); if (d < bd) { bd = d; bi = i; } } } }
  if (bi < 0 || bd > r + 2) return [-1, Infinity];
  // 投到相邻两段上，距离更准（点每 2 米一个）
  let best = bd;
  for (const j of [bi - 1, bi]) { if (j < 0 || j >= PATH.length - 1) continue; const [ax, az] = PATH[j], [bx, bz] = PATH[j + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)); best = Math.min(best, Math.hypot(ax + dx * t - x, az + dz * t - z)); }
  return [bi, best];
}
const sIdx = (s: number) => { let lo = 0, hi = PATH.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= s) lo = m; else hi = m; } return lo; };
/** 中线上 s 处的点、切向 */
function at(s: number): { p: P2; t: P2; n: P2 } {
  const i = Math.min(PATH.length - 2, sIdx(Math.max(0, Math.min(LEN, s)))), u = (s - S[i]) / (S[i + 1] - S[i] || 1);
  const p: P2 = [PATH[i][0] + (PATH[i + 1][0] - PATH[i][0]) * u, PATH[i][1] + (PATH[i + 1][1] - PATH[i][1]) * u];
  const t = TAN[i], n = NL[i]; return { p, t, n };
}
/** s0..s1 一段中线（含两头内插点） */
function sub(s0: number, s1: number): P2[] {
  const out: P2[] = [at(s0).p];
  for (let i = sIdx(s0) + 1; i < PATH.length && S[i] < s1; i++) if (S[i] > s0 + 0.05) out.push([PATH[i][0], PATH[i][1]]);
  out.push(at(s1).p); return out;
}
const stationS = (name: string) => { const [x, z] = STATIONS[name]; return S[railNearest(x, z, 40)[0]]; };

type WallRun = { name: string; standing: boolean; pts: [number, number][] };
type CityLike = { wall: WallRun[] };

// ---- 城墙豁口（建城以前算：给 createCity 的 wallBreaks）----
/** 中线和立着的城墙相交处：豁口半长 = 道床外 1.5 米的带宽 / sin(交角) + 墙底半宽 / tan(交角) + 1.5 */
export function railwayWallBreaks(d: CityLike): { x: number; z: number; half: number; angle: number }[] {
  const out: { x: number; z: number; half: number; angle: number }[] = [];
  for (const w of d.wall) { if (!w.standing) continue;
    for (let k = 1; k < w.pts.length; k++) for (let i = 1; i < PATH.length; i++) {
      const [ax, az] = PATH[i - 1], [bx, bz] = PATH[i], [cx, cz] = w.pts[k - 1], [ex, ez] = w.pts[k];
      const dx = bx - ax, dz = bz - az, fx = ex - cx, fz = ez - cz, den = dx * fz - dz * fx; if (Math.abs(den) < 1e-9) continue;
      const t = ((cx - ax) * fz - (cz - az) * fx) / den, u = ((cx - ax) * dz - (cz - az) * dx) / den; if (t < 0 || t > 1 || u < 0 || u > 1) continue;
      const ang = Math.acos(Math.abs(dx * fx + dz * fz) / Math.hypot(dx, dz) / Math.hypot(fx, fz)), sn = Math.sin(ang);
      out.push({ x: ax + dx * t, z: az + dz * t, half: 3.2 / sn + 3.5 / Math.tan(ang) + 1.5, angle: (ang * 180) / Math.PI });
    }
  }
  return out;
}

// ---- 城里让地（院落、巷子）：铁路两侧 9 米 + 铁路和城墙之间整条。2 米格栅格 ----
let RES: { x0: number; z0: number; nx: number; nz: number; a: Uint8Array } | null = null;
function reserveGrid(d: CityLike) {
  if (RES) return RES;
  const ring = d.wall.flatMap((w) => w.pts), inRing = pip(ring);
  const standing = d.wall.filter((w) => w.standing);
  const nearestWall = (x: number, z: number): [number, number, number] => { let bd = Infinity, bp: [number, number] = [x, z];
    for (const w of standing) for (let k = 1; k < w.pts.length; k++) { const [ax, az] = w.pts[k - 1], [bx, bz] = w.pts[k], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), px = ax + dx * t, pz = az + dz * t, dd = Math.hypot(px - x, pz - z); if (dd < bd) { bd = dd; bp = [px, pz]; } }
    return [bd, bp[0], bp[1]]; };
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  const pts = PATH.filter(([x, z]) => inRing(x, z));
  for (const [x, z] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  x0 -= 40; z0 -= 40; x1 += 40; z1 += 40;
  const C = 2, nx = Math.ceil((x1 - x0) / C), nz = Math.ceil((z1 - z0) / C), a = new Uint8Array(nx * nz);
  const mark = (x: number, z: number, r: number) => { const i0 = Math.floor((x - r - x0) / C), i1 = Math.ceil((x + r - x0) / C), j0 = Math.floor((z - r - z0) / C), j1 = Math.ceil((z + r - z0) / C);
    for (let j = Math.max(0, j0); j <= Math.min(nz - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(nx - 1, i1); i++) if (Math.hypot(x0 + (i + 0.5) * C - x, z0 + (j + 0.5) * C - z) <= r) a[j * nx + i] = 1; };
  for (let i = 0; i < PATH.length; i += 1) { const [x, z] = PATH[i]; if (x < x0 || x > x1 || z < z0 || z > z1) continue; if (!inRing(x, z) && nearestWall(x, z)[0] > 12) continue;
    mark(x, z, 9);
    const [dw, wx, wz] = nearestWall(x, z);
    if (dw < 26 && inRing(x, z)) for (let f = 0; f <= 1.0001; f += 1 / Math.ceil(dw)) mark(x + (wx - x) * f, z + (wz - z) * f, 2.5); // 铁路和城墙之间
  }
  RES = { x0, z0, nx, nz, a }; return RES;
}
const resAt = (g: NonNullable<typeof RES>, x: number, z: number) => { const i = Math.floor((x - g.x0) / 2), j = Math.floor((z - g.z0) / 2); return i >= 0 && j >= 0 && i < g.nx && j < g.nz && g.a[j * g.nx + i] === 1; };
export function railwayReserve(d: CityLike): { box: [number, number, number, number]; at: (x: number, z: number) => boolean } {
  const g = reserveGrid(d); return { box: [g.x0, g.x0 + g.nx * 2, g.z0, g.z0 + g.nz * 2], at: (x, z) => resAt(g, x, z) };
}
export function inRailway(d: CityLike, x: number, z: number): boolean { const g = reserveGrid(d); return resAt(g, x, z); }

// ---- 道岔分出去的股道：中线左法线方向平移 d(s)，两段半径 R 的反向圆弧过渡（同 railway.ts sCurve）----
function sOffset(D: number, R = 300) { const a = Math.acos(1 - Math.abs(D) / (2 * R)), Ls = 2 * R * Math.sin(a);
  return { Ls, y: (x: number) => { x = Math.max(0, Math.min(Ls, x)); const y = x <= Ls / 2 ? R - Math.sqrt(R * R - x * x) : Math.abs(D) - (R - Math.sqrt(R * R - (Ls - x) * (Ls - x))); return Math.sign(D) * y; } }; }
/** 会让线：s0..s1 之间平移 D（两头各一段 S 形），返回点列（横移 < 3 厘米的点不要，不和正线钢轨叠面） */
function loopTrack(s0: number, s1: number, D: number): P2[] {
  const { Ls, y } = sOffset(D), out: P2[] = [];
  for (let s = s0; s <= s1 + 1e-6; s += 1) { const off = s < s0 + Ls ? y(s - s0) : s > s1 - Ls ? y(s1 - s) : D; if (Math.abs(off) < 0.03) continue; const { p, n } = at(s); out.push([p[0] + n[0] * off, p[1] + n[1] * off]); }
  return out;
}
/** 尽头线：从 s0 往 s 减小方向分出去平移 D，到 s1（< s0）为止 */
function sidingTrack(s0: number, s1: number, D: number): P2[] {
  const { Ls, y } = sOffset(D), out: P2[] = [];
  for (let s = s0; s >= s1 - 1e-6; s -= 1) { const off = s > s0 - Ls ? y(s0 - s) : D; if (Math.abs(off) < 0.03) continue; const { p, n } = at(s); out.push([p[0] + n[0] * off, p[1] + n[1] * off]); }
  return out;
}

export interface RailwayPlaceOpts {
  slice?: () => Promise<void>;
  city: THREE.Object3D;
  cityData: CityLike;
  terrain: { mesh: THREE.Mesh; meta: { nx: number; x0: number; z0: number; cell: number }; heightAt: (x: number, z: number) => number };
  /** 原始地面高（createCity 的 heightAt，城外河边岸带按它铺） */
  rawHeightAt: (x: number, z: number) => number;
  vegGroups: THREE.Object3D[];
  /** 城站地坪（chengzhanPlace 的 Y0）；城站那段股道固定在这个高 */
  czY0?: number;
}

export async function placeRailway(o: RailwayPlaceOpts): Promise<THREE.Group> {
  const slice = async () => { if (o.slice) await o.slice(); }; // 几段之间看一眼要不要让一帧（2026-12-08 Part XI，普通电脑模拟上整段一口气 2.2 秒）。不给就一口气算完，结果一样
  const t0 = performance.now();
  const grp = new THREE.Group(); grp.name = '铁路（1915 沪杭、江墅线）';
  const city = o.city, Gat = city.userData.groundAt as (x: number, z: number) => number, inRing = city.userData.inRing as (x: number, z: number) => boolean;
  const canalDist = city.userData.canalDist as (x: number, z: number) => number;
  const mt = o.terrain.meta, tgeo = o.terrain.mesh.geometry as THREE.BufferGeometry, tpa = tgeo.getAttribute('position') as THREE.BufferAttribute;
  const meshY = (x: number, z: number) => { // 主地形三角面上的精确高（12.5 米格，双线性会差几十厘米）
    const fi = (x - mt.x0) / mt.cell, fj = (z - mt.z0) / mt.cell, i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
    if (i < 0 || j < 0 || i >= mt.nx - 1 || (j + 1) * mt.nx + i + 1 >= tpa.count) return o.terrain.heightAt(x, z);
    const h = (ii: number, jj: number) => tpa.getY(jj * mt.nx + ii);
    return a + b <= 1 ? h(i, j) + (h(i + 1, j) - h(i, j)) * a + (h(i, j + 1) - h(i, j)) * b : h(i + 1, j + 1) + (h(i, j + 1) - h(i + 1, j + 1)) * (1 - a) + (h(i + 1, j) - h(i + 1, j + 1)) * (1 - b);
  };
  /** 看得见的地面：城里 = 城内地面（G′ + 0.12）；城外 = 主地形，河边 36 米内还有岸带（原始地面，≥ 0.3） */
  // 河道岸带（city.ts）：河边外 0–36 米，高 = 岸面（城里 G′、城外原始地面 ≥ 0.3）+ 0.18（贴墙那条 0.24）+ 河序号 × 0.03。中线附近的河段先挑出来
  const segs: [number, number, number, number, number, number][] = [];
  for (const cn of (city.userData.canalLines as { w: number; pts: [number, number][]; ci: number; i0: number }[])) for (let k = Math.max(1, cn.i0 + 1); k < cn.pts.length; k++) { const [ax, az] = cn.pts[k - 1], [bx, bz] = cn.pts[k]; if (railNearest((ax + bx) / 2, (az + bz) / 2, 70)[0] >= 0) segs.push([ax, az, bx, bz, cn.w / 2, cn.ci]); }
  // 2026-12-06 提速（docs/performance/性能诊断和优化-2026-12-06.md）：岸面高只和点有关、和河段无关，原来每段都重算一次（inRing、Gat），改成第一次用到时算一次；
  // 离河段外接框比 37 + 半宽 + 1 厘米还远的段直接跳过（不可能落在 37 米内）。每段的算式不变，结果逐位相同
  const segBox = segs.map(([ax, az, bx, bz, hw]) => [Math.min(ax, bx), Math.max(ax, bx), Math.min(az, bz), Math.max(az, bz), 37 + hw + 0.01]);
  const bankAt = (x: number, z: number): number => { let best = -Infinity, base = NaN;
    for (let q = 0; q < segs.length; q++) { const B = segBox[q], ex = x < B[0] ? B[0] - x : x > B[1] ? x - B[1] : 0, ez = z < B[2] ? B[2] - z : z > B[3] ? z - B[3] : 0; if (ex > B[4] || ez > B[4]) continue;
      const [ax, az, bx, bz, hw, ci] = segs[q], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), d = Math.hypot(ax + dx * t - x, az + dz * t - z) - hw;
      if (d >= -0.5 && d <= 37) { if (base !== base) base = inRing(x, z) ? Gat(x, z) : Math.max(o.rawHeightAt(x, z), 0.3); best = Math.max(best, base + 0.24 + ci * 0.03); } }
    return best; };
  const vis = (x: number, z: number) => { const bk = bankAt(x, z); if (inRing(x, z)) return Math.max(Gat(x, z) + 0.12, meshY(x, z) - 0.3, bk); return Math.max(meshY(x, z), bk); };
  const n = PATH.length;
  const gMax = new Float64Array(n), gMin = new Float64Array(n), gC = new Float64Array(n), gB = new Float64Array(n), ring = new Uint8Array(n), water = new Uint8Array(n);
  for (let i = 0; i < n; i++) { const [x, z] = PATH[i], [nx, nz] = NL[i]; let mx = -Infinity, mn = Infinity, mc = -Infinity, mb = -Infinity;
    for (const off of [-3.2, -2.4, -1.2, 0, 1.2, 2.4, 3.2]) { const px = x + nx * off, pz = z + nz * off, b = bankAt(px, pz), v = vis(px, pz); mx = Math.max(mx, v); mn = Math.min(mn, v); mb = Math.max(mb, b); if (Math.abs(off) < 2) mc = Math.max(mc, inRing(px, pz) ? Gat(px, pz) + 0.12 : meshY(px, pz)); }
    gMax[i] = mx; gMin[i] = mn; gC[i] = mc; gB[i] = mb; ring[i] = inRing(x, z) ? 1 : 0; water[i] = canalDist(x, z) < 0.5 ? 1 : 0; }
  /** 一串数的第 q 分位 */
  const quant = (a: number[], q: number) => { const b = [...a].sort((u, v) => u - v); return b[Math.min(b.length - 1, Math.floor(b.length * q))]; };

  { const bad = [...gMax].map((v, i) => (Number.isFinite(v) ? -1 : i)).filter((i) => i >= 0); if (bad.length) console.log('[铁路] 地面 NaN', bad.length, JSON.stringify(PATH[bad[0]]), JSON.stringify(PATH[bad[bad.length - 1]])); }
  // ---- 桥：中线过水的地方 ----
  type Bridge = { sA: number; sB: number; Y: number; water: number; riverDir: P2 };
  const bridges: Bridge[] = [];
  // 找真水面用的射线（2026-12-06 提速，docs/performance/性能诊断和优化-2026-12-06.md）：原来每条射线打整座杭州城（递归所有网格）再挑名字带“水面”的，
  // 现在只对名字带“水面”的物件各建一个分桶索引（geo/downRay.ts，和 three.js 射线逐位相同）。原来取所有交点的最低值，和顺序无关
  const allLayers = new THREE.Layers(); allLayers.enableAll();
  let waterRays: ReturnType<typeof downRayIndex>[] | null = null;
  const waterHits = (x: number, z: number): number[] => {
    if (!waterRays) { waterRays = []; city.traverse((o) => { if (/水面/.test(o.name) && (o as THREE.Mesh).isMesh) waterRays!.push(downRayIndex(o as THREE.Mesh)); }); }
    const out: number[] = [];
    for (const w of waterRays) for (const h of w.all(x, z, 300, allLayers)) out.push(h.y);
    return out;
  };
  for (let i = 0; i < n; i++) { if (!water[i]) continue; let j = i; while (j + 1 < n && water[j + 1]) j++;
    const sA = S[i] - 4.5, sB = S[j] + 4.5, mid = at((S[i] + S[j]) / 2).p;
    const e = 2, gx = canalDist(mid[0] + e, mid[1]) - canalDist(mid[0] - e, mid[1]), gz = canalDist(mid[0], mid[1] + e) - canalDist(mid[0], mid[1] - e), gl = Math.hypot(gx, gz) || 1;
    let bank = -Infinity; for (let k = sIdx(sA - 14); k <= sIdx(sB + 14); k++) if (!water[k]) bank = Math.max(bank, gMax[k]);
    const wl = inRing(mid[0], mid[1]) ? Gat(mid[0], mid[1]) - 1.5 : Math.max(Gat(mid[0], mid[1]) - 1.5, 0.06);
    // 12-06 用户："这个铁路桥悬浮在贴沙河上"——wl 是按"地面 − 1.5"估的，城外护城河的水面其实是沿河 100 米平均地面 − 1.5（贴沙河这里 0.62，估成 3 米多），
    // 墩底 wl − 2.2 落在水面上方。改：往下打射线找城里网格里真正的水面（名字带"水面"），墩底、桥台底一律到真水面下 2.5 米
    let wReal = Infinity; { const hits: number[] = [];
      for (const q of [0, 0.25, 0.5, 0.75, 1]) { const pq = at(S[i] + (S[j] - S[i]) * q).p; hits.push(...waterHits(pq[0], pq[1])); }
      if (hits.length) wReal = Math.min(...hits); }
    const wUse = Math.min(wl, wReal);
    bridges.push({ sA, sB, Y: Math.max(bank + 0.2, wUse + 1.8), water: wUse, riverDir: [-gz / gl, gx / gl] });
    i = j; }
  const onBridge = (s: number, m = 0) => bridges.find((b) => s >= b.sA - 2 - m && s <= b.sB + 2 + m);

  // ---- 车站（艮山门、南星桥）一段平 ----
  type Sta = { name: string; sc: number; s0: number; s1: number; Y: number };
  const stas: Sta[] = Object.keys(STATIONS).map((name) => ({ name, sc: stationS(name), s0: 0, s1: 0, Y: 0 }));
  for (const st of stas) { st.s0 = st.sc - 225; st.s1 = st.sc + 150;
    const { p, t, n: nl } = at(st.sc); let mx = -Infinity;
    const vs: number[] = [];
    for (let lz = -235; lz <= 150; lz += 3) for (let lx = -24; lx <= 12; lx += 3) { const x = p[0] + t[0] * lz - nl[0] * lx, z = p[1] + t[1] * lz - nl[1] * lx; vs.push(vis(x, z)); } // 局部 −x = 左法线
    void mx; st.Y = quant(vs, 0.85) + 0.05; } // 85% 分位：今天的房子在地表模型里鼓出来的包不算，下面压平

  // ---- 纵断面 ----
  const GR = 0.008, Y = new Float64Array(n), fixed = new Float64Array(n).fill(NaN);
  // 城外：中线 ±1.7 米的地面取前后 100 米的中位数（地表模型里今天的房子、高架、树鼓出来的不到百米宽的包不算，下面压平；成片抬高的地还是跟着走），河边岸带取实高
  for (let i = 0; i < n; i++) { if (ring[i]) { Y[i] = gMax[i]; continue; } const w: number[] = []; for (let k = Math.max(0, i - 50); k <= Math.min(n - 1, i + 50); k++) if (!ring[k]) w.push(gC[k]); Y[i] = Math.max(quant(w, 0.55), gB[i]); }
  for (const b of bridges) for (let i = sIdx(b.sA - 2); i <= sIdx(b.sB + 2) + 1 && i < n; i++) { fixed[i] = b.Y; }
  for (const st of stas) for (let i = sIdx(st.s0); i <= sIdx(st.s1) + 1 && i < n; i++) fixed[i] = st.Y;
  const czIdx: number[] = [];
  if (o.czY0 !== undefined) for (let i = 0; i < n; i++) { const [lx] = czToL(PATH[i][0], PATH[i][1]); if (ring[i] && Math.abs(lx) <= 285 && Math.abs(czToL(PATH[i][0], PATH[i][1])[1] + 14.2) < 0.5) { fixed[i] = o.czY0; czIdx.push(i); } }
  for (let it = 0; it < 3; it++) {
    for (let i = 0; i < n; i++) if (!Number.isNaN(fixed[i])) Y[i] = Math.max(Y[i], fixed[i]);
    for (let i = 1; i < n; i++) Y[i] = Math.max(Y[i], Y[i - 1] - GR * (S[i] - S[i - 1]));
    for (let i = n - 2; i >= 0; i--) Y[i] = Math.max(Y[i], Y[i + 1] - GR * (S[i + 1] - S[i]));
    // 车站、桥一段取平（被两头抬高就整段一起抬）
    for (const st of stas) { let m = -Infinity; for (let i = sIdx(st.s0); i <= sIdx(st.s1) + 1 && i < n; i++) m = Math.max(m, Y[i]); st.Y = m; for (let i = sIdx(st.s0); i <= sIdx(st.s1) + 1 && i < n; i++) fixed[i] = m; }
    for (const b of bridges) { let m = -Infinity; for (let i = sIdx(b.sA - 2); i <= sIdx(b.sB + 2) + 1 && i < n; i++) m = Math.max(m, Y[i]); b.Y = m; for (let i = sIdx(b.sA - 2); i <= sIdx(b.sB + 2) + 1 && i < n; i++) fixed[i] = m; }
  }
  // 城站一段固定在 Y0：两头城里的点往下顺（城里可以压地面）
  if (czIdx.length) {
    const Y0 = o.czY0!;
    for (const i of czIdx) Y[i] = Y0;
    const lo = czIdx[0], hi = czIdx[czIdx.length - 1];
    for (let i = lo - 1; i >= 0 && ring[i]; i--) Y[i] = Math.min(Y[i], Y0 + 0.01 * (S[lo] - S[i]));
    for (let i = hi + 1; i < n && ring[i]; i++) Y[i] = Math.min(Y[i], Y0 + 0.01 * (S[i] - S[hi]));
    for (let i = 1; i < n; i++) if (!ring[i]) Y[i] = Math.max(Y[i], Y[i - 1] - GR * (S[i] - S[i - 1]));
  }
  { const bad = [...Y].map((v, i) => (Number.isFinite(v) ? -1 : i)).filter((i) => i >= 0); if (bad.length) console.log('[铁路] Y NaN', bad.length, bad[0], bad[bad.length - 1], JSON.stringify(stas), JSON.stringify(bridges)); }
  const yAt = (x: number, z: number) => { const [i] = railNearest(x, z, 24); if (i < 0) return Y[0]; const j = Math.min(n - 2, i), u = Math.max(0, Math.min(1, ((x - PATH[j][0]) * TAN[j][0] + (z - PATH[j][1]) * TAN[j][1]) / (S[j + 1] - S[j] || 1)));
    return i > 0 && u === 0 ? Y[i] : Y[j] + (Y[j + 1] - Y[j]) * u; };

  await slice();
  // ---- 城里：比道床高的城内地面、主地形压下去；街道和铁路相交处路面压到轨顶 ----
  let nCity = 0, nTer = 0, nRoad = 0;
  city.traverse((m) => { if (!(m instanceof THREE.Mesh)) return; const isG = m.name === '城内地面' || m.name === '河道岸带（城内）', isR = /路|街/.test(m.name) && !/岸带/.test(m.name); if (!isG && !isR) return;
    const pa = m.geometry.getAttribute('position') as THREE.BufferAttribute; let c = 0;
    for (let k = 0; k < pa.count; k++) { const x = pa.getX(k), z = pa.getZ(k); const [i, d] = railNearest(x, z, isG ? 15 : 6); if (i < 0) continue;
      // 12-06 用户截图："火车站后面这段是怎么回事？把这段铁路补好"——城站会让线在正线右手 10.4 米（靠墙那边），S 形道岔伸出城站压平的范围以外，
      // 原来只压正线两侧 9 米，会让线道床埋进城内地面、只露几截钢轨。改：靠墙一侧（右手）压到 14 米（会让线 10.4 + 道床底半宽 2.2 + 余量），房子那侧仍 9 米
      const j = Math.min(n - 2, i), side = (x - PATH[j][0]) * -TAN[j][1] + (z - PATH[j][1]) * TAN[j][0]; // > 0 左手（城里）、< 0 右手（墙）
      if (isG && (d < 9 || (side < 0 && d < 14)) && pa.getY(k) > Y[i] - 0.04) { pa.setY(k, Y[i] - 0.04); c++; }
      if (isR && d < 3.4 && pa.getY(k) > Y[i] + 0.37) { pa.setY(k, Y[i] + 0.37); c++; } }
    if (c) { pa.needsUpdate = true; m.geometry.computeBoundingSphere(); if (isG) nCity += c; else nRoad += c; } });
  // 主地形：城里道床两侧 13 米压到道床下 0.4；城外道床两侧 10 米、车站站场里比道床底高、又高出不到 3.5 米的格点压到道床下 0.35（地表模型里今天的房子、树；真正的坡高出更多，不动——不挖山）
  const staFoot = (x: number, z: number) => { for (const st of stas) { const { p, t, n: nl } = at(st.sc), dx = x - p[0], dz = z - p[1], lz = dx * t[0] + dz * t[1], lx = -(dx * nl[0] + dz * nl[1]); if (lz > -240 && lz < 156 && lx > -30 && lx < 17) return st.Y; } return NaN; };
  let nOut = 0;
  for (let k = 0; k < tpa.count; k++) { const x = tpa.getX(k), z = tpa.getZ(k); const [i, d] = railNearest(x, z, 14); if (i < 0 && Number.isNaN(staFoot(x, z))) continue; const y = tpa.getY(k);
    if (i >= 0 && d <= 13 && inRing(x, z)) { if (y > Y[i] - 0.4) { tpa.setY(k, Y[i] - 0.4); nTer++; } continue; }
    const sy = staFoot(x, z), lim = !Number.isNaN(sy) ? sy - 0.35 : i >= 0 && d <= 10 ? Y[i] - 0.35 : NaN;
    if (!Number.isNaN(lim) && y > lim && y < lim + 3.5) { tpa.setY(k, lim); nOut++; } }
  nTer += nOut;
  // 豁口外：城内地面的格子（12.5 米）伸出墙外的那半格，原来藏在墙里，开了豁口露出来——墙外的顶点压到地形下 0.2
  { const brs = railwayWallBreaks(o.cityData); let nb = 0;
    city.traverse((m) => { if (!(m instanceof THREE.Mesh) || m.name !== '城内地面') return; const pa = m.geometry.getAttribute('position') as THREE.BufferAttribute; let c = 0;
      for (let k = 0; k < pa.count; k++) { const x = pa.getX(k), z = pa.getZ(k); if (!brs.some((b) => Math.hypot(b.x - x, b.z - z) < b.half + 16) || inRing(x, z)) continue; const lim = meshY(x, z) - 0.2; if (pa.getY(k) > lim) { pa.setY(k, lim); c++; } }
      if (c) { pa.needsUpdate = true; nb += c; } });
    nCity += nb; }
  if (nTer) { tpa.needsUpdate = true; recomputeTerrainNormals(tgeo); tgeo.computeBoundingSphere(); }

  await slice();
  // ---- 股道 ----
  const mats = railwayMaterials();
  const out: Record<string, THREE.BufferGeometry[]> = {};
  const sleeperM: THREE.Matrix4[] = [];
  const slBox = new THREE.BoxGeometry(0.22, 0.14, 2.5);
  const addTrack = (pts: P2[], lift = 0, sleeperLen = 2.5) => {
    if (pts.length < 2) return;
    (out.ballast ??= []).push(ballastBed(pts, lift, yAt)); // 碎石梯形道床（12-06）
    for (const sg of [-1, 1]) (out.railsteel ??= []).push(sweepBox(pts, sg * 0.7175, 0.035, 0.24 + lift, 0.39 + lift, yAt));
    let acc = 1; // 枕木每 0.75 米（同城站）
    for (let i = 0; i < pts.length - 1; i++) { const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az), ang = Math.atan2(-(bz - az), bx - ax);
      while (acc <= L) { const x = ax + ((bx - ax) * acc) / L, z = az + ((bz - az) * acc) / L; sleeperM.push(new THREE.Matrix4().compose(new THREE.Vector3(x, yAt(x, z) + 0.17 + lift, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ang), new THREE.Vector3(1, 1, sleeperLen / 2.5))); acc += 0.75; }
      acc -= L; }
  };
  // 正线：桥上不铺（桥自己带枕木、钢轨）
  { let s = 0; const cuts = bridges.map((b) => [b.sA - 2 - 0.02, b.sB + 2 + 0.02]).sort((a, b) => a[0] - b[0]);
    for (const [c0, c1] of cuts) { if (c0 > s) addTrack(sub(s, c0)); s = c1; }
    if (s < LEN) addTrack(sub(s, LEN)); }
  // 城站会让线（城站局部 z −24.6，正线往右 10.4 米），局部 x −170..170 平直，两头 S 形接回正线
  if (czIdx.length) {
    const sAtLx = (lx: number) => { let bi = czIdx[0], bd = Infinity; for (const i of czIdx) { const d = Math.abs(czToL(PATH[i][0], PATH[i][1])[0] - lx); if (d < bd) { bd = d; bi = i; } } return S[bi]; };
    const sN = sAtLx(-170), sS = sAtLx(170), { Ls } = sOffset(-10.4); // 局部 x 往南增大，中线也往南走
    addTrack(loopTrack(Math.min(sN, sS) - Ls, Math.max(sN, sS) + Ls, -10.4), -0.01);
  }
  // 小车站：会让线（右手 4.5 米，站中心前后各 120 米）、货物尽头线（左手 5 米，站中心后 55 米分出去，到后 200 米）、车挡、站房、货棚、水塔、信号机、站场土台
  for (const st of stas) {
    addTrack(loopTrack(st.sc - 120, st.sc + 120, -4.5), -0.01);
    const sid = sidingTrack(st.sc - 55, st.sc - 200, 5); addTrack(sid, -0.01);
    const { p, t, n: nl } = at(st.sc), r = Math.atan2(t[0], t[1]);
    const place = (geoms: Record<string, THREE.BufferGeometry[]>, lz = 0, lx = 0, ry = 0) => { for (const [k, list] of Object.entries(geoms)) for (const g of list) { g.rotateY(ry).translate(lx, 0, lz).rotateY(r).translate(p[0], st.Y, p[1]); (out[k] ??= []).push(g); } };
    place(smallStation({ len: 100, freightZ: -150 }));
    place(semaphore(), -180, 3.6, 0); place(semaphore(), 135, -3.4, Math.PI);
    { const e = sid[sid.length - 1]; const g = new THREE.BoxGeometry(3.0, 1.2, 0.5).rotateY(r).translate(e[0], st.Y + 0.5, e[1]); g.translate(-t[0] * 1.2, 0, -t[1] * 1.2); (out.timber ??= []).push(g); } // 车挡
    // 站场土台：局部 x −24..+11、z −232..+148，顶在 −0.02（道砟、站台、站房脚都插进去）
    { let lo = Infinity; for (let lz = -232; lz <= 148; lz += 4) for (let lx = -24; lx <= 11; lx += 4) { const x = p[0] + t[0] * lz - nl[0] * lx, z = p[1] + t[1] * lz - nl[1] * lx; lo = Math.min(lo, vis(x, z)); }
      const h = st.Y - 0.02 - (lo - 0.6); const g = new THREE.BoxGeometry(35, h, 380).translate(-6.5, -0.02 - h / 2, -42).rotateY(r).translate(p[0], st.Y, p[1]); (out.earth ??= []).push(g); }
    void nl;
  }
  await slice();
  // ---- 路基（城外比地面高的地方）：梯形土堤，顶宽 4、边坡 1:1.5 ----
  { const runs: number[][] = []; let cur: number[] = [];
    for (let i = 0; i < n; i++) { const s = S[i], hi = Y[i] - 0.3 - gMin[i] > 0.05, skip = !!onBridge(s, -2) || stas.some((st) => s >= st.s0 + 8 && s <= st.s1 - 8);
      if (hi && !skip) cur.push(i); else { if (cur.length > 1) runs.push(cur); cur = []; } }
    if (cur.length > 1) runs.push(cur);
    for (const run of runs) { const i0 = Math.max(0, run[0] - 3), i1 = Math.min(n - 1, run[run.length - 1] + 3), pos: number[] = [];
      const P = (i: number, side: number, top: boolean) => { const [x, z] = PATH[i], [nx, nz] = NL[i], yt = Y[i] - 0.28, yb = Math.min(gMin[i], yt) - 0.5, w = top ? 2.0 : 2.0 + Math.min(8, (yt - yb) * 1.5); return [x + nx * w * side, top ? yt : yb, z + nz * w * side]; };
      const q = (a: number[], b: number[], c: number[], d: number[]) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
      for (let i = i0; i < i1; i++) { const j = i + 1;
        q(P(i, 1, true), P(i, -1, true), P(j, -1, true), P(j, 1, true)); // 顶
        q(P(i, 1, false), P(i, 1, true), P(j, 1, true), P(j, 1, false)); // 左坡
        q(P(i, -1, true), P(i, -1, false), P(j, -1, false), P(j, -1, true)); } // 右坡
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
      { const nm = g.getAttribute('normal'); if (nm.getY(0) < 0) { const pp = g.getAttribute('position') as THREE.BufferAttribute; for (let k = 0; k < pp.count; k += 3) for (let c = 0; c < 3; c++) { const tt = pp.getComponent(k + 1, c); pp.setComponent(k + 1, c, pp.getComponent(k + 2, c)); pp.setComponent(k + 2, c, tt); } g.computeVertexNormals(); } }
      (out.earth ??= []).push(g); } }

  await slice();
  // ---- 钢板梁桥（按跨分段：每跨一根直梁，桥墩、桥台顺河）----
  for (const b of bridges) {
    const nSp = Math.max(1, Math.ceil((b.sB - b.sA) / 18)), sup: number[] = []; for (let k = 0; k <= nSp; k++) sup.push(b.sA + ((b.sB - b.sA) * k) / nSp);
    const deck = sub(b.sA - 2, b.sB + 2), yb = (_x: number, _z: number) => b.Y;
    for (const sg of [-1, 1]) (out.railsteel ??= []).push(sweepBox(deck, sg * 0.7175, 0.035, 0.24, 0.39, yb));
    for (const sg of [-1.5, 1.5]) (out.iron ??= []).push(sweepBox(deck, sg, 0.03, 1.12, 1.18, yb)); // 扶手
    { let acc = 0.3; for (let i = 0; i < deck.length - 1; i++) { const [ax, az] = deck[i], [bx, bz] = deck[i + 1], L = Math.hypot(bx - ax, bz - az), ang = Math.atan2(-(bz - az), bx - ax);
        while (acc <= L) { const x = ax + ((bx - ax) * acc) / L, z = az + ((bz - az) * acc) / L; sleeperM.push(new THREE.Matrix4().compose(new THREE.Vector3(x, b.Y + 0.17, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ang), new THREE.Vector3(1, 1, 3.2 / 2.5))); acc += 0.5; }
        acc -= L; } }
    for (let s = b.sA - 1.5; s <= b.sB + 1.5; s += 2.5) for (const sg of [-1.5, 1.5]) { const { p, n: nl } = at(s); (out.iron ??= []).push(new THREE.BoxGeometry(0.06, 0.88, 0.06).translate(p[0] + nl[0] * sg, b.Y + 0.68, p[1] + nl[1] * sg)); } // 扶手立柱
    for (let k = 0; k < nSp; k++) { // 每跨两片钢板梁（腹板高 1.1）+ 上下翼缘
      const s0 = sup[k] - (k === 0 ? 2 : 0.3), s1 = sup[k + 1] + (k === nSp - 1 ? 2 : -0.3), a = at(s0).p, c = at(s1).p, ch: P2[] = [a, c];
      for (const sg of [-0.9, 0.9]) (out.iron ??= []).push(sweepBox(ch, sg, 0.2, 0.05, 0.08, yb), sweepBox(ch, sg, 0.012, -1.03, 0.05, yb), sweepBox(ch, sg, 0.2, -1.06, -1.03, yb));
    }
    const rd = b.riverDir, ra = Math.atan2(-rd[1], rd[0]);
    for (let k = 0; k <= nSp; k++) { const { p, t } = at(sup[k]), sinA = Math.max(0.3, Math.abs(t[0] * rd[1] - t[1] * rd[0])), lenR = 3.4 / sinA + 2.5;
      if (k === 0 || k === nSp) { // 桥台：背在岸上，往岸里退 1.6 米（垂直于河）
        const nx = -rd[1], nz = rd[0], side = Math.sign((t[0] * nx + t[1] * nz) * (k === 0 ? -1 : 1)) || 1, top = b.Y - 0.05, bot = b.water - 2.5;
        (out.stone ??= []).push(new THREE.BoxGeometry(lenR, top - bot, 3.2).rotateY(ra).translate(p[0] + nx * side * 1.6, (top + bot) / 2, p[1] + nz * side * 1.6));
      } else {
        const top = b.Y - 1.09, bot = b.water - 2.5;
        (out.stone ??= []).push(new THREE.BoxGeometry(lenR, top - bot, 1.8).rotateY(ra).translate(p[0], (top + bot) / 2, p[1]), new THREE.BoxGeometry(lenR + 0.4, 0.25, 2.2).rotateY(ra).translate(p[0], b.Y - 1.08 - 0.125, p[1]));
      }
    }
  }

  mats.earth = new THREE.MeshStandardMaterial({ color: '#6b6150', roughness: 1, userData: { envScale: 0.3 } });
  for (const m of buildMeshes(out, mats, { ...RAIL_NAMES, earth: '路基' }, RAIL_UV)) grp.add(m);
  { const im = new THREE.InstancedMesh(slBox, mats.sleeper, sleeperM.length); im.name = '枕木'; sleeperM.forEach((m4, i) => im.setMatrixAt(i, m4)); im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); grp.add(im); }

  await slice();
  // ---- 城外随机树、灌木：道床两侧 7 米、车站 28 米；城里的树：两侧 5 米 ----
  let nVeg = 0; const m4 = new THREE.Matrix4(), pv = new THREE.Vector3(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const nearSta = (x: number, z: number) => stas.some((st) => { const { p } = at(st.sc - 40); return Math.hypot(p[0] - x, p[1] - z) < 230; });
  const clear = (root: THREE.Object3D, r: number, rSta: number) => root.traverse((ob) => { if (!(ob instanceof THREE.InstancedMesh)) return; let hit = false;
    for (let i = 0; i < ob.count; i++) { ob.getMatrixAt(i, m4); pv.setFromMatrixPosition(m4); const [k, d] = railNearest(pv.x, pv.z, 32); if (k < 0) continue; if (d < r || (d < rSta && nearSta(pv.x, pv.z))) { ob.setMatrixAt(i, zero); hit = true; nVeg++; } }
    if (hit) { ob.instanceMatrix.needsUpdate = true; ob.computeBoundingSphere(); } });
  for (const vg of o.vegGroups) clear(vg, 7, 28);
  clear(city, 5, 0);

  (window as unknown as { __railProf: unknown }).__railProf = (s0: number, s1: number) => { const r: unknown[] = []; for (let i = sIdx(s0); i <= sIdx(s1); i += 5) r.push([Math.round(S[i]), PATH[i].map((v) => Math.round(v)), +Y[i].toFixed(2), +gMax[i].toFixed(2), +gMin[i].toFixed(2), ring[i], water[i], +canalDist(PATH[i][0], PATH[i][1]).toFixed(1), +meshY(PATH[i][0], PATH[i][1]).toFixed(2), +o.rawHeightAt(PATH[i][0], PATH[i][1]).toFixed(2), +gC[i].toFixed(2), +gB[i].toFixed(2)]); return r; };
  grp.userData = { length: LEN, bridges: bridges.map((b) => ({ s: [Math.round(b.sA), Math.round(b.sB)], p: at((b.sA + b.sB) / 2).p.map((v) => Math.round(v)), Y: +b.Y.toFixed(2), water: +b.water.toFixed(2) })), stations: stas.map((st) => ({ name: st.name, s: Math.round(st.sc), p: at(st.sc).p.map((v) => Math.round(v)), Y: +st.Y.toFixed(2) })),
    pressed: { 城内地面: nCity, 主地形: nTer, 路面: nRoad }, veg: nVeg, ms: Math.round(performance.now() - t0), Yrange: [Math.min(...Y).toFixed(2), Math.max(...Y).toFixed(2)] };
  console.log('[铁路] ' + JSON.stringify(grp.userData));
  return grp;
}
