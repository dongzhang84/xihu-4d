import * as THREE from 'three';
import { recomputeTerrainNormals } from '../scene/terrainNormals';
import { createTianzhu, tzGround, tzFrame, type TzSpec } from './tianzhu';
import { createTianzhuRoad, tianzhuRoadDist } from './tianzhuRoad';

/**
 * 三天竺进主地图（2026-12-05 先做下天竺，第一步只打地基，用户："下天竺还不错，你先去大图上把下天竺的地基打一下，push to main"）。设计稿 design/xiatianzhu.html。
 * 不挖山：殿、房按上坡定台面、下坡块石台基，台阶逐级落地（构件自己砌），主地形不改；只有门前溪（葛洪川）那一段水里要比地面低：
 * 照放鹤亭（fanghePlace.ts）在溪四周铺一块 0.5 米一格的局部地面（高度 = tzGround，溪里压到水下），材质用主地形的，范围里主地形顶点压到局部地面下面，边上一圈不动。
 * 溪水用西湖同一套反光水（createCanalWater，单独图层）。寺范围、溪边的随机树缩成 0。
 */
export function placeTianzhu(S: TzSpec, terrain: { mesh: THREE.Mesh; meta: { nx: number; x0: number; z0: number; cell: number } }, vegGroups: THREE.Object3D[],
  water: { normals: THREE.Texture; sunDir: THREE.Vector3; color: THREE.Color; layer: number; create: typeof import('../scene/water').createCanalWater }, opt: { foundation?: boolean; noYard?: boolean } = {}): { group: THREE.Group; waterMeshes: THREE.Mesh[] } {
  const mt = terrain.meta, geo = terrain.mesh.geometry as THREE.BufferGeometry;
  const pa = geo.getAttribute('position') as THREE.BufferAttribute, col = geo.getAttribute('color') as THREE.BufferAttribute, spl = geo.getAttribute('splat') as THREE.BufferAttribute;
  const meshY = (x: number, z: number) => { // 主地形网格两个三角形插值（画出来的地面）
    const fi = (x - mt.x0) / mt.cell, fj = (z - mt.z0) / mt.cell, i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
    const h = (ii: number, jj: number) => pa.getY(jj * mt.nx + ii);
    return a + b <= 1 ? h(i, j) + (h(i + 1, j) - h(i, j)) * a + (h(i, j + 1) - h(i, j)) * b : h(i + 1, j + 1) + (h(i, j + 1) - h(i + 1, j + 1)) * (1 - a) + (h(i + 1, j) - h(i + 1, j + 1)) * (1 - b);
  };
  const sample = (x: number, z: number, attr: THREE.BufferAttribute, c: number) => {
    const fi = (x - mt.x0) / mt.cell, fj = (z - mt.z0) / mt.cell, i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
    const at = (ii: number, jj: number) => attr.getComponent(jj * mt.nx + ii, c);
    return at(i, j) * (1 - a) * (1 - b) + at(i + 1, j) * a * (1 - b) + at(i, j + 1) * (1 - a) * b + at(i + 1, j + 1) * a * b;
  };
  const F = tzFrame(S), TG = tzGround(S, meshY);
  const grp = new THREE.Group(); grp.name = `${S.name}（主地图）`;
  const site = createTianzhu(S, meshY, undefined, opt); grp.add(site);
  const waterMeshes: THREE.Mesh[] = [];
  // ---- 溪：局部地面 + 压主地形 + 反光水 ----
  for (const w of TG.waters) {
    const e = 2.2 + 6; let X0 = 1e9, X1 = -1e9, Z0 = 1e9, Z1 = -1e9;
    for (const [s, u] of [[w.s0 - e, w.u0 - e], [w.s1 + e, w.u0 - e], [w.s1 + e, w.u1 + e], [w.s0 - e, w.u1 + e]] as [number, number][]) { const [x, z] = F.toW(s, u); X0 = Math.min(X0, x); X1 = Math.max(X1, x); Z0 = Math.min(Z0, z); Z1 = Math.max(Z1, z); }
    const i0 = Math.floor((X0 - mt.x0) / mt.cell), i1 = Math.ceil((X1 - mt.x0) / mt.cell), j0 = Math.floor((Z0 - mt.z0) / mt.cell), j1 = Math.ceil((Z1 - mt.z0) / mt.cell);
    const PX0 = mt.x0 + i0 * mt.cell, PZ0 = mt.z0 + j0 * mt.cell, NX = Math.round(((i1 - i0) * mt.cell) / 0.5), NZ = Math.round(((j1 - j0) * mt.cell) / 0.5);
    const n = (NX + 1) * (NZ + 1), pos = new Float32Array(n * 3), cc = new Float32Array(n * 3), ss = new Float32Array(n * 4);
    for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
      const k = j * (NX + 1) + i, x = PX0 + i * 0.5, z = PZ0 + j * 0.5, y = TG.ground(x, z);
      pos.set([x, y, z], 3 * k); for (let c = 0; c < 3; c++) cc[3 * k + c] = sample(x, z, col, c);
      const s0 = [0, 1, 2, 3].map((c) => sample(x, z, spl, c)), wet = Math.min(1, Math.max(0, (meshY(x, z) - y) / 0.6)); // 压下去的溪床偏泥
      for (let c = 0; c < 4; c++) ss[4 * k + c] = s0[c] * (1 - wet) + (c === 3 ? 1 : 0) * wet;
    }
    const idx = new Uint32Array(NX * NZ * 6); let t = 0;
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + 1, d = a + NX + 1, e2 = d + 1; idx[t++] = a; idx[t++] = d; idx[t++] = b; idx[t++] = b; idx[t++] = d; idx[t++] = e2; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(cc, 3)); g.setAttribute('splat', new THREE.BufferAttribute(ss, 4)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals();
    const land = new THREE.Mesh(g, terrain.mesh.material); land.name = `${w.name}局部地面（0.5 米）`; land.receiveShadow = true; grp.add(land);
    // 主地形：范围里面的顶点压到四周一格里局部地面最低处再往下 0.3 米；边上一圈不动（局部地面四边就是 meshY，接缝对得上）
    const R = Math.round(mt.cell / 0.5);
    for (let jj = j0 + 1; jj < j1; jj++) for (let ii = i0 + 1; ii < i1; ii++) {
      const ci = (ii - i0) * R, cj = (jj - j0) * R; let lo = Infinity;
      for (let b = Math.max(0, cj - R); b <= Math.min(NZ, cj + R); b++) for (let a = Math.max(0, ci - R); a <= Math.min(NX, ci + R); a++) lo = Math.min(lo, pos[3 * (b * (NX + 1) + a) + 1]);
      const k = jj * mt.nx + ii; pa.setY(k, Math.min(pa.getY(k), lo - 0.3));
    }
    pa.needsUpdate = true; recomputeTerrainNormals(geo);
    const wm = water.create(w.tris, { normals: water.normals, sunDir: water.sunDir, waterColor: water.color, layer: water.layer, near: (p) => p.y < 400 && Math.hypot(p.x - S.origin[0], p.z - S.origin[1]) < 500 });
    wm.name = `${w.name}水面`; waterMeshes.push(wm);
  }
  // ---- 随机树：寺墙一圈外扩 6 米、门前 30 米里的缩成 0 ----
  const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), p = new THREE.Vector3();
  for (const vg of vegGroups) vg.traverse((o) => {
    if (!(o instanceof THREE.InstancedMesh)) return; let hit = false;
    for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); p.setFromMatrixPosition(m4); const [s, u] = F.toL(p.x, p.z); if (s > S.path.s0 - 30 && s < S.wall.s1 + 6 && Math.abs(u) < S.wall.u + 6) { o.setMatrixAt(i, zero); hit = true; } }
    if (hit) { o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere(); }
  });
  return { group: grp, waterMeshes };
}

