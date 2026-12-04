import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hipGable } from './hall';
import { tileTexture } from './pavilion';
import { ageWalls } from './gardenWall';
import { tiledSlab, squareTileTexture } from './paving';

/**
 * 走马廊楼（中西合璧的两层别墅，2026-12-04 蒋庄 / 小万柳堂主楼起用）：
 * 两层白墙主体，四周（或指定几面）上下两层外廊，上层廊边一圈宝瓶栏杆、廊柱之间挂落，顶上一个单檐歇山小青瓦顶（不是厅堂构件的两层重檐）。
 * 窗是西式竖长窗配深色百叶窗扇（"样式颇染欧风"），正面当中一樘玻璃门。局部坐标：正面朝 +z，地面 y = 0（台基另算 plinth）。
 * 依据：杭州文广旅游局"主楼……小青瓦歇山顶，四周为走马廊"；《城市园林》"中西合璧的两层楼房，面阔三间，通面宽 15m，通进深 12m，单檐歇山顶，四周回栏挂落走马廊"。
 * 窗扇、栏杆样式、颜色 [推测]。
 */
export interface VerandaVillaParams {
  /** 主体（墙中到墙中）面阔、进深 */
  width: number;
  depth: number;
  bays: number;
  /** 底层、上层层高 */
  storey1: number;
  storey2: number;
  /** 外廊进深 */
  veranda: number;
  /** 哪几面有外廊（默认四面）：front +z、back −z、left −x、right +x */
  verandaSides?: ('front' | 'back' | 'left' | 'right')[];
  /** 歇山顶出檐、高、起翘 */
  roofOver: number;
  roofHeight: number;
  lift: number;
  /** 台基高 */
  plinth?: number;
  /** 背面也做台阶（12-04 蒋庄：月洞门那条路接主楼背面） */
  backSteps?: boolean;
  /** 正面当中开门；false = 正面也全是窗 */
  frontDoor?: boolean;
  wallColor?: string;
  woodColor?: string;
  /** 百叶窗扇颜色 */
  shutterColor?: string;
  /** 栏杆颜色（钢筋混凝土栏杆，灰白） */
  railColor?: string;
  aged?: number;
  agedSeed?: number;
}

const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return { c, g: c.getContext('2d')! }; };
const tex = (c: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };

/** 西式竖长窗：窗框、六格玻璃，两侧百叶窗扇打开贴墙 */
function windowTex(shutter: string, door = false): THREE.CanvasTexture {
  const { c, g } = canvas(256, 256);
  g.clearRect(0, 0, 256, 256);
  const W = 256, H = 256, sw = 52; // 两侧百叶各 52 像素
  // 百叶
  for (const x0 of [0, W - sw]) {
    g.fillStyle = shutter; g.fillRect(x0 + 2, 4, sw - 4, H - 8);
    g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 2;
    for (let y = 14; y < H - 10; y += 7) { g.beginPath(); g.moveTo(x0 + 7, y); g.lineTo(x0 + sw - 7, y); g.stroke(); }
    g.strokeRect(x0 + 4, 6, sw - 8, H - 12);
  }
  // 窗洞：深色玻璃 + 白色窗框
  const x1 = sw + 6, x2 = W - sw - 6;
  g.fillStyle = '#e8e3d6'; g.fillRect(x1, 4, x2 - x1, H - 8);
  g.fillStyle = '#26303a'; g.fillRect(x1 + 8, 12, x2 - x1 - 16, H - 24);
  const sky = g.createLinearGradient(0, 12, 0, H - 12); sky.addColorStop(0, 'rgba(150,170,185,.35)'); sky.addColorStop(1, 'rgba(40,50,60,0)');
  g.fillStyle = sky; g.fillRect(x1 + 8, 12, x2 - x1 - 16, H - 24);
  g.fillStyle = '#e8e3d6';
  const cx = (x1 + x2) / 2; g.fillRect(cx - 3, 12, 6, H - 24); // 中梃
  const rows = door ? 4 : 3;
  for (let k = 1; k < rows; k++) g.fillRect(x1 + 8, 12 + ((H - 24) * k) / rows - 2, x2 - x1 - 16, 4);
  if (door) { g.fillStyle = '#5a3a2a'; g.fillRect(x1 + 8, H - 12 - (H - 24) / 4, x2 - x1 - 16, (H - 24) / 4); g.fillStyle = '#e8e3d6'; g.fillRect(cx - 3, H - 12 - (H - 24) / 4, 6, (H - 24) / 4); }
  return tex(c);
}

