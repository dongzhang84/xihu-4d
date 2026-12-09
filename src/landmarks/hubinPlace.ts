import * as THREE from 'three';
import { runSteps, runStepsSliced } from '../scene/steps';
import { createHubinPark, hubinLines, HUBIN } from './hubinPark';
import { createXinshichang } from '../design/hubinBackdrop';
import { recomputeTerrainNormals } from '../scene/terrainNormals';
import { downRayIndex } from '../geo/downRay';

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

type HubinOpts = {
  heightAt: (x: number, z: number) => number;
  groundAt: (x: number, z: number) => number;
  terrainMesh: THREE.Mesh; vegGroups: THREE.Object3D[];
  /** 杭州城（老房子实例在里面）：和新店屋碰着的去掉 */
  city?: THREE.Object3D;
};
export function placeHubinPark(o: HubinOpts): THREE.Group { return runSteps(hubinSteps(o)); }
/** 分段生成（后台补时传 streamSlice，2026-12-08 Part XI：普通电脑模拟上湖滨公园一口气 1.5 秒）。结果和 placeHubinPark 一样 */
export function placeHubinParkSliced(o: HubinOpts, slice?: () => Promise<void>): Promise<THREE.Group> { return runStepsSliced(hubinSteps(o), slice); }
function* hubinSteps(o: HubinOpts): Generator<void, THREE.Group, void> {
  const H = o.heightAt;
  // 压地形
  const tg = o.terrainMesh.geometry as THREE.BufferGeometry, pa = tg.getAttribute('position') as THREE.BufferAttribute;
  let changed = 0;
  for (let k = 0; k < pa.count; k++) {
    const x = pa.getX(k), z = pa.getZ(k);
    if (x < 560 || x > 1200 || z < HUBIN.z0 || z > HUBIN.z1) continue; // 和草坪南北对齐（多压 4 米，南头草坪角外露出压下去的地形）
    const d = sideOf(x, z, H);
    if (d === null) { // 路下（园东边往城里一格内）：压到路面以下，不然跨园边的地形三角斜着冒出路边、草坪边
      if (eastDist(x, z, H) > -13 && pa.getY(k) > o.groundAt(x, z) - 0.25) { pa.setY(k, o.groundAt(x, z) - 0.25); changed++; }
      continue;
    }
    if (d > -14 && d < 40 && pa.getY(k) > -1.6) { pa.setY(k, -1.6); changed++; } // 岸上 14 米内也压到水下（草坪底下）：只压到 1.0 的话跨驳岸的三角在驳岸外两三米才没进水，露出绿三角（用户 12-05）
    else if (d <= -2 && pa.getY(k) > 1.0) { pa.setY(k, 1.0); changed++; } // 园里地形压到草坪底下（草坪最低是岸顶 + 0.15 = 1.1；主图地形比设计页高，路边冒出来一块）
  }
  if (changed) { pa.needsUpdate = true; recomputeTerrainNormals(tg); }
  yield;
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
  yield;
  const grp = new THREE.Group(); grp.name = '湖滨公园（主地图）';
  if (o.city) grp.add(roadEdgeStrip(o.city, H));
  yield;
  // 城内地面网格（新市场一直铺到湖边）在园里去掉：有几处和草坪同高，从草坪里冒出浅色三角（用户 12-05）。有一个顶点进园 0.3 米以上的三角都去掉
  const cg = o.city?.getObjectByName('城内地面') as THREE.Mesh | undefined;
  if (cg) {
    const gg = cg.geometry as THREE.BufferGeometry, gp = gg.getAttribute('position') as THREE.BufferAttribute, gi = gg.getIndex();
    const inPark = (v: number) => { const x = gp.getX(v), z = gp.getZ(v); return x > 540 && x < 1250 && z > HUBIN.z0 - 4 && z < HUBIN.z1 + 4 && eastDist(x, z, H) > 0.3; };
    if (gi) { const keep: number[] = []; for (let t = 0; t < gi.count; t += 3) { const a = gi.getX(t), b = gi.getX(t + 1), c = gi.getX(t + 2); if (!(inPark(a) || inPark(b) || inPark(c))) keep.push(a, b, c); } gg.setIndex(keep); }
    else { for (let t = 0; t < gp.count; t += 3) if (inPark(t) || inPark(t + 1) || inPark(t + 2)) for (let q = 1; q < 3; q++) gp.setXYZ(t + q, gp.getX(t), gp.getY(t), gp.getZ(t)); gp.needsUpdate = true; }
  }
  yield;
  grp.add(createHubinPark(o.groundAt, H));
  yield;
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
  yield;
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

/**
 * 湖滨路城一侧补一条地面带（2026-12-05 用户："把路的边缘……明显人工的绿色三角形去掉"）：
 * 路下地形压低以后，城内地面网格的锯齿边和路边之间露出地形（浅绿）。从路的城一侧边往城里 8 米铺一条，
 * 高度 = 往下打到城内地面的高 − 6 厘米（有地面的地方藏在底下，缝里露出来补上），颜色取打到的那一点的地面色。
 */
function roadEdgeStrip(city: THREE.Object3D, H: (x: number, z: number) => number): THREE.Mesh {
  const ground = city.getObjectByName('城内地面') as THREE.Mesh | undefined, L = lines(H);
  const gRay = ground ? downRayIndex(ground) : null; // 2026-12-06 提速：分桶索引，结果和 three.js 射线逐位相同（geo/downRay.ts）
  const gCol = ground?.geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
  let lastY = 2, lastC: [number, number, number] = [0.45, 0.47, 0.32];
  const sample = (x: number, z: number): [number, [number, number, number]] => {
    if (ground) {
      const h = gRay!.first(x, z, 200);
      if (h && h.face) { lastY = h.point.y; if (gCol) lastC = [gCol.getX(h.face.a), gCol.getY(h.face.a), gCol.getZ(h.face.a)]; }
    }
    return [lastY - 0.06, lastC];
  };
  const W = [-9.6, -11.5, -13.5, -15.5, -17.5], pos: number[] = [], col: number[] = [], uv: number[] = [], idx: number[] = [];
  const n = L.east.length, m = W.length;
  for (let i = 0; i < n; i++) {
    const [ex, ez] = L.east[i], [nx, nz] = L.nrm[i];
    const row = W.map((w) => [ex + nx * w, ez + nz * w] as [number, number]);
    const smp = [...row].reverse().map(([x, z]) => sample(x, z)).reverse(); // 从城里往路边取：缝里打不到地面，就用城里那一点的高和色
    row.forEach(([x, z], k) => { pos.push(x, smp[k][0], z); col.push(...smp[k][1]); uv.push(x / 4, z / 4); });
  }
  for (let i = 0; i + 1 < n; i++) for (let k = 0; k + 1 < m; k++) { const a = i * m + k, b = a + 1, c = a + m, d = c + 1; idx.push(a, b, c, b, d, c); }
  // 绕向：第一个三角朝下就整体翻过来（共用城内地面的材质，不改它的 side）
  const p0 = new THREE.Vector3(...pos.slice(idx[0] * 3, idx[0] * 3 + 3)), p1 = new THREE.Vector3(...pos.slice(idx[1] * 3, idx[1] * 3 + 3)), p2 = new THREE.Vector3(...pos.slice(idx[2] * 3, idx[2] * 3 + 3));
  if (p1.sub(p0).cross(p2.sub(p0)).y < 0) for (let t = 0; t < idx.length; t += 3) { const q = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = q; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(idx);
  const mesh = new THREE.Mesh(g, ground ? ground.material : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  mesh.name = '湖滨路城侧补地'; mesh.receiveShadow = true; mesh.userData.noCastShadow = true;
  return mesh;
}
