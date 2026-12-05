import * as THREE from 'three';
import { createHall } from '../generators/hall';
import { createCorridor } from '../generators/corridor';
import { createGardenWall, wallUV } from '../generators/gardenWall';
import { rubbleTexture, stoneSlabTexture, stairsGeo, treeAt, meterUV } from './siteKit';

/**
 * 坚匏别墅（小刘庄、小莲庄；宝石山南麓，今北山街 29–32 号），约 1915。2026-12-04 设计稿，单独页面 design/jianpao.html，不进主地图。
 * 依据 docs/research/坚匏别墅.md：1903 年秋南浔刘锦藻开建，占地约 17 亩，山上"坚匏别墅"、山下"小莲庄"两部分，回廊环绕，桂花厅，约二亩池塘，大门楼（今存）。
 * 位置：北山街 29 号门牌 (−171, −105)，东邻大佛寺遗址 (−177, −155)，西接宝石山造像 (−224, −191)。布局、尺寸、形式全部 [推测]。
 * 世界坐标（断桥原点，x 东 z 南，湖在南）。北山街 1915 年是一条沿湖窄石板路（docs/research/北山街.md）。
 */
export const JP = {
  x0: -245, x1: -168, z0: -103, z1: -210, // 园界（南边临湖，北边到坚匏主楼后 10 米）
  road: { z: -100, w: 3.0 }, // 1915 年的北山街：3 米石板路，贴地走
  gate: { x: -175, z: -103 }, // 正面最平缓处（门前后各 4 米、左右 2 米内地面只差 1.4 米；12-04 用户：门造在斜坡上非常不合理）
  pond: { x0: -240, x1: -226, z0: -130, z1: -141 }, // 小池：坡最缓的地方，石驳岸砌起来，水面按池底最高处定（不往下挖）
  gui: { x: -213, z: -147, w: 11, d: 7 }, // 桂花厅
  ting: { x: -224, z: -160, s: 4 }, // 池北方亭
  main: { x: -205, z: -195, w: 20, d: 10 }, // 坚匏主楼（坡顶较平处）
  side: { x: -178, z: -186, w: 8, d: 7 }, // 东头小楼
  stair: [[-175, -106.5], [-182, -150], [-192, -165], [-200, -176], [-200, -189]] as [number, number][], // 门到主楼的石阶，顺坡
  corridor: [[-236, -172], [-226, -176], [-216, -178], [-206, -180]] as [number, number][], // 回廊：一段段顺坡跌落
};

/**
 * 不挖山（CLAUDE.md 第 16 条，12-04 用户："禁止挖山！！"）：地面就是自然地形，只在台基、池子脚下由构件自己砌高。
 * 留这个函数是为了和其他景点同一个接口（主场景放的时候也用）。
 */
export function jianpaoGround(H: (x: number, z: number) => number): (x: number, z: number) => number { return H; }

/** 一块矩形地面的最低、最高高度（每 1 米取样） */
function span(G: (x: number, z: number) => number, cx: number, cz: number, w: number, d: number): [number, number] {
  let lo = 1e9, hi = -1e9;
  for (let x = cx - w / 2; x <= cx + w / 2 + 1e-6; x += 1) for (let z = cz - d / 2; z <= cz + d / 2 + 1e-6; z += 1) { const y = G(x, z); lo = Math.min(lo, y); hi = Math.max(hi, y); }
  return [lo, hi];
}

const mats = () => {
  const rub = rubbleTexture(); rub.wrapS = rub.wrapT = THREE.RepeatWrapping;
  const slab = stoneSlabTexture(13); slab.wrapS = slab.wrapT = THREE.RepeatWrapping;
  return {
    rubble: new THREE.MeshStandardMaterial({ map: rub, color: '#8a857b', roughness: 1, userData: { envScale: 0.25 } }),
    slab: new THREE.MeshStandardMaterial({ map: slab, color: '#b9b5ac', roughness: 0.95, userData: { envScale: 0.15 } }),
    stone: new THREE.MeshStandardMaterial({ color: '#8f8a80', roughness: 0.9, userData: { envScale: 0.25 } }),
  };
};

