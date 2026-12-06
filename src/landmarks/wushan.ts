import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHall } from '../generators/hall';
import { createGableHouse } from '../generators/gableHouse';
import { createCourtyard } from '../generators/courtyard';
import { buildSpeciesTree, speciesLeafTexture, type Species } from '../generators/speciesTree';
import { barkMaterial, createLeafMaterial } from '../scene/vegetation';
import { meterUV, stairsGeo } from './siteKit';
import { xilingStone, rubbleWall } from './xiling';

/**
 * 吴山（城隍山）山上民居（约 1915）设计稿 1（2026-12-05）。考据 docs/research/吴山.md。
 * 用户："照 1911 年的照片做一片山上民居，搭加大樟树……按照你方案一做"。照片：二我轩 1911《西湖风景》吴山其一至其四（pictures/1911照片集/）。
 * - 吴山其三：山脊上一片白墙黑瓦民居，一二层、硬山，挤在脊上；坡下是荒草地，散几棵树。
 * - 吴山其一：山上一条石板路，路边一排房子，路往下接一段石阶。
 * - 吴山其二：一棵巨大的樟树，树下白墙门屋。今天城隍阁入口对面还有一棵 700 多岁的宋樟（"吴山一号古木"），就放在城隍庙旧址北边。
 * - 吴山其四：山顶一座白墙小庙，旁边是大块的灰色石灰岩（吴山是石灰岩，有"十二生肖石"一类石芽）。放在南边那座小山头上 [推测]。
 * 城隍庙（1958 年拆，原址即今城隍阁）没有照片，这一稿不做，旧址留成空地（CHM_RESERVE）。房子的位置、多少、大小都是 [推测]。
 * 设计稿 1、2 照"山上不改地貌"做：每栋房子地面取占地最高处，下坡几边砌毛石台基，门前接长台阶。
 * 设计稿 3（用户："你这个做的太吓人了，这个楼梯太长了……它是会把地给刨平，房子是造在平地上、而不是造在斜坡上的"；
 * 又："我叫你不要挖山啊！你把山挖得一块一块的……尽量给它 smooth 平整啊，整个过渡一下"）：
 * 每栋房子、樟树小院、小庙底下各整平一块（地面取占地平均高，叫"垫块"），四周 WS_BLEND 米内平滑接回原坡（smoothstep，没有台坎、不砌挡墙）；
 * 占地里高差超过 2.2 米的陡坡不放房子（留荒草坡，吴山其三前景）。房子只有一道 0.15 米的石阶沿，不再有高台基和门前长台阶。
 * 整平后的地面 `userData.G`，设计页地形、路、树、石头都用它。
 */
/** 垫块四周接回原坡的过渡宽度（米） */
export const WS_BLEND = 14;
type HFn = (x: number, z: number) => number;
type Label = (t: string, x: number, y: number, z: number) => void;
type P2 = [number, number];

/** 范围（世界坐标，北 = −z、东 = +x） */
export const WS_BOX = { x0: 1170, x1: 1530, z0: 2250, z1: 2730 };
/** 城隍庙旧址（今城隍阁一带），这一稿留空 */
export const CHM_RESERVE = { x0: 1246, x1: 1294, z0: 2492, z1: 2562 };
/** 大樟树（城隍庙旧址北边，正对今城隍阁入口的那棵宋樟） */
export const WS_CAMPHOR = { x: 1266, z: 2478 };
/** 山顶小庙（吴山其四）：南边那座小山头 */
export const WS_TEMPLE = { x: 1270, z: 2694 };

/** 山上的路：山脊上南北一条（经过城隍庙旧址西边），往东北一条下到鼓楼方向；往北一段石阶下到城里（河坊街一带） */
export const WS_PATHS: { name: string; w: number; pts: P2[]; houses: boolean }[] = [
  { name: '山脊路', w: 2.6, houses: true, pts: [[1262, 2392], [1258, 2430], [1254, 2462], [1240, 2492], [1238, 2530], [1240, 2566], [1250, 2600], [1258, 2636], [1266, 2668], [1270, 2686]] },
  { name: '东北路', w: 2.4, houses: true, pts: [[1258, 2440], [1290, 2420], [1330, 2398], [1376, 2384], [1420, 2372], [1452, 2350], [1478, 2320], [1494, 2290]] },
  { name: '下山石阶', w: 2.0, houses: false, pts: [[1376, 2384], [1372, 2350], [1366, 2318], [1362, 2290], [1360, 2262]] },
];

