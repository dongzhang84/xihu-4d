import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHall } from '../generators/hall';
import { agedWallTexture, wallUV, gableCap } from '../generators/gardenWall';
import { tileTexture } from '../generators/pavilion';
import { buildSpeciesTree, speciesLeafTexture, bambooCulmTexture, type Species } from '../generators/speciesTree';
const SPECIES_NAME: Record<Species, string> = { pine: '马尾松', kuzhu: '苦槠', sweetgum: '枫香', camphor: '樟树', bamboo: '毛竹' };
import { barkMaterial, createLeafMaterial } from '../scene/vegetation';
import { stoneSlabTexture, meterUV } from './siteKit';
import { xilingStone, rubbleWall, type XilingStone } from './xiling';

/**
 * 韬光寺（约 1915）设计稿 1（2026-12-04）。用户："开始调查韬光寺，调研。结束后update research，并开始建模。"考据 docs/research/韬光寺.md。
 * 依据：二我轩照片（Bristol HPC Ar01-045，约 1908–1910：竹林里一段笔直的陡石阶，通到一座三间小门屋，白墙、木板中间、圆拱门、横匾、两坡瓦顶）、
 * 1916《西湖最新图》（"韜光觀海"：树丛里一座两层楼）、1922 Fitch 导游书（寺里金莲池，寺后顺坡往上炼丹亭、小池、丹崖宝洞）。
 *
 * 坐标：主地图世界坐标（x 东、z 南）。寺在一个朝东的山坳里，坐西朝东，中轴沿 −x 往上。本地 s = 从寺门往西（上坡）的距离，t = 往南。
 * 从下往上：韬光径（OSM way 51714161，竹林里的条石石阶）→ 寺门 → 大殿（法安堂 [推测]）、北边金莲池小院、南边僧房 → 观海楼（底层吕纯阳殿）
 * → 寺后炼丹台和观海亭 → 小池 → 丹崖宝洞（岩壁）。
 * 地形不挖（用户的规矩）：每层台地取占地里最高的地面，低的几边毛石台帮、条石压顶。小池都是石砌高出地面的池子。
 * 布局、尺寸都是推测（只有寺门有照片）。
 */
type HFn = (x: number, z: number) => number;
type Label = (t: string, x: number, y: number, z: number) => void;

export const TG_O = { x: -5306, z: 1795 }; // 寺门中心（坳底）
export const tgWorld = (s: number, t: number): [number, number] => [TG_O.x - s, TG_O.z + t];

/** 台地（本地 s、t 范围）。level = 占地里最高的地面（只垫不挖） */
interface Pad { name: string; s0: number; s1: number; t0: number; t1: number }
export const TG_PADS: Pad[] = [
  { name: '寺门台', s0: -1.5, s1: 5, t0: -6, t1: 6 },
  { name: '大殿台', s0: 12.7, s1: 22, t0: -8.5, t1: 7 }, // 前沿往里收 0.7：寺门到大殿 5 米高差要 8.5 米长的石阶
  { name: '金莲池院', s0: 13, s1: 22, t0: -21.3, t1: -12.8 }, // 和大殿台之间留 4.3 米（两边台帮各 1.1 米），中间走上观海楼的石阶
  { name: '僧房台', s0: 14, s1: 21, t0: 9.6, t1: 19.6 }, // 北边台帮离大殿台南边台帮 > 0.1 米（不叠面）
  { name: '观海楼台', s0: 33, s1: 42, t0: -8.5, t1: 7 },
  { name: '炼丹台', s0: 55, s1: 61, t0: -3, t1: 3 },
];
const padRect = (p: Pad) => { const [xa, za] = tgWorld(p.s1, p.t0), [xb, zb] = tgWorld(p.s0, p.t1); return { x0: xa, x1: xb, z0: za, z1: zb }; };
const inPad = (p: Pad, x: number, z: number) => { const r = padRect(p); return x >= r.x0 - 1e-6 && x <= r.x1 + 1e-6 && z >= r.z0 - 1e-6 && z <= r.z1 + 1e-6; };

export function tgLevels(H: HFn): number[] {
  return TG_PADS.map((p) => { const r = padRect(p); let hi = -Infinity; for (let x = r.x0; x <= r.x1 + 1e-6; x += 0.5) for (let z = r.z0; z <= r.z1 + 1e-6; z += 0.5) hi = Math.max(hi, H(x, z)); return Math.round(hi * 100) / 100; });
}
/** 地面：台地里是台面，别处原地形 */
export function taoguangGround(H: HFn): HFn {
  const L = tgLevels(H);
  return (x, z) => { let y = H(x, z); TG_PADS.forEach((p, i) => { if (inPad(p, x, z)) y = Math.max(y, L[i]); }); return y; };
}

/** 韬光径：OSM way 51714161 从下往上，最后一段直上寺门（照片：笔直的陡阶） */
export const TG_PATH: [number, number][] = [
  [-5127, 1952], [-5134, 1912], [-5138, 1877], [-5160, 1848], [-5192, 1815], [-5241, 1793], [-5272, 1795], [-5306 + 0.9, 1795], // 末级伸进寺门台 0.6 米
];

/** 石阶面高（沿路每一点）：路面不低于地面，也不低于"台地边往外每米降 0.62"的斜面（这样走到台地跟前会一级级爬上台面，不撞墙） */
function stepGround(G: HFn, L: number[], only?: number[]): HFn {
  return (x, z) => {
    let y = G(x, z);
    let inside = -Infinity;
    TG_PADS.forEach((p, i) => {
      const r = padRect(p), dx = Math.max(r.x0 - x, 0, x - r.x1), dz = Math.max(r.z0 - z, 0, z - r.z1);
      if (dx === 0 && dz === 0) inside = Math.max(inside, L[i] - 0.04); // 台面里：起步一级埋在铺地下 3 厘米，下一级（+0.19）正好跨过压顶（台面 + 0.15）
      else if (!only || only.includes(i)) { // 只认这段石阶起止所在的台地（顺着别的台地边走时不被它的斜坡抬起来）
        const d = Math.hypot(dx, dz);
        // （原来这里还有一条“台边往外每米降 0.62”的斜坡；顺着台边走的石阶会被它整段抬起，改由 stepRibbon 里从终点往回推来保证爬得上）
        if (d < 1.2) y = Math.max(y, L[i] + 0.22); // 台帮顶上（压顶面 = 台面 + 0.2）：踏面要跨过压顶，高出 5 厘米
      }
    });
    return inside > -Infinity ? inside : y;
  };
}