/** 宝瓶栏杆（混凝土）：上下横档之间一排瓶形栏杆柱，空处透明 */
function balusterTex(col: string): THREE.CanvasTexture {
  const { c, g } = canvas(256, 128);
  g.clearRect(0, 0, 256, 128);
  g.fillStyle = col;
  const n = 8, w = 256 / n;
  for (let i = 0; i < n; i++) {
    const x = i * w + w / 2;
    g.beginPath();
    g.moveTo(x - 7, 118); g.lineTo(x - 9, 104); g.bezierCurveTo(x - 16, 88, x - 16, 70, x - 6, 52); g.bezierCurveTo(x - 4, 40, x - 9, 30, x - 8, 20); g.lineTo(x + 8, 20);
    g.bezierCurveTo(x + 9, 30, x + 4, 40, x + 6, 52); g.bezierCurveTo(x + 16, 70, x + 16, 88, x + 9, 104); g.lineTo(x + 7, 118); g.closePath(); g.fill();
  }
  g.fillRect(0, 0, 256, 20); g.fillRect(0, 116, 256, 12);
  g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 2; g.strokeRect(0, 1, 256, 18);
  return tex(c);
}

/** 挂落：廊柱之间额枋下一条木格子花边（四周框、里面万字纹），空处透明 */
function fretTex(col: string): THREE.CanvasTexture {
  const { c, g } = canvas(256, 64);
  g.clearRect(0, 0, 256, 64);
  g.strokeStyle = col; g.lineWidth = 5;
  g.strokeRect(3, 3, 250, 58);
  g.lineWidth = 4;
  for (let x = 3; x < 250; x += 32) {
    g.beginPath(); g.moveTo(x, 3); g.lineTo(x, 34); g.lineTo(x + 16, 34); g.lineTo(x + 16, 14); g.lineTo(x + 32, 14); g.stroke();
    g.beginPath(); g.moveTo(x + 8, 34); g.lineTo(x + 8, 61); g.stroke();
  }
  return tex(c);
}

