import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHall, liftedBand, type HallParams } from '../generators/hall';
import { tileTexture } from '../generators/pavilion';
import { createGardenWall } from '../generators/gardenWall';
import { createCorridor } from '../generators/corridor';
import { buildTree, SHAPES } from '../generators/tree';
import { buildSpeciesTree, speciesLeafTexture, SPECIES, type Species } from '../generators/speciesTree';
import { barkMaterial, createLeafMaterial } from '../scene/vegetation';
import { pathTexture } from './jingciTemple';
import type { YueData, YueMats, yueGround } from './yuewang';

/**
 * 孤山公园（清行宫遗址，民国初年辟为公园）和湖边“日月光華”牌坊，约 1915（2026-12-04 设计稿，design/gushanpark.html，独立页面，不进主地图）。
 * 考据 docs/research/孤山公园.md（用户给的正面照片、布里斯托 Ar01-012 侧面照片），数据 data/features/gushanpark.json。
 * 地基用岳王庙那一套（yuewang.ts）；这里做：牌坊、公园门屋（铁栅栏、“公园”匾）、两侧白墙和拱形小门、石狮、甬道、垂花门、奏事殿遗址的柱础、树。
 * 坐标：x = u（顺孤山路朝东）、z = v（朝湖），y = 标高（相对湖面）。
 */
