import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createVerandaVilla } from '../generators/verandaVilla';
import { createHall } from '../generators/hall';
import { createCorridor } from '../generators/corridor';
import { createGableHouse } from '../generators/gableHouse';
import { createGardenWall, gableCap, ageWalls } from '../generators/gardenWall';
import { pavedRibbon, tiledSlab, sideBrickTexture, pebbleTexture, squareTileTexture } from '../generators/paving';
import { createTaihuStone } from '../generators/taihuStone';
import { buildTree, SHAPES } from '../generators/tree';
import { buildSpeciesTree, speciesLeafTexture, bambooCulmTexture } from '../generators/speciesTree';
import { barkMaterial, createLeafMaterial, leafMaterial } from '../scene/vegetation';
import { tileTexture } from '../generators/pavilion';

/**
 * 蒋庄（1915 年叫小万柳堂）设计稿，2026-12-04。用户："回到花港观鱼那个蒋庄……开始建模，不要加入 3D 大图"。
 * 主楼（走马廊楼）、西楼（以楼代墙）、游廊、寂照亭、北墙月洞门和漏窗、西墙、南岸石栏、定香桥头铁门、石板路、广玉兰、柳、竹、太湖石。
 * 资料：docs/research/蒋庄.md。groundAt 给地面高（设计页是平地，主场景接地形）。
 */
type P2 = [number, number];
export interface JiangData {
  main: { x: number; z: number; rot: number; width: number; depth: number; bays: number; storey1: number; storey2: number; veranda: number; roofOver: number; roofHeight: number; lift: number; aged: number };
  west: { x: number; z: number; width: number; depth: number; bays: number; storey1: number; storey2: number; veranda: number; roofOver: number; roofHeight: number; lift: number; aged: number };
  corridor: P2[];
  service: { name: string; x: number; z: number; rot: number; width: number; depth: number; wallHeight: number; roofHeight: number }[];
  jizhao: { x: number; z: number; rot: number; width: number; depth: number };
  wall: { height: number; north: number; west: number; east: number; south: number; moonGate: P2; panel: number };
  ironGate: { x: number; z: number; width: number; dir: P2 };
  railing: P2[];
  paths: P2[][];
  magnolia: P2[]; willows: P2[]; bamboo: P2[];
  rocks: [number, number, number, number][];
}
export interface JiangCtx { stone: THREE.Material; groundAt: (x: number, z: number) => number }

