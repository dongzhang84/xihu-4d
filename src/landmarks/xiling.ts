import * as THREE from 'three';
import { createHall, latticeTexture, type HallParams } from '../generators/hall';
import { createCorridor } from '../generators/corridor';
import { stoneSlabTexture, meterUV, stairsGeo, stairParapets } from './siteKit';
import { buildSpeciesTree, speciesLeafTexture, type Species } from '../generators/speciesTree';
import { barkMaterial, createLeafMaterial } from '../scene/vegetation';

/**
 * 西泠印社早期四座（约 1915，design/xiling.html 设计稿 1）。考据 docs/research/西泠印社.md。
 * 只做 1915 年已经有的四座：仰贤亭（1905）、宝印山房（1912）、四照阁和题襟馆（1914）。
 * 观乐楼（1920）、汉三老石室（1922）、鹤庐（1923）、华严经塔（1924，建在四照阁旧址）都还没有。
 * 坐标是主地图世界坐标（断桥原点，x 东、z 南），都朝南（+z）对湖。
 * 位置：宝印山房按 OSM 轮廓；四照阁放在今天华严经塔的位置（1924 年迁走以前的原址）；题襟馆在山顶平台、塔东（“左有观乐楼，右有题襟馆”）；
 * 仰贤亭在山川雨露图书室东边 [推测]。样子都是按文字推测（没找到 1915 年前后的照片）。
 */
export interface XilingBuilding { name: string; year: number; x: number; z: number; hall: HallParams; /** 台基露出最高处地面多少米（不给 = 0.45） */ base?: number; /** 哪几面山墙开窗（−1 西、+1 东；四照阁两面） */ sideWin?: (1 | -1)[] }

export const XILING: XilingBuilding[] = [
  { // 封闭小屋，粉墙黛瓦，里面嵌印人画像石刻；一间、正面开门
    name: '仰贤亭', year: 1905, x: -1119, z: 888, // 和宝印山房同在山腰台地上，长廊相通
    hall: { width: 4.4, depth: 4.4, bays: 1, storeys: 1, storey1: 3.2, roofOver: 0.8, roofHeight: 1.9, lift: 0.35, front: 'window', back: 'wall', plainFront: ['door'], plainBack: ['wall'] },
  },
  { // OSM 轮廓 12 × 7；三开间平房，正面落地长窗
    name: '宝印山房', year: 1912, x: -1107, z: 887,
    hall: { width: 11.5, depth: 6.8, bays: 3, storeys: 1, storey1: 3.8, roofOver: 1.0, roofHeight: 2.3, lift: 0.4, front: 'lattice', back: 'window', sillHeight: 0.9 }, sideWin: [1], // 12-04 用户：一面白墙没有窗不合情理，应该一排窗看景——背面改槛墙加一排格子窗，东山墙开窗（西山接长廊）
  },
  { // 1914 年重建，在山顶（今华严经塔处）；“四周皆为明窗”：单层，四面开窗（两山的窗见 sideWindows）。没有两层的记载
    name: '四照阁', year: 1914, x: -1124, z: 858, base: 0.9, // 四照阁最高（用户）：放在山脊上，往东挪 4 米到更高处，台基 0.9 米（阁比馆高一档）。正门朝南贴山脊线 z 862.5，北面落坡。OSM 塔址 (−1128, 844) 在北边 14 米：DEM 30 米一格，山脊偏南
    hall: { width: 7.2, depth: 7.2, bays: 3, storeys: 1, storey1: 3.8, roofOver: 1.0, roofHeight: 2.6, lift: 0.55, front: 'window', back: 'window', sillHeight: 0.9 },
  },
  { // 约 70 平方米（10 × 7 单层正好），砖木，依山取势、坐北朝南，前有门廊；名“隐闲楼”，但面积只够一层
    name: '题襟馆', year: 1914, x: -1112, z: 840, base: 1.0, sideWin: [-1, 1], /* 12-04 用户：题襟馆应该抬高一点，否则地面是斜的——台基 0.45 → 1.0；背面、两山开窗 */ // 回到塔址东边、山脊北侧（“左有观乐楼，右有题襟馆，中有华严经塔”）。前门朝南开在上坡一边，北面落坡、石台托起（后来鹤庐“骑在后门的石堡上”）。地面比四照阁低
    hall: { width: 10, depth: 7, bays: 3, storeys: 1, storey1: 3.8, roofOver: 1.0, roofHeight: 2.3, lift: 0.4, front: 'window', back: 'window', sillHeight: 0.9 },
  },
];
const BASE = 0.45; // 台基露出地面
const MARGIN = 0.6; // 台基比墙外放