export interface GushanParkData {
  pailou: { c: [number, number]; bays: [number, number, number]; plinth: [number, number]; post: number; sideEave: number; centerEave: number; plaque: string };
  gate: { name: string; c: [number, number]; hall: HallParams };
  sideGates: { c: [number, number] }[];
  lions: { c: [number, number] }[];
  chuihua: { name: string; c: [number, number]; hall: HallParams };
  /** 遗址台基上一排排柱础：二进后的奏事殿、四进楠木寝宫（12-04 用户：园里怎么就这么一点东西） */
  ruins: { base: string; cols: number; rows: number; spanU: number; spanV: number }[];
  /** 中轴甬道（奏事殿到寝宫约 3 米宽，皇帝专用道）分几段，台阶处断开 */
  axisPaths: { from: [number, number]; to: [number, number]; w: number }[];
  /** 垂花门两侧的抄手廊 */
  corridors: { name: string; path: [number, number][] }[];
  /** 五进：上孤山台阶尽头的石壁，刻“孤山”两大字（朱红正楷） */
  stoneWall: { c: [number, number]; w: number; h: number; t: number; text: string; size?: number };
  trees: { kind: Species | 'willow'; c: [number, number]; h: number }[];
}
const WALL = '#d8d3c7';
/** 石头贴图材质（砂岩块 deck.jpg，同桥面台阶）：牌坊石座、码头台阶（12-04 用户：石头没有明暗感，稍微做一点石头的感觉）。vertexColors：台阶立面压暗 */
let stoneTexMats: Record<string, THREE.MeshStandardMaterial> | null = null;
function stoneTex(): Record<string, THREE.MeshStandardMaterial> {
  if (stoneTexMats) return stoneTexMats;
  const L = new THREE.TextureLoader(), base = import.meta.env.BASE_URL;
  const map = L.load(`${base}textures/stone/deck.jpg`, (t) => { // 砂岩偏黄，转成青灰（同整体铺石）
    const im = t.image as HTMLImageElement, c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
    const g = c.getContext('2d')!; g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, c.width, c.height), p = d.data;
    for (let i = 0; i < p.length; i += 4) { const l = 0.3 * p[i] + 0.59 * p[i + 1] + 0.11 * p[i + 2]; p[i] = l * 0.97; p[i + 1] = l * 0.99; p[i + 2] = l; }
    g.putImageData(d, 0, 0); (t as THREE.Texture).source = new THREE.Source(c); t.needsUpdate = true; // 另建一份图片数据：同一张 deck.jpg 别处共用同一份（scene/sharedTextures.ts），直接换 t.image 会把别处也染成青灰（12-10 查出）
  }), nor = L.load(`${base}textures/stone/deck_nor.jpg`);
  for (const t of [map, nor]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; }
  map.colorSpace = THREE.SRGBColorSpace;
  const mk = (vc: boolean) => new THREE.MeshStandardMaterial({ map, normalMap: nor, normalScale: new THREE.Vector2(0.8, 0.8), color: '#d4d6d6', roughness: 0.92, vertexColors: vc, userData: { envScale: 0.25 } });
  return (stoneTexMats = { plain: mk(false), shaded: mk(true) });
}
/** 盒子拼起来的石头几何：按法线给世界向 UV（1.6 米一块贴图），立面、侧面压暗（vertexColors），踏面全亮 */
function stoneShade(g: THREE.BufferGeometry, riser = 0.62, side = 0.78): THREE.BufferGeometry {
  const q = g.index ? g.toNonIndexed() : g, p = q.getAttribute('position') as THREE.BufferAttribute, n = q.getAttribute('normal') as THREE.BufferAttribute;
  const uv = new Float32Array(p.count * 2), col = new Float32Array(p.count * 3), S = 1.6;
  for (let k = 0; k < p.count; k++) {
    const nx = Math.abs(n.getX(k)), ny = n.getY(k), nz = Math.abs(n.getZ(k));
    if (Math.abs(ny) > 0.7) { uv[2 * k] = p.getX(k) / S; uv[2 * k + 1] = p.getZ(k) / S; } else if (nx > nz) { uv[2 * k] = p.getZ(k) / S; uv[2 * k + 1] = p.getY(k) / S; } else { uv[2 * k] = p.getX(k) / S; uv[2 * k + 1] = p.getY(k) / S; }
    const c = ny > 0.7 ? 1 : ny < -0.7 ? 0.5 : nz >= nx ? riser : side;
    col.set([c, c, c], 3 * k);
  }
  q.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); q.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return q;
}
/** 地基里的台阶换成石头贴图、立面压暗（设计稿和主地图共用，createYueFoundation 之后调） */
export function stoneSteps(found: THREE.Object3D): void {
  found.traverse((o) => { if (o instanceof THREE.Mesh && o.name === '台阶') { o.geometry = stoneShade(o.geometry as THREE.BufferGeometry); o.material = stoneTex().shaded; } });
}
/** 合并前统一：去索引、只留位置和法线（屋面底、封檐板、方块、圆环的属性不一样，直接合会失败） */
const plain = (g: THREE.BufferGeometry) => { const q = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k); if (!q.getAttribute('normal')) q.computeVertexNormals(); return q; };

