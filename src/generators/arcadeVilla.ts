import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { tileTexture, addRoofUV } from './pavilion';
import { ageWalls } from './gardenWall';
import { redTileTexture } from './collegeHall';

/**
 * 拱廊洋楼（2026-12-04 保俶塔边，梅藤更的疗养院、肺病院起用）：两层白粉墙西式楼，四坡瓦顶（黑瓦），盒子檐口。
 * 正面上下两层各一排半圆拱券，拱后是外廊（loggia），上层拱下砌白色矮栏；侧面拱窗夹一个圆窗；背面方窗。
 * arches = 0 时正面不开拱廊，只开方窗、当中一樘门（塔脚那栋小白楼）。
 * 局部坐标：正面朝 +z，y = 0 是台基顶面（室内地面），台基往下伸 plinth + 1.5 埋进地里。
 * 依据：甘博 1919 近景（gamble_138A_776）、甘博 1918 湖上（gamble_176A_988）、1929 博览会照片：两层、正面一排约 5 个半圆拱、四坡顶、侧面圆窗。
 * 尺寸、窗形、颜色 [推测]（照片按塔底宽 8 米粗量面宽约 16–20 米）。
 */
export interface ArcadeVillaParams {
  /** 墙外皮面阔、进深 */
  width: number;
  depth: number;
  /** 底层、上层层高 */
  storey1: number;
  storey2: number;
  /** 正面拱数；0 = 不做拱廊 */
  arches: number;
  /** 外廊进深（拱墙里皮到后墙外皮） */
  loggia?: number;
  /** 四坡顶出檐、屋面高 */
  roofOver?: number;
  roofHeight?: number;
  /** 台基露出地面的高 */
  plinth?: number;
  /** 侧面每层开几扇拱窗（圆窗夹在当中） */
  sideWindows?: number;
  /** 侧面要不要圆窗 */
  oculus?: boolean;
  /** 背面每层几扇窗 */
  backWindows?: number;
  wallColor?: string;
  aged?: number;
  agedSeed?: number;
  /** 'red'：西式红平瓦、红脊（之江大学住宅）；默认小青瓦 */
  roofTile?: 'red';
  /** false：不做正面台阶（交给调用方按真实地面做，之江大学 stairsDown）；userData.door 给出门口位置 */
  steps?: boolean;
}

