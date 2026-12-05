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
  x0: -254, x1: -178, z0: -113, z1: -210, // 东西挪到让大门（正面最平处）正好在正面中间 // 园界（南边临湖，北边到坚匏主楼后 10 米）
  road: { z: -100, w: 3.0 }, // 1915 年的北山街：3 米石板路，贴地走
  gate: { x: -216, z: -113 }, // 正面中段最平缓处（门两边各 4 米、前后 3 米内起伏约 1.9 米，整条正面最小）。12-04 用户："哪有把门做在围墙角落里的……为何不做在平缓的地方"；今北山街 29 号 (−171.5) 在墙角，不用
  pond: { x0: -240, x1: -226, z0: -130, z1: -141 }, // 小池：坡最缓的地方，石驳岸砌起来，水面按池底最高处定（不往下挖）
  gui: { x: -213, z: -147, w: 11, d: 7 }, // 桂花厅
  ting: { x: -224, z: -160, s: 4 }, // 池北方亭
  main: { x: -205, z: -195, w: 20, d: 10 }, // 坚匏主楼（坡顶较平处）
  side: { x: -187, z: -186, w: 8, d: 7 }, // 东头小楼
  lane: 10, // 门后夹道长（往北上坡）
  stair: [[-216, -124], [-205, -137], [-200, -176], [-200, -189]] as [number, number][], // 夹道出口到主楼的石阶，顺坡（绕过桂花厅东边）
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
    step: (() => { const t = stoneSlabTexture(21); t.wrapS = t.wrapT = THREE.RepeatWrapping; return new THREE.MeshStandardMaterial({ map: t, color: '#a9a49a', roughness: 0.95, userData: { envScale: 0.2 } }); })(), // 石阶：条石纹理（12-04 用户：门前台阶的质感做出来）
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
      const st = new THREE.Mesh(meterUV(g, 2), m.step); st.position.set(ax, 0, az); st.rotation.y = ang; grp.add(st);
    }
  };
  const J = JP;
  // ---- 园墙：沿坡走（墙脚取两侧最低地面），南面正中门楼 ----
  const gx = J.gate.x, zf = J.z0;
  // ---- 大门楼（今存，照 12-04 用户给的今天照片）：高出两侧围墙的一段白粉墙（宽 6、高 6 米），顶上深色砖雕门头（两道额枋线脚 + 瓦檐、两头起翘），
  //      石匾"堅匏別墅"（从右往左），窄高门洞（1.3 × 2.5 米）配黄褐石门框；门后一条夹道（两侧高墙）顺坡往北上 ----
  const FW = 6.0, FH = 6.0, FT = 0.6, DW = 1.3, DH = 2.5;
  const padW = FW + 0.6, padD = 3.2, [glo, ghi] = span(G, gx, zf + 0.6, padW, padD), padTop = ghi + 0.1; // 门台：门楼脚下一块条石台（不挖山，低的一侧乱石砌高）
  { const b = new THREE.Mesh(new THREE.BoxGeometry(padW, padTop - glo + 0.5, padD), m.rubble); b.position.set(gx, (padTop + glo - 0.5) / 2 - 0.1, zf + 0.6); wallUV(b.geometry, -1.6, 2.5); grp.add(b);
    const c = new THREE.Mesh(meterUV(new THREE.BoxGeometry(padW + 0.1, 0.2, padD + 0.1), 3), m.slab); c.position.set(gx, padTop - 0.04, zf + 0.6); grp.add(c);
    /* 台阶一直往下走到踏面贴地为止（12-04 用户："第一级台阶还是太高，再往下几个台阶"）：每级跨 0.32、落 0.15，算到这一级踏面不高过脚下地面 0.1 */
    const z0s = zf + 0.6 + padD / 2; let lo = padTop; for (let k = 1; k < 60; k++) { const gk = Math.min(...[-1.0, 0, 1.0].map((dx) => G(gx + dx, z0s + k * 0.32))); const yk = padTop + 0.06 - k * 0.15; if (yk <= gk + 0.1) { lo = Math.min(gk, yk); break; } lo = yk; }
    if (padTop - lo > 0.2) { const st = stairsGeo(2.0, padTop + 0.06, lo, 0.32, 0.15, 1.0); const sm = new THREE.Mesh(meterUV(st.geo, 2), m.step); sm.position.set(gx, 0, zf + 0.6 + padD / 2 + 0.05); grp.add(sm); } }
  const y0 = padTop + 0.06;
  const white = new THREE.MeshStandardMaterial({ color: '#e4e1d8', roughness: 0.95, userData: { envScale: 0.3 } });
  const dark = new THREE.MeshStandardMaterial({ color: '#3b3a36', roughness: 0.9, userData: { envScale: 0.2 } });
  const frameMat = new THREE.MeshStandardMaterial({ color: '#a8976a', roughness: 0.95, userData: { envScale: 0.2 } });
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); b.position.set(x, y, z); grp.add(b); return b; };
  // 门楼墙：门洞两边两块 + 门洞上一块（门洞是真的空的，能看进夹道）
  const sideW = (FW - DW) / 2;
  box(sideW, FH, FT, gx - DW / 2 - sideW / 2, y0 + FH / 2 - 0.3, zf, white); box(sideW, FH, FT, gx + DW / 2 + sideW / 2, y0 + FH / 2 - 0.3, zf, white);
  box(DW + 0.02, FH - DH, FT - 0.04, gx, y0 + DH + (FH - DH) / 2 - 0.3, zf, white); /* 中间一块比两边薄 4 厘米、宽 2 厘米，接缝面不同面 */
  // 石门框：两根门柱 + 门楣 + 门槛，比墙面凸出 8 厘米
  const fz = zf + FT / 2 + 0.04;
  box(0.28, DH + 0.28, 0.16, gx - DW / 2 - 0.14, y0 + (DH + 0.28) / 2 - 0.02, fz, frameMat); box(0.28, DH + 0.28, 0.16, gx + DW / 2 + 0.14, y0 + (DH + 0.28) / 2 - 0.02, fz, frameMat);
  box(DW, 0.28, 0.17, gx, y0 + DH + 0.12, fz + 0.005, frameMat);
  box(DW + 0.04, 0.16, FT + 0.3, gx, y0 + 0.05, zf + 0.12, frameMat); // 门槛（石）
  // 砖雕门头：两道额枋线脚（一道比一道凸）+ 瓦檐，两头起翘
  const topY = y0 + FH - 0.3;
  box(FW + 0.2, 0.5, FT + 0.24, gx, topY + 0.25, zf, dark); box(FW + 0.5, 0.36, FT + 0.5, gx, topY + 0.68, zf, dark);
  box(FW + 0.9, 0.22, FT + 1.0, gx, topY + 0.97, zf, dark); // 瓦檐
  for (const sx of [-1, 1]) { const t = box(0.9, 0.22, FT + 0.88, gx + sx * (FW / 2 + 0.55), topY + 1.12, zf, dark); /* 比瓦檐窄 12 厘米，前后面不同面 */ t.rotation.z = sx * 0.35; } // 两头起翘
  // 石匾"堅匏別墅"：黑框白底黑字，从右往左
  { const c = document.createElement('canvas'); c.width = 512; c.height = 160; const g = c.getContext('2d')!;
    g.fillStyle = '#1e1d1b'; g.fillRect(0, 0, 512, 160); g.fillStyle = '#ece8dc'; g.fillRect(14, 14, 484, 132);
    g.fillStyle = '#1e1d1b'; g.font = 'bold 96px "Kaiti SC", "STKaiti", "PingFang SC", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const txt = '堅匏別墅'; for (let i = 0; i < 4; i++) g.fillText(txt[i], 512 - 64 - i * 120 - 8, 84); // 从右往左写
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const pq = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.8), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 })); pq.position.set(gx, y0 + DH + 1.15, zf + FT / 2 + 0.06); grp.add(pq); }
  // 两侧围墙：接到门楼墙两边（插进门楼墙 10 厘米），一整圈闭合
  grp.add(createGardenWall({ path: [[gx - FW / 2 + 0.3, zf], [J.x0, zf], [J.x0, J.z1], [J.x1, J.z1], [J.x1, zf], [gx + FW / 2 - 0.3, zf]], height: 3.4, seed: 41, aged: 0.6, footAtMin: true, eave: 0.1 }, G)); /* 墙帽出檐收到 0.1，墙头伸进门楼墙 0.3，墙帽端头不探出门楼墙面（12-04 用户：门楼两边的围墙屋檐稍微收一收） */
  // 门后夹道：两侧 4.5 米高白墙夹一条约 1.6 米宽的顺坡石阶，往北上 J.lane 米
  const laneEnd = zf - FT / 2 - J.lane;
  for (const sx of [-1, 1]) grp.add(createGardenWall({ path: [[gx + sx * (DW / 2 + 0.45), zf - FT / 2 + 0.1], [gx + sx * (DW / 2 + 0.45), laneEnd]], height: 4.5, thick: 0.3, seed: 47 + sx, aged: 0.7, footAtMin: true }, G));
  // ---- 夹道里的石阶 + 出夹道到主楼的石阶：顺坡 ----
  slopeSteps([[gx, zf - FT / 2 - 0.05], [gx, laneEnd - 0.5]], 1.5);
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
