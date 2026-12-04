import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { limb, rng } from './tree';

/**
 * 山上的五种树（2026-12-03 用户："所有山上的树，长得不像树啊，我要你建模五种树，replace 现在山上的树。不过你先建模树……给我 review"）。
 * 树种依据：民国初年西湖群山多荒山灌丛、乔木稀疏，以马尾松为主；今天的优势种是马尾松、苦槠（还有青冈、木荷）；
 * 寺边村边、山坳多樟树、枫香、毛竹（docs/research/山上的树.md）。第一版的麻栎换成苦槠（12-03 用户："可以。就这么换"）
 *
 * 原来的树看着不像，是因为树冠是一个椭球里随机撒叶片，远看是个球。这里树冠由挂在枝头的几团叶簇组成，团与团之间留空，
 * 轮廓不规则；每种树自己的分枝法、叶片贴图、颜色。叶片卡片的法线从叶簇中心朝外（叶簇像一团受光），再往树冠中心外、往上偏一点。
 */
export type Species = 'pine' | 'kuzhu' | 'sweetgum' | 'camphor' | 'bamboo';

export const SPECIES: Record<Species, { name: string; height: number; tint: string; note: string }> = {
  pine: { name: '马尾松', height: 14, tint: '#ffffff', note: '主干高直，顶上一层层不规则的平顶松针团，下半截光秃' },
  kuzhu: { name: '苦槠', height: 13, tint: '#ffffff', note: '常绿；四成高处分叉、枝条往上，圆而高的浓密树冠，深绿带光泽' },
  sweetgum: { name: '枫香', height: 16, tint: '#ffffff', note: '主干通直，窄长卵形树冠，掌状叶，春天黄绿' },
  camphor: { name: '樟树', height: 11, tint: '#ffffff', note: '树干短粗、分枝多，很宽很密的圆冠，深绿' },
  bamboo: { name: '毛竹', height: 12, tint: '#ffffff', note: '一丛十几根细高竹竿，上半截才有竹叶，竹梢下垂' },
};

const texCache = new Map<string, THREE.CanvasTexture>();
/** 叶簇贴图里的落点：7 个小团拼成不规则的一簇（不是一个圆盘），边缘参差、团间有空 */
const blobPt = (r: () => number, _N: number, blobs: [number, number, number][]) => {
  const [bx, by, br] = blobs[Math.floor(r() * blobs.length)], a = r() * Math.PI * 2, d = Math.pow(r(), 0.6) * br;
  return [bx + Math.cos(a) * d, by + Math.sin(a) * d, d / br] as const;
};
const makeBlobs = (r: () => number, N: number, n = 7): [number, number, number][] => Array.from({ length: n }, () => { const a = r() * Math.PI * 2, d = r() * N * 0.22; return [N / 2 + Math.cos(a) * d, N / 2 + Math.sin(a) * d, N * (0.11 + r() * 0.1)] as [number, number, number]; });
const tex = (key: string, draw: (g: CanvasRenderingContext2D, r: () => number, N: number) => void) => {
  const hit = texCache.get(key); if (hit) return hit;
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d')!; draw(g, rng(key.length * 977 + key.charCodeAt(0)), N);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; texCache.set(key, t); return t;
};

