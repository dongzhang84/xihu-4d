import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHall, latticeTexture } from '../generators/hall';
import { createGableHouse } from '../generators/gableHouse';
import { createCorridor } from '../generators/corridor';
import { createStelePavilion, tileTexture } from '../generators/pavilion';
import { createGardenWall, agedWallTexture, wallUV } from '../generators/gardenWall';
import { createArchBridge } from '../generators/archBridge';
import { createTaihuStone } from '../generators/taihuStone';
import { meterUV, treeAt } from './siteKit';
import { xilingStone } from './xiling';

/**
 * 胡雪岩故居（约 1915）设计稿 1（2026-12-05，用户："research update 完了，开始建模吧"）。调研 docs/research/胡雪岩故居.md。
 *
 * 位置：元宝街 18 号（东牛羊司巷、西袁井巷、北今望江路）。范围按 OSM way 489075428：一个斜放的四边形，南边沿元宝街约 114 米、深 65–74 米。
 * 局部坐标：原点 = OSM 轮廓西南角（元宝街西头，世界 1978.8, 2384.3）；局部 +x 沿元宝街往东（世界里偏南 19.9°），局部 −z 往北进宅子，
 * 街中线在 z = 0，南墙在 z = −3。组转 HXY_ROT。整座在 x 0..112、z −3..−72。
 *
 * 依据：
 * - 分区（文保导览、新浪旅游）：中轴轿厅 → 正厅（百狮楼）→ 四面厅；东侧起居院落（楠木厅、鸳鸯厅、清雅堂、和乐堂、颐夏院、融冬院）；西侧芝园。
 * - 芝园水池位置、大小照 OSM（natural=water，约 250 平方米，在西半边）。
 * - 现状照片（pictures/胡雪岩故居/，2000 年复原后）：池南两层楼厅、楼下前廊（c16、c18）；池北假山上高楼阁、亭子、三孔石拱桥（c41、c48、c59）；
 *   高白封火墙、黑瓦压顶，比两层楼还高（c51、c50）；东侧两层走马楼院子，楼上一圈蓝玻璃格窗（c01、c10、c30）；云墙（c46、c85）。
 * [推测]：各厅堂的具体位置和尺寸（没有平面图）、大门样子（1915 年街门没有照片）、东侧两进院子的排法、拱桥做成单孔（照片三孔）、假山溶洞只做外形。
 */
export const HXY_ORIGIN: [number, number] = [1978.8, 2384.3];
export const HXY_ROT = -0.3467; // 局部 +x → 世界 (0.9405, 0.3399)

type HFn = (x: number, z: number) => number;

/** 局部 → 世界 */
export function hxyToW(lx: number, lz: number): [number, number] {
  const c = Math.cos(HXY_ROT), s = Math.sin(HXY_ROT);
  return [HXY_ORIGIN[0] + lx * c + lz * s, HXY_ORIGIN[1] - lx * s + lz * c];
}

/** 外墙四角（局部）：西南、东南、东北、西北。照 OSM 轮廓，南边退离街中线 3 米 */
const OUT: [number, number][] = [[0.5, -3], [111.8, -3], [108.2, -72.5], [-0.6, -64]];
/** 北墙在 x 处的 z */
const northZ = (x: number) => -64 - ((x + 0.6) / 108.8) * 8.5;
/** 芝园水池（照 OSM，东头收一个腰好架桥） */
const POND: [number, number][] = [[5, -35], [4, -30], [8, -25.5], [7, -19.5], [19, -18.5], [24, -22], [30, -21], [34.5, -24.5], [33.5, -31], [25, -32], [19, -37], [11, -36.5]];

/** 假山太湖石：只用 5 种（高度、种子），同一块转着重复用，后台只算 5 块（踩坑 P05） */
const ROCK_KINDS: [number, number][] = [[2.2, 41], [2.8, 42], [3.4, 43], [4.0, 44], [1.6, 45]];
export function huxueyanRocks(): [number, number][] { return ROCK_KINDS; }

const box = (sx: number, sy: number, sz: number, x: number, y: number, z: number) => new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z);

