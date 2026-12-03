/**
 * 杭州城第 4 步：往街坊里铺院落（2026-12-02）。
 * 沿每条街巷两侧走，一块挨一块放院落，正面朝街巷、往街坊里面伸；放得下才放（整块地都在同一类可建格子里、不和已放的重叠）。
 * - 先铺主街（临街多是 T5 沿街店屋排），再铺巷子（T1–T4 按类型卡占比）；新市场只在路边放 T5，约 25%，其余空地。
 * - 密度：湖滨、城西沿湖、吴山脚下铺满；往东逐渐稀（偶尔留空地、菜园）。
 * - 同一变体的所有院落一次画（InstancedMesh），全城 18 个变体 × 5 种材质。
 * 地块：院落局部原点在正面中点、+z 朝街巷，占 x ∈ [−W/2, W/2]、z ∈ [−D, 0]。
 * 高度：院地在原点上 0.02；城内地面 G′+0.12、巷子 G′+0.20、河岸带 ≤ G′+0.54 → 原点放 G′+0.18，离河 40 米内 G′+0.62（院地都比下面的面高 ≥ 5 厘米，Z01）。
 */
import * as THREE from 'three';
import { COURTYARD_VARIANTS, courtyardMaterials, courtyardVariant, type CourtyardGeometry, type CourtyardTemplate } from '../generators/courtyard';
import type { Road } from './cityStreets';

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
}