export function createVerandaVilla(p: VerandaVillaParams): THREE.Group {
  const grp = new THREE.Group();
  const sides = new Set(p.verandaSides ?? ['front', 'back', 'left', 'right']);
  const v = p.veranda, hw = p.width / 2, hd = p.depth / 2, s1 = p.storey1, s2 = p.storey2, H = s1 + s2, PL = p.plinth ?? 0.45;
  // 外廊外沿
  const x0 = -hw - (sides.has('left') ? v : 0), x1 = hw + (sides.has('right') ? v : 0);
  const z0 = -hd - (sides.has('back') ? v : 0), z1 = hd + (sides.has('front') ? v : 0);
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;

  const white = new THREE.MeshStandardMaterial({ color: p.wallColor ?? '#d4cfc2', roughness: 0.95 });
  const wood = new THREE.MeshStandardMaterial({ color: p.woodColor ?? '#5a2c20', roughness: 0.85 });
  const rail = new THREE.MeshStandardMaterial({ color: p.railColor ?? '#bdb8ac', roughness: 0.9 });
  const stone = new THREE.MeshStandardMaterial({ color: '#77736b', roughness: 0.95 });
  const winMat = new THREE.MeshStandardMaterial({ map: windowTex(p.shutterColor ?? '#2f3b30'), roughness: 0.8, transparent: false });
  const doorMat = new THREE.MeshStandardMaterial({ map: windowTex(p.shutterColor ?? '#2f3b30', true), roughness: 0.8 });
  const balMat = new THREE.MeshStandardMaterial({ map: balusterTex(p.railColor ?? '#c4bfb3'), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9 });
  const fretMat = new THREE.MeshStandardMaterial({ map: fretTex(p.woodColor ?? '#5a2c20'), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85 });
  const box = (sx: number, sy: number, sz: number, x: number, y: number, z: number) => new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z);

  // ---- 台基、正面台阶 ----
  // 台基顶面比 PL 低 6 厘米，上面一层 6 厘米厚的方砖板（四边多出 5 厘米）——方砖面不贴在台基面上（踩坑 Z01：至少错开 5 厘米）
  const base: THREE.BufferGeometry[] = [box(x1 - x0 + 0.6, PL - 0.06 + 1.5, z1 - z0 + 0.6, cx, PL - 0.06 - (PL - 0.06 + 1.5) / 2, cz)];
  const nStep = Math.max(1, Math.round(PL / 0.15));
  for (let k = 0; k < nStep; k++) { const h = PL - (k + 1) * (PL / (nStep + 1)); base.push(box(3.2, h, 0.35, 0, h / 2, z1 + 0.3 + 0.35 * k + 0.175)); if (p.backSteps) base.push(box(3.2, h, 0.35, 0, h / 2, z0 - 0.3 - 0.35 * k - 0.175)); }
  grp.add(new THREE.Mesh(mergeGeometries(base), stone));
  // 台基面、外廊地面：方砖墁地（12-04 用户："地有点假"；廊下方砖是江南通行做法 [推测]）
  { const fl = tiledSlab(x1 - x0 + 0.7, z1 - z0 + 0.7, 0.06).translate(cx, PL - 0.03, cz);
    const m = new THREE.Mesh(fl, [new THREE.MeshStandardMaterial({ map: squareTileTexture(), roughness: 0.92 }), stone]); m.receiveShadow = true; grp.add(m); }

  // ---- 主体白墙（四面），墙顶伸进屋面下 ----
  const walls = new THREE.Mesh(mergeGeometries([
    box(p.width + 0.3, H + 0.3, 0.3, 0, PL + (H + 0.3) / 2, hd), box(p.width + 0.3, H + 0.3, 0.3, 0, PL + (H + 0.3) / 2, -hd),
    box(0.3, H + 0.3, p.depth - 0.3, hw, PL + (H + 0.3) / 2, 0), box(0.3, H + 0.3, p.depth - 0.3, -hw, PL + (H + 0.3) / 2, 0), // 两山墙夹在前后墙之间（原来伸进前后墙，墙角两个外表面重合会闪，Z01）
  ]), white);
  if (p.aged) ageWalls(walls, p.aged, p.agedSeed ?? 5);
  grp.add(walls);

  // ---- 窗、门：每面每间每层一樘（贴墙外 2 厘米） ----
  const faces: { n: [number, number]; len: number; off: number; bays: number; front?: boolean }[] = [
    { n: [0, 1], len: p.width, off: hd, bays: p.bays, front: true }, { n: [0, -1], len: p.width, off: hd, bays: p.bays },
    { n: [1, 0], len: p.depth, off: hw, bays: Math.max(1, Math.round(p.depth / (p.width / p.bays))) }, { n: [-1, 0], len: p.depth, off: hw, bays: Math.max(1, Math.round(p.depth / (p.width / p.bays))) },
  ];
  const winG: THREE.BufferGeometry[] = [], doorG: THREE.BufferGeometry[] = [];
  for (const f of faces) {
    const bw = f.len / f.bays, ang = Math.atan2(f.n[0], f.n[1]);
    for (let i = 0; i < f.bays; i++) {
      const u = -f.len / 2 + bw * (i + 0.5);
      for (const [yc, hgt, isDoor] of [[PL + s1 * 0.47, Math.min(2.4, s1 - 1.0), f.front && p.frontDoor !== false && i === Math.floor(f.bays / 2)], [PL + s1 + s2 * 0.5, Math.min(2.0, s2 - 1.0), false]] as [number, number, boolean][]) {
        const h = isDoor ? s1 - 0.6 : hgt, w = Math.min(bw * 0.78, isDoor ? 2.4 : 2.1);
        const g = new THREE.PlaneGeometry(w, h).rotateY(ang);
        const tx = f.n[0] * (f.off + 0.21) + (f.n[1] !== 0 ? f.n[1] * u : 0), tz = f.n[1] * (f.off + 0.21) + (f.n[0] !== 0 ? -f.n[0] * u : 0); // 墙外皮 off + 0.15，窗离墙 6 厘米（Z01）
        g.translate(tx, isDoor ? PL + h / 2 + 0.02 : yc, tz);
        (isDoor ? doorG : winG).push(g);
      }
    }
  }
  grp.add(new THREE.Mesh(mergeGeometries(winG), winMat));
  if (doorG.length) grp.add(new THREE.Mesh(mergeGeometries(doorG), doorMat));

  // ---- 外廊：楼板、廊柱、额枋、挂落、上层栏杆 ----
  const woods: THREE.BufferGeometry[] = [], slab: THREE.BufferGeometry[] = [], bals: THREE.BufferGeometry[] = [], frets: THREE.BufferGeometry[] = [];
  // 没外廊的一面，楼板、廊顶的边退到墙里（−0.08，不和山墙端面、墙面同平面，Z01）
  const ix0 = sides.has('left') ? x0 : -hw + 0.08, ix1 = sides.has('right') ? x1 : hw - 0.08, iz0 = sides.has('back') ? z0 : -hd + 0.08, iz1 = sides.has('front') ? z1 : hd - 0.08;
  slab.push(box(ix1 - ix0, 0.24, iz1 - iz0, (ix0 + ix1) / 2, PL + s1 + 0.0, (iz0 + iz1) / 2)); // 二层楼板（外廊处露边）
  // 外廊外沿四条边（只在有外廊的面）；柱子按开间距排
  const bwF = p.width / p.bays;
  const edges: { a: [number, number]; b: [number, number]; side: string }[] = [
    { a: [x0, z1], b: [x1, z1], side: 'front' }, { a: [x1, z0], b: [x0, z0], side: 'back' },
    { a: [x0, z0], b: [x0, z1], side: 'left' }, { a: [x1, z1], b: [x1, z0], side: 'right' },
  ];
  const postAt = new Set<string>();
  for (const e of edges) {
    if (!sides.has(e.side as 'front')) continue;
    const L = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]), n = Math.max(1, Math.round(L / bwF)), ang = Math.atan2(e.b[0] - e.a[0], e.b[1] - e.a[1]);
    for (let i = 0; i <= n; i++) {
      const x = e.a[0] + ((e.b[0] - e.a[0]) * i) / n, z = e.a[1] + ((e.b[1] - e.a[1]) * i) / n, key = `${x.toFixed(2)},${z.toFixed(2)}`;
      if (postAt.has(key)) continue; postAt.add(key);
      woods.push(new THREE.CylinderGeometry(0.13, 0.15, H, 10).translate(x, PL + H / 2, z));
    }
    const mx = (e.a[0] + e.b[0]) / 2, mz = (e.a[1] + e.b[1]) / 2;
    for (const yb of [PL + s1 - 0.18, PL + H - 0.18]) woods.push(box(0.22, 0.32, L + 0.24, 0, 0, 0).rotateY(ang).translate(mx, yb, mz)); // 额枋（两头各伸出转角 12 厘米：正好截在转角时端面和楼板侧面同平面，Z01）
    // 挂落：每层额枋下 0.45 米，每间一块（柱间留出柱宽）
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, len = L / n - 0.3;
      const px = e.a[0] + (e.b[0] - e.a[0]) * (t0 + t1) / 2, pz = e.a[1] + (e.b[1] - e.a[1]) * (t0 + t1) / 2;
      for (const yb of [PL + s1 - 0.34 - 0.22, PL + H - 0.34 - 0.22]) {
        const g = new THREE.PlaneGeometry(len, 0.44); const uv = g.getAttribute('uv') as THREE.BufferAttribute; for (let k = 0; k < uv.count; k++) uv.setX(k, uv.getX(k) * Math.max(1, Math.round(len / 1.6)));
        frets.push(g.rotateY(ang + Math.PI / 2).translate(px, yb, pz));
      }
      // 上层栏杆：楼板面上 0.95 米
      const bg = new THREE.PlaneGeometry(len, 0.92); const uv2 = bg.getAttribute('uv') as THREE.BufferAttribute; for (let k = 0; k < uv2.count; k++) uv2.setX(k, uv2.getX(k) * Math.max(1, Math.round(len / 1.4)));
      bals.push(bg.rotateY(ang + Math.PI / 2).translate(px, PL + s1 + 0.12 + 0.46, pz));
    }
    // 栏杆扶手（混凝土压顶）
    slab.push(box(0.16, 0.1, L, 0, 0, 0).rotateY(ang).translate(mx, PL + s1 + 0.12 + 0.95, mz));
  }
  grp.add(new THREE.Mesh(mergeGeometries(woods), wood));
  grp.add(new THREE.Mesh(mergeGeometries(slab), rail));
  if (bals.length) grp.add(new THREE.Mesh(mergeGeometries(bals), balMat));
  if (frets.length) grp.add(new THREE.Mesh(mergeGeometries(frets), fretMat));
  // 廊顶：二层楼板底、屋檐底之间的天花（外廊上空，暗色）
  const ceil = new THREE.Mesh(box(ix1 - ix0, 0.06, iz1 - iz0, (ix0 + ix1) / 2, PL + H + 0.02, (iz0 + iz1) / 2), new THREE.MeshStandardMaterial({ color: '#3a2a20', roughness: 1 }));
  grp.add(ceil);

  // ---- 单檐歇山顶 ----
  const tile = new THREE.MeshStandardMaterial({ map: tileTexture(), roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.25, roof: true } });
  const soffit = new THREE.MeshStandardMaterial({ color: '#1a120d', roughness: 0.95, side: THREE.DoubleSide, userData: { envScale: 0.3 } });
  const fascia = new THREE.MeshStandardMaterial({ color: '#121314', roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.3 } });
  const dark = new THREE.MeshStandardMaterial({ color: '#161718', roughness: 0.85, userData: { envScale: 0.25, roof: true } });
  const RW = (x1 - x0) / 2 + p.roofOver, RD = (z1 - z0) / 2 + p.roofOver;
  const hg = hipGable(RW, RD, p.roofHeight, p.lift);
  const roof = new THREE.Group();
  for (const [g, m] of [[hg.roof, tile], [hg.under, soffit], [hg.fascia, fascia]] as const) roof.add(new THREE.Mesh(g, m));
  roof.add(new THREE.Mesh(hg.gables, new THREE.MeshStandardMaterial({ color: '#2a1d16', roughness: 0.95, side: THREE.DoubleSide, userData: { envScale: 0.3, roof: true } })));
  const ridgeLen = RW + 0.4;
  roof.add(new THREE.Mesh(new THREE.BoxGeometry(ridgeLen, 0.3, 0.3).translate(0, p.roofHeight + 0.1, 0), dark));
  for (const s of [-1, 1]) { const k = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.7, 0.34), dark); k.position.set((s * ridgeLen) / 2, p.roofHeight + 0.35, 0); k.rotation.z = -s * 0.25; roof.add(k); }
  roof.position.set(cx, PL + H + 0.08, cz);
  grp.add(roof);

  grp.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  grp.userData.kind = '房屋';
  grp.userData.footprint = { x0, x1, z0, z1 };
  return grp;
}