const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return { c, g: c.getContext('2d')! }; };
// 门窗：窗形做成几何（方片 / 方片 + 半圆顶），贴图不透明、照常做 mipmap。
// 原来靠贴图透明度抠窗形：做 mipmap 时远处整扇窗被丢掉，关了 mipmap 又一转镜头窗棂就闪（2026-12-04 用户："转动时，窗户在变化"）
const tex = (c: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
const texCache = new Map<string, THREE.CanvasTexture>();

/** 西式窗 / 板门贴图：铺满整个窗形（窗套、玻璃或门板、窗棂）。画布横竖同一比例（128 像素 = 窗宽），拱顶是正圆 */
function windowTex(arch: boolean, door: boolean, aspect: number): THREE.CanvasTexture {
  const key = `${arch}|${door}|${aspect.toFixed(2)}`;
  if (texCache.has(key)) return texCache.get(key)!;
  const Wc = 128, Hc = Math.max(64, Math.round(Wc * aspect)), r = Wc / 2;
  const { c, g } = canvas(Wc, Hc);
  g.fillStyle = '#b9b2a2'; g.fillRect(0, 0, Wc, Hc); // 窗套（灰白粉刷）
  const b = 12, shape = (inset: number) => { g.beginPath(); if (arch) { g.moveTo(inset, Hc); g.lineTo(inset, r); g.arc(r, r, r - inset, Math.PI, 0); g.lineTo(Wc - inset, Hc); } else g.rect(inset, inset, Wc - 2 * inset, Hc - 2 * inset); g.closePath(); };
  shape(b); g.fillStyle = door ? '#3a2c22' : '#1d2224'; g.fill();
  g.save(); shape(b); g.clip();
  if (door) {
    g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 3; g.beginPath(); g.moveTo(r, 0); g.lineTo(r, Hc); g.stroke();
    for (const xa of [b + 8, r + 8]) for (const ya of [arch ? r + 10 : b + 14, Hc * 0.6]) g.strokeRect(xa, ya, r - b - 16, Hc * 0.28);
  } else {
    const gr = g.createLinearGradient(0, 0, Wc, Hc); gr.addColorStop(0, 'rgba(150,165,170,.35)'); gr.addColorStop(0.6, 'rgba(40,50,55,0)'); g.fillStyle = gr; g.fillRect(0, 0, Wc, Hc);
    g.strokeStyle = '#d9d4c6'; g.lineWidth = 6; // 窗棂粗一点：缩小后还看得出
    g.beginPath(); g.moveTo(r, 0); g.lineTo(r, Hc); for (const y of [arch ? r : Hc * 0.35, Hc * 0.68]) { g.moveTo(0, y); g.lineTo(Wc, y); } g.stroke();
  }
  g.restore();
  shape(b); g.strokeStyle = '#ece7da'; g.lineWidth = 5; g.stroke();
  const t = tex(c); texCache.set(key, t); return t;
}
/** 一扇窗（门）：宽 w、高 h，原点在窗中心，朝 +z */
function windowMesh(w: number, h: number, arch: boolean, door = false): THREE.Mesh {
  const sh = new THREE.Shape(); sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0);
  if (arch) { sh.lineTo(w / 2, h - w / 2); sh.absarc(0, h - w / 2, w / 2, 0, Math.PI, false); } else sh.lineTo(w / 2, h), sh.lineTo(-w / 2, h);
  sh.closePath();
  const g = new THREE.ShapeGeometry(sh, 16), pa = g.getAttribute('position') as THREE.BufferAttribute, uv = new Float32Array(pa.count * 2);
  for (let i = 0; i < pa.count; i++) { uv[i * 2] = (pa.getX(i) + w / 2) / w; uv[i * 2 + 1] = pa.getY(i) / h; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.translate(0, -h / 2, 0);
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: windowTex(arch, door, h / w), roughness: 0.6 }));
}
/** 圆窗：灰白圆框、深色玻璃、十字棂（圆片几何，贴图不透明） */
function oculusMesh(d: number): THREE.Mesh {
  const key = 'oculus';
  let t = texCache.get(key);
  if (!t) {
    const { c, g } = canvas(128, 128);
    g.fillStyle = '#b9b2a2'; g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#1d2224'; g.beginPath(); g.arc(64, 64, 46, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#d9d4c6'; g.lineWidth = 7; g.beginPath(); g.moveTo(18, 64); g.lineTo(110, 64); g.moveTo(64, 18); g.lineTo(64, 110); g.stroke();
    g.strokeStyle = '#ece7da'; g.lineWidth = 5; g.beginPath(); g.arc(64, 64, 47, 0, Math.PI * 2); g.stroke();
    t = tex(c); texCache.set(key, t);
  }
  return new THREE.Mesh(new THREE.CircleGeometry(d / 2, 28), new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }));
}

/** 两点之间一根方条（屋脊、垂脊） */
function beam(a: THREE.Vector3, b: THREE.Vector3, w: number, h: number): THREE.BufferGeometry {
  const L = a.distanceTo(b), g = new THREE.BoxGeometry(w, h, L);
  const m = new THREE.Matrix4().lookAt(b, a, new THREE.Vector3(0, 1, 0));
  g.applyMatrix4(m); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}