/** 天竺香道放进主地图：贴主地形网格（三角形插值），路两边 3 米的随机树缩成 0 */
export function placeTianzhuRoad(terrain: { mesh: THREE.Mesh; meta: { nx: number; x0: number; z0: number; cell: number } }, vegGroups: THREE.Object3D[]): THREE.Group {
  const mt = terrain.meta, pa = (terrain.mesh.geometry as THREE.BufferGeometry).getAttribute('position') as THREE.BufferAttribute;
  const meshY = (x: number, z: number) => {
    const fi = (x - mt.x0) / mt.cell, fj = (z - mt.z0) / mt.cell, i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
    const h = (ii: number, jj: number) => pa.getY(jj * mt.nx + ii);
    return a + b <= 1 ? h(i, j) + (h(i + 1, j) - h(i, j)) * a + (h(i, j + 1) - h(i, j)) * b : h(i + 1, j + 1) + (h(i, j + 1) - h(i + 1, j + 1)) * (1 - a) + (h(i + 1, j) - h(i + 1, j + 1)) * (1 - b);
  };
  const g = createTianzhuRoad(meshY);
  const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), p = new THREE.Vector3();
  for (const vg of vegGroups) vg.traverse((o) => {
    if (!(o instanceof THREE.InstancedMesh)) return; let hit = false;
    for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); p.setFromMatrixPosition(m4); if (p.x < -4400 && p.x > -5420 && p.z > 2050 && p.z < 3700 && tianzhuRoadDist(p.x, p.z) < 3) { o.setMatrixAt(i, zero); hit = true; } }
    if (hit) { o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere(); }
  });
  return g;
}
