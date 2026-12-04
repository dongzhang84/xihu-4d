import * as THREE from 'three';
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
import { createTaihuStone } from '../generators/taihuStone';
import { hallOnPlinth, stairsGeo, stairParapets, treeAt, embankment } from './siteKit';
import { inPoly } from '../design/terrainPatch';

/**
 * 刘庄（水竹居）1915 年设计稿，2026-12-04。用户："刘庄你要认真建模"。资料 docs/research/刘庄.md。
 * 照片 Ar01-033 里有的（长白墙楼、门亭、内院卵石地、椭圆花坛）照着做；其余按文献的名字和"建模取值"表推测。
 * 坐标是主场景世界坐标；园里地面平 groundY（1.8 米），groundAt 给地面高。
 */
type P2 = [number, number];
export interface LiuData {
  groundY: number; east: P2[]; west: P2[];
  wall: { height: number; gate: P2; gateWidth: number };
  longHall: { x: number; z: number; width: number; depth: number; bays: number; storey1: number; storey2: number };
  gatePavilion: { width: number; depth: number; column: number; platform: number };
  court: { poly: P2[]; bed: [number, number, number, number] };
  courtPath: P2[];
  sideHouse: { x: number; z: number; rot: number; width: number; depth: number };
  shrine: { gate: { x: number; z: number; width: number; depth: number }; hall: { x: number; z: number; width: number; depth: number }; altar: P2; pond: P2; tombs: { x: number; z: number; r: number; n: number } };
  tabletPavilion: { x: number; z: number };
  dock: { x: number; z: number; width: number };
  waterHall: { x: number; z: number; width: number; depth: number };
  wangshan: { x: number; z: number; width: number; depth: number; veranda: number };
  mengxiang: { x: number; z: number; width: number; depth: number };
  pond: { poly: P2[]; water: number };
  zigzag: P2[];
  bambooPavilion: { x: number; z: number };
  jiaoshi: { x: number; z: number };
  paths: { spine: P2[]; branches: { name: string; pts: P2[] }[] };
  magnolia: P2[]; smallTrees: P2[]; banana: P2[]; willows: P2[]; bamboo: P2[]; camphor: P2[];
}
export interface LiuCtx { stone: THREE.Material; groundAt: (x: number, z: number) => number }

/** 园界（东边临湖驳岸线 + 西、南、北墙线） */
export const liuGarden = (d: LiuData): P2[] => [...d.east, ...d.west.slice(1)];
/** 月华池：月牙形（外弧半径 R、内弧往西挪 off），中心 c，开口朝东（向祠） */
export function crescent(c: P2, R: number, r: number, off: number, n = 24): P2[] {
  const out: P2[] = [];
  const a0 = Math.acos(Math.min(1, (R * R - r * r + off * off) / (2 * R * off)));
  for (let i = 0; i <= n; i++) { const a = Math.PI - a0 + (2 * a0 * i) / n; out.push([c[0] + R * Math.cos(a), c[1] + R * Math.sin(a)]); }
  // 内弧：圆心 c + (−off, 0)，从下端回到上端
  const p0 = out[out.length - 1], p1 = out[0], cc: P2 = [c[0] - off, c[1]];
  const b0 = Math.atan2(p0[1] - cc[1], p0[0] - cc[0]), b1 = Math.atan2(p1[1] - cc[1], p1[0] - cc[0]);
  let db = b1 - b0; if (db < 0) db += Math.PI * 2;
  for (let i = 1; i < n; i++) { const b = b0 + (db * i) / n; out.push([cc[0] + r * Math.cos(b), cc[1] + r * Math.sin(b)]); }
  return out;
}
/** 月华池的形状参数（祠、主场景、设计页共用） */
export const moonPond = (d: LiuData): P2[] => crescent(d.shrine.pond, 4.2, 4.0, 2.2);

/** 水面多边形（三角化，世界坐标，给 createCanalWater） */
export function liuWaterTris(d: LiuData): number[] {
  const pos: number[] = [];
  for (const poly of [d.pond.poly, moonPond(d)]) {
    const g = new THREE.ShapeGeometry(new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, z))));
    const p = g.getAttribute('position'), ix = g.getIndex()!;
    for (let k = 0; k < ix.count; k++) { const i = ix.getX(k); pos.push(p.getX(i), d.pond.water, p.getY(i)); }
  }
  return pos;
}

