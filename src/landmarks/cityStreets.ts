/**
 * 杭州城第 3 步：街道、巷子、街坊（2026-12-02）。
 * - 主街（老城 7 条，宽 6 米）和新市场方格路（11 条，宽 6–10 米）按 city-1915.json 铺平色块，过河处做成平板桥（两侧有厚度）。
 * - 巷子：主街之间按城的走向（偏东约 9°）补，南北、东西各隔 80–120 米一条，宽 2–4 米；碰河停、离城墙 14 米停；
 *   吴山（原始地形 ≥ 12 米）、新市场（有自己的方格路）、和主街平行挨得近的地方不补；南北巷随机断开。
 * - 街坊：5 米网格，去掉路、河、城墙边、山坡，剩下连通的一块块，给第 4 步切地块。
 * 用户定的：街巷平色块、不铺石板贴图（远看看不见、会闪、会重复）；主街暂时也不铺石板。
 * 高度：城内地面在 G′ + 0.12，河的岸带在 G′ + 0.18 ~ 0.54（每条河错开 3 厘米）。巷子平地上 G′ + 0.20，离河 45 米以内抬到 G′ + 0.62
 * （岸带以上），主街一律 G′ + 0.70；平行面都错开 ≥ 5 厘米（Z01）。同一类路彼此交叉处同高，但颜色按位置算、两条一模一样，不闪。
 */
import type { PlanTape } from './cityTape';
import * as THREE from 'three';
import { pip } from '../geo/pip';
import { slabTexture } from '../generators/courtyard';

export type P2 = [number, number];
/** riverside 河街（河边石板路，房子沿河排、面朝河）；riverhouse 河房（不画路，这条线是房子后墙临水的位置，房子背朝河）。plotSide：只在这一侧放房子（走向的左法向 × plotSide） */
export interface Road { name: string; kind: 'main' | 'newmarket' | 'lane' | 'riverside' | 'riverhouse'; width: number; pts: P2[]; plotSide?: 1 | -1; /** false：城墙外也画（城门外的一段路） */ clip?: boolean }
export interface CityBlock { id: number; area: number; cx: number; cz: number; x0: number; x1: number; z0: number; z1: number; newMarket: boolean }

export interface StreetsInput {
  streets: { name: string; width?: number; pts: P2[] }[];
  newmarketRoads: { name: string; width?: number; pts: P2[] }[];
  newmarketPoly: P2[];
  ring: P2[];
  axisBearingDeg: number;
  Gat: (x: number, z: number) => number;
  heightAt: (x: number, z: number) => number; // 原始地形（判断吴山）
  inRing: (x: number, z: number) => boolean;
  canalDist: (x: number, z: number) => number;
  canalWidthMax: number;
  /** 河道中线（每 2 米一点）和宽：沿河铺河街、河房 */
  canals: { name: string; w: number; pts: P2[] }[];
  /** 城门（旱门）：门洞中心、往城里的方向；hasStreet = 骨架里有主街穿过；bridge = 门外有过护城河的桥 */
  gates?: { name: string; x: number; z: number; ix: number; iz: number; hasStreet: boolean; bridge: boolean }[];
  /** 不补巷子的地方（留给单独建模的院落，比如胡庆余堂；12-06） */
  laneAvoid?: (x: number, z: number) => boolean;
  /** 杭州城布局记录（录或放），见 cityTape.ts */
  tape?: PlanTape;
  /** 泥路贴图（白堤、苏堤那几张：泥、泥的法线、踩出的旧痕）；不给就用平色块 */
  tex?: { dirt: THREE.Texture; dirtNormal: THREE.Texture; worn: THREE.Texture };
}

const inPoly = (poly: P2[], x: number, z: number) => pip(poly)(x, z); // 分带加速，结果逐位相同（geo/pip.ts）
const segDist = (x: number, z: number, ax: number, az: number, bx: number, bz: number) => { const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz; const t = L > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L)) : 0; return Math.hypot(x - ax - t * dx, z - az - t * dz); };

/** 按固定步长重新取点（折线，拐角保留） */
function resample(pts: P2[], step: number): P2[] {
  const out: P2[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / step));
    for (let k = 1; k <= n; k++) out.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
  }
  return out;
}

