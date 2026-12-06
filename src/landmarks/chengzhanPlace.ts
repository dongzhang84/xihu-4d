import * as THREE from 'three';
import { createChengzhan, createChengzhanSquare } from './chengzhan';
import { recomputeTerrainNormals } from '../scene/terrainNormals';

/**
 * 城站进主地图（2026-12-06 用户审过 design/chengzhan.html 设计稿 1："你现在在杭州城里面找到正确的位置，先把这个地基打好，包括铁路后面的位置都找对"）。
 * 第一步只打地基：站前土广场、花坛绿篱圈、站房石台基和门前石阶、两座站台、两股道床（道砟、枕木、钢轨）。设计稿自带的城墙、贴沙河不放（主地图有）。考据 docs/research/城站.md "主地图位置"。
 *
 * 位置（[推测]，误差约 ±25 米）：1910 年的正线就是今天杭州站的 1 道。
 * - 1937 二万分一图按贴沙河就地配准（今天 OSM 的贴沙河定方向和横向、清泰街定纵向，比例 0.85 米/像素）：图上的铁路（黑白相间线）和今天 OSM 的"杭州站1道"
 *   几乎重合（都是北偏东约 30°，铁路一百年没挪），图上"杭州站"的站符号落在 1 道上约 (3100, 1510)。叠图 design/城站/主地图-地基-1937叠图.jpg。
 * - 所以：站房后第一股道（局部 z −14.2）压在今天 1 道上 z 1515 处 (3071, 1515)，站房中心往城里退 14.2 米 → (3057.5, 1510.7)，清泰门沿城墙往南约 350 米。
 * - 主地图的城墙线（老地图_2 描的，可信度"中"）在这一段比 1937 图上的城墙偏东约 20 米、偏正约 10°，所以站房中心离主地图城墙线 102 米、正线 88 米（1937 图上量 57–65 米）。
 * - 今天"杭州站"整片的点 (2997, 1652) 是 1999 年扩建后站场的中心，不是 1910 年的站房；1915 日本铁道院图：城里房子到铁路为止，铁路和城墙之间是空地。
 * 朝向：长边顺主地图里这一段城墙（东南墙 (3183.5, 1444.6) → (3074.1, 1784.9)，北偏东约 18°），不照老图和今天铁路的 30°（会和墙、贴沙河岔开）。正面朝城里（西偏北）。
 * 局部 → 世界：局部 +z（正面）= 世界 (−0.952, −0.306)，局部 +x = 世界 (−0.306, 0.952)（往南偏西）。
 *
 * 让地：站房 + 广场（局部 |x| ≤ 36、z −8..49，广场 64 × 38 外各留 4 米）；铁路带（|x| ≤ 172、z ≤ −5，一直到城墙）——1915、1937 图上铁路和城墙之间都是空地。
 * 铁轨这一步只铺站台前后一段（站台 260 米、道床两头各多 40 米）；全线（清泰门北豁口进城、沿墙里往南、望江门南出城）以后再做。
 */
const WALL_A: [number, number] = [3183.5, 1444.6], WALL_B: [number, number] = [3074.1, 1784.9];
const U = (() => { const dx = WALL_B[0] - WALL_A[0], dz = WALL_B[1] - WALL_A[1], l = Math.hypot(dx, dz); return [dx / l, dz / l] as [number, number]; })(); // 沿墙往南
const N: [number, number] = [-U[1], U[0]]; // 法线：(−0.952, −0.306)，朝城里
/** 站房中心（局部原点） */
// 12-06 第二版：用户给 1930 年代地图（城站—两股铁轨—城墙—贴沙河，铁轨紧贴城墙里侧），"这个铁路非常非常近啊"——
// 整组顺法线往城墙平移 61.9 米：(3057.5, 1510.7) → (3116.4, 1529.6)。外侧股道离主地图城墙中线 12–16.7 米（墙底厚 7 米 → 离里皮 8.5–13 米），站房中心离墙线 40 米。
// 1915 日本铁道院图、1923《浙江省城全图》也画铁路沿墙里侧走。上一版压在今天 1 道上：今天站场是拆墙后往东扩的，1 道不等于 1910 年的正线
export const CZ_ORIGIN: [number, number] = [3116.4, 1529.6];
/** 组的 rotation.y：局部 +z → 世界 N */
export const CZ_ROT = Math.atan2(N[0], N[1]);
export const czToW = (lx: number, lz: number): [number, number] => { const c = Math.cos(CZ_ROT), s = Math.sin(CZ_ROT); return [CZ_ORIGIN[0] + lx * c + lz * s, CZ_ORIGIN[1] - lx * s + lz * c]; };
export const czToL = (x: number, z: number): [number, number] => { const c = Math.cos(CZ_ROT), s = Math.sin(CZ_ROT), dx = x - CZ_ORIGIN[0], dz = z - CZ_ORIGIN[1]; return [dx * c - dz * s, dx * s + dz * c]; };

