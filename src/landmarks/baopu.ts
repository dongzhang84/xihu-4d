import * as THREE from 'three';
import { runSteps } from '../scene/steps';
import { createHall } from '../generators/hall';
import { createGableHouse } from '../generators/gableHouse';
import { createStelePavilion } from '../generators/pavilion';
import { createStonePailou } from '../generators/stonePailou';
import { createGardenWall, gableCap } from '../generators/gardenWall';
import { createTaihuStone } from '../generators/taihuStone';
import { pavedRibbon } from '../generators/paving';
import { treeAt, meterUV, stoneSlabTexture, offsetLine, slopeSteps } from './siteKit';
import { xilingStone, rubbleWall } from './xiling';
import { pathTexture } from './jingciTemple';

/**
 * 抱朴道院（葛岭）设计稿 1（2026-12-05），做 1915–1919 年颜料业大修后的样子。调研 docs/research/抱朴道院.md。
 * 世界坐标（断桥原点，x 东 z 南），地形用主地图 DEM（扣了树冠房屋），**一点不挖**：房子、亭子按上坡一侧地面定台面，下坡一侧块石台基砌高（CLAUDE.md 规则 16）。
 * - 山脚山门：杏黄色砖石，四柱三间三楼，正中圆拱门、"葛岭"石匾；两侧墙上"抱朴""道院"大字，再外各一幅太极八卦；内外柱两副楹联（文献原文）。位置在葛岭路折上山处 [推测]。
 * - 上山石板路：OSM 步道线（way 782582514、976825032、584423052、584423049）；沿路六座小方亭：流丹阁、喜雨亭、顽石亭、览灿亭、九转亭、宝云亭（位置 [推测]）。
 * - 道院门前：湖石假山（屏风样，宽约 12 米）、石牌坊（外题"葛嶺朝暾"）、古皂荚树（坊西）。
 * - 道院：OSM 范围 way 975870012 一圈杏黄院墙（顺坡起伏，龙墙）；院内按 OSM 房屋轮廓取五座：葛仙殿（way 817478207）、抱朴庐（两层，way 817478208）、半闲堂（817478209）、红梅阁（817478200）、道舍（817478201）。名字对位 [推测]；山上更高处几座今天的殿（1980 年代以后）不做。
 * - 山顶初阳台：块石砌平台，台上石亭（四柱方亭、亭中立碑；原物是歇山顶，这里用攒尖方亭代 [简化]），旁边玉清宫三间 [推测]。
 */
type P2 = [number, number];
export const BP = {
  gate: { x: -623, z: 110, ang: 0.55 }, // 山门：正面法向朝南偏东（葛岭路）
  // 上山路：山门 → 道院门前（OSM 步道）
  lower: [[-623, 107], [-626, 100], [-650, 73], [-659, 61], [-682, 29], [-684, 17], [-687, 2], [-686, -8], [-678, -24], [-679, -32], [-681, -38], [-682, -50], [-687, -56], [-694, -58], [-709, -61], [-729, -60], [-738, -63], [-738, -73], [-745, -81], [-758, -87], [-772, -89], [-786, -92], [-800, -100], [-815, -108], [-828, -114], [-834, -119]] as P2[],
  // 道院西边 → 初阳台
  upper: [[-858, -112], [-862, -98], [-864, -84], [-875, -76], [-878, -60], [-889, -40], [-901, -27], [-912, -19], [-917, -16], [-933, -39], [-949, -63], [-955, -68]] as P2[],
  compound: [[-848, -176], [-857, -168], [-854, -164], [-865, -154], [-870, -159], [-878, -151], [-869, -142], [-873, -137], [-863, -124], [-856, -131], [-844, -134], [-841, -133], [-822, -115], [-809, -130], [-811, -133], [-794, -143], [-805, -161], [-828, -155], [-827, -161], [-840, -175], [-843, -173], [-848, -176]] as P2[],
  gateIn: { a: [-838.6, -130.2] as P2, b: [-835.0, -126.8] as P2 }, // 道院门（院墙上门洞两端，对葛仙殿正面）
  chuyang: { x: -958, z: -72 },
};
// OSM 房屋轮廓的最小外接矩形：中心、长边方向角、长、宽
const BLD: { id: number; name: string; cx: number; cz: number; a: number; l1: number; l2: number; kind: 'main' | 'lu' | 'hall' | 'house' }[] = [
  { id: 817478207, name: '葛仙殿', cx: -834.57, cz: -139.53, a: 0.5923, l1: 14.92, l2: 11.89, kind: 'main' },
  { id: 817478208, name: '抱朴庐', cx: -819.97, cz: -129.49, a: 2.2865, l1: 13.95, l2: 10.19, kind: 'lu' },
  { id: 817478209, name: '半闲堂', cx: -806.67, cz: -151.55, a: 1.153, l1: 13.28, l2: 12.0, kind: 'hall' },
  { id: 817478200, name: '红梅阁', cx: -850.67, cz: -138.18, a: -0.7408, l1: 10.11, l2: 10.31, kind: 'hall' },
  { id: 817478201, name: '道舍', cx: -863.76, cz: -149.49, a: -0.78, l1: 14.87, l2: 12.0, kind: 'house' },
];
const PAVS: { name: string; on: 'lower' | 'upper'; t: number; side: 1 | -1 }[] = [
  { name: '流丹阁', on: 'lower', t: 0.12, side: 1 }, { name: '喜雨亭', on: 'lower', t: 0.33, side: -1 }, { name: '顽石亭', on: 'lower', t: 0.52, side: 1 },
  { name: '览灿亭', on: 'lower', t: 0.74, side: -1 }, { name: '九转亭', on: 'upper', t: 0.42, side: 1 }, { name: '宝云亭', on: 'upper', t: 0.86, side: -1 },
];