export function buildStreets(c: StreetsInput) {
  const T0 = performance.now(), tm: Record<string, number> = {};
  const grp = new THREE.Group();
  grp.name = '杭州城街巷';
  let sd = 19150302; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);

  // ---- 主街、新市场路 ----
  const roads: Road[] = [];
  for (const s of c.streets) roads.push({ name: s.name, kind: 'main', width: Math.max(6, s.width ?? 6), pts: s.pts });
  for (const s of c.newmarketRoads) roads.push({ name: s.name, kind: 'newmarket', width: s.width ?? 6, pts: s.pts });
  // ---- 城门直街（12-03 用户："有几座城门背后没有路，这是合理的吗？"）：骨架的 7 条主街只通到庆春、清泰、望江、凤山四座门。
  //      其余（武林、艮山、候潮、清波）从门洞中心往城里垂直城墙走，每 4 米一点，5 米内碰到已有主街就接上；出城墙圈、上吴山坡（原始地形 ≥ 12）、走满 400 米就停。
  //      宽 5 米，算主街（铺院落时两边排店屋）。门外没有桥的旱门，门外接 30 米路（clip: false，城墙外也画）----
  const gateLog: { name: string; len: number; joined: boolean }[] = [];
  for (const g of c.gates ?? []) {
    if (!g.hasStreet) {
      const pts: P2[] = [[g.x, g.z]];
      let joined = false;
      for (let d = 4; d <= 400; d += 4) {
        const x = g.x + g.ix * d, z = g.z + g.iz * d;
        if (d > 12 && (!c.inRing(x, z) || c.heightAt(x, z) >= 12)) break;
        pts.push([x, z]);
        let near = Infinity;
        for (const r of roads) for (let k = 1; k < r.pts.length; k++) near = Math.min(near, segDist(x, z, r.pts[k - 1][0], r.pts[k - 1][1], r.pts[k][0], r.pts[k][1]));
        if (d > 12 && near < 5) { joined = true; break; }
      }
      if (pts.length > 1) roads.push({ name: `${g.name}直街`, kind: 'main', width: 5, pts });
      gateLog.push({ name: g.name, len: (pts.length - 1) * 4, joined });
    }
    if (!g.bridge) roads.push({ name: `${g.name}外`, kind: 'main', width: 5, pts: [[g.x, g.z], [g.x - g.ix * 30, g.z - g.iz * 30]], clip: false });
  }
  const majorSegs: [number, number, number, number, number][] = []; // ax az bx bz 半宽
  for (const r of roads) for (let i = 1; i < r.pts.length; i++) majorSegs.push([...r.pts[i - 1], ...r.pts[i], r.width / 2]);
  const ringSegs: [number, number, number, number][] = [];
  for (let i = 0; i < c.ring.length; i++) { const a = c.ring[i], b = c.ring[(i + 1) % c.ring.length]; ringSegs.push([a[0], a[1], b[0], b[1]]); }
  const ringDist = (x: number, z: number) => { let m = Infinity; for (const s of ringSegs) m = Math.min(m, segDist(x, z, s[0], s[1], s[2], s[3])); return m; };

  // ---- 巷子：城的走向坐标（u 沿城向北偏东 9°，v 垂直向东）----
  const b = (c.axisBearingDeg * Math.PI) / 180, ax = Math.sin(b), az = -Math.cos(b), px = Math.cos(b), pz = Math.sin(b);
  let ox = 0, oz = 0; for (const [x, z] of c.ring) { ox += x; oz += z; } ox /= c.ring.length; oz /= c.ring.length;
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const [x, z] of c.ring) { const u = (x - ox) * ax + (z - oz) * az, v = (x - ox) * px + (z - oz) * pz; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  const at = (u: number, v: number): P2 => [ox + u * ax + v * px, oz + u * az + v * pz];
  // 巷子这一点能不能有：城里、平地、不在新市场、离河、离城墙、不和主街平行挨着
  const laneOK0 = (x: number, z: number, w: number, dx: number, dz: number) => {
    if (!c.inRing(x, z) || c.heightAt(x, z) >= 12 || inPoly(c.newmarketPoly, x, z)) return false;
    if (c.laneAvoid?.(x, z)) return false;
    if (c.canalDist(x, z) < w / 2 + 1.5) return false;
    if (ringDist(x, z) < 14) return false;
    for (const cs of canalSegs) { // 和河几乎平行、离河 35 米以内：不补（留给沿河的房子，12-03）
      if (x < cs[4] || x > cs[5] || z < cs[6] || z > cs[7]) continue;
      const d = segDist(x, z, cs[0], cs[1], cs[2], cs[3]);
      if (d > 35) continue;
      const sx = cs[2] - cs[0], sz = cs[3] - cs[1], L = Math.hypot(sx, sz) || 1;
      if (Math.abs((sx * dx + sz * dz) / L) > 0.8) return false;
    }
    for (const s of majorSegs) {
      const d = segDist(x, z, s[0], s[1], s[2], s[3]);
      if (d > 40) continue;
      const sx = s[2] - s[0], sz = s[3] - s[1], L = Math.hypot(sx, sz) || 1;
      if (Math.abs((sx * dx + sz * dz) / L) > 0.8) return false; // 和主街几乎平行、40 米以内：不补（主街本身就是这条路）
    }
    return true;
  };
  /** 有杭州城布局记录时照记录走（cityTape.ts，2026-12-08 Part VI 第 9 节） */
  const laneOK = (x: number, z: number, w: number, dx: number, dz: number) => (c.tape ? c.tape.bool('lane', () => laneOK0(x, z, w, dx, dz)) : laneOK0(x, z, w, dx, dz));
  const canalSegs: number[][] = []; // 河道每 10 米一段，带外扩 40 米的包围盒
  for (const cn of c.canals) for (let i = 5; i < cn.pts.length; i += 5) { const [ax0, az0] = cn.pts[i - 5], [bx, bz] = cn.pts[i]; const e = 40 + cn.w / 2; canalSegs.push([ax0, az0, bx, bz, Math.min(ax0, bx) - e, Math.max(ax0, bx) + e, Math.min(az0, bz) - e, Math.max(az0, bz) + e]); }
  const STEP = 8;
  const addLaneRuns = (line: P2[], w: number, dir: P2, name: string, dropP: number, chunk: [number, number]) => {
    // 先按 chunk 长度随机断开，再按 laneOK 切成连续段
    let left = chunk[0] + rnd() * (chunk[1] - chunk[0]), keep = rnd() >= dropP;
    let run: P2[] = [];
    const flush = () => { if (run.length * STEP >= 32) roads.push({ name, kind: 'lane', width: w, pts: run }); run = []; };
    for (const p of line) {
      left -= STEP;
      if (left <= 0) { left = chunk[0] + rnd() * (chunk[1] - chunk[0]); const k2 = rnd() >= dropP; if (k2 !== keep) flush(); keep = k2; }
      if (keep && laneOK(p[0], p[1], w, dir[0], dir[1])) run.push(p); else flush();
    }
    flush();
  };
  // 南北巷（沿 u）
  let nNS = 0, nEW = 0;
  for (let v = v0 + 60 + rnd() * 40; v < v1 - 30; v += 80 + rnd() * 40) {
    const w = 2 + rnd() * 2, ph = rnd() * 6.28, line: P2[] = [];
    for (let u = u0; u <= u1; u += STEP) line.push(at(u, v + 3 * Math.sin(u / 170 + ph)));
    addLaneRuns(line, w, [ax, az], `南北巷${++nNS}`, 0.3, [150, 450]);
  }
  // 东西巷（沿 v）
  for (let u = u0 + 60 + rnd() * 40; u < u1 - 30; u += 80 + rnd() * 40) {
    const w = 2 + rnd() * 2, ph = rnd() * 6.28, line: P2[] = [];
    for (let v = v0; v <= v1; v += STEP) line.push(at(u + 3 * Math.sin(v / 170 + ph), v));
    addLaneRuns(line, w, [px, pz], `东西巷${++nEW}`, 0.15, [200, 600]);
  }

  tm.lanes = Math.round(performance.now() - T0);
  // ---- 河街、河房（2026-12-03 用户同意：沿河的房子和河平行；河边一条河街、偶尔一段房子后墙直接临水）----
  // 每条河两岸各走一遍，按 60–200 米一段随机：75% 河街（中心离河边 1.8 米、宽 3 米），25% 河房（线在河边外 0.4 米）。
  // 只在城里、平地、离城墙 14 米外、不落进别的河里的地方有
  let nRiver = 0;
  for (const cn of c.canals) {
    for (const sg of [1, -1] as const) {
      let left = 0, house = false, run: P2[] = [];
      const flush = () => { if (run.length >= 15) roads.push(house ? { name: `${cn.name}河房${++nRiver}`, kind: 'riverhouse', width: 0, pts: run, plotSide: sg } : { name: `${cn.name}河街${++nRiver}`, kind: 'riverside', width: 3, pts: run, plotSide: sg }); run = []; };
      for (let i = 0; i < cn.pts.length; i++) {
        const a = cn.pts[Math.max(0, i - 1)], bb = cn.pts[Math.min(cn.pts.length - 1, i + 1)];
        let dx = bb[0] - a[0], dz = bb[1] - a[1]; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
        left -= 2;
        if (left <= 0) { flush(); left = 60 + rnd() * 140; house = rnd() < 0.25; }
        const off = cn.w / 2 + (house ? 0.4 : 1.8), x = cn.pts[i][0] - dz * off * sg, z = cn.pts[i][1] + dx * off * sg;
        const ok = c.inRing(x, z) && c.heightAt(x, z) < 12 && ringDist(x, z) > 14 && c.canalDist(x, z) > (house ? 0.2 : 1.6) - 0.01 && !inPoly(c.newmarketPoly, x, z);
        if (ok) { if (i % 3 === 0) run.push([x, z]); } else flush(); // 每 6 米一点
      }
      flush();
    }
  }
  // ---- 画路：平色块（顶面朝上）+ 主街两侧 0.6 米厚的侧面（过河处就是平板桥）----
  const hsh = (i: number, j: number) => { const h = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return h - Math.floor(h); };
  const vn = (x: number, z: number) => { const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j, ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz); return (hsh(i, j) * (1 - ux) + hsh(i + 1, j) * ux) * (1 - uz) + (hsh(i, j + 1) * (1 - ux) + hsh(i + 1, j + 1) * ux) * uz; };
  // 比城内地面（0.19, 0.172, 0.145）浅：远看看得出路网。主街再浅一点；新市场路是新铺的碎石路，灰白（照片《新市场新路基》，12-03）
  const BASE = c.tex
    ? { lane: [0.62, 0.6, 0.57], main: [0.6, 0.6, 0.59], newmarket: [0.34, 0.335, 0.32], riverside: [0.58, 0.58, 0.57], riverhouse: [0, 0, 0] } as const // 有贴图时顶点色只调深浅（乘贴图）
    : { lane: [0.255, 0.238, 0.21], main: [0.29, 0.274, 0.245], newmarket: [0.34, 0.335, 0.32], riverside: [0.27, 0.26, 0.235], riverhouse: [0, 0, 0] } as const;
  const roadCol = (x: number, z: number, k: Road['kind']): [number, number, number] => { const f = 0.86 + 0.2 * vn(x / 140, z / 140) + 0.08 * vn(x / 30 + 5, z / 30 + 5); const B = BASE[k]; return [B[0] * f, B[1] * f, B[2] * f]; };
  const nearCanal = c.canalWidthMax / 2 + 45;
  const yAt = (x: number, z: number, k: Road['kind']) => {
    const G = c.inRing(x, z) ? c.Gat(x, z) : Math.max(c.Gat(x, z), c.heightAt(x, z));
    if (k === 'riverside') return G + 0.68; // 河边巷子 +0.62，河街高 6 厘米
    if (k !== 'lane') return G + 0.7;
    const d = c.canalDist(x, z);
    const t = d < 45 ? 1 : d < 60 ? 1 - (d - 45) / 15 : 0; // 河边 45 米内（岸带）抬高，45–60 米过渡
    return G + 0.2 + 0.42 * t;
  };
  void nearCanal;
  // 路面三种（12-03 用户："大路用石板路，小路类似白堤苏堤上的泥土路，但是没有砖块"；新市场保持碎石、河街石板）：
  // stone = 主街、城门直街、河街（条石横铺，院子那张错缝条石贴图，一张 4 米）；dirt = 巷子（白堤苏堤的泥路贴图，不要石径）；gravel = 没贴图时的平色块（新市场原来也是，12-03 改按宽分石板、泥路）。
  // 贴图坐标按沿路距离铺（u 横向、v 沿路，米），石缝、泥纹顺着路走（同城墙，R12）
  type Buf = { pos: number[]; nor: number[]; col: number[]; uv: number[] };
  const bufs: Record<'stone' | 'dirt' | 'gravel', Buf> = { stone: { pos: [], nor: [], col: [], uv: [] }, dirt: { pos: [], nor: [], col: [], uv: [] }, gravel: { pos: [], nor: [], col: [], uv: [] } };
  // 12-03 用户："优化满城（旗下）里的街道，主干道是石路，小路是泥土路"：新市场的路按宽分，≥ 8 米（湖滨、延龄、平海、迎紫、兴武）石板，6 米泥路；颜色跟城里的大路、巷子一样。路高、侧面不变
  const nmMain = (r: Road) => r.width >= 8;
  const surf = (r: Road) => (!c.tex ? 'gravel' : r.kind === 'lane' ? 'dirt' : r.kind === 'newmarket' ? (nmMain(r) ? 'stone' : 'dirt') : 'stone');
  const colKind = (r: Road): Road['kind'] => (c.tex && r.kind === 'newmarket' ? (nmMain(r) ? 'main' : 'lane') : r.kind);
  let cur: Buf = bufs.gravel;
  const push = (p: number[], n: number[], cc: number[], uv: number[] = [0, 0]) => { cur.pos.push(...p); cur.nor.push(...n); cur.col.push(...cc); cur.uv.push(...uv); };
  let laneLen = 0, mainLen = 0;
  // 主街只画到城墙为止（12-03：主街伸出城门，在护城河上悬着一块板、到水中间就断了）；出城门过护城河的是城门外的桥（city.ts）
  const drawList: { r: Road; P: P2[] }[] = [];
  for (const r of roads) {
    if (r.kind === 'riverhouse') continue;
    const P0 = r.kind === 'lane' || r.kind === 'riverside' ? r.pts : resample(r.pts, 4);
    if (r.kind !== 'main' || r.clip === false) { drawList.push({ r, P: P0 }); continue; }
    let run: P2[] = [];
    for (const q of P0) { if (c.inRing(q[0], q[1])) run.push(q); else { if (run.length > 1) drawList.push({ r, P: run }); run = []; } }
    if (run.length > 1) drawList.push({ r, P: run });
  }
  for (const { r, P } of drawList) {
    if (P.length < 2) continue;
    const hw = r.width / 2;
    cur = bufs[surf(r)];
    const ck = colKind(r);
    const sAt: number[] = [0]; for (let i = 1; i < P.length; i++) sAt.push(sAt[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    const L: number[][] = [], R: number[][] = [];
    for (let i = 0; i < P.length; i++) {
      const a = P[Math.max(0, i - 1)], bb = P[Math.min(P.length - 1, i + 1)];
      let dx = bb[0] - a[0], dz = bb[1] - a[1]; const n = Math.hypot(dx, dz) || 1; dx /= n; dz /= n;
      const nx = -dz, nz = dx, y = yAt(P[i][0], P[i][1], r.kind) - (r.kind !== 'lane' && surf(r) === 'dirt' ? 0.08 : 0); // 新市场 6 米泥路比石板路低 8 厘米：同高时十字路口两张路面叠着，泥路三角冒到石板上（2026-12-05 用户：石头路优先盖在泥路上面）
      L.push([P[i][0] + nx * hw, y, P[i][1] + nz * hw]); R.push([P[i][0] - nx * hw, y, P[i][1] - nz * hw]);
    }
    for (let i = 1; i < P.length; i++) {
      const seg = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
      if (r.kind === 'lane') laneLen += seg; else mainLen += seg;
      const q = [L[i - 1], R[i - 1], R[i], L[i]];
      const cs = q.map((p) => roadCol(p[0], p[2], ck));
      const quv = [[hw, sAt[i - 1]], [-hw, sAt[i - 1]], [-hw, sAt[i]], [hw, sAt[i]]];
      for (const k of [0, 2, 1, 0, 3, 2]) push(q[k], [0, 1, 0], cs[k], quv[k]);
      if (r.kind === 'main' || r.kind === 'newmarket') for (const [A, B, s] of [[L, L, 1], [R, R, -1]] as [number[][], number[][], number][]) { // 两侧侧面
        const a0 = A[i - 1], a1 = B[i], dx = a1[0] - a0[0], dz = a1[2] - a0[2], n = Math.hypot(dx, dz) || 1, nn = [(-dz / n) * s, 0, (dx / n) * s];
        const sc = roadCol(a0[0], a0[2], ck).map((v) => v * 0.7);
        const v4 = [a0, a1, [a1[0], a1[1] - 0.6, a1[2]], [a0[0], a0[1] - 0.6, a0[2]]];
        const suv = [[sAt[i - 1], 0.6], [sAt[i], 0.6], [sAt[i], 0], [sAt[i - 1], 0]];
        for (const k of [0, 1, 2, 0, 2, 3]) push(v4[k], nn, sc, suv[k]);
      }
    }
  }
  const mats = roadMaterials(c.tex);
  let triCount = 0;
  for (const k of ['stone', 'dirt', 'gravel'] as const) {
    const b = bufs[k]; if (!b.pos.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    const mesh = new THREE.Mesh(g, mats[k]);
    mesh.name = { stone: '杭州城石板路', dirt: '杭州城泥路', gravel: '杭州城碎石路' }[k]; mesh.receiveShadow = true; mesh.userData.noCastShadow = true;
    grp.add(mesh);
    triCount += b.pos.length / 9;
  }

  tm.mesh = Math.round(performance.now() - T0);
  // ---- 街坊：5 米网格，路（含两边 1 米）、河、城墙边 10 米、山坡挖掉，剩下的连通块 ----
  let bx0 = Infinity, bx1 = -Infinity, bz0 = Infinity, bz1 = -Infinity;
  for (const [x, z] of c.ring) { bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x); bz0 = Math.min(bz0, z); bz1 = Math.max(bz1, z); }
  const CS = 5, W = Math.ceil((bx1 - bx0) / CS), Hh = Math.ceil((bz1 - bz0) / CS);
  const ids = new Int32Array(W * Hh); // 0 = 不能盖房，-1 = 可以（待编号），>0 街坊号
  for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) {
    const x = bx0 + (i + 0.5) * CS, z = bz0 + (j + 0.5) * CS;
    ids[j * W + i] = c.inRing(x, z) && c.heightAt(x, z) < 12 && c.canalDist(x, z) >= 1.5 ? -1 : 0;
  }
  const stamp = (ax0: number, az0: number, ax1: number, az1: number, r: number) => {
    const i0 = Math.max(0, Math.floor((Math.min(ax0, ax1) - r - bx0) / CS)), i1 = Math.min(W - 1, Math.floor((Math.max(ax0, ax1) + r - bx0) / CS));
    const j0 = Math.max(0, Math.floor((Math.min(az0, az1) - r - bz0) / CS)), j1 = Math.min(Hh - 1, Math.floor((Math.max(az0, az1) + r - bz0) / CS));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (segDist(bx0 + (i + 0.5) * CS, bz0 + (j + 0.5) * CS, ax0, az0, ax1, az1) < r) ids[j * W + i] = 0;
  };
  for (const s of ringSegs) stamp(s[0], s[1], s[2], s[3], 10);
  const base = ids.slice(); // 没扣路的可建格子（城里、平地、不在河里、离城墙 10 米外）：院落用它 + 自己的 2 米网格避让路面
  for (const r of roads) if (r.kind !== 'riverhouse') for (let i = 1; i < r.pts.length; i++) stamp(r.pts[i - 1][0], r.pts[i - 1][1], r.pts[i][0], r.pts[i][1], Math.max(r.width / 2 + 1, CS * 0.75)); // 至少 0.75 格：斜着的窄巷也要把格子切断（4 连通）
  const blocks: CityBlock[] = [];
  const stack: number[] = [];
  for (let s0 = 0; s0 < ids.length; s0++) {
    if (ids[s0] !== -1) continue;
    const id = blocks.length + 1; let n = 0, sx = 0, sz = 0, mi0 = W, mi1 = 0, mj0 = Hh, mj1 = 0, nm = 0;
    ids[s0] = id; stack.push(s0);
    const members: number[] = [];
    while (stack.length) {
      const k = stack.pop()!, i = k % W, j = (k - i) / W; members.push(k);
      n++; sx += i; sz += j; mi0 = Math.min(mi0, i); mi1 = Math.max(mi1, i); mj0 = Math.min(mj0, j); mj1 = Math.max(mj1, j);
      if (inPoly(c.newmarketPoly, bx0 + (i + 0.5) * CS, bz0 + (j + 0.5) * CS)) nm++;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const i2 = i + di, j2 = j + dj; if (i2 < 0 || j2 < 0 || i2 >= W || j2 >= Hh) continue; const k2 = j2 * W + i2; if (ids[k2] === -1) { ids[k2] = id; stack.push(k2); } }
    }
    if (n * CS * CS < 400) { for (const k of members) ids[k] = 0; continue; } // 400 平方米以下的碎块不算
    blocks.push({ id, area: n * CS * CS, cx: bx0 + (sx / n + 0.5) * CS, cz: bz0 + (sz / n + 0.5) * CS, x0: bx0 + mi0 * CS, x1: bx0 + (mi1 + 1) * CS, z0: bz0 + mj0 * CS, z1: bz0 + (mj1 + 1) * CS, newMarket: nm > n / 2 });
  }
  // 删掉碎块后编号不连续：重新编号
  const remap = new Map<number, number>(); blocks.forEach((bk, k) => { remap.set(bk.id, k + 1); bk.id = k + 1; });
  for (let k = 0; k < ids.length; k++) if (ids[k] > 0) ids[k] = remap.get(ids[k]) ?? 0;
  const baseAt = (x: number, z: number) => { const i = Math.floor((x - bx0) / CS), j = Math.floor((z - bz0) / CS); return i >= 0 && j >= 0 && i < W && j < Hh && base[j * W + i] !== 0; };
  const blockAt = (x: number, z: number) => { const i = Math.floor((x - bx0) / CS), j = Math.floor((z - bz0) / CS); return i < 0 || j < 0 || i >= W || j >= Hh ? 0 : ids[j * W + i]; };

  const rl = (k: string) => +(roads.filter((r) => r.kind === k).reduce((a, r) => a + r.pts.length * 6, 0) / 1000).toFixed(1);
  const stats = { gateStreets: gateLog, riversideKm: rl('riverside'), riverhouseKm: rl('riverhouse'), lanes: roads.filter((r) => r.kind === 'lane').length, laneKm: +(laneLen / 1000).toFixed(1), mainKm: +(mainLen / 1000).toFixed(1), blocks: blocks.length, blockAreaKm2: +(blocks.reduce((s, bk) => s + bk.area, 0) / 1e6).toFixed(2), triangles: triCount, msLanes: tm.lanes, msMesh: tm.mesh, msTotal: Math.round(performance.now() - T0) };
  return { group: grp, dirtMaterial: mats.dirt, roads, blocks, blockAt, baseAt, grid: { x0: bx0, z0: bz0, cell: CS, W, H: Hh, ids }, stats };
}

