import * as THREE from 'three';
import { barkMaterial } from '../scene/vegetation';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildTree, SHAPES } from './tree';
import { createLeafMaterial } from '../scene/vegetation';

/**
 * 1910 年代的两座砖塔：
 * - 雷峰塔：吴越 975 年建，明嘉靖年间木檐被焚，只剩赤红的砖砌塔芯；1924 年 9 月 25 日倒塌。
 * - 保俶塔：宝石山顶的细高实心砖塔（1933 年重修以前的样子）。
 * 考据见 docs/research/雷峰塔.md、保俶塔.md；参数见 data/features/leifengta.json、baochuta.json。
 */

/** 一圈截面：离地高度 y、角半径 r（中心到角） */
export interface Ring { y: number; r: number }

/**
 * 正多边形塔身：相邻两圈之间一圈四边形，平面着色；UV 以米计（u 沿周长，v 沿高）。
 * chamfer：棱角倒掉的比例（0–0.5，风化的塔棱角发圆）；jitter：每个点半径随机起伏的比例（风化、缺砖）。
 */
function polyPrism(rings: Ring[], n: number, rot = 0, opt: { chamfer?: number; jitter?: number; seed?: number } = {}): THREE.BufferGeometry {
  const ch = opt.chamfer ?? 0, jit = opt.jitter ?? 0;
  let sd = opt.seed ?? 1;
  const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const ringPts = rings.map((rg) => {
    const C = Array.from({ length: n }, (_, j) => {
      const t = rot + (j / n) * Math.PI * 2;
      return [rg.r * Math.cos(t), rg.r * Math.sin(t)];
    });
    let pts: number[][] = C;
    if (ch > 0) {
      pts = [];
      for (let j = 0; j < n; j++) {
        const c = C[j], pv = C[(j + n - 1) % n], nx = C[(j + 1) % n];
        pts.push([c[0] + ch * (pv[0] - c[0]), c[1] + ch * (pv[1] - c[1])], [c[0] + ch * (nx[0] - c[0]), c[1] + ch * (nx[1] - c[1])]);
      }
    }
    if (jit > 0 && rg.r > 0.05) pts = pts.map(([x, z]) => { const k = 1 + jit * (rnd() * 2 - 1); return [x * k, z * k]; });
    return pts;
  });
  const m = ringPts[0].length;
  const pos: number[] = [];
  const uv: number[] = [];
  let v0 = 0;
  for (let i = 0; i < rings.length - 1; i++) {
    const A = ringPts[i], B = ringPts[i + 1];
    const dy = rings[i + 1].y - rings[i].y;
    const dr = (rings[i + 1].r - rings[i].r) * Math.cos(Math.PI / n);
    const slant = Math.hypot(dy, dr);
    let u = 0;
    for (let k = 0; k < m; k++) {
      const k1 = (k + 1) % m;
      const w = Math.hypot(A[k1][0] - A[k][0], A[k1][1] - A[k][1]);
      const q = [[A[k][0], rings[i].y, A[k][1]], [A[k1][0], rings[i].y, A[k1][1]], [B[k1][0], rings[i + 1].y, B[k1][1]], [B[k][0], rings[i + 1].y, B[k][1]]];
      const quv = [[u, v0], [u + w, v0], [u + w, v0 + slant], [u, v0 + slant]];
      for (const t of [0, 2, 1, 0, 3, 2]) {
        pos.push(...q[t]);
        uv.push(quv[t][0], quv[t][1]);
      }
      u += w;
    }
    v0 += slant;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** 阶梯状叠涩：从 r0 起往外挑 steps 皮，每皮高 dh、挑出 dr（都按半径比例） */
function corbel(rings: Ring[], yTop: number, r: number, steps: number, dh: number, dr: number, from: number) {
  let y = yTop - steps * dh, k = from;
  rings.push({ y, r: r * k });
  for (let s = 0; s < steps; s++) {
    k += dr;
    rings.push({ y, r: r * k });
    y += dh;
    rings.push({ y, r: r * k });
  }
}

/** 砖面贴图（一张代表 tile×tile 米）：一皮皮的砖缝、风化的深浅斑块 */
function brickTexture(base: string, tile: number, seed: number): THREE.CanvasTexture {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  // 风化斑块
  for (let k = 0; k < 120; k++) {
    const x = rnd() * S, y = rnd() * S, r = 10 + rnd() * 50;
    g.fillStyle = rnd() < 0.55 ? `rgba(30,22,18,${0.05 + rnd() * 0.07})` : `rgba(235,220,200,${0.03 + rnd() * 0.05})`;
    g.beginPath();
    g.ellipse(x, y, r, r * (0.4 + rnd() * 0.6), rnd() * 3, 0, Math.PI * 2);
    g.fill();
  }
  // 竖向水渍
  for (let k = 0; k < 40; k++) {
    const x = rnd() * S, w = 3 + rnd() * 14, y = rnd() * S * 0.6;
    const grd = g.createLinearGradient(0, y, 0, y + S * (0.2 + rnd() * 0.4));
    grd.addColorStop(0, 'rgba(20,16,12,0.16)');
    grd.addColorStop(1, 'rgba(20,16,12,0)');
    g.fillStyle = grd;
    g.fillRect(x, y, w, S);
  }
  // 砖：一皮约 0.1 米，砖长约 0.38 米
  const course = (S / tile) * 0.1, brick = (S / tile) * 0.38;
  for (let row = 0, y = 0; y < S; row++, y += course) {
    g.fillStyle = 'rgba(20,14,10,0.35)';
    g.fillRect(0, y, S, 1.5);
    const off = (row % 2) * brick * 0.5;
    for (let x = -off; x < S; x += brick) {
      g.fillRect(x, y, 1.2, course);
      if (rnd() < 0.18) {
        // 个别砖颜色不同
        g.fillStyle = rnd() < 0.5 ? 'rgba(25,18,12,0.18)' : 'rgba(240,225,205,0.12)';
        g.fillRect(x + 1, y + 1.5, brick - 2, course - 2);
        g.fillStyle = 'rgba(20,14,10,0.35)';
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / tile, 1 / tile);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** 直棂窗：浅色窗格里一格格深色空当 */
function latticeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#5e554b';
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#0f0b09';
  // 3×3 方孔，窗棂粗
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) g.fillRect(6 + i * 19, 6 + j * 19, 14, 14);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 正多边形第 j 个面的中心方位角和外法线 */
function face(n: number, j: number, rot: number) {
  const t = rot + ((j + 0.5) / n) * Math.PI * 2;
  return { t, nx: Math.cos(t), nz: Math.sin(t) };
}

/** 贴在面上的一块平面（洞口、梁孔、窗），shape 在面内坐标（x 沿面宽，y 向上） */
function onFace(geo: THREE.BufferGeometry, n: number, j: number, rot: number, r: number, y: number, out = 0.04): THREE.BufferGeometry {
  const { t } = face(n, j, rot);
  const apothem = r * Math.cos(Math.PI / n);
  const g = geo.clone();
  g.rotateY(-t + Math.PI / 2); // 平面默认朝 +z，转到朝外
  g.translate((apothem + out) * Math.cos(t), y, (apothem + out) * Math.sin(t));
  return g;
}

/** 尖拱形洞口：矩形下段 + 尖拱 */
function archPath(w: number, h: number, pointed = true): THREE.Shape {
  const s = new THREE.Shape();
  const r = w / 2;
  const hs = Math.max(0.1, h - r * (pointed ? 1.4 : 1));
  s.moveTo(-r, 0);
  s.lineTo(r, 0);
  s.lineTo(r, hs);
  if (pointed) s.quadraticCurveTo(r, hs + r * 1.1, 0, hs + r * 1.4);
  else s.absarc(0, hs, r, 0, Math.PI, false);
  if (pointed) s.quadraticCurveTo(-r, hs + r * 1.1, -r, hs);
  s.lineTo(-r, 0);
  return s;
}
function rectPath(w: number, h: number): THREE.Shape {
  return new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(w / 2, h), new THREE.Vector2(-w / 2, h)]);
}

/**
 * 墙面探测：从塔外水平朝塔心打射线，打到塔身模型的点就是真实墙面（塔身逐层收分、叠涩、倒角、风化起伏，
 * 用固定半径估算会差半米以上，洞口、青苔、草就浮在墙外——用户 2026-12-01 截图）。
 * side(t, u, y)：方向角 t（面的朝向）、沿面横移 u（和 onFace 的面内 x 同向）、高度 y；down(x, z, y)：从上往下打。
 */
type Probe = {
  side(t: number, u: number, y: number): { p: THREE.Vector3; n: THREE.Vector3; out: number } | null;
  down(x: number, z: number, yFrom: number): number | null;
};
function wallProbe(geo: THREE.BufferGeometry, far: number): Probe {
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  mesh.updateMatrixWorld(true);
  const rc = new THREE.Raycaster();
  const o = new THREE.Vector3(), d = new THREE.Vector3();
  return {
    side(t, u, y) {
      const c = Math.cos(t), sn = Math.sin(t);
      o.set(c * far + sn * u, y, sn * far - c * u);
      d.set(-c, 0, -sn);
      rc.set(o, d);
      rc.far = far * 2;
      const h = rc.intersectObject(mesh, false)[0];
      if (!h || !h.face) return null;
      const nrm = h.face.normal.clone();
      if (nrm.x * c + nrm.z * sn < 0) nrm.negate();
      return { p: h.point.clone(), n: nrm, out: h.point.x * c + h.point.z * sn };
    },
    down(x, z, yFrom) {
      o.set(x, yFrom, z);
      d.set(0, -1, 0);
      rc.set(o, d);
      rc.far = 60;
      const h = rc.intersectObject(mesh, false)[0];
      return h ? h.point.y : null;
    },
  };
}

/**
 * 墙上的凹洞（洞口、梁孔、拱龛）：有深度的黑色壁龛，前沿刚好露出真实墙面、跟着墙面的收分倾斜，边缘埋在墙里。
 * 原来是一片离墙 0.22 米的竖直薄板，侧面看和塔身完全分开（用户 2026-12-01）。
 */
function niche(probe: Probe, shape: THREE.Shape, t: number, u0: number, yb: number, depth: number, gap = 0.03, centerOnly = false): THREE.BufferGeometry | null {
  const pts = shape.getPoints();
  let w = 0, h = 0;
  for (const q of pts) { w = Math.max(w, Math.abs(q.x) * 2); h = Math.max(h, q.y); }
  const outAt = (u: number, yy: number) => probe.side(t, u0 + u, yy)?.out ?? null;
  const bot = outAt(0, yb + h * 0.05), top = outAt(0, yb + h * 0.95);
  if (bot === null || top === null) return null;
  const b = (top - bot) / (h * 0.9);
  let a = -Infinity;
  // 大洞口按最凸的一点放（边缘不被墙吃掉）；小方孔按中心放（否则墙面凹处露出侧面，像凸出来的小方块）
  for (const u of centerOnly ? [0] : [-w * 0.48, 0, w * 0.48]) for (const f of centerOnly ? [0.5] : [0.02, 0.5, 0.98]) {
    const v = outAt(u, yb + h * f);
    if (v !== null) a = Math.max(a, v - b * h * f);
  }
  a += gap;
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 6 });
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), yy = pos.getY(i), z = pos.getZ(i) - depth;
    pos.setXYZ(i, x + u0, yy + yb, z + a + b * yy);
  }
  g.computeVertexNormals();
  g.rotateY(-t + Math.PI / 2);
  return g;
}