/**
 * 顺路的条石石阶（一条带子，按路的走向弯）：踏面水平，每级高 ≤ 0.19、深 ≥ 0.29；平处一级拉长；踏面比地面高 3–8 厘米、
 * 两侧和前面的踢面往下埋到这一级底下最低的地面下 0.3。相邻两级共边（不叠面）。返回几何（UV 按米）。
 */
function stepRibbon(pts: [number, number][], w: number, Y: HFn, Gr: HFn, Gp: HFn): { top: THREE.BufferGeometry; side: THREE.BufferGeometry; lift: number[]; endOver: number; walls: number } {
  // 路线按 0.1 米重采样（拐角用短圆弧抹圆）
  const P: [number, number][] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.1));
    for (let k = 0; k < n; k++) P.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
  }
  P.push(pts[pts.length - 1]);
  for (let it = 0; it < 30; it++) for (let i = 1; i < P.length - 1; i++) P[i] = [(P[i - 1][0] + 2 * P[i][0] + P[i + 1][0]) / 4, (P[i - 1][1] + 2 * P[i][1] + P[i + 1][1]) / 4];
  const nrm = (i: number) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
  const gw = (i: number) => { const [nx, nz] = nrm(i), [x, z] = P[i]; return Math.max(Y(x, z), Y(x + nx * w / 2, z + nz * w / 2), Y(x - nx * w / 2, z - nz * w / 2)); };
  // 往下埋到真地面（不是踏面那条斜坡）：台帮前这一段就是实砌的踏道，两侧毛石一直砌到地
  const gl = (i: number) => { const [nx, nz] = nrm(i), [x, z] = P[i]; return Math.min(Gr(x, z), Gr(x + nx * w / 2, z + nz * w / 2), Gr(x - nx * w / 2, z - nz * w / 2)); };
  // 分级：从下往上
  const treads: { a: number; b: number; y: number; lo: number }[] = [];
  // 踏面别和台帮墙顶（台面 + 0.05）、压顶（+0.15）、铺地（+0.04）同高：差 2.5 厘米以内就让到它下面 3 厘米（让不了才抬到上面）
  const adj = (v: number, prev = -Infinity) => { for (const f of STEP_AVOID) if (Math.abs(v - f) < 0.025) return f - 0.03 > prev + 0.1 ? f - 0.03 : f + 0.03; return v; };
  // 每一点至少多高：先取路面 + 3 厘米，再从上往下推一遍（每米最多降 0.55，比石阶最陡 0.19/0.3 缓）——石阶要提前开始爬，才不会到台帮跟前还差一截
  const NEED = P.map((_, i) => gw(i) + 0.03);
  for (let i = P.length - 2; i >= 0; i--) NEED[i] = Math.max(NEED[i], NEED[i + 1] - 0.055);
  let a = 0, y = adj(gw(0) + 0.05), lo = gl(0);
  for (let i = 1; i < P.length; i++) {
    const len = (i - a) * 0.1, need = NEED[i];
    lo = Math.min(lo, gl(i));
    if (need > y && len >= 0.29) { treads.push({ a, b: i, y, lo }); y = adj(Math.min(need + 0.04, y + 0.19), y); a = i; lo = gl(i); }
  }
  treads.push({ a, b: P.length - 1, y, lo });
  const pos: number[] = [], uv: number[] = [], spos: number[] = [], suv: number[] = [];
  const quad = (p: number[][], u: number[][]) => { for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...p[k]); uv.push(...u[k]); } };
  const squad = (p: number[][], u: number[][]) => { for (const k of [0, 1, 2, 0, 2, 3]) { spos.push(...p[k]); suv.push(...u[k]); } };
  const side = (i: number, sg: number, yy: number) => { const [nx, nz] = nrm(i); return [P[i][0] + sg * nx * w / 2, yy, P[i][1] + sg * nz * w / 2]; };
  // 护墙：哪一级哪一侧离地（台地里按台面算）超过 1 米，就在这一侧踏面上砌一道毛石矮护墙（高 0.8、厚 0.3，条石压顶）
  const PH = 0.8, PI_ = w / 2 - 0.3;
  const off = (i: number, o: number, yy: number) => { const [nx, nz] = nrm(i); return [P[i][0] + o * nx, yy, P[i][1] + o * nz]; };
  const actMap = treads.map((t) => [-1, 1].map((sg) => { let g = Infinity; for (let i = t.a; i <= t.b; i++) { const [x, , z] = off(i, sg * w / 2, 0); g = Math.min(g, Gp(x, z)); } return t.y - g > 1.0; }));
  const act = (k: number, sg: number) => actMap[k][sg > 0 ? 1 : 0];
  let dist = 0; const dAt: number[] = [0]; for (let i = 1; i < P.length; i++) { dist += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); dAt.push(dist); }
  treads.forEach((t, k) => {
    const bot = t.lo - 0.3, da = dAt[t.a], db = dAt[t.b];
    // 踏面（按 0.1 米小段，跟着路弯）
    for (let i = t.a; i < t.b; i++) quad([side(i, -1, t.y), side(i, 1, t.y), side(i + 1, 1, t.y), side(i + 1, -1, t.y)], [[-w / 2, dAt[i]], [w / 2, dAt[i]], [w / 2, dAt[i + 1]], [-w / 2, dAt[i + 1]]]);
    // 踢面：这一级前沿，从上一级面（第一级从底）到这一级面
    const yPrev = k > 0 ? treads[k - 1].y : bot;
    // 朝路的下方（往回）：逆时针要从 -1 侧起（原来顺序反了，踢面被背面剔除，看着只剩一片片踏板）
    quad([side(t.a, -1, yPrev), side(t.a, 1, yPrev), side(t.a, 1, t.y), side(t.a, -1, t.y)], [[-w / 2, yPrev], [w / 2, yPrev], [w / 2, t.y], [-w / 2, t.y]]);
    if (k > 0 && treads[k - 1].y > t.y) quad([side(t.a, 1, t.y), side(t.a, -1, t.y), side(t.a, -1, treads[k - 1].y), side(t.a, 1, treads[k - 1].y)], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    // 两侧：从埋深到踏面（有护墙的一侧一直到护墙顶）
    for (const sg of [-1, 1]) {
      const top = act(k, sg) ? t.y + PH : t.y;
      for (let i = t.a; i < t.b; i++) {
        const p = [side(i, sg, bot), side(i + 1, sg, bot), side(i + 1, sg, top), side(i, sg, top)];
        squad(sg > 0 ? p : [p[1], p[0], p[3], p[2]], sg > 0 ? [[dAt[i], bot], [dAt[i + 1], bot], [dAt[i + 1], top], [dAt[i], top]] : [[dAt[i + 1], bot], [dAt[i], bot], [dAt[i], top], [dAt[i + 1], top]]);
        if (!act(k, sg)) continue;
        // 护墙里面（朝路中）、顶面（条石，归踏面那份材质）
        const q = [off(i, sg * PI_, t.y), off(i + 1, sg * PI_, t.y), off(i + 1, sg * PI_, top), off(i, sg * PI_, top)];
        squad(sg > 0 ? [q[1], q[0], q[3], q[2]] : q, [[dAt[i + 1], t.y], [dAt[i], t.y], [dAt[i], top], [dAt[i + 1], top]]);
        const [lo2, hi2] = sg > 0 ? [PI_, w / 2] : [-w / 2, -PI_];
        quad([off(i, lo2, top), off(i, hi2, top), off(i + 1, hi2, top), off(i + 1, lo2, top)], [[lo2, dAt[i]], [hi2, dAt[i]], [hi2, dAt[i + 1]], [lo2, dAt[i + 1]]]);
      }
      // 护墙两头和高低错开处的竖面：只做露出来的那一截（不和相邻一段叠面）
      const band = sg > 0 ? [PI_, w / 2] : [-w / 2, -PI_];
      const face = (i: number, y0: number, y1: number, back: boolean) => {
        if (y1 - y0 < 0.005) return;
        const f = [off(i, band[0], y0), off(i, band[1], y0), off(i, band[1], y1), off(i, band[0], y1)];
        squad(back ? f : [f[1], f[0], f[3], f[2]], [[0, y0], [0.3, y0], [0.3, y1], [0, y1]]);
      };
      const pa = k > 0 && act(k - 1, sg), ca = act(k, sg), prevY = k > 0 ? treads[k - 1].y : -Infinity;
      if (ca && pa) { if (t.y > prevY) face(t.a, prevY + PH, t.y + PH, true); else face(t.a, t.y + PH, prevY + PH, false); }
      else if (ca) face(t.a, t.y, t.y + PH, true);
      else if (pa) face(t.a, Math.max(t.y, prevY), prevY + PH, false);
      if (ca && k === treads.length - 1) face(t.b, t.y, t.y + PH, false);
    }
    void da; void db;
  });
  const mk = (P3: number[], U: number[], k: number) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P3, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U.map((v) => v * k), 2)); g.computeVertexNormals(); return g; };
  const lift = treads.map((t) => { let g = Infinity; for (let i = t.a; i <= t.b; i++) g = Math.min(g, Gp(P[i][0], P[i][1])); return t.y - g; });
  return { top: mk(pos, uv, 0.5), side: mk(spos, suv, 0.4), lift, endOver: treads[treads.length - 1].y - Gp(P[P.length - 1][0], P[P.length - 1][1]), walls: actMap.reduce((n, a) => n + (a[0] ? 1 : 0) + (a[1] ? 1 : 0), 0) };
}

