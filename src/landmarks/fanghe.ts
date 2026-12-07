import * as THREE from 'three';
import { createHall } from '../generators/hall';
import { createFlatBridge } from '../generators/flatBridge';
import { rubbleTexture, stoneSlabTexture, stairsGeo, treeAt, meterUV } from './siteKit';
import { wallUV } from '../generators/gardenWall';
import type { TreeShape } from '../generators/tree';
import { SHAPES } from '../generators/tree';

/**
 * 放鹤亭、林和靖墓、鹤冢（孤山东北麓，约 1915）。2026-12-04 设计稿，单独页面 design/fanghe.html，不进主地图。
 * 依据 docs/research/放鹤亭.md：1922 常盘大定、1931《亚细亚大观》两张照片——重檐歇山长方形敞亭、乱石台基、前沿石栏；
 * 林墓按 OSM node 13325617620（今天的位置），圆墓青石圈座 + 封土，碑朝北。九曲桥：照用户给的今天地图，沿孤山后山路（OSM way 62124956）在亭东北的湖边水面上折几折，1937 图上没有，年代待考。
 * 坐标是主地图世界坐标（断桥原点，x 东 z 南）；groundAt 给自然地形高。
 */
export const FANGHE = {
  pav: { x: -800, z: 569.5, w: 9.6, d: 6.4, plinth: 1.8 }, /* 12-04 用户：台阶和湖水要有间距（以后环孤山石径）→ 再往南挪，台阶脚到岸留约 4 米平地 */ // 亭心、面阔（东西）、进深（南北）、台高（湖那面）。1937 图推出约 z 552，主地图那里还是水（岸线约 z 557），往南挪到岸上 [推测]
  tomb: { x: -805, z: 580, r: 2.1 },
  crane: { x: -793, z: 576 }, // 鹤冢：墓东边 [推测]
  bay: { x: -700, z: 548 }, // 亭东边那个湖湾（今天曲桥的位置，约）
  // 九曲桥：今天孤山后山路在亭东北贴着岸走的那一段（OSM way 62124956：(−812.8, 561.8) → (−707.6, 555.8)），往湖里推 4 米，折成 9 段（12-04 用户给的地图）
  // 12-04 用户："是陆地上一个长的桥，曲折四次，然后一个直长的桥回到岸边，要 smooth 进入陆地"（照今天的地图）：
  // 岸上 A 起，往东折四次（五段短桥），到湖里 C，再一段直长桥往东北回到岸上 E；两头桥面顺坡落地
  zig: { a: [-786, 557] as [number, number], c: [-757, 545] as [number, number], e: [-724, 549] as [number, number], folds: 4, amp: 3.0, deck: 1.15 }, /* 桥面和亭前平地同高，桥头平着上岸 */ /* 起点在亭前平地东头，不压台阶 */
  path: { z0: 556.5, z1: 561.5, y: 1.2 }, // 亭前台阶脚到湖岸之间留一条平地（以后环孤山石径甬道）。12-04 用户：灰色长方形太假 → 抬到 1.2（贴图 1.1 以下算水边泥地），顺岸线、边缘渐变
};

/**
 * 设计地面：亭台一块削到台面下（台只在湖那面露出 1.1 米，照 1931 照片），墓台削平一块；四周 3 米顺坡接回。
 * H 是自然地形。主地图放的时候也用这个。
 */