/** 塔上长的灌木和小树（老照片里两座塔的顶上、线脚上都有） */
/**
 * 塔上的草木（老照片：保俶塔 1919 甘博、雷峰塔 1920 Bristol）——都很小，一撮一撮的：
 * h < 0.9 草撮（叶片小、往下垂，挂在檐口、叠涩上）；0.9–1.4 矮灌木；> 1.4 小树苗（只在雷峰塔残顶上有两棵）。
 * 2026-12-01 用户：长一些叶子草之类，不要太大的草和叶子，按老照片。
 */
/**
 * 墙面青苔、藤蔓：和断桥、锦带桥侧墙上的一样（同色叶片卡片贴墙），但只零星几处（用户 2026-12-01：参考桥上的，少量即可）。
 * 每面只放在两侧靠棱角处，避开正中的门窗；多在每层墙根和檐口下（背阴积水），往上变少。
 */
let mossMat: THREE.MeshStandardMaterial | undefined;
function wallMoss(
  probe: Probe, storeys: { y: number; h: number; r: number }[], n: number, rot: number, clearHalf: number,
  count: number, size: [number, number], seed: number,
): THREE.Mesh | null {
  let sd = seed;
  const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const cards: THREE.BufferGeometry[] = [];
  const zAxis = new THREE.Vector3(0, 0, 1), q4 = new THREE.Quaternion();
  let tries = 0;
  while (cards.length < count && tries++ < count * 30) {
    // 下面几层多、往上少
    const i = Math.min(storeys.length - 1, Math.floor(Math.pow(rnd(), 1.3) * storeys.length));
    const st = storeys[i];
    const fw = 2 * st.r * Math.sin(Math.PI / n);
    const u = (rnd() * 2 - 1) * (fw / 2 - 0.25);
    if (Math.abs(u) < clearHalf) continue;
    // 四成在墙根、四分之一在檐口下，其余随机散在墙面上（用户 2026-12-01：太少，再随机多分布一些）
    const pick = rnd();
    const y = pick < 0.4 ? st.y + 0.1 + Math.pow(rnd(), 2) * st.h * 0.3
      : pick < 0.65 ? st.y + st.h * (0.95 - Math.pow(rnd(), 2) * 0.2)
        : st.y + st.h * (0.1 + rnd() * 0.85);
    // 打到真实墙面上，按那一点墙面的朝向贴（原来离墙 0.24 米竖着放，侧面看悬在空中）
    const hit = probe.side(face(n, Math.floor(rnd() * n), rot).t, u, y);
    if (!hit) continue;
    const sz = size[0] + rnd() * (size[1] - size[0]);
    const g = new THREE.PlaneGeometry(sz, sz);
    g.rotateZ(rnd() * Math.PI * 2);
    g.applyQuaternion(q4.setFromUnitVectors(zAxis, hit.n));
    g.translate(hit.p.x + hit.n.x * 0.04, hit.p.y + hit.n.y * 0.04, hit.p.z + hit.n.z * 0.04);
    const nn = g.getAttribute('normal'), ln = hit.n.clone().add(new THREE.Vector3(0, 0.6, 0)).normalize();
    for (let k = 0; k < nn.count; k++) nn.setXYZ(k, ln.x, ln.y, ln.z);
    cards.push(g);
  }
  if (!cards.length) return null;
  return new THREE.Mesh(mergeGeometries(cards), (mossMat ??= createLeafMaterial('#7f8d5c')));
}