function plaqueTex(text: string, bg = '#2c2a27', fg = '#d9c48a'): THREE.CanvasTexture {
  const n = [...text].length, c = document.createElement('canvas'); c.width = 128 * n + 32; c.height = 144; const g = c.getContext('2d')!;
  g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); g.strokeStyle = fg; g.lineWidth = 5; g.strokeRect(8, 8, c.width - 16, c.height - 16);
  g.fillStyle = fg; g.font = '700 92px "Songti SC", "STSong", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  [...text].forEach((x, i) => g.fillText(x, c.width - 16 - 64 - i * 128, 76)); // 从右往左
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** 竖木板墙面（寺门正中一间，照片里是木板） */
function plankTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256; const g = c.getContext('2d')!;
  g.fillStyle = '#5b4434'; g.fillRect(0, 0, 256, 256);
  for (let k = 0; k < 256; k += 16) { g.fillStyle = `rgba(0,0,0,${0.12 + ((k * 37) % 7) / 60})`; g.fillRect(k, 0, 2, 256); g.fillStyle = `rgba(255,240,220,${((k * 13) % 5) / 90})`; g.fillRect(k + 3, 0, 10, 256); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

/**
 * 寺门（照片 Ar01-045）：单层三间小门屋，通面阔 9.6、进深 4.2，檐高 3.5。正中一间木板墙、开圆拱门洞（宽 1.5、高 2.6）穿堂，上挂"韜光"横匾；
 * 两边白粉墙各开一扇小拱窗。两坡瓦顶，屋脊平直、檐口不翘。原点在门底中心，正面朝 +x。
 */
function templeGate(): THREE.Group {
  const grp = new THREE.Group(); grp.name = '寺门（照片 Ar01-045）';
  const W2 = 4.8, D = 4.2, HE = 3.5, T = 0.36, MW = 1.6; // 半宽、进深、檐高、墙厚、中间一间半宽
  const white = new THREE.MeshStandardMaterial({ map: agedWallTexture(45, 0.9, 0.2), color: '#e2ddd0', roughness: 0.96 });
  const wood = new THREE.MeshStandardMaterial({ map: plankTex(), roughness: 0.9 });
  const dark = new THREE.MeshStandardMaterial({ color: '#1d1e1f', roughness: 0.92, side: THREE.DoubleSide, userData: { envScale: 0.3, roof: true } });
  const tiles = new THREE.MeshStandardMaterial({ map: tileTexture(), roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.25, roof: true } });
  const archPath = (cx: number, hw: number, spring: number, y0 = 0) => { const p = new THREE.Path(); p.moveTo(cx - hw, y0); p.lineTo(cx - hw, spring); p.absarc(cx, spring, hw, Math.PI, 0, true); p.lineTo(cx + hw, y0); p.closePath(); return p; };
  // 前后墙：整面一块（拱门洞 + 两扇小拱窗），沿 t 方向
  const wallShape = (win: boolean) => {
    const sh = new THREE.Shape(); sh.moveTo(-W2, 0); sh.lineTo(W2, 0); sh.lineTo(W2, HE); sh.lineTo(-W2, HE); sh.closePath();
    sh.holes.push(archPath(0, 0.75, 1.85));
    if (win) for (const c of [-3.1, 3.1]) sh.holes.push(archPath(c, 0.45, 1.75, 1.1));
    return sh;
  };
  for (const [sx, win] of [[1, true], [-1, false]] as const) {
    const g = new THREE.ExtrudeGeometry(wallShape(win), { depth: T, bevelEnabled: false, curveSegments: 14 }).translate(0, 0, -T / 2).rotateY(Math.PI / 2).toNonIndexed();
    const m = new THREE.Mesh(wallUV(g, 0, HE), white); m.position.x = sx * (D / 2 - T / 2); m.castShadow = m.receiveShadow = true; grp.add(m);
  }
  // 两山墙
  for (const sz of [-1, 1]) { const m = new THREE.Mesh(wallUV(new THREE.BoxGeometry(D - 2 * T, HE, T).toNonIndexed(), 0, HE), white); m.position.set(0, HE / 2, sz * (W2 - T / 2)); m.castShadow = m.receiveShadow = true; grp.add(m); }
  // 正中一间木板面：贴在正面墙外 2 厘米，同样开拱洞
  { const sh = new THREE.Shape(); sh.moveTo(-MW, 0.45); sh.lineTo(MW, 0.45); sh.lineTo(MW, HE - 0.15); sh.lineTo(-MW, HE - 0.15); sh.closePath(); sh.holes.push(archPath(0, 0.8, 1.85, 0.45));
    const g = new THREE.ShapeGeometry(sh, 14); const p = g.getAttribute('position'), uv: number[] = []; for (let i = 0; i < p.count; i++) uv.push(p.getX(i) / 1.6, p.getY(i) / 3);
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.rotateY(Math.PI / 2);
    const m = new THREE.Mesh(g, wood); m.position.x = D / 2 + 0.02; grp.add(m);
    // 木板面的边框（深色木枋）
    for (const [w, h, y, z] of [[0.14, HE - 0.6, (HE + 0.3) / 2, -MW - 0.07], [0.14, HE - 0.6, (HE + 0.3) / 2, MW + 0.07], [2 * MW + 0.28, 0.16, HE - 0.08, 0]]) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.08, h, w), dark); f.position.set(D / 2 + 0.05, y, z); grp.add(f); }
  }
  // 门洞墙基露出一段石（照片里门洞下是石砌）
  { const st = new THREE.MeshStandardMaterial({ map: stoneSlabTexture(61), color: '#9d978a', roughness: 1 }); const m = new THREE.Mesh(meterUV(new THREE.BoxGeometry(D + 0.06, 0.45, 2 * W2 + 0.06), 2), st); m.position.y = 0.2; m.receiveShadow = true; grp.add(m); }
  // 小窗里的格子
  { const lat = new THREE.MeshStandardMaterial({ color: '#2b2622', roughness: 0.9 }); for (const c of [-3.1, 3.1]) for (let k = -2; k <= 2; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.3, 0.05), lat); b.position.set(D / 2 - T / 2, 2.05, c + k * 0.17); grp.add(b); } }
  // 匾"韜光"：拱门上方
  { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.56), new THREE.MeshStandardMaterial({ map: plaqueTex('韜光'), roughness: 0.85 })); m.rotation.y = Math.PI / 2; m.position.set(D / 2 + 0.07, 3.0, 0); grp.add(m); }
  // 两坡瓦顶（屋脊沿 t）
  { const c = gableCap([[0, -W2 - 0.1], [0, W2 + 0.1]], [HE + 0.02, HE + 0.02], D / 2 + 0.75, 1.25, 0.18, 0.16); for (const [g, m] of [[c.roof, tiles], [c.under, dark], [c.ridge, dark]] as const) { const r = new THREE.Mesh(g, m); r.castShadow = true; grp.add(r); } }
  // 地面（穿堂石板）
  { const m = new THREE.Mesh(meterUV(new THREE.BoxGeometry(D - 2 * T - 0.02, 0.1, 2 * W2 - 2 * T - 0.02), 2), new THREE.MeshStandardMaterial({ map: stoneSlabTexture(62), color: '#a8a296', roughness: 1 })); m.position.y = 0.4; grp.add(m); }
  return grp;
}

