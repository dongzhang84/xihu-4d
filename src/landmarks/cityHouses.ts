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
import * as THREE from 'three';
import { COURTYARD_VARIANTS, courtyardMaterials, courtyardVariant, type CourtyardGeometry, type CourtyardParams, type CourtyardTemplate } from '../generators/courtyard';
import type { Road } from './cityStreets';

type GateSide = NonNullable<CourtyardParams['gateSide']>;
/** 院落投影件的图层（主相机、近处两层级联阴影的相机打开它） */
export const HOUSE_LAYER = 3;

export interface HousesInput {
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
}

export function buildHouses(c: HousesInput) {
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

  /** 地块（中心 C、局部 x 轴 X、正面朝向 Z、宽 W、深 D）：每 2 米取点都可建、没被占、四角高差 < 0.8 米。mark = 占上 */
  const fits = (cx: number, cz: number, Xx: number, Xz: number, Zx: number, Zz: number, W: number, D: number, mark: boolean) => {
    if (mark) { for (let s = -W / 2 + 0.5; s < W / 2; s += 1) for (let t = -D / 2 + 0.5; t < D / 2; t += 1) { const k = oIdx(cx + Xx * s + Zx * t, cz + Xz * s + Zz * t); if (k >= 0) occ[k] = 1; } return true; }
    const nu = Math.max(2, Math.ceil(W / 2)), nd = Math.max(2, Math.ceil(D / 2));
    let gmin = Infinity, gmax = -Infinity;
    for (let a = 0; a <= nu; a++) for (let e = 0; e <= nd; e++) {
      const s = -W / 2 + 0.3 + ((W - 0.6) * a) / nu, t = -D / 2 + 0.3 + ((D - 0.6) * e) / nd;
      const x = cx + Xx * s + Zx * t, z = cz + Xz * s + Zz * t;
      if (!c.baseAt(x, z)) { const cd = c.canalDist(x, z); if (!(cd > 0.5 && cd < 6)) return false; } // 河边：粗网格（5 米）把紧贴水边的格子当成河，按真实离水距离再判一次
      const k = oIdx(x, z); if (k < 0 || occ[k]) return false;
      if ((a === 0 || a === nu) && (e === 0 || e === nd)) { const g = c.Gat(x, z); gmin = Math.min(gmin, g); gmax = Math.max(gmax, g); }
    }
    return gmax - gmin < 0.8;
  };
  const nearGate = (x: number, z: number) => c.gates.some((g) => Math.hypot(g.x - x, g.z - z) < 40);

  const inst = new Map<string, THREE.Matrix4[]>();
  const count: Record<string, number> = { T1: 0, T2: 0, T3: 0, T4: 0, T5: 0 };
  const gateCount: Record<GateSide, number> = { front: 0, back: 0, left: 0, right: 0 };
  let inner = 0, river = 0, tried = 0;

  /** 这块地按什么朝向放：返回正面朝向 Z 和院门开在哪面墙。n = 从路指向地块里面 */
  const orient = (r: Road, t: CourtyardTemplate, nx: number, nz: number): { Zx: number; Zz: number; gate: GateSide } => {
    if (r.kind === 'riverhouse') return { Zx: nx, Zz: nz, gate: 'front' }; // 背朝河：正面朝街坊里面
    if (t === 'T5' || r.kind === 'riverside') return { Zx: -nx, Zz: -nz, gate: 'front' }; // 店屋朝街；河街边面朝河
    const d = nx * SX + nz * SZ; // 地块在路的南边 → d > 0
    if (d < -0.7) return { Zx: SX, Zz: SZ, gate: 'front' }; // 路在南边：正门朝路
    if (d > 0.7) return { Zx: SX, Zz: SZ, gate: 'back' }; // 路在北边：后门
    const Xx = SZ, Xz = -SX; // 局部 +x（东）
    return { Zx: SX, Zz: SZ, gate: Xx * -nx + Xz * -nz > 0 ? 'right' : 'left' };
  };

  // 次序：河边 → 主街、新市场路 → 巷子（随机次序，免得某一片总是先占）
  const lanes = c.roads.filter((r) => r.kind === 'lane').map((r) => [rnd(), r] as const).sort((a, b2) => a[0] - b2[0]).map((x) => x[1]);
  const order = [...c.roads.filter((r) => r.kind === 'riverside' || r.kind === 'riverhouse'), ...c.roads.filter((r) => r.kind === 'main' || r.kind === 'newmarket'), ...lanes];

  for (const pass of [0, 1, 2]) for (const r of order) {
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
        if (segI >= P.length) break;
        const [ax, az] = P[segI - 1], [bx, bz] = P[segI], L = Math.hypot(bx - ax, bz - az) || 1;
        const ux = (bx - ax) / L, uz = (bz - az) / L, nx = -uz * side, nz = ux * side;
        const px = ax + ux * segT, pz = az + uz * segT;
        const off = r.kind === 'riverhouse' ? 0.3 : r.width / 2 + 1.2;
        const fx0 = px + nx * off, fz0 = pz + nz * off;
        const nm = c.newMarketAt(fx0, fz0);
        const dens0 = nm ? (r.kind === 'newmarket' ? (r.width >= 10 ? 0.4 : 0.25) : 0) : c.density(fx0, fz0);
        const dens = pass ? (nm ? 0 : dens0 * dens0 * 0.95) : dens0;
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
          const o = orient(r, t, nx, nz), Zx = o.Zx, Zz = o.Zz, Xx = Zz, Xz = -Zx;
          const cg = geo(t, i, o.gate), W = cg.spec.width, D = cg.spec.depth;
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
          const key = `${t}-${i}-${o.gate}`; if (!inst.has(key)) inst.set(key, []); inst.get(key)!.push(m);
          count[t]++; gateCount[o.gate]++; if (pass > 0) inner++; if (r.kind === 'riverside' || r.kind === 'riverhouse') river++;
          placed = true;
          if (!step(eu + 0.3 + (rnd() < 0.05 ? 2 + rnd() * 4 : 0))) segI = P.length;
        }
        if (!placed && !step(3)) break;
      }
    }
  }

  // ---- 画：同一变体（模板 + 序号 + 院门位置）一次画 ----
  let tris = 0, n = 0, calls = 0;
  for (const [key, ms] of inst) {
    const [t, i, g] = key.split('-');
    const cg = geo(t as CourtyardTemplate, Number(i), g as GateSide), m = courtyardMaterials(cg.spec.aged);
    for (const k of ['wall', 'tile', 'dark', 'door', 'yard'] as const) {
      if (!cg[k].getAttribute('position').count) continue;
      const im = new THREE.InstancedMesh(cg[k], m[k], ms.length);
      ms.forEach((mt, j) => im.setMatrixAt(j, mt));
      im.computeBoundingSphere();
      im.receiveShadow = true;
      if (k === 'door' || k === 'yard') im.userData.noCastShadow = true; // 贴墙、贴地的面不投影
      else im.layers.set(HOUSE_LAYER); // 投影的件放单独图层：只有最近一层级联阴影画它们（main.ts），远处几层不画——两万个院落全画影子，帧率从 59 掉到 35（12-03 实测）
      im.name = `院落 ${key} ${k}`;
      grp.add(im);
      calls++;
    }
    n += ms.length; tris += cg.triangles * ms.length;
  }
  const stats = { courtyards: n, inner, river, byTemplate: count, gates: gateCount, variants: inst.size, triangles: tris, drawCalls: calls, tried, ms: Math.round(performance.now() - T0) };
  return { group: grp, stats, instances: inst };
}
