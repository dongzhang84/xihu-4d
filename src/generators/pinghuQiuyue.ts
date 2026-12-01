import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { tileTexture } from './pavilion';

/**
 * 平湖秋月（1915 年前后）：临水石台、二层重檐御书楼、楼前回纹矮栏、白墙围起的御碑亭、楼后长屋。
 * 依据：二我轩 1911（Gallica btv1b8432328m f45）、二我轩明信片（1910s）、Gamble 1918 俯拍
 * （docs/research/平湖秋月.md）。尺寸全部 [推测]。
 * 本地坐标：原点在石台中心、湖面高度；+z 是正面（朝外湖），+x 往白堤一侧。
 */
export interface PinghuParams {
  platform: { halfX: number; z0: number; z1: number; top: number };
  mainHall: {
    z: number; width: number; depth: number; storey1: number; storey2: number; upperInset: number;
    skirtOver: number; roofOver: number; roofHeight: number; lift: number;
  };
  railing: { x0: number; x1: number; z: number; height: number };
}

export interface PinghuMaterials {
  stoneWall: THREE.Material;
  stoneDeck: THREE.Material;
}

function latticeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#2b2019';
  g.fillRect(0, 0, 128, 256);
  g.strokeStyle = '#8a6a50';
  g.lineWidth = 3;
  for (let k = 10; k < 128; k += 13) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, 190); g.stroke(); }
  for (let k = 10; k < 190; k += 13) { g.beginPath(); g.moveTo(0, k); g.lineTo(128, k); g.stroke(); }
  g.fillStyle = '#5a4030'; // 裙板
  g.fillRect(0, 196, 128, 60);
  g.lineWidth = 7;
  g.strokeStyle = '#6e5242';
  g.strokeRect(4, 4, 120, 248);
  g.beginPath(); g.moveTo(0, 194); g.lineTo(128, 194); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/**
 * 起翘的屋面：一圈“带”，从外圈（檐口，四角起翘、略冲出）到内圈（不起翘）。
 * 外圈半宽 (W0, D0)、高 y0；内圈半宽 (W1, D1)、高 y1。四面各是一块梯形，沿檐口方向切 n 段。
 */
