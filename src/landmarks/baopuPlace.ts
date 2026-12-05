import * as THREE from 'three';
import { createBaopu, baopuNear } from './baopu';

/**
 * 抱朴道院进主地图——第一步只打地基（2026-12-05 用户："开始在main 3D打地基，我看一下"）。设计稿 design/baopu.html 设计稿 3。
 * 不挖山（CLAUDE.md 第 16 条）：主地形一点不改，石板路贴地，山门条石台基、六亭和院内房子的块石台基、顺坡石阶（slopeSteps）、初阳台石台、玉清宫台基都按上坡定台面、下坡砌高。
 * 地面高按主地形网格三角形插值（同 jianpaoPlace）；道院、路边、台基一带的随机树缩成 0（只缩不删）。
 */
export function placeBaopu(terrain: { mesh: THREE.Mesh; meta: { nx: number; x0: number; z0: number; cell: number } }, vegGroups: THREE.Object3D[]): THREE.Group {
  const mt = terrain.meta, pa = (terrain.mesh.geometry as THREE.BufferGeometry).getAttribute('position') as THREE.BufferAttribute;
  const meshY = (x: number, z: number) => {
    const fi = (x - mt.x0) / mt.cell, fj = (z - mt.z0) / mt.cell, i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
    const h = (ii: number, jj: number) => pa.getY(jj * mt.nx + ii);
    return a + b <= 1 ? h(i, j) + (h(i + 1, j) - h(i, j)) * a + (h(i, j + 1) - h(i, j)) * b : h(i + 1, j + 1) + (h(i, j + 1) - h(i + 1, j + 1)) * (1 - a) + (h(i + 1, j) - h(i + 1, j + 1)) * (1 - b);
  };
  const grp = new THREE.Group(); grp.name = '抱朴道院（主地图，地基）';
  grp.add(createBaopu(meshY, undefined, { foundation: true }));
  const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), p = new THREE.Vector3();
  for (const g of vegGroups) g.traverse((o) => {
    if (!(o instanceof THREE.InstancedMesh)) return;
    let hit = false;
    for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); p.setFromMatrixPosition(m4); if (baopuNear(p.x, p.z)) { o.setMatrixAt(i, zero); hit = true; } }
    if (hit) { o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere(); }
  });
  return grp;
}
