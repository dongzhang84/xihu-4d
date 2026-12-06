import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { redBrickTexture } from '../generators/collegeHall';
import { plankTexture } from '../generators/courtyard';
import { meterUV, stoneSlabTexture } from './siteKit';

/**
 * 1915 年杭州段铁路（沪杭线 + 江墅线南段）构件，设计稿 1（2026-12-06，design/railway.html，独立页面，不进主地图）。考据 docs/research/铁路.md。
 * 用户："可以了，那你建模吧。你先独立建模，然后给我看一眼，然后再画到 3D 图上去……那个艮山门什么的、南星桥的车站，你打算怎么画？"
 *
 * 构件：
 * - trackGeoms：一股道（道砟、枕木、钢轨），尺寸和城站那段完全一样（道砟宽 3.4、顶 0.12、底 −0.3；枕木 0.22 × 2.5、每 0.75 米、高 0.10–0.24；
 *   钢轨 0.07 宽、0.24–0.39、轨距中心 ±0.7175）。顺任意折线铺；城站（chengzhan.ts）也改调它，外观不变。
 * - filletPath：折线拐角换圆弧（半径 ≥ 300 米）；sCurve：两段反向圆弧，道岔分出去的那股道。
 * - cityWallRun：城墙一段，断面和主地图 city.ts 一样（墙身 7.5、底宽 7、顶宽 5、外侧垛墙 1 米、垛子 1.6 × 0.9 × 0.48 每 2.6 米），两头封口——豁口的端面。
 * - plateGirderBridge：钢板梁桥 [推测]：两片钢板梁（腹板高 1.1）、桥上枕木、扶手，条石桥台和桥墩顺河流方向。
 * - smallStation：小车站 [推测]（艮山门站、南星桥站共用，没有 1915 年站房照片）：一层红砖站房（20 × 8 米、灰色两坡顶、站台一侧出檐雨搭）、
 *   侧式站台、货棚（木板墙、铁皮顶）和货物站台、水塔（条石基座 + 铁水柜）、臂板信号机。
 */
export type P2 = [number, number];
type Out = Record<string, THREE.BufferGeometry[]>;

