import { PlanTape, TapeMismatch, sampleHash } from './cityTape';
import * as THREE from 'three';
import { recomputeTerrainNormals } from '../scene/terrainNormals';
import { pip } from '../geo/pip';
import { buildStreets } from './cityStreets';
import { buildHouses } from './cityHouses';
import { buildCityTrees } from './cityTrees';
import { createGardenWall } from '../generators/gardenWall';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHall } from '../generators/hall';

/**
 * 杭州城（1915 年前后，C 类背景）第 1 步：城的范围——城墙、城门、城内地面。
 * 数据：data/geo/city-1915.json（第 ② 步把 1913–1915 老地图对齐到模型坐标描的骨架，见 docs/research/杭州城_调研.md 第 8 节）。
 * 2026-12-02 用户："先把杭州城的范围和街道勾勒出来，而不是一下子就上房屋。"
 *
 * - 城墙：1915 年还在的东、北、南三面和西墙北段立墙；西面临湖钱塘门—涌金门—清波门段 1912–1914 已拆，不立。
 *   墙高 8 米、底宽 7 米、顶宽 5 米（[推测]：杭州城墙"高三丈"上下），外侧一道垛墙；墙脚、墙顶顺着地形（每 4 米取地面高、前后平均）。
 * - 城门：1915 年在的旱门做城台（比墙宽高一点，两面画门洞）+ 上面一座两层重檐城楼（构件库"杭州厅堂"）；水门只做低拱口。存疑的（清波门）不做城楼，只留城台。
 * - 城内地面：城墙圈里（含已拆的西墙线）铺一层灰土色地面，贴着地形走；吴山等 12 米以上的坡不铺。
 */
export interface CityData {
  wall: { name: string; standing: boolean; pts: [number, number][] }[];
  canals?: { name: string; width?: number; pts: [number, number][]; /** 只从这一点开始画水面、驳岸、岸带（中线数据不动：院落、街巷按完整中线算，改中线会让全城随机院落重排，12-03） */ drawFrom?: [number, number] }[];
  gates: { name: string; kind: string; exists_1915: boolean | null; ruin?: boolean; x: number; z: number }[];
  streets?: { name: string; width?: number; pts: [number, number][] }[];
  qiying?: { polygon: [number, number][]; newmarket_roads: { name: string; width?: number; pts: [number, number][] }[] };
  extent?: { axis_bearing_deg?: number };
}

