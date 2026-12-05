import * as THREE from 'three';
import { recomputeTerrainNormals } from '../scene/terrainNormals';
import { createXiling, xilingGround, XILING, XILING_TERRACE } from './xiling';

/**
 * 西泠印社早期四座放进主地图（2026-12-04，用户审过 design/xiling.html 设计稿 7："可以了。并入3D图并merge main"）。做法同保俶塔周边（baochuPlace.ts）：
 * - 一带铺 0.5 米一格的局部地面，按世界坐标对齐主地形格线。地面就是原地形（取主地形高度），只有山腰台地是台面（只垫不挖，xilingGround）。
 * - 里面的主地形顶点压到四周一格里局部地面最低处下 0.3 米，边上一圈不动。高度没动过的地方法线照抄主地形，接缝对得上。
 * - 房子、台地、台阶一带的随机树、立体植物缩成 0。
 */
type Terrain = { mesh: THREE.Mesh; meta: { nx: number; x0: number; z0: number; cell: number } };

/** 世界坐标 (x, z) 上能不能留树：房子台基外 3 米、山腰台地外 2 米、台地前长石阶两边 2 米以内不留 */
function keepAt(x: number, z: number): boolean {
  for (const b of XILING) if (Math.abs(x - b.x) < b.hall.width / 2 + 0.6 + 3 && Math.abs(z - b.z) < b.hall.depth / 2 + 0.6 + 3) return false;
  const T = XILING_TERRACE;
  if (x > T.x0 - 3 && x < T.x1 + 3 && z > T.z0 - 3 && z < T.z1 + 3) return false;
  if (Math.abs(x + 1113) < 3 && z > T.z1 && z < T.z1 + 16) return false;
  return true;
}

