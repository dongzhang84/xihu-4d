import * as THREE from 'three';
import { createSanshengshi, SSS } from './sanshengshi';

/** 主地图放三生石（2026-12-05）：贴主地形网格（地形不改）；石头、小路一带清掉植被（树、灌木实例缩成 0） */
export function placeSanshengshi(terrain: { mesh: THREE.Mesh; meta: { nx: number; x0: number; z0: number; cell: number } }, vegGroups: THREE.Object3D[]): THREE.Group {
  const mt = terrain.meta, pa = (terrain.mesh.geometry as THREE.BufferGeometry).getAttribute('position') as THREE.BufferAttribute;
  const meshY = (x: number, z: number) => { // 网格三角面上的高（和看得见的地面一致）
    const fi = (x - mt.x0) / mt.cell, fj = (z - mt.z0) / mt.cell, i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
    const h = (ii: number, jj: number) => pa.getY(jj * mt.nx + ii);
    return a + b <= 1 ? h(i, j) + (h(i + 1, j) - h(i, j)) * a + (h(i, j + 1) - h(i, j)) * b : h(i + 1, j + 1) + (h(i, j + 1) - h(i + 1, j + 1)) * (1 - a) + (h(i + 1, j) - h(i + 1, j + 1)) * (1 - b);
  };
  const g = createSanshengshi(meshY);
  const P = SSS.path, [cx, cz] = SSS.c;
  const near = (x: number, z: number) => { let d = Math.hypot(x - cx, z - cz) - 6; for (let i = 0; i + 1 < P.length; i++) { const [ax, az] = P[i], [bx, bz] = P[i + 1], vx = bx - ax, vz = bz - az, u = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz))); d = Math.min(d, Math.hypot(x - ax - u * vx, z - az - u * vz) - 2.5); } return d < 0; };
  const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), p = new THREE.Vector3();
  for (const vg of vegGroups) vg.traverse((o) => {
    if (!(o instanceof THREE.InstancedMesh)) return; let hit = false;
    for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); p.setFromMatrixPosition(m4); if (p.x < -4490 && p.x > -4740 && p.z > 2380 && p.z < 2460 && near(p.x, p.z)) { o.setMatrixAt(i, zero); hit = true; } }
    if (hit) { o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere(); }
  });
  return g;
}