export function createLiuzhuang(d: LiuData, c: LiuCtx): THREE.Group {
  const grp = new THREE.Group(); grp.name = '刘庄（水竹居）'; grp.userData.kind = '园林';
  const G = c.groundAt, GY = d.groundY;
  const add = (o: THREE.Object3D, name: string) => { o.name = name; o.traverse((q) => { if (q instanceof THREE.Mesh) { q.castShadow = true; q.receiveShadow = true; } }); grp.add(o); return o; };
  const slabMat = new THREE.MeshStandardMaterial({ map: squareTileTexture(), color: '#bdb8ac', roughness: 0.93 });
  const E = Math.PI / 2, W = -Math.PI / 2; // 朝东 / 朝西（hall 正面 +z）

  // ---- 长白墙楼（照片后面那排）：两层、腰檐 + 顶檐、全白墙；正面朝西对内院，底层几间开大花窗，当中一间是门亭后的门 ----
  const L = d.longHall;
  const lhp: HallParams = { width: L.width, depth: L.depth, bays: L.bays, storeys: 2, storey1: L.storey1, storey2: L.storey2, upperInset: 0.5, skirtOver: 1.0, roofOver: 1.1, roofHeight: 2.6, lift: 0.6, front: 'window', back: 'window',
    plainFront: ['wall', 'win', 'wall', 'door', 'wall', 'win', 'wall'], plainBack: ['win', 'wall', 'win', 'door', 'win', 'wall', 'win'], upperPlain: true, aged: 0.35, agedSeed: 21 }; /* 照片：整面白墙、不露柱，底层开龟背纹大花窗，上层不见窗 */
  const lh = hallOnPlinth(lhp, { plinth: 0.45, steps: 'none', stone: c.stone, floor: slabMat, name: '长白墙楼' });
  lh.position.set(L.x, GY, L.z); lh.rotation.y = W; add(lh, '长白墙楼');
  { // 背面（朝东）当中门口三级台阶
    const s = stairsGeo(2.4, 0.45, 0); const m = new THREE.Mesh(s.geo.translate(0, 0, L.depth / 2 + 0.3 + 0.02).applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI)), c.stone);
    const gs = new THREE.Group(); gs.add(m); gs.position.set(L.x, GY, L.z); gs.rotation.y = W; add(gs, '长白墙楼后门台阶'); }

  // ---- 门亭：贴长楼正面当中，高台 + 石阶 + 实心石栏板 ----
  { const P = d.gatePavilion, t = new THREE.Group();
    const hall = createHall({ width: P.width, depth: P.depth, bays: 1, storeys: 1, storey1: P.column, roofOver: 0.85, roofHeight: 1.7, lift: 0.75, front: 'open', back: 'open', sides: 'open', aged: 0.4, agedSeed: 23 });
    hall.position.y = P.platform; t.add(hall);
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
    t.position.set(L.x - back, GY, L.z); t.rotation.y = W; add(t, '门亭');
    grp.userData.gateFoot = [L.x - back - PD / 2 - st.run, L.z]; }

  // ---- 内院：卵石满铺 + 条石路（两边深色卵石收边）+ 椭圆花坛 ----
  const pebble = new THREE.MeshStandardMaterial({ map: pebbleTexture(), color: '#e2d9c8', roughness: 0.95 });
  const pebbleDark = new THREE.MeshStandardMaterial({ map: pebbleTexture(), color: '#7a7770', roughness: 0.95, side: THREE.DoubleSide });
  const strip = new THREE.MeshStandardMaterial({ map: pathTexture(), color: '#cfcabe', roughness: 0.93, side: THREE.DoubleSide });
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

  // ---- 内院南头单层白墙屋（照片右边） ----
  { const S = d.sideHouse, h = createGableHouse({ width: S.width, depth: S.depth, wallHeight: 3.2, roofHeight: 1.8, front: 'doorWindows', back: 'wall', aged: 0.45, agedSeed: 25, base: 0.35 }, c.stone);
    h.position.set(S.x, GY, S.z); h.rotation.y = S.rot; add(h, '内院南屋'); }

  // ---- 刘氏家祠：门屋（硬山）→ 石板院 → 祠（三间）→ 祭坛 → 月华池 → 扇形生圹，一圈白墙围着 ----
  { const S = d.shrine;
    const gh = createGableHouse({ width: S.gate.width + 2, depth: S.gate.depth, wallHeight: 3.6, roofHeight: 2.0, front: 'door', back: 'door', aged: 0.4, agedSeed: 27, base: 0.3 }, c.stone);
    gh.position.set(S.gate.x, GY, S.gate.z); gh.rotation.y = E; add(gh, '家祠门屋');
    const hh = hallOnPlinth({ width: S.hall.width, depth: S.hall.depth, bays: 3, storeys: 1, storey1: 4.2, roofOver: 1.0, roofHeight: 2.8, lift: 0.7, front: 'lattice', back: 'wall', frontBays: ['geshan', 'geshan', 'geshan'], backBays: ['wall', 'wall', 'wall'], aged: 0.35, agedSeed: 28 }, { plinth: 0.6, steps: 'front', stone: c.stone, floor: slabMat, name: '刘氏家祠' });
    hh.position.set(S.hall.x, GY, S.hall.z); hh.rotation.y = E; add(hh, '刘氏家祠');
    const z0 = S.gate.z - (S.gate.width + 2) / 2 - 0.45, z1 = S.gate.z + (S.gate.width + 2) / 2 + 0.45, xw = S.tombs.x - S.tombs.r - 3.5, xe = S.gate.x - S.gate.depth / 2 + 0.5;
    const ww = createGardenWall({ path: [[xe, z0], [xw, z0], [xw, z1], [xe, z1]], height: 2.6, seed: 71, aged: 0.6 }, G); add(ww, '家祠院墙');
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

  // ---- 临湖碑亭（放御赐匾牌）：方亭，台阶朝西接园路 ----
  { const T = d.tabletPavilion, p = createStelePavilion({ ...DEFAULT_PAVILION, span: 4.0, columnHeight: 3.2, overhang: 1.25, roofHeight: 2.3, baseHeight: 0.6, steps: true, content: 'stele', steleFront: true });
    p.position.set(T.x, GY - 0.8, T.z); p.rotation.y = Math.PI; add(p, '御碑亭'); }

  // ---- 湖山春晓水榭：一半架在水上，条石台面 + 石墩 ----
  { const H = d.waterHall, t = new THREE.Group();
    t.add(createHall({ width: H.width, depth: H.depth, bays: 3, storeys: 1, storey1: 3.2, roofOver: 1.0, roofHeight: 2.0, lift: 0.7, front: 'lattice', back: 'lattice', sides: 'wall', doorBays: [1], backDoorBays: [1], aged: 0.4, agedSeed: 31 }));
    const DW = H.width + 1.2, DD = H.depth + 1.4;
    t.add(new THREE.Mesh(new THREE.BoxGeometry(DW, 0.3, DD).translate(0, -0.15, 0), c.stone));
    for (const sx of [-1, 0, 1]) for (const sz of [1, 0.25]) t.add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 2.6, 0.6).translate(sx * (DW / 2 - 0.5), -0.3 - 1.3, sz * (DD / 2 - 0.5)), c.stone)); // 水里一侧（+z = 朝湖）石墩，顶在台面板底下
    t.position.set(H.x, GY + 0.35, H.z); t.rotation.y = E; add(t, '湖山春晓水榭'); }

  // ---- 望山楼：两层、一圈回廊，朝东看湖 ----
  { const S = d.wangshan, h = hallOnPlinth({ width: S.width, depth: S.depth, bays: 3, storeys: 2, storey1: 3.6, storey2: 3.3, upperInset: 0.4, skirtOver: 1.2, veranda: S.veranda, roofOver: 1.2, roofHeight: 2.8, lift: 0.75, front: 'lattice', back: 'window', aged: 0.3, agedSeed: 33 }, { plinth: 0.5, steps: 'both', stone: c.stone, floor: slabMat, name: '望山楼' });
    h.position.set(S.x, GY, S.z); h.rotation.y = E; add(h, '望山楼'); }
  // ---- 梦香阁：两层小阁 ----
  { const S = d.mengxiang, h = hallOnPlinth({ width: S.width, depth: S.depth, bays: 3, storeys: 2, storey1: 3.4, storey2: 3.0, upperInset: 0.6, skirtOver: 1.0, roofOver: 1.0, roofHeight: 2.4, lift: 0.8, front: 'window', back: 'window', aged: 0.3, agedSeed: 35 }, { plinth: 0.5, steps: 'front', stone: c.stone, floor: slabMat, name: '梦香阁' });
    h.position.set(S.x, GY, S.z); h.rotation.y = E; add(h, '梦香阁'); }

  // ---- 园内水池：黄石 / 条石池岸，曲桥，池东竹亭 ----
  { const poly = d.pond.poly, cx = poly.reduce((s, p) => s + p[0], 0) / poly.length, cz = poly.reduce((s, p) => s + p[1], 0) / poly.length;
    const outer = poly.map(([x, z]): P2 => { const dx = x - cx, dz = z - cz, l = Math.hypot(dx, dz); return [x + (dx / l) * 0.6, z + (dz / l) * 0.6]; });
    const sh = new THREE.Shape(outer.map(([x, z]) => new THREE.Vector2(x, -z))); sh.holes.push(new THREE.Path(poly.map(([x, z]) => new THREE.Vector2(x, -z))));
    add(new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: GY + 0.1 - 0.2, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, 0.2, 0), c.stone), '水池池岸');
    // 池岸上零星几块湖石
    for (const [k, i] of [[0, 1], [1, 4], [2, 7]] as const) { const r = createTaihuStone(0.9 + 0.3 * k, 40 + k); r.position.set(outer[i][0], GY - 0.1, outer[i][1]); add(r, '池边湖石'); }
    const br = createFlatBridge({ path: d.zigzag, width: 1.4, deckY: GY + 0.12, span: 2.6, rail: 'none' }, { deck: c.stone, pier: c.stone });
    add(br, '曲桥'); }
  { const B = d.bambooPavilion, p = createStelePavilion({ ...DEFAULT_PAVILION, span: 3.2, columnHeight: 2.8, overhang: 1.0, roofHeight: 2.0, baseHeight: 0.35, steps: true, content: 'none' });
    p.position.set(B.x, GY - 0.8, B.z); add(p, '水竹居（竹亭）'); }

  // ---- 院墙：北墙（当中大门）、西墙、南墙，两头砌进湖里 ----
  { const Wl = d.wall, GW = (x: number, z: number) => Math.max(G(x, z), 0.3);
    const [ne] = d.east, path: P2[] = [[ne[0] + 2.0, ne[1] - 0.6], ...[...d.west].reverse()];
    const s = d.west[0]; path.push([s[0] + 1.5, s[1] + 1.2]);
    const a = path[0], b = path[1], L2 = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L2, uz = (b[1] - a[1]) / L2, hw = Wl.gateWidth / 2;
    const tg = (Wl.gate[0] - a[0]) * ux + (Wl.gate[1] - a[1]) * uz, gx = a[0] + ux * tg, gz = a[1] + uz * tg; // 门中心投到墙线上（不在线上时构件不开门）
    grp.userData.gate = [gx, gz];
    const w = createGardenWall({ path, height: Wl.height, seed: 73, aged: 0.75, gates: [{ a: [gx - ux * hw, gz - uz * hw], b: [gx + ux * hw, gz + uz * hw] }] }, GW);
    add(w, '院墙'); }

  // ---- 临湖：条石驳岸 + 石栏（码头、水榭处断开） ----
  { const cut = (p: P2[], gaps: [number, number][]) => { const segs: P2[][] = []; let cur: P2[] = [];
      const dense: P2[] = []; for (let i = 0; i + 1 < p.length; i++) { const n = Math.ceil(Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]) / 1); for (let k = 0; k < n; k++) dense.push([p[i][0] + ((p[i + 1][0] - p[i][0]) * k) / n, p[i][1] + ((p[i + 1][1] - p[i][1]) * k) / n]); } dense.push(p[p.length - 1]);
      for (const q of dense) { if (gaps.some(([z0, z1]) => q[1] > z0 && q[1] < z1)) { if (cur.length > 1) segs.push(cur); cur = []; } else cur.push(q); }
      if (cur.length > 1) segs.push(cur); return segs; };
    const D = d.dock, H = d.waterHall;
    const bankSegs = cut(d.east, [[D.z - D.width / 2 - 0.4, D.z + D.width / 2 + 0.4], [H.z - (H.width + 1.2) / 2 + 0.3, H.z + (H.width + 1.2) / 2 - 0.3]]);
    const bankMat = new THREE.MeshStandardMaterial({ color: '#5a564e', roughness: 0.95, side: THREE.DoubleSide });
    for (const s of bankSegs) add(new THREE.Mesh(embankment(s, 0.6, GY + 0.06, -1.6, -1), bankMat), '条石驳岸');
    // 石栏：驳岸内沿退 0.3 米，方望柱 + 上下两道条石
    const railSegs = cut(d.east, [[D.z - D.width / 2 - 0.6, D.z + D.width / 2 + 0.6], [H.z - (H.width + 1.2) / 2 - 0.3, H.z + (H.width + 1.2) / 2 + 0.3], [d.tabletPavilion.z - 3.6, d.tabletPavilion.z + 3.6]]);
    const parts: THREE.BufferGeometry[] = [];
    for (const s of railSegs) for (let i = 0; i + 1 < s.length; i += 2) {
      const a = s[i], b = s[Math.min(i + 2, s.length - 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.5) continue;
      const ang = Math.atan2(b[0] - a[0], b[1] - a[1]), mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      parts.push(new THREE.BoxGeometry(0.2, 0.95, 0.2).translate(a[0], GY + 0.06 + 0.42, a[1]));
      parts.push(new THREE.BoxGeometry(0.13, 0.11, L - 0.2).rotateY(ang).translate(mx, GY + 0.06 + 0.74, mz));
      parts.push(new THREE.BoxGeometry(0.11, 0.1, L - 0.2).rotateY(ang).translate(mx, GY + 0.06 + 0.22, mz));
      if (i + 2 >= s.length - 1) parts.push(new THREE.BoxGeometry(0.2, 0.95, 0.2).translate(b[0], GY + 0.06 + 0.42, b[1]));
    }
    add(new THREE.Mesh(mergeGeometries(parts), c.stone), '临湖石栏');
    // 码头：从岸边石阶下水（每级 0.16 × 0.32），两边条石墙
    { const t = new THREE.Group(), st = stairsGeo(D.width, GY + 0.06, -0.9, 0.34, 0.17);
      t.add(new THREE.Mesh(st.geo, c.stone));
      for (const s of [-1, 1]) t.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, GY + 0.06 + 1.6 + 0.12, st.run + 0.2).translate(s * (D.width / 2 + 0.25), (GY + 0.18 - 1.6) / 2, (st.run + 0.2) / 2 - 0.2), c.stone));
      t.position.set(D.x - 0.3, 0, D.z); t.rotation.y = E; add(t, '码头'); } }

  // ---- 园路：青砖侧砌，主路（北门 → 南头梦香阁）+ 岔路（起头斜切齐主路路面边，主路收边在岔口留缺口） ----
  { const brick = new THREE.MeshStandardMaterial({ map: sideBrickTexture(), roughness: 0.93, side: THREE.DoubleSide }), edge = new THREE.MeshStandardMaterial({ map: sideBrickTexture(), color: '#8c8c8c', roughness: 0.93, side: THREE.DoubleSide });
    const HW = 1.8, BW = 1.4, spine = d.paths.spine, gaps: { side: -1 | 1; p0: P2; p1: P2 }[] = [];
    for (const b of d.paths.branches) {
      const onSpine = Math.abs(b.pts[0][0] - spine[3][0]) < 0.6 || b.name === '去水榭';
      const j = onSpine ? branchJoin(spine, HW, 0.12, b.pts, BW) : null; if (j) gaps.push(j.gap);
      const r = pavedRibbon(b.pts, BW, G, 0.06, 0.12, j ? { clip: j.clip } : {});
      add(new THREE.Mesh(r.surface, brick), `园路（${b.name}）`); add(new THREE.Mesh(r.edges!, edge), `园路收边（${b.name}）`);
    }
    const r = pavedRibbon(spine, HW, G, 0.06, 0.12, { gaps });
    add(new THREE.Mesh(r.surface, brick), '园路（主路）'); add(new THREE.Mesh(r.edges!, edge), '园路收边（主路）');
    // 大门外：门下一块条石、外面土路不铺
    const [gx, gz] = d.wall.gate; add(new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.25, 1.6).translate(gx, GY + 0.0, gz - 0.2), c.stone), '大门门槛石'); }

  // ---- 树 ----
  const Y = (x: number, z: number) => G(x, z);
  d.magnolia.forEach(([x, z], k) => grp.add(treeAt('mid', 3100 + k * 7, 0.72, x, z, Y(x, z), '#4d6a3c'))); // 广玉兰（照片：年轻、5–6 米）
  d.smallTrees.forEach(([x, z], k) => { if (k === 4) return; grp.add(treeAt('mid', 3200 + k * 11, 0.55 + (k % 3) * 0.08, x, z, Y(x, z))); });
  // 花坛当中那棵：小乔木，立在花坛土面上
  { const [bx, bz] = d.court.bed; grp.add(treeAt('mid', 3290, 0.55, bx, bz, GY + 0.18)); }
  d.willows.forEach(([x, z], k) => grp.add(treeAt('willow', 3300 + k * 13, 0.78 + (k % 3) * 0.08, x, z, Y(x, z))));
  d.camphor.forEach(([x, z], k) => { const { trunk, leaves } = buildSpeciesTree('camphor', 3400 + k * 17, { height: 9 + (k % 3) * 2 }); const t = new THREE.Group(); t.add(new THREE.Mesh(trunk, barkMaterial()), new THREE.Mesh(leaves, createLeafMaterial('#ffffff', speciesLeafTexture('camphor')))); t.position.set(x, Y(x, z) - 0.05, z); t.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true; }); grp.add(t); });
  // 芭蕉：几片大叶子（扁平长椭圆片）丛生
  for (const [x, z] of d.banana) { const leaves: THREE.BufferGeometry[] = []; for (let k = 0; k < 9; k++) { const a = k * 2.4, tilt = 0.5 + (k % 3) * 0.2; const l = new THREE.PlaneGeometry(0.55, 1.9).translate(0, 0.95, 0).rotateX(-tilt).rotateY(a).translate(0, 1.0 + (k % 4) * 0.25, 0); leaves.push(l); }
    const stem = new THREE.CylinderGeometry(0.09, 0.12, 1.4, 6).translate(0, 0.7, 0);
    const bg = new THREE.Group(); bg.add(new THREE.Mesh(mergeGeometries(leaves), new THREE.MeshStandardMaterial({ color: '#3e5a26', roughness: 0.8, side: THREE.DoubleSide })), new THREE.Mesh(stem, new THREE.MeshStandardMaterial({ color: '#4f5a33', roughness: 0.9 })));
    bg.position.set(x, Y(x, z), z); bg.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true; }); add(bg, '芭蕉'); }
  const culm = bambooCulmTexture(); culm.wrapS = culm.wrapT = THREE.RepeatWrapping;
  const culmMat = new THREE.MeshStandardMaterial({ map: culm, roughness: 0.6 }), bLeaf = createLeafMaterial('#ffffff', speciesLeafTexture('bamboo'));
  d.bamboo.forEach(([x, z], k) => { const { trunk, leaves } = buildSpeciesTree('bamboo', 3500 + k * 13, { height: 6.5 + (k % 3) }); const t = new THREE.Group(); t.add(new THREE.Mesh(trunk, culmMat), new THREE.Mesh(leaves, bLeaf)); t.position.set(x, Y(x, z) - 0.05, z); t.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true; }); grp.add(t); });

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

