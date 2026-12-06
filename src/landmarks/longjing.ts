import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHall } from '../generators/hall';
import { createStelePavilion } from '../generators/pavilion';
import { createTaihuStone } from '../generators/taihuStone';
import { pavedRibbon } from '../generators/paving';
import { buildSpeciesTree, speciesLeafTexture, bambooCulmTexture, type Species } from '../generators/speciesTree';
import { barkMaterial, createLeafMaterial } from '../scene/vegetation';
import { meterUV } from './siteKit';
import { xilingStone, rubbleWall } from './xiling';
import { pathTexture } from './jingciTemple';
import { bambooCulm } from './taoguang';

/**
 * 龙井（风篁岭东坡、龙泓涧头，约 1915；2026-12-05 设计稿 design/longjing.html）。调研 docs/research/龙井.md。
 * 用户（12-05）："1915 年寺庙已经不存在了，别建了"；"不建寺庙，但是把龙井的景点建模起来"。所以**不做龙井寺的殿屋**，只做寺外寺边的景：
 * - 过溪亭：山脚歇山顶门亭，匾"龍井"（徐珂《增訂西湖遊覽指南》1915 年插图远景、亜東印画輯 1920 年代近景，同一座）；
 * - 亭后直石阶上山（"由亭上山须拾石级百数"），石阶顺坡一级一级，不削山；
 * - 龙井泉台：块石砌的平台（寺址不建房子），台上龙井——上面一个小圆池（"甃小圆池"），下面一个方池接水（"且下为方池以承之"，即玉泓池）；
 *   井旁神运石（"约六七尺许"），左边茶坡，再左一片云石、涤心沼；
 * - 龙泓涧：从泉台旁顺坡流下（"层崖壁立，飞流倾泻"），一条顺坡的山溪，陡处跌水石，两岸稀疏溪石；对涧八角亭（"振鹭涧"，可坐观瀑），左听泉亭；
 * - 翠峰阁：泉台南边坡上（"自龙泓涉磴南上……上建杰阁曰翠峰阁，阁后一崖如屏"），两层小阁，块石台基、顺坡石阶；
 * - 亭前泥路往山下弯，跨涧一道石板桥（1920 年代照片前景）。
 * 位置：OSM 龙井泉 node 13371708830（世界 −3865, 4115）。中轴朝东北下坡（《龙井见闻录》"殿宇并向东北，与宝俶塔正对"；DEM 山谷也往东北排水）。
 * 各景相对位置、尺寸全部 [推测]。地面 = 主地图 DEM 原样，只有涧里压下一道溪床（同三天竺的池、溪）。
 * 局部坐标：原点龙井泉；v 沿中轴往下坡（东北）为正，u 横向，面朝下坡时右手（东南）为正。
 */
type P2 = [number, number];
type HFn = (x: number, z: number) => number;
type Label = (t: string, x: number, y: number, z: number) => void;

const D = (() => { const x = 0.66, z = -0.75, l = Math.hypot(x, z); return [x / l, z / l] as P2; })(); // 下坡方向（东北）
export const LJ = {
  o: [-3865, 4115] as P2,
  terrace: { u0: -8, u1: 7, v0: -6, v1: 5 }, // 泉台
  gate: { v: 80, w: 4.6, d: 3.8 }, // 过溪亭（中轴上）
  stairW: 2.2,
  /** 龙泓涧（局部 u, v）：泉台东南边出水，顺坡往下，过溪亭下方从路下穿过 */
  stream: [[7.6, 1.5], [10, 6], [11.5, 16], [12.5, 28], [12, 40], [10.5, 52], [9.5, 64], [8.5, 76], [5, 92], [0.5, 100], [-6, 108], [-10, 120]] as P2[],
  /** 亭前泥路（局部）：往下坡弯 */
  lowPath: [[0, 82.2], [0.5, 88], [1.5, 95], [0.2, 101], [-2.5, 108], [-3, 118], [-1, 130], [2, 142]] as P2[],
  oct: [19, 26] as P2, // 八角亭（对涧）
  tingquan: [19, 40] as P2, // 听泉亭
  cuifeng: [24, -24] as P2, // 翠峰阁
};
/** 茶园范围（局部 u0, u1, v0, v1）：茶蓬只种在这里；竹子不进茶园（外扩 1.5 米） */
const TEA_ZONES: [number, number, number, number][] = [[-34, -11, -14, 32], [-30, -6, 38, 78], [-26, -5, 86, 122]];
const inTea = (u: number, v: number, m = 1.5) => TEA_ZONES.some(([u0, u1, v0, v1]) => u > u0 - m && u < u1 + m && v > v0 - m && v < v1 + m);
/** 湖石（高、种子）：神运石、一片云。主地图要先 prebuildTaihu */
export const LJ_ROCKS: [number, number][] = [[2.2, 41], [3.2, 17]];
export const ljToW = (u: number, v: number): P2 => [LJ.o[0] + D[0] * v - D[1] * u, LJ.o[1] + D[1] * v + D[0] * u];
export const ljToL = (x: number, z: number): P2 => { const dx = x - LJ.o[0], dz = z - LJ.o[1]; return [-dx * D[1] + dz * D[0], dx * D[0] + dz * D[1]]; };
const ROT = Math.atan2(D[0], D[1]); // 局部 +v（下坡）在世界里的朝向：rotation.y = ROT 时物体 +z 朝下坡

function segDist(P: P2[], u: number, v: number): { d: number; s: number } {
  let best = { d: 1e9, s: 0 }, acc = 0;
  for (let i = 0; i + 1 < P.length; i++) { const [a0, b0] = P[i], [a1, b1] = P[i + 1], du = a1 - a0, dv = b1 - b0, l2 = du * du + dv * dv, t = Math.max(0, Math.min(1, ((u - a0) * du + (v - b0) * dv) / l2)), d = Math.hypot(a0 + du * t - u, b0 + dv * t - v);
    if (d < best.d) best = { d, s: acc + t * Math.sqrt(l2) }; acc += Math.sqrt(l2); }
  return best;
}