/** 折线上按弧长比例取点和切向 */
function along(path: P2[], t: number): { p: P2; d: P2 } {
  const L: number[] = [0]; for (let i = 1; i < path.length; i++) L.push(L[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  const s = t * L[L.length - 1]; let i = 1; while (i < path.length - 1 && L[i] < s) i++;
  const k = (s - L[i - 1]) / (L[i] - L[i - 1]), a = path[i - 1], b = path[i], l = L[i] - L[i - 1];
  return { p: [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], d: [(b[0] - a[0]) / l, (b[1] - a[1]) / l] };
}

/** 竖排文字板（楹联）：字从上往下 */
function verticalText(text: string, w = 96, ch = 96, color = '#2a1d14', bg = '#d8b863'): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = w; c.height = ch * text.length + 24; const g = c.getContext('2d')!;
  g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); g.fillStyle = color; g.font = `600 ${ch * 0.78}px "Songti SC", "STSong", serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  [...text].forEach((t, i) => g.fillText(t, w / 2, 12 + ch * (i + 0.5)));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** 横排文字（从右往左画：第一个字在最右） */
function rtlText(text: string, h: number, color: string, bg: string | null, font = '"Songti SC", "STSong", serif'): THREE.CanvasTexture {
  const n = [...text].length, c = document.createElement('canvas'); c.width = h * n + 24; c.height = h + 16; const g = c.getContext('2d')!;
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); }
  g.fillStyle = color; g.font = `700 ${h * 0.86}px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  [...text].forEach((t, i) => g.fillText(t, c.width - 12 - h * (i + 0.5), c.height / 2 + 2));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** 太极八卦图（墙上浮雕的颜色：深灰线、黄底透明） */
function baguaTexture(): THREE.CanvasTexture {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!, cx = S / 2;
  g.strokeStyle = '#3a2e1e'; g.fillStyle = '#3a2e1e'; g.lineWidth = 6;
  g.beginPath(); g.arc(cx, cx, 120, 0, Math.PI * 2); g.stroke();
  for (let k = 0; k < 8; k++) { // 八卦：每卦三爻
    g.save(); g.translate(cx, cx); g.rotate((k * Math.PI) / 4);
    for (let y = 0; y < 3; y++) { const r = 74 + y * 14, broken = ((k >> y) & 1) === 1; if (broken) { g.fillRect(-26, -r - 4, 20, 8); g.fillRect(6, -r - 4, 20, 8); } else g.fillRect(-26, -r - 4, 52, 8); }
    g.restore();
  }
  g.beginPath(); g.arc(cx, cx, 52, 0, Math.PI * 2); g.stroke(); // 太极
  g.beginPath(); g.arc(cx, cx, 52, -Math.PI / 2, Math.PI / 2); g.arc(cx, cx + 26, 26, Math.PI / 2, -Math.PI / 2, true); g.arc(cx, cx - 26, 26, Math.PI / 2, -Math.PI / 2, false); g.fill();
  g.fillStyle = '#d8b863'; g.beginPath(); g.arc(cx, cx - 26, 7, 0, 7); g.fill(); g.fillStyle = '#3a2e1e'; g.beginPath(); g.arc(cx, cx + 26, 7, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** 木作去红（hall.ts 的格子窗、隔扇、窗贴图都是栗红；12-05 用户问"道院是这种暗红色吗"，今天照片是深褐近黑的旧木）：
 *  厅堂里带画布贴图的材质（匾额除外），把偏红的像素按亮度换成深褐，其余不动。同一张原图只处理一次。 */
const deRed = new Map<unknown, THREE.CanvasTexture>();
function darkenLattice(h: THREE.Object3D) {
  h.traverse((o) => { if (!(o instanceof THREE.Mesh)) return; const ms = Array.isArray(o.material) ? o.material : [o.material];
    ms.forEach((m) => {
      if (!(m instanceof THREE.MeshStandardMaterial) || !m.map || m.userData.roof) return;
      const img = m.map.image as HTMLCanvasElement; if (!(img instanceof HTMLCanvasElement) || img.width >= 512) return;
      let t = deRed.get(img);
      if (!t) { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d')!; g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height), a = d.data;
        for (let i = 0; i < a.length; i += 4) { const r = a[i], gg = a[i + 1], b = a[i + 2]; if (r > gg + 12 && r > b + 12) { const L = 0.3 * r + 0.59 * gg + 0.11 * b; a[i] = Math.min(255, L * 1.12); a[i + 1] = L * 0.9; a[i + 2] = L * 0.72; } }
        g.putImageData(d, 0, 0); t = new THREE.CanvasTexture(c); t.colorSpace = m.map.colorSpace; t.wrapS = m.map.wrapS; t.wrapT = m.map.wrapT; t.repeat.copy(m.map.repeat); deRed.set(img, t); }
      m.map = t; m.needsUpdate = true;
    }); });
}

/** 主地图清树用：这一点是否落在道院（外扩 4 米）、石板路 3 米、亭台基 5 米、山门 9 米、初阳台和玉清宫 12 米以内 */
let nearBox: [number, number, number, number] | null = null;
export function baopuNear(x: number, z: number): boolean {
  if (x > -884 && x < -788 && z > -182 && z < -106) return true; // 道院外接框外扩
  // 外框（12-10 加载停顿：全图每棵树都来问一次，原来每次都把路和亭算一遍，手机速度下 0.25 秒）。
  // 下面每一条都要离某个路点、山门、初阳台、亭子不到 12 米（亭子离路 4.2 米、半径 5），框外扩 13 米，框外的点下面也都判不中
  if (!nearBox) {
    const pts: P2[] = [...BP.lower, ...BP.upper, [BP.gate.x, BP.gate.z], [BP.chuyang.x, BP.chuyang.z], [BP.chuyang.x - 16, BP.chuyang.z + 2]];
    nearBox = [Math.min(...pts.map((q) => q[0])) - 13, Math.max(...pts.map((q) => q[0])) + 13, Math.min(...pts.map((q) => q[1])) - 13, Math.max(...pts.map((q) => q[1])) + 13];
  }
  if (x < nearBox[0] || x > nearBox[1] || z < nearBox[2] || z > nearBox[3]) return false;
  const segD = (P: P2[]) => { let d = 1e9; for (let i = 0; i + 1 < P.length; i++) { const [x0, z0] = P[i], [x1, z1] = P[i + 1], dx = x1 - x0, dz = z1 - z0, t = Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / (dx * dx + dz * dz))); d = Math.min(d, Math.hypot(x0 + dx * t - x, z0 + dz * t - z)); } return d; };
  if (segD(BP.lower) < 3 || segD(BP.upper) < 3) return true;
  if (Math.hypot(x - BP.gate.x, z - BP.gate.z) < 9 || Math.hypot(x - BP.chuyang.x, z - BP.chuyang.z) < 12 || Math.hypot(x - (BP.chuyang.x - 16), z - (BP.chuyang.z + 2)) < 9) return true;
  return PAVS.some((pv) => { const path = pv.on === 'lower' ? BP.lower : BP.upper, { p, d } = along(path, pv.t); return Math.hypot(x - (p[0] - d[1] * pv.side * 4.2), z - (p[1] + d[0] * pv.side * 4.2)) < 5; });
}

/** 门前湖石假山五块（高、种子）：主地图要先 prebuildTaihu（P05） */
export const BAOPU_ROCKS: [number, number][] = [[4.2, 3], [6.0, 11], [7.2, 5], [5.4, 17], [3.6, 23]];
const BAOPU_ROCK_U = [-5, -2.5, 0.2, 3, 5.4];

/** 旧石头（初阳台石亭的柱、台、栏）：灰黄石面，风化斑、苔痕、往下流的雨渍。2 米一张 */
function oldStoneMat(): THREE.MeshStandardMaterial {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!; let sd = 71; const r = () => { sd = (sd * 9301 + 49297) % 233280; return sd / 233280; };
  g.fillStyle = '#878276'; g.fillRect(0, 0, S, S);
  for (let k = 0; k < 9000; k++) { const v = 100 + r() * 55; g.fillStyle = `rgba(${v},${v - 4},${v - 12},0.35)`; g.fillRect(r() * S, r() * S, 2 + r() * 3, 2 + r() * 3); } // 石粒
  for (let k = 0; k < 40; k++) { const x = r() * S, y = r() * S, rr = 15 + r() * 60, gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, `rgba(${60 + r() * 30},${62 + r() * 30},${48},${0.25 + r() * 0.25})`); gr.addColorStop(1, 'rgba(60,62,48,0)'); g.fillStyle = gr; g.fillRect(x - rr, y - rr, 2 * rr, 2 * rr); } // 风化斑、苔
  for (let k = 0; k < 18; k++) { const x = r() * S, w = 6 + r() * 22, gr = g.createLinearGradient(0, 0, 0, S); gr.addColorStop(0, 'rgba(40,38,32,0.35)'); gr.addColorStop(1, 'rgba(40,38,32,0)'); g.fillStyle = gr; g.fillRect(x, 0, w, S * (0.3 + r() * 0.7)); } // 雨渍
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(0.5, 0.5);
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.97, userData: { envScale: 0.25 } });
}
/** 碑石：深青灰石，细密石粒（白点黑点）、横向凿痕、边上风化发白 */
function steleStoneMat(): THREE.MeshStandardMaterial {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!; let sd = 13; const r = () => { sd = (sd * 9301 + 49297) % 233280; return sd / 233280; };
  g.fillStyle = '#4f524f'; g.fillRect(0, 0, S, S);
  for (let k = 0; k < 7000; k++) { const v = r() < 0.5 ? 40 + r() * 25 : 95 + r() * 55; g.fillStyle = `rgba(${v},${v + 2},${v},0.55)`; g.fillRect(r() * S, r() * S, 1 + r() * 2, 1 + r() * 2); } // 石粒
  g.strokeStyle = 'rgba(30,32,30,0.18)'; g.lineWidth = 1; for (let y = 2; y < S; y += 3 + r() * 3) { g.beginPath(); g.moveTo(0, y); g.lineTo(S, y + (r() - 0.5) * 3); g.stroke(); } // 凿痕
  for (let k = 0; k < 12; k++) { const x = r() * S, y = r() * S, rr = 10 + r() * 40, gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, 'rgba(150,150,140,0.22)'); gr.addColorStop(1, 'rgba(150,150,140,0)'); g.fillStyle = gr; g.fillRect(x - rr, y - rr, 2 * rr, 2 * rr); } // 风化发白
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.85, userData: { envScale: 0.3 } });
}

