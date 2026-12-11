import * as THREE from 'three';
import { runSteps } from '../scene/steps';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHall, type HallParams } from '../generators/hall';
import { createGableHouse } from '../generators/gableHouse';
import { createGardenWall } from '../generators/gardenWall';
import { createStelePavilion, DEFAULT_PAVILION } from '../generators/pavilion';
import { createFlatBridge } from '../generators/flatBridge';
import { pavedRibbon, pavedPatch, sideBrickTexture, pebbleTexture, squareTileTexture, branchJoin } from '../generators/paving';
import { pathTexture } from './jingciTemple';
import { buildSpeciesTree, speciesLeafTexture, bambooCulmTexture } from '../generators/speciesTree';
import { createLeafMaterial, barkMaterial } from '../scene/vegetation';
import { hallOnPlinth, stairsGeo, stairParapets, treeAt, offsetLine, rubbleTexture, stoneSlabTexture, meterUV } from './siteKit';
import { slabTexture } from '../generators/courtyard';
import { wallUV } from '../generators/gardenWall';
import { inPoly, polyDist } from '../design/terrainPatch';

/**
 * 刘庄（水竹居）1915 年设计稿。用户："刘庄你要认真建模"（设计稿 1，2026-12-04）；第二轮："我记得刘庄有一批就在湖边的房子……另外刘庄里的池子也很大。"
 * 第二轮：园中大水面通外湖（照今天 OSM 国宾馆水面，两岛各往外放 2 米 [推测]），水面和西湖同高——就是西湖本身那面水；
 * 照片 Ar01-033 那种两层白墙长楼沿水排开；望山楼、梦香阁挪到水边；家祠、碑亭、水榭、码头基本不动。资料 docs/research/刘庄.md 第 10、11 节。
 * 坐标是主场景世界坐标；groundAt 给地面高（岛上平 groundY）。
 */
type P2 = [number, number];
interface LongB { name: string; x: number; z: number; rot: number; width: number; depth: number; bays: number; water: 'front' | 'back'; storey1?: number; storey2?: number }
export interface LiuData {
  groundY: number;
  islands: { A: P2[]; B: P2[] }; westShore: P2[]; gardenB: { xMin: number };
  longBuildings: LongB[];
  longHall: LongB & { storey1: number; storey2: number };
  gatePavilion: { width: number; depth: number; column: number; platform: number };
  court: { poly: P2[]; bed: [number, number, number, number] };
  courtPath: P2[];
  sideHouse: { x: number; z: number; rot: number; width: number; depth: number };
  shrine: { gate: { x: number; z: number; width: number; depth: number }; hall: { x: number; z: number; width: number; depth: number }; altar: P2; pond: P2; tombs: { x: number; z: number; r: number; n: number } };
  tabletPavilion: { x: number; z: number };
  dock: { x: number; z: number; width: number };
  waterHall: { x: number; z: number; width: number; depth: number };
  wangshan: { x: number; z: number; width: number; depth: number; veranda: number; removed?: boolean };
  mengxiang: { x: number; z: number; width: number; depth: number };
  bambooPavilion: { x: number; z: number };
  gate: { x: number; z: number };
  mainHall: LongB & { storey1: number; storey2: number };
  shoreWall: { pts: P2[]; height: number; gateHalf: number };
  gardenGround: { gateFlat: [number, number, number] };
  bridges: { name: string; pts: P2[]; deck: number; rail: 'stone' | 'none' }[];
  jiaoshi: { x: number; z: number };
  paths: { spine: P2[]; branches: { name: string; host?: string; pts: P2[] }[] };
  magnolia: P2[]; smallTrees: P2[]; banana: P2[]; camphor: P2[]; bamboo: P2[];
}
export interface LiuCtx { stone: THREE.Material; groundAt: (x: number, z: number) => number; wallGround?: (x: number, z: number) => number; foundation?: boolean } /* foundation：先打地基（主场景第一步，2026-12-04）：只要台基、平台、驳岸、码头、路、院子铺地、墙基，不要房子、亭、桥、树 */

/** 陆地：两个岛、西岸（丁家山脚） */
export const liuIsland = (d: LiuData, x: number, z: number) => inPoly(d.islands.A, x, z) || inPoly(d.islands.B, x, z);
export const liuLand = (d: LiuData, x: number, z: number) => liuIsland(d, x, z) || inPoly(d.westShore, x, z);
/** 1915 年园子范围：北岛 + 南岛东半 */
export const liuInGarden = (d: LiuData, x: number, z: number) => inPoly(d.islands.A, x, z) || (inPoly(d.islands.B, x, z) && x > d.gardenB.xMin);
/** 月牙形（外弧半径 R、内弧往西挪 off），中心 c，开口朝东 */
export function crescent(c: P2, R: number, r: number, off: number, n = 24): P2[] {
  const out: P2[] = [];
  const a0 = Math.acos(Math.min(1, (R * R - r * r + off * off) / (2 * R * off)));
  for (let i = 0; i <= n; i++) { const a = Math.PI - a0 + (2 * a0 * i) / n; out.push([c[0] + R * Math.cos(a), c[1] + R * Math.sin(a)]); }
  const p0 = out[out.length - 1], p1 = out[0], cc: P2 = [c[0] - off, c[1]];
  const b0 = Math.atan2(p0[1] - cc[1], p0[0] - cc[0]), b1 = Math.atan2(p1[1] - cc[1], p1[0] - cc[0]);
  let db = b1 - b0; if (db < 0) db += Math.PI * 2;
  for (let i = 1; i < n; i++) { const b = b0 + (db * i) / n; out.push([cc[0] + r * Math.cos(b), cc[1] + r * Math.sin(b)]); }
  return out;
}
export const moonPond = (d: LiuData): P2[] => crescent(d.shrine.pond, 4.2, 4.0, 2.2);
/** 月华池水面（世界坐标三角形，给 createCanalWater；大水面就是西湖本身） */
export function liuWaterTris(d: LiuData): number[] {
  const pos: number[] = [], g = new THREE.ShapeGeometry(new THREE.Shape(moonPond(d).map(([x, z]) => new THREE.Vector2(x, z))));
  const p = g.getAttribute('position'), ix = g.getIndex()!;
  for (let k = 0; k < ix.count; k++) { const i = ix.getX(k); pos.push(p.getX(i), 1.2, p.getY(i)); }
  return pos;
}
/** 驳岸石条带：岛岸线往里 2 米、往外 0.4 米（顶比园地高 6 厘米），岸里 0.9 米内的地形压到水下（地形格子斜面不从驳岸外露出来） */
const STRIP_IN = 2.0, STRIP_OUT = 0.4, DEEP = 0.9;
/**
 * 第三轮：岸分两种（用户、协调人："池岸一整圈直上直下的浅灰条石墙，像水泥"）——楼前、平台、桥头、码头、水榭、碑亭这些"硬"的地方砌块石驳岸；
 * 其余园林处是土岸、草坡入水。hardAnchors 给出硬岸的范围（中心、半径）。
 */