/** 月洞门墙段：一块白墙开圆门、两侧宝瓶 / 葫芦漏窗，石框，顶上两坡瓦墙帽（和 createGardenWall 同样式） */
function moonGatePanel(w: number, h: number, stoneMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const hb = h + 0.35; // 月洞门这段墙比两边院墙高 35 厘米（门洞段墙头抬高，园林常见 [推测]；同高或只高几厘米时两边墙帽伸过来的檐和瓦脊叠在一起会闪，Z01）
  const sh = new THREE.Shape(); sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(w / 2, hb); sh.lineTo(-w / 2, hb); sh.closePath();
  const R = 1.2, cy = 1.28;
  const circ = (r: number, y: number) => { const p = new THREE.Path(); p.absarc(0, y, r, 0, Math.PI * 2, true); return p; };
  sh.holes.push(circ(R, cy));
  // 宝瓶漏窗（左）、葫芦漏窗（右）
  const vase = new THREE.Path(), X = -w / 2 + 1.25, Y = 0.95;
  vase.moveTo(X - 0.18, Y); vase.bezierCurveTo(X - 0.55, Y + 0.25, X - 0.55, Y + 0.75, X - 0.16, Y + 0.95); vase.lineTo(X - 0.14, Y + 1.15); vase.lineTo(X + 0.14, Y + 1.15); vase.lineTo(X + 0.16, Y + 0.95);
  vase.bezierCurveTo(X + 0.55, Y + 0.75, X + 0.55, Y + 0.25, X + 0.18, Y); vase.closePath();
  const gourd = new THREE.Path(), Xg = w / 2 - 1.25;
  gourd.absarc(Xg, Y + 0.38, 0.36, -Math.PI / 2 - 0.9, Math.PI * 1.5 + 0.9 - Math.PI * 2 + Math.PI * 2, true);
  const gourd2 = new THREE.Path(); gourd2.absarc(Xg, Y + 0.38, 0.36, 0, Math.PI * 2, true);
  const gourd3 = new THREE.Path(); gourd3.absarc(Xg, Y + 0.95, 0.24, 0, Math.PI * 2, true);
  sh.holes.push(vase, gourd2, gourd3);
  void gourd;
  const T = 0.32;
  const body = new THREE.ExtrudeGeometry(sh, { depth: T, bevelEnabled: false, curveSegments: 28 }).translate(0, 0, -T / 2);
  const wallMat = new THREE.MeshStandardMaterial({ color: '#d9d4c9', roughness: 0.97 });
  const bm = new THREE.Mesh(body, wallMat); ageWalls(bm, 0.9, 29); g.add(bm);
  // 圆门石框（门洞一圈 0.14 宽，比墙厚出 2 厘米）
  const ring = new THREE.Shape(); ring.absarc(0, cy, R + 0.14, 0, Math.PI * 2, false); ring.holes.push(circ(R, cy));
  g.add(new THREE.Mesh(new THREE.ExtrudeGeometry(ring, { depth: T + 0.04, bevelEnabled: false, curveSegments: 40 }).translate(0, 0, -(T + 0.04) / 2), stoneMat));
  // 门扇：一对半圆木板门，关着（12-04 用户："这头没有大门吗，随便人进出？？"）；在墙厚正中，厚 6 厘米，门缝 1 厘米 [推测]
  { const door = new THREE.MeshStandardMaterial({ color: '#2a1d16', roughness: 0.9 }), stud = new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.5, metalness: 0.4 });
    for (const sg of [-1, 1]) {
      const leaf = new THREE.Shape(); leaf.moveTo(sg * 0.005, cy - (R - 0.01)); leaf.absarc(0, cy, R - 0.01, -Math.PI / 2, Math.PI / 2, sg < 0); leaf.lineTo(sg * 0.005, cy + R - 0.01); leaf.closePath();
      g.add(new THREE.Mesh(new THREE.ExtrudeGeometry(leaf, { depth: 0.06, bevelEnabled: false, curveSegments: 24 }).translate(0, 0, -0.03), door));
      for (const yy of [cy - 0.45, cy, cy + 0.45]) for (const zz of [-0.045, 0.045]) { const st = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 4), stud); st.position.set(sg * 0.18, yy, zz); g.add(st); } // 门钉（每面三颗）
    } }
  // 墙帽
  const cap = gableCap([[-w / 2, 0], [w / 2, 0]], [hb, hb], T / 2 + 0.25, 0.22, 0.18, 0.13);
  const tile = new THREE.MeshStandardMaterial({ map: tileTexture(), roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.25, roof: true } });
  const dark = new THREE.MeshStandardMaterial({ color: '#1a1b1c', roughness: 0.92, side: THREE.DoubleSide, userData: { envScale: 0.3 } });
  for (const [geo, m] of [[cap.roof, tile], [cap.under, dark], [cap.ridge, dark]] as const) g.add(new THREE.Mesh(geo, m));
  g.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

/** 铁栅门：两根石门柱、一对黑铁栅门扇（竖条、上下横档），关着 */
function ironGate(w: number, stoneMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const iron = new THREE.MeshStandardMaterial({ color: '#1b1c1d', roughness: 0.6, metalness: 0.5 });
  for (const s of [-1, 1]) {
    const pil = new THREE.Mesh(new THREE.BoxGeometry(0.55, 2.7, 0.55), stoneMat); pil.position.set(s * (w / 2 + 0.28), 1.35, 0); g.add(pil);
    const capS = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.18, 0.7), stoneMat); capS.position.set(s * (w / 2 + 0.28), 2.79, 0); g.add(capS);
  }
  const bars: THREE.BufferGeometry[] = [];
  const n = Math.round(w / 0.14);
  for (let i = 0; i <= n; i++) { const x = -w / 2 + (w * i) / n; bars.push(new THREE.CylinderGeometry(0.018, 0.018, 2.25, 5).translate(x, 0.2 + 1.125, 0)); bars.push(new THREE.ConeGeometry(0.04, 0.12, 4).translate(x, 2.5, 0)); }
  for (const y of [0.25, 1.0, 2.3]) bars.push(new THREE.BoxGeometry(w, 0.05, 0.05).translate(0, y, 0));
  bars.push(new THREE.BoxGeometry(0.06, 2.3, 0.06).translate(0, 1.3, 0)); // 两扇门中缝
  g.add(new THREE.Mesh(mergeGeometries(bars), iron));
  g.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