/** 石砌小池（高出地面，不挖）：石池壁一圈、水面低于池沿 0.2；带石栏（金莲池） */
function stonePool(M: XilingStone, cx: number, cz: number, sx: number, sz: number, bottom: number, top: number, rail: boolean): THREE.Group {
  const g = new THREE.Group(), th = 0.35;
  for (const [w, d, ox, oz] of [[sx + 2 * th, th, 0, -(sz + th) / 2], [sx + 2 * th, th, 0, (sz + th) / 2], [th, sz, -(sx + th) / 2, 0], [th, sz, (sx + th) / 2, 0]] as const) {
    const m = new THREE.Mesh(meterUV(new THREE.BoxGeometry(w, top - bottom, d), 2), M.slab); m.position.set(cx + ox, (top + bottom) / 2, cz + oz); m.castShadow = m.receiveShadow = true; g.add(m);
  }
  const water = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#2b3a32', roughness: 0.08, metalness: 0.2 }));
  water.position.set(cx, top - 0.22, cz); water.name = '水面'; g.add(water);
  { const bed = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.1, sz), M.rubble); bed.position.set(cx, top - 0.9, cz); g.add(bed); }
  if (rail) { // 石栏：望柱 + 栏板，比池沿高 0.55
    const pm = M.plain;
    for (const [ax, az, bx, bz] of [[-1, -1, 1, -1], [-1, 1, 1, 1], [-1, -1, -1, 1], [1, -1, 1, 1]] as const) {
      const x0 = cx + ax * (sx / 2 + th / 2), z0 = cz + az * (sz / 2 + th / 2), x1 = cx + bx * (sx / 2 + th / 2), z1 = cz + bz * (sz / 2 + th / 2), len = Math.hypot(x1 - x0, z1 - z0);
      const b = new THREE.Mesh(new THREE.BoxGeometry(ax === bx ? 0.12 : len - 0.24, 0.45, ax === bx ? len - 0.24 : 0.12), pm); b.position.set((x0 + x1) / 2, top + 0.225, (z0 + z1) / 2); b.castShadow = true; g.add(b);
    }
    for (const ax of [-1, 1]) for (const az of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.7, 0.22), pm); p.position.set(cx + ax * (sx / 2 + th / 2), top + 0.35, cz + az * (sz / 2 + th / 2)); p.castShadow = true; g.add(p); }
  }
  return g;
}

