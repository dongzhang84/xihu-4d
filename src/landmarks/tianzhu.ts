import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHall, type HallParams } from '../generators/hall';
import { createGableHouse } from '../generators/gableHouse';
import { createGardenWall, wallUV } from '../generators/gardenWall';
import { createLotus } from '../generators/lotus';
import { pavedRibbon } from '../generators/paving';
import { treeAt, slopeSteps, meterUV } from './siteKit';
import { xilingStone, rubbleWall } from './xiling';
import { pathTexture } from './jingciTemple';
import { dharani } from './lingyin';
import { bigSlabTexture } from './tianzhuRoad';
import { createGrassTufts } from '../design/terrainPatch';

/**
 * 三天竺（上天竺法喜寺、中天竺法净寺、下天竺法镜寺）约 1915 年，设计稿（2026-12-05，用户睡前："调研那个时代的三个天竺……然后建模三个天竺"）。
 * 调研 docs/research/上天竺.md、中天竺.md、下天竺.md。只做设计页，不进主地图。
 *
 * 山寺中轴一套写法（三座寺共用，数据在下面 TZ_XIA / TZ_ZHONG / TZ_SHANG）：
 * - 本地坐标：原点山门中心，s 沿中轴往里（上坡），u 横向。世界坐标断桥原点、x 东 z 南。
 * - **地形一点不挖**（CLAUDE.md 规则 16）：每座殿、房的台面按台基下最高的地面 + 0.3，下坡一侧块石台基（`rubbleWall`）砌高；台阶一律 `slopeSteps`（逐级从地面砌起，`blocked` 不穿别的台基）。
 * - 中轴甬道：缓处条石路带贴地（`pavedRibbon`）；坡度 > 10% 的一段改成顺坡踏步（`rampSteps`，每级按这一级上沿的地面定高，从地面下 0.3 砌起，不悬空）。
 * - 水（下天竺门前葛洪川、中天竺金莲池）：块石池岸 + 2.2 米压沿，水面用西湖同一套反光水（设计页 `createCanalWater`）；池里地形压到水下（只压水里，不算挖山）。
 * - 杏黄寺墙围中轴，前墙骑在山门上；配房白墙硬山（做旧）。
 */
type P2 = [number, number];
type TreeKind = 'big' | 'tall' | 'broad' | 'mid' | 'young';
export interface TzHall { name: string; s: number; hall: HallParams; pad?: number; stepW?: number; rail?: boolean; label?: string }
export interface TzHouse { name: string; s: number; u: number; w: number; d: number; wallH?: number; front?: 'row' | 'door' | 'doorWindows'; label?: boolean }
export interface TzWater { name: string; s0: number; s1: number; u0: number; u1: number; bridge?: boolean; /** 荷叶盖住水面的比例（12-05 昭庆寺青莲池） */ lotus?: number }
export interface TzSpec {
  name: string;
  /** 山门中心（世界）、中轴往里的方向（单位向量） */
  origin: P2; dir: P2;
  halls: TzHall[]; houses: TzHouse[]; waters: TzWater[];
  /** 院墙：前墙在 s0（骑山门）、后墙 s1、两侧 ±u */
  wall: { s0: number; s1: number; u: number; color: string; inset?: number; /** 不要檐下白粉线脚（12-05 昭庆寺） */ noBand?: boolean };
  /** 甬道从 s0（门外）铺到 s1，宽 w */
  path: { s0: number; s1: number; w: number };
  trees: [number, number, TreeKind, number][];
  pillars?: P2[]; censers?: P2[]; plinthStones?: P2[];
  /** 整平成几层平台（2026-12-05 中天竺，用户："整个斜坡太大。你需要把路面整个平整，但是注意不要明显挖山，要smooth过渡到没有平整的地势"）：
   *  每层 [s0, s1] 一块平地，高度 = 这块原地形平均（挖填大致抵消）；层间 4 米缓坡；院墙外 18 米平滑接回原地形，不砌挡土墙 */
  terraces?: [number, number][];
  /** 台地左右再分条：u 方向的分界（中天竺西高东低 8–10 米，只沿中轴分层西边要挖 7 米多）。不给 = 不分 */
  terraceU?: number[];
  /** 院落地面（2026-12-05 下天竺，用户："路面要改一改，改成铺石头和泥土混合的院落"）：寺墙里铺泥土夹块石的地面，中轴窄青石板甬道（宽 = path.w），殿前一小片石板，甬道到配殿门口踏步石，墙根草 */
  yard?: boolean;
  /** 院子青砖铺多宽（半宽，米）；不给 = min(墙半宽 − 5, 12) */
  brickU?: number;
  /** 殿只出前台阶、不出后台阶（2026-12-05 上天竺：前一座殿的后台阶挡住后一座殿的前台阶，后两殿上不去） */
  noBackSteps?: boolean;
  /** 台地高度整体再降多少（米，正数 = 降；"地势稍微降一下"，削高为主） */
  terraceDrop?: number;
  /** 顺山势的缓坡面（2026-12-05 上天竺）：每个 s 处的高 = 这一横排（|u| ≤ 墙半宽）原地形平均，再沿中轴做 smooth 米的滑动平均、降 drop 米；墙外 R 米接回。横向整平、纵向跟山走，不出陡坎 */
  profile?: { smooth: number; drop: number; R: number };
  /** 整平成一个缓坡平面（2026-12-05 中天竺新方案）：s=0 处高 y0，沿中轴每米升 slope；u < westU 的西条再高 westUp（4 米缓坡过渡）；墙外 R 米平滑接回原地形 */
  plane?: { y0: number; slope: number; westU?: number; westUp?: number; R: number };
  notes?: [string, number, number, number][]; // 名字牌：字、s、u、离地高
}

const sstep = (t: number) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); }; void sstep;

/** 本地 ↔ 世界 */
export function tzFrame(S: TzSpec) {
  const [ox, oz] = S.origin, [fx, fz] = S.dir, rx = -fz, rz = fx; // r = f 转 90°
  return {
    toW: (s: number, u: number): P2 => [ox + fx * s + rx * u, oz + fz * s + rz * u],
    toL: (x: number, z: number): P2 => { const dx = x - ox, dz = z - oz; return [dx * fx + dz * fz, dx * rx + dz * rz]; },
    /** 正面朝向 −f（朝山门）的 rotation.y */
    faceGate: Math.atan2(-fx, -fz),
    rot: (dx: number, dz: number) => Math.atan2(dx, dz),
    f: [fx, fz] as P2, r: [rx, rz] as P2,
  };
}

