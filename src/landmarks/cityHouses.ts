/**
 * 杭州城第 4 步：往街坊里铺院落（2026-12-02；12-03 第二版：朝向、河街河房、密度）。
 * 沿每条街巷（和河街、河房线）走，一块挨一块放院落；放得下才放（地块每 2 米取点都在可建格子里、不压路、不叠别的院落、坡度小）。
 * 朝向（2026-12-03 用户同意）：
 * - 住宅（T1–T4）一律坐北朝南（正面朝城的南向，偏东 8.9°）。巷子在南边开前门（带门头），在北边开后门，在东、西边开侧门。
 * - 店屋排（T5）朝街。
 * - 沿河：河街边的房子和河平行、面朝河；河房背朝河、后墙临水。
 * 顺序：河边（河街、河房）→ 主街、新市场路 → 巷子第一排 → 街坊里面两遍（第一排后面隔 1.5 米窄弄往里补）。
 * 密度：城西铺满，往东到 0.75；新市场只在路边放 T5（一等路 40%、其余 25%），1915 年旗营刚拆、房子稀。
 * 地块：院落局部原点在正面墙外皮中点、+z 朝正面，占 x ∈ [−W/2, W/2]、z ∈ [−D, 0]。
 * 高度：院地在原点上 0.02；城内地面 G′+0.12、巷子 G′+0.20、河岸带 ≤ G′+0.54 → 原点 G′+0.18，离河 40 米内 G′+0.62（Z01）。
 */
import type { PlanTape } from './cityTape';
import * as THREE from 'three';
import { pip } from '../geo/pip';
import { ATLAS, COURTYARD_VARIANTS, cottageGeometry, courtyardMaterials, courtyardVariant, courtyardWallTier, plankTexture, shedGeometry, thatchTexture, type CourtyardGeometry, type CourtyardParams, type CourtyardTemplate } from '../generators/courtyard';
import type { Road } from './cityStreets';
import { createStelePavilion } from '../generators/pavilion';
import type { CityTreeSpot } from './cityTrees';

type GateSide = NonNullable<CourtyardParams['gateSide']>;
/** 院落投影件的图层（主相机、近处两层级联阴影的相机打开它） */
export const HOUSE_LAYER = 3;
/** 做旧三档的白墙颜色（新、中、旧，每个院落再 ±3%）。城里和房子样板页（design/houses.html）共用 */
export const TIER_COL = [[0.97, 0.965, 0.95], [0.8, 0.75, 0.66], [0.5, 0.44, 0.34]];

// ---- 城里的小房子：木板屋、小庙、凉棚、路亭、席棚。尺寸和材质城里（buildMinor、buildFields）和房子样板页共用（12-03 用户："这些房子的 design 应该进入 design"）----
/** 木板屋 6 个变体：0–2 瓦顶、3–5 草顶，大小按 v % 3 取 [面宽, 进深, 檐高] */
export const COT_SIZES = [[5, 4, 2.8], [7, 4.5, 3], [9, 5, 3.2]];
/** 凉棚 2 个变体：0 瓦顶、1 草顶 */
export const SHED_SIZES = [[4, 3, 2.6], [6, 3.5, 2.7]];
/** 路亭：方亭，空亭（亭子构件） */
export const TING_PARAMS = { sides: 4, span: 3.2, columnHeight: 2.8, overhang: 1, roofHeight: 1.9, baseHeight: 0.35, content: 'none' } as const;
export type MinorMats = { base: ReturnType<typeof courtyardMaterials>; plank: THREE.MeshStandardMaterial; thatch: THREE.MeshStandardMaterial; ochre: THREE.MeshStandardMaterial; post: THREE.MeshStandardMaterial };
export function minorMaterials(): MinorMats {
  const base = courtyardMaterials(0.3);
  const plank = new THREE.MeshStandardMaterial({ map: plankTexture(), roughness: 0.95, side: THREE.DoubleSide });
  plank.map!.wrapT = THREE.ClampToEdgeWrapping;
  const thatch = new THREE.MeshStandardMaterial({ map: thatchTexture(), roughness: 1, side: THREE.DoubleSide, userData: { envScale: 0.3 } });
  const ochre = courtyardWallTier(1).clone(); ochre.color.set('#d9b06e'); // 小庙：土黄墙
  const post = new THREE.MeshStandardMaterial({ color: '#3d2c1f', roughness: 0.9 });
  return { base, plank, thatch, ochre, post };
}
/** 一种小房子的各块网格（本地坐标同城里的实例矩阵）。cast = 投影（门窗、檐下不投） */
export function minorParts(kind: 'cot' | 'temple' | 'shed', v: number, m: MinorMats): { g: THREE.BufferGeometry; mat: THREE.Material; name: string; cast: boolean }[] {
  if (kind === 'cot') {
    const [w, d, H] = COT_SIZES[v % 3], g = cottageGeometry(w, d, H, 27 + v * 1.5, 1);
    return [{ g: g.wall, mat: m.plank, name: '木板屋墙', cast: true }, { g: g.tile, mat: v >= 3 ? m.thatch : m.base.tile, name: v >= 3 ? '草顶' : '木板屋瓦', cast: true }, { g: g.dark, mat: m.base.dark, name: '木板屋暗面', cast: true }, { g: g.door, mat: m.base.door, name: '木板屋门窗', cast: false }];
  }
  if (kind === 'temple') {
    const g = cottageGeometry(6, 5, 3.4, 30, 1.6);
    return [{ g: g.wall, mat: m.ochre, name: '小庙墙', cast: true }, { g: g.tile, mat: m.base.tile, name: '小庙瓦', cast: true }, { g: g.dark, mat: m.base.dark, name: '小庙暗面', cast: true }, { g: g.door, mat: m.base.door, name: '小庙门', cast: false }];
  }
  const [w, d, H] = SHED_SIZES[v], g = shedGeometry(w, d, H, 26);
  return [{ g: g.posts, mat: m.post, name: '凉棚柱', cast: true }, { g: g.roof, mat: v ? m.thatch : m.base.tile, name: '凉棚顶', cast: true }, { g: g.under, mat: m.base.dark, name: '凉棚檐下', cast: false }];
}
/** 席棚（新市场新路边临时搭的一长排棚屋铺子）：木板墙盒子 + 两坡席子顶，本地坐标（中心在地面，长边沿 x）。h = 墙高 */
export function xipengGeometry(L: number, D: number, h: number): { wall: THREE.BufferGeometry; roof: THREE.BufferGeometry } {
  const wall = new THREE.BoxGeometry(L - 0.4, h + 0.2, D - 0.6).translate(0, -0.2 + (h + 0.2) / 2, 0);
  const hw = L / 2, hd = D / 2 + 0.4, rise = 1.3; // 两坡顶：脊顺长边，出檐 0.4
  const v = [[-hw, h, hd], [hw, h, hd], [hw, h + rise, 0], [-hw, h + rise, 0], [-hw, h, -hd], [hw, h, -hd]];
  const idx = [0, 1, 2, 0, 2, 3, 5, 4, 3, 5, 3, 2];
  const roof = new THREE.BufferGeometry(); roof.setAttribute('position', new THREE.Float32BufferAttribute(idx.flatMap((k) => v[k]), 3)); roof.computeVertexNormals();
  return { wall, roof };
}
export const XIPENG_COLORS = { wall: '#5e5142', roof: '#8a806c' };

