import * as THREE from 'three';
import { recomputeTerrainNormals } from '../scene/terrainNormals';
import { createLongjing, ljGround, ljToW, ljToL, STREAM } from './longjing';

/**
 * 龙井进主地图（2026-12-05，第一步只打地基，用户："你现在去3D大图上把龙井的地基打一下，merge to main"）。设计稿 design/longjing.html（设计稿 3）。
 * 不挖山：泉台、过溪亭、亭阁按上坡定台面、下坡块石台基；石阶逐级落地，主地形不改。只有龙泓涧的溪床要比地面低：
 * 照三天竺（tianzhuPlace.ts）在溪四周铺一块 0.5 米一格的局部地面（高度 = ljGround，溪里压下 0.6 米），材质用主地形的；范围里主地形顶点压到局部地面下面，边上一圈不动。
 * 水（泉池、方池、涤心沼、溪）用西湖同一套反光水（createCanalWater，图层同三天竺）。景点范围里的随机树缩成 0。
 */
export function placeLongjing(terrain: { mesh: THREE.Mesh; meta: { nx: number; x0: number; z0: number; cell: number } }, vegGroups: THREE.Object3D[],
  water: { normals: THREE.Texture; sunDir: THREE.Vector3; color: THREE.Color; layer: number; create: typeof import('../scene/water').createCanalWater }, opt: { foundation?: boolean } = {}): { group: THREE.Group; waterMeshes: THREE.Mesh[] } {
  const mt = terrain.meta, geo = terrain.mesh.geometry as THREE.BufferGeometry;
  const pa = geo.getAttribute('position') as THREE.BufferAttribute, col = geo.getAttribute('color') as THREE.BufferAttribute, spl = geo.getAttribute('splat') as THREE.BufferAttribute;
  const Y0 = new Float32Array(pa.count); for (let k = 0; k < pa.count; k++) Y0[k] = pa.getY(k); // 压主地形以前的高
  const meshY = (x: number, z: number) => {
    const fi = (x - mt.x0) / mt.cell, fj = (z - mt.z0) / mt.cell, i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
    const h = (ii: number, jj: number) => Y0[jj * mt.nx + ii];
    return a + b <= 1 ? h(i, j) + (h(i + 1, j) - h(i, j)) * a + (h(i, j + 1) - h(i, j)) * b : h(i + 1, j + 1) + (h(i, j + 1) - h(i + 1, j + 1)) * (1 - a) + (h(i + 1, j) - h(i + 1, j + 1)) * (1 - b);
  };
  const sample = (x: number, z: number, attr: THREE.BufferAttribute, c: number) => {
    const fi = (x - mt.x0) / mt.cell, fj = (z - mt.z0) / mt.cell, i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
    const at = (ii: number, jj: number) => attr.getComponent(jj * mt.nx + ii, c);
    return at(i, j) * (1 - a) * (1 - b) + at(i + 1, j) * a * (1 - b) + at(i, j + 1) * (1 - a) * b + at(i + 1, j + 1) * a * b;
  };
  const G = ljGround(meshY);
  const grp = new THREE.Group(); grp.name = '龙井（主地图）';
  const site = createLongjing(meshY, undefined, opt); grp.add(site);

  // ---- 局部地面：溪床一带（局部 u −16..18、v −4..127 的外接框，对齐主地形格子）----
  let X0 = 1e9, X1 = -1e9, Z0 = 1e9, Z1 = -1e9;
  for (const [u, v] of [[-16, -4], [18, -4], [18, 127], [-16, 127]]) { const [x, z] = ljToW(u, v); X0 = Math.min(X0, x); X1 = Math.max(X1, x); Z0 = Math.min(Z0, z); Z1 = Math.max(Z1, z); }
  const i0 = Math.floor((X0 - mt.x0) / mt.cell), i1 = Math.ceil((X1 - mt.x0) / mt.cell), j0 = Math.floor((Z0 - mt.z0) / mt.cell), j1 = Math.ceil((Z1 - mt.z0) / mt.cell);
  const PX0 = mt.x0 + i0 * mt.cell, PZ0 = mt.z0 + j0 * mt.cell, NX = Math.round(((i1 - i0) * mt.cell) / 0.5), NZ = Math.round(((j1 - j0) * mt.cell) / 0.5);
  // 12-05 用户："龙井周围的地势有一个很明显的正方形凹着……让地势变得更smooth"：原来整个外接框铺细地面（光照、颜色自己算），一大块方的发暗。
  // 改：只铺溪床那一窄条经过的主地形格子（格子中心离溪中线 < 13 米）；没压溪床的点法线、颜色照抄主地形，接缝看不出来
  const NC = i1 - i0, MC = j1 - j0, cellOn = new Uint8Array(NC * MC);
  for (let cj = 0; cj < MC; cj++) for (let ci = 0; ci < NC; ci++) { const cx = mt.x0 + (i0 + ci + 0.5) * mt.cell, cz = mt.z0 + (j0 + cj + 0.5) * mt.cell, [u, v] = ljToL(cx, cz); cellOn[cj * NC + ci] = STREAM.some(([su, sv]) => Math.hypot(su - u, sv - v) < 13) ? 1 : 0; }
  const n = (NX + 1) * (NZ + 1), pos = new Float32Array(n * 3), cc = new Float32Array(n * 3), ss = new Float32Array(n * 4);
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
    const k = j * (NX + 1) + i, x = PX0 + i * 0.5, z = PZ0 + j * 0.5, y = G(x, z);
    pos.set([x, y, z], 3 * k); for (let c = 0; c < 3; c++) cc[3 * k + c] = sample(x, z, col, c);
    const s0 = [0, 1, 2, 3].map((c) => sample(x, z, spl, c)), wet = Math.min(1, Math.max(0, (meshY(x, z) - y) / 0.5)); // 溪床偏泥
    for (let c = 0; c < 4; c++) ss[4 * k + c] = s0[c] * (1 - wet) + (c === 3 ? 1 : 0) * wet;
  }
  const idx = new Uint32Array(NX * NZ * 6); let t = 0;
  const RC = Math.round(mt.cell / 0.5);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { if (!cellOn[Math.floor(j / RC) * NC + Math.floor(i / RC)]) continue; const a = j * (NX + 1) + i, b = a + 1, d = a + NX + 1, e2 = d + 1; idx[t++] = a; idx[t++] = d; idx[t++] = b; idx[t++] = b; idx[t++] = d; idx[t++] = e2; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(cc, 3)); g.setAttribute('splat', new THREE.BufferAttribute(ss, 4)); g.setIndex(new THREE.BufferAttribute(idx.subarray(0, t), 1)); g.computeVertexNormals();
  { const na = g.getAttribute('normal') as THREE.BufferAttribute, mn = geo.getAttribute('normal') as THREE.BufferAttribute; // 没压溪床的点：法线照抄主地形（插值），光照和外面一样
    for (let k = 0; k < n; k++) { const x = pos[3 * k], y = pos[3 * k + 1], z = pos[3 * k + 2]; const w = Math.min(1, Math.max(0, (meshY(x, z) - y) / 0.15)); if (w >= 1) continue;
      const v = new THREE.Vector3(sample(x, z, mn, 0), sample(x, z, mn, 1), sample(x, z, mn, 2)).normalize(), o = new THREE.Vector3(na.getX(k), na.getY(k), na.getZ(k)); v.lerp(o, w).normalize(); na.setXYZ(k, v.x, v.y, v.z); }
    na.needsUpdate = true; }
  const land = new THREE.Mesh(g, terrain.mesh.material); land.name = '龙井局部地面（0.5 米）'; land.receiveShadow = true; grp.add(land);
  // 主地形：范围里面的顶点压到四周一格里局部地面最低处再往下 0.3 米；边上一圈不动
  const R = Math.round(mt.cell / 0.5);
  for (let jj = j0 + 1; jj < j1; jj++) for (let ii = i0 + 1; ii < i1; ii++) {
    { const c0 = ii - i0, r0 = jj - j0; if (!(cellOn[(r0 - 1) * NC + c0 - 1] && cellOn[(r0 - 1) * NC + c0] && cellOn[r0 * NC + c0 - 1] && cellOn[r0 * NC + c0])) continue; } // 四周格子都铺了细地面才压
    const ci = (ii - i0) * R, cj = (jj - j0) * R; let lo = Infinity;
    for (let b = Math.max(0, cj - R); b <= Math.min(NZ, cj + R); b++) for (let a = Math.max(0, ci - R); a <= Math.min(NX, ci + R); a++) lo = Math.min(lo, pos[3 * (b * (NX + 1) + a) + 1]);
    const k = jj * mt.nx + ii; pa.setY(k, Math.min(pa.getY(k), lo - 0.3));
  }
  pa.needsUpdate = true; recomputeTerrainNormals(geo);

  // ---- 水 ----
  const [ox, oz] = ljToW(0, 50);
  const waterMeshes = (site.userData.waters as { tris: number[] }[]).map((w, i) => { const m = water.create(w.tris, { normals: water.normals, sunDir: water.sunDir, waterColor: water.color, layer: water.layer, near: (p) => p.y < 400 && Math.hypot(p.x - ox, p.z - oz) < 450 }); m.name = `龙井水面${i}`; return m; });

  // ---- 随机树：景点一带（局部 u −40..36、v −32..132）缩成 0 ----
  const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), p = new THREE.Vector3();
  for (const vg of vegGroups) vg.traverse((o) => {
    if (!(o instanceof THREE.InstancedMesh)) return; let hit = false;
    for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); p.setFromMatrixPosition(m4); if (p.x < X0 - 60 || p.x > X1 + 60 || p.z < Z0 - 60 || p.z > Z1 + 60) continue; const [u, v] = ljToL(p.x, p.z); if (u > -40 && u < 36 && v > -32 && v < 132) { o.setMatrixAt(i, zero); hit = true; } }
    if (hit) { o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere(); }
  });
  return { group: grp, waterMeshes };
}