// ---------------- 路径 ----------------
/** 折线拐角换圆弧，step 米一点 */
export function filletPath(pts: P2[], R: number, step = 2): P2[] {
  const out: P2[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], [cx, cz] = pts[i + 1];
    const l1 = Math.hypot(bx - ax, bz - az), l2 = Math.hypot(cx - bx, cz - bz);
    const u = [(bx - ax) / l1, (bz - az) / l1], v = [(cx - bx) / l2, (cz - bz) / l2];
    const th = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1])));
    if (th < 1e-4) { out.push(pts[i]); continue; }
    const T = R * Math.tan(th / 2), s = Math.sign(u[0] * v[1] - u[1] * v[0]);
    const p0: P2 = [bx - u[0] * T, bz - u[1] * T], n = [-u[1] * s, u[0] * s], C = [p0[0] + n[0] * R, p0[1] + n[1] * R];
    const a0 = Math.atan2(p0[1] - C[1], p0[0] - C[0]), N = Math.max(2, Math.ceil((R * th) / step));
    for (let k = 0; k <= N; k++) { const a = a0 + s * th * (k / N); out.push([C[0] + R * Math.cos(a), C[1] + R * Math.sin(a)]); }
  }
  out.push(pts[pts.length - 1]);
  return out;
}
/** 道岔分出去的股道：从 p 沿 t 方向走，往 n 一侧（±1，n 取 t 的左法线 (−tz, tx) 的倍数）平移 d，两段半径 R 的反向圆弧；从横移 ≥ 3 厘米处开始（不和正线钢轨叠面） */
export function sCurve(p: P2, t: P2, side: number, d: number, R = 300, step = 1): P2[] {
  const a = Math.acos(1 - d / (2 * R)), Ls = 2 * R * Math.sin(a), n: P2 = [-t[1] * side, t[0] * side];
  const out: P2[] = [];
  for (let x = 0; x <= Ls + 1e-6; x += step) {
    const y = x <= Ls / 2 ? R - Math.sqrt(R * R - x * x) : d - (R - Math.sqrt(R * R - (Ls - x) * (Ls - x)));
    if (y < 0.03) continue;
    out.push([p[0] + t[0] * x + n[0] * y, p[1] + t[1] * x + n[1] * y]);
  }
  return out;
}
const along = (path: P2[]) => { const s = [0]; for (let i = 1; i < path.length; i++) s.push(s[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1])); return s; };
/** 路径上第 i 点的左法线（相邻两段方向平均，拐角处按斜接长度放大） */
function normals(path: P2[]): P2[] {
  const dir = (i: number): P2 => { const [ax, az] = path[i], [bx, bz] = path[i + 1], l = Math.hypot(bx - ax, bz - az); return [(bx - ax) / l, (bz - az) / l]; };
  return path.map((_, i) => {
    const d0 = dir(Math.max(0, i - 1)), d1 = dir(Math.min(path.length - 2, i));
    let tx = d0[0] + d1[0], tz = d0[1] + d1[1]; const l = Math.hypot(tx, tz); tx /= l; tz /= l;
    const k = 1 / Math.max(0.3, tx * d1[0] + tz * d1[1]);
    return [-tz * k, tx * k];
  });
}
/** 顺路径挤一条矩形断面的长条（横向 [off − hw, off + hw]、高 [y0, y1]），两头封口。yAt 给每点的底高（默认 0） */
export function sweepBox(path: P2[], off: number, hw: number, y0: number, y1: number, yAt?: (x: number, z: number) => number): THREE.BufferGeometry {
  const N = normals(path), pos: number[] = [];
  const P = (i: number, o: number, y: number) => { const [x, z] = path[i], [nx, nz] = N[i], b = yAt ? yAt(x, z) : 0; return [x + nx * o, y + b, z + nz * o]; };
  const quad = (a: number[], b: number[], c: number[], d: number[]) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  const L = off - hw, Rr = off + hw;
  for (let i = 0; i < path.length - 1; i++) {
    quad(P(i, L, y1), P(i, Rr, y1), P(i + 1, Rr, y1), P(i + 1, L, y1)); // 顶（法线朝上：左 → 右 → 下一点）
    quad(P(i, L, y0), P(i + 1, L, y0), P(i + 1, Rr, y0), P(i, Rr, y0)); // 底
    quad(P(i, L, y0), P(i, L, y1), P(i + 1, L, y1), P(i + 1, L, y0)); // 左侧
    quad(P(i, Rr, y0), P(i + 1, Rr, y0), P(i + 1, Rr, y1), P(i, Rr, y1)); // 右侧
  }
  const e = path.length - 1;
  quad(P(0, L, y0), P(0, Rr, y0), P(0, Rr, y1), P(0, L, y1));
  quad(P(e, L, y0), P(e, L, y1), P(e, Rr, y1), P(e, Rr, y0));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  // 绕向：上面按"左 → 右"写，左法线朝 +n；若算出来朝下就整体翻面
  g.computeVertexNormals();
  const nrm = g.getAttribute('normal'); if (nrm.getY(0) < 0) { const p = g.getAttribute('position') as THREE.BufferAttribute; for (let k = 0; k < p.count; k += 3) { for (let c = 0; c < 3; c++) { const t = p.getComponent(k + 1, c); p.setComponent(k + 1, c, p.getComponent(k + 2, c)); p.setComponent(k + 2, c, t); } } g.computeVertexNormals(); }
  return g;
}
/** 顺路径每隔 step 放一块（沿路宽 w、横向长 len、高 [y0, y1]）的方块，从 s0 到 L − s1 */
function blocksAlong(path: P2[], step: number, w: number, len: number, y0: number, y1: number, s0 = 1, s1 = 1, yAt?: (x: number, z: number) => number): THREE.BufferGeometry[] {
  const S = along(path), L = S[S.length - 1], out: THREE.BufferGeometry[] = [];
  let i = 0;
  for (let s = s0; s <= L - s1 + 1e-6; s += step) {
    while (i < path.length - 2 && S[i + 1] < s) i++;
    const t = (s - S[i]) / (S[i + 1] - S[i] || 1), x = path[i][0] + (path[i + 1][0] - path[i][0]) * t, z = path[i][1] + (path[i + 1][1] - path[i][1]) * t;
    const a = Math.atan2(-(path[i + 1][1] - path[i][1]), path[i + 1][0] - path[i][0]), b = yAt ? yAt(x, z) : 0;
    out.push(new THREE.BoxGeometry(w, y1 - y0, len).rotateY(a).translate(x, (y0 + y1) / 2 + b, z));
  }
  return out;
}

