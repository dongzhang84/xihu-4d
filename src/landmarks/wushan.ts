import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHall } from '../generators/hall';
import { createGableHouse } from '../generators/gableHouse';
import { createCourtyard } from '../generators/courtyard';
import { buildSpeciesTree, speciesLeafTexture, type Species } from '../generators/speciesTree';
import { barkMaterial, createLeafMaterial } from '../scene/vegetation';
import { meterUV, stairsGeo } from './siteKit';
import { xilingStone, rubbleWall } from './xiling';
import { limestoneMaterial } from './sanshengshi';
import { teaBush, teaLeafTexture } from './longjing';
import { makeWushanField } from './wushanGround';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';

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
export type WsPath = { name: string; w: number; pts: P2[]; houses: boolean; stairs?: boolean };
export const WS_PATHS: WsPath[] = [
  { name: '山脊路', w: 2.6, houses: true, pts: [[1262, 2392], [1258, 2430], [1254, 2462], [1240, 2492], [1238, 2530], [1240, 2566], [1250, 2600], [1258, 2636], [1266, 2668], [1270, 2686]] },
  { name: '东北路', w: 2.4, houses: true, pts: [[1258, 2440], [1290, 2420], [1330, 2398], [1376, 2384], [1420, 2372], [1452, 2350], [1478, 2320], [1494, 2290]] },
  { name: '下山石阶', w: 2.0, houses: false, stairs: true, pts: [[1376, 2384], [1372, 2350], [1366, 2318], [1362, 2290], [1360, 2262]] },
];

/**
 * 山上的路头接到城里最近的街巷（12-05 晚用户："山上的道路要接上城里的路"）：山脊路北头、南头，东北路东头，下山石阶下头。
 * 各找 300 米内最近的一段街巷，直线连过去、伸进路面 1 米；平均坡度超过 0.2 的做石阶，否则石板路。设计页没有城里的路，不接。
 */
export function wushanConnectors(H: HFn, roads: { pts: [number, number][]; width: number }[]): WsPath[] {
  const ends: [string, P2][] = [['山脊路北头', WS_PATHS[0].pts[0]], ['山脊路南头', WS_PATHS[0].pts[WS_PATHS[0].pts.length - 1]], ['东北路东头', WS_PATHS[1].pts[WS_PATHS[1].pts.length - 1]], ['下山石阶下头', WS_PATHS[2].pts[WS_PATHS[2].pts.length - 1]]];
  const out: WsPath[] = [];
  for (const [nm, [x, z]] of ends) {
    let best = { d: 300, px: 0, pz: 0, hw: 0 };
    for (const r of roads) for (let k = 1; k < r.pts.length; k++) {
      const [ax, az] = r.pts[k - 1], [bx, bz] = r.pts[k], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
      const px = ax + dx * t, pz = az + dz * t, d = Math.hypot(px - x, pz - z);
      if (d < best.d) best = { d, px, pz, hw: r.width / 2 };
    }
    if (best.d >= 300 || best.d < 2) continue;
    const ux = (best.px - x) / best.d, uz = (best.pz - z) / best.d, L = best.d + 1;
    const ex = x + ux * L, ez = z + uz * L, n = Math.max(2, Math.ceil(L / 8));
    const pts: P2[] = Array.from({ length: n + 1 }, (_, i) => [x + ((ex - x) * i) / n, z + ((ez - z) * i) / n] as P2);
    const grade = Math.abs(H(x, z) - H(ex, ez)) / L;
    out.push({ name: `接城里的路（${nm}）`, w: 2.0, houses: false, stairs: grade > 0.2, pts });
  }
  return out;
}