function hardAnchors(d: LiuData): [number, number, number][] {
  const a: [number, number, number][] = [];
  for (const b of [...d.longBuildings, d.longHall, d.mainHall]) a.push([b.x, b.z, Math.max(b.width, b.depth) / 2 + 9]); // 临水平台两头再往外 4 米也砌驳岸（不然平台侧面露在土坡上）
  if (!d.wangshan.removed) a.push([d.wangshan.x, d.wangshan.z, 13]);
  a.push([d.mengxiang.x, d.mengxiang.z, 10], [d.waterHall.x, d.waterHall.z, 11], [d.tabletPavilion.x, d.tabletPavilion.z, 8], [d.dock.x, d.dock.z, 8]);
  for (const b of d.bridges) for (const q of [b.pts[0], b.pts[b.pts.length - 1]]) a.push([q[0], q[1], b.rail === 'none' ? 4 : 12]); // 石桥桥头 12 米内砌驳岸（东北角水口两岸都是硬岸）
  return a;
}
const anchorCache = new WeakMap<LiuData, [number, number, number][]>();
export const isHard = (d: LiuData, x: number, z: number) => { let A = anchorCache.get(d); if (!A) { A = hardAnchors(d); anchorCache.set(d, A); } return A.some(([ax, az, r]) => Math.hypot(x - ax, z - az) < r); };
/** 离岛岸线多远、最近点是不是硬岸 */
/** 岸线段按 8 米格子分桶（主场景局部地面 25 万个点都要问"离岸多远"，逐段算要 0.8 秒；2026-12-04 第二步）。结果和逐段算完全一样 */
const segIndex = new WeakMap<LiuData, { x0: number; z0: number; nx: number; nz: number; cells: number[][]; segs: number[][] }>();
const SC = 8;
function shoreIndex(d: LiuData) {
  let I = segIndex.get(d); if (I) return I;
  const segs: number[][] = []; for (const ring of [d.islands.A, d.islands.B]) for (let i = 0; i < ring.length; i++) { const [ax, az] = ring[i], [cx, cz] = ring[(i + 1) % ring.length]; segs.push([ax, az, cx, cz]); }
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [ax, az, cx, cz] of segs) { x0 = Math.min(x0, ax, cx); x1 = Math.max(x1, ax, cx); z0 = Math.min(z0, az, cz); z1 = Math.max(z1, az, cz); }
  const nx = Math.ceil((x1 - x0) / SC) + 1, nz = Math.ceil((z1 - z0) / SC) + 1, cells: number[][] = Array.from({ length: nx * nz }, () => []);
  segs.forEach(([ax, az, cx, cz], k) => { const i0 = Math.floor((Math.min(ax, cx) - x0) / SC), i1 = Math.floor((Math.max(ax, cx) - x0) / SC), j0 = Math.floor((Math.min(az, cz) - z0) / SC), j1 = Math.floor((Math.max(az, cz) - z0) / SC); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) cells[j * nx + i].push(k); });
  I = { x0, z0, nx, nz, cells, segs }; segIndex.set(d, I); return I;
}
function shoreInfo(d: LiuData, x: number, z: number): { e: number; hard: boolean } {
  const I = shoreIndex(d);
  let best = 1e9, bx = 0, bz = 0;
  const test = (k: number) => { const [ax, az, cx, cz] = I.segs[k], dx = cx - ax, dz = cz - az, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)), px = ax + dx * t, pz = az + dz * t, dd = Math.hypot(x - px, z - pz); if (dd < best) { best = dd; bx = px; bz = pz; } };
  const ci = Math.floor((x - I.x0) / SC), cj = Math.floor((z - I.z0) / SC), seen = new Set<number>();
  const maxR = Math.max(I.nx, I.nz) + Math.ceil(Math.max(Math.abs(ci), Math.abs(cj), Math.abs(ci - I.nx), Math.abs(cj - I.nz)));
  for (let r = 0; r <= maxR; r++) { // 一圈圈往外找；找到的最近距离比下一圈格子的最近边还近就停
    for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
      if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r || i < 0 || j < 0 || i >= I.nx || j >= I.nz) continue;
      for (const k of I.cells[j * I.nx + i]) if (!seen.has(k)) { seen.add(k); test(k); }
    }
    const inner = Math.min(x - (I.x0 + (ci - r) * SC), I.x0 + (ci + r + 1) * SC - x, z - (I.z0 + (cj - r) * SC), I.z0 + (cj + r + 1) * SC - z); // 已查过的方块里，点到方块边的最近距离
    if (best <= inner) break;
  }
  return { e: best, hard: isHard(d, bx, bz) };
}
export const nearHardEdge = (d: LiuData, x: number, z: number, r: number) => { const s = shoreInfo(d, x, z); return s.hard && s.e < r; };
export const shoreAt = shoreInfo;

