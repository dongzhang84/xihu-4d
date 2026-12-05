import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { tileTexture } from '../generators/pavilion';
import { createGardenWall } from '../generators/gardenWall';
import { buildSpeciesTree, speciesLeafTexture, SPECIES, type Species } from '../generators/speciesTree';
import { barkMaterial, createLeafMaterial } from '../scene/vegetation';
import { pathTexture } from './jingciTemple';
import type { YueData, YueMats, yueGround } from './yuewang';

/**
 * 浙江图书馆孤山馆舍（白楼 1912、红楼 1906；2026-12-05 设计稿 design/zjlib.html，独立页面，不进主地图）。
 * 考据 docs/research/浙江图书馆孤山馆舍.md，数据 data/features/zjlib.json。地基用岳王庙那一套（yuewang.ts）。
 * 两栋西式楼，和别处的中式建筑不同，这里自己搭：
 *  - 白楼：白灰外墙、隅石、腰线、檐口，深色百叶窗带窗套窗楣；正中凸出门廊（四根圆柱、拱门、二层阳台、三角山花、旗杆）；两端凸出角楼（截顶孟莎顶、瓶饰）；主屋顶灰瓦四坡、顶上天窗（民国老照片 + 今天照片）。
 *  - 红楼：清水红砖，四面上下两层半圆拱券外廊，拱心石，砖壁柱上白色长圆线脚，两层间灰色石腰线，二层铁栏杆，红瓦低坡四坡顶（今天照片）。
 * 坐标：x = u（顺白楼正面朝东）、z = v（朝湖），y = 标高。每栋楼局部坐标正面朝 +z。
 */
interface WhiteP { name: string; c: [number, number]; w: number; d: number; h1: number; h2: number; pavW: number; pavOut: number; porch: { w: number; out: number }; winBay: number; flag: boolean }
interface RedP { name: string; c: [number, number]; w: number; d: number; h: number; bays: number; veranda: number }
export interface ZjlibData {
  white: WhiteP; red: RedP;
  gate: { c: [number, number]; w: number };
  paths: { pts: [number, number][]; w: number }[];
  trees: { kind: Species; c: [number, number]; h: number }[];
}

const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const plain = (g: THREE.BufferGeometry) => { const q = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') q.deleteAttribute(k); if (!q.getAttribute('uv')) q.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((q.getAttribute('position') as THREE.BufferAttribute).count * 2), 2)); return q; };
const merged = (gs: THREE.BufferGeometry[], m: THREE.Material, name: string) => Object.assign(new THREE.Mesh(mergeGeometries(gs.map(plain)), m), { name });

/** 抹灰墙面：白里带一点灰、雨痕 */
function stuccoTexture(base: string, seed = 5): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!;
  g.fillStyle = base; g.fillRect(0, 0, 256, 256);
  let s = seed; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '90,88,80' : '255,255,250'},${0.03 + r() * 0.05})`; g.fillRect(r() * 256, r() * 256, 2 + r() * 10, 2 + r() * 8); }
  for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(80,78,70,${0.03 + r() * 0.04})`; g.fillRect(r() * 256, r() * 80, 1 + r() * 3, 60 + r() * 160); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