export function createArcadeVilla(p: ArcadeVillaParams): THREE.Group {
  const grp = new THREE.Group(); grp.name = '拱廊洋楼';
  const W = p.width, D = p.depth, s1 = p.storey1, s2 = p.storey2, Ht = s1 + s2, T = 0.45; // 墙厚
  const n = p.arches, LG = n > 0 ? (p.loggia ?? 2.6) : 0, O = p.roofOver ?? 0.8, RH = p.roofHeight ?? 3.2, PL = p.plinth ?? 0.6;
  const wallCol = p.wallColor ?? '#e3ded1', aged = p.aged ?? 0.35, seed = p.agedSeed ?? 11;
  const wallMat = () => new THREE.MeshStandardMaterial({ color: wallCol, roughness: 0.92, metalness: 0 });
  const addWall = (g: THREE.BufferGeometry, name: string, s = seed) => {
    const m = new THREE.Mesh(g, wallMat()); m.name = name; m.castShadow = m.receiveShadow = true;
    if (aged > 0) ageWalls(m, aged, s);
    grp.add(m); return m;
  };
  const env = { envScale: 0.3 }; // 天光压低：台基、外廊地面不映成浅蓝（W01 同类）
  const stone = new THREE.MeshStandardMaterial({ color: '#8f8b80', roughness: 0.95, userData: env });
  const trim = new THREE.MeshStandardMaterial({ color: '#d2ccbd', roughness: 0.9, userData: env }); // 线脚、窗台（比墙略灰）
  const dark = new THREE.MeshStandardMaterial({ color: '#2a2724', roughness: 0.95, userData: env });

  // 台基：条石，往下埋 1.5 米
  { const g = new THREE.BoxGeometry(W + 0.8, PL + 1.5, D + 0.8); g.translate(0, -(PL + 1.5) / 2, 0); const m = new THREE.Mesh(g, stone); m.name = '台基'; m.receiveShadow = m.castShadow = true; grp.add(m); }
  // 正面当中台阶（踏步 0.15 高、0.32 深），从台基前沿往外
  grp.userData.door = { z: D / 2 + 0.4, width: n > 0 ? Math.min(3.2, (W - 0.9 * (n + 1)) / n + 0.6) : 2.4 };
  if (p.steps !== false) { const k = Math.max(1, Math.round(PL / 0.15)), h = PL / k, sw = n > 0 ? Math.min(3.2, (W - 0.9 * (n + 1)) / n + 0.6) : 2.4, geo: THREE.BufferGeometry[] = [];
    for (let i = 0; i < k; i++) { const g = new THREE.BoxGeometry(sw, h * (i + 1) + 0.3, 0.32); g.translate(0, -PL + (h * (i + 1) - 0.3) / 2, D / 2 + 0.4 + 0.32 * (k - i - 0.5)); geo.push(g); }
    const m = new THREE.Mesh(mergeGeometries(geo), stone); m.name = '台阶'; m.receiveShadow = m.castShadow = true; grp.add(m); }

  // 主体：拱廊后面的实心楼身（后墙外皮到外廊后墙）
  const zF = D / 2 - T - LG; // 外廊后墙（楼身正面）
  { const g = new THREE.BoxGeometry(W, Ht, zF + D / 2); g.translate(0, Ht / 2, (zF - D / 2) / 2); addWall(g, '楼身'); }
  if (n > 0) {
    // 外廊两头的山墙段
    for (const sx of [-1, 1]) { const g = new THREE.BoxGeometry(T, Ht, LG); g.translate(sx * (W / 2 - T / 2), Ht / 2, zF + LG / 2); addWall(g, '外廊端墙'); }
    // 楼板、外廊顶（白粉）；上表面比线脚高 2 厘米以上
    for (const [y0, y1] of [[s1 - 0.32, s1 + 0.04], [Ht - 0.36, Ht - 0.06]]) { const g = new THREE.BoxGeometry(W - 2 * T, y1 - y0, LG + 0.02); g.translate(0, (y0 + y1) / 2, zF + LG / 2 - 0.01); addWall(g, '楼板'); }
    // 拱墙：每层一块，挖 n 个半圆拱
    const pw = 0.9, aw = (W - pw * (n + 1)) / n, r = aw / 2;
    for (const [k, y0, h] of [[0, 0, s1], [1, s1, s2]] as const) {
      // 拱从墙底边开口：整块墙一个轮廓（洞碰到外轮廓时三角化会把洞丢掉，第一版底层拱没挖通）
      const ys = k === 0 ? Math.min(h - r - 0.55, 2.7) : Math.min(h - r - 0.5, 2.35);
      const sh = new THREE.Shape(); sh.moveTo(-W / 2, 0);
      for (let i = 0; i < n; i++) {
        const xc = -W / 2 + pw + r + i * (aw + pw);
        sh.lineTo(xc - r, 0); sh.lineTo(xc - r, ys); sh.absarc(xc, ys, r, Math.PI, 0, true); sh.lineTo(xc + r, 0);
      }
      sh.lineTo(W / 2, 0); sh.lineTo(W / 2, h); sh.lineTo(-W / 2, h); sh.closePath();
      const g = new THREE.ExtrudeGeometry(sh, { depth: T, bevelEnabled: false, curveSegments: 14 });
      g.translate(0, y0, D / 2 - T);
      addWall(g, k === 0 ? '底层拱墙' : '上层拱墙', seed + k);
      // 拱券线脚：拱顶一圈压条（凸 4 厘米）
      const arcs: THREE.BufferGeometry[] = [];
      for (let i = 0; i < n; i++) {
        const xc = -W / 2 + pw + r + i * (aw + pw);
        const ring = new THREE.RingGeometry(r, r + 0.16, 16, 1, 0, Math.PI); ring.translate(xc, y0 + ys, D / 2 + 0.04); arcs.push(ring);
        // 拱脚（imposts）
        for (const sx of [-1, 1]) { const b = new THREE.BoxGeometry(0.22, 0.14, T + 0.08); b.translate(xc + sx * (r + 0.05), y0 + ys - 0.07, D / 2 - T / 2); arcs.push(b.toNonIndexed()); }
      }
      const am = new THREE.Mesh(mergeGeometries(arcs.map((a) => a.index ? a.toNonIndexed() : a)), trim); am.name = '拱券线脚'; am.castShadow = true; grp.add(am);
      if (k === 1) { // 上层拱下白色矮栏（宝瓶栏简化成实心栏板 + 压顶）
        const rails: THREE.BufferGeometry[] = [];
        for (let i = 0; i < n; i++) {
          const xc = -W / 2 + pw + r + i * (aw + pw);
          const b = new THREE.BoxGeometry(aw - 0.02, 0.9, 0.24); b.translate(xc, s1 + 0.04 + 0.45, D / 2 - T / 2); rails.push(b);
          const cap = new THREE.BoxGeometry(aw - 0.02, 0.08, 0.34); cap.translate(xc, s1 + 0.04 + 0.94, D / 2 - T / 2); rails.push(cap);
        }
        addWall(mergeGeometries(rails), '上层栏板', seed + 5);
      }
    }
    // 外廊里的墙面：背阴，粉刷偏灰（照片里拱后一片暗），离楼身正面 6 厘米
    { const inner = new THREE.MeshStandardMaterial({ color: '#a9a294', roughness: 0.95, userData: env });
      for (const [y0, h] of [[0, s1 - 0.32], [s1 + 0.04, s2 - 0.4]]) { const pl = new THREE.Mesh(new THREE.PlaneGeometry(W - 2 * T - 0.02, h), inner); pl.position.set(0, y0 + h / 2, zF + 0.06); pl.name = '外廊墙面'; pl.receiveShadow = true; grp.add(pl); }
      for (const y of [s1 - 0.32 - 0.06, Ht - 0.36 - 0.06]) { const pl = new THREE.Mesh(new THREE.PlaneGeometry(W - 2 * T - 0.02, LG - 0.1), inner); pl.rotation.x = Math.PI / 2; pl.position.set(0, y, zF + LG / 2); pl.name = '外廊顶'; grp.add(pl); } }
    // 外廊后墙上的门窗（正对每个拱）
    for (let i = 0; i < n; i++) {
      const xc = -W / 2 + pw + r + i * (aw + pw);
      for (const [y, h, isDoor] of [[0, 2.7, i === (n - 1) / 2], [s1 + 0.1, 2.3, false]] as const) {
        const pl = windowMesh(1.05, h, true, isDoor);
        pl.position.set(xc, y + h / 2 + 0.05, zF + 0.13); pl.name = '廊后门窗'; grp.add(pl);
      }
    }
  } else {
    // 不做拱廊：正面方窗，当中一樘门
    const bays = Math.max(3, Math.round(W / 3.2)), step = W / bays;
    for (let i = 0; i < bays; i++) {
      const x = -W / 2 + step * (i + 0.5), isDoor = i === Math.floor(bays / 2) && bays % 2 === 1;
      for (const [y, h, dr] of [[isDoor ? 0 : 0.9, isDoor ? 2.6 : 1.8, isDoor], [s1 + 0.8, 1.8, false]] as const) {
        const pl = windowMesh(dr ? 1.2 : 0.95, h, false, dr);
        pl.position.set(x, y + h / 2, D / 2 + 0.05); pl.name = '正面门窗'; grp.add(pl);
      }
    }
  }
  // 侧面：拱窗 + 圆窗；背面方窗。窗面离墙 5 厘米（Z01）
  {
    const sw = p.sideWindows ?? 2;
    const bodyD = n > 0 ? D : D, zs: number[] = [];
    for (let i = 0; i < sw; i++) zs.push(-bodyD / 2 + (bodyD * (i + 0.5)) / sw);
    for (const sx of [-1, 1]) {
      for (const [y0] of [[0], [s1]] as const) {
        const st = y0 === 0 ? s1 : s2;
        for (const z of zs) { const m = windowMesh(0.95, st * 0.55, true); m.position.set(sx * (W / 2 + 0.05), y0 + 0.85 + (st * 0.55) / 2, z); m.rotation.y = sx * Math.PI / 2; m.name = '侧窗'; grp.add(m); }
        if (p.oculus !== false) { const m = oculusMesh(0.8); m.position.set(sx * (W / 2 + 0.05), y0 + st * 0.55, (zs[0] + zs[zs.length - 1]) / 2); m.rotation.y = sx * Math.PI / 2; m.name = '圆窗'; grp.add(m); }
      }
    }
    const bw = p.backWindows ?? Math.max(3, Math.round(W / 3.4));
    for (let i = 0; i < bw; i++) for (const y0 of [0, s1]) {
      const m = windowMesh(0.9, 1.8, false); m.position.set(-W / 2 + (W * (i + 0.5)) / bw, y0 + 0.9 + 0.9, -D / 2 - 0.05); m.rotation.y = Math.PI; m.name = '后窗'; grp.add(m);
    }
  }
  // 线脚：腰线（楼层处）、檐下线脚，绕外皮一圈，凸出 12 厘米
  {
    const g: THREE.BufferGeometry[] = [];
    for (const [y, h, out] of [[s1, 0.24, 0.12], [Ht - 0.28, 0.28, 0.18]] as const) {
      const fz = new THREE.BoxGeometry(W + 2 * out, h, 0.4 + out); fz.translate(0, y, D / 2 - 0.2 + out / 2); g.push(fz);
      const bz = fz.clone(); bz.translate(0, 0, -(D - 0.4 + out)); g.push(bz);
      for (const sx of [-1, 1]) { const s = new THREE.BoxGeometry(0.4 + out, h, D - 0.8); s.translate(sx * (W / 2 - 0.2 + out / 2), y, 0); g.push(s); }
    }
    const m = new THREE.Mesh(mergeGeometries(g), trim); m.name = '线脚'; m.castShadow = m.receiveShadow = true; grp.add(m);
  }
  // 四坡顶：盒子檐口（平的檐底 + 封檐板），屋面从封檐板顶起坡
  {
    const ex = W / 2 + O, ez = D / 2 + O, fb = 0.26, y0 = Ht + fb, half = Math.max(0, ex - ez); // 脊长的一半
    const A = new THREE.Vector3(-ex, y0, ez), B = new THREE.Vector3(ex, y0, ez), C = new THREE.Vector3(ex, y0, -ez), Dd = new THREE.Vector3(-ex, y0, -ez);
    const R1 = new THREE.Vector3(-half, y0 + RH, 0), R2 = new THREE.Vector3(half, y0 + RH, 0);
    const pos: number[] = [], tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    tri(A, B, R2); tri(A, R2, R1); tri(C, Dd, R1); tri(C, R1, R2); tri(B, C, R2); tri(Dd, A, R1);
    const roof = new THREE.BufferGeometry(); roof.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); roof.computeVertexNormals(); addRoofUV(roof);
    const tiles = new THREE.MeshStandardMaterial({ map: p.roofTile === 'red' ? redTileTexture() : tileTexture(), roughness: 0.9, metalness: 0, userData: { envScale: 0.25, roof: true } });
    const rm = new THREE.Mesh(roof, tiles); rm.name = '屋面'; rm.castShadow = rm.receiveShadow = true; grp.add(rm);
    // 屋面底（深色，从下面看不透光）
    const under = roof.clone(); under.translate(0, -0.12, 0);
    const um = new THREE.Mesh(under, new THREE.MeshStandardMaterial({ color: '#2b2622', roughness: 1, side: THREE.BackSide })); um.name = '屋面底'; grp.add(um);
    // 檐底：墙外皮到檐口一圈平板（白粉），封檐板（深灰）
    const ring = new THREE.Shape(); ring.moveTo(-ex, -ez); ring.lineTo(ex, -ez); ring.lineTo(ex, ez); ring.lineTo(-ex, ez); ring.closePath();
    const hole = new THREE.Path(); hole.moveTo(-W / 2 + 0.05, -D / 2 + 0.05); hole.lineTo(-W / 2 + 0.05, D / 2 - 0.05); hole.lineTo(W / 2 - 0.05, D / 2 - 0.05); hole.lineTo(W / 2 - 0.05, -D / 2 + 0.05); hole.closePath(); ring.holes.push(hole);
    const sof = new THREE.ShapeGeometry(ring); sof.rotateX(Math.PI / 2); sof.translate(0, Ht + 0.06, 0);
    const sm = new THREE.Mesh(sof, new THREE.MeshStandardMaterial({ color: '#cfc9ba', roughness: 0.95, side: THREE.DoubleSide })); sm.name = '檐底'; grp.add(sm);
    const fg: THREE.BufferGeometry[] = [];
    for (const sz of [-1, 1]) { const b = new THREE.BoxGeometry(2 * ex + 0.08, fb, 0.08); b.translate(0, Ht + fb / 2, sz * (ez + 0.0)); fg.push(b); }
    for (const sx of [-1, 1]) { const b = new THREE.BoxGeometry(0.08, fb, 2 * ez); b.translate(sx * ex, Ht + fb / 2, 0); fg.push(b); }
    const fm = new THREE.Mesh(mergeGeometries(fg), dark); fm.name = '封檐板'; fm.castShadow = true; grp.add(fm);
    // 正脊、四条垂脊（深灰方条，压在瓦面上）
    const rg = [beam(R1, R2, 0.26, 0.24), ...[[A, R1], [Dd, R1], [B, R2], [C, R2]].map(([a, b]) => beam(a.clone().add(new THREE.Vector3(0, 0.06, 0)), b.clone().add(new THREE.Vector3(0, 0.06, 0)), 0.2, 0.16))];
    if (half < 0.01) rg.shift();
    const ridge = new THREE.Mesh(mergeGeometries(rg.map((g) => g.index ? g.toNonIndexed() : g)), new THREE.MeshStandardMaterial({ color: p.roofTile === 'red' ? '#7a3a2a' : '#161718', roughness: 0.85, userData: { envScale: 0.25, roof: true } }));
    ridge.name = '屋脊'; ridge.castShadow = true; grp.add(ridge);
    // 烟囱（两座，砖砌抹灰）：照片看不清，西式楼常见 [推测]
    for (const sx of [-1, 1]) {
      const cx = sx * Math.max(0.6, half * 0.6), cz = -ez * 0.35, ry = y0 + RH * (1 - Math.max(Math.abs(cz) / ez, Math.max(0, Math.abs(cx) - half) / ez));
      const g = new THREE.BoxGeometry(0.7, RH * 0.6 + 1.2, 0.7); g.translate(cx, ry + (RH * 0.6 + 1.2) / 2 - RH * 0.45, cz);
      addWall(g, '烟囱', seed + 9);
      const cap = new THREE.BoxGeometry(0.9, 0.12, 0.9); cap.translate(cx, ry + RH * 0.6 + 1.2 - RH * 0.45 + 0.06, cz);
      const cm = new THREE.Mesh(cap, trim); cm.castShadow = true; grp.add(cm);
    }
  }
  return grp;
}
