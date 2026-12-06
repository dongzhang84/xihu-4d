import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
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
 * - 龙泓涧：从泉台旁顺坡流下（"层崖壁立，飞流倾泻"），一段段小跌水，两岸乱石；对涧八角亭（"振鹭涧"，可坐观瀑），左听泉亭；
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
export const ljToW = (u: number, v: number): P2 => [LJ.o[0] + D[0] * v - D[1] * u, LJ.o[1] + D[1] * v + D[0] * u];
export const ljToL = (x: number, z: number): P2 => { const dx = x - LJ.o[0], dz = z - LJ.o[1]; return [-dx * D[1] + dz * D[0], dx * D[0] + dz * D[1]]; };
const ROT = Math.atan2(D[0], D[1]); // 局部 +v（下坡）在世界里的朝向：rotation.y = ROT 时物体 +z 朝下坡

function segDist(P: P2[], u: number, v: number): { d: number; s: number } {
  let best = { d: 1e9, s: 0 }, acc = 0;
  for (let i = 0; i + 1 < P.length; i++) { const [a0, b0] = P[i], [a1, b1] = P[i + 1], du = a1 - a0, dv = b1 - b0, l2 = du * du + dv * dv, t = Math.max(0, Math.min(1, ((u - a0) * du + (v - b0) * dv) / l2)), d = Math.hypot(a0 + du * t - u, b0 + dv * t - v);
    if (d < best.d) best = { d, s: acc + t * Math.sqrt(l2) }; acc += Math.sqrt(l2); }
  return best;
}

/** 地面：DEM 原样；龙泓涧里压下一道溪床（中线深 0.8 米，两边 1.8 米内平滑接回） */
export function ljGround(H: HFn): HFn {
  return (x, z) => {
    const h = H(x, z), [u, v] = ljToL(x, z);
    if (u < 0 || u > 20 || v < -2 || v > 125) return h;
    const { d } = segDist(LJ.stream, u, v); if (d > 1.8) return h;
    const k = d < 0.7 ? 1 : 1 - THREE.MathUtils.smoothstep(d, 0.7, 1.8);
    return h - 0.8 * k;
  };
}

/** 乱石（溪边、崖脚）：二十面体加噪声 */
function boulder(seed: number, r: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(r, 1), p = g.getAttribute('position'); let sd = seed; const rr = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < p.count; i++) { const k = 0.75 + rr() * 0.45; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.7, p.getZ(i) * k); }
  g.computeVertexNormals(); return g;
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
  let y = bottom, s = 0;
  while (s < sEnd - 0.05 && y < top - 1e-3) {
    let s1 = s + 0.32; while (s1 < sEnd && gmax(s1 + 0.05) < y + rise - 0.03) s1 += 0.05; // 踏面延到地面快冒过下一级为止
    s1 = Math.min(s1, sEnd); box(s, s1, y); s = s1; y = Math.min(top, y + rise);
  }
  while (y < top - 1e-3 && s < L + 0.5) { const s1 = Math.min(L, s + 0.32); box(s, Math.max(s1, s + 0.2), y); s = Math.max(s1, s + 0.2); y = Math.min(top, y + rise); }
  if (y >= top - 1e-3 && s < L) box(s, L, top);
  return { geo: mergeGeometries(parts), n: parts.length };
}

