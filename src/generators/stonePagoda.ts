import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * 构件库：三潭石塔（葫芦顶球身小石塔，立在湖里）。2026-12-02 入库。
 *
 * 形制（自下而上）：圆形石座盘 → 两层束腰塔座（下层粗、带一圈雕饰带）→ 球形中空塔身，腰上一圈 5 个等距圆孔（孔有凸起的孔缘）
 * → 宝盖（扁圆盘）→ 六边小亭（每面一个小方孔）→ 第二层宝盖 → 两节葫芦 + 尖顶。
 * 依据：《亜東印画輯》"三潭印月"（1926–1927，近景正面，比例按它量）；布里斯托 Ar01-006（1908–1910）、亜細亜大観 16 106（1940）；
 * 中文维基"三潭印月"：塔高 2.5 米、露出水面 2 米，塔身球形中空、周身五个圆孔（明万历三十九年重建，清康熙三十八年又重建）。
 * 尺寸：按《亜東印画輯》照片量，露出水面 2.0 米，球身直径约 0.75 米、石座盘约 1.15 米 [推测：照片量比例]。
 *
 * 原点在湖面（y = 0）塔心；水下部分往下伸 0.5 米。
 */
export interface StonePagodaParams {
  /** 露出水面的总高（米） */
  height?: number;
  /** 球身直径 */
  sphere?: number;
  /** 圆孔个数 */
  holes?: number;
  /** 整体绕竖轴转角（三座塔孔的朝向不同） */
  turn?: number;
}

export function createStonePagoda(p: StonePagodaParams = {}, stoneMap?: THREE.Texture): THREE.Group {
  const H = p.height ?? 2.0, k = H / 2.0;
  const D = (p.sphere ?? 0.75) * (2.0 / H) * k; // 球径随总高等比
  const grp = new THREE.Group();
  // 石色：风化的青灰石，带点苔色（老照片里比水面深）
  const kk = stoneMap ? 1 / 0.092 : 1;
  const stone = new THREE.MeshStandardMaterial({
    color: stoneMap ? new THREE.Color().setRGB(0.065 * kk, 0.064 * kk, 0.058 * kk, THREE.LinearSRGBColorSpace) : '#6d6a62',
    map: stoneMap ?? null, roughness: 0.93, metalness: 0,
  });
  const dark = new THREE.MeshStandardMaterial({ color: '#0c0b0a', roughness: 1, side: THREE.DoubleSide });

  // 回转体轮廓：[半径, 高]，高从水面算（米，按总高 2.0 定，再整体乘 k）
  const R = D / 2;
  const prof: [number, number][] = [
    [0.0, -0.5], [0.5, -0.5], [0.5, -0.02], // 水下的桩座
    [0.58, -0.02], [0.58, 0.08], [0.55, 0.11], // 石座盘（外沿略收）
    [0.37, 0.11], [0.37, 0.15], [0.36, 0.15], [0.36, 0.27], [0.38, 0.29], [0.38, 0.31], // 下层塔座（有一圈雕饰带：凸棱）
    [0.3, 0.31], [0.3, 0.33], [0.27, 0.35], [0.27, 0.42], [0.31, 0.45], // 上层塔座（束腰 + 仰莲）
    [0.2, 0.45],
  ];
  // 球身：中心高 0.74，略扁
  const cy = 0.74;
  for (let i = 0; i <= 16; i++) {
    const a = -Math.PI / 2 + (i / 16) * Math.PI;
    const r = Math.cos(a) * R, y = cy + Math.sin(a) * R * 0.92;
    if (r > 0.19 || i === 0 || i === 16) prof.push([Math.max(r, 0.18), y]);
  }
  prof.push(
    [0.17, cy + R * 0.92 + 0.01], [0.33, 1.02], [0.33, 1.07], [0.15, 1.08], // 宝盖（扁圆盘）
  );
  const pts = prof.map(([r, y]) => new THREE.Vector2(r * k, y * k));
  const body = new THREE.LatheGeometry(pts, 40);
  const parts: THREE.BufferGeometry[] = [body.toNonIndexed()];

  // 六边小亭（每面一个小方孔）
  const hexH = 0.2 * k, hexR = 0.17 * k, hexY = 1.08 * k;
  const hex = new THREE.CylinderGeometry(hexR, hexR * 1.05, hexH, 6);
  hex.translate(0, hexY + hexH / 2, 0);
  parts.push(hex.toNonIndexed());
  // 第二层宝盖 + 葫芦
  const top: [number, number][] = [
    [0.0, 1.28], [0.28, 1.28], [0.28, 1.33], [0.12, 1.35], // 宝盖二
    [0.13, 1.38], [0.17, 1.46], [0.16, 1.54], [0.08, 1.6], // 葫芦下节
    [0.09, 1.62], [0.13, 1.68], [0.12, 1.76], [0.05, 1.82], // 葫芦上节
    [0.03, 1.86], [0.025, 1.95], [0.0, 2.0], // 尖顶
  ];
  parts.push(new THREE.LatheGeometry(top.map(([r, y]) => new THREE.Vector2(r * k, y * k)), 24).toNonIndexed());
  const all = mergeGeometries(parts);
  all.computeVertexNormals();
  const mesh = new THREE.Mesh(all, stone);
  grp.add(mesh);

  // 球身上 5 个圆孔：深色圆片贴在球面里一点 + 凸起的孔缘（圆环），孔缘外圈压在球面上
  const n = p.holes ?? 5;
  const holeR = R * 0.24;
  const rims: THREE.BufferGeometry[] = [], holes: THREE.BufferGeometry[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const dir = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    const disk = new THREE.CircleGeometry(holeR, 20);
    disk.applyQuaternion(q);
    disk.translate(dir.x * (R * k - 0.035), cy * k, dir.z * (R * k - 0.035));
    holes.push(disk);
    const rim = new THREE.TorusGeometry(holeR * 1.12, 0.022 * k, 6, 20);
    rim.applyQuaternion(q);
    rim.translate(dir.x * (R * k - 0.012), cy * k, dir.z * (R * k - 0.012));
    rims.push(rim.toNonIndexed());
  }
  // 六边小亭每面的小方孔
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const ap = hexR * Math.cos(Math.PI / 6);
    const dir = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
    const g = new THREE.PlaneGeometry(0.07 * k, 0.09 * k);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir));
    g.translate(dir.x * (ap + 0.012), hexY + hexH / 2, dir.z * (ap + 0.012));
    holes.push(g);
  }
  grp.add(new THREE.Mesh(mergeGeometries(rims), stone));
  grp.add(new THREE.Mesh(mergeGeometries(holes.map((g) => g.index ? g.toNonIndexed() : g)), dark));
  grp.rotation.y = p.turn ?? 0;
  grp.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  grp.userData.kind = '塔';
  return grp;
}
