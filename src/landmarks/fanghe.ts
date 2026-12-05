import * as THREE from 'three';
import { createHall } from '../generators/hall';
import { rubbleTexture, stoneSlabTexture, stairsGeo, treeAt, meterUV } from './siteKit';
import { wallUV } from '../generators/gardenWall';
import type { TreeShape } from '../generators/tree';
import { SHAPES } from '../generators/tree';

/**
 * 放鹤亭、林和靖墓、鹤冢（孤山东北麓，约 1915）。2026-12-04 设计稿，单独页面 design/fanghe.html，不进主地图。
 * 依据 docs/research/放鹤亭.md：1922 常盘大定、1931《亚细亚大观》两张照片——重檐歇山长方形敞亭、乱石台基、前沿石栏；
 * 林墓按 OSM node 13325617620（今天的位置），圆墓青石圈座 + 封土，碑朝北。九曲桥：1937 图上没有，默认不做（?bridge=1 看今天那座）。
 * 坐标是主地图世界坐标（断桥原点，x 东 z 南）；groundAt 给自然地形高。
 */
export const FANGHE = {
  pav: { x: -800, z: 568, w: 9.6, d: 6.4, plinth: 1.8 }, // 亭心、面阔（东西）、进深（南北）、台高（湖那面）。1937 图推出约 z 552，主地图那里还是水（岸线约 z 557），往南挪到岸上 [推测]
  tomb: { x: -805, z: 580, r: 2.1 },
  crane: { x: -793, z: 576 }, // 鹤冢：墓东边 [推测]
  bay: { x: -700, z: 548 }, // 亭东边那个湖湾（今天曲桥的位置，约）
  pond: { x0: -811, x1: -789, z0: 551.5, z1: 557.5, top: 0.7 }, // 亭前（北）一道石岸的水，上架石板桥（西湖博物馆藏照片前景；12-04 用户："九曲桥……就是放鹤亭前的小桥"）[推测：形状、大小]
};

/**
 * 设计地面：亭台一块削到台面下（台只在湖那面露出 1.1 米，照 1931 照片），墓台削平一块；四周 3 米顺坡接回。
 * H 是自然地形。主地图放的时候也用这个。
 */
export function fangheGround(H: (x: number, z: number) => number): { ground: (x: number, z: number) => number; top: number; padY: number } {
  const P = FANGHE.pav, T = FANGHE.tomb;
  const top = H(P.x, P.z - P.d / 2 - 3) + P.plinth; // 台面：前面（北）地面 + 1.1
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
    const Q = FANGHE.pond; // 池里挖到水下，池岸外 2 米内地面不高过岸顶
    if (x > Q.x0 && x < Q.x1 && z > Q.z0 && z < Q.z1) return Math.min(h, -0.8);
    h = cut(h, x, z, (Q.x0 + Q.x1) / 2, (Q.z0 + Q.z1) / 2, (Q.x1 - Q.x0) / 2 + 0.6, (Q.z1 - Q.z0) / 2 + 0.6, Q.top - 0.06);
    return h;
  };
  return { ground, top, padY };
}

export interface FangheCtx { groundAt: (x: number, z: number) => number; top: number; padY: number; bridge?: boolean }

