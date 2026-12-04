import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHall, type HallParams } from '../generators/hall';
import { createGableHouse, type GableHouseParams } from '../generators/gableHouse';
import { createGardenWall } from '../generators/gardenWall';
import { buildTree, SHAPES } from '../generators/tree';
import { leafMaterial } from '../scene/vegetation';
import { createStonePath } from '../generators/stonePath';

/**
 * 白云庵（漪园，1915）设计稿（2026-12-03，待审）：临水门楼、门前木码头、沿水花窗白墙、院里大殿、月下老人祠、寮房、楼、古树。
 * 本地坐标：X 沿岸（门楼 X=0），Z 往岸里（水在 Z<0），y = 0 是水面。参数 data/features/baiyunan.json，依据布里斯托 Ar01-026。
 */
export interface BaiyunanData {
  waterEdge: { z: number; x0: number; x1: number; landY: number };
  gate: { x: number; z: number; hall: HallParams };
  wingWalls: { path: [number, number][]; height: number }[];
  lakeWall: { path: [number, number][]; height: number; windows: number; windowSize: number; windowY: number };
  enclosure: { path: [number, number][]; height: number };
  pier: { x: number; z: number; width: number; depth: number; deckY: number };
  halls: { name: string; x: number; z: number; rot: number; hall?: HallParams; house?: GableHouseParams }[];
  trees: { x: number; z: number; shape: string; h: number }[];
  paths?: { width: number; lines: [number, number][][] };
  boat?: { x: number; z: number; rot: number; length: number; width: number };
}