const COPING = 2.2; // 池岸压沿宽
/** 水体：水面高（内圈外 0.3 米一圈最低的地面 − 0.7）；地面函数（水里和压沿下 1 米压到水下 0.6） */
export function tzGround(S: TzSpec, H: (x: number, z: number) => number) {
  const F = tzFrame(S);
  // ---- 整平台地（可选）----
  let grade: ((x: number, z: number) => number) | null = null; const stat = { cut: 0, fill: 0, levels: [] as number[] };
  if (S.profile) {
    const P = S.profile, U = S.wall.u + 2, S0 = Math.min(S.path.s0, -8), S1 = S.wall.s1 + 2, sm = (t: number) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
    const row: number[] = []; for (let s = Math.floor(S0) - P.smooth; s <= Math.ceil(S1) + P.smooth; s++) { let sum = 0, n = 0; for (let u = -U; u <= U; u += 2) { sum += H(...F.toW(s, u)); n++; } row.push(sum / n); }
    const base = Math.floor(S0) - P.smooth, prof: number[] = row.map((_, i) => { let sum = 0, n = 0; for (let k = Math.max(0, i - P.smooth); k <= Math.min(row.length - 1, i + P.smooth); k++) { sum += row[k]; n++; } return sum / n - P.drop; });
    const prof0 = (s: number) => { const t = Math.max(0, Math.min(prof.length - 1.001, s - base)), i = Math.floor(t); return prof[i] + (prof[i + 1] - prof[i]) * (t - i); };
    // 每座殿 + 殿前 5 米整平成一块（高 = 殿中心处的坡面高），边上 4 米缓过渡：殿前台阶只要几级，殿与殿之间的坡交给中轴踏步（12-05 上天竺：大悲阁前坡太陡，台阶追坡 29 米伸进第二殿，踩坑 G22）
    const flats = S.halls.map((h) => { const D = h.hall.depth + 2 * (h.hall.veranda ?? 0) + 2 * (h.pad ?? 0.8); return { a: h.s - D / 2 - 5, b: h.s + D / 2 + 1, y: prof0(h.s) }; });
    // 殿前平地只在寺墙里起作用：墙外 6 米内平滑取消，墙外山坡只用顺山势的平滑坡面（12-05 用户："院落外的山上的阶梯应该去掉，山上不要有阶梯"）
    const target = (s: number, u: number) => { let y = prof0(s); const wIn = 1 - sm((Math.abs(u) - (S.wall.u - 1)) / 6) * (s > S1 - 2 || s < S0 + 2 ? 1 : 1); const inS = 1 - sm(Math.max(S0 - s, s - (S.wall.s1 - 1), 0) / 6); const kIn = Math.min(wIn, inS); if (kIn <= 0) return y; for (const f of flats) { const k = (1 - sm(Math.max(f.a - s, s - f.b, 0) / 4)) * kIn; if (k > 0) y = y + (f.y - y) * k; } return y; };
    grade = (x: number, z: number) => { const n = H(x, z), [s, u] = F.toL(x, z), sc = Math.max(S0 - P.R, Math.min(S1 + P.R, s)), d = Math.hypot(Math.max(0, Math.abs(u) - U), Math.max(0, S0 - s, s - S1)); if (d >= P.R) return n; return n + (target(sc, u) - n) * (1 - sm(d / P.R)); };
    for (let s = S0; s <= S1; s += 2) for (let u = -U; u <= U; u += 2) { const [x, z] = F.toW(s, u), dd = grade(x, z) - H(x, z); stat.cut = Math.max(stat.cut, -dd); stat.fill = Math.max(stat.fill, dd); }
    stat.levels = [target(0, 0), target(75, 0), target(138, 0), target(176, 0), target(212, 0)];
  } else if (S.plane) {
    const P = S.plane, U = S.wall.u + 2, S0 = -8, /* 12-05：整平只到寺门前 8 米，门前接香道那段路不整平（原来整平到路头，墙外成一道突兀的台坎） */ S1 = S.wall.s1 + 2, sm = (t: number) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
    const target = (s: number, u: number) => P.y0 + P.slope * s + (P.westU !== undefined ? (P.westUp ?? 0) * (1 - sm((u - (P.westU - 2)) / 4)) : 0);
    grade = (x: number, z: number) => { const n = H(x, z), [s, u] = F.toL(x, z), sc = Math.max(S0, Math.min(S1, s)), uc = Math.max(-U, Math.min(U, u)), d = Math.hypot(Math.max(0, Math.abs(u) - U), Math.max(0, S0 - s, s - S1)); if (d >= P.R) return n; return n + (target(sc, uc) - n) * (1 - sm(d / P.R)); };
    for (let s = S0 - P.R; s <= S1 + P.R; s += 2) for (let u = -U - P.R; u <= U + P.R; u += 2) { const [x, z] = F.toW(s, u), dd = grade(x, z) - H(x, z); if (Math.abs(u) <= U && s >= S0 && s <= S1) { stat.cut = Math.max(stat.cut, -dd); stat.fill = Math.max(stat.fill, dd); } }
  } else if (S.terraces?.length) {
    const T = S.terraces, U = S.wall.u + 2, R = 18, RAMP = 4, sm = (t: number) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
    const S0 = T[0][0], S1 = T[T.length - 1][1];
    const UB = [-U, ...(S.terraceU ?? []), U], uBands = UB.slice(0, -1).map((v, j) => [v, UB[j + 1]] as [number, number]);
    // 每块（s 层 × u 条）原地形平均高
    const lv = T.map(([a, b]) => uBands.map(([c, d]) => { let sum = 0, n = 0; for (let s = a; s <= b; s += 2) for (let u = c; u <= d; u += 1.5) { sum += H(...F.toW(s, u)); n++; } return sum / n - (S.terraceDrop ?? 0); }));
    stat.levels = lv.flat();
    // 一维分段权重：落在哪一段权重 1，段与段交界 RAMP 米内平滑过渡
    const wts = (v: number, B: [number, number][]) => { const w = B.map(() => 0); if (v <= B[0][1] - RAMP / 2) { w[0] = 1; return w; }
      for (let i = 0; i + 1 < B.length; i++) { const e = B[i][1]; if (v < e - RAMP / 2) { w[i] = 1; return w; } if (v <= e + RAMP / 2) { const k = sm((v - (e - RAMP / 2)) / RAMP); w[i] = 1 - k; w[i + 1] = k; return w; } }
      w[B.length - 1] = 1; return w; };
    const target = (s: number, u: number) => { const ws = wts(s, T), wu = wts(u, uBands); let t = 0; for (let i = 0; i < T.length; i++) for (let j = 0; j < uBands.length; j++) t += ws[i] * wu[j] * lv[i][j]; return t; };
    grade = (x: number, z: number) => { const n = H(x, z), [s, u] = F.toL(x, z), sc = Math.max(S0, Math.min(S1, s)), uc = Math.max(-U, Math.min(U, u)), d = Math.hypot(Math.max(0, Math.abs(u) - U), Math.max(0, S0 - s, s - S1)); if (d >= R) return n; return n + (target(sc, uc) - n) * (1 - sm(d / R)); };
    for (let s = S0 - R; s <= S1 + R; s += 2) for (let u = -U - R; u <= U + R; u += 2) { const [x, z] = F.toW(s, u), dd = grade(x, z) - H(x, z); stat.cut = Math.max(stat.cut, -dd); stat.fill = Math.max(stat.fill, dd); }
  }
  const HG = (x: number, z: number) => (grade ? grade(x, z) : H(x, z)); // 水面按整平后的地面定
  const waters = S.waters.map((w) => {
    let lo = 1e9; for (let s = w.s0 - 0.3; s <= w.s1 + 0.3; s += 0.5) for (const u of [w.u0 - 0.3, w.u1 + 0.3]) lo = Math.min(lo, HG(...F.toW(s, u)));
    for (let u = w.u0 - 0.3; u <= w.u1 + 0.3; u += 0.5) for (const s of [w.s0 - 0.3, w.s1 + 0.3]) lo = Math.min(lo, HG(...F.toW(s, u)));
    const y = lo - 0.7; const c = [F.toW(w.s0, w.u0), F.toW(w.s1, w.u0), F.toW(w.s1, w.u1), F.toW(w.s0, w.u1)];
    const tris = [c[0], c[1], c[2], c[0], c[2], c[3]].flatMap(([x, z]) => [x, y, z]);
    return { ...w, y, tris };
  });
  const ground = (x: number, z: number) => {
    const n = grade ? grade(x, z) : H(x, z); if (!waters.length) return n; const [s, u] = F.toL(x, z);
    for (const w of waters) if (s > w.s0 - 1 && s < w.s1 + 1 && u > w.u0 - 1 && u < w.u1 + 1) return Math.min(n, w.y - 0.6);
    return n;
  };
  return { ground, waters, stat };
}

/** 台基石栏（望柱 + 栏板 + 扶手），沿折线；折点和每 2.2 米一根望柱，栏板端面藏进柱里。望柱底埋 3 厘米 */
function stoneRail(lines: P2[][], y: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [], posts = new Map<string, P2>();
  for (const L of lines) for (let i = 0; i + 1 < L.length; i++) {
    const [ax, az] = L[i], [bx, bz] = L[i + 1], len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 2.2)), ang = Math.atan2(bz - az, bx - ax);
    for (let k = 0; k <= n; k++) { const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n; posts.set(`${x.toFixed(2)},${z.toFixed(2)}`, [x, z]); }
    for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, l = len / n - 0.24;
      parts.push(new THREE.BoxGeometry(l, 0.62, 0.14).rotateY(-ang).translate(x, y + 0.42, z), new THREE.BoxGeometry(l, 0.1, 0.2).rotateY(-ang).translate(x, y + 0.82, z)); }
  }
  for (const [x, z] of posts.values()) parts.push(new THREE.BoxGeometry(0.24, 1.08, 0.24).translate(x, y + 0.51, z), new THREE.BoxGeometry(0.3, 0.12, 0.3).translate(x, y + 1.11, z));
  return mergeGeometries(parts.map((q) => { q.deleteAttribute('uv'); return q.toNonIndexed(); }))!;
}