/** 轻度做旧（12-04 用户："稍微做旧一点点，色彩不变"）：白底上淡淡的斑驳和竖向雨痕，当贴图乘在原色上，最暗只压到 0.82，色相不变 */
function grimeTexture(seed = 3): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 256, 256);
  let s = seed; const r = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  for (let i = 0; i < 90; i++) { const x = r() * 256, y = r() * 256, rad = 6 + r() * 26, a = 0.04 + r() * 0.07; const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, `rgba(70,62,50,${a})`); gr.addColorStop(1, 'rgba(70,62,50,0)'); g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
  for (let i = 0; i < 40; i++) { const x = r() * 256, y = r() * 120, h = 40 + r() * 140, w = 1 + r() * 3; g.fillStyle = `rgba(60,55,45,${0.04 + r() * 0.06})`; g.fillRect(x, y, w, h); } // 雨痕
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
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
  // ---- 亭前石岸的水 + 石板桥：台阶下到桥头，过桥到湖边路 ----
  const Q = FANGHE.pond, bridgeY = Q.top + 0.32;
  {
    const wall = (cx: number, cz: number, w: number, d: number, dy = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, Q.top + 1.4, d), m.rubble); b.position.set(cx, (Q.top - 1.4) / 2, cz); wallUV(b.geometry, -1.6, 2.5); grp.add(b);
      const cp = new THREE.Mesh(meterUV(new THREE.BoxGeometry(w + 0.1, 0.18, d + 0.1), 3), m.slab); cp.position.set(cx, Q.top + 0.07 + dy, cz); grp.add(cp); }; // 压顶条石比墙每边出 5 厘米、高出墙顶 16 厘米
    const t = 0.6, mx = (Q.x0 + Q.x1) / 2, w = Q.x1 - Q.x0;
    wall(mx, Q.z0 - t / 2, w + 2 * t, t); wall(mx, Q.z1 + t / 2, w + 2 * t, t); // 北岸（兼湖边堤）、南岸
    wall(Q.x0 - t / 2, (Q.z0 + Q.z1) / 2, t, Q.z1 - Q.z0 - 0.02, -0.06); wall(Q.x1 + t / 2, (Q.z0 + Q.z1) / 2, t, Q.z1 - Q.z0 - 0.02, -0.06); /* 两头压顶低 6 厘米，转角不和南北岸压顶同面 */ // 东西两头，夹在南北岸之间（不和南北岸叠面：短 2 厘米）
    const L = Q.z1 - Q.z0 + 2 * t + 0.6;
    const deck = new THREE.Mesh(meterUV(new THREE.BoxGeometry(2.0, 0.24, L), 3), m.slab); deck.position.set(P.x, bridgeY - 0.12, (Q.z0 + Q.z1) / 2); grp.add(deck);
    const pier = new THREE.Mesh(new THREE.BoxGeometry(1.6, bridgeY + 1.2, 0.5), m.stone); pier.position.set(P.x, (bridgeY - 0.24 - 1.2) / 2 - 0.02, (Q.z0 + Q.z1) / 2); grp.add(pier);
    for (const sx of [-1, 1]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.4, L - 0.3), m.stone); r.position.set(P.x + sx * 0.88, bridgeY + 0.2, (Q.z0 + Q.z1) / 2); grp.add(r); } // 桥边矮栏
  }
  { // 台阶：亭台北沿正中下到桥头（stairsGeo 往 +z 走下去，转 180° 朝北）
    const zA = P.z - PD / 2, zB = Q.z1 + 0.9, n = Math.max(2, Math.ceil((floor - bridgeY) / 0.16)), st = stairsGeo(2.4, floor, bridgeY, Math.min(0.34, (zA - zB) / (n - 1)), (floor - bridgeY) / n, 0.5);
    const s = new THREE.Mesh(st.geo, m.stone); s.rotation.y = Math.PI; s.position.set(P.x, 0, zA - 0.1); grp.add(s);
  }
  // ---- 亭：重檐歇山长方形敞亭（下檐一圈外柱 = 外廊，上檐压内圈柱）----
  {
    // 12-04 用户："我记得放鹤亭有点高"（西湖博物馆藏照片）：上檐架在一段高的上层上，总高约为下层柱高的三倍 → 两层重檐（底层敞开，上层格子 + 平座栏杆）
    const h = createHall({ width: P.w, depth: P.d, bays: 3, storeys: 2, storey1: 3.4, storey2: 2.2, upperInset: 1.3, skirtOver: 1.2, roofOver: 1.0, roofHeight: 2.3, lift: 1.0,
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
  // ---- 九曲桥（今天的，1915 年很可能没有；?bridge=1 才放）----
  if (c.bridge) {
    const B = FANGHE.bay, segs = 9, len = 4.2, g2 = new THREE.Group();
    let x = B.x - 18, z = B.z, dir = 1;
    for (let i = 0; i < segs; i++) {
      const nx = x + 4, nz = z + dir * 1.6;
      const deck = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.25, len), m.stone);
      deck.position.set((x + nx) / 2, 0.9, (z + nz) / 2); deck.rotation.y = Math.atan2(nx - x, nz - z); g2.add(deck);
      const pier = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.4, 0.5), m.stone); pier.position.set(nx, -0.45, nz); g2.add(pier);
      x = nx; z = nz; dir = -dir;
    }
    grp.add(g2);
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
