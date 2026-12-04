import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * 铺地（2026-12-04 蒋庄，用户："地有点假，你看看那时候是铺砖还是泥地？"）。
 * 江南园林通行做法（计成《园冶》"铺地"、清末苏杭园林）：厅堂、廊下方砖墁地；园路青砖侧砌、卵石花街；杂务院夯土。
 * 贴图都按 1 米 = 贴图坐标 1 来铺（RepeatWrapping），几何体的 UV 用米。花色、尺寸 [推测]。
 */
const rnd = (s: number) => { let x = s >>> 0 || 1; return () => ((x = (x * 1664525 + 1013904223) >>> 0) / 4294967296); };
function mk(w: number, h: number) { const c = document.createElement('canvas'); c.width = w; c.height = h; return { c, g: c.getContext('2d')! }; }
function done(c: HTMLCanvasElement, metres: number) {
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  t.repeat.set(1 / metres, 1 / metres); return t;
}
const grey = (r: () => number, base: number, spread: number, tint = 0) => { const v = Math.round(base + (r() - 0.5) * spread); return `rgb(${v - tint},${v},${v + tint})`; };

/** 方砖墁地：40 厘米见方的灰砖，砖缝深灰，砖面深浅不一、零星水渍 —— 一张贴图 1.6 米（4 × 4 块） */
export function squareTileTexture(): THREE.CanvasTexture {
  const { c, g } = mk(512, 512), r = rnd(91), n = 4, s = 512 / n;
  g.fillStyle = '#4a4844'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    g.fillStyle = grey(r, 112, 26, 2); g.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
    for (let k = 0; k < 14; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '40,42,38' : '150,148,140'},${0.05 + r() * 0.08})`; g.beginPath(); g.ellipse(i * s + r() * s, j * s + r() * s, 4 + r() * 18, 3 + r() * 12, r() * 3, 0, Math.PI * 2); g.fill(); }
    if (r() < 0.2) { g.strokeStyle = 'rgba(40,40,38,.5)'; g.lineWidth = 1; g.beginPath(); g.moveTo(i * s + r() * s, j * s + 2); g.lineTo(i * s + r() * s, j * s + s - 2); g.stroke(); } // 裂缝
  }
  return done(c, 1.6);
}

/** 青砖侧砌：砖立着砌，露出 6 × 24 厘米的窄面，一行行错缝 —— 一张贴图 1.2 米 */
export function sideBrickTexture(): THREE.CanvasTexture {
  const { c, g } = mk(512, 512), r = rnd(57), pxm = 512 / 1.2, bw = 0.24 * pxm, bh = 0.06 * pxm;
  g.fillStyle = '#3e403f'; g.fillRect(0, 0, 512, 512);
  for (let row = 0, y = 0; y < 512; row++, y += bh) {
    for (let x = (row % 2) * -bw / 2; x < 512; x += bw) {
      g.fillStyle = grey(r, 100, 30, -3); g.fillRect(x + 1.5, y + 1.5, bw - 3, bh - 3);
      if (r() < 0.25) { g.fillStyle = `rgba(70,90,60,${0.15 + r() * 0.2})`; g.fillRect(x + 1.5, y + bh - 4, bw - 3, 2.5); } // 砖缝里的青苔
    }
  }
  return done(c, 1.2);
}

/** 卵石花街：灰色衬底上铺满卵石，青瓦片立砌成菱形格 —— 一张贴图 1 米 */
export function pebbleTexture(): THREE.CanvasTexture {
  const { c, g } = mk(512, 512), r = rnd(23);
  g.fillStyle = '#5b5a55'; g.fillRect(0, 0, 512, 512);
  for (let k = 0; k < 1700; k++) {
    const x = r() * 512, y = r() * 512, a = 3 + r() * 5;
    const v = r() < 0.18 ? 190 + r() * 30 : 95 + r() * 50;
    g.fillStyle = `rgb(${v | 0},${(v - 3) | 0},${(v - 8) | 0})`; g.beginPath(); g.ellipse(x, y, a, a * (0.55 + r() * 0.3), r() * 3, 0, Math.PI * 2); g.fill();
  }
  g.strokeStyle = '#2b2c2d'; g.lineWidth = 6; // 瓦片菱形格（贴图首尾相接）
  for (let k = -2; k < 3; k++) { g.beginPath(); g.moveTo(k * 256, 0); g.lineTo(k * 256 + 512, 512); g.stroke(); g.beginPath(); g.moveTo(k * 256 + 512, 0); g.lineTo(k * 256, 512); g.stroke(); }
  return done(c, 1.0);
}

/** 沿折线铺一条带子（路面）：每 0.5 米一段，跟着地面高；UV 用米（横向从 −w/2 到 w/2）。edge > 0 时两边另出一圈立砖收边的几何（返回 edges） */
export function pavedRibbon(path: [number, number][], width: number, groundAt: (x: number, z: number) => number, lift = 0.03, edge = 0.12): { surface: THREE.BufferGeometry; edges: THREE.BufferGeometry | null } {
  const pts: [number, number][] = [];
  for (let i = 0; i + 1 < path.length; i++) { const [ax, az] = path[i], [bx, bz] = path[i + 1], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5)); for (let k = 0; k < n; k++) pts.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]); }
  pts.push(path[path.length - 1]);
  const nrm = (i: number): [number, number] => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
  const build = (o0: number, o1: number, dy: number) => {
    const pos: number[] = [], uv: number[] = [], idx: number[] = []; let s = 0;
    for (let i = 0; i < pts.length; i++) {
      if (i) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      const [nx, nz] = nrm(i);
      for (const o of [o0, o1]) { const x = pts[i][0] + nx * o, z = pts[i][1] + nz * o; pos.push(x, groundAt(x, z) + lift + dy, z); uv.push(o, s); }
      if (i) { const a = (i - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    // 法向朝上（顶点顺序可能朝下）：朝下就翻
    const n = g.getAttribute('normal'); if (n.count && n.getY(0) < 0) { const ix = g.getIndex()!; for (let k = 0; k < ix.count; k += 3) { const t = ix.getX(k + 1); ix.setX(k + 1, ix.getX(k + 2)); ix.setX(k + 2, t); } g.computeVertexNormals(); }
    return g;
  };
  const hw = width / 2;
  const surface = build(-hw + (edge > 0 ? edge : 0), hw - (edge > 0 ? edge : 0), 0);
  let edges: THREE.BufferGeometry | null = null;
  if (edge > 0) { edges = mergeGeometries([build(-hw, -hw + edge, 0.015), build(hw - edge, hw, 0.015)]); }
  return { surface, edges };
}

/** 多边形地坪（方砖、石板），水平，UV 用米 */
export function pavedPatch(poly: [number, number][], y: number): THREE.BufferGeometry {
  const sh = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2); g.translate(0, y, 0);
  const p = g.getAttribute('position'), uv: number[] = []; for (let k = 0; k < p.count; k++) uv.push(p.getX(k), p.getZ(k));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/**
 * 方砖板：一块 w × d、厚 t 的板，顶面贴方砖（材质 0），四周侧面和底面用材质 1（石）。UV 用米。中心在原点、顶面 y = t/2。
 * 用来代替"台基面上再贴一层方砖平面"——贴面只高几毫米会闪（踩坑 Z01），板有厚度、四边多出台基 5 厘米。
 */
export function tiledSlab(w: number, d: number, t: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, t, d);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute, pos = g.getAttribute('position');
  for (let k = 0; k < uv.count; k++) uv.setXY(k, pos.getX(k), pos.getZ(k));
  // BoxGeometry 的分组：+x −x +y −y +z −z，顶面（+y）是第 2 组
  g.clearGroups(); g.addGroup(0, 12, 1); g.addGroup(12, 6, 0); g.addGroup(18, 18, 1);
  return g;
}