/** 九曲桥的折线（世界坐标）：A → C 之间折 folds 次（folds + 1 段，左右交替偏 amp），C → E 一段直桥 */
export function zigPoints(): [number, number][] {
  const Z = FANGHE.zig, [ax, az] = Z.a, [cx, cz] = Z.c, L = Math.hypot(cx - ax, cz - az), ux = (cx - ax) / L, uz = (cz - az) / L, n = Z.folds + 1;
  const pts: [number, number][] = [[ax, az]];
  for (let i = 1; i < n; i++) { const t = i / n, side = (i % 2 ? 1 : -1) * Z.amp; pts.push([ax + (cx - ax) * t + uz * side, az + (cz - az) * t - ux * side]); }
  pts.push([cx, cz], [Z.e[0], Z.e[1]]);
  return pts;
}
let zigBoxC: [number, number, number, number] | null = null;
function zigBox(): [number, number, number, number] { if (!zigBoxC) { const P = zigPoints(); zigBoxC = [Math.min(...P.map((p) => p[0])), Math.min(...P.map((p) => p[1])), Math.max(...P.map((p) => p[0])), Math.max(...P.map((p) => p[1]))]; } return zigBoxC; }
function zigDist(x: number, z: number): { d: number; t: number } {
  const P = zigPoints(); let best = { d: 1e9, t: 0 }, acc = 0; const lens = P.slice(1).map((p, i) => Math.hypot(p[0] - P[i][0], p[1] - P[i][1])), tot = lens.reduce((a, b) => a + b, 0);
  for (let i = 0; i + 1 < P.length; i++) { const [ax, az] = P[i], [bx, bz] = P[i + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)), dd = Math.hypot(ax + dx * u - x, az + dz * u - z);
    if (dd < best.d) best = { d: dd, t: (acc + u * lens[i]) / tot }; acc += lens[i]; }
  return best;
}

export function fangheGround(H: (x: number, z: number) => number): { ground: (x: number, z: number) => number; top: number; padY: number } {
  const P = FANGHE.pav, T = FANGHE.tomb;
  const top = FANGHE.path.y + P.plinth; // 台面：前面石径平地 + 1.8
  const padY = Math.max(H(T.x, T.z - 3), top + 1.0);
  const cut = (h: number, x: number, z: number, cx: number, cz: number, hw: number, hd: number, y: number) => {
    const d = Math.hypot(Math.max(0, Math.abs(x - cx) - hw), Math.max(0, Math.abs(z - cz) - hd));
    if (d >= 3) return h;
    return Math.min(h, y + (h - y) * THREE.MathUtils.smoothstep(d, 0, 3));
  };
  const ground = (x: number, z: number) => {
    let h = H(x, z);
    h = cut(h, x, z, P.x, P.z, (P.w + 3.2) / 2, (P.d + 3.0) / 2, top - 0.1);
    h = cut(h, x, z, T.x, T.z - 0.6, 3.2, 4.2, padY - 0.05);
    // 九曲桥底下是水：桥线（两头 8 米除外）两边 3.5 米内挖到水下，再往外 4 米顺坡接回
    /* 离九曲桥线的外接框 ≥ 7 米：d ≥ 7，下面 t = 1，h 不变，跳过不算（2026-12-06 加载 Part IV 小步 3，结果逐位相同） */
    const zb = zigBox(); if (Math.max(zb[0] - x, 0, x - zb[2]) >= 7 || Math.max(zb[1] - z, 0, z - zb[3]) >= 7) { /* 远 */ } else {
    const d = zigDist(x, z);
    const w = Math.min(THREE.MathUtils.smoothstep(d.t, 0.05, 0.14), 1 - THREE.MathUtils.smoothstep(d.t, 0.9, 0.97)); // 两头不挖（桥头落在岸上）
    if (w > 0 && z < FANGHE.path.z0 - 0.5) { const t = THREE.MathUtils.smoothstep(d.d, 3.0, 7); h = Math.min(h, h + (-0.8 - h) * w * (1 - t)); } // 只挖石径平地以北（湖那边），不挖到台阶脚
    }
    const Z0 = FANGHE.zig;
    const S = FANGHE.path; // 亭前一条平地（石径位置）：亭两边各 16 米内（再 4 米渐变）、亭台前沿以北的岸上都垫平到 S.y，水边按原地形高低渐变（顺岸线，不是长方形）
    const wx = 1 - THREE.MathUtils.smoothstep(Math.abs(x - P.x), 16, 20), wz = 1 - THREE.MathUtils.smoothstep(z, P.z - P.d / 2 - 1.5, P.z - P.d / 2 + 1), wh = THREE.MathUtils.smoothstep(h, -0.5, 0.4);
    if (wx * wz * wh > 0) h = h + (S.y - h) * wx * wz * wh;
    for (const [hx, hz] of [Z0.a, Z0.e]) { const dd = Math.hypot(x - hx, z - hz); if (dd < 8) h = h + (Z0.deck - 0.02 - h) * (1 - THREE.MathUtils.smoothstep(dd, 3.5, 8)); } // 桥头四周地面垫平到桥面下 2 厘米（桥面平着搭上岸），再顺坡接回
    return h;
  };
  return { ground, top, padY };
}