/** 石栏：望柱 + 上下两道条石扶手（"南面直面湖水，不起墙垣，只设石栏"） */
function stoneRail(path: P2[], groundAt: (x: number, z: number) => number, mat: THREE.Material): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i + 1 < path.length; i++) {
    const [ax, az] = path[i], [bx, bz] = path[i + 1], L = Math.hypot(bx - ax, bz - az), ang = Math.atan2(bx - ax, bz - az), n = Math.max(1, Math.round(L / 2));
    for (let k = 0; k < n; k++) {
      const t0 = k / n, t1 = (k + 1) / n, x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0, mx = ax + (bx - ax) * (t0 + t1) / 2, mz = az + (bz - az) * (t0 + t1) / 2;
      const y0 = groundAt(x0, z0), ym = groundAt(mx, mz);
      parts.push(new THREE.BoxGeometry(0.22, 0.95, 0.22).translate(x0, y0 + 0.47, z0));
      parts.push(new THREE.CylinderGeometry(0.1, 0.12, 0.16, 8).translate(x0, y0 + 1.02, z0));
      for (const [hh, th] of [[0.78, 0.12], [0.2, 0.1]]) parts.push(new THREE.BoxGeometry(0.14, th, L / n).rotateY(ang).translate(mx, ym + hh, mz));
    }
    if (i === path.length - 2) { const y = groundAt(bx, bz); parts.push(new THREE.BoxGeometry(0.22, 0.95, 0.22).translate(bx, y + 0.47, bz)); }
  }
  const m = new THREE.Mesh(mergeGeometries(parts), mat); m.castShadow = true; m.receiveShadow = true; m.name = '南岸石栏';
  return m;
}