export function createJianpao(G: (x: number, z: number) => number): THREE.Group {
  const grp = new THREE.Group(); grp.name = '坚匏别墅'; const m = mats();
  /** 顺坡台基：顶面 = 上坡一侧最高地面 + 0.3；乱石台基从最低地面下 0.5 砌上来；条石压面比台基每边出 5 厘米。返回台面高 */
  const plinth = (cx: number, cz: number, w: number, d: number): number => {
    const [lo, hi] = span(G, cx, cz, w, d), top = hi + 0.3;
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, top - lo + 0.5, d), m.rubble); b.position.set(cx, (top + lo - 0.5) / 2 - 0.1, cz); wallUV(b.geometry, -1.6, 2.5); grp.add(b);
    const c = new THREE.Mesh(meterUV(new THREE.BoxGeometry(w + 0.1, 0.2, d + 0.1), 3), m.slab); c.position.set(cx, top - 0.1 + 0.06, cz); grp.add(c);
    return top + 0.06;
  };
  /** 顺坡石阶：每段折线做成一整块挤出的阶梯（侧面是一整面，不会两级侧面同面），踏面每 0.6 米一级、按脚下地面取（量化到 0.15 米），底边在地下 0.4 米；相邻段高 2 厘米 */
  const slopeSteps = (path: [number, number][], w = 2.0) => {
    for (let i = 0; i + 1 < path.length; i++) {
      const [ax, az] = path[i], [bx, bz] = path[i + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 0.6)), ang = Math.atan2(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
      const ys: number[] = [];
      for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t; ys.push(Math.round((Math.max(G(x, z), G(x + uz * w / 2, z - ux * w / 2), G(x - uz * w / 2, z + ux * w / 2)) + 0.12) / 0.15) * 0.15 + (i % 2) * 0.02); }
      const bot = Math.min(...ys) - 1.0, sh = new THREE.Shape(), step = L / n;
      sh.moveTo(0, bot); for (let k = 0; k < n; k++) { sh.lineTo(k * step, ys[k]); sh.lineTo((k + 1) * step, ys[k]); } sh.lineTo(L, bot); sh.closePath();
      const g = new THREE.ExtrudeGeometry(sh, { depth: w, bevelEnabled: false }); g.translate(0, 0, -w / 2); g.rotateY(-Math.PI / 2); // 形状 x → 往 +z，挤出 → x
      const st = new THREE.Mesh(g, m.stone); st.position.set(ax, 0, az); st.rotation.y = ang; grp.add(st);
    }
  };
  const J = JP;
  // ---- 园墙：沿坡走（墙脚取两侧最低地面），南面正中门楼 ----
  const gx = J.gate.x, zf = J.z0;
  // 门台：门洞底下砌一块条石门台（不挖山：台面 = 门洞前后最高地面 + 0.1，低的一侧乱石砌高），门外一道石阶下到坡上
  const padW = 5.2, padD = 4.0, [glo, ghi] = span(G, gx, zf, padW, padD), padTop = ghi + 0.1;
  { const b = new THREE.Mesh(new THREE.BoxGeometry(padW, padTop - glo + 0.5, padD), m.rubble); b.position.set(gx, (padTop + glo - 0.5) / 2 - 0.1, zf); wallUV(b.geometry, -1.6, 2.5); grp.add(b);
    const c = new THREE.Mesh(meterUV(new THREE.BoxGeometry(padW + 0.1, 0.2, padD + 0.1), 3), m.slab); c.position.set(gx, padTop - 0.04, zf); grp.add(c);
    const lo = Math.min(...[-1.3, 0, 1.3].map((dx) => G(gx + dx, zf + padD / 2 + 1.5))); if (padTop - lo > 0.2) { const st = stairsGeo(2.6, padTop + 0.06, lo, 0.32, 0.15, 1.0); /* 台阶脚取宽度两头和中间最低的地面、埋 1 米：横坡上不露底 */ const sm = new THREE.Mesh(st.geo, m.stone); sm.position.set(gx, 0, zf + padD / 2 + 0.05); grp.add(sm); } } // 门外（南）石阶往下
  const GW = (x: number, z: number) => (Math.abs(x - gx) < padW / 2 && Math.abs(z - zf) < padD / 2 ? padTop + 0.06 : G(x, z)); // 门头和门洞两边的墙脚落在门台上
  grp.add(createGardenWall({ path: [[J.x1, zf], [J.x0, zf], [J.x0, J.z1], [J.x1, J.z1], [J.x1, zf]], height: 3.2, seed: 41, aged: 0.6, footAtMin: true,
    gates: [{ a: [gx + 1.5, zf], b: [gx - 1.5, zf] }] }, GW)); /* 一整圈闭合；南面开门，墙门一体 */
  // ---- 门楼到主楼：顺坡石阶 ----
  slopeSteps(J.stair);
  // ---- 小池：石驳岸围起来，水面 = 池里最高地面 + 0.15（不往下挖，低的一侧驳岸砌高）----
  const P = J.pond, [plo, phi] = span(G, (P.x0 + P.x1) / 2, (P.z0 + P.z1) / 2, P.x1 - P.x0, P.z0 - P.z1), water = phi + 0.15;
  {
    const t = 0.5, cx = (P.x0 + P.x1) / 2, cz = (P.z0 + P.z1) / 2, W = P.x1 - P.x0, D = P.z0 - P.z1, top = water + 0.2;
    const edge = (x: number, z: number, w: number, d: number, dy = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, top - plo + 0.5, d), m.rubble); b.position.set(x, (top + plo - 0.5) / 2 + dy, z); wallUV(b.geometry, -1.6, 2.5); grp.add(b); };
    edge(cx, P.z0 + t / 2, W + 2 * t, t); edge(cx, P.z1 - t / 2, W + 2 * t, t); edge(P.x0 - t / 2, cz, t, D - 0.02, -0.06); edge(P.x1 + t / 2, cz, t, D - 0.02, -0.06);
    const bottom = new THREE.Mesh(new THREE.BoxGeometry(W, 0.3, D), new THREE.MeshStandardMaterial({ color: '#7d7a62', roughness: 1 })); bottom.position.set(cx, water - 0.75, cz); grp.add(bottom); // 池底（水下，浅黄褐泥，透上来不发黑）
  }
  grp.userData.pond = { x0: P.x0, x1: P.x1, z0: P.z0, z1: P.z1, water }; // 设计页 / 主场景放水面用
  // ---- 桂花厅、方亭、主楼、小楼：都坐在顺坡台基上 ----
  {
    const g = J.gui, top = plinth(g.x, g.z, g.w + 1.4, g.d + 1.4);
    const h = createHall({ width: g.w, depth: g.d, bays: 3, storeys: 1, storey1: 3.8, roofOver: 1.0, roofHeight: 2.4, lift: 0.8, front: 'lattice', back: 'window', plaque: '桂花廳', aged: 0.35, agedSeed: 44 });
    h.position.set(g.x, top, g.z); grp.add(h);
  }
  {
    const tg = J.ting, top = plinth(tg.x, tg.z, tg.s + 1.2, tg.s + 1.2);
    const tH = createHall({ width: tg.s - 0.4, depth: tg.s - 0.4, bays: 1, storeys: 1, storey1: 3.0, roofOver: 0.9, roofHeight: 1.9, lift: 0.8, front: 'open', back: 'open', sides: 'open' });
    tH.position.set(tg.x, top, tg.z); grp.add(tH);
  }
  {
    const M0 = J.main, top = plinth(M0.x, M0.z, M0.w + 1.6, M0.d + 1.6);
    const main = createHall({ width: M0.w, depth: M0.d, bays: 5, storeys: 2, storey1: 4.0, storey2: 3.4, upperInset: 0.8, roofOver: 1.1, roofHeight: 2.8, lift: 0.9, front: 'lattice', back: 'wall', plaque: '堅匏別墅', aged: 0.35, agedSeed: 45 });
    main.position.set(M0.x, top, M0.z); grp.add(main);
    const S = J.side, top2 = plinth(S.x, S.z, S.w + 1.4, S.d + 1.4);
    const side = createHall({ width: S.w, depth: S.d, bays: 3, storeys: 2, storey1: 3.6, storey2: 3.0, upperInset: 0.6, roofOver: 0.9, roofHeight: 2.2, lift: 0.8, front: 'window', back: 'wall', aged: 0.35, agedSeed: 46 });
    side.position.set(S.x, top2, S.z); grp.add(side);
  }
  // ---- 回廊：一段段顺坡跌落，每段坐在自己的台基上 ----
  for (let i = 0; i + 1 < J.corridor.length; i++) {
    const [ax, az] = J.corridor[i], [bx, bz] = J.corridor[i + 1], cx = (ax + bx) / 2, cz = (az + bz) / 2, L = Math.hypot(bx - ax, bz - az) - 0.3;
    const top = plinth(cx, cz, Math.max(L, 2.6) + 0.02 * i, 2.8); /* 相邻段台基长度差 2 厘米 */
    const c = createCorridor({ path: [[-L / 2, 0], [L / 2, 0]], width: 2.2, height: 2.8, roofHeight: 1.2, bay: 3 });
    c.position.set(cx, top, cz); c.rotation.y = -Math.atan2(bz - az, bx - ax); grp.add(c);
  }
  // ---- 花木：桂花、樟、松（都种在自然地面上）----
  {
    let s = 11; const r = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    const clear = (x: number, z: number) => [[J.gui.x, J.gui.z, 8], [J.ting.x, J.ting.z, 4], [J.main.x, J.main.z, 13], [J.side.x, J.side.z, 7], [(P.x0 + P.x1) / 2, (P.z0 + P.z1) / 2, 9], [gx, zf, 5]].every(([a, b, rr]) => Math.hypot(x - a, z - b) > rr) && Math.abs(x - gx) > 2.5;
    for (let i = 0; i < 30; i++) { const x = J.x0 + 3 + r() * (J.x1 - J.x0 - 6), z = J.z0 - 4 - r() * (J.z0 - J.z1 - 8); if (!clear(x, z)) continue; grp.add(treeAt(i % 3 ? 'shrub' : 'young', 300 + i, i % 3 ? 1.5 : 1, x, z, G(x, z), i % 3 ? '#4f6b3a' : undefined)); }
    for (const [x, z, k] of [[J.x0 + 6, -170, 'big'], [J.x1 - 5, -160, 'broad'], [J.x0 + 8, -205, 'tall'], [J.x1 - 6, -206, 'tall']] as const) grp.add(treeAt(k, x * 3 + z, 1, x, z, G(x, z)));
  }
  grp.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  return grp;
}