/** 丹崖：一面灰岩石壁（几块变形大石拼成），正中一个黑洞口 */
function cliffWithCave(G: HFn, s: number, t: number): THREE.Group {
  const g = new THREE.Group(); g.name = '丹崖宝洞';
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, color: '#6b6359', roughness: 0.97 });
  let sd = 11; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const geos: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 9; k++) {
    const ss = s + 1.5 + r() * 4, tt = t - 9 + k * 2.2 + r(), [x, z] = tgWorld(ss, tt), geo = new THREE.IcosahedronGeometry(1, 3), p = geo.getAttribute('position'), col: number[] = [];
    const sx = 2 + r() * 1.5, sy = 3 + r() * 3, sz = 1.6 + r() * 1.2, ph = r() * 9;
    for (let i = 0; i < p.count; i++) { const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i), n = 1 + 0.18 * Math.sin(X * 3 + ph) * Math.cos(Z * 2.6 + ph) + 0.08 * Math.sin(Y * 9 + X * 4); p.setXYZ(i, X * sx * n, Math.max(Y, -0.4) * sy * n, Z * sz * n); const v = 0.6 + 0.25 * Math.sin(X * 6 + Y * 4 + ph) - (Y < 0 ? 0.15 : 0); col.push(v * 1.02, v * 0.92, v * 0.84); } // 微红（"丹崖"）
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.deleteAttribute('uv');
    geo.rotateY(r() * 6).translate(x, G(x, z) - 0.5, z); geo.computeVertexNormals(); geos.push(geo);
  }
  const rock = new THREE.Mesh(mergeGeometries(geos), mat); rock.castShadow = rock.receiveShadow = true; g.add(rock);
  { // 洞口：岩壁前一块黑色半椭圆（略往外凸的壳），朝东
    const [x, z] = tgWorld(s + 0.6, t), y = G(x, z);
    const sh = new THREE.Shape(); sh.moveTo(-0.9, 0); sh.lineTo(-0.9, 1.1); sh.absellipse(0, 1.1, 0.9, 0.9, Math.PI, 0, true, 0); sh.lineTo(0.9, 0); sh.closePath();
    const m = new THREE.Mesh(new THREE.ShapeGeometry(sh, 16).rotateY(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#0c0b0a' })); m.position.set(x, y - 0.1, z); g.add(m);
  }
  return g;
}

export function createTaoguang(H: HFn, G: HFn, label?: Label): THREE.Group {
  const root = new THREE.Group(); root.name = '韬光寺（约 1915）';
  const M = xilingStone(), L = tgLevels(H), Y = stepGround(G, L); STEP_GROUND_REAL = H; STEP_G = G; STEP_L = L; STEP_AVOID = L.flatMap((l) => [l + 0.04, l + 0.05, l + 0.15]);
  const pad = (name: string) => { const i = TG_PADS.findIndex((p) => p.name === name); return { p: TG_PADS[i], L: L[i] }; };
  const slab = new THREE.MeshStandardMaterial({ map: stoneSlabTexture(13), color: '#c9c6bf', roughness: 0.94, userData: { envScale: 0.3 } });

  // ---- 台地：四边毛石台帮（外面最低地面下 0.3 砌到台面上 0.15，条石压顶），台面铺石板 ----
  TG_PADS.forEach((p, i) => {
    const r = padRect(p), lv = L[i];
    const edge = (xa: number, za: number, xb: number, zb: number, ox: number, oz: number, top: number, ext: number) => {
      let lo = lv; const n = Math.ceil(Math.hypot(xb - xa, zb - za));
      for (let k = 0; k <= n; k++) lo = Math.min(lo, H(xa + ((xb - xa) * k) / n + ox, za + ((zb - za) * k) / n + oz));
      if (lv - lo < 0.05) return;
      const len = Math.hypot(xb - xa, zb - za) + 2 * ext;
      rubbleWall(root, M, (xa + xb) / 2 + ox / 2, (za + zb) / 2 + oz / 2, xa === xb ? 1.1 : len, xa === xb ? len : 1.1, top, lo - 0.3, `${p.name}台帮`);
    };
    edge(r.x1, r.z0, r.x1, r.z1, 1, 0, lv + 0.15, 1.05); // 东（前）
    edge(r.x0, r.z0, r.x0, r.z1, -1, 0, lv + 0.15, 1.05); // 西
    edge(r.x0, r.z0, r.x1, r.z0, 0, -1, lv + 0.14, 0.3); // 北（伸进东西台帮里，顶低 1 厘米不叠面）
    edge(r.x0, r.z1, r.x1, r.z1, 0, 1, lv + 0.14, 0.3); // 南
    const m = new THREE.Mesh(meterUV(new THREE.BoxGeometry(r.x1 - r.x0 + 0.1, 0.08, r.z1 - r.z0 + 0.1), 4), slab);
    m.position.set((r.x0 + r.x1) / 2, lv + 0.02, (r.z0 + r.z1) / 2); m.receiveShadow = true; m.name = `${p.name}石板地`; root.add(m);
  });

  // ---- 房子 ----
  const place = (o: THREE.Object3D, s: number, t: number, y: number, name: string, rot = Math.PI / 2) => { const [x, z] = tgWorld(s, t); o.position.set(x, y, z); o.rotation.y = rot; // createHall 正面朝 +z，转到朝东（+x）
    o.name = name; root.add(o); };
  const plinth = (s: number, t: number, ds: number, dt: number, top: number, bot: number, name: string) => { const [x, z] = tgWorld(s, t); rubbleWall(root, M, x, z, ds, dt, top, bot, name); };
  { const P = pad('寺门台'); place(templeGate(), 1.6, 0, P.L + 0.08, '寺门', 0); } // templeGate 本身就朝 +x
  { // 大殿（供韬光禅师；白居易题其堂"法安" [文献]，1915 年叫什么殿没查到）
    const P = pad('大殿台'), f = P.L + 0.55; plinth(18, 0, 8.6, 11.8, f, P.L - 0.4, '大殿台基');
    place(createHall({ width: 10.6, depth: 7.4, bays: 3, storeys: 1, storey1: 4.0, roofOver: 1.1, roofHeight: 2.6, lift: 0.45, front: 'window', back: 'wall', frontBays: ['kanchuang', 'geshan', 'kanchuang'], plaque: '法安堂', aged: 0.35, agedSeed: 71 }), 18, 0, f, '大殿（法安堂）');
    stepsTo(root, M, Y, [[...tgWorld(13.65, 0)], [...tgWorld(13.0, 0)]], 2.2, slab); // 殿前一小段阶沿踏步
  }
  { // 观海楼：两层，底层吕纯阳殿，楼上望钱塘江
    const P = pad('观海楼台'), f = P.L + 0.55; plinth(38, 0, 8.4, 12.4, f, P.L - 0.4, '观海楼台基');
    place(createHall({ width: 11.2, depth: 7.2, bays: 3, storeys: 2, storey1: 3.8, storey2: 3.2, upperInset: 0.5, skirtOver: 0.9, roofOver: 1.1, roofHeight: 2.6, lift: 0.55, front: 'window', back: 'wall', frontBays: ['kanchuang', 'geshan', 'kanchuang'], plaque: '觀海樓', aged: 0.35, agedSeed: 72 }), 38, 0, f, '观海楼（吕纯阳殿）');
    { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.5), new THREE.MeshStandardMaterial({ map: plaqueTex('純陽殿'), roughness: 0.85 })); const [x, z] = tgWorld(38 - 3.6 - 0.09, 0); m.rotation.y = Math.PI / 2; m.position.set(x, f + 3.35, z); root.add(m); }
  }
  { // 僧房：南边一排平房，白墙小窗
    const P = pad('僧房台'), f = P.L + 0.4; plinth(17.5, 14.6, 6.4, 9.4, f, P.L - 0.4, '僧房台基');
    place(createHall({ width: 8.6, depth: 5.6, bays: 3, storeys: 1, storey1: 3.2, roofOver: 0.9, roofHeight: 1.9, lift: 0.25, front: 'window', back: 'wall', plainFront: ['win', 'door', 'win'], plainBack: ['wall', 'wall', 'wall'], aged: 0.5, agedSeed: 73 }), 17.5, 14.6, f, '僧房');
  }
  { // 金莲池小院：石栏方池（韬光"引水种金莲"），旁边一口小井（烹茗井 [推测]）
    const P = pad('金莲池院'), [x, z] = tgWorld(17.5, -16.5);
    root.add(Object.assign(stonePool(M, x, z, 4.2, 3.0, P.L - 0.2, P.L + 0.55, true), { name: '金莲池' }));
    const [wx, wz] = tgWorld(20.5, -19.6), well = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 0.6, 16, 1, true), M.slab); well.position.set(wx, P.L + 0.36, wz); well.name = '烹茗井'; root.add(well);
    const wt = new THREE.Mesh(new THREE.CircleGeometry(0.5, 16).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#141a18', roughness: 0.1 })); wt.position.set(wx, P.L + 0.35, wz); root.add(wt);
    // 院子北边、西边一道白粉矮墙（院墙），东边开敞对着坡
    const wm = new THREE.MeshStandardMaterial({ map: agedWallTexture(77, 0.8, 0.2), color: '#e0dbcf', roughness: 0.96 });
    // 北墙到转角里沿收住，西墙通长、高出 4 厘米（转角不叠面）
    for (const [s0, t0, s1, t1, h] of [[13.3, -21.0, 21.55, -21.0, 1.56], [21.7, -21.15, 21.7, -13.1, 1.6]] as const) {
      const [xa, za] = tgWorld(s0, t0), [xb, zb] = tgWorld(s1, t1), len = Math.hypot(xb - xa, zb - za);
      const m = new THREE.Mesh(wallUV(new THREE.BoxGeometry(xa === xb ? 0.3 : len, h, xa === xb ? len : 0.3).toNonIndexed(), 0, h), wm); m.position.set((xa + xb) / 2, P.L + 0.06 + h / 2, (za + zb) / 2); m.castShadow = true; m.name = '金莲池院墙'; root.add(m);
    }
  }
  { // 炼丹台上的观海亭（四角亭，清康熙间建 [文献]）
    const P = pad('炼丹台');
    place(createHall({ width: 3.8, depth: 3.8, bays: 1, storeys: 1, storey1: 3.0, roofOver: 0.9, roofHeight: 1.9, lift: 0.55, front: 'open', back: 'open', sides: 'open', aged: 0.4, agedSeed: 74 }), 58, 0, P.L + 0.06, '观海亭');
  }
  { // 潜龙池（Fitch："small pond of the Concealed Dragon"）：炼丹台后面一口石砌小池
    const [x, z] = tgWorld(66, 3.5), gy = Math.max(H(x - 1.6, z - 1.2), H(x + 1.6, z + 1.2), H(x - 1.6, z + 1.2), H(x + 1.6, z - 1.2));
    root.add(Object.assign(stonePool(M, x, z, 2.6, 1.8, gy - 2.6, gy + 0.3, false), { name: '潜龙池' }));
  }
  root.add(cliffWithCave(H, 72, 0));

  // ---- 石阶 ----
  stepsTo(root, M, Y, TG_PATH, 1.7, slab, '韬光径（条石石阶）');
  stepsTo(root, M, Y, [tgWorld(3.95, 0), tgWorld(13.3, 0)], 2.4, slab, '寺门到大殿石阶');
  stepsTo(root, M, Y, [tgWorld(14.6, -6.9), tgWorld(14.6, -14.2)], 1.8, slab, '去金莲池院石阶'); // 从大殿台北边直着上
  stepsTo(root, M, Y, [tgWorld(5.2, 4), tgWorld(10, 7.5), tgWorld(14.6, 10.3)], 1.8, slab, '去僧房石阶');
  stepsTo(root, M, Y, [tgWorld(16.6, -7.0), tgWorld(19.6, -10.65), tgWorld(39.2, -10.65), tgWorld(39.8, -7.4)], 1.8, slab, '大殿北边上观海楼石阶'); // 走大殿台和金莲池院之间的空当，贴着坡往西爬（坡每米升 0.45），到观海楼台北边台帮矮处（1.4 米）上台
  stepsTo(root, M, Y, [tgWorld(41.5, -7.8), tgWorld(44.5, -12), tgWorld(52.5, -13.5), tgWorld(51, -8), tgWorld(55.6, -2.0)], 1.7, slab, '上炼丹台石阶'); // 12 米高差，折一道（26 米长）
  stepsTo(root, M, Y, [tgWorld(60.6, 1), tgWorld(64, 0.5), tgWorld(68.5, -1.5), tgWorld(71.4, -0.6)], 1.0, slab, '去丹崖宝洞石阶');

  // ---- 竹子、树 ----
  vegetation(root, H, G);

  if (label) {
    const lb = (t: string, s: number, tt: number, dy: number) => { const [x, z] = tgWorld(s, tt); label(t, x, G(x, z) + dy, z); };
    lb('寺门', 1.6, 0, 8); lb('大殿（法安堂）', 18, 0, 9); lb('金莲池', 17.5, -16.5, 4); lb('僧房', 17.5, 14.6, 7); lb('观海楼（吕纯阳殿）', 38, 0, 13);
    lb('炼丹台、观海亭', 58, 0, 7); lb('潜龙池', 66, 3.5, 3); lb('丹崖宝洞', 72, 0, 8); lb('韬光径', -60, 0, 4);
  }
  return root;
}