/** 折线起点往里退 s 米（岔路起点不压在主路上，Z01） */
const trimStart = (p: P2[], s: number): P2[] => { const [a, b] = p, L = Math.hypot(b[0] - a[0], b[1] - a[1]); return [[a[0] + ((b[0] - a[0]) * s) / L, a[1] + ((b[1] - a[1]) * s) / L], ...p.slice(1)]; };
/** 岔口：去寂照亭的路（paths[2]）起点落在主路（paths[0]）中线上。算出起头的斜切线（主路路面边）和主路收边缺口的两头 */
function junction(d: JiangData): { host: number; clip: { a: P2; b: P2; off: number }; gap: { side: -1 | 1; p0: P2; p1: P2 } } {
  const H = d.paths[0], B = d.paths[2], S = B[0];
  let a = H[0], b = H[1], bd = 1e9; // 起点落在主路哪一段上
  for (let i = 0; i + 1 < H.length; i++) { const [ax, az] = H[i], [bx, bz] = H[i + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz, t = Math.max(0, Math.min(1, ((S[0] - ax) * dx + (S[1] - az) * dz) / L2)), dd = Math.hypot(ax + dx * t - S[0], az + dz * t - S[1]); if (dd < bd) { bd = dd; a = H[i]; b = H[i + 1]; } }
  const hl = Math.hypot(b[0] - a[0], b[1] - a[1]), hn: P2 = [-(b[1] - a[1]) / hl, (b[0] - a[0]) / hl];
  const side: -1 | 1 = (B[1][0] - S[0]) * hn[0] + (B[1][1] - S[1]) * hn[1] > 0 ? 1 : -1;
  const off = side * (1.5 / 2 - 0.12); // 主路路面边（收边内侧）
  // 岔路两侧外沿（±1.3/2）在这条线上的点 = 缺口两头
  const dl = Math.hypot(B[1][0] - S[0], B[1][1] - S[1]), db: P2 = [(B[1][0] - S[0]) / dl, (B[1][1] - S[1]) / dl], nb: P2 = [-db[1], db[0]];
  const hit = (o: number): P2 => { const x = S[0] + nb[0] * o, z = S[1] + nb[1] * o, sd = (x - a[0]) * hn[0] + (z - a[1]) * hn[1], k = db[0] * hn[0] + db[1] * hn[1], u = (side * 0.75 - sd) / k; return [x + db[0] * u, z + db[1] * u]; };
  return { host: 0, clip: { a, b, off }, gap: { side, p0: hit(-0.65), p1: hit(0.65) } };
}
/** 寂照亭台面离水高（亭子、地基、台阶共用） */
const TING_TOP = 1.05;
/**
 * 去寂照亭那条路的尽头 → 亭子石台：坡顶往下几级石台阶，再一段和亭台同高的条石平台跨过岸坡接到亭台（12-04 用户："从码头石台到石头路，有坡度，是不是应该有台阶？"）。
 * 每级高约 16 厘米、踏面 0.6 米，宽 1.8 米；台阶、平台都往下砌到水下 1.5 米 [推测]。
 */
export function jizhaoApproach(d: JiangData, G: (x: number, z: number) => number): THREE.BufferGeometry {
  const J = d.jizhao, P = d.paths[2], S = P[P.length - 1], gy = G(S[0], S[1]);
  const dx = J.x - S[0], dz = J.z - S[1], L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, ang = Math.atan2(ux, uz);
  const edge = L - (J.depth + 1.3) / 2; // 亭台边（亭子转 90°，进深方向朝西）；只接到边、不伸进亭台（同高的两个面叠在一起会闪，Z01）
  // 第一次从坡顶直接下台阶（踏面 0.6）：岸坡约 28°，比台阶还陡，台阶全埋进土里看不见 → 先一段和院子同高的条石平台架在坡上，到亭台边再下台阶（踏面 0.32）
  const drop = Math.max(0, gy - TING_TOP), n = Math.max(1, Math.round(drop / 0.16)), tread = 0.32, W = 1.8, parts: THREE.BufferGeometry[] = [];
  const seg = (s0: number, s1: number, top: number) => { const len = s1 - s0, m = (s0 + s1) / 2, h = top + 1.5; parts.push(new THREE.BoxGeometry(W, h, len).rotateY(ang).translate(S[0] + ux * m, top - h / 2, S[1] + uz * m)); };
  const s0 = Math.max(0, edge - n * tread);
  if (s0 > 0) seg(-0.1, s0, gy); // 平台
  for (let k = 1; k <= n; k++) seg(s0 + (k - 1) * tread, s0 + k * tread + (k < n ? 0.02 : 0), gy - (k * drop) / n);
  return mergeGeometries(parts)!;
}

export function createJiangzhuang(d: JiangData, c: JiangCtx): THREE.Group {
  const grp = new THREE.Group(); grp.name = '蒋庄（小万柳堂）'; grp.userData.kind = '园林'; // 整座园子当一个整体查叠面（__xihu.coplanar(x, z, r, ['园林'])）
  const G = c.groundAt;
  // ---- 主楼 ----
  const M = d.main;
  const main = createVerandaVilla({ backSteps: true, width: M.width, depth: M.depth, bays: M.bays, storey1: M.storey1, storey2: M.storey2, veranda: M.veranda, roofOver: M.roofOver, roofHeight: M.roofHeight, lift: M.lift, aged: M.aged, agedSeed: 7 });
  main.position.set(M.x, G(M.x, M.z) - 0.05, M.z); main.rotation.y = M.rot; main.name = '主楼'; grp.add(main);
  // ---- 西楼：正面朝东（局部 +z → 世界 +x） ----
  const Wd = d.west;
  const west = createVerandaVilla({ width: Wd.width, depth: Wd.depth, bays: Wd.bays, storey1: Wd.storey1, storey2: Wd.storey2, veranda: Wd.veranda, verandaSides: ['front'], roofOver: Wd.roofOver, roofHeight: Wd.roofHeight, lift: Wd.lift, aged: Wd.aged, agedSeed: 8, frontDoor: true });
  west.position.set(Wd.x, G(Wd.x, Wd.z) - 0.05, Wd.z); west.rotation.y = Math.PI / 2; west.name = '西楼'; grp.add(west);
  // ---- 附属平房（厨房柴房、仆人房）：北墙内侧，单层硬山 [推测] ----
  d.service.forEach((h, k) => {
    const o = createGableHouse({ width: h.width, depth: h.depth, wallHeight: h.wallHeight, roofHeight: h.roofHeight, front: 'doorWindows', back: 'wall', aged: 0.7, agedSeed: 11 + k }, c.stone);
    o.position.set(h.x, G(h.x, h.z) - 0.05, h.z); o.rotation.y = h.rot; o.name = h.name; grp.add(o);
  });
  // ---- 游廊：西楼外廊 → 主楼外廊 ----
  const cor = createCorridor({ path: d.corridor, width: 2.2, height: 2.7, roofHeight: 0.9 }); // 2.8 时瓦脊顶面正好和主楼二层楼板顶面同高（游廊一头伸进外廊），Z01
  const cy0 = Math.max(G(d.corridor[0][0], d.corridor[0][1]), G(d.corridor[1][0], d.corridor[1][1]));
  cor.position.y = cy0 + 0.25 - 0.02; cor.name = '游廊'; grp.add(cor); // 柱脚埋进基座 2 厘米
  { // 游廊条石基座（原来游廊抬高 0.4 米和外廊齐平，下面没东西、柱脚悬空）
    const [a, b] = d.corridor, L = Math.hypot(b[0] - a[0], b[1] - a[1]), h = 0.4 + 1.0;
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.6, h, L).rotateY(Math.atan2(b[0] - a[0], b[1] - a[1])).translate((a[0] + b[0]) / 2, cy0 + 0.25 - h / 2, (a[1] + b[1]) / 2), c.stone); // 顶面比楼的台基面（方砖面下 6 厘米）再低 9 厘米（同高会闪，Z01）
    base.castShadow = true; base.receiveShadow = true; base.name = '游廊基座'; grp.add(base); }
  // ---- 寂照亭：单檐歇山，四面敞开，一半架在水上（条石台、石墩） ----
  { const J = d.jizhao, top = TING_TOP - 0.3; // 亭台面离水 1.05 米（第一次按岸上地面 1.6 算，台子高出水面将近 2 米）
    const t = new THREE.Group();
    t.add(createHall({ width: J.width, depth: J.depth, bays: 1, storeys: 1, storey1: 3.0, roofOver: 0.9, roofHeight: 1.8, lift: 0.55, front: 'open', back: 'open', sides: 'open', aged: 0.5, agedSeed: 4 }));
    const plat = new THREE.Mesh(new THREE.BoxGeometry(J.width + 1.2, 0.3, J.depth + 1.2), c.stone); plat.position.y = -0.15; t.add(plat);
    plat.position.y = -0.21; // 石台顶面比亭台面低 6 厘米，上面一块方砖板（Z01）
    { const fl = new THREE.Mesh(tiledSlab(J.width + 1.3, J.depth + 1.3, 0.06).translate(0, -0.03, 0), [new THREE.MeshStandardMaterial({ map: squareTileTexture(), roughness: 0.92 }), c.stone]); fl.receiveShadow = true; t.add(fl); } // 亭内方砖
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const pier = new THREE.Mesh(new THREE.BoxGeometry(0.6, top + 1.5, 0.6), c.stone); pier.position.set(sx * (J.width / 2 + 0.15), -(top + 1.5) / 2 - 0.3, sz * (J.depth / 2 + 0.15)); t.add(pier); } // 石墩缩进石台边 15 厘米（原来外侧和石台侧面同平面，Z01）
    t.position.set(J.x, top + 0.3, J.z); t.rotation.y = J.rot; t.name = '寂照亭'; t.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } }); grp.add(t); }
  // ---- 院墙：北墙（中间月洞门段）、西墙（中段是西楼后墙） ----
  { const Wl = d.wall, [mx, mz] = Wl.moonGate, hp = Wl.panel / 2;
    const wingZ0 = Wd.z - Wd.width / 2 - 0.2, wingZ1 = Wd.z + Wd.width / 2 + 0.2;
    const paths: P2[][] = [
      [[mx - hp + 0.04, Wl.north], [Wl.west, Wl.north], [Wl.west, wingZ0]], // 院墙两头伸进月洞门墙段 4 厘米（端面不贴在一起）
      [[Wl.west, wingZ1], [Wl.west, Wl.south]], // 一直砌到水里（12-04 用户："否则人家可以绕进来"）
      [[mx + hp - 0.04, Wl.north], [Wl.east, Wl.north]],
    ];
    const GW = (x: number, z: number) => Math.max(G(x, z), 0.3); // 伸进水里那截：墙按水面上 0.3 米算高，墙脚埋到水下
    paths.forEach((pth, k) => { const w = createGardenWall({ path: pth, height: Wl.height, seed: 61 + k, aged: 0.9 }, GW); w.name = '院墙'; grp.add(w); });
    const pnl = moonGatePanel(Wl.panel, Wl.height, c.stone); pnl.position.set(mx, G(mx, mz), mz); pnl.name = '月洞门'; grp.add(pnl); }
  // ---- 定香桥头铁门 ----
  { const I = d.ironGate, ig = ironGate(I.width, c.stone); ig.position.set(I.x, G(I.x, I.z), I.z); ig.rotation.y = Math.atan2(I.dir[0], I.dir[1]); ig.name = '铁门（定香桥头）'; grp.add(ig); } // 门面法向 = 桥的方向（第一次多转了 90°，门和桥平行）
  // ---- 南岸石栏 ----
  grp.add(stoneRail(d.railing, G, c.stone));
  // ---- 铺地（12-04 用户："地有点假，你看看那时候是铺砖还是泥地？"——没有直接记载，按江南园林通行做法 [推测]） ----
  // 园路：青砖侧砌、两边立砖收边；去寂照亭那条做卵石花街
  { // 月洞门那条路铺到主楼背面台阶下（12-04 用户："这里一条石头路应该延伸到房屋"）
    const hz = M.depth / 2 + M.veranda + 0.3 + 3 * 0.35 + 0.05, p = d.paths[1];
    p[p.length - 1] = [M.x - hz * Math.sin(M.rot), M.z - hz * Math.cos(M.rot)]; }
  // 主楼背面台阶外沿那条线（世界坐标），给路的斜切用：线 a→b 的法向 (−dz, dx) 朝哪边，off 就取那边 3 厘米（路端离台阶 3 厘米）
  const backClip = (() => {
    const lz = -(M.depth / 2 + M.veranda + 0.3 + 3 * 0.35), w = (lx: number, lzz: number): P2 => [M.x + lx * Math.cos(M.rot) + lzz * Math.sin(M.rot), M.z - lx * Math.sin(M.rot) + lzz * Math.cos(M.rot)];
    const a = w(-2, lz), b = w(2, lz), hl = Math.hypot(b[0] - a[0], b[1] - a[1]), hn = [-(b[1] - a[1]) / hl, (b[0] - a[0]) / hl];
    const q = d.paths[1][d.paths[1].length - 2], sg = (q[0] - a[0]) * hn[0] + (q[1] - a[1]) * hn[1] > 0 ? 1 : -1; // 路在线的哪一边
    return { a, b, off: sg * 0.03 };
  })();
  const pv = (map: THREE.Texture, tone = '#ffffff') => new THREE.MeshStandardMaterial({ map, color: tone, roughness: 0.93, side: THREE.DoubleSide });
  const brickMat = pv(sideBrickTexture()), pebbleMat = pv(pebbleTexture()), edgeMat = pv(sideBrickTexture(), '#8c8c8c'), tileMat = pv(squareTileTexture());
  const J2 = junction(d);
  d.paths.forEach((pth, k) => {
    // 离地 6 厘米（Z01）。岔路（去寂照亭）起头斜切齐主路路面边，主路那一侧收边在岔口留缺口（12-04 用户："交叉的地方多了一点黑线"）
    // 月洞门那条（paths[1]）倒过来铺，起头斜切齐主楼背面台阶外沿（主楼转了 17°，台阶是斜的；路端一角伸到最下一级台阶底下，同高会闪）
    const r = k === 2 ? pavedRibbon(pth, 1.3, G, 0.06, 0.12, { clip: J2.clip }) : k === J2.host ? pavedRibbon(pth, 1.5, G, 0.06, 0.12, { gaps: [J2.gap] }) : k === 1 ? pavedRibbon([...pth].reverse(), 1.5, G, 0.06, 0.12, { clip: backClip }) : pavedRibbon(pth, 1.5, G, 0.06, 0.12);
    const m = new THREE.Mesh(r.surface, k === 2 ? pebbleMat : brickMat); m.receiveShadow = true; m.name = k === 2 ? '卵石花街' : '青砖路'; grp.add(m);
    if (r.edges) { const e = new THREE.Mesh(r.edges, edgeMat); e.receiveShadow = true; grp.add(e); }
  });
  { const ap = new THREE.Mesh(jizhaoApproach(d, G), c.stone); ap.castShadow = true; ap.receiveShadow = true; ap.name = '寂照亭台阶'; grp.add(ap); }
  // 铁门里一块方砖地坪
  { const I = d.ironGate, p0 = d.paths[0][0]; const r = pavedRibbon([[I.x - I.dir[0] * 0.4, I.z - I.dir[1] * 0.4], p0], I.width + 0.4, G, 0.1, 0); /* 门下到青砖路起点一段方砖，顺坡；离地 10 厘米，和青砖路首尾相接不叠（Z01） */ const m = new THREE.Mesh(r.surface, tileMat); m.receiveShadow = true; m.name = '门内方砖'; grp.add(m); }
  // 附属平房门口：两块条石踏步（后院是夯土地）
  d.service.forEach((h) => { for (const dx of [-0.7, 0.7]) { const sl = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.12, 0.7), c.stone); sl.position.set(h.x + dx, G(h.x, h.z) + 0.04, h.z + h.depth / 2 + 0.55); sl.receiveShadow = true; grp.add(sl); } });
  // ---- 树：广玉兰两棵（今天高 30 米、约百年，1915 年还小 → 6 米上下 [推测]）、湖边垂柳、北墙下竹丛 ----
  const bark = barkMaterial(), tinted = new Map<string, THREE.Material>();
  const tree = (kind: keyof typeof SHAPES, seed: number, s: number, x: number, z: number, tint?: string) => {
    for (let k = 0; k < 40 && G(x, z) < 0.5; k++) { x += (d.main.x - x) * 0.04; z += (d.main.z - z) * 0.04; } // 落在水里、岸坡下就往院子里挪
    const { trunk, leaves } = buildTree(SHAPES[kind], seed); const t = new THREE.Group();
    if (trunk) t.add(new THREE.Mesh(trunk, bark));
    const lm = tint ? (tinted.get(tint) ?? (tinted.set(tint, createLeafMaterial(tint)), tinted.get(tint)!)) : leafMaterial(); t.add(new THREE.Mesh(leaves, lm)); // 同色共用一份才合得了网格（12-11）
    t.scale.setScalar(s); t.rotation.y = seed * 1.3; t.position.set(x, G(x, z) - 0.05, z);
    t.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true; }); grp.add(t);
  };
  d.magnolia.forEach(([x, z], k) => tree('mid', 2100 + k * 7, 0.78, x, z, '#4d6a3c')); // 广玉兰：常绿，叶色深
  d.willows.forEach(([x, z], k) => tree('willow', 2200 + k * 11, 0.8 + (k % 3) * 0.08, x, z));
  const culm = bambooCulmTexture(); culm.wrapS = culm.wrapT = THREE.RepeatWrapping;
  const culmMat = new THREE.MeshStandardMaterial({ map: culm, roughness: 0.6 }), bLeaf = createLeafMaterial('#ffffff', speciesLeafTexture('bamboo'));
  d.bamboo.forEach(([x, z], k) => { const { trunk, leaves } = buildSpeciesTree('bamboo', 2300 + k * 13, { height: 7 + (k % 3) }); const t = new THREE.Group(); t.add(new THREE.Mesh(trunk, culmMat), new THREE.Mesh(leaves, bLeaf)); t.position.set(x, G(x, z) - 0.05, z); t.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true; }); grp.add(t); });
  // ---- 太湖石：主楼前散置 ----
  for (const [x, z, h, s] of d.rocks) { const r = createTaihuStone(h, s); r.position.set(x, G(x, z) - 0.25, z); grp.add(r); }
  return grp;
}