/** 横匾：浅灰底、深色字，从右往左（用户照片里牌坊的匾是浅底深字） */
function plaqueTexture(text: string): THREE.CanvasTexture {
  const chars = [...text], c = document.createElement('canvas'); c.width = 96 * chars.length + 40; c.height = 120;
  const g = c.getContext('2d')!;
  g.fillStyle = '#b9b4a8'; g.fillRect(0, 0, c.width, c.height); g.strokeStyle = '#4a4238'; g.lineWidth = 8; g.strokeRect(4, 4, c.width - 8, c.height - 8);
  g.fillStyle = '#2a2620'; g.font = '700 78px "Songti SC", "STSong", "Kaiti SC", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  chars.forEach((ch, i) => g.fillText(ch, c.width - 20 - 48 - 96 * i, 64));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
/** 匾两边的雕花小板：深底、浅色回纹 */
function scrollPanelTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 96; c.height = 96; const g = c.getContext('2d')!;
  g.fillStyle = '#3a332c'; g.fillRect(0, 0, 96, 96); g.strokeStyle = '#b9ae98'; g.lineWidth = 5;
  for (const s of [-1, 1]) { g.beginPath(); g.arc(48 + s * 18, 48, 14, 0, Math.PI * 1.6); g.stroke(); g.beginPath(); g.arc(48 + s * 18, 48, 6, 0, Math.PI * 1.6); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/**
 * 牌坊（用户照片：从湖上正对着拍）：四柱三间三楼木牌坊。四根木柱立在一人多高的方石座（夹杆石）上；两层额枋，中间一间高；
 * 三座翘角庑殿顶（中间高），檐下一排垂花斗拱；中间额枋上挂“日月光華”匾，两面一样，匾两边各一块雕花小板。原点 = 中心地面，面阔沿 x，正面 ±z。
 */
function createPailou(p: GushanParkData['pailou'], _stone: THREE.Material): THREE.Group {
  const grp = new THREE.Group(); grp.name = '牌坊';
  const wood = new THREE.MeshStandardMaterial({ color: '#3d2a22', roughness: 0.85, userData: { envScale: 0.3 } });
  const tile = new THREE.MeshStandardMaterial({ map: tileTexture(), color: '#8a8a86', roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.25, roof: true } });
  const dark = new THREE.MeshStandardMaterial({ color: '#1e1f20', roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.25, roof: true } });
  const [b0, b1, b2] = p.bays, W = b0 + b1 + b2, xs = [-W / 2, -b1 / 2, b1 / 2, W / 2], [pw, ph] = p.plinth, R = p.post / 2;
  const woods: THREE.BufferGeometry[] = [], stones: THREE.BufferGeometry[] = [], darks: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const inner = i === 1 || i === 2, top = inner ? p.centerEave : p.sideEave;
    stones.push(new THREE.BoxGeometry(pw, ph, pw).translate(xs[i], ph / 2, 0)); // 夹杆石
    stones.push(new THREE.CylinderGeometry(pw * 0.32, pw * 0.7, 0.25, 4, 1).rotateY(Math.PI / 4).translate(xs[i], ph + 0.12, 0)); // 石座顶收分
    woods.push(new THREE.CylinderGeometry(R, R * 1.05, top - 0.2, 12).translate(xs[i], (top - 0.2) / 2, 0)); // 木柱（下端插进石座）
  }
  // 额枋：边间两道（上下），中间一间两道、高一截；之间是花板（深色）
  const beam = (x0: number, x1: number, y: number, h: number) => woods.push(new THREE.BoxGeometry(x1 - x0, h, 0.3).translate((x0 + x1) / 2, y, 0));
  beam(xs[0], xs[1], p.sideEave - 1.15, 0.3); beam(xs[0], xs[1], p.sideEave - 0.35, 0.32);
  beam(xs[2], xs[3], p.sideEave - 1.15, 0.3); beam(xs[2], xs[3], p.sideEave - 0.35, 0.32);
  beam(xs[1], xs[2], p.centerEave - 1.6, 0.32); beam(xs[1], xs[2], p.centerEave - 0.35, 0.34);
  for (const [x0, x1, yb, yt] of [[xs[0], xs[1], p.sideEave - 0.98, p.sideEave - 0.53], [xs[2], xs[3], p.sideEave - 0.98, p.sideEave - 0.53]] as const) darks.push(new THREE.BoxGeometry(x1 - x0 - 0.1, yt - yb, 0.12).translate((x0 + x1) / 2, (yb + yt) / 2, 0));
  // 垂花：檐下一排短木（斗拱、垂柱的简化），两面
  const brackets = (x0: number, x1: number, y: number) => { const n = Math.max(3, Math.round((x1 - x0) / 0.55)); for (let k = 0; k <= n; k++) for (const s of [-1, 1]) woods.push(new THREE.BoxGeometry(0.16, 0.34, 0.5).translate(x0 + ((x1 - x0) * k) / n, y, s * 0.3)); };
  brackets(xs[0], xs[1], p.sideEave - 0.08); brackets(xs[2], xs[3], p.sideEave - 0.08); brackets(xs[1], xs[2], p.centerEave - 0.08);
  // 屋顶：三座翘角庑殿顶（中间高），瓦面 + 底面 + 封檐板 + 正脊 + 两头卷起的吻
  const roof = (cx: number, hw: number, y0: number, rise: number, over = 1.25) => {
    const band = liftedBand(hw + over, 1.35, y0, hw * 0.55, 0.1, y0 + rise, 0.55, 0.2); // 出檐大、四角翘得高（用户照片里瓦顶又大又厚）
    for (const g of [band.top]) grp.add(Object.assign(new THREE.Mesh(g.translate(cx, 0, 0), tile), { name: '牌坊瓦面' }));
    darks.push(band.under.translate(cx, 0, 0), band.fascia.translate(cx, 0, 0));
    darks.push(new THREE.BoxGeometry(hw * 1.1 + 0.3, 0.34, 0.3).translate(cx, y0 + rise + 0.14, 0)); // 正脊
    for (const s of [-1, 1]) darks.push(new THREE.TorusGeometry(0.26, 0.08, 6, 12, Math.PI * 1.4).rotateY(Math.PI / 2).translate(cx + s * (hw * 0.55 + 0.2), y0 + rise + 0.6, 0)); // 吻（卷起，照片里很显眼）
  };
  // 两边的屋顶低一截，里边只到中柱（用户照片：边楼收在中柱上，不挡中间的匾）：中心往外挪，出檐 0.9
  { const sh = 0.75, o = 0.9; roof((xs[0] + xs[1]) / 2 - sh, b0 / 2, p.sideEave + 0.05, 1.05, o); roof((xs[2] + xs[3]) / 2 + sh, b2 / 2, p.sideEave + 0.05, 1.05, o); }
  roof(0, b1 / 2 + 0.3, p.centerEave + 0.05, 1.4);
  grp.add(Object.assign(new THREE.Mesh(mergeGeometries(woods), wood), { name: '牌坊木作' }), Object.assign(new THREE.Mesh(stoneShade(mergeGeometries(stones), 0.86, 0.8), stoneTex().shaded), { name: '夹杆石' }), Object.assign(new THREE.Mesh(mergeGeometries(darks.map(plain)), dark), { name: '牌坊暗部' }));
  // 匾：中间一间上下额枋之间，两面都挂（离额枋面 6 厘米），两边雕花小板
  const ph2 = 0.85, pw2 = Math.min(2.6, b1 - 1.4), py = (p.centerEave - 1.6 + p.centerEave - 0.35) / 2;
  const plaqueMat = new THREE.MeshStandardMaterial({ map: plaqueTexture(p.plaque), roughness: 0.8, userData: { envScale: 0.3 } }), panelMat = new THREE.MeshStandardMaterial({ map: scrollPanelTexture(), roughness: 0.8, userData: { envScale: 0.3 } });
  for (const s of [-1, 1]) {
    const pl = new THREE.Mesh(new THREE.BoxGeometry(pw2, ph2, 0.08), plaqueMat); pl.position.set(0, py, s * 0.22); grp.add(pl);
    for (const k of [-1, 1]) { const pn = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.62, 0.06), panelMat); pn.position.set(k * (pw2 / 2 + 0.45), py, s * 0.2); grp.add(pn); }
  }
  grp.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  return grp;
}