export function createLiuzhuang(d: LiuData, c: LiuCtx): THREE.Group {
  return runSteps(liuzhuangSteps(d, c));
}
/** 同 createLiuzhuang，按段 yield（12-10 加载停顿：后台补刘庄时每段之间可以让一帧，结果逐位相同） */
export function* liuzhuangSteps(d: LiuData, c: LiuCtx): Generator<void, THREE.Group, void> {
  const grp = new THREE.Group(); grp.name = '刘庄（水竹居）'; grp.userData.kind = '园林';
  const G = c.groundAt, GY = d.groundY, FD = !!c.foundation;
  const plinthBox = (b: { x: number; z: number; rot: number }, w: number, dd: number, top: number, name: string) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, top + 0.8, dd).translate(0, (top - 0.8) / 2, 0), c.stone); m.position.set(b.x, GY, b.z); m.rotation.y = b.rot; add(m, name); }; // 地基版：房、亭的台基块（顶比园地高 top，埋 0.8）
  const wallBase = (path: P2[], gf: (x: number, z: number) => number, lift: number, name: string) => { const r = pavedRibbon(path, 0.9, gf, lift, 0); add(new THREE.Mesh(r.surface, c.stone), name); }; // 地基版：墙基（贴地条石带）
  const add = (o: THREE.Object3D, name: string) => { o.name = name; o.traverse((q) => { if (q instanceof THREE.Mesh) { q.castShadow = true; q.receiveShadow = true; } }); grp.add(o); return o; };
  const slabMat = new THREE.MeshStandardMaterial({ map: squareTileTexture(), color: '#bdb8ac', roughness: 0.93 });
  const E = Math.PI / 2;
  /** 建筑本地坐标（正面 +z）→ 世界 */
  const W = (b: { x: number; z: number; rot: number }, lx: number, lz: number): P2 => [b.x + lx * Math.cos(b.rot) + lz * Math.sin(b.rot), b.z - lx * Math.sin(b.rot) + lz * Math.cos(b.rot)];

  const paved: P2[][] = []; grp.userData.paved = paved; // 铺了地、盖了房子的范围（设计页不在这里种草）
  const rect = (b: { x: number; z: number; rot: number }, x0: number, x1: number, z0: number, z1: number): P2[] => [W(b, x0, z0), W(b, x1, z0), W(b, x1, z1), W(b, x0, z1)];
  const slabTex = stoneSlabTexture(5);
  const slabTop = new THREE.MeshStandardMaterial({ map: slabTex, color: '#8d887e', roughness: 0.92 }), /* 第一次不压色，太阳下一片发白 */ edgeStone = new THREE.MeshStandardMaterial({ map: rubbleTexture(), color: '#6a665e', roughness: 0.97 }); // 竖面压暗：设计页天光对朝侧面的面打得很亮
  const curbStone = new THREE.MeshStandardMaterial({ color: '#6d695f', roughness: 0.95 }); // 院子条石收边
  const oldStone = new THREE.MeshStandardMaterial({ color: '#4c4a44', roughness: 0.97 }); // 石栏做旧压暗：设计页天光对竖面打得很亮（第三轮用户："这里的铺砖太假"）
  const yardTex = slabTexture(); yardTex.wrapS = yardTex.wrapT = THREE.RepeatWrapping;
  const yardMat = new THREE.MeshStandardMaterial({ map: yardTex, color: '#9c978c', roughness: 0.95 });
  /**
   * 楼前后的院子（第三轮用户："院落里没有任何铺砖，全是草地？"）：岸上那面一块青石板地坪，三边条石收边，顶比园地高 12 厘米。
   * 往外最多铺 depth 米，碰到水、驳岸石条、别的房子就收住。
   */
  const yard = (b: { x: number; z: number; rot: number }, halfW: number, z0: number, dir: 1 | -1, depth: number, name: string) => {
    z0 -= dir * 0.22; /* 院子石板从台明底下伸出来（端面藏进台明里）：贴着台明边起铺时，端面和台阶背面同平面（Z01） */
    let dep = 1.7;
    for (let t = 1.7; t <= depth; t += 0.5) { const ok = [-halfW, 0, halfW].every((lx) => { const [x, z] = W(b, lx, z0 + dir * (t + 1.0)); return liuIsland(d, x, z) && !nearHardEdge(d, x, z, STRIP_IN + 0.6); }); if (!ok) break; dep = t; }
    const zc = z0 + dir * dep / 2, top = 0.12, g = new THREE.Group(), E2 = 0.32;
    g.add(new THREE.Mesh(meterUV(new THREE.BoxGeometry(2 * halfW - 2 * E2, top + 0.5, dep - E2).translate(0, (top - 0.5) / 2, zc - dir * E2 / 2), 4), yardMat));
    for (const sx of [-1, 1]) g.add(new THREE.Mesh(new THREE.BoxGeometry(E2, top + 0.5, dep).translate(sx * (halfW - E2 / 2), (top - 0.5) / 2, zc), curbStone));
    g.add(new THREE.Mesh(new THREE.BoxGeometry(2 * halfW - 2 * E2, top + 0.5, E2).translate(0, (top - 0.5) / 2, z0 + dir * (dep - E2 / 2)), curbStone));
    g.position.set(b.x, GY, b.z); g.rotation.y = b.rot; add(g, name);
    paved.push(rect(b, -halfW, halfW, Math.min(z0, z0 + dir * dep), Math.max(z0, z0 + dir * dep)));
  };
  // ---- 两层白墙长楼（照 Ar01-033）：整面白墙不露柱，底层隔间开花窗，当中一樘门，上层白墙；临水一面接临水平台、石栏，岸上一面青石板院子 ----
  const longBuilding = (b: LongB, seed: number, o: { photo?: boolean; big?: boolean } = {}) => {
    const n = b.bays, mid = Math.floor(n / 2), pat = (door: boolean) => Array.from({ length: n }, (_, i) => (i === mid && door ? 'door' : (i - mid) % 2 === 0 ? 'wall' : 'win')) as ('wall' | 'win' | 'door')[];
    const hp: HallParams = { width: b.width, depth: b.depth, bays: n, storeys: 2, storey1: b.storey1 ?? 3.6, storey2: b.storey2 ?? 3.0, upperInset: o.big ? 0.7 : 0.5, skirtOver: o.big ? 1.3 : 1.0, roofOver: o.big ? 1.4 : 1.1, roofHeight: o.big ? 3.4 : 2.4, lift: o.big ? 0.8 : 0.6, front: 'window', back: 'window',
      plainFront: pat(true), plainBack: pat(true), upperPlain: true, aged: 0.35, agedSeed: seed,
      // 二楼开窗看湖（12-04 用户）：临水一面每间一樘，背面隔一间一樘；照片那栋（Ar01-033）照旧整面白墙
      ...(o.photo ? {} : { upperWin: b.water === 'front' ? { front: 'all' as const, back: 'alt' as const } : { front: 'alt' as const, back: 'all' as const } }) };
    const h = hallOnPlinth(hp, { plinth: 0.45, steps: 'none', stone: c.stone, floor: slabMat, name: b.name, noHall: FD });
    h.position.set(b.x, GY, b.z); h.rotation.y = b.rot; add(h, b.name);
    const PD = b.depth + 0.6, PW = b.width + 0.6, landSide: 1 | -1 = b.water === 'front' ? -1 : 1;
    paved.push(rect(b, -PW / 2, PW / 2, -PD / 2, PD / 2));
    // 岸上那面：门口台阶（下到院子 12 厘米高的石板面）+ 青石板院子（照片那栋岸上一面是门亭、卵石内院，不另铺）
    if (!(o.photo && landSide > 0)) {
      const s2 = stairsGeo(2.4, 0.45, 0.12), g = new THREE.Group(); const m = new THREE.Mesh(s2.geo.translate(0, 0, PD / 2 + 0.02), c.stone); if (landSide < 0) m.rotation.y = Math.PI; g.add(m); g.position.set(b.x, GY, b.z); g.rotation.y = b.rot; add(g, `${b.name}门口台阶`);
      yard(b, PW / 2 + 1.0, landSide * (PD / 2 + 0.02), landSide, o.big ? 7 : 6, `${b.name}院子`);
    }
    // 临水平台：从台明边铺到岸外 0.5 米；条石铺面（石缝、深浅、水渍、青苔）+ 外沿一道压沿条石，石栏立在压沿石上（做旧压暗）
    const ws: 1 | -1 = b.water === 'front' ? 1 : -1;
    let reach = 0; for (let t = 0.5; t < 30; t += 0.25) { const [x, z] = W(b, 0, ws * (PD / 2 + t)); if (!liuLand(d, x, z)) { reach = t; break; } }
    if (reach > 0) {
      const depth = Math.min(reach + 0.5, o.big ? 4.0 : 12), z0 = ws * (PD / 2 + 0.02), top = 0.39, CW = 0.42; // 主楼和水之间只一条窄平台（用户：最多一条窄的临水平台）
      const g = new THREE.Group();
      const deck = meterUV(new THREE.BoxGeometry(PW, top + 1.6, depth - CW).translate(0, (top - 1.6) / 2, z0 + ws * (depth - CW) / 2), 4);
      g.add(new THREE.Mesh(deck, [edgeStone, edgeStone, slabTop, edgeStone, edgeStone, edgeStone])); // 只有顶面是条石铺面，四边是压暗的石
      // 12-04 用户："通道上去的栏杆全部封死了"——正对大门的外沿断开 2 米（压沿条石、石栏都断），石阶下到水面当小码头；平台两头各几级台阶下到岸上
      const GAP = 1.0, zr = z0 + ws * (depth - CW / 2), ry = top + 0.08, zEdge = z0 + ws * (depth - CW);
      for (const sx of [-1, 1]) { const x0 = sx * GAP, x1 = sx * (PW / 2 + 0.15), w2 = Math.abs(x1 - x0); g.add(new THREE.Mesh(meterUV(new THREE.BoxGeometry(w2, top + 0.08 + 1.6, CW).translate((x0 + x1) / 2, (top + 0.08 - 1.6) / 2, zr), 3), edgeStone)); } // 压沿条石：比铺面高 8 厘米、两头各长 15 厘米，当中断开
      const rail: THREE.BufferGeometry[] = [];
      for (const sx of [-1, 1]) { // 两段石栏：门口端头一根望柱离压沿石断口 15 厘米（不和断口端面同平面，Z01）
        const xa = sx * (GAP + 0.15), xb = sx * (PW / 2 - 0.1), len = Math.abs(xb - xa), n2 = Math.max(1, Math.round(len / 2)), L2 = len / n2;
        for (let k = 0; k <= n2; k++) { const x = xa + sx * k * L2; rail.push(new THREE.BoxGeometry(0.2, 0.95, 0.2).translate(x, ry + 0.47, zr), new THREE.BoxGeometry(0.26, 0.1, 0.26).translate(x, ry + 1.0, zr)); }
        for (let k = 0; k < n2; k++) { const xm = xa + sx * (k + 0.5) * L2; rail.push(new THREE.BoxGeometry(L2 - 0.22, 0.11, 0.13).translate(xm, ry + 0.74, zr), new THREE.BoxGeometry(L2 - 0.22, 0.1, 0.11).translate(xm, ry + 0.22, zr)); }
      }
      g.add(new THREE.Mesh(mergeGeometries(rail.map((q) => q.toNonIndexed())), oldStone));
      { // 下水石阶：从平台外沿往湖里，一直下到水面上 0.15 米（园地高 GY，水面在局部 −GY）
        const st = stairsGeo(2 * GAP - 0.1, top, -GY + 0.15, 0.34, 0.17, 0.6), m = new THREE.Mesh(meterUV(st.geo.clone(), 3), edgeStone);
        if (ws < 0) m.rotation.y = Math.PI; m.position.z = zEdge; g.add(m); }
      for (const sx of [-1, 1]) { // 平台两头：台阶下到岸上（驳岸石条顶 0.06）
        const w3 = depth - CW - 0.1, st = stairsGeo(w3, top, 0.06), m = new THREE.Mesh(meterUV(st.geo.clone(), 3), edgeStone);
        m.rotation.y = sx * Math.PI / 2; m.position.set(sx * PW / 2, 0, z0 + ws * (depth - CW) / 2); g.add(m); }
      g.position.set(b.x, GY, b.z); g.rotation.y = b.rot; add(g, `${b.name}临水平台`);
      paved.push(rect(b, -PW / 2, PW / 2, Math.min(z0, z0 + ws * depth), Math.max(z0, z0 + ws * depth)));
    }
    return h;
  };
  for (const [k, b] of d.longBuildings.entries()) { longBuilding(b, 41 + k); yield; }
  longBuilding(d.mainHall, 19, { big: true }); // 主楼（今 1 号楼位置）：两层、比别的大，正面朝东对湖
  const L = d.longHall;
  longBuilding(L, 21, { photo: true });

  yield;
  // ---- 门亭：贴照片那栋长楼正面当中，高台 + 石阶 + 实心石栏板 ----
  { const P = d.gatePavilion, t = new THREE.Group();
    const hall = createHall({ width: P.width, depth: P.depth, bays: 1, storeys: 1, storey1: P.column, roofOver: 0.85, roofHeight: 1.7, lift: 0.75, front: 'open', back: 'open', sides: 'open', aged: 0.4, agedSeed: 23 });
    hall.position.y = P.platform; if (!FD) t.add(hall);
    const PW = P.width + 0.9, PD = P.depth + 0.7;
    t.add(new THREE.Mesh(new THREE.BoxGeometry(PW, P.platform - 0.06 + 1, PD).translate(0, (P.platform - 0.06 - 1) / 2, 0), c.stone));
    t.add(new THREE.Mesh(new THREE.BoxGeometry(PW + 0.04, 0.06, PD + 0.04).translate(0, P.platform - 0.03, 0), slabMat));
    const sw = 3.0, st = stairsGeo(sw, P.platform, 0);
    t.add(new THREE.Mesh(st.geo.translate(0, 0, PD / 2 + 0.02), c.stone));
    t.add(new THREE.Mesh(stairParapets(sw, P.platform, 0, st.run + 0.3).translate(0, 0, PD / 2 + 0.02), c.stone));
    // 门亭三面（左右、前）台边矮栏板，前面留台阶口
    const rail: THREE.BufferGeometry[] = [];
    for (const s of [-1, 1]) rail.push(new THREE.BoxGeometry(0.18, 0.6, PD - 0.3).translate(s * (PW / 2 - 0.12), P.platform + 0.3, -0.15));
    for (const s of [-1, 1]) rail.push(new THREE.BoxGeometry((PW - sw) / 2 - 0.35, 0.6, 0.18).translate(s * (sw / 2 + 0.22 + ((PW - sw) / 2 - 0.35) / 2), P.platform + 0.3, PD / 2 - 0.12));
    t.add(new THREE.Mesh(mergeGeometries(rail), c.stone));
    const back = L.depth / 2 + 0.3 + 0.35 + PD / 2; // 亭台背面离长楼台明 35 厘米
    const [px, pz] = W(L, 0, back); t.position.set(px, GY, pz); t.rotation.y = L.rot; add(t, '门亭'); }

  yield;
  // ---- 内院（照 Ar01-033）：卵石满铺 + 条石路（两边深色卵石收边）+ 椭圆花坛 ----
  const pebble = new THREE.MeshStandardMaterial({ map: pebbleTexture(), color: '#e2d9c8', roughness: 0.95 });
  const pebbleDark = new THREE.MeshStandardMaterial({ map: pebbleTexture(), color: '#7a7770', roughness: 0.95, side: THREE.DoubleSide });
  const strip = new THREE.MeshStandardMaterial({ map: pathTexture(), color: '#cfcabe', roughness: 0.93, side: THREE.DoubleSide });
  paved.push(d.court.poly);
  { const m = new THREE.Mesh(pavedPatch(d.court.poly, GY + 0.06), pebble); m.receiveShadow = true; add(m, '内院卵石地');
    const r = pavedRibbon(d.courtPath, 2.0, G, 0.12, 0.4); // 条石 1.2 + 两边深色卵石各 0.4，比卵石地高 6 厘米
    add(new THREE.Mesh(r.surface, strip), '内院条石路'); add(new THREE.Mesh(r.edges!, pebbleDark), '条石路卵石收边');
    const [bx, bz, ra, rb] = d.court.bed, sh = new THREE.Shape(), sh2 = new THREE.Shape();
    sh.absellipse(0, 0, ra + 0.15, rb + 0.15, 0, Math.PI * 2, false); sh.holes.push(new THREE.Path().absellipse(0, 0, ra, rb, 0, Math.PI * 2, true));
    const curb = new THREE.ExtrudeGeometry(sh, { depth: 0.6, bevelEnabled: false, curveSegments: 40 }).rotateX(-Math.PI / 2).translate(bx, GY - 0.35, bz);
    add(new THREE.Mesh(curb, c.stone), '花坛边石'); /* 边石顶 GY+0.25 */
    sh2.absellipse(0, 0, ra, rb, 0, Math.PI * 2, false);
    const soil = new THREE.ExtrudeGeometry(sh2, { depth: 0.3, bevelEnabled: false, curveSegments: 40 }).rotateX(-Math.PI / 2).translate(bx, GY - 0.12, bz);
    add(new THREE.Mesh(soil, new THREE.MeshStandardMaterial({ color: '#3d3423', roughness: 1 })), '花坛土'); /* 土面 GY+0.18 */
    // 沿阶草：一圈低矮深绿草丛（细长锥）
    const tufts: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 46; k++) { const a = (k / 46) * Math.PI * 2, x = bx + Math.cos(a) * (ra - 0.25), z = bz + Math.sin(a) * (rb - 0.25); tufts.push(new THREE.ConeGeometry(0.2, 0.35, 5).translate(x, GY + 0.35, z)); }
    add(new THREE.Mesh(mergeGeometries(tufts), new THREE.MeshStandardMaterial({ color: '#2c3b1e', roughness: 1 })), '沿阶草'); }

  yield;
  // ---- 内院东侧单层白墙屋（照片右边） ----
  if (FD) plinthBox(d.sideHouse, d.sideHouse.width + 0.6, d.sideHouse.depth + 0.6, 0.35, '内院东屋台基');
  else { const S = d.sideHouse, h = createGableHouse({ width: S.width, depth: S.depth, wallHeight: 3.2, roofHeight: 1.8, front: 'doorWindows', back: 'wall', aged: 0.45, agedSeed: 25, base: 0.35 }, c.stone);
    h.position.set(S.x, GY, S.z); h.rotation.y = S.rot; add(h, '内院东屋'); }

  yield;
  // ---- 刘氏家祠：门屋（硬山）→ 石板院 → 祠（三间）→ 祭坛 → 月华池 → 扇形生圹，一圈白墙围着 ----
  { const S = d.shrine;
    const gh = createGableHouse({ width: S.gate.width + 2, depth: S.gate.depth, wallHeight: 3.6, roofHeight: 2.0, front: 'door', back: 'door', aged: 0.4, agedSeed: 27, base: 0.3 }, c.stone);
    if (FD) plinthBox({ x: S.gate.x, z: S.gate.z, rot: E }, S.gate.width + 2.6, S.gate.depth + 0.6, 0.3, '家祠门屋台基'); else { gh.position.set(S.gate.x, GY, S.gate.z); gh.rotation.y = E; add(gh, '家祠门屋'); }
    const hh = hallOnPlinth({ width: S.hall.width, depth: S.hall.depth, bays: 3, storeys: 1, storey1: 4.2, roofOver: 1.0, roofHeight: 2.8, lift: 0.7, front: 'lattice', back: 'wall', frontBays: ['geshan', 'geshan', 'geshan'], backBays: ['wall', 'wall', 'wall'], aged: 0.35, agedSeed: 28 }, { plinth: 0.6, steps: 'front', stone: c.stone, floor: slabMat, name: '刘氏家祠', noHall: FD });
    hh.position.set(S.hall.x, GY, S.hall.z); hh.rotation.y = E; add(hh, '刘氏家祠');
    const z0 = S.gate.z - (S.gate.width + 2) / 2 - 0.45, z1 = S.gate.z + (S.gate.width + 2) / 2 + 0.45, xw = S.tombs.x - S.tombs.r - 3.5, xe = S.gate.x - S.gate.depth / 2 + 0.5;
    if (FD) wallBase([[xe, z0], [xw, z0], [xw, z1], [xe, z1]], G, 0.5, '家祠院墙墙基'); else { const ww = createGardenWall({ path: [[xe, z0], [xw, z0], [xw, z1], [xe, z1]], height: 2.6, seed: 71, aged: 0.6 }, G); add(ww, '家祠院墙'); }
    paved.push([[xe + 3, z0 - 0.5], [xw - 0.5, z0 - 0.5], [xw - 0.5, z1 + 0.5], [xe + 3, z1 + 0.5]]);
    // 门屋和祠之间的石板院（比地面高 6 厘米），不进祠的台明、台阶
    const yard = pavedPatch([[xe - 0.6, z0 + 0.3], [S.hall.x + S.hall.depth / 2 + 0.3 + 0.95, z0 + 0.3], [S.hall.x + S.hall.depth / 2 + 0.3 + 0.95, z1 - 0.3], [xe - 0.6, z1 - 0.3]], GY + 0.06);
    add(new THREE.Mesh(yard, slabMat), '家祠石板院');
    // 祭坛：一块条石台
    add(new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.75, 2.6).translate(S.altar[0], GY + 0.75 / 2 - 0.2, S.altar[1]), c.stone), '祭坛');
    // 月华池：月牙形，条石池岸（顶比地面高 10 厘米），水面 = 园内水池同一面镜子
    { const poly = moonPond(d), sh = new THREE.Shape(crescent(S.pond, 4.75, 3.45, 2.2).map(([x, z]) => new THREE.Vector2(x, -z)));
      sh.holes.push(new THREE.Path(poly.map(([x, z]) => new THREE.Vector2(x, -z))));
      const rim = new THREE.ExtrudeGeometry(sh, { depth: GY + 0.1 - 0.2, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, 0.2, 0);
      add(new THREE.Mesh(rim, c.stone), '月华池池岸'); }
    // 生圹：十穴，扇形排开、朝东；白条石砌的圹台 + 土冢
    { const T = S.tombs, white = new THREE.MeshStandardMaterial({ color: '#cfcbc1', roughness: 0.9 }), earth = new THREE.MeshStandardMaterial({ color: '#4a4a2c', roughness: 1 });
      const ws: THREE.BufferGeometry[] = [], es: THREE.BufferGeometry[] = [];
      for (let k = 0; k < T.n; k++) {
        const a = Math.PI - 0.95 + (1.9 * k) / (T.n - 1), x = T.x + T.r * Math.cos(a), z = T.z + T.r * Math.sin(a), rot = Math.atan2(-Math.cos(a), -Math.sin(a));
        const m = new THREE.Matrix4().makeRotationY(rot).setPosition(x, GY, z);
        ws.push(new THREE.BoxGeometry(1.8, 0.45, 2.8).translate(0, 0.2, 0).applyMatrix4(m)); // 圹台
        ws.push(new THREE.BoxGeometry(1.2, 0.75, 0.16).translate(0, 0.42 + 0.37, 1.25).applyMatrix4(m)); // 墓前石（立在圹台前沿）
        es.push(new THREE.SphereGeometry(0.75, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.75, 1.5).translate(0, 0.42, -0.2).applyMatrix4(m)); // 土冢
      }
      add(new THREE.Mesh(mergeGeometries(ws), white), '生圹'); add(new THREE.Mesh(mergeGeometries(es), earth), '生圹土冢'); } }

  yield;
  // ---- 临湖碑亭（放御赐匾牌）：方亭，台阶朝西接园路 ----
  { const T = d.tabletPavilion, p = createStelePavilion({ ...DEFAULT_PAVILION, span: 4.0, columnHeight: 3.2, overhang: 1.25, roofHeight: 2.3, baseHeight: 0.6, steps: true, content: 'stele', steleFront: true });
    if (FD) plinthBox({ x: T.x, z: T.z, rot: 0 }, 5.6, 5.6, 0.36, '御碑亭台基'); else { p.position.set(T.x, GY - 0.8, T.z); p.rotation.y = Math.PI; add(p, '御碑亭'); } }

  yield;
  // ---- 湖山春晓水榭：一半架在水上，条石台面 + 石墩 ----
  { const H = d.waterHall, t = new THREE.Group();
    if (!FD) t.add(createHall({ width: H.width, depth: H.depth, bays: 3, storeys: 1, storey1: 3.2, roofOver: 1.0, roofHeight: 2.0, lift: 0.7, front: 'lattice', back: 'lattice', sides: 'wall', doorBays: [1], backDoorBays: [1], aged: 0.4, agedSeed: 31 }));
    const DW = H.width + 1.2, DD = H.depth + 1.4;
    t.add(new THREE.Mesh(new THREE.BoxGeometry(DW, 0.3, DD).translate(0, -0.15, 0), c.stone));
    for (const sx of [-1, 0, 1]) for (const sz of [1, 0.25]) t.add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 2.6, 0.6).translate(sx * (DW / 2 - 0.5), -0.3 - 1.3, sz * (DD / 2 - 0.5)), c.stone)); // 水里一侧（+z = 朝湖）石墩，顶在台面板底下
    t.position.set(H.x, GY + 0.35, H.z); t.rotation.y = E; add(t, '湖山春晓水榭'); }

  yield;
  // ---- 望山楼：两层、一圈回廊，挪到北岛西头水边，朝南看大水面 ----
  if (!d.wangshan.removed) { const S = d.wangshan, h = hallOnPlinth({ width: S.width, depth: S.depth, bays: 3, storeys: 2, storey1: 3.6, storey2: 3.3, upperInset: 0.4, skirtOver: 1.2, veranda: S.veranda, roofOver: 1.2, roofHeight: 2.8, lift: 0.75, front: 'lattice', back: 'window', aged: 0.3, agedSeed: 33 }, { plinth: 0.5, steps: 'both', stone: c.stone, floor: slabMat, name: '望山楼', stepLo: 0.12 });
    h.position.set(S.x, GY, S.z); add(h, '望山楼');
    const B = { x: S.x, z: S.z, rot: 0 }, PD = S.depth + 2 * S.veranda + 0.6, PW = S.width + 2 * S.veranda + 0.6; paved.push(rect(B, -PW / 2, PW / 2, -PD / 2, PD / 2));
    yard(B, PW / 2 + 1, -PD / 2 - 0.02, -1, 6, '望山楼院子'); yard(B, PW / 2 + 1, PD / 2 + 0.02, 1, 3, '望山楼临水石台'); }
  yield;
  // ---- 梦香阁：两层小阁，挪到南岛南头水边，朝西 ----
  { const S = d.mengxiang, h = hallOnPlinth({ width: S.width, depth: S.depth, bays: 3, storeys: 2, storey1: 3.4, storey2: 3.0, upperInset: 0.6, skirtOver: 1.0, roofOver: 1.0, roofHeight: 2.4, lift: 0.8, front: 'window', back: 'window', aged: 0.3, agedSeed: 35 }, { plinth: 0.5, steps: 'both', stone: c.stone, floor: slabMat, name: '梦香阁', stepLo: 0.12, noHall: FD });
    h.position.set(S.x, GY, S.z); h.rotation.y = -E; add(h, '梦香阁');
    const B = { x: S.x, z: S.z, rot: -E }, PD = S.depth + 0.6, PW = S.width + 0.6; paved.push(rect(B, -PW / 2, PW / 2, -PD / 2, PD / 2));
    yard(B, PW / 2 + 1, -PD / 2 - 0.02, -1, 6, '梦香阁院子'); yard(B, PW / 2 + 1, PD / 2 + 0.02, 1, 3, '梦香阁临水石台'); }
  yield;
  // ---- 竹亭（水竹居）、桥 ----
  { const B = d.bambooPavilion, p = createStelePavilion({ ...DEFAULT_PAVILION, span: 3.2, columnHeight: 2.8, overhang: 1.0, roofHeight: 2.0, baseHeight: 0.35, steps: true, content: 'none' });
    if (FD) plinthBox({ x: B.x, z: B.z, rot: 0 }, 4.4, 4.4, 0.32, '竹亭台基'); else { p.position.set(B.x, GY - 0.8, B.z); p.rotation.y = Math.PI; add(p, '水竹居（竹亭）'); } }
  if (!FD) for (const b of d.bridges) add(createFlatBridge({ path: b.pts, width: b.rail === 'none' ? 1.5 : 2.6, deckY: b.deck, span: 3.0, rail: b.rail }, { deck: c.stone, pier: c.stone }), b.name);
  yield;
  // ---- 码头：北岛东岸，石阶下水（每级 0.17 × 0.34），两边条石墙；驳岸在这里照旧，台阶贴在驳岸外 ----
  { const D2 = d.dock, t = new THREE.Group(), st = stairsGeo(D2.width, GY + 0.06, -0.9, 0.34, 0.17);
    t.add(new THREE.Mesh(st.geo.translate(0, 0, STRIP_OUT + 0.02), c.stone));
    for (const s of [-1, 1]) t.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, GY + 0.06 + 1.6 + 0.12, st.run + 0.2).translate(s * (D2.width / 2 + 0.25), (GY + 0.18 - 1.6) / 2, STRIP_OUT + 0.02 + (st.run + 0.2) / 2), c.stone));
    let ex = D2.x; for (let k = 0; k < 60 && liuLand(d, ex, D2.z); k++) ex += 0.25; // 往东找到岸线
    t.position.set(ex, 0, D2.z); t.rotation.y = E; add(t, '码头'); }
  yield;
  // ---- 丁家山脚一道连续院墙（第三轮用户："这个大门是怎么回事？断了？谁都可以绕进来？"）：离岸线 4 米，两头砌进水里；门楼骑在墙上、正对东北角石桥 ----
  { const Wl = d.shoreWall, P = Wl.pts, Gt = d.gate;
    // 墙线上离门楼最近的一段，定门楼朝向（正面朝外 = 背着水）
    let bi = 0, bd = 1e9; for (let i = 0; i + 1 < P.length; i++) { const [ax, az] = P[i], [bx, bz] = P[i + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz, t = Math.max(0, Math.min(1, ((Gt.x - ax) * dx + (Gt.z - az) * dz) / L2)), dd = Math.hypot(ax + dx * t - Gt.x, az + dz * t - Gt.z); if (dd < bd) { bd = dd; bi = i; } }
    const [ax, az] = P[bi], [bx, bz] = P[bi + 1], ul = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / ul, uz = (bz - az) / ul;
    let nx = -uz, nz = ux; if (liuLand(d, Gt.x + nx * 8, Gt.z + nz * 8) && !liuLand(d, Gt.x - nx * 8, Gt.z - nz * 8)) { /* 正面朝岸上 */ } else if (!inPoly(d.westShore, Gt.x + nx * 8, Gt.z + nz * 8)) { nx = -nx; nz = -nz; }
    const rot = Math.atan2(nx, nz), gy = G(Gt.x, Gt.z), t = new THREE.Group();
    t.add(new THREE.Mesh(new THREE.BoxGeometry(7.4, 1.0, 5.4).translate(0, -0.2, 0), c.stone));
    const h = createHall({ width: 6.4, depth: 4.4, bays: 3, storeys: 1, storey1: 3.6, roofOver: 1.0, roofHeight: 2.0, lift: 0.7, front: 'lattice', back: 'lattice', plainFront: ['wall', 'door', 'wall'], plainBack: ['wall', 'door', 'wall'], aged: 0.4, agedSeed: 37 }); h.position.y = 0.3; if (!FD) t.add(h);
    t.position.set(Gt.x, gy, Gt.z); t.rotation.y = rot; add(t, '门楼');
    // 墙在门楼两山处断开、两头插进门楼山墙 10 厘米；伸进水里那截按水面上 0.3 米算墙高、墙脚埋到水下（照蒋庄）
    const cum: number[] = [0]; for (let k = 1; k < P.length; k++) cum.push(cum[k - 1] + Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]));
    const pAt = (sv: number): P2 => { let k = 1; while (k < P.length - 1 && cum[k] < sv) k++; const t = (sv - cum[k - 1]) / (cum[k] - cum[k - 1]); return [P[k - 1][0] + (P[k][0] - P[k - 1][0]) * t, P[k - 1][1] + (P[k][1] - P[k - 1][1]) * t]; };
    const cutAt = (_pts: P2[], s0: number, s1: number): P2[] => [pAt(s0), ...P.filter((_, k) => cum[k] > s0 + 0.05 && cum[k] < s1 - 0.05), pAt(s1)]; // 墙线上弧长 s0 到 s1 那一截
    let sg = 0; { let acc = 0; for (let i = 0; i < bi; i++) acc += Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]); sg = acc + ((Gt.x - ax) * ux + (Gt.z - az) * uz); }
    let total = 0; for (let i = 0; i + 1 < P.length; i++) total += Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]);
    const WG = c.wallGround ?? G, GW = (x: number, z: number) => Math.max(WG(x, z), 0.3); /* 主场景传实际看得见的地面（12-04，只改这一道墙） */
    for (const [s0, s1] of [[0, sg - Wl.gateHalf + 0.25], [sg + Wl.gateHalf - 0.25, total]]) /* 墙头插进门楼山墙 15 厘米（山墙厚 30）：端面藏在山墙里，不和山墙外皮同平面（Z01） */ { const pts = cutAt(P, s0, s1); if (pts.length > 1) { if (FD) wallBase(pts, GW, 0.42, '丁家山脚院墙墙基'); else add(createGardenWall({ path: pts, height: Wl.height, seed: 73 + Math.round(s0), aged: 0.75 }, GW), '丁家山脚院墙'); } } }

  yield;
  // ---- 岛岸：楼前、平台、桥头、码头处砌块石驳岸（一段段：岸线往里 2 米到往外 0.4 米，砌到水下 1.6 米）；其余是土岸、草坡入水（地形做） ----
  { const rub = rubbleTexture(); const bankMat = new THREE.MeshStandardMaterial({ map: rub, color: '#77736a', roughness: 0.97, side: THREE.DoubleSide }), capMat = new THREE.MeshStandardMaterial({ map: slabTex, color: '#8d887e', roughness: 0.92, side: THREE.DoubleSide }); // 顶面颜色同临水平台
    for (const ring of [d.islands.A, d.islands.B]) {
      let A2 = 0; for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; A2 += a[0] * b[1] - b[0] * a[1]; }
      const sOut: 1 | -1 = A2 > 0 ? -1 : 1; // offsetLine 的左手法向朝外为正
      // 岸线每 1 米取点，连续的硬岸点成一段
      const dense: P2[] = []; for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]))); for (let k = 0; k < n; k++) dense.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); }
      const hard0 = dense.map(([x, z]) => isHard(d, x, z)), hard = hard0.map((_, i) => { for (let k = -4; k <= 4; k++) if (hard0[(i + k + dense.length) % dense.length]) return true; return false; }); // 前后 4 米内有硬岸就算硬岸：不留一两米的土岸缺口
      let st = hard.findIndex((h2) => !h2); if (st < 0) st = 0;
      const runs: P2[][] = []; let cur: P2[] = [];
      if (hard.every((h2) => h2)) runs.push([...dense, dense[0], dense[1]]); // 整圈都是硬岸：首尾接上（不然接口处留一道 1 米宽的缺口）
      else for (let k = 0; k <= dense.length; k++) { const i = (st + k) % dense.length; if (hard[i] && k < dense.length) cur.push(dense[i]); else { if (cur.length > 2) runs.push(cur); cur = []; } }
      for (const r of runs) { // 里外两条线都从岸线直接偏（原来先往里偏再往外偏回来，岸线急转处外立面折没了一段，露出后面的土坡）
        const inn = offsetLine(r, -sOut * STRIP_IN), out = offsetLine(r, sOut * STRIP_OUT), top = GY + 0.06, bot = -1.6, pos: number[] = [], posT: number[] = [];
        const quad = (arr: number[], a2: number[], b2: number[], c2: number[], d2: number[]) => arr.push(...a2, ...b2, ...c2, ...a2, ...c2, ...d2);
        for (let i = 0; i + 1 < r.length; i++) { quad(posT, [inn[i][0], top, inn[i][1]], [inn[i + 1][0], top, inn[i + 1][1]], [out[i + 1][0], top, out[i + 1][1]], [out[i][0], top, out[i][1]]); quad(pos, [out[i][0], top, out[i][1]], [out[i + 1][0], top, out[i + 1][1]], [out[i + 1][0], bot, out[i + 1][1]], [out[i][0], bot, out[i][1]]); }
        for (const k of [0, r.length - 1]) quad(pos, [inn[k][0], top, inn[k][1]], [out[k][0], top, out[k][1]], [out[k][0], bot, out[k][1]], [inn[k][0], bot, inn[k][1]]);
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); wallUV(g, -1.6, 3); add(new THREE.Mesh(g, bankMat), '块石驳岸');
        // 驳岸顶面单独做：条石铺面按米贴（原来和立面一起用 wallUV，水平面上被拉成一道道深色长条纹，12-04 用户："很假的黑色条纹"）
        const gt = new THREE.BufferGeometry(); gt.setAttribute('position', new THREE.Float32BufferAttribute(posT, 3)); gt.computeVertexNormals(); add(new THREE.Mesh(meterUV(gt, 4), capMat), '驳岸顶条石'); }
    } }


  yield;
  // ---- 园路：青砖侧砌，主路（东北角石桥 → 两岛间石桥）+ 岔路（起头斜切齐主路路面边，主路收边在岔口留缺口）；离地 12 厘米（驳岸石条顶 6 厘米，Z01） ----
  { const brick = new THREE.MeshStandardMaterial({ map: sideBrickTexture(), roughness: 0.93, side: THREE.DoubleSide }), edge = new THREE.MeshStandardMaterial({ map: sideBrickTexture(), color: '#8c8c8c', roughness: 0.93, side: THREE.DoubleSide });
    const HW = 1.8, BW = 1.4, hosts: Record<string, { pts: P2[]; w: number; gaps: { side: -1 | 1; p0: P2; p1: P2 }[]; lift: number }> = { spine: { pts: d.paths.spine, w: HW, gaps: [], lift: 0.18 } }; /* 园路比院子石板（12 厘米）高 6 厘米 */
    for (const b of d.paths.branches) hosts[b.name] = { pts: b.pts, w: BW, gaps: [], lift: b.host ? (b.host === 'spine' ? 0.24 : 0.3) : 0.18 }; /* 岔路比它接的路高 6 厘米：岔口两条路的收边角上会叠一小块（Z01） */
    const clips: Record<string, { a: P2; b: P2; off: number } | undefined> = {};
    for (const b of d.paths.branches) if (b.host) { const h = hosts[b.host], j = branchJoin(h.pts, h.w, 0.12, b.pts, BW); h.gaps.push(j.gap); clips[b.name] = j.clip; }
    for (const [name, h] of Object.entries(hosts)) {
      const r = pavedRibbon(h.pts, h.w, G, h.lift, 0.12, { clip: clips[name], gaps: h.gaps });
      add(new THREE.Mesh(r.surface, brick), `园路（${name === 'spine' ? '主路' : name}）`); add(new THREE.Mesh(r.edges!, edge), `园路收边（${name === 'spine' ? '主路' : name}）`);
    } }

  yield;
  // ---- 树 ----
  if (FD) return grp; // 地基版到这里为止（树、芭蕉、竹、蕉石鸣琴以后放）
  const Y = (x: number, z: number) => G(x, z);
  d.magnolia.forEach(([x, z], k) => grp.add(treeAt('mid', 3100 + k * 7, 0.72, x, z, Y(x, z), '#4d6a3c'))); // 广玉兰（照片：年轻、5–6 米）
  d.smallTrees.forEach(([x, z], k) => grp.add(treeAt('mid', 3200 + k * 11, 0.55 + (k % 3) * 0.08, x, z, Y(x, z))));
  { const [bx, bz] = d.court.bed; grp.add(treeAt('mid', 3290, 0.55, bx, bz, GY + 0.18)); } // 花坛当中那棵
  // 岸边垂柳：沿园里两岛岸线每 22 米一棵，岸里 3.5 米（驳岸石条外），离房子、桥头 6 米以上
  { const avoid: P2[] = [...d.longBuildings, L, d.mainHall, ...(d.wangshan.removed ? [] : [d.wangshan]), d.mengxiang, d.waterHall, d.tabletPavilion, d.bambooPavilion].map((b) => [b.x, b.z] as P2).concat(d.bridges.flatMap((b) => [b.pts[0], b.pts[b.pts.length - 1]]));
    let k = 0;
    for (const ring of [d.islands.A, d.islands.B]) { let acc = 0;
      for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); acc += l; if (acc < 22) continue; acc = 0;
        const nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l; let x = a[0] + nx * 3.5, z = a[1] + nz * 3.5; if (!liuIsland(d, x, z)) { x = a[0] - nx * 3.5; z = a[1] - nz * 3.5; }
        if (!liuInGarden(d, x, z) || polyDist(ring, x, z) < 3 || isHard(d, a[0], a[1]) || avoid.some(([ax, az]) => Math.hypot(ax - x, az - z) < 13)) continue; // 柳种在土岸上（块石驳岸前不种）
        grp.add(treeAt('willow', 3300 + (k++) * 13, 0.78 + (k % 3) * 0.08, x, z, G(x, z))); } } }
  d.camphor.forEach(([x, z], k) => { const { trunk, leaves } = buildSpeciesTree('camphor', 3400 + k * 17, { height: 9 + (k % 3) * 2 }); const t = new THREE.Group(); t.add(new THREE.Mesh(trunk, barkMaterial()), new THREE.Mesh(leaves, createLeafMaterial('#ffffff', speciesLeafTexture('camphor')))); t.position.set(x, Y(x, z) - 0.05, z); t.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true; }); grp.add(t); });
  // 芭蕉：几片大叶子（扁平长椭圆片）丛生
  for (const [x, z] of d.banana) { const leaves: THREE.BufferGeometry[] = []; for (let k = 0; k < 9; k++) { const a = k * 2.4, tilt = 0.5 + (k % 3) * 0.2; const l = new THREE.PlaneGeometry(0.55, 1.9).translate(0, 0.95, 0).rotateX(-tilt).rotateY(a).translate(0, 1.0 + (k % 4) * 0.25, 0); leaves.push(l); }
    const stem = new THREE.CylinderGeometry(0.09, 0.12, 1.4, 6).translate(0, 0.7, 0);
    const bg = new THREE.Group(); bg.add(new THREE.Mesh(mergeGeometries(leaves), new THREE.MeshStandardMaterial({ color: '#3e5a26', roughness: 0.8, side: THREE.DoubleSide })), new THREE.Mesh(stem, new THREE.MeshStandardMaterial({ color: '#4f5a33', roughness: 0.9 })));
    bg.position.set(x, Y(x, z), z); bg.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true; }); add(bg, '芭蕉'); }
  const culm = bambooCulmTexture(); culm.wrapS = culm.wrapT = THREE.RepeatWrapping;
  const culmMat = new THREE.MeshStandardMaterial({ map: culm, roughness: 0.6 }), bLeaf = createLeafMaterial('#ffffff', speciesLeafTexture('bamboo'));
  d.bamboo.forEach(([x, z], k) => { const { trunk, leaves } = buildSpeciesTree('bamboo', 3500 + k * 13, { height: 6.5 + (k % 3) }); const t = new THREE.Group(); t.add(new THREE.Mesh(trunk, culmMat), new THREE.Mesh(leaves, bLeaf)); t.position.set(x, Y(x, z) - 0.05, z); t.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true; }); grp.add(t); });

  yield;
  // ---- 蕉石鸣琴：丁家山东北麓一道石壁 + 立石"蕉屏"（1911 照片是荒坡老树；康有为题字 1920 年才有，不做） ----
  { const J = d.jiaoshi, rockMat = new THREE.MeshStandardMaterial({ color: '#6b675d', roughness: 1, flatShading: true });
    const g = new THREE.IcosahedronGeometry(1, 2), p = g.getAttribute('position');
    for (let k = 0; k < p.count; k++) { const x = p.getX(k), y = p.getY(k), z = p.getZ(k), n = 1 + 0.18 * Math.sin(x * 5.1 + y * 3.3) * Math.cos(z * 4.7); p.setXYZ(k, x * 4 * n, y * 2.2 * n + 1.2, z * 1.6 * n); }
    g.computeVertexNormals();
    const wallR = new THREE.Mesh(g, rockMat); wallR.position.set(J.x, G(J.x, J.z) - 0.6, J.z); wallR.rotation.y = 0.6; add(wallR, '蕉石鸣琴石壁');
    const screen = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.4, 0.35, 4, 6, 1), rockMat); { const q = screen.geometry.getAttribute('position'); for (let k = 0; k < q.count; k++) q.setX(k, q.getX(k) * (1 - 0.25 * Math.abs(q.getY(k)) / 1.2)); screen.geometry.computeVertexNormals(); }
    screen.position.set(J.x + 3.2, G(J.x + 3.2, J.z + 3) + 1.1, J.z + 3); screen.rotation.y = 0.6; add(screen, '蕉屏'); }
  return grp;
}