// ---------------- 道砟（12-06 用户："铁路下面铺的是基石，你要画出基石的感觉"）----------------
/** 道床：梯形断面（顶宽 3.0、底宽 4.4，顶 0.17 把枕木埋到一半、底 −0.3），带米制 UV（u 横向、v 顺线，单位米），配碎石贴图 */
export function ballastBed(path: P2[], lift = 0, yAt?: (x: number, z: number) => number): THREE.BufferGeometry {
  const N = normals(path), S = along(path), pos: number[] = [], uv: number[] = [];
  const top = 0.17 + lift, bot = -0.3 + lift, ht = 1.5, hb = 2.2;
  const P = (i: number, o: number, y: number) => { const [x, z] = path[i], [nx, nz] = N[i], b = yAt ? yAt(x, z) : 0; return [x + nx * o, y + b, z + nz * o]; };
  // 断面：左底 → 左顶 → 右顶 → 右底（u 按断面展开长度）
  const prof: [number, number][] = [[-hb, bot], [-ht, top], [ht, top], [hb, bot]];
  const uo: number[] = [0]; for (let k = 1; k < prof.length; k++) uo.push(uo[k - 1] + Math.hypot(prof[k][0] - prof[k - 1][0], prof[k][1] - prof[k - 1][1]));
  for (let i = 0; i < path.length - 1; i++) for (let k = 0; k < prof.length - 1; k++) {
    const a = P(i, prof[k][0], prof[k][1]), b = P(i, prof[k + 1][0], prof[k + 1][1]), c = P(i + 1, prof[k + 1][0], prof[k + 1][1]), d = P(i + 1, prof[k][0], prof[k][1]);
    const ua = [uo[k], S[i]], ub = [uo[k + 1], S[i]], uc = [uo[k + 1], S[i + 1]], ud = [uo[k], S[i + 1]];
    pos.push(...a, ...b, ...c, ...a, ...c, ...d); uv.push(...ua, ...ub, ...uc, ...ua, ...uc, ...ud);
  }
  for (const [i, sg] of [[0, 1], [path.length - 1, -1]] as [number, number][]) { // 两头封口
    const q = prof.map(([o, y]) => P(i, o, y));
    const tri = sg > 0 ? [[0, 2, 1], [0, 3, 2]] : [[0, 1, 2], [0, 2, 3]];
    for (const t of tri) for (const j of t) { pos.push(...q[j]); uv.push(prof[j][0], prof[j][1]); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  const nrm = g.getAttribute('normal'); let up = 0; for (let k = 0; k < Math.min(nrm.count, 600); k++) up += nrm.getY(k);
  if (up < 0) { const p = g.getAttribute('position') as THREE.BufferAttribute, u = g.getAttribute('uv') as THREE.BufferAttribute; for (let k = 0; k < p.count; k += 3) for (const A of [p, u]) for (let c = 0; c < A.itemSize; c++) { const t = A.getComponent(k + 1, c); A.setComponent(k + 1, c, A.getComponent(k + 2, c)); A.setComponent(k + 2, c, t); } g.computeVertexNormals(); }
  return g;
}
let _ballastTex: THREE.CanvasTexture | null = null, _ballastBump: THREE.CanvasTexture | null = null;
/** 碎石贴图（一张 1.2 米见方）：灰、灰褐、青灰的棱角石子挤满，每块带亮面暗面；同一张做凹凸 */
function ballastTextures(): [THREE.CanvasTexture, THREE.CanvasTexture] {
  if (_ballastTex && _ballastBump) return [_ballastTex, _ballastBump];
  const W = 512, c = document.createElement('canvas'), b = document.createElement('canvas'); c.width = c.height = b.width = b.height = W;
  const g = c.getContext('2d')!, h = b.getContext('2d')!;
  g.fillStyle = '#4a463f'; g.fillRect(0, 0, W, W); h.fillStyle = '#202020'; h.fillRect(0, 0, W, W);
  let sd = 9; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const cols = [[128, 124, 116], [112, 106, 96], [140, 134, 122], [100, 98, 94], [122, 112, 98], [96, 102, 104]];
  for (let n = 0; n < 2600; n++) {
    const cx = r() * W, cy = r() * W, rad = 5 + r() * 9, k = 5 + Math.floor(r() * 3), rot = r() * 6.28, col = cols[Math.floor(r() * cols.length)], v = 0.8 + r() * 0.4;
    const pts: [number, number][] = []; for (let j = 0; j < k; j++) { const a = rot + (j / k) * 6.283 + (r() - 0.5) * 0.7, rr = rad * (0.65 + r() * 0.45); pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]); }
    for (const [ox, oy] of [[0, 0], [W, 0], [-W, 0], [0, W], [0, -W]]) { // 贴边绕回，平铺无缝
      if (ox && Math.abs(cx + ox - W / 2) > W / 2 + rad) continue; if (oy && Math.abs(cy + oy - W / 2) > W / 2 + rad) continue;
      const path = () => { g.beginPath(); pts.forEach(([x, y], j) => (j ? g.lineTo(x + ox, y + oy) : g.moveTo(x + ox, y + oy))); g.closePath(); };
      g.fillStyle = 'rgba(20,18,15,0.6)'; g.save(); g.translate(1.6, 2.2); path(); g.fill(); g.restore(); // 影
      const gr = g.createLinearGradient(cx + ox - rad, cy + oy - rad, cx + ox + rad, cy + oy + rad);
      gr.addColorStop(0, `rgb(${col.map((q) => Math.min(255, q * v * 1.25)).join(',')})`); gr.addColorStop(1, `rgb(${col.map((q) => q * v * 0.7).join(',')})`);
      g.fillStyle = gr; path(); g.fill();
      h.beginPath(); pts.forEach(([x, y], j) => (j ? h.lineTo(x + ox, y + oy) : h.moveTo(x + ox, y + oy))); h.closePath();
      const hg = h.createRadialGradient(cx + ox, cy + oy, 0, cx + ox, cy + oy, rad); hg.addColorStop(0, '#e0e0e0'); hg.addColorStop(1, '#606060'); h.fillStyle = hg; h.fill();
    }
  }
  const mk = (cv: HTMLCanvasElement, srgb: boolean) => { const t = new THREE.CanvasTexture(cv); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / 1.2, 1 / 1.2); t.anisotropy = 8; return t; };
  _ballastTex = mk(c, true); _ballastBump = mk(b, false);
  return [_ballastTex, _ballastBump];
}

