import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createArchBridge } from '../generators/archBridge';
import { HOUSE_LAYER } from './cityHouses';
import { treeAt } from './siteKit';
import { Bins, boat, bucket, dryingPole, faggot, gableHouse, materials, tuft, waterSteps, whiteHouse, woodHouse } from './huansha/parts';
import { rnd } from './huansha/textures';

/**
 * 主地图放浣纱河（2026-12-14，斜桥以南约 170 米两岸，调研卡 docs/research/浣纱河.md，样板 design/huansha.html）。
 * 城照原样生成，河道中线、街巷、别的院落都不动（改底稿会让全城院落重排）。这里只做三件事：
 * 1. 藏：占地和新房子、两岸走道重叠的旧院落（连院里的树、门）缩成 0；两岸 4 米内的旧驳岸、岸带、河街收掉。
 * 2. 铺：乱石驳岸、压顶条石、凹进岸里的河埠、东岸石板路（"河下"）、西岸土地。沿真实中线一段段放，高度跟着水面走（这段水面北低南高，差 1 米）。
 * 3. 盖：4 种临河房重复用，加后排几栋补旧院落藏掉以后的空。
 * 沿河坐标：s 从北往南（0 = z −1171），横向 + 是东；横向、高度都和样板一样（水面 0，岸顶 TOP）。
 * 南头狮虎桥在"东西巷42"过河的地方（z ≈ −787，1913/1937 图上有桥，样子 [推测]）。
 */
const W = 4, TOP = 1.76, BED = -1.5, CUT = 1.15, BAND = 4;
type Kind = 'wood' | 'shut' | 'white' | 'gable' | 'gap';
type Row = [Kind, number, string?][];
const W1 = '#a3988b', W2 = '#85786a', W3 = '#97938c', P1 = '#f2eee4', P2 = '#d8cfbb', P3 = '#c9c5b9';
// 巷口：西岸 s ≈ 67、东岸 s ≈ 72 各有一条巷子通到河边，留空、接河埠
const WEST: Row = [['white', 9.2, P1], ['wood', 11.2, W1], ['gable', 7, P2], ['shut', 7.6, W2], ['gap', 4.5], ['white', 8.4, P3], ['wood', 11.2, W3], ['gable', 5.4, P1], ['gap', 4],
  ['shut', 8, W2], ['white', 10, P2], ['wood', 11.2, W1], ['gap', 5], ['gable', 7, P3], ['wood', 14.8, W2], ['white', 8.4, P1], ['shut', 7.6, W3], ['gap', 3.5], ['white', 9.6, P3], ['wood', 11.2, W1]];
const EAST: Row = [['shut', 7.4, W3], ['gable', 7.4, P3], ['wood', 11, W2], ['white', 9.6, P2], ['gap', 4], ['shut', 11.2, W1], ['gable', 6.6, P1], ['white', 11.3, P3], ['gap', 7.2],
  ['wood', 14.8, W1], ['white', 9, P2], ['gable', 7.4, P1], ['shut', 7.6, W2], ['gap', 4.5], ['wood', 11.2, W3], ['white', 10, P3], ['gable', 6.8, P2], ['shut', 9, W1]];
/** 后排：补旧院落藏掉以后的空（只铺平面瓦，离河远）：[岸, s, 离河中线, 种类, 宽, 颜色] */
const BACK: [-1 | 1, number, number, Kind, number, string][] = [[-1, 19, 16.6, 'white', 11, P2], [-1, 31, 17.4, 'gable', 8, P3], [-1, 43, 16.6, 'white', 12, P1], [-1, 95, 16.6, 'white', 11, P3], [1, 8, 18.4, 'white', 11, P2], [1, 152, 18.4, 'white', 12, P3]];
/** 河埠（凹口）：西岸台阶往北下，东岸往南下；stage = 接洗衣石台 */
const CUTS: { side: -1 | 1; a: number; stage?: boolean }[] = [{ side: -1, a: 36.2 }, { side: -1, a: 66.1 }, { side: -1, a: 99.6, stage: true }, { side: -1, a: 144.2 }, { side: 1, a: 20 }, { side: 1, a: 71.2 }, { side: 1, a: 108.5 }, { side: 1, a: 140 }];
const CUTL = 3.2;