export function buildHouses(c: HousesInput) {
  const T0 = performance.now();
  const grp = new THREE.Group();
  grp.name = '杭州城院落';
  let sd = 19150404; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);

  const cache = new Map<string, CourtyardGeometry>();
  const geo = (t: CourtyardTemplate, i: number) => { const k = `${t}-${i}`; if (!cache.has(k)) cache.set(k, courtyardVariant(t, i)); return cache.get(k)!; };
  const W8: Record<CourtyardTemplate, number> = { T1: 0.4, T2: 0.25, T3: 0.15, T4: 0.08, T5: 0.12 };
  const pick = (w: Partial<Record<CourtyardTemplate, number>>): CourtyardTemplate => {
    const ts = Object.keys(w) as CourtyardTemplate[], sum = ts.reduce((s, t) => s + (w[t] ?? 0), 0);
    let q = rnd() * sum; for (const t of ts) { q -= w[t] ?? 0; if (q <= 0) return t; } return ts[ts.length - 1];
  };

  // 占用网格（2 米）：已放的院落
  const OC = 2, { x0: gx0, z0: gz0 } = c.grid, OW = Math.ceil((c.grid.W * c.grid.cell) / OC), OH = Math.ceil((c.grid.H * c.grid.cell) / OC);
  const occ = new Uint8Array(OW * OH);
  const oIdx = (x: number, z: number) => { const i = Math.floor((x - gx0) / OC), j = Math.floor((z - gz0) / OC); return i < 0 || j < 0 || i >= OW || j >= OH ? -1 : j * OW + i; };
  // 路面先占上：格子中心离中线 < 半宽 + 0.4 米（院落正面离路边 1.2 米，取样点再往里 0.3 米，不会碰到）
  for (const r of c.roads) for (let s = 1; s < r.pts.length; s++) {
    const [ax, az] = r.pts[s - 1], [bx, bz] = r.pts[s], rr = r.width / 2 + 0.4;
    const i0 = Math.floor((Math.min(ax, bx) - rr - gx0) / OC), i1 = Math.floor((Math.max(ax, bx) + rr - gx0) / OC), j0 = Math.floor((Math.min(az, bz) - rr - gz0) / OC), j1 = Math.floor((Math.max(az, bz) + rr - gz0) / OC);
    const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
    for (let j = Math.max(0, j0); j <= Math.min(OH - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(OW - 1, i1); i++) {
      const x = gx0 + (i + 0.5) * OC, z = gz0 + (j + 0.5) * OC, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
      if (Math.hypot(x - ax - t * dx, z - az - t * dz) < rr) occ[j * OW + i] = 1;
    }
  }

  /** 地块四周和里面每 2 米取点：都在可建街坊里、没被占、坡度小 → 可放 */
  const fits = (fx: number, fz: number, ux: number, uz: number, nx: number, nz: number, w: number, d: number, mark: boolean) => {
    // (fx, fz) 正面中点；u 沿街方向；n 从街指向地块里面
    const nu = Math.max(2, Math.ceil(w / 2)), nd = Math.max(2, Math.ceil(d / 2));
    let gmin = Infinity, gmax = -Infinity;
    for (let a = 0; a <= nu; a++) for (let b = 0; b <= nd; b++) {
      const s = -w / 2 + 0.3 + ((w - 0.6) * a) / nu, t = 0.3 + ((d - 0.6) * b) / nd;
      const x = fx + ux * s + nx * t, z = fz + uz * s + nz * t;
      if (!mark) {
        if (!c.baseAt(x, z)) return false;
        const k = oIdx(x, z); if (k < 0 || occ[k]) return false;
        if ((a === 0 || a === nu) && (b === 0 || b === nd)) { const g = c.Gat(x, z); gmin = Math.min(gmin, g); gmax = Math.max(gmax, g); }
      } else { const k = oIdx(x, z); if (k >= 0) occ[k] = 1; }
    }
    if (mark) { // 再按 1 米补一遍，边上不留缝让别的院落挤进来
      for (let s = -w / 2 + 0.5; s < w / 2; s += 1) for (let t = 0.5; t < d; t += 1) { const k = oIdx(fx + ux * s + nx * t, fz + uz * s + nz * t); if (k >= 0) occ[k] = 1; }
      return true;
    }
    return gmax - gmin < 0.8;
  };
  const nearGate = (x: number, z: number) => c.gates.some((g) => Math.hypot(g.x - x, g.z - z) < 40);

  const inst = new Map<string, THREE.Matrix4[]>();
  const count: Record<string, number> = { T1: 0, T2: 0, T3: 0, T4: 0, T5: 0 };
  const place = (t: CourtyardTemplate, i: number, fx: number, fz: number, ux: number, uz: number, nx: number, nz: number) => {
    const cg = geo(t, i);
    const cx = fx + nx * (cg.spec.depth / 2), cz = fz + nz * (cg.spec.depth / 2);
    const y = c.Gat(cx, cz) + (c.canalDist(cx, cz) < 40 ? 0.62 : 0.18);
    // 局部 +z 朝街（= −n），局部 +x = u 或 −u：取右手系
    const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(-nz, 0, nx).multiplyScalar(1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-nx, 0, -nz)).setPosition(fx, y, fz);
    void ux; void uz;
    const k = `${t}-${i}`; if (!inst.has(k)) inst.set(k, []); inst.get(k)!.push(m);
    count[t]++;
  };

  // 主街、新市场路先铺，巷子后铺（随机次序，免得某一片总是先占）
  const order = c.roads.filter((r) => r.kind !== 'lane').concat(c.roads.filter((r) => r.kind === 'lane').map((r) => [rnd(), r] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]));
  let tried = 0, inner = 0;
  // 第 0 遍：沿街第一排。第 1、2 遍：街坊里面（第一排后面隔 1.5 米窄弄往里找空地，仍朝这条街巷；只在主街以外、密度按平方，城东少补）
  for (const pass of [0, 1, 2]) for (const r of order) {
    if (pass > 0 && r.kind !== 'lane') continue;
    const P = r.pts;
    for (const side of [1, -1]) {
      // 沿中线按弧长走
      let segI = 1, segT = 0, gapLeft = 0;
      const step = (len: number) => { // 前进 len 米，返回新位置和方向；走到头返回 null
        let rem = len;
        while (segI < P.length) {
          const [ax, az] = P[segI - 1], [bx, bz] = P[segI], L = Math.hypot(bx - ax, bz - az);
          if (segT + rem <= L) { segT += rem; return true; }
          rem -= L - segT; segI++; segT = 0;
        }
        return false;
      };
      step(2 + rnd() * 6);
      for (let guard = 0; guard < 4000; guard++) {
        if (segI >= P.length) break;
        const [ax, az] = P[segI - 1], [bx, bz] = P[segI], L = Math.hypot(bx - ax, bz - az) || 1;
        const ux = (bx - ax) / L, uz = (bz - az) / L, nx = -uz * side, nz = ux * side;
        const px = ax + ux * segT, pz = az + uz * segT;
        const off = r.width / 2 + 1.2;
        const fx0 = px + nx * off, fz0 = pz + nz * off;
        if (gapLeft > 0) { const g = gapLeft; gapLeft = 0; if (!step(g)) break; continue; }
        const nm = c.newMarketAt(fx0, fz0);
        const dens0 = nm ? (r.kind === 'lane' ? 0 : 0.25) : c.density(fx0, fz0), dens = pass ? (nm ? 0 : dens0 * dens0 * 0.9) : dens0;
        // 不铺：按密度留空地（一段 10–40 米）
        if (dens <= 0 || rnd() > dens) { if (!step(nm ? 30 : 10 + rnd() * 30)) break; continue; }
        if (nearGate(fx0, fz0)) { if (!step(8)) break; continue; }
        const weights: Partial<Record<CourtyardTemplate, number>> = nm ? { T5: 1 } : r.kind === 'main' ? { T5: 0.65, T1: 0.12, T2: 0.1, T3: 0.08, T4: 0.05 } : { T1: W8.T1, T2: W8.T2, T3: W8.T3, T4: W8.T4, T5: 0.03 };
        let placed = false;
        for (let tr = 0; tr < 4 && !placed; tr++) {
          tried++;
          const t = tr < 3 ? pick(weights) : 'T1';
          const i = Math.floor(rnd() * COURTYARD_VARIANTS[t]), cg = geo(t, i), w = cg.spec.width, d = cg.spec.depth;
          // 地块正面中点：当前点往前半个面宽（同一段直线上近似）
          let fx = fx0 + ux * (w / 2), fz = fz0 + uz * (w / 2);
          if (pass > 0) { // 往里推：先找到第一个放得下的深度，再多退 1.5 米留弄堂
            let o = 8, ok = false;
            for (; o <= 70; o += 2) if (fits(fx + nx * o, fz + nz * o, ux, uz, nx, nz, w, d, false)) { ok = true; break; }
            if (!ok) continue;
            o += 1.5; fx += nx * o; fz += nz * o;
          }
          if (!fits(fx, fz, ux, uz, nx, nz, w, d, false)) continue;
          if (pass > 0) inner++;
          fits(fx, fz, ux, uz, nx, nz, w, d, true);
          place(t, i, fx, fz, ux, uz, nx, nz);
          placed = true;
          if (!step(w + 0.3 + (rnd() < 0.1 ? 2 + rnd() * 6 : 0))) segI = P.length;
        }
        if (!placed && !step(3)) break;
      }
    }
  }

  // ---- 画：同一变体一次画 ----
  let tris = 0, n = 0, calls = 0;
  for (const [key, ms] of inst) {
    const [t, i] = key.split('-');
    const cg = geo(t as CourtyardTemplate, Number(i)), m = courtyardMaterials(cg.spec.aged);
    for (const k of ['wall', 'tile', 'dark', 'door', 'yard'] as const) {
      const im = new THREE.InstancedMesh(cg[k], m[k], ms.length);
      ms.forEach((mt, j) => im.setMatrixAt(j, mt));
      im.computeBoundingSphere();
      im.receiveShadow = true;
      if (k === 'door' || k === 'yard') im.userData.noCastShadow = true; // 贴墙、贴地的面不投影
      im.name = `院落 ${key} ${k}`;
      grp.add(im);
      calls++;
    }
    n += ms.length; tris += cg.triangles * ms.length;
  }
  const stats = { courtyards: n, inner, byTemplate: count, triangles: tris, drawCalls: calls, tried, ms: Math.round(performance.now() - T0) };
  return { group: grp, stats, instances: inst };
}
