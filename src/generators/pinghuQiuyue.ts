import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { addRoofUV, tileTexture } from './pavilion';

/**
 * 平湖秋月（1915 年前后）：临水石台、二层重檐御书楼、楼前回纹矮栏、白墙围起的御碑亭、楼后长屋。
 * 依据：二我轩 1911（Gallica btv1b8432328m f45）、二我轩明信片（1910s）、Gamble 1918 俯拍
 * （docs/research/平湖秋月.md）。尺寸全部 [推测]。
 * 本地坐标：原点在石台中心、湖面高度；+z 是正面（朝外湖），+x 往白堤一侧。
 */
export interface PinghuParams {
  platform: { halfX: number; z0: number; z1: number; top: number };
  terrace: { x0: number; x1: number; z0: number; z1: number };
  mainHall: {
    z: number; width: number; depth: number; storey1: number; storey2: number; upperInset: number;
    skirtOver: number; roofOver: number; roofHeight: number; lift: number;
  };
  railing: { inset: number; height: number };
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
  g.fillStyle = '#24130e';
  g.fillRect(0, 0, 128, 256);
  g.strokeStyle = '#7a3a28';
  g.lineWidth = 3;
  for (let k = 10; k < 128; k += 13) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, 190); g.stroke(); }
  for (let k = 10; k < 190; k += 13) { g.beginPath(); g.moveTo(0, k); g.lineTo(128, k); g.stroke(); }
  g.fillStyle = '#5a2c20'; // 裙板
  g.fillRect(0, 196, 128, 60);
  g.lineWidth = 7;
  g.strokeStyle = '#6a3324';
  g.strokeRect(4, 4, 120, 248);
  g.beginPath(); g.moveTo(0, 194); g.lineTo(128, 194); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/** 檐口一圈上的点：s 是哪一面（0–3），u 沿檐口 0–1；四角起翘、略往外冲 */
function eavePoint(W0: number, D0: number, y0: number, lift: number, s: number, u: number): number[] {
  const outer = [[-W0, D0], [W0, D0], [W0, -D0], [-W0, -D0]];
  const a0 = outer[s], a1 = outer[(s + 1) % 4];
  const x = a0[0] + (a1[0] - a0[0]) * u, z = a0[1] + (a1[1] - a0[1]) * u;
  const k = Math.pow(Math.abs(2 * u - 1), 2.6), out = 1 + 0.1 * k; // 中段平、两头翘
  return [x * out, y0 + lift * k, z * out];
}

/**
 * 起翘的屋面带：从外圈（檐口）到内圈（不起翘），四面各一块梯形，沿檐口切 n 段。
 * 返回瓦面 top、跟着同一曲线往下 thick 的底面 under（椽子望板的暗色），和檐口的封檐板 fascia——屋檐有厚度，从下面看不到空。
 */
function liftedBand(W0: number, D0: number, y0: number, W1: number, D1: number, y1: number, lift: number, thick = 0.25, n = 14) {
  const top: number[] = [], fas: number[] = [];
  const inner = [[-W1, D1], [W1, D1], [W1, -D1], [-W1, -D1]];
  for (let s = 0; s < 4; s++) {
    const b0 = inner[s], b1 = inner[(s + 1) % 4];
    const ip = (u: number) => [b0[0] + (b1[0] - b0[0]) * u, y1, b0[1] + (b1[1] - b0[1]) * u];
    for (let i = 0; i < n; i++) {
      const u0 = i / n, u1 = (i + 1) / n;
      const p00 = eavePoint(W0, D0, y0, lift, s, u0), p10 = eavePoint(W0, D0, y0, lift, s, u1), p01 = ip(u0), p11 = ip(u1);
      top.push(...p00, ...p10, ...p11, ...p00, ...p11, ...p01);
      const q00 = [p00[0], p00[1] - thick, p00[2]], q10 = [p10[0], p10[1] - thick, p10[2]];
      fas.push(...p00, ...q00, ...q10, ...p00, ...q10, ...p10);
    }
  }
  const mk = (arr: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    g.computeVertexNormals();
    return g;
  };
  const topG = mk(top);
  const under = topG.clone();
  under.translate(0, -thick, 0);
  addRoofUV(topG);
  return { top: topG, under, fascia: mk(fas) };
}