let plantMat: THREE.MeshStandardMaterial | undefined;
function plants(spots: { x: number; y: number; z: number; h: number }[], seed: number): THREE.Group {
  const g = new THREE.Group();
  // 叶色压深：老照片里塔上的草木是深色的，默认叶片太嫩绿。
  // 用 createLeafMaterial 新建，不能 clone()：clone 不带 onBeforeCompile 里的透明度修正，叶子会被全剪掉
  const lm = (plantMat ??= createLeafMaterial('#8a9672'));
  const trunkMat = barkMaterial(); // 共用树皮材质（12-03 所有树干）
  spots.forEach((p, i) => {
    const shape = p.h > 1.4
      ? { ...SHAPES.mid, height: p.h, crownRadius: p.h * 0.28, trunkRadius: 0.04, cards: 18, cardSize: 0.45, branches: 3 }
      : p.h >= 0.9
        ? { ...SHAPES.shrub, height: p.h, crownRadius: p.h * 0.5, cards: 12, cardSize: 0.32 }
        : { ...SHAPES.shrub, height: p.h, crownCenter: 0.35, crownRadius: p.h * 0.6, crownSquash: 0.7, cards: 8, cardSize: 0.22, droop: 0.7 };
    const { trunk, leaves } = buildTree(shape, seed + i * 17);
    const t = new THREE.Group();
    if (trunk) t.add(new THREE.Mesh(trunk, trunkMat));
    t.add(new THREE.Mesh(leaves, lm));
    t.position.set(p.x, p.y, p.z);
    t.rotation.y = i * 2.3;
    g.add(t);
  });
  return g;
}