export async function createCity(d: CityData, c: {
  /** 原始地面高（不含为河道挖下去的格子；main.ts 传 vegHeightAt） */
  /** 分阶段出图（12-03 加载优化）：每段生成完调一下、await 它，让主线程画一帧、响应拖动。不给就一口气生成（视频出片、?nostage） */
  yieldFn?: () => Promise<void>;
  heightAt: (x: number, z: number) => number; wallMat: THREE.Material; /** 城墙顶走道、垛墙顶（铺地条石） */ wallTopMat?: THREE.Material; groundTex?: THREE.Texture;
  terrainMeta: { x0: number; z0: number; cell: number; nx: number; nz: number };
  /** 地形网格（城外岸带用地形自己的材质、splat 权重和顶点色，接缝看不出） */
  terrainMesh?: THREE.Mesh;
  /** 这一点在不在西湖里（岸带不铺进湖；护城河一带今天也是水格子，不能按"原地形是水"判断） */
  inLake?: (x: number, z: number) => boolean;
  reserve?: { box: [number, number, number, number]; at: (x: number, z: number) => boolean };
  /** 城墙断口（12-06 railway 分支：铁路斜穿城墙的豁口）：墙中线上离 (x, z) 不到 half 米的地方不建墙，两头封口（同城门处的断头） */
  wallBreaks?: { x: number; z: number; half: number }[];
  /** 不补巷子的地方（单独建模的院落，12-06 胡庆余堂） */
  laneAvoid?: (x: number, z: number) => boolean;
  /** 湖面数据的所有外环（今天地图上的水面）：城墙边今天才有的小水面要填掉 */
  lakeRings?: [number, number][][];
  /** 城里的河、护城河的水面材质（西湖的静水版，见 water.ts calmMaterial）；不给就用原来的深色、偏蓝材质 */
  canalWater?: THREE.Material;
  /** 城里的河水面由外面做（单独一面镜子，main.ts createCanalWater）：给了就不在这里建城里河道的水面网格，几何放在 userData.innerWaterPos */
  innerWaterExternal?: boolean;
  /** 杭州城布局记录（录或放，2026-12-08 Part VI 第 9 节，cityTape.ts）：放的时候先比城里抽样的输入，对不上就不用 */
  tape?: PlanTape;
  /** 泥路贴图（白堤苏堤那几张），城里巷子、窄弄用 */
  roadTex?: { dirt: THREE.Texture; dirtNormal: THREE.Texture; worn: THREE.Texture };
}): Promise<THREE.Group> {
  const grp = new THREE.Group();
  grp.name = '杭州城';
  let tapeFailed = '';
  const ct0 = performance.now(), ctime: [string, number][] = [], cmark = (l: string) => ctime.push([l, Math.round(performance.now() - ct0)]); // 分段计时（加载慢排查，12-03）
  // ---- 城内平缓地面 G′（2026-12-02 用户：侧面看河床不对、河的颜色突然变化）----
  // 原始地形是今天的高程扣掉房屋算的，城里高高低低（同一条河两岸差 6–8 米），河面跟着起伏、交汇处对不上。
  // 1915 年城内除吴山外基本是平地：原始地形（水面按 1 米）做大范围平滑（盒式模糊半径 12 格 ≈ 150 米，两遍），
  // 山脚过渡：原始 ≥ 12 米处取原值，8–12 米之间线性过渡。城墙、城门、城内地面、河岸、河面都按它放。
  const { x0: TX0, z0: TZ0, cell: TC } = c.terrainMeta;
  let bx0 = Infinity, bx1 = -Infinity, bz0 = Infinity, bz1 = -Infinity;
  for (const w of d.wall) for (const [x, z] of w.pts) { bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x); bz0 = Math.min(bz0, z); bz1 = Math.max(bz1, z); }
  const GI0 = Math.floor((bx0 - 400 - TX0) / TC), GI1 = Math.ceil((bx1 + 400 - TX0) / TC), GJ0 = Math.floor((bz0 - 400 - TZ0) / TC), GJ1 = Math.ceil((bz1 + 400 - TZ0) / TC);
  const GW = GI1 - GI0 + 1, GH = GJ1 - GJ0 + 1;
  const raw = new Float32Array(GW * GH);
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) raw[j * GW + i] = Math.max(c.heightAt(TX0 + (GI0 + i) * TC, TZ0 + (GJ0 + j) * TC), 1.0);
  const blur = (a: Float32Array, r: number) => {
    const t = new Float32Array(a.length), o = new Float32Array(a.length);
    for (let j = 0; j < GH; j++) { let sum = 0, n = 0; for (let i = -r; i < GW + r; i++) { const add = i + r, rem = i - r - 1; if (add >= 0 && add < GW) { sum += a[j * GW + add]; n++; } if (rem >= 0 && rem < GW) { sum -= a[j * GW + rem]; n--; } if (i >= 0 && i < GW) t[j * GW + i] = sum / n; } }
    for (let i = 0; i < GW; i++) { let sum = 0, n = 0; for (let j = -r; j < GH + r; j++) { const add = j + r, rem = j - r - 1; if (add >= 0 && add < GH) { sum += t[add * GW + i]; n++; } if (rem >= 0 && rem < GH) { sum -= t[rem * GW + i]; n--; } if (j >= 0 && j < GH) o[j * GW + i] = sum / n; } }
    return o;
  };
  const sm = blur(blur(raw, 12), 12);
  const Gg = new Float32Array(GW * GH);
  for (let k = 0; k < Gg.length; k++) { const h0 = raw[k], w = Math.min(1, Math.max(0, (h0 - 8) / 4)); Gg[k] = sm[k] * (1 - w) + h0 * w; }
  const Gat = (x: number, z: number) => {
    const fx = (x - TX0) / TC - GI0, fz = (z - TZ0) / TC - GJ0;
    if (fx < 0 || fz < 0 || fx >= GW - 1 || fz >= GH - 1) return Math.max(c.heightAt(x, z), 0.3);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    return Gg[j * GW + i] * (1 - u) * (1 - v) + Gg[j * GW + i + 1] * u * (1 - v) + Gg[(j + 1) * GW + i] * (1 - u) * v + Gg[(j + 1) * GW + i + 1] * u * v;
  };
  const ground = Gat;
  grp.userData.groundAt = Gat; // 以后放院落、城里的树用
  // 城墙尺寸（2026-12-03 用户："城墙靠外面的应该有城垛子""城墙高度是否正确？"）：调研——清代城高约 9 米（英文维基）、照片里城台 7–9 米。
  // 墙身 7.5 米 + 外侧垛墙 1 米 + 垛子 0.9 米 → 垛子顶 9.4 米。底宽 7、顶宽 5 [推测]
  const H = 7.5, BOT = 7, TOP = 5, PARA = 1.0;
  const MERLON = { len: 1.6, gap: 1.0, h: 0.9, t: 0.48, inset: 0.06 }; // 垛子：长 1.6、垛口 1.0、高 0.9、厚 0.48，比垛墙外皮往里收 6 厘米（不共面，Z01）
  /** 条石贴图坐标（一块约 4 米见方）：竖面 u 沿墙（x + z）、v 按高；水平面（墙顶、城台顶、桥面）按水平铺——全按竖面算，墙顶会拉成一道道条纹（12-03） */
  const stoneUV = (g: THREE.BufferGeometry) => {
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const pa = g.getAttribute('position'), na = g.getAttribute('normal'), uv = new Float32Array(pa.count * 2);
    for (let k = 0; k < pa.count; k++) { const flat = Math.abs(na.getY(k)) > 0.7; uv[k * 2] = (flat ? pa.getX(k) : pa.getX(k) + pa.getZ(k)) / 4; uv[k * 2 + 1] = (flat ? pa.getZ(k) : pa.getY(k)) / 4; }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  };

  cmark('平缓地面 G′'); if (c.yieldFn) await c.yieldFn();
  // ---- 城门的位置（12-03 用户："有些城门为什么不在城墙，而在外面"）：骨架里城门是在老地图上单独点的，没和描的城墙线对齐，
  //      武林门离墙 70 米、凤山门 30、庆春门 26、艮山门 14。改：挪到墙上——旱门挪到 120 米内主街穿墙的那一点（门正对着街），没有就挪到最近的墙上；
  //      水门挪到 120 米内河道穿墙的那一点。120 米内没有立着的墙（城墙已拆的那段）就不建 ----
  const standing = d.wall.filter((w) => w.standing);
  const segX = (a: [number, number], b: [number, number], c2: [number, number], e: [number, number]): [number, number] | null => {
    const dx = b[0] - a[0], dz = b[1] - a[1], fx = e[0] - c2[0], fz = e[1] - c2[1], den = dx * fz - dz * fx;
    if (Math.abs(den) < 1e-9) return null;
    const t = ((c2[0] - a[0]) * fz - (c2[1] - a[1]) * fx) / den, u = ((c2[0] - a[0]) * dz - (c2[1] - a[1]) * dx) / den;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + dx * t, a[1] + dz * t] : null;
  };
  const nearestOnWall = (x: number, z: number): { p: [number, number]; dir: [number, number]; d: number } => {
    let best = { p: [x, z] as [number, number], dir: [1, 0] as [number, number], d: Infinity };
    for (const w of standing) for (let k = 1; k < w.pts.length; k++) {
      const [ax, az] = w.pts[k - 1], [bx, bz] = w.pts[k], L = Math.hypot(bx - ax, bz - az), t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (L * L)));
      const px = ax + t * (bx - ax), pz = az + t * (bz - az), dd = Math.hypot(px - x, pz - z);
      if (dd < best.d) best = { p: [px, pz], dir: [(bx - ax) / L, (bz - az) / L], d: dd };
    }
    return best;
  };
  const gateSpots: { name: string; kind: string; exists: boolean | null; x: number; z: number; dir: [number, number]; moved: number; hasStreet: boolean; half: number; cw: number }[] = [];
  for (const gt of d.gates) {
    if (gt.exists_1915 === false) continue;
    const lines = gt.kind === '旱门' ? (d.streets ?? []).map((st) => st.pts) : (d.canals ?? []).map((cn) => cn.pts);
    const lineW = gt.kind === '旱门' ? [] : (d.canals ?? []).map((cn) => cn.width ?? 8);
    let cand: [number, number] | null = null, cd = 120, cw = 0;
    for (const w of standing) for (let k = 1; k < w.pts.length; k++) for (const ln of lines) for (let q = 1; q < ln.length; q++) {
      const X = segX(w.pts[k - 1], w.pts[k], ln[q - 1], ln[q]);
      if (X) { const dd = Math.hypot(X[0] - gt.x, X[1] - gt.z); if (dd < cd) { cd = dd; cand = X; cw = lineW[lines.indexOf(ln)] ?? 0; } }
    }
    const nw = nearestOnWall(cand ? cand[0] : gt.x, cand ? cand[1] : gt.z);
    if (!cand && nw.d > 120) continue; // 120 米内没有立着的墙（城墙已拆的那段）
    if (gt.kind !== '旱门' && !cand) continue; // 水门 120 米内没有河穿墙（武林水门、东水门）：先不画（12-03 用户定，以后补河道再加）
    const p0 = nw.p;
    gateSpots.push({ name: gt.name, kind: gt.kind, exists: gt.exists_1915, x: p0[0], z: p0[1], dir: nw.dir, moved: Math.round(Math.hypot(p0[0] - gt.x, p0[1] - gt.z)), hasStreet: !!cand, half: gt.kind === '旱门' ? 12 : Math.max(7, cw / 2 + 4), cw });
  }
  grp.userData.gates = gateSpots.map((g) => ({ name: g.name, moved: g.moved }));
  const TW = 24; // 城台沿墙长
  const nearGate = (x: number, z: number) => gateSpots.some((g) => Math.hypot(g.x - x, g.z - z) < g.half - 0.5); // 旱门、水门处城墙都断开，断头藏在城台里

  cmark('城门定位'); if (c.yieldFn) await c.yieldFn();
  // ---- 城墙：每段沿线每 4 米取一点，断面梯形 + 外侧垛墙；旱门处断开（断头藏在城台里）；垛墙上一排垛子 ----
  const wallGeo: THREE.BufferGeometry[] = [];
  const sample = (pts: [number, number][], step: number) => {
    const out: [number, number][] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / step));
      for (let k = i === 0 ? 0 : 1; k <= n; k++) out.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
    }
    return out;
  };
  // 一个闭合墙圈的方向：用来确定"外侧"（垛墙在外侧）
  const ring = d.wall.flatMap((w) => w.pts);
  let area = 0;
  for (let i = 0; i < ring.length; i++) { const [x1, z1] = ring[i], [x2, z2] = ring[(i + 1) % ring.length]; area += x1 * z2 - x2 * z1; }
  const outSign = area > 0 ? -1 : 1; // 法向 (−dz, dx) 乘这个符号指向圈外
  const merlons: THREE.BufferGeometry[] = [];
  let merlonN = 0;
  const topPos: number[] = [], topUv: number[] = []; // 墙顶走道、垛墙顶
  for (const w of standing) {
    const all = sample(w.pts, 2);
    // 按城门切成几段
    const runs: [number, number][][] = []; let cur: [number, number][] = [];
    for (const p0 of all) { if (nearGate(p0[0], p0[1]) || (c.wallBreaks ?? []).some((b) => Math.hypot(b.x - p0[0], b.z - p0[1]) < b.half)) { if (cur.length > 1) runs.push(cur); cur = []; } else cur.push(p0); }
    if (cur.length > 1) runs.push(cur);
    for (const run of runs) {
      const pts = run.filter((_, k) => k % 2 === 0 || k === run.length - 1);
      if (pts.length < 2) continue;
      const g0 = pts.map(([x, z]) => ground(x, z));
      const gs = g0.map((_, i) => { let s2 = 0, n = 0; for (let k = Math.max(0, i - 3); k <= Math.min(g0.length - 1, i + 3); k++) { s2 += g0[k]; n++; } return s2 / n; });
      const pos: number[] = [];
      const nrm = (i: number) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(-(b[1] - a[1]) / l) * outSign, ((b[0] - a[0]) / l) * outSign]; };
      // 断面（相对中线的偏移 o（正 = 外侧），高 y）：内墙脚 → 内墙顶 → 外墙顶（垛墙内侧脚）→ 垛墙顶 → 外墙顶外沿 → 外墙脚
      // 墙脚：内外两侧各按自己那一侧的实际地面往下埋 1.2 米（原来两侧都按中线地面 − 1，坡上低的一侧墙脚悬空、露出墙面）
      const footY = (i: number, o: number) => { const [nx, nz] = nrm(i), x = pts[i][0] + nx * o, z = pts[i][1] + nz * o; return Math.min(ground(x, z), c.heightAt(x, z), gs[i]) - 1.2; };
      const fIn = pts.map((_, i) => footY(i, -BOT / 2)), fOut = pts.map((_, i) => footY(i, BOT / 2));
      const prof = (i: number): [number, number][] => { const g = gs[i]; return [
        [-BOT / 2, fIn[i]], [-TOP / 2, g + H], [TOP / 2 - 0.6, g + H], [TOP / 2 - 0.6, g + H + PARA], [TOP / 2, g + H + PARA], [BOT / 2, fOut[i]],
      ]; };
      const P = (i: number, o: number, y: number) => { const [nx, nz] = nrm(i); return [pts[i][0] + nx * o, y, pts[i][1] + nz * o]; };
      // 贴图坐标按"沿墙走了多远"算（12-03 用户：山上城墙一条一条的黑色条纹——墙顶按东西南北方向铺贴图，石缝和城墙斜交，
      // 山上城墙拐来拐去就成了斜条纹）：墙面 (沿墙, 高)，墙顶、垛墙顶 (沿墙, 离中线)，石缝永远顺着墙走。一块条石约 4 米
      const sAt: number[] = [0]; for (let i = 1; i < pts.length; i++) sAt.push(sAt[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      const flatK = [false, true, false, true, false]; // 断面第 k 段：内墙面、墙顶走道、垛墙内面、垛墙顶、外墙面
      const uvs: number[] = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const pa = prof(i), pb = prof(i + 1);
        for (let k = 0; k < pa.length - 1; k++) {
          const a0 = P(i, ...pa[k]), a1 = P(i, ...pa[k + 1]), b0 = P(i + 1, ...pb[k]), b1 = P(i + 1, ...pb[k + 1]);
          // 墙顶、垛墙顶单独一块，用铺地条石贴图（桥面 deck.jpg，石块约 0.6 米、两个方向都是短缝），坐标 (沿墙, 离中线) 米。
          // 12-03 用户两次说山上城墙有黑条纹：用竖墙那张贴图（大石块、贯穿的水平灰缝）铺墙顶，按世界方向铺出斜纹、按离中线铺出贯穿全长的长线、
          // 固定一行取样又抹成一格一格的横纹——竖墙贴图不适合铺地面
          if (flatK[k]) {
            topPos.push(...a0, ...b0, ...b1, ...a0, ...b1, ...a1);
            const T = (si: number, pr: [number, number]) => [sAt[si], pr[0]];
            topUv.push(...T(i, pa[k]), ...T(i + 1, pb[k]), ...T(i + 1, pb[k + 1]), ...T(i, pa[k]), ...T(i + 1, pb[k + 1]), ...T(i, pa[k + 1]));
            continue;
          }
          pos.push(...a0, ...b0, ...b1, ...a0, ...b1, ...a1);
          // 墙面竖向坐标 = 离这一点墙中线地面的高度，不是绝对海拔。墙面贴图（wall.jpg）靠底有一道很深的石带，原来按绝对海拔铺，
          // 它在全城落在同一海拔上：平地是一条水平线，城墙爬山时斜着切过墙面，山上起起伏伏就是一道道斜黑带
          // （12-03 用户三次说山上城墙有黑条纹；前两次只改了墙顶，这次关掉阴影、逐像素打射线、凑近看才找到）
          const U = (si: number, pr: [number, number]) => [sAt[si] / 4, (pr[1] - gs[si]) / 4];
          uvs.push(...U(i, pa[k]), ...U(i + 1, pb[k]), ...U(i + 1, pb[k + 1]), ...U(i, pa[k]), ...U(i + 1, pb[k + 1]), ...U(i, pa[k + 1]));
        }
      }
      for (const e of [0, pts.length - 1]) { // 两头封口（城墙拆掉的地方、城门里）：端面 (离中线, 高)
        const prr = prof(e), pr = prr.map(([o, y]) => P(e, o, y));
        for (let k = 1; k < pr.length - 1; k++) { pos.push(...pr[0], ...pr[k], ...pr[k + 1]); uvs.push(prr[0][0] / 4, (prr[0][1] - gs[e]) / 4, prr[k][0] / 4, (prr[k][1] - gs[e]) / 4, prr[k + 1][0] / 4, (prr[k + 1][1] - gs[e]) / 4); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      g.computeVertexNormals();
      wallGeo.push(g);
      // 垛子：沿墙每 2.6 米一个（墙两头各留半个垛口）
      let acc = MERLON.gap / 2;
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az);
        while (acc + MERLON.len <= L) {
          const t = (acc + MERLON.len / 2) / L, x = ax + (bx - ax) * t, z = az + (bz - az) * t, [nx, nz] = nrm(i);
          const off = TOP / 2 - MERLON.inset - MERLON.t / 2, y = gs[i] + (gs[i + 1] - gs[i]) * t + H + PARA - 0.05;
          const m = new THREE.BoxGeometry(MERLON.len, MERLON.h + 0.05, MERLON.t).toNonIndexed();
          m.rotateY(Math.atan2(-(bz - az), bx - ax)).translate(x + nx * off, y + (MERLON.h + 0.05) / 2, z + nz * off);
          m.deleteAttribute('uv');
          merlons.push(m); merlonN++;
          acc += MERLON.len + MERLON.gap;
        }
        acc -= L;
      }
    }
  }
  const merlonG = merlons.length ? mergeGeometries(merlons)! : null;
  if (merlonG) stoneUV(merlonG); // 垛子是小方块，按竖面 / 水平面算
  const wallAll = mergeGeometries([...wallGeo, ...(merlonG ? [merlonG] : [])].map((g) => (g.index ? g.toNonIndexed() : g)))!;
  const wallMesh = new THREE.Mesh(wallAll, c.wallMat);
  wallMesh.name = '城墙'; wallMesh.castShadow = true; wallMesh.receiveShadow = true;
  grp.add(wallMesh);
  { const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(topPos, 3)); tg.setAttribute('uv', new THREE.Float32BufferAttribute(topUv, 2)); tg.computeVertexNormals();
    const tm2 = new THREE.Mesh(tg, c.wallTopMat ?? c.wallMat); tm2.name = '城墙顶'; tm2.castShadow = true; tm2.receiveShadow = true; grp.add(tm2); }
  grp.userData.merlons = merlonN;

  cmark('城墙'); if (c.yieldFn) await c.yieldFn();
  // ---- 城门：城台（带拱洞，门洞是真的通道）+ 两扇向里开的门 + 城楼；水门低拱口 ----
  // 12-03 用户："城门太假，就是一个黑洞，因为是白天，城门应该打开的"
  const dark = new THREE.MeshStandardMaterial({ color: '#141210', roughness: 1 });
  const doorWood = new THREE.MeshStandardMaterial({ color: '#4a3424', roughness: 0.9 });
  const PW = 4.6, PS = 4.2, PF = 0.75; // 门洞宽、起拱高（拱脚）、门洞地面比城门处地面高（主街 G′ + 0.7 在门洞地面下 5 厘米）
  for (const gt of gateSpots) {
    const [dx, dz] = gt.dir, ang = Math.atan2(dx, dz); // 局部 z 沿墙
    const g = new THREE.Group();
    const y0 = ground(gt.x, gt.z);
    if (gt.kind === '旱门') {
      const tw = TW, td = BOT + 4, th = H + 1.5; // 城台：沿墙 24 米、厚 11 米、高 9 米 [推测]
      // 城台 = 正面轮廓（沿墙 × 高）挖一个拱形门洞，沿穿墙方向挤出
      const sh = new THREE.Shape();
      sh.moveTo(-tw / 2, -1); sh.lineTo(tw / 2, -1); sh.lineTo(tw / 2, th); sh.lineTo(-tw / 2, th); sh.lineTo(-tw / 2, -1);
      const hole = new THREE.Path();
      hole.moveTo(-PW / 2, PF); hole.lineTo(PW / 2, PF); hole.lineTo(PW / 2, PS); hole.absarc(0, PS, PW / 2, 0, Math.PI, false); hole.lineTo(-PW / 2, PF);
      sh.holes.push(hole);
      const tg = new THREE.ExtrudeGeometry(sh, { depth: td, bevelEnabled: false, curveSegments: 14 }).translate(0, 0, -td / 2).rotateY(Math.PI / 2).toNonIndexed();
      { tg.computeVertexNormals(); stoneUV(tg); }
      const tai = new THREE.Mesh(tg, c.wallMat);
      tai.position.y = y0;
      g.add(tai);
      // 两扇门：在城外那头往里 1.2 米处装门，白天开着，门扇转到贴着门洞两侧墙（离墙 8 厘米）
      const dh = PS + PW / 2 - 0.6, leaf = PW / 2 - 0.05;
      // 城外在局部 x 的哪一边：局部 +x 转到世界是 (dz, −dx)，城墙外法向是 outSign·(−dz, dx)，所以 outSign = −1 时 +x 朝外
      const xo = -outSign;
      for (const sz of [-1, 1]) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(leaf, dh, 0.12), doorWood);
        m.rotation.y = Math.PI / 2; // 门扇平面转到顺着门洞（贴墙）
        m.position.set(xo * (td / 2 - 1.2 - leaf / 2), y0 + PF + dh / 2, sz * (PW / 2 - 0.14));
        g.add(m);
      }
      g.userData.gate = { y0, top: y0 + th, out: xo }; // 换专门城楼用（武林门，2026-12-14）：城台底、顶的高，城外在局部 x 的哪边
      if (gt.exists) { // 城楼：两层重檐（照片：钱塘门、清泰门城楼）[推测：尺寸]
        const hall = createHall({ width: 16, depth: 8, bays: 5, storeys: 2, storey1: 3.6, storey2: 3.0, upperInset: 0.6, skirtOver: 1.0, veranda: 0, roofOver: 1.1, roofHeight: 2.8, lift: 0.7, front: 'window', back: 'window', sillHeight: 1.0, aged: 0.4, agedSeed: 71 });
        hall.rotation.y = Math.PI / 2; // 厅的面阔（x）沿墙
        hall.position.y = y0 + th;
        g.add(hall);
      }
    } else {
      // 水门（12-03 用户："水城门还是一个黑洞，应该打开城门"）：原来是贴在城墙两面的两块黑拱片、城墙连续。
      // 改：城墙在河穿墙处断开，换一段水门城台（沿墙 2 × half、厚 BOT + 1、顶和墙身齐），挖拱洞跨在河上：拱宽 = 河宽 + 0.6，
      // 洞底挖到河底（水面下 1.6），拱脚在水面上 2.4，半圆拱。两侧拱脚各一道闸槽，木闸板提起挂在拱脚以上（白天开闸）
      const wl = y0 - 1.5, aw = gt.cw + 0.6, tw2 = gt.half * 2, td2 = BOT + 1, spring = wl + 2.4 - y0;
      const sh = new THREE.Shape();
      sh.moveTo(-tw2 / 2, -3.5); sh.lineTo(tw2 / 2, -3.5); sh.lineTo(tw2 / 2, H); sh.lineTo(-tw2 / 2, H); sh.lineTo(-tw2 / 2, -3.5);
      const hole = new THREE.Path();
      const bed = wl - 1.6 - y0;
      hole.moveTo(-aw / 2, bed); hole.lineTo(aw / 2, bed); hole.lineTo(aw / 2, spring); hole.absarc(0, spring, aw / 2, 0, Math.PI, false); hole.lineTo(-aw / 2, bed);
      sh.holes.push(hole);
      const tg = new THREE.ExtrudeGeometry(sh, { depth: td2, bevelEnabled: false, curveSegments: 16 }).translate(0, 0, -td2 / 2).rotateY(Math.PI / 2).toNonIndexed();
      { tg.computeVertexNormals(); stoneUV(tg); }
      const blk = new THREE.Mesh(tg, c.wallMat); blk.position.y = y0; g.add(blk);
      for (const sz of [-1, 1]) { // 闸槽：拱脚两侧各一道竖向暗槽（在洞壁上，往墙里收 6 厘米，不共面）
        const gr = new THREE.Mesh(new THREE.BoxGeometry(0.35, spring - bed, 0.12), dark);
        gr.position.set(0, y0 + bed + (spring - bed) / 2, sz * (aw / 2 + 0.0));
        g.add(gr);
      }
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.1, aw - 0.3), doorWood); // 闸板：提起，下沿在拱脚以上 0.2
      board.position.set(0, y0 + spring + 0.2 + 0.55, 0);
      g.add(board);
    }
    g.position.set(gt.x, 0, gt.z);
    g.rotation.y = ang;
    g.name = gt.name;
    g.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
    grp.add(g);
  }

  cmark('城门'); if (c.yieldFn) await c.yieldFn();
  // ---- 城内地面的颜色（地面、河岸带共用）：按位置的低频噪声，灰土色 ----
  const hsh = (i: number, j: number) => { const h = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return h - Math.floor(h); };
  const vn = (x: number, z: number) => { const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j, ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz); return (hsh(i, j) * (1 - ux) + hsh(i + 1, j) * ux) * (1 - uz) + (hsh(i, j + 1) * (1 - ux) + hsh(i + 1, j + 1) * ux) * uz; };
  const groundCol = (x: number, z: number): [number, number, number] => { const f = 0.78 + 0.28 * vn(x / 140, z / 140) + 0.14 * vn(x / 35 + 9, z / 35 + 9); return [0.19 * f, 0.172 * f, 0.145 * f]; };
  const groundMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, userData: { envScale: 0.3 } });
  const ringPoly = ring;
  const inRing = pip(ringPoly); // 点在多边形里：分带加速，结果逐位相同（geo/pip.ts）
  // 河道：中线用向心 Catmull-Rom 重新取点（每 2 米），光滑；水面、驳岸、岸带见下
  const canals = (d.canals ?? []).map((cn) => {
    const curve = new THREE.CatmullRomCurve3(cn.pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
    const n = Math.max(8, Math.round(curve.getLength() / 2));
    const pts = curve.getSpacedPoints(n).map((v) => [v.x, v.z] as [number, number]);
    // drawFrom：画的时候从离它最近的点开始（12-03 涌金引水河：原起点在今天湖边的地上，河穿过湖湾又跑上岸）
    const i0 = cn.drawFrom ? pts.reduce((bi, q, i) => (Math.hypot(q[0] - cn.drawFrom![0], q[1] - cn.drawFrom![1]) < Math.hypot(pts[bi][0] - cn.drawFrom![0], pts[bi][1] - cn.drawFrom![1]) ? i : bi), 0) : 0;
    return { name: cn.name, w: cn.width ?? 8, pts, i0, df: cn.drawFrom };
  });
  // 到最近一条河岸线的距离（< 0 = 在水里）。只用来和 ≤ 10 米的阈值比，所以离河 20 米以外一律返回 Infinity。
  // 河道小段按 40 米网格分桶（每段放进它外扩 20 米的包围盒碰到的格子），一次查询只看所在格子里的几段——
  // 原来每次都把 12 条河几千段从头算一遍，城内地面 8 万格、岸带每段十几条都要问，页面要 64 秒才起来（2026-12-02 用户：load 不出来了）
  const CG = 40, buckets = new Map<number, [number, number, number, number, number, number][]>(); // [ax, az, bx, bz, 半宽, 河序号]。键是整数（格子号 + 1000 后拼成一个数）：原来拼字符串，每次查询都新建字符串，加载时 1.7 秒（12-03）
  const bkey = (gx: number, gz: number) => (gx + 1000) * 4096 + (gz + 1000);
  canals.forEach((cn, ci) => {
    const p = cn.pts;
    for (let i = 1; i < p.length; i++) {
      const [ax, az] = p[i - 1], [bx, bz] = p[i], m = cn.w / 2 + 40; // 外扩 40 米：岸带重叠判断要看到 36 米
      for (let gx = Math.floor((Math.min(ax, bx) - m) / CG); gx <= Math.floor((Math.max(ax, bx) + m) / CG); gx++)
        for (let gz = Math.floor((Math.min(az, bz) - m) / CG); gz <= Math.floor((Math.max(az, bz) + m) / CG); gz++) {
          const k = bkey(gx, gz); let b2 = buckets.get(k); if (!b2) { b2 = []; buckets.set(k, b2); } b2.push([ax, az, bx, bz, cn.w / 2, ci]);
        }
    }
  });
  // 查询用的平铺数组（12-03 加载优化）：每段 6 个数 [ax, az, bx, bz, 半宽, 河序号]，免得每次解构元组
  const flat = new Map<number, Float64Array>();
  for (const [k, segs] of buckets) flat.set(k, Float64Array.from(segs.flat()));
  // 提前跳过（12-03 加载优化，原来 1.25 秒）：到线段的距离 hypot(dx, dz) ≥ max(|dx|, |dz|)（浮点下也成立：真值 ≥ max 且 max 可精确表示，舍入单调），
  // 这个下界减半宽已经不比当前最小值小，这一段就不可能更新最小值，不用算 hypot。结果逐位不变。
  const canalDist = (x: number, z: number, skip = -1, only = -1) => {
    const f = flat.get(bkey(Math.floor(x / CG), Math.floor(z / CG)));
    if (!f) return Infinity;
    let best = Infinity;
    for (let q = 0; q < f.length; q += 6) {
      const ci = f[q + 5];
      if (ci === skip || (only >= 0 && ci !== only)) continue;
      const ax = f[q], az = f[q + 1], bx = f[q + 2], bz = f[q + 3], hw = f[q + 4];
      const L2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1e-6, t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / L2));
      const dx = ax + t * (bx - ax) - x, dz = az + t * (bz - az) - z;
      if (Math.max(Math.abs(dx), Math.abs(dz)) - hw >= best) continue;
      best = Math.min(best, Math.hypot(dx, dz) - hw);
    }
    return best;
  };
  /** 到河的距离，但不算河两头外面（尽头外的半圆）：地形只在河的两侧挖低（12-03：河的尽头外被挖成泥坑，岸带盖不到） */
  const canalSideDist = (x: number, z: number) => {
    const f = flat.get(bkey(Math.floor(x / CG), Math.floor(z / CG)));
    if (!f) return Infinity;
    let best = Infinity;
    for (let q = 0; q < f.length; q += 6) {
      const ax = f[q], az = f[q + 1], bx = f[q + 2], bz = f[q + 3], hw = f[q + 4];
      const L2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1e-6, t = ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / L2;
      if (t < 0 || t > 1) continue; // 垂足不在这一小段上就不算（只看第一、最后一段不够：宽河的第二段端点又把尽头外算进来，12-03 北护城河西头）。河每 2 米一段、弯得缓，拐角不漏
      const dx = ax + t * (bx - ax) - x, dz = az + t * (bz - az) - z;
      if (Math.max(Math.abs(dx), Math.abs(dz)) - hw >= best) continue;
      best = Math.min(best, Math.hypot(dx, dz) - hw);
    }
    return best;
  };

  cmark('河道距离索引'); if (c.yieldFn) await c.yieldFn();
  // ---- 城内地面：墙圈（含已拆西墙线）里，按地形格点铺一层灰土色面，抬 0.12 米；12 米以上的坡不铺 ----
  {
    const poly = ring;
    const inside = pip(poly);
    const { x0, z0, cell } = c.terrainMeta;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [x, z] of poly) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
    const i0 = Math.floor((minX - x0) / cell), i1 = Math.ceil((maxX - x0) / cell), j0 = Math.floor((minZ - z0) / cell), j1 = Math.ceil((maxZ - z0) / cell);
    const pos: number[] = [], uv: number[] = [];
    const Y = (x: number, z: number) => Gat(x, z) + 0.12;
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
      const xa = x0 + i * cell, za = z0 + j * cell, xb = xa + cell, zb = za + cell;
      const cx = xa + cell / 2, cz = za + cell / 2;
      if (!inside(cx, cz)) continue;
      const hs = [c.heightAt(xa, za), c.heightAt(xb, za), c.heightAt(xb, zb), c.heightAt(xa, zb)];
      if (Math.max(...hs) > 12 || Math.min(...hs) < 0.3) continue; // 山坡、水面不铺（按原始地形判断）
      if (canalDist(cx, cz) < cell * 0.72) continue; // 河道上留空：格子中心离水边不到半条对角线（9 米）就整格不铺，格子边由河岸带盖住（只按 2 米留空，窄河被格子盖住一段段看不见）
      const q = [[xa, za], [xb, za], [xb, zb], [xa, zb]].map(([x, z]) => [x, Y(x, z), z]);
      pos.push(...q[0], ...q[2], ...q[1], ...q[0], ...q[3], ...q[2]);
      for (const k of [0, 2, 1, 0, 3, 2]) uv.push(q[k][0] / 64, q[k][2] / 64);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    // 法线一律朝上：按格子各算会一格一格明暗不连续（远看是方格网）
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    const col: number[] = [];
    // 旗营旧址（新市场）：营内建筑 1914 年拆光，照片上是荒地、菜地 → 底色偏土绿（12-03）
    const qp = d.qiying?.polygon ?? [];
    const inQY = pip(qp);
    for (let k = 0; k < pos.length; k += 3) { const gc = groundCol(pos[k], pos[k + 2]); col.push(...(inQY(pos[k], pos[k + 2]) ? [gc[0] * 0.82, gc[1] * 0.98, gc[2] * 0.66] : gc)); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const mat = groundMat;
    const m = new THREE.Mesh(g, mat);
    m.name = '城内地面'; m.receiveShadow = true; m.userData.noCastShadow = true;
    grp.add(m);
  }

  cmark('城内地面'); if (c.yieldFn) await c.yieldFn();
  // ---- 河道（第 2 步）：光滑水面（比岸低 1.2 米）+ 两岸竖直条石驳岸 + 岸带（盖住为河道挖下去的地形格子，城里用城内地面色，城外用地形自己的材质）----
  // 地形脚本把中线两侧 w/2 + 18 米的格点压低了 3 米；挖下去的影响最远到 w/2 + 18 + 17.7 米，所以岸带铺到 w/2 + 36 米
  {
    const waterMat = new THREE.MeshStandardMaterial({ color: '#1f2b28', roughness: 0.3, metalness: 0, side: THREE.DoubleSide, userData: { envScale: 0.22 } }); // 城里的河窄、两岸有房子，水色深；天光压低（0.6 时泛成一条亮蓝带）
    const tm = c.terrainMesh, tg = tm?.geometry as THREE.BufferGeometry | undefined;
    const tSplat = tg?.getAttribute('splat') as THREE.BufferAttribute | undefined, tCol = tg?.getAttribute('color') as THREE.BufferAttribute | undefined;
    const { x0, z0, cell, nx } = c.terrainMeta;
    const sampleAttr = (a: THREE.BufferAttribute, x: number, z: number, n: number) => { // 地形格点属性双线性插值
      const fx = (x - x0) / cell, fz = (z - z0) / cell, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, out: number[] = [];
      for (let k = 0; k < n; k++) {
        const g0 = a.getComponent(j * nx + i, k), g1 = a.getComponent(j * nx + i + 1, k), g2 = a.getComponent((j + 1) * nx + i, k), g3 = a.getComponent((j + 1) * nx + i + 1, k);
        out.push(g0 * (1 - u) * (1 - v) + g1 * u * (1 - v) + g2 * (1 - u) * v + g3 * u * v);
      }
      return out;
    };
    const waterPos: number[] = [], waterPosOut: number[] = [], wallPos: number[] = [], wallUv: number[] = [];
    const bankIn = { pos: [] as number[], col: [] as number[] }, bankOut = { pos: [] as number[], col: [] as number[], splat: [] as number[] };
    const BANK = 36;
    // 岸面高：城墙圈里按平缓地面 G′，城外按原来的地形（城外的地形没压平，岸带要和它接平）
    const bankY = (x: number, z: number) => (inRing(x, z) ? Gat(x, z) : Math.max(c.heightAt(x, z), 0.3));
    for (const [ci, cn] of canals.entries()) { // 原来 forEach，改成 for 才能在里面让帧（2026-12-08 Part XI，普通电脑模拟上这一段一口气 2.3 秒）
      const p = cn.pts, n = p.length, hw = cn.w / 2;
      const nrm = (i: number) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
      // 两岸地面高（原始地面，前后 25 个点平均）→ 水面
      const g0 = p.map(([x, z]) => Gat(x, z));
      const gs = g0.map((_, i) => { let s2 = 0, k2 = 0; for (let k = Math.max(0, i - 25); k <= Math.min(n - 1, i + 25); k++) { s2 += g0[k]; k2++; } return s2 / k2; });
      // 城墙圈外的河（护城河，12-03）：西湖那张水面只铺在湖面数据外接矩形外扩 200 米里。原来水面按 G′ − 1.5，在那个矩形里低于 0 的段
      // 透出西湖水面（蓝），出了矩形是城里的深色河水（黑），西护城河一截蓝一截黑。改：护城河水面一律在湖面以上（≥ 0.06），用单独的偏蓝水材质
      const outer = p.filter(([x, z]) => !inRing(x, z)).length > n / 2;
      const wy = gs.map((g) => (outer ? Math.max(g - 1.5, 0.06) : g - 1.5)); // 比平缓地面低 1.5 米，沿河前后 100 米平均
      const wTarget = outer ? waterPosOut : waterPos;
      const at = (i: number, o: number) => { const [ax, az] = nrm(i); return [p[i][0] + ax * o, p[i][1] + az * o]; };
      for (let i = 0; i < n - 1; i++) {
        if (c.yieldFn && i % 16 === 15) await c.yieldFn(); // 每 16 段看一眼要不要让一帧
        // drawFrom 之前（12-03 涌金引水河截到湖岸）：不画水面、驳岸，河身也铺成岸带（下面 steps 从 −hw 起），看着和原来岸带一样是平地
        const hidden = i < (cn.i0 ?? 0);
        if (hidden) continue; // 12-03 第三版：截掉的那段什么都不画（原来铺成岸带，3–6 米高、盖在闸前湖湾上，边上全是锯齿；湖湾归 nanshan.ts 的驳岸和岸带）
        // 水面（只在别的河岸带外的部分也画：汇流处两条河的水面同高附近，略错开 1 厘米免得叠面）
        const [lx0, lz0] = at(i, -hw - 0.3), [rx0, rz0] = at(i, hw + 0.3), [lx1, lz1] = at(i + 1, -hw - 0.3), [rx1, rz1] = at(i + 1, hw + 0.3);
        const y0 = wy[i] + ci * 0.03, y1 = wy[i + 1] + ci * 0.03; // 汇流处两条河水面错开 3 厘米，不叠面
        if (!hidden) wTarget.push(lx0, y0, lz0, rx1, y1, rz1, rx0, y0, rz0, lx0, y0, lz0, lx1, y1, lz1, rx1, y1, rz1);
        for (const sg of [-1, 1]) {
          const [ax, az] = at(i, sg * hw), [bx, bz] = at(i + 1, sg * hw);
          const mx = (ax + bx) / 2, mz = (az + bz) / 2;
          if (canalDist(mx, mz, ci) < 0.5) continue; // 汇流口：这段岸是别的河的水面，不砌墙、不铺岸
          // 驳岸：竖直墙，水下 1.5 米到岸带面上 0.08
          const top0 = bankY(ax, az) + 0.26, top1 = bankY(bx, bz) + 0.26, b0 = wy[i] - 1.5, b1 = wy[i + 1] - 1.5;
          if (!hidden) {
            wallPos.push(ax, b0, az, bx, b1, bz, bx, top1, bz, ax, b0, az, bx, top1, bz, ax, top0, az);
            const u0 = i * 2 / 4, u1 = (i + 1) * 2 / 4; wallUv.push(u0, b0 / 4, u1, b1 / 4, u1, top1 / 4, u0, b0 / 4, u1, top1 / 4, u0, top0 / 4);
          }
          // 岸带：墙外 0 → BANK 米，横向每 4 米一条
          const steps = hidden ? [-hw, 0, 1, 2, 4, 8, 12, 16, 20, 24, 28, 32, BANK] : [0, 1, 2, 4, 8, 12, 16, 20, 24, 28, 32, BANK];
          for (let k = 0; k < steps.length - 1; k++) {
            const o0 = sg * (hw + steps[k]), o1 = sg * (hw + steps[k + 1]);
            const q = [at(i, o0), at(i + 1, o0), at(i + 1, o1), at(i, o1)];
            const cxq = (q[0][0] + q[2][0]) / 2, czq = (q[0][1] + q[2][1]) / 2;
            if (canalDist(cxq, czq, ci) < 0.3 || (!hidden && canalDist(cxq, czq) < -0.1)) continue; // 别的河的水面上不铺

            if (cn.df && !inRing(cxq, czq)) continue; // 12-03 第四版：从闸口画起的河（涌金引水河），城墙圈外的岸带不铺。原来按原地形高（约 5 米）铺 36 米宽，盖住了闸北边 60 米南山路（路面 3.7 米），边上一圈锯齿（用户："南山路这段没有衔接上，很多锯齿状，草地"）
            if (c.inLake?.(cxq, czq) && !inRing(cxq, czq)) continue; // 城墙圈里不算（12-03：涌金闸东边一块按湖岸数据算在湖里，岸带没铺，露出压低的河槽） // 西湖湖面上不铺（原来按"原地形是水"判断，护城河两岸今天也是水格子，被跳过、露出挖开的泥地）
            const ys = q.map(([x, z]) => bankY(x, z) + (k === 0 && !hidden ? 0.24 : 0.18) + ci * 0.03); // 每条河的岸带错开 3 厘米：汇流处两条河的岸带重叠，同高会叠面闪（Z01）；按"让编号靠前的铺"在河的尽头会漏一块 // 贴墙那一条是压顶石，略高
            const tri = [0, 2, 1, 0, 3, 2];
            const useIn = inRing(cxq, czq); // 按这块岸带自己在不在城墙圈里定（东河出艮山水门那一小段在城外）
            const tgt = useIn || !tSplat ? bankIn : bankOut;
            // 正面朝上：按叉积定顶点顺序（城外岸带用地形材质，单面）
            const cy = (q[1][1] - q[0][1]) * (q[2][0] - q[0][0]) - (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]);
            for (const t of (cy > 0 ? [0, 1, 2, 0, 2, 3] : tri)) {
              const [x, z] = q[t];
              tgt.pos.push(x, ys[t], z);
              if (tgt === bankIn) tgt.col.push(...groundCol(x, z));
              else { bankOut.col.push(...sampleAttr(tCol!, x, z, 3)); bankOut.splat.push(1, 0, 0, 0); } // 草地：地形的 splat 是按挖下去的高度算的，取它会把岸带染成泥滩
            }
          }
        }
      }
    }
    const up = (n: number) => new Float32Array(n).map((_, i) => (i % 3 === 1 ? 1 : 0));
    const mk = (pos: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); return g; };
    const water = mk(waterPos); water.setAttribute('normal', new THREE.Float32BufferAttribute(up(waterPos.length), 3));
