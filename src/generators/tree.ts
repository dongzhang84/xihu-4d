import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** 可复现的随机数（同一个种子每次生成同一棵树） */
export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/** 叶簇贴图：透明底上画一团叶子和细枝，叶片卡片用它 */
export function leafTexture(): THREE.CanvasTexture {
  const N = 256;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  const r = rng(42);
  g.strokeStyle = 'rgba(70,55,40,0.9)';
  g.lineWidth = 2;
  for (let k = 0; k < 6; k++) {
    g.beginPath();
    g.moveTo(N / 2, N);
    g.quadraticCurveTo(N * (0.2 + r() * 0.6), N * 0.6, N * (0.1 + r() * 0.8), N * (0.1 + r() * 0.5));
    g.stroke();
  }
  // 叶簇：几个小团拼成不规则的一簇，边缘参差，不要一个圆片。
  // 叶子要密：远处贴图降采样后，平均透明度仍要高于剪切阈值，否则树冠在远处会消失
  const blobs: [number, number, number][] = [];
  for (let k = 0; k < 7; k++) {
    const a = r() * Math.PI * 2, d = r() * N * 0.22;
    blobs.push([N / 2 + Math.cos(a) * d, N / 2 + Math.sin(a) * d, N * (0.12 + r() * 0.1)]);
  }
  for (let k = 0; k < 1800; k++) {
    const [bx, by, br] = blobs[k % blobs.length];
    const a = r() * Math.PI * 2;
    const d = Math.pow(r(), 0.6) * br;
    const x = bx + Math.cos(a) * d, y = by + Math.sin(a) * d;
    // 叶色：团块中间暗（内部阴影），边缘亮
    const light = 24 + (d / br) * 20 + r() * 12;
    g.fillStyle = `hsl(${78 + r() * 30}, ${25 + r() * 20}%, ${light}%)`;
    g.beginPath();
    g.ellipse(x, y, 3.5 + r() * 3.5, 1.8 + r() * 1.8, r() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export interface TreeShape {
  height: number;
  /** 树冠中心高度占全高的比例 */
  crownCenter: number;
  crownRadius: number;
  /** 树冠竖向半径 / 横向半径 */
  crownSquash: number;
  trunkRadius: number;
  cards: number;
  cardSize: number;
  branches: number;
  /** 垂枝（柳树）：0–1，树冠外层的叶片拉成竖长条往下挂 */
  droop?: number;
}

export const SHAPES: Record<string, TreeShape> = {
  // 白堤上的小树：照片里只有四五米高，树冠小
  young: { height: 5, crownCenter: 0.68, crownRadius: 1.6, crownSquash: 1.1, trunkRadius: 0.09, cards: 45, cardSize: 1.1, branches: 4 },
  // 大树：孤山、沿岸、白堤上零星几棵
  big: { height: 12, crownCenter: 0.62, crownRadius: 4.5, crownSquash: 0.85, trunkRadius: 0.3, cards: 110, cardSize: 2.3, branches: 6 },
  // 中等树：山脚、村落
  mid: { height: 8, crownCenter: 0.64, crownRadius: 3, crownSquash: 0.9, trunkRadius: 0.18, cards: 70, cardSize: 1.7, branches: 5 },
  // 宽冠矮树（桑、构一类）
  broad: { height: 8, crownCenter: 0.6, crownRadius: 4.2, crownSquash: 0.65, trunkRadius: 0.28, cards: 95, cardSize: 2.1, branches: 6 },
  // 高瘦树（杨树一类）
  tall: { height: 15, crownCenter: 0.66, crownRadius: 2.6, crownSquash: 1.6, trunkRadius: 0.26, cards: 85, cardSize: 1.8, branches: 5 },
  // 垂柳
  willow: { height: 10, crownCenter: 0.64, crownRadius: 4, crownSquash: 0.85, trunkRadius: 0.3, cards: 130, cardSize: 1.5, branches: 6, droop: 0.8 },
  // 桂花（2026-12-06 胡雪岩故居天井，用户："种几棵大一点的树"）：矮干、圆而密的常绿树冠，配深绿 tint（#3f5a32）
  osmanthus: { height: 6, crownCenter: 0.56, crownRadius: 2.3, crownSquash: 1.05, trunkRadius: 0.14, cards: 95, cardSize: 1.25, branches: 4 },
  // 玉兰（同上，中轴院子）：直干、卵形偏高的树冠，配浅绿 tint（#7f9c58），不做花
  magnolia: { height: 9, crownCenter: 0.63, crownRadius: 2.5, crownSquash: 1.4, trunkRadius: 0.2, cards: 80, cardSize: 1.6, branches: 5 },
  // 山上的灌木
  shrub: { height: 1.8, crownCenter: 0.5, crownRadius: 1.2, crownSquash: 0.7, trunkRadius: 0, cards: 16, cardSize: 1.2, branches: 0 },
};

function cylinderBetween(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number): THREE.BufferGeometry {
  return limb(a, b, r0, r1, rng(Math.round(a.x * 131 + a.y * 17 + a.z * 71 + b.x * 29 + b.y * 53 + b.z * 97) | 0), { sides: 7, segs: 3, bend: 0.08 });
}

/**
 * 树干、树枝：一段渐细、略弯的圆管（2026-12-03 用户："树干都像电线杆，应该改成真实树干的质料"，所有树）。
 * 两端点不动（树冠、主枝位置照旧），中间沿一条二次曲线弯；每圈半径加一点随机起伏（不是正圆）；
 * flare：树根放粗（离地 0.6 米内渐收）。UV：u 绕一圈按周长每 0.5 米一张树皮贴图，v 沿长度每 1 米一张。
 * 用自己的随机数（rr），不动 buildTree 的随机序列——树冠的卡片位置和原来一样。
 */
export function limb(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, rr: () => number,
  o: { sides: number; segs: number; bend: number; flare?: number }): THREE.BufferGeometry {
  const dir = b.clone().sub(a), len = dir.length(); dir.normalize();
  const ref = Math.abs(dir.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const n1 = new THREE.Vector3().crossVectors(dir, ref).normalize(), n2 = new THREE.Vector3().crossVectors(dir, n1).normalize();
  const ang = rr() * Math.PI * 2, bendLen = len * o.bend * (0.4 + rr() * 0.6);
  const ctrl = a.clone().add(b).multiplyScalar(0.5).addScaledVector(n1, Math.cos(ang) * bendLen).addScaledVector(n2, Math.sin(ang) * bendLen);
  const at = (t: number) => new THREE.Vector3().addScaledVector(a, (1 - t) * (1 - t)).addScaledVector(ctrl, 2 * (1 - t) * t).addScaledVector(b, t * t);
  const S = o.sides, N = o.segs, U = Math.max(1, Math.round((2 * Math.PI * r0) / 0.5));
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const wob = Array.from({ length: S }, () => 1 + (rr() - 0.5) * 0.14); // 截面不是正圆
  let arc = 0, prev = a.clone();
  for (let i = 0; i <= N; i++) {
    const t = i / N, c = at(t), tan = at(Math.min(1, t + 0.01)).sub(at(Math.max(0, t - 0.01))).normalize();
    arc += c.distanceTo(prev); prev = c;
    const e1 = new THREE.Vector3().crossVectors(tan, n2).normalize(), e2 = new THREE.Vector3().crossVectors(tan, e1).normalize();
    let rad = r0 + (r1 - r0) * t;
    if (o.flare) rad *= 1 + o.flare * Math.exp(-(t * len) / 0.6);
    for (let j = 0; j <= S; j++) {
      const th = (j / S) * Math.PI * 2, w = wob[j % S] * rad;
      const p = c.clone().addScaledVector(e1, Math.cos(th) * w).addScaledVector(e2, Math.sin(th) * w);
      pos.push(p.x, p.y, p.z); uv.push((j / S) * U, arc / 1.0);
    }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < S; j++) {
    const k = i * (S + 1) + j, k2 = k + S + 1;
    idx.push(k, k + 1, k2, k + 1, k2 + 1, k2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 树皮贴图（共用）：深灰褐底，竖向深裂纹蜿蜒、一块块树皮、少量横裂和地衣斑。一张 = 绕树干 0.5 米 × 沿树干 1 米，上下左右都能接 */
let barkTex: THREE.CanvasTexture | null = null;
export function barkTexture(): THREE.CanvasTexture {
  if (barkTex) return barkTex;
  const W = 256, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!, r = rng(2026);
  g.fillStyle = '#4b3f35'; g.fillRect(0, 0, W, H);
  for (let k = 0; k < 900; k++) { // 树皮块的明暗
    const x = r() * W, y = r() * H, w = 6 + r() * 22, h = 20 + r() * 70, v = r();
    g.fillStyle = v < 0.5 ? `rgba(98,84,70,${0.12 + r() * 0.2})` : `rgba(40,32,26,${0.1 + r() * 0.18})`;
    for (const dx of [-W, 0, W]) for (const dy of [-H, 0, H]) g.fillRect(x + dx, y + dy, w, h);
  }
  for (let k = 0; k < 9; k++) { // 竖向深裂纹：蜿蜒，上下接得上（终点回到起点 x）
    const x0 = (k + r() * 0.6) * (W / 9), wdt = 3 + r() * 5;
    g.strokeStyle = `rgba(24,18,14,${0.75 + r() * 0.2})`; g.lineWidth = wdt; g.lineCap = 'round';
    for (const dx of [-W, 0, W]) {
      g.beginPath(); let x = x0 + dx; g.moveTo(x, 0);
      const amp = 6 + r() * 10, ph = r() * 6.28, f = 1 + Math.floor(r() * 3);
      for (let y = 8; y <= H; y += 8) { x = x0 + dx + Math.sin((y / H) * Math.PI * 2 * f + ph) * amp; g.lineTo(x, y); }
      g.stroke();
    }
  }
  for (let k = 0; k < 60; k++) { // 横向小裂
    const x = r() * W, y = r() * H, l = 6 + r() * 16;
    g.strokeStyle = 'rgba(28,22,18,0.55)'; g.lineWidth = 1.5 + r() * 1.5;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + l, y + (r() - 0.5) * 4); g.stroke();
  }
  for (let k = 0; k < 14; k++) { // 地衣斑（灰绿）
    const x = r() * W, y = r() * H, rad = 4 + r() * 10;
    g.fillStyle = `rgba(120,128,104,${0.12 + r() * 0.12})`; g.beginPath(); g.ellipse(x, y, rad, rad * 1.6, 0, 0, Math.PI * 2); g.fill();
  }
  barkTex = new THREE.CanvasTexture(c);
  barkTex.wrapS = barkTex.wrapT = THREE.RepeatWrapping; barkTex.colorSpace = THREE.SRGBColorSpace; barkTex.anisotropy = 4;
  return barkTex;
}

/**
 * 一棵树的两部分几何：树干（含几根主枝）和叶片卡片。
 * 卡片的法线不朝卡片自己，而是从树冠中心朝外：整个树冠像一个球那样受光，远看是一团有体积的树。
 */
export function buildTree(shape: TreeShape, seed: number, detail: 'high' | 'low' = 'high'): { trunk: THREE.BufferGeometry | null; leaves: THREE.BufferGeometry } {
  // detail 'low'：全场随机树、城里的树（几万棵实例）用，树干面数少一些
  const r = rng(seed);
  const H = shape.height;
  const cc = new THREE.Vector3(0, H * shape.crownCenter, 0);
  const R = shape.crownRadius, Ry = R * shape.crownSquash;

  const parts: THREE.BufferGeometry[] = [];
  const tips: THREE.Vector3[] = [];
  if (shape.trunkRadius > 0) {
    // 树干、主枝的弯曲和截面起伏用另一串随机数（rb），r 的序列不变，树冠卡片和原来一样
    const rb = rng(seed * 7919 + 17), lo = detail === 'low';
    const top = new THREE.Vector3((r() - 0.5) * 0.3, cc.y, (r() - 0.5) * 0.3);
    // 树干：上细下粗（顶 0.55）、根部放粗 45%、略弯（12-03 用户："树干都像电线杆"）
    parts.push(limb(new THREE.Vector3(0, -0.3, 0), top, shape.trunkRadius * 1.05, shape.trunkRadius * 0.55, rb, lo ? { sides: 6, segs: 3, bend: 0.05, flare: 0.35 } : { sides: 10, segs: 6, bend: 0.06, flare: 0.45 }));
    for (let k = 0; k < shape.branches; k++) {
      const a = (k / shape.branches) * Math.PI * 2 + r() * 0.8;
      const base = new THREE.Vector3(0, cc.y - Ry * (0.2 + r() * 0.4), 0);
      const tip = cc.clone().add(new THREE.Vector3(Math.cos(a) * R * 0.7, Ry * (r() * 0.8 - 0.1), Math.sin(a) * R * 0.7));
      parts.push(limb(base, tip, shape.trunkRadius * 0.5, shape.trunkRadius * 0.1, rb, lo ? { sides: 5, segs: 2, bend: 0.12 } : { sides: 7, segs: 4, bend: 0.14 }));
      tips.push(tip);
    }
  }
  const trunk = parts.length ? mergeGeometries(parts) : null;

  const cards: THREE.BufferGeometry[] = [];
  const v = new THREE.Vector3();
  for (let k = 0; k < shape.cards; k++) {
    // 树冠表层多、里面少
    do {
      v.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1);
    } while (v.lengthSq() > 1 || v.lengthSq() < 0.25);
    const p = cc.clone().add(new THREE.Vector3(v.x * R, v.y * Ry, v.z * R));
    const s = shape.cardSize * (0.7 + r() * 0.6);
    const dr = shape.droop ?? 0;
    const hang = dr > 0 && v.lengthSq() > 0.45;
    const q = hang ? new THREE.PlaneGeometry(s * 0.55, s * (1.4 + dr * 1.4)) : new THREE.PlaneGeometry(s, s);
    if (hang) {
      // 柳条：竖着挂，往下拖
      q.translate(0, -s * (0.6 + dr * 0.6), 0);
      q.rotateY(r() * Math.PI);
      q.rotateX((r() - 0.5) * 0.25);
      p.y -= dr * Ry * 0.35 * r();
    } else {
      q.rotateZ(r() * Math.PI);
      q.rotateY(r() * Math.PI);
      q.rotateX((r() - 0.5) * 1.2);
    }
    q.translate(p.x, p.y, p.z);
    const out = p.clone().sub(cc).normalize().lerp(new THREE.Vector3(0, 1, 0), 0.3).normalize();
    const n = q.getAttribute('normal');
    for (let i = 0; i < n.count; i++) n.setXYZ(i, out.x, out.y, out.z);
    cards.push(q);
  }
  return { trunk, leaves: mergeGeometries(cards) };
}

/** 枯树：只有枝，没有叶。递归分叉。 */
export function buildDeadTree(height: number, seed: number): THREE.BufferGeometry {
  const r = rng(seed);
  const parts: THREE.BufferGeometry[] = [];
  const grow = (a: THREE.Vector3, dir: THREE.Vector3, len: number, rad: number, depth: number) => {
    const b = a.clone().add(dir.clone().multiplyScalar(len));
    parts.push(cylinderBetween(a, b, rad, rad * 0.7));
    if (depth === 0) return;
    const n = depth > 2 ? 2 : 3;
    for (let k = 0; k < n; k++) {
      const d = dir.clone().add(new THREE.Vector3((r() - 0.5) * 1.3, r() * 0.5, (r() - 0.5) * 1.3)).normalize();
      grow(b, d, len * (0.55 + r() * 0.2), rad * 0.62, depth - 1);
    }
  };
  grow(new THREE.Vector3(0, -0.3, 0), new THREE.Vector3(0.05, 1, 0).normalize(), height * 0.4, height * 0.035, 4);
  return mergeGeometries(parts);
}