/** 街巷三种路面材质。石板：院子那张错缝条石贴图（一张 4 米），顶点色调深浅。泥路：白堤苏堤的泥、泥法线、踩痕三张（克隆一份，不改白堤苏堤的重复次数），
 *  一张 2.5 米，按位置混一点踩痕、深浅斑块；不要石径（用户："没有砖块"）。碎石：平色块 */
function roadMaterials(tex?: { dirt: THREE.Texture; dirtNormal: THREE.Texture; worn: THREE.Texture }) {
  const stoneMap = slabTexture();
  stoneMap.repeat.set(1 / 4, 1 / 4);
  const stone = new THREE.MeshStandardMaterial({ map: stoneMap, vertexColors: true, roughness: 0.95, side: THREE.DoubleSide, userData: { envScale: 0.3 } });
  const gravel = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide, userData: { envScale: 0.3 } });
  if (!tex) return { stone: gravel, dirt: gravel, gravel };
  const TILE = 2.5;
  const dm = tex.dirt.clone(), dn = tex.dirtNormal.clone(), dw = tex.worn.clone();
  for (const t of [dm, dn, dw]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / TILE, 1 / TILE); t.needsUpdate = true; }
  const dirt = new THREE.MeshStandardMaterial({ map: dm, normalMap: dn, normalScale: new THREE.Vector2(0.9, 0.9), vertexColors: true, roughness: 1, metalness: 0, side: THREE.DoubleSide, userData: { envScale: 0.3 } });
  dirt.onBeforeCompile = (sh) => {
    sh.uniforms.tWorn = { value: dw };
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D tWorn;
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y); }`)
      .replace('#include <map_fragment>', `
vec2 m = vMapUv * ${TILE.toFixed(1)};
vec3 dirtC = texture2D(map, vMapUv).rgb;
float wornW = smoothstep(0.35, 0.75, vn(m * 0.35 + 3.0)) * (1.0 - smoothstep(0.4, 1.0, abs(m.x)));
dirtC = mix(dirtC, texture2D(tWorn, m / 2.0).rgb * 1.15, wornW * 0.5);
dirtC *= 0.82 + 0.3 * vn(m * 0.45 + 11.0);
diffuseColor.rgb *= dirtC * vec3(0.95, 0.9, 0.85);`);
  };
  dirt.customProgramCacheKey = () => 'city-dirt-road';
  return { stone, dirt, gravel };
}
