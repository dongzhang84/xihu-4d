/**
 * 南山路（清波门—涌金门，1913 年拆城后在城基上修）和涌金闸（涌金引水河河口）。2026-12-03，数据 data/features/nanshanlu.json。
 * 南山路：西洋式碎石马路（当时还没有柏油路）[推测]，沿已拆城墙的城基线铺 8 米宽，贴地。
 * 涌金闸：涌金引水河截到碰到湖岸处（原来穿过湖湾又跑上岸），河口两座条石闸墩 + 木闸板 + 墩顶石板。
 */
import * as THREE from 'three';

type P2 = [number, number];
export interface NanshanData {
  road: { width: number; endTrim: number };
  sluice: { x: number; z: number; toward: P2; canalWidth: number };
}

/** 碎石路面贴图：灰褐底、密密的碎石点（一张 4 米） */
function gravelTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#6a655c'; g.fillRect(0, 0, 256, 256); // 比城里石板路暗一点：碎石、带泥（第一版 #8a857b 远看发白像水泥）
  let sd = 12345; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 9000; i++) {
    const v = 70 + Math.floor(r() * 70), s = 1 + r() * 2.2;
    g.fillStyle = `rgb(${v},${v - 3},${v - 9})`; g.fillRect(r() * 256, r() * 256, s, s);
  }
  for (let i = 0; i < 40; i++) { // 车辙、踩实的浅色带，淡淡的
    g.fillStyle = 'rgba(120,112,100,0.08)'; g.fillRect(0, r() * 256, 256, 6 + r() * 10);
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export function createNanshanRoad(line: P2[], d: NanshanData, groundAt: (x: number, z: number) => number): THREE.Mesh {
  // 沿线每 3 米取点；北头（线的末端，靠涌金闸）收回 endTrim 米
  const pts: P2[] = [];
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 3));
    for (let k = i === 1 ? 0 : 1; k <= n; k++) pts.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
  }
  let cut = d.road.endTrim;
  while (cut > 0 && pts.length > 2) { const a = pts[pts.length - 1], b = pts[pts.length - 2], L = Math.hypot(a[0] - b[0], a[1] - b[1]); if (L > cut) { pts[pts.length - 1] = [a[0] + ((b[0] - a[0]) * cut) / L, a[1] + ((b[1] - a[1]) * cut) / L]; cut = 0; } else { pts.pop(); cut -= L; } }
  const hw = d.road.width / 2, pos: number[] = [], uv: number[] = [];
  let s = 0;
  const L: number[][] = [], R: number[][] = [], S: number[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let dx = b[0] - a[0], dz = b[1] - a[1]; const n = Math.hypot(dx, dz) || 1; dx /= n; dz /= n;
    if (i) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    const l: P2 = [pts[i][0] - dz * hw, pts[i][1] + dx * hw], r: P2 = [pts[i][0] + dz * hw, pts[i][1] - dx * hw];
    // 路面高：两边和中线地面的最高处 + 0.12（贴地，不埋进去）
    const y = Math.max(groundAt(l[0], l[1]), groundAt(r[0], r[1]), groundAt(pts[i][0], pts[i][1])) + 0.12;
    L.push([l[0], y, l[1]]); R.push([r[0], y, r[1]]); S.push(s);
  }
  for (let i = 1; i < pts.length; i++) {
    const q = [L[i - 1], R[i - 1], R[i], L[i]], qu = [[0, S[i - 1] / 4], [d.road.width / 4, S[i - 1] / 4], [d.road.width / 4, S[i] / 4], [0, S[i] / 4]];
    for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...q[k]); uv.push(...qu[k]); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: gravelTexture(), roughness: 1, metalness: 0, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 }));
  m.name = '南山路（碎石马路）'; m.receiveShadow = true;
  return m;
}

export function createYongjinSluice(d: NanshanData, canalWater: number, stone: THREE.Material): THREE.Group {
  const grp = new THREE.Group(); grp.name = '涌金闸';
  const sl = d.sluice, dx0 = sl.toward[0] - sl.x, dz0 = sl.toward[1] - sl.z, n = Math.hypot(dx0, dz0);
  grp.position.set(sl.x, 0, sl.z);
  grp.rotation.y = Math.atan2(dx0 / n, dz0 / n); // 本地 +z 顺河往城里，x 横跨河
  const W = sl.canalWidth, top = canalWater + 1.2, bot = -1.8;
  const box = (w: number, h: number, dd: number, x: number, y0: number, z: number, m: THREE.Material, name: string) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, dd), m); b.position.set(x, y0 + h / 2, z); b.name = name; b.castShadow = true; b.receiveShadow = true; grp.add(b); return b;
  };
  for (const s of [-1, 1]) box(2.2, top - bot, 7, s * (W / 2 + 1.1), bot, -1.5, stone, '涌金闸闸墩');
  // 墩顶石板（过闸的路面）
  box(W + 4.4 + 0.4, 0.35, 3.2, 0, top, -1.5, stone, '涌金闸墩顶石板');
  // 闸槽里的木闸板：从水下到城里河面以上 0.4，关着
  const wood = new THREE.MeshStandardMaterial({ color: '#3d3027', roughness: 0.95 });
  box(W + 0.3, canalWater + 0.4 - bot, 0.22, 0, bot, -1.5, wood, '涌金闸闸板');
  for (let k = 0; k < 6; k++) box(W + 0.32, 0.03, 0.24, 0, canalWater + 0.4 - 0.35 * (k + 1), -1.5, new THREE.MeshStandardMaterial({ color: '#2a211b', roughness: 1 }), '闸板缝');
  return grp;
}