export interface LeifengParams {
  /** 底层角半径（米） */
  baseRadius: number;
  /** 各层高度，从下往上（最上一层是残层） */
  storeys: number[];
  /** 各层相对底层的半径比例 */
  taper: number[];
  /** 塔脚被掏空的高度（米） */
  undercut: number;
  /** 顶上残堆高度 */
  crown: number;
  /** 台基：对边距、高 */
  platform: { acrossFlats: number; height: number };
  /** 砖色（不给 = 雷峰塔的赤红 #7a6155）。2026-12-05 北高峰塔：灰砖 */
  brickColor?: string;
  /** 洞口、梁孔大小比例（不给 = 1）。小塔用 0.4–0.5 */
  holeScale?: number;
}

/** 雷峰塔（1910 年代）：八角形砖砌塔芯残体 */
export function createLeifengRuin(p: LeifengParams): THREE.Group {
  const n = 8, rot = Math.PI / 8;
  const grp = new THREE.Group();
  // 赤红的砖（“通体赤红”），风化发暗；反照率约 0.2
  // 贴图底色加斑块后反照率只有约 0.11，背光面发黑；颜色按线性值乘约 1.7、底色偏灰褐，到约 0.19（背光面不发黑、受光面不发粉，2026-12-01）
  const brick = new THREE.MeshStandardMaterial({ map: brickTexture(p.brickColor ?? '#7a6155', 4, 7), roughness: 0.95, metalness: 0, color: new THREE.Color().setRGB(1.0, 0.95, 0.95, THREE.LinearSRGBColorSpace) }); // 2026-12-01 晴天天光 0.22 → 0.9 后，乘 1.7 显得浅粉，压回 1.0（老照片深赭红）
  const dark = new THREE.MeshStandardMaterial({ color: '#140e0b', roughness: 1, metalness: 0, side: THREE.DoubleSide });
  const lime = new THREE.MeshStandardMaterial({ color: '#d8d4c8', roughness: 0.95, metalness: 0 });
  const R0 = p.baseRadius;

  // 台基：削平的山顶上一圈八角形石台
  const pr = p.platform.acrossFlats / 2 / Math.cos(Math.PI / n);
  grp.add(new THREE.Mesh(polyPrism([{ y: -3, r: pr * 1.02 }, { y: p.platform.height, r: pr }, { y: p.platform.height, r: 0.01 }], n, rot),
    new THREE.MeshStandardMaterial({ map: brickTexture('#8a8278', 4, 3), roughness: 0.95 })));
  const y0 = p.platform.height;

  // 塔身轮廓：每层下段微收，上沿叠涩挑出，上一层再缩进
  const rings: Ring[] = [];
  let y = y0;
  p.storeys.forEach((h, i) => {
    const r = R0 * p.taper[i];
    const last = i === p.storeys.length - 1;
    if (i === 0 && p.undercut > 0) {
      // 塔脚被掏空：先是一圈缩进的芯，掏空以上恢复
      rings.push({ y, r: r * 0.8 }, { y: y + p.undercut, r: r * 0.8 }, { y: y + p.undercut, r });
    } else {
      rings.push({ y, r });
    }
    if (last) {
      rings.push({ y: y + h, r: r * 0.92 });
    } else {
      // 轮廓基本平直地往上收（像子弹头），层间只是浅浅一道叠涩（用户给的老照片，2026-12-01 改）
      rings.push({ y: y + h - 1.0, r: r * 0.975 });
      corbel(rings, y + h, r, 3, 0.3, 0.012, 0.975);
    }
    y += h;
  });
  const topY = y;
  const topR = rings[rings.length - 1].r;
  rings.push({ y: topY, r: 0.01 }); // 塔身顶封平（原来开口，残顶和塔身之间看得进塔芯，2026-12-03 用户：顶和下面怎么有空隙）
  // 风化：棱角倒掉三成，每个点半径起伏 ±4%（照片里残塔轮廓几乎发圆、坑坑洼洼）
  const body = polyPrism(rings, n, rot, { chamfer: 0.28, jitter: 0.025, seed: 21 });
  // 顶：圆秃的残堆，坡面不平
  const crown = new THREE.SphereGeometry(topR * 0.92, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2).toNonIndexed();
  const cp = crown.getAttribute('position');
  for (let i = 0; i < cp.count; i++) {
    const x = cp.getX(i), z = cp.getZ(i), yy = cp.getY(i);
    const k = 1 + 0.07 * Math.sin(x * 1.3 + z * 0.7) * Math.cos(z * 1.1 - x * 0.4);
    // 残顶一侧尖起一个残角（老照片）
    const peak = Math.exp(-((x - topR * 0.2) ** 2 + (z + topR * 0.1) ** 2) / (topR * topR * 0.15));
    // 起伏和残角从底边往上才加（w：底边 0、顶上 1），底边一圈固定贴在塔身顶面上。原来残角连底边一起抬起，残顶底下悬空一圈（2026-12-03）
    const w = Math.min(1, yy / (topR * 0.92) * 3), kk = 1 + (k - 1) * w;
    cp.setXYZ(i, x * kk, topY - 0.05 + (yy / (topR * 0.92)) * p.crown * kk + peak * p.crown * 0.8 * w, z * kk);
  }
  crown.computeVertexNormals();
  const shellGeo = mergeGeometries([body, crown])!;
  grp.add(new THREE.Mesh(shellGeo, brick));
  const probe = wallProbe(shellGeo, R0 * 4);

  if (p.undercut > 0) {
  // 塔脚：面中间的砖被掏空，各角剩下砖墩接着上面的塔角；墩脚最下一截抹白（照片里很显眼）
  const piers: THREE.BufferGeometry[] = [], feet: THREE.BufferGeometry[] = [];
  const limeH = Math.min(1.1, p.undercut * 0.45);
  for (let j = 0; j < n; j++) {
    const t = rot + (j / n) * Math.PI * 2;
    const rr = R0 * 0.9, sz = R0 * 0.3;
    const up = new THREE.BoxGeometry(sz, p.undercut - limeH, sz);
    up.rotateY(-t + Math.PI / 4);
    up.translate(rr * Math.cos(t), y0 + limeH + (p.undercut - limeH) / 2, rr * Math.sin(t));
    piers.push(up);
    const ft = new THREE.BoxGeometry(sz * 1.08, limeH, sz * 1.08);
    ft.rotateY(-t + Math.PI / 4);
    ft.translate(rr * Math.cos(t), y0 + limeH / 2, rr * Math.sin(t));
    feet.push(ft);
  }
  grp.add(new THREE.Mesh(mergeGeometries(piers), brick));
  grp.add(new THREE.Mesh(mergeGeometries(feet), lime));
  }

  // 洞口：每层隔一面一个又高又窄的尖拱洞（底层是门），错层交替
  const holes: THREE.BufferGeometry[] = [];
  y = y0;
  p.storeys.forEach((h, i) => {
    const r = R0 * p.taper[i];
    if (i < p.storeys.length - 1) {
      for (let j = 0; j < n; j++) {
        // 每层每面都开一个同样大小的高窄尖拱洞，各层上下对齐（用户：新开的窗要和原来的洞差不多大，2026-12-01）；
        // 底层一组面是门，另一组面是同样的高拱洞
        if ((p.holeScale ?? 1) < 1 && j % 2 === 1) continue; // 小塔（北高峰塔）：洞口隔一面开一个，不是每面都开
        const door = i === 0 && j % 2 === 0;
        const hs = p.holeScale ?? 1;
        const w = (door ? 2.4 : 1.5 + 0.35 * ((j * 7 + i * 3) % 3) / 2) * hs;
        const hh = (door ? h * 0.5 : i === 0 ? h * 0.42 : h * 0.75) * (hs < 1 ? 0.75 : 1);
        const base = i === 0 ? p.undercut + 0.2 : 0.5 * hs + 0.2 * (1 - hs);
        // 离墙面放出 0.22 米：墙面有起伏、每层往上收，贴太近会被墙吃掉一半（2026-12-01）
        const g = niche(probe, archPath(w, hh), face(n, j, rot).t, 0, y + base, 0.7);
        if (g) holes.push(g);
      }
    }
    if (i === p.storeys.length - 1) {
      // 残顶层：每面一个小拱龛（老照片顶上那几个）；小塔隔一面一个
      for (let j = 0; j < n; j++) {
        if ((p.holeScale ?? 1) < 1 && j % 2 === 0) continue;
        const g = niche(probe, archPath(0.8 * (p.holeScale ?? 1), 1.7 * (p.holeScale ?? 1), false), face(n, j, rot).t, 0, y + 1.2 * (p.holeScale ?? 1), 0.4);
        if (g) holes.push(g);
      }
    }
    if (i < p.storeys.length - 1 && (p.holeScale ?? 1) >= 1) {
      // 梁孔：叠涩下面一排方孔（小塔不开：孔太小，只剩噪点）
      for (let j = 0; j < n; j++) {
        const fw = 2 * r * Math.sin(Math.PI / n);
        for (let u = -fw / 2 + 0.7; u < fw / 2 - 0.5; u += 1.1) {
          const g = niche(probe, rectPath(0.28, 0.28), face(n, j, rot).t, u, y + h - 1.74, 0.3, 0.01, true);
          if (g) holes.push(g);
        }
      }
    }
    y += h;
  });
  grp.add(new THREE.Mesh(mergeGeometries(holes.map((g) => (g.index ? g.toNonIndexed() : g))), dark));

  // 顶上、线脚上的草木（1920 照片）：残顶一层矮灌木和草，两棵小树苗；顶边一圈往下垂的草；
  // 上面三层叠涩零星小草撮，中段偶尔一撮，下半截不长
  const spots: { x: number; y: number; z: number; h: number }[] = [];
  let sd = 11;
  const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  // 残顶：从上往下探测表面（不埋进去、不悬空）
  const crownTop = topY + p.crown * 3 + 2;
  for (let k = 0; k < 34; k++) {
    const t = rnd() * Math.PI * 2, rr = topR * (0.05 + rnd() * 0.8);
    const x = rr * Math.cos(t), z = rr * Math.sin(t), yy = probe.down(x, z, crownTop);
    if (yy !== null) spots.push({ x, y: yy - 0.08, z, h: k < 2 ? 1.6 + rnd() * 0.6 : 0.7 + rnd() * 0.6 });
  }
  // 顶边一圈下垂的草：残顶边上
  for (let k = 0; k < 18; k++) {
    const t = rnd() * Math.PI * 2, rr = topR * 0.88;
    const x = rr * Math.cos(t), z = rr * Math.sin(t), yy = probe.down(x, z, crownTop);
    if (yy !== null) spots.push({ x, y: yy - 0.05, z, h: 0.6 + rnd() * 0.35 });
  }
  // 叠涩上的草撮：先探出上一层墙面，再从上往下探叠涩顶面，坐在叠涩上
  y = y0;
  const NS = p.storeys.length;
  p.storeys.forEach((h, i) => {
    y += h;
    if (i === 0 || i >= NS - 1) return;
    const count = i >= NS - 3 ? 3 : rnd() < 0.5 ? 1 : 0;
    for (let k = 0; k < count; k++) {
      const t = rnd() * Math.PI * 2, wall = probe.side(t, 0, y + 0.5);
      if (!wall) continue;
      const rr = Math.hypot(wall.p.x, wall.p.z) + 0.12;
      const x = rr * Math.cos(t), z = rr * Math.sin(t), yy = probe.down(x, z, y + 0.4);
      spots.push({ x, y: yy !== null && yy > y - 1.2 ? yy - 0.03 : y, z, h: 0.3 + rnd() * 0.3 });
    }
  });
  grp.add(plants(spots, 300));
  // 墙面青苔（零星）：门洞半宽约 0.9–1.2 米，两侧各让 1.4 米
  {
    const st: { y: number; h: number; r: number }[] = [];
    let yy = y0;
    // 底层塔脚被掏空（墙面缩进去），青苔只从掏空部分以上开始，不浮在空洞前面
    p.storeys.forEach((h, i) => { if (i < p.storeys.length - 1) st.push(i === 0 ? { y: yy + p.undercut + 0.3, h: h - p.undercut - 0.3, r: R0 * p.taper[i] } : { y: yy, h, r: R0 * p.taper[i] }); yy += h; });
    const m = wallMoss(probe, st, n, rot, 1.4, 180, [0.35, 0.85], 77);
    if (m) grp.add(m);
  }

  grp.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  grp.userData.kind = '塔'; // 自查用：踩坑清单按类型挑人工检查项
  return grp;
}

