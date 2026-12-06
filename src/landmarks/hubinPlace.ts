import * as THREE from 'three';
import { createHubinPark, hubinLines, HUBIN } from './hubinPark';
import { createXinshichang } from '../design/hubinBackdrop';
import { recomputeTerrainNormals } from '../scene/terrainNormals';

/**
 * 主地图放湖滨公园（一至五公园，约 1915；2026-12-05 用户审过 design/hubinpark.html："可以了，加到 3D 原图上面去，然后 merge to main"）。
 * 这一段湖岸不走主图的“湖岸平滑”（main.ts 里 exclude 掉 `inHubinPark`），公园自己砌条石驳岸和矮墙：
 *  - 驳岸往湖里一侧 40 米内、往园里 2 米内的地形格点压到水下 1.6 米（同设计页 landH；湖边平地，不是山上）；园里其余格点压到 1.0（草坪底下）；
 *  - 园里（路边到湖里 40 米）的随机植被缩成 0，公园自己种树；
 *  - 路东沿湖滨路一排木店屋（设计页定稿的 createShophouse），朝湖。
 */
export function inHubinPark(x: number, z: number, H: (x: number, z: number) => number): boolean {
  return z > HUBIN.z0 - 4 && z < HUBIN.z1 + 4 && sideOf(x, z, H) !== null;
}

/** 主地图城里留出来的地方（cityHouses 的 reserve）：园里，加路东 22 米（店屋一排，离路中 14.5–24.5 米） */
export function hubinReserve(H: (x: number, z: number) => number): { box: [number, number, number, number]; at: (x: number, z: number) => boolean } {
  return { box: [560, 1200, HUBIN.z0 - 6, HUBIN.z1 + 6], at: (x, z) => {
    if (z < HUBIN.z0 - 6 || z > HUBIN.z1 + 6) return false;
    const L = lines(H), i = Math.max(0, Math.min(L.east.length - 1, Math.round((z - HUBIN.z0) / 3))), [ex, ez] = L.east[i], [nx, nz] = L.nrm[i];
    return (x - ex) * nx + (z - ez) * nz > -22;
  } };
}

let LN: ReturnType<typeof hubinLines> | null = null;
const lines = (H: (x: number, z: number) => number) => (LN ??= hubinLines(H));
/** 离园东边（湖滨路临湖边）多远，> 0 在园里 */
function eastDist(x: number, z: number, H: (x: number, z: number) => number): number {
  const L = lines(H), i = Math.max(0, Math.min(L.east.length - 1, Math.round((z - HUBIN.z0) / 3))), [ex, ez] = L.east[i], [nx, nz] = L.nrm[i];
  return (x - ex) * nx + (z - ez) * nz;
}
/** 点在园这一段：返回离驳岸的距离（> 0 往湖里），不在路西就 null */
function sideOf(x: number, z: number, H: (x: number, z: number) => number): number | null {
  const L = lines(H), i = Math.max(0, Math.min(L.shore.length - 1, Math.round((z - HUBIN.z0) / 3)));
  const [sx, sz] = L.shore[i], [ex, ez] = L.east[i], [nx, nz] = L.nrm[i];
  if ((x - ex) * nx + (z - ez) * nz < 0) return null; // 路东（城一侧）
  return (x - sx) * nx + (z - sz) * nz;
}

export function placeHubinPark(o: {
  heightAt: (x: number, z: number) => number;
  groundAt: (x: number, z: number) => number;
  terrainMesh: THREE.Mesh; vegGroups: THREE.Object3D[];
}): THREE.Group {
  const H = o.heightAt;
  // 压地形
  const tg = o.terrainMesh.geometry as THREE.BufferGeometry, pa = tg.getAttribute('position') as THREE.BufferAttribute;
  let changed = 0;
  for (let k = 0; k < pa.count; k++) {
    const x = pa.getX(k), z = pa.getZ(k);
    if (x < 560 || x > 1200 || z < HUBIN.z0 - 4 || z > HUBIN.z1 + 4) continue;
    const d = sideOf(x, z, H);
    if (d === null) { // 路下（园东边往城里一格内）：压到路面以下，不然跨园边的地形三角斜着冒出路边、草坪边
      if (eastDist(x, z, H) > -13 && pa.getY(k) > o.groundAt(x, z) - 0.25) { pa.setY(k, o.groundAt(x, z) - 0.25); changed++; }
      continue;
    }
    if (d > -2 && d < 40 && pa.getY(k) > -1.6) { pa.setY(k, -1.6); changed++; }
    else if (d <= -2 && pa.getY(k) > 1.0) { pa.setY(k, 1.0); changed++; } // 园里地形压到草坪底下（草坪最低是岸顶 + 0.15 = 1.1；主图地形比设计页高，路边冒出来一块）
  }
  if (changed) { pa.needsUpdate = true; recomputeTerrainNormals(tg); }
  // 清植被
  const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), p = new THREE.Vector3();
  for (const vg of o.vegGroups) vg.traverse((ob) => {
    if (!(ob instanceof THREE.InstancedMesh)) return; let hit = false;
    for (let i = 0; i < ob.count; i++) {
      ob.getMatrixAt(i, m4); p.setFromMatrixPosition(m4);
      if (p.x < 560 || p.x > 1200 || p.z < HUBIN.z0 - 6 || p.z > HUBIN.z1 + 6) continue;
      const d = sideOf(p.x, p.z, H); if (d !== null && d < 45) { ob.setMatrixAt(i, zero); hit = true; }
    }
    if (hit) { ob.instanceMatrix.needsUpdate = true; ob.computeBoundingSphere(); }
  });
  const grp = new THREE.Group(); grp.name = '湖滨公园（主地图）';
  grp.add(createHubinPark(o.groundAt, H));
  grp.add(createXinshichang(HUBIN.road, o.groundAt));
  return grp;
}