function liftedBand(W0: number, D0: number, y0: number, W1: number, D1: number, y1: number, lift: number, n = 14): THREE.BufferGeometry {
  const pos: number[] = [];
  const f = (u: number) => Math.pow(Math.abs(2 * u - 1), 2.6); // 中段平、两头翘（江南嫩戗发戗，翘得高）
  // 四面：按檐口顺时针取角点
  const outer = [[-W0, D0], [W0, D0], [W0, -D0], [-W0, -D0]];
  const inner = [[-W1, D1], [W1, D1], [W1, -D1], [-W1, -D1]];
  for (let s = 0; s < 4; s++) {
    const a0 = outer[s], a1 = outer[(s + 1) % 4], b0 = inner[s], b1 = inner[(s + 1) % 4];
    const pt = (u: number, outerRow: boolean) => {
      if (!outerRow) return [b0[0] + (b1[0] - b0[0]) * u, y1, b0[1] + (b1[1] - b0[1]) * u];
      const x = a0[0] + (a1[0] - a0[0]) * u, z = a0[1] + (a1[1] - a0[1]) * u;
      const k = f(u), out = 1 + 0.1 * k; // 角上往外冲出一点
      return [x * out, y0 + lift * k, z * out];
    };
    for (let i = 0; i < n; i++) {
      const u0 = i / n, u1 = (i + 1) / n;
      const p00 = pt(u0, true), p10 = pt(u1, true), p01 = pt(u0, false), p11 = pt(u1, false);
      pos.push(...p00, ...p10, ...p11, ...p00, ...p11, ...p01);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** 歇山顶：下半是起翘的四坡带，上半前后两坡到正脊、两头山花 */
function hipGable(W: number, D: number, h: number, lift: number): { roof: THREE.BufferGeometry; gables: THREE.BufferGeometry } {
  const ridge = W * 0.5, yM = h * 0.45, xm = ridge + (W - ridge) * 0.3, dm = D * 0.5;
  const lower = liftedBand(W, D, 0, xm, dm, yM, lift);
  const pos: number[] = [];
  const quad = (a: number[], b: number[], c: number[], e: number[]) => pos.push(...a, ...b, ...c, ...a, ...c, ...e);
  quad([-xm, yM, dm], [xm, yM, dm], [ridge, h, 0], [-ridge, h, 0]);
  quad([xm, yM, -dm], [-xm, yM, -dm], [-ridge, h, 0], [ridge, h, 0]);
  const upper = new THREE.BufferGeometry();
  upper.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  upper.computeVertexNormals();
  const gp = [xm, yM, dm, xm, yM, -dm, ridge, h, 0, -xm, yM, -dm, -xm, yM, dm, -ridge, h, 0];
  const gables = new THREE.BufferGeometry();
  gables.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3));
  gables.computeVertexNormals();
  return { roof: mergeGeometries([lower, upper])!, gables };
}

function box(sx: number, sy: number, sz: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const b = new THREE.BoxGeometry(sx, sy, sz);
  b.translate(x, y, z);
  return b;
}

export function createPinghuQiuyue(p: PinghuParams, m: PinghuMaterials): THREE.Group {
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: '#cbc6b8', roughness: 0.95 });
  const wood = new THREE.MeshStandardMaterial({ color: '#4a3528', roughness: 0.85 });
  const tileTex = tileTexture();
  const tile = new THREE.MeshStandardMaterial({ map: tileTex, color: '#8a8c8e', roughness: 0.9, side: THREE.DoubleSide });
  const ridgeMat = new THREE.MeshStandardMaterial({ color: '#3a3c3d', roughness: 0.8 });
  const latTex = latticeTexture();
  const lattice = new THREE.MeshStandardMaterial({ map: latTex, roughness: 0.9 });

  // 石台：条石驳岸，顶面略高于水
  const P = p.platform;
  const plat = new THREE.Mesh(new THREE.BoxGeometry(P.halfX * 2, P.top + 1.6, P.z1 - P.z0), m.stoneWall);
  plat.position.set(0, (P.top - 1.6) / 2, (P.z0 + P.z1) / 2);
  g.add(plat);
  const deck = new THREE.Mesh(new THREE.PlaneGeometry(P.halfX * 2 - 0.4, P.z1 - P.z0 - 0.4), m.stoneDeck);
  deck.rotation.x = -Math.PI / 2;
  deck.position.set(0, P.top + 0.01, (P.z0 + P.z1) / 2);
  g.add(deck);

  // 楼前回纹矮栏（石）
  const R = p.railing, rail: THREE.BufferGeometry[] = [];
  for (let x = R.x0; x <= R.x1 + 1e-6; x += 2) rail.push(box(0.22, R.height + 0.15, 0.22, x, P.top + (R.height + 0.15) / 2, R.z));
  rail.push(box(R.x1 - R.x0, 0.12, 0.18, (R.x0 + R.x1) / 2, P.top + R.height, R.z));
  rail.push(box(R.x1 - R.x0, 0.1, 0.1, (R.x0 + R.x1) / 2, P.top + 0.18, R.z));
  for (let x = R.x0 + 0.5; x < R.x1; x += 0.5) rail.push(box(0.06, R.height - 0.25, 0.06, x, P.top + 0.18 + (R.height - 0.25) / 2, R.z));
  g.add(new THREE.Mesh(mergeGeometries(rail), m.stoneDeck));

  // 御书楼
  const H = p.mainHall, y0 = P.top + 0.35; // 台明 0.35
  const hw = H.width / 2, hd = H.depth / 2;
  const base = new THREE.Mesh(new THREE.BoxGeometry(H.width + 1.2, 0.35, H.depth + 1.2), m.stoneWall);
  base.position.set(0, P.top + 0.175, H.z);
  g.add(base);
  const hall = new THREE.Group();
  hall.position.set(0, y0, H.z);
  g.add(hall);
  const walls: THREE.BufferGeometry[] = [], woods: THREE.BufferGeometry[] = [];
  // 底层：两侧、背面白墙；正面 5 间格子长窗，转角各留一段白墙
  walls.push(box(0.3, H.storey1, H.depth, -hw + 0.15, H.storey1 / 2, 0), box(0.3, H.storey1, H.depth, hw - 0.15, H.storey1 / 2, 0));
  walls.push(box(H.width, H.storey1, 0.3, 0, H.storey1 / 2, -hd + 0.15));
  walls.push(box(1.0, H.storey1, 0.3, -hw + 0.5, H.storey1 / 2, hd - 0.15), box(1.0, H.storey1, 0.3, hw - 0.5, H.storey1 / 2, hd - 0.15));
  const bays = 5, bx0 = -hw + 1.0, bw = (H.width - 2.0) / bays;
  for (let i = 0; i <= bays; i++) woods.push(box(0.26, H.storey1, 0.26, bx0 + i * bw, H.storey1 / 2, hd - 0.1));
  woods.push(box(H.width, 0.35, 0.3, 0, H.storey1 - 0.18, hd - 0.1));
  for (let i = 0; i < bays; i++) {
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(bw - 0.26, H.storey1 - 0.4), lattice);
    pane.position.set(bx0 + (i + 0.5) * bw, (H.storey1 - 0.4) / 2, hd - 0.16);
    hall.add(pane);
  }
  // 腰檐：起翘的一圈，从檐口到上层墙脚
  const sk = liftedBand(hw + H.skirtOver, hd + H.skirtOver, H.storey1 - 0.1, hw - H.upperInset, hd - H.upperInset, H.storey1 + 1.0, H.lift * 0.85);
  hall.add(new THREE.Mesh(sk, tile));
  // 上层：缩进 upperInset，四面格子窗、两山白墙；外围平座栏杆（立在腰檐上）
  const uw = hw - H.upperInset, ud = hd - H.upperInset, uy = H.storey1 + 0.9;
  walls.push(box(0.25, H.storey2, ud * 2, -uw + 0.12, uy + H.storey2 / 2, 0), box(0.25, H.storey2, ud * 2, uw - 0.12, uy + H.storey2 / 2, 0));
  for (const sz of [1, -1]) {
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(uw * 2 - 0.5, H.storey2 - 0.3), lattice);
    latTex.repeat.set(1, 1);
    pane.position.set(0, uy + (H.storey2 - 0.3) / 2 + 0.1, sz * (ud - 0.05));
    if (sz < 0) pane.rotation.y = Math.PI;
    hall.add(pane);
    for (let i = 0; i <= 4; i++) woods.push(box(0.22, H.storey2, 0.22, -uw + 0.1 + (i * (uw * 2 - 0.2)) / 4, uy + H.storey2 / 2, sz * (ud - 0.02)));
  }
  // 平座栏杆
  const rw = uw + 0.7, rd = ud + 0.7, ry = uy - 0.05;
  for (const [sx, sz, len, alongX] of [[0, rd, rw * 2, true], [0, -rd, rw * 2, true], [rw, 0, rd * 2, false], [-rw, 0, rd * 2, false]] as const) {
    woods.push(alongX ? box(len, 0.1, 0.1, sx, ry + 0.85, sz) : box(0.1, 0.1, len, sx, ry + 0.85, sz));
    woods.push(alongX ? box(len, 0.08, 0.08, sx, ry + 0.25, sz) : box(0.08, 0.08, len, sx, ry + 0.25, sz));
    for (let t = -len / 2; t <= len / 2 + 1e-6; t += 0.35) woods.push(alongX ? box(0.05, 0.6, 0.05, sx + t, ry + 0.55, sz) : box(0.05, 0.6, 0.05, sx, ry + 0.55, sz + t));
  }
  woods.push(box(rw * 2 + 0.2, 0.15, rd * 2 + 0.2, 0, ry, 0)); // 平座地板
  hall.add(new THREE.Mesh(mergeGeometries(walls), white));
  hall.add(new THREE.Mesh(mergeGeometries(woods.map((b) => b.toNonIndexed())), wood));
  // 上层歇山顶
  const { roof, gables } = hipGable(uw + H.roofOver, ud + H.roofOver, H.roofHeight, H.lift);
  const r = new THREE.Mesh(roof, tile);
  r.position.y = uy + H.storey2;
  hall.add(r);
  const gb = new THREE.Mesh(gables, new THREE.MeshStandardMaterial({ color: '#cbc6b8', roughness: 0.95, side: THREE.DoubleSide }));
  gb.position.y = uy + H.storey2;
  hall.add(gb);
  const ridgeLen = (uw + H.roofOver) * 1.0 + 0.6;
  const rdg = new THREE.Mesh(new THREE.BoxGeometry(ridgeLen, 0.35, 0.35), ridgeMat);
  rdg.position.y = uy + H.storey2 + H.roofHeight + 0.12;
  hall.add(rdg);
  for (const s of [-1, 1]) {
    // 正吻：脊两头翘起的一块
    const kiss = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.9, 0.4), ridgeMat);
    kiss.position.set((s * ridgeLen) / 2, uy + H.storey2 + H.roofHeight + 0.45, 0);
    kiss.rotation.z = -s * 0.25;
    hall.add(kiss);
  }
  // 腰檐和上檐的檐下暗影：一圈深色檐枋
  const fasc = new THREE.Mesh(new THREE.BoxGeometry(uw * 2 + 0.3, 0.3, ud * 2 + 0.3), wood);
  fasc.position.y = uy + H.storey2 - 0.15;
  hall.add(fasc);

  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return g;
}

/** 白墙围院：四面墙，正面（+z）中间留门洞，墙头盖瓦 */
export function createWalledCourt(size: number, height: number, door = 1.6): THREE.Group {
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: '#cbc6b8', roughness: 0.95 });
  const cap = new THREE.MeshStandardMaterial({ color: '#4b4d4f', roughness: 0.9 });
  const h = size / 2, t = 0.3, ws: THREE.BufferGeometry[] = [], cs: THREE.BufferGeometry[] = [];
  const seg = (sx: number, sz: number, x: number, z: number) => {
    ws.push(box(sx, height, sz, x, height / 2, z));
    cs.push(box(sx + 0.3, 0.18, sz + 0.3, x, height + 0.09, z));
  };
  seg(size, t, 0, -h);
  seg(t, size, -h, 0);
  seg(t, size, h, 0);
  const side = (size - door) / 2;
  seg(side, t, -(door / 2 + side / 2), h);
  seg(side, t, door / 2 + side / 2, h);
  const wm = new THREE.Mesh(mergeGeometries(ws), white), cm = new THREE.Mesh(mergeGeometries(cs), cap);
  g.add(wm, cm);
  g.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}
