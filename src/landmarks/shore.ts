/**
 * 锯齿湖岸改光滑（构件库"锯齿水边改光滑驳岸"、踩坑 R16）。
 * 湖面是一整块平面，水边就是 12.5 米地形格子和它相交的线，一格一格的锯齿。做法：
 * 地形 0.15 米等高线（2 米网格 marching squares → Chaikin 两遍 → 按 2 米重新取点）当新岸线；
 * - 条石驳岸段（stoneAt）：竖直条石墙（水下 1.5 米到岸面上 0.1），岸带从墙里 0.6 米起；
 * - 土岸段：岸带从岸线水下 0.3 米起，2 米内升到 0.3 米，再接地面（草坡入水）。
 * 岸带 30 米宽（地形材质、地形颜色）盖住锯齿；岸线两侧 13.5 米内的地形格点压到水下 1.2 米（不然格子斜面从水里冒出来）；
 * 岸线水一侧的随机植被缩成 0（T03：不删，免得重排）。
 * 2026-12-03 v23 只做涌金闸前湖湾（框边切过湖岸留了一道"堤"）；v25 用户选 B："湖滨、柳浪闻莺、南山路一带"——
 * 东岸从湖滨到清波门外一整段一个框，框边只在南北两头切过湖岸。
 */
import * as THREE from 'three';
import { recomputeTerrainNormals } from '../scene/terrainNormals';

type P2 = [number, number];
export interface SmoothShoreOpts {
  box: [number, number, number, number];
  /** 原始地形高（等高线按它找） */
  heightAt: (x: number, z: number) => number;
  /** 岸带铺的地面高（南山路推平后的地面） */
  landAt: (x: number, z: number) => number;
  /** 不处理的地方：路上、城墙线城一侧 */
  exclude: (x: number, z: number) => boolean;
  /** 砌条石驳岸的地方（其余是土岸） */
  stoneAt: (x: number, z: number) => boolean;
  terrainMesh: THREE.Mesh; meta: { x0: number; z0: number; cell: number; nx: number };
  stone: THREE.Material;
  vegGroup?: THREE.Object3D;
  /** 一条岸线外接框的长边至少这么长才算湖岸（池塘、方池不算），默认 80 米 */
  minExtent?: number;
}