type HFn = (x: number, z: number) => number;
/**
 * 地面标高：台基范围里原地形的最高处（设计稿 4，用户："四照阁一面就在最高处开门，一面是造在高台上。你为什么老是要修改地貌，出现凹陷处"）。
 * 地形一点不动：房子最高的一边贴着地面开门，往下坡的几边由石砌高台托起。
 */
export const padOf = (H: HFn, b: XilingBuilding) => {
  const W = b.hall.width + 2 * MARGIN, D = b.hall.depth + 2 * MARGIN; let hi = -Infinity;
  for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) hi = Math.max(hi, H(b.x - W / 2 + (W * i) / 8, b.z - D / 2 + (D * j) / 8));
  return Math.round(hi * 100) / 100;
};

/**
 * 山腰台地（设计稿 6）：印社是三层台地园，宝印山房、仰贤亭在同一层山腰台地上，长廊相通 [文献]。
 * 只垫不挖（用户："禁止挖山"）：台面取范围里最高的地面，往下坡的几边砌石磡。范围边线落在整米上（设计页地面 1 米一格）。
 */
export const XILING_TERRACE = { x0: -1124, x1: -1098, z0: 881, z1: 893 };
const inTerrace = (x: number, z: number) => { const T = XILING_TERRACE; return x >= T.x0 - 1e-6 && x <= T.x1 + 1e-6 && z >= T.z0 - 1e-6 && z <= T.z1 + 1e-6; };
export function terraceLevel(H: HFn): number {
  const T = XILING_TERRACE; let hi = -Infinity;
  for (let x = T.x0; x <= T.x1; x += 0.5) for (let z = T.z0; z <= T.z1; z += 0.5) hi = Math.max(hi, H(x, z));
  return Math.round(hi * 100) / 100;
}
/** 地面：山腰台地里是台面（只比原地形高，不挖），别处原地形 */
export function xilingGround(H: HFn): HFn {
  const L = terraceLevel(H);
  return (x, z) => (inTerrace(x, z) ? L : H(x, z));
}
/** 石作材质（设计稿 7，用户："高台应该是石头垒起来的"）：块石墙（不规则块石、深灰缝，一张 3 米）、条石（压顶、阶沿、台阶，一张 2 米） */
export interface XilingStone { rubble: THREE.Material; slab: THREE.Material; plain: THREE.Material }
/**
 * 毛石墙贴图（西泠印社台基、石磡；一张 3 米、1024 像素）：一层层毛石，层高 0.2–0.45 米，石块长 0.3–0.9 米，
 * 每块是抖动过的六边形（棱角不齐），灰黄深浅不一、带细斑；灰缝浅灰、宽窄不一；缝边几点青苔。同一张画一份灰度图做凹凸（石块高、灰缝低）。
 */
function xilingRubbleTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const S = 1024, px = S / 3, mk = () => { const c = document.createElement('canvas'); c.width = c.height = S; return c; };
  const cm = mk(), cb = mk(), g = cm.getContext('2d')!, b = cb.getContext('2d')!;
  g.fillStyle = '#5d5a52'; g.fillRect(0, 0, S, S); b.fillStyle = '#202020'; b.fillRect(0, 0, S, S);
  let sd = 23; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const rows: number[] = []; for (let y = 0; y < S - 1;) { const h = Math.min(S - y, px * (0.2 + r() * 0.25)); rows.push(h); y += h; }
  if (rows.length > 1 && rows[rows.length - 1] < px * 0.15) { rows[rows.length - 2] += rows.pop()!; }
  let y = 0;
  for (const h of rows) {
    let x = -r() * px * 0.5;
    while (x < S) {
      const w = px * (0.3 + r() * 0.6), v = 112 + r() * 46, warm = 6 + r() * 14, gap = 3 + r() * 5, j = () => (r() - 0.5) * 16; // 角点抖 ±8 像素（约 2.5 厘米）
      const pts: [number, number][] = [
        [x + gap + 6 + j(), y + gap + 5 + j()], [x + w * (0.3 + r() * 0.4), y + gap * 0.6 + r() * 6], [x + w - gap - 6 + j(), y + gap + 5 + j()],
        [x + w - gap * 0.6 - r() * 6, y + h * (0.3 + r() * 0.4)], [x + w - gap - 6 + j(), y + h - gap - 5 + j()], [x + w * (0.3 + r() * 0.4), y + h - gap * 0.6 - r() * 6],
        [x + gap + 6 + j(), y + h - gap - 5 + j()], [x + gap * 0.6 + r() * 6, y + h * (0.3 + r() * 0.4)],
      ];
      for (const dx of [0, -S, S]) { // 左右接缝处绕回，横向能无缝平铺
        const path = new Path2D(); pts.forEach(([px0, py0], k) => (k ? path.lineTo(px0 + dx, py0) : path.moveTo(px0 + dx, py0))); path.closePath();
        g.fillStyle = `rgb(${v + warm},${v + warm * 0.6},${v - 4})`; g.fill(path);
        b.fillStyle = `rgb(${150 + r() * 60},${150},${150})`; b.fill(path);
        g.save(); g.clip(path);
        for (let k = 0; k < 60; k++) { const q = v + (r() - 0.5) * 50; g.fillStyle = `rgba(${q},${q - 2},${q - 8},0.45)`; g.fillRect(x + dx + r() * w, y + r() * h, 2 + r() * 7, 2 + r() * 5); }
        const sh = g.createLinearGradient(0, y, 0, y + h); sh.addColorStop(0, 'rgba(255,250,235,0.10)'); sh.addColorStop(1, 'rgba(20,18,14,0.22)'); g.fillStyle = sh; g.fillRect(x + dx, y, w, h); // 上沿受光、下沿暗
        g.restore();
        g.strokeStyle = 'rgba(40,38,33,0.55)'; g.lineWidth = 2; g.stroke(path); // 石块边缘发暗
      }
      if (r() < 0.18) { g.fillStyle = `rgba(${70 + r() * 30},${92 + r() * 30},${48 + r() * 20},0.55)`; g.fillRect(x + r() * w, y + h - 6, 10 + r() * 30, 5); } // 缝边青苔
      x += w;
    }
    y += h;
  }
  for (let k = 0; k < 14; k++) { // 雨水痕：竖向发暗的长条
    const sx = r() * S, sw = 20 + r() * 60, gr = g.createLinearGradient(0, 0, 0, S); gr.addColorStop(0, 'rgba(35,33,28,0)'); gr.addColorStop(0.5, `rgba(35,33,28,${0.12 + r() * 0.15})`); gr.addColorStop(1, 'rgba(35,33,28,0)');
    g.filter = 'blur(14px)'; g.fillStyle = gr; g.fillRect(sx, 0, sw, S); g.fillRect(sx - S, 0, sw, S); g.filter = 'none'; // 边缘柔化，不成硬条
  }
  for (let k = 0; k < 10; k++) { const gx = r() * S, gy = r() * S, rr = 40 + r() * 120, gr = g.createRadialGradient(gx, gy, 0, gx, gy, rr); gr.addColorStop(0, `rgba(${50 + r() * 20},${58 + r() * 20},${40},0.25)`); gr.addColorStop(1, 'rgba(50,58,40,0)'); g.fillStyle = gr; g.fillRect(gx - rr, gy - rr, 2 * rr, 2 * rr); } // 苔斑、水渍
  const tex = (c: HTMLCanvasElement, srgb: boolean) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  return { map: tex(cm, true), bump: tex(cb, false) };
}
export function xilingStone(): XilingStone {
  const rt = xilingRubbleTextures();
  return {
    rubble: new THREE.MeshStandardMaterial({ map: rt.map, bumpMap: rt.bump, bumpScale: 2.5, roughness: 1, userData: { envScale: 0.25 } }),
    slab: new THREE.MeshStandardMaterial({ map: stoneSlabTexture(7), color: '#a9a397', roughness: 0.95, userData: { envScale: 0.3 } }),
    plain: new THREE.MeshStandardMaterial({ color: '#8f8b80', roughness: 0.95, userData: { envScale: 0.3 } }),
  };
}
/** 块石墙 + 条石压顶：墙体顶到 top − 0.1（藏在压顶里），压顶 0.2 厚、每边出 5 厘米 */
export function rubbleWall(grp: THREE.Group, M: XilingStone, cx: number, cz: number, sx: number, sz: number, top: number, bot: number, name: string) {
  const w = new THREE.Mesh(meterUV(new THREE.BoxGeometry(sx, top - 0.1 - bot, sz), 3), M.rubble);
  w.position.set(cx, (top - 0.1 + bot) / 2, cz); w.castShadow = w.receiveShadow = true; w.name = name; grp.add(w);
  const c = new THREE.Mesh(meterUV(new THREE.BoxGeometry(sx + 0.1, 0.2, sz + 0.1), 2), M.slab);
  c.position.set(cx, top - 0.1, cz); c.castShadow = c.receiveShadow = true; c.name = `${name}压顶`; grp.add(c);
}
/** 条石台阶（往 +z 下去）：上沿埋进墙里 2 厘米，脚按台阶尽头的地面定、再埋 0.6 米 */
function slabStairs(grp: THREE.Group, M: XilingStone, G: HFn, x: number, z0: number, w: number, hi: number, parapet = false) {
  let lo = G(x, z0 + 1), st = stairsGeo(w, hi, lo, 0.32, 0.16, 0.6);
  for (let k = 0; k < 6; k++) { lo = Math.min(G(x - w / 2, z0 + st.run + 0.3), G(x, z0 + st.run + 0.3), G(x + w / 2, z0 + st.run + 0.3)); st = stairsGeo(w, hi, lo, 0.32, 0.16, 0.6); }
  const m = new THREE.Mesh(meterUV(st.geo, 2), M.slab); m.position.set(x, 0, z0 - 0.02); m.castShadow = m.receiveShadow = true; m.name = '条石台阶'; grp.add(m);
  if (parapet) { const p = new THREE.Mesh(meterUV(stairParapets(w + 0.04, hi, lo, st.run), 2), M.slab); p.position.set(x, 0, z0 - 0.02); p.castShadow = true; p.name = '台阶石栏'; grp.add(p); }
}
/** 台地四边的石磡：块石墙每边一段，从外面最低的地面下 0.3 米砌到台面上 0.15 米（条石压顶）；盖住设计页地面 1 米宽的斜边 */
function terraceWalls(grp: THREE.Group, H: HFn, L: number, M: XilingStone) {
  const T = XILING_TERRACE;
  const edge = (xa: number, za: number, xb: number, zb: number, ox: number, oz: number, top: number, ext: number) => {
    let lo = L; const n = Math.ceil(Math.hypot(xb - xa, zb - za));
    for (let k = 0; k <= n; k++) lo = Math.min(lo, H(xa + ((xb - xa) * k) / n + ox, za + ((zb - za) * k) / n + oz));
    if (L - lo < 0.05) return;
    const len = Math.hypot(xb - xa, zb - za) + 2 * ext;
    rubbleWall(grp, M, (xa + xb) / 2 + ox / 2, (za + zb) / 2 + oz / 2, xa === xb ? 1.1 : len, xa === xb ? len : 1.1, top, lo - 0.3, '山腰台地石磡');
  };
  edge(T.x0, T.z1, T.x1, T.z1, 0, 1, L + 0.15, 1.05); // 南（前）
  edge(T.x0, T.z0, T.x1, T.z0, 0, -1, L + 0.15, 1.05); // 北
  edge(T.x0, T.z0, T.x0, T.z1, -1, 0, L + 0.14, 0.3); // 西（两头伸进南北石磡里，顶面低 1 厘米不叠面）
  edge(T.x1, T.z0, T.x1, T.z1, 1, 0, L + 0.14, 0.3); // 东
  { // 台面铺石板（用户："仰贤亭、宝印山房的台子，铺上石板，淡灰色"）：0.08 厘米厚的一整块，顶面高出台面 6 厘米，四边伸进石磡压顶下
    const pv = new THREE.MeshStandardMaterial({ map: stoneSlabTexture(13), color: '#d6d4cf', roughness: 0.92, userData: { envScale: 0.3 } });
    const w = T.x1 - T.x0 + 0.1, d = T.z1 - T.z0 + 0.1, m = new THREE.Mesh(meterUV(new THREE.BoxGeometry(w, 0.08, d), 4), pv);
    m.position.set((T.x0 + T.x1) / 2, L + 0.02, (T.z0 + T.z1) / 2); m.receiveShadow = true; m.name = '山腰台地石板地'; grp.add(m);
  }
  // 前面一道条石台阶下到坡上（对着两座房子中间），两边石栏板
  slabStairs(grp, M, H, -1113, T.z1 + 1.1, 1.8, L + 0.15, true);
}