/** 溪的中线（加密到 0.6 米、左右慢慢摆，不是直沟）：[u, v, 沿溪弧长] */
export const STREAM: [number, number, number][] = (() => { const P = LJ.stream, out: [number, number, number][] = []; let acc = 0;
  for (let i = 0; i + 1 < P.length; i++) { const l = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]), n = Math.ceil(l / 0.6), nu = (P[i + 1][1] - P[i][1]) / l, nv = -(P[i + 1][0] - P[i][0]) / l;
    for (let k = 0; k < n; k++) { const sl = acc + (l * k) / n, w = (sl < 4 ? sl / 4 : 1) * (0.9 * Math.sin(sl * 0.31 + 0.7) + 0.6 * Math.sin(sl * 0.13 + 2.1) + 0.25 * Math.sin(sl * 0.83)); out.push([P[i][0] + (P[i + 1][0] - P[i][0]) * k / n + nu * w, P[i][1] + (P[i + 1][1] - P[i][1]) * k / n + nv * w, sl]); } acc += l; }
  const e = P[P.length - 1]; out.push([e[0], e[1], acc]); return out; })();
const STREAM2: P2[] = STREAM.map(([u, v]) => [u, v]);
/** 溪的半宽（沿溪弧长 s）：0.4–0.8 米，宽窄慢慢变 */
export const streamHalfW = (sl: number) => 0.62 + 0.28 * Math.sin(sl * 0.21) * Math.cos(sl * 0.083 + 1.3) + 0.1 * Math.sin(sl * 0.57);
/** 地面：DEM 原样；龙泓涧里压下一道溪床（中线深 0.8 米，两边 1.8 米内平滑接回） */
export function ljGround(H: HFn): HFn {
  return (x, z) => {
    const h = H(x, z), [u, v] = ljToL(x, z);
    if (u < -14 || u > 16 || v < -2 || v > 125) return h;
    const { d, s: sl } = segDist(STREAM2, u, v), hw = streamHalfW(sl); if (d > hw + 1.2) return h;
    const k = d < hw ? 1 - 0.35 * (d / hw) ** 2 : 0.65 * (1 - THREE.MathUtils.smoothstep(d, hw, hw + 1.2));
    return h - 0.6 * k; // 溪床：中线压下 0.6 米，岸坡 1.2 米内接回
  };
}

/** 乱石（溪边、崖脚）：二十面体加噪声 */
function boulder(seed: number, r: number): THREE.BufferGeometry {
  // 溪石：圆滚、扁一点，表面慢慢起伏（同一个顶点只挪一次，不裂缝）；顶点色：顶上浅灰带青苔、底下暗
  const g = mergeVertices(new THREE.IcosahedronGeometry(r, 3).deleteAttribute('normal').deleteAttribute('uv')), p = g.getAttribute('position'), col: number[] = [];
  const ph = [seed * 0.37 % 6.28, seed * 0.71 % 6.28, seed * 1.13 % 6.28], sq = 0.55 + ((seed * 7) % 10) / 40;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) / r, y = p.getY(i) / r, z = p.getZ(i) / r;
    const k = 1 + 0.12 * Math.sin(x * 2.1 + ph[0]) * Math.cos(z * 1.7 + ph[1]) + 0.07 * Math.sin(y * 3.3 + ph[2]) + 0.03 * Math.sin((x + z) * 7 + ph[1]);
    p.setXYZ(i, x * r * k * 1.1, y * r * k * sq, z * r * k * 0.95);
    const t = y * 0.5 + 0.5, moss = Math.max(0, Math.sin(x * 3 + ph[0]) * Math.sin(z * 3 + ph[2])) * t, v = 0.07 + 0.09 * t + 0.02 * Math.sin(x * 9 + z * 7 + ph[0]); // 线性色：灰褐
    col.push(v * (1.05 - moss * 0.4), v * (1 + moss * 0.2), v * (0.88 - moss * 0.5)); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
}

/** 旧石料（12-05 用户："亭子还是没有石头的感觉，颜色还是很均匀"）：灰黄石底、粗细石粒、深浅斑块、风化发白的边、往下流的雨渍、脚下青苔；同一张图当凹凸。2 米一张（配 meterUV(g, 2)） */
function agedStone(seed = 7): THREE.MeshStandardMaterial {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!; let sd = seed; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  g.fillStyle = '#8a8477'; g.fillRect(0, 0, S, S);
  for (let k = 0; k < 60; k++) { const x = r() * S, y = r() * S, rr = 20 + r() * 90, v = r() < 0.5 ? `rgba(${95 + r() * 20},${92 + r() * 18},${80 + r() * 15},0.35)` : `rgba(${150 + r() * 25},${146 + r() * 22},${132 + r() * 20},0.3)`, gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, v); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - rr, y - rr, 2 * rr, 2 * rr); } // 深浅斑块
  for (let k = 0; k < 22000; k++) { const v = r() < 0.55 ? 70 + r() * 40 : 140 + r() * 60; g.fillStyle = `rgba(${v},${v - 3},${v - 12},${0.25 + r() * 0.35})`; const s2 = r() < 0.9 ? 1 + r() * 2 : 3 + r() * 3; g.fillRect(r() * S, r() * S, s2, s2); } // 石粒
  for (let k = 0; k < 26; k++) { const x = r() * S, w = 4 + r() * 18, gr = g.createLinearGradient(0, 0, 0, S); gr.addColorStop(0, 'rgba(48,46,38,0.16)'); gr.addColorStop(1, 'rgba(48,46,38,0)'); g.fillStyle = gr; g.fillRect(x, 0, w, S * (0.25 + r() * 0.7)); } // 雨渍
  { const gr = g.createLinearGradient(0, S, 0, S * 0.7); gr.addColorStop(0, 'rgba(62,74,44,0.22)'); gr.addColorStop(1, 'rgba(62,74,44,0)'); g.fillStyle = gr; g.fillRect(0, S * 0.7, S, S * 0.3); } // 淡淡的青苔带
  for (let k = 0; k < 14; k++) { g.strokeStyle = `rgba(40,38,32,${0.25 + r() * 0.3})`; g.lineWidth = 1 + r(); g.beginPath(); let x = r() * S, y = r() * S; g.moveTo(x, y); for (let j = 0; j < 6; j++) { x += (r() - 0.5) * 50; y += r() * 40; g.lineTo(x, y); } g.stroke(); } // 细裂纹
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  const b = new THREE.CanvasTexture(c); b.wrapS = b.wrapT = THREE.RepeatWrapping;
  return new THREE.MeshStandardMaterial({ map: t, bumpMap: b, bumpScale: 1.6, roughness: 0.96, userData: { envScale: 0.25 } });
}