export interface FangheCtx { groundAt: (x: number, z: number) => number; top: number; padY: number }

/** 轻度做旧（12-04 用户："稍微做旧一点点，色彩不变"）：白底上淡淡的斑驳和竖向雨痕，当贴图乘在原色上，最暗只压到 0.82，色相不变 */
function grimeTexture(seed = 3): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 256, 256);
  let s = seed; const r = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  for (let i = 0; i < 90; i++) { const x = r() * 256, y = r() * 256, rad = 6 + r() * 26, a = 0.04 + r() * 0.07; const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, `rgba(70,62,50,${a})`); gr.addColorStop(1, 'rgba(70,62,50,0)'); g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
  for (let i = 0; i < 40; i++) { const x = r() * 256, y = r() * 120, h = 40 + r() * 140, w = 1 + r() * 3; g.fillStyle = `rgba(60,55,45,${0.04 + r() * 0.06})`; g.fillRect(x, y, w, h); } // 雨痕
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

/** 浅色木板（12-04 用户："用浅色木色，现在太深了"）：横铺木板，24 块一张、板缝细，底色浅黄褐 */
function lightPlankTexture(): THREE.CanvasTexture {
  const W = 512, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!;
  let sd = 7; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const bw = W / 24;
  for (let k = 0; k < 24; k++) { const v = 178 + r() * 34; g.fillStyle = `rgb(${v},${Math.round(v * 0.84)},${Math.round(v * 0.64)})`; g.fillRect(k * bw, 0, bw, H); g.fillStyle = 'rgba(70,52,34,0.55)'; g.fillRect(k * bw, 0, 2, H); }
  for (let k = 0; k < 500; k++) { g.fillStyle = `rgba(90,68,45,${r() * 0.18})`; g.fillRect(r() * W, r() * H, 1, 4 + r() * 20); } // 木纹
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}

const M = () => {
  const grime = grimeTexture();
  const rub = rubbleTexture(); rub.wrapS = rub.wrapT = THREE.RepeatWrapping;
  const slab = stoneSlabTexture(11); slab.wrapS = slab.wrapT = THREE.RepeatWrapping;
  return {
    grime,
    rubble: new THREE.MeshStandardMaterial({ map: rub, color: '#8a857b', roughness: 1, userData: { envScale: 0.25 } }),
    slab: new THREE.MeshStandardMaterial({ map: slab, color: '#b9b5ac', roughness: 0.95, userData: { envScale: 0.15 } }),
    stone: new THREE.MeshStandardMaterial({ map: grime, color: '#8f8a80', roughness: 0.9, userData: { envScale: 0.25 } }),
    blue: new THREE.MeshStandardMaterial({ color: '#6f746f', roughness: 0.85, userData: { envScale: 0.25 } }), // 青石
    mound: new THREE.MeshStandardMaterial({ color: '#6f7a4a', roughness: 1, userData: { envScale: 0.2 } }),
    stele: new THREE.MeshStandardMaterial({ color: '#4a4a47', roughness: 0.7, userData: { envScale: 0.3 } }),
    earth: new THREE.MeshStandardMaterial({ color: '#8b7d63', roughness: 1, userData: { envScale: 0.15 } }),
  };
};