/** 拱形小门（用户照片：门屋两侧白墙上各一个，门上一个小瓦罩）：白墙一段开圆拱门洞，门洞里两扇关着的木门，上面单坡小瓦顶。原点 = 墙中线地面，墙沿 x */
function sideGate(stone: THREE.Material): THREE.Group {
  const grp = new THREE.Group(), w = 3.0, h = 3.6, t = 0.5, r = 0.75, dh = 1.6;
  const sh = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(w / 2, h), new THREE.Vector2(-w / 2, h)]);
  const hole = new THREE.Path(); hole.moveTo(-r, 0); hole.lineTo(-r, dh); hole.absarc(0, dh, r, Math.PI, 0, true); hole.lineTo(r, 0); hole.lineTo(-r, 0); sh.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false, curveSegments: 16 }).translate(0, 0, -t / 2);
  grp.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: WALL, roughness: 0.95, userData: { envScale: 0.4 } })));
  const ring = new THREE.Shape(); ring.absarc(0, dh, r + 0.12, 0, Math.PI, false); ring.lineTo(-r, dh); ring.absarc(0, dh, r, Math.PI, 0, true); ring.lineTo(r + 0.12, dh);
  grp.add(new THREE.Mesh(new THREE.ExtrudeGeometry(ring, { depth: t + 0.06, bevelEnabled: false }).translate(0, 0, -(t + 0.06) / 2), stone));
  grp.add(new THREE.Mesh(new THREE.BoxGeometry(2 * r, dh + r * 0.6, 0.08), new THREE.MeshStandardMaterial({ color: '#2f2620', roughness: 0.9 })).translateY((dh + r * 0.6) / 2).translateZ(-0.14)); // 门扇（关着）：往院里退 0.14，不和院墙门洞自带的门扇叠在同一平面
  const tile = new THREE.MeshStandardMaterial({ map: tileTexture(), color: '#8a8a86', roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.25, roof: true } });
  const band = liftedBand(w / 2 + 0.35, t / 2 + 0.55, h, w / 2 - 0.2, 0.05, h + 0.55, 0.22, 0.12);
  grp.add(new THREE.Mesh(band.top, tile), new THREE.Mesh(mergeGeometries([band.under, band.fascia, new THREE.BoxGeometry(w - 0.2, 0.16, 0.16).translate(0, h + 0.6, 0)].map(plain)), new THREE.MeshStandardMaterial({ color: '#1e1f20', roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.25 } })));
  return grp;
}