/** 歇山顶：下半是起翘的四坡带（有厚度），上半前后两坡到正脊、两头山花 */
function hipGable(W: number, D: number, h: number, lift: number) {
  const ridge = W * 0.5, yM = h * 0.45, xm = ridge + (W - ridge) * 0.3, dm = D * 0.5;
  const lower = liftedBand(W, D, 0, xm, dm, yM, lift, 0.3);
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
  addRoofUV(upper);
  return { roof: mergeGeometries([lower.top, upper])!, under: lower.under, fascia: lower.fascia, gables };
}

/** 匾：深色底、金字，从右往左读 */
function plaqueTexture(text: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 144;
  const g = c.getContext('2d')!;
  g.fillStyle = '#2a1a12';
  g.fillRect(0, 0, 512, 144);
  g.strokeStyle = '#a88a4a';
  g.lineWidth = 8;
  g.strokeRect(8, 8, 496, 128);
  g.fillStyle = '#c9a85a';
  g.font = 'bold 92px serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const chars = [...text].reverse();
  chars.forEach((ch, i) => g.fillText(ch, 64 + i * 128, 76));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function box(sx: number, sy: number, sz: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const b = new THREE.BoxGeometry(sx, sy, sz);
  b.translate(x, y, z);
  return b;
}

export function createPinghuQiuyue(p: PinghuParams, m: PinghuMaterials): THREE.Group {
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: '#cbc6b8', roughness: 0.95 });
  const wood = new THREE.MeshStandardMaterial({ color: '#5a2c20', roughness: 0.85 }); // 栗红（今天的平湖秋月）
  const tileTex = tileTexture();
  const tile = new THREE.MeshStandardMaterial({ map: tileTex, roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.25, roof: true } }); // 黑瓦（天空反光压低，斜看也不泛蓝）
  const soffitMat = new THREE.MeshStandardMaterial({ color: '#21150f', roughness: 0.95, side: THREE.DoubleSide, userData: { envScale: 0.3 } }); // 檐底：椽子望板，背光暗
  const fasciaMat = new THREE.MeshStandardMaterial({ color: '#141516', roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.3 } }); // 封檐（瓦头）
  const ridgeMat = new THREE.MeshStandardMaterial({ color: '#161718', roughness: 0.85, userData: { envScale: 0.25, roof: true } });
  const latTex = latticeTexture();
  const lattice = new THREE.MeshStandardMaterial({ map: latTex, roughness: 0.9 });

  // 石台：条石驳岸，顶面略高于水
  const P = p.platform;
  const stonePlatform = (x0: number, x1: number, z0: number, z1: number) => {
    const plat = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, P.top + 1.6, z1 - z0), m.stoneWall);
    plat.position.set((x0 + x1) / 2, (P.top - 1.6) / 2, (z0 + z1) / 2);
    g.add(plat);
    const deck = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0 - 0.4, z1 - z0 - 0.4), m.stoneDeck);
    deck.rotation.x = -Math.PI / 2;
    deck.position.set((x0 + x1) / 2, P.top + 0.03, (z0 + z1) / 2); // 离台面 3 厘米，免得闪
    g.add(deck);
  };
  stonePlatform(-P.halfX, P.halfX, P.z0, P.z1);
  // 门前平台：门厅坐在上面，从石台后边接到白堤堤头，四边条石驳岸（用户：连着白堤的陆地太突兀、太假）
  const T = p.terrace;
  stonePlatform(T.x0, T.x1, T.z0, T.z1 + 0.05);

  // 石栏杆：沿石台前面、两侧一整圈；后边被主楼台基占着，只围台基两边露出来的部分（用户 2026-12-01：栏杆应该围绕整个平台）
  const R = p.railing, rail: THREE.BufferGeometry[] = [];
  const railSeg = (ax: number, az: number, bx: number, bz: number) => {
    const L = Math.hypot(bx - ax, bz - az), along = Math.abs(bx - ax) > Math.abs(bz - az);
    const n = Math.max(1, Math.round(L / 2));
    const at = (t: number) => [ax + (bx - ax) * t, az + (bz - az) * t];
    for (let i = 0; i <= n; i++) { const [x, z] = at(i / n); rail.push(box(0.22, R.height + 0.15, 0.22, x, P.top + (R.height + 0.15) / 2, z)); }
    const [mx, mz] = at(0.5);
    rail.push(along ? box(L, 0.12, 0.18, mx, P.top + R.height, mz) : box(0.18, 0.12, L, mx, P.top + R.height, mz));
    rail.push(along ? box(L, 0.1, 0.1, mx, P.top + 0.18, mz) : box(0.1, 0.1, L, mx, P.top + 0.18, mz));
    const m2 = Math.max(1, Math.round(L / 0.5));
    for (let i = 1; i < m2; i++) { const [x, z] = at(i / m2); rail.push(box(0.06, R.height - 0.25, 0.06, x, P.top + 0.18 + (R.height - 0.25) / 2, z)); }
  };
  const ex = P.halfX - R.inset, ez0 = P.z0 + R.inset, ez1 = P.z1 - R.inset;
  const baseHalf = (p.mainHall.width + 2.8) / 2 + 0.3;
  railSeg(-ex, ez1, ex, ez1);
  railSeg(-ex, ez0, -ex, ez1);
  railSeg(ex, ez0, ex, ez1);
  railSeg(-ex, ez0, -baseHalf, ez0);
  railSeg(baseHalf, ez0, ex, ez0);
  g.add(new THREE.Mesh(mergeGeometries(rail), m.stoneDeck));

  // 御书楼（底层照今天的平湖秋月：一圈外廊柱，前后两面都是格子长窗、中间一间开门；用户 2026-12-01：和过去差不多）
  const H = p.mainHall, y0 = P.top + 0.35; // 台明 0.35
  const hw = H.width / 2, hd = H.depth / 2, ver = 1.0; // 外廊进深
  const base = new THREE.Mesh(new THREE.BoxGeometry(H.width + 2 * ver + 0.8, 0.35, H.depth + 2 * ver + 0.8), m.stoneWall);
  base.position.set(0, P.top + 0.175, H.z);
  g.add(base);
  const hall = new THREE.Group();
  hall.position.set(0, y0, H.z);
  g.add(hall);
  const walls: THREE.BufferGeometry[] = [], woods: THREE.BufferGeometry[] = [];
  const S1 = H.storey1 + 0.3; // 墙伸进腰檐里一点，墙顶和屋面之间不留缝
  // 两山白墙
  walls.push(box(0.3, S1, H.depth, -hw + 0.15, S1 / 2, 0), box(0.3, S1, H.depth, hw - 0.15, S1 / 2, 0));
  // 前后两面：5 间格子长窗，中间一间开门（门扇往里开）
  const bays = 5, bw = H.width / bays;
  for (const sz of [1, -1]) {
    const zf = sz * (hd - 0.12);
    for (let i = 0; i <= bays; i++) woods.push(box(0.26, H.storey1, 0.26, -hw + i * bw, H.storey1 / 2, zf));
    woods.push(box(H.width, 0.4, 0.3, 0, H.storey1 - 0.2, zf)); // 额枋
    walls.push(box(H.width, S1 - H.storey1 + 0.2, 0.28, 0, H.storey1 + (S1 - H.storey1) / 2 - 0.1, zf)); // 枋上到腰檐
    for (let i = 0; i < bays; i++) {
      const x0 = -hw + i * bw + 0.13, x1 = -hw + (i + 1) * bw - 0.13, ph = H.storey1 - 0.4;
      if (i === 2) {
        for (const sg of [-1, 1]) {
          const L = (x1 - x0) / 2;
          const leaf = new THREE.Mesh(new THREE.BoxGeometry(L, ph, 0.07), lattice);
          leaf.geometry.translate((-sg * L) / 2, 0, 0);
          leaf.position.set(sg < 0 ? x0 : x1, ph / 2, zf);
          leaf.rotation.y = -sg * sz * 1.2; // 往屋里开
          hall.add(leaf);
        }
        continue;
      }
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, ph), lattice);
      pane.position.set((x0 + x1) / 2, ph / 2, zf + sz * 0.02);
      if (sz < 0) pane.rotation.y = Math.PI;
      hall.add(pane);
    }
  }
  woods.push(box(H.width - 0.4, 0.12, H.depth - 0.4, 0, H.storey1 + 0.02, 0)); // 天花（从门里看进去不空）
  // 外廊：一圈圆柱，柱头连枋
  const colG: THREE.BufferGeometry[] = [];
  const vw = hw + ver, vd = hd + ver;
  const addCol = (x: number, z: number) => {
    const c = new THREE.CylinderGeometry(0.15, 0.16, H.storey1 - 0.2, 10);
    c.translate(x, (H.storey1 - 0.2) / 2, z);
    colG.push(c);
  };
  for (let i = 0; i <= bays; i++) for (const sz of [1, -1]) addCol(-hw + i * bw, sz * vd);
  for (const sx of [1, -1]) for (const z of [-vd, -hd / 2, hd / 2, vd]) addCol(sx * vw, z);
  woods.push(box(vw * 2, 0.3, 0.22, 0, H.storey1 - 0.32, vd), box(vw * 2, 0.3, 0.22, 0, H.storey1 - 0.32, -vd)); // 柱头枋，顶面压在腰檐下
  woods.push(box(0.22, 0.3, vd * 2, vw, H.storey1 - 0.32, 0), box(0.22, 0.3, vd * 2, -vw, H.storey1 - 0.32, 0));
  hall.add(new THREE.Mesh(mergeGeometries(colG), wood));
  // 腰檐：起翘的一圈，从檐口到上层墙脚；量过外廊柱的柱头时正好在枋上
  const skO = ver + H.skirtOver * 0.6; // 檐口从墙线往外伸
  const skE = H.storey1 - 0.35, skT = H.storey1 + 0.75;
  const sk = liftedBand(hw + skO, hd + skO, skE, hw - H.upperInset, hd - H.upperInset, skT, H.lift * 0.6, 0.25);
  hall.add(new THREE.Mesh(sk.top, tile), new THREE.Mesh(sk.under, soffitMat), new THREE.Mesh(sk.fascia, fasciaMat));
  // 上层：缩进 upperInset，四面格子窗、两山白墙；外围平座栏杆（立在腰檐上）
  const uw = hw - H.upperInset, ud = hd - H.upperInset, uy = skT - 0.05; // 上层墙脚落在腰檐内圈上
  walls.push(box(0.25, H.storey2, ud * 2, -uw + 0.12, uy + H.storey2 / 2, 0), box(0.25, H.storey2, ud * 2, uw - 0.12, uy + H.storey2 / 2, 0));
  for (const sz of [1, -1]) {
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(uw * 2 - 0.5, H.storey2 - 0.3), lattice);
    pane.position.set(0, uy + (H.storey2 - 0.3) / 2 + 0.1, sz * (ud - 0.05));
    if (sz < 0) pane.rotation.y = Math.PI;
    hall.add(pane);
    for (let i = 0; i <= 4; i++) woods.push(box(0.22, H.storey2, 0.22, -uw + 0.1 + (i * (uw * 2 - 0.2)) / 4, uy + H.storey2 / 2, sz * (ud - 0.02)));
  }
  // 匾“平湖秋月”：上层正面（朝湖）当中
  const plq = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.8), new THREE.MeshStandardMaterial({ map: plaqueTexture('平湖秋月'), roughness: 0.7 }));
  plq.position.set(0, uy + H.storey2 - 0.6, ud + 0.06);
  hall.add(plq);
  // 平座栏杆
  const rw = uw + 0.45, rd = ud + 0.45, ry = uy + 0.05; // 平座收窄、抬高，地板不再戳穿腰檐
  for (const [sx, sz, len, alongX] of [[0, rd, rw * 2, true], [0, -rd, rw * 2, true], [rw, 0, rd * 2, false], [-rw, 0, rd * 2, false]] as const) {
    woods.push(alongX ? box(len, 0.1, 0.1, sx, ry + 0.85, sz) : box(0.1, 0.1, len, sx, ry + 0.85, sz));
    woods.push(alongX ? box(len, 0.08, 0.08, sx, ry + 0.25, sz) : box(0.08, 0.08, len, sx, ry + 0.25, sz));
    for (let t = -len / 2; t <= len / 2 + 1e-6; t += 0.35) woods.push(alongX ? box(0.05, 0.6, 0.05, sx + t, ry + 0.55, sz) : box(0.05, 0.6, 0.05, sx, ry + 0.55, sz + t));
  }
  woods.push(box(rw * 2 + 0.1, 0.1, rd * 2 + 0.1, 0, ry, 0)); // 平座地板
  hall.add(new THREE.Mesh(mergeGeometries(walls), white));
  hall.add(new THREE.Mesh(mergeGeometries(woods.map((b) => b.toNonIndexed())), wood));
  // 上层歇山顶：屋面量过墙线时落在墙顶上（按坡更缓的那面算，另一面的缝用檐下枋填上）
  const RW = uw + H.roofOver, RD = ud + H.roofOver, yMid = H.roofHeight * 0.45;
  const xmR = RW * 0.5 + RW * 0.5 * 0.3;
  const fFront = H.roofOver / (RD * 0.5), fSide = H.roofOver / (RW - xmR);
  const fMin = Math.min(fFront, fSide), fMax = Math.max(fFront, fSide);
  const yTop = uy + H.storey2, yR = yTop - yMid * fMin;
  // 墙顶到屋面的填实：顶面比屋面在墙线处的高度低 3 厘米，不戳出屋面
  const infTop = yTop + yMid * (fMax - fMin) - 0.03, infill = box(uw * 2 - 0.1, infTop - (yTop - 0.3), ud * 2 - 0.1, 0, (infTop + yTop - 0.3) / 2, 0);
  hall.add(new THREE.Mesh(infill, white));
  const hg = hipGable(RW, RD, H.roofHeight, H.lift);
  for (const [geo, mat] of [[hg.roof, tile], [hg.under, soffitMat], [hg.fascia, fasciaMat]] as const) {
    const mm = new THREE.Mesh(geo, mat);
    mm.position.y = yR;
    hall.add(mm);
  }
  const gb = new THREE.Mesh(hg.gables, new THREE.MeshStandardMaterial({ color: '#2a1d16', roughness: 0.95, side: THREE.DoubleSide, userData: { envScale: 0.3, roof: true } })); // 山花：深色（用户：屋顶上不要白色）
  gb.position.y = yR;
  hall.add(gb);
  const ridgeLen = (uw + H.roofOver) * 1.0 + 0.6;
  const rdg = new THREE.Mesh(new THREE.BoxGeometry(ridgeLen, 0.35, 0.35), ridgeMat);
  rdg.position.y = yR + H.roofHeight + 0.12;
  hall.add(rdg);
  for (const s of [-1, 1]) {
    // 正吻：脊两头翘起的一块
    const kiss = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.9, 0.4), ridgeMat);
    kiss.position.set((s * ridgeLen) / 2, yR + H.roofHeight + 0.45, 0);
    kiss.rotation.z = -s * 0.25;
    hall.add(kiss);
  }
  // 上檐下一圈深色檐枋
  const fasc = new THREE.Mesh(new THREE.BoxGeometry(uw * 2 + 0.04, 0.3, ud * 2 + 0.04), wood);
  fasc.position.y = yTop - 0.15;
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
  const cap = new THREE.MeshStandardMaterial({ color: '#1a1b1c', roughness: 0.9 });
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
