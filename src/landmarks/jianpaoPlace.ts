import * as THREE from 'three';
import { createJianpao, JP } from './jianpao';

/**
 * 坚匏别墅放进主地图（2026-12-04，用户审过 design/jianpao.html："可以了……并入3D大图，merge to main"）。
 * 不挖山（CLAUDE.md 第 16 条）：地形一点不改，房子、门楼、池子都坐在顺坡台基上（构件自己砌），所以不用铺局部地面、不压主地形。
 * 地面高按主地形网格三角形插值（和画出来的地面一致）；园里、墙外 3 米和门前的随机树缩成 0；小池水面用主地图的静水材质。
 */
export function placeJianpao(terrain: { mesh: THREE.Mesh; meta: { nx: number; x0: number; z0: number; cell: number } }, vegGroup: THREE.Object3D, calmWater: THREE.Material): THREE.Group {
  const mt = terrain.meta, pa = (terrain.mesh.geometry as THREE.BufferGeometry).getAttribute('position') as THREE.BufferAttribute;
  const meshY = (x: number, z: number) => { // 按地形网格的两个三角形插值（同 main.ts 的 meshY）
    const fi = (x - mt.x0) / mt.cell, fj = (z - mt.z0) / mt.cell, i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
    const h = (ii: number, jj: number) => pa.getY(jj * mt.nx + ii);
    return a + b <= 1 ? h(i, j) + (h(i + 1, j) - h(i, j)) * a + (h(i, j + 1) - h(i, j)) * b : h(i + 1, j + 1) + (h(i, j + 1) - h(i + 1, j + 1)) * (1 - a) + (h(i + 1, j) - h(i + 1, j + 1)) * (1 - b);
  };
  const grp = new THREE.Group(); grp.name = '坚匏别墅（主地图）';
  const jp = createJianpao(meshY); grp.add(jp);
  const P = jp.userData.pond as { x0: number; x1: number; z0: number; z1: number; water: number };
  const w = new THREE.Mesh(new THREE.PlaneGeometry(P.x1 - P.x0, P.z0 - P.z1).rotateX(-Math.PI / 2), calmWater); w.position.set((P.x0 + P.x1) / 2, P.water, (P.z0 + P.z1) / 2); w.name = '坚匏别墅小池水面'; grp.add(w);
  { // 随机树：园墙里、墙外 3 米、门前石阶一带缩成 0（只缩不删）
    const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), p = new THREE.Vector3(), todo: [THREE.InstancedMesh, number][] = [];
    vegGroup.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m4); p.setFromMatrixPosition(m4);
        if ((p.x > JP.x0 - 3 && p.x < JP.x1 + 3 && p.z > JP.z1 - 3 && p.z < JP.z0 + 5) || (Math.abs(p.x - JP.gate.x) < 8 && p.z >= JP.z0 + 5 && p.z < JP.z0 + 16)) todo.push([o, i]); // 门前 11 米内也清（挡门楼）
      }
    });
    for (const [o, i] of todo) { o.setMatrixAt(i, zero); o.instanceMatrix.needsUpdate = true; }
    vegGroup.traverse((o) => { if (o instanceof THREE.InstancedMesh) o.computeBoundingSphere(); });
  }
  return grp;
}