/** 每种树的叶片贴图（透明底）。叶子要密：远处降采样后平均透明度要过剪切阈值，不然远看树冠消失（同 tree.ts leafTexture） */
export function speciesLeafTexture(kind: Species): THREE.CanvasTexture {
  switch (kind) {
    case 'pine': return tex('pine2', (g, r, N) => { // 松针簇：从几个点放射出的细针，深绿
      for (let c = 0; c < 9; c++) {
        const cx = N * (0.2 + r() * 0.6), cy = N * (0.2 + r() * 0.6), L = N * (0.16 + r() * 0.12);
        for (let k = 0; k < 140; k++) {
          const a = r() * Math.PI * 2, l = L * (0.5 + r() * 0.5);
          g.strokeStyle = `hsl(${100 + r() * 25}, ${28 + r() * 18}%, ${10 + r() * 12}%)`; g.lineWidth = 1.8 + r();
          g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * l, cy + Math.sin(a) * l * 0.75); g.stroke();
        }
      }
    });
    case 'kuzhu': return tex('kuzhu2', (g, r, N) => { // 苦槠：小而厚的椭圆叶，深绿有光泽，夹一些泛白的叶背
      const bl = makeBlobs(r, N, 8);
      for (let k = 0; k < 2200; k++) {
        const [x, y, e] = blobPt(r, N, bl), back = r() < 0.08;
        g.fillStyle = back ? `hsl(${80 + r() * 20}, ${10 + r() * 8}%, ${32 + r() * 10}%)` : `hsl(${105 + r() * 20}, ${26 + r() * 16}%, ${8 + e * 10 + r() * 8}%)`;
        g.beginPath(); g.ellipse(x, y, 5 + r() * 2.5, 2.4 + r() * 1.2, r() * Math.PI, 0, Math.PI * 2); g.fill();
      }
    });
    case 'sweetgum': return tex('sweetgum2', (g, r, N) => { // 枫香：三裂掌状叶，春天黄绿
      const bl = makeBlobs(r, N);
      for (let k = 0; k < 520; k++) {
        const [x, y, e] = blobPt(r, N, bl);
        g.fillStyle = `hsl(${68 + r() * 22}, ${40 + r() * 20}%, ${24 + e * 14 + r() * 16}%)`;
        const sz = 6 + r() * 5, rot = r() * Math.PI * 2;
        g.beginPath();
        for (let i = 0; i < 6; i++) { const th = rot + (i / 6) * Math.PI * 2, rr = i % 2 ? sz * 0.45 : sz; g.lineTo(x + Math.cos(th) * rr, y + Math.sin(th) * rr); }
        g.closePath(); g.fill();
      }
    });
    case 'camphor': return tex('camphor2', (g, r, N) => { // 樟树：小卵形叶，深绿带亮面
      const bl = makeBlobs(r, N, 8);
      for (let k = 0; k < 2000; k++) {
        const [x, y, e] = blobPt(r, N, bl);
        g.fillStyle = `hsl(${95 + r() * 25}, ${30 + r() * 20}%, ${13 + e * 14 + r() * 10}%)`;
        g.beginPath(); g.ellipse(x, y, 4 + r() * 2.5, 2.2 + r() * 1.2, r() * Math.PI, 0, Math.PI * 2); g.fill();
      }
    });
    case 'bamboo': return tex('bamboo2', (g, r, N) => { // 竹叶：细长披针形，一扇扇往下垂，鲜绿
      for (let f = 0; f < 20; f++) {
        const cx = N * (0.15 + r() * 0.7), cy = N * (0.1 + r() * 0.35);
        for (let k = 0; k < 7; k++) {
          const a = Math.PI / 2 + (r() - 0.5) * 1.6, l = 36 + r() * 30, w = 3 + r() * 2;
          g.fillStyle = `hsl(${88 + r() * 20}, ${32 + r() * 18}%, ${20 + r() * 16}%)`;
          g.save(); g.translate(cx, cy); g.rotate(a - Math.PI / 2);
          g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(w, l * 0.4, 0, l); g.quadraticCurveTo(-w, l * 0.4, 0, 0); g.fill(); g.restore();
        }
      }
    });
  }
}