/** 一段石栏：方望柱 + 实心栏板（照 1922 照片亭前那道），从 a 到 b，底面高 y */
function railing(a: [number, number], b: [number, number], y: number, mat: THREE.Material, firstPost = true): THREE.Group {
  const g = new THREE.Group(), L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 1.8));
  const ang = Math.atan2(b[0] - a[0], b[1] - a[1]);
  for (let i = firstPost ? 0 : 1; i <= n; i++) { /* 转角那根望柱只做一次（两段石栏共用，不重叠，Z01） */
    const t = i / n, p = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.95, 0.22), mat);
    p.position.set(a[0] + (b[0] - a[0]) * t, y + 0.475, a[1] + (b[1] - a[1]) * t); g.add(p);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 6), mat); cap.position.set(p.position.x, y + 1.0, p.position.z); g.add(cap);
  }
  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.6, L - 0.24), mat); // 栏板比望柱窄，两头插进望柱
  panel.position.set((a[0] + b[0]) / 2, y + 0.35, (a[1] + b[1]) / 2); panel.rotation.y = ang; g.add(panel);
  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, L - 0.24), mat); // 扶手
  rail.position.set((a[0] + b[0]) / 2, y + 0.78, (a[1] + b[1]) / 2); rail.rotation.y = ang; g.add(rail);
  return g;
}