type WushanOpts = { roads?: { pts: [number, number][]; width: number }[] };
/** 一口气生成（设计页用） */
export function createWushan(H: HFn, label?: Label, opts: WushanOpts = {}): THREE.Group {
  const it = wushanSteps(H, label, opts); let r = it.next();
  while (!r.done) r = it.next();
  return r.value;
}
/** 分段生成：每段之间调 slice 看一眼要不要让一帧（主地图后台补吴山时用，2026-12-08 Part XI，普通电脑模拟上 createWushan 一口气 2 秒）。
 *  段和段之间什么都不改，结果和 createWushan 一样 */
export async function createWushanSliced(H: HFn, label: Label | undefined, opts: WushanOpts, slice: () => Promise<void>): Promise<THREE.Group> {
  const it = wushanSteps(H, label, opts); let r = it.next();
  while (!r.done) { await slice(); r = it.next(); }
  return r.value;
}
function* wushanSteps(H: HFn, label?: Label, opts: WushanOpts = {}): Generator<void, THREE.Group, void> {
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
  const PATHS = [...WS_PATHS, ...(opts.roads ? wushanConnectors(H, opts.roads) : [])];
  root.userData.connectors = PATHS.slice(WS_PATHS.length).map((p) => `${p.name}${p.stairs ? '（石阶）' : ''} ${Math.round(Math.hypot(p.pts[p.pts.length - 1][0] - p.pts[0][0], p.pts[p.pts.length - 1][1] - p.pts[0][1]))} 米`);
  for (const p of PATHS) for (const q of resample(p.pts, 0.5)) for (let d = -p.w / 2 - 1; d <= p.w / 2 + 1; d += 0.5) mark(q.x - q.tz * d, q.z + q.tx * d); // 路两边各让 1 米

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

  yield;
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

  yield;
  // ---- 路（整平后的地面上）：石板路贴地 + 0.1；下山石阶一级级 ----
  const pathGeos: THREE.BufferGeometry[] = [], stepGeos: THREE.BufferGeometry[] = [];
  for (const p of PATHS) {
    const s = resample(p.pts, 0.5), hw = p.w / 2;
    const lift = p.pts.some(([x, z]) => x < WS_BOX.x0 || x > WS_BOX.x1 || z < WS_BOX.z0 || z > WS_BOX.z1) ? 0.3 : 0; // 伸出 WS_BOX 的（接城里的路）：外面是 12.5 米一格的主地形，三角面和双线性高差几十厘米，抬高一点免得埋进地里
    if (p.stairs) {
      // 一级级：每 0.36 米一级，踏面取这一级里最高的地面 + 0.12，往下 0.5 米埋进地里（不挖）
      const st = resample(p.pts, 0.36);
      for (let i = 0; i < st.length - 1; i++) {
        const a = st[i], b = st[i + 1], cx = (a.x + b.x) / 2, cz = (a.z + b.z) / 2;
        let top = -Infinity; for (const d of [-hw, 0, hw]) top = Math.max(top, G(a.x - a.tz * d, a.z + a.tx * d), G(b.x - a.tz * d, b.z + a.tx * d));
        top = Math.round((top + 0.12 + lift) / 0.04) * 0.04;
        const g = new THREE.BoxGeometry(p.w, 0.6, 0.4); g.rotateY(Math.atan2(a.tx, a.tz)); g.translate(cx, top - 0.3, cz); stepGeos.push(g);
      }
      continue;
    }
    // 石板路：带子网格，每 0.5 米一排，横向 5 个点，每点贴地 + 0.1
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    const nW = 5; let along = 0;
    s.forEach((q, i) => {
      if (i) along += Math.hypot(q.x - s[i - 1].x, q.z - s[i - 1].z);
      for (let j = 0; j < nW; j++) { const d = -hw + (p.w * j) / (nW - 1), x = q.x - q.tz * d, z = q.z + q.tx * d; pos.push(x, G(x, z) + 0.1 + lift, z); uv.push(d / 2, along / 2); }
      if (i) for (let j = 0; j < nW - 1; j++) { const a = (i - 1) * nW + j, b = a + nW; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    g.computeVertexNormals();
    pathGeos.push(g.toNonIndexed());
  }
  { const m = new THREE.Mesh(mergeGeometries(pathGeos), slab); m.name = '石板路'; m.receiveShadow = true; root.add(m); }
  { const m = new THREE.Mesh(meterUV(mergeGeometries(stepGeos.map((g) => g.toNonIndexed())), 2), M.slab); m.name = '下山石阶'; m.castShadow = m.receiveShadow = true; root.add(m); }


  yield;
  // ---- 民居：放在垫块地面上，底下一道 0.15 米条石阶沿（比墙宽 0.2） ----
  for (const h of houses) {
    yield;
    const v = variant(h.k), g = v.g!.clone(), th = Math.atan2(h.fx, h.fz);
    const y = h.pad.f;
    g.position.set(h.x, y + 0.15, h.z); g.rotation.y = th; g.name = `民居 ${sillGeos.length + 1}`; root.add(g);
    sillGeos.push(new THREE.BoxGeometry(v.w + 0.4, 0.43, v.d + 0.4).rotateY(th).translate(h.x, y + 0.13 - 0.215, h.z).toNonIndexed());
  }
  { const m = new THREE.Mesh(meterUV(mergeGeometries(sillGeos), 2), M.slab); m.name = '民居阶沿'; m.castShadow = m.receiveShadow = true; root.add(m); }

  yield;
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

  yield;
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

    // 石灰岩石芽（吴山其四：路右边一整片连着的露头，几座尖峰挤在一起，高四五米；石面是一块块平的大斜面、斜裂缝，深灰，背光面近黑）。
    // 设计稿 5（用户："这些石头按照老照片里石头的质料来精细化"）：原来是光滑灰色圆团。每座峰 = 尖锥里随机点的凸包（平斜面 + 尖顶），
    // 几座略歪着叠成一片；每个面一个灰度（面与面分得开），底部压暗；岩面照片三向贴图（limestoneMaterial，三生石同一张）
    const rockMat = limestoneMaterial('#9a958b');
    const wsNoise = (x: number, y: number, z: number) => { // 简单值噪声，-0.5..0.5，按坐标确定（共享边上的点位移一致）
      const h3 = (i: number, j: number, k: number) => { let q = (i * 374761393 + j * 668265263 + k * 1442695041) | 0; q = Math.imul(q ^ (q >>> 13), 1274126177); return ((q ^ (q >>> 16)) >>> 0) / 4294967295; };
      const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), fx = x - xi, fy = y - yi, fz = z - zi;
      const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz), L = THREE.MathUtils.lerp;
      return L(L(L(h3(xi, yi, zi), h3(xi + 1, yi, zi), u), L(h3(xi, yi + 1, zi), h3(xi + 1, yi + 1, zi), u), v),
               L(L(h3(xi, yi, zi + 1), h3(xi + 1, yi, zi + 1), u), L(h3(xi, yi + 1, zi + 1), h3(xi + 1, yi + 1, zi + 1), u), v), w) - 0.5;
    };
    const rocks: THREE.BufferGeometry[] = [];
    const peakRock = (w: number, h: number, d: number, n: number, lean: number, ry: number): THREE.BufferGeometry => {
      const pts: THREE.Vector3[] = [];
      const ax = (r() - 0.5) * w * 0.25, az = (r() - 0.5) * d * 0.25; // 峰尖不在正中
      pts.push(new THREE.Vector3(ax, h, az), new THREE.Vector3(ax + (r() - 0.5) * 0.5, h * (0.88 + r() * 0.06), az + (r() - 0.5) * 0.5));
      // 截面按角度不规则（几个瓣），峰身有肩膀：不是规整圆锥
      const ph = [r() * 6, r() * 6, r() * 6], am = [0.25 + r() * 0.2, 0.15 + r() * 0.15, 0.1 + r() * 0.1];
      const lobe = (a: number) => 1 + am[0] * Math.sin(2 * a + ph[0]) + am[1] * Math.sin(3 * a + ph[1]) + am[2] * Math.sin(5 * a + ph[2]);
      const ex = 0.6 + r() * 0.5;
      for (let k = 0; k < n; k++) {
        const t = Math.pow(r(), 0.9), a = r() * Math.PI * 2;
        const shoulder = r() < 0.25 ? 0.25 + r() * 0.25 : 0; // 肩膀：中段往外鼓出一块
        const rr = (Math.pow(1 - t, ex) + shoulder * Math.sin(Math.PI * t)) * lobe(a) * (0.7 + r() * 0.3);
        pts.push(new THREE.Vector3(ax * t + Math.cos(a) * w / 2 * rr, t * h, az * t + Math.sin(a) * d / 2 * rr));
      }
      for (let k = 0; k < 9; k++) { const a = (k / 9) * Math.PI * 2 + r() * 0.4; pts.push(new THREE.Vector3(Math.cos(a) * w / 2 * lobe(a) * (0.85 + r() * 0.2), -0.6, Math.sin(a) * d / 2 * lobe(a) * (0.85 + r() * 0.2))); }
      let hull: THREE.BufferGeometry = new ConvexGeometry(pts);
      hull = hull.index ? hull.toNonIndexed() : hull;
      hull.rotateZ(lean).rotateY(ry);
      // 每个大斜面细分到边长 < 0.45 米，沿面法线做粗糙起伏 + 斜向裂缝（刻进去、颜色压黑）；大面走向不变
      const HP = hull.getAttribute('position'), out: number[] = [], col: number[] = [];
      const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
      const sd = r() * 100;
      const disp = (v: THREE.Vector3, nrm: THREE.Vector3, tone: number) => {
        const rough = wsNoise(v.x * 1.7 + sd, v.y * 1.7, v.z * 1.7) * 0.07 + wsNoise(v.x * 5 + sd, v.y * 5, v.z * 5) * 0.025;
        const rid = 1 - Math.abs(wsNoise(v.x * 0.55 + v.y * 0.35 + sd, v.y * 0.25, v.z * 0.55 - v.y * 0.3)); // 斜向的脊状噪声，细线 = 裂缝
        const crack = Math.pow(Math.max(0, rid - 0.9) / 0.1, 2);
        const p2 = v.clone().addScaledVector(nrm, rough - crack * 0.14);
        const y = (v.y) / h, c = tone * (0.55 + 0.45 * THREE.MathUtils.smoothstep(y, -0.1, 0.45)) * (1 + rough * 2.5) * (1 - 0.65 * crack);
        out.push(p2.x, p2.y, p2.z); col.push(c, c * 0.99, c * 0.95);
      };
      const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, nrm: THREE.Vector3, tone: number) => {
        const lab = a.distanceTo(b), lbc = b.distanceTo(c), lca = c.distanceTo(a), mx = Math.max(lab, lbc, lca);
        if (mx < 0.45) { disp(a, nrm, tone); disp(b, nrm, tone); disp(c, nrm, tone); return; }
        // 最长边对分（共享边两边切法一样，不开缝）
        if (mx === lab) { const m2 = a.clone().lerp(b, 0.5); tri(a, m2, c, nrm, tone); tri(m2, b, c, nrm, tone); }
        else if (mx === lbc) { const m2 = b.clone().lerp(c, 0.5); tri(a, b, m2, nrm, tone); tri(a, m2, c, nrm, tone); }
        else { const m2 = c.clone().lerp(a, 0.5); tri(a, b, m2, nrm, tone); tri(m2, b, c, nrm, tone); }
      };
      for (let f = 0; f < HP.count; f += 3) {
        A.fromBufferAttribute(HP, f); B.fromBufferAttribute(HP, f + 1); C.fromBufferAttribute(HP, f + 2);
        N.crossVectors(e1.subVectors(B, A), e2.subVectors(C, A)).normalize();
        tri(A.clone(), B.clone(), C.clone(), N.clone(), 0.5 + r() * 0.3); // 每个大面一个底灰度
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.computeVertexNormals();
      return g;
    };
    // [东偏, 北偏, 宽, 厚, 高, 歪]：东边一大片 7 座峰挤在一起，西边、北边几块矮的（照片左边路旁人坐的那块）
    const spots: [number, number, number, number, number, number][] = [
      [15, -2, 7.0, 6.0, 5.2, 0.1], [18, 1.5, 6.0, 5.4, 4.4, -0.08], [12, 2, 5.6, 5.0, 3.4, 0.18], [19.5, -4, 6.0, 5.6, 4.0, -0.14],
      [15.5, -6, 5.6, 5.0, 3.0, 0.1], [21.5, 0, 4.6, 4.4, 2.8, -0.2], [11.5, -4.5, 4.6, 4.2, 2.2, 0.22],
      [13, 5, 4.0, 3.6, 1.6, 0.1], [16.5, -2, 9.5, 8.5, 2.6, 0], [15, 3.5, 7.5, 5, 1.9, 0.05], [-17, -9, 2.8, 2.4, 1.3, 0.1], [-19.5, -3, 2.2, 2.0, 0.9, -0.1], [5, -12, 1.8, 1.6, 0.8, 0.05],
    ];
    spots.forEach(([dx, dz, w, d, h, lean]) => {
      const x = T.x + dx, z = T.z + dz;
      const geo = peakRock(w, h, d, h > 2 ? 22 : 16, lean, r() * 6);
      let ly = Infinity; for (let t = 0; t < 8; t++) ly = Math.min(ly, G(x + Math.cos(t) * w * 0.45, z + Math.sin(t) * d * 0.45));
      geo.translate(x, ly, z); rocks.push(geo);
    });
    const m = new THREE.Mesh(mergeGeometries(rocks), rockMat); m.name = '石灰岩石芽'; m.castShadow = m.receiveShadow = true; root.add(m);
  }

  // 地面场（12-05 晚：地面着色、种树都用它；墨绿灌丛带里不种树，草坡上多种）
  yield;
  const cover = makeWushanField(H, (x, z) => occ.has(key(x, z)) || built.has(key(x, z)), houses.map((h) => [h.x, h.z] as [number, number]));
  root.userData.cover = cover;
  const inScrub = (x: number, z: number) => cover(x, z).scrub > 0.15;
  yield;
  // ---- 散树：坡上荒草地里稀稀拉拉（吴山其三），路边、房前几棵；高矮差一倍以上。12-05 晚用户："墨绿色的部分是不是不用画树了，再淡绿色的地方再多画一些树"——墨绿带里不种，草坡上 46 → 120 棵 ----
  {
    const kinds: Species[] = ['camphor', 'sweetgum', 'kuzhu', 'sweetgum', 'pine'];
    let n = 0;
    for (let t = 0; t < 3000 && n < 120; t++) {
      const x = WS_BOX.x0 + r() * (WS_BOX.x1 - WS_BOX.x0), z = WS_BOX.z0 + r() * (WS_BOX.z1 - WS_BOX.z0), y = H(x, z);
      if (y < WS_LOWEST + 2 || occ.has(key(x, z)) || reserved(x, z) || inScrub(x, z) || houses.some((h) => Math.hypot(h.x - x, h.z - z) < 7)) continue;
      const kind = kinds[n % kinds.length];
      tree(kind, x, z, kind === 'camphor' ? 9 + r() * 5 : kind === 'pine' ? 8 + r() * 6 : 6 + r() * 7, 2000 + n * 31); n++;
    }
  }

  yield;
  // ---- 杂木灌丛（12-05 晚用户："深绿一块块和补丁一样"——地上不再画深色，改成立体的矮灌木）：
  //      陡坡上、房子背后的坡上一小簇一簇（3–7 丛），每丛宽 1.5–2.6 米、高 1–2 米；照吴山其一右下那片。不连成片 ----
  {
    const variants = Array.from({ length: 4 }, (_, n) => teaBush(7301 + n * 53, 1.0 + (n % 2) * 0.15, 0.9 + (n % 3) * 0.1));
    const coreMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, color: new THREE.Color().setRGB(1.6, 1.6, 1.25) });
    const cardMat = new THREE.MeshStandardMaterial({ map: teaLeafTexture(), vertexColors: true, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.7, color: new THREE.Color().setRGB(1.55, 1.45, 1.05), userData: { envScale: 0.3 } });
    const lists: THREE.Matrix4[][] = variants.map(() => []);
    const slope = (x: number, z: number) => Math.hypot(H(x + 4, z) - H(x - 4, z), H(x, z + 4) - H(x, z - 4)) / 8;
    const free = (x: number, z: number) => { for (let a = -1.5; a <= 1.5; a += 1.5) for (let b = -1.5; b <= 1.5; b += 1.5) if (occ.has(key(x + a, z + b)) || built.has(key(x + a, z + b))) return false; return true; };
    const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    let clusters = 0;
    for (let t = 0; t < 3000 && clusters < 45; t++) {
      const cx = WS_BOX.x0 + 20 + r() * (WS_BOX.x1 - WS_BOX.x0 - 40), cz = WS_BOX.z0 + 20 + r() * (WS_BOX.z1 - WS_BOX.z0 - 40), y = H(cx, cz);
      if (y < WS_LOWEST + 2 || reserved(cx, cz) || !free(cx, cz) || Math.hypot(cx - T.x, cz - T.z) < 18 || Math.hypot(cx - WS_CAMPHOR.x, cz - WS_CAMPHOR.z) < 14) continue;
      const nearHouse = houses.some((h) => { const d = Math.hypot(h.x - cx, h.z - cz); return d > 7 && d < 16; });
      if (inScrub(cx, cz)) continue; // 墨绿带里不种（12-05 晚）
      const want = Math.min(1, slope(cx, cz) / 0.25) * 0.5 + (nearHouse ? 0.4 : 0);
      if (r() > want) continue;
      clusters++;
      const n = 3 + Math.floor(r() * 5);
      for (let k = 0; k < n; k++) {
        const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 3.2, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
        if (!free(x, z) || inScrub(x, z)) continue;
        const w = 1.5 + r() * 1.1, h = 1.0 + r() * 1.0;
        let lo = Infinity; for (let s2 = 0; s2 < 6; s2++) lo = Math.min(lo, G(x + Math.cos(s2) * w * 0.4, z + Math.sin(s2) * w * 0.4));
        q.setFromAxisAngle(up, r() * Math.PI * 2);
        lists[Math.floor(r() * variants.length)].push(new THREE.Matrix4().compose(new THREE.Vector3(x, lo - 0.1, z), q, new THREE.Vector3(w, h, w * (0.8 + r() * 0.3))));
      }
    }
    variants.forEach((v, i) => { const L = lists[i]; if (!L.length) return; for (const [geo, mt, nm] of [[v.core, coreMat, '灌丛芯'], [v.cards, cardMat, '灌丛叶']] as const) { const im = new THREE.InstancedMesh(geo, mt, L.length); L.forEach((m, j) => im.setMatrixAt(j, m)); im.name = nm; im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); root.add(im); } });
    root.userData.shrubs = lists.reduce((p2, L) => p2 + L.length, 0);
  }

  root.userData.houses = houses.length;
  /** 地面着色用（wushanGround.ts）：路、房子、台基、小院占的 0.5 米格 */
  root.userData.trodden = (x: number, z: number) => occ.has(key(x, z)) || built.has(key(x, z));
  root.userData.houseXZ = houses.map((h) => [h.x, h.z] as [number, number]);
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