// ---------------- 股道 ----------------
export interface TrackOpts { ballast?: boolean; lift?: number; sleeperStep?: number; yAt?: (x: number, z: number) => number }
/** 一股道（城站同款）。lift：道岔分出去那股整体压低 1 厘米，和正线重叠的地方不共面 */
export function trackGeoms(path: P2[], o: TrackOpts = {}): Out {
  const l = o.lift ?? 0, out: Out = { ballast: [], sleeper: [], railsteel: [] };
  if (o.ballast !== false) out.ballast.push(ballastBed(path, l, o.yAt));
  out.sleeper.push(...blocksAlong(path, o.sleeperStep ?? 0.75, 0.22, 2.5, 0.1 + l, 0.24 + l, 1, 1, o.yAt));
  for (const s of [-1, 1]) out.railsteel.push(sweepBox(path, s * 0.7175, 0.035, 0.24 + l, 0.39 + l, o.yAt));
  return out;
}
/** 股道材质（城站同款） */
export function trackMaterials(): Record<'ballast' | 'sleeper' | 'railsteel', THREE.MeshStandardMaterial> {
  return {
    ballast: (() => { const [m, bm] = ballastTextures(); return new THREE.MeshStandardMaterial({ map: m, bumpMap: bm, bumpScale: 2.5, roughness: 1, userData: { envScale: 0.3 } }); })(), // 碎石道砟（12-06）
    sleeper: new THREE.MeshStandardMaterial({ color: '#3d3128', roughness: 0.95 }),
    railsteel: new THREE.MeshStandardMaterial({ color: '#59544e', roughness: 0.45, metalness: 0.7, userData: { envScale: 0.5 } }),
  };
}
const merge = (o: Out, more: Out) => { for (const [k, v] of Object.entries(more)) (o[k] ??= []).push(...v); };