let STEP_AVOID: number[] = [];
export const TG_STAIR_STATS: { name: string; steps: number; maxLift: number; over1m: number; walls: number; endLift: number }[] = [];
let STEP_G: HFn | null = null, STEP_L: number[] = []; // 带台面的地面、各台面高
let STEP_GROUND_REAL: HFn | null = null; // 石阶两侧往下砌到的真地面（原地形）
function stepsTo(root: THREE.Group, M: XilingStone, _Y: HFn, pts: [number, number][], w: number, mat: THREE.Material, name = '石阶') {
  const ends = TG_PADS.map((p, i) => [pts[0], pts[pts.length - 1]].some(([x, z]) => inPad(p, x, z)) ? i : -1).filter((i) => i >= 0);
  const g = stepRibbon(pts, w, stepGround(STEP_G!, STEP_L, ends), STEP_GROUND_REAL!, STEP_G!);
  const m = new THREE.Mesh(g.top, mat); m.castShadow = m.receiveShadow = true; m.name = name; root.add(m);
  TG_STAIR_STATS.push({ name, steps: g.lift.length, maxLift: Math.max(...g.lift), over1m: g.lift.filter((v) => v > 1).length, walls: g.walls, endLift: g.endOver }); // 调试：每段石阶离地
  const sd = new THREE.Mesh(g.side, M.rubble); sd.castShadow = sd.receiveShadow = true; sd.name = name + '（两侧毛石）'; root.add(sd);
}