export interface HousesInput {
  /** 让一帧（后台补杭州城时传 streamSlice，2026-12-08 Part XI） */
  yieldFn?: () => Promise<void>;
  roads: Road[];
  /** 可建（城里、平地、不在河里、离城墙远）——不管路；路由这里自己的 2 米网格避让 */
  baseAt: (x: number, z: number) => boolean;
  newMarketAt: (x: number, z: number) => boolean;
  Gat: (x: number, z: number) => number;
  canalDist: (x: number, z: number) => number;
  grid: { x0: number; z0: number; W: number; H: number; cell: number };
  gates: { x: number; z: number }[];
  /** 0–1：这里铺多满（1 = 铺满） */
  density: (x: number, z: number) => number;
  /** 城的走向（北偏东，度）：住宅朝南 = 这个方向的反向 */
  axisBearingDeg: number;
  /** 新市场（旗营旧址）范围：营内散落院落群、席棚、菜地、工地 */
  newmarketPoly: [number, number][];
  /** 不能压的墙（旗营营墙）：两边各让 2.5 米 */
  walls: [number, number][][];
  /** 原始地形高（城墙圈外，湖边树带用）、是不是西湖湖面 */
  terrainAt: (x: number, z: number) => number;
  inLake?: (x: number, z: number) => boolean;
  /** 留给景点的地方（框 + 判断）：不放院落、田、树（2026-12-05 湖滨公园和路东店屋） */
  reserve?: { box: [number, number, number, number]; at: (x: number, z: number) => boolean };
  /** 窄弄的材质（和巷子同一种泥路）；不给就用平色块 */
  alleyMaterial?: THREE.Material;
  /** 杭州城布局记录（录或放），见 cityTape.ts */
  tape?: PlanTape;
}