/** 竹竿贴图：青绿，每隔一段一道竹节环（v 沿竿长每 1 米一张，节距 0.33 米） */
export function bambooCulmTexture(): THREE.CanvasTexture {
  return tex('culm', (g, r, N) => {
    g.fillStyle = '#5f7a3c'; g.fillRect(0, 0, N, N);
    for (let k = 0; k < 400; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '120,140,80' : '60,80,40'},${0.1 + r() * 0.15})`; g.fillRect(r() * N, r() * N, 2 + r() * 6, 10 + r() * 30); }
    for (const y of [0, N / 3, (2 * N) / 3]) { g.fillStyle = 'rgba(200,205,170,0.85)'; g.fillRect(0, y, N, 4); g.fillStyle = 'rgba(40,52,28,0.7)'; g.fillRect(0, y + 4, N, 3); }
  });
}

type V3 = THREE.Vector3;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** 一团叶片卡片：中心 c、半轴 (rx, ry, rz)；hang = 竹叶那样竖着往下挂 */
function clump(out: THREE.BufferGeometry[], c: V3, rx: number, ry: number, rz: number, n: number, size: number, r: () => number, crown: V3, hang = false) {
  const v = new THREE.Vector3();
  for (let k = 0; k < n; k++) {
    do { v.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1); } while (v.lengthSq() > 1 || v.lengthSq() < 0.2);
    const p = c.clone().add(V(v.x * rx, v.y * ry, v.z * rz)), s = size * (0.7 + r() * 0.6);
    const q = hang ? new THREE.PlaneGeometry(s * 0.6, s * 1.5) : new THREE.PlaneGeometry(s, s);
    if (hang) { q.translate(0, -s * 0.6, 0); q.rotateY(r() * Math.PI); q.rotateX((r() - 0.5) * 0.3); }
    else { q.rotateZ(r() * Math.PI); q.rotateY(r() * Math.PI); q.rotateX((r() - 0.5) * 1.2); }
    q.translate(p.x, p.y, p.z);
    const nrm = p.clone().sub(c).normalize().multiplyScalar(0.6).add(p.clone().sub(crown).normalize().multiplyScalar(0.4)).add(V(0, 0.35, 0)).normalize();
    const na = q.getAttribute('normal'); for (let i = 0; i < na.count; i++) na.setXYZ(i, nrm.x, nrm.y, nrm.z);
    out.push(q);
  }
}

/**
 * 一棵树（或一丛竹）：trunk = 树干和枝（竹子是竹竿，用竹竿材质），leaves = 叶片卡片。
 * height 不给用 SPECIES 的默认高；detail 'low'（山上几万棵实例）卡片和面数少一些。
 */
export function buildSpeciesTree(kind: Species, seed: number, o: { height?: number; detail?: 'high' | 'low' | 'far' } = {}): { trunk: THREE.BufferGeometry; leaves: THREE.BufferGeometry } {
  // detail 'far'（2.5–5 公里的中景）：叶片约三成、每片放大 1.7 倍，树干照做但调用方可以不画
  const r = rng(seed * 2654435761 + 7), H = o.height ?? SPECIES[kind].height, k = H / SPECIES[kind].height, far = o.detail === 'far', lo = o.detail === 'low' || far;
  const cs = far ? 1.7 : 1;
  // 'far' 也要树干（12-03 用户："你画的许多树木没有树干"——中景原来只画叶片）：四棱一段，松、枫香的侧枝藏在叶团里不画，苦槠、樟树的粗枝要画（不然树冠悬空）
  const cardK = far ? 0.3 : lo ? 0.6 : 1, T = far ? { sides: 4, segs: 1 } : lo ? { sides: 6, segs: 3 } : { sides: 9, segs: 5 }, B = far ? { sides: 4, segs: 1 } : lo ? { sides: 4, segs: 2 } : { sides: 6, segs: 3 };
  const wood: THREE.BufferGeometry[] = [], cards: THREE.BufferGeometry[] = [];
  const clumpK = (out: THREE.BufferGeometry[], c: V3, rx: number, ry: number, rz: number, n: number, size: number, rr: () => number, crown: V3, hang = false) => clump(out, c, rx, ry, rz, Math.max(2, Math.round(n)), size * cs, rr, crown, hang);
  const lean = () => V((r() - 0.5) * 0.06 * H, 0, (r() - 0.5) * 0.06 * H);
  const dirAt = (az: number, up: number, len: number) => V(Math.cos(az) * Math.cos(up) * len, Math.sin(up) * len, Math.sin(az) * Math.cos(up) * len);

  if (kind === 'pine') {
    const top = V(0, H * 0.94, 0).add(lean()), base = V(0, -0.3, 0), crown = V(top.x, H * 0.8, top.z);
    wood.push(limb(base, top, 0.022 * H, 0.006 * H, r, { ...T, bend: 0.05, flare: 0.3 }));
    const nb = 6 + Math.floor(r() * 4);
    for (let i = 0; i < nb; i++) {
      const t = 0.56 + (i / nb) * 0.34 + (r() - 0.5) * 0.04, b0 = base.clone().lerp(top, t);
      const len = (1.4 + r() * 1.8) * k * (1.15 - (t - 0.56) * 1.4), az = r() * Math.PI * 2 + i * 2.4, tip = b0.clone().add(dirAt(az, 0.15 + r() * 0.35, len));
      if (!far) wood.push(limb(b0, tip, 0.006 * H, 0.0015 * H, r, { ...B, bend: 0.15 }));
      clumpK(cards, tip.clone().add(V(0, 0.15 * k, 0)), (1.2 + r() * 0.8) * k, (0.42 + r() * 0.15) * k, (1.2 + r() * 0.8) * k, Math.round((22 + r() * 6) * cardK), 1.3 * k, r, crown);
    }
    clumpK(cards, top.clone(), 1.5 * k, 0.6 * k, 1.5 * k, Math.round(24 * cardK), 1.3 * k, r, crown);
  } else if (kind === 'kuzhu' || kind === 'camphor') {
    const camph = kind === 'camphor';
    const fork = V(0, H * (camph ? 0.28 : 0.4), 0).add(lean().multiplyScalar(0.4)), base = V(0, -0.3, 0), crown = V(fork.x, H * (camph ? 0.6 : 0.7), fork.z);
    wood.push(limb(base, fork, (camph ? 0.04 : 0.03) * H, (camph ? 0.03 : 0.022) * H, r, { ...T, bend: 0.06, flare: 0.45 }));
    const nl = camph ? 5 + Math.floor(r() * 2) : 5;
    for (let i = 0; i < nl; i++) {
      const az = (i / nl) * Math.PI * 2 + r() * 0.7, reach = H * (camph ? 0.3 + r() * 0.12 : 0.15 + r() * 0.07);
      const end = V(fork.x + Math.cos(az) * reach, H * (camph ? 0.5 + r() * 0.15 : 0.62 + r() * 0.14), fork.z + Math.sin(az) * reach);
      wood.push(limb(fork, end, (camph ? 0.02 : 0.015) * H, 0.005 * H, r, { ...B, bend: 0.12 }));
      for (let j = 0; j < 2; j++) { // 每根粗枝梢头再分两叉，各挂一团
        const tip = end.clone().add(dirAt(az + (j ? 0.6 : -0.6), 0.5 + r() * 0.4, (1.2 + r() * 1.2) * k));
        wood.push(limb(end, tip, 0.005 * H, 0.002 * H, r, { ...B, bend: 0.15 }));
        const rr = (camph ? 2.2 + r() * 0.8 : 2.1 + r() * 0.6) * k;
        clumpK(cards, tip, rr, rr * (camph ? 0.62 : 0.9), rr, Math.round((camph ? 20 : 28) * cardK), (camph ? 1.5 : 1.85) * k, r, crown);
      }
    }
    clumpK(cards, V(fork.x, H * (camph ? 0.72 : 0.86), fork.z), (camph ? 2.6 : 2.4) * k, (camph ? 1.3 : 2.0) * k, (camph ? 2.6 : 2.4) * k, Math.round((camph ? 22 : 30) * cardK), (camph ? 1.5 : 1.85) * k, r, crown);
    for (let i = 0; i < 4; i++) { // 树冠里面补几团，各团连成一片，不是分开的绒球
      const az = i * 1.57 + r(), d = H * (camph ? 0.2 : 0.11);
      clumpK(cards, V(fork.x + Math.cos(az) * d, H * (camph ? 0.64 : 0.72), fork.z + Math.sin(az) * d), (camph ? 2.4 : 2.2) * k, (camph ? 1.2 : 1.8) * k, (camph ? 2.4 : 2.2) * k, Math.round((camph ? 16 : 24) * cardK), (camph ? 1.5 : 1.85) * k, r, crown);
    }
  } else if (kind === 'sweetgum') {
    const top = V(0, H * 0.97, 0).add(lean()), base = V(0, -0.3, 0), crown = V(top.x, H * 0.66, top.z);
    wood.push(limb(base, top, 0.02 * H, 0.004 * H, r, { ...T, bend: 0.04, flare: 0.35 }));
    const nb = 8 + Math.floor(r() * 3);
    for (let i = 0; i < nb; i++) {
      const t = 0.36 + (i / nb) * 0.56, b0 = base.clone().lerp(top, t), az = i * 2.4 + r() * 0.6;
      const len = (1.6 + r() * 1.4) * k * (1.25 - t), tip = b0.clone().add(dirAt(az, 0.6 + r() * 0.3, len));
      if (!far) wood.push(limb(b0, tip, 0.006 * H, 0.0015 * H, r, { ...B, bend: 0.12 }));
      const rr = (1.5 + r() * 0.5) * k * (1.3 - t);
      clumpK(cards, tip, rr, rr * 0.9, rr, Math.round((13 + r() * 4) * cardK), 1.25 * k, r, crown);
    }
    clumpK(cards, top.clone().add(V(0, -0.6 * k, 0)), 1.0 * k, 1.4 * k, 1.0 * k, Math.round(12 * cardK), 1.2 * k, r, crown);
  } else { // 毛竹：一丛
    const n = (lo ? 8 : 12) + Math.floor(r() * 4), crown = V(0, H * 0.75, 0);
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 1.6 * k, h = H * (0.75 + r() * 0.35);
      const b0 = V(Math.cos(a) * d, -0.2, Math.sin(a) * d), out = 0.05 + r() * 0.08;
      const tip = V(b0.x + Math.cos(a) * h * out, h, b0.z + Math.sin(a) * h * out);
      wood.push(limb(b0, tip, 0.07 + r() * 0.03, 0.02, r, { sides: lo ? 5 : 6, segs: lo ? 3 : 5, bend: 0.07 }));
      for (let j = 0; j < (lo ? 5 : 8); j++) { // 上半截一簇簇竹叶，往下挂
        const t = 0.5 + (j / 8) * 0.5 + r() * 0.04, p = b0.clone().lerp(tip, t);
        clumpK(cards, p, 0.9 * k, 0.45 * k, 0.9 * k, lo ? 4 : 5, 1.5 * k, r, crown, true);
      }
    }
  }
  const strip = (gs: THREE.BufferGeometry[]) => gs.map((g) => { for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a); return g.index ? g.toNonIndexed() : g; });
  return { trunk: mergeGeometries(strip(wood)), leaves: mergeGeometries(strip(cards)) };
}

/**
 * 远景贴片（5 公里外）：每种树一张树影贴图（透明底，宽高比 aspect，高 = 树高）。树干一道深褐线，树冠按树种的轮廓用该树的叶片贴图填，
 * 轮廓边是许多小圆拼的（参差），下半部压暗。几公里外一棵树只有几个像素，贴片和 3D 树看不出差别，顶点只有约百分之一（2026-12-03）。
 */
export const BILLBOARD_ASPECT: Record<Species, number> = { pine: 0.62, kuzhu: 0.8, sweetgum: 0.48, camphor: 1.1, bamboo: 0.62 };
export function speciesBillboardTexture(kind: Species): THREE.CanvasTexture {
  const key = 'bb3-' + kind, hit = texCache.get(key); if (hit) return hit;
  const H = 256, W = Math.round(H * BILLBOARD_ASPECT[kind]), c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!, r = rng(kind.length * 131 + 17);
  const leaf = speciesLeafTexture(kind).image as HTMLCanvasElement;
  const pat = g.createPattern(leaf, 'repeat')!; pat.setTransform(new DOMMatrix().scale(0.45));
  // 树冠轮廓：几个椭圆（中心 x、y 按 0–1，y 从下往上；半轴按 W、H）
  const E: Record<Species, [number, number, number, number][]> = {
    pine: [[0.5, 0.9, 0.3, 0.07], [0.35, 0.8, 0.28, 0.06], [0.66, 0.74, 0.3, 0.06], [0.45, 0.66, 0.26, 0.05], [0.6, 0.6, 0.2, 0.045]],
    kuzhu: [[0.5, 0.7, 0.42, 0.26], [0.32, 0.6, 0.2, 0.14], [0.7, 0.62, 0.2, 0.14], [0.5, 0.86, 0.26, 0.1]],
    sweetgum: [[0.5, 0.62, 0.4, 0.32], [0.5, 0.88, 0.22, 0.1]],
    camphor: [[0.5, 0.6, 0.46, 0.2], [0.26, 0.54, 0.22, 0.12], [0.74, 0.54, 0.22, 0.12], [0.5, 0.74, 0.3, 0.1]],
    bamboo: [[0.3, 0.72, 0.14, 0.24], [0.5, 0.8, 0.16, 0.2], [0.7, 0.7, 0.14, 0.24], [0.42, 0.6, 0.18, 0.16], [0.6, 0.58, 0.16, 0.15]],
  };
  const crownBase = Math.min(...E[kind].map(([, y, , ry]) => y - ry));
  g.strokeStyle = kind === 'bamboo' ? '#5f7a3c' : '#3a2e25'; g.lineWidth = kind === 'bamboo' ? 4 : 7; // 原来 2 / 3 像素，远看树干看不见（12-03 用户）
  for (const dx of kind === 'bamboo' ? [-0.16, -0.05, 0.06, 0.15] : [0]) { g.beginPath(); g.moveTo(W * (0.5 + dx), H); g.lineTo(W * (0.5 + dx * 0.8), H * (1 - crownBase - 0.05)); g.stroke(); }
  g.fillStyle = pat;
  for (const [cx, cy, rx, ry] of E[kind]) for (let k = 0; k < 140; k++) { // 小圆拼出参差的轮廓
    const a = r() * Math.PI * 2, d = Math.sqrt(r());
    const x = W * (cx + Math.cos(a) * rx * d), y = H * (1 - (cy + Math.sin(a) * ry * d)), rad = 3 + r() * 5;
    g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
  }
  g.globalCompositeOperation = 'source-atop'; // 下半部压暗（树冠背光面）
  const grd = g.createLinearGradient(0, H * (1 - 0.95), 0, H * (1 - crownBase)); grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(1, 'rgba(0,0,0,0.2)');
  g.fillStyle = grd; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over';
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; texCache.set(key, t); return t;
}

/** 远景贴片的几何：底边中点在原点、高 = 树种默认高，法线朝上（远看和地面一样受光） */
export function speciesBillboardGeometry(kind: Species): THREE.BufferGeometry {
  const H = SPECIES[kind].height, g = new THREE.PlaneGeometry(H * BILLBOARD_ASPECT[kind], H);
  g.translate(0, H / 2, 0);
  const n = g.getAttribute('normal'); for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  return g;
}