/** 不种竹子的地方：寺院一片（寺门以里到丹崖）、石阶两边 1.4 米 */
function clearAt(x: number, z: number): boolean {
  const s = TG_O.x - x, t = z - TG_O.z;
  if (s > -2.5 && s < 82 && t > -24 && t < 21) return true;
  for (let i = 0; i < TG_PATH.length - 1; i++) { const [ax, az] = TG_PATH[i], [bx, bz] = TG_PATH[i + 1], vx = bx - ax, vz = bz - az, u = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz))); if (Math.hypot(x - ax - u * vx, z - az - u * vz) < 1.4) return true; }
  return false;
}

/** 一根毛竹（照片：笔直细高，竹竿一根根分开，竹叶只在上半截）：竹竿 = 渐细的 7 棱筒，微弯；竹叶 = 上半截挂一圈下垂的叶片卡片 */
function bambooCulm(seed: number, h: number): { culm: THREE.BufferGeometry; leaves: THREE.BufferGeometry } {
  let sd = seed; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const culm = new THREE.CylinderGeometry(0.035, 0.07, h, 7, 12, true).translate(0, h / 2, 0), p = culm.getAttribute('position');
  const lean = (r() - 0.5) * 0.04, la = r() * Math.PI * 2;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i), d = lean * y * y / h; p.setXYZ(i, p.getX(i) + Math.cos(la) * d, y, p.getZ(i) + Math.sin(la) * d); }
  const uv = culm.getAttribute('uv'); for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * h / 1.2); // 一张贴图 1.2 米（三道竹节）
  culm.computeVertexNormals();
  const cards: THREE.BufferGeometry[] = [], tip = h * h * lean / h;
  for (let k = 0; k < 26; k++) {
    const y = h * (0.5 + 0.5 * Math.pow(r(), 0.7)), a = r() * Math.PI * 2, d = 0.25 + r() * (1.1 - 0.6 * (y / h - 0.5)), s = 1.3 + r() * 0.9;
    const q = new THREE.PlaneGeometry(s * 0.7, s * 1.5).translate(0, -s * 0.55, 0).rotateY(r() * Math.PI).rotateX((r() - 0.5) * 0.4);
    const off = lean * y * y / h; q.translate(Math.cos(a) * d + Math.cos(la) * off, y, Math.sin(a) * d + Math.sin(la) * off);
    const na = q.getAttribute('normal'); for (let i = 0; i < na.count; i++) na.setXYZ(i, Math.cos(a) * 0.5, 0.8, Math.sin(a) * 0.5);
    cards.push(q);
  }
  void tip;
  return { culm, leaves: mergeGeometries(cards) };
}

/** 寺边山坳里的几小片竹子（本地 s、t、半径） */
const BAMBOO_PATCHES: [number, number, number][] = [[-6, 16, 7], [-6, -15, 6], [14, 28, 7]];