export function createGushanPark(D: YueData & GushanParkData, M: YueMats, G: ReturnType<typeof yueGround>): THREE.Group {
  const grp = new THREE.Group(); grp.name = '孤山公园';
  const baseTop = (name: string, c: [number, number]) => { const b = D.bases.find((q) => q.name === name); return G.ground(c[0], c[1]) + (b ? b.h : 0); };

  // ---- 院墙（白墙）；前墙墙面一格格方框（用户照片）----
  D.walls.forEach((w, i) => {
    const wall = createGardenWall({ path: w.path, height: w.h, thick: 0.42, seed: 300 + i, color: WALL, aged: 0.5, footAtMin: true, gates: (w.gates as unknown as [[number, number], [number, number], (1 | -1)?][] | undefined)?.map(([a, b, o]) => ({ a, b, open: o })) }, (u, v) => G.ground(u, v));
    wall.name = w.name; grp.add(wall);
  });
  {
    const frames: THREE.BufferGeometry[] = [];
    for (const w of D.walls) for (let si = 0; si + 1 < w.path.length; si++) { // 前墙那几段（v = −12.6 的段）
      const [[a, b], [c, d]] = [w.path[si], w.path[si + 1]]; if (b !== -12.6 || d !== -12.6) continue;
      const x0 = Math.min(a, c), x1 = Math.max(a, c), y = G.ground((x0 + x1) / 2, b);
      for (let x = x0 + 1.6; x < x1 - 1.2; x += 3.2) {
        if (w.gates?.some(([[ga], [gc]]) => x > Math.min(ga, gc) - 1.8 && x < Math.max(ga, gc) + 1.8)) continue;
        for (const s of [-1, 1]) for (const [dx, dy, fw, fh] of [[0, 0.7, 2.4, 0.08], [0, 2.7, 2.4, 0.08], [-1.16, 1.7, 0.08, 2.08], [1.16, 1.7, 0.08, 2.08]] as const)
          frames.push(new THREE.BoxGeometry(fw, fh, 0.04).translate(x + dx, y + dy, b + s * 0.25)); // 离墙面 2 厘米（原来 0.23 背面正好贴在墙面上，叠面 543 对）
      }
    }
    if (frames.length) grp.add(Object.assign(new THREE.Mesh(mergeGeometries(frames), new THREE.MeshStandardMaterial({ color: '#9a958a', roughness: 0.95, userData: { envScale: 0.3 } })), { name: '墙面方框' }));
  }

  // ---- 公园门屋：正面敞开、前面一排铁栅栏，匾“公园”（hall 自带匾，从右往左）----
  {
    const h = D.gate, o = createHall({ ...h.hall, wallColor: WALL });
    const bars: THREE.BufferGeometry[] = [], hw = h.hall.width / 2 - 0.3, z = h.hall.depth / 2 + 0.05;
    for (let x = -hw; x <= hw + 1e-6; x += 0.16) bars.push(new THREE.BoxGeometry(0.03, 1.5, 0.03).translate(x, 0.75, z));
    for (const y of [0.12, 1.42]) bars.push(new THREE.BoxGeometry(hw * 2, 0.06, 0.05).translate(0, y, z));
    o.add(Object.assign(new THREE.Mesh(mergeGeometries(bars), new THREE.MeshStandardMaterial({ color: '#1c1c1c', roughness: 0.6, metalness: 0.4, userData: { envScale: 0.3 } })), { name: '铁栅栏' }));
    o.position.set(h.c[0], baseTop(h.name, h.c), h.c[1]); o.name = h.name; grp.add(o);
  }
  // ---- 两侧拱形小门 ----
  for (const s of D.sideGates) { const o = sideGate(M.stone); o.position.set(s.c[0], G.ground(s.c[0], s.c[1] + 1) - 0.02, s.c[1]); o.name = '拱形小门'; grp.add(o); }
  // ---- 石狮一对（须弥座 + 蹲坐的身子、头、鬃毛，同岳王庙）----
  {
    const parts: THREE.BufferGeometry[] = [];
    for (const l of D.lions) {
      const y = G.ground(l.c[0], l.c[1]), [u, v] = l.c;
      parts.push(new THREE.BoxGeometry(1.0, 0.8, 1.4).translate(u, y + 0.4, v));
      parts.push(new THREE.SphereGeometry(0.5, 12, 10).scale(0.9, 1.25, 1.0).translate(u, y + 1.4, v - 0.08));
      parts.push(new THREE.SphereGeometry(0.44, 12, 10).translate(u, y + 2.1, v + 0.1));
      parts.push(new THREE.SphereGeometry(0.31, 12, 10).scale(1, 0.9, 1.1).translate(u, y + 2.06, v + 0.38));
      for (const k of [-1, 1]) parts.push(new THREE.CylinderGeometry(0.12, 0.14, 0.8, 8).translate(u + k * 0.25, y + 1.2, v + 0.4));
    }
    grp.add(Object.assign(new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ color: '#77736a', roughness: 0.95, userData: { envScale: 0.25 } })), { name: '石狮' }));
  }
  // ---- 牌坊 ----
  { const p = D.pailou, o = createPailou(p, M.stone); o.position.set(p.c[0], G.ground(p.c[0], p.c[1]) + 0.05, p.c[1]); grp.add(o); }
  // ---- 垂花门 ----
  { const h = D.chuihua, o = createHall({ ...h.hall, wallColor: WALL }); o.position.set(h.c[0], baseTop(h.name, h.c), h.c[1]); o.name = h.name; grp.add(o); }
  // ---- 奏事殿遗址：台基上一排排柱础 ----
  {
    const parts: THREE.BufferGeometry[] = [];
    for (const R of D.ruins) { const b = D.bases.find((q) => q.name === R.base)!, y = G.ground(b.c[0], b.c[1]) + b.h;
    for (let i = 0; i < R.cols; i++) for (let j = 0; j < R.rows; j++) {
      const u = b.c[0] - R.spanU / 2 + (R.spanU * i) / (R.cols - 1), v = b.c[1] - R.spanV / 2 + (R.spanV * j) / (R.rows - 1);
      parts.push(new THREE.CylinderGeometry(0.42, 0.5, 0.28, 16).translate(u, y + 0.14, v), new THREE.BoxGeometry(1.0, 0.08, 1.0).translate(u, y + 0.04 + 0.02, v));
    } }
    grp.add(Object.assign(new THREE.Mesh(mergeGeometries(parts.map(plain)), M.stone), { name: '遗址柱础' }));
  }
  // ---- 甬道：青石板（同岳王庙、俞楼中轴路），顶面比泥地高 5 厘米 ----
  for (const P of D.axisPaths) {
    const [a, b] = P.from, [c, d] = P.to, L = Math.hypot(c - a, d - b), y = G.ground((a + c) / 2, (b + d) / 2);
    const tex = pathTexture(); tex.repeat.set(1, L / P.w);
    const m = new THREE.Mesh(new THREE.BoxGeometry(P.w, 0.12, L), new THREE.MeshStandardMaterial({ map: tex, color: '#b4b8b8', roughness: 0.9, userData: { envScale: 0.15 } }));
    m.position.set((a + c) / 2, y + 0.04, (b + d) / 2); m.rotation.y = Math.atan2(c - a, d - b); m.name = '甬道'; grp.add(m);
  }
  // ---- 抄手廊：垂花门两侧，顺院子东西边往里接到奏事殿前 ----
  for (const c of D.corridors) { const cor = createCorridor({ path: c.path, width: 2.0, height: 2.6, roofHeight: 0.9 }); cor.position.y = G.ground(c.path[1][0], c.path[1][1]) + 0.1; cor.name = c.name; grp.add(cor); }
  // ---- 石壁“孤山”：台阶尽头，正对公园大门；朱红正楷两字约 1.5 米见方，从右往左（孤在右）----
  {
    const S = D.stoneWall, [u, v] = S.c, y = G.ground(u, v + S.t / 2 + 0.6);
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = Math.round((1024 * S.h) / S.w);
    const g = cv.getContext('2d')!;
    g.fillStyle = '#5f5b53'; g.fillRect(0, 0, cv.width, cv.height);
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '60,58,52' : '190,186,174'},${0.05 + Math.random() * 0.12})`; g.fillRect(Math.random() * cv.width, Math.random() * cv.height, 2 + Math.random() * 10, 2 + Math.random() * 6); }
    g.strokeStyle = 'rgba(40,38,34,0.35)'; g.lineWidth = 3; // 石块缝
    for (let r = 1; r < 4; r++) { const yy = (r * cv.height) / 4; g.beginPath(); g.moveTo(0, yy); g.lineTo(cv.width, yy); g.stroke(); }
    const px = cv.width / S.w, fs = (S.size ?? 1.5) * px; // 字几米见方
    g.fillStyle = '#9e2218'; g.font = `bold ${fs}px "Kaiti SC", "STKaiti", "KaiTi", serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const chars = [...S.text].reverse();
    chars.forEach((ch, i) => g.fillText(ch, cv.width / 2 + (i - (chars.length - 1) / 2) * fs * 1.25, cv.height * 0.5));
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const side = new THREE.MeshStandardMaterial({ color: '#5f5b53', roughness: 0.95, userData: { envScale: 0.25 } });
    const face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, userData: { envScale: 0.25 } });
    const m = new THREE.Mesh(new THREE.BoxGeometry(S.w, S.h + 0.6, S.t), [side, side, side, side, face, side]); // +z 面朝门；下面埋 0.6
    m.position.set(u, y - 0.6 + (S.h + 0.6) / 2, v); m.name = '孤山石壁'; grp.add(m);
  }
  // ---- 树 ----
  {
    const bark = barkMaterial(), mats = new Map<string, THREE.Material>();
    D.trees.forEach((t, i) => {
      const [u, v] = t.c, y = G.ground(u, v), tree = new THREE.Group();
      if (t.kind === 'willow') {
        if (!mats.has('willow')) mats.set('willow', createLeafMaterial(new THREE.Color().setHSL(0.21, 0.5, 0.82)));
        const k = t.h / SHAPES.willow.height, { trunk, leaves } = buildTree({ ...SHAPES.willow, height: t.h, crownRadius: SHAPES.willow.crownRadius * k, trunkRadius: SHAPES.willow.trunkRadius * k }, 1700 + i * 11);
        if (trunk) tree.add(new THREE.Mesh(trunk, bark)); tree.add(new THREE.Mesh(leaves, mats.get('willow')!));
      } else {
        if (!mats.has(t.kind)) mats.set(t.kind, createLeafMaterial(SPECIES[t.kind].tint, speciesLeafTexture(t.kind)));
        const { trunk, leaves } = buildSpeciesTree(t.kind, 9700 + i * 41, { height: t.h, detail: 'high' });
        tree.add(new THREE.Mesh(trunk, bark), new THREE.Mesh(leaves, mats.get(t.kind)!));
      }
      tree.position.set(u, y - 0.1, v); tree.rotation.y = i * 1.9; tree.name = `树·${t.kind}`; grp.add(tree);
    });
  }
  grp.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  return grp;
}