/** 两山开窗（四照阁“四周皆为明窗”；createHall 两山只有白墙或敞开）：每山两樘格子窗，贴墙外 2 厘米，木框 */
function sideWindows(grp: THREE.Group, b: XilingBuilding, floor: number, sides: (1 | -1)[] = [-1, 1]) {
  const lat = new THREE.MeshStandardMaterial({ map: latticeTexture(), roughness: 0.9 }), wood = new THREE.MeshStandardMaterial({ color: '#5a2c20', roughness: 0.85 });
  const hw = b.hall.width / 2, sill = b.hall.sillHeight ?? 0.9, h = b.hall.storey1 - sill - 0.6, w = b.hall.depth / 2 - 0.9;
  for (const sx of sides) for (const oz of [-1, 1]) {
    const cz = b.z + oz * (b.hall.depth / 4), cy = floor + sill + h / 2, x = b.x + sx * (hw + 0.02);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), lat); p.rotation.y = sx * Math.PI / 2; p.position.set(x, cy, cz); grp.add(p);
    for (const [bw, bh, dy, dz] of [[0.1, h + 0.2, 0, -w / 2 - 0.05], [0.1, h + 0.2, 0, w / 2 + 0.05], [w, 0.1, h / 2 + 0.05, 0], [w, 0.1, -h / 2 - 0.05, 0]] /* 横框只到竖框里沿，不叠面 */) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.08, bh, bw), wood); f.position.set(x + sx * 0.02, cy + dy, cz + dz); grp.add(f);
    }
  }
}