export function createSmoothShore(o: SmoothShoreOpts): THREE.Group {
  const grp = new THREE.Group(); grp.name = '湖岸平滑';
  const [X0, X1, Z0, Z1] = o.box, G = 2, L = 0.15;
  const nx = Math.round((X1 - X0) / G), nz = Math.round((Z1 - Z0) / G);
  const f = new Float32Array((nx + 1) * (nz + 1));
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) f[j * (nx + 1) + i] = o.heightAt(X0 + i * G, Z0 + j * G) - L;
  const F = (i: number, j: number) => f[j * (nx + 1) + i];
  // ---- marching squares ----
  const segs: [P2, P2][] = [];
  const lerp = (i0: number, j0: number, i1: number, j1: number): P2 => { const a = F(i0, j0), b = F(i1, j1), t = a / (a - b); return [X0 + (i0 + (i1 - i0) * t) * G, Z0 + (j0 + (j1 - j0) * t) * G]; };
  const T: Record<number, [number, number][]> = { 1: [[3, 0]], 2: [[0, 1]], 3: [[3, 1]], 4: [[1, 2]], 5: [[3, 0], [1, 2]], 6: [[0, 2]], 7: [[3, 2]], 8: [[2, 3]], 9: [[2, 0]], 10: [[0, 1], [2, 3]], 11: [[2, 1]], 12: [[1, 3]], 13: [[1, 0]], 14: [[0, 3]] };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = (F(i, j) > 0 ? 1 : 0) | (F(i + 1, j) > 0 ? 2 : 0) | (F(i + 1, j + 1) > 0 ? 4 : 0) | (F(i, j + 1) > 0 ? 8 : 0);
    if (k === 0 || k === 15) continue;
    const e = [lerp(i, j, i + 1, j), lerp(i + 1, j, i + 1, j + 1), lerp(i, j + 1, i + 1, j + 1), lerp(i, j, i, j + 1)];
    for (const [a, b] of T[k]) segs.push([e[a], e[b]]);
  }
  // ---- 串成折线 ----
  const key = (p: P2) => `${p[0].toFixed(3)},${p[1].toFixed(3)}`;
  const byKey = new Map<string, number[]>();
  segs.forEach((sg, si) => { for (const p of sg) { const k = key(p); (byKey.get(k) ?? byKey.set(k, []).get(k)!).push(si); } });
  const used = new Uint8Array(segs.length), chains: P2[][] = [];
  const minExt = o.minExtent ?? 80;
  for (let si = 0; si < segs.length; si++) {
    if (used[si]) continue;
    used[si] = 1; const ch: P2[] = [segs[si][0], segs[si][1]];
    for (const dir of [1, 0]) {
      for (;;) {
        const end = dir ? ch[ch.length - 1] : ch[0];
        const nb = (byKey.get(key(end)) ?? []).find((q) => !used[q]); if (nb === undefined) break;
        used[nb] = 1; const [a, b] = segs[nb]; const nxt = key(a) === key(end) ? b : a;
        if (dir) ch.push(nxt); else ch.unshift(nxt);
      }
    }
    let ax = Infinity, bx = -Infinity, az = Infinity, bz = -Infinity;
    for (const [x, z] of ch) { ax = Math.min(ax, x); bx = Math.max(bx, x); az = Math.min(az, z); bz = Math.max(bz, z); }
    if (Math.max(bx - ax, bz - az) >= minExt) chains.push(ch); // 池塘、方池、城里低洼不算湖岸
  }
  const chaikin = (p: P2[]) => { const o2: P2[] = [p[0]]; for (let i = 0; i < p.length - 1; i++) { const [a, b] = [p[i], p[i + 1]]; o2.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); } o2.push(p[p.length - 1]); return o2; };
  const resample = (p: P2[], step: number) => { const o2: P2[] = [p[0]]; let carry = 0; for (let i = 1; i < p.length; i++) { const [a, b] = [p[i - 1], p[i]]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); let t = step - carry; while (t <= l) { o2.push([a[0] + (b[0] - a[0]) * t / l, a[1] + (b[1] - a[1]) * t / l]); t += step; } carry = (carry + l) % step; } return o2; };
  const inner = (p: P2) => p[0] > X0 + 3 && p[0] < X1 - 3 && p[1] > Z0 + 3 && p[1] < Z1 - 3 && !o.exclude(p[0], p[1]);
  const runs: P2[][] = [];
  for (const ch of chains) {
    // Chaikin 只顺掉 2 米格子的折角，12.5 米地形格子的波浪还在（v25 第一版看得出一圈扇贝边）：再按沿线 ±12 米高斯加权平均两遍（两头不动）
    const rs = resample(chaikin(chaikin(ch)), 2);
    let sm = rs;
    for (let pass = 0; pass < 2; pass++) {
      const K = 6, sg2 = 2 * 3 * 3, wts = Array.from({ length: 2 * K + 1 }, (_, k) => Math.exp(-((k - K) ** 2) / sg2));
      sm = sm.map((p, i) => { if (i < K || i >= sm.length - K) return p; let sx = 0, sz = 0, sw = 0; for (let k = -K; k <= K; k++) { const q = sm[i + k], w = wts[k + K]; sx += q[0] * w; sz += q[1] * w; sw += w; } return [sx / sw, sz / sw] as P2; });
    }
    let cur: P2[] = [];
    for (const p of sm) {
      const prev = cur[cur.length - 1];
      if (prev && Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 4) { if (cur.length > 2) runs.push(cur); cur = []; } // 等高线在框边断开又接上：断开（不然一道墙斜着伸进湖里）
      if (inner(p)) cur.push(p); else { if (cur.length > 2) runs.push(cur); cur = []; }
    }
    if (cur.length > 2) runs.push(cur);
  }
  // ---- 每段：法向（相邻点平均）、陆地在哪一侧（整段投票）、每个点砌不砌石 ----
  const landTop = (x: number, z: number) => Math.max(o.landAt(x, z), 0.35);
  type Run = { p: P2[]; n: P2[]; st: boolean[] };
  const R: Run[] = runs.map((run) => {
    const m = run.length;
    const nrm: P2[] = run.map((_, i) => { const a = run[Math.max(0, i - 1)], b = run[Math.min(m - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; });
    let vote = 0; for (let i = 0; i < m; i++) vote += o.heightAt(run[i][0] + nrm[i][0] * 4, run[i][1] + nrm[i][1] * 4) - o.heightAt(run[i][0] - nrm[i][0] * 4, run[i][1] - nrm[i][1] * 4);
    const sg = vote >= 0 ? 1 : -1; // 逐段判断会来回翻，岸带左右乱翻成一串放射线
    return { p: run, n: nrm.map(([a, b]) => [a * sg, b * sg] as P2), st: run.map(([x, z]) => o.stoneAt(x, z)) };
  });
  // ---- 驳岸墙（只砌条石段） ----
  const wallPos: number[] = [];
  const shoreSegs: [P2, P2, P2][] = []; // a, b, 朝陆地的法向（压地形、清植被用，石岸土岸都算）
  for (const r of R) {
    for (let i = 1; i < r.p.length; i++) {
      const a = r.p[i - 1], b = r.p[i], na = r.n[i - 1], nb = r.n[i];
      shoreSegs.push([a, b, [(na[0] + nb[0]) / 2, (na[1] + nb[1]) / 2]]);
      if (!(r.st[i - 1] && r.st[i])) continue;
      const ta = landTop(a[0] + na[0], a[1] + na[1]) + 0.1, tb = landTop(b[0] + nb[0], b[1] + nb[1]) + 0.1;
      const q = [[a[0], -1.5, a[1]], [b[0], -1.5, b[1]], [b[0], tb, b[1]], [a[0], ta, a[1]]];
      for (const t of [0, 1, 2, 0, 2, 3]) wallPos.push(...q[t]);
      const qi = [[a[0] + na[0] * 0.6, -1.5, a[1] + na[1] * 0.6], [b[0] + nb[0] * 0.6, -1.5, b[1] + nb[1] * 0.6], [b[0] + nb[0] * 0.6, tb, b[1] + nb[1] * 0.6], [a[0] + na[0] * 0.6, ta, a[1] + na[1] * 0.6]];
      for (const t of [0, 2, 1, 0, 3, 2]) wallPos.push(...qi[t]);
      const qt = [q[3], q[2], qi[2], qi[3]]; // 压顶
      for (const t of [0, 2, 1, 0, 3, 2]) wallPos.push(...qt[t]);
    }
  }
  // ---- 岸带：相邻点共用边线（逐段各推各的，弯道外侧裂楔形缝） ----
  const tg = o.terrainMesh.geometry as THREE.BufferGeometry, tCol = tg.getAttribute('color') as THREE.BufferAttribute | undefined;
  const tSplat = tg.getAttribute('splat') as THREE.BufferAttribute | undefined;
  /** 地形顶点属性双线性取值（原来取最近格点，岸带一块块深浅；splat 固定成草地，和地形的低地泥滩色接不上，30 米外边一道缝） */
  const bil = (at: THREE.BufferAttribute, x: number, z: number): number[] => {
    const fx = (x - o.meta.x0) / o.meta.cell, fz = (z - o.meta.z0) / o.meta.cell, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, n = at.itemSize;
    const g = (ii: number, jj: number, c: number) => at.getComponent(jj * o.meta.nx + ii, c);
    return Array.from({ length: n }, (_, c) => (g(i, j, c) * (1 - u) + g(i + 1, j, c) * u) * (1 - v) + (g(i, j + 1, c) * (1 - u) + g(i + 1, j + 1, c) * u) * v);
  };
  const ss = (x: number, a: number, b: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  /** 岸带一个点的 splat：草 / 林 / 岩按地形取，泥滩按岸带自己的高度重算（同 terrain.ts：1 − smoothstep(y, 0.4, 1.1)） */
  const splatAt = (x: number, y: number, z: number) => {
    if (!tSplat) return [1, 0, 0, 0];
    const [g0, f0, r0] = bil(tSplat, x, z), rest = g0 + f0 + r0 || 1, mud = 1 - ss(y, 0.4, 1.1);
    return [g0 / rest * (1 - mud), f0 / rest * (1 - mud), r0 / rest * (1 - mud), mud];
  };
  const stripPos: number[] = [], stripCol: number[] = [], stripSplat: number[] = [];
  const W = [0, 2, 5, 10, 16, 22, 30];
  for (const r of R) {
    const P = (i: number, k: number) => {
      const [x0, z0] = r.p[i], [nx0, nz0] = r.n[i];
      if (r.st[i]) { const w = k === 0 ? 0.6 : W[k], x = x0 + nx0 * w, z = z0 + nz0 * w; return [x, (k === 0 ? landTop(x0 + nx0, z0 + nz0) : landTop(x, z)) + 0.02, z]; }
      const w = W[k], x = x0 + nx0 * w, z = z0 + nz0 * w;
      return [x, k === 0 ? -0.3 : k === 1 ? Math.min(landTop(x, z), 0.3) + 0.02 : landTop(x, z) + 0.02, z]; // 土岸：水下 0.3 → 2 米处 0.3 → 地面
    };
    for (let i = 1; i < r.p.length; i++) for (let k = 1; k < W.length; k++) {
      const pq = [P(i - 1, k - 1), P(i, k - 1), P(i, k), P(i - 1, k)];
      const cx = (pq[0][0] + pq[2][0]) / 2, cz = (pq[0][2] + pq[2][2]) / 2;
      if (o.exclude(cx, cz) || (k > 1 && o.heightAt(cx, cz) < L)) continue; // 路上、城一侧、对岸水上不铺
      const cy = (pq[1][2] - pq[0][2]) * (pq[2][0] - pq[0][0]) - (pq[1][0] - pq[0][0]) * (pq[2][2] - pq[0][2]);
      for (const t of (cy > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2])) {
        stripPos.push(...pq[t]);
        if (tCol) stripCol.push(...bil(tCol, pq[t][0], pq[t][2])); else stripCol.push(1, 1, 1);
        stripSplat.push(...splatAt(pq[t][0], pq[t][1], pq[t][2]));
      }
    }
  }
  const mk = (pos: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g; };
  if (wallPos.length) {
    const g = mk(wallPos), pa = g.getAttribute('position'), uv = new Float32Array(pa.count * 2);
    for (let k = 0; k < pa.count; k++) { uv[k * 2] = (pa.getX(k) + pa.getZ(k)) / 4; uv[k * 2 + 1] = pa.getY(k) / 4; }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const wm = (o.stone as THREE.MeshStandardMaterial).clone(); wm.side = THREE.DoubleSide;
    const m = new THREE.Mesh(g, wm); m.name = '湖岸条石驳岸'; m.castShadow = true; m.receiveShadow = true; grp.add(m);
  }
  if (stripPos.length) {
    const g = mk(stripPos); g.setAttribute('color', new THREE.Float32BufferAttribute(stripCol, 3)); g.setAttribute('splat', new THREE.Float32BufferAttribute(stripSplat, 4));
    // 法线：平地朝上；土岸入水那一条按真实坡度（computeVertexNormals 已算），坡度很小，统一朝上免得明暗一条条
    const nrm = g.getAttribute('normal'); for (let k = 0; k < nrm.count; k++) nrm.setXYZ(k, 0, 1, 0);
    const m = new THREE.Mesh(g, o.terrainMesh.material as THREE.Material); m.name = '湖岸岸带'; m.receiveShadow = true; grp.add(m);
  }
  // ---- 到岸线的距离：20 米分桶 ----
  const B = 20, buckets = new Map<string, number[]>();
  shoreSegs.forEach(([a, b], si) => {
    for (let gx = Math.floor((Math.min(a[0], b[0]) - 46) / B); gx <= Math.floor((Math.max(a[0], b[0]) + 46) / B); gx++)
      for (let gz = Math.floor((Math.min(a[1], b[1]) - 46) / B); gz <= Math.floor((Math.max(a[1], b[1]) + 46) / B); gz++) { const k = gx + ',' + gz; (buckets.get(k) ?? buckets.set(k, []).get(k)!).push(si); }
  });
  /** 离岸线多远、在哪一侧（> 0 陆地）；46 米以外返回 Infinity */
  const shoreDist = (x: number, z: number) => {
    let bd = Infinity, side = 0;
    for (const si of buckets.get(Math.floor(x / B) + ',' + Math.floor(z / B)) ?? []) {
      const [a, b, nn] = shoreSegs[si];
      const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2));
      const ex = a[0] + dx * t - x, ez = a[1] + dz * t - z, dd = Math.hypot(ex, ez);
      if (dd < bd) { bd = dd; side = -(ex * nn[0] + ez * nn[1]); }
    }
    return { d: bd, side };
  };
  // ---- 地形格点 ----
  {
    const pa = tg.getAttribute('position') as THREE.BufferAttribute; let changed = 0;
    for (let k = 0; k < pa.count; k++) {
      const x = pa.getX(k), z = pa.getZ(k);
      if (x < X0 - 15 || x > X1 + 15 || z < Z0 - 15 || z > Z1 + 15) continue;
      if (o.exclude(x, z)) continue;
      const { d, side } = shoreDist(x, z);
      if (d < 13.5 && pa.getY(k) > -1.2) { pa.setY(k, -1.2); changed++; } // 岸线两侧一格内压到水下
      else if (d >= 13.5 && d < 45 && side > 0 && pa.getY(k) < 0.3) { pa.setY(k, 0.4); changed++; } // 陆地一侧的小洼（低于水面，露出一小块湖水）填平
    }
    if (changed) { pa.needsUpdate = true; recomputeTerrainNormals(tg); }
    grp.userData.terrainChanged = changed;
  }
  // ---- 随机植被：岸线水一侧（原来长在锯齿土块上，现在在水里）缩成 0 ----
  if (o.vegGroup) {
    const m = new THREE.Matrix4(), p = new THREE.Vector3(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
    let hid = 0;
    o.vegGroup.traverse((ob) => {
      if (!(ob instanceof THREE.InstancedMesh)) return;
      let hit = false;
      for (let i = 0; i < ob.count; i++) {
        ob.getMatrixAt(i, m); p.setFromMatrixPosition(m);
        if (p.x < X0 || p.x > X1 || p.z < Z0 || p.z > Z1 || o.exclude(p.x, p.z)) continue;
        const { d, side } = shoreDist(p.x, p.z);
        if (d < 46 && (side < 0 || d < 1.5)) { ob.setMatrixAt(i, zero); hit = true; hid++; }
      }
      if (hit) { ob.instanceMatrix.needsUpdate = true; ob.computeBoundingSphere(); }
    });
    grp.userData.vegHidden = hid;
  }
  grp.userData.shoreDist = shoreDist;
  grp.userData.runs = runs.length; grp.userData.shoreLen = shoreSegs.length * 2; grp.userData.stoneLen = wallPos.length / 54 * 2;
  grp.userData.debug = { chains: chains.map((c) => [c.length, c[0].map(Math.round), c[c.length - 1].map(Math.round)]), runs: runs.map((r) => [r.length, r[0].map(Math.round), r[r.length - 1].map(Math.round)]) };
  return grp;
}