/** 毛竹：寺门前那段石阶两边、寺边几小片（约 4 平方米一根）；寺里几棵大树（樟、枫香、苦槠）；山坡上稀疏的马尾松、苦槠（民国初年西湖群山多荒坡灌丛，乔木稀疏，以马尾松为主，见 docs/research/山上的树.md） */
function vegetation(root: THREE.Group, H: HFn, G: HFn) {
  const culmTex = bambooCulmTexture(); culmTex.wrapS = culmTex.wrapT = THREE.RepeatWrapping;
  const culmMat = new THREE.MeshStandardMaterial({ map: culmTex, color: '#a3ad8c', roughness: 0.6 }), bLeaf = createLeafMaterial('#c9d4b4', speciesLeafTexture('bamboo'));
  const VAR = 8, kinds = Array.from({ length: VAR }, (_, k) => bambooCulm(7100 + k * 31, 14 + (k % 4) * 1.6));
  let sd = 77; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const spots: [number, number, number, number, number][][] = kinds.map(() => []);
  const X0 = -5440, X1 = -5100, Z0 = 1690, Z1 = 1995;
  for (let x = X0; x < X1; x += 2) for (let z = Z0; z < Z1; z += 2) {
    const px = x + r() * 2, pz = z + r() * 2;
    if (clearAt(px, pz)) continue;
    let dPath = 1e9; for (let i = 0; i < TG_PATH.length - 1; i++) { const [ax, az] = TG_PATH[i], [bx, bz] = TG_PATH[i + 1], vx = bx - ax, vz = bz - az, u = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / (vx * vx + vz * vz))); dPath = Math.min(dPath, Math.hypot(px - ax - u * vx, pz - az - u * vz)); }
    // 2026-12-04 用户："这么多竹子的吗"。有依据的只有寺门前那段（照片、"行穷修竹见山门"），山上别处是稀疏的马尾松、杂树：
    // 竹林只留寺门前最后约 65 米石阶两边 10 米内，另外寺边山坳里几小片
    const nearGate = dPath < 10 && px < -5240 && px > -5304;
    const [ls, lt] = [TG_O.x - px, pz - TG_O.z];
    const patch = BAMBOO_PATCHES.some(([cs, ct, rr]) => Math.hypot(ls - cs, lt - ct) < rr);
    if (!nearGate && !patch) continue;
    if (r() < 0.08) continue;
    spots[Math.floor(r() * VAR)].push([px, G(px, pz) - 0.2, pz, r() * 6.28, 0.9 + r() * 0.2]);
  }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  kinds.forEach((k, i) => {
    const list = spots[i]; if (!list.length) return;
    for (const [geo, mat, nm] of [[k.culm, culmMat, '竹竿'], [k.leaves, bLeaf, '竹叶']] as const) {
      const im = new THREE.InstancedMesh(geo, mat, list.length); im.name = `毛竹${nm}`; im.castShadow = true; im.receiveShadow = nm === '竹竿';
      list.forEach(([x, y, z, a, sc], j) => { q.setFromAxisAngle(up, a); m4.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sc, sc, sc)); im.setMatrixAt(j, m4); });
      root.add(im);
    }
  });
  const bark = barkMaterial(), leaf: Partial<Record<Species, THREE.MeshStandardMaterial>> = {};
  { // 山坡上稀疏的树：大约 15 米一格、一半的格子有一棵，七成马尾松、三成苦槠；竹林、寺里、石阶边不种
    const V: { kind: Species; g: { trunk: THREE.BufferGeometry; leaves: THREE.BufferGeometry }; at: [number, number, number, number, number][] }[] = [];
    for (const kind of ['pine', 'pine', 'pine', 'kuzhu', 'kuzhu'] as Species[]) V.push({ kind, g: buildSpeciesTree(kind, 8100 + V.length * 53, { height: kind === 'pine' ? 9 + V.length * 1.5 : 8 + V.length }), at: [] });
    let sd2 = 913; const r2 = () => ((sd2 = (sd2 * 16807) % 2147483647) / 2147483647);
    for (let x = -5440; x < -5100; x += 15) for (let z = 1690; z < 1995; z += 15) {
      if (r2() < 0.5) continue;
      const px = x + r2() * 15, pz = z + r2() * 15, ls = TG_O.x - px, lt = pz - TG_O.z;
      if (clearAt(px, pz) || BAMBOO_PATCHES.some(([cs, ct, rr]) => Math.hypot(ls - cs, lt - ct) < rr + 3)) continue;
      let dPath = 1e9; for (let i = 0; i < TG_PATH.length - 1; i++) { const [ax, az] = TG_PATH[i], [bx, bz] = TG_PATH[i + 1], vx = bx - ax, vz = bz - az, u = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / (vx * vx + vz * vz))); dPath = Math.min(dPath, Math.hypot(px - ax - u * vx, pz - az - u * vz)); }
      if (dPath < 4 || (dPath < 12 && px < -5240 && px > -5304)) continue;
      V[r2() < 0.7 ? Math.floor(r2() * 3) : 3 + Math.floor(r2() * 2)].at.push([px, G(px, pz) - 0.2, pz, r2() * 6.28, 0.8 + r2() * 0.4]);
    }
    for (const v of V) {
      if (!v.at.length) continue; leaf[v.kind] ??= createLeafMaterial(0xffffff, speciesLeafTexture(v.kind));
      for (const [geo, mat] of [[v.g.trunk, bark], [v.g.leaves, leaf[v.kind]!]] as const) {
        const im = new THREE.InstancedMesh(geo, mat, v.at.length); im.castShadow = true; im.name = `山坡${SPECIES_NAME[v.kind]}`;
        v.at.forEach(([x, y, z, a2, sc], j) => { q.setFromAxisAngle(up, a2); m4.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sc, sc, sc)); im.setMatrixAt(j, m4); });
        root.add(im);
      }
    }
  }
  const TR: [Species, number, number, number][] = [ // 本地 s、t、高
    ['camphor', 8, -10, 14], ['camphor', 27, 11, 13], ['sweetgum', -6, -8, 18], ['sweetgum', 28, -14, 17], ['kuzhu', 47, 9, 12], ['kuzhu', 25, 20, 12],
    ['camphor', 50, -13, 13], ['pine', 66, -9, 15], ['pine', 76, 10, 14], ['pine', 84, -4, 16], ['sweetgum', -14, 7, 16], ['kuzhu', 9, 19, 11],
    // 寺里和寺后（12 种高矮不一）：樟、苦槠、枫香，丹崖边松
    ['kuzhu', 29, 13, 9], ['camphor', 31, -17, 16], ['sweetgum', 45, -16, 19], ['kuzhu', 52, 12, 8], ['camphor', 63, -12, 11], ['sweetgum', 62, 13, 15],
    ['pine', 70, 12, 12], ['kuzhu', 75, -14, 10], ['camphor', 6, 14, 9], ['sweetgum', 26, -20, 14], ['pine', 80, 16, 18], ['kuzhu', 44, 15, 13],
  ];
  TR.forEach(([kind, s, t, hgt], i) => {
    const tg = buildSpeciesTree(kind, 600 + i * 43, { height: hgt }), [x, z] = tgWorld(s, t), y = G(x, z) - 0.2;
    leaf[kind] ??= createLeafMaterial(0xffffff, speciesLeafTexture(kind));
    for (const [geo, mat] of [[tg.trunk, bark], [tg.leaves, leaf[kind]!]] as const) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = i * 1.7; m.castShadow = true; root.add(m); }
  });
  void H;
}