/**
 * 茶蓬一丛（12-05 用户："我让你给茶树建模，你这个茶树还是不像"；照今天龙井茶园照片 pictures/龙井/今天/）：
 * 里面一个暗绿的鼓包当芯（挡住透光），外面铺 ~140 张"一小簇叶子"的透明卡片，朝外、随机转；卡片越往上越亮，顶上一些卡片是嫩黄绿新芽。
 * 宽 w、高 h（米），原点在地面中心。
 */
export function teaBush(seed: number, w: number, h: number): { core: THREE.BufferGeometry; cards: THREE.BufferGeometry } {
  let sd = seed; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const core = mergeVertices(new THREE.IcosahedronGeometry(1, 2).deleteAttribute('normal').deleteAttribute('uv')), cp = core.getAttribute('position'), cc: number[] = [];
  for (let i = 0; i < cp.count; i++) { const x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i), k = 0.86 + 0.1 * Math.sin(x * 5 + seed) * Math.cos(z * 4 + seed * 0.7);
    cp.setXYZ(i, x * w * 0.6 * k, Math.min(h * 0.9, Math.max(0, y * 0.58 + 0.36) * h * 0.95), z * w * 0.42 * k); const v = 0.018 + 0.02 * Math.max(0, y); cc.push(v * 0.8, v * 1.25, v * 0.5); }
  core.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3)); core.computeVertexNormals();
  const quads: THREE.BufferGeometry[] = [], N = 230;
  for (let k = 0; k < N; k++) {
    const th = r() * Math.PI * 2, ph = Math.acos(1 - r() * 1.15), sx = Math.sin(ph) * Math.cos(th), sy = Math.cos(ph), sz = Math.sin(ph) * Math.sin(th); // 上半球多、侧面少
    const rad = 0.93 + r() * 0.14, px = sx * w * 0.66 * rad, py = Math.min(h * 0.98, (sy * 0.62 + 0.36) * h * rad) + 0.04 * Math.sin(px * 9 + seed), pz = sz * w * 0.46 * rad; // 顺行长、垂直行窄，顶面压平（采茶面）
    const s = 0.13 + r() * 0.1, q = new THREE.PlaneGeometry(s, s * 0.8);
    q.lookAt(new THREE.Vector3(sx, sy * 1.4 + 0.3, sz)); q.translate(px, py, pz);
    const top = Math.max(0, Math.min(1, py / h)), shoot = top > 0.75 && r() < 0.28, v = 0.045 + 0.07 * top + r() * 0.02;
    const col = shoot ? [v * 2.2, v * 2.6, v * 0.7] : [v * 0.65, v * 1.2, v * 0.42];
    const n = q.getAttribute('position').count, ca = new Float32Array(n * 3); for (let i = 0; i < n; i++) ca.set(col, i * 3); q.setAttribute('color', new THREE.BufferAttribute(ca, 3));
    const na = q.getAttribute('normal'); for (let i = 0; i < na.count; i++) na.setXYZ(i, sx * 0.6, 0.55 + sy * 0.45, sz * 0.6); // 法线朝外偏上：叶面受光像一团灌木
    quads.push(q.toNonIndexed());
  }
  return { core, cards: mergeGeometries(quads) };
}
/** 一小簇茶叶的贴图（透明底）：七八片椭圆小叶，叶脉、锯齿边，深绿到亮绿，带高光 */
export function teaLeafTexture(): THREE.CanvasTexture {
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!; let sd = 3; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 9; k++) { const a = r() * Math.PI * 2, d = 8 + r() * 30, x = S / 2 + Math.cos(a) * d, y = S / 2 + Math.sin(a) * d, L = 22 + r() * 14, W = L * 0.42;
    g.save(); g.translate(x, y); g.rotate(a + (r() - 0.5) * 0.8);
    const lv = 150 + r() * 80; g.fillStyle = `rgb(${lv * 0.55},${lv},${lv * 0.4})`; g.beginPath(); g.ellipse(0, 0, L, W, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = `rgba(30,50,20,0.6)`; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-L, 0); g.lineTo(L, 0); g.stroke(); // 叶脉
    g.fillStyle = 'rgba(255,255,240,0.18)'; g.beginPath(); g.ellipse(-L * 0.15, -W * 0.3, L * 0.5, W * 0.25, 0, 0, Math.PI * 2); g.fill(); // 高光
    g.restore(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/**
 * 顺坡石阶（不削山、不悬空）：沿直线从低端往高端，每级升 rise；这一级的踏面一直往前延，直到地面要冒过它为止才起下一级（地面缓、踏面就长）；
 * 每级条石从踏面下最低的地面再往下 0.3 米砌起。走到头还没到 top，就在头上用标准踏步（0.32）补齐（爬台帮）。
 */
function groundSteps(a: P2, b: P2, w: number, bottom: number, top: number, G: HFn, rise = 0.16): { geo: THREE.BufferGeometry; n: number } {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, px = -dz, pz = dx;
  const gmax = (s: number) => Math.max(...[-w / 2, 0, w / 2].map((o) => G(a[0] + dx * s + px * o, a[1] + dz * s + pz * o)));
  const gmin = (s0: number, s1: number) => { let m = 1e9; for (const o of [-w / 2, 0, w / 2]) for (let s = s0; s <= s1 + 1e-6; s += Math.max(0.1, (s1 - s0) / 6)) m = Math.min(m, G(a[0] + dx * s + px * o, a[1] + dz * s + pz * o)); return m; };
  const parts: THREE.BufferGeometry[] = [];
  const box = (s0: number, s1: number, y: number) => { const bot = gmin(s0, s1) - 0.3, g = new THREE.BoxGeometry(w, y - bot, s1 - s0); g.translate(0, (y + bot) / 2, (s0 + s1) / 2); g.rotateY(Math.atan2(dx, dz)); g.translate(a[0], 0, a[1]); parts.push(meterUV(g, 2).toNonIndexed()); };
  // 末端预留补台帮的踏步
  const tail = Math.max(0, Math.ceil((top - gmax(L)) / rise) - 1), sEnd = L - tail * 0.32;
  // 12-05 用户："楼梯又呈现出三角形的楼梯和草相间了"：踏面只延到地面碰到本级台面为止（地面不许从踏面里冒出来），每级台面不低于踏面下最高地面 + 2 厘米
  const gmaxR = (s0: number, s1: number) => { let m = -1e9; for (let q = s0; q <= s1 + 1e-6; q += 0.1) m = Math.max(m, gmax(q)); return m; };
  let y = bottom, s = 0;
  while (s < sEnd - 0.05 && y < top - 1e-3) {
    let s1 = s + 0.32; while (s1 < sEnd && gmax(s1 + 0.1) < y - 0.02) s1 += 0.05;
    s1 = Math.min(s1, sEnd); y = Math.min(top, Math.max(y, gmaxR(s, s1) + 0.02)); box(s, s1, y); s = s1; y = Math.min(top, y + rise);
  }
  while (y < top - 1e-3 && s < L + 0.5) { const s1 = Math.min(L, s + 0.32); box(s, Math.max(s1, s + 0.2), y); s = Math.max(s1, s + 0.2); y = Math.min(top, y + rise); }
  if (y >= top - 1e-3 && s < L) box(s, L, top);
  return { geo: mergeGeometries(parts), n: parts.length };
}

/** opt.foundation：只打地基（主地图第一步，12-05 用户："你现在去3D大图上把龙井的地基打一下"）——泉台和池、石阶、过溪亭和亭台基、翠峰阁台基、涤心沼、溪水、泥路、石板桥；不放亭、阁、湖石、溪石、茶、竹、树 */
export function createLongjing(H: HFn, label?: Label, opt: { foundation?: boolean } = {}): THREE.Group {
  const F = !!opt.foundation;
  const G = ljGround(H), root = new THREE.Group(); root.name = '龙井';
  const M = xilingStone();
  const at = (u: number, v: number) => { const [x, z] = ljToW(u, v); return { x, z, y: G(x, z) }; };
  const lowHi = (cu: number, cv: number, su: number, sv: number) => { let lo = 1e9, hi = -1e9; for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) { const p = at(cu + (i / 4 - 0.5) * su, cv + (j / 4 - 0.5) * sv); lo = Math.min(lo, p.y); hi = Math.max(hi, p.y); } return [lo, hi]; };
  const local = (u: number, v: number, name: string) => { const g = new THREE.Group(), [x, z] = ljToW(u, v); g.position.set(x, 0, z); g.rotation.y = ROT; g.name = name; root.add(g); return g; };
  const waters: { tris: number[] }[] = [];
  /** 三角形一律朝上（从上往下看逆时针；反了水面发黑） */
  const up = (t: number[]) => { for (let k = 0; k < t.length; k += 9) { const ax = t[k + 3] - t[k], az = t[k + 5] - t[k + 2], bx = t[k + 6] - t[k], bz = t[k + 8] - t[k + 2]; if (az * bx - ax * bz < 0) for (let j = 0; j < 3; j++) { const q = t[k + 3 + j]; t[k + 3 + j] = t[k + 6 + j]; t[k + 6 + j] = q; } } return t; };
  const quad = (pts: [number, number, number][]) => { const [a, b, c, d] = pts; waters.push({ tris: up([...a, ...b, ...c, ...a, ...c, ...d]) }); };
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#8d897e', roughness: 0.95, userData: { envScale: 0.3 } });
  const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, userData: { envScale: 0.25 } });

  // ---- 泉台：块石平台，台面按上坡边地面 + 0.15 ----
  const T = LJ.terrace, tc: P2 = [(T.u0 + T.u1) / 2, (T.v0 + T.v1) / 2], tw = T.u1 - T.u0, td = T.v1 - T.v0;
  const [tlo] = lowHi(tc[0], tc[1], tw, td), top = at(tc[0], T.v0).y + 0.15;
  // 组里的局部 x 是 −u（组 +z 朝下坡时，+x 朝西北）：台上东西按 Lx(u) = −(u − 台心 u)、Lz(v) = v − 台心 v 放
  const Lx = (u: number) => -(u - tc[0]), Lz = (v: number) => v - tc[1];
  { const g = local(tc[0], tc[1], '龙井泉台'); rubbleWall(g, M, 0, 0, tw, td, top, tlo - 0.5, '泉台');
    // 龙井：小圆池（石栏高出台面 0.6，水面 0.45）
    const wu = -1, wv = -3.2, wr = 1.35;
    const ring = new THREE.Mesh(meterUV(new THREE.CylinderGeometry(wr + 0.28, wr + 0.32, 0.62, 40, 1, true).toNonIndexed(), 2), M.slab); ring.position.set(Lx(wu), top + 0.31, Lz(wv)); g.add(ring);
    const ringIn = new THREE.Mesh(new THREE.CylinderGeometry(wr, wr, 0.62, 40, 1, true), stoneMat); ringIn.material = stoneMat.clone(); (ringIn.material as THREE.MeshStandardMaterial).side = THREE.BackSide; ringIn.position.set(Lx(wu), top + 0.31, Lz(wv)); g.add(ringIn);
    const cap = new THREE.Mesh(new THREE.RingGeometry(wr, wr + 0.3, 40).rotateX(-Math.PI / 2), M.slab); cap.position.set(Lx(wu), top + 0.62, Lz(wv)); g.add(cap);
    { const n = 32, tris: number[] = []; const W = (q: number) => { const [x, z] = ljToW(wu + Math.cos(q) * wr, wv + Math.sin(q) * wr); return [x, top + 0.45, z]; }; const [cx, cz] = ljToW(wu, wv);
      for (let k = 0; k < n; k++) tris.push(cx, top + 0.45, cz, ...W(((k + 1) / n) * Math.PI * 2), ...W((k / n) * Math.PI * 2)); waters.push({ tris: up(tris) }); }
    // 下面方池（玉泓池）：石栏高 0.42，水面 0.28
    const pu = 0.2, pv = 0.6, pw = 5.4, pd = 3.6;
    for (const [cu, cv, su, sv] of [[pu, pv - pd / 2 - 0.15, pw + 0.6, 0.3], [pu, pv + pd / 2 + 0.15, pw + 0.6, 0.3], [pu - pw / 2 - 0.15, pv, 0.3, pd], [pu + pw / 2 + 0.15, pv, 0.3, pd]] as const) {
      const b = new THREE.Mesh(meterUV(new THREE.BoxGeometry(su, 0.42, sv), 2), M.slab); b.position.set(Lx(cu), top + 0.21, Lz(cv)); g.add(b); }
    { const c = (du: number, dv: number): [number, number, number] => { const [x, z] = ljToW(pu + du, pv + dv); return [x, top + 0.28, z]; }; quad([c(-pw / 2, -pd / 2), c(-pw / 2, pd / 2), c(pw / 2, pd / 2), c(pw / 2, -pd / 2)]); }
    // 圆池流下方池的石槽
    { const s = new THREE.Mesh(meterUV(new THREE.BoxGeometry(0.36, 0.14, 1.1), 2), M.slab); s.position.set(Lx(wu + 0.4), top + 0.5, Lz(wv + 1.6)); s.rotation.x = 0.12; g.add(s); }
    // 神运石：井旁，约 2.2 米高
    if (!F) { const st = createTaihuStone(2.2, 41); st.position.set(Lx(-3.6), top - 0.05, Lz(-2.6)); g.add(st); }
    // 方池外出水口：一道石槽通到涧
    { const s = new THREE.Mesh(meterUV(new THREE.BoxGeometry(4.2, 0.12, 0.4), 2), M.slab); s.position.set(Lx(pu + pw / 2 + 2.4), top + 0.06, Lz(pv)); g.add(s); }
    label?.('龙井泉（圆石栏小池）', ...(() => { const p = at(wu, wv); return [p.x, top + 4, p.z] as const; })());
    label?.('玉泓池（方池）', ...(() => { const p = at(pu, pv); return [p.x, top + 3, p.z] as const; })());
    label?.('神运石', ...(() => { const p = at(-3.6, -2.6); return [p.x, top + 5, p.z] as const; })());
  }

  // ---- 一片云、涤心沼、茶坡（泉台左边）----
  { const p = at(-15, -1); if (!F) { const st = createTaihuStone(3.2, 17); st.position.set(p.x, p.y - 0.25, p.z); st.rotation.y = 0.7; st.name = '一片云'; root.add(st); label?.('一片云', p.x, p.y + 6, p.z); }
    // 涤心沼：一片云北边小池，块石池岸；水面按池里最低地面 - 0.15，地面压不压？不压：池岸砌高，水在岸里
    const c = at(-14, 7), [plo, phi] = lowHi(-14, 7, 6, 4), wy = phi + 0.2;
    const g = local(-14, 7, '涤心沼'); for (const [cu, cv, su, sv, dt] of [[0, -2.15, 6.6, 0.3, 0.25], [0, 2.15, 6.6, 0.3, 0.25], [-3.14, 0, 0.28, 4, 0.18], [3.14, 0, 0.28, 4, 0.18]] as const) rubbleWall(g, M, cu, cv, su, sv, wy + dt, plo - 0.4, '涤心沼池岸'); // 短边矮 7 厘米、薄 2 厘米：拐角不叠面
    const fl = new THREE.Mesh(new THREE.BoxGeometry(6, 0.2, 4), rockMat); fl.position.set(0, plo - 0.3, 0); g.add(fl); // 池底
    const W = (du: number, dv: number): [number, number, number] => { const [x, z] = ljToW(-14 + du, 7 + dv); return [x, wy, z]; }; quad([W(-3, -2), W(-3, 2), W(3, 2), W(3, -2)]);
    label?.('涤心沼', c.x, wy + 3, c.z); }

  // ---- 龙泓涧（12-05 用户："溪水改得更真实一点"）：一条顺溪床连续往下的水带（不再一级级平块），宽窄慢慢变；
  //      每 1.2 米落差一面镜子；溪里只在陡处放一两块跌水石，两岸稀疏的圆溪石半埋进土、顶上带青苔 ----
  { const pts: P2[] = STREAM2, sl = STREAM.map((q) => q[2]);
    const bank = (u: number, v: number) => H(...ljToW(u, v));
    // 水面高：岸下 0.38 米，顺溪只降不升（平滑一下）
    const lv: number[] = pts.map((q) => bank(...q) - 0.38); for (let k = 1; k < lv.length; k++) lv[k] = Math.min(lv[k], lv[k - 1] - 0.005);
    const nrm = (k: number): P2 => { const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)], du = b[0] - a[0], dv = b[1] - a[1], l = Math.hypot(du, dv); return [dv / l, -du / l]; };
    const edge = (k: number, sgn: number): [number, number, number] => { const [nu, nv] = nrm(k), hw = streamHalfW(sl[k]) * 0.92, [x, z] = ljToW(pts[k][0] + nu * hw * sgn, pts[k][1] + nv * hw * sgn); return [x, lv[k], z]; };
    let chunk: { tris: number[] } | null = null, y0 = 1e9;
    for (let k = 0; k + 1 < pts.length; k++) {
      if (!chunk || y0 - lv[k] > 1.2) { chunk = { tris: [] }; waters.push(chunk); y0 = lv[k]; }
      const A = edge(k, -1), B = edge(k, 1), C = edge(k + 1, 1), Dd = edge(k + 1, -1); chunk.tris.push(...up([...A, ...B, ...C, ...A, ...C, ...Dd]));
    }
    let sd = 5; const rr = () => ((sd = (sd * 16807) % 2147483647) / 2147483647); const rocks: THREE.BufferGeometry[] = [];
    const put = (u: number, v: number, r: number, seed: number, bury: number) => { const [x, z] = ljToW(u, v), g = boulder(seed, r); g.rotateY(rr() * 6.28); g.translate(x, G(x, z) - r * bury, z); rocks.push(g); };
    for (let k = 2; k + 2 < pts.length; k++) { // 陡处（0.6 米里落差 > 0.22）一块跌水石，偏一边
      if (lv[k - 1] - lv[k + 1] > 0.44 && rr() < 0.5) { const [nu, nv] = nrm(k), o = (rr() - 0.5) * 0.6; put(pts[k][0] + nu * o, pts[k][1] + nv * o, 0.32 + rr() * 0.12, 100 + k, 0.35); } }
    for (let k = 0; k < pts.length; k += 2) for (const sg of [-1, 1]) { // 两岸：约三成的点放一块，成团
      if (rr() > 0.3) continue; const [nu, nv] = nrm(k), off = streamHalfW(sl[k]) + 0.25 + rr() * 0.9, n = rr() < 0.35 ? 2 : 1;
      for (let j = 0; j < n; j++) put(pts[k][0] + nu * off * sg + (rr() - 0.5) * 0.8, pts[k][1] + nv * off * sg + (rr() - 0.5) * 0.8, 0.22 + rr() * rr() * 0.6, 300 + k * 3 + j + (sg > 0 ? 1 : 0), 0.45); }
    for (const [u, v, r] of [[8.4, 2.6, 0.95], [9.6, 4.6, 0.75], [7.6, 4.4, 0.6]] as const) put(u, v, r, 500 + u * 10, 0.3); // 出水口下几块大石（"层崖"）
    if (!F) { const m = new THREE.Mesh(mergeGeometries(rocks.map((g) => g.toNonIndexed())), rockMat); m.name = '龙泓涧溪石'; root.add(m); }
    const p = at(12.5, 28); label?.('龙泓涧', p.x, p.y + 4, p.z); }

  // ---- 过溪亭：山脚门亭，块石台基；台面按亭下最高地面 + 0.3 ----
  const gv = LJ.gate.v, [glo, ghi] = lowHi(0, gv, LJ.gate.w + 1, LJ.gate.d + 1), gTop = ghi + 0.3;
  { const g = local(0, gv, '过溪亭'); rubbleWall(g, M, 0, 0, LJ.gate.w + 1, LJ.gate.d + 1, gTop, glo - 0.5, '过溪亭台基');
    const h = createHall({ width: LJ.gate.w, depth: LJ.gate.d, bays: 1, storeys: 1, storey1: 3.3, roofOver: 0.95, roofHeight: 1.9, lift: 0.5, front: 'open', back: 'open', sides: 'open', plaque: '龍井', woodColor: '#4a3428', aged: 0.6, agedSeed: 23 });
    h.position.y = gTop + 0.02; if (!F) g.add(h); // 正面（+z）朝下坡、朝来路
    // 台基正面下到亭前泥路的石阶（地面往下坡走，用 slopeSteps 式逐级落地）
    { const a2 = ljToW(0, gv + (LJ.gate.d + 1) / 2 - 0.02), Lr = 6, b2 = ljToW(0, gv + (LJ.gate.d + 1) / 2 + Lr); const parts: THREE.BufferGeometry[] = [];
      let y = gTop - 0.16, s0 = 0; const dx = (b2[0] - a2[0]) / Lr, dz = (b2[1] - a2[1]) / Lr;
      while (s0 < Lr) { const s1 = s0 + 0.32; let gmax = -1e9, gmin = 1e9; for (const o of [-1.1, 0, 1.1]) for (const q of [s0, s1]) { const yy = G(a2[0] + dx * q - dz * o, a2[1] + dz * q + dx * o); gmax = Math.max(gmax, yy); gmin = Math.min(gmin, yy); }
        if (y < gmax - 0.02) break; const bx = new THREE.BoxGeometry(2.2, y - gmin + 0.3, 0.32); bx.translate(0, (y + gmin - 0.3) / 2, (s0 + s1) / 2); bx.rotateY(Math.atan2(dx, dz)); bx.translate(a2[0], 0, a2[1]); parts.push(meterUV(bx, 2).toNonIndexed()); s0 = s1; y -= 0.16; }
      if (parts.length) root.add(Object.assign(new THREE.Mesh(mergeGeometries(parts), M.slab), { name: '过溪亭前石阶' })); }
    const p = at(0, gv); label?.('过溪亭（匾"龍井"）', p.x, gTop + 8, p.z); }

  // ---- 亭后直石阶上泉台（"由亭上山须拾石级百数"）----
  { const a = ljToW(0, gv - (LJ.gate.d + 1) / 2 + 0.02), b = ljToW(0, T.v1 - 0.02);
    const st = groundSteps(a, b, LJ.stairW, gTop + 0.16, top - 0.03, G); const m = new THREE.Mesh(st.geo, M.slab); m.name = `过溪亭—泉台石阶（${st.n} 级）`; root.add(m);
    root.userData.steps = st.n; }

  // ---- 亭前泥路往山下，跨涧石板桥 ----
  { const P = LJ.lowPath.map(([u, v]) => ljToW(u, v));
    const mat = new THREE.MeshStandardMaterial({ map: pathTexture(), color: '#a89a80', roughness: 1 });
    const m = new THREE.Mesh(pavedRibbon(P, 1.6, G, 0.06, 0).surface, mat); m.name = '亭前泥路'; root.add(m);
    // 石板桥：路和涧相交处
    let best = { d: 1e9, u: 0, v: 0 };
    for (let k = 0; k < LJ.lowPath.length - 1; k++) for (let t = 0; t <= 1; t += 0.02) { const u = LJ.lowPath[k][0] + (LJ.lowPath[k + 1][0] - LJ.lowPath[k][0]) * t, v = LJ.lowPath[k][1] + (LJ.lowPath[k + 1][1] - LJ.lowPath[k][1]) * t, d = segDist(STREAM2, u, v).d; if (d < best.d) best = { d, u, v }; }
    if (best.d < 1) { const [x, z] = ljToW(best.u, best.v), y = H(x, z) + 0.12; const g = new THREE.Mesh(meterUV(new THREE.BoxGeometry(1.8, 0.22, 3.4), 2), M.slab); g.position.set(x, y, z); g.rotation.y = ROT + 0.9; g.name = '石板桥'; root.add(g); } }

  // ---- 八角亭（振鹭涧）、听泉亭：对涧坡上，块石台基 ----
  const pavStone = agedStone(19);
  for (const [nm, [u, v], sides, span] of [['八角亭（振鹭涧）', LJ.oct, 8, 3.6], ['听泉亭', LJ.tingquan, 4, 3.0]] as const) {
    const [lo, hi] = lowHi(u, v, span + 2, span + 2);
    if (F) { const g = local(u, v, nm); rubbleWall(g, M, 0, 0, span + 1.4, span + 1.4, hi + 0.4, lo - 0.5, `${nm}台基`); label?.(nm, ...((): [number, number, number] => { const [x, z] = ljToW(u, v); return [x, hi + 4, z]; })()); continue; }
    const pav = createStelePavilion({ sides, span, columnHeight: 2.9, overhang: 0.95, roofHeight: 1.9, baseHeight: 0.4, steps: true, content: 'none' }, lo - 0.5, hi, { stone: null as unknown as THREE.Texture, stoneMat: pavStone });
    pav.traverse((o) => { if (o instanceof THREE.Mesh && o.material === pavStone) { o.geometry = meterUV(o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, 2); } }); // 石面按 2 米一张贴（不拉伸）
    const [x, z] = ljToW(u, v); pav.position.set(x, 0, z); pav.rotation.y = ROT + Math.PI / 2; pav.name = nm; root.add(pav); // 台阶（+x）朝涧（−u）
    label?.(nm, x, hi + 6, z);
  }

  // ---- 翠峰阁：泉台南边坡上，两层小阁 ----
  { const [u, v] = LJ.cuifeng, w = 7.4, d = 6.0, [lo, hi] = lowHi(u, v, w + 1.2, d + 1.2), fl = hi + 0.3;
    const g = local(u, v, '翠峰阁'); rubbleWall(g, M, 0, 0, w + 1.2, d + 1.2, fl, lo - 0.5, '翠峰阁台基');
    const h = createHall({ width: w, depth: d, bays: 3, storeys: 2, storey1: 3.4, storey2: 3.0, upperInset: 0.5, skirtOver: 0.8, roofOver: 0.9, roofHeight: 2.0, lift: 0.55, front: 'window', back: 'wall', plaque: '翠峯閣', woodColor: '#4a3428', aged: 0.6, agedSeed: 37 });
    h.position.y = fl + 0.02; if (!F) g.add(h);
    // 阁后一崖如屏：几块大石
    const rk: THREE.BufferGeometry[] = []; for (const [du, dv, r] of [[-3, -6, 1.6], [0, -6.8, 2.0], [3.2, -6.2, 1.5]] as const) { const [x, z] = ljToW(u + du, v + dv), b = boulder(700 + du * 7, r); b.scale(1, 1.6, 1); b.translate(x, G(x, z) + r * 0.4, z); rk.push(b.toNonIndexed()); }
    if (!F) root.add(Object.assign(new THREE.Mesh(mergeGeometries(rk), rockMat), { name: '翠峰阁后石崖' }));
    // 泉台东南角上翠峰阁的石阶（"自龙泓涉磴南上"）：从阁前顺坡往下到泉台边
    // 末级比台面低 3 厘米：不和压顶叠面
    const a = ljToW(T.u1 + 0.6, T.v0 + 1.4), b = ljToW(u - 0.5, v + (d + 1.2) / 2 + 0.02);
    const st = groundSteps(a, b, 1.6, Math.max(top, G(...a) + 0.05), fl - 0.03, G); root.add(Object.assign(new THREE.Mesh(st.geo, M.slab), { name: '上翠峰阁石阶' }));
    const p = at(u, v); label?.('翠峰阁', p.x, fl + 11, p.z); }

  // ---- 茶坡（12-05 用户："茶树也需要改得真实一点""我让你给茶树建模，你这个茶树还是不像"）：一丛一丛的茶蓬（teaBush：暗绿芯 + 一百多张叶簇卡片），
  //      顺等高线成行，丛距 1.0–1.3 米（丛间有空隙），行距 1.6 米（窄沟走道）；路边、泉台边、一片云和涤心沼周围不种 ----
  if (!F) { const variants = Array.from({ length: 5 }, (_, n) => teaBush(4101 + n * 37, 1.0 + (n % 3) * 0.1, 0.82 + (n % 2) * 0.12));
    const coreMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), cardMat = new THREE.MeshStandardMaterial({ map: teaLeafTexture(), vertexColors: true, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.55, userData: { envScale: 0.3 } });
    const lists: THREE.Matrix4[][] = variants.map(() => []); let sd = 11; const rr = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    const zones = TEA_ZONES;
    const ok = (u: number, v: number, z: [number, number, number, number]) => u > z[0] && u < z[1] && v > z[2] && v < z[3] && segDist(LJ.lowPath, u, v).d > 2.2 && !(u > LJ.terrace.u0 - 3 && v < LJ.terrace.v1 + 3) && Math.hypot(u + 14, v - 7) > 5.5 && Math.hypot(u + 15, v + 1) > 3;
    const grad = (u: number, v: number): P2 => { const e = 0.8, gu = G(...ljToW(u + e, v)) - G(...ljToW(u - e, v)), gv = G(...ljToW(u, v + e)) - G(...ljToW(u, v - e)), l = Math.hypot(gu, gv) || 1; return [gu / l, gv / l]; };
    const q = new THREE.Quaternion(), upv = new THREE.Vector3(0, 1, 0);
    for (const z of zones) {
      const cu = (z[0] + z[1]) / 2, cv = (z[2] + z[3]) / 2; const [gu, gv] = grad(cu, cv);
      for (let t = -40; t <= 40; t += 1.6) { // 沿坡度方向一垄一垄
        const su = cu + gu * t, sv = cv + gv * t;
        for (const dir of [1, -1]) { let u = su, v = sv, first = dir === 1;
          for (let k = 0; k < 80; k++) { const [g1, g2] = grad(u, v), tu = -g2 * dir, tv = g1 * dir; // 等高线方向
            if (!first || dir === 1) { if (ok(u, v, z)) { const [x, zz] = ljToW(u, v), y = G(x, zz) - 0.08, a = Math.atan2(...((): [number, number] => { const [ax, az] = ljToW(u + tu, v + tv); return [ax - x, az - zz]; })()) - Math.PI / 2;
                q.setFromAxisAngle(upv, a + (rr() - 0.5) * 0.15); const sc = 0.85 + rr() * 0.25, sw = 0.9 + rr() * 0.2; lists[Math.floor(rr() * variants.length)].push(new THREE.Matrix4().compose(new THREE.Vector3(x, y + 0.02, zz), q, new THREE.Vector3(sw, sc, sw))); } }
            first = false; const stp = 1.05 + rr() * 0.25; /* 丛距 1.05–1.3 米：丛顺行长约 1.3 米，挨着连成垄、顶上一个个鼓包，偶尔露缝 */ u += tu * stp; v += tv * stp; if (u < z[0] - 2 || u > z[1] + 2 || v < z[2] - 2 || v > z[3] + 2) break; } }
      }
    }
    variants.forEach((v, i) => { const L = lists[i]; if (!L.length) return; for (const [geo, mt, nm] of [[v.core, coreMat, '茶蓬芯'], [v.cards, cardMat, '茶蓬叶']] as const) { const im = new THREE.InstancedMesh(geo, mt, L.length); L.forEach((m, j) => im.setMatrixAt(j, m)); im.name = nm; im.castShadow = true; im.receiveShadow = true; root.add(im); } });
    const p = at(-20, 0); label?.('茶坡', p.x, p.y + 4, p.z); }

  // ---- 竹、树：石阶两边几片毛竹，坡上樟、枫香、松 ----
  if (!F) { const culmTex = bambooCulmTexture(); culmTex.wrapS = culmTex.wrapT = THREE.RepeatWrapping;
    const culmMat = new THREE.MeshStandardMaterial({ map: culmTex, color: '#a3ad8c', roughness: 0.6 }), bLeaf = createLeafMaterial('#c9d4b4', speciesLeafTexture('bamboo'));
    const kinds = Array.from({ length: 6 }, (_, k) => bambooCulm(9100 + k * 37, 11 + (k % 3) * 1.8)); const spots: [number, number, number, number][][] = kinds.map(() => []);
    let sd = 29; const rr = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    // 12-05 用户："把有些在茶园里的竹子从茶园里挪走，挪到空余的地方"：原来压在茶园上的三片（−6,30）（−7,62）（−12,−14）挪到溪对面亭子后面、茶园西边空坡
    const patches: [number, number, number][] = [[28, 30, 6], [5, 52, 5], [27, 58, 6], [-42, 8, 7], [14, -12, 6]];
    for (const [cu, cv, r] of patches) for (let k = 0; k < r * r * 0.9; k++) { const a = rr() * 6.28, d = Math.sqrt(rr()) * r, u = cu + Math.cos(a) * d, v = cv + Math.sin(a) * d;
      if (Math.abs(u) < LJ.stairW / 2 + 1.2 && v > T.v1 && v < gv) continue; if (u > T.u0 - 1 && u < T.u1 + 1 && v > T.v0 - 1 && v < T.v1 + 1) continue; if (segDist(STREAM2, u, v).d < 1.8) continue; if (inTea(u, v)) continue; if (Math.hypot(u - LJ.oct[0], v - LJ.oct[1]) < 4.5 || Math.hypot(u - LJ.tingquan[0], v - LJ.tingquan[1]) < 4) continue;
      const [x, z] = ljToW(u, v); spots[Math.floor(rr() * kinds.length)].push([x, G(x, z) - 0.2, z, rr() * 6.28]); }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    kinds.forEach((k, i) => { const list = spots[i]; if (!list.length) return; for (const [geo, mat] of [[k.culm, culmMat], [k.leaves, bLeaf]] as const) { const im = new THREE.InstancedMesh(geo, mat, list.length); im.name = '毛竹'; list.forEach(([x, y, z, a], j) => { q.setFromAxisAngle(up, a); m4.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1)); im.setMatrixAt(j, m4); }); root.add(im); } });
    const bark = barkMaterial(), leaf: Partial<Record<Species, THREE.MeshStandardMaterial>> = {};
    const trees: [Species, number, number, number][] = [['camphor', -9, 12, 11], ['camphor', 10, -8, 12], ['sweetgum', 16, 14, 13], ['kuzhu', -10, 46, 9], ['pine', 24, 6, 12], ['pine', 28, -34, 11], ['camphor', 6, 76, 10], ['sweetgum', -6, 86, 11], ['kuzhu', 22, 50, 9], ['pine', -34, 20, 12], ['pine', 32, 30, 11]];
    trees.forEach(([kind, u, v, h], i) => { const { trunk, leaves } = buildSpeciesTree(kind, 4400 + i * 17, { height: h }); leaf[kind] ??= createLeafMaterial(0xffffff, speciesLeafTexture(kind)); const [x, z] = ljToW(u, v), y = G(x, z) - 0.2;
      for (const [geo, mat] of [[trunk, bark], [leaves, leaf[kind]!]] as const) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = i * 1.7; root.add(m); } }); }

  root.traverse((o) => { if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh && o.name === '毛竹')) { o.castShadow = true; o.receiveShadow = true; } });
  root.userData.waters = waters; root.userData.ground = G;
  return root;
}