const CEN: P2 = [-840, -148]; // 道院中心（院墙外、内判断用）

/** opt.foundation：只打地基（主地图第一步，12-05 用户："开始在main 3D打地基，我看一下"）——石板路、山门条石台基、六亭和房子的块石台基、石阶、初阳台石台、玉清宫台基；不放房子、亭、墙、牌坊、假山、树 */
export function createBaopu(G: (x: number, z: number) => number, label?: (t: string, x: number, y: number, z: number) => void, opt: { foundation?: boolean } = {}): THREE.Group {
  return runSteps(baopuSteps(G, label, opt));
}
/** 同 createBaopu，按段 yield（12-10 加载停顿：后台补抱朴道院时每段之间可以让一帧，结果逐位相同） */
export function* baopuSteps(G: (x: number, z: number) => number, label?: (t: string, x: number, y: number, z: number) => void, opt: { foundation?: boolean } = {}): Generator<void, THREE.Group, void> {
  const F = !!opt.foundation;
  const root = new THREE.Group(); root.name = '抱朴道院';
  const M = xilingStone();
  const yellow = new THREE.MeshStandardMaterial({ color: '#cfa24e', roughness: 0.95, userData: { envScale: 0.3 } });
  const yellowDark = new THREE.MeshStandardMaterial({ color: '#b98d40', roughness: 0.95, userData: { envScale: 0.3 } });
  const slab = new THREE.MeshStandardMaterial({ map: (() => { const t = stoneSlabTexture(19); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; })(), color: '#b3ad9f', roughness: 0.95, userData: { envScale: 0.25 } });
  const lowestUnder = (cx: number, cz: number, a: number, w: number, d: number) => { let lo = 1e9, hi = -1e9; const c = Math.cos(a), s = Math.sin(a); for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) { const u = (i / 4 - 0.5) * w, v = (j / 4 - 0.5) * d, y = G(cx + u * c - v * s, cz + u * s + v * c); lo = Math.min(lo, y); hi = Math.max(hi, y); } return [lo, hi]; };

  // ---- 上山石板路（贴地，宽 1.8 米）----
  { const pm = new THREE.MeshStandardMaterial({ map: pathTexture(), color: '#bdb39f', roughness: 0.95 });
    for (const [nm, path] of [['山门—道院石板路', BP.lower], ['道院—初阳台石板路', BP.upper]] as const) { const m = new THREE.Mesh(pavedRibbon(path, 1.8, G, 0.07, 0).surface, pm); m.name = nm; m.receiveShadow = true; root.add(m); } }

  yield;
  // ---- 山门 ----
  { const P = BP.gate, gy = G(P.x, P.z), g = new THREE.Group(); g.name = '抱朴道院山门'; g.position.set(P.x, gy, P.z); g.rotation.y = P.ang; root.add(g);
    const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; };
    let lo = 1e9; for (let u = -7; u <= 7; u += 1) for (const v of [-1.5, 0, 1.5]) lo = Math.min(lo, G(P.x + u * Math.cos(P.ang) + v * Math.sin(P.ang), P.z - u * Math.sin(P.ang) + v * Math.cos(P.ang)) - gy);
    add(meterUV(new THREE.BoxGeometry(13.2, 0.4 - lo + 0.3, 2.4), 2), slab, 0, (0.4 + lo - 0.3) / 2, 0); // 条石台基（往下埋到最低的地面下）
    if (!F) {
    const t = 0.7, cw = 3.8, sw = 2.6, ph = 0.8; // 墙厚、明间、次间、柱宽
    // 明间：一堵墙挖圆拱门
    { const sh = new THREE.Shape(); sh.moveTo(-cw / 2, 0); sh.lineTo(cw / 2, 0); sh.lineTo(cw / 2, 6.0); sh.lineTo(-cw / 2, 6.0); sh.closePath();
      const hole = new THREE.Path(); hole.moveTo(-1.25, 0.06); hole.lineTo(1.25, 0.06); hole.lineTo(1.25, 2.5); hole.absarc(0, 2.5, 1.25, 0, Math.PI, false); hole.lineTo(-1.25, 0.06); sh.holes.push(hole);
      const geo = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false, curveSegments: 18 }); geo.translate(0, 0, -t / 2); add(meterUV(geo, 2), yellow, 0, 0.4, 0); }
    // 次间：实墙，"抱朴""道院"大字（正面）
    for (const sx of [-1, 1]) { add(meterUV(new THREE.BoxGeometry(sw, 4.6, t - 0.06), 2), yellow, sx * (cw / 2 + ph + sw / 2), 0.4 + 2.3, 0);
      const txt = sx > 0 ? '抱朴' : '道院'; // 正面看：右"抱朴"、左"道院"（从右往左读）
      const p = add(new THREE.PlaneGeometry(1.8, 3.4), new THREE.MeshStandardMaterial({ map: verticalText(txt, 160, 160, '#4a3418', '#c99a46'), roughness: 0.9 }), sx * (cw / 2 + ph + sw / 2), 0.4 + 2.4, t / 2 - 0.03 + 0.06); void p; }
    // 四根柱（方柱凸出墙面），两副楹联
    const posts = [-(cw / 2 + ph / 2), cw / 2 + ph / 2, -(cw / 2 + ph + sw + ph / 2), cw / 2 + ph + sw + ph / 2];
    posts.forEach((x, i) => add(meterUV(new THREE.BoxGeometry(ph, i < 2 ? 6.4 : 5.0, t + 0.3), 2), yellowDark, x, 0.4 + (i < 2 ? 3.2 : 2.5), 0));
    const pair = [['初陽臺由此上達', '抱朴廬亦可旁通'], ['點綴名山有勾漏丹青著色', '登臨絕頂看扶桑旭日來朝']];
    pair.forEach((pr, k) => pr.forEach((s, j) => { const x = (j === 0 ? 1 : -1) * Math.abs(posts[k * 2]), len = s.length, hgt = Math.min(k ? 4.2 : 4.6, len * 0.62); // 上联在右（正面看）
      add(new THREE.PlaneGeometry(0.5, hgt), new THREE.MeshStandardMaterial({ map: verticalText(s, 64, 64, '#2a1d14', '#e3cf98'), roughness: 0.9 }), x, 0.4 + 0.5 + hgt / 2, (t + 0.3) / 2 + 0.04); }));
    // "葛岭"石匾（拱上）
    add(new THREE.BoxGeometry(2.4, 1.0, 0.12), new THREE.MeshStandardMaterial({ color: '#9b958a', roughness: 0.9 }), 0, 0.4 + 4.6, t / 2 + 0.06);
    add(new THREE.PlaneGeometry(2.2, 0.86), new THREE.MeshStandardMaterial({ map: rtlText('葛嶺', 128, '#2b2a27', '#a8a296'), roughness: 0.9 }), 0, 0.4 + 4.6, t / 2 + 0.15); // 字面离石匾 3 厘米
    // 太极八卦（两头翼墙）
    for (const sx of [-1, 1]) { const wx = sx * (cw / 2 + ph + sw + ph + 1.0); add(meterUV(new THREE.BoxGeometry(2.0, 3.6, t - 0.12), 2), yellow, wx, 0.4 + 1.8, 0);
      add(new THREE.CircleGeometry(0.8, 32), new THREE.MeshStandardMaterial({ map: baguaTexture(), transparent: false, alphaTest: 0, roughness: 0.9 }), wx, 0.4 + 2.0, (t - 0.12) / 2 + 0.04); }
    // 三楼瓦顶：明间高、次间低，翼墙墙帽
    const roofSet = (x0: number, x1: number, y: number, eave: number, rise: number) => { const c = gableCap([[x0, 0], [x1, 0]], [y, y], eave, rise, 0.2, 0.16);
      const tm = new THREE.MeshStandardMaterial({ color: '#2b2c2d', roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.25, roof: true } });
      g.add(new THREE.Mesh(c.roof, tm), new THREE.Mesh(c.under, new THREE.MeshStandardMaterial({ color: '#1e1f1f', roughness: 0.95, side: THREE.DoubleSide })), new THREE.Mesh(c.ridge, new THREE.MeshStandardMaterial({ color: '#17181a', roughness: 0.9, side: THREE.DoubleSide }))); };
    roofSet(-cw / 2 - ph, cw / 2 + ph, 0.4 + 6.4, 0.85, 0.55);
    for (const sx of [-1, 1]) { const a = sx * (cw / 2 + ph + 0.04), b = sx * (cw / 2 + ph + sw + ph); roofSet(Math.min(a, b), Math.max(a, b), 0.4 + 5.0, 0.75, 0.45); }
    for (const sx of [-1, 1]) { const a = sx * (cw / 2 + ph + sw + ph + 0.04), b = sx * (cw / 2 + ph + sw + ph + 2.0); roofSet(Math.min(a, b), Math.max(a, b), 0.4 + 3.6, 0.58, 0.3); } // 檐口不和柱面同面
    }
    label?.('山门', P.x, gy + 9, P.z);
  }

  yield;
  // ---- 沿路六亭：块石台基按上坡定高，方亭 ----
  for (const pv of PAVS) {
    yield;
    const path = pv.on === 'lower' ? BP.lower : BP.upper, { p, d } = along(path, pv.t), nx = -d[1] * pv.side, nz = d[0] * pv.side;
    const x = p[0] + nx * 4.2, z = p[1] + nz * 4.2, a = Math.atan2(d[1], d[0]);
    const [lo, hi] = lowestUnder(x, z, a, 4.4, 4.4);
    if (F) { const pg = new THREE.Group(); pg.position.set(x, 0, z); pg.rotation.y = -a; rubbleWall(pg, M, 0, 0, 4.4, 4.4, hi + 0.4, lo - 0.5, `${pv.name}台基`); pg.name = pv.name; root.add(pg); label?.(pv.name, x, hi + 4, z); continue; }
    const pav = createStelePavilion({ sides: 4, span: 2.8, columnHeight: 2.8, overhang: 0.9, roofHeight: 1.8, baseHeight: 0.4, steps: true, content: 'none' }, lo - 0.5, hi,
      { stone: null as unknown as THREE.Texture, stoneMat: new THREE.MeshStandardMaterial({ color: '#8f8a7f', roughness: 0.95, userData: { envScale: 0.3 } }) });
    pav.position.set(x, 0, z); pav.rotation.y = Math.atan2(-nx, -nz) - Math.PI / 2; pav.name = pv.name; root.add(pav); // 台阶（+x）朝路
    label?.(pv.name, x, hi + 6.5, z);
  }

  yield;
  // ---- 道院门前：湖石假山、石牌坊、皂荚树 ----
  if (!F) { const [ax, az] = BP.gateIn.a, [bx, bz] = BP.gateIn.b, mx = (ax + bx) / 2, mz = (az + bz) / 2, wl = Math.hypot(bx - ax, bz - az);
    const ux = (bx - ax) / wl, uz = (bz - az) / wl, ox = uz, oz = -ux; // 门外法向（朝路、朝南）
    const sgn = ox * (mx - CEN[0]) + oz * (mz - CEN[1]) > 0 ? 1 : -1, fx = ox * sgn, fz = oz * sgn; // 门外 = 背离院子中心（按坡判断会判反：门口坡向偏东）
    // 石牌坊：门外 6 米
    { const px = mx + fx * 6, pz = mz + fz * 6, gy = Math.max(G(px - ux * 3, pz - uz * 3), G(px + ux * 3, pz + uz * 3), G(px, pz));
      const pl = createStonePailou({ center: 3.0, side: 1.5, height: 6.0, text: '葛嶺朝暾', base: { h: 0.35, below: 0.35 + gy - Math.min(G(px - ux * 3, pz - uz * 3), G(px + ux * 3, pz + uz * 3), G(px, pz)) + 0.4, depth: 2.4 } });
      pl.position.set(px, gy, pz); pl.rotation.y = Math.atan2(fx, fz); pl.name = '石牌坊'; root.add(pl); label?.('石牌坊（葛嶺朝暾）', px, gy + 8, pz); }
    // 湖石假山：牌坊外再 5 米，屏风样一排（宽约 12 米）
    { const qx = mx + fx * 12, qz = mz + fz * 12;
      BAOPU_ROCK_U.map((u, k) => [u, ...BAOPU_ROCKS[k]]).forEach(([u, h, sd]) => { const x = qx + ux * u, z = qz + uz * u, st = createTaihuStone(h, sd); st.position.set(x, G(x, z) - 0.3, z); st.rotation.y = sd; root.add(st); });
      label?.('湖石假山', qx, G(qx, qz) + 9, qz); }
    // 皂荚树：坊西
    { const x = mx + fx * 6 - ux * 7, z = mz + fz * 6 - uz * 7; root.add(treeAt('big', 31, 1.3, x, z, G(x, z))); }
  }

  yield;
  // ---- 道院院墙：杏黄，顺坡起伏（龙墙）；往外让 1 米，门洞对葛仙殿 ----
  if (!F) { const ring = offsetLine(BP.compound, -1.0) as P2[];
    const onRing = (q: P2): P2 => { let bd = 1e9, bp: P2 = q; for (let i = 0; i + 1 < ring.length; i++) { const [x0, z0] = ring[i], [x1, z1] = ring[i + 1], dx = x1 - x0, dz = z1 - z0, t = Math.max(0, Math.min(1, ((q[0] - x0) * dx + (q[1] - z0) * dz) / (dx * dx + dz * dz))), px = x0 + dx * t, pz = z0 + dz * t, d = Math.hypot(px - q[0], pz - q[1]); if (d < bd) { bd = d; bp = [px, pz]; } } return bp; }; // 门洞端点投到让开后的墙线上
    const w = createGardenWall({ path: ring, height: 2.8, thick: 0.4, color: '#cfa24e', aged: 0.4, gates: [{ a: onRing(BP.gateIn.a), b: onRing(BP.gateIn.b), open: 1 }], footAtMin: true, wave: { amp: 0.7, len: 3.2 } }, G); w.name = '道院黄墙（云墙）'; root.add(w);
    // 院门旁黄墙上"抱朴道院"四个黑字（今天照片：门旁一段墙上，从右往左读）：贴在院墙外皮外 3 厘米，取墙线上离门 5 米处那一段
    { const [bx, bz] = BP.gateIn.b, [ax, az] = BP.gateIn.a, L0 = Math.hypot(bx - ax, bz - az), q: P2 = [bx + ((bx - ax) / L0) * 5.5, bz + ((bz - az) / L0) * 5.5];
      let best = { d: 1e9, x: 0, z: 0, ux: 1, uz: 0 };
      for (let i = 0; i + 1 < ring.length; i++) { const [x0, z0] = ring[i], [x1, z1] = ring[i + 1], dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz, t = Math.max(0, Math.min(1, ((q[0] - x0) * dx + (q[1] - z0) * dz) / l2)), px = x0 + dx * t, pz = z0 + dz * t, d = Math.hypot(px - q[0], pz - q[1]);
        if (d < best.d) { const l = Math.sqrt(l2); best = { d, x: px, z: pz, ux: dx / l, uz: dz / l }; } }
      let nx = best.uz, nz = -best.ux; if (nx * (best.x - CEN[0]) + nz * (best.z - CEN[1]) < 0) { nx = -nx; nz = -nz; }
      const cx = best.x + nx * 0.23, cz = best.z + nz * 0.23, gy = Math.min(G(cx, cz), G(cx - best.ux * 2.5, cz - best.uz * 2.5), G(cx + best.ux * 2.5, cz + best.uz * 2.5));
      const m = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.1), new THREE.MeshStandardMaterial({ map: rtlText('抱朴道院', 128, '#1d1a16', null), transparent: true, alphaTest: 0.4, roughness: 0.9 }));
      m.position.set(cx, gy + 1.45, cz); m.rotation.y = Math.atan2(nx, nz); m.name = '墙上大字'; root.add(m); } }

  yield;
  // ---- 院内房屋：台面按上坡地面 + 0.3，下坡块石台基 ----
  // 台基、台阶占地（世界坐标的转向矩形）：台阶往下走时不许穿过别人
  type Rect = { self: number; cx: number; cz: number; a: number; hl: number; hd: number };
  const inRect = (r: Rect, x: number, z: number) => { const dx = x - r.cx, dz = z - r.cz, u = dx * Math.cos(r.a) + dz * Math.sin(r.a), v = -dx * Math.sin(r.a) + dz * Math.cos(r.a); return Math.abs(u) < r.hl && Math.abs(v) < r.hd; };
  const taken: Rect[] = BLD.map((b) => ({ self: b.id, cx: b.cx, cz: b.cz, a: b.a, hl: b.l1 / 2 + 0.2, hd: b.l2 / 2 + 0.2 }));
  for (const b of BLD) {
    yield;
    const c = Math.cos(b.a), s = Math.sin(b.a);
    // 正面：长边的两个法向里朝下坡的那个
    const n1: P2 = [-s, c], down = G(b.cx + n1[0] * b.l2 / 2, b.cz + n1[1] * b.l2 / 2) < G(b.cx - n1[0] * b.l2 / 2, b.cz - n1[1] * b.l2 / 2) ? 1 : -1, nf: P2 = [n1[0] * down, n1[1] * down];
    const [lo, hi] = lowestUnder(b.cx, b.cz, b.a, b.l1, b.l2), floor = hi + 0.3;
    const g = new THREE.Group(); g.name = b.name; g.position.set(b.cx, 0, b.cz); g.rotation.y = Math.atan2(nf[0], nf[1]); root.add(g);
    rubbleWall(g, M, 0, 0, b.l1, b.l2, floor, lo - 0.4, `${b.name}台基`);
    if (!F) { let h: THREE.Group;
    if (b.kind === 'main') h = createHall({ width: b.l1 - 1.4, depth: b.l2 - 1.4, bays: 3, storeys: 1, storey1: 4.6, veranda: 1.4, roofOver: 1.0, roofHeight: 2.8, lift: 0.7, front: 'lattice', back: 'wall', woodColor: '#3a2a22', wallColor: '#d8d0bd', aged: 0.75, agedSeed: b.id % 97 });
    else if (b.kind === 'lu') h = createHall({ width: b.l1 - 1.4, depth: b.l2 - 1.4, bays: 3, storeys: 2, storey1: 3.6, storey2: 3.2, veranda: 1.2, roofOver: 0.9, roofHeight: 2.2, lift: 0.6, front: 'window', back: 'wall', woodColor: '#3a2a22', wallColor: '#d8d0bd', aged: 0.75, agedSeed: b.id % 97 });
    else if (b.kind === 'hall') h = createHall({ width: b.l1 - 1.4, depth: b.l2 - 1.4, bays: 3, storeys: 1, storey1: 3.8, veranda: 1.2, roofOver: 0.9, roofHeight: 2.2, lift: 0.6, front: 'lattice', back: 'wall', woodColor: '#3a2a22', wallColor: '#d8d0bd', aged: 0.75, agedSeed: b.id % 97 });
    else h = createHall({ width: b.l1 - 1.4, depth: b.l2 - 1.4, bays: 5, storeys: 1, storey1: 3.6, roofOver: 0.8, roofHeight: 2.2, lift: 0.5, front: 'window', back: 'wall', woodColor: '#3a2a22', wallColor: '#d8d0bd', aged: 0.75, agedSeed: b.id % 97 }); // 道舍 [推测]
    darkenLattice(h); h.position.y = floor + 0.02; g.add(h); }
    // 正面石阶：台面下到门前地面
    // 台阶（12-05 用户："这两个交叉的台阶是什么回事"）：先试正面直下；撞上别的台基或已有台阶，就贴着台基前沿往左、往右侧向下；都撞就不出（景点卡记一笔）。长的每 12 级一个平台
    if (b.kind !== 'house') {
      const th = g.rotation.y, toW = (u: number, v: number): P2 => [b.cx + u * Math.cos(th) + v * Math.sin(th), b.cz - u * Math.sin(th) + v * Math.cos(th)];
      const Gl = (u: number, v: number) => G(...toW(u, v)), blocked = (u: number, v: number) => { const [x, z] = toW(u, v); return taken.some((r) => r.self !== b.id && inRect(r, x, z)); };
      const w = b.kind === 'main' ? 3.0 : 2.2, top = floor - (b.kind === 'main' ? 0.02 : 0.05), hl = b.l1 / 2, hd = b.l2 / 2;
      const tries: { start: P2; dir: P2 }[] = [{ start: [0, hd - 0.02], dir: [0, 1] }, { start: [-hl + 0.4 + 0.02, hd + w / 2 + 0.02], dir: [1, 0] }, { start: [hl - 0.4 - 0.02, hd + w / 2 + 0.02], dir: [-1, 0] }];
      // 侧向：贴台基前沿、从一头起往另一头下（台面边上跨出去就是第一级），两头都试
      let done = false;
      for (const t of tries) {
        const st = slopeSteps(w, top, 0, Gl, 0.16, 0.32, { start: t.start, dir: t.dir, landingEvery: 12, landing: 1.2, blocked });
        if (!st) continue;
        const m = new THREE.Mesh(st, M.slab); m.name = `${b.name}石阶`; g.add(m); done = true;
        st.computeBoundingBox(); const bb = st.boundingBox!, cu = (bb.min.x + bb.max.x) / 2, cv = (bb.min.z + bb.max.z) / 2, [cx, cz] = toW(cu, cv);
        taken.push({ self: -1, cx, cz, a: -th, hl: (bb.max.x - bb.min.x) / 2 + 0.3, hd: (bb.max.z - bb.min.z) / 2 + 0.3 });
        break;
      }
      if (!done) console.warn(`[抱朴道院] ${b.name} 三个方向的台阶都撞上别的台基/台阶，不出台阶`);
    } // 道舍正面紧贴红梅阁台基，不出台阶
    label?.(b.name, b.cx, floor + 9, b.cz);
  }

  yield;
  // ---- 山顶初阳台：块石平台 + 石亭 + 碑；旁边玉清宫 ----
  { const C = BP.chuyang, [lo, hi] = lowestUnder(C.x, C.z, 0, 16, 16), top = hi + 0.6;
    const g = new THREE.Group(); g.name = '初阳台'; g.position.set(C.x, 0, C.z); root.add(g);
    rubbleWall(g, M, 0, 0, 16, 16, top, lo - 0.4, '初阳台石台');
    if (!F) { const pav = createStelePavilion({ sides: 4, span: 3.8, columnHeight: 3.0, overhang: 1.1, roofHeight: 2.2, baseHeight: 0.7, steps: true, content: 'stele' }, top - 0.2, top,
      { stone: null as unknown as THREE.Texture, stoneMat: oldStoneMat(), steleMat: steleStoneMat() }); // 12-05 用户：亭子做旧、石碑要有石碑的质感
    pav.rotation.y = Math.PI / 2; pav.name = '初阳台石亭'; g.add(pav); } // 台阶（+x）转向北：文献"台北面外设登亭台阶"
    label?.('初阳台', C.x, top + 8, C.z);
    const yq = createGableHouse({ width: 10, depth: 6.5, wallHeight: 3.4, roofHeight: 1.9, front: 'doorWindows', base: 0.12, sink: 0.1, aged: 0.8, wallColor: '#c8bfab' });
    const yx = C.x - 16, yz = C.z + 2, [ylo, yhi] = lowestUnder(yx, yz, 0, 11, 7.5), yg = new THREE.Group(); yg.position.set(yx, 0, yz); root.add(yg);
    rubbleWall(yg, M, 0, 0, 11, 7.5, yhi + 0.3, ylo - 0.4, '玉清宫台基'); if (!F) { yq.position.y = yhi + 0.32; yg.add(yq); } yg.name = '玉清宫';
    label?.('玉清宫', yx, yhi + 7, yz);
  }

  yield;
  // ---- 院子里的树（12-05 用户："院子里多加一些树"）：院墙里面、离房子台基 2 米以外，固定种子撒点，樟、松、桂（形状混搭） ----
  if (!F) { const inPoly = (x: number, z: number) => { let c = false; const P = BP.compound; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, zi] = P[i], [xj, zj] = P[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };
    const nearBld = (x: number, z: number) => BLD.some((b) => { const dx = x - b.cx, dz = z - b.cz, u = dx * Math.cos(b.a) + dz * Math.sin(b.a), v = -dx * Math.sin(b.a) + dz * Math.cos(b.a); return Math.abs(u) < b.l1 / 2 + 2.2 && Math.abs(v) < b.l2 / 2 + 3.5; });
    let sd = 41; const r = () => { sd = (sd * 9301 + 49297) % 233280; return sd / 233280; };
    const kinds = ['broad', 'tall', 'big', 'broad', 'tall'] as const, placed: P2[] = [];
    for (let k = 0; k < 400 && placed.length < 16; k++) {
      const x = -880 + r() * 90, z = -180 + r() * 70;
      if (!inPoly(x, z) || nearBld(x, z) || placed.some(([px, pz]) => Math.hypot(px - x, pz - z) < 5.5)) continue;
      { const ring = offsetLine(BP.compound, 1.5) as P2[]; let dmin = 1e9; for (let i = 0; i + 1 < ring.length; i++) { const [x0, z0] = BP.compound[i], [x1, z1] = BP.compound[i + 1], dx = x1 - x0, dz = z1 - z0, t = Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / (dx * dx + dz * dz))); dmin = Math.min(dmin, Math.hypot(x0 + dx * t - x, z0 + dz * t - z)); } void ring; if (dmin < 1.8) continue; } // 离院墙 1.8 米以上
      placed.push([x, z]); root.add(treeAt(kinds[placed.length % kinds.length], 100 + k, 0.75 + r() * 0.4, x, z, G(x, z)));
    } }

  yield;
  // ---- 树（1918 甘博照片：葛岭坡上树少）：道院边几棵松、樟 ----
  if (!F) for (const [x, z, k, sd] of [[-872, -170, 'tall', 3], [-795, -160, 'broad', 5], [-812, -110, 'big', 7], [-880, -128, 'tall', 9], [-700, -40, 'broad', 11], [-660, 40, 'tall', 13], [-940, -50, 'tall', 15]] as const) root.add(treeAt(k, sd, 1, x, z, G(x, z)));
  root.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  return root;
}