export interface BaochuParams {
  /** 塔身底层角半径 */
  baseRadius: number;
  /** 各层高度 */
  storeys: number[];
  /** 顶层相对底层的半径比例 */
  topTaper: number;
  /** 塔基（须弥座）高 */
  plinth: number;
  /** 塔刹高 */
  spire: number;
}

/** 保俶塔（1933 年重修以前）：六面实心砖塔，细高如针，层间一道薄线脚，铁刹 */
export function createBaochuPagoda(p: BaochuParams): THREE.Group {
  const n = 6, rot = Math.PI / 6;
  const grp = new THREE.Group();
  const brick = new THREE.MeshStandardMaterial({ map: brickTexture('#5c544b', 3, 5), roughness: 0.95, metalness: 0, color: new THREE.Color().setRGB(0.6, 0.6, 0.6, THREE.LinearSRGBColorSpace) }); // 晴天天光加强后发白，压暗（老照片深灰）
  const lattice = new THREE.MeshStandardMaterial({ map: latticeTexture(), roughness: 1, side: THREE.DoubleSide });
  const recess = new THREE.MeshStandardMaterial({ color: '#3a332c', roughness: 1, side: THREE.DoubleSide });
  const iron = new THREE.MeshStandardMaterial({ color: '#2c2a28', roughness: 0.7, metalness: 0.4 });
  const R0 = p.baseRadius;
  const N = p.storeys.length;
  const rAt = (i: number) => R0 * (1 - (1 - p.topTaper) * Math.pow(i / (N - 1), 1.3));

  const rings: Ring[] = [{ y: -2, r: R0 * 1.22 }, { y: p.plinth, r: R0 * 1.2 }, { y: p.plinth, r: R0 * 1.08 }, { y: p.plinth + 0.4, r: R0 * 1.08 }];
  let y = p.plinth + 0.4;
  p.storeys.forEach((h, i) => {
    const r = rAt(i);
    rings.push({ y, r }, { y: y + h * 0.6, r: r * 0.985 });
    corbel(rings, y + h, r, 3, 0.18, 0.03, 0.975);
    y += h;
  });
  const topY = y, topR = rAt(N - 1);
  const body = polyPrism(rings, n, rot, { chamfer: 0.06, jitter: 0.01, seed: 9 });
  // 顶：圆收（照片里顶端是圆的）
  const dome = new THREE.SphereGeometry(topR * 0.95, n, 4, rot, Math.PI * 2, 0, Math.PI / 2);
  dome.scale(1, 0.75, 1);
  dome.translate(0, topY, 0);
  const domeNI = dome.toNonIndexed();
  const shellGeo = mergeGeometries([body, domeNI])!;
  grp.add(new THREE.Mesh(shellGeo, brick));
  const probe = wallProbe(shellGeo, R0 * 4);

  // 每层每面正中一个方窗：凹进的窗框里 3×3 方孔（用户给的老照片：每层每面都有）；
  // 线脚下一排砖砌小斗拱
  const marks: THREE.BufferGeometry[] = [];
  const wins: THREE.BufferGeometry[] = [];
  const brackets: THREE.BufferGeometry[] = [];
  y = p.plinth + 0.4;
  p.storeys.forEach((h, i) => {
    const r = rAt(i);
    const fw = 2 * r * Math.sin(Math.PI / n);
    for (let j = 0; j < n; j++) {
      const w = Math.min(1.4, fw * 0.3), hh = w * 1.1;
      const frame = new THREE.PlaneGeometry(w * 1.45, hh * 1.4);
      frame.translate(0, hh * 0.7, 0);
      marks.push(onFace(frame, n, j, rot, r * 0.985, y + h * 0.28 - hh * 0.2, 0.03));
      const win = new THREE.PlaneGeometry(w, hh);
      win.translate(0, hh / 2, 0);
      wins.push(onFace(win, n, j, rot, r * 0.985, y + h * 0.28, 0.05));
      for (let u = -fw / 2 + 0.45; u < fw / 2 - 0.3; u += 0.6) {
        const bk = new THREE.BoxGeometry(0.22, 0.22, 0.3);
        bk.translate(u, 0, 0);
        brackets.push(onFace(bk, n, j, rot, r * 0.975, y + h - 0.7, 0.05));
      }
    }
    y += h;
  });
  grp.add(new THREE.Mesh(mergeGeometries(brackets.map((g) => (g.index ? g.toNonIndexed() : g))), brick));
  grp.add(new THREE.Mesh(mergeGeometries(marks.map((g) => (g.index ? g.toNonIndexed() : g))), recess));
  grp.add(new THREE.Mesh(mergeGeometries(wins.map((g) => (g.index ? g.toNonIndexed() : g))), lattice));

  // 塔刹：覆钵、相轮、宝盖（带挂钩）、宝珠、针
  const s = p.spire;
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, yy: number) => {
    g.translate(0, yy, 0);
    parts.push(g.index ? g.toNonIndexed() : g);
  };
  const base = topY + topR * 0.6;
  add(new THREE.CylinderGeometry(0.75, 0.95, s * 0.06, 12), base + s * 0.03);
  add(new THREE.CylinderGeometry(0.11, 0.16, s * 0.82, 8), base + s * 0.41);
  for (let k = 0; k < 6; k++) add(new THREE.CylinderGeometry(0.62 - k * 0.05, 0.62 - k * 0.05, 0.14, 14), base + s * (0.12 + k * 0.06));
  const gy = base + s * 0.5;
  add(new THREE.CylinderGeometry(0.85, 0.85, 0.08, 16), gy);
  for (let k = 0; k < 6; k++) {
    const t = (k / 6) * Math.PI * 2;
    const hook = new THREE.CylinderGeometry(0.03, 0.03, 0.7, 4);
    hook.rotateZ(0.5);
    hook.rotateY(-t);
    hook.translate(0.95 * Math.cos(t), -0.25, 0.95 * Math.sin(t));
    add(hook, gy);
  }
  add(new THREE.SphereGeometry(0.32, 10, 8), base + s * 0.6);
  add(new THREE.SphereGeometry(0.24, 10, 8), base + s * 0.67);
  add(new THREE.ConeGeometry(0.09, s * 0.3, 6), base + s * 0.85);
  grp.add(new THREE.Mesh(mergeGeometries(parts), iron));

  // 塔上的草木（1919 甘博近景）：塔刹底下一丛小灌木，上面几层檐口两三撮小草，中段一撮；其余干净。
  // 2026-12-01 先是用户要求去掉（原来的太大），再要求按老照片长一些小的
  {
    const spots: { x: number; y: number; z: number; h: number }[] = [];
    // 檐口：先探出上一层墙面，再从上往下探檐口顶面，坐在檐口上（原来按角半径放在圆上，面中间悬空）
    const at = (i: number, a: number, h: number) => {
      let yy = p.plinth + 0.4;
      for (let k = 0; k <= i; k++) yy += p.storeys[k];
      const wall = probe.side(a, 0, yy + 0.5);
      if (!wall) return;
      const rr = Math.hypot(wall.p.x, wall.p.z) + 0.1;
      const x = rr * Math.cos(a), z = rr * Math.sin(a), top = probe.down(x, z, yy + 0.4);
      spots.push({ x, y: top !== null && top > yy - 1.2 ? top - 0.03 : yy, z, h });
    };
    // 圆顶：从上往下探表面
    const onDome = (rf: number, a: number, h: number) => {
      const r = topR * 0.95 * rf, x = r * Math.cos(a), z = r * Math.sin(a), top = probe.down(x, z, topY + topR * 3);
      if (top !== null) spots.push({ x, y: top - 0.08, z, h });
    };
    onDome(0.75, 2.6, 1.2);
    onDome(0.8, 0.4, 0.7);
    onDome(0.85, 4.2, 0.6);
    at(N - 2, 2.9, 0.7);
    at(N - 2, 0.8, 0.55);
    at(N - 3, 3.4, 0.6);
    at(Math.floor(N / 2), 3.0, 0.6);
    grp.add(plants(spots, 500));
    // 墙面青苔（零星）：窗框半宽约 0.6 米，两侧各让 0.75 米
    const st: { y: number; h: number; r: number }[] = [];
    let yy = p.plinth + 0.4;
    p.storeys.forEach((h, i) => { st.push({ y: yy, h, r: rAt(i) }); yy += h; });
    const m = wallMoss(probe, st, n, rot, 0.75, 160, [0.4, 0.8], 91);
    if (m) grp.add(m);
  }

  grp.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  grp.userData.kind = '塔'; // 自查用：踩坑清单按类型挑人工检查项
  return grp;
}
