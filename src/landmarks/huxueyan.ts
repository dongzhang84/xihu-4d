import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHall, latticeTexture } from '../generators/hall';
import { createGableHouse } from '../generators/gableHouse';
import { createCorridor } from '../generators/corridor';
import { createStelePavilion, tileTexture } from '../generators/pavilion';
import { createGardenWall, agedWallTexture, wallUV } from '../generators/gardenWall';
import { createArchBridge } from '../generators/archBridge';
import { createTaihuStone } from '../generators/taihuStone';
import { createStonePath } from '../generators/stonePath';
import { createLotus } from '../generators/lotus';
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
// 12-06 用户（主地图截图）："胡雪岩故居为什么是斜的，和别人方向都不一样，甚至和河流的方向不一样"：原来照今天 OSM 的元宝街偏 19.9°，
// 模型里的城（1915 老地图复原）院落、街巷按城轴 8.9° 排（city-1915.json extent.axis_bearing_deg），差 11°。以故居中心（局部 56, −36 = 世界 2043.7, 2369.5）为轴转到 8.9°，
// 原点跟着挪；墙里布局不变。外墙角离今天的 OSM 轮廓最多约 6 米
export const HXY_ROT = -(8.9 * Math.PI) / 180; // 局部 +x → 世界 (0.988, 0.155)
export const HXY_ORIGIN: [number, number] = [2043.707 - (56 * Math.cos(HXY_ROT) - 36 * Math.sin(HXY_ROT)), 2369.478 - (-56 * Math.sin(HXY_ROT) - 36 * Math.cos(HXY_ROT))];

type HFn = (x: number, z: number) => number;

/** 局部 → 世界 */
export function hxyToW(lx: number, lz: number): [number, number] {
  const c = Math.cos(HXY_ROT), s = Math.sin(HXY_ROT);
  return [HXY_ORIGIN[0] + lx * c + lz * s, HXY_ORIGIN[1] - lx * s + lz * c];
}

/** 世界坐标是不是在宅子墙里、离外墙中线 inset 米以上（设计页把墙里的地形压低用，免得从地坪、台阶井里戳出来） */
export function hxyInside(wx: number, wz: number, inset: number): boolean {
  const c = Math.cos(HXY_ROT), s = Math.sin(HXY_ROT), dx = wx - HXY_ORIGIN[0], dz = wz - HXY_ORIGIN[1];
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  return lz < -3 - inset && lz > northZ(lx) + inset && lx > 0.5 + inset && lx < 111.8 - inset;
}

/** 主地图：城里院落让开故居（外墙外放 2 米）；给 createCity 的 reserve */
export function huxueyanReserve(): { box: [number, number, number, number]; at: (x: number, z: number) => boolean } {
  const pts = [[-1.5, -1], [113.8, -1], [113.8, -73], [-1.5, -73]].map(([x, z]) => hxyToW(x, z));
  const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
  const c = Math.cos(HXY_ROT), s = Math.sin(HXY_ROT);
  return { box: [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)], at: (x, z) => {
    const dx = x - HXY_ORIGIN[0], dz = z - HXY_ORIGIN[1], lx = dx * c - dz * s, lz = dx * s + dz * c;
    return lz < -1 && lz > -73 && lx > -1.5 && lx < 113.8;
  } };
}

/** 外墙四角（局部）：西南、东南、东北、西北。照 OSM 轮廓，南边退离街中线 3 米 */
const OUT: [number, number][] = [[0.5, -3], [111.8, -3], [111.8, -71], [0.5, -71]]; // 12-06 转到城轴以后改成规整长方形（原来北墙、东墙照 OSM 斜 4.5°，和墙外街不平行）
/** 北墙在 x 处的 z */
const northZ = (_x: number) => -71;
/** 芝园水池（照 OSM，东头收一个腰好架桥） */
const POND: [number, number][] = [[5, -35], [4, -30], [8, -25.5], [7, -19.5], [19, -18.5], [24, -22], [30, -21], [34.5, -24.5], [33.5, -31], [25, -32], [19, -37], [11, -36.5]];

/** 假山太湖石：只用 5 种（高度、种子），同一块转着重复用，后台只算 5 块（踩坑 P05） */
const ROCK_KINDS: [number, number][] = [[2.2, 41], [2.8, 42], [3.4, 43], [4.0, 44], [1.6, 45]];
export function huxueyanRocks(): [number, number][] { return ROCK_KINDS; }

const box = (sx: number, sy: number, sz: number, x: number, y: number, z: number) => new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z);