// ---------------- 城墙一段（主地图断面）----------------
/** 城墙一段：pts 中线，outSide = +1 外侧在路径左法线一侧、−1 在右侧；地面高 g0。墙身、墙顶（铺地石）、垛子分开，两头封口 */
export function cityWallRun(pts: P2[], outSide: number, g0 = 0): { body: THREE.BufferGeometry; top: THREE.BufferGeometry; merlons: THREE.BufferGeometry } {
  const H = 7.5, BOT = 7, TOP = 5, PARA = 1.0, M = { len: 1.6, gap: 1.0, h: 0.9, t: 0.48, inset: 0.06 };
  const N = normals(pts).map(([x, z]) => [x * outSide, z * outSide] as P2), S = along(pts);
  const prof: P2[] = [[-BOT / 2, g0 - 1.2], [-TOP / 2, g0 + H], [TOP / 2 - 0.6, g0 + H], [TOP / 2 - 0.6, g0 + H + PARA], [TOP / 2, g0 + H + PARA], [BOT / 2, g0 - 1.2]];
  const flat = [false, true, false, true, false];
  const P = (i: number, o: number, y: number) => [pts[i][0] + N[i][0] * o, y, pts[i][1] + N[i][1] * o];
  const bp: number[] = [], bu: number[] = [], tp: number[] = [], tu: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < prof.length - 1; k++) {
    const a0 = P(i, ...prof[k]), a1 = P(i, ...prof[k + 1]), b0 = P(i + 1, ...prof[k]), b1 = P(i + 1, ...prof[k + 1]);
    if (flat[k]) { tp.push(...a0, ...b0, ...b1, ...a0, ...b1, ...a1); tu.push(S[i], prof[k][0], S[i + 1], prof[k][0], S[i + 1], prof[k + 1][0], S[i], prof[k][0], S[i + 1], prof[k + 1][0], S[i], prof[k + 1][0]); continue; }
    bp.push(...a0, ...b0, ...b1, ...a0, ...b1, ...a1);
    const U = (s: number, y: number) => [s / 4, (y - g0) / 4];
    bu.push(...U(S[i], prof[k][1]), ...U(S[i + 1], prof[k][1]), ...U(S[i + 1], prof[k + 1][1]), ...U(S[i], prof[k][1]), ...U(S[i + 1], prof[k + 1][1]), ...U(S[i], prof[k + 1][1]));
  }
  for (const e of [0, pts.length - 1]) { const pr = prof.map(([o, y]) => P(e, o, y)); for (let k = 1; k < pr.length - 1; k++) { bp.push(...pr[0], ...pr[k], ...pr[k + 1]); bu.push(prof[0][0] / 4, (prof[0][1] - g0) / 4, prof[k][0] / 4, (prof[k][1] - g0) / 4, prof[k + 1][0] / 4, (prof[k + 1][1] - g0) / 4); } }
  const mk = (p: number[], u: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.computeVertexNormals(); return g; };
  // 法线要朝外：用第一块三角形和断面外侧比一下，反了就整体翻面
  const fix = (g: THREE.BufferGeometry) => { const p = g.getAttribute('position') as THREE.BufferAttribute; const flip = () => { for (let k = 0; k < p.count; k += 3) for (let c = 0; c < 3; c++) { const t = p.getComponent(k + 1, c); p.setComponent(k + 1, c, p.getComponent(k + 2, c)); p.setComponent(k + 2, c, t); } const uv = g.getAttribute('uv') as THREE.BufferAttribute; for (let k = 0; k < uv.count; k += 3) for (let c = 0; c < 2; c++) { const t = uv.getComponent(k + 1, c); uv.setComponent(k + 1, c, uv.getComponent(k + 2, c)); uv.setComponent(k + 2, c, t); } g.computeVertexNormals(); };
    const n = g.getAttribute('normal'); const cx = (p.getX(0) + p.getX(1) + p.getX(2)) / 3, cz = (p.getZ(0) + p.getZ(1) + p.getZ(2)) / 3; const [mx, mz] = pts[0]; if ((cx - mx) * n.getX(0) + (cz - mz) * n.getZ(0) + (p.getY(0) > g0 + H - 0.01 ? n.getY(0) : 0) < 0) flip(); return g; };
  const body = fix(mk(bp, bu));
  const top = mk(tp, tu); { const n = top.getAttribute('normal'); if (n.getY(0) < 0) { const p = top.getAttribute('position') as THREE.BufferAttribute; for (let k = 0; k < p.count; k += 3) for (let c = 0; c < 3; c++) { const t = p.getComponent(k + 1, c); p.setComponent(k + 1, c, p.getComponent(k + 2, c)); p.setComponent(k + 2, c, t); } top.computeVertexNormals(); } }
  // 垛子
  const ms: THREE.BufferGeometry[] = []; let acc = M.gap / 2;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az);
    while (acc + M.len <= L) {
      const t = (acc + M.len / 2) / L, x = ax + (bx - ax) * t, z = az + (bz - az) * t, [nx, nz] = N[i], o = TOP / 2 - 0.6 + 0.3 + M.inset - 0.06;
      ms.push(new THREE.BoxGeometry(M.len, M.h + 0.05, M.t).rotateY(Math.atan2(-(bz - az), bx - ax)).translate(x + nx * (TOP / 2 - 0.3), g0 + H + PARA + (M.h - 0.05) / 2, z + nz * (TOP / 2 - 0.3))); void o; // 垛子脚插进垛墙 5 厘米
      acc += M.len + M.gap;
    }
    acc -= L;
  }
  return { body, top, merlons: mergeGeometries(ms.map((g) => g.toNonIndexed()))! };
}

