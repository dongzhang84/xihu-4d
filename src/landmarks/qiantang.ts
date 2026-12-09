/**
 * 钱塘江（杭州段，约 1915 年）——只画江本身（2026-12-03 用户："北岸的东西暂时不做，只画钱塘江。按规矩用和西湖同一套反光倒影的水，
 * 但是水的波涛要比西湖猛很多"）。景点卡 docs/research/钱塘江.md，数据 data/features/qiantang.json（tools/qiantang_1937.py 从 1937 图描的江面）。
 *
 * - 江面多边形：北岸、东边地形边界（x 3990）、南岸、南边地形边界（z 7990）围成。岸线 Chaikin 两遍顺一下，贴地形边界的点钉回边界。
 * - 水面（main.ts 用 createCanalWater 的浪大版本）：比西湖低 3 米。
 * - 江里和岸线外 14 米内的地形格点压到水下 2 米；岸线外铺 30 米岸带（土坡入水，水边一圈泥滩，同"锯齿水边改光滑驳岸"的土岸）盖住格子。
 *   贴地形边界的那几段不铺岸带（那里是模型边上，江一直流出去）。
 * - 江里、岸边 6 米内的随机植被缩成 0（T03：不删）。
 */
import * as THREE from 'three';
import { recomputeTerrainNormals } from '../scene/terrainNormals';

type P2 = [number, number];
export interface QiantangData { rings: P2[][]; level?: number }
export interface QiantangCtx {
  heightAt: (x: number, z: number) => number;
  terrainMesh: THREE.Mesh; meta: { x0: number; z0: number; cell: number; nx: number };
  vegGroup?: THREE.Object3D;
  /** 模型地形的东边、南边界（江面裁到这里） */
  bounds: { x1: number; z1: number };
}