/**
 * 地面哪里是草、哪里露泥（给地形材质的 splat 权重 [草, 林地, 岩, 泥]），设计页按它铺地面，进主场景时也按它改地形的 splat。
 * 楼前庭院面湖是草坪（洋派别墅、今天也有"草坪活动空间"）；路两边被踩秃；树下、竹林下、墙根露泥；后院（厨房、仆人房）是夯土地 [推测]。
 */
export function jiangSplat(d: JiangData): (x: number, z: number) => [number, number, number, number] {
  const segD = (x: number, z: number, a: P2, b: P2) => { const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1; const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L2)); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); };
  const trees = [...d.magnolia.map((p) => [p[0], p[1], 2.6]), ...d.willows.map((p) => [p[0], p[1], 2.4]), ...d.rocks.map((p) => [p[0], p[1], 1.6])];
  const yard = d.service.reduce((b, h) => ({ x0: Math.min(b.x0, h.x - h.width / 2 - 3), x1: Math.max(b.x1, h.x + h.width / 2 + 3), z0: Math.min(b.z0, h.z - h.depth / 2 - 2), z1: Math.max(b.z1, h.z + h.depth / 2 + 5) }), { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 });
  const W = d.wall;
  return (x, z) => {
    let mud = 0, forest = 0;
    // 路边踩秃
    let pd = 1e9; for (const p of d.paths) for (let i = 0; i + 1 < p.length; i++) pd = Math.min(pd, segD(x, z, p[i], p[i + 1]));
    mud = Math.max(mud, 0.8 * Math.max(0, 1 - (pd - 0.75) / 1.2)); // 第一次 0.55 看不出
    // 树下
    for (const [tx, tz, r] of trees) { const dd = Math.hypot(x - tx, z - tz); if (dd < r) { const k = Math.min(1, 1.4 * (1 - dd / r)); mud = Math.max(mud, 0.75 * k); forest = Math.max(forest, 0.35 * k); } }
    // 北墙下竹林、墙根
    if (z < W.north + 7 && x > W.moonGate[0] + 4) { const k = Math.max(0, 1 - (z - W.north) / 7); mud = Math.max(mud, 0.5 * k); forest = Math.max(forest, 0.45 * k); }
    const wd = Math.min(Math.abs(z - W.north), Math.abs(x - W.west)); if (wd < 1.0) mud = Math.max(mud, 0.55 * (1 - wd));
    // 后院夯土
    if (x > yard.x0 && x < yard.x1 && z > yard.z0 && z < yard.z1) { const e = Math.min(x - yard.x0, yard.x1 - x, z - yard.z0, yard.z1 - z); mud = Math.max(mud, 0.85 * Math.min(1, e / 2.5)); }
    // 零星斑驳
    const n = Math.sin(x * 0.71 + z * 0.37) * Math.sin(x * 0.23 - z * 0.61); if (n > 0.55) mud = Math.max(mud, (n - 0.55) * 0.7);
    const g = Math.max(0, 1 - mud - forest);
    return [g, forest, 0, mud];
  };
}