/** 花窗：浅色石框，里面深色底、浅色方格冰纹 */
function flowerWindowTexture(): THREE.CanvasTexture {
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.fillStyle = '#cfcabd'; g.fillRect(0, 0, S, S); // 石框
  g.fillStyle = '#2a2723'; g.fillRect(14, 14, S - 28, S - 28); // 镂空后面的暗
  g.strokeStyle = '#d8d3c6'; g.lineWidth = 5;
  for (let k = 14 + 20; k < S - 14; k += 20) { g.beginPath(); g.moveTo(k, 14); g.lineTo(k, S - 14); g.stroke(); g.beginPath(); g.moveTo(14, k); g.lineTo(S - 14, k); g.stroke(); }
  g.lineWidth = 4; g.beginPath(); g.moveTo(14, 14); g.lineTo(S - 14, S - 14); g.moveTo(S - 14, 14); g.lineTo(14, S - 14); g.stroke(); // 斜纹
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function createBaiyunan(D: BaiyunanData, o: { stone: THREE.Material }): THREE.Group {
  const grp = new THREE.Group();
  grp.name = '白云庵';
  const Y = D.waterEdge.landY, ground = () => Y;
  const shadow = (obj: THREE.Object3D) => obj.traverse((m) => { if (m instanceof THREE.Mesh) { m.castShadow = true; m.receiveShadow = true; } });

  // 驳岸：沿水边一道块石墙，顶和岸上地面平，往下砌到水下 1.5
  {
    const W = D.waterEdge, b = new THREE.BoxGeometry(W.x1 - W.x0, Y + 1.5, 0.8);
    b.translate((W.x0 + W.x1) / 2, (Y - 1.5) / 2, W.z + 0.4);
    const m = new THREE.Mesh(b, o.stone); m.name = '驳岸'; shadow(m); grp.add(m);
  }
  // 门楼（正面朝水：createHall 正面 +z，转 180°）
  {
    const g = D.gate, hall = createHall({ ...g.hall, wallColor: '#d6d1c5' });
    hall.position.set(g.x, Y + 0.3, g.z); hall.rotation.y = Math.PI; hall.name = '门楼'; shadow(hall); grp.add(hall);
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(g.hall.width + 0.6, Y + 0.3 + 1.5, g.hall.depth + 0.6), o.stone);
    plinth.position.set(g.x, (Y + 0.3 - 1.5) / 2, g.z); shadow(plinth); grp.add(plinth);
  }
  for (const w of D.wingWalls) grp.add(createGardenWall({ path: w.path, height: w.height, thick: 0.45, seed: 51, aged: 0.6 }, ground));
  grp.add(createGardenWall({ path: D.lakeWall.path, height: D.lakeWall.height, thick: 0.45, seed: 52, aged: 0.6 }, ground));
  grp.add(createGardenWall({ path: D.enclosure.path, height: D.enclosure.height, thick: 0.4, seed: 53, aged: 0.6 }, ground));
  // 花窗：贴在沿水长墙临水那面
  {
    const L = D.lakeWall, [[ax, az], [bx]] = L.path, n = L.windows, step = (bx - ax) / n, s = L.windowSize;
    const mat = new THREE.MeshStandardMaterial({ map: flowerWindowTexture(), roughness: 0.9 });
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s), mat);
      m.position.set(ax + step * (i + 0.5), Y + L.windowY, az - 0.45 / 2 - 0.03);
      m.rotation.y = Math.PI;
      grp.add(m);
    }
  }
  // 木码头：木桩 + 木板平台 + 两边矮栏
  {
    const P = D.pier, wood = new THREE.MeshStandardMaterial({ color: '#6e5136', roughness: 0.9 }) /* 原来 #5b4a3a 在天光下发灰发蓝（12-03 用户截图） */, parts: THREE.BufferGeometry[] = [];
    const z0 = P.z - P.depth, z1 = P.z;
    for (let x = -P.width / 2 + 0.25; x <= P.width / 2; x += 0.5) { const b = new THREE.BoxGeometry(0.46, 0.08, P.depth); b.translate(P.x + x, P.deckY, (z0 + z1) / 2); parts.push(b.toNonIndexed()); } // 木板
    for (const x of [-P.width / 2 + 0.2, 0, P.width / 2 - 0.2]) for (let z = z0 + 0.2; z < z1; z += 1.3) { const c = new THREE.CylinderGeometry(0.11, 0.12, P.deckY + 1.6, 8); c.translate(P.x + x, (P.deckY - 1.6) / 2, z); parts.push(c.toNonIndexed()); } // 桩
    for (const sx of [-1, 1]) { // 两边矮栏
      for (let z = z0 + 0.2; z <= z1; z += 1.3) { const p = new THREE.BoxGeometry(0.1, 0.7, 0.1); p.translate(P.x + sx * (P.width / 2 - 0.1), P.deckY + 0.39, z); parts.push(p.toNonIndexed()); }
      const r = new THREE.BoxGeometry(0.08, 0.08, P.depth); r.translate(P.x + sx * (P.width / 2 - 0.1), P.deckY + 0.72, (z0 + z1) / 2); parts.push(r.toNonIndexed());
    }
    const m = new THREE.Mesh(mergeGeometries(parts.map((g) => { g.deleteAttribute('uv'); return g; })), wood); m.name = '木码头'; shadow(m); grp.add(m);
  }
  // 院里的殿、祠、寮房、楼
  for (const h of D.halls) {
    let obj: THREE.Object3D;
    if (h.hall) {
      obj = createHall({ ...h.hall, wallColor: '#d6d1c5' });
      const pl = new THREE.Mesh(new THREE.BoxGeometry(h.hall.width + 0.6, 0.5, h.hall.depth + 0.6), o.stone);
      pl.position.set(h.x, Y + 0.1, h.z); pl.rotation.y = THREE.MathUtils.degToRad(h.rot); shadow(pl); grp.add(pl);
      obj.position.set(h.x, Y + 0.35, h.z);
    } else {
      obj = createGableHouse({ ...h.house!, wallColor: '#d6d1c5', base: 0.35, sink: 0.8 }, o.stone);
      obj.position.set(h.x, Y + 0.35, h.z);
    }
    obj.rotation.y = THREE.MathUtils.degToRad(h.rot); obj.name = h.name; shadow(obj); grp.add(obj);
  }
  // 院里石板小径（12-03 用户：房子和房子之间画一两条石头小径）
  if (D.paths) {
    const m = createStonePath(D.paths.lines, D.paths.width, () => Y, o.stone);
    if (m) { m.name = '院里石板小径'; grp.add(m); }
  }
  // 小木船（12-03 用户：木码头画一艘小木船）：两头尖、敞口的小划子。沿船长取 13 道横截面拉成船壳，两道横档、一支桨
  if (D.boat) {
    const B = D.boat, L = B.length, W = B.width, H = 0.42, N = 13, pos: number[] = [];
    const sec = (t: number) => { // t ∈ [0,1] 船头到船尾；返回 [半宽（舷）, 半宽（底）, 舷高]
      const k = Math.pow(Math.sin(Math.PI * t), 0.55);
      return [Math.max(0.02, (W / 2) * k), Math.max(0.01, (W / 2) * 0.62 * k), H + 0.12 * Math.pow(Math.abs(t - 0.5) * 2, 3)]; // 两头翘一点
    };
    const ring = (t: number) => { const [a, b, h] = sec(t), x = (t - 0.5) * L; return [[x, h, -a], [x, 0, -b], [x, 0, b], [x, h, a]]; };
    for (let i = 0; i < N - 1; i++) {
      const r0 = ring(i / (N - 1)), r1 = ring((i + 1) / (N - 1));
      for (let j = 0; j < 3; j++) { const a = r0[j], b = r0[j + 1], c = r1[j + 1], d = r1[j]; pos.push(...a, ...b, ...c, ...a, ...c, ...d); }
    }
    const hull = new THREE.BufferGeometry(); hull.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); hull.computeVertexNormals();
    const boatWood = new THREE.MeshStandardMaterial({ color: '#4e3826', roughness: 0.85, side: THREE.DoubleSide });
    const parts: THREE.BufferGeometry[] = [hull.toNonIndexed()];
    for (const t of [0.36, 0.64]) { const [a] = sec(t); const th = new THREE.BoxGeometry(0.16, 0.05, a * 2 - 0.04); th.translate((t - 0.5) * L, H - 0.08, 0); parts.push(th.toNonIndexed()); } // 横档
    const oar = new THREE.BoxGeometry(2.6, 0.04, 0.1); oar.rotateZ(0.12); oar.rotateY(0.25); oar.translate(L * 0.18, H + 0.05, W * 0.35); parts.push(oar.toNonIndexed());
    const g = mergeGeometries(parts.map((p) => { for (const k of Object.keys(p.attributes)) if (k !== 'position' && k !== 'normal') p.deleteAttribute(k); return p; }));
    const m = new THREE.Mesh(g, boatWood);
    m.position.set(B.x, -0.18, B.z); m.rotation.y = THREE.MathUtils.degToRad(B.rot); m.name = '小木船';
    shadow(m); grp.add(m);
  }
  // 古树
  const bark = new THREE.MeshStandardMaterial({ color: '#4a3f35', roughness: 0.95, userData: { vege: true } });
  D.trees.forEach((t, i) => {
    const base = SHAPES[t.shape] ?? SHAPES.mid, k = t.h / base.height;
    const { trunk, leaves } = buildTree({ ...base, height: t.h, crownRadius: base.crownRadius * k, trunkRadius: base.trunkRadius * k * 1.3 }, 900 + i * 11);
    const tree = new THREE.Group();
    if (trunk) tree.add(new THREE.Mesh(trunk, bark));
    tree.add(new THREE.Mesh(leaves, leafMaterial()));
    tree.position.set(t.x, Y - 0.1, t.z); tree.rotation.y = i * 1.7; shadow(tree); grp.add(tree);
  });
  return grp;
}
