import * as THREE from 'three';
import { createHall } from '../generators/hall';
import { createGableHouse } from '../generators/gableHouse';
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
  x0: -242, x1: -168, // 园子东西
  road: { z: -100, y: 2.0, w: 3.0 }, // 沿湖石板路（1915 年的窄路）
  low: { z0: -104, z1: -158, y: 2.6 }, // 山下小莲庄：一块平地（门楼、池塘、桂花厅）
  t1: { z0: -164, z1: -182, y: 8.5 }, // 山上第一级台地（回廊、亭）
  t2: { z0: -188, z1: -214, y: 14.0 }, // 山上第二级台地（坚匏主楼）
  pond: { x0: -232, x1: -200, z0: -118, z1: -146, water: 1.9 }, // 约 900 平方米（文献"二亩池塘"约 1300，缩一点放得下）[推测]
};

/** 设计地面：园内削成三级平地，园外自然地形；园界外 6 米顺坡接回。H 是自然地形 */
export function jianpaoGround(H: (x: number, z: number) => number): (x: number, z: number) => number {
  const sm = THREE.MathUtils.smoothstep;
  return (x: number, z: number) => {
    const h = H(x, z);
    const dx = Math.max(0, JP.x0 - x, x - JP.x1);
    const level = (() => {
      if (z > JP.road.z - JP.road.w) return JP.road.y; // 路和路南湖岸
      if (z > JP.low.z1) { const P = JP.pond; if (x > P.x0 && x < P.x1 && z < P.z0 && z > P.z1) return P.water - 1.0; return JP.low.y; }
      if (z > JP.t1.z0) return null; // 小莲庄到第一级之间：挡土墙（地面取下面那级，墙体自己做）
      if (z > JP.t1.z1) return JP.t1.y;
      if (z > JP.t2.z0) return null;
      if (z > JP.t2.z1) return JP.t2.y;
      return undefined; // 园北：自然山坡
    })();
    let y: number;
    if (level === undefined) y = h;
    else if (level === null) { // 两级之间的陡坎：线性接（挡土墙盖住）
      const [za, ya, zb, yb] = z > JP.t1.z0 ? [JP.low.z1, JP.low.y, JP.t1.z0, JP.t1.y] : [JP.t1.z1, JP.t1.y, JP.t2.z0, JP.t2.y];
      y = ya + (yb - ya) * ((za - z) / (za - zb));
    } else y = level;
    // 园北边：第二级台地以北 8 米内接回自然坡
    if (z < JP.t2.z1) { const t = sm(JP.t2.z1 - z, 0, 8); y = JP.t2.y + (Math.max(h, JP.t2.y) - JP.t2.y) * t; }
    // 东西两边 6 米接回
    const w = sm(dx, 0, 6);
    return y + (h - y) * w;
  };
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
  const X0 = JP.x0, X1 = JP.x1, MX = (X0 + X1) / 2;
  // ---- 挡土墙：两级台地的前沿（乱石墙 + 条石压顶）----
  const retain = (z: number, top: number, bottom: number) => {
    const w = new THREE.Mesh(new THREE.BoxGeometry(X1 - X0, top - bottom + 1, 0.8), m.rubble); w.position.set(MX, (top + bottom - 1) / 2, z); wallUV(w.geometry, -1.6, 2.5); grp.add(w);
    const cap = new THREE.Mesh(meterUV(new THREE.BoxGeometry(X1 - X0 + 0.1, 0.2, 1.0), 3), m.slab); cap.position.set(MX, top + 0.04, z); grp.add(cap); // 压顶高出墙顶 14 厘米
  };
  retain(JP.t1.z0 + 0.4, JP.t1.y, JP.low.y - 0.5);
  retain(JP.t2.z0 + 0.4, JP.t2.y, JP.t1.y - 0.5);
  // ---- 中轴石阶：小莲庄 → 第一级 → 第二级（石阶贴在挡土墙前，往南下）----
  const stair = (zTop: number, hi: number, lo: number) => {
    const st = stairsGeo(2.6, hi, lo, 0.3, 0.16, 0.5), s = new THREE.Mesh(st.geo, m.stone); s.position.set(MX + 14, 0, zTop + 0.85); grp.add(s);
  };
  stair(JP.t1.z0, JP.t1.y + 0.06, JP.low.y); stair(JP.t2.z0, JP.t2.y + 0.06, JP.t1.y);
  // ---- 园墙：沿湖一面白粉墙、正中门楼；东西两面沿坡往上到第二级台地后沿 ----
  const zf = JP.low.z0 + 0.3, gx = MX + 14; // 门楼对着中轴石阶
  grp.add(createGardenWall({ path: [[X0, JP.t2.z1 - 1], [X0, zf], [gx - 2.6, zf]], height: 3.2, seed: 41, aged: 0.6, footAtMin: true }, G));
  grp.add(createGardenWall({ path: [[gx + 2.6, zf], [X1, zf], [X1, JP.t2.z1 - 1]], height: 3.2, seed: 42, aged: 0.6, footAtMin: true }, G));
  { // 大门楼（今存，"门楼保存较好"）：硬山门屋，正对北山街
    const gh = createGableHouse({ width: 5.6, depth: 4.2, wallHeight: 4.0, roofHeight: 2.2, front: 'door', back: 'door', aged: 0.5, agedSeed: 43, base: 0.35 }, m.stone);
    gh.rotation.y = Math.PI / 2; gh.position.set(gx, JP.low.y, zf); grp.add(gh); /* 构件的门开在长边（+x），转 90° 朝南对湖 */
  }
  // ---- 小莲庄：池塘（石驳岸）、桂花厅、池边小亭 ----
  {
    const P = JP.pond, wy = P.water;
    const edge = (cx: number, cz: number, w: number, d: number, dy = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, JP.low.y - wy + 1.4, d), m.rubble); b.position.set(cx, (JP.low.y + 0.1 + wy - 1.4) / 2 + dy, cz); wallUV(b.geometry, -1.6, 2.5); grp.add(b); };
    const t = 0.5;
    edge((P.x0 + P.x1) / 2, P.z0 + t / 2, P.x1 - P.x0 + 2 * t, t); edge((P.x0 + P.x1) / 2, P.z1 - t / 2, P.x1 - P.x0 + 2 * t, t);
    edge(P.x0 - t / 2, (P.z0 + P.z1) / 2, t, P.z0 - P.z1 - 0.02, -0.06); edge(P.x1 + t / 2, (P.z0 + P.z1) / 2, t, P.z0 - P.z1 - 0.02, -0.06);
    // 桂花厅：池北，面阔三间，正面落地格子门朝池
    const h = createHall({ width: 11, depth: 7, bays: 3, storeys: 1, storey1: 3.8, roofOver: 1.0, roofHeight: 2.4, lift: 0.8, front: 'lattice', back: 'window', plaque: '桂花廳', aged: 0.35, agedSeed: 44 });
    h.position.set((P.x0 + P.x1) / 2, JP.low.y + 0.45, P.z1 - 7); grp.add(h);
    const plinth = new THREE.Mesh(meterUV(new THREE.BoxGeometry(12.4, 0.5, 8.4), 3), m.slab); plinth.position.set((P.x0 + P.x1) / 2, JP.low.y + 0.2, P.z1 - 7); grp.add(plinth);
    // 池东一座方亭（平台伸进池里一点）
    const tH = createHall({ width: 3.6, depth: 3.6, bays: 1, storeys: 1, storey1: 3.0, roofOver: 0.9, roofHeight: 1.9, lift: 0.8, front: 'open', back: 'open', sides: 'open' });
    tH.position.set(P.x1 + 4, JP.low.y + 0.4, (P.z0 + P.z1) / 2); grp.add(tH);
    const tp = new THREE.Mesh(meterUV(new THREE.BoxGeometry(4.8, 0.45, 4.8), 3), m.slab); tp.position.set(P.x1 + 4, JP.low.y + 0.17, (P.z0 + P.z1) / 2); grp.add(tp);
  }
  // ---- 山上：第一级台地沿前沿一道回廊（"回廊环绕"），第二级台地坚匏主楼（两层，面湖）----
  {
    const cy = JP.t1.y, cz = JP.t1.z1 + 3;
    const cor = createCorridor({ path: [[X0 + 4, cz], [MX + 10, cz]], width: 2.2, height: 2.8, roofHeight: 1.2, bay: 3 }); cor.position.y = cy; grp.add(cor);
    const cor2 = createCorridor({ path: [[MX + 18, cz], [X1 - 4, cz]], width: 2.2, height: 2.8, roofHeight: 1.2, bay: 3 }); cor2.position.y = cy; grp.add(cor2);
    const main = createHall({ width: 20, depth: 10, bays: 5, storeys: 2, storey1: 4.0, storey2: 3.4, upperInset: 0.8, roofOver: 1.1, roofHeight: 2.8, lift: 0.9, front: 'lattice', back: 'wall', plaque: '堅匏別墅', aged: 0.35, agedSeed: 45 });
    main.position.set(MX, JP.t2.y + 0.5, (JP.t2.z0 + JP.t2.z1) / 2 + 1); grp.add(main);
    const pl = new THREE.Mesh(meterUV(new THREE.BoxGeometry(21.6, 0.6, 11.6), 3), m.slab); pl.position.set(MX, JP.t2.y + 0.24, (JP.t2.z0 + JP.t2.z1) / 2 + 1); grp.add(pl);
    // 第二级东头一座两层小楼（客房）
    const side = createHall({ width: 8, depth: 7, bays: 3, storeys: 2, storey1: 3.6, storey2: 3.0, upperInset: 0.6, roofOver: 0.9, roofHeight: 2.2, lift: 0.8, front: 'window', back: 'wall', aged: 0.35, agedSeed: 46 });
    side.position.set(X1 - 7, JP.t2.y + 0.5, (JP.t2.z0 + JP.t2.z1) / 2 + 2); grp.add(side);
    const pl2 = new THREE.Mesh(meterUV(new THREE.BoxGeometry(9.4, 0.6, 8.4), 3), m.slab); pl2.position.set(X1 - 7, JP.t2.y + 0.24, (JP.t2.z0 + JP.t2.z1) / 2 + 2); grp.add(pl2);
  }
  // ---- 沿湖石板路（1915 年北山的窄路）----
  {
    const road = new THREE.Mesh(meterUV(new THREE.BoxGeometry(X1 - X0 + 60, 0.2, JP.road.w), 3), m.slab); road.position.set(MX, JP.road.y + 0.06, JP.road.z); grp.add(road);
  }
  // ---- 花木：桂花（小莲庄、台地）、樟、松 ----
  {
    let s = 11; const r = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    const P = JP.pond;
    for (let i = 0; i < 14; i++) { const x = X0 + 4 + r() * (X1 - X0 - 8), z = JP.low.z0 - 3 - r() * 46; if (x > P.x0 - 2 && x < P.x1 + 8 && z < P.z0 + 2 && z > P.z1 - 12) continue; if (Math.abs(x - (MX + 14)) < 3) continue; grp.add(treeAt('shrub', 300 + i, 1.4 + r() * 0.5, x, z, G(x, z), '#4f6b3a')); } // 桂花（深绿小乔木，用 shrub 放大代）
    for (const [x, z, k] of [[X0 + 6, -170, 'big'], [X1 - 5, -168, 'broad'], [X0 + 8, -224, 'tall'], [MX + 4, -222, 'big'], [X1 - 6, -226, 'tall'], [P.x0 - 4, -110, 'broad']] as const) grp.add(treeAt(k, x * 3 + z, 1, x, z, G(x, z)));
  }
  grp.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  return grp;
}