export function createHuxueyan(H: HFn, label?: (t: string, x: number, y: number, z: number) => void, opt: { foundation?: boolean } = {}): THREE.Group {
  const B = !opt.foundation; // false = 只打地基（主地图第一步）：地坪、台明、甬道、水池、园地小路、台阶；不放房子、墙、门、树、石头
  const root = new THREE.Group(); root.name = '胡雪岩故居（约 1915）';
  root.position.set(HXY_ORIGIN[0], 0, HXY_ORIGIN[1]); root.rotation.y = HXY_ROT;
  const G = (lx: number, lz: number) => H(...hxyToW(lx, lz));
  const M = xilingStone();
  // 院子地坪：浅青灰方砖（用户 12-06："院落里的青砖颜色要淡一点，从未见过这么深的砖地"）
  const brickTex = (() => {
    const S = 512, n = 8, q = S / n, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!;
    let sd = 11; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    g.fillStyle = '#9a9890'; g.fillRect(0, 0, S, S); // 灰缝
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const v = 176 + r() * 26; g.fillStyle = `rgb(${v + 3},${v},${v - 7})`; /* 略偏暖：阴影里天光是蓝的，纯灰砖背阴处发蓝 */ g.fillRect(i * q + 2, j * q + 2, q - 4, q - 4); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
  })();
  const brick = new THREE.MeshStandardMaterial({ map: brickTex, roughness: 1, userData: { envScale: 0.2 } }); // 一张 3 米 8 × 8 块，方砖约 37 厘米
  const tileMat = new THREE.MeshStandardMaterial({ map: tileTexture(), roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.25, roof: true } });
  const wood = new THREE.MeshStandardMaterial({ color: '#2c1a13', roughness: 0.85 }); // 照片木作深栗色（c01、c16）
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], name: string, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.name = name; m.castShadow = shadow; m.receiveShadow = true; root.add(m); return m; };

  // ---- 地坪：芝园、中轴、东院三块各自取平 = 各自占地里最高地面 + 0.15（只垫不挖）；三块的分界正好是云墙（x 42）、封火隔墙（x 74）。
  // 12-06 进主地图：城里地面（city.groundAt）西高东低，110 米降 1.8 米，整座一个平面东边要高出街面近 2 米；分三块后每块高差 1 米以内。芝园水池挖在芝园地坪里
  const zoneMax = (x0: number, x1: number) => { let m = -Infinity; for (let x = x0; x <= x1 + 1e-6; x += 2) for (let z = -3; z >= northZ(x); z -= 2) m = Math.max(m, G(x, z)); return Math.round((m + 0.15) * 20) / 20; };
  let gMin = Infinity; for (let x = 0; x <= 112; x += 2) for (let z = -3; z >= northZ(x); z -= 2) gMin = Math.min(gMin, G(x, z));
  const FLg = zoneMax(0, 42), FL = zoneMax(42, 74), FLe = zoneMax(74, 111); // FL = 中轴
  const FLat = (x: number) => (x < 42 ? FLg : x < 74 ? FL : FLe), FLmin = Math.min(FLg, FL, FLe), FLmax = Math.max(FLg, FL, FLe);
  const pondBed = FLg - 1.9, waterY = FLg - 0.55;
  // 门槛按门外地面（用户 12-06："这个门怎么不挨着地？"）：门外地面比院里低的，门里补台阶。
  // 后门那里低 2.1 米：门里贴北墙挖一个台阶井（地坪开洞，台阶沿墙往东上到地坪），井边一道矮栏 [推测]
  const outSill = (x: number, z: number) => Math.min(FLat(x), G(x, z)) + 0.02;
  const BK = (() => {
    const a = OUT[2], b = OUT[3], L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L; // 沿北墙往西
    const t = (a[0] - 91.5) / (a[0] - b[0]), cx = a[0] + (b[0] - a[0]) * t, cz = a[1] + (b[1] - a[1]) * t;
    const ix = uz, iz = -ux; // 朝里
    const sill = outSill(cx - ix * 1.2, cz - iz * 1.2), n = Math.max(0, Math.round((FLe - sill) / 0.16));
    const P = (sv: number, nv: number): [number, number] => [cx + ux * sv + ix * nv, cz + uz * sv + iz * nv];
    const s1 = 1.0, sLand = -1.1, sTop = sLand - (n - 1) * 0.3, nIn = 1.85; // 井：沿墙 s 从 sTop 到 s1，离墙中线 0–1.85
    return { t, cx, cz, ux, uz, ix, iz, sill, n, P, s1, sLand, sTop, nIn, pit: n >= 3 };
  })();
  {
    const bottom = Math.min(gMin - 0.4, pondBed, BK.sill - 0.4);
    const slab = (poly: [number, number][], holes: [number, number][][], top: number, name: string) => {
      const sh = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, z)));
      for (const h of holes) sh.holes.push(new THREE.Path(h.map(([x, z]) => new THREE.Vector2(x, z))));
      const g = new THREE.ExtrudeGeometry(sh, { depth: top - bottom, bevelEnabled: false, curveSegments: 1 }).rotateX(Math.PI / 2).translate(0, top, 0); // 形状 (x, y) → (x, 0, y)，往下挤
      add(meterUV(g, 3), [brick, M.rubble], name, false);
    };
    // 三块在分界墙底下断开 5 厘米（缝藏在墙身里；两块一样高时也不叠面，Z01）；云墙门洞里另放门槛石盖住
    slab([OUT[0], [41.98, -3], [41.98, northZ(41.98)], OUT[3]], [POND], FLg, '地坪（芝园，池岸乱石）');
    slab([[42.03, -3], [73.98, -3], [73.98, northZ(73.98)], [42.03, northZ(42.03)]], [], FL, '地坪（中轴）');
    slab([[74.03, -3], OUT[1], OUT[2], [74.03, northZ(74.03)]], BK.pit ? [[BK.P(BK.s1, 0), BK.P(BK.sTop, 0), BK.P(BK.sTop, BK.nIn), BK.P(BK.s1, BK.nIn)]] : [], FLe, '地坪（东院）');
    { const top = Math.max(FLg, FL) + 0.04; add(meterUV(box(0.4, top - (FLmin - 0.3), 2.4, 42, (top + FLmin - 0.3) / 2, -41.2), 1), M.slab, '云墙门槛石'); }
    const bed = new THREE.ShapeGeometry(new THREE.Shape(POND.map(([x, z]) => new THREE.Vector2(x, -z)))).rotateX(-Math.PI / 2).translate(0, pondBed, 0);
    add(bed, new THREE.MeshStandardMaterial({ color: '#2f3329', roughness: 1 }), '池底', false);
  }
  // 水面三角形（世界坐标，设计页用 createCanalWater 画，和西湖同一套水）
  {
    const t = new THREE.ShapeGeometry(new THREE.Shape(POND.map(([x, z]) => new THREE.Vector2(x, z))));
    const p = t.getAttribute('position') as THREE.BufferAttribute, idx = t.getIndex()!, tris: number[] = [];
    for (let k = 0; k < idx.count; k++) { const i = idx.getX(k), [wx, wz] = hxyToW(p.getX(i), p.getY(i)); tris.push(wx, waterY, wz); }
    // 水色调清、反光调强（用户 12-06："注意公园的水质，要可以倒映和反光"）：原来本色 #3b4a42 占 0.35，池小墙高，看着一池黑水
    root.userData.pond = { poly: POND.map(([x, z]) => hxyToW(x, z)), bed: pondBed }; // 主地图：池子范围里的城里地面压到池底以下
    root.userData.waters = [{ tris, color: '#56705f', rough: { distortion: 0.015, size: 10, normalXZ: 0.04, speed: 0.3, body: 0.12, refl: 1.8 } }];
  }

  // ---- 封火墙：外圈 9 米（c51 比两层楼高），墙头一道小瓦檐；中轴和东院之间一道 8.5 米 ----
  const whiteMat = new THREE.MeshStandardMaterial({ map: agedWallTexture(1872, 0.5, 0.05, 0.6), color: '#e4dfd4', roughness: 0.95 });
  const capGeos: THREE.BufferGeometry[] = [];
  const wallSeg = (a: [number, number], b: [number, number], top: number, t = 0.5, name = '封火墙', body = true) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), ang = Math.atan2(dz, dx);
    let lo = Infinity; for (let s = 0; s <= 1.0001; s += 0.05) lo = Math.min(lo, G(a[0] + dx * s, a[1] + dz * s));
    const bot = Math.min(lo, FLmin) - 0.5, cx = (a[0] + b[0]) / 2, cz = (a[1] + b[1]) / 2;
    const g = wallUV(new THREE.BoxGeometry(L, top - bot, t).translate(0, (top + bot) / 2, 0), bot, top - bot);
    g.rotateY(-ang).translate(cx, 0, cz); if (body && B) add(g, whiteMat, name);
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
  const TOP = FLmax + 8.8, GX = 58; // 中轴 x；墙顶一个高度，三块地坪上都在 8.8 米以上
  // 南墙（元宝街）：大门两边断开；门段由门楼自己做
  wallSeg([OUT[0][0] + 0.03, -3], [GX - 2.9, -3], TOP, 0.5, '南封火墙（元宝街）'); wallSeg([GX + 2.9, -3], [OUT[1][0] - 0.03, -3], TOP, 0.5, '南封火墙（元宝街）'); // 端头缩进东西墙里 3 厘米（不和地坪侧面同平面） // 两头伸进门墙 0.3（端面不和门墙侧面同平面）
  wallSeg([OUT[1][0], OUT[1][1] + 0.27], [OUT[2][0], OUT[2][1] - 0.27], TOP + 0.14, 0.56, '东封火墙（牛羊司巷）'); // 两头伸过南北墙外皮 2 厘米：端面不和地坪侧面、南北墙外皮同平面 // 交角处墙顶错 14 厘米：墙帽底（顶 − 0.06）不和南北墙顶同高（Z01）
  wallSeg([OUT[2][0] - 0.03, OUT[2][1]], [OUT[3][0] + 0.03, OUT[3][1]], TOP, 0.5, '北封火墙');
  wallSeg([OUT[3][0], OUT[3][1] - 0.27], [OUT[0][0], OUT[0][1] + 0.27], TOP + 0.14, 0.56, '西封火墙（袁井巷）');
  wallSeg([74, -3.3], [74, northZ(74) + 0.3], TOP - 0.3, 0.44, '隔墙（中轴 / 东院）');
  if (B) add(mergeGeometries(capGeos.map((g) => (g.index ? g.toNonIndexed() : g))), tileMat, '墙头瓦檐');

  // ---- 门（用户 12-06："一大个围墙只有一个门？是不是应该有侧门？"）[推测：资料没写侧门、后门位置，按江南大宅常例] ----
  const greyStone = new THREE.MeshStandardMaterial({ color: '#7a7871', roughness: 0.95, userData: { envScale: 0.3 } });
  const doorDark = new THREE.MeshStandardMaterial({ color: '#141210', roughness: 1, userData: { envScale: 0.05 } }); // 黑漆板门：侧看不反天光发灰
  /** 墙面上画门：(px, pz) 墙外皮上一点，(nx, nz) 朝外法线；青石门框（两边 + 上槛）+ 黑板门，离墙 3–6 厘米（Z01） */
  const paintDoor = (px: number, pz: number, nx: number, nz: number, w: number, h: number, name: string, y0 = FL) => {
    if (!B) return;
    const gp = new THREE.Group(); gp.position.set(px, y0, pz); gp.rotation.y = Math.atan2(nx, nz); gp.name = name; root.add(gp); // 组里 +z 朝外
    const fr = 0.2, put = (geo: THREE.BufferGeometry, mat: THREE.Material) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; gp.add(m); };
    // 门框两边插进上槛 6 厘米、上槛比门框厚 6 厘米、背面都离墙面 2–5 厘米（互相、和墙都不同平面，Z01）
    put(meterUV(box(fr, h + 0.06, 0.1, -w / 2 - fr / 2, (h + 0.06) / 2, 0.07), 1), greyStone);
    put(meterUV(box(fr, h + 0.06, 0.1, w / 2 + fr / 2, (h + 0.06) / 2, 0.07), 1), greyStone);
    put(meterUV(box(w + 2 * fr + 0.12, fr, 0.14, 0, h + fr / 2, 0.11), 1), greyStone);
    put(box(w, h - 0.05, 0.02, 0, (h - 0.05) / 2, 0.05), doorDark);
  };
  /** 外墙上的门楼（比墙高一截的门墙 + 砖雕门罩 + 小瓦顶）：沿外墙 a→b、在 t（0–1）处；外墙走向逆时针，组里 +z 就是朝外 */
  const wallGate = (a: [number, number], b: [number, number], t: number, W: number, top: number, dw: number, dh: number, name: string) => {
    if (!B) return;
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L;
    const cx = a[0] + dx * t, cz = a[1] + dz * t, foot = Math.min(G(cx, cz), FLmin), S = outSill(cx - uz * 1.2, cz + ux * 1.2); // 门槛 = 门外地面 + 2 厘米
    const gp = new THREE.Group(); gp.position.set(cx, 0, cz); gp.rotation.y = Math.atan2(-uz, ux); gp.name = name; root.add(gp);
    const put = (geo: THREE.BufferGeometry, mat: THREE.Material) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; gp.add(m); };
    put(wallUV(box(W, top - foot + 0.5, 0.7, 0, (top + foot - 0.5) / 2, 0), foot - 0.5, top - foot + 0.5), whiteMat); // 门墙比外墙厚 0.2：外墙从里面穿过去
    put(meterUV(box(dw + 1.0, dh + 0.9, 0.2, 0, S + (dh + 0.9) / 2 - 0.02, 0.45), 1), greyStone);
    put(box(dw, dh, 0.02, 0, S + dh / 2, 0.56), doorDark);
    put(meterUV(box(dw + 2.4, 1.3, 0.34, 0, S + dh + 1.6, 0.5), 1), greyStone); // 砖雕门罩
    put(meterUV(box(dw + 3.2, 0.2, 0.9, 0, S + dh + 2.35, 0.6), 1), greyStone);
    const Lr = dw + 3.6, y0 = S + dh + 2.45, ch = 0.45, cw = 0.75, z0 = 0.62;
    const v = [-Lr / 2, y0, z0 + cw, Lr / 2, y0, z0 + cw, Lr / 2, y0 + ch, z0, -Lr / 2, y0, z0 + cw, Lr / 2, y0 + ch, z0, -Lr / 2, y0 + ch, z0];
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); rg.computeVertexNormals();
    rg.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, Lr / 0.3, 0, Lr / 0.3, 1, 0, 0, Lr / 0.3, 1, 0, 1], 2)); put(rg, tileMat);
    capGeos.length = 0; wallSeg([cx - ux * W / 2, cz - uz * W / 2], [cx + ux * W / 2, cz + uz * W / 2], top, 0.7, name, false); // 门墙顶瓦檐
    add(mergeGeometries(capGeos.map((q) => (q.index ? q.toNonIndexed() : q))), tileMat, name + '瓦檐');
    label?.(name + ' [推测]', cx + (-uz) * 3, top + 2.5, cz + ux * 3);
    // 门墙里面也要有门（用户 12-06："你的围墙的门，在围墙内没有门"）：里皮上画门框、板门，门底 = 院里地坪，门顶和外面同高。门里差得多的（后门）门画在台阶井里
    const fin = FLat(cx); if (fin - S < 0.5) paintDoor(cx + uz * 0.35, cz - ux * 0.35, uz, -ux, dw, S + dh - fin, name + '（里面）', fin);
  };
  wallGate(OUT[0], OUT[1], (92.5 - OUT[0][0]) / (OUT[1][0] - OUT[0][0]), 4.6, TOP + 0.6, 1.5, 2.8, '东院侧门（元宝街）'); // 对着东院一进
  wallGate(OUT[2], OUT[3], BK.t, 4.2, TOP + 0.6, 1.4, 2.7, '后门（北墙）'); // 对着东院二进，挑水运柴
  if (BK.pit) { // 门里台阶井：门前平台（同门槛高）→ 沿北墙往东逐级上到地坪；每级从井底砌起，不悬空
    const rot = Math.atan2(-BK.uz, BK.ux), bot = BK.sill - 0.35, r = (FLe - BK.sill) / BK.n;
    const blk = (s0: number, s1: number, top: number, name: string, mat: THREE.Material) => {
      const [x, z] = BK.P((s0 + s1) / 2, (0.25 + BK.nIn) / 2); // 离墙中线 0.25 起（墙里皮），到井内沿
      const g = meterUV(box(Math.abs(s1 - s0), top - bot, BK.nIn - 0.25, 0, (top + bot) / 2, 0).rotateY(rot).translate(x, 0, z), 1);
      add(g, mat, name);
    };
    blk(BK.sLand, BK.s1, BK.sill, '后门里平台', brick);
    for (let k = 1; k < BK.n; k++) blk(BK.sLand - k * 0.3, BK.sLand - (k - 1) * 0.3, BK.sill + k * r, '后门里台阶', M.slab);
    // 井边矮栏（井里侧、西头），栏脚埋进地坪 5 厘米
    const rail = (s0: number, s1: number, n0: number, n1: number) => { const [x, z] = BK.P((s0 + s1) / 2, (n0 + n1) / 2); add(meterUV(box(Math.abs(s1 - s0), 0.95, n1 - n0, 0, FLe - 0.05 + 0.475, 0).rotateY(rot).translate(x, 0, z), 1), M.plain, '井边矮栏'); };
    rail(BK.sTop, BK.s1, BK.nIn + 0.02, BK.nIn + 0.22); rail(BK.s1 + 0.02, BK.s1 + 0.22, 0.25, BK.nIn + 0.22);
    const [px, pz] = BK.P(0, 0.35); paintDoor(px, pz, BK.ix, BK.iz, 1.4, 2.7, '后门（里面）', BK.sill);
    root.userData.pit = { poly: [BK.P(BK.s1 + 0.5, -0.3), BK.P(BK.sTop - 0.5, -0.3), BK.P(BK.sTop - 0.5, BK.nIn + 0.5), BK.P(BK.s1 + 0.5, BK.nIn + 0.5)].map(([x, z]) => hxyToW(x, z)), y: BK.sill - 0.3 }; // 设计页压地形用（世界坐标）
  }
  // 隔墙（x = 74）上两个门：轿厅—百狮楼之间的院子通东院一进；两进东院之间的夹弄
  // 门槛取两边高的那块地坪，低的一边门前做踏步（每级不超过 18 厘米，最上一级是门前 0.4 米平台，每级从地坪下 0.1 砌起）
  const doorSteps = (px: number, pz: number, nx: number, nz: number, w: number, yLow: number, yHigh: number, name: string) => {
    const d = yHigh - yLow; if (d < 0.05) return; const n = Math.ceil(d / 0.18);
    for (let k = n; k >= 1; k--) { const o0 = k === n ? 0 : 0.4 + (n - 1 - k) * 0.3, o1 = k === n ? 0.4 : o0 + 0.3, top = yLow + (k * d) / n, mid = (o0 + o1) / 2;
      add(meterUV(box(Math.abs(nx) > 0.5 ? o1 - o0 : w, top - (yLow - 0.1), Math.abs(nx) > 0.5 ? w : o1 - o0, px + nx * mid, (top + yLow - 0.1) / 2, pz + nz * mid), 1), M.slab, name); }
  };
  for (const z of [-20, -37]) {
    const hi = Math.max(FL, FLe);
    for (const sx of [-1, 1]) { const y = sx < 0 ? FL : FLe; paintDoor(74 + sx * 0.22, z, sx, 0, 1.5, hi + 2.6 - hi, '隔墙门', hi); doorSteps(74 + sx * 0.22, z, sx, 0, 2.0, y, hi, '隔墙门踏步'); }
  }
  // 东院各楼背面的门：南排对侧门、北排对后门、西排对隔墙门，两进之间夹弄两边
  paintDoor(92.5, -4.5, 0, 1, 1.6, 2.6, '东院一进南门', FLe);
  paintDoor(76.06, -20, -1, 0, 1.5, 2.6, '东院一进西门', FLe);
  paintDoor(92.5, -35.5, 0, -1, 1.5, 2.6, '东院一进北门', FLe);
  paintDoor(91.5, -38.5, 0, 1, 1.5, 2.6, '东院二进南门', FLe);
  paintDoor(91.5, -67.5, 0, -1, 1.5, 2.6, '东院二进后门', FLe);

  // ---- 元宝街大门 [推测：1915 年街门没有照片，照园里石库门（c28）的做法]：白墙里嵌青砖门框、黑漆板门、砖雕门罩、小瓦顶 ----
  if (B) {
    const foot = Math.min(G(GX, -3), FLmin), top = TOP + 1.0, W = 6.4, S = outSill(GX, -1.8); // 门槛 = 门外地面 + 2 厘米
    add(wallUV(box(W, top - foot + 0.5, 0.7, GX, (top + foot - 0.5) / 2, -3), foot - 0.5, top - foot + 0.5), whiteMat, '大门墙');
    const grey = new THREE.MeshStandardMaterial({ color: '#77756e', roughness: 0.95, userData: { envScale: 0.3 } });
    add(meterUV(box(3.2, 4.2, 0.2, GX, S + 2.1 - 0.02, -2.55), 1), grey, '青砖门框');
    add(box(2.1, 3.3, 0.02, GX, S + 1.65, -2.43), doorDark, '黑漆板门');
    paintDoor(GX, -3.35, 0, -1, 2.1, S + 3.3 - FL, '大门（里面）'); // 门墙里皮（厚 0.7）上画门，门底 = 院里地坪（用户 12-06）
    add(meterUV(box(4.6, 1.6, 0.34, GX, S + 5.0, -3 + 0.5), 1), grey, '砖雕门罩');
    add(meterUV(box(5.4, 0.22, 0.9, GX, S + 5.95, -3 + 0.6), 1), grey, '门罩檐口');
    const L = 5.8, y0 = S + 6.05, ch = 0.5, cw = 0.8, z0 = -3 + 0.62;
    const v = [-L / 2, y0, z0 + cw, L / 2, y0, z0 + cw, L / 2, y0 + ch, z0, -L / 2, y0, z0 + cw, L / 2, y0 + ch, z0, -L / 2, y0 + ch, z0];
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals();
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, L / 0.3, 0, L / 0.3, 1, 0, 0, L / 0.3, 1, 0, 1], 2));
    g.translate(GX, 0, 0); // 12-06 原来漏了这一句：瓦顶落在西南墙角外面，墙上一道黑（用户截图"围墙衔接处多出一条黑色"）
    add(g, tileMat, '门罩瓦顶');
    capGeos.length = 0; wallSeg([GX - 3.2, -3], [GX + 3.2, -3], top, 0.7, '大门墙', false); // 只要门墙顶的瓦檐
    add(mergeGeometries(capGeos.map((q) => (q.index ? q.toNonIndexed() : q))), tileMat, '大门墙头瓦檐');
    label?.('大门（元宝街）[推测]', GX, top + 3, 2);
  }

  // ---- 中轴：轿厅 → 百狮楼 → 四面厅（坐北朝南，正面 +z 朝元宝街）----
  const hall = (p: Parameters<typeof createHall>[0], x: number, z: number, name: string, rot = 0) => {
    const f = FLat(x), h = createHall({ woodColor: '#3a2118', aged: 0.3, agedSeed: 1872, ...p }); h.position.set(x, f + 0.45, z); h.rotation.y = rot; h.name = name; if (B) root.add(h);
    // 台明：每边比墙（有外廊时比廊柱）多 0.6，顶面比房子底低 2 厘米（Z01），下面埋进地坪 0.3
    const v2 = 2 * (p.veranda ?? 0);
    add(meterUV(box(p.width + 1.2 + v2, 0.73, p.depth + 1.2 + v2, x, f + 0.43 - 0.365, z), 3), brick, `${name}台明`);
    return h;
  };
  hall({ width: 17, depth: 8, bays: 5, storeys: 1, storey1: 4.4, roofOver: 1.1, roofHeight: 2.9, lift: 0.4, front: 'lattice', back: 'lattice' }, GX, -11, '轿厅');
  hall({ width: 19.2, depth: 11, bays: 5, storeys: 2, storey1: 4.4, storey2: 3.6, upperInset: 0.5, skirtOver: 1.1, roofOver: 1.3, roofHeight: 3.3, lift: 0.6, front: 'lattice', back: 'window' }, GX, -30, '百狮楼（正厅）');
  hall({ width: 13, depth: 10, bays: 3, storeys: 1, storey1: 4.6, roofOver: 1.3, roofHeight: 3.2, lift: 0.7, front: 'lattice', back: 'lattice', veranda: 1.4 }, GX, -52, '四面厅');
  label?.('轿厅', GX, FL + 10, -11); label?.('百狮楼（正厅，两层）', GX, FL + 15, -30); label?.('四面厅', GX, FL + 11, -52);
  // 中轴两边回廊：轿厅—百狮楼—四面厅
  for (const sx of [-1, 1]) {
    const cor = createCorridor({ path: [[GX + sx * 13, -15.6], [GX + sx * 13, -60]], width: 2.4, height: 2.8, roofHeight: 0.9, bay: 2.6 });
    cor.position.y = FL + 0.1; cor.name = '中轴回廊'; if (B) root.add(cor);
  }
  // 中轴石板甬道
  add(meterUV(box(3, 0.12, 52, GX, FL + 0.06, -31), 3), brick, '中轴甬道', false);

  // ---- 东侧两进走马楼院（两层，朝天井一圈木格扇，楼上蓝玻璃格窗，c01、c10、c30）[排法推测] ----
  const latticeMat = new THREE.MeshStandardMaterial({ map: latticeTexture(), color: '#5e4a40', roughness: 0.9 });
  const blueMat = new THREE.MeshStandardMaterial({ color: '#22375e', roughness: 0.55, userData: { envScale: 0.25 } }); // 楼上格窗里的蓝玻璃
  const court = (cx: number, cz: number, W: number, D: number, d: number, h: number, name: string, seed: number) => {
    const g = new THREE.Group(); g.name = name; g.position.set(cx, FLe, cz); if (B) root.add(g);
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
    // 正厅（北排）前两侧角上一对桂花，种在条石方花台里；天井中间空着（江南大宅天井正中不种树。用户 12-06："那个时候一般有钱人在院子里种什么树"）
    for (const sx of [-1, 1]) {
      const px = sx * (hw - d - 3.4), pz = -hd + d + 3.6;
      const pl = new THREE.Mesh(meterUV(box(1.8, 0.75, 1.8, px, 0.45 - 0.375, pz), 1), M.slab); pl.castShadow = true; pl.receiveShadow = true; pl.name = '花台'; g.add(pl);
      const soil = new THREE.Mesh(box(1.5, 0.05, 1.5, px, 0.45 + 0.01, pz), new THREE.MeshStandardMaterial({ color: '#4a3d2e', roughness: 1 })); soil.name = '花台土'; g.add(soil);
      g.add(treeAt('osmanthus', seed + (sx > 0 ? 7 : 0), 1.0, px, pz, 0.47, '#3f5a32'));
    }
    return g;
  };
  court(92.5, -20, 33, 31, 6.5, 7.2, '东院一进', 81);
  court(91.5, -53, 31, 29, 6.5, 7.0, '东院二进', 83);
  label?.('东侧起居院（和乐堂、清雅堂、楠木厅、颐夏院、融冬院等；排法推测）', 92, FL + 14, -36);

  // ---- 西侧芝园 ----
  // 中轴和芝园之间：云墙（c46、c85），高 4.2，墙顶起伏；当中一个门洞
  {
    const zN = northZ(42) + 0.1; // 两头插进外墙（墙帽端头不和外墙里皮同平面，Z01）
    const w = createGardenWall({ path: [[42, -3.1], [42, zN]], height: 4.2, thick: 0.4, wave: { amp: 0.6, len: 7 }, gates: [{ a: [42, -40], b: [42, -42.4] }], aged: 0.5, seed: 87 }, () => Math.min(FLg, FL));
    w.name = '云墙（芝园 / 中轴）'; if (B) root.add(w);
    // 门洞里门槛 = 高的那块，低的一边门前踏步
    if (FLg > FL) doorSteps(42.2, -41.2, 1, 0, 2.4, FL, FLg, '云墙门踏步'); else doorSteps(41.8, -41.2, -1, 0, 2.4, FLg, FL, '云墙门踏步');
  }
  // 池南两层楼厅（c16、c18：楼下前廊、楼上一圈窗、歇山）朝北对池子
  hall({ width: 15, depth: 9, bays: 3, storeys: 2, storey1: 4.0, storey2: 3.3, upperInset: 0.5, skirtOver: 1.1, roofOver: 1.2, roofHeight: 3.0, lift: 0.7, front: 'lattice', back: 'wall', veranda: 1.3 }, 19, -11.5, '池南楼厅', Math.PI); // 外廊照 c16；檐口离南墙里皮约 1 米
  label?.('池南楼厅（照片 c16，名字待查）', 19, FLg + 13, -10);
  // 临池石栏（楼厅前平台北沿，c16 前景）
  if (B) add(meterUV(box(11.5, 0.9, 0.22, 16.25, FLg + 0.45, -18.35), 1), M.plain, '临池石栏'); // 台明北沿 −17.9 外；东头留口下台明去拱桥
  // 假山：池北一座大假山（土石山芯 + 太湖石），山上两层楼阁；山腹溶洞只做外形 [推测]
  if (B) {
    // 山芯：乱石土丘（藏在石头后面，只托住上层石头），最高 2.6
    const core: THREE.BufferGeometry[] = [];
    let s = 5; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < 14; k++) {
      const x = 8 + rnd() * 20, z = -42 - rnd() * 12, r = 2.4 + rnd() * 2.0;
      core.push(new THREE.IcosahedronGeometry(1, 2).scale(r, 1.6 + rnd() * 1.0, r * 0.9).translate(x, FLg - 0.2, z).toNonIndexed());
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
      const st = createTaihuStone(up ? Math.min(h, 3.4) : h, up ? (h > 3.4 ? 43 : seed) : seed); st.position.set(x, FLg - 0.25 + up, z); st.rotation.y = ry; st.name = '太湖石'; root.add(st);
    }
    // 假山上的灌木、小树（c54：石缝里一丛丛绿）
    for (let k = 0; k < 12; k++) { const x = 8 + rnd() * 20, z = -40 - rnd() * 15; if (Math.abs(x - 18) < 5 && Math.abs(z + 48) < 5) continue; root.add(treeAt(k % 3 ? 'shrub' : 'young', 300 + k, k % 3 ? 1.1 : 0.55, x, z, FLg + 1.2)); }
    // 池边几块
    for (const [x, z, ry] of [[6, -24, 0.4], [22, -20.5, 1.9], [33, -28, 2.7], [12, -35.5, 1.0]] as [number, number, number][]) {
      const st = createTaihuStone(1.6, 45); st.position.set(x, FLg - 0.6, z); st.rotation.y = ry; st.name = '池边太湖石'; root.add(st);
    }
    // 山顶楼阁（c41、c48：假山上两层楼阁）
    const top = FLg + 4.6;
    add(meterUV(box(8.4, 4.9, 8.4, 18, top - 2.45 + 0.0, -48), 2), M.rubble, '楼阁台座');
    const pv = createHall({ width: 7, depth: 7, bays: 3, storeys: 2, storey1: 3.4, storey2: 3.0, upperInset: 0.4, skirtOver: 1.0, roofOver: 1.1, roofHeight: 2.8, lift: 0.8, front: 'lattice', back: 'lattice', woodColor: '#3a2118' });
    pv.position.set(18, top + 0.05, -48); pv.rotation.y = 0; pv.name = '假山楼阁'; root.add(pv);
    label?.('假山（溶洞）、山上楼阁', 18, top + 12, -48);
  }
  // 拱桥：池东头腰上（照片三孔，设计稿 1 先做单孔 [推测]），桥轴南北
  if (B) {
    const br = createArchBridge({ span: 4.2, crownHeight: 2.0, length: 13, deckWidth: 2.0, footHeight: FLg - waterY, profile: 'arc', ringThickness: 0.35, vines: 0 }, { wall: M.plain, deck: M.slab, ring: M.plain });
    br.position.set(25, waterY, -27); br.rotation.y = Math.PI / 2; br.name = '芝园石拱桥'; root.add(br);
  }
  // 池西临水方亭
  if (B) {
    const pav = createStelePavilion({ sides: 4, span: 3.4, columnHeight: 3.0, overhang: 1.0, roofHeight: 2.2, baseHeight: 0.35, content: 'none' }, FLg - 0.4, FLg);
    pav.position.set(5.4, 0, -14.6); pav.name = '池西方亭'; root.add(pav); // 离池南楼厅台明 1 米多（12-06 这一行后半截被注释吞了，设计稿 2–5 方亭没加进去）
  }
  // 芝园东北：戏台 [推测：英文维基图注有 performance stage，位置不知]
  hall({ width: 7.5, depth: 6.5, bays: 1, storeys: 1, storey1: 4.0, roofOver: 1.1, roofHeight: 2.8, lift: 0.8, front: 'open', back: 'wall', sides: 'open' }, 36, -55, '戏台 [推测]');
  // 芝园、天井里的树
  // 树（用户 12-06："为什么那两棵树这么小……种几棵大一点的树"）：中轴轿厅后一对玉兰、百狮楼后一对海棠（花台里）；芝园原有的放大，西南角加一棵大香樟做主树。
  // 原来池南楼厅台明上还压着一棵小树（10, −12），去掉
  if (B) {
    const planter = (x: number, z: number, y: number) => { add(meterUV(box(1.8, 0.75, 1.8, x, y + 0.45 - 0.375, z), 1), M.slab, '花台'); add(box(1.5, 0.05, 1.5, x, y + 0.46, z), new THREE.MeshStandardMaterial({ color: '#4a3d2e', roughness: 1 }), '花台土', false); };
    for (const sx of [-1, 1]) {
      planter(GX + sx * 7.5, -19.8, FL); root.add(treeAt('magnolia', 96 + sx, 1.0, GX + sx * 7.5, -19.8, FL + 0.47, '#7f9c58')); // 玉兰
      planter(GX + sx * 5, -40.6, FL); root.add(treeAt('young', 98 + sx, 0.9, GX + sx * 5, -40.6, FL + 0.47, '#5f7d42')); // 海棠
    }
    root.add(
      treeAt('broad', 91, 1.15, 36, -10, FLg), treeAt('mid', 92, 1.05, 3.5, -46, FLg), treeAt('mid', 93, 1.0, 34, -46, FLg + 0.3),
      treeAt('willow', 95, 0.75, 34, -33, FLg), treeAt('big', 90, 1.0, 4, -7, FLg, '#556f3c'), // 西南角大香樟
    );
  }
  // 芝园地面：泥地 + 几片草和青苔（用户 12-06："应该是泥地 + 铺石小路吧"），高出地坪 5 厘米（Z01）
  {
    const mudTex = (() => {
      const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!;
      let sd = 23; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
      g.fillStyle = '#7a6a52'; g.fillRect(0, 0, S, S);
      for (let k = 0; k < 900; k++) { const v = r(); g.fillStyle = v < 0.5 ? `rgba(92,78,58,${0.15 + r() * 0.25})` : `rgba(140,124,98,${0.12 + r() * 0.2})`; g.beginPath(); g.arc(r() * S, r() * S, 2 + r() * 10, 0, 7); g.fill(); }
      for (let k = 0; k < 60; k++) { g.fillStyle = `rgba(${78 + r() * 20},${96 + r() * 20},${52 + r() * 12},${0.25 + r() * 0.3})`; g.beginPath(); g.arc(r() * S, r() * S, 8 + r() * 30, 0, 7); g.fill(); } // 零星草、青苔
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
    })();
    const sh = new THREE.Shape([[0.9, -3.4], [41.7, -3.4], [41.7, northZ(41.7) + 0.4], [-0.2, northZ(-0.2) + 0.4]].map(([x, z]) => new THREE.Vector2(x, -z))); // (x, −z) 再转 −90°：面朝上
    sh.holes.push(new THREE.Path(POND.map(([x, z]) => new THREE.Vector2(x, -z))));
    const g = meterUV(new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2).translate(0, FLg + 0.05, 0), 4);
    add(g, new THREE.MeshStandardMaterial({ map: mudTex, roughness: 1, userData: { envScale: 0.2 } }), '芝园地面（泥地）', false);
    // 铺石小路（条石，贴地，块间留缝）：云墙门 → 东边绕池 → 池南楼厅、拱桥；桥北 → 假山东麓 → 戏台；楼厅西头 → 方亭 [推测：走法]
    const inPond = (x: number, z: number) => { let c = false; for (let i = 0, j = POND.length - 1; i < POND.length; j = i++) { const [xi, zi] = POND[i], [xj, zj] = POND[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };
    const paths: [number, number][][] = [
      [[41.4, -41.2], [37.8, -40.6], [38.6, -32], [37.6, -23], [33.5, -19.6], [29.5, -19.4], [25.2, -19.9]], // 云墙门 → 池东 → 拱桥南头
      [[25, -34.4], [29.8, -36.4], [35.2, -38.6], [37.8, -40.6]], // 拱桥北头 → 假山东麓
      [[37.8, -40.6], [38.4, -46], [36.4, -50.6]], // → 戏台前
      [[9.2, -14.8], [7.9, -14.8]], // 楼厅西头 → 方亭
    ];
    const sp = createStonePath(paths, 1.2, (x, z) => (inPond(x, z) ? null : FLg + 0.07), M.slab);
    if (sp) { sp.name = '芝园铺石小路'; root.add(sp); }
  }
  // 荷叶（用户 12-06："可以铺一些荷叶或者莲叶"）：池西一大片、池东桥边一小片；桥下、楼厅正前、桥两侧留空水面照倒影。先不放花 [季节未定]
  if (B) root.add(createLotus({ center: [12.4, -29], rot: 0, halfL: 3.7, halfW: 3.7, y: waterY, cover: 0.45, seed: 41 }));
  if (B) root.add(createLotus({ center: [30.4, -27.2], rot: 0, halfL: 2.2, halfW: 2.0, y: waterY, cover: 0.3, seed: 43 }));
  label?.('芝园（水池照 OSM）', 19, FLg + 7, -27);

  // 墙外不做东西（用户 12-06："院子外面不要动"）；街道等主地图
  label?.('元宝街', 30, G(30, 0) + 6, 1);
  root.userData.floor = FL; root.userData.floors = { garden: FLg, axis: FL, east: FLe };
  return root;
}
