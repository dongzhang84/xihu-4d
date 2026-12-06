import * as THREE from 'three';
import { createZhijiang, zhijiangGround, ZJ } from './zhijiang';
import { recomputeTerrainNormals } from '../scene/terrainNormals';

/**
 * 主地图放之江大学（2026-12-06 用户审过 design/zhijiang.html 设计稿 4："可以了。先在main 3D上打一下地基"）。
 * 第一步只打地基：校园平台、慎思堂台地（做进地形，zhijiangGround：平台里 37.5 米、外面 42 米平滑接回山势；慎思堂一带 DEM 树冠虚高，用户同意压低）、
 * 操场（泥土 + 煤渣跑道）、三栋学堂楼和六栋住宅的石台基、观象台台、所有门前台阶；不放楼和树。
 * 地形网格 12.5 米一格：格点按修正后的高度改；放东西用改完以后网格三角面上的高（和看得见的地面一致）。平台、住宅、观象台一带的随机植被缩成 0。
 */
export function placeZhijiang(terrain: { mesh: THREE.Mesh; meta: { nx: number; x0: number; z0: number; cell: number } }, vegGroups: THREE.Object3D[], opt: { foundation: boolean }): THREE.Group {
  const mt = terrain.meta, geo = terrain.mesh.geometry as THREE.BufferGeometry, pa = geo.getAttribute('position') as THREE.BufferAttribute;
  const gridY = (x: number, z: number) => { // 当前网格格点双线性（改之前的地面，含钱塘江等已做的改动）
    const fi = (x - mt.x0) / mt.cell, fj = (z - mt.z0) / mt.cell, i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j, h = (ii: number, jj: number) => pa.getY(jj * mt.nx + ii);
    return h(i, j) * (1 - a) * (1 - b) + h(i + 1, j) * a * (1 - b) + h(i, j + 1) * (1 - a) * b + h(i + 1, j + 1) * a * b;
  };
  // 范围：平台矩形四角 + 接回带 42 米 + 余量
  const F = ZJ.field, TR = ZJ.terrace, ux = Math.cos(F.rot), uz = -Math.sin(F.rot), nx = Math.sin(F.rot), nz = Math.cos(F.rot);
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const u of [TR.u0, TR.u1]) for (const v of [TR.v0, TR.v1]) { const x = F.c[0] + ux * u + nx * v, z = F.c[1] + uz * u + nz * v; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  x0 -= 60; x1 += 60; z0 -= 60; z1 += 60;
  const before = new Map<number, number>();
  const i0 = Math.max(0, Math.floor((x0 - mt.x0) / mt.cell)), i1 = Math.ceil((x1 - mt.x0) / mt.cell), j0 = Math.max(0, Math.floor((z0 - mt.z0) / mt.cell)), j1 = Math.ceil((z1 - mt.z0) / mt.cell);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) before.set(j * mt.nx + i, pa.getY(j * mt.nx + i));
  const H0 = (x: number, z: number) => { const fi = (x - mt.x0) / mt.cell, fj = (z - mt.z0) / mt.cell, i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j, h = (ii: number, jj: number) => before.get(jj * mt.nx + ii) ?? pa.getY(jj * mt.nx + ii); return h(i, j) * (1 - a) * (1 - b) + h(i + 1, j) * a * (1 - b) + h(i, j + 1) * (1 - a) * b + h(i + 1, j + 1) * a * b; };
  void gridY;
  const G = zhijiangGround(H0);
  let changed = 0;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * mt.nx + i, x = pa.getX(k), z = pa.getZ(k), y = G(x, z); if (Math.abs(y - pa.getY(k)) > 0.01) { pa.setY(k, y); changed++; } }
  if (changed) { pa.needsUpdate = true; recomputeTerrainNormals(geo); }
  const meshY = (x: number, z: number) => { // 网格三角面上的高（同 sanshengshiPlace）
    const fi = (x - mt.x0) / mt.cell, fj = (z - mt.z0) / mt.cell, i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j, h = (ii: number, jj: number) => pa.getY(jj * mt.nx + ii);
    return a + b <= 1 ? h(i, j) + (h(i + 1, j) - h(i, j)) * a + (h(i, j + 1) - h(i, j)) * b : h(i + 1, j + 1) + (h(i, j + 1) - h(i + 1, j + 1)) * (1 - a) + (h(i + 1, j) - h(i + 1, j + 1)) * (1 - b);
  };
  // 清植被：平台矩形外扩 10 米、住宅 / 观象台周围
  const inTerrace = (x: number, z: number) => { const dx = x - F.c[0], dz = z - F.c[1], u = dx * ux + dz * uz, v = dx * nx + dz * nz; return u > TR.u0 - 10 && u < TR.u1 + 10 && v > TR.v0 - 10 && v < TR.v1 + 10; };
  const nearHouse = (x: number, z: number) => ZJ.houses.some((h) => Math.hypot(x - h.c[0], z - h.c[1]) < h.w / 2 + 8) || Math.hypot(x - ZJ.observatory.c[0], z - ZJ.observatory.c[1]) < 10;
  const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), p = new THREE.Vector3();
  let hid = 0;
  for (const vg of vegGroups) vg.traverse((o) => {
    if (!(o instanceof THREE.InstancedMesh)) return; let hit = false;
    for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); p.setFromMatrixPosition(m4); if (p.x < x0 || p.x > x1 || p.z < z0 || p.z > z1) continue; if (inTerrace(p.x, p.z) || nearHouse(p.x, p.z)) { o.setMatrixAt(i, zero); hit = true; hid++; } }
    if (hit) { o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere(); }
  });
  const grp = createZhijiang(meshY, { foundation: opt.foundation, baseGround: zhijiangGround(H0, { noStep: true }) });
  grp.userData.terrainChanged = changed; grp.userData.vegHidden = hid;
  return grp;
}