// ---------------- 钢板梁桥 [推测] ----------------
/** 直桥：a → b（桥台前沿到桥台前沿），piers：桥墩位置（沿桥参数 0..1）；riverDir：河流方向（桥台、桥墩顺河摆）；bed 河底高 */
export function plateGirderBridge(a: P2, b: P2, piers: number[], riverDir: P2, bed: number): Out {
  const out: Out = { iron: [], stone: [], sleeper: [], railsteel: [] };
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), t: P2 = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  const path: P2[] = [[a[0] - t[0] * 2, a[1] - t[1] * 2], [b[0] + t[0] * 2, b[1] + t[1] * 2]];
  // 两片钢板梁（轨下 ±0.9）：腹板高 1.1、上下翼缘
  for (const s of [-0.9, 0.9]) {
    out.iron.push(sweepBox(path, s, 0.2, 0.05, 0.08), sweepBox(path, s, 0.012, -1.03, 0.05), sweepBox(path, s, 0.2, -1.06, -1.03)); // 上翼缘顶 0.08，枕木底 0.10（中间是垫板，看不见）
    for (let k = 0; k <= Math.floor((L + 4) / 1.5); k++) { const u = -2 + k * 1.5, x = a[0] + t[0] * u, z = a[1] + t[1] * u; out.iron.push(new THREE.BoxGeometry(0.1, 1.07, 0.3).rotateY(Math.atan2(-t[1], t[0])).translate(x + -t[1] * (s * 1.03), -0.485, z + t[0] * (s * 1.03))); } // 加劲肋（腹板外侧）
  }
  for (let k = 1; k * 3 < L; k++) { const u = k * 3, x = a[0] + t[0] * u, z = a[1] + t[1] * u; out.iron.push(new THREE.BoxGeometry(0.12, 0.9, 1.6).rotateY(Math.atan2(-t[1], t[0])).translate(x, -0.55, z)); } // 横隔
  // 桥上枕木（加长 3.2 米、每 0.5 米）+ 钢轨 + 两侧扶手
  out.sleeper.push(...blocksAlong(path, 0.5, 0.22, 3.2, 0.1, 0.24, 0.3, 0.3));
  for (const s of [-1, 1]) out.railsteel.push(sweepBox(path, s * 0.7175, 0.035, 0.24, 0.39));
  for (const s of [-1.5, 1.5]) {
    out.iron.push(sweepBox(path, s, 0.03, 1.12, 1.18)); // 扶手
    for (let k = 0; k <= Math.floor((L + 3) / 2.5); k++) { const u = -1.5 + k * 2.5, x = a[0] + t[0] * u, z = a[1] + t[1] * u; out.iron.push(new THREE.BoxGeometry(0.06, 0.88, 0.06).translate(x - t[1] * s, 0.68, z + t[0] * s)); }
  }
  // 桥台：顺河，长（顺河）= 桥宽 / sin(斜角) + 2；顶 −0.05（道砟压进去）
  const sinA = Math.abs(t[0] * riverDir[1] - t[1] * riverDir[0]), ra = Math.atan2(-riverDir[1], riverDir[0]);
  const lenR = 3.4 / sinA + 2.5;
  for (const [p, sgn] of [[a, -1], [b, 1]] as [P2, number][]) {
    // 桥台背在岸上：中心从前沿往岸里退 1.6 米（垂直于河）
    const nx = -riverDir[1], nz = riverDir[0], side = Math.sign((t[0] * nx + t[1] * nz) * sgn) || 1;
    out.stone.push(new THREE.BoxGeometry(lenR, -0.05 - (bed - 0.4), 3.2).rotateY(ra).translate(p[0] + nx * side * 1.6, (-0.05 + bed - 0.4) / 2, p[1] + nz * side * 1.6));
  }
  for (const f of piers) {
    const x = a[0] + (b[0] - a[0]) * f, z = a[1] + (b[1] - a[1]) * f;
    out.stone.push(new THREE.BoxGeometry(lenR, -1.09 - (bed - 0.4), 1.8).rotateY(ra).translate(x, (-1.09 + bed - 0.4) / 2, z)); // 墩身
    out.stone.push(new THREE.BoxGeometry(lenR + 0.4, 0.25, 2.2).rotateY(ra).translate(x, -1.08 - 0.125, z)); // 墩帽（顶 −1.08，钢梁下翼缘底 −1.06，中间是支座）
  }
  return out;
}