export async function buildHouses(c: HousesInput) {
  const T0 = performance.now();
  const grp = new THREE.Group();
  grp.name = '杭州城院落';
  let sd = 19150404; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);

  const cache = new Map<string, CourtyardGeometry>();
  const geo = (t: CourtyardTemplate, i: number, g: GateSide = 'front') => { const k = `${t}-${i}-${g}`; if (!cache.has(k)) cache.set(k, courtyardVariant(t, i, g)); return cache.get(k)!; };
  const pick = (w: Partial<Record<CourtyardTemplate, number>>): CourtyardTemplate => {
    const ts = Object.keys(w) as CourtyardTemplate[], sum = ts.reduce((s, t) => s + (w[t] ?? 0), 0);
    let q = rnd() * sum; for (const t of ts) { q -= w[t] ?? 0; if (q <= 0) return t; } return ts[ts.length - 1];
  };
  const b = (c.axisBearingDeg * Math.PI) / 180, SX = -Math.sin(b), SZ = Math.cos(b); // 城的南向

  // 占用网格（2 米）：路面先占上（格子中心离中线 < 半宽 + 0.4 米；院落正面离路边 1.2 米，取样点再往里 0.3 米）
  const OC = 2, { x0: gx0, z0: gz0 } = c.grid, OW = Math.ceil((c.grid.W * c.grid.cell) / OC), OH = Math.ceil((c.grid.H * c.grid.cell) / OC);
  const occ = new Uint8Array(OW * OH);
  const oIdx = (x: number, z: number) => { const i = Math.floor((x - gx0) / OC), j = Math.floor((z - gz0) / OC); return i < 0 || j < 0 || i >= OW || j >= OH ? -1 : j * OW + i; };
  for (const r of c.roads) {
    if (r.kind === 'riverhouse') continue;
    for (let s = 1; s < r.pts.length; s++) {
      const [ax, az] = r.pts[s - 1], [bx, bz] = r.pts[s], rr = r.width / 2 + 0.4;
      const i0 = Math.floor((Math.min(ax, bx) - rr - gx0) / OC), i1 = Math.floor((Math.max(ax, bx) + rr - gx0) / OC), j0 = Math.floor((Math.min(az, bz) - rr - gz0) / OC), j1 = Math.floor((Math.max(az, bz) + rr - gz0) / OC);
      const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
      for (let j = Math.max(0, j0); j <= Math.min(OH - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(OW - 1, i1); i++) {
        const x = gx0 + (i + 0.5) * OC, z = gz0 + (j + 0.5) * OC, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
        if (Math.hypot(x - ax - t * dx, z - az - t * dz) < rr) occ[j * OW + i] = 1;
      }
    }
  }

  for (const w of c.walls) for (let k = 1; k < w.length; k++) {
    const [ax, az] = w[k - 1], [bx, bz] = w[k], L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / 1);
    for (let q = 0; q <= n; q++) { const x = ax + ((bx - ax) * q) / n, z = az + ((bz - az) * q) / n; for (let dx = -2.5; dx <= 2.5; dx += 1) for (let dz = -2.5; dz <= 2.5; dz += 1) { const kk = oIdx(x + dx, z + dz); if (kk >= 0) occ[kk] = 1; } }
  }
  if (c.reserve) { const [rx0, rx1, rz0, rz1] = c.reserve.box; for (let z = rz0; z <= rz1; z += OC) for (let x = rx0; x <= rx1; x += OC) { const kk = oIdx(x, z); if (kk >= 0 && c.reserve.at(x, z)) occ[kk] = 1; } }
  /** 地块（中心 C、局部 x 轴 X、正面朝向 Z、宽 W、深 D）：每 2 米取点都可建、没被占、四角高差 < 0.8 米。mark = 占上 */
  const fits = (cx: number, cz: number, Xx: number, Xz: number, Zx: number, Zz: number, W: number, D: number, mark: boolean) => {
    if (mark) { for (let s = -W / 2 + 0.5; s < W / 2; s += 1) for (let t = -D / 2 + 0.5; t < D / 2; t += 1) { const k = oIdx(cx + Xx * s + Zx * t, cz + Xz * s + Zz * t); if (k >= 0) occ[k] = 1; } return true; }
    // 有杭州城布局记录时照记录走（cityTape.ts，2026-12-08）：调用很多（一千多万次），不包函数，直接取
    const t = c.tape; if (!t) return fitsCheck(cx, cz, Xx, Xz, Zx, Zz, W, D);
    const b = t.bit('fits'); if (b < 0) return t.rec('fits', fitsCheck(cx, cz, Xx, Xz, Zx, Zz, W, D));
    if (t.due) t.check('fits', fitsCheck(cx, cz, Xx, Xz, Zx, Zz, W, D), b);
    return b === 1;
  };
  const fitsCheck = (cx: number, cz: number, Xx: number, Xz: number, Zx: number, Zz: number, W: number, D: number) => {
    const nu = Math.max(2, Math.ceil(W / 2)), nd = Math.max(2, Math.ceil(D / 2));
    let gmin = Infinity, gmax = -Infinity;
    // 先只查“格子被占了没”（数组查表，最便宜），任何一点不行就放不下；都没被占再查能不能建、离河多远（2026-12-08 杭州城加速，Part VI）。
    // 任何一点不满足任何一条结果都是 false，先查哪条不影响结果，逐位相同
    for (let a = 0; a <= nu; a++) for (let e = 0; e <= nd; e++) {
      const s = -W / 2 + 0.3 + ((W - 0.6) * a) / nu, t = -D / 2 + 0.3 + ((D - 0.6) * e) / nd;
      const k = oIdx(cx + Xx * s + Zx * t, cz + Xz * s + Zz * t); if (k < 0 || occ[k]) return false;
    }
    for (let a = 0; a <= nu; a++) for (let e = 0; e <= nd; e++) {
      const s = -W / 2 + 0.3 + ((W - 0.6) * a) / nu, t = -D / 2 + 0.3 + ((D - 0.6) * e) / nd;
      const x = cx + Xx * s + Zx * t, z = cz + Xz * s + Zz * t;
      if (!c.baseAt(x, z)) { const cd = c.canalDist(x, z); if (!(cd > 0.5 && cd < 6)) return false; } // 河边：粗网格（5 米）把紧贴水边的格子当成河，按真实离水距离再判一次
      if ((a === 0 || a === nu) && (e === 0 || e === nd)) { const g = c.Gat(x, z); gmin = Math.min(gmin, g); gmax = Math.max(gmax, g); }
    }
    return gmax - gmin < 0.8;
  };
  const nearGate = (x: number, z: number) => c.gates.some((g) => Math.hypot(g.x - x, g.z - z) < 40);

  const inst = new Map<string, THREE.Matrix4[]>();
  const count: Record<string, number> = { T1: 0, T2: 0, T3: 0, T4: 0, T5: 0 };
  const gateCount: Record<GateSide, number> = { front: 0, back: 0, left: 0, right: 0 };
  let inner = 0, river = 0, tried = 0, nmHouses = 0;
  const sheds: { cx: number; cz: number; Xx: number; Xz: number; Zx: number; Zz: number; L: number; D: number }[] = [];
  const fields: { kind: 0 | 1 | 2; cx: number; cz: number; Xx: number; Xz: number; Zx: number; Zz: number; W: number; D: number }[] = []; // 0 菜地 1 荒地 2 工地
  const trees: CityTreeSpot[] = [];
  /** 约四分之一的院子里种一棵树：院子的位置按模板（T1、T2 前半、T3 中间、T4 前院） */
  const yardTree = (t: CourtyardTemplate, cx: number, cz: number, Xx: number, Xz: number, Zx: number, Zz: number, W: number, D: number, y: number) => {
    if (t === 'T5' || rnd() > 0.25) return;
    const f = t === 'T3' ? 0.5 : t === 'T4' ? 0.27 : 0.3, along = D / 2 - D * f, xo = (rnd() - 0.5) * W * 0.3;
    trees.push({ x: cx + Zx * along + Xx * xo, y: y + 0.02, z: cz + Zz * along + Xz * xo, kind: 'yard', scale: 0.75 + rnd() * 0.35 });
  };
  const put = (t: CourtyardTemplate, i: number, gate: GateSide, cx: number, cz: number, Zx: number, Zz: number) => {
    const cg = geo(t, i, gate), D = cg.spec.depth, Xx = Zz, Xz = -Zx;
    fits(cx, cz, Xx, Xz, Zx, Zz, cg.spec.width, D, true);
    const y = c.Gat(cx, cz) + (c.canalDist(cx, cz) < 40 ? 0.62 : 0.18);
    const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(Xx, 0, Xz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(Zx, 0, Zz)).setPosition(cx + Zx * (D / 2), y, cz + Zz * (D / 2));
    const key = `${t}-${i}-${gate}`; if (!inst.has(key)) inst.set(key, []); inst.get(key)!.push(m);
    count[t]++; gateCount[gate]++;
    yardTree(t, cx, cz, Xx, Xz, Zx, Zz, cg.spec.width, D, y);
  };

  // ---- 朝向和院门（12-03 第二版）----
  // 用户："有些临着街道的房子，和街道不平行"：原来住宅一律正南，斜街、弯街边的房子就斜着。
  // 改：房子顺着它临的那条街（正面 = 沿街方向 u、−u、离街 n、朝街 −n 四个里），挑最接近城的南向的那个。巷子是正南北东西的，结果和原来一样。
  const orientZ = (r: Road, t: CourtyardTemplate, ux: number, uz: number, nx: number, nz: number): [number, number] => {
    if (r.kind === 'riverhouse') return [nx, nz]; // 背朝河：正面朝街坊里面
    if (t === 'T5' || r.kind === 'riverside') return [-nx, -nz]; // 店屋朝街；河街边面朝河
    let best: [number, number] = [-nx, -nz], bd = -2;
    for (const z of [[ux, uz], [-ux, -uz], [nx, nz], [-nx, -nz]] as [number, number][]) { const d = z[0] * SX + z[1] * SZ; if (d > bd) { bd = d; best = z; } }
    return best;
  };
  // 用户："有些房屋的院落没有门"：原来门按"朝放它的那条巷子"开，街坊里面补的院落门对着前排的后墙；转角的院落门有时开在不临街那面。
  // 改：放好以后看四面墙外 1.5–3.5 米有没有路（路面网格 roadM），门开在临路的那面：正面 > 东西侧 > 后面。四面都不临路（街坊里面）：
  // 门开在朝原来那条巷子的一面，门前画一条 1.3 米的窄弄（第一排后面那 1.5 米的缝），窄弄也记进路面网格
  const roadM = new Uint8Array(OW * OH);
  for (const r of c.roads) {
    if (r.kind === 'riverhouse') continue;
    for (let k = 1; k < r.pts.length; k++) {
      const [ax, az] = r.pts[k - 1], [bx, bz] = r.pts[k], L = Math.hypot(bx - ax, bz - az), n2 = Math.ceil(L), rr = r.width / 2 + 0.6, code = r.kind === 'lane' ? 1 : 2; // 路面网格：1 巷子、窄弄，2 主街、新市场路、河街
      for (let q = 0; q <= n2; q++) { const x = ax + ((bx - ax) * q) / n2, z = az + ((bz - az) * q) / n2; for (let dx = -rr; dx <= rr; dx += 1) for (let dz = -rr; dz <= rr; dz += 1) if (dx * dx + dz * dz <= rr * rr) { const kk = oIdx(x + dx, z + dz); if (kk >= 0) roadM[kk] = Math.max(roadM[kk], code); } }
    }
  }
  const alleys: { cx: number; cz: number; ax: number; az: number; L: number }[] = []; // 窄弄：中心、沿弄方向、长
  let alleyN = 0;
  /** 一面墙外有没有路：沿墙三点、离墙 1.5 / 2.5 / 3.5 米 */
  /** 一面墙外有没有路：返回 0 没有、1 巷子或窄弄、2 主街或河街（取看到的最大的） */
  const sideOpen = (cx: number, cz: number, dx: number, dz: number, half: number, along: [number, number], ext: number) => {
    let best = 0;
    for (const f of [-0.6, 0, 0.6]) for (const o of [1, 2, 3]) { const k = oIdx(cx + dx * (half + o) + along[0] * ext * f, cz + dz * (half + o) + along[1] * ext * f); if (k >= 0 && roadM[k] > best) best = roadM[k]; }
    return best;
  };
  const chooseGate = (cx: number, cz: number, Xx: number, Xz: number, Zx: number, Zz: number, W: number, D: number, nx: number, nz: number): GateSide => {
    const X: [number, number] = [Xx, Xz], Z: [number, number] = [Zx, Zz];
    if (sideOpen(cx, cz, Zx, Zz, D / 2, X, W / 2)) return 'front';
    const rOpen = sideOpen(cx, cz, Xx, Xz, W / 2, Z, D / 2), lOpen = sideOpen(cx, cz, -Xx, -Xz, W / 2, Z, D / 2);
    if (rOpen || lOpen) return rOpen && lOpen ? (rnd() < 0.5 ? 'right' : 'left') : rOpen ? 'right' : 'left';
    if (sideOpen(cx, cz, -Zx, -Zz, D / 2, X, W / 2)) return 'back';
    // 四面都不临路：门朝原来那条巷子（−n），门前画窄弄
    const ex = -nx, ez = -nz, dF = ex * Zx + ez * Zz, dR = ex * Xx + ez * Xz;
    const side: GateSide = Math.abs(dF) >= Math.abs(dR) ? (dF > 0 ? 'front' : 'back') : dR > 0 ? 'right' : 'left';
    const [ox, oz, half, len, ax, az] = side === 'front' ? [Zx, Zz, D / 2, W, Xx, Xz] : side === 'back' ? [-Zx, -Zz, D / 2, W, Xx, Xz] : side === 'right' ? [Xx, Xz, W / 2, D, Zx, Zz] : [-Xx, -Xz, W / 2, D, Zx, Zz];
    const acx = cx + ox * (half + 0.75), acz = cz + oz * (half + 0.75);
    alleys.push({ cx: acx, cz: acz, ax, az, L: len });
    for (let q = -len / 2; q <= len / 2; q += 1) for (const w of [-0.5, 0, 0.5, 1]) { const k = oIdx(acx + ax * q + ox * w, acz + az * q + oz * w); if (k >= 0) { roadM[k] = Math.max(roadM[k], 1); occ[k] = 1; } }
    alleyN++;
    return side;
  };

  // 次序：河边 → 主街、新市场路 → 巷子（随机次序，免得某一片总是先占）
  const lanes = c.roads.filter((r) => r.kind === 'lane').map((r) => [rnd(), r] as const).sort((a, b2) => a[0] - b2[0]).map((x) => x[1]);
  const order = [...c.roads.filter((r) => r.kind === 'riverside' || r.kind === 'riverhouse'), ...c.roads.filter((r) => r.kind === 'main' || r.kind === 'newmarket'), ...lanes];

  for (const pass of [0, 1, 2]) for (const r of order) {
    if (c.yieldFn) await c.yieldFn(); // 每条路看一眼要不要让一帧（普通电脑模拟上整段院落一口气 2.3 秒，2026-12-08 Part XI）。只改什么时候停，不改算什么
    if (pass > 0 && r.kind !== 'lane') continue;
    const P = r.pts;
    for (const side of r.plotSide ? [r.plotSide] : [1, -1]) {
      let segI = 1, segT = 0;
      const step = (len: number) => {
        let rem = len;
        while (segI < P.length) {
          const [ax, az] = P[segI - 1], [bx, bz] = P[segI], L = Math.hypot(bx - ax, bz - az);
          if (segT + rem <= L) { segT += rem; return true; }
          rem -= L - segT; segI++; segT = 0;
        }
        return false;
      };
      step(1 + rnd() * 4);
      for (let guard = 0; guard < 5000; guard++) {
        if (c.yieldFn && guard % 16 === 15) await c.yieldFn(); // 长路上每放 16 处看一眼要不要让一帧
        if (segI >= P.length) break;
        const [ax, az] = P[segI - 1], [bx, bz] = P[segI], L = Math.hypot(bx - ax, bz - az) || 1;
        const ux = (bx - ax) / L, uz = (bz - az) / L, nx = -uz * side, nz = ux * side;
        const px = ax + ux * segT, pz = az + uz * segT;
        const off = r.kind === 'riverhouse' ? 0.3 : r.width / 2 + 1.2;
        const fx0 = px + nx * off, fz0 = pz + nz * off;
        const nm = c.newMarketAt(fx0, fz0);
        const dens0 = nm ? (r.kind === 'newmarket' ? (r.width >= 10 ? 0.4 : 0.25) : 0) : c.density(fx0, fz0);
        const dens = pass ? (nm ? 0 : dens0 * dens0 * 0.95) : dens0;
        if (nm && pass === 0 && r.kind === 'newmarket' && rnd() < 0.3) { // 席棚：新路边临时搭的一长排棚屋铺子（照片《新市场修路与席棚戏院》）
          const Ls = 14 + rnd() * 26, Ds = 5;
          const cx = fx0 + ux * (Ls / 2) + nx * (Ds / 2), cz = fz0 + uz * (Ls / 2) + nz * (Ds / 2);
          if (fits(cx, cz, ux, uz, -nx, -nz, Ls, Ds, false)) { fits(cx, cz, ux, uz, -nx, -nz, Ls, Ds, true); sheds.push({ cx, cz, Xx: ux, Xz: uz, Zx: -nx, Zz: -nz, L: Ls, D: Ds }); if (!step(Ls + 1 + rnd() * 6)) break; continue; }
        }
        if (dens <= 0 || rnd() > dens) { if (!step(nm ? 30 : 6 + rnd() * 10)) break; continue; } // 留一小块空地（菜地、空院）
        if (nearGate(fx0, fz0)) { if (!step(8)) break; continue; }
        const weights: Partial<Record<CourtyardTemplate, number>> = nm ? { T5: 1 }
          : r.kind === 'main' ? { T5: 0.65, T1: 0.12, T2: 0.1, T3: 0.08, T4: 0.05 }
          : r.kind === 'riverside' ? { T1: 0.4, T2: 0.25, T3: 0.12, T4: 0.05, T5: 0.18 }
          : r.kind === 'riverhouse' ? { T1: 0.55, T2: 0.3, T3: 0.15 }
          : { T1: 0.4, T2: 0.25, T3: 0.15, T4: 0.08, T5: 0.03 };
        let placed = false;
        for (let tr = 0; tr < 4 && !placed; tr++) {
          tried++;
          const t = tr < 3 ? pick(weights) : 'T1';
          const i = Math.floor(rnd() * COURTYARD_VARIANTS[t]);
          const Z0 = orientZ(r, t, ux, uz, nx, nz), Zx = Z0[0], Zz = Z0[1], Xx = Zz, Xz = -Zx;
          const cg0 = geo(t, i), W = cg0.spec.width, D = cg0.spec.depth; // 宽深和院门开在哪无关
          const eu = Math.abs(Xx * ux + Xz * uz) * W + Math.abs(Zx * ux + Zz * uz) * D; // 沿路占多长
          const en = Math.abs(Xx * nx + Xz * nz) * W + Math.abs(Zx * nx + Zz * nz) * D; // 往里占多深
          let cx = fx0 + ux * (eu / 2) + nx * (en / 2), cz = fz0 + uz * (eu / 2) + nz * (en / 2);
          if (pass > 0) { // 往里推：找到第一个放得下的深度，再多退 1.5 米留窄弄
            let q = 8, ok = false;
            for (; q <= 70; q += 2) if (fits(cx + nx * q, cz + nz * q, Xx, Xz, Zx, Zz, W, D, false)) { ok = true; break; }
            if (!ok) continue;
            q += 1.5; cx += nx * q; cz += nz * q;
          }
          if (!fits(cx, cz, Xx, Xz, Zx, Zz, W, D, false)) continue;
          fits(cx, cz, Xx, Xz, Zx, Zz, W, D, true);
          const y = c.Gat(cx, cz) + (c.canalDist(cx, cz) < 40 ? 0.62 : 0.18);
          const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(Xx, 0, Xz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(Zx, 0, Zz)).setPosition(cx + Zx * (D / 2), y, cz + Zz * (D / 2));
          const gate: GateSide = t === 'T5' || r.kind === 'riverside' ? 'front' : r.kind === 'riverhouse' ? chooseGate(cx, cz, Xx, Xz, Zx, Zz, W, D, -nx, -nz) : chooseGate(cx, cz, Xx, Xz, Zx, Zz, W, D, nx, nz); // 河房：都不临路时门朝街坊里面开、画窄弄（12-03 检测：370 个河房门外没路）
          geo(t, i, gate);
          const key = `${t}-${i}-${gate}`; if (!inst.has(key)) inst.set(key, []); inst.get(key)!.push(m);
          yardTree(t, cx, cz, Xx, Xz, Zx, Zz, W, D, y);
          count[t]++; gateCount[gate]++; if (pass > 0) inner++; if (r.kind === 'riverside' || r.kind === 'riverhouse') river++;
          placed = true;
          if (!step(eu + 0.3 + (rnd() < 0.05 ? 2 + rnd() * 4 : 0))) segI = P.length;
        }
        if (!placed && !step(3)) break;
      }
    }
  }

  if (c.yieldFn) await c.yieldFn();
  // ---- 旗营旧址（新市场）营内：三五成群的院落（照片：营墙里菜地中散落的房子），坐北朝南 ----
  const nmP = c.newmarketPoly;
  const inNM = pip(nmP);
  let nx0 = Infinity, nx1 = -Infinity, nz0 = Infinity, nz1 = -Infinity;
  for (const [x, z] of nmP) { nx0 = Math.min(nx0, x); nx1 = Math.max(nx1, x); nz0 = Math.min(nz0, z); nz1 = Math.max(nz1, z); }
  const rndIn = (): [number, number] | null => { for (let k = 0; k < 50; k++) { const x = nx0 + rnd() * (nx1 - nx0), z = nz0 + rnd() * (nz1 - nz0); if (inNM(x, z) && c.baseAt(x, z) && occ[oIdx(x, z)] === 0) return [x, z]; } return null; };
  for (let cl = 0; cl < 32; cl++) {
    const p0 = rndIn(); if (!p0) continue;
    const k = 3 + Math.floor(rnd() * 4);
    for (let j = 0, got = 0; j < k * 4 && got < k; j++) {
      const t = pick({ T1: 0.6, T2: 0.3, T3: 0.1 }), i = Math.floor(rnd() * COURTYARD_VARIANTS[t]), cg = geo(t, i);
      const cx = p0[0] + (rnd() - 0.5) * 70, cz = p0[1] + (rnd() - 0.5) * 70;
      if (!inNM(cx, cz) || !fits(cx, cz, SZ, -SX, SX, SZ, cg.spec.width, cg.spec.depth, false)) continue;
      put(t, i, chooseGate(cx, cz, SZ, -SX, SX, SZ, cg.spec.width, cg.spec.depth, -SX, -SZ), cx, cz, SX, SZ); got++; nmHouses++;
    }
  }
  // ---- 小房子（12-03 用户：空地上搭凉亭、木头房屋）：位置先记下，最后 buildMinor 一起画 ----
  const minor: { kind: 'cot' | 'shed' | 'temple' | 'ting'; v: number; cx: number; cz: number; Zx: number; Zz: number; D: number }[] = [];
  const COT = [[5, 4, 2.8], [7, 4.5, 3], [9, 5, 3.2]] as const; // 木板屋：宽、深、檐高
  const SHED = [[4, 3, 2.6], [6, 3.5, 2.7]] as const; // 凉棚
  const placeMinor = (kind: 'cot' | 'shed' | 'temple' | 'ting', v: number, cx: number, cz: number, Zx: number, Zz: number, W: number, D: number) => {
    const Xx = Zz, Xz = -Zx;
    if (!fits(cx, cz, Xx, Xz, Zx, Zz, W + 1, D + 1, false)) return false;
    fits(cx, cz, Xx, Xz, Zx, Zz, W + 1, D + 1, true);
    minor.push({ kind, v, cx, cz, Zx, Zz, D });
    return true;
  };
  const gW = c.grid.W * c.grid.cell, gH = c.grid.H * c.grid.cell;
  const rndFree = (): [number, number] | null => { for (let k = 0; k < 40; k++) { const x = gx0 + rnd() * gW, z = gz0 + rnd() * gH; if (c.baseAt(x, z) && occ[oIdx(x, z)] === 0) return [x, z]; } return null; };
  // (1) 街坊中间够不着的大空地（用户截图：旗营南墙外一大片灰地）：随机找空处补院落，坐北朝南，门前没路就画窄弄
  // 按 12 米一格把全城扫一遍（随机撒点落到某一片的机会太少，12-03 实测只补上 120 个）
  let fill = 0;
  for (let gz = gz0 + 6; gz < gz0 + gH; gz += 12) for (let gx = gx0 + 6; gx < gx0 + gW; gx += 12) {
    const x = gx + (rnd() - 0.5) * 6, z = gz + (rnd() - 0.5) * 6;
    if (!c.baseAt(x, z) || occ[oIdx(x, z)] || inNM(x, z) || rnd() > c.density(x, z) ** 2) continue;
    for (let tr = 0; tr < 4; tr++) {
      const t = tr < 3 ? pick({ T1: 0.45, T2: 0.3, T3: 0.18, T4: 0.07 }) : 'T1', i = Math.floor(rnd() * COURTYARD_VARIANTS[t]), cg = geo(t, i);
      const cx = x + SX * (cg.spec.depth / 2 - 6), cz = z + SZ * (cg.spec.depth / 2 - 6);
      if (!fits(cx, cz, SZ, -SX, SX, SZ, cg.spec.width, cg.spec.depth, false)) continue;
      put(t, i, chooseGate(cx, cz, SZ, -SX, SX, SZ, cg.spec.width, cg.spec.depth, -SX, -SZ), cx, cz, SX, SZ); fill++;
      break;
    }
  }
  // (2) 木板屋：老城剩下的小空当（城东、河边多一些），草顶 15%
  for (let k = 0; k < 6000; k++) {
    const p0 = rndFree(); if (!p0 || inNM(p0[0], p0[1])) continue;
    const east = p0[0] > 2300 || c.canalDist(p0[0], p0[1]) < 30;
    if (rnd() > (east ? 0.6 : 0.25)) continue;
    const v = Math.floor(rnd() * 3), [w, d] = COT[v], thatch = rnd() < 0.15 ? 3 : 0;
    placeMinor('cot', v + thatch, p0[0], p0[1], SX, SZ, w, d + 0.6);
  }
  // (3) 旗营里安置旗民的板屋、草棚（调研：拆下的料盖 200 间屋安置旗民）：两片，一排排，草顶一半
  for (let cl = 0; cl < 2; cl++) {
    const p0 = rndIn(); if (!p0) continue;
    for (let row = 0; row < 4; row++) for (let col = 0; col < 6; col++) {
      const v = Math.floor(rnd() * 2), [w, d] = COT[v];
      const cx = p0[0] + SZ * (col * (w + 1.5)) + SX * (row * (d + 4)), cz = p0[1] - SX * (col * (w + 1.5)) + SZ * (row * (d + 4));
      if (inNM(cx, cz)) placeMinor('cot', v + (rnd() < 0.5 ? 3 : 0), cx, cz, SX, SZ, w, d + 0.6);
    }
  }
  // (4) 凉棚、茶棚：路边（巷子、主街、河街），棚口朝路；(5) 路亭：主街边；(6) 小庙（土地庙）：巷子边，旁边一棵大树
  const roadSpot = (kinds: Road['kind'][]): { cx: number; cz: number; nx: number; nz: number; w: number } | null => {
    const rs = c.roads.filter((r) => kinds.includes(r.kind)); if (!rs.length) return null;
    const r = rs[Math.floor(rnd() * rs.length)], k = 1 + Math.floor(rnd() * (r.pts.length - 1));
    const [ax, az] = r.pts[k - 1], [bx, bz] = r.pts[k], L = Math.hypot(bx - ax, bz - az) || 1, sg = r.plotSide ?? (rnd() < 0.5 ? 1 : -1), t = rnd();
    return { cx: ax + (bx - ax) * t, cz: az + (bz - az) * t, nx: (-(bz - az) / L) * sg, nz: ((bx - ax) / L) * sg, w: r.width };
  };
  const nearRoad = (kind: 'shed' | 'temple' | 'ting', kinds: Road['kind'][], n: number, W: (v: number) => number, Dp: (v: number) => number, variants: number) => {
    let got = 0;
    for (let k = 0; k < n * 60 && got < n; k++) {
      const sp = roadSpot(kinds); if (!sp) break;
      const v = Math.floor(rnd() * variants), w = W(v), d = Dp(v), off = sp.w / 2 + 1.4 + d / 2;
      const cx = sp.cx + sp.nx * off, cz = sp.cz + sp.nz * off;
      if (placeMinor(kind, v, cx, cz, -sp.nx, -sp.nz, w, d)) {
        got++;
        if (kind === 'temple') trees.push({ x: cx + sp.nz * (w / 2 + 2.5), y: c.Gat(cx, cz) + 0.2, z: cz - sp.nx * (w / 2 + 2.5), kind: 'big', scale: 0.8 + rnd() * 0.3 });
      }
    }
    return got;
  };
  const nShed = nearRoad('shed', ['lane', 'main', 'riverside'], 60, (v) => SHED[v][0], (v) => SHED[v][1], 2);
  const nTing = nearRoad('ting', ['main', 'riverside'], 8, () => 5.6, () => 5.6, 1);
  const nTemple = nearRoad('temple', ['lane'], 12, () => 6, () => 5.2, 1);

  if (c.yieldFn) await c.yieldFn();
  // ---- 菜地、荒地、工地：新市场里大片铺（方向顺新市场的路网）；老城里剩下的空地铺菜地 ----
  const nmRoad = c.roads.filter((r) => r.kind === 'newmarket').map((r) => { const a = r.pts[0], b2 = r.pts[r.pts.length - 1]; return { L: Math.hypot(b2[0] - a[0], b2[1] - a[1]), ux: (b2[0] - a[0]), uz: (b2[1] - a[1]) }; }).sort((a, b2) => b2.L - a.L)[0];
  const AX = nmRoad ? nmRoad.ux / nmRoad.L : 1, AZ = nmRoad ? nmRoad.uz / nmRoad.L : 0;
  for (let k = 0; k < 4000; k++) { // 先大块、后小块，把空地铺到七八成
    const p0 = rndIn(); if (!p0) continue;
    const big = k < 2000, W = big ? 30 + rnd() * 50 : 12 + rnd() * 20, D = big ? 22 + rnd() * 35 : 10 + rnd() * 14;
    if (!fits(p0[0], p0[1], AX, AZ, -AZ, AX, W, D, false)) continue;
    fits(p0[0], p0[1], AX, AZ, -AZ, AX, W, D, true);
    const q = rnd(); fields.push({ kind: q < 0.55 ? 0 : q < 0.82 ? 1 : 2, cx: p0[0], cz: p0[1], Xx: AX, Xz: AZ, Zx: -AZ, Zz: AX, W, D });
  }
  { // 老城空地：在城墙圈的包围盒里随机找，整块空着（16 × 12 米以上）就铺菜地或荒地
    const gW = c.grid.W * c.grid.cell, gH = c.grid.H * c.grid.cell, CX = SZ, CZ = -SX; // 城的东向
    for (let k = 0; k < 6000; k++) {
      const x = gx0 + rnd() * gW, z = gz0 + rnd() * gH;
      if (inNM(x, z) || !c.baseAt(x, z) || occ[oIdx(x, z)]) continue;
      const W = 14 + rnd() * 26, D = 12 + rnd() * 20;
      if (!fits(x, z, CX, CZ, SX, SZ, W, D, false)) continue;
      fits(x, z, CX, CZ, SX, SZ, W, D, true);
      fields.push({ kind: rnd() < 0.7 ? 0 : 1, cx: x, cz: z, Xx: CX, Xz: CZ, Zx: SX, Zz: SZ, W, D });
    }
  }
  buildGrounds(grp, fields, sheds, c, rnd);
  buildMinor(grp, minor, c);
  if (alleys.length) { // 窄弄：和巷子同色、同高（G′+0.20；离河 40 米内 +0.62）
    const pos: number[] = [], col: number[] = [], uv: number[] = [];
    const tinted = !!c.alleyMaterial;
    for (const a of alleys) {
      const px = -a.az, pz = a.ax, h = 0.65, Q = [[-1, -1], [1, -1], [1, 1], [-1, 1]], q = Q.map(([u, w]) => { const x = a.cx + a.ax * u * a.L / 2 + px * w * h, z = a.cz + a.az * u * a.L / 2 + pz * w * h; return [x, c.Gat(x, z) + (c.canalDist(x, z) < 40 ? 0.62 : 0.2), z]; });
      for (const k of [0, 2, 1, 0, 3, 2]) { pos.push(...q[k]); if (tinted) col.push(0.6, 0.58, 0.55); else col.push(0.235, 0.22, 0.195); uv.push(Q[k][1] * h, Q[k][0] * a.L / 2 + a.cx * 0.37 + a.cz * 0.61); } // 贴图：u 横向、v 沿弄（米），各弄错开起点
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const am = new THREE.Mesh(g, c.alleyMaterial ?? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide, userData: { envScale: 0.3 } }));
    am.name = '窄弄'; am.receiveShadow = true; am.userData.noCastShadow = true; grp.add(am);
  }

  if (c.yieldFn) await c.yieldFn();
  // ---- 绿化（12-03）：河边柳、菜地空地边的树丛、新市场路边树苗、旗营临湖树带。院子里的树在放院落时就记下了 ----
  for (const r of c.roads) {
    if (r.kind === 'riverside') for (let k = 1; k < r.pts.length; k++) { // 河街靠水一侧：离水边约 0.5 米
      if (rnd() > 0.45) continue;
      const [ax, az] = r.pts[k - 1], [bx, bz] = r.pts[k], L = Math.hypot(bx - ax, bz - az) || 1, side = r.plotSide ?? 1;
      const nx = (-(bz - az) / L) * side, nz = ((bx - ax) / L) * side, t = rnd(), x = ax + (bx - ax) * t - nx * 1.3, z = az + (bz - az) * t - nz * 1.3;
      trees.push({ x, y: c.Gat(x, z) + 0.6, z, kind: 'willow', scale: 0.65 + rnd() * 0.35 });
    }
    if (r.kind === 'newmarket') for (let k = 1; k < r.pts.length; k++) { // 新路两边的树苗，每 8 米一棵
      const [ax, az] = r.pts[k - 1], [bx, bz] = r.pts[k], L = Math.hypot(bx - ax, bz - az) || 1, ux = (bx - ax) / L, uz = (bz - az) / L;
      for (let d = 4; d < L; d += 8) for (const sg of [1, -1]) {
        const off = r.width / 2 + 0.7, x = ax + ux * d - uz * off * sg, z = az + uz * d + ux * off * sg;
        if (!c.baseAt(x, z) || rnd() < 0.12) continue;
        trees.push({ x, y: c.Gat(x, z) + (c.canalDist(x, z) < 40 ? 0.62 : 0.2), z, kind: 'sapling', scale: 0.8 + rnd() * 0.3 });
      }
    }
  }
  for (const f of fields) { // 菜地、荒地边上一丛树（旗营里多一些）
    if (f.kind === 2 || rnd() > (inNM(f.cx, f.cz) ? 0.5 : 0.3)) continue;
    const edge = Math.floor(rnd() * 4), n = 2 + Math.floor(rnd() * 5);
    for (let k = 0; k < n; k++) {
      const u = (rnd() - 0.5) * 0.9, s0 = edge < 2 ? (edge ? 1 : -1) * (f.W / 2 - 1.5) : u * f.W, t0 = edge < 2 ? u * f.D : (edge === 2 ? 1 : -1) * (f.D / 2 - 1.5);
      const x = f.cx + f.Xx * s0 + f.Zx * t0, z = f.cz + f.Xz * s0 + f.Zz * t0, q = rnd();
      trees.push({ x, y: c.Gat(x, z) + 0.17, z, kind: q < 0.12 ? 'big' : q < 0.6 ? 'mid' : 'broad', scale: 0.7 + rnd() * 0.4 });
    }
  }
  { // 旗营临湖一带（新市场范围西边，湖滨路外侧到湖边）：两三排密树（用户给的老照片：湖边一条很密的树带）
    let ox = 0, oz = 0; for (const [x, z] of nmP) { ox += x; oz += z; } ox /= nmP.length; oz /= nmP.length;
    for (let k = 6; k < nmP.length; k++) {
      const [ax, az] = nmP[k], [bx, bz] = nmP[(k + 1) % nmP.length], L = Math.hypot(bx - ax, bz - az) || 1;
      let nx = -(bz - az) / L, nz = (bx - ax) / L;
      if (Math.hypot((ax + bx) / 2 + nx - ox, (az + bz) / 2 + nz - oz) < Math.hypot((ax + bx) / 2 - ox, (az + bz) / 2 - oz)) { nx = -nx; nz = -nz; } // 朝外（朝湖）
      for (let d = 0; d < L; d += 5) for (const off of [9, 16, 24]) {
        if (rnd() < 0.35) continue;
        const o2 = off + (rnd() - 0.5) * 5, x = ax + ((bx - ax) * d) / L + nx * o2, z = az + ((bz - az) * d) / L + nz * o2;
        if (c.inLake?.(x, z)) continue;
        const kk = oIdx(x, z); if (kk >= 0 && occ[kk]) continue;
        const q = rnd();
        trees.push({ x, y: c.terrainAt(x, z) - 0.2, z, kind: q < 0.25 ? 'big' : q < 0.6 ? 'mid' : q < 0.82 ? 'broad' : 'willow', scale: 0.75 + rnd() * 0.4 });
      }
    }
  }

  if (c.yieldFn) await c.yieldFn();
  // ---- 临路光墙再开小门（12-03 用户："有很多房子的围墙没有门，你能检测到吗？然后开一个门？"，选方案 B）----
  // 检测：每个院落四面墙外 1–3 米有没有路。主门以外临路的墙：临主街、河街的都开，临巷子、窄弄的开 70%（老城临巷常有光墙）。
  // 小门 = 一樘木门（院门贴图），贴墙外 6 厘米，在墙中间 ±（墙长/2 − 2.5 米）里随机，高 min(2.2, 墙高 − 0.4)。T5 后院临路的，每户后墙一扇。
  // 全部合成一批实例画（不加院落变体）
  const extra: THREE.Matrix4[] = [];
  const doorCheck = { total: 0, gateNoRoad: 0, openWalls: 0, extraDoors: 0, blankLeft: 0 };
  for (const [key, ms] of inst) {
    const [t, i, g] = key.split('-');
    const cg = geo(t as CourtyardTemplate, Number(i)), W = cg.spec.width, D = cg.spec.depth, wallH = cg.spec.wallHeight, dh = Math.min(2.2, wallH - 0.4);
    for (const m of ms) {
      const e = m.elements, Xx = e[0], Xz = e[2], Zx = e[8], Zz = e[10], cx = e[12] - Zx * D / 2, cz = e[14] - Zz * D / 2, y = e[13];
      doorCheck.total++;
      const sides: [GateSide, number, number, number, number, number][] = [ // 名、朝外方向、半宽（到墙外皮）、沿墙长
        ['front', Zx, Zz, D / 2 - 0.05, Xx, Xz], ['back', -Zx, -Zz, D / 2 - 0.05, Xx, Xz], ['right', Xx, Xz, W / 2 - 0.05, Zx, Zz], ['left', -Xx, -Xz, W / 2 - 0.05, Zx, Zz]];
      for (const [name, ox, oz, half, ax, az] of sides) {
        const len = name === 'front' || name === 'back' ? W : D;
        const open = sideOpen(cx, cz, ox, oz, half, [ax, az], len / 2);
        if (t === 'T5') { // 店屋：只看后院后墙
          if (name !== 'back' || !open || (open === 1 && rnd() > 0.7)) continue;
          const u = cg.spec.units ?? 4, uw = W / u;
          for (let k = 0; k < u; k++) { const s0 = -W / 2 + uw * (k + 0.5); extra.push(doorMat(cx + ox * (half + 0.06) + ax * s0, y, cz + oz * (half + 0.06) + az * s0, ox, oz, dh)); doorCheck.extraDoors++; }
          continue;
        }
        if (name === g) { if (!open) doorCheck.gateNoRoad++; continue; }
        if (!open) continue;
        doorCheck.openWalls++;
        if (open === 1 && rnd() > 0.7) { doorCheck.blankLeft++; continue; }
        const s0 = (rnd() - 0.5) * Math.max(0, len - 5);
        extra.push(doorMat(cx + ox * (half + 0.06) + ax * s0, y, cz + oz * (half + 0.06) + az * s0, ox, oz, dh));
        doorCheck.extraDoors++;
      }
    }
  }
  if (extra.length) {
    const dg = new THREE.PlaneGeometry(1.1, 1).translate(0, 0.5, 0); // 宽 1.1、高 1（实例里按门高拉），面朝 +z
    const [u0, v0, u1, v1] = ATLAS.gate, uv = dg.getAttribute('uv') as THREE.BufferAttribute;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) ? u1 : u0, uv.getY(k) ? v1 : v0);
    const im = new THREE.InstancedMesh(dg, courtyardMaterials(0.3).door, extra.length);
    extra.forEach((m, k) => im.setMatrixAt(k, m));
    im.computeBoundingSphere(); im.receiveShadow = true; im.userData.noCastShadow = true; im.name = '临路小门';
    grp.add(im);
  }

  if (c.yieldFn) await c.yieldFn();
  // ---- 画：同一变体（模板 + 序号 + 院门位置）一次画；白墙再按做旧三档分开画 ----
  // 做旧（12-03 第二版，用户："你似乎是一个程度？至少要有新、中等新、旧等三个档次"）：每个院落旧的程度 a（0.1–0.8 均匀 + 偏置：
  // 旗营一带 +0.15、城东最多 +0.15、沿街店屋 −0.15），a < 0.28 新、> 0.62 旧、其余中，大约 25 / 50 / 25%。
  // 每档一套墙面贴图（courtyardWallTier）+ 每个院落一点颜色差别：新 0.95 上下、中 0.86 偏暖、旧 0.72 偏黄灰（亮部被色调映射压扁，主要靠贴图和色相，R09）
  let tris = 0, n = 0, calls = 0;
  const tierCount = [0, 0, 0];
  for (const [key, ms] of inst) {
    const [t, i, g] = key.split('-');
    const cg = geo(t as CourtyardTemplate, Number(i), g as GateSide), m = courtyardMaterials(cg.spec.aged);
    const tier = ms.map((mt) => {
      const x = mt.elements[12], z = mt.elements[14];
      const bias = (inNM(x, z) ? 0.15 : 0) + Math.max(0, Math.min(0.15, (x - 2300) / 6000)) - (t === 'T5' ? 0.15 : 0);
      const a = 0.1 + rnd() * 0.7 + bias;
      return a < 0.28 ? 0 : a > 0.62 ? 2 : 1;
    });
    for (const k of ['wall', 'tile', 'dark', 'door', 'yard'] as const) {
      if (!cg[k].getAttribute('position').count) continue;
      const groups: [THREE.MeshStandardMaterial, number[]][] = k === 'wall'
        ? ([0, 1, 2] as const).map((tr) => [courtyardWallTier(tr), ms.map((_, j) => j).filter((j) => tier[j] === tr)] as [THREE.MeshStandardMaterial, number[]]).filter((x) => x[1].length)
        : [[m[k], ms.map((_, j) => j)]];
      for (const [mat, idx] of groups) {
        const im = new THREE.InstancedMesh(cg[k], mat, idx.length);
        idx.forEach((j, q) => {
          im.setMatrixAt(q, ms[j]);
          if (k === 'wall') { const c0 = TIER_COL[tier[j]], f = 1 + (rnd() - 0.5) * 0.06; im.setColorAt(q, new THREE.Color(c0[0] * f, c0[1] * f, c0[2] * f)); }
          if (k === 'tile') { const v = [1, 0.93, 0.85][tier[j]] * (0.97 + rnd() * 0.03); im.setColorAt(q, new THREE.Color(v, v, v)); } // 瓦只在黑里深浅
        });
        im.computeBoundingSphere();
        im.receiveShadow = true;
        if (k === 'door' || k === 'yard') im.userData.noCastShadow = true; // 贴墙、贴地的面不投影
        else im.layers.set(HOUSE_LAYER); // 投影的件放单独图层：只有最近一层级联阴影画它们（main.ts）
        im.name = `院落 ${key} ${k}`;
        grp.add(im);
        calls++;
      }
    }
    tier.forEach((tr) => tierCount[tr]++);
    n += ms.length; tris += cg.triangles * ms.length;
  }
  const stats = { doors: doorCheck, courtyards: n, fill, cottages: minor.filter((m) => m.kind === 'cot').length, sheds2: nShed, tings: nTing, temples: nTemple, alleys: alleyN, tiers: tierCount, inner, river, newMarket: nmHouses, sheds: sheds.length, fields: [0, 1, 2].map((k) => fields.filter((f) => f.kind === k).length), byTemplate: count, gates: gateCount, variants: inst.size, triangles: tris, drawCalls: calls, tried, ms: Math.round(performance.now() - T0) };
  return { group: grp, stats, instances: inst, trees, minor: minor.map((m) => ({ kind: m.kind, x: Math.round(m.cx), z: Math.round(m.cz) })) };
}