/** 地面：园里平 groundY；园外按主场景地形（10 米内往园地面顺坡）；池里挖到水面下。 */
export function liuGround(d: LiuData, natural: (x: number, z: number) => number): (x: number, z: number) => number {
  const garden = liuGarden(d), GY = d.groundY, moon = moonPond(d);
  const segD = (x: number, z: number, p: P2[]) => { let m = 1e9; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [ax, az] = p[j], [bx, bz] = p[i], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)); m = Math.min(m, Math.hypot(x - ax - dx * t, z - az - dz * t)); } return m; };
  const eastD = (x: number, z: number) => { let m = 1e9; for (let i = 0; i + 1 < d.east.length; i++) { const [ax, az] = d.east[i], [bx, bz] = d.east[i + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)); m = Math.min(m, Math.hypot(x - ax - dx * t, z - az - dz * t)); } return m; };
  return (x, z) => {
    if (inPoly(d.pond.poly, x, z) || inPoly(moon, x, z)) return 0.2; // 池底
    if (inPoly(garden, x, z)) return GY;
    const n = natural(x, z);
    if (eastD(x, z) < 25 && eastD(x, z) <= segD(x, z, d.west) + 0.01) return Math.min(n, -1.6); // 临湖一侧：驳岸外是湖底
    const dd = segD(x, z, garden), k = Math.min(1, dd / 10), s = k * k * (3 - 2 * k);
    // 园西、园南的低地：今天（茅家埠一带 2003 年恢复的水面）是湖，1915 年是田和小水塘（1937 图）→ 填成 1.0 米的田地，只留图上两个小塘
    if (z > 2230 && x < -1450 && eastD(x, z) > segD(x, z, d.west) && !(Math.hypot(x + 1648, z - 2368) < 14 || Math.hypot(x + 1653, z - 2485) < 14)) { const lo = Math.max(n, 1.0); return dd < 10 ? GY + (lo - GY) * s : lo; }
    if (n < 0 && dd > 3) return n; // 园外的水塘、湖照旧
    return GY + (n - GY) * s;
  };
}