export function placeXiling(terrain: Terrain, vegGroups: THREE.Object3D[]): THREE.Group {
  const mt = terrain.meta, geo = terrain.mesh.geometry as THREE.BufferGeometry;
  const pa = geo.getAttribute('position') as THREE.BufferAttribute, col = geo.getAttribute('color') as THREE.BufferAttribute, spl = geo.getAttribute('splat') as THREE.BufferAttribute;
  const sample = (x: number, z: number, attr: THREE.BufferAttribute, c: number) => {
    const fi = (x - mt.x0) / mt.cell, fj = (z - mt.z0) / mt.cell, i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
    const at = (ii: number, jj: number) => attr.getComponent(jj * mt.nx + ii, c);
    return at(i, j) * (1 - a) * (1 - b) + at(i + 1, j) * a * (1 - b) + at(i, j + 1) * (1 - a) * b + at(i + 1, j + 1) * a * b;
  };
  const dem = (x: number, z: number) => sample(x, z, pa, 1);
  const G = xilingGround(dem);

  // 局部地面范围：四座房子台基外 4 米、山腰台地外 4 米、台地前长石阶到 z + 18，对齐主地形格线
  let X0 = Infinity, X1 = -Infinity, Z0 = Infinity, Z1 = -Infinity;
  const ext = (x0: number, x1: number, z0: number, z1: number) => { X0 = Math.min(X0, x0); X1 = Math.max(X1, x1); Z0 = Math.min(Z0, z0); Z1 = Math.max(Z1, z1); };
  for (const b of XILING) { const hw = b.hall.width / 2 + 0.6 + 4, hd = b.hall.depth / 2 + 0.6 + 4; ext(b.x - hw, b.x + hw, b.z - hd, b.z + hd); }
  const T = XILING_TERRACE; ext(T.x0 - 4, T.x1 + 4, T.z0 - 4, T.z1 + 18);
  const i0 = Math.floor((X0 - mt.x0) / mt.cell), i1 = Math.ceil((X1 - mt.x0) / mt.cell);
  const j0 = Math.floor((Z0 - mt.z0) / mt.cell), j1 = Math.ceil((Z1 - mt.z0) / mt.cell);
  const WX0 = mt.x0 + i0 * mt.cell, WZ0 = mt.z0 + j0 * mt.cell, NX = (i1 - i0) * mt.cell * 2, NZ = (j1 - j0) * mt.cell * 2;

  const root = new THREE.Group(); root.name = '西泠印社（主地图）';
  const patchPos = new Float32Array((NX + 1) * (NZ + 1) * 3);
  {
    const n = (NX + 1) * (NZ + 1), cc = new Float32Array(n * 3), ss = new Float32Array(n * 4);
    for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
      const k = j * (NX + 1) + i, x = WX0 + i * 0.5, z = WZ0 + j * 0.5;
      patchPos.set([x, G(x, z), z], 3 * k);
      for (let c = 0; c < 3; c++) cc[3 * k + c] = sample(x, z, col, c);
      for (let c = 0; c < 4; c++) ss[4 * k + c] = sample(x, z, spl, c);
    }
    const idx = new Uint32Array(NX * NZ * 6); let t = 0;
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + 1, d = a + NX + 1, e = d + 1; idx[t++] = a; idx[t++] = d; idx[t++] = b; idx[t++] = b; idx[t++] = d; idx[t++] = e; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(patchPos, 3)); g.setAttribute('color', new THREE.BufferAttribute(cc, 3)); g.setAttribute('splat', new THREE.BufferAttribute(ss, 4));
    g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals();
    { // 高度没动过的地方法线照抄主地形，台面上用自己的
      const gn = g.getAttribute('normal') as THREE.BufferAttribute, mn = geo.getAttribute('normal') as THREE.BufferAttribute, v3 = new THREE.Vector3(), v4 = new THREE.Vector3();
      for (let k = 0; k < gn.count; k++) {
        const wx = patchPos[3 * k], wz = patchPos[3 * k + 2], w = THREE.MathUtils.smoothstep(Math.abs(patchPos[3 * k + 1] - dem(wx, wz)), 0.02, 0.4);
        v3.set(sample(wx, wz, mn, 0), sample(wx, wz, mn, 1), sample(wx, wz, mn, 2)).normalize().multiplyScalar(1 - w).add(v4.set(gn.getX(k), gn.getY(k), gn.getZ(k)).multiplyScalar(w)).normalize();
        gn.setXYZ(k, v3.x, v3.y, v3.z);
      }
    }
    const land = new THREE.Mesh(g, terrain.mesh.material); land.name = '西泠印社局部地面（0.5 米）'; land.receiveShadow = true; root.add(land);
  }
  root.add(createXiling(dem, G));

  // 随机树、立体植物：房子、台地、长石阶一带缩成 0
  {
    const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), p = new THREE.Vector3();
    for (const vg of vegGroups) vg.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return;
      let ch = false;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m4); p.setFromMatrixPosition(m4);
        if (p.x < X0 - 5 || p.x > X1 + 5 || p.z < Z0 - 5 || p.z > Z1 + 5) continue;
        if (!keepAt(p.x, p.z)) { o.setMatrixAt(i, zero); ch = true; }
      }
      if (ch) { o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere(); }
    });
  }
  // 主地形：范围里的顶点压到四周一格里局部地面最低处下 0.3 米（同俞楼、保俶塔周边）
  const C = mt.cell, R = Math.round(C / 0.5);
  for (let j = j0 + 1; j < j1; j++) for (let i = i0 + 1; i < i1; i++) {
    const ci = (i - i0) * R, cj = (j - j0) * R; let lo = Infinity;
    for (let b = Math.max(0, cj - R); b <= Math.min(NZ, cj + R); b++) for (let a = Math.max(0, ci - R); a <= Math.min(NX, ci + R); a++) lo = Math.min(lo, patchPos[3 * (b * (NX + 1) + a) + 1]);
    const k = j * mt.nx + i; pa.setY(k, Math.min(pa.getY(k), lo - 0.3));
  }
  pa.needsUpdate = true; recomputeTerrainNormals(geo);
  return root;
}