/**
 * 地面（对象用 ground，地形网格用 terrain）：岛上平 groundY；岛岸 0.9 米内的地形压到水下（驳岸石条盖住）；
 * 西岸（丁家山脚）按主场景地形，岸边 15 米内顺坡到水面上 0.3；水里是湖底（−1.5 以下）。
 */
export function liuGround(d: LiuData, natural: (x: number, z: number) => number) {
  const GY = d.groundY, SOFT = 4.5; // 土岸：岸线往里 4.5 米从园地高顺坡下到水面下 0.5 米
  const [fx, fz, fr] = d.gardenGround.gateFlat;
  const soft = (e: number) => -0.5 + (GY + 0.5) * Math.pow(Math.min(1, e / SOFT), 0.8);
  const island = (x: number, z: number, forTerrain: boolean) => {
    const s = shoreAt(d, x, z);
    if (s.hard) return forTerrain && s.e < DEEP ? -1.5 : GY; // 块石驳岸：岸里 0.9 米内的地形压到水下，驳岸石条盖住
    return s.e < SOFT ? soft(s.e) : GY;
  };
  const ground = (x: number, z: number) => {
    if (liuIsland(d, x, z)) return island(x, z, false);
    if (Math.hypot(x - fx, z - fz) < fr && inPoly(d.westShore, x, z)) return GY; // 门楼里外、桥头落地那一小块整平
    if (inPoly(d.westShore, x, z)) { const e = polyDist(d.westShore, x, z); const n = natural(x, z); return e < 15 ? Math.max(Math.min(n, GY + e * 0.6), 0.3 + e * 0.12) : Math.max(n, 0.3 + e * 0.12); }
    const s = shoreAt(d, x, z); // 水里：土岸外 3 米内湖底顺坡（−0.5 → −1.5）
    return s.e < 3 && !s.hard ? Math.min(-0.5 - s.e / 3, natural(x, z)) : Math.min(natural(x, z), -1.5);
  };
  const terrain = (x: number, z: number) => (liuIsland(d, x, z) ? island(x, z, true) : ground(x, z));
  return { ground, terrain };
}