export function createHuxueyan(H: HFn, label?: (t: string, x: number, y: number, z: number) => void): THREE.Group {
  const root = new THREE.Group(); root.name = '胡雪岩故居（约 1915）';
  root.position.set(HXY_ORIGIN[0], 0, HXY_ORIGIN[1]); root.rotation.y = HXY_ROT;
  const G = (lx: number, lz: number) => H(...hxyToW(lx, lz));
  const M = xilingStone();
  const tileMat = new THREE.MeshStandardMaterial({ map: tileTexture(), roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.25, roof: true } });
  const wood = new THREE.MeshStandardMaterial({ color: '#2c1a13', roughness: 0.85 }); // 照片木作深栗色（c01、c16）
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], name: string, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.name = name; m.castShadow = shadow; m.receiveShadow = true; root.add(m); return m; };

  // ---- 地坪：城里平地，整座一个地坪 = 占地里最高原地面 + 0.15（不挖山）；芝园水池挖在地坪里 ----
  let gMax = -Infinity, gMin = Infinity;
  for (let x = 0; x <= 112; x += 2) for (let z = -3; z >= northZ(x); z -= 2) { const g = G(x, z); gMax = Math.max(gMax, g); gMin = Math.min(gMin, g); }
  const FL = Math.round((gMax + 0.15) * 20) / 20;
  const pondBed = FL - 1.9, waterY = FL - 0.55;
  {
    const sh = new THREE.Shape(OUT.map(([x, z]) => new THREE.Vector2(x, z)));
    sh.holes.push(new THREE.Path(POND.map(([x, z]) => new THREE.Vector2(x, z))));
    const depth = FL - Math.min(gMin - 0.4, pondBed);
    const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, curveSegments: 1 }).rotateX(Math.PI / 2).translate(0, FL, 0); // 形状 (x, y) → (x, 0, y)，往下挤
    meterUV(g, 3);
    add(g, [M.slab, M.rubble], '地坪（池岸乱石）', false);
    const bed = new THREE.ShapeGeometry(new THREE.Shape(POND.map(([x, z]) => new THREE.Vector2(x, -z)))).rotateX(-Math.PI / 2).translate(0, pondBed, 0);
    add(bed, new THREE.MeshStandardMaterial({ color: '#2f3329', roughness: 1 }), '池底', false);
  }
  // 水面三角形（世界坐标，设计页用 createCanalWater 画，和西湖同一套水）
  {
    const t = new THREE.ShapeGeometry(new THREE.Shape(POND.map(([x, z]) => new THREE.Vector2(x, z))));
    const p = t.getAttribute('position') as THREE.BufferAttribute, idx = t.getIndex()!, tris: number[] = [];
    for (let k = 0; k < idx.count; k++) { const i = idx.getX(k), [wx, wz] = hxyToW(p.getX(i), p.getY(i)); tris.push(wx, waterY, wz); }
    root.userData.waters = [{ tris }];
  }

  // ---- 封火墙：外圈 9 米（c51 比两层楼高），墙头一道小瓦檐；中轴和东院之间一道 8.5 米 ----
  const whiteMat = new THREE.MeshStandardMaterial({ map: agedWallTexture(1872, 0.5, 0.05, 0.6), color: '#e4dfd4', roughness: 0.95 });
  const capGeos: THREE.BufferGeometry[] = [];
  const wallSeg = (a: [number, number], b: [number, number], top: number, t = 0.5, name = '封火墙', body = true) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), ang = Math.atan2(dz, dx);
    let lo = Infinity; for (let s = 0; s <= 1.0001; s += 0.05) lo = Math.min(lo, G(a[0] + dx * s, a[1] + dz * s));
    const bot = Math.min(lo, FL) - 0.5, cx = (a[0] + b[0]) / 2, cz = (a[1] + b[1]) / 2;
    const g = wallUV(new THREE.BoxGeometry(L, top - bot, t).translate(0, (top + bot) / 2, 0), bot, top - bot);
    g.rotateY(-ang).translate(cx, 0, cz); if (body) add(g, whiteMat, name);
    const cw = t / 2 + 0.18, ch = 0.32, y0 = top - 0.06, Lh = L / 2 + 0.02;
    const v = [
      -Lh, y0, cw, Lh, y0, cw, Lh, y0 + ch, 0, -Lh, y0, cw, Lh, y0 + ch, 0, -Lh, y0 + ch, 0,
      -Lh, y0, -cw, Lh, y0 + ch, 0, Lh, y0, -cw, -Lh, y0, -cw, -Lh, y0 + ch, 0, Lh, y0 + ch, 0,
      -Lh, y0, -cw, Lh, y0, -cw, Lh, y0, cw, -Lh, y0, -cw, Lh, y0, cw, -Lh, y0, cw,
      -Lh, y0, -cw, -Lh, y0, cw, -Lh, y0 + ch, 0, Lh, y0, cw, Lh, y0, -cw, Lh, y0 + ch, 0,
    ];
    const cap = new THREE.BufferGeometry(); cap.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); cap.computeVertexNormals();
    const uv = new Float32Array((v.length / 3) * 2); for (let i = 0; i < v.length / 3; i++) { uv[i * 2] = v[i * 3] / 0.3; uv[i * 2 + 1] = (v[i * 3 + 2] + v[i * 3 + 1]) / 1.2; }
    cap.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    capGeos.push(cap.rotateY(-ang).translate(cx, 0, cz));
    capGeos.push(meterUV(box(L + 0.06, 0.1, 0.16, 0, y0 + ch + 0.01, 0).rotateY(-ang).translate(cx, 0, cz).toNonIndexed(), 1));
  };
  const TOP = FL + 9, GX = 58; // 中轴 x
  // 南墙（元宝街）：大门两边断开；门段由门楼自己做
  wallSeg(OUT[0], [GX - 2.9, -3], TOP, 0.5, '南封火墙（元宝街）'); wallSeg([GX + 2.9, -3], OUT[1], TOP, 0.5, '南封火墙（元宝街）'); // 两头伸进门墙 0.3（端面不和门墙侧面同平面）
  wallSeg(OUT[1], OUT[2], TOP + 0.14, 0.56, '东封火墙（牛羊司巷）'); // 交角处墙顶错 14 厘米：墙帽底（顶 − 0.06）不和南北墙顶同高（Z01）
  wallSeg(OUT[2], OUT[3], TOP, 0.5, '北封火墙');
  wallSeg(OUT[3], OUT[0], TOP + 0.14, 0.56, '西封火墙（袁井巷）');
  wallSeg([74, -3.3], [74, northZ(74) + 0.3], FL + 8.5, 0.44, '隔墙（中轴 / 东院）');
  add(mergeGeometries(capGeos.map((g) => (g.index ? g.toNonIndexed() : g))), tileMat, '墙头瓦檐');

  // ---- 元宝街大门 [推测：1915 年街门没有照片，照园里石库门（c28）的做法]：白墙里嵌青砖门框、黑漆板门、砖雕门罩、小瓦顶 ----
  {
    const foot = Math.min(G(GX, -3), FL), top = FL + 10, W = 6.4;
    add(wallUV(box(W, top - foot + 0.5, 0.7, GX, (top + foot - 0.5) / 2, -3), foot - 0.5, top - foot + 0.5), whiteMat, '大门墙');
    const grey = new THREE.MeshStandardMaterial({ color: '#77756e', roughness: 0.95, userData: { envScale: 0.3 } });
    add(meterUV(box(3.2, 4.2, 0.2, GX, FL + 2.1 - 0.02, -2.55), 1), grey, '青砖门框');
    add(box(2.1, 3.3, 0.02, GX, FL + 1.65, -2.43), new THREE.MeshStandardMaterial({ color: '#141210', roughness: 0.6 }), '黑漆板门');
    add(meterUV(box(4.6, 1.6, 0.34, GX, FL + 5.0, -3 + 0.5), 1), grey, '砖雕门罩');
    add(meterUV(box(5.4, 0.22, 0.9, GX, FL + 5.95, -3 + 0.6), 1), grey, '门罩檐口');
    const L = 5.8, y0 = FL + 6.05, ch = 0.5, cw = 0.8, z0 = -3 + 0.62;
    const v = [-L / 2, y0, z0 + cw, L / 2, y0, z0 + cw, L / 2, y0 + ch, z0, -L / 2, y0, z0 + cw, L / 2, y0 + ch, z0, -L / 2, y0 + ch, z0];
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals();
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, L / 0.3, 0, L / 0.3, 1, 0, 0, L / 0.3, 1, 0, 1], 2));
    add(g, tileMat, '门罩瓦顶');
    capGeos.length = 0; wallSeg([GX - 3.2, -3], [GX + 3.2, -3], top, 0.7, '大门墙', false); // 只要门墙顶的瓦檐
    add(mergeGeometries(capGeos.map((q) => (q.index ? q.toNonIndexed() : q))), tileMat, '大门墙头瓦檐');
    label?.('大门（元宝街）[推测]', GX, top + 3, 2);
  }

  // ---- 中轴：轿厅 → 百狮楼 → 四面厅（坐北朝南，正面 +z 朝元宝街）----
  const hall = (p: Parameters<typeof createHall>[0], x: number, z: number, name: string, rot = 0) => {
    const h = createHall({ woodColor: '#3a2118', aged: 0.3, agedSeed: 1872, ...p }); h.position.set(x, FL + 0.45, z); h.rotation.y = rot; h.name = name; root.add(h);
    // 台明：每边比墙（有外廊时比廊柱）多 0.6，顶面比房子底低 2 厘米（Z01），下面埋进地坪 0.3
    const v2 = 2 * (p.veranda ?? 0);
    add(meterUV(box(p.width + 1.2 + v2, 0.73, p.depth + 1.2 + v2, x, FL + 0.43 - 0.365, z), 2), M.slab, `${name}台明`);
    return h;
  };
  hall({ width: 17, depth: 8, bays: 5, storeys: 1, storey1: 4.4, roofOver: 1.1, roofHeight: 2.9, lift: 0.4, front: 'lattice', back: 'lattice' }, GX, -11, '轿厅');
  hall({ width: 19.2, depth: 11, bays: 5, storeys: 2, storey1: 4.4, storey2: 3.6, upperInset: 0.5, skirtOver: 1.1, roofOver: 1.3, roofHeight: 3.3, lift: 0.6, front: 'lattice', back: 'window' }, GX, -30, '百狮楼（正厅）');
  hall({ width: 13, depth: 10, bays: 3, storeys: 1, storey1: 4.6, roofOver: 1.3, roofHeight: 3.2, lift: 0.7, front: 'lattice', back: 'lattice', veranda: 1.4 }, GX, -52, '四面厅');
  label?.('轿厅', GX, FL + 10, -11); label?.('百狮楼（正厅，两层）', GX, FL + 15, -30); label?.('四面厅', GX, FL + 11, -52);
  // 中轴两边回廊：轿厅—百狮楼—四面厅
  for (const sx of [-1, 1]) {
    const cor = createCorridor({ path: [[GX + sx * 13, -15.6], [GX + sx * 13, -60]], width: 2.4, height: 2.8, roofHeight: 0.9, bay: 2.6 });
    cor.position.y = FL + 0.1; cor.name = '中轴回廊'; root.add(cor);
  }
  // 中轴石板甬道
  add(meterUV(box(3, 0.12, 52, GX, FL + 0.06, -31), 2), M.slab, '中轴甬道', false);

  // ---- 东侧两进走马楼院（两层，朝天井一圈木格扇，楼上蓝玻璃格窗，c01、c10、c30）[排法推测] ----
  const latticeMat = new THREE.MeshStandardMaterial({ map: latticeTexture(), color: '#5e4a40', roughness: 0.9 });
  const blueMat = new THREE.MeshStandardMaterial({ color: '#22375e', roughness: 0.55, userData: { envScale: 0.25 } }); // 楼上格窗里的蓝玻璃
  const court = (cx: number, cz: number, W: number, D: number, d: number, h: number, name: string, seed: number) => {
    const g = new THREE.Group(); g.name = name; g.position.set(cx, FL, cz); root.add(g);
    const wing = (len: number, hh: number, x: number, z: number, rot: number) => {
      const house = createGableHouse({ width: len, depth: d, wallHeight: hh, roofHeight: 2.3, eave: 0.7, front: 'wall', back: 'wall', base: 0.15, sink: 0.4, pier: false, aged: 0.3, agedSeed: seed });
      house.position.set(x, 0, z); house.rotation.y = rot; g.add(house);
      const f = new THREE.Group(); f.position.copy(house.position); f.rotation.y = rot; g.add(f);
      const zf = d / 2, inner = len - 0.8;
      const add2 = (geo: THREE.BufferGeometry, mat: THREE.Material) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; f.add(m); };
      const pl = (hgt: number) => { const p = new THREE.PlaneGeometry(inner, hgt); const uv = p.getAttribute('uv') as THREE.BufferAttribute; for (let k = 0; k < uv.count; k++) uv.setXY(k, (uv.getX(k) * inner) / 1.2, (uv.getY(k) * hgt) / 1.6); return p; };
      const lat = latticeMat.clone(); lat.map = latticeMat.map!.clone(); lat.map.wrapS = lat.map.wrapT = THREE.RepeatWrapping; lat.map.needsUpdate = true;
      add2(pl(hh * 0.44).translate(0, 0.25 + hh * 0.22, zf + 0.07), lat);
      // 楼上：每间一樘蓝玻璃格窗（照片），窗间深色木板
      const nW = Math.max(2, Math.round(inner / 1.8)), ww = inner / nW;
      for (let k = 0; k < nW; k++) add2(new THREE.PlaneGeometry(ww - 0.35, hh * 0.3).translate(-inner / 2 + (k + 0.5) * ww, hh * 0.52 + hh * 0.24, zf + 0.09), blueMat);
      add2(pl(hh * 0.44).translate(0, hh * 0.52 + hh * 0.22, zf + 0.06), lat);
      add2(box(inner + 0.2, 0.32, 0.16, 0, hh * 0.49, zf + 0.12), wood); // 楼板腰枋
      add2(box(inner + 0.2, 0.08, 0.1, 0, hh * 0.52 + 1.0, zf + 0.55), wood); // 栏杆扶手
      add2(box(inner + 0.2, 0.62, 0.05, 0, hh * 0.52 + 0.62, zf + 0.55), new THREE.MeshStandardMaterial({ color: '#3a2016', roughness: 0.85 })); // 栏板
      add2(box(inner + 0.2, 0.1, 0.62, 0, hh * 0.52 + 0.27, zf + 0.33), wood); // 走马廊楼板挑出
      const nP = Math.max(2, Math.round(inner / 3.6));
      for (let k = 0; k <= nP; k++) add2(box(0.22, hh - 0.37, 0.22, -inner / 2 + (inner * k) / nP, (hh - 0.37) / 2, zf + 0.2), wood);
    };
    const hw = W / 2, hd = D / 2;
    wing(W, h, 0, -hd + d / 2, 0);
    wing(W, h, 0, hd - d / 2, Math.PI);
    const sideLen = D - 2 * d + 0.8;
    wing(sideLen, h - 0.2, -hw + d / 2 + 0.06, 0, Math.PI / 2);
    wing(sideLen, h - 0.2, hw - d / 2 - 0.06, 0, -Math.PI / 2);
    g.add(treeAt('young', seed, 0.6, 2, 1, 0));
    return g;
  };
  court(92.5, -20, 33, 31, 6.5, 7.2, '东院一进', 81);
  court(91.5, -53, 31, 29, 6.5, 7.0, '东院二进', 83);
  label?.('东侧起居院（和乐堂、清雅堂、楠木厅、颐夏院、融冬院等；排法推测）', 92, FL + 14, -36);

  // ---- 西侧芝园 ----
  // 中轴和芝园之间：云墙（c46、c85），高 4.2，墙顶起伏；当中一个门洞
  {
    const zN = northZ(42) + 0.1; // 两头插进外墙（墙帽端头不和外墙里皮同平面，Z01）
    const w = createGardenWall({ path: [[42, -3.1], [42, zN]], height: 4.2, thick: 0.4, wave: { amp: 0.6, len: 7 }, gates: [{ a: [42, -40], b: [42, -42.4] }], aged: 0.5, seed: 87 }, () => FL);
    w.name = '云墙（芝园 / 中轴）'; root.add(w);
  }
  // 池南两层楼厅（c16、c18：楼下前廊、楼上一圈窗、歇山）朝北对池子
  hall({ width: 15, depth: 9, bays: 3, storeys: 2, storey1: 4.0, storey2: 3.3, upperInset: 0.5, skirtOver: 1.1, roofOver: 1.2, roofHeight: 3.0, lift: 0.7, front: 'lattice', back: 'wall', veranda: 1.3 }, 19, -10.5, '池南楼厅', Math.PI);
  label?.('池南楼厅（照片 c16，名字待查）', 19, FL + 13, -10);
  // 临池石栏（楼厅前平台北沿，c16 前景）
  add(meterUV(box(17, 0.9, 0.22, 19, FL + 0.45, -17.2), 1), M.plain, '临池石栏');
  // 假山：池北一座大假山（土石山芯 + 太湖石），山上两层楼阁；山腹溶洞只做外形 [推测]
  {
    // 山芯：乱石土丘（藏在石头后面，只托住上层石头），最高 2.6
    const core: THREE.BufferGeometry[] = [];
    let s = 5; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < 14; k++) {
      const x = 8 + rnd() * 20, z = -42 - rnd() * 12, r = 2.4 + rnd() * 2.0;
      core.push(new THREE.IcosahedronGeometry(1, 2).scale(r, 1.6 + rnd() * 1.0, r * 0.9).translate(x, FL - 0.2, z).toNonIndexed());
    }
    add(meterUV(mergeGeometries(core), 2), M.rubble, '假山山芯');
    // 太湖石：底下一圈挨着排（间距约 2 米），上面再搭一层；楼阁台座四周让开
    let i = 0; const rocks: [number, number, number, number][] = [];
    for (let x = 5; x <= 32; x += 2.1) for (let z = -38.6; z >= -56; z -= 2.2) {
      const dx = (x - 18) / 15, dz = (z + 47.5) / 9.5, rr = dx * dx + dz * dz;
      if (rr > 1) continue;
      if (Math.abs(x - 18) < 4.9 && Math.abs(z + 48) < 4.9) continue; // 楼阁台座
      const jit = rnd();
      rocks.push([x + (jit - 0.5) * 0.8, z + (rnd() - 0.5) * 0.8, rr < 0.45 ? 1.9 : 0, jit * 6.3]); // 里圈石头搭高 1.9
    }
    for (const [x, z, up, ry] of rocks) {
      const [h, seed] = ROCK_KINDS[i++ % ROCK_KINDS.length];
      const st = createTaihuStone(up ? Math.min(h, 3.4) : h, up ? (h > 3.4 ? 43 : seed) : seed); st.position.set(x, FL - 0.25 + up, z); st.rotation.y = ry; st.name = '太湖石'; root.add(st);
    }
    // 假山上的灌木、小树（c54：石缝里一丛丛绿）
    for (let k = 0; k < 12; k++) { const x = 8 + rnd() * 20, z = -40 - rnd() * 15; if (Math.abs(x - 18) < 5 && Math.abs(z + 48) < 5) continue; root.add(treeAt(k % 3 ? 'shrub' : 'young', 300 + k, k % 3 ? 1.1 : 0.55, x, z, FL + 1.2)); }
    // 池边几块
    for (const [x, z, ry] of [[6, -24, 0.4], [22, -20.5, 1.9], [33, -28, 2.7], [12, -35.5, 1.0]] as [number, number, number][]) {
      const st = createTaihuStone(1.6, 45); st.position.set(x, FL - 0.6, z); st.rotation.y = ry; st.name = '池边太湖石'; root.add(st);
    }
    // 山顶楼阁（c41、c48：假山上两层楼阁）
    const top = FL + 4.6;
    add(meterUV(box(8.4, 4.9, 8.4, 18, top - 2.45 + 0.0, -48), 2), M.rubble, '楼阁台座');
    const pv = createHall({ width: 7, depth: 7, bays: 3, storeys: 2, storey1: 3.4, storey2: 3.0, upperInset: 0.4, skirtOver: 1.0, roofOver: 1.1, roofHeight: 2.8, lift: 0.8, front: 'lattice', back: 'lattice', woodColor: '#3a2118' });
    pv.position.set(18, top + 0.05, -48); pv.rotation.y = 0; pv.name = '假山楼阁'; root.add(pv);
    label?.('假山（溶洞）、山上楼阁', 18, top + 12, -48);
  }
  // 拱桥：池东头腰上（照片三孔，设计稿 1 先做单孔 [推测]），桥轴南北
  {
    const br = createArchBridge({ span: 4.2, crownHeight: 2.0, length: 13, deckWidth: 2.0, footHeight: FL - waterY, profile: 'arc', ringThickness: 0.35, vines: 0 }, { wall: M.plain, deck: M.slab, ring: M.plain });
    br.position.set(25, waterY, -27); br.rotation.y = Math.PI / 2; br.name = '芝园石拱桥'; root.add(br);
  }
  // 池西临水方亭
  {
    const pav = createStelePavilion({ sides: 4, span: 3.4, columnHeight: 3.0, overhang: 1.0, roofHeight: 2.2, baseHeight: 0.35, content: 'none' }, FL - 0.4, FL);
    pav.position.set(5.4, 0, -14.6); // 离池南楼厅台明 1 米多 pav.name = '池西方亭'; root.add(pav);
  }
  // 芝园东北：戏台 [推测：英文维基图注有 performance stage，位置不知]
  hall({ width: 7.5, depth: 6.5, bays: 1, storeys: 1, storey1: 4.0, roofOver: 1.1, roofHeight: 2.8, lift: 0.8, front: 'open', back: 'wall', sides: 'open' }, 36, -55, '戏台 [推测]');
  // 芝园、天井里的树
  root.add(
    treeAt('broad', 91, 0.9, 36, -10, FL), treeAt('mid', 92, 0.85, 3.5, -46, FL), treeAt('mid', 93, 0.8, 34, -46, FL + 0.3),
    treeAt('young', 94, 0.7, 10, -12, FL), treeAt('willow', 95, 0.55, 34, -33, FL), treeAt('mid', 96, 0.7, GX + 7, -20.5, FL), treeAt('mid', 97, 0.7, GX - 7, -20.5, FL),
    treeAt('young', 98, 0.6, GX - 7, -42, FL), treeAt('young', 99, 0.6, GX + 7, -42, FL),
  );
  // 芝园地面：泥土、草（不满铺石板），高出地坪 5 厘米（Z01）
  {
    const sh = new THREE.Shape([[0.9, -3.4], [41.7, -3.4], [41.7, northZ(41.7) + 0.4], [-0.2, northZ(-0.2) + 0.4]].map(([x, z]) => new THREE.Vector2(x, -z))); // (x, −z) 再转 −90°：面朝上
    sh.holes.push(new THREE.Path(POND.map(([x, z]) => new THREE.Vector2(x, -z))));
    const g = meterUV(new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2).translate(0, FL + 0.05, 0), 2);
    add(g, new THREE.MeshStandardMaterial({ map: (M.rubble as THREE.MeshStandardMaterial).map, color: '#7d8a55', roughness: 1 }), '芝园地面（土、草）', false);
  }
  label?.('芝园（水池照 OSM）', 19, FL + 7, -27);

  // ---- 墙外：元宝街石板路（中间高两头低，"倒扣的元宝"），设计页参照用 ----
  {
    const pave: THREE.BufferGeometry[] = [];
    for (let x = -12; x < 124; x += 2) { const y = G(x + 1, 0) + 0.08 + 0.35 * Math.max(0, 1 - Math.abs(x + 1 - 56) / 70); pave.push(meterUV(box(2.02, 0.3, 5, x + 1, y - 0.15, 0.2), 2)); }
    add(mergeGeometries(pave.map((g) => g.toNonIndexed())), M.slab, '元宝街石板路', false);
    label?.('元宝街', 30, G(30, 0) + 6, 1);
  }
  root.userData.floor = FL;
  return root;
}