export function createQiantang(d: QiantangData, c: QiantangCtx): { group: THREE.Group; waterPos: number[]; level: number; bbox: THREE.Box3 } {
  const grp = new THREE.Group(); grp.name = '钱塘江';
  const LV = d.level ?? -3;
  const { x1: BX, z1: BZ } = c.bounds;
  const onBound = (p: P2) => p[0] >= BX - 0.5 || p[1] >= BZ - 0.5;
  // ---- 岸线顺一下（闭合 Chaikin 两遍），边界上的点钉回边界 ----
  let ring = d.rings[0].map((p) => [p[0], p[1]] as P2);
  for (let k = 0; k < 2; k++) {
    const o: P2[] = [];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      if (onBound(a) && onBound(b)) { o.push(a); continue; } // 地形边界上的直边不动
      o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    ring = o.map(([x, z]) => [x > BX - 3 ? BX : x, z > BZ - 3 ? BZ : z] as P2);
  }
  const n = ring.length;
  const area = ring.reduce((s, p, i) => { const q = ring[(i + 1) % n]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
  // 判断点在不在江面里，原来每次把岸线 n 条边全试一遍（普通电脑模拟上这一处一口气 1.3 秒，2026-12-08 Part XI）。
  // 改成按 z 分条：每条只存 z 范围跨过这一条的边。跨不过的边原来那个判断本来就是假，结果逐位不变
  // 分条要等第一次判断时才建：下面岸带会把 ring 上的点往外推（和水面同一组点），推完才开始判断
  const BAND = 20; let bz0 = 0, bands: number[][] | null = null;
  const buildBands = () => {
    bz0 = Math.min(...ring.map((p) => p[1])); bands = [];
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const lo = Math.floor((Math.min(ring[i][1], ring[j][1]) - bz0) / BAND), hi = Math.floor((Math.max(ring[i][1], ring[j][1]) - bz0) / BAND);
      for (let b = lo; b <= hi; b++) (bands[b] ??= []).push(i, j);
    }
    return bands;
  };
  const bandsOf = () => bands ?? buildBands();
  const inside = (x: number, z: number) => { // 点在江面里（贴着地形边界的格点按钉到边界里面算，免得边上留一道高墙）
    x = Math.min(x, BX - 0.5); z = Math.min(z, BZ - 0.5);
    const bands = bandsOf();
    let ins = false;
    const es = bands[Math.floor((z - bz0) / BAND)];
    if (!es) return false;
    for (let k = 0; k < es.length; k += 2) { const i = es[k], j = es[k + 1]; if ((ring[i][1] > z) !== (ring[j][1] > z) && x < ((ring[j][0] - ring[i][0]) * (z - ring[i][1])) / (ring[j][1] - ring[i][1]) + ring[i][0]) ins = !ins; }
    return ins;
  };
  // ---- 岸线段（不在地形边界上的）：每点朝岸的法向（相邻点平均） ----
  const sgnOut = area > 0 ? -1 : 1; // 法向 (−dz, dx) 在逆时针多边形里朝里，取反朝外
  const runs: { p: P2[]; nrm: P2[]; ext: number[] }[] = [];
  const BK = 0.75; // 岸坡：每往岸上 1 米升 0.75 米
  {
    let cur: P2[] = [];
    const flush = () => { if (cur.length > 2) runs.push({ p: cur, nrm: [], ext: [] }); cur = []; };
    // 从一个边界点开始绕，保证每段岸线连续
    const s0 = Math.max(0, ring.findIndex(onBound));
    for (let k = 0; k <= n; k++) { const p = ring[(s0 + k) % n]; if (onBound(p)) flush(); else cur.push(p); }
    flush();
    // 法向取前后各 4 个点（原来各 1 个点，急弯处岸带自己折叠，六和塔视角里一块块浅色碎片和尖角，12-03）
    const nrmOf = (r: { p: P2[] }) => r.p.map((_, i): P2 => { const a = r.p[Math.max(0, i - 4)], b = r.p[Math.min(r.p.length - 1, i + 4)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(-(b[1] - a[1]) / l) * sgnOut, ((b[0] - a[0]) / l) * sgnOut]; });
    for (const r of runs) r.nrm = nrmOf(r);
    // ---- 岸往江里延伸（2026-12-06 用户："你要稍微延伸一下岸，否则都是悬崖，尤其是之江大学之前的岸"）----
    // 1937 图的岸线在之江、六和塔一带正好切在一块高地上（岸线往江里 30 米、往岸上 60 米原地形都是 26–46 米），岸线外 14 米压到水下、身后照旧，
    // 就是一道二三十米的竖墙，压下去的 12.5 米格子从墙面钻出浅绿三角。做法：只往江里垫——每个岸点按身后地形算要延伸多少，
    // 让水边到身后地形是一道 1 : 1.33 的土坡（BK），岸线连同水面往江里推这么多（最多 45 米，沿岸平滑，两头收到 0）；平岸算出来是 0，不动。
    for (const r of runs) {
      const m = r.p.length;
      let E = r.p.map((q, i) => { let e = 0; for (const d of [7, 14, 20, 30, 40]) e = Math.max(e, (c.heightAt(q[0] + r.nrm[i][0] * d, q[1] + r.nrm[i][1] * d) - LV + 0.3) / BK - d - 8); return Math.min(45, e); });
      E = E.map((_, i) => Math.max(...E.slice(Math.max(0, i - 4), i + 5)));
      E = E.map((_, i) => { const w = E.slice(Math.max(0, i - 6), i + 7); return w.reduce((x, y) => x + y, 0) / w.length; });
      E = E.map((e, i) => e * Math.min(1, Math.min(i, m - 1 - i) / 6));
      r.p.forEach((q, i) => { q[0] -= r.nrm[i][0] * E[i]; q[1] -= r.nrm[i][1] * E[i]; }); // 和 ring 是同一组点，水面跟着走
      r.ext = E; r.nrm = nrmOf(r);
    }
  }
  // ---- 水面三角形 ----
  const waterPos: number[] = [];
  {
    const sh = new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, z)));
    const g = new THREE.ShapeGeometry(sh), pa = g.getAttribute('position'), idx = g.getIndex();
    const put = (k: number) => waterPos.push(pa.getX(k), LV, pa.getY(k));
    if (idx) for (let t = 0; t < idx.count; t++) put(idx.getX(t)); else for (let k = 0; k < pa.count; k++) put(k);
  }
  // ---- 到岸线的距离（40 米分桶） ----
  const segs: [P2, P2][] = [], segE: number[] = []; for (const r of runs) for (let i = 1; i < r.p.length; i++) { segs.push([r.p[i - 1], r.p[i]]); segE.push(Math.max(r.ext[i - 1], r.ext[i])); }
  const B = 40, buckets = new Map<string, number[]>();
  segs.forEach(([a, b], si) => { for (let gx = Math.floor((Math.min(a[0], b[0]) - 70) / B); gx <= Math.floor((Math.max(a[0], b[0]) + 70) / B); gx++) for (let gz = Math.floor((Math.min(a[1], b[1]) - 70) / B); gz <= Math.floor((Math.max(a[1], b[1]) + 70) / B); gz++) { const k = gx + ',' + gz; (buckets.get(k) ?? buckets.set(k, []).get(k)!).push(si); } });
  let nearE = 0; // bankDist 顺手记下最近那段的延伸量
  const bankDist = (x: number, z: number) => { let bd = Infinity; for (const si of buckets.get(Math.floor(x / B) + ',' + Math.floor(z / B)) ?? []) { const [a, b] = segs[si], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2)), d = Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z); if (d < bd) { bd = d; nearE = segE[si]; } } return bd; };
  const bbox = new THREE.Box3(); for (const [x, z] of ring) bbox.expandByPoint(new THREE.Vector3(x, LV, z));
  const tg = c.terrainMesh.geometry as THREE.BufferGeometry;
  // ---- 地形格点：江里压到水下 2 米；岸上 14 米（加延伸量）内按土坡线压低（岸带底下再低 3 米），不高于原地形 ----
  {
    const pa = tg.getAttribute('position') as THREE.BufferAttribute; let changed = 0;
    for (let k = 0; k < pa.count; k++) {
      const x = pa.getX(k), z = pa.getZ(k);
      if (x < bbox.min.x - 20 || z < bbox.min.z - 20) continue;
      if (inside(x, z)) { if (pa.getY(k) > LV - 2) { pa.setY(k, LV - 2); changed++; } continue; }
      const d = bankDist(x, z);
      if (d < 14 + nearE) { const y = Math.max(LV - 2, LV - 0.3 + BK * d - (d < 20 ? 3 : 0)); if (y < pa.getY(k) - 0.01) { pa.setY(k, y); changed++; } } // 原来岸外 14 米一律压到水下 2 米 // 试过按岸带形状压到它下面 1 米（12-03），岸带外缘和地形之间露出波浪形的缝，退回
    }
    if (changed) { pa.needsUpdate = true; recomputeTerrainNormals(tg); }
    grp.userData.terrainChanged = changed;
  }
  // ---- 岸带：土坡入水（水下 0.3 → 3 米处 +1.2 → 8 米处 +2.8 → 地面），颜色、splat 双线性取地形，泥滩按自身高度重算 ----
  const tCol = tg.getAttribute('color') as THREE.BufferAttribute | undefined, tSplat = tg.getAttribute('splat') as THREE.BufferAttribute | undefined;
  const bil = (at: THREE.BufferAttribute, x: number, z: number): number[] => {
    const fx = (x - c.meta.x0) / c.meta.cell, fz = (z - c.meta.z0) / c.meta.cell, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, m = at.itemSize;
    const g = (ii: number, jj: number, k: number) => at.getComponent(Math.min(jj, c.meta.nx - 1) * c.meta.nx + Math.min(ii, c.meta.nx - 1), k);
    return Array.from({ length: m }, (_, k) => (g(i, j, k) * (1 - u) + g(i + 1, j, k) * u) * (1 - v) + (g(i, j + 1, k) * (1 - u) + g(i + 1, j + 1, k) * u) * v);
  };
  const ss = (x: number, a: number, b: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const splatAt = (x: number, y: number, z: number) => { if (!tSplat) return [1, 0, 0, 0]; const [g0, f0, r0] = bil(tSplat, x, z), s = g0 + f0 + r0 || 1, mud = 1 - ss(y, LV + 3.4, LV + 4.1); return [g0 / s * (1 - mud), f0 / s * (1 - mud), r0 / s * (1 - mud), mud]; };
  const tp = tg.getAttribute('position') as THREE.BufferAttribute, mt = c.meta;
  const meshY = (x: number, z: number) => { // 地形网格三角面上的高（改过以后）
    const fi = (x - mt.x0) / mt.cell, fj = (z - mt.z0) / mt.cell, i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j, h = (ii: number, jj: number) => tp.getY(Math.min(jj, mt.nx - 1) * mt.nx + Math.min(ii, mt.nx - 1));
    return a + b <= 1 ? h(i, j) + (h(i + 1, j) - h(i, j)) * a + (h(i, j + 1) - h(i, j)) * b : h(i + 1, j + 1) + (h(i, j + 1) - h(i + 1, j + 1)) * (1 - a) + (h(i + 1, j) - h(i + 1, j + 1)) * (1 - b);
  };
  const W = [0, 3, 8, 14, 20]; // 30 → 20 米：岸带越宽，急弯处越容易折叠；压低的格点只到岸线外 14 米
  const pos: number[] = [], col: number[] = [], spl: number[] = [];
  for (const r of runs) {
    const P = (i: number, k: number) => {
      const x = r.p[i][0] + r.nrm[i][0] * W[k], z = r.p[i][1] + r.nrm[i][1] * W[k], top = k < W.length - 1 ? 0.35 : 0.02; // 中间几圈抬 0.35：陡岸上 12.5 米地形格子的中间比岸带高，钻出一个个浅绿小三角（六和塔视角，12-03）
      const land = Math.max(Math.min(c.heightAt(x, z), LV - 0.3 + BK * W[k]), LV + 3) + top; // 延伸出来的岸：原地形（江里那块高地）截到土坡线
      const y = k === 0 ? LV - 0.3 : k === 1 ? Math.min(land, LV + 1.2) : k === 2 ? Math.min(land, LV + 2.8) : land;
      return [x, k === 0 ? y : Math.max(y, meshY(x, z) + top), z]; // 不低于改过的地面（外圈正好贴地，不留缝）
    };    for (let i = 1; i < r.p.length; i++) for (let k = 1; k < W.length; k++) {
      const q = [P(i - 1, k - 1), P(i, k - 1), P(i, k), P(i - 1, k)];
      if (q.some((v) => v[0] > BX + 0.1 || v[2] > BZ + 0.1)) continue; // 出了地形
      const cy = (q[1][2] - q[0][2]) * (q[2][0] - q[0][0]) - (q[1][0] - q[0][0]) * (q[2][2] - q[0][2]);
      for (const t of cy > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) {
        pos.push(...q[t]);
        col.push(...(tCol ? bil(tCol, q[t][0], q[t][2]) : [1, 1, 1]));
        spl.push(...splatAt(q[t][0], q[t][1], q[t][2]));
      }
    }
  }
  if (pos.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('splat', new THREE.Float32BufferAttribute(spl, 4));
    const m = new THREE.Mesh(g, c.terrainMesh.material as THREE.Material); m.name = '钱塘江岸带'; m.receiveShadow = true; grp.add(m);
  }
  // ---- 随机植被：江里、岸边 6 米内缩成 0 ----
  if (c.vegGroup) {
    const m = new THREE.Matrix4(), p = new THREE.Vector3(), zero = new THREE.Matrix4().makeScale(0, 0, 0); let hid = 0;
    c.vegGroup.traverse((ob) => {
      if (!(ob instanceof THREE.InstancedMesh)) return;
      let hit = false;
      for (let i = 0; i < ob.count; i++) {
        ob.getMatrixAt(i, m); p.setFromMatrixPosition(m);
        if (p.x < bbox.min.x - 10 || p.z < bbox.min.z - 10) continue;
        if (inside(p.x, p.z) || bankDist(p.x, p.z) < 6 || (bankDist(p.x, p.z) < 75 && p.y > meshY(p.x, p.z) + 0.5)) { ob.setMatrixAt(i, zero); hit = true; hid++; } // 岸坡削低处悬空的也去掉
      }
      if (hit) { ob.instanceMatrix.needsUpdate = true; ob.computeBoundingSphere(); }
    });
    grp.userData.vegHidden = hid;
  }
  grp.userData.bankLen = segs.reduce((s, [a, b]) => s + Math.hypot(b[0] - a[0], b[1] - a[1]), 0);
  return { group: grp, waterPos, level: LV, bbox };
}