export function createWushan(H: HFn, label?: Label): THREE.Group {
  const root = new THREE.Group(); root.name = '吴山（约 1915）';
  const M = xilingStone();
  const WS_LOWEST = 26; // 山脚 26 米以下是城里（城里的院落另算），不放
  let sd = 1911; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);

  // ---- 路：石板路贴地（地面 + 0.1），陡的那段（下山石阶）一级级踏步 ----
  const slab = new THREE.MeshStandardMaterial({ map: (M.slab as THREE.MeshStandardMaterial).map, color: '#b9b3a6', roughness: 0.95, side: THREE.DoubleSide, userData: { envScale: 0.3 } });
  const occ = new Set<string>(); // 0.5 米格：路、房子、台基占了的格子（房子不压路、不叠房子）
  const key = (x: number, z: number) => `${Math.round(x * 2)},${Math.round(z * 2)}`;
  const mark = (x: number, z: number) => occ.add(key(x, z));
  const resample = (pts: P2[], step: number) => {
    const out: { x: number; z: number; tx: number; tz: number }[] = [];
    for (let k = 1; k < pts.length; k++) {
      const [ax, az] = pts[k - 1], [bx, bz] = pts[k], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / step));
      for (let i = k === 1 ? 0 : 1; i <= n; i++) out.push({ x: ax + ((bx - ax) * i) / n, z: az + ((bz - az) * i) / n, tx: (bx - ax) / L, tz: (bz - az) / L });
    }
    return out;
  };
  for (const p of WS_PATHS) for (const q of resample(p.pts, 0.5)) for (let d = -p.w / 2 - 1; d <= p.w / 2 + 1; d += 0.5) mark(q.x - q.tz * d, q.z + q.tx * d); // 路两边各让 1 米

  // 垫块：房子底下整平的一块（中心、面宽方向 (ax, az)、进深方向 (bx, bz)、半宽、半深、地面高）
  type Pad = { x: number; z: number; ax: number; az: number; bx: number; bz: number; hw: number; hd: number; f: number; mean: number; gx: number; gz: number; house: boolean; dead?: boolean };
  const pads: Pad[] = [];
  const addPad = (x: number, z: number, ax: number, az: number, hw: number, hd: number) => {
    const bx = -az, bz = ax, na = Math.round(hw * 2), nb = Math.round(hd * 2); let sum = 0, n = 0, sa = 0, sb = 0, saa = 0, sbb = 0;
    for (let i = -na; i <= na; i++) for (let j = -nb; j <= nb; j++) { // 对称取样（a、b 的和为 0），最小二乘拟合原坡的平面
      const a = (i / na) * hw, b = (j / nb) * hd, y = H(x + ax * a + bx * b, z + az * a + bz * b); sum += y; n++; sa += a * y; sb += b * y; saa += a * a; sbb += b * b;
    }
    const mean = sum / n, ka = sa / saa, kb = sb / sbb;
    const f = Math.round(mean * 100) / 100;
    pads.push({ x, z, ax, az, bx, bz, hw, hd, f, mean: f, gx: ka * ax + kb * bx, gz: ka * az + kb * bz, house: false }); return f;
  };

  // 城隍庙旧址、大樟树、小庙一带不放民居
  const reserved = (x: number, z: number) =>
    (x > CHM_RESERVE.x0 && x < CHM_RESERVE.x1 && z > CHM_RESERVE.z0 && z < CHM_RESERVE.z1) ||
    Math.hypot(x - WS_CAMPHOR.x, z - WS_CAMPHOR.z) < 13 ||
    Math.hypot(x - WS_TEMPLE.x, z - WS_TEMPLE.z) < 26;

  const afterGrade: (() => void)[] = [];
  const built = new Set<string>(); // 房子、台基、台阶占的格子（台阶伸进路边让出的 1 米可以，伸进别的房子不行）
  {
    // 门屋小院：大樟树西边（在民居之前放，占下的地民居让开），院门朝东对着树（吴山其二：树后一道白墙、一座门屋）
    const cy = createCourtyard({ template: 'T2', seed: 1911, wings: 'left', gateSide: 'front' });
    const W = cy.userData.spec.width as number, D = cy.userData.spec.depth as number;
    const fx = 1, fz = 0, ox = WS_CAMPHOR.x - 8.5, oz = WS_CAMPHOR.z + 1; // 原点：正面墙外皮中点，+z 朝正面 → 转到朝东
    const fC = addPad(ox - D / 2, oz, 0, 1, W / 2 + 1, D / 2 + 1); // 院子底下整平（设计稿 3）
    for (let a = -W / 2 - 2.3; a <= W / 2 + 2.3; a += 0.5) for (let b = -2.3; b <= D + 2.3; b += 0.5) { mark(ox - b, oz + a); built.add(key(ox - b, oz + a)); } // 连同四周 2 米先占下（设计稿 1 先放民居后放小院，压在一栋民居上，用户截图）
    const padC = pads[pads.length - 1]; void fC; afterGrade.push(() => { cy.position.y = padC.f + 0.05; }); // 垫块高度要等相邻垫块调平之后才定
    cy.position.set(ox, 0, oz); cy.rotation.y = Math.atan2(fx, fz); cy.name = '樟树下门屋小院'; root.add(cy);
  }

  // ---- 民居：硬山白墙黑瓦（构件库 gableHouse），12 种先做好、按位置克隆（共用材质） ----
  // 设计稿 2（用户："房屋的窗户多加几个，有的地方门可以多加几个"）：宽的（≥ 9 米）正面按开间两樘门、其余开间开窗；窄的门 + 两边窗；
  // 背面一半开两扇窗；两层的楼上也开窗。不做墀头（用户："屋檐都少一块，这是建模穿插的问题"）
  type V = { w: number; d: number; h: number; roof: number; front: 'doorWindows' | 'row'; doorsX: number[]; g?: THREE.Group };
  const VARS: V[] = [];
  for (let i = 0; i < 12; i++) {
    const two = i % 3 === 0; // 三分之一两层（吴山其一、其三里一二层都有）
    const w = [6.4, 7.6, 9.2, 10.8, 5.6, 8.4][i % 6], row = w >= 9;
    let doorsX = [0];
    if (row) { const nb = Math.max(2, Math.round(w / 3.6)), bw = w / nb; doorsX = [0, 1].map((k2) => -w / 2 + bw * (Math.floor(((k2 + 0.5) * nb) / 2) + 0.5)); } // 和 gableHouse 'row' 的开门间一致
    VARS.push({ w, d: [5.2, 6.0, 6.8][i % 3], h: two ? 5.4 : 3.3 + (i % 4) * 0.15, roof: two ? 2.0 : 1.7, front: row ? 'row' : 'doorWindows', doorsX });
  }
  const variant = (k: number) => {
    const v = VARS[k];
    v.g ??= createGableHouse({ width: v.w, depth: v.d, wallHeight: v.h, roofHeight: v.roof, eave: 0.55, front: v.front, doors: 2, back: k % 3 === 0 ? 'doorWindows' : 'windows2', pier: false, upperWindows: true, sideWindows: true, // 四面都有门窗（设计稿 4，用户：有的房子一面墙一扇窗都没有）
      aged: 0.45 + (k % 3) * 0.12, agedSeed: 300 + k });
    return v;
  };
  const sillGeos: THREE.BufferGeometry[] = [];
  const houses: { x: number; z: number; pad: Pad; fx: number; fz: number; k: number }[] = [];
  /** 放一栋：中心 (x, z)，正面朝 (fx, fz)。占地里高差超过 2.2 米不放；放得下就记一块垫块（占地四周各宽 1 米、门前宽 1.5 米） */
  const place = (k: number, x: number, z: number, fx: number, fz: number, gapSide = 2.0, gapBack = 2.2) => {
    const v = VARS[k], rx = fz, rz = -fx; // 右手方向（面宽方向）
    const hw = v.w / 2 + 0.3, hd = v.d / 2 + 0.3;
    let hi = -Infinity, lo = Infinity;
    for (let a = -hw; a <= hw + 1e-6; a += 0.5) for (let b = -hd; b <= hd + 1e-6; b += 0.5) {
      const px = x + rx * a + fx * b, pz = z + rz * a + fz * b;
      if (occ.has(key(px, pz)) || built.has(key(px, pz)) || reserved(px, pz)) return false;
      const y = H(px, pz); hi = Math.max(hi, y); lo = Math.min(lo, y);
    }
    if (hi - lo > 1.6 || lo < WS_LOWEST) return false; // 设计稿 3：只放缓的地方（山脊顶），陡坡留荒草（吴山其三前景）
    for (let a = -hw - 0.5; a <= hw + 0.5 + 1e-6; a += 0.5) for (let b = -hd - 0.5; b <= hd + 0.5 + 1e-6; b += 0.5) built.add(key(x + rx * a + fx * b, z + rz * a + fz * b));
    for (let a = -hw - gapSide; a <= hw + gapSide + 1e-6; a += 0.5) for (let b = -hd - gapBack; b <= hd + 0.4 + 1e-6; b += 0.5) mark(x + rx * a + fx * b, z + rz * a + fz * b);
    // 垫块往门前多伸 0.5 米（门口一片平地），中心随之往前挪 0.25
    addPad(x + fx * 0.25, z + fz * 0.25, rx, rz, hw + 1, hd + 1.25); const pad = pads[pads.length - 1]; pad.house = true;
    houses.push({ x, z, pad, fx, fz, k });
    return true;
  };
  // 设计稿 1 第一版沿路排两排，自查一看像兵营：一样的间距、一样的朝向。改成：
  // 一、沿路一排，面朝路，但离路远近差 0–2.5 米、朝向偏 ±12°、间距 4–9 米不等，有的地方空着（吴山其一：路边一排房子，参差）；
  // 二、山脊上几处成团（吴山其三：脊上挤成一片），团里的房子正面朝下坡（取坡向，按 15° 取整），挤在团心 22 米以内。
  const turn = (fx: number, fz: number, a: number): P2 => [fx * Math.cos(a) + fz * Math.sin(a), -fx * Math.sin(a) + fz * Math.cos(a)];
  for (const p of WS_PATHS.filter((q) => q.houses)) {
    const s = resample(p.pts, 0.5), long = p.name === '东北路';
    for (const side of [-1, 1]) {
      let i = Math.floor(r() * 10);
      while (i < s.length) {
        const q = s[i], k = Math.floor(r() * VARS.length), v = VARS[k];
        const off = p.w / 2 + 1.1 + v.d / 2 + r() * 2.5;
        const nx = -q.tz * side, nz = q.tx * side; // 路这一边的外法向
        const [fx, fz] = turn(-nx, -nz, (r() - 0.5) * 0.42);
        const ok = r() < (long ? 0.55 : 0.8) && place(k, q.x + nx * off, q.z + nz * off, fx, fz);
        i += ok ? Math.ceil((v.w + 4 + r() * 5) * 2) : 4 + Math.floor(r() * 8);
      }
    }
  }
  const CLUSTERS: [number, number, number][] = [[1300, 2436, 30], [1272, 2440, 20], [1228, 2468, 22], [1218, 2540, 14], [1222, 2585, 18], [1278, 2612, 16], [1340, 2412, 18]]; // 团心、个数上限
  for (const [cx, cz, n] of CLUSTERS) {
    let put = 0;
    for (let t = 0; t < n * 40 && put < n; t++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 22, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      const gx = H(x + 2, z) - H(x - 2, z), gz = H(x, z + 2) - H(x, z - 2), L = Math.hypot(gx, gz);
      let ang = L > 0.05 ? Math.atan2(-gx, -gz) : r() * Math.PI * 2; ang = Math.round(ang / (Math.PI / 12)) * (Math.PI / 12); // 正面朝下坡
      if (place(Math.floor(r() * VARS.length), x, z, Math.sin(ang), Math.cos(ang), 2.0, 2.5)) put++;
    }
  }
  // 小庙（吴山其四）连偏屋的垫块：先记下，整平地面要一起算
  const T = WS_TEMPLE; addPad(T.x - 2.4, T.z + 0.3, 1, 0, 9.4, 5.6); const padT = pads[pads.length - 1];

  // 相邻垫块的高差压到两块之间的坡不超过 35%（挨着、叠着的取同一高度）：不然两块交界一道陡坎（自查：1217, 2455 一带坡度到 5 倍）
  {
    const corners = (p: Pad): P2[] => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [p.x + p.ax * u * p.hw + p.bx * v * p.hd, p.z + p.az * u * p.hw + p.bz * v * p.hd]);
    const distTo = (p: Pad, x: number, z: number) => { const dx = x - p.x, dz = z - p.z; return Math.hypot(Math.max(Math.abs(dx * p.ax + dz * p.az) - p.hw, 0), Math.max(Math.abs(dx * p.bx + dz * p.bz) - p.hd, 0)); };
    const pairs: [Pad, Pad, number][] = [];
    for (let i = 0; i < pads.length; i++) for (let j = i + 1; j < pads.length; j++) {
      const A = pads[i], B = pads[j]; if (Math.hypot(A.x - B.x, A.z - B.z) > Math.hypot(A.hw, A.hd) + Math.hypot(B.hw, B.hd) + WS_BLEND) continue;
      const gap = Math.min(...corners(A).map(([x, z]) => distTo(B, x, z)), ...corners(B).map(([x, z]) => distTo(A, x, z)));
      if (gap < WS_BLEND) pairs.push([A, B, gap]);
    }
    // 调平后离原地面平均高超过 1.2 米的（被邻居拖着挖、垫得太多），那栋房子不放，剩下的重新调（自查：不剔的话最多挖 5.3 米、垫 5.5 米）
    for (let round = 0; round < 60; round++) {
      for (const p of pads) p.f = p.mean;
      const live = pairs.filter(([A, B]) => !A.dead && !B.dead);
      for (let it = 0; it < 80; it++) for (const [A, B, gap] of live) {
        const ex = Math.abs(A.f - B.f) - 0.45 * gap; if (ex <= 0) continue;
        const s2 = Math.sign(A.f - B.f) * ex / 2; A.f -= s2; B.f += s2;
      }
      const worst = pads.filter((p) => !p.dead && p.house && Math.abs(p.f - p.mean) > 1.0);
      if (!worst.length) break;
      worst.sort((a, b) => Math.abs(b.f - b.mean) - Math.abs(a.f - a.mean)).slice(0, 1).forEach((p) => (p.dead = true));
    }
    root.userData.dropped = pads.filter((p) => p.dead).length; root.userData.placed = houses.length;
    for (const p of pads) p.f = Math.round(p.f * 100) / 100;
    for (let i = pads.length - 1; i >= 0; i--) if (pads[i].dead) pads.splice(i, 1);
    for (let i = houses.length - 1; i >= 0; i--) if (houses[i].pad.dead) houses.splice(i, 1);
  }
  const fT = padT.f;
  afterGrade.forEach((fn) => fn());

  // ---- 整平后的地面 G：垫块里是垫块地面；垫块外 WS_BLEND 米内平滑接回原坡（近的垫块占主导，不出台坎） ----
  const BK = 20, buckets = new Map<string, Pad[]>();
  for (const p of pads) {
    const rad = Math.hypot(p.hw, p.hd) + WS_BLEND;
    for (let i = Math.floor((p.x - rad) / BK); i <= Math.floor((p.x + rad) / BK); i++) for (let j = Math.floor((p.z - rad) / BK); j <= Math.floor((p.z + rad) / BK); j++) {
      const kk = `${i},${j}`; (buckets.get(kk) ?? buckets.set(kk, []).get(kk)!).push(p);
    }
  }
  // 垫块外：在原地面上加一个修正量。每块的修正量 = 垫块地面 − 原坡的平面（线性，平滑），按离垫块的距离 smoothstep 衰减到 0；
  // 几块的修正量按 1/(d + 0.1)² 加权（挨着哪块就以哪块为主，边上和垫块里的地面接得上）
  const G: HFn = (x, z) => {
    const h = H(x, z), list = buckets.get(`${Math.floor(x / BK)},${Math.floor(z / BK)}`);
    if (!list) return h;
    let cov = 0, num = 0, den = 0;
    for (const p of list) {
      const dx = x - p.x, dz = z - p.z, la = dx * p.ax + dz * p.az, lb = dx * p.bx + dz * p.bz, a = Math.abs(la) - p.hw, b = Math.abs(lb) - p.hd;
      const d = Math.hypot(Math.max(a, 0), Math.max(b, 0));
      if (d <= 0) return p.f;
      if (d >= WS_BLEND) continue;
      const t = 1 - d / WS_BLEND, sm = t * t * (3 - 2 * t), w = sm / ((d + 0.1) * (d + 0.1));
      // 修正量 = 垫块地面 − 原坡平面，再减去垫块边上最近一点"原地面与平面之差"：到了垫块边上正好等于 垫块地面 − 原地面，接得上
      const ca = Math.max(-p.hw, Math.min(p.hw, la)), cb = Math.max(-p.hd, Math.min(p.hd, lb)), ex = p.x + p.ax * ca + p.bx * cb, ez = p.z + p.az * ca + p.bz * cb;
      const plane = (qx: number, qz: number) => p.mean + p.gx * (qx - p.x) + p.gz * (qz - p.z);
      const c = p.f - plane(x, z) - (H(ex, ez) - plane(ex, ez));
      cov = Math.max(cov, sm); num += w * c; den += w;
    }
    return den ? h + cov * (num / den) : h;
  };
  root.userData.G = G;
  root.userData.pads = pads;

  // ---- 路（整平后的地面上）：石板路贴地 + 0.1；下山石阶一级级 ----
  const pathGeos: THREE.BufferGeometry[] = [], stepGeos: THREE.BufferGeometry[] = [];
  for (const p of WS_PATHS) {
    const s = resample(p.pts, 0.5), hw = p.w / 2;
    if (p.name === '下山石阶') {
      // 一级级：每 0.36 米一级，踏面取这一级里最高的地面 + 0.12，往下 0.5 米埋进地里（不挖）
      const st = resample(p.pts, 0.36);
      for (let i = 0; i < st.length - 1; i++) {
        const a = st[i], b = st[i + 1], cx = (a.x + b.x) / 2, cz = (a.z + b.z) / 2;
        let top = -Infinity; for (const d of [-hw, 0, hw]) top = Math.max(top, G(a.x - a.tz * d, a.z + a.tx * d), G(b.x - a.tz * d, b.z + a.tx * d));
        top = Math.round((top + 0.12) / 0.04) * 0.04;
        const g = new THREE.BoxGeometry(p.w, 0.6, 0.4); g.rotateY(Math.atan2(a.tx, a.tz)); g.translate(cx, top - 0.3, cz); stepGeos.push(g);
      }
      continue;
    }
    // 石板路：带子网格，每 0.5 米一排，横向 5 个点，每点贴地 + 0.1
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    const nW = 5; let along = 0;
    s.forEach((q, i) => {
      if (i) along += Math.hypot(q.x - s[i - 1].x, q.z - s[i - 1].z);
      for (let j = 0; j < nW; j++) { const d = -hw + (p.w * j) / (nW - 1), x = q.x - q.tz * d, z = q.z + q.tx * d; pos.push(x, G(x, z) + 0.1, z); uv.push(d / 2, along / 2); }
      if (i) for (let j = 0; j < nW - 1; j++) { const a = (i - 1) * nW + j, b = a + nW; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    g.computeVertexNormals();
    pathGeos.push(g.toNonIndexed());
  }
  { const m = new THREE.Mesh(mergeGeometries(pathGeos), slab); m.name = '石板路'; m.receiveShadow = true; root.add(m); }
  { const m = new THREE.Mesh(meterUV(mergeGeometries(stepGeos.map((g) => g.toNonIndexed())), 2), M.slab); m.name = '下山石阶'; m.castShadow = m.receiveShadow = true; root.add(m); }


  // ---- 民居：放在垫块地面上，底下一道 0.15 米条石阶沿（比墙宽 0.2） ----
  for (const h of houses) {
    const v = variant(h.k), g = v.g!.clone(), th = Math.atan2(h.fx, h.fz);
    const y = h.pad.f;
    g.position.set(h.x, y + 0.15, h.z); g.rotation.y = th; g.name = `民居 ${sillGeos.length + 1}`; root.add(g);
    sillGeos.push(new THREE.BoxGeometry(v.w + 0.4, 0.43, v.d + 0.4).rotateY(th).translate(h.x, y + 0.13 - 0.215, h.z).toNonIndexed());
  }
  { const m = new THREE.Mesh(meterUV(mergeGeometries(sillGeos), 2), M.slab); m.name = '民居阶沿'; m.castShadow = m.receiveShadow = true; root.add(m); }

  // ---- 大樟树（吴山其二）和树下的门屋小院 ----
  const bark = barkMaterial(), leaf: Partial<Record<Species, THREE.MeshStandardMaterial>> = {};
  const tree = (kind: Species, x: number, z: number, hgt: number, seed: number, name = `树（${kind}）`) => {
    const tg = buildSpeciesTree(kind, seed, { height: hgt });
    leaf[kind] ??= createLeafMaterial(0xffffff, speciesLeafTexture(kind));
    const g = new THREE.Group(); g.name = name;
    const a = new THREE.Mesh(tg.trunk, bark), b = new THREE.Mesh(tg.leaves, leaf[kind]!); a.castShadow = b.castShadow = true; a.receiveShadow = true; g.add(a, b);
    let lo = Infinity; for (let t = 0; t < 8; t++) lo = Math.min(lo, G(x + Math.cos(t) * hgt * 0.05, z + Math.sin(t) * hgt * 0.05));
    g.position.set(x, lo - 0.15, z); g.rotation.y = seed * 1.7; root.add(g); return g;
  };
  { // 照片里树冠又宽又密、比树高还宽。一棵树的叶团只有十几团，放大了就稀（自查截图：从树下看全是天），另叠三份不同种子的叶团（不带枝干），转开角度、略缩小，填满树冠
    const t = tree('camphor', WS_CAMPHOR.x, WS_CAMPHOR.z, 19, 1911, '大樟树（宋樟）'); t.scale.set(1.2, 1, 1.2);
    const deep = createLeafMaterial(0x9aa88c, speciesLeafTexture('camphor')); // 老樟树叶色深（照片里树冠几乎是黑的），叶片压暗；从树下逆光看也不发白
    t.traverse((o) => { if (o instanceof THREE.Mesh && o.material === leaf.camphor) o.material = deep; });
    const extra = [1, 2, 3].map((j) => buildSpeciesTree('camphor', 1911 + j * 101, { height: 19 }).leaves.rotateY(j * 1.9).scale(0.92, 0.95 + j * 0.03, 0.92));
    const m = new THREE.Mesh(mergeGeometries(extra), deep); m.castShadow = true; m.name = '大樟树补叶'; t.add(m);
  }

  // ---- 山顶小庙和石头（吴山其四） ----
  {
    // 设计稿 3：庙和偏屋造在整平的山顶上（吴山其四：庙贴地，门前一条平土路），只有一道 0.45 米台明、正面三级踏步
    const f = fT;
    rubbleWall(root, M, T.x, T.z, 10.2, 7.8, f + 0.45, f - 0.3, '小庙台明');
    { const st = stairsGeo(2.4, f + 0.45 - 0.02, f + 0.02, 0.32, 0.15, 0.3); const sm = new THREE.Mesh(st.geo, M.slab); sm.rotation.y = Math.PI; sm.position.set(T.x, 0, T.z - 3.95 - 0.02); sm.name = '小庙踏步'; sm.castShadow = sm.receiveShadow = true; root.add(sm); }
    const hall = createHall({ width: 8.6, depth: 6.2, bays: 3, storeys: 1, storey1: 3.4, roofOver: 0.8, roofHeight: 2.0, lift: 0.35, front: 'window', back: 'wall', plainFront: ['win', 'door', 'win'], plainBack: ['wall', 'win', 'wall'], aged: 0.6, agedSeed: 1912 });
    hall.position.set(T.x, f + 0.45, T.z); hall.rotation.y = Math.PI; hall.name = '山顶小庙'; root.add(hall); // 正面朝北（朝城）
    const side = createGableHouse({ width: 5.2, depth: 4.2, wallHeight: 3.0, roofHeight: 1.4, eave: 0.45, front: 'door', back: 'windows2', pier: false, sideWindows: true, aged: 0.6, agedSeed: 1913 }, M.slab);
    side.position.set(T.x - 8.2, f + 0.15, T.z + 0.6); side.rotation.y = -Math.PI / 2; side.name = '小庙偏屋'; root.add(side);

    // 石灰岩石芽：小庙东边、北边一堆，竖向溶蚀纹，灰色（照灵隐飞来峰石的做法）
    const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, color: '#4f4b43', roughness: 0.97 }); // 设计页天光把竖面打得发白发蓝，底色压暗偏暖
    const rocks: THREE.BufferGeometry[] = [];
    const spots: [number, number, number][] = [[14, -2, 4.6], [18, 3, 3.8], [12, 6, 2.6], [21, -5, 3.0], [9, -9, 2.2], [16, -9, 2.8], [24, 1, 2.0], [-17, -9, 2.4], [-19, -2, 1.8]];
    for (const [dx, dz, hgt] of spots) {
      const x = T.x + dx, z = T.z + dz, geo = new THREE.IcosahedronGeometry(1, 4), p = geo.getAttribute('position'), col: number[] = [];
      const sx = hgt * (0.7 + r() * 0.5), sz = hgt * (0.6 + r() * 0.5), ph = r() * 10;
      for (let i = 0; i < p.count; i++) {
        const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i);
        const n = 1 + 0.2 * Math.sin(X * 3.1 + ph) * Math.cos(Z * 2.7 + ph) + 0.12 * Math.sin(X * 7.3 + Y * 5.1 + ph) + 0.07 * Math.sin(Y * 15 + X * 3);
        const peak = Y > 0 ? 1 - 0.35 * (X * X + Z * Z) : 1; // 往上收尖（石芽）
        p.setXYZ(i, X * sx * n * peak, Math.max(Y, -0.35) * hgt * n, Z * sz * n * peak);
        const cav = 0.5 + 0.5 * Math.sin(X * 7.3 + Y * 5.1 + ph), c = 0.6 + 0.28 * cav - (Y < 0 ? 0.18 : 0);
        col.push(c, c * 0.95, c * 0.86);
      }
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.deleteAttribute('uv');
      let ly = Infinity; for (let t = 0; t < 8; t++) ly = Math.min(ly, G(x + Math.cos(t) * sx * 0.7, z + Math.sin(t) * sz * 0.7));
      const sm = mergeVertices(geo); sm.rotateY(r() * 6).translate(x, ly - 0.3, z); sm.computeVertexNormals(); rocks.push(sm); // 合并顶点再算法线：不然一面一面的（自查截图）
    }
    const m = new THREE.Mesh(mergeGeometries(rocks), rockMat); m.name = '石灰岩石芽'; m.castShadow = m.receiveShadow = true; root.add(m);
  }

  // ---- 散树：坡上荒草地里稀稀拉拉（吴山其三），路边、房前几棵；高矮差一倍以上 ----
  {
    const kinds: Species[] = ['camphor', 'sweetgum', 'kuzhu', 'sweetgum', 'pine'];
    let n = 0;
    for (let t = 0; t < 400 && n < 46; t++) {
      const x = WS_BOX.x0 + r() * (WS_BOX.x1 - WS_BOX.x0), z = WS_BOX.z0 + r() * (WS_BOX.z1 - WS_BOX.z0), y = H(x, z);
      if (y < WS_LOWEST + 2 || occ.has(key(x, z)) || reserved(x, z) || houses.some((h) => Math.hypot(h.x - x, h.z - z) < 7)) continue;
      const kind = kinds[n % kinds.length];
      tree(kind, x, z, kind === 'camphor' ? 9 + r() * 5 : kind === 'pine' ? 8 + r() * 6 : 6 + r() * 7, 2000 + n * 31); n++;
    }
  }

  root.userData.houses = houses.length;
  /** 主地图用：这里的随机植被要清掉（路、房子、小院、樟树、小庙一带，和整平后地面动过的地方） */
  root.userData.clearVeg = (x: number, z: number) => occ.has(key(x, z)) || built.has(key(x, z)) || Math.hypot(x - WS_CAMPHOR.x, z - WS_CAMPHOR.z) < 16 ||
    (Math.abs(x - (T.x - 2.4)) < 14 && Math.abs(z - T.z) < 10) || Math.abs(G(x, z) - H(x, z)) > 0.15;
  if (label) {
    const ly = (x: number, z: number, d = 12) => G(x, z) + d;
    label('吴山（城隍山）民居', 1300, ly(1300, 2420, 16), 2420);
    label('大樟树（宋樟）', WS_CAMPHOR.x, ly(WS_CAMPHOR.x, WS_CAMPHOR.z, 24), WS_CAMPHOR.z);
    label('城隍庙旧址（没有照片，留空）', (CHM_RESERVE.x0 + CHM_RESERVE.x1) / 2, ly(1270, 2527, 8), (CHM_RESERVE.z0 + CHM_RESERVE.z1) / 2);
    label('山顶小庙、石芽', WS_TEMPLE.x, ly(WS_TEMPLE.x, WS_TEMPLE.z, 12), WS_TEMPLE.z);
    label('下山石阶', 1366, ly(1366, 2318, 6), 2318);
  }
  return root;
}