// ---- 菜地、荒地、工地的贴图（按米：一张 8 米）和席棚、料堆 ----
let fieldTex: THREE.CanvasTexture[] | null = null;
function fieldTextures() {
  if (fieldTex) return fieldTex;
  const mk = (draw: (g: CanvasRenderingContext2D, S: number, r: () => number) => void) => {
    const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d')!;
    let sd = 7; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    draw(g, S, r);
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  };
  const speck = (g: CanvasRenderingContext2D, S: number, r: () => number, cols: string[], n: number) => { for (let k = 0; k < n; k++) { g.fillStyle = cols[Math.floor(r() * cols.length)]; g.fillRect(r() * S, r() * S, 1 + r() * 3, 1 + r() * 3); } };
  fieldTex = [
    mk((g, S, r) => { // 菜地：一畦一畦（每畦约 1.6 米），菜绿、土褐相间
      g.fillStyle = '#5b4d3a'; g.fillRect(0, 0, S, S);
      for (let y = 0; y < S; y += 51) { g.fillStyle = r() < 0.75 ? `rgb(${70 + r() * 20},${88 + r() * 25},${48 + r() * 12})` : '#6a5a43'; g.fillRect(0, y + 6, S, 38); }
      speck(g, S, r, ['#3f5230', '#7d8f55', '#4a3f30'], 1500);
    }),
    mk((g, S, r) => { g.fillStyle = '#6f6f4c'; g.fillRect(0, 0, S, S); speck(g, S, r, ['#5f6a3e', '#857c58', '#78805a', '#5a5540'], 3000); }), // 荒地：杂草
    mk((g, S, r) => { g.fillStyle = '#8a7a5c'; g.fillRect(0, 0, S, S); speck(g, S, r, ['#9a8a68', '#6f624a', '#a39a88', '#7a6b52'], 3000); }), // 工地：翻开的黄土、碎石
  ];
  return fieldTex;
}

