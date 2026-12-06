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
  /** 杭州城（老房子实例在里面）：和新店屋碰着的去掉 */
  city?: THREE.Object3D;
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
  // 城里的街巷（主图 cityStreets 的 roads）：店屋占地碰到路面（半宽 + 1 米）就不放
  type Rd = { pts: [number, number][]; width: number };
  const segs: [number, number, number, number, number][] = [];
  for (const r of ((o.city?.userData.streets?.roads ?? []) as Rd[])) for (let k = 1; k < r.pts.length; k++) {
    const [ax, az] = r.pts[k - 1], [bx, bz] = r.pts[k];
    if (Math.max(ax, bx) < 500 || Math.min(ax, bx) > 1350 || Math.max(az, bz) < 0 || Math.min(az, bz) > 1050) continue;
    segs.push([ax, az, bx, bz, r.width / 2 + 1]);
  }
  const avoid = (x: number, z: number) => segs.some(([ax, az, bx, bz, w]) => { const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)); return Math.hypot(ax + dx * t - x, az + dz * t - z) < w; });
  const shops = createXinshichang(HUBIN.road, o.groundAt, { avoid: (x, z) => eastDist(x, z, H) < -9 && avoid(x, z) }); // 湖滨路本身（园东边往城 9 米内）不算
  grp.add(shops);
  if (o.city) clearOldHouses(o.city, shops);
  return grp;
}

/**
 * 和新店屋碰着的城里老房子整个去掉（2026-12-05 用户："新建的这房子……和之前老房子直接 merge 在一起了……出现这个情况你应该把老房子去掉"）。
 * 店屋占地按自己的朝向取矩形（含出檐、外廊，四周再放 0.5 米）；老房子是实例，按实例几何外框在地面上的投影查：
 * 店屋占地里每 1 米取一点，有一点落进老房子外框就算碰着。同一座院落拆在几张实例网格（墙、瓦、门、院地）里，按位置一起缩成 0。
 */
function clearOldHouses(city: THREE.Object3D, shops: THREE.Group): void {
  type Rect = { cx: number; cz: number; ux: number; uz: number; hw: number; hd: number; pts: [number, number][] };
  const rects: Rect[] = [];
  shops.updateMatrixWorld(true);
  for (const h of shops.children) {
    if (!(h instanceof THREE.Group) || h.name !== '木店屋') continue;
    const ry = h.rotation.y; h.rotation.y = 0; h.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(h); h.rotation.y = ry; h.updateMatrixWorld(true);
    const ux = Math.cos(ry), uz = -Math.sin(ry), vx = Math.sin(ry), vz = Math.cos(ry); // 局部 x、z 轴在世界里的方向（绕 y 转 ry）
    const lx = (b.min.x + b.max.x) / 2 - h.position.x, lz = (b.min.z + b.max.z) / 2 - h.position.z;
    const hw = (b.max.x - b.min.x) / 2 + 0.5, hd = (b.max.z - b.min.z) / 2 + 0.5;
    const cx = h.position.x + ux * lx + vx * lz, cz = h.position.z + uz * lx + vz * lz, pts: [number, number][] = [];
    for (let a = -hw; a <= hw + 1e-6; a += Math.min(1, hw)) for (let d = -hd; d <= hd + 1e-6; d += Math.min(1, hd)) pts.push([cx + ux * a + vx * d, cz + uz * a + vz * d]);
    rects.push({ cx, cz, ux, uz, hw, hd, pts });
  }
  if (!rects.length) return;
  const hit = new Set<string>(), keyOf = (e: ArrayLike<number>) => `${e[12].toFixed(2)},${e[14].toFixed(2)}`;
  const m4 = new THREE.Matrix4(), inv = new THREE.Matrix4(), v = new THREE.Vector3(), ims: THREE.InstancedMesh[] = [];
  city.traverse((ob) => { if (ob instanceof THREE.InstancedMesh) ims.push(ob); });
  for (const im of ims) {
    const g = im.geometry; if (!g.boundingBox) g.computeBoundingBox(); const bb = g.boundingBox!;
    const rad = Math.hypot(bb.max.x - bb.min.x, bb.max.z - bb.min.z) / 2 + Math.max(Math.abs(bb.max.x + bb.min.x), Math.abs(bb.max.z + bb.min.z)) / 2;
    for (let i = 0; i < im.count; i++) {
      im.getMatrixAt(i, m4); const e = m4.elements, x = e[12], z = e[14];
      if (x < 540 || x > 1300 || z < 40 || z > 1000) continue;
      const sc = Math.hypot(e[0], e[2]); if (sc < 1e-6) continue;
      const near = rects.filter((r) => Math.hypot(r.cx - x, r.cz - z) < Math.hypot(r.hw, r.hd) + rad * sc + 1);
      if (!near.length) continue;
      inv.copy(m4).invert();
      const on = near.some((r) => r.pts.some(([px, pz]) => { v.set(px, e[13] + 1, pz).applyMatrix4(inv); return v.x > bb.min.x && v.x < bb.max.x && v.z > bb.min.z && v.z < bb.max.z; }));
      if (on) hit.add(keyOf(e));
    }
  }
  if (!hit.size) return;
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  for (const im of ims) {
    let ch = false;
    for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, m4); if (hit.has(keyOf(m4.elements))) { im.setMatrixAt(i, zero); ch = true; } }
    if (ch) { im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); }
  }
  console.log(`湖滨店屋：去掉碰着的老房子 ${hit.size} 处`);
}