/**
 * 只画地基（2026-12-04 用户："定稿了……在 3D 图上你先画个地基我看一下"）：和设计稿同一份数据。
 * 楼、平房、游廊的台基，寂照亭石台，院墙、石栏的墙基，铁门柱础，路先画成浅色石带。地基都往下埋 1.5 米，坡地上不悬空。
 */
export function createJiangFoundations(d: JiangData, c: JiangCtx): THREE.Group {
  const grp = new THREE.Group(); grp.name = '蒋庄地基';
  const G = c.groundAt, geo: THREE.BufferGeometry[] = [], light: THREE.BufferGeometry[] = [];
  /** 旋转矩形台基：中心 (x, z)、局部 x 宽 w、局部 z 深 dp、局部中心偏移 (ox, oz)、高出地面 h */
  const slab = (x: number, z: number, rot: number, w: number, dp: number, h: number, ox = 0, oz = 0, out = geo) => {
    const cx = x + ox * Math.cos(rot) + oz * Math.sin(rot), cz = z - ox * Math.sin(rot) + oz * Math.cos(rot);
    let gy = -1e9; for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const px = cx + (sx * w / 2) * Math.cos(rot) + (sz * dp / 2) * Math.sin(rot), pz = cz - (sx * w / 2) * Math.sin(rot) + (sz * dp / 2) * Math.cos(rot); gy = Math.max(gy, G(px, pz)); }
    const top = gy + h; out.push(new THREE.BoxGeometry(w, h + 1.5, dp).rotateY(rot).translate(cx, top - (h + 1.5) / 2, cz));
  };
  const strip = (pth: P2[], width: number, h: number, out = geo) => {
    for (let i = 0; i + 1 < pth.length; i++) { const [ax, az] = pth[i], [bx, bz] = pth[i + 1], L = Math.hypot(bx - ax, bz - az); slab((ax + bx) / 2, (az + bz) / 2, Math.atan2(bx - ax, bz - az), width, L + width, h, 0, 0, out); }
  };
  const M = d.main, Wd = d.west;
  slab(M.x, M.z, M.rot, M.width + 2 * M.veranda + 0.6, M.depth + 2 * M.veranda + 0.6, 0.45); // 主楼台基（含四周外廊）
  slab(Wd.x, Wd.z, Math.PI / 2, Wd.width + 0.6, Wd.depth + Wd.veranda + 0.6, 0.45, 0, Wd.veranda / 2); // 西楼（朝东一面外廊）
  for (const h of d.service) slab(h.x, h.z, h.rot, h.width + 0.4, h.depth + 0.4, 0.25); // 附属平房
  strip(d.corridor, 2.4, 0.3); // 游廊
  { const J = d.jizhao; geo.push(new THREE.BoxGeometry(J.width + 1.2, 2.6, J.depth + 1.2).rotateY(J.rot).translate(J.x, TING_TOP - 1.3, J.z)); geo.push(jizhaoApproach(d, G)); } // 寂照亭石台：台面离水 1.05，一半在水里
  { const Wl = d.wall; strip([[Wl.east, Wl.north], [Wl.west, Wl.north], [Wl.west, d.railing[d.railing.length - 1][1] - 0.3]], 0.6, 0.25); } // 院墙墙基（北墙含月洞门段、西墙）
  geo.push(pavedRibbon(d.railing, 0.4, G, 0.12, 0).surface); // 南岸石栏基（贴着地面；起点在岸坡上，用方块会翘出一个楔形）
  { const I = d.ironGate, a = Math.atan2(-0.97, 0.244) + Math.PI / 2; for (const s of [-1, 1]) slab(I.x, I.z, a, 0.8, 0.8, 0.2, s * (I.width / 2 + 0.28), 0); } // 铁门柱础
  d.paths.forEach((p, k) => light.push(pavedRibbon(k === 2 ? trimStart(p, 0.75) : p, 1.5, G, 0.06, 0).surface)); // 路（浅色带，贴着地面铺；第一次用一段段方块，转弯和岔口两头多伸半个路宽、接缝有台阶，12-04 用户："交叉的地方怎么多出来了？"）
  const m = new THREE.Mesh(mergeGeometries(geo), c.stone); m.castShadow = true; m.receiveShadow = true; m.name = '台基、墙基'; grp.add(m);
  const lm = new THREE.Mesh(mergeGeometries(light), new THREE.MeshStandardMaterial({ color: '#b9b2a2', roughness: 0.95 })); lm.receiveShadow = true; lm.name = '路线'; grp.add(lm);
  return grp;
}