export function createLongjing(H: HFn, label?: Label): THREE.Group {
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
  const rockMat = new THREE.MeshStandardMaterial({ color: '#7d7a70', roughness: 1, userData: { envScale: 0.25 } });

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
    { const st = createTaihuStone(2.2, 41); st.position.set(Lx(-3.6), top - 0.05, Lz(-2.6)); g.add(st); }
    // 方池外出水口：一道石槽通到涧
    { const s = new THREE.Mesh(meterUV(new THREE.BoxGeometry(4.2, 0.12, 0.4), 2), M.slab); s.position.set(Lx(pu + pw / 2 + 2.4), top + 0.06, Lz(pv)); g.add(s); }
    label?.('龙井（小圆池）', ...(() => { const p = at(wu, wv); return [p.x, top + 4, p.z] as const; })());
    label?.('玉泓池（方池）', ...(() => { const p = at(pu, pv); return [p.x, top + 3, p.z] as const; })());
    label?.('神运石', ...(() => { const p = at(-3.6, -2.6); return [p.x, top + 5, p.z] as const; })());
  }

  // ---- 一片云、涤心沼、茶坡（泉台左边）----
  { const p = at(-15, -1); const st = createTaihuStone(3.2, 17); st.position.set(p.x, p.y - 0.25, p.z); st.rotation.y = 0.7; st.name = '一片云'; root.add(st); label?.('一片云', p.x, p.y + 6, p.z);
    // 涤心沼：一片云北边小池，块石池岸；水面按池里最低地面 - 0.15，地面压不压？不压：池岸砌高，水在岸里
    const c = at(-14, 7), [plo, phi] = lowHi(-14, 7, 6, 4), wy = phi + 0.2;
    const g = local(-14, 7, '涤心沼'); for (const [cu, cv, su, sv, dt] of [[0, -2.15, 6.6, 0.3, 0.25], [0, 2.15, 6.6, 0.3, 0.25], [-3.14, 0, 0.28, 4, 0.18], [3.14, 0, 0.28, 4, 0.18]] as const) rubbleWall(g, M, cu, cv, su, sv, wy + dt, plo - 0.4, '涤心沼池岸'); // 短边矮 7 厘米、薄 2 厘米：拐角不叠面
    const fl = new THREE.Mesh(new THREE.BoxGeometry(6, 0.2, 4), rockMat); fl.position.set(0, plo - 0.3, 0); g.add(fl); // 池底
    const W = (du: number, dv: number): [number, number, number] => { const [x, z] = ljToW(-14 + du, 7 + dv); return [x, wy, z]; }; quad([W(-3, -2), W(-3, 2), W(3, 2), W(3, -2)]);
    label?.('涤心沼', c.x, wy + 3, c.z); }

  // ---- 龙泓涧：一段段平的水面（每段落差不超过 0.3 米，小跌水），两岸乱石 ----
  { const P = LJ.stream; const pts: P2[] = []; for (let i = 0; i + 1 < P.length; i++) { const n = Math.ceil(Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]) / 0.5); for (let k = 0; k < n; k++) pts.push([P[i][0] + (P[i + 1][0] - P[i][0]) * k / n, P[i][1] + (P[i + 1][1] - P[i][1]) * k / n]); } pts.push(P[P.length - 1]);
    const bank = (u: number, v: number) => H(...ljToW(u, v)); // 岸上（原地面）
    let chunk: { y0: number; tris: number[] } | null = null;
    let i0 = 0, sd = 5; const rr = () => ((sd = (sd * 16807) % 2147483647) / 2147483647); const rocks: THREE.BufferGeometry[] = [];
    while (i0 < pts.length - 1) {
      let i1 = i0 + 1; while (i1 < pts.length - 1 && i1 - i0 < 5 && Math.abs(bank(...pts[i0]) - bank(...pts[i1 + 1])) < 0.3) i1++;
      const lvl = Math.min(bank(...pts[i0]), bank(...pts[i1])) - 0.3, hw = 0.75;
      const side = (k: number, s: number): [number, number, number] => { const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)], du = b[0] - a[0], dv = b[1] - a[1], l = Math.hypot(du, dv), [x, z] = ljToW(pts[k][0] + (dv / l) * hw * s, pts[k][1] - (du / l) * hw * s); return [x, lvl, z]; };
      { const [A, B, C, Dd] = [side(i0, -1), side(i0, 1), side(i1, 1), side(i1, -1)]; const t = up([...A, ...B, ...C, ...A, ...C, ...Dd]); // 一段段并进同一面镜子（每 1.5 米落差一面）：镜子多了倒影图画不出来，水面发黑
        if (!chunk || chunk.y0 - lvl > 1.5) { chunk = { y0: lvl, tris: [] }; waters.push(chunk); } chunk.tris.push(...t); }
      // 段头一道小跌水的石坎
      { const [x, z] = ljToW(...pts[i0]); const b = boulder(100 + i0, 0.45 + rr() * 0.25); b.translate(x, lvl + 0.05, z); rocks.push(b); }
      i0 = i1;
    }
    for (let k = 0; k < pts.length; k += 3) for (const s of [-1, 1]) { if (rr() < 0.35) continue; const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)], du = b[0] - a[0], dv = b[1] - a[1], l = Math.hypot(du, dv), off = 1.1 + rr() * 0.7, [x, z] = ljToW(pts[k][0] + (dv / l) * off * s, pts[k][1] - (du / l) * off * s); const g = boulder(300 + k * 2 + (s > 0 ? 1 : 0), 0.35 + rr() * 0.5); g.rotateY(rr() * 6); g.translate(x, G(x, z) - 0.1, z); rocks.push(g); }
    // 泉台边"层崖"：出水口下几块大石叠起
    for (const [u, v, r] of [[8.2, 2.5, 1.1], [9.4, 4.5, 0.9], [7.4, 4.2, 0.8], [10.6, 7.2, 1.0]] as const) { const [x, z] = ljToW(u, v); const g = boulder(500 + u * 10, r); g.translate(x, G(x, z) + 0.1, z); rocks.push(g); }
    const m = new THREE.Mesh(mergeGeometries(rocks.map((g) => g.toNonIndexed())), rockMat); m.name = '龙泓涧乱石'; root.add(m);
    const p = at(12.5, 28); label?.('龙泓涧', p.x, p.y + 4, p.z); }

  // ---- 过溪亭：山脚门亭，块石台基；台面按亭下最高地面 + 0.3 ----
  const gv = LJ.gate.v, [glo, ghi] = lowHi(0, gv, LJ.gate.w + 1, LJ.gate.d + 1), gTop = ghi + 0.3;
  { const g = local(0, gv, '过溪亭'); rubbleWall(g, M, 0, 0, LJ.gate.w + 1, LJ.gate.d + 1, gTop, glo - 0.5, '过溪亭台基');
    const h = createHall({ width: LJ.gate.w, depth: LJ.gate.d, bays: 1, storeys: 1, storey1: 3.3, roofOver: 0.95, roofHeight: 1.9, lift: 0.5, front: 'open', back: 'open', sides: 'open', plaque: '龍井', woodColor: '#4a3428', aged: 0.6, agedSeed: 23 });
    h.position.y = gTop + 0.02; g.add(h); // 正面（+z）朝下坡、朝来路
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
    for (let k = 0; k < LJ.lowPath.length - 1; k++) for (let t = 0; t <= 1; t += 0.02) { const u = LJ.lowPath[k][0] + (LJ.lowPath[k + 1][0] - LJ.lowPath[k][0]) * t, v = LJ.lowPath[k][1] + (LJ.lowPath[k + 1][1] - LJ.lowPath[k][1]) * t, d = segDist(LJ.stream, u, v).d; if (d < best.d) best = { d, u, v }; }
    if (best.d < 1) { const [x, z] = ljToW(best.u, best.v), y = H(x, z) + 0.12; const g = new THREE.Mesh(meterUV(new THREE.BoxGeometry(1.8, 0.22, 3.4), 2), M.slab); g.position.set(x, y, z); g.rotation.y = ROT + 0.9; g.name = '石板桥'; root.add(g); } }

  // ---- 八角亭（振鹭涧）、听泉亭：对涧坡上，块石台基 ----
  for (const [nm, [u, v], sides, span] of [['八角亭（振鹭涧）', LJ.oct, 8, 3.6], ['听泉亭', LJ.tingquan, 4, 3.0]] as const) {
    const [lo, hi] = lowHi(u, v, span + 2, span + 2);
    const pav = createStelePavilion({ sides, span, columnHeight: 2.9, overhang: 0.95, roofHeight: 1.9, baseHeight: 0.4, steps: true, content: 'none' }, lo - 0.5, hi, { stone: null as unknown as THREE.Texture, stoneMat });
    const [x, z] = ljToW(u, v); pav.position.set(x, 0, z); pav.rotation.y = ROT + Math.PI / 2; pav.name = nm; root.add(pav); // 台阶（+x）朝涧（−u）
    label?.(nm, x, hi + 6, z);
  }

  // ---- 翠峰阁：泉台南边坡上，两层小阁 ----
  { const [u, v] = LJ.cuifeng, w = 7.4, d = 6.0, [lo, hi] = lowHi(u, v, w + 1.2, d + 1.2), fl = hi + 0.3;
    const g = local(u, v, '翠峰阁'); rubbleWall(g, M, 0, 0, w + 1.2, d + 1.2, fl, lo - 0.5, '翠峰阁台基');
    const h = createHall({ width: w, depth: d, bays: 3, storeys: 2, storey1: 3.4, storey2: 3.0, upperInset: 0.5, skirtOver: 0.8, roofOver: 0.9, roofHeight: 2.0, lift: 0.55, front: 'window', back: 'wall', plaque: '翠峯閣', woodColor: '#4a3428', aged: 0.6, agedSeed: 37 });
    h.position.y = fl + 0.02; g.add(h);
    // 阁后一崖如屏：几块大石
    const rk: THREE.BufferGeometry[] = []; for (const [du, dv, r] of [[-3, -6, 1.6], [0, -6.8, 2.0], [3.2, -6.2, 1.5]] as const) { const [x, z] = ljToW(u + du, v + dv), b = boulder(700 + du * 7, r); b.scale(1, 1.6, 1); b.translate(x, G(x, z) + r * 0.4, z); rk.push(b.toNonIndexed()); }
    root.add(Object.assign(new THREE.Mesh(mergeGeometries(rk), rockMat), { name: '翠峰阁后石崖' }));
    // 泉台东南角上翠峰阁的石阶（"自龙泓涉磴南上"）：从阁前顺坡往下到泉台边
    // 末级比台面低 3 厘米：不和压顶叠面
    const a = ljToW(T.u1 + 0.6, T.v0 + 1.4), b = ljToW(u - 0.5, v + (d + 1.2) / 2 + 0.02);
    const st = groundSteps(a, b, 1.6, Math.max(top, G(...a) + 0.05), fl - 0.03, G); root.add(Object.assign(new THREE.Mesh(st.geo, M.slab), { name: '上翠峰阁石阶' }));
    const p = at(u, v); label?.('翠峰阁', p.x, fl + 11, p.z); }

  // ---- 茶坡（泉台左、亭两边坡上）：一垄垄矮茶丛，顺等高线 ----
  { const bush = new THREE.SphereGeometry(0.55, 8, 6).scale(1, 0.62, 1), mat = new THREE.MeshStandardMaterial({ color: '#4f6b38', roughness: 0.95 });
    const spots: [number, number, number][] = []; let sd = 11; const rr = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    const zones: [number, number, number, number][] = [[-30, -10, -12, 30], [-26, -6, 40, 78], [-22, -4, 86, 120]]; // u0, u1, v0, v1
    for (const [u0, u1, v0, v1] of zones) for (let v = v0; v < v1; v += 1.5) for (let u = u0; u < u1; u += 1.1) {
      if (rr() < 0.12) continue; const [x, z] = ljToW(u + rr() * 0.3, v + (rr() - 0.5) * 0.3); if (segDist(LJ.lowPath, ...ljToL(x, z)).d < 2) continue; spots.push([x, G(x, z) - 0.05, z]); }
    const im = new THREE.InstancedMesh(bush, mat, spots.length), m4 = new THREE.Matrix4(); spots.forEach(([x, y, z], i) => { m4.makeTranslation(x, y, z); im.setMatrixAt(i, m4); }); im.name = '茶坡'; root.add(im);
    const p = at(-20, 0); label?.('茶坡', p.x, p.y + 4, p.z); }

  // ---- 竹、树：石阶两边几片毛竹，坡上樟、枫香、松 ----
  { const culmTex = bambooCulmTexture(); culmTex.wrapS = culmTex.wrapT = THREE.RepeatWrapping;
    const culmMat = new THREE.MeshStandardMaterial({ map: culmTex, color: '#a3ad8c', roughness: 0.6 }), bLeaf = createLeafMaterial('#c9d4b4', speciesLeafTexture('bamboo'));
    const kinds = Array.from({ length: 6 }, (_, k) => bambooCulm(9100 + k * 37, 11 + (k % 3) * 1.8)); const spots: [number, number, number, number][][] = kinds.map(() => []);
    let sd = 29; const rr = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    const patches: [number, number, number][] = [[-6, 30, 6], [5, 52, 5], [-7, 62, 6], [-12, -14, 7], [14, -12, 6]];
    for (const [cu, cv, r] of patches) for (let k = 0; k < r * r * 0.9; k++) { const a = rr() * 6.28, d = Math.sqrt(rr()) * r, u = cu + Math.cos(a) * d, v = cv + Math.sin(a) * d;
      if (Math.abs(u) < LJ.stairW / 2 + 1.2 && v > T.v1 && v < gv) continue; if (u > T.u0 - 1 && u < T.u1 + 1 && v > T.v0 - 1 && v < T.v1 + 1) continue; if (segDist(LJ.stream, u, v).d < 1.6) continue;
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