interface CanalLine { w: number; pts: [number, number][]; ci: number }

export async function placeHuansha(city: THREE.Group, o: { slice?: () => Promise<void>; reflectLayer: number; foundation?: boolean }): Promise<THREE.Group> {
  const out = new THREE.Group(); out.name = '浣纱河';
  const tm: [string, number][] = [], mk = (n: string) => tm.push([n, Math.round(performance.now())]); mk('起');
  const G = city.userData.groundAt as (x: number, z: number) => number, lines = city.userData.canalLines as CanalLine[] | undefined;
  // 这一段的中线：过 (838, −1150) 附近的那条河
  const line = lines?.find((l) => l.pts.some((p) => Math.abs(p[1] + 1150) < 3 && Math.abs(p[0] - 838) < 8)); if (!line) { console.warn('[浣纱河] 没找到中线'); return out; }
  const P = line.pts, near = (z: number) => { let k = 0; P.forEach((p, i) => { if (p[0] > 800 && p[0] < 900 && Math.abs(p[1] - z) < Math.abs(P[k][1] - z)) k = i; }); return k; };
  const i0 = near(-1171), i1 = near(-999);
  // 水面高：同 city.ts（平缓地面沿河前后 50 米平均 − 1.5，再按河的序号抬 3 厘米一条）
  const wyAt = (i: number) => { let q = 0, n = 0; for (let k = Math.max(0, i - 25); k <= Math.min(P.length - 1, i + 25); k++) { q += G(...P[k]); n++; } return q / n - 1.5 + line.ci * 0.03; };
  const S: number[] = [], Y: number[] = []; for (let i = i0; i <= i1; i++) { S.push(i === i0 ? 0 : S[i - i0 - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); Y.push(wyAt(i)); }
  const END = S[S.length - 1];
  const frame = (s: number) => { let k = 0; while (k < S.length - 2 && S[k + 1] < s) k++; const a = P[i0 + k], c = P[i0 + k + 1], l = S[k + 1] - S[k], t = (s - S[k]) / l, tx = (c[0] - a[0]) / l, tz = (c[1] - a[1]) / l; return { x: a[0] + tx * l * t, z: a[1] + tz * l * t, tx, tz, y: Y[k] + (Y[k + 1] - Y[k]) * t, ry: Math.atan2(tx, tz) }; };
  const toWorld = (s: number, u: number): [number, number] => { const f = frame(s); return [f.x + f.tz * u, f.z - f.tx * u]; };
  /** 世界坐标 → (s, 横向) */
  const toLocal = (x: number, z: number): [number, number] => { let k = 0, bd = Infinity; for (let i = 0; i < S.length; i++) { const d = (P[i0 + i][0] - x) ** 2 + (P[i0 + i][1] - z) ** 2; if (d < bd) { bd = d; k = i; } } const f = frame(S[k]), dx = x - P[i0 + k][0], dz = z - P[i0 + k][1]; return [S[k] + dx * f.tx + dz * f.tz, dx * f.tz - dz * f.tx]; };

  const O = frame(END / 2); out.position.set(O.x, 0, O.z);
  const b = new Bins(), gb = new Bins(), r = rnd(77); // gb：土地，用城里地面的材质单独一个网格
  /** 后面的零件都放到这个位置（局部坐标同样板：x 横向、y 离水面、z 沿河往南） */
  const put = (s: number, u = 0, y = 0, ry = 0, sy = 1) => { const f = frame(s), [x, z] = toWorld(s, u); for (const q of [b, gb]) q.at(x - O.x, f.y + y, z - O.z, f.ry + ry, sy); };
  const WR = Math.PI / 2, ER = -Math.PI / 2;

  // ---- 排房子（先排，藏旧院落要用占地）----
  type Put = { side: -1 | 1; kind: Kind; s: number; set: number; L: number; D: number; seed: number; tint?: string; low: boolean };
  const houses: Put[] = [];
  const row = (side: -1 | 1, list: Row, sd: number) => { let s = 0.3; list.forEach(([kind, L, tint], i) => { if (kind !== 'gap') houses.push({ side, kind, s: s + L / 2, L, D: kind === 'wood' || kind === 'shut' ? 8 : kind === 'gable' ? (L < 6 ? 8 : 9) : 8.5, set: side < 0 ? (kind === 'white' || kind === 'gable' ? 0.16 : 0.62) : 3.12, seed: sd + i, tint, low: false }); s += L + 0.18; }); return s; };
  row(-1, WEST, 1); const eastEnd = row(1, EAST, 31);
  for (const [side, s, u, kind, L, tint] of BACK) houses.push({ side, kind, s, L, D: 8, set: u - W, seed: 70 + Math.round(s), tint, low: true });
  type Box = { c: [number, number]; ax: [number, number]; hx: number; hz: number };
  const hBox = (h: Put, m = 0): Box => { const f = frame(h.s); return { c: toWorld(h.s, h.side * (W + h.set + h.D / 2)), ax: [f.tx, f.tz], hx: h.L / 2 + m, hz: h.D / 2 + m }; };
  const corners = (q: Box): [number, number][] => [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([i, j]) => [q.c[0] + q.ax[0] * q.hx * i - q.ax[1] * q.hz * j, q.c[1] + q.ax[1] * q.hx * i + q.ax[0] * q.hz * j]);
  const hit = (A: Box, B: Box) => { const a = corners(A), c = corners(B); for (const [x, z] of [A.ax, [-A.ax[1], A.ax[0]], B.ax, [-B.ax[1], B.ax[0]]]) { const pa = a.map((p) => p[0] * x + p[1] * z), pb = c.map((p) => p[0] * x + p[1] * z); if (Math.max(...pa) < Math.min(...pb) || Math.max(...pb) < Math.min(...pa)) return false; } return true; };
  const inBox = (q: Box, x: number, z: number) => { const dx = x - q.c[0], dz = z - q.c[1]; return Math.abs(dx * q.ax[0] + dz * q.ax[1]) < q.hx && Math.abs(-dx * q.ax[1] + dz * q.ax[0]) < q.hz; };
  // 两岸走道：西岸 1 米（木楼前的窄石岸），东岸到石板路里沿；每 8 米一个盒子
  const zones: Box[] = houses.map((h) => hBox(h, 0.15));
  for (const side of [-1, 1] as const) for (let s = 4; s < (side < 0 ? END : eastEnd); s += 8) { const f = frame(s), w = side < 0 ? 1 : 3.1; zones.push({ c: toWorld(s, side * (W + w / 2)), ax: [f.tx, f.tz], hx: 4, hz: w / 2 }); }

  // ---- 藏旧的 ----
  const zero = new THREE.Matrix4().makeScale(0, 0, 0), m4 = new THREE.Matrix4(), X0 = O.x - 60, X1 = O.x + 60, Z0 = O.z - END / 2 - 30, Z1 = O.z + END / 2 + 30;
  const gone: Box[] = []; let hid = 0;
  const each = (re: RegExp, f: (im: THREE.InstancedMesh, i: number, x: number, z: number) => boolean) => city.traverse((q) => {
    if (!(q instanceof THREE.InstancedMesh) || !re.test(q.name)) return; let ch = false;
    for (let i = 0; i < q.count; i++) { q.getMatrixAt(i, m4); const e = m4.elements, x = e[12], z = e[14]; if (x < X0 || x > X1 || z < Z0 || z > Z1 || Math.abs(e[5]) < 1e-6) continue; if (f(q, i, x, z)) { q.setMatrixAt(i, zero); ch = true; hid++; } }
    if (ch) q.instanceMatrix.needsUpdate = true;
  });
  // 院落的各块（墙、瓦、门、院地）同一个实例矩阵：先按墙的外框判断，再把同位置的都藏掉
  const keys = new Set<string>(), key = (x: number, z: number) => `${x.toFixed(2)},${z.toFixed(2)}`;
  each(/^(院落 .* wall|木板屋墙|小庙墙|凉棚柱)$/, (im) => {
    const g = im.geometry; if (!g.boundingBox) g.computeBoundingBox(); const bb = g.boundingBox!, e = m4.elements, l = Math.hypot(e[0], e[2]) || 1, cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
    const q: Box = { c: [e[0] * cx + e[8] * cz + e[12], e[2] * cx + e[10] * cz + e[14]], ax: [e[0] / l, e[2] / l], hx: (bb.max.x - bb.min.x) / 2, hz: (bb.max.z - bb.min.z) / 2 };
    if (zones.some((z) => hit(z, q))) { keys.add(key(e[12], e[14])); gone.push({ ...q, hx: q.hx + 0.6, hz: q.hz + 0.6 }); } return false;
  });
  each(/^(院落|木板屋|草顶|小庙|凉棚)/, (_q, _i, x, z) => keys.has(key(x, z)));
  const cleared = [...zones, ...gone];
  each(/^(城里的树|临路小门)/, (_q, _i, x, z) => cleared.some((q) => inBox(q, x, z)));
  // 旧驳岸、4 米内的岸带、压到的街巷：三角形收成一点
  const soil = new THREE.Color('#6a6054'); let soilMat: THREE.Material | undefined;
  const collapse = (name: RegExp, test: (s: number, u: number, x: number, z: number) => boolean) => city.traverse((q) => {
    if (!(q instanceof THREE.Mesh) || q instanceof THREE.InstancedMesh || !name.test(q.name)) return;
    const pa = q.geometry.getAttribute('position') as THREE.BufferAttribute, ix = q.geometry.index, nt = (ix ? ix.count : pa.count) / 3; let n = 0;
    for (let t = 0; t < nt; t++) {
      const [A, B, C] = [0, 1, 2].map((k) => (ix ? ix.getX(t * 3 + k) : t * 3 + k)), x = (pa.getX(A) + pa.getX(B) + pa.getX(C)) / 3, z = (pa.getZ(A) + pa.getZ(B) + pa.getZ(C)) / 3;
      if (x < X0 || x > X1 || z < Z0 || z > Z1) continue; const [s, u] = toLocal(x, z); if (s < 0 || s > END || !test(s, u, x, z)) continue;
      if (q.name === '河道岸带（城内）') { const ca = q.geometry.getAttribute('color') as THREE.BufferAttribute | undefined; soilMat = q.material as THREE.Material; if (ca && !n) soil.setRGB(ca.getX(A), ca.getY(A), ca.getZ(A)); }
      if (ix) { ix.setX(t * 3 + 1, A); ix.setX(t * 3 + 2, A); } else { pa.setXYZ(B, pa.getX(A), pa.getY(A), pa.getZ(A)); pa.setXYZ(C, pa.getX(A), pa.getY(A), pa.getZ(A)); } n++;
    }
    if (n) { pa.needsUpdate = true; if (ix) ix.needsUpdate = true; }
  });
  collapse(/^河道驳岸$/, (_s, u) => Math.abs(u) < W + 0.6);
  collapse(/^河道岸带（城内）$/, (_s, u) => Math.abs(u) < W + BAND);
  collapse(/^(杭州城.*路|窄弄|菜地|荒地|工地)$/, (s, u, x, z) => Math.abs(u) < W + (u < 0 || s > eastEnd ? 1 : 3.1) || zones.some((q) => inBox(q, x, z)));
  await o.slice?.();

  mk('藏'); // 分段计时，下同
  // ---- 驳岸、压顶、两岸的地：2 米上下一段，跟着河弯和坡走 ----
  const cutOf = (side: -1 | 1) => CUTS.filter((c) => c.side === side);
  const chop = (a: number, c: number): [number, number][] => { const n = Math.max(1, Math.round((c - a) / 3.5)), l = (c - a) / n; return Array.from({ length: n }, (_, k) => [a + k * l, a + (k + 1) * l]); };
  const spans = (side: -1 | 1) => { const q: [number, number][] = []; let s = 0; for (const c of cutOf(side)) { q.push([s, c.a]); s = c.a + CUTL; } q.push([s, END]); return q; };
  const wall = (side: -1 | 1, x: number, s0: number, s1: number) => {
    for (const [a, c] of chop(s0, s1)) { const l = c - a; put((a + c) / 2); b.box('stone', 0.5, TOP - 0.48, l, side * (x + 0.25), (TOP + 0.16) / 2, 0, '#d6cfbe', undefined, a + l / 2); b.box('stone', 0.62, 0.32 - BED, l, side * (x + 0.31), (0.32 + BED) / 2, 0, '#6f705a', undefined, a + l / 2); }
    for (let s = s0; s < s1 - 0.01;) { let l = 0.8 + r() * 1.1; if (s1 - s - l < 0.5) l = s1 - s; const v = 0.36 + r() * 0.2; put(s + l / 2); b.box('slab', 0.585 + r() * 0.05, 0.185, l - 0.02, side * (x + 0.258 + (r() - 0.5) * 0.05), TOP - 0.095 + r() * 0.022, 0, new THREE.Color(v, v * 0.97, v * 0.88), [0, (r() - 0.5) * 0.012, 0]); s += l; }
  };
  const tilt = (s: number) => -Math.atan((frame(Math.min(END, s + 3)).y - frame(Math.max(0, s - 3)).y) / (Math.min(END, s + 3) - Math.max(0, s - 3))); // 地面顺着河的坡斜着放，段和段之间不出小台阶
  const strip = (mat: 'slab' | 'plain', side: -1 | 1, x0: number, x1: number, h: number, y: number, tint: string | THREE.Color, to = END) => {
    for (const [a0, c0] of spans(side)) for (const [a, c] of chop(a0 + 0.013, Math.min(c0, to) - 0.013)) { if (c <= a) continue; put((a + c) / 2); (mat === 'plain' ? gb : b).box(mat, x1 - x0, h, c - a + (mat === 'plain' ? 0.052 : 0), (side * (x0 + x1)) / 2, y, 0, tint, [tilt((a + c) / 2), 0, 0], a); }
    for (const c of cutOf(side)) { const xa = Math.max(x0, W + CUT + 0.545); if (c.a > to) continue; put(c.a + CUTL / 2); (mat === 'plain' ? gb : b).box(mat, x1 - xa, h, CUTL + (mat === 'plain' ? 0.05 : 0.008), (side * (xa + x1)) / 2, y, 0, tint, [tilt(c.a + CUTL / 2), 0, 0]); }
  };
  for (const side of [-1, 1] as const) {
    for (const [a, c] of spans(side)) wall(side, W, a, c);
    for (const c of cutOf(side)) { wall(side, W + CUT, c.a + 0.022, c.a + CUTL - 0.022); for (const s of [c.a - 0.145, c.a + CUTL + 0.145]) { put(s); b.box('stone', 0.7, TOP - 0.18 - BED, 0.284, side * (W + 0.84), (TOP - 0.18 + BED) / 2, 0, '#b9b3a2'); } }
  }
  strip('slab', 1, W + 0.555, W + 3.08, 0.16, TOP - 0.1, '#b5a284', eastEnd); strip('plain', 1, W + 3.035, W + BAND + 0.12, 0.5, TOP - 0.3, soil, eastEnd); strip('plain', -1, W + 0.507, W + BAND + 0.12, 0.5, TOP - 0.3, soil);
  if (eastEnd < END) for (const [a, c] of chop(eastEnd + 0.03, END)) { put((a + c) / 2); gb.box('plain', BAND - 0.4, 0.5, c - a, W + 0.53 + (BAND - 0.4) / 2, TOP - 0.31, 0, soil, [tilt((a + c) / 2), 0, 0]); }
  // 河埠：石阶从凹口一头顺岸往下；一处接伸出来的洗衣石台
  for (const c of CUTS) {
    if (c.side < 0) { put(c.a + CUTL, -(W + CUT), 0, WR); waterSteps(b, TOP, c.stage ? 0.2 : 0, CUT, 0.19, c.stage ? 0.36 : 0.32, BED); } else { put(c.a, W + CUT, 0, ER); waterSteps(b, TOP, 0, CUT, 0.19, 0.32, BED); }
    if (!c.stage) continue;
    put(c.a - 1.8); b.box('stone', 1.3, 0.14 - BED, 4.1, -W + 0.6, (0.14 + BED) / 2, 2.05, '#77755f');
    for (let k = 0; k < 3; k++) b.box('slab', 1.36 + (k % 2) * 0.05, 0.13, 1.34, -W + 0.64 + (k % 2) * 0.02, 0.212 + k * 0.006, 0.69 + k * 1.365, ['#98937f', '#8c8875', '#a09b88'][k]);
    b.box('slab', 0.5, 0.07, 0.95, -W + 0.95, 0.35, 0.9, '#858172', [0, 0.1, -0.16]); b.box('slab', 0.5, 0.07, 0.9, -W + 0.95, 0.355, 2.4, '#8f8a7b', [0, -0.08, -0.16]);
    bucket(b, -W + 0.3, 0.26, 1.65, 1.1); bucket(b, -W + 0.32, 0.26, 3.2, 0.9, false);
  }
  await o.slice?.();

  mk('岸'); // ---- 房子 ----
  if (!o.foundation) {
    for (const [i, h] of houses.entries()) {
      put(h.s, h.side * (W + h.set), TOP, h.side < 0 ? WR : ER, 0.92 + ((h.seed * 37) % 11) / 78);
      const q = { L: h.L, D: h.D, seed: h.seed, tint: h.tint, low: h.low, door: h.seed };
      if (h.kind === 'wood') woodHouse(b, q); else if (h.kind === 'shut') woodHouse(b, { ...q, shut: true }); else if (h.kind === 'white') whiteHouse(b, q); else gableHouse(b, q);
      if (i % 6 === 5) await o.slice?.();
    }
    // 晾衣竿只从有窗的木楼伸出来，每栋一根，隔一栋两根
    let n = 0; for (const h of houses) if (h.kind === 'wood' && !h.low) { put(h.s, h.side * (W + h.set), TOP, h.side < 0 ? WR : ER); dryingPole(b, -h.L * 0.22, 4.35, 0.4, h.side < 0 ? 2.9 : 2.5, 4 + n * 5); if (n % 2 === 0) dryingPole(b, h.L * 0.24, 4.3, 0.4, 2.6, 9 + n * 7); n++; }
    // 船：靠两边停，中间留出来
    for (const [s, u, k, sd] of [[12, 2.75, 'wupeng', 2], [50, -2.6, 'firewood', 5], [61, 2.8, 'wupeng', 8], [92, 2.7, 'firewood', 11], [124, -2.75, 'wupeng', 14], [152, 2.75, 'wupeng', 17]] as const) { put(s, u, 0, (u > 0 ? 1 : -1) * Math.PI / 2 + 0.04); boat(b, k, sd); }
    // 东岸路边：柴捆、木桶
    for (const s of [46, 118]) { put(s); for (let k = 0; k < 5; k++) faggot(b, W + 2.75, TOP - 0.035 + (k > 2 ? 0.28 : 0), (k > 2 ? k - 2.5 : k) * 0.36, r, 0.8); }
    for (const [s, u, k] of [[18.5, 2.6, 1.1], [19.2, 2.5, 0.95], [70, 2.6, 1.05], [107, 2.55, 1], [139, 2.6, 1.1]] as const) { put(s); bucket(b, W + u, TOP - 0.02, 0, k, k !== 0.95); }
    for (let k = 0; k < 330; k++) { const side = r() < 0.5 ? -1 : 1, s = 1 + r() * (END - 2), hi = r() < 0.45; if (CUTS.some((c) => c.side === side && s > c.a - 0.3 && s < c.a + CUTL + 0.3)) continue; put(s); tuft(b, side * (W - 0.02), hi ? TOP - 0.22 - r() * 0.2 : 0.2 + r() * 0.5, 0, 0.16 + r() * r() * 0.42, r() * 3); }
  }
  mk('房'); const site = b.build(); mk('合'); out.add(site);
  for (const q of [...gb.build().children] as THREE.Mesh[]) { q.name = '浣纱河-地'; if (soilMat) q.material = soilMat; q.castShadow = false; out.add(q); }
  await o.slice?.();

  // ---- 柳树：空当里几棵 ----
  if (!o.foundation) {
    const trees = new THREE.Group(); const spots: [number, number, number, number][] = [[41.2, -W - 2.2, 3, 0.72], [38, W + 5.6, 8, 0.62], [104.2, -W - 2.4, 11, 0.8], [112.5, W + 5.8, 5, 0.66], [145.8, -W - 4.6, 8, 0.6]];
    for (const [s, u, sd, sc] of spots) { const [x, z] = toWorld(s, u); trees.add(treeAt('willow', sd, sc, x - O.x, z - O.z, frame(s).y + TOP, '#a9a873')); }
    const by = new Map<THREE.Material, THREE.BufferGeometry[]>(); trees.updateMatrixWorld(true); trees.traverse((q) => { if (q instanceof THREE.Mesh) by.set(q.material, [...(by.get(q.material) ?? []), q.geometry.clone().applyMatrix4(q.matrixWorld)]); });
    for (const [m, gs] of by) { const x = new THREE.Mesh(mergeGeometries(gs)!, m); x.name = '浣纱河柳树'; x.castShadow = true; out.add(x); }
  }

  mk('树');
  // ---- 狮虎桥：单孔石拱桥，架在"东西巷42"过河处 ----
  { const k = near(-787), [cx, cz] = P[k], a = P[k - 1], c = P[k + 1], M = materials(), st = M.stone.clone(), dk = M.slab.clone(); st.vertexColors = dk.vertexColors = false; st.color.set('#8f897a'); dk.color.set('#b5afa0');
    const br = createArchBridge({ span: 6.6, crownHeight: 4.3, length: 15.5, deckWidth: 3.2, footHeight: TOP, ringThickness: 0.42, steps: 12, riser: 0.17, tread: 0.32, parapet: { height: 0.62, thickness: 0.22, postSpacing: 2.2 }, vines: 0 }, { wall: st, deck: dk, ring: dk }, 5);
    br.name = '狮虎桥'; br.position.set(cx - O.x, wyAt(k), cz - O.z); br.rotation.y = Math.atan2(c[0] - a[0], c[1] - a[1]); br.traverse((q) => { if (q instanceof THREE.Mesh) q.castShadow = q.receiveShadow = true; }); out.add(br); }

  // 图层：和城里院落一样，投影的件只进最近一层阴影；倒影里不画草和小件、地皮
  out.traverse((q) => { if (!(q instanceof THREE.Mesh)) return; if (q.castShadow) q.layers.set(HOUSE_LAYER); else q.userData.noCastShadow = true; if (!/weed|plain|地$/.test(q.name)) q.layers.enable(o.reflectLayer); });
  /** 叠面自查（?hshcheck）：每 12 米一段分开查，整段一起太慢；要在静态合并之前调，合并后顶点数据就放掉了 */
  const check = (coplanar: (g: THREE.Object3D) => { pairs: number }[]) => {
    out.updateMatrixWorld(true); const bins = new Map<number, THREE.Group>(); let tris = 0;
    out.traverse((q) => { if (!(q instanceof THREE.Mesh)) return;
      const g = (q.geometry.index ? q.geometry.toNonIndexed() : q.geometry.clone()).applyMatrix4(q.matrixWorld) as THREE.BufferGeometry, pa = g.getAttribute('position'), by = new Map<number, number[]>(); tris += pa.count / 3;
      for (let k = 0; k < pa.count; k += 3) { const c = Math.floor((pa.getZ(k) + pa.getZ(k + 1) + pa.getZ(k + 2)) / 36); const l = by.get(c) ?? by.set(c, []).get(c)!; for (let j = 0; j < 3; j++) l.push(pa.getX(k + j), pa.getY(k + j), pa.getZ(k + j)); }
      for (const [c, l] of by) { const ng = new THREE.BufferGeometry(); ng.setAttribute('position', new THREE.Float32BufferAttribute(l, 3)); ng.computeVertexNormals(); const m = new THREE.Mesh(ng, q.material); m.name = q.name; (bins.get(c) ?? bins.set(c, new THREE.Group()).get(c)!).add(m); } });
    const hits = [...bins.values()].flatMap((g) => coplanar(g)); return { total: hits.reduce((n, h) => n + h.pairs, 0), tris, hits };
  };
  out.userData = { hidden: hid, yards: keys.size, len: END, eastEnd, check, timing: tm.map(([n, t], k) => (k ? `${n}${t - tm[k - 1][1]}` : '')).join(' ') };
  return out;
}