/**
 * 孤山公园的铺石（设计稿和主地图共用）：台基顶面灰色（原石板贴图去掉暖色），地面淡灰（12-04 用户：铺石用灰色；台子上的铺石不变，地面的铺石用淡灰色，稍微深一点点）。
 * 在 createYueFoundation 之后调：改 mats.paving，把地基里地面铺石（铺地·…）换成淡灰。
 */
export function greyPaving(mats: YueMats, found: THREE.Object3D): void {
  const pm = mats.paving as THREE.MeshStandardMaterial, src = pm.map!.image as HTMLCanvasElement;
  const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
  const g = c.getContext('2d')!; g.drawImage(src, 0, 0);
  const im = g.getImageData(0, 0, c.width, c.height), p = im.data;
  for (let i = 0; i < p.length; i += 4) { const l = 0.3 * p[i] + 0.59 * p[i + 1] + 0.11 * p[i + 2]; p[i] = l * 0.97; p[i + 1] = l * 0.99; p[i + 2] = l; }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = pm.map!.colorSpace;
  pm.map = t; pm.color.set('#c6c8c8'); pm.needsUpdate = true;
  // 地面铺石用淡灰色，台基顶面保持原来的灰（12-04 用户：台子上的铺石不变，地面的铺石用淡灰色）
  const src2 = pm.map!.image as HTMLCanvasElement;
  const lc = document.createElement('canvas'); lc.width = src2.width; lc.height = src2.height;
  const lg = lc.getContext('2d')!; lg.drawImage(src2, 0, 0);
  const li = lg.getImageData(0, 0, lc.width, lc.height), q = li.data;
  for (let i = 0; i < q.length; i += 4) for (let k = 0; k < 3; k++) q[i + k] = 128 + q[i + k] * 0.5; // 提亮、压低反差：淡灰（12-04 用户：太淡了，稍微深一点点）
  lg.putImageData(li, 0, 0);
  const lt = new THREE.CanvasTexture(lc); lt.wrapS = lt.wrapT = THREE.RepeatWrapping; lt.colorSpace = pm.map!.colorSpace;
  const light = pm.clone(); light.map = lt; light.color.set('#d6d8d8');
  found.traverse((o) => { if (o instanceof THREE.Mesh && o.name.startsWith('铺地·') && o.material === mats.paving) o.material = light; });
}