if (c.innerWaterExternal) grp.userData.innerWaterPos = waterPos; else {     const wm = new THREE.Mesh(water, c.canalWater ?? waterMat); wm.name = '城内河道水面'; wm.receiveShadow = true; wm.userData.noCastShadow = true; grp.add(wm); }
    if (waterPosOut.length) { // 护城河：偏蓝、反光强一些，接近西湖（城里的河窄、两岸有房，才用深色）
      const wo = mk(waterPosOut); wo.setAttribute('normal', new THREE.Float32BufferAttribute(up(waterPosOut.length), 3));
      const outMat = new THREE.MeshStandardMaterial({ color: '#1d3647', roughness: 0.28, metalness: 0, side: THREE.DoubleSide, userData: { envScale: 0.3 } });
      const wom = new THREE.Mesh(wo, c.canalWater ?? outMat); wom.name = '护城河水面'; wom.receiveShadow = true; wom.userData.noCastShadow = true; grp.add(wom);
    }
    const wl = mk(wallPos); wl.setAttribute('uv', new THREE.Float32BufferAttribute(wallUv, 2)); wl.computeVertexNormals();
    const bankMat = c.wallMat.clone(); bankMat.side = THREE.DoubleSide; // 驳岸两面都画：一侧的墙三角形朝向反了，从河里看是背面被剔除，透出后面的河水倒影，像一面镜子（12-03 用户）
    const wlm = new THREE.Mesh(wl, bankMat); wlm.name = '河道驳岸'; wlm.castShadow = true; wlm.receiveShadow = true; grp.add(wlm);
    if (bankIn.pos.length) {
      const g = mk(bankIn.pos); g.setAttribute('normal', new THREE.Float32BufferAttribute(up(bankIn.pos.length), 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(bankIn.col, 3));
      const m = new THREE.Mesh(g, groundMat); m.name = '河道岸带（城内）'; m.receiveShadow = true; m.userData.noCastShadow = true; grp.add(m);
    }
    if (bankOut.pos.length && tm) {
      const g = mk(bankOut.pos); g.setAttribute('normal', new THREE.Float32BufferAttribute(up(bankOut.pos.length), 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(bankOut.col, 3)); g.setAttribute('splat', new THREE.Float32BufferAttribute(bankOut.splat, 4));
      const m = new THREE.Mesh(g, tm.material); m.name = '河道岸带（城外）'; m.receiveShadow = true; m.userData.noCastShadow = true; grp.add(m);
    }
  }
  cmark('河道水面驳岸岸带'); if (c.yieldFn) await c.yieldFn();
  // ---- 城门遗址（12-03 用户："涌金门用一个遗址，钱塘门不要了"）：城墙临湖段 1912–1914 刚拆，残城台两截（高低不一、几块错落叠着）+ 周围碎石城砖堆。
  //      方向顺原来的城墙线（含已拆段）。院落、菜地让开（ruinFoot 记进 cityHouses 的 walls）----
  const ruinFoot: [number, number][][] = [];
  for (const gt of d.gates) {
    if (!gt.ruin) continue;
    let best = Infinity, dir: [number, number] = [0, 1];
    for (const w of d.wall) for (let k = 1; k < w.pts.length; k++) {
      const [ax, az] = w.pts[k - 1], [bx, bz] = w.pts[k], L = Math.hypot(bx - ax, bz - az), t = Math.max(0, Math.min(1, ((gt.x - ax) * (bx - ax) + (gt.z - az) * (bz - az)) / (L * L)));
      const dd = Math.hypot(ax + t * (bx - ax) - gt.x, az + t * (bz - az) - gt.z);
      if (dd < best) { best = dd; dir = [(bx - ax) / L, (bz - az) / L]; }
    }
    let sd2 = 1912; const rr = () => ((sd2 = (sd2 * 16807) % 2147483647) / 2147483647);
    const g = new THREE.Group(), y0 = Math.max(ground(gt.x, gt.z), c.heightAt(gt.x, gt.z)), td = BOT + 4; // 遗址在原来的城墙线上、湖边草地里：按 G′ 放会被草地埋一截
    const parts: THREE.BufferGeometry[] = [];
    const block = (z0: number, z1: number, h: number, x0: number, x1: number, yb: number, tilt: number) => parts.push(new THREE.BoxGeometry(x1 - x0, h, z1 - z0).rotateX(tilt).rotateZ(tilt * 0.6).translate((x0 + x1) / 2, yb + h / 2, (z0 + z1) / 2).toNonIndexed());
    // 两截残城台（局部 z 沿墙、x 穿墙）：北一截高 3.5 米上面再错落两块，南一截低 2 米
    block(-12, -3.5, 3.5, -td / 2, td / 2, -1, 0);
    block(-11, -5, 1.4, -td / 2 + 1, td / 2 - 2.5, 2.5, 0.05);
    block(-9.5, -6.5, 0.9, -1, td / 2 - 4, 3.9, -0.08);
    block(4, 12, 2, -td / 2, td / 2 - 1, -1, 0);
    block(6, 10, 0.8, -td / 2 + 1.5, 1.5, 1, 0.06);
    // 碎石、城砖堆
    for (let k = 0; k < 14; k++) {
      const z = (rr() - 0.5) * 34, x = (rr() - 0.5) * 22, w = 1.2 + rr() * 2.8, h = 0.35 + rr() * 0.8;
      parts.push(new THREE.BoxGeometry(w, h, w * (0.6 + rr() * 0.6)).rotateY(rr() * Math.PI).rotateX((rr() - 0.5) * 0.3).translate(x, -0.15 + h / 2, z).toNonIndexed());
    }
    const geo = mergeGeometries(parts.map((q) => { q.deleteAttribute('uv'); return q; }))!;
    stoneUV(geo);
    const m = new THREE.Mesh(geo, c.wallMat); m.castShadow = true; m.receiveShadow = true;
    g.add(m);
    g.position.set(gt.x, y0, gt.z);
    g.rotation.y = Math.atan2(dir[0], dir[1]);
    g.name = `${gt.name}遗址`;
    grp.add(g);
    // 让开：遗址外圈（沿墙 ±18、穿墙 ±12）
    const [ux, uz] = dir, px = -uz, pz = ux, Q = (a: number, b: number): [number, number] => [gt.x + ux * a + px * b, gt.z + uz * a + pz * b];
    ruinFoot.push([Q(-18, -12), Q(18, -12), Q(18, 12), Q(-18, 12), Q(-18, -12)], [Q(-18, 0), Q(18, 0)], [Q(0, -12), Q(0, 12)]);
  }
  grp.userData.ruins = ruinFoot.length / 3;

  const bridged = new Set<string>();
  const dzOut = (dir: [number, number]): [number, number] => [dir[1] * outSign, -dir[0] * outSign]; // 往城里的方向（城外法向 outSign·(−dz, dx) 取反）
  cmark('遗址'); if (c.yieldFn) await c.yieldFn();
  // ---- 城门外过护城河的桥（12-03）：从门洞往城外走，碰到河就搭一座条石平桥到对岸外 4 米，桥面从门洞地面（G′ + 0.7）顺到对岸地面，两边 0.5 米矮栏 ----
  {
    const bridges: THREE.BufferGeometry[] = [];
    // （bridged 在外面声明，街巷要用）
    let nb = 0;
    for (const gt of gateSpots) {
      if (gt.kind !== '旱门') continue;
      const [dx, dz] = gt.dir, ox = -dz * outSign, oz = dx * outSign; // 城外方向
      let wIn = -1, wOut = -1;
      for (let s2 = (BOT + 4) / 2; s2 < 120; s2 += 1) { const w = canalDist(gt.x + ox * s2, gt.z + oz * s2) < 0; if (w && wIn < 0) wIn = s2; if (!w && wIn >= 0) { wOut = s2; break; } }
      if (wIn < 0 || wOut < 0) continue;
      const s0 = (BOT + 4) / 2 - 0.3, s1 = wOut + 4, y0 = ground(gt.x, gt.z) + 0.7, y1 = Math.max(c.heightAt(gt.x + ox * s1, gt.z + oz * s1), 0.3) + 0.15;
      const yb = Math.max(y0, y1); // 过水那段平的，两头顺坡
      const n = Math.ceil((s1 - s0) / 2), hwB = 3.2;
      const yAt = (s2: number) => (s2 < wIn - 2 ? y0 + (yb - y0) * Math.max(0, (s2 - s0) / Math.max(1, wIn - 2 - s0)) : s2 > wOut + 1 ? yb + (y1 - yb) * (s2 - wOut - 1) / Math.max(1, s1 - wOut - 1) : yb);
      const pos: number[] = [];
      const Pp = (s2: number, o: number, y: number) => [gt.x + ox * s2 + dx * o, y, gt.z + oz * s2 + dz * o];
      for (let k = 0; k < n; k++) {
        const a = s0 + ((s1 - s0) * k) / n, b = s0 + ((s1 - s0) * (k + 1)) / n, ya = yAt(a), yb2 = yAt(b);
        const quad = (p1: number[], p2: number[], p3: number[], p4: number[]) => pos.push(...p1, ...p2, ...p3, ...p1, ...p3, ...p4);
        quad(Pp(a, -hwB, ya), Pp(a, hwB, ya), Pp(b, hwB, yb2), Pp(b, -hwB, yb2)); // 桥面
        for (const sg of [-1, 1]) {
          quad(Pp(a, sg * hwB, ya - 0.8), Pp(b, sg * hwB, yb2 - 0.8), Pp(b, sg * hwB, yb2), Pp(a, sg * hwB, ya)); // 桥身侧面
          const o1 = sg * (hwB - 0.3), o2 = sg * hwB;
          quad(Pp(a, o1, ya), Pp(b, o1, yb2), Pp(b, o1, yb2 + 0.5), Pp(a, o1, ya + 0.5)); // 矮栏内侧
          quad(Pp(a, o1, ya + 0.5), Pp(b, o1, yb2 + 0.5), Pp(b, o2, yb2 + 0.5), Pp(a, o2, ya + 0.5)); // 栏顶
          quad(Pp(a, o2, ya + 0.5), Pp(b, o2, yb2 + 0.5), Pp(b, o2, yb2), Pp(a, o2, ya)); // 栏外侧
        }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
      const pa = g.getAttribute('position'), na = g.getAttribute('normal'), uv = new Float32Array(pa.count * 2); for (let k = 0; k < pa.count; k++) { const flat = Math.abs(na.getY(k)) > 0.5; uv[k * 2] = (flat ? pa.getX(k) : pa.getX(k) + pa.getZ(k)) / 4; uv[k * 2 + 1] = (flat ? pa.getZ(k) : pa.getY(k)) / 4; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); // 桥面按水平铺（按竖墙算会拉成条纹）
      bridges.push(g); nb++; bridged.add(gt.name);
      { const gg = grp.getObjectByName(gt.name); if (gg?.userData.gate) gg.userData.gate.moat = { wIn, wOut, end: s1, bot: BOT, dir: [ox, oz] }; } // 武林门城外一片按护城河摆（2026-12-14）：离城门中心沿城外方向，河的两岸、桥落地处、城墙底厚
    }
    if (bridges.length) { const bmat = c.wallMat.clone(); bmat.side = THREE.DoubleSide; const bm = new THREE.Mesh(mergeGeometries(bridges), bmat); bm.name = '城门外的桥'; bm.castShadow = true; bm.receiveShadow = true; grp.add(bm); }
    grp.userData.gateBridges = nb;
  }

  cmark('城门外的桥'); if (c.yieldFn) await c.yieldFn();
  // ---- 第 3 步：街道、巷子、街坊（cityStreets.ts）----
  if (d.streets && d.qiying) {
    const streets = d.streets, qiying = d.qiying;
    // 输入抽样：城墙圈外接框里 64 × 64 个点上的平缓地面、原始地面、离河、城墙圈、湖、保留地、不补巷子。录的时候记下，放的时候对不上就不用记录
    let rx0 = Infinity, rx1 = -Infinity, rz0 = Infinity, rz1 = -Infinity; for (const [x, z] of ring) { rx0 = Math.min(rx0, x); rx1 = Math.max(rx1, x); rz0 = Math.min(rz0, z); rz1 = Math.max(rz1, z); }
    const inputHash = c.tape ? sampleHash([rx0 - 200, rz0 - 200, rx1 + 200, rz1 + 200], [Gat, c.heightAt, (x, z) => canalDist(x, z), inRing, (x, z) => !!c.inLake?.(x, z), (x, z) => !!c.reserve?.at(x, z), (x, z) => !!c.laneAvoid?.(x, z)]) : '';
    let useTape = c.tape;
    if (useTape?.mode === 'record') useTape.input = inputHash;
    else if (useTape && useTape.input !== inputHash) { console.warn('[杭州城] 输入和录布局记录时不一样，不用记录'); tapeFailed = '输入抽样不同'; useTape = undefined; }
    // 第 3、4 步放进一个函数：有布局记录时照记录走，中途对不上（TapeMismatch）就扔掉这一遍，不用记录整段重来（cityTape.ts，2026-12-08 Part VI 第 9 节）。
    // 做完才挂到 grp 上（原来街巷做完先挂上、让一帧再做院落），挂的先后不变
    const build34 = async (tape: PlanTape | undefined) => {
    const gateIn = gateSpots.filter((g) => g.kind === '旱门').map((g) => { const ix = dzOut(g.dir)[0], iz = dzOut(g.dir)[1]; return { name: g.name, x: g.x, z: g.z, ix, iz, hasStreet: g.hasStreet, bridge: bridged.has(g.name) }; });
    const st = buildStreets({
      streets, newmarketRoads: qiying.newmarket_roads, newmarketPoly: qiying.polygon, ring, axisBearingDeg: d.extent?.axis_bearing_deg ?? 8.9,
      Gat, heightAt: c.heightAt, inRing, canalDist: (x, z) => canalDist(x, z), canalWidthMax: Math.max(...(d.canals ?? []).map((cn) => cn.width ?? 8)), canals, gates: gateIn, tex: c.roadTex, laneAvoid: c.laneAvoid, tape,
    });
    if (c.yieldFn) await c.yieldFn();
    // ---- 第 4 步：院落（cityHouses.ts）。密度：城西（沿湖、湖滨、吴山脚下）铺满，往东到贴沙河逐渐稀到 0.75（12-03 由 0.5 提高：用户问为什么有空地）----
    const nmPoly = qiying.polygon;
    const inNM = pip(nmPoly);
    // 旗营营墙（2026-12-03 用户：把内墙线画起来；照片里营内是菜地、散落的房子，一道矮墙横过去）：1864 年重建时是约 3 米高的土墙。
    // 北、东、南三面立（新市场范围的前 7 个点），西面临湖段 1912–1914 已拆（湖滨路）。路穿过的地方断开
    const qyWall = nmPoly.slice(0, 7) as [number, number][];
    let qyWallGaps = 0, qyWallObj: THREE.Object3D | undefined;
    {
      const gaps: { a: [number, number]; b: [number, number] }[] = [];
      for (let k = 1; k < qyWall.length; k++) {
        const [ax, az] = qyWall[k - 1], [bx, bz] = qyWall[k], dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
        for (const r of st.roads) for (let q = 1; q < r.pts.length; q++) {
          if (r.kind === 'riverhouse') continue;
          const [cx, cz] = r.pts[q - 1], [ex, ez] = r.pts[q], fx = ex - cx, fz = ez - cz, den = dx * fz - dz * fx;
          if (Math.abs(den) < 1e-9) continue;
          const t = ((cx - ax) * fz - (cz - az) * fx) / den, u = ((cx - ax) * dz - (cz - az) * dx) / den;
          if (t < 0 || t > 1 || u < 0 || u > 1) continue;
          const half = (r.width / 2 + 1.5) / L;
          gaps.push({ a: [ax + dx * Math.max(0, t - half), az + dz * Math.max(0, t - half)], b: [ax + dx * Math.min(1, t + half), az + dz * Math.min(1, t + half)] });
        }
      }
      // 河穿过的地方也断开（水门）
      for (let k = 1; k < qyWall.length; k++) {
        const [ax, az] = qyWall[k - 1], [bx, bz] = qyWall[k], L = Math.hypot(bx - ax, bz - az);
        let inW = false, t0 = 0;
        for (let q = 0; q <= Math.ceil(L); q++) { const t = q / Math.ceil(L), w = canalDist(ax + (bx - ax) * t, az + (bz - az) * t) < 2; if (w && !inW) { inW = true; t0 = t; } if (!w && inW) { inW = false; gaps.push({ a: [ax + (bx - ax) * t0, az + (bz - az) * t0], b: [ax + (bx - ax) * t, az + (bz - az) * t] }); } }
      }
      const wall = createGardenWall({ path: qyWall, height: 3.2, thick: 0.8, gates: gaps, seed: 1864 }, (x, z) => Gat(x, z) + (canalDist(x, z) < 40 ? 0.6 : 0.15));
      wall.name = '旗营营墙';
      wall.traverse((o) => { if (o instanceof THREE.Mesh && (o.material as THREE.MeshStandardMaterial).map && !(o.material as THREE.MeshStandardMaterial).userData.roof) (o.material as THREE.MeshStandardMaterial).color.set('#9c9182'); }); // 土墙：灰土色，不是白粉墙
      qyWallGaps = gaps.length; qyWallObj = wall;
    }
    const hs = await buildHouses({ yieldFn: c.yieldFn,
      roads: st.roads, baseAt: st.baseAt, newMarketAt: inNM, Gat, canalDist: (x, z) => canalDist(x, z), grid: st.grid,
      gates: gateSpots.map((g) => ({ x: g.x, z: g.z })), newmarketPoly: nmPoly, walls: [qyWall, ...ruinFoot], terrainAt: c.heightAt, inLake: c.inLake, reserve: c.reserve, alleyMaterial: st.dirtMaterial, density: (x) => (x < 1700 ? 1 : Math.max(0.75, 1 - ((x - 1700) / 1500) * 0.25)), axisBearingDeg: d.extent?.axis_bearing_deg ?? 8.9, tape,
    });
    tape?.finish();
    if (c.yieldFn) await c.yieldFn();
    const tr = buildCityTrees(hs.trees);
    return { st, wall: qyWallObj!, qyWallGaps, hs, tr };
    };
    let r: Awaited<ReturnType<typeof build34>>;
    try { r = await build34(useTape); if (useTape) console.log(`[杭州城] 布局记录：${useTape.mode === 'record' ? '录完' : `照记录走完，实算对照 ${useTape.checked} 次都对上`}`); } catch (e) {
      if (!(e instanceof TapeMismatch)) throw e;
      console.warn('[杭州城] 布局记录对不上，整段现算：', e.message); tapeFailed = e.message;
      r = await build34(undefined);
    }
    grp.add(r.st.group); grp.userData.streets = r.st;
    grp.add(r.wall); grp.userData.qyWallGaps = r.qyWallGaps;
    grp.add(r.hs.group); grp.userData.houses = r.hs;
    grp.add(r.tr.group); grp.userData.trees = r.tr.stats;
  }
  cmark('街巷、营墙、院落、树'); if (c.yieldFn) await c.yieldFn();
  // ---- 地形让位（运行时改地形网格）：城墙圈里压平到平缓地面；河道两侧 w/2 + 20 米压到地面以下 3 米。
  //      随机植被、自查用的是原始高度（vegHeightAt / heightAt），不受影响；城里的随机树在 main.ts 里缩成 0 ----
  if (c.terrainMesh) {
    const g = c.terrainMesh.geometry as THREE.BufferGeometry, pa = g.getAttribute('position') as THREE.BufferAttribute, { nx: NX } = c.terrainMeta;
    let changed = 0;
    // 城墙边今天才有的小水面（12-03 用户：城墙西北段外那条锯齿状的河，一头进了城墙就不见了）：湖面数据里离城墙（含已拆段）250 米内、
    // 面积 < 3 万平方米的小环。它们是今天的水道，1915 年在这里的是骨架里补描的西护城河。环里和环外 15 米的地形抬到周围地面（G′，至少 1.4 米）、改成草地
    const allWall = d.wall.flatMap((w) => w.pts.slice(1).map((b, k) => [w.pts[k], b] as [[number, number], [number, number]]));
    const fill = (c.lakeRings ?? []).filter((r) => {
      let a = 0, cx = 0, cz = 0; for (let k = 0; k < r.length; k++) { const [x1, z1] = r[k], [x2, z2] = r[(k + 1) % r.length]; a += x1 * z2 - x2 * z1; cx += x1; cz += z1; }
      if (Math.abs(a) / 2 > 30000) return false;
      cx /= r.length; cz /= r.length;
      return allWall.some(([p, q]) => { const dx = q[0] - p[0], dz = q[1] - p[1], L2 = dx * dx + dz * dz, t = Math.max(0, Math.min(1, ((cx - p[0]) * dx + (cz - p[1]) * dz) / L2)); return Math.hypot(p[0] + t * dx - cx, p[1] + t * dz - cz) < 250; });
    }).map((r) => { let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const [x, z] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } return { r, x0: x0 - 15, x1: x1 + 15, z0: z0 - 15, z1: z1 + 15 }; });
    const pipOf = new Map<[number, number][], (x: number, z: number) => boolean>(); // 每个小水面只建一次查找结构（原来每次判断都重建，2026-12-08）
    const inPolyR = (r: [number, number][], x: number, z: number) => { let f = pipOf.get(r); if (!f) { f = pip(r); pipOf.set(r, f); } return f(x, z); };
    const nearR = (r: [number, number][], x: number, z: number, e: number) => { for (let a = 0; a < r.length; a++) { const p = r[a], q = r[(a + 1) % r.length], dx = q[0] - p[0], dz = q[1] - p[1], L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / L2)); if (Math.hypot(p[0] + t * dx - x, p[1] + t * dz - z) < e) return true; } return false; };
    const sp = g.getAttribute('splat') as THREE.BufferAttribute | undefined;
    const canalEnds = canals.flatMap((cn) => [cn.pts[0], cn.pts[cn.pts.length - 1]]);
    let filled = 0;
    for (let j = GJ0; j <= GJ1; j++) {
    if (c.yieldFn && (j - GJ0) % 8 === 7) await c.yieldFn(); // 每 8 行看一眼要不要让一帧（普通电脑模拟上这一整段一口气 2.4 秒，2026-12-08 Part XI）
    for (let i = GI0; i <= GI1; i++) {
      const k = j * NX + i; if (i < 0 || j < 0 || i >= NX || k >= pa.count) continue;
      const x = pa.getX(k), z = pa.getZ(k), G = Gat(x, z);
      let y = pa.getY(k);
      if (fill.some((f) => x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1 && (inPolyR(f.r, x, z) || nearR(f.r, x, z, 15))) && canalDist(x, z) > 25) {
        const up = Math.max(G, 1.4);
        if (y < up) { y = up; pa.setY(k, y); sp?.setXYZW(k, 1, 0, 0, 0); changed++; filled++; }
      }
      // 河的尽头外 45 米内、不在河两侧、又被离线地形挖低了的格子（北护城河西头的泥坑，12-03）：抬回 G′、改草地
      const csd = canalSideDist(x, z); // 每个格点只算一次（原来下面两处各算一次，2026-12-08）
      if (!inRing(x, z) && csd > 20 && !c.inLake?.(x, z) && canalEnds.some(([ex, ez]) => Math.hypot(ex - x, ez - z) < 45)) { // 低于湖面 1.1 米的原来按泥滩着色，也改草地
        if (y < G - 0.5) { y = G; pa.setY(k, y); changed++; }
        if (y < 1.2) { sp?.setXYZW(k, 1, 0, 0, 0); filled++; }
      }
      const lim = csd < 20 ? G - 3 : inRing(x, z) ? G : Infinity; // 城里压平到 G′（城内地面在 G′ + 0.12 盖住；没铺地面的格子也不会是坑）；河两侧（不含尽头外）压到 G′ − 3
      if (y > lim) { pa.setY(k, lim); changed++; }
    }
    }
    grp.userData.filledWater = { rings: fill.length, vertices: filled };
    if (sp && filled) sp.needsUpdate = true;
    if (changed) { pa.needsUpdate = true; recomputeTerrainNormals(g); g.computeBoundingSphere(); }
  }
  cmark('地形让位'); if (c.yieldFn) await c.yieldFn();
  grp.userData.timing = ctime;
  grp.userData.tapeFailed = tapeFailed;
  grp.userData.flatAt = (x: number, z: number) => inRing(x, z) && c.heightAt(x, z) < 12; // 城内平地（铺了地面的地方）
  grp.userData.canalDist = canalDist; // 离河边多远（< 0 在水里）
  grp.userData.canalLines = canals.map((cn, ci) => ({ w: cn.w, pts: cn.pts, ci, i0: cn.i0 ?? 0 })); // 河中线（每 2 米）、宽、序号（岸带按序号错开 3 厘米）：铁路落地用
  grp.userData.inRing = inRing; // 点在城墙圈里（12-06 railway 分支：铁路落地分城里城外）
  // 城里能站人的面有多高（相机限高用，12-03 用户："为什么可以点到马路下面或者河水下面"）：河里是水面（G′ − 1.5），
  // 城墙圈里是路面（G′ + 0.7，比城内地面、巷子都高）；城外返回 −Infinity（按地形）
  grp.userData.surfaceAt = (x: number, z: number) => (!inRing(x, z) ? -Infinity : canalDist(x, z) < 0 ? Gat(x, z) - 1.5 : Gat(x, z) + 0.7);
  return grp;
}
