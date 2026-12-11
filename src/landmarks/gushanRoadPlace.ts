import * as THREE from 'three';
import { recomputeTerrainNormals } from '../scene/terrainNormals';
import { gushanRoadModel } from './gushanRoad';

/**
 * 孤山路放进主地图（2026-12-04，用户审过 design/gushanroad.html v4："可以了。画在3D大图上，并入main"）。
 * - 路面、路沿：gushanRoad.ts（同设计稿）。
 * - 地形：路挖低、两边放坡的地方要细地面。按主地形 12.5 米的格子，凡是路改过地形的格子再往外扩一圈，铺 0.5 米一格的局部地面
 *   （格子边上的高度就是主地形的线性插值，和主网格对得上）。俞楼、孤山公园、放鹤亭自己的局部地面那几块格子不铺（它们已经整平过，路在那里取它们的地面）。
 * - 主地形顶点四周的格子都被盖住（本路的局部地面或景点的局部地面）才往下压，压到局部地面最低处下 0.3 米；高度没动过的地方法线照抄主地形。
 * - 路上的随机树清掉，放坡带上的跟着地面上下挪。
 * dem0：各景点整平以前的主地形高度（main.ts 在放第一个景点前存的一份顶点 y），路面高度按它算，和设计稿一致。
 */