/** 四座房子、石台基（往下埋到坡底以下）、正面台阶、几棵树 */
export function createXiling(H: HFn, G: HFn, label?: (t: string, x: number, y: number, z: number) => void): THREE.Group {
  const grp = new THREE.Group(); grp.name = '西泠印社（1915）';
  const M = xilingStone();
  for (const b of XILING) {
    const pad = padOf(G, b);
    const h = createHall({ ...b.hall, aged: 0.3, agedSeed: b.year });
    const bh = b.base ?? BASE;
    h.position.set(b.x, pad + bh, b.z); h.name = b.name; grp.add(h);
    // 台基：顶面 pad + BASE，底面埋到台基范围里原地形最低处下 0.5 米（坡上看是石砌台地）
    const W = b.hall.width + 2 * MARGIN, D = b.hall.depth + 2 * MARGIN;
    let lo = pad;
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) lo = Math.min(lo, G(b.x - W / 2 + (W * i) / 8, b.z - D / 2 + (D * j) / 8));
    const bot = lo - 0.5, top = pad + bh;
    rubbleWall(grp, M, b.x, b.z, W, D, top, bot, `${b.name}台基`); // 块石垒的台基，条石阶沿压顶
    // 正面条石台阶：从台基顶一级级下到门前地面（坡上可能要好几级）
    slabStairs(grp, M, G, b.x, b.z + D / 2, 1.8, top);
    if (b.name === '四照阁') sideWindows(grp, b, top); else if (b.sideWin) sideWindows(grp, b, top, b.sideWin);
    label?.(`${b.name}（${b.year}）`, b.x, pad + 12, b.z);
  }
  terraceWalls(grp, H, terraceLevel(H), M);
  { // 长廊：仰贤亭东墙到宝印山房西墙（“顺廊子往东走就是宝印山房”）。廊顶低于两边的屋檐
    const L = terraceLevel(H), c = createCorridor({ path: [[0, 0], [3.4, 0]], width: 2.0, height: 2.3, roofHeight: 0.7, bay: 1.7 });
    c.position.set(-1116.55, L, 887.5); c.name = '长廊'; grp.add(c);
  }
  { // 树：山上樟、苦槠，房子边上让开
    const bark = barkMaterial(), leaf: Partial<Record<Species, THREE.MeshStandardMaterial>> = {};
    const T: [Species, number, number, number][] = [
      ['camphor', -1140, 860, 14], ['camphor', -1095, 860, 15], ['kuzhu', -1135, 905, 11], ['kuzhu', -1092, 898, 12],
      ['camphor', -1150, 880, 13], ['kuzhu', -1120, 826, 11], ['pine', -1098, 875, 12], ['camphor', -1140, 828, 13],
    ];
    T.forEach(([kind, x, z, hgt], i) => {
      const g = buildSpeciesTree(kind, 900 + i * 37, { height: hgt }), y = G(x, z) - 0.2;
      leaf[kind] ??= createLeafMaterial(0xffffff, speciesLeafTexture(kind));
      for (const [geo, mat] of [[g.trunk, bark], [g.leaves, leaf[kind]!]] as const) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = i * 1.9; m.castShadow = true; grp.add(m); }
    });
  }
  return grp;
}