/** 站房 + 广场、铁路带（局部坐标，外放 m 米） */
export function inChengzhan(x: number, z: number, m = 0): boolean {
  const [lx, lz] = czToL(x, z);
  if (Math.abs(lx) <= 36 + m && lz >= -8 - m && lz <= 49 + m) return true;
  return Math.abs(lx) <= 172 + m && lz <= -5 + m && lz >= -150;
}
/** 城里院落让开（给 createCity 的 reserve） */
export function chengzhanReserve(): { box: [number, number, number, number]; at: (x: number, z: number) => boolean } {
  const pts = [[-175, 50], [175, 50], [175, -150], [-175, -150]].map(([a, b]) => czToW(a, b));
  const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
  return { box: [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)], at: (x, z) => inChengzhan(x, z, 1) };
}

/**
 * 高度：城内地面（G′ + 0.12）在这一带 1.95–2.3 米，只有站房、广场东半边到站台一块鼓到 3.6 米（Copernicus DEM 是地表模型，今天杭州站的站房、雨棚算进了地形）。
 * 取站房广场一带 30% 分位当平（Y0，局部 y = 0）；鼓起的那块把城内地面、主地形顶点压到平下面（不是挖山：平地上今天房子的假鼓包）。
 * 广场按 1 米格铺，贴着压过以后的城内地面走（低处跟地面、高处被压平），比地面高 6 厘米。
 */
export function placeChengzhan(o: { groundAt: (x: number, z: number) => number; city: THREE.Object3D; terrainMesh: THREE.Mesh; foundation?: boolean; noTrack?: boolean }): THREE.Group {
  const G = (lx: number, lz: number) => { const [x, z] = czToW(lx, lz); return o.groundAt(x, z) + 0.12; };
  const ys: number[] = [];
  for (let lz = -13; lz <= 46; lz += 3) for (let lx = -34; lx <= 34; lx += 3) ys.push(G(lx, lz));
  ys.sort((a, b) => a - b);
  const Y0 = ys[Math.floor(ys.length * 0.3)];
  const press = (x: number, z: number) => inChengzhan(x, z, 6);
  // 城内地面压到 Y0 − 0.04 以下；主地形压到 Y0 − 0.4 以下（不从城内地面下面冒上来）
  let nc = 0, nt = 0;
  o.city.traverse((m) => { if (!(m instanceof THREE.Mesh) || m.name !== '城内地面') return; const pa = m.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let k = 0; k < pa.count; k++) { const x = pa.getX(k), z = pa.getZ(k), y = pa.getY(k); if (y > Y0 - 0.04 && press(x, z)) { pa.setY(k, Y0 - 0.04); nc++; } }
    if (nc) { pa.needsUpdate = true; m.geometry.computeBoundingSphere(); } });
  { const geo = o.terrainMesh.geometry as THREE.BufferGeometry, pa = geo.getAttribute('position') as THREE.BufferAttribute;
    for (let k = 0; k < pa.count; k++) { const x = pa.getX(k), z = pa.getZ(k), y = pa.getY(k); if (y > Y0 - 0.4 && press(x, z)) { pa.setY(k, Y0 - 0.4); nt++; } }
    if (nt) { pa.needsUpdate = true; recomputeTerrainNormals(geo); geo.computeBoundingSphere(); } }
  console.log('[城站] 地面 ' + JSON.stringify({ 分位: [ys[0].toFixed(2), Y0.toFixed(2), ys[ys.length - 1].toFixed(2)], 压城内地面: nc, 压主地形: nt }));
  // 压过以后的城内地面高（局部 y）：广场贴着它
  const GL = (lx: number, lz: number) => Math.min(G(lx, lz), Y0 - 0.04) - Y0;

  const grp = new THREE.Group(); grp.name = o.foundation === false ? '城站' : '城站（地基）';
  const site = createChengzhan({ foundation: o.foundation !== false, noWall: true, noTrack: o.noTrack });
  grp.add(site);
  { // 站前土广场：1 米格，局部 x −32..32、z 7.4..45，挖掉花坛圈（半径 7.6）
    const mat = createChengzhanSquare().material as THREE.Material;
    const pos: number[] = [], uv: number[] = [];
    const inSq = (x: number, z: number) => Math.hypot(x + 8, z - 24) > 7.6;
    for (let z = 7.4; z < 45 - 1e-6; z += 1) for (let x = -32; x < 32 - 1e-6; x += 1) {
      const z1 = Math.min(45, z + 1), x1 = Math.min(32, x + 1);
      if (!inSq(x + 0.5, z + 0.5)) continue;
      const q = [[x, z], [x1, z], [x1, z1], [x, z1]].map(([a, b]) => [a, GL(a, b) + 0.06, b]);
      for (const i of [0, 2, 1, 0, 3, 2]) { pos.push(...q[i]); uv.push(q[i][0] / 6, q[i][2] / 6); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
    const sq = new THREE.Mesh(g, mat); sq.name = '站前土广场'; sq.receiveShadow = true; site.add(sq);
  }
  { // 花坛里的草
    const g = new THREE.CircleGeometry(7.7, 40).rotateX(-Math.PI / 2).translate(-8, GL(-8, 24) + 0.08, 24);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#6f7d55', roughness: 1 })); m.name = '花坛草地'; m.receiveShadow = true; site.add(m);
  }
  grp.position.set(CZ_ORIGIN[0], Y0, CZ_ORIGIN[1]); grp.rotation.y = CZ_ROT;
  grp.userData.Y0 = Y0;
  return grp;
}