/** 清水红砖：一米一张，15 皮，灰缝 */
function brickTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!;
  g.fillStyle = '#b9b2a6'; g.fillRect(0, 0, 256, 256);
  let s = 11; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const ch = 256 / 15, bw = 256 / 4;
  for (let row = 0; row < 15; row++) for (let k = -1; k < 5; k++) {
    const x = k * bw + (row % 2 ? bw / 2 : 0), y = row * ch, t = r();
    g.fillStyle = `rgb(${150 + t * 30},${62 + t * 18},${48 + t * 14})`; g.fillRect(x + 1.5, y + 1.5, bw - 3, ch - 3);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
/** 百叶窗：深红棕木百叶，上面一小块玻璃格 */
function shutterTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 64; c.height = 160; const g = c.getContext('2d')!;
  g.fillStyle = '#4a2018'; g.fillRect(0, 0, 64, 160);
  g.fillStyle = '#2b3236'; g.fillRect(6, 6, 52, 30); g.strokeStyle = '#5a271c'; g.lineWidth = 3; g.strokeRect(6, 6, 52, 30); g.beginPath(); g.moveTo(32, 6); g.lineTo(32, 36); g.moveTo(6, 21); g.lineTo(58, 21); g.stroke();
  for (let y = 44; y < 154; y += 5) { g.fillStyle = '#6a2e22'; g.fillRect(6, y, 25, 3); g.fillRect(33, y, 25, 3); }
  g.fillStyle = '#3a1812'; g.fillRect(30, 40, 4, 116);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** 双扇木门（上有扇形亮窗的另画） */
function doorTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d')!;
  g.fillStyle = '#3b2016'; g.fillRect(0, 0, 64, 128);
  g.strokeStyle = '#5a3020'; g.lineWidth = 3; for (const x of [4, 34]) { g.strokeRect(x, 6, 26, 50); g.strokeRect(x, 64, 26, 58); }
  g.fillStyle = '#2d3a40'; for (const x of [8, 38]) g.fillRect(x, 10, 18, 42);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** 四坡顶：外框 w×d，坡度 pitch（弧度），屋檐在 y0 */
function hipRoof(w: number, d: number, y0: number, pitch: number): THREE.BufferGeometry {
  const hw = w / 2, hd = d / 2, h = Math.min(hw, hd) * Math.tan(pitch), rl = Math.max(0, hw - hd), rd = Math.max(0, hd - hw);
  const A = [-hw, y0, hd], B = [hw, y0, hd], Cc = [hw, y0, -hd], Dd = [-hw, y0, -hd], R1 = [-rl, y0 + h, rd], R2 = [rl, y0 + h, rd], R3 = [rl, y0 + h, -rd], R4 = [-rl, y0 + h, -rd];
  const tri = (...p: number[][]) => p.flat();
  const pos = [...tri(A, B, R2), ...tri(A, R2, R1), ...tri(B, Cc, R3), ...tri(B, R3, R2), ...tri(Cc, Dd, R4), ...tri(Cc, R4, R3), ...tri(Dd, A, R1), ...tri(Dd, R1, R4)];
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const uv: number[] = []; for (let i = 0; i < pos.length; i += 3) uv.push(pos[i] / 1.2 + pos[i + 2] / 1.2, pos[i + 1] / 0.6); // 粗略：瓦垄方向不讲究
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
}
/** 截顶孟莎顶：底 b×b 在 y0，顶 t×t 高 h */
function mansard(b: number, t: number, y0: number, h: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(t / Math.SQRT2, b / Math.SQRT2, h, 4, 1, false, Math.PI / 4).translate(0, y0 + h / 2, 0);
  return g;
}

export function createWhiteHall(p: WhiteP): THREE.Group {
  const grp = new THREE.Group(); grp.name = p.name;
  const W = p.w, D = p.d, H = p.h1 + p.h2, hw = W / 2, hd = D / 2, PW = p.pavW, PO = p.pavOut;
  const stucco = new THREE.MeshStandardMaterial({ map: stuccoTexture('#dedad1'), roughness: 0.95, userData: { envScale: 0.35 } });
  const trim = new THREE.MeshStandardMaterial({ color: '#cfcac0', roughness: 0.9, userData: { envScale: 0.3 } }); // 隅石、腰线、窗套
  const shut = new THREE.MeshStandardMaterial({ map: shutterTexture(), roughness: 0.85, userData: { envScale: 0.2 } });
  const door = new THREE.MeshStandardMaterial({ map: doorTexture(), roughness: 0.85, userData: { envScale: 0.2 } });
  const tile = new THREE.MeshStandardMaterial({ map: tileTexture(), color: '#8c8c88', roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.25, roof: true } });
  const slate = new THREE.MeshStandardMaterial({ color: '#4a4c50', roughness: 0.8, userData: { envScale: 0.3, roof: true } });
  const walls: THREE.BufferGeometry[] = [], trims: THREE.BufferGeometry[] = [], wins: THREE.BufferGeometry[] = [], doors: THREE.BufferGeometry[] = [];
  // 主体、两端角楼（往前凸 PO）、门廊后面的墙
  walls.push(box(W - 2 * PW, H, D, 0, H / 2, 0));
  for (const s of [-1, 1]) walls.push(box(PW, H + 0.3, D + PO, s * (hw - PW / 2), (H + 0.3) / 2, PO / 2));
  // 隅石：角楼四角、主体后角，一高一低交替，凸出 5 厘米
  const quoins = (x: number, z: number, axis: 'x' | 'z') => { for (let y = 0.2, k = 0; y < H; y += 0.55, k++) { const l = k % 2 ? 0.6 : 0.9; trims.push(axis === 'x' ? box(l, 0.5, 0.1, x, y + 0.25, z) : box(0.1, 0.5, l, x, y + 0.25, z)); } };
  for (const s of [-1, 1]) {
    const xo = s * hw, xi = s * (hw - PW), zf = hd + PO;
    quoins(xo - s * 0.4, zf + 0.05, 'x'); quoins(xi + s * 0.4, zf + 0.05, 'x'); quoins(xo + s * 0.05, zf - 0.4, 'z'); quoins(xo + s * 0.05, -hd + 0.4, 'z');
  }
  // 腰线、檐口：一圈凸出
  for (const [y, h, o] of [[p.h1, 0.28, 0.12], [H + 0.15, 0.4, 0.3]] as const) {
    trims.push(box(W - 2 * PW + 0.02, h, 2 * o, 0, y, hd), box(W + 2 * o, h, 2 * o, 0, y, -hd));
    for (const s of [-1, 1]) { trims.push(box(PW + 2 * o, h, 2 * o, s * (hw - PW / 2), y, hd + PO), box(2 * o, h, D + PO + 2 * o, s * hw, y, PO / 2)); }
  }
  // 窗：百叶窗面（墙外 3 厘米）+ 窗套 + 窗楣
  const win = (x: number, y0: number, h: number, z: number, nz: number, rotY = 0) => {
    const g: THREE.BufferGeometry[] = [], t: THREE.BufferGeometry[] = [], w = 1.25;
    const pane = new THREE.PlaneGeometry(w, h); if (nz < 0) pane.rotateY(Math.PI); g.push(pane.translate(0, y0 + h / 2, nz * 0.03));
    t.push(box(w + 0.36, 0.14, 0.12, 0, y0 - 0.07, nz * 0.06), box(0.18, h, 0.1, -(w / 2 + 0.09), y0 + h / 2, nz * 0.05), box(0.18, h, 0.1, w / 2 + 0.09, y0 + h / 2, nz * 0.05), box(w + 0.6, 0.22, 0.2, 0, y0 + h + 0.18, nz * 0.1), box(0.3, 0.32, 0.22, 0, y0 + h + 0.05, nz * 0.11));
    for (const q of [...g, ...t]) { q.rotateY(rotY); q.translate(x, 0, z); }
    wins.push(...g); trims.push(...t);
  };
  const floorsY = [[0.9, 2.7], [p.h1 + 0.6, 2.5]] as const;
  for (const [y0, h] of floorsY) {
    for (const s of [-1, 1]) {
      win(s * (hw - PW / 2), y0, h, hd + PO, 1); // 角楼正面一扇
      for (let k = 0; k < 3; k++) win(s * (p.porch.w / 2 + 1.3 + k * ((hw - PW - p.porch.w / 2 - 2.0) / 2)), y0, h, hd, 1); // 两翼三扇
      for (let z = -hd + 2; z < hd; z += p.winBay) win(s * hw, y0, h, z, 1, s * Math.PI / 2); // 两山
    }
    for (let x = -hw + 2.2; x < hw - 1; x += p.winBay) win(x, y0, h, -hd, -1); // 背面
  }
  // 门廊：四根圆柱、柱础柱头，上面阳台平台和栏杆，后墙拱门（扇形亮窗）
  {
    const P = p.porch, zf = hd + P.out, cols: THREE.BufferGeometry[] = [];
    for (const x of [-P.w / 2 + 0.4, -P.w / 2 + 1.3, P.w / 2 - 1.3, P.w / 2 - 0.4]) {
      cols.push(new THREE.CylinderGeometry(0.24, 0.28, p.h1 - 0.5, 16).translate(x, (p.h1 - 0.5) / 2 + 0.25, zf - 0.45), box(0.7, 0.25, 0.7, x, 0.125, zf - 0.45), box(0.66, 0.25, 0.66, x, p.h1 - 0.12, zf - 0.45));
    }
    trims.push(...cols, box(P.w - 0.1, 0.35, P.out + 0.1, 0, p.h1 + 0.05, hd + P.out / 2)); // 阳台板（比门廊窄 10 厘米，端面不和墙垛外皮同平面）
    for (let x = -P.w / 2 + 0.2; x <= P.w / 2 - 0.2 + 1e-6; x += 0.3) trims.push(box(0.1, 0.8, 0.1, x, p.h1 + 0.6, zf - 0.1)); // 宝瓶栏杆（简化方柱）
    trims.push(box(P.w, 0.12, 0.2, 0, p.h1 + 1.05, zf - 0.1));
    for (const s of [-1, 1]) for (let z = hd + 0.27; z < zf - 0.2; z += 0.3) trims.push(box(0.1, 0.8, 0.1, s * (P.w / 2 - 0.1), p.h1 + 0.6, z)); // 错开 3 厘米：最前一根不和墙垛正面同平面
    // 门廊两侧墙垛（门廊凸出部分的墙，二层也凸出）
    for (const s of [-1, 1]) walls.push(box(0.9, H + 0.2, P.out, s * (P.w / 2 - 0.45), (H + 0.2) / 2, hd + P.out / 2 - 0.45));
    // 拱门：门扇 + 半圆亮窗（深色玻璃）+ 石门套
    const dw = 2.0, dh = 3.0;
    doors.push(new THREE.PlaneGeometry(dw, dh).translate(0, dh / 2 + 0.05, hd + 0.03));
    const fan = new THREE.CircleGeometry(dw / 2, 16, 0, Math.PI).translate(0, dh + 0.05, hd + 0.03);
    wins.push(fan);
    const arch = new THREE.Shape(); arch.absarc(0, 0, dw / 2 + 0.3, 0, Math.PI, false); arch.lineTo(-dw / 2, 0); arch.absarc(0, 0, dw / 2, Math.PI, 0, true); arch.lineTo(dw / 2 + 0.3, 0);
    trims.push(new THREE.ExtrudeGeometry(arch, { depth: 0.12, bevelEnabled: false }).translate(0, dh + 0.05, hd));
    for (const s of [-1, 1]) trims.push(box(0.3, dh, 0.12, s * (dw / 2 + 0.15), dh / 2 + 0.05, hd + 0.06));
    win(0, p.h1 + 0.6, 2.6, hd, 1); // 二层阳台门
    // 三角山花（门廊上，檐口之上）+ 旗杆
    const tri = new THREE.Shape([new THREE.Vector2(-P.w / 2 - 0.3, 0), new THREE.Vector2(P.w / 2 + 0.3, 0), new THREE.Vector2(0, 1.7)]);
    walls.push(new THREE.ExtrudeGeometry(tri, { depth: P.out + 0.4, bevelEnabled: false }).translate(0, H + 0.35, hd - 0.4));
    trims.push(new THREE.CylinderGeometry(0.45, 0.45, 0.1, 20).rotateX(Math.PI / 2).translate(0, H + 1.0, zf + 0.06)); // 山花里的圆饰
    if (p.flag) trims.push(new THREE.CylinderGeometry(0.05, 0.07, 7, 8).translate(0, H + 2.05 + 3.5, hd + P.out / 2));
  }
  grp.add(merged(walls, stucco, '白楼墙'), merged(trims, trim, '白楼线脚'), merged(wins, shut, '白楼百叶窗'), merged(doors, door, '白楼门'));
  // 屋顶：主体四坡（出檐 0.6，坡 22°），角楼孟莎顶（瓶饰），屋脊上天窗
  {
    const main = hipRoof(W - 2 * PW + 1.2, D + 1.2, H + 0.35, THREE.MathUtils.degToRad(22));
    grp.add(Object.assign(new THREE.Mesh(main, tile), { name: '白楼屋面' }));
    const ms: THREE.BufferGeometry[] = [], urns: THREE.BufferGeometry[] = [];
    for (const s of [-1, 1]) {
      const cx = s * (hw - PW / 2), cz = PO / 2, b = PW + 0.6;
      // 角楼进深比面阔大：拉成长方
      const g = mansard(b, b * 0.55, H + 0.45, 2.6).scale(1, 1, (D + PO + 0.6) / b).translate(cx, 0, cz);
      ms.push(g, box(b * 0.55, 0.2, (D + PO + 0.6) * 0.55, cx, H + 0.45 + 2.7, cz));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) urns.push(new THREE.CylinderGeometry(0.12, 0.2, 0.55, 10).translate(cx + sx * (PW / 2 + 0.1), H + 0.65, cz + sz * ((D + PO) / 2 + 0.1)), new THREE.SphereGeometry(0.18, 10, 8).translate(cx + sx * (PW / 2 + 0.1), H + 1.05, cz + sz * ((D + PO) / 2 + 0.1)));
    }
    grp.add(merged(ms, slate, '角楼孟莎顶'), merged(urns, trim, '瓶饰'));
    const sky = new THREE.Mesh(new THREE.BoxGeometry(7, 0.25, 4).translate(0, H + 0.35 + Math.min(W - 2 * PW, D) / 2 * Math.tan(THREE.MathUtils.degToRad(22)) - 0.6, 0), new THREE.MeshStandardMaterial({ color: '#7f9aa6', roughness: 0.2, metalness: 0.3, userData: { envScale: 0.6 } }));
    sky.name = '天窗'; grp.add(sky);
  }
  grp.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  return grp;
}