/** 铜香炉（多层亭式，照中天竺 1920 照片；灵隐殿前香炉同款加高） */
function censer(): THREE.Mesh {
  const bronze = new THREE.MeshStandardMaterial({ color: '#3b342a', roughness: 0.55, metalness: 0.6 });
  const cg = [new THREE.BoxGeometry(1.4, 0.3, 1.4).translate(0, 0.15, 0), new THREE.CylinderGeometry(0.55, 0.45, 0.8, 16).translate(0, 0.7, 0), new THREE.CylinderGeometry(0.5, 0.62, 0.25, 16).translate(0, 1.22, 0),
    new THREE.CylinderGeometry(0.32, 0.5, 0.5, 6).translate(0, 1.6, 0), new THREE.ConeGeometry(0.62, 0.4, 6).translate(0, 2.05, 0), new THREE.CylinderGeometry(0.26, 0.3, 0.45, 6).translate(0, 2.47, 0), new THREE.ConeGeometry(0.5, 0.5, 6).translate(0, 2.92, 0), new THREE.SphereGeometry(0.12, 8, 6).translate(0, 3.25, 0)];
  for (const sg of [-1, 1]) cg.push(new THREE.BoxGeometry(0.08, 0.45, 0.3).translate(sg * 0.62, 1.25, 0));
  return new THREE.Mesh(mergeGeometries(cg.map((q) => { q.deleteAttribute('uv'); return q.toNonIndexed(); })), bronze);
}

/**
 * 顺坡踏步路（新构件，2026-12-05 上天竺：大殿到后殿 35 米爬 8 米）：沿 P 线（世界坐标折线）每级 tread = rise / 坡度（0.3–0.9 米），
 * 每级顶面 = 这一级上沿（高的一头）的地面 + 0.04，从这一级下面最低的地面 − 0.3 砌起——不悬空、不埋。返回合成的几何。
 */
export function rampSteps(a: P2, b: P2, w: number, G: (x: number, z: number) => number, rise = 0.15): THREE.BufferGeometry | null {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.5) return null;
  const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, px = -uz, pz = ux;
  const at = (t: number, o: number): P2 => [a[0] + ux * t + px * o, a[1] + uz * t + pz * o];
  const gAt = (t: number) => Math.max(G(...at(t, -w / 2)), G(...at(t, 0)), G(...at(t, w / 2)));
  const slope = Math.abs(gAt(L) - gAt(0)) / L, tread = Math.max(0.3, Math.min(0.9, rise / Math.max(slope, 1e-3)));
  const n = Math.max(1, Math.round(L / tread)), parts: THREE.BufferGeometry[] = [], ang = Math.atan2(ux, uz);
  for (let k = 0; k < n; k++) {
    const t0 = (k * L) / n, t1 = ((k + 1) * L) / n, top = Math.max(gAt(t0), gAt(t1)) + 0.04 + (k % 2) * 0.002; // 相邻两级顶面错开 2 毫米以上（同高的两级不叠面）
    let lo = 1e9; for (const t of [t0, (t0 + t1) / 2, t1]) for (const o of [-w / 2, 0, w / 2]) lo = Math.min(lo, G(...at(t, o)));
    const bx = new THREE.BoxGeometry(w, top - lo + 0.3, t1 - t0); bx.translate(0, (top + lo - 0.3) / 2, (t0 + t1) / 2); bx.rotateY(ang); bx.translate(a[0], 0, a[1]);
    parts.push(meterUV(bx, 2).toNonIndexed());
  }
  return mergeGeometries(parts);
}

