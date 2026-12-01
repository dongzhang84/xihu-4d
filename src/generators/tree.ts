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
  // 山上的灌木
  shrub: { height: 1.8, crownCenter: 0.5, crownRadius: 1.2, crownSquash: 0.7, trunkRadius: 0, cards: 16, cardSize: 1.2, branches: 0 },
};

function cylinderBetween(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number): THREE.BufferGeometry {
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(r1, r0, len, 6, 1, true);
  g.translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  g.applyQuaternion(q);
  g.translate(a.x, a.y, a.z);
  return g;
}

/**
 * 一棵树的两部分几何：树干（含几根主枝）和叶片卡片。
 * 卡片的法线不朝卡片自己，而是从树冠中心朝外：整个树冠像一个球那样受光，远看是一团有体积的树。
 */
export function buildTree(shape: TreeShape, seed: number): { trunk: THREE.BufferGeometry | null; leaves: THREE.BufferGeometry } {
  const r = rng(seed);
  const H = shape.height;
  const cc = new THREE.Vector3(0, H * shape.crownCenter, 0);
  const R = shape.crownRadius, Ry = R * shape.crownSquash;

  const parts: THREE.BufferGeometry[] = [];
  const tips: THREE.Vector3[] = [];
  if (shape.trunkRadius > 0) {
    const top = new THREE.Vector3((r() - 0.5) * 0.3, cc.y, (r() - 0.5) * 0.3);
    parts.push(cylinderBetween(new THREE.Vector3(0, -0.3, 0), top, shape.trunkRadius, shape.trunkRadius * 0.6));
    for (let k = 0; k < shape.branches; k++) {
      const a = (k / shape.branches) * Math.PI * 2 + r() * 0.8;
      const base = new THREE.Vector3(0, cc.y - Ry * (0.2 + r() * 0.4), 0);
      const tip = cc.clone().add(new THREE.Vector3(Math.cos(a) * R * 0.7, Ry * (r() * 0.8 - 0.1), Math.sin(a) * R * 0.7));
      parts.push(cylinderBetween(base, tip, shape.trunkRadius * 0.45, shape.trunkRadius * 0.15));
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