export async function placeGushanRoad(
  terrain: { mesh: THREE.Mesh; meta: { nx: number; x0: number; z0: number; cell: number } },
  vegGroup: THREE.Object3D, dem0: Float32Array, baidi: [number, number][], sitePatches: THREE.Object3D[],
  /** 路边的小景点（冯小青墓）：wrap 在孤山路地面上再改（挖池、削亭基），和路共用这一块局部地面，不另铺；extras 用改好的地面搭模型；clear 这里的随机树清掉 */
  opts: { wrap?: (g: (x: number, z: number) => number) => (x: number, z: number) => number; extras?: (g: (x: number, z: number) => number) => THREE.Object3D[]; clear?: (x: number, z: number) => boolean;
    /** 分段让帧（?stream 后台补时传，2026-12-07 小步 7）：每算 40 毫秒左右 await 一次，主线程画一帧、响应拖动。不给就一口气算完，结果一样 */
    slice?: () => Promise<void> } = {},
): Promise<THREE.Group> {
  let tS = performance.now();
  const slice = async () => { if (opts.slice && performance.now() - tS > 40) { await opts.slice(); tS = performance.now(); } };
  const mt = terrain.meta, geo = terrain.mesh.geometry as THREE.BufferGeometry, C = mt.cell, nx = mt.nx;
  const pa = geo.getAttribute('position') as THREE.BufferAttribute, col = geo.getAttribute('color') as THREE.BufferAttribute, spl = geo.getAttribute('splat') as THREE.BufferAttribute, mn = geo.getAttribute('normal') as THREE.BufferAttribute;
  const bil = (x: number, z: number, get: (k: number) => number) => {
    const fi = (x - mt.x0) / C, fj = (z - mt.z0) / C, i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
    return get(j * nx + i) * (1 - a) * (1 - b) + get(j * nx + i + 1) * a * (1 - b) + get((j + 1) * nx + i) * (1 - a) * b + get((j + 1) * nx + i + 1) * a * b;
  };
  const H = (x: number, z: number) => bil(x, z, (k) => dem0[k]);
  const RM = gushanRoadModel(H, baidi), G = opts.wrap ? opts.wrap(RM.ground) : RM.ground;

  // 景点局部地面占的格子（按包围盒，往里收半格算：格子整个在里面才算）
  const siteCell = new Set<number>();
  for (const root of sitePatches) root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !o.name.includes('局部地面')) return;
    o.geometry.computeBoundingBox(); const bb = o.geometry.boundingBox!.clone().applyMatrix4(o.matrixWorld);
    for (let j = Math.ceil((bb.min.z - mt.z0) / C); j < Math.floor((bb.max.z - mt.z0) / C); j++) for (let i = Math.ceil((bb.min.x - mt.x0) / C); i < Math.floor((bb.max.x - mt.x0) / C); i++) siteCell.add(j * nx + i);
  });

  // 路改过地形的格子（格子里 5×5 个点有一个和原地面差 3 厘米以上）
  const X0 = -1340, X1 = -480, Z0 = 500, Z1 = 1020;
  const ci0 = Math.floor((X0 - mt.x0) / C), ci1 = Math.ceil((X1 - mt.x0) / C), cj0 = Math.floor((Z0 - mt.z0) / C), cj1 = Math.ceil((Z1 - mt.z0) / C);
  const mod = new Set<number>();
  for (let j = cj0; j < cj1; j++) { await slice(); for (let i = ci0; i < ci1; i++) {
    if (siteCell.has(j * nx + i)) continue;
    let hit = false;
    for (let b = 0; b <= 4 && !hit; b++) for (let a = 0; a <= 4 && !hit; a++) {
      const x = mt.x0 + (i + a / 4) * C, z = mt.z0 + (j + b / 4) * C;
      if (Math.abs(G(x, z) - RM.siteGround(x, z)[0]) > 0.03) hit = true;
    }
    if (hit) mod.add(j * nx + i);
  } }
  const cells = new Set<number>(); // 往外扩一圈（边上一圈高度没动，接主地形）
  for (const k of mod) { const i = k % nx, j = Math.floor(k / nx); for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const q = (j + b) * nx + i + a; if (!siteCell.has(q)) cells.add(q); } }

  // ---- 局部地面：每格 25×25 个 0.5 米小格，顶点按全局格号共用 ----
  const R = Math.round(C / 0.5), vid = new Map<number, number>(), pos: number[] = [], cc: number[] = [], ss: number[] = [], nn: number[] = [], idx: number[] = [];
  const stride = (nx - 1) * R + 1;
  const sm = THREE.MathUtils.smoothstep;
  const vert = (gi: number, gj: number) => {
    const key = gj * stride + gi; let v = vid.get(key);
    if (v !== undefined) return v;
    const x = mt.x0 + gi * 0.5, z = mt.z0 + gj * 0.5, y = G(x, z), y0 = bil(x, z, (k) => dem0[k]);
    v = pos.length / 3; vid.set(key, v); pos.push(x, y, z);
    for (let c = 0; c < 3; c++) cc.push(bil(x, z, (k) => col.getComponent(k, c)));
    const s0 = [0, 1, 2, 3].map((c) => bil(x, z, (k) => spl.getComponent(k, c))), w = sm(Math.abs(y0 - y), 0.3, 1.2), mud = 1 - sm(y, 0.4, 1.1), s1 = [Math.max(0, 1 - mud), 0, 0, mud];
    for (let c = 0; c < 4; c++) ss.push(s0[c] * (1 - w) + s1[c] * w);
    nn.push(bil(x, z, (k) => mn.getX(k)), bil(x, z, (k) => mn.getY(k)), bil(x, z, (k) => mn.getZ(k)));
    return v;
  };
  for (const k of cells) {
    await slice();
    const i = k % nx, j = Math.floor(k / nx);
    for (let b = 0; b < R; b++) for (let a = 0; a < R; a++) {
      const gi = i * R + a, gj = j * R + b, p = vert(gi, gj), q = vert(gi + 1, gj), r = vert(gi, gj + 1), s = vert(gi + 1, gj + 1);
      idx.push(p, r, q, q, r, s);
    }
  }
  const root = new THREE.Group(); root.name = '孤山路（主地图）';
  let lowOf = (_k: number) => Infinity;
  if (idx.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3)); g.setAttribute('splat', new THREE.Float32BufferAttribute(ss, 4));
    await slice(); // 12-10 加载停顿：下面几步之间都让一下（路还没放进场景、地形还没压）
    g.setIndex(idx); g.computeVertexNormals();
    await slice();
    { // 高度没动过的地方法线照抄主地形（接缝对得上），整平、放坡的地方用自己的
      const gn = g.getAttribute('normal') as THREE.BufferAttribute, v3 = new THREE.Vector3(), v4 = new THREE.Vector3();
      for (let v = 0; v < gn.count; v++) {
        if ((v & 8191) === 8191) await slice();
        const x = pos[3 * v], z = pos[3 * v + 2], w = sm(Math.abs(pos[3 * v + 1] - bil(x, z, (k) => dem0[k])), 0.02, 0.4);
        v3.set(nn[3 * v], nn[3 * v + 1], nn[3 * v + 2]).normalize().multiplyScalar(1 - w).add(v4.set(gn.getX(v), gn.getY(v), gn.getZ(v)).multiplyScalar(w)).normalize();
        gn.setXYZ(v, v3.x, v3.y, v3.z);
      }
    }
    const land = new THREE.Mesh(g, terrain.mesh.material); land.name = '孤山路局部地面（0.5 米）'; land.receiveShadow = true; root.add(land);
    await slice();
    // 每个主格里局部地面的最低处
    const low = new Map<number, number>();
    for (const k of cells) {
      const i = k % nx, j = Math.floor(k / nx); let lo = Infinity;
      for (let b = 0; b <= R; b++) for (let a = 0; a <= R; a++) { const v = vid.get((j * R + b) * stride + i * R + a); if (v !== undefined) lo = Math.min(lo, pos[3 * v + 1]); }
      low.set(k, lo);
    }
    lowOf = (k) => low.get(k) ?? Infinity;
  }
  await slice();
  root.add(RM.meshes());
  await slice();
  for (const o of opts.extras?.(G) ?? []) root.add(o);
  await slice();

  // ---- 随机树：路上的清掉，放坡带上的跟着地面挪 ----
  {
    const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), p = new THREE.Vector3();
    vegGroup.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return;
      let ch = false;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m4); p.setFromMatrixPosition(m4);
        if (p.x <= X0 || p.x >= X1 || p.z <= Z0 || p.z >= Z1) continue;
        const n = RM.nearest(p.x, p.z);
        if ((n && n[0] < n[1].wv[n[2]] / 2 + 1.5) || opts.clear?.(p.x, p.z)) { o.setMatrixAt(i, zero); ch = true; continue; }
        const cell = Math.floor((p.z - mt.z0) / C) * nx + Math.floor((p.x - mt.x0) / C);
        if (!cells.has(cell)) continue;
        const dy = G(p.x, p.z) - bil(p.x, p.z, (k) => dem0[k]);
        if (Math.abs(dy) > 0.02) { m4.elements[13] += dy; o.setMatrixAt(i, m4); ch = true; }
      }
      if (ch) { o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere(); }
    });
  }

  // ---- 主地形：四周格子都被盖住的顶点往下压 ----
  const covered = (k: number) => cells.has(k) || siteCell.has(k);
  for (const k of cells) {
    const i0 = k % nx, j0 = Math.floor(k / nx);
    for (const [vi, vj] of [[i0, j0], [i0 + 1, j0], [i0, j0 + 1], [i0 + 1, j0 + 1]]) {
      const around = [(vj - 1) * nx + vi - 1, (vj - 1) * nx + vi, vj * nx + vi - 1, vj * nx + vi];
      if (!around.every(covered)) continue;
      const lo = Math.min(...around.map(lowOf));
      if (!Number.isFinite(lo)) continue;
      const v = vj * nx + vi; pa.setY(v, Math.min(pa.getY(v), lo - 0.3));
    }
  }
  pa.needsUpdate = true; recomputeTerrainNormals(geo);
  return root;
}
