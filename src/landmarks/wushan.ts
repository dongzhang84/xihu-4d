import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHall } from '../generators/hall';
import { createGableHouse } from '../generators/gableHouse';
import { createCourtyard } from '../generators/courtyard';
import { buildSpeciesTree, speciesLeafTexture, type Species } from '../generators/speciesTree';
import { barkMaterial, createLeafMaterial } from '../scene/vegetation';
import { meterUV, stairsGeo, stairParapets } from './siteKit';
import { xilingStone, rubbleWall } from './xiling';

/**
 * 吴山（城隍山）山上民居（约 1915）设计稿 1（2026-12-05）。考据 docs/research/吴山.md。
 * 用户："照 1911 年的照片做一片山上民居，搭加大樟树……按照你方案一做"。照片：二我轩 1911《西湖风景》吴山其一至其四（pictures/1911照片集/）。
 * - 吴山其三：山脊上一片白墙黑瓦民居，一二层、硬山，挤在脊上；坡下是荒草地，散几棵树。
 * - 吴山其一：山上一条石板路，路边一排房子，路往下接一段石阶。
 * - 吴山其二：一棵巨大的樟树，树下白墙门屋。今天城隍阁入口对面还有一棵 700 多岁的宋樟（"吴山一号古木"），就放在城隍庙旧址北边。
 * - 吴山其四：山顶一座白墙小庙，旁边是大块的灰色石灰岩（吴山是石灰岩，有"十二生肖石"一类石芽）。放在南边那座小山头上 [推测]。
 * 城隍庙（1958 年拆，原址即今城隍阁）没有照片，这一稿不做，旧址留成空地（CHM_RESERVE）。房子的位置、多少、大小都是 [推测]。
 * 地形不挖：每栋房子地面取占地里最高的地面，往下坡的几边毛石台基一直砌到坡底；台基超过 3.5 米的地方不放房子。
 */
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
  const pathGeos: THREE.BufferGeometry[] = [], stepGeos: THREE.BufferGeometry[] = [];
  for (const p of WS_PATHS) {
    const s = resample(p.pts, 0.5), hw = p.w / 2;
    for (const q of s) for (let d = -hw - 1; d <= hw + 1; d += 0.5) mark(q.x - q.tz * d, q.z + q.tx * d); // 路两边各让 1 米
    if (p.name === '下山石阶') {
      // 一级级：每 0.36 米一级，踏面取这一级里最高的地面 + 0.12，往下 0.5 米埋进地里（不挖）
      const st = resample(p.pts, 0.36);
      for (let i = 0; i < st.length - 1; i++) {
        const a = st[i], b = st[i + 1], cx = (a.x + b.x) / 2, cz = (a.z + b.z) / 2;
        let top = -Infinity; for (const d of [-hw, 0, hw]) top = Math.max(top, H(a.x - a.tz * d, a.z + a.tx * d), H(b.x - a.tz * d, b.z + a.tx * d));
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
      for (let j = 0; j < nW; j++) { const d = -hw + (p.w * j) / (nW - 1), x = q.x - q.tz * d, z = q.z + q.tx * d; pos.push(x, H(x, z) + 0.1, z); uv.push(d / 2, along / 2); }
      if (i) for (let j = 0; j < nW - 1; j++) { const a = (i - 1) * nW + j, b = a + nW; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    g.computeVertexNormals();
    pathGeos.push(g.toNonIndexed());
  }
  { const m = new THREE.Mesh(mergeGeometries(pathGeos), slab); m.name = '石板路'; m.receiveShadow = true; root.add(m); }
  { const m = new THREE.Mesh(meterUV(mergeGeometries(stepGeos.map((g) => g.toNonIndexed())), 2), M.slab); m.name = '下山石阶'; m.castShadow = m.receiveShadow = true; root.add(m); }

  // 城隍庙旧址、大樟树、小庙一带不放民居
  const reserved = (x: number, z: number) =>
    (x > CHM_RESERVE.x0 && x < CHM_RESERVE.x1 && z > CHM_RESERVE.z0 && z < CHM_RESERVE.z1) ||
    Math.hypot(x - WS_CAMPHOR.x, z - WS_CAMPHOR.z) < 13 ||
    Math.hypot(x - WS_TEMPLE.x, z - WS_TEMPLE.z) < 26;

  const built = new Set<string>(); // 房子、台基、台阶占的格子（台阶伸进路边让出的 1 米可以，伸进别的房子不行）
  {
    // 门屋小院：大樟树西边（在民居之前放，占下的地民居让开），院门朝东对着树（吴山其二：树后一道白墙、一座门屋）
    const cy = createCourtyard({ template: 'T2', seed: 1911, wings: 'left', gateSide: 'front' });
    const W = cy.userData.spec.width as number, D = cy.userData.spec.depth as number;
    const fx = 1, fz = 0, ox = WS_CAMPHOR.x - 8.5, oz = WS_CAMPHOR.z + 1; // 原点：正面墙外皮中点，+z 朝正面 → 转到朝东
    let hi = -Infinity, lo = Infinity;
    for (let a = -W / 2 - 0.3; a <= W / 2 + 0.3; a += 0.5) for (let b = -0.3; b <= D + 0.3; b += 0.5) { const px = ox - b, pz = oz + a; const y = H(px, pz); hi = Math.max(hi, y); lo = Math.min(lo, y); }
    for (let a = -W / 2 - 2.3; a <= W / 2 + 2.3; a += 0.5) for (let b = -2.3; b <= D + 2.3; b += 0.5) { mark(ox - b, oz + a); built.add(key(ox - b, oz + a)); } // 连同四周 2 米先占下（设计稿 1 先放民居后放小院，压在一栋民居上，用户截图）
    cy.position.set(ox, hi + 0.05, oz); cy.rotation.y = Math.atan2(fx, fz); cy.name = '樟树下门屋小院'; root.add(cy);
    if (hi - lo > 0.1) rubbleWall(root, M, ox - D / 2, oz, D + 0.6, W + 0.6, hi + 0.03, lo - 0.4, '门屋小院台基');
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
    v.g ??= createGableHouse({ width: v.w, depth: v.d, wallHeight: v.h, roofHeight: v.roof, eave: 0.55, front: v.front, doors: 2, back: k % 2 ? 'windows2' : 'wall', pier: false, upperWindows: true, aged: 0.45 + (k % 3) * 0.12, agedSeed: 300 + k });
    return v;
  };
  const stepGeos2: THREE.BufferGeometry[] = [], parGeos: THREE.BufferGeometry[] = [];
  const plinthGeos: THREE.BufferGeometry[] = [];
  const houses: { x: number; z: number }[] = [];
  /** 放一栋：中心 (x, z)，正面朝 (fx, fz)。地面取占地（含台基外 0.3）最高处，台基砌到最低处下 0.4；放不下返回 false */
  const place = (k: number, x: number, z: number, fx: number, fz: number, gapSide = 2.0, gapBack = 2.2) => {
    const v = VARS[k], rx = fz, rz = -fx; // 右手方向（面宽方向）
    const hw = v.w / 2 + 0.3, hd = v.d / 2 + 0.3;
    let hi = -Infinity, lo = Infinity;
    for (let a = -hw; a <= hw + 1e-6; a += 0.5) for (let b = -hd; b <= hd + 1e-6; b += 0.5) {
      const px = x + rx * a + fx * b, pz = z + rz * a + fz * b;
      if (occ.has(key(px, pz)) || built.has(key(px, pz)) || reserved(px, pz)) return false;
      const y = H(px, pz); hi = Math.max(hi, y); lo = Math.min(lo, y);
    }
    if (hi - lo > 3.5 || lo < WS_LOWEST) return false;
    // 门前条石台阶（设计稿 2，用户："有些房屋建在高台上的，你要弄些石头台阶"）：从台基顶下到门前地面，每樘门一道；离地超过 1 米两边加石栏板。
    // 台阶占的地不能压到别的房子
    const W2 = (lx: number, lz: number): P2 => [x + rx * lx + fx * lz, z + rz * lx + fz * lz];
    const floor0 = hi + 0.3, zs = v.d / 2 + 0.3 - 0.02, stairs: { dx: number; lo: number; run: number }[] = [];
    for (const dx of v.doorsX) {
      let sl = H(...W2(dx, zs + 0.5)), run = 0;
      for (let it = 0; it < 3; it++) { run = Math.max(1, Math.ceil((floor0 - 0.02 - sl) / 0.16) - 1) * 0.32; sl = Math.min(...[-0.8, 0, 0.8].flatMap((u) => [0.3, run / 2, run].map((t) => H(...W2(dx + u, zs + t))))); }
      if (floor0 - 0.02 - sl < 0.22) continue;
      for (let u = -1.2; u <= 1.2; u += 0.5) for (let t = 0; t <= run + 0.3; t += 0.5) { const c = key(...W2(dx + u, zs + t)); if (built.has(c)) return false; }
      stairs.push({ dx, lo: sl, run });
    }
    for (const st of stairs) for (let u = -1.2; u <= 1.2; u += 0.5) for (let t = 0; t <= st.run + 0.3; t += 0.5) built.add(key(...W2(st.dx + u, zs + t)));
    for (let a = -hw - 0.5; a <= hw + 0.5 + 1e-6; a += 0.5) for (let b = -hd - 0.5; b <= hd + 0.5 + 1e-6; b += 0.5) built.add(key(x + rx * a + fx * b, z + rz * a + fz * b));
    const th = Math.atan2(fx, fz);
    for (const st of stairs) {
      const sg = stairsGeo(1.6, floor0 - 0.02, st.lo, 0.32, 0.16, 0.3);
      stepGeos2.push(sg.geo.translate(st.dx, 0, zs).rotateY(th).translate(x, 0, z).toNonIndexed());
      if (floor0 - st.lo > 1) parGeos.push(stairParapets(1.6, floor0 - 0.02, st.lo, sg.run, 0.2, 0.7).translate(st.dx, 0, zs).rotateY(th).translate(x, 0, z));
    }
    for (let a = -hw - gapSide; a <= hw + gapSide + 1e-6; a += 0.5) for (let b = -hd - gapBack; b <= hd + 0.4 + 1e-6; b += 0.5) mark(x + rx * a + fx * b, z + rz * a + fz * b);
    const floor = hi + 0.3, g = variant(k).g!.clone();
    g.position.set(x, floor, z); g.rotation.y = Math.atan2(fx, fz); g.name = `民居 ${houses.length + 1}`; root.add(g);
    const pb = new THREE.BoxGeometry(v.w + 0.6, floor - 0.02 - (lo - 0.4), v.d + 0.6);
    pb.rotateY(Math.atan2(fx, fz)); pb.translate(x, (floor - 0.02 + lo - 0.4) / 2, z); plinthGeos.push(pb.toNonIndexed());
    houses.push({ x, z });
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
  const CLUSTERS: [number, number, number][] = [[1300, 2436, 26], [1218, 2470, 18], [1214, 2580, 16], [1278, 2612, 16], [1340, 2412, 18]]; // 团心、个数上限
  for (const [cx, cz, n] of CLUSTERS) {
    let put = 0;
    for (let t = 0; t < n * 12 && put < n; t++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 22, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      const gx = H(x + 2, z) - H(x - 2, z), gz = H(x, z + 2) - H(x, z - 2), L = Math.hypot(gx, gz);
      let ang = L > 0.05 ? Math.atan2(-gx, -gz) : r() * Math.PI * 2; ang = Math.round(ang / (Math.PI / 12)) * (Math.PI / 12); // 正面朝下坡
      if (place(Math.floor(r() * VARS.length), x, z, Math.sin(ang), Math.cos(ang), 2.0, 2.5)) put++;
    }
  }
  { const m = new THREE.Mesh(meterUV(mergeGeometries(plinthGeos), 3), M.rubble); m.name = '民居台基（毛石）'; m.castShadow = m.receiveShadow = true; root.add(m); }
  if (stepGeos2.length) { const m = new THREE.Mesh(meterUV(mergeGeometries(stepGeos2.map((g) => { g.deleteAttribute('uv'); g.deleteAttribute('normal'); g.computeVertexNormals(); return g; })), 2), M.slab); m.name = '民居门前台阶'; m.castShadow = m.receiveShadow = true; root.add(m); }
  if (parGeos.length) { const m = new THREE.Mesh(meterUV(mergeGeometries(parGeos.map((g) => { g.deleteAttribute('normal'); g.computeVertexNormals(); return g; })), 2), M.slab); m.name = '民居台阶栏板'; m.castShadow = m.receiveShadow = true; root.add(m); }
  root.userData.stairs = stepGeos2.length;

  // ---- 大樟树（吴山其二）和树下的门屋小院 ----
  const bark = barkMaterial(), leaf: Partial<Record<Species, THREE.MeshStandardMaterial>> = {};
  const tree = (kind: Species, x: number, z: number, hgt: number, seed: number, name = `树（${kind}）`) => {
    const tg = buildSpeciesTree(kind, seed, { height: hgt });
    leaf[kind] ??= createLeafMaterial(0xffffff, speciesLeafTexture(kind));
    const g = new THREE.Group(); g.name = name;
    const a = new THREE.Mesh(tg.trunk, bark), b = new THREE.Mesh(tg.leaves, leaf[kind]!); a.castShadow = b.castShadow = true; a.receiveShadow = true; g.add(a, b);
    let lo = Infinity; for (let t = 0; t < 8; t++) lo = Math.min(lo, H(x + Math.cos(t) * hgt * 0.05, z + Math.sin(t) * hgt * 0.05));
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
    const T = WS_TEMPLE; let hi = -Infinity, lo = Infinity;
    for (let a = -6; a <= 6; a += 0.5) for (let b = -5; b <= 5; b += 0.5) { const y = H(T.x + a, T.z + b); hi = Math.max(hi, y); lo = Math.min(lo, y); }
    const f = hi + 0.45;
    rubbleWall(root, M, T.x, T.z, 12.2, 9.6, f, lo - 0.4, '小庙台基');
    { // 北边（山脊路上来的一边）几级条石踏步，从台基顶下到路面
      const zo = T.z - 4.8 - 0.02, lo2 = H(T.x, zo - 2) + 0.1, st = stairsGeo(2.4, f - 0.02, lo2, 0.32, 0.16, 0.3);
      const sm = new THREE.Mesh(st.geo, M.slab); sm.rotation.y = Math.PI; sm.position.set(T.x, 0, zo); sm.name = '小庙踏步'; sm.castShadow = sm.receiveShadow = true; root.add(sm);
      root.userData.templePlinth = { f, lo, steps: f - lo2 };
    }
    { // 台基高出坡面 1 米以上的几边立石栏（规矩：台边临空立栏杆，不砌墙）。北边让出踏步，西边接偏屋不立
      const x0 = T.x - 5.8, x1 = T.x + 5.8, z0 = T.z - 4.5, z1 = T.z + 4.5;
      const drop = (xa: number, za: number, xb: number, zb: number, ox: number, oz: number) => { let m = Infinity; for (let t = 0; t <= 1; t += 0.1) m = Math.min(m, H(xa + (xb - xa) * t + ox, za + (zb - za) * t + oz)); return f - m; };
      const runs: [P2, P2, number, number][] = [[[x0, z1], [x1, z1], 0, 1.2], [[x1, z0], [x1, z1], 1.2, 0], [[x0, z0], [T.x - 1.6, z0], 0, -1.2], [[T.x + 1.6, z0], [x1, z0], 0, -1.2]];
      const posts = new Set<string>(); // 两段石栏在转角共用一根望柱（只立一次，不叠面）
      for (const [a2, b2, ox, oz] of runs) if (drop(a2[0], a2[1], b2[0], b2[1], ox, oz) > 1) root.add(stoneRail(a2, b2, f, M.slab, posts));
    }
    const hall = createHall({ width: 8.6, depth: 6.2, bays: 3, storeys: 1, storey1: 3.4, roofOver: 0.8, roofHeight: 2.0, lift: 0.35, front: 'window', back: 'wall', plainFront: ['win', 'door', 'win'], plainBack: ['wall', 'wall', 'wall'], aged: 0.6, agedSeed: 1912 });
    hall.position.set(T.x, f, T.z); hall.rotation.y = Math.PI; hall.name = '山顶小庙'; root.add(hall); // 正面朝北（朝城）
    const side = createGableHouse({ width: 5.2, depth: 4.2, wallHeight: 3.0, roofHeight: 1.4, eave: 0.45, front: 'door', back: 'wall', aged: 0.6, agedSeed: 1913 });
    side.position.set(T.x - 8.2, f - 0.15, T.z + 0.6); side.rotation.y = -Math.PI / 2; side.name = '小庙偏屋'; root.add(side);
    rubbleWall(root, M, T.x - 8.2, T.z + 0.6, 4.9, 5.8, f - 0.15, lo - 0.45, '偏屋台基');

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
      let ly = Infinity; for (let t = 0; t < 8; t++) ly = Math.min(ly, H(x + Math.cos(t) * sx * 0.7, z + Math.sin(t) * sz * 0.7));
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
  if (label) {
    const ly = (x: number, z: number, d = 12) => H(x, z) + d;
    label('吴山（城隍山）民居', 1300, ly(1300, 2420, 16), 2420);
    label('大樟树（宋樟）', WS_CAMPHOR.x, ly(WS_CAMPHOR.x, WS_CAMPHOR.z, 24), WS_CAMPHOR.z);
    label('城隍庙旧址（没有照片，留空）', (CHM_RESERVE.x0 + CHM_RESERVE.x1) / 2, ly(1270, 2527, 8), (CHM_RESERVE.z0 + CHM_RESERVE.z1) / 2);
    label('山顶小庙、石芽', WS_TEMPLE.x, ly(WS_TEMPLE.x, WS_TEMPLE.z, 12), WS_TEMPLE.z);
    label('下山石阶', 1366, ly(1366, 2318, 6), 2318);
  }
  return root;
}

/** 一段石栏：方望柱 + 实心栏板 + 扶手（照放鹤亭那道），从 a 到 b，底面高 y */
function stoneRail(a: P2, b: P2, y: number, mat: THREE.Material, posts: Set<string>): THREE.Group {
  const g = new THREE.Group(), L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 1.8)), ang = Math.atan2(b[0] - a[0], b[1] - a[1]);
  g.name = '石栏';
  for (let i = 0; i <= n; i++) {
    const t = i / n, px = a[0] + (b[0] - a[0]) * t, pz = a[1] + (b[1] - a[1]) * t, k = `${px.toFixed(2)},${pz.toFixed(2)}`;
    if (posts.has(k)) continue; posts.add(k);
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.95, 0.22), mat); p.position.set(px, y + 0.475, pz); p.rotation.y = ang; g.add(p);
  }
  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.6, L - 0.24), mat); panel.position.set((a[0] + b[0]) / 2, y + 0.35, (a[1] + b[1]) / 2); panel.rotation.y = ang; g.add(panel);
  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, L - 0.24), mat); rail.position.set((a[0] + b[0]) / 2, y + 0.78, (a[1] + b[1]) / 2); rail.rotation.y = ang; g.add(rail);
  g.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}