export function createRedHall(p: RedP): THREE.Group {
  const grp = new THREE.Group(); grp.name = p.name;
  const W = p.w, D = p.d, h = p.h, n = p.bays, V = p.veranda, t = 0.6;
  const brick = new THREE.MeshStandardMaterial({ map: brickTexture(), roughness: 0.9, userData: { envScale: 0.25 } });
  const stone = new THREE.MeshStandardMaterial({ color: '#8f8b84', roughness: 0.9, userData: { envScale: 0.3 } });
  const white = new THREE.MeshStandardMaterial({ color: '#d8d4ca', roughness: 0.9, userData: { envScale: 0.3 } });
  const inner = new THREE.MeshStandardMaterial({ color: '#8c8a84', roughness: 0.95, userData: { envScale: 0.3 } });
  const door = new THREE.MeshStandardMaterial({ map: doorTexture(), roughness: 0.85, userData: { envScale: 0.2 } });
  const iron = new THREE.MeshStandardMaterial({ color: '#1d1f1f', roughness: 0.6, metalness: 0.4, userData: { envScale: 0.3 } });
  const bricks: THREE.BufferGeometry[] = [], stones: THREE.BufferGeometry[] = [], whites: THREE.BufferGeometry[] = [], irons: THREE.BufferGeometry[] = [], doors: THREE.BufferGeometry[] = [];
  /** 一面拱券墙：长 L、高 h，n 个半圆拱（正中一跨宽一点），挤出厚 t，中心在原点、面朝 +z */
  const arcade = (L: number, y0: number, upper: boolean) => {
    const sh = new THREE.Shape([new THREE.Vector2(-L / 2, 0), new THREE.Vector2(L / 2, 0), new THREE.Vector2(L / 2, h), new THREE.Vector2(-L / 2, h)]);
    const bay = L / n, out: { x: number; r: number; spring: number }[] = [];
    for (let k = 0; k < n; k++) {
      const x = -L / 2 + bay * (k + 0.5), r = (k === Math.floor(n / 2) ? bay * 0.4 : bay * 0.32), spring = h - r - 0.55;
      const hole = new THREE.Path(); hole.moveTo(x - r, 0); hole.lineTo(x - r, spring); hole.absarc(x, spring, r, Math.PI, 0, true); hole.lineTo(x + r, 0); hole.lineTo(x - r, 0); sh.holes.push(hole);
      out.push({ x, r, spring });
    }
    const g = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false, curveSegments: 14 }).translate(0, y0, -t / 2);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i), uv.getY(i)); // 形状坐标就是米：一米一张砖
    const deco: THREE.BufferGeometry[] = [], wd: THREE.BufferGeometry[] = [], ir: THREE.BufferGeometry[] = [];
    for (let k = 0; k <= n; k++) { // 壁柱上白色长圆线脚、涡卷（简化成竖向长条 + 小圆）
      const x = -L / 2 + bay * k; if (k === 0 || k === n) continue;
      wd.push(box(0.26, h * 0.42, 0.05, x, y0 + h * 0.38, t / 2 + 0.03), new THREE.SphereGeometry(0.16, 10, 8).scale(1, 1.3, 0.4).translate(x, y0 + h * 0.75, t / 2 + 0.04));
    }
    for (const a of out) wd.push(box(0.3, 0.42, 0.1, a.x, y0 + a.spring + a.r + 0.12, t / 2 + 0.03)); // 拱心石
    if (upper) for (const a of out) { // 二层铁栏杆
      ir.push(box(2 * a.r, 0.06, 0.06, a.x, y0 + 1.0, 0), box(2 * a.r, 0.05, 0.05, a.x, y0 + 0.1, 0));
      for (let x = a.x - a.r + 0.12; x < a.x + a.r; x += 0.14) ir.push(box(0.025, 0.9, 0.025, x, y0 + 0.55, 0));
    }
    return { g, deco: wd, iron: ir, deco2: deco };
  };
  const sides = [
    { L: W, rot: 0, x: 0, z: D / 2 - t / 2 }, { L: W, rot: Math.PI, x: 0, z: -D / 2 + t / 2 },
    { L: D - 2 * t, rot: Math.PI / 2, x: W / 2 - t / 2, z: 0 }, { L: D - 2 * t, rot: -Math.PI / 2, x: -W / 2 + t / 2, z: 0 },
  ];
  for (const s of sides) for (const [y0, up] of [[-0.05, false], [h + 0.3, true]] as const) { // 底层往台基里埋 5 厘米、二层压进腰线 5 厘米（不和台基顶、腰线顶同平面）
    const a = arcade(s.L, y0, up);
    const tr = (q: THREE.BufferGeometry) => q.rotateY(s.rot).translate(s.x, 0, s.z);
    bricks.push(tr(a.g)); whites.push(...a.deco.map(tr)); irons.push(...a.iron.map(tr));
  }
  // 腰线、檐口（灰石）、女儿墙压顶
  for (const [y, hh, o] of [[h + 0.125, 0.45, 0.1], [2 * h + 0.48, 0.4, 0.2]] as const) stones.push(box(W + 2 * o, hh, D + 2 * o, 0, y, 0).scale(1, 1, 1));
  // 回廊里的楼板、内墙（灰）、门窗
  const IW = W - 2 * V, ID = D - 2 * V, HH = 2 * h + 0.35;
  stones.push(box(W - 2 * t, 0.25, D - 2 * t, 0, h + 0.2, 0));
  const core = box(IW, HH, ID, 0, HH / 2, 0);
  for (const [y0, dh] of [[0.1, 3.2], [h + 0.45, 3.0]] as const) for (const [rot, L, off] of [[0, IW, ID / 2], [Math.PI, IW, ID / 2], [Math.PI / 2, ID, IW / 2], [-Math.PI / 2, ID, IW / 2]] as const) {
    for (let k = 0; k < 3; k++) { const x = -L / 2 + (L / 3) * (k + 0.5); doors.push(new THREE.PlaneGeometry(1.4, dh).translate(x, y0 + dh / 2, off + 0.03).rotateY(rot)); }
  }
  grp.add(merged(bricks, brick, '红楼拱券'), merged(stones, stone, '红楼腰线檐口'), merged(whites, white, '红楼线脚'), merged(irons, iron, '红楼铁栏杆'), Object.assign(new THREE.Mesh(core, inner), { name: '红楼内墙' }), merged(doors, door, '红楼门窗'));
  // 红瓦低坡四坡顶，藏在檐口后面一点
  const roof = hipRoof(W - 0.6, D - 0.6, HH + 0.4, THREE.MathUtils.degToRad(17));
  grp.add(Object.assign(new THREE.Mesh(roof, new THREE.MeshStandardMaterial({ map: tileTexture(), color: '#b06a52', roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.25, roof: true } })), { name: '红楼屋面' }));
  grp.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  return grp;
}