export function createFanghe(c: FangheCtx): THREE.Group {
  const G = c.groundAt, m = M(), grp = new THREE.Group(); grp.name = '放鹤亭';
  const P = FANGHE.pav;
  // ---- 亭台：z 往南为正，湖在北（−z）。后边（南、靠山）贴着坡，前边（北、湖）乱石挡土墙高出地面约 1.1 米 ----
  const top = c.top; // 台面高：前面露 1.1 米（后面的坡削低，见 fangheGround）
  const PW = P.w + 3.2, PD = P.d + 3.0; // 台比亭大一圈（照片里前沿留出一条走道）
  {
    const base = new THREE.Mesh(new THREE.BoxGeometry(PW, top + 3, PD), m.rubble); // 往下埋到地里
    base.position.set(P.x, (top - 3) / 2, P.z); wallUV(base.geometry, -1.6, 2.5); grp.add(base);
    const cap = new THREE.Mesh(meterUV(new THREE.BoxGeometry(PW + 0.2, 0.22, PD + 0.2), 3), m.slab); // 条石台面，比乱石墙每边出 10 厘米
    cap.position.set(P.x, top + 0.11 - 0.22 + 0.06, P.z); grp.add(cap);
  }
  const floor = top + 0.06; // 台面顶
  // 前沿（北）石栏：正中留 2.4 米口子接台阶
  const fz = P.z - PD / 2 + 0.25, x0 = P.x - PW / 2 + 0.25, x1 = P.x + PW / 2 - 0.25, gap = 1.3; // 前沿在北（−z）
  grp.add(railing([x0, fz], [P.x - gap, fz], floor, m.stone), railing([P.x + gap, fz], [x1, fz], floor, m.stone));
  grp.add(railing([x0, fz], [x0, P.z + PD / 2 - 0.6], floor, m.stone, false), railing([x1, fz], [x1, P.z + PD / 2 - 0.6], floor, m.stone, false));
  { // 台阶：北面正中下到湖边路（stairsGeo 往 +z 走下去，转 180° 朝北）
    /* 台阶脚按脚下实际地面（宽度两头和中间取最低）定，再往下埋 0.8：不悬空（12-04 用户：楼梯和地面有 gap） */
    const run0 = (Math.ceil((floor - 0.6) / 0.16) - 1) * 0.32, fz0 = P.z - PD / 2 - 0.1 - run0, lo = Math.min(...[-1.2, 0, 1.2].map((dx) => G(P.x + dx, fz0))), st = stairsGeo(2.4, floor, lo, 0.32, 0.16, 0.8);
    const s = new THREE.Mesh(st.geo, m.stone); s.rotation.y = Math.PI; s.position.set(P.x, 0, P.z - PD / 2 - 0.1); grp.add(s);
  }
  // ---- 亭：重檐歇山长方形敞亭（下檐一圈外柱 = 外廊，上檐压内圈柱）----
  {
    // v1 造型（单层 + 一圈外廊柱 = 重檐，柱子数目用户认可）；12-04 用户："抬高放鹤亭是对的……没有第二层" → 台 1.8 米、柱 4.4 米
    const h = createHall({ width: P.w - 2.4, depth: P.d - 2.4, bays: 3, storeys: 1, storey1: 4.4, veranda: 1.2, skirtOver: 1.1, roofOver: 1.0, roofHeight: 2.1, lift: 0.9,
      front: 'open', back: 'open', sides: 'open', plaque: '放鶴', woodColor: '#5a2a20' });
    h.traverse((o) => { /* 做旧：木作（柱、枋、栏杆、格子以外的平涂材质）乘一层斑驳，颜色不变 */
      if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial && !o.material.map) { o.material = o.material.clone(); o.material.map = m.grime; o.material.needsUpdate = true; }
    });
    h.position.set(P.x, floor, P.z); h.rotation.y = Math.PI; /* createHall 正面朝 +z（南），转 180° 匾朝北对湖 */
    grp.add(h);
    // 《舞鹤赋》碑：亭里正中，碑座 + 碑身
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 0.7), m.stone); seat.position.set(P.x, floor + 0.25, P.z + 0.4); grp.add(seat);
    const st = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.0, 0.24), m.stele); st.position.set(P.x, floor + 0.5 + 1.0, P.z + 0.4); grp.add(st);
  }
  // ---- 林和靖墓：圆墓，青石圈座 + 封土，碑朝北；墓前一小块石板地 ----
  {
    const T = FANGHE.tomb, gy = c.padY; // 墓台面；墓坐南朝北
    const pad = new THREE.Mesh(meterUV(new THREE.BoxGeometry(6.4, 1.2, 8.4), 3), m.slab); // 墓台：坡上削平一块
    pad.position.set(T.x, gy - 0.6 + 0.05, T.z - 0.6); grp.add(pad);
    const base = gy + 0.05;
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(T.r, T.r + 0.08, 0.85, 40, 1), m.blue); ring.position.set(T.x, base + 0.425, T.z); grp.add(ring);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(T.r + 0.1, T.r + 0.1, 0.1, 40), m.blue); cap.position.set(T.x, base + 0.9, T.z); grp.add(cap);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(T.r * 1.02, 40, 16, 0, Math.PI * 2, 0, Math.PI * 0.42), m.mound); // 封土
    dome.scale.y = 0.62; dome.position.set(T.x, base + 0.95 - T.r * 1.02 * 0.62 * Math.cos(Math.PI * 0.42), T.z); grp.add(dome);
    const sb = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.3, 0.5), m.stone); sb.position.set(T.x, base + 0.15, T.z - T.r - 0.55); grp.add(sb);
    const st = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.4, 0.16), m.stele); st.position.set(T.x, base + 0.3 + 0.7, T.z - T.r - 0.55); grp.add(st);
    const altar = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.45, 0.6), m.stone); altar.position.set(T.x, base + 0.225, T.z - T.r - 1.5); grp.add(altar);
    // 鹤冢：墓东边小土冢 + 小碑
    const C = FANGHE.crane, cy = G(C.x, C.z);
    const cm = new THREE.Mesh(new THREE.SphereGeometry(0.9, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), m.mound); cm.scale.y = 0.6; cm.position.set(C.x, cy - 0.05, C.z); grp.add(cm);
    const cs = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.8, 0.1), m.stele); cs.position.set(C.x, cy + 0.4, C.z + 1.1); grp.add(cs);
    // 亭到墓：亭台后沿（南）往南上坡的石阶，接墓台前沿
    const lo = floor, hi = gy + 0.05, zA = P.z + PD / 2, zB = T.z - 4.8, n = Math.max(2, Math.ceil((hi - lo) / 0.16));
    if (hi > lo + 0.2 && zB > zA + 0.5) {
      const st2 = stairsGeo(1.6, hi, lo, (zB - zA) / (n - 1), (hi - lo) / n, 0.6); // stairsGeo 从高往 +z 下：放在墓台前沿、转 180° 往北下到亭台
      const s2 = new THREE.Mesh(st2.geo, m.stone); s2.rotation.y = Math.PI; s2.position.set(T.x, 0, zB); grp.add(s2);
    }
  }
  // ---- 九曲桥：用构件库的石板曲桥（createFlatBridge，同小瀛洲九曲桥）。12-04 用户："曲折的地方是有折角的棱角的，是连着的，而不是连着圆墩子……当然没有栏杆"
  //      拐角桥面直接折角对接；两头 'land' 平着搭上岸（岸上地面垫到桥面高，见 fangheGround）；不要栏杆 ----
  {
    const Z = FANGHE.zig;
    // 12-04 用户："把折曲的桥改成木质桥，木板搭出来的。稍微有点矮的栏杆"；"用浅色木色，现在太深了" → 木板桥面（板 0.25 米、横着铺）、木桩墩、0.6 米矮木栏
    const plank = lightPlankTexture(); plank.repeat.set(1 / 3, 1); // 构件的桥面 uv 按 2 米一张，这张图 24 块板 → 每块约 0.25 米
    const deckMat = new THREE.MeshStandardMaterial({ map: plank, color: '#ffffff', roughness: 0.9, userData: { envScale: 0.15 } });
    const postMat = new THREE.MeshStandardMaterial({ map: m.grime, color: '#a8865e', roughness: 0.95, userData: { envScale: 0.15 } });
    const br = createFlatBridge({ path: zigPoints(), width: 1.8, deckY: Z.deck, span: 2.4, rail: 'wood', railHeight: 0.6, openEnds: 0.4, ends: { start: 'land', end: 'land' }, onLand: 0.4,
      landAt: (x, z) => { const h = G(x, z); return h > Z.deck - 0.25 ? h : null; } }, { deck: deckMat, pier: postMat });
    br.traverse((o) => { if (o instanceof THREE.Mesh && o.material !== deckMat && o.material !== postMat) o.material = postMat; }); /* 构件的木栏杆是浅灰漆色，换成和桥桩一样的旧木色 */
    br.name = '九曲桥'; grp.add(br);
    // 桥头石台：桥面搭上岸的地方，岸线处砌一块条石桥台（顶在桥面下 2 厘米），桥面下不再悬空（12-04 用户："这里建模还是不行"）
    for (const e of (br.userData.ends ?? []) as { kind: string; head?: { x: number; z: number; dx: number; dz: number; hw: number; y: number } }[]) {
      if (e.kind !== 'land' || !e.head) continue;
      const H0 = e.head, ab = new THREE.Mesh(new THREE.BoxGeometry(H0.hw * 2 + 0.5, H0.y + 1.2, 1.4), m.rubble); /* 木桥也用石砌桥台 */
      ab.position.set(H0.x - H0.dx * 0.5, (H0.y - 0.24 - 1.2) / 2, H0.z - H0.dz * 0.5); ab.rotation.y = Math.atan2(H0.dx, H0.dz); wallUV(ab.geometry, -1.6, 2.5); grp.add(ab);
    }
  }
  // ---- 梅林：亭四周、往墓的坡上一片矮梅（自定树形：矮、宽、枝干外伸）；后面几棵大树 ----
  {
    const MEI: TreeShape = { ...SHAPES.young, height: 3.6, crownCenter: 0.62, crownRadius: 1.9, crownSquash: 0.75, trunkRadius: 0.1, cards: 40, cardSize: 1.0, branches: 5 };
    (SHAPES as Record<string, TreeShape>).mei = MEI;
    let s = 7;
    const r = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    for (let i = 0; i < 46; i++) {
      const x = P.x - 40 + r() * 80, z = P.z - 10 + r() * 50;
      if (Math.abs(x - P.x) < PW / 2 + 2.5 && Math.abs(z - P.z) < PD / 2 + 5) continue; // 亭台和台阶前让开
      if (Math.hypot(x - FANGHE.tomb.x, z - FANGHE.tomb.z) < 6) continue;
      const y = G(x, z); if (y < 0.4) continue; // 水里不种
      grp.add(treeAt('mei' as keyof typeof SHAPES, 100 + i, 0.8 + r() * 0.4, x, z, y, '#7d9a5a'));
    }
    for (const [x, z, k] of [[-814, 566, 'big'], [-784, 568, 'big'], [-822, 592, 'tall'], [-770, 596, 'broad']] as const) grp.add(treeAt(k, x * 7 + z, 1, x, z, G(x, z)));
  }
  grp.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  return grp;
}