// ---------------- 小车站 [推测] ----------------
/** 车站构件，局部坐标：正线沿 +z 在 x = 0，站房在 −x 一侧；len 站台长。返回各材质的几何 */
export function smallStation(o: { len?: number; houseLen?: number; freightZ?: number } = {}): Out {
  const out: Out = { brick: [], roof: [], dark: [], door: [], stone: [], platform: [], plank: [], iron: [], timber: [], signal: [] };
  const PL = o.len ?? 100, HL = o.houseLen ?? 20;
  // 侧式站台：x −7.4..−1.6，高 0.5（同城站）
  out.platform.push(new THREE.BoxGeometry(5.9, 0.9, PL).translate(-4.55, 0.05, 0)); // 插进站房外墙 0.1
  out.stone.push(new THREE.BoxGeometry(0.34, 0.14, PL - 0.1).translate(-1.76, 0.45, 0)); // 站台边石（比站台边多出 1 厘米）
  // 站房：红砖一层，x −15.2..−7.2，墙高 4.2；勒脚条石
  const x0 = -15.2, x1 = -7.4, H = 4.2;
  out.brick.push(new THREE.BoxGeometry(x1 - x0, H + 0.8, HL).translate((x0 + x1) / 2, (H + 0.5 - 0.3) / 2, 0)); // 墙脚埋进地里 0.3
  out.stone.push(new THREE.BoxGeometry(x1 - x0 + 0.12, 1.1, HL + 0.12).translate((x0 + x1) / 2, 0.35, 0)); // 勒脚（−0.2..0.9）
  out.stone.push(new THREE.BoxGeometry(x1 - x0 + 0.16, 0.18, HL + 0.16).translate((x0 + x1) / 2, H + 0.5 - 0.15, 0)); // 檐下线脚
  // 门窗（站台一侧、背面）：门 1.4 × 2.8，窗 1.2 × 1.9，深色玻璃 + 条石窗套
  const bays = Math.round(HL / 3.4);
  for (let i = 0; i < bays; i++) {
    const z = -HL / 2 + (HL / bays) * (i + 0.5), isDoor = i % 3 === 1;
    for (const [xf, s] of [[x1, 1], [x0, -1]] as [number, number][]) {
      const w = isDoor && s > 0 ? 1.4 : 1.2, h = isDoor && s > 0 ? 2.8 : 1.9, yb = isDoor && s > 0 ? 0.52 : 1.6;
      (isDoor && s > 0 ? out.door : out.dark).push(new THREE.BoxGeometry(0.06, h, w).translate(xf + s * 0.02, yb + h / 2, z)); // 背面插进墙 1 厘米
      out.stone.push(new THREE.BoxGeometry(0.14, 0.22, w + 0.5).translate(xf + s * 0.05, yb + h + 0.11, z)); // 过梁
      if (!(isDoor && s > 0)) out.stone.push(new THREE.BoxGeometry(0.2, 0.1, w + 0.3).translate(xf + s * 0.08, yb - 0.05, z)); // 窗台
    }
  }
  // 两坡顶（脊顺长边），站台一侧出檐 2.6 米当雨搭，背面 0.6
  {
    const ye = H + 0.5, ridge = ye + 2.3, xr = (x0 + x1) / 2, e0 = x0 - 0.6, e1 = x1 + 2.6, zl = HL / 2 + 0.5;
    const slope = (xa: number, xb: number, ya: number, yb: number) => { const g = new THREE.BufferGeometry(); const p = [xa, ya, -zl, xb, yb, -zl, xb, yb, zl, xa, ya, -zl, xb, yb, zl, xa, ya, zl]; g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); return g; };
    const yAtX = (x: number) => x < xr ? ye + ((x - x0) / (xr - x0)) * (ridge - ye) : ye + ((x1 - x) / (x1 - xr)) * (ridge - ye);
    const r1 = slope(e0, xr, yAtX(e0), ridge), r2 = slope(xr, e1, ridge, yAtX(e1));
    // 底面（檐下）另做一层，低 th；两坡都要正反两面看得见 → 材质双面
    out.roof.push(r1, r2);
    // 山墙三角
    for (const zf of [-HL / 2, HL / 2]) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([x0, ye, zf, x1, ye, zf, xr, ridge - 0.08, zf], 3)); out.brick.push(g); }
    // 雨搭下的木柱（站台上，离站台边 0.8 米）
    for (let z = -HL / 2 + 1; z <= HL / 2 - 1 + 1e-6; z += (HL - 2) / 4) out.timber.push(new THREE.BoxGeometry(0.2, yAtX(x1 + 2.3) - 0.5 - 0.02, 0.2).translate(x1 + 2.3, 0.5 + (yAtX(x1 + 2.3) - 0.5 - 0.02) / 2, z));
    // 站名牌
    out.dark.push(new THREE.BoxGeometry(0.08, 0.6, 3.2).translate(x1 + 2.32, yAtX(x1 + 2.3) - 0.5, 0));
  }
  // 货棚：站房北边，x −21..−9，长 36，木板墙、铁皮两坡顶；货物站台 x −9..−6.7 高 1.1（贴旁边的货物线）
  {
    const zc = o.freightZ ?? -PL / 2 - 40, gx0 = -21, gx1 = -9.4, GL = 36, gh = 4.6;
    out.plank.push(new THREE.BoxGeometry(gx1 - gx0, 5.5 - 0.95, GL).translate((gx0 + gx1) / 2, (5.5 + 0.95) / 2, zc)); // 墙顶 5.5，在檐下
    out.stone.push(new THREE.BoxGeometry(gx1 - gx0 + 2.8, 1.2, GL + 1).translate((gx0 + gx1) / 2 + 1.3, 0.5, zc)); // 货物站台（含棚下地坪）
    const ye = gh + 1.1, ridge = ye + 2.2, xr = (gx0 + gx1) / 2, zl = GL / 2 + 0.4;
    const roofSide = (xa: number, xb: number, ya: number, yb: number) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([xa, ya, zc - zl, xb, yb, zc - zl, xb, yb, zc + zl, xa, ya, zc - zl, xb, yb, zc + zl, xa, ya, zc + zl], 3)); return g; };
    out.iron.push(roofSide(gx0 - 0.5, xr, ye - 0.22, ridge), roofSide(xr, gx1 + 1.6, ridge, ye - 0.38));
    for (const zf of [zc - GL / 2, zc + GL / 2]) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([gx0, 5.5, zf, gx1, 5.5, zf, xr, ridge - 0.06, zf], 3)); out.plank.push(g); }
    for (let k = 0; k < 4; k++) out.door.push(new THREE.BoxGeometry(0.06, 2.6, 3).translate(gx1 + 0.02, 1.1 + 1.3, zc - GL / 2 + 4.5 + k * 9)); // 货棚大门
  }
  // 水塔：正线另一侧 x +10，条石基座（直径 3.4、高 5）+ 铁水柜（直径 4.2、高 3）+ 锥顶
  {
    const wx = 10.5, wz = -18;
    out.stone.push(new THREE.CylinderGeometry(1.7, 1.9, 5.4, 16).translate(wx, 2.3, wz));
    out.iron.push(new THREE.CylinderGeometry(2.1, 2.1, 3, 20).translate(wx, 4.95 + 1.5, wz), new THREE.ConeGeometry(2.3, 1.1, 20).translate(wx, 7.93 + 0.55, wz)); // 水柜底插进基座 5 厘米、锥顶底插进水柜 2 厘米
    out.iron.push(new THREE.CylinderGeometry(0.12, 0.12, 2.4, 8).rotateZ(Math.PI / 2).translate(wx - 2.9, 5.6, wz)); // 水鹤管
  }
  return out;
}
/** 臂板信号机 [推测]：柱高 8 米，臂板朝 −x（伸到股道上方一侧），本地原点在柱脚 */
export function semaphore(): Out {
  const out: Out = { iron: [], signal: [], stone: [] };
  out.stone.push(new THREE.BoxGeometry(0.9, 0.6, 0.9).translate(0, 0.1, 0));
  out.iron.push(new THREE.BoxGeometry(0.22, 8.1, 0.22).translate(0, 4.35, 0), new THREE.ConeGeometry(0.16, 0.4, 8).translate(0, 8.6, 0));
  out.signal.push(new THREE.BoxGeometry(1.5, 0.3, 0.04).translate(-0.95, 7.3, 0.13)); // 红臂板（水平 = 停车）
  out.iron.push(new THREE.BoxGeometry(0.06, 5.6, 0.3).translate(0.2, 3.6, 0)); // 爬梯（简化）
  return out;
}