function buildGrounds(grp: THREE.Group, fields: { kind: 0 | 1 | 2; cx: number; cz: number; Xx: number; Xz: number; Zx: number; Zz: number; W: number; D: number }[],
  sheds: { cx: number; cz: number; Xx: number; Xz: number; Zx: number; Zz: number; L: number; D: number }[], c: HousesInput, rnd: () => number) {
  const tex = fieldTextures();
  // 地块高度：城内地面 G′+0.12 以上 5 厘米；河边（岸带 ≤ +0.54）抬到 +0.6
  const yAt = (x: number, z: number) => c.Gat(x, z) + (c.canalDist(x, z) < 40 ? 0.6 : 0.17);
  for (const kind of [0, 1, 2] as const) {
    const pos: number[] = [], uv: number[] = [];
    for (const f of fields) {
      if (f.kind !== kind) continue;
      const n = Math.max(1, Math.ceil(Math.max(f.W, f.D) / 12)); // 每 12 米一格，顺地面起伏
      for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
        const q = [[a, b], [a + 1, b], [a + 1, b + 1], [a, b + 1]].map(([i, j]) => { const s = -f.W / 2 + (f.W * i) / n, t = -f.D / 2 + (f.D * j) / n, x = f.cx + f.Xx * s + f.Zx * t, z = f.cz + f.Xz * s + f.Zz * t; return [x, yAt(x, z), z, s / 8, t / 8]; });
        for (const k of [0, 2, 1, 0, 3, 2]) { pos.push(q[k][0], q[k][1], q[k][2]); uv.push(q[k][3], q[k][4]); }
      }
    }
    if (!pos.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex[kind], color: '#bdb6a8', roughness: 1, side: THREE.DoubleSide, userData: { envScale: 0.3 } }));
    m.name = ['菜地', '荒地', '工地'][kind]; m.receiveShadow = true; m.userData.noCastShadow = true;
    grp.add(m);
  }
  // 料堆（工地上 2–4 堆：碎石、砖）、席棚（木板墙 + 两坡席子顶）
  const box = (out: THREE.BufferGeometry[], x: number, z: number, y: number, w: number, h: number, d: number, ang: number) => { out.push(new THREE.BoxGeometry(w, h, d).rotateY(ang).translate(x, y + h / 2, z)); };
  const piles: THREE.BufferGeometry[] = [];
  for (const f of fields) if (f.kind === 2) for (let k = 0, n = 2 + Math.floor(rnd() * 3); k < n; k++) {
    const s = (rnd() - 0.5) * f.W * 0.7, t = (rnd() - 0.5) * f.D * 0.7, x = f.cx + f.Xx * s + f.Zx * t, z = f.cz + f.Xz * s + f.Zz * t;
    box(piles, x, z, yAt(x, z) - 0.1, 2 + rnd() * 3, 0.6 + rnd() * 0.8, 1.5 + rnd() * 2.5, rnd() * Math.PI);
  }
  const shedWall: THREE.BufferGeometry[] = [], shedRoof: THREE.BufferGeometry[] = [];
  for (const sh of sheds) {
    const ang = Math.atan2(sh.Zx, sh.Zz), y = c.Gat(sh.cx, sh.cz) + (c.canalDist(sh.cx, sh.cz) < 40 ? 0.62 : 0.18);
    const h = 2.5 + rnd() * 0.5;
    const xp = xipengGeometry(sh.L, sh.D, h);
    shedWall.push(xp.wall.rotateY(ang).translate(sh.cx, y, sh.cz));
    shedRoof.push(xp.roof.rotateY(ang).translate(sh.cx, y, sh.cz));
  }
  const add = (gs: THREE.BufferGeometry[], col: string, name: string) => {
    if (!gs.length) return;
    const merged = gs.map((g) => g.index ? g.toNonIndexed() : g); merged.forEach((g) => { g.deleteAttribute('uv'); });
    const pos: number[] = []; const nor: number[] = [];
    for (const g of merged) { pos.push(...(g.getAttribute('position').array as Float32Array)); nor.push(...(g.getAttribute('normal').array as Float32Array)); }
    const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    const m = new THREE.Mesh(out, new THREE.MeshStandardMaterial({ color: col, roughness: 1, side: THREE.DoubleSide, userData: { envScale: 0.3 } }));
    m.name = name; m.castShadow = true; m.receiveShadow = true; m.layers.set(HOUSE_LAYER);
    grp.add(m);
  };
  add(piles, '#7d756a', '工地料堆');
  add(shedWall, XIPENG_COLORS.wall, '席棚板墙');
  add(shedRoof, XIPENG_COLORS.roof, '席棚顶');
}

