import * as THREE from 'three';
import { recomputeTerrainNormals } from '../scene/terrainNormals';
import { createYuqian, yuqianGround, yqWorld, yqLocal } from './yuqian';

/**
 * 于谦墓放进主地图（2026-12-04，用户审过 design/yuqian.html 设计稿 2："可以了。加入3D图，并入main，并且加入design"）。做法同西泠印社（xilingPlace.ts）：
 * - 一带铺 0.5 米一格的局部地面，按世界坐标对齐主地形格线。高度用 yuqianGround：墓园平地、四周缓坡，缓坡外就是主地形本身，接缝对得上。
 *   范围包住缓坡（墓园后 18 米、两侧 18 米）和整条墓道小路（到墓门外 70 米），小路不会落到主地形的大三角上。
 * - 里面的主地形顶点压到四周一格里局部地面最低处下 0.3 米，边上一圈不动。高度没动过的地方法线照抄主地形。
 * - 墓园、缓坡、墓道一带的随机树、立体植物缩成 0。
 */
type Terrain = { mesh: THREE.Mesh; meta: { nx: number; x0: number; z0: number; cell: number } };
const PATCH = { s0: -40, s1: 88, t: 42 }; // 本地范围（墓园 s −20…15.5、t ±23，加缓坡；墓道到 s 84）

/** 能不能留随机树：墓园和缓坡里、墓道两边 4 米、石像生一带不留 */
function keepAt(x: number, z: number): boolean {
  const [s, t] = yqLocal(x, z);
  if (s > -26 && s < 20 && Math.abs(t) < 28) return false;
  if (s >= 20 && s < 86 && Math.abs(t) < 4) return false;
  if (s >= 15 && s < 46 && Math.abs(t) < 9) return false;
  return true;
}

export function placeYuqian(terrain: Terrain, vegGroups: THREE.Object3D[]): THREE.Group {
  const mt = terrain.meta, geo = terrain.mesh.geometry as THREE.BufferGeometry;
  const pa = geo.getAttribute('position') as THREE.BufferAttribute, col = geo.getAttribute('color') as THREE.BufferAttribute, spl = geo.getAttribute('splat') as THREE.BufferAttribute;
  const sample = (x: number, z: number, attr: THREE.BufferAttribute, c: number) => {
    const fi = (x - mt.x0) / mt.cell, fj = (z - mt.z0) / mt.cell, i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
    const at = (ii: number, jj: number) => attr.getComponent(jj * mt.nx + ii, c);
    return at(i, j) * (1 - a) * (1 - b) + at(i + 1, j) * a * (1 - b) + at(i, j + 1) * (1 - a) * b + at(i + 1, j + 1) * a * b;
  };
  const dem = (x: number, z: number) => sample(x, z, pa, 1);
  const G = yuqianGround(dem);

  // 局部地面范围：本地矩形四角的世界包围盒，对齐主地形格线
  let X0 = Infinity, X1 = -Infinity, Z0 = Infinity, Z1 = -Infinity;
  for (const s of [PATCH.s0, PATCH.s1]) for (const t of [-PATCH.t, PATCH.t]) { const [x, z] = yqWorld(s, t); X0 = Math.min(X0, x); X1 = Math.max(X1, x); Z0 = Math.min(Z0, z); Z1 = Math.max(Z1, z); }
  const i0 = Math.floor((X0 - mt.x0) / mt.cell), i1 = Math.ceil((X1 - mt.x0) / mt.cell);
  const j0 = Math.floor((Z0 - mt.z0) / mt.cell), j1 = Math.ceil((Z1 - mt.z0) / mt.cell);
  const WX0 = mt.x0 + i0 * mt.cell, WZ0 = mt.z0 + j0 * mt.cell, NX = (i1 - i0) * mt.cell * 2, NZ = (j1 - j0) * mt.cell * 2;

  const root = new THREE.Group(); root.name = '于谦墓（主地图）';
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
    { // 高度没动过的地方法线照抄主地形，整过的地方用自己的
      const gn = g.getAttribute('normal') as THREE.BufferAttribute, mn = geo.getAttribute('normal') as THREE.BufferAttribute, v3 = new THREE.Vector3(), v4 = new THREE.Vector3();
      for (let k = 0; k < gn.count; k++) {
        const wx = patchPos[3 * k], wz = patchPos[3 * k + 2], w = THREE.MathUtils.smoothstep(Math.abs(patchPos[3 * k + 1] - dem(wx, wz)), 0.02, 0.4);
        v3.set(sample(wx, wz, mn, 0), sample(wx, wz, mn, 1), sample(wx, wz, mn, 2)).normalize().multiplyScalar(1 - w).add(v4.set(gn.getX(k), gn.getY(k), gn.getZ(k)).multiplyScalar(w)).normalize();
        gn.setXYZ(k, v3.x, v3.y, v3.z);
      }
    }
    const land = new THREE.Mesh(g, terrain.mesh.material); land.name = '于谦墓局部地面（0.5 米）'; land.receiveShadow = true; root.add(land);
  }
  root.add(createYuqian(dem, G));

  // 随机树、立体植物：墓园、缓坡、墓道一带缩成 0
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
  // 主地形：范围里的顶点压到四周一格里局部地面最低处下 0.3 米（同西泠印社、保俶塔周边）
  const R = Math.round(mt.cell / 0.5);
  for (let j = j0 + 1; j < j1; j++) for (let i = i0 + 1; i < i1; i++) {
    const ci = (i - i0) * R, cj = (j - j0) * R; let lo = Infinity;
    for (let b = Math.max(0, cj - R); b <= Math.min(NZ, cj + R); b++) for (let a = Math.max(0, ci - R); a <= Math.min(NX, ci + R); a++) lo = Math.min(lo, patchPos[3 * (b * (NX + 1) + a) + 1]);
    const k = j * mt.nx + i; pa.setY(k, Math.min(pa.getY(k), lo - 0.3));
  }
  pa.needsUpdate = true; recomputeTerrainNormals(geo);
  return root;
}