export function createZjlib(D: YueData & ZjlibData, _M: YueMats, G0: ReturnType<typeof yueGround>, shown?: (u: number, v: number) => number): THREE.Group {
  // 院墙、大门、甬道、树按实际显示的地面放（主地图里门外一带被孤山公园门前削低过）；台基、楼按自己的地基
  const G = { ...G0, ground: shown ?? G0.ground };
  const grp = new THREE.Group(); grp.name = '浙江图书馆孤山馆舍';
  const baseTop = (name: string, c: [number, number]) => { const b = D.bases.find((q) => q.name === name); return G0.ground(c[0], c[1]) + (b ? b.h : 0); };
  const wh = createWhiteHall(D.white); wh.position.set(D.white.c[0], baseTop(D.white.name, D.white.c), D.white.c[1]); grp.add(wh);
  const rd = createRedHall(D.red); rd.position.set(D.red.c[0], baseTop(D.red.name, D.red.c), D.red.c[1]); grp.add(rd);
  D.walls.forEach((w, i) => { const wall = createGardenWall({ path: w.path, height: w.h, thick: 0.4, seed: 800 + i, color: '#dcd8ce', aged: 0.5, footAtMin: true }, (u, v) => G.ground(u, v)); wall.name = w.name; grp.add(wall); });
  // 大门：两根白色方门柱（顶上石墩）夹铁艺大门
  {
    const Gt = D.gate, [u, v] = Gt.c, y = G.ground(u, v), parts: THREE.BufferGeometry[] = [], iron: THREE.BufferGeometry[] = [];
    for (const s of [-1, 1]) parts.push(box(0.9, 3.4, 0.9, u + s * (Gt.w / 2 + 0.45), y + 1.7, v), box(1.05, 0.2, 1.05, u + s * (Gt.w / 2 + 0.45), y + 3.5, v), new THREE.CylinderGeometry(0.22, 0.32, 0.5, 8).translate(u + s * (Gt.w / 2 + 0.45), y + 3.85, v));
    for (let x = -Gt.w / 2 + 0.1; x <= Gt.w / 2 - 0.1 + 1e-6; x += 0.16) iron.push(box(0.03, 2.6, 0.03, u + x, y + 1.35, v));
    for (const yy of [0.25, 1.3, 2.6]) iron.push(box(Gt.w, 0.06, 0.05, u, y + yy, v)); // 底横档离地 22 厘米，不贴路面
    grp.add(merged(parts, new THREE.MeshStandardMaterial({ color: '#d6d2c8', roughness: 0.9, userData: { envScale: 0.35 } }), '大门柱'), merged(iron, new THREE.MeshStandardMaterial({ color: '#1f2a24', roughness: 0.6, metalness: 0.4, userData: { envScale: 0.3 } }), '铁艺大门'));
  }
  // 甬道：青石板
  {
    const tex = pathTexture(); tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    const mat = new THREE.MeshStandardMaterial({ map: tex, color: '#c4c8c8', roughness: 0.9, userData: { envScale: 0.15 } });
    D.paths.forEach((P, pi) => {
      if (P.pts.length > 3) { // 顺坡的长路：一条连续带子，每点贴地（不拆成一块块平板）
        const pos: number[] = [], uv: number[] = [], idx: number[] = []; let acc = 0;
        P.pts.forEach(([u, v], i) => {
          const [pu, pv] = P.pts[Math.max(0, i - 1)], [nu, nv] = P.pts[Math.min(P.pts.length - 1, i + 1)], L = Math.hypot(nu - pu, nv - pv) || 1, ox = -(nv - pv) / L * P.w / 2, oz = (nu - pu) / L * P.w / 2;
          if (i) acc += Math.hypot(u - P.pts[i - 1][0], v - P.pts[i - 1][1]);
          const y = G.ground(u, v) + 0.06 + pi * 0.02;
          pos.push(u - ox, y, v - oz, u + ox, y, v + oz); uv.push(0, acc / P.w, 1, acc / P.w);
          if (i) { const k = 2 * (i - 1); idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
        });
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
        if ((g.getAttribute('normal') as THREE.BufferAttribute).getY(0) < 0) { g.setIndex(idx.map((_, j) => idx[j - (j % 3) + [0, 2, 1][j % 3]])); g.computeVertexNormals(); }
        const m = new THREE.Mesh(g, mat); m.name = '甬道'; m.receiveShadow = true; grp.add(m);
        return;
      }
      for (let i = 0; i + 1 < P.pts.length; i++) {
      const [a, b] = P.pts[i], [c, d] = P.pts[i + 1], L = Math.hypot(c - a, d - b), y = G.ground((a + c) / 2, (b + d) / 2);
      const g = new THREE.BoxGeometry(P.w, 0.12, L); const uv = g.getAttribute('uv') as THREE.BufferAttribute; for (let k = 0; k < uv.count; k++) uv.setY(k, uv.getY(k) * L / P.w);
      const m = new THREE.Mesh(g, mat); m.position.set((a + c) / 2, y + 0.06 + pi * 0.02 + i * 0.004, (b + d) / 2); m.rotation.y = Math.atan2(c - a, d - b); m.name = '甬道'; m.receiveShadow = true; grp.add(m); // 每条路高 2 厘米错开，交接处不同平面
    } });
  }
  // 树
  {
    const bark = barkMaterial(), mats = new Map<string, THREE.Material>();
    D.trees.forEach((t, i) => {
      const [u, v] = t.c, y = G.ground(u, v), tree = new THREE.Group();
      if (!mats.has(t.kind)) mats.set(t.kind, createLeafMaterial(SPECIES[t.kind].tint, speciesLeafTexture(t.kind)));
      const { trunk, leaves } = buildSpeciesTree(t.kind, 5100 + i * 31, { height: t.h, detail: 'high' });
      tree.add(new THREE.Mesh(trunk, bark), new THREE.Mesh(leaves, mats.get(t.kind)!));
      tree.position.set(u, y - 0.1, v); tree.rotation.y = i * 2.1; tree.name = `树·${t.kind}`; grp.add(tree);
    });
  }
  grp.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  return grp;
}