/** 合并成网格（一种材质一个），名字用中文 */
export function buildMeshes(out: Out, mats: Record<string, THREE.Material>, names: Record<string, string>, uvScale: Record<string, number> = {}): THREE.Mesh[] {
  const ms: THREE.Mesh[] = [];
  for (const [k, list] of Object.entries(out)) {
    if (!list.length) continue;
    const gs = list.map((g) => { let q = g.index ? g.toNonIndexed() : g.clone(); for (const n of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(n)) q.deleteAttribute(n); if (!q.getAttribute('normal')) q.computeVertexNormals(); if (!q.getAttribute('uv')) q.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(q.getAttribute('position').count * 2), 2)); return q; });
    let g = mergeGeometries(gs)!; if (uvScale[k]) g = meterUV(g, uvScale[k]);
    const m = new THREE.Mesh(g, mats[k]); m.name = names[k] ?? k; m.castShadow = !['ballast'].includes(k); m.receiveShadow = true; ms.push(m);
  }
  return ms;
}
/** 车站、桥用的材质 */
export function railwayMaterials(): Record<string, THREE.Material> {
  return {
    ...trackMaterials(),
    brick: new THREE.MeshStandardMaterial({ map: redBrickTexture(), color: new THREE.Color(0.6, 0.5, 0.47), roughness: 0.92, side: THREE.DoubleSide, userData: { envScale: 0.25 } }),
    roof: new THREE.MeshStandardMaterial({ color: '#4f5458', roughness: 0.85, side: THREE.DoubleSide, userData: { envScale: 0.3, roof: true } }),
    dark: new THREE.MeshStandardMaterial({ color: '#16191b', roughness: 0.55, userData: { envScale: 0.15 } }),
    door: new THREE.MeshStandardMaterial({ color: '#3b2b20', roughness: 0.8, userData: { envScale: 0.2 } }),
    stone: new THREE.MeshStandardMaterial({ map: stoneSlabTexture(9), color: '#a59d8f', roughness: 0.95, userData: { envScale: 0.3 } }),
    platform: new THREE.MeshStandardMaterial({ map: stoneSlabTexture(9), color: '#8f887b', roughness: 0.95, userData: { envScale: 0.3 } }),
    plank: new THREE.MeshStandardMaterial({ map: plankTexture(), color: '#8a7a68', roughness: 0.95, side: THREE.DoubleSide }),
    iron: new THREE.MeshStandardMaterial({ color: '#3c4044', roughness: 0.6, metalness: 0.5, side: THREE.DoubleSide, userData: { envScale: 0.4 } }),
    timber: new THREE.MeshStandardMaterial({ color: '#4a3a2c', roughness: 0.9 }),
    signal: new THREE.MeshStandardMaterial({ color: '#8b2a22', roughness: 0.7 }),
  };
}
export const RAIL_NAMES: Record<string, string> = { ballast: '道砟', sleeper: '枕木', railsteel: '钢轨', brick: '站房红砖', roof: '站房屋顶', dark: '门窗玻璃', door: '木门', stone: '条石', platform: '站台', plank: '货棚木板', iron: '铁件', timber: '木柱', signal: '信号臂板' };
export const RAIL_UV: Record<string, number> = { brick: 1.3, stone: 3, platform: 3, plank: 2 };
export { merge as mergeOut };