/** 小青砖人字纹（一张 1.2 米见方，砖 24 × 6 厘米侧铺）：青灰砖深浅不一、灰白缝、零星缺砖露土、缝里绿苔 */
function smallBrickTexture(): THREE.CanvasTexture {
  const S = 480, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!; let sd = 91; const r = () => { sd = (sd * 9301 + 49297) % 233280; return sd / 233280; };
  g.fillStyle = '#8c8a83'; g.fillRect(0, 0, S, S); // 缝
  const L = 96, Wd = 24; // 砖长、宽（像素，1 像素 = 2.5 毫米）
  for (let row = -2; row < S / Wd + 4; row++) for (let k = -2; k < S / L + 4; k++) for (const vert of [0, 1]) {
    const x0 = k * L + (vert ? L / 2 : 0) + row * Wd, y0 = row * Wd + (vert ? -L / 2 + Wd : 0), w = vert ? Wd : L, h = vert ? L : Wd;
    const v = 92 + r() * 30, miss = r() < 0.02; g.fillStyle = miss ? '#6e6250' : `rgb(${v - 4},${v + 2},${v + 4})`;
    for (const [ox, oy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) { const xx = ((x0 % S) + S) % S + ox - (ox ? 0 : 0), yy = ((y0 % S) + S) % S + oy; g.fillRect(xx + 1.5, yy + 1.5, w - 3, h - 3); }
  }
  for (let k = 0; k < 60; k++) { g.fillStyle = 'rgba(70,96,58,0.35)'; g.fillRect(r() * S, r() * S, 2 + r() * 10, 2); } // 缝苔
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}

/** 院落地面贴图（一张 6 米见方）：压实的黄褐泥土，嵌大小块石、卵石，踩出来的深色印子，零星草屑青苔 */
function yardTexture(): THREE.CanvasTexture {
  const S = 768, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!; let sd = 77; const r = () => { sd = (sd * 9301 + 49297) % 233280; return sd / 233280; };
  g.fillStyle = '#76695a'; g.fillRect(0, 0, S, S);
  for (let k = 0; k < 14000; k++) { const v = (r() - 0.5) * 40; g.fillStyle = `rgba(${118 + v},${105 + v},${88 + v},0.55)`; g.fillRect(r() * S, r() * S, 2 + r() * 4, 2 + r() * 4); } // 土粒
  for (let k = 0; k < 30; k++) { const x = r() * S, y = r() * S, rr = 30 + r() * 90, gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, `rgba(${80 + r() * 20},${68 + r() * 15},${52},0.35)`); gr.addColorStop(1, 'rgba(80,68,52,0)'); g.fillStyle = gr; g.fillRect(x - rr, y - rr, 2 * rr, 2 * rr); } // 踩实发暗
  const stone = (x: number, y: number, rad: number) => { const v = 100 + r() * 40, n = 6 + Math.floor(r() * 4); g.fillStyle = `rgb(${v - 8},${v - 2},${v})`; g.beginPath(); for (let i = 0; i < n; i++) { const a = (i / n) * 6.283, rr = rad * (0.7 + r() * 0.4); i ? g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.closePath(); g.fill();
    g.strokeStyle = 'rgba(50,42,32,0.55)'; g.lineWidth = 2; g.stroke(); g.fillStyle = 'rgba(255,255,255,0.12)'; g.beginPath(); g.ellipse(x - rad * 0.2, y - rad * 0.25, rad * 0.4, rad * 0.25, 0, 0, 6.3); g.fill(); };
  for (let k = 0; k < 45; k++) stone(r() * S, r() * S, 14 + r() * 26); // 块石（约 10–30 厘米）
  for (let k = 0; k < 260; k++) stone(r() * S, r() * S, 3 + r() * 7); // 卵石、碎石
  for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(${80 + r() * 30},${100 + r() * 30},${55},0.35)`; g.beginPath(); g.ellipse(r() * S, r() * S, 6 + r() * 18, 4 + r() * 10, r() * 3, 0, 6.3); g.fill(); } // 草屑、苔
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}

/** opt.foundation：只打地基（主地图第一步，2026-12-05 用户："下天竺还不错，你先去大图上把下天竺的地基打一下"）——块石台基、石阶、溪岸压沿、石板桥、甬道踏步；不放殿、房、墙、经幢、树 */
export function createTianzhu(S: TzSpec, H: (x: number, z: number) => number, label?: (t: string, x: number, y: number, z: number) => void, opt: { foundation?: boolean; noYard?: boolean } = {}): THREE.Group {
  const FD = !!opt.foundation, YARD = !!S.yard && !opt.noYard;
  const F = tzFrame(S), { ground: G, waters } = tzGround(S, H);
  const root = new THREE.Group(); root.name = S.name;
  const M = xilingStone();
  const pmat = YARD ? new THREE.MeshStandardMaterial({ map: bigSlabTexture(), color: '#ffffff', roughness: 0.95, side: THREE.DoubleSide, userData: { envScale: 0.25 } }) : new THREE.MeshStandardMaterial({ map: pathTexture(), color: '#bdb39f', roughness: 0.95, side: THREE.DoubleSide });
  const stone = new THREE.MeshStandardMaterial({ color: '#8f8a7f', roughness: 0.95, userData: { envScale: 0.3 } });
  const rubbleMap = ((M.rubble as THREE.MeshStandardMaterial).map as THREE.Texture);
  /** 局部（中心 cx,cz，转角 th，宽 w × 深 d）范围内地面最低、最高 */
  const lohi = (cx: number, cz: number, th: number, w: number, d: number): [number, number] => { let lo = 1e9, hi = -1e9; const c = Math.cos(th), s = Math.sin(th); for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) { const u = (i / 6 - 0.5) * w, v = (j / 6 - 0.5) * d, y = G(cx + u * c + v * s, cz - u * s + v * c); lo = Math.min(lo, y); hi = Math.max(hi, y); } return [lo, hi]; };
  // 占地（世界转向矩形）：台阶不许穿
  type Rect = { cx: number; cz: number; th: number; hw: number; hd: number; self: string };
  const taken: Rect[] = [];
  const inRect = (r: Rect, x: number, z: number) => { const dx = x - r.cx, dz = z - r.cz, c = Math.cos(r.th), s = Math.sin(r.th), u = dx * c - dz * s, v = dx * s + dz * c; return Math.abs(u) < r.hw && Math.abs(v) < r.hd; };

  // ---- 殿：块石台基（台面按上坡）+ 殿 + 前后台阶 ----
  const halls = [...S.halls].sort((a, b) => a.s - b.s);
  const dims = halls.map((h) => { const ver = h.hall.veranda ?? 0, pad = h.pad ?? 0.8; return { PW: h.hall.width + 2 * ver + 2 * pad, PD: h.hall.depth + 2 * ver + 2 * pad }; });
  halls.forEach((h, i) => { const [cx, cz] = F.toW(h.s, 0); taken.push({ cx, cz, th: F.faceGate, hw: dims[i].PW / 2 + 0.2, hd: dims[i].PD / 2 + 0.2, self: h.name }); });
  S.houses.forEach((o) => { const [cx, cz] = F.toW(o.s, o.u), th = F.rot(-Math.sign(o.u) * F.r[0], -Math.sign(o.u) * F.r[1]); taken.push({ cx, cz, th, hw: o.w / 2 + 0.7, hd: o.d / 2 + 0.7, self: o.name }); });
  const feet: { front: number; back: number }[] = [];
  halls.forEach((h, i) => {
    const { PW, PD } = dims[i], [cx, cz] = F.toW(h.s, 0), th = F.faceGate;
    const [lo, hi] = lohi(cx, cz, th, PW, PD), floor = hi + 0.3;
    const g = new THREE.Group(); g.name = h.name; g.position.set(cx, 0, cz); g.rotation.y = th; root.add(g);
    rubbleWall(g, M, 0, 0, PW, PD, floor, lo - 0.5, `${h.name}台基`);
    if (!FD) { const hall = createHall(h.hall); hall.position.y = floor + 0.02; g.add(hall); }
    const toW = (u: number, v: number): P2 => [cx + u * Math.cos(th) + v * Math.sin(th), cz - u * Math.sin(th) + v * Math.cos(th)];
    const Gl = (u: number, v: number) => G(...toW(u, v)), blocked = (u: number, v: number) => { const [x, z] = toW(u, v); return taken.some((r) => r.self !== h.name && inRect(r, x, z)); };
    const w = h.stepW ?? Math.min(6, h.hall.width * 0.4);
    const foot = { front: h.s - PD / 2, back: h.s + PD / 2 };
    for (const sg of (S.noBackSteps ? [1] : [1, -1]) as (1 | -1)[]) { // +1 正面（朝山门），−1 背面
      let st = slopeSteps(w, floor - 0.02, 0, Gl, 0.16, 0.32, { start: [0, sg * (PD / 2 - 0.02)], dir: [0, sg], landingEvery: 14, landing: 1.2, blocked });
      if (!st && sg > 0) { st = slopeSteps(w, floor - 0.02, 0, Gl, 0.16, 0.32, { start: [0, sg * (PD / 2 - 0.02)], dir: [0, sg], landingEvery: 14, landing: 1.2, blocked: (u, v) => { const [x, z] = toW(u, v); return taken.some((r) => !r.self.endsWith('阶') && r.self !== h.name && inRect(r, x, z)); } }); console.warn(`[三天竺] ${h.name} 正面台阶撞上别的台阶，改成只避房子`); } // 12-05 上天竺：正面台阶一定要有（用户：最后两个殿都没有台阶上去）
      if (!st) { const free = slopeSteps(w, floor - 0.02, 0, Gl, 0.16, 0.32, { start: [0, sg * (PD / 2 - 0.02)], dir: [0, sg], landingEvery: 14, landing: 1.2 }); let who = ''; if (free) { free.computeBoundingBox(); const bb = free.boundingBox!; for (let v = bb.min.z; v <= bb.max.z; v += 0.3) for (const u of [-w / 2, 0, w / 2]) { const [x, z] = toW(u, v); const r = taken.find((t) => t.self !== h.name && inRect(t, x, z)); if (r && !who) who = `${r.self}@${v.toFixed(1)}`; } }
        (root.userData.noSteps ??= []).push({ hall: h.name, side: sg, floor: +floor.toFixed(2), front: +Gl(0, sg * (PD / 2 + 0.3)).toFixed(2), freeOk: !!free, who }); continue; }
      const m = new THREE.Mesh(st, M.slab); m.name = `${h.name}${sg > 0 ? '前' : '后'}石阶`; g.add(m);
      st.computeBoundingBox(); const bb = st.boundingBox!;
      if (sg > 0) foot.front = h.s - bb.max.z; else foot.back = h.s - bb.min.z;
      const [sx, sz] = toW((bb.min.x + bb.max.x) / 2, (bb.min.z + bb.max.z) / 2); taken.push({ cx: sx, cz: sz, th, hw: (bb.max.x - bb.min.x) / 2 + 0.3, hd: (bb.max.z - bb.min.z) / 2 + 0.3, self: `${h.name}阶` });
    }
    feet.push(foot);
    if (h.rail) { // 台基石栏：正面、两侧，台阶口断开（照上天竺大殿 1920 照片）
      const e = 0.35, hw = PW / 2 - e, fz = PD / 2 - e, bz = -PD / 2 + e, gap = w / 2 + 0.35;
      const rl = stoneRail([[[-gap, fz], [-hw, fz], [-hw, bz]], [[gap, fz], [hw, fz], [hw, bz]]], floor - 0.03);
      const m = new THREE.Mesh(rl, M.plain); m.name = `${h.name}台基石栏`; g.add(m);
    }
    label?.(h.label ?? h.name, cx, floor + (h.hall.storey1 + (h.hall.storey2 ?? 0) + h.hall.roofHeight) + 4, cz);
  });

  // ---- 配房、小店：块石台基 + 白墙硬山（做旧），正面朝中轴 ----
  S.houses.forEach((o, k) => {
    const [cx, cz] = F.toW(o.s, o.u), th = F.rot(-Math.sign(o.u) * F.r[0], -Math.sign(o.u) * F.r[1]);
    const [lo, hi] = lohi(cx, cz, th, o.w + 1, o.d + 1), floor = hi + 0.3;
    const g = new THREE.Group(); g.name = o.name; g.position.set(cx, 0, cz); g.rotation.y = th; root.add(g);
    rubbleWall(g, M, 0, 0, o.w + 1, o.d + 1, floor, lo - 0.4, `${o.name}台基`);
    const hs = createGableHouse({ width: o.w, depth: o.d, wallHeight: o.wallH ?? 3.6, roofHeight: 1.9, front: o.front ?? 'row', doors: Math.max(1, Math.round(o.w / 10)), back: S.yard ? 'windows2' : 'wall', /* 12-05 用户：下天竺侧面白房子背后也开两扇窗 */ base: 0, sink: 0, aged: 0.6, agedSeed: 30 + k, wallColor: '#d4ccb8' });
    if (!FD) { hs.position.y = floor + 0.02; g.add(hs); }
    const toW = (u: number, v: number): P2 => [cx + u * Math.cos(th) + v * Math.sin(th), cz - u * Math.sin(th) + v * Math.cos(th)];
    const st = slopeSteps(1.8, floor - 0.05, 0, (u, v) => G(...toW(u, v)), 0.16, 0.32, { start: [0, (o.d + 1) / 2 - 0.02], dir: [0, 1], blocked: (u, v) => { const [x, z] = toW(u, v); return taken.some((r) => r.self !== o.name && inRect(r, x, z)); } });
    if (st) { const m = new THREE.Mesh(st, M.slab); m.name = `${o.name}石阶`; g.add(m); }
    if (o.label !== false) label?.(o.name, cx, floor + 7, cz);
  });

  // ---- 水：块石池岸（内圈立面）+ 压沿（2.2 米宽一圈，顺地面）+ 石板桥 ----
  for (const w of waters) {
    const ring = (e: number): P2[] => { const out: P2[] = []; const C: P2[] = [[w.s0 - e, w.u0 - e], [w.s1 + e, w.u0 - e], [w.s1 + e, w.u1 + e], [w.s0 - e, w.u1 + e]];
      for (let i = 0; i < 4; i++) { const [a0, a1] = C[i], [b0, b1] = C[(i + 1) % 4], n = Math.max(1, Math.ceil(Math.hypot(b0 - a0, b1 - a1))); for (let k = 0; k < n; k++) out.push(F.toW(a0 + ((b0 - a0) * k) / n, a1 + ((b1 - a1) * k) / n)); }
      out.push(out[0]); return out; };
    const I = ring(0), O = ring(COPING), bot = w.y - 0.9, pos: number[] = [], top: number[] = [];
    const yi = I.map(([x, z]) => H(x, z) + 0.08), yo = O.map(([x, z]) => H(x, z) + 0.08);
    for (let i = 0; i + 1 < I.length; i++) {
      const a = I[i], b = I[i + 1], c = O[i + 1], d = O[i];
      pos.push(a[0], bot, a[1], b[0], bot, b[1], b[0], yi[i + 1], b[1], a[0], bot, a[1], b[0], yi[i + 1], b[1], a[0], yi[i], a[1]); // 池岸立面
      top.push(a[0], yi[i], a[1], b[0], yi[i + 1], b[1], c[0], yo[i + 1], c[1], a[0], yi[i], a[1], c[0], yo[i + 1], c[1], d[0], yo[i], d[1]); // 压沿
      top.push(d[0], yo[i], d[1], c[0], yo[i + 1], c[1], c[0], yo[i + 1] - 0.3, c[1], d[0], yo[i], d[1], c[0], yo[i + 1] - 0.3, c[1], d[0], yo[i] - 0.3, d[1]); // 压沿外口
    }
    const g1 = new THREE.BufferGeometry(); g1.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g1.computeVertexNormals(); wallUV(g1, bot, 3);
    root.add(Object.assign(new THREE.Mesh(g1, new THREE.MeshStandardMaterial({ map: rubbleMap, color: '#8f897d', roughness: 0.97, side: THREE.DoubleSide })), { name: `${w.name}池岸` }));
    const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(top, 3)); g2.computeVertexNormals();
    { const p = g2.getAttribute('position'), uv = new Float32Array(p.count * 2); for (let k = 0; k < p.count; k++) { uv[k * 2] = p.getX(k) / 2; uv[k * 2 + 1] = p.getZ(k) / 2 + p.getY(k) / 2; } g2.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); }
    root.add(Object.assign(new THREE.Mesh(g2, new THREE.MeshStandardMaterial({ map: ((M.slab as THREE.MeshStandardMaterial).map as THREE.Texture), color: '#a9a397', roughness: 0.95, side: THREE.DoubleSide })), { name: `${w.name}压沿` }));
    if (w.bridge && w.u0 < 0 && w.u1 > 0) { // 中轴上的石板桥：两头搭在压沿上
      const e0 = F.toW(w.s0 - COPING - 0.2, 0), e1 = F.toW(w.s1 + COPING + 0.2, 0), ty = Math.max(H(...e0), H(...e1)) + 0.33, L = w.s1 - w.s0 + 2 * COPING + 0.4, [mx, mz] = F.toW((w.s0 + w.s1) / 2, 0);
      const b = new THREE.Mesh(meterUV(new THREE.BoxGeometry(3.0, 0.4, L), 2), M.slab); b.position.set(mx, ty - 0.2, mz); b.rotation.y = F.rot(F.f[0], F.f[1]); b.name = `${w.name}石板桥`; root.add(b);
      for (const sg of [-1, 1]) { const q = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.45, L - 0.4), stone); q.position.set(mx + F.r[0] * sg * 1.3, ty + 0.2, mz + F.r[1] * sg * 1.3); q.rotation.y = b.rotation.y; q.name = `${w.name}桥栏`; root.add(q); }
    }
    if (w.lotus && !FD) { // 荷叶：桥两边各一片水面（避开中轴桥 2.5 米）
      const ss = (w.s0 + w.s1) / 2, hl = (w.s1 - w.s0) / 2 - 0.3;
      for (const [ua, ub] of (w.bridge && w.u0 < 0 && w.u1 > 0 ? [[w.u0 + 0.3, -2.5], [2.5, w.u1 - 0.3]] : [[w.u0 + 0.3, w.u1 - 0.3]])) {
        const [x, z] = F.toW(ss, (ua + ub) / 2); root.add(createLotus({ center: [x, z], rot: F.rot(F.f[0], F.f[1]), halfL: (ub - ua) / 2, halfW: hl, y: w.y, cover: w.lotus, seed: 11 + Math.abs(Math.round(ua)) * 7 })); }
    }
    label?.(w.name, ...((): [number, number, number] => { const [x, z] = F.toW((w.s0 + w.s1) / 2, w.u1 - 3); return [x, w.y + 5, z]; })());
  }

  // ---- 中轴甬道：殿与殿之间，缓处路带贴地、陡处顺坡踏步；水上断开（走桥） ----
  { const cuts: [number, number][] = [];
    feet.forEach((f) => cuts.push([f.front, f.back]));
    for (const w of waters) if (w.u0 < 2 && w.u1 > -2) cuts.push([w.s0 - COPING - 0.3, w.s1 + COPING + 0.3]);
    cuts.sort((a, b) => a[0] - b[0]);
    const segs: [number, number][] = []; let cur = S.path.s0;
    for (const [a, b] of cuts) { if (a - 0.1 > cur + 0.6) segs.push([cur, a - 0.1]); cur = Math.max(cur, b + 0.1); }
    if (S.path.s1 > cur + 0.6) segs.push([cur, S.path.s1]);
    const ribbons: THREE.BufferGeometry[] = [], ramps: THREE.BufferGeometry[] = [];
    for (const [a, b] of segs) {
      // 按 4 米一小段看坡：连续的缓段铺路带，陡段（> 10%）做踏步
      const n = Math.max(1, Math.round((b - a) / 4)), L = (b - a) / n; let runStart = a, runSteep: boolean | null = null;
      const flush = (s0: number, s1: number, steep: boolean) => { if (s1 - s0 < 0.3) return; if (steep) { const r = rampSteps(F.toW(s0, 0), F.toW(s1, 0), S.path.w, G); if (r) ramps.push(r); } else ribbons.push(pavedRibbon([F.toW(s0, 0), F.toW(s1, 0)], S.path.w, G, 0.07, 0).surface); };
      for (let k = 0; k < n; k++) { const s0 = a + k * L, s1 = s0 + L, steep = s0 >= S.wall.s0 && Math.abs(G(...F.toW(s1, 0)) - G(...F.toW(s0, 0))) / L > 0.1; /* 寺墙外的门前路一律贴地铺，不出踏步（12-05 中天竺：门前路接香道处踏步顶冒出香道） */
        if (runSteep === null) runSteep = steep; else if (steep !== runSteep) { flush(runStart, s0 - (runSteep ? 0 : 0.05), runSteep); runStart = s0 + (runSteep ? 0.05 : 0); runSteep = steep; } }
      flush(runStart, b, !!runSteep);
    }
    if (ribbons.length) root.add(Object.assign(new THREE.Mesh(mergeGeometries(ribbons.map((q) => (q.index ? q.toNonIndexed() : q))), pmat), { name: '中轴甬道' }));
    if (ramps.length) root.add(Object.assign(new THREE.Mesh(mergeGeometries(ramps), M.slab), { name: '中轴顺坡踏步' })); }

  // ---- 院落地面（S.yard）：泥土夹块石（贴地网格，离地 3 厘米）；殿前石板一小片（离地 9 厘米，压在甬道 7 厘米上）；配殿踏步石；墙根草 ----
  if (YARD && !FD) {
    const W = S.wall, s0 = W.s0 + 0.6, s1 = W.s1 - 0.6, u0 = -W.u + 0.6, u1 = W.u - 0.6, N = Math.ceil((s1 - s0) / 0.5), M2 = Math.ceil((u1 - u0) / 0.5);
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let i = 0; i <= N; i++) for (let j = 0; j <= M2; j++) { const s = s0 + ((s1 - s0) * i) / N, u = u0 + ((u1 - u0) * j) / M2, [x, z] = F.toW(s, u); pos.push(x, G(x, z) + 0.03, z); uv.push(x / 6, z / 6); }
    for (let i = 0; i < N; i++) for (let j = 0; j < M2; j++) { const a = i * (M2 + 1) + j, b = a + 1, c = a + M2 + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
    const yg = new THREE.BufferGeometry(); yg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); yg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); yg.setIndex(idx); yg.computeVertexNormals();
    { const n = yg.getAttribute('normal'); let up = 0; for (let k = 0; k < n.count; k++) up += n.getY(k); if (up < 0) { const ix = yg.getIndex()!; for (let k = 0; k < ix.count; k += 3) { const t = ix.getX(k + 1); ix.setX(k + 1, ix.getX(k + 2)); ix.setX(k + 2, t); } yg.computeVertexNormals(); } }
    root.add(Object.assign(new THREE.Mesh(yg, new THREE.MeshStandardMaterial({ map: yardTexture(), roughness: 1, userData: { envScale: 0.2 } })), { name: '院落地面（泥土夹块石）', receiveShadow: true }));
    // 细砖地（12-05 用户："泥路太多了……多铺一些细的砖头地面（注意是小砖）"）：每两座殿之间的院子中间铺青砖人字纹（离地 5 厘米，夹在泥地 3 厘米和甬道 7 厘米之间），墙根、配殿脚下留泥土夹石
    { const bz: THREE.BufferGeometry[] = [], uw = S.brickU ?? Math.min(W.u - 5, 12);
      const zones: [number, number][] = []; for (let i = 0; i + 1 < halls.length; i++) zones.push([feet[i].back + 0.6, feet[i + 1].front - 0.6]);
      if (halls.length) zones.push([feet[halls.length - 1].back + 0.6, W.s1 - 4]);
      for (const [a, b] of zones) { if (b - a < 2) continue; const n = Math.ceil((b - a) / 0.5), m = Math.ceil((2 * uw) / 0.5), pp: number[] = [], uu: number[] = [], ii: number[] = [];
        for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const s = a + ((b - a) * i) / n, u = -uw + (2 * uw * j) / m, [x, z] = F.toW(s, u); pp.push(x, G(x, z) + 0.05, z); uu.push(u / 1.2, s / 1.2); }
        for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const p0 = i * (m + 1) + j, p1 = p0 + 1, p2 = p0 + m + 1, p3 = p2 + 1; ii.push(p0, p2, p1, p1, p2, p3); }
        const gq = new THREE.BufferGeometry(); gq.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)); gq.setAttribute('uv', new THREE.Float32BufferAttribute(uu, 2)); gq.setIndex(ii); gq.computeVertexNormals();
        { const nn = gq.getAttribute('normal'); let up = 0; for (let k = 0; k < nn.count; k++) up += nn.getY(k); if (up < 0) { const ix = gq.getIndex()!; for (let k = 0; k < ix.count; k += 3) { const t = ix.getX(k + 1); ix.setX(k + 1, ix.getX(k + 2)); ix.setX(k + 2, t); } gq.computeVertexNormals(); } }
        bz.push(gq.toNonIndexed()); }
      if (bz.length) root.add(Object.assign(new THREE.Mesh(mergeGeometries(bz), new THREE.MeshStandardMaterial({ map: smallBrickTexture(), roughness: 0.95, userData: { envScale: 0.2 } })), { name: '院子青砖地（人字纹）', receiveShadow: true })); }
    // 殿前石板：每座殿正面台阶脚往外 3 米、宽 = 台阶宽 + 1.6
    const slab = new THREE.MeshStandardMaterial({ map: bigSlabTexture(), color: '#ffffff', roughness: 0.95, side: THREE.DoubleSide });
    const pads: THREE.BufferGeometry[] = [];
    halls.forEach((h, i) => { const f = feet[i].front; if (f < W.s0 + 1) return; pads.push(pavedRibbon([F.toW(Math.max(W.s0 + 0.8, f - 3), 0), F.toW(f - 0.05, 0)], (h.stepW ?? 4) + 1.6, G, 0.09, 0).surface); });
    if (pads.length) root.add(Object.assign(new THREE.Mesh(mergeGeometries(pads.map((q) => (q.index ? q.toNonIndexed() : q))), slab), { name: '殿前石板' }));
    // 踏步石：甬道边到配殿门前（配房正面朝中轴，门口在 u = ±(|u| − d/2 − 0.5)）
    const st: THREE.BufferGeometry[] = []; let sd = 53; const r = () => { sd = (sd * 9301 + 49297) % 233280; return sd / 233280; };
    S.houses.forEach((o) => { const sg = Math.sign(o.u), ua = sg * (S.path.w / 2 + 0.6), ub = sg * (Math.abs(o.u) - (o.d + 1) / 2 - 2.0);
      for (let u = ua; Math.abs(u) < Math.abs(ub); u += sg * (0.75 + r() * 0.2)) { const sc = o.s + (r() - 0.5) * 0.3, [x, z] = F.toW(sc, u), b = new THREE.BoxGeometry(0.55 + r() * 0.2, 0.14, 0.42 + r() * 0.15); b.rotateY(F.faceGate + (r() - 0.5) * 0.3); b.translate(x, G(x, z) + 0.02 + (st.length % 2) * 0.003, z); st.push(meterUV(b, 2).toNonIndexed()); } });
    if (st.length) root.add(Object.assign(new THREE.Mesh(mergeGeometries(st), M.slab), { name: '踏步石' }));
    // 墙根、角落草（离墙 0.5–2.5 米多，院中零星）
    const tuft = createGrassTufts({ box: { x0: 0, x1: 1, z0: 0, z1: 1 }, count: 1, weight: () => 1, height: () => 0 });
    const mats: THREE.Matrix4[] = [], q = new THREE.Quaternion(), upv = new THREE.Vector3(0, 1, 0);
    for (let k = 0; k < 2600; k++) { const s = s0 + r() * (s1 - s0), u = u0 + r() * (u1 - u0), dw = Math.min(s - s0, s1 - s, u - u0, u1 - u); const p = dw < 2.5 ? 0.6 : Math.abs(u) < S.path.w / 2 + 0.3 ? 0.02 : 0.05; if (r() > p) continue;
      const [x, z] = F.toW(s, u); if (taken.some((t) => inRect(t, x, z))) continue; const sc = 0.2 + r() * 0.3; mats.push(new THREE.Matrix4().compose(new THREE.Vector3(x, G(x, z) + 0.03, z), q.setFromAxisAngle(upv, r() * 6.3), new THREE.Vector3(sc, sc * (0.8 + r() * 0.6), sc))); }
    const im = new THREE.InstancedMesh(tuft.geometry, tuft.material, mats.length); mats.forEach((m4, k) => im.setMatrixAt(k, m4)); im.computeBoundingSphere(); im.name = '院落杂草'; root.add(im);
  }

  // ---- 杏黄寺墙：前墙骑在山门上（墙头插进山门两山 1 米（门洞端头的小件会和山墙内外皮碰成同面，插深一点藏进殿里）） ----
  if (!FD) { const W = S.wall, gate = halls.find((h) => Math.abs(h.s - W.s0) < 0.5);
    const ring: P2[] = [F.toW(W.s0, -W.u), F.toW(W.s1, -W.u), F.toW(W.s1, W.u), F.toW(W.s0, W.u), F.toW(W.s0, -W.u)];
    const half = gate ? gate.hall.width / 2 + (gate.hall.veranda ?? 0) - (W.inset ?? 1.0) : 2; /* 墙头插进山门多深：各寺山门不同，插的地方要避开山门里面的墙（上天竺 1.3） */
    const WG = (x: number, z: number) => Math.min(G(x, z), G(x + 2, z), G(x - 2, z), G(x, z + 2), G(x, z - 2));
    const wl = createGardenWall({ path: ring, height: 3.4, thick: 0.45, color: W.color, aged: 0.4, gates: [{ a: F.toW(W.s0, half), b: F.toW(W.s0, -half), opening: !!gate }] /* 山门殿当门：墙只断开，不另做门头（门头山面会从山门山墙里戳出来） */, footAtMin: true, band: !W.noBand }, WG);
    wl.name = '寺墙'; root.add(wl); }

  // ---- 经幢、香炉、石座、树 ----
  const pst = new THREE.MeshStandardMaterial({ color: '#6a665d', roughness: 0.95, userData: { envScale: 0.3 } });
  if (!FD) for (const [s, u] of S.pillars ?? []) { const [x, z] = F.toW(s, u), t = dharani(5.2, pst); t.scale.setScalar(0.62); t.position.set(x, G(x, z) - 0.05, z); t.name = '经幢'; root.add(t); }
  if (!FD) for (const [s, u] of S.censers ?? []) { const [x, z] = F.toW(s, u), c = censer(); c.position.set(x, G(x, z) - 0.05, z); c.name = '铜香炉'; root.add(c); }
  if (!FD) for (const [s, u] of S.plinthStones ?? []) { const [x, z] = F.toW(s, u), b = new THREE.Mesh(meterUV(new THREE.BoxGeometry(1.4, 1.9, 1.4), 2), M.slab); b.position.set(x, G(x, z) + 0.7, z); b.rotation.y = F.faceGate; b.name = '方石座'; root.add(b);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.22, 1.7), pst); cap.position.set(x, G(x, z) + 1.76, z); cap.rotation.y = F.faceGate; cap.name = '方石座顶'; root.add(cap); }
  if (!FD) S.trees.forEach(([s, u, k, sc], i) => { const [x, z] = F.toW(s, u); root.add(treeAt(k, 400 + i * 7, sc, x, z, G(x, z))); });
  for (const [t, s, u, up] of S.notes ?? []) { const [x, z] = F.toW(s, u); label?.(t, x, G(x, z) + up, z); }

  root.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  root.userData.ground = G; root.userData.waters = waters; root.userData.grade = tzGround(S, H).stat;
  return root;
}

// ======================= 三座寺的数据 =======================
const yellow = '#c9a050';
const norm = (x: number, z: number): P2 => { const l = Math.hypot(x, z); return [x / l, z / l]; };

/** 下天竺法镜寺：光绪八年（1882）重建后的中等寺。门前葛洪川 + 石板桥；天王殿（兼山门）→ 正殿（单檐歇山、殿前经幢、古树，照二我轩「三天竺」）→ 后殿 */
export const TZ_XIA: TzSpec = {
  name: '下天竺法镜寺', origin: [-4486, 2423], dir: norm(-0.661, -0.751),
  halls: [
    { name: '天王殿', label: '天王殿（山门）', s: 0, stepW: 4, hall: { width: 17, depth: 9, bays: 5, storeys: 1, storey1: 4.6, roofOver: 1.1, roofHeight: 3.0, lift: 0.85, front: 'lattice', back: 'lattice', frontBays: ['wall', 'kanchuang', 'gate', 'kanchuang', 'wall'], backBays: ['wall', 'wall', 'gate', 'wall', 'wall'], wallColor: yellow, plaque: '法鏡寺', aged: 0.4, agedSeed: 61 } },
    { name: '正殿', label: '正殿（圆通殿）', s: 40, stepW: 5, hall: { width: 19, depth: 13, bays: 5, storeys: 1, storey1: 5.4, roofOver: 1.3, roofHeight: 4.2, lift: 1.0, front: 'lattice', back: 'wall', frontBays: ['kanchuang', 'geshan', 'geshan', 'geshan', 'kanchuang'], backBays: ['wall', 'wall', 'geshan', 'wall', 'wall'], wallColor: yellow, aged: 0.4, agedSeed: 63 } },
    { name: '后殿', s: 74, stepW: 3.6, hall: { width: 14, depth: 9, bays: 3, storeys: 1, storey1: 4.4, roofOver: 1.0, roofHeight: 3.0, lift: 0.8, front: 'lattice', back: 'wall', frontBays: ['kanchuang', 'geshan', 'kanchuang'], backBays: ['wall', 'wall', 'wall'], wallColor: yellow, aged: 0.45, agedSeed: 65 } },
  ],
  houses: [
    { name: '东配房', s: 22, u: 16, w: 12, d: 7 }, { name: '西配房', s: 22, u: -16, w: 12, d: 7 },
    { name: '伽蓝殿', s: 58, u: 15, w: 10, d: 7, front: 'doorWindows' }, { name: '祖师殿', s: 58, u: -15, w: 10, d: 7, front: 'doorWindows' },
  ],
  waters: [{ name: '葛洪川', s0: -13.2, s1: -9.6, u0: -34, u1: 34, bridge: true }],
  wall: { s0: 0, s1: 85, u: 22, color: '#d6a449' },
  path: { s0: -24.3, s1: 82, w: 2 }, yard: true, // 12-05 用户："下天竺前面的那条石头路要和天竺路相交""只要延伸到天竺路就好"——门前路收在香道中线（s≈−24）下面，不伸出香道
  pillars: [[29, -4.5]],
  trees: [[31, 9.5, 'big', 1.7], [-20, 14, 'broad', 1.2], [-21, -18, 'big', 1.3], [10, 9, 'mid', 0.9], [10, -9, 'mid', 0.9], [92, 8, 'tall', 1.2], [95, -12, 'big', 1.3], [50, 28, 'tall', 1.1], [20, -30, 'broad', 1.1], [70, -28, 'tall', 1.2]],
  notes: [['三生石（寺后莲花峰坡上，约 180 米）', 120, -60, 26]],
};
// 中天竺：2026-12-05 用户（"我们还有usage，你再建模一下中天竺"）；上天竺 2026-12-05 用户："再做上天竺建模吧"。
const plank = '#5b4636'; // 前殿正面竖拼木板壁（照 1911，深褐）[推测色]
/** 中天竺法净寺：光绪十八年（1892）重修。前殿（木板壁、拱门，照 1911）→ 金莲池 → 大殿（重檐、前廊敞开、殿前铜香炉和两座方石座，照 1920）→ 后殿 */
export const TZ_ZHONG: TzSpec = {
  name: '中天竺法净寺', origin: [-4777, 2790], dir: norm(0.196, -0.981),
  halls: [
    { name: '前殿', label: '前殿（天王殿）', s: 0, stepW: 4, hall: { width: 17, depth: 9, bays: 5, storeys: 1, storey1: 4.8, roofOver: 1.1, roofHeight: 2.6, lift: 0.6, front: 'lattice', back: 'lattice', frontBays: ['wall', 'kanchuang', 'gate', 'kanchuang', 'wall'], backBays: ['wall', 'wall', 'gate', 'wall', 'wall'], wallColor: plank, plaque: '法淨寺', aged: 0.35, agedSeed: 71 } },
    { name: '大殿', s: 52, stepW: 5, hall: { width: 17, depth: 13, bays: 5, storeys: 2, storey1: 5.2, storey2: 2.6, upperInset: 1.6, skirtOver: 1.5, veranda: 2.4, roofOver: 1.5, roofHeight: 3.8, lift: 1.0, front: 'lattice', back: 'wall', frontBays: ['kanchuang', 'geshan', 'geshan', 'geshan', 'kanchuang'], backBays: ['wall', 'wall', 'geshan', 'wall', 'wall'], wallColor: yellow, woodColor: '#6b5f52', aged: 0.4, agedSeed: 73 } },
    { name: '后殿', s: 88, stepW: 4, hall: { width: 16, depth: 10, bays: 5, storeys: 1, storey1: 4.6, roofOver: 1.1, roofHeight: 3.2, lift: 0.85, front: 'lattice', back: 'wall', frontBays: ['kanchuang', 'geshan', 'geshan', 'geshan', 'kanchuang'], backBays: ['wall', 'wall', 'wall', 'wall', 'wall'], wallColor: yellow, aged: 0.45, agedSeed: 75 } },
  ],
  houses: [
    { name: '地藏殿', s: 25, u: 18, w: 14, d: 7, front: 'doorWindows' }, { name: '摩利支天殿', s: 25, u: -18, w: 14, d: 7, front: 'doorWindows' },
    { name: '东配房', s: 70, u: 18, w: 13, d: 7 }, { name: '西配房', s: 70, u: -18, w: 13, d: 7 },
  ],
  waters: [{ name: '金莲池', s0: 19, s1: 26, u0: -7.5, u1: 7.5, bridge: true }],
  wall: { s0: 0, s1: 100, u: 25, color: '#d6a449' },
  path: { s0: -52.4, s1: 98, w: 3 }, // 12-05：门前石板路往南接到天竺香道；中轴线和香道中线交在 s = −52.9（用户："注意中天竺的路和天竺路相连"），收在香道下面
  // 12-05 新方案（用户："中天竺为什么这么陡……我去过没有这么大的落差"→"西边可以抬高一点点，墙外用缓缓的坡，估计25米还是不够"）：DEM 在楼、树密的地方扣不干净、夸大了坡；
  // 整座寺一个缓坡平面（山门 62.5、每米升 2.5%，后殿约 64.7），西条只高 0.8 米，墙外 45 米缓坡接回
  plane: { y0: 62.5, slope: 0.025, westU: -12, westUp: 0.8, R: 60 }, yard: true, brickU: 16, // 12-05 用户："中天竺院落外的这个突兀的地势台阶去掉，可以更缓一点。另外院内的泥路和铺砖呢"——墙外 60 米接回；院子铺小青砖、泥土夹石
  censers: [[33.5, 0]], plinthStones: [[34, 5.2], [34, -5.2]],
  trees: [[-8, 10, 'big', 1.4], [-9, -11, 'broad', 1.3], [40, 13, 'mid', 1.0], [40, -13, 'mid', 1.0], [104, 10, 'tall', 1.3], [108, -14, 'big', 1.3], [60, 32, 'tall', 1.2], [30, -33, 'broad', 1.2], [-14, 30, 'big', 1.2]],
};

/** 上天竺法喜寺：同治三年（1864）复旧观。山门（"法喜寺"）→ 门前广场（大树一对、经幢，照 1926）→ 天王殿 → 圆通大殿（重檐、高石台石栏，照 1920）→ 第二殿（"慈航普渡"，照 1908–1911）→ 大悲阁（两层，Fitch） */
export const TZ_SHANG: TzSpec = {
  // 12-05 核对（用户给今天地图）：寺里两条长路从西北斜到东南，殿夹在中间排成一列，中轴西北—东南、山门在东南头；OSM 大殿 (−5491, 3524)、(−5520, 3474)、(−5552, 3417)、(−5585, 3353) 都在这条线上。
  // 东门 (−5376, 3536) 只是从梅灵北路拐进来的入口，进门沿寺南边的路往西走到东南头山门（上一轮误改成从东门往西爬，已改回）
  name: '上天竺法喜寺', origin: [-5497, 3548], dir: norm(-0.406, -0.914),
  halls: [
    { name: '山门', s: 0, stepW: 3.6, hall: { width: 12, depth: 7, bays: 3, storeys: 1, storey1: 4.8, roofOver: 1.1, roofHeight: 2.8, lift: 0.9, front: 'lattice', back: 'lattice', frontBays: ['wall', 'gate', 'wall'], backBays: ['wall', 'gate', 'wall'], wallColor: yellow, plaque: '法喜寺', aged: 0.4, agedSeed: 81 } },
    { name: '天王殿', s: 75, stepW: 5, hall: { width: 25, depth: 12, bays: 5, storeys: 1, storey1: 5.6, roofOver: 1.4, roofHeight: 4.4, lift: 1.0, front: 'lattice', back: 'lattice', frontBays: ['wall', 'kanchuang', 'gate', 'kanchuang', 'wall'], backBays: ['wall', 'wall', 'gate', 'wall', 'wall'], wallColor: yellow, aged: 0.4, agedSeed: 83 } },
    { name: '圆通大殿', label: '圆通大殿（重檐、石台石栏）', s: 138, stepW: 7, rail: true, pad: 1.4, hall: { width: 24, depth: 18, bays: 5, storeys: 2, storey1: 6.4, storey2: 3.4, upperInset: 2.0, skirtOver: 1.7, roofOver: 1.7, roofHeight: 4.4, lift: 1.1, front: 'lattice', back: 'wall', frontBays: ['kanchuang', 'geshan', 'geshan', 'geshan', 'kanchuang'], backBays: ['wall', 'wall', 'geshan', 'wall', 'wall'], wallColor: yellow, aged: 0.35, agedSeed: 85 } },
    { name: '第二殿', label: '第二殿（慈航普渡）', s: 176, stepW: 5, hall: { width: 23, depth: 13, bays: 7, storeys: 1, storey1: 5.2, roofOver: 1.4, roofHeight: 4.0, lift: 1.0, front: 'lattice', back: 'wall', frontBays: ['kanchuang', 'geshan', 'geshan', 'geshan', 'geshan', 'geshan', 'kanchuang'], backBays: ['wall', 'wall', 'wall', 'geshan', 'wall', 'wall', 'wall'], wallColor: yellow, plaque: '慈航普渡', aged: 0.4, agedSeed: 87 } },
    { name: '大悲阁', label: '大悲阁（两层）', s: 212, stepW: 4, hall: { width: 20, depth: 12, bays: 5, storeys: 2, storey1: 4.8, storey2: 3.8, upperInset: 1.0, skirtOver: 1.3, roofOver: 1.4, roofHeight: 3.4, lift: 0.95, front: 'lattice', back: 'wall', frontBays: ['kanchuang', 'geshan', 'geshan', 'geshan', 'kanchuang'], backBays: ['wall', 'wall', 'wall', 'wall', 'wall'], wallColor: yellow, aged: 0.4, agedSeed: 89 } },
  ],
  houses: [
    { name: '香烛店', s: 30, u: 13, w: 8, d: 5, wallH: 3.0, front: 'door' }, { name: '茶点店', s: 30, u: -13, w: 8, d: 5, wallH: 3.0, front: 'door' },
    { name: '东配房', s: 104, u: 21, w: 24, d: 8 }, { name: '西配房', s: 104, u: -21, w: 24, d: 8 },
    { name: '客堂', s: 160, u: 21, w: 18, d: 8 }, { name: '斋堂', s: 160, u: -21, w: 18, d: 8 },
    { name: '白云堂', s: 200, u: 21, w: 13, d: 8, front: 'doorWindows' },
  ],
  waters: [],
  wall: { s0: 0, s1: 226, u: 28, color: '#d6a449', inset: 1.3 },
  path: { s0: -15.5, s1: 222, w: 2.4 }, // 12-05：门前路头伸进香道末端下面 1 米多（香道终点在 s ≈ −14.3、中轴上），两条路接上（用户："注意上天竺的门前石头路和天竺路衔接"）
  // 12-05 用户："上天竺应该细砖和泥路，我是说院内，最好细砖比较多""最后两个殿都没有台阶上去。你把地势稍微降一下下，或者合理铺设台阶"——
  // 横向整平、纵向顺山势的缓坡面（每横排原地形平均、沿中轴 50 米滑动平均、再降 0.5 米；先试的五层台地层间高差 6–10 米成陡坎，弃用）；殿只出前台阶；院子大半铺小青砖
  profile: { smooth: 25, drop: 0.5, R: 40 }, noBackSteps: true, yard: true, brickU: 20,
  pillars: [[60, 7.5]],
  trees: [[62, 10, 'big', 1.6], [62, -10, 'big', 1.6], [12, 9, 'broad', 1.0], [12, -9, 'broad', 1.0], [-10, 14, 'big', 1.3], [-12, -16, 'tall', 1.3], [122, 13, 'mid', 1.0], [122, -13, 'mid', 1.0], [195, -14, 'tall', 1.0], [232, 6, 'tall', 1.3], [236, -18, 'big', 1.4], [150, 38, 'tall', 1.2], [90, -40, 'broad', 1.3]],
  notes: [['肃仪亭、御书楼位置不明，没做', 190, -40, 22]],
};