// ---- 木板屋、凉棚、小庙、路亭（12-03）：同一种同一变体一次画；路亭用亭子构件，一座一组 ----
function buildMinor(grp: THREE.Group, minor: { kind: 'cot' | 'shed' | 'temple' | 'ting'; v: number; cx: number; cz: number; Zx: number; Zz: number; D: number }[], c: HousesInput) {
  const mm = minorMaterials();
  const mat4 = (m: { cx: number; cz: number; Zx: number; Zz: number; D: number }) => {
    const y = c.Gat(m.cx, m.cz) + (c.canalDist(m.cx, m.cz) < 40 ? 0.62 : 0.18);
    return new THREE.Matrix4().makeBasis(new THREE.Vector3(m.Zz, 0, -m.Zx), new THREE.Vector3(0, 1, 0), new THREE.Vector3(m.Zx, 0, m.Zz)).setPosition(m.cx + m.Zx * (m.D / 2), y, m.cz + m.Zz * (m.D / 2));
  };
  const inst = (g: THREE.BufferGeometry, mat: THREE.Material, ms: THREE.Matrix4[], name: string, cast: boolean) => {
    if (!ms.length || !g.getAttribute('position').count) return;
    const im = new THREE.InstancedMesh(g, mat, ms.length);
    ms.forEach((m, i) => im.setMatrixAt(i, m));
    im.computeBoundingSphere(); im.receiveShadow = true; im.name = name;
    if (cast) im.layers.set(HOUSE_LAYER); else im.userData.noCastShadow = true;
    grp.add(im);
  };
  for (let v = 0; v < 6; v++) { // 木板屋：0–2 瓦顶，3–5 草顶
    const ms = minor.filter((m) => m.kind === 'cot' && m.v === v).map(mat4); if (!ms.length) continue;
    for (const p of minorParts('cot', v, mm)) inst(p.g, p.mat, ms, p.name, p.cast);
  }
  { const ms = minor.filter((m) => m.kind === 'temple').map(mat4);
    for (const p of minorParts('temple', 0, mm)) inst(p.g, p.mat, ms, p.name, p.cast); }
  for (let v = 0; v < 2; v++) { // 凉棚：0 瓦顶、1 草顶
    const ms = minor.filter((m) => m.kind === 'shed' && m.v === v).map(mat4); if (!ms.length) continue;
    for (const p of minorParts('shed', v, mm)) inst(p.g, p.mat, ms, p.name, p.cast);
  }
  for (const m of minor.filter((x) => x.kind === 'ting')) { // 路亭：方亭，空亭
    const t = createStelePavilion({ ...TING_PARAMS }, -0.3, 0);
    t.position.set(m.cx, c.Gat(m.cx, m.cz) + (c.canalDist(m.cx, m.cz) < 40 ? 0.62 : 0.18), m.cz);
    t.rotation.y = Math.atan2(m.Zx, m.Zz);
    t.name = '路亭';
    grp.add(t);
  }
}

/** 一樘小门的实例矩阵：门底中点 (x, y, z)，朝外 (ox, oz)，门高 h（几何高 1，竖向拉伸） */
function doorMat(x: number, y: number, z: number, ox: number, oz: number, h: number): THREE.Matrix4 {
  return new THREE.Matrix4().makeBasis(new THREE.Vector3(oz, 0, -ox), new THREE.Vector3(0, h, 0), new THREE.Vector3(ox, 0, oz)).setPosition(x, y + 0.05, z);
}
