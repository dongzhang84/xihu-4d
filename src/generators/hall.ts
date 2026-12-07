import * as THREE from 'three';
import { memoTex } from './texMemo';
import { agedWallTexture, wallUV } from './gardenWall';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { addRoofUV, tileTexture } from './pavilion';

/**
 * 构件库：杭州厅堂 / 楼阁（2026-12-01 入库，第一件）。
 * 样板：平湖秋月御书楼（两层、重檐、外廊，用户改了五轮认可）；苏堤春晓（单层、三开间、单檐歇山）。
 *
 * 做进来的规矩（第一阶段的坑，用的时候不用再管）：
 * - 歇山顶四角起翘（飞檐），起翘适度；屋面有厚度：瓦面 + 暗色底面 + 封檐板；屋面有瓦垄贴图坐标；黑瓦，山花深色，屋面不露白不露灰；
 *   瓦、脊、山花材质标 userData.roof（自查）和 envScale（天光按比例压低，不泛蓝）。
 * - 墙一直砌到屋面，墙顶和屋面之间不留缝；屋檐下有檐枋，侧面不镂空；门里有天花，看进去不空。
 * - 不带台基：台基、驳岸由景点自己做（建筑自带平台的规矩见 CLAUDE.md）。
 *
 * 原点在室内地面中心；正面朝 +z，面阔沿 x。
 */
export type BayStyle = 'geshan' | 'kanchuang' | 'wall' | 'round' | 'gate' | 'gateSmall';

export interface HallParams {
  /** 面阔、进深（墙中到墙中，米） */
  width: number;
  depth: number;
  /** 开间数 */
  bays: number;
  /** 1 = 单层单檐；2 = 两层重檐（下层腰檐、上层缩进、平座栏杆） */
  storeys: 1 | 2;
  /** 底层柱高 */
  storey1: number;
  /** 两层时：上层高、上层每边缩进、腰檐出挑 */
  storey2?: number;
  upperInset?: number;
  /** 三重檐（storeys 为 2 时可选，2026-12-04 灵隐寺大殿）：第三层高、第三层每边再缩进（不给 = upperInset）。不给照旧 */
  storey3?: number;
  upperInset3?: number;
  skirtOver?: number;
  /** 外廊进深（一圈圆柱），0 = 没有外廊 */
  veranda?: number;
  /** 顶层歇山顶：出檐、屋顶高、翼角起翘 */
  roofOver: number;
  roofHeight: number;
  lift: number;
  /** 正面（+z）做法：'lattice' 落地格子长窗；'window' 上格子窗、下白色槛墙 */
  front: 'lattice' | 'window' | 'open';
  /** 背面（−z）：'lattice' 同正面；'wall' 白墙。'open'（正背面都可）：敞开，只有柱和额枋（敞轩，2026-12-02 三潭印月我心相印亭加） */
  back: 'lattice' | 'window' | 'wall' | 'open';
  /** 两山：默认白墙；'open' 敞开，只有额枋（四面敞开的亭子，2026-12-02 花港观鱼御碑亭 H2-1；2026-12-04 放鹤亭起两层也可用：底层两山敞开，上层照旧） */
  sides?: 'wall' | 'open';
  /**
   * 寺院做法（2026-12-03 净慈寺，用户："寺庙的门不可能这样打开的，而是门关上的"）：每个开间分别指定，门一律关着。
   * 'geshan' 格扇门（每间四扇、宽间六扇；上横披、中格心衬窗纸、下裙板）；'kanchuang' 槛墙上开格子窗；'wall' 实墙；
   * 'round' 实墙开圆形格子窗；'gate' 实墙开拱门、两扇关着的实木板门；'gateSmall' 小一号的拱门。
   * 给了就不用 front / back 的做法（但 front / back 仍要填，'wall' 以外都会出柱和额枋）。依据：二我轩 1908–1910 灵隐大殿、上天竺、灵隐头山门（布里斯托 Ar01-042、043、041）
   */
  frontBays?: BayStyle[];
  backBays?: BayStyle[];
  /** 素白墙做法（2026-12-04 刘庄）：整面白墙不露柱枋，逐间 'wall' | 'win'（方形花窗、石框）| 'door'（双扇板门，关着）。给了就不用 front / frontBays。不给照旧 */
  plainFront?: ('wall' | 'win' | 'door')[];
  plainBack?: ('wall' | 'win' | 'door')[];
  /** 两层时上层前后也是白墙（不是满开间的格子窗），2026-12-04 刘庄长白墙楼。不给照旧 */
  upperPlain?: boolean;
  /** upperPlain 时上层白墙开窗（2026-12-04 刘庄，用户："二层也要多开窗户……在二楼也要看西湖美景"）：'all' 每间一樘，'alt' 隔一间一樘；不给 = 不开（照旧） */
  upperWin?: { front?: 'all' | 'alt'; back?: 'all' | 'alt' };
  /** 开门的间（从左数，0 起）；不给就是正中一间 */
  doorBays?: number[];
  /** 背面开门的间；不给时：背面是 'lattice' 同正面，'window' 不开门 */
  backDoorBays?: number[];
  /** 槛墙高（front 为 'window' 时） */
  sillHeight?: number;
  /** 匾（顶层正面当中），从右往左读 */
  plaque?: string;
  /** 木作颜色 */
  woodColor?: string;
  /** 墙色（不给 = 白粉墙 #cbc6b8）。2026-12-03 净慈寺：寺院黄墙 */
  wallColor?: string;
  /** 做旧程度（0–1，不给 = 不做旧，原来的样子）：白墙换成 agedWallTexture（雨痕、墙脚发暗、青苔），2026-12-02 蒋庄、花港后屋用 0.4 */
  aged?: number;
  /** 做旧贴图的随机种子 */
  agedSeed?: number;
}

/** 关着的格扇一扇（寺院做法）：上 62% 格心（深色木格、后面衬米灰窗纸），腰串，下面裙板；四边木框 */
function geshanTexture(): THREE.CanvasTexture { return memoTex('hall.geshanTexture', draw_geshanTexture); }
function draw_geshanTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#4a2219'; g.fillRect(0, 0, 64, 256); // 木
  g.fillStyle = '#8f8776'; g.fillRect(6, 6, 52, 152); // 窗纸（太亮在日光下发白）
  g.strokeStyle = '#3a1a12'; g.lineWidth = 2.5;
  for (let k = 6 + 8.7; k < 58; k += 8.7) { g.beginPath(); g.moveTo(k, 6); g.lineTo(k, 158); g.stroke(); }
  for (let k = 6 + 8.7; k < 158; k += 8.7) { g.beginPath(); g.moveTo(6, k); g.lineTo(58, k); g.stroke(); }
  g.fillStyle = '#5a2a1f'; g.fillRect(8, 172, 48, 76); // 裙板
  g.strokeStyle = '#6e3527'; g.lineWidth = 3; g.strokeRect(14, 180, 36, 60);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** 横披、槛窗：深色木格衬窗纸，横向一张 */
function paperLatticeTexture(): THREE.CanvasTexture { return memoTex('hall.paperLatticeTexture', draw_paperLatticeTexture); }
function draw_paperLatticeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 128; c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#4a2219'; g.fillRect(0, 0, 128, 64);
  g.fillStyle = '#8f8776'; g.fillRect(5, 5, 118, 54);
  g.strokeStyle = '#3a1a12'; g.lineWidth = 2.5;
  for (let k = 5 + 9; k < 123; k += 9) { g.beginPath(); g.moveTo(k, 5); g.lineTo(k, 59); g.stroke(); }
  for (let k = 5 + 9; k < 59; k += 9) { g.beginPath(); g.moveTo(5, k); g.lineTo(123, k); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
/** 实木板门：竖拼木板、横排门钉 */
function plankDoorTexture(): THREE.CanvasTexture { return memoTex('hall.plankDoorTexture', draw_plankDoorTexture); }
function draw_plankDoorTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 64; c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#4b1e15'; g.fillRect(0, 0, 64, 128);
  g.strokeStyle = '#33140d'; g.lineWidth = 1.5;
  for (let k = 8; k < 64; k += 8) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, 128); g.stroke(); }
  g.fillStyle = '#8a6a3a';
  for (let r = 0; r < 7; r++) for (let q = 0; q < 4; q++) { g.beginPath(); g.arc(10 + q * 14, 14 + r * 16, 2.2, 0, Math.PI * 2); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function latticeTexture(): THREE.CanvasTexture { return memoTex('hall.latticeTexture', draw_latticeTexture); }
function draw_latticeTexture(): THREE.CanvasTexture {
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

/** 格子窗（没有裙板，槛墙上面用） */
function windowTexture(): THREE.CanvasTexture { return memoTex('hall.windowTexture', draw_windowTexture); }
function draw_windowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#24130e';
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#8a4430';
  g.lineWidth = 3;
  for (let k = 12; k < 128; k += 13) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, 128); g.stroke(); }
  for (let k = 12; k < 128; k += 13) { g.beginPath(); g.moveTo(0, k); g.lineTo(128, k); g.stroke(); }
  g.lineWidth = 8;
  g.strokeStyle = '#6a3324';
  g.strokeRect(4, 4, 120, 120);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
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
export function liftedBand(W0: number, D0: number, y0: number, W1: number, D1: number, y1: number, lift: number, thick = 0.25, n = 14) {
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
export function hipGable(W: number, D: number, h: number, lift: number) {
  const ridge = W * 0.5, yM = h * 0.45, xm = ridge + (W - ridge) * 0.3, dm = D * 0.5;
  const lower = liftedBand(W, D, 0, xm, dm, yM, lift, 0.3);
  // 上段前后两坡也沿檐口方向切成和下段一样的 n 段，接缝上顶点一一对上（只用一整块时接缝裂出细缝、透出白点，用户 2026-12-02）
  const pos: number[] = [];
  const quad = (a: number[], b: number[], c: number[], e: number[]) => pos.push(...a, ...b, ...c, ...a, ...c, ...e);
  const n = 14;
  for (const sd of [1, -1]) {
    for (let i = 0; i < n; i++) {
      const u0 = i / n, u1 = (i + 1) / n;
      const bx = (u: number) => sd * (-xm + 2 * xm * u), tx = (u: number) => sd * (-ridge + 2 * ridge * u);
      quad([bx(u0), yM, sd * dm], [bx(u1), yM, sd * dm], [tx(u1), h, 0], [tx(u0), h, 0]);
    }
  }
  const upper = new THREE.BufferGeometry();
  upper.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  upper.computeVertexNormals();
  // 山花：底边也切成 n 段（扇形），和下段两侧的接缝顶点对上（整块三角形时接缝裂缝，俯视透出屋里，自查 2026-12-02 查出）
  const gp: number[] = [];
  for (const sx of [1, -1]) {
    for (let i = 0; i < n; i++) {
      const z0 = sx * (dm - (2 * dm * i) / n), z1 = sx * (dm - (2 * dm * (i + 1)) / n);
      gp.push(sx * xm, yM, z0, sx * xm, yM, z1, sx * ridge, h, 0);
    }
  }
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
  const x0 = 256 - ((chars.length - 1) * 128) / 2; // 按字数居中（12-04 用户：孤山公园“公园”两字要居中；四个字的匾和原来一样从 64 起）
  chars.forEach((ch, i) => g.fillText(ch, x0 + i * 128, 76));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function box(sx: number, sy: number, sz: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const b = new THREE.BoxGeometry(sx, sy, sz);
  b.translate(x, y, z);
  return b;
}

export function createHall(p: HallParams): THREE.Group {
  const hall = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: p.wallColor ?? '#cbc6b8', roughness: 0.95 });
  const wood = new THREE.MeshStandardMaterial({ color: p.woodColor ?? '#5a2c20', roughness: 0.85 }); // 栗红
  const tile = new THREE.MeshStandardMaterial({ map: tileTexture(), roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.25, roof: true } }); // 黑瓦
  const soffitMat = new THREE.MeshStandardMaterial({ color: '#21150f', roughness: 0.95, side: THREE.DoubleSide, userData: { envScale: 0.3 } }); // 檐底
  const fasciaMat = new THREE.MeshStandardMaterial({ color: '#141516', roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.3 } }); // 封檐
  const ridgeMat = new THREE.MeshStandardMaterial({ color: '#161718', roughness: 0.85, userData: { envScale: 0.25, roof: true } });
  const lattice = new THREE.MeshStandardMaterial({ map: latticeTexture(), roughness: 0.9 });
  const winMat = new THREE.MeshStandardMaterial({ map: windowTexture(), roughness: 0.9 });
  const dark = new THREE.MeshStandardMaterial({ color: '#120c09', roughness: 1 });

  const two = p.storeys === 2;
  const hw = p.width / 2, hd = p.depth / 2, ver = p.veranda ?? 0;
  const bays = p.bays, bw = p.width / bays;
  const doors = p.doorBays ?? [Math.floor(bays / 2)];
  const walls: THREE.BufferGeometry[] = [], woods: THREE.BufferGeometry[] = [];

  // ---- 底层 ----
  // 单层时墙顶就是屋檐处，屋面在墙线上的高度由下面的屋顶部分算；两层时墙伸进腰檐 0.3 米，墙顶和屋面之间不留缝
  // 构件顶面都比屋面在墙线处低一点（单层墙顶低 6 厘米、柱和额枋低 8 厘米），屋面完全盖住，不露出红线白点（用户 2026-12-02：屋檐上有杂色）
  // 两层：墙顶不能高过腰檐瓦面在墙外皮处的高度（腰檐从檐口 storey1 − 0.35 斜到上层墙脚 storey1 + 0.75，墙外皮在檐口往里 skO 处）。
  // 原来一律 storey1 + 0.3，杭州城城楼（腰檐出挑 0.6、上层缩进 0.6）瓦面在墙外皮只有 storey1 + 0.2，墙顶从瓦里戳出一道道白（用户 2026-12-03）。
  const skO0 = (p.veranda ?? 0) + (p.skirtOver ?? 1.4) * 0.6, inset0 = p.upperInset ?? 1;
  const skirtAtWall = p.storey1 - 0.35 + 1.1 * (skO0 / (skO0 + inset0));
  const S1 = two ? Math.min(p.storey1 + 0.3, skirtAtWall - 0.06) : p.storey1 - 0.06;
  if (p.sides === 'open') woods.push(box(0.3, 0.4, p.depth - 0.24, -hw, p.storey1 - 0.28, 0), box(0.3, 0.4, p.depth - 0.24, hw, p.storey1 - 0.28, 0)); // 两山额枋（柱子由正背面出）
  else walls.push(box(0.3, S1, p.depth, -hw + 0.15, S1 / 2, 0), box(0.3, S1, p.depth, hw - 0.15, S1 / 2, 0)); // 两山白墙
  // 正面、背面：柱、额枋、每间门窗
  const geshanMat = new THREE.MeshStandardMaterial({ map: geshanTexture(), roughness: 0.9 });
  const paperMat = new THREE.MeshStandardMaterial({ map: paperLatticeTexture(), roughness: 0.9 });
  const plankMat = new THREE.MeshStandardMaterial({ map: plankDoorTexture(), roughness: 0.85 });
  const frameMat = new THREE.MeshStandardMaterial({ color: '#b8b2a4', roughness: 0.9 }); // 圆窗石框
  /** 寺院做法：逐间（门窗贴在墙面 / 柱中线外 2 厘米，背面转 180°） */
  const templeFacade = (sz: 1 | -1, kinds: BayStyle[]) => {
    const zf = sz * (hd - 0.12), ph0 = p.storey1 - 0.08;
    const plane = (w: number, h: number, x: number, y: number, mat: THREE.Material, out = 0.02) => {
      const pg = new THREE.PlaneGeometry(w, h);
      if (mat === paperMat) { const uv = pg.getAttribute('uv') as THREE.BufferAttribute; for (let k = 0; k < uv.count; k++) uv.setXY(k, (uv.getX(k) * w) / 1.3, (uv.getY(k) * h) / 0.65); } // 格子按尺寸平铺（一张 1.3 × 0.65 米），不拉长
      const m = new THREE.Mesh(pg, mat);
      m.position.set(x, y, zf + sz * out);
      if (sz < 0) m.rotation.y = Math.PI;
      hall.add(m);
      return m;
    };
    for (let i = 0; i <= bays; i++) woods.push(box(0.26, ph0, 0.34, -hw + i * bw, ph0 / 2, zf + sz * 0.06)); /* 柱比实墙外皮凸 11 厘米、里面比墙里皮缩 7 厘米（原来外面只凸 1 厘米，实墙间的柱和墙面闪，2026-12-04 灵隐寺，Z01） */
    woods.push(box(p.width - 0.04, 0.4, 0.3, 0, ph0 - 0.2, zf)); // 额枋（两头各缩 2 厘米藏进山墙：原来端面和山墙外皮同平面，墙角檐下会闪，2026-12-04 Z01）
    if (two) walls.push(box(p.width, S1 - p.storey1 + 0.2, 0.28, 0, p.storey1 + (S1 - p.storey1) / 2 - 0.1, zf));
    const ph = p.storey1 - 0.4, tH = 0.7; // 门窗顶（额枋下），横披高
    for (let i = 0; i < bays; i++) {
      const kind = kinds[i] ?? 'wall', x0 = -hw + i * bw + 0.13, x1 = -hw + (i + 1) * bw - 0.13, w = x1 - x0, xc = (x0 + x1) / 2;
      if (kind === 'geshan' || kind === 'kanchuang') {
        const mid = ph - tH; // 横披下沿
        plane(w, tH - 0.1, xc, mid + tH / 2, paperMat); // 横披
        woods.push(box(w, 0.1, 0.12, xc, mid, zf + sz * 0.03)); // 中槛
        if (kind === 'geshan') {
          const n = w > 4.2 ? 6 : 4, lw = w / n;
          for (let k = 0; k < n; k++) plane(lw - 0.04, mid - 0.05, x0 + lw * (k + 0.5), (mid - 0.05) / 2, geshanMat);
          for (let k = 1; k < n; k++) woods.push(box(0.05, mid, 0.1, x0 + lw * k, mid / 2, zf + sz * 0.03)); // 扇缝
        } else {
          const sill = p.sillHeight ?? 0.9;
          walls.push(box(w + 0.1, sill, 0.26, xc, sill / 2, zf));
          woods.push(box(w + 0.14, 0.1, 0.32, xc, sill + 0.02, zf)); // 窗台（比槛墙两头各长 2 厘米，端面不和槛墙同平面，Z01）
          const n = Math.max(2, Math.round(w / 0.9)), lw = w / n;
          for (let k = 0; k < n; k++) plane(lw - 0.04, mid - sill - 0.1, x0 + lw * (k + 0.5), sill + (mid - sill) / 2, paperMat);
        }
        continue;
      }
      // 实墙类：整间墙（门洞另做）
      if (kind === 'gate' || kind === 'gateSmall') {
        const k = kind === 'gate' ? 1 : 0.72, aw = Math.min(w * 0.62, 3.0 * k), ah = Math.min(S1 * 0.78, 3.8 * k), r = aw / 2;
        const sh = new THREE.Shape();
        // 拱门是墙底的缺口（不是洞）：洞底和墙底重合时多出一个朝上的面，和台明面同高会闪（2026-12-04 灵隐寺叠面检查查出，Z01）
        sh.moveTo(x0, 0); sh.lineTo(xc - r, 0); sh.lineTo(xc - r, ah - r); sh.absarc(xc, ah - r, r, Math.PI, 0, true); sh.lineTo(xc + r, 0); sh.lineTo(x1, 0); sh.lineTo(x1, S1); sh.lineTo(x0, S1); sh.lineTo(x0, 0);
        const g = new THREE.ExtrudeGeometry(sh, { depth: 0.3, bevelEnabled: false, curveSegments: 16 });
        g.translate(0, 0, sz * (hd - 0.15) - 0.15);
        walls.push(g.toNonIndexed());
        // 两扇关着的实木板门，退进墙里 0.1；门洞上沿的拱里用暗色填
        const dz = sz * (hd - 0.15) - sz * 0.05;
        for (const sg of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(r - 0.02, ah - r), plankMat); m.position.set(xc + sg * r / 2, (ah - r) / 2, dz); if (sz < 0) m.rotation.y = Math.PI; hall.add(m); }
        const arch = new THREE.Mesh(new THREE.CircleGeometry(r, 16, 0, Math.PI), plankMat); /* 拱里也是门板（原来暗色像个洞） */ arch.position.set(xc, ah - r, dz); if (sz < 0) arch.rotation.y = Math.PI; hall.add(arch);
        continue;
      }
      walls.push(box(w + 0.26, S1, 0.3, xc, S1 / 2, sz * (hd - 0.15)));
      if (kind === 'round') {
        const r = Math.min(w * 0.32, 0.95), yc = S1 * 0.55, zo = sz * (hd - 0.15 + 0.17);
        const disk = new THREE.Mesh(new THREE.CircleGeometry(r, 32), paperMat); disk.position.set(xc, yc, zo); if (sz < 0) disk.rotation.y = Math.PI; hall.add(disk);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(r + 0.06, 0.07, 6, 40), frameMat); ring.position.set(xc, yc, zo); hall.add(ring);
      }
    }
  };
  /** 素白墙做法（可选 plainFront / plainBack，2026-12-04 刘庄长白墙楼，照二我轩 Ar01-033）：整面白墙一块挖洞，不露柱和额枋；
   *  'win' 方形花窗（石框比墙面凸 4 厘米，格子在墙厚正中）、'door' 双扇板门（关着）、'wall' 实墙。墙外皮比山墙端面凸 6 厘米（Z01） */
  const plainFacade = (sz: 1 | -1, kinds: ('wall' | 'win' | 'door')[]) => {
    const zc = sz * (hd - 0.09), sh = new THREE.Shape(), W2 = hw + 0.06;
    // 外轮廓：门是从墙底开的缺口（不是洞：洞底和墙底重合会多出一个朝上的面，和台明面同高，Z01）；窗是洞
    sh.moveTo(-W2, 0);
    kinds.forEach((k, i) => { if (k !== 'door') return; const xc = -hw + (i + 0.5) * bw, hw2 = Math.min(0.85, bw * 0.32) + 0.12, yt = Math.min(2.7, S1 - 0.5) + 0.12; sh.lineTo(xc - hw2, 0); sh.lineTo(xc - hw2, yt); sh.lineTo(xc + hw2, yt); sh.lineTo(xc + hw2, 0); });
    sh.lineTo(W2, 0); sh.lineTo(W2, S1); sh.lineTo(-W2, S1); sh.closePath();
    const frames: THREE.BufferGeometry[] = [];
    kinds.forEach((k, i) => {
      if (k === 'wall') return;
      const xc = -hw + (i + 0.5) * bw, hwid = k === 'win' ? Math.min(0.7, bw * 0.3) : Math.min(0.85, bw * 0.32), y0 = k === 'win' ? 1.0 : 0, y1 = k === 'win' ? Math.min(2.6, S1 - 0.6) : Math.min(2.7, S1 - 0.5);
      const fw = 0.12, fd = 0.38, yb = k === 'win' ? y0 - fw : 0; // 石框：墙洞按框外沿开，框填在洞里、比墙面前后各凸 4 厘米（框的外侧面和洞壁背对背，不同向叠面，Z01）
      if (k === 'win') { const hole = new THREE.Path(); hole.moveTo(xc - hwid - fw, yb); hole.lineTo(xc - hwid - fw, y1 + fw); hole.lineTo(xc + hwid + fw, y1 + fw); hole.lineTo(xc + hwid + fw, yb); hole.closePath(); sh.holes.push(hole); }
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(2 * hwid, y1 - y0), k === 'win' ? lattice : plankMat); pane.position.set(xc, (y0 + y1) / 2, zc); if (sz < 0) pane.rotation.y = Math.PI; hall.add(pane);
      frames.push(box(2 * hwid + 2 * fw, fw, fd, xc, y1 + fw / 2, zc), box(fw, y1 - y0, fd, xc - hwid - fw / 2, (y0 + y1) / 2, zc), box(fw, y1 - y0, fd, xc + hwid + fw / 2, (y0 + y1) / 2, zc));
      if (k === 'win') frames.push(box(2 * hwid + 2 * fw, fw, fd, xc, y0 - fw / 2, zc));
      if (k === 'door') woods.push(box(0.05, y1 - y0, 0.1, xc, (y0 + y1) / 2, zc));
    });
    walls.push(new THREE.ExtrudeGeometry(sh, { depth: 0.3, bevelEnabled: false }).translate(0, 0, zc - 0.15).toNonIndexed());
    if (frames.length) { const fm = new THREE.Mesh(mergeGeometries(frames), frameMat); hall.add(fm); }
  };
  const facade = (sz: 1 | -1, style: 'lattice' | 'window' | 'wall' | 'open', doors: number[]) => {
    const plain = sz > 0 ? p.plainFront : p.plainBack;
    if (plain) { plainFacade(sz, plain); return; }
    const kinds = sz > 0 ? p.frontBays : p.backBays;
    if (kinds) { templeFacade(sz, kinds); return; }
    const zf = sz * (hd - 0.12);
    if (style === 'wall') {
      walls.push(box(p.width, S1, 0.3, 0, S1 / 2, sz * (hd - 0.15)));
      return;
    }
    const ph0 = p.storey1 - 0.08;
    for (let i = 0; i <= bays; i++) woods.push(box(0.26, ph0, 0.26, -hw + i * bw, ph0 / 2, zf));
    woods.push(box(p.width - 0.04, 0.4, 0.3, 0, ph0 - 0.2, zf)); // 额枋（两头各缩 2 厘米藏进山墙：原来端面和山墙外皮同平面，墙角檐下会闪，2026-12-04 Z01）
    if (two) walls.push(box(p.width, S1 - p.storey1 + 0.2, 0.28, 0, p.storey1 + (S1 - p.storey1) / 2 - 0.1, zf)); // 枋上到腰檐
    if (style === 'open') return;
    const sill = p.sillHeight ?? 0.9;
    for (let i = 0; i < bays; i++) {
      const x0 = -hw + i * bw + 0.13, x1 = -hw + (i + 1) * bw - 0.13, ph = p.storey1 - 0.4;
      if (doors.includes(i)) {
        // 门：两扇往屋里开的格子门
        for (const sg of [-1, 1]) {
          const L = (x1 - x0) / 2;
          const leaf = new THREE.Mesh(new THREE.BoxGeometry(L, ph, 0.07), lattice);
          leaf.geometry.translate((-sg * L) / 2, 0, 0);
          leaf.position.set(sg < 0 ? x0 : x1, ph / 2, zf);
          leaf.rotation.y = -sg * sz * 1.2;
          hall.add(leaf);
        }
        continue;
      }
      if (style === 'window') {
        // 窗下白色槛墙 + 上面格子窗
        walls.push(box(x1 - x0 + 0.1, sill, 0.24, (x0 + x1) / 2, sill / 2, zf));
        const pane = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, ph - sill), winMat);
        pane.position.set((x0 + x1) / 2, sill + (ph - sill) / 2, zf + sz * 0.02);
        if (sz < 0) pane.rotation.y = Math.PI;
        hall.add(pane);
        woods.push(box(x1 - x0 + 0.14, 0.12, 0.3, (x0 + x1) / 2, sill + 0.03, zf)); // 窗台（比槛墙两头各长 2 厘米：原来同宽，两头端面和槛墙端面同平面，藏在柱里，2026-12-04 叠面检查查出）
        continue;
      }
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, ph), lattice);
      pane.position.set((x0 + x1) / 2, ph / 2, zf + sz * 0.02);
      if (sz < 0) pane.rotation.y = Math.PI;
      hall.add(pane);
    }
  };
  facade(1, p.front, doors);
  facade(-1, p.back, p.backDoorBays ?? (p.back === 'lattice' ? doors : []));
  woods.push(box(p.width - 0.4, 0.12, p.depth - 0.4, 0, p.storey1 + 0.02, 0)); // 天花（从门里看进去不空）
  // 室内暗面：门里看进去是暗的（单层没有外廊时）
  if (!two && p.back !== 'open' && p.front !== 'open' && p.sides !== 'open') {
    const inner = new THREE.Mesh(new THREE.PlaneGeometry(p.width - 0.7, p.storey1), dark);
    inner.position.set(0, p.storey1 / 2, -hd + 0.32);
    hall.add(inner);
  }

  // 外廊：一圈圆柱，柱头连枋
  if (ver > 0) {
    const colG: THREE.BufferGeometry[] = [];
    const vw = hw + ver, vd = hd + ver;
    const addCol = (x: number, z: number) => {
      const c = new THREE.CylinderGeometry(0.15, 0.16, p.storey1 - 0.2, 10);
      c.translate(x, (p.storey1 - 0.2) / 2, z);
      colG.push(c);
    };
    for (let i = 0; i <= bays; i++) for (const sz of [1, -1]) addCol(-hw + i * bw, sz * vd);
    for (const sx of [1, -1]) for (const z of [-vd, -hd / 2, hd / 2, vd]) addCol(sx * vw, z);
    woods.push(box(vw * 2, 0.3, 0.22, 0, p.storey1 - 0.32, vd), box(vw * 2, 0.3, 0.22, 0, p.storey1 - 0.32, -vd)); // 柱头枋，顶面压在腰檐下
    woods.push(box(0.22, 0.3, vd * 2, vw, p.storey1 - 0.32, 0), box(0.22, 0.3, vd * 2, -vw, p.storey1 - 0.32, 0));
    hall.add(new THREE.Mesh(mergeGeometries(colG), wood));
  }

  // ---- 顶层：两层时是缩进的上层；单层时就是底层本身 ----
  let uw = hw, ud = hd, uy = 0, uH = p.storey1;
  if (two) {
    const H2 = p.storey2 ?? 3, inset = p.upperInset ?? 1, skirtOver = p.skirtOver ?? 1.4;
    // 腰檐：起翘的一圈，从檐口到上层墙脚；量过外廊柱的柱头时正好在枋上
    const skO = ver + skirtOver * 0.6;
    const skE = p.storey1 - 0.35, skT = p.storey1 + 0.75;
    const sk = liftedBand(hw + skO, hd + skO, skE, hw - inset, hd - inset, skT, p.lift * 0.6, 0.25);
    hall.add(new THREE.Mesh(sk.top, tile), new THREE.Mesh(sk.under, soffitMat), new THREE.Mesh(sk.fascia, fasciaMat));
    uw = hw - inset; ud = hd - inset; uy = skT - 0.05; uH = H2; // 上层墙脚落在腰檐内圈上
    walls.push(box(0.25, H2 - 0.06, ud * 2, -uw + 0.12, uy + (H2 - 0.06) / 2, 0), box(0.25, H2 - 0.06, ud * 2, uw - 0.12, uy + (H2 - 0.06) / 2, 0));
    for (const sz of [1, -1]) {
      if (p.upperPlain) {
        walls.push(box(uw * 2 + 0.2, H2 - 0.06, 0.25, 0, uy + (H2 - 0.06) / 2, sz * (ud - 0.06)));
        const mode = sz > 0 ? p.upperWin?.front : p.upperWin?.back;
        if (mode) {
          const n = bays, bwU = (uw * 2) / n, ww = Math.min(1.8, bwU * 0.62), wh = Math.min(2.0, H2 - 1.0), face = ud - 0.06 + 0.125; // 墙外皮
          for (let i = 0; i < n; i++) {
            if (mode === 'alt' && (i - Math.floor(n / 2)) % 2 !== 0) continue;
            const x = -uw + bwU * (i + 0.5), yc = uy + 0.9 + wh / 2;
            const pane = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), winMat);
            pane.position.set(x, yc, sz * (face + 0.06)); if (sz < 0) pane.rotation.y = Math.PI; hall.add(pane); // 离墙外皮 6 厘米（Z01）
            woods.push(box(ww + 0.24, 0.1, 0.16, x, uy + 0.9 - 0.06, sz * (face + 0.08))); // 窗台（前脸离窗面 10 厘米）
            woods.push(box(ww + 0.24, 0.12, 0.12, x, uy + 0.9 + wh + 0.07, sz * (face + 0.07))); // 窗楣
          }
        }
        continue;
      } // 上层白墙：外皮比两山墙端面凸 6.5 厘米、两头伸出山墙外皮 9.5 厘米（Z01）
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(uw * 2 - 0.5, H2 - 0.45), lattice); /* 顶比檐下填实块底低 5 厘米（原来高 0.3，和填实块正面同平面叠 10 厘米，Z01） */
      pane.position.set(0, uy + (H2 - 0.45) / 2 + 0.1, sz * (ud - 0.05));
      if (sz < 0) pane.rotation.y = Math.PI;
      hall.add(pane);
      for (let i = 0; i <= 4; i++) woods.push(box(0.22, H2 - 0.08, 0.22, /* 两头的柱比两山墙外皮凸 5.5 厘米（原来差 5 毫米，Z01） */ -uw + 0.05 + (i * (uw * 2 - 0.1)) / 4, uy + (H2 - 0.08) / 2, sz * (ud - 0.02)));
    }
    // 平座栏杆（收窄、抬高，地板不戳穿腰檐）
    const rw = uw + 0.45, rd = ud + 0.45, ry = uy + 0.05;
    for (const [sx, sz, len, alongX] of [[0, rd, rw * 2, true], [0, -rd, rw * 2, true], [rw, 0, rd * 2, false], [-rw, 0, rd * 2, false]] as const) {
      woods.push(alongX ? box(len, 0.1, 0.1, sx, ry + 0.85, sz) : box(0.1, 0.1, len, sx, ry + 0.85, sz));
      woods.push(alongX ? box(len, 0.08, 0.08, sx, ry + 0.25, sz) : box(0.08, 0.08, len, sx, ry + 0.25, sz));
      for (let t = -len / 2; t <= len / 2 + 1e-6; t += 0.35) woods.push(alongX ? box(0.05, 0.6, 0.05, sx + t, ry + 0.55, sz) : box(0.05, 0.6, 0.05, sx, ry + 0.55, sz + t));
    }
    woods.push(box(rw * 2 + 0.1, 0.1, rd * 2 + 0.1, 0, ry, 0)); // 平座地板
    // 三重檐（可选 storey3，2026-12-04 灵隐寺 1910 年代大殿：底层、二层各一道腰檐，三层上歇山顶）：二层顶上再一道腰檐、再缩进一层。不给照旧
    if (p.storey3) {
      const H3 = p.storey3, in3 = p.upperInset3 ?? inset, sO = skirtOver * 0.6;
      const e2 = uy + H2 - 0.35, t2 = uy + H2 + 0.75;
      const sk2 = liftedBand(uw + sO, ud + sO, e2, uw - in3, ud - in3, t2, p.lift * 0.6, 0.25);
      hall.add(new THREE.Mesh(sk2.top, tile), new THREE.Mesh(sk2.under, soffitMat), new THREE.Mesh(sk2.fascia, fasciaMat));
      uw -= in3; ud -= in3; uy = t2 - 0.05; uH = H3;
      walls.push(box(0.25, H3 - 0.06, ud * 2, -uw + 0.12, uy + (H3 - 0.06) / 2, 0), box(0.25, H3 - 0.06, ud * 2, uw - 0.12, uy + (H3 - 0.06) / 2, 0));
      for (const sz of [1, -1]) {
        const pane = new THREE.Mesh(new THREE.PlaneGeometry(uw * 2 - 0.5, H3 - 0.45), lattice); /* 顶比檐下填实块底低 5 厘米（原来高 0.3，和填实块正面同平面叠 10 厘米，Z01） */
        pane.position.set(0, uy + (H3 - 0.45) / 2 + 0.1, sz * (ud - 0.05));
        if (sz < 0) pane.rotation.y = Math.PI;
        hall.add(pane);
        for (let i = 0; i <= 4; i++) woods.push(box(0.22, H3 - 0.08, 0.22, -uw + 0.05 + (i * (uw * 2 - 0.1)) / 4, uy + (H3 - 0.08) / 2, sz * (ud - 0.02)));
      }
      const rw3 = uw + 0.45, rd3 = ud + 0.45, ry3 = uy + 0.05;
      for (const [sx, sz, len, alongX] of [[0, rd3, rw3 * 2, true], [0, -rd3, rw3 * 2, true], [rw3, 0, rd3 * 2, false], [-rw3, 0, rd3 * 2, false]] as const) {
        woods.push(alongX ? box(len, 0.1, 0.1, sx, ry3 + 0.85, sz) : box(0.1, 0.1, len, sx, ry3 + 0.85, sz));
        woods.push(alongX ? box(len, 0.08, 0.08, sx, ry3 + 0.25, sz) : box(0.08, 0.08, len, sx, ry3 + 0.25, sz));
        for (let t = -len / 2; t <= len / 2 + 1e-6; t += 0.35) woods.push(alongX ? box(0.05, 0.6, 0.05, sx + t, ry3 + 0.55, sz) : box(0.05, 0.6, 0.05, sx, ry3 + 0.55, sz + t));
      }
      woods.push(box(rw3 * 2 + 0.1, 0.1, rd3 * 2 + 0.1, 0, ry3, 0));
    }
  }
  // 匾：顶层正面当中
  if (p.plaque) {
    const plq = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.8), new THREE.MeshStandardMaterial({ map: plaqueTexture(p.plaque), roughness: 0.7 }));
    plq.position.set(0, uy + uH - 0.6, ud + 0.06);
    hall.add(plq);
  }
  if (walls.length) {
    const wg = mergeGeometries(walls.some((g) => !g.index) ? walls.map((g) => (g.index ? g.toNonIndexed() : g)) : walls); // 拱门墙（挤出）不带索引
    if (p.aged) { // 做旧：按米重算贴图坐标，墙底到墙顶一张
      wg.computeBoundingBox();
      wallUV(wg, wg.boundingBox!.min.y, wg.boundingBox!.max.y - wg.boundingBox!.min.y);
      white.map = agedWallTexture(p.agedSeed ?? 5, p.aged, 0);
    }
    hall.add(new THREE.Mesh(wg, white)); // 四面敞开的亭子没有墙
  }
  hall.add(new THREE.Mesh(mergeGeometries(woods.map((b) => b.toNonIndexed())), wood));

  // 顶层歇山顶：屋面量过墙线时落在墙顶上（按坡更缓的那面算，另一面的缝用填实块填上）
  const RW = uw + p.roofOver, RD = ud + p.roofOver, yMid = p.roofHeight * 0.45;
  const xmR = RW * 0.5 + RW * 0.5 * 0.3;
  const fFront = p.roofOver / (RD * 0.5), fSide = p.roofOver / (RW - xmR);
  const fMin = Math.min(fFront, fSide), fMax = Math.max(fFront, fSide);
  const yTop = uy + uH, yR = yTop - yMid * fMin;
  // 墙顶到屋面的填实：整块只填到较低那面的高度（比屋面低 3 厘米），较高那面单独补一道薄墙，都不戳出屋面。
  // 整块按较高那面填时，会从较低那面的屋面里露出白点（门厅、苏堤春晓都踩过，用户 2026-12-02）
  const fills: THREE.BufferGeometry[] = [];
  const lo = yTop - 0.03, hi = yTop + yMid * (fMax - fMin) - 0.03, b0 = yTop - 0.3;
  fills.push(box(uw * 2 - 0.1, lo - b0, ud * 2 - 0.1, 0, (lo + b0) / 2, 0));
  if (hi > lo + 0.01) {
    for (const s of [1, -1]) {
      if (fSide > fFront) fills.push(box(0.15, hi - b0, ud * 2 - 0.6, s * (uw - 0.13), (hi + b0) / 2, 0)); /* 补缝薄墙厚 0.25 → 0.15：外皮比墙外皮缩进 5.5 厘米、里皮比墙里皮凸 9.5 厘米（原来都差 5 毫米，和墙顶叠在一起，Z01） */
      else fills.push(box(uw * 2 - 0.6, hi - b0, 0.15, 0, (hi + b0) / 2, s * (ud - 0.13)));
    }
  }
  hall.add(new THREE.Mesh(mergeGeometries(fills), white));
  const hg = hipGable(RW, RD, p.roofHeight, p.lift);
  for (const [geo, mat] of [[hg.roof, tile], [hg.under, soffitMat], [hg.fascia, fasciaMat]] as const) {
    const mm = new THREE.Mesh(geo, mat);
    mm.position.y = yR;
    hall.add(mm);
  }
  const gb = new THREE.Mesh(hg.gables, new THREE.MeshStandardMaterial({ color: '#2a1d16', roughness: 0.95, side: THREE.DoubleSide, userData: { envScale: 0.3, roof: true } })); // 山花：深色
  gb.position.y = yR;
  hall.add(gb);
  const ridgeLen = (uw + p.roofOver) * 1.0 + 0.6;
  const rdg = new THREE.Mesh(new THREE.BoxGeometry(ridgeLen, 0.35, 0.35), ridgeMat);
  rdg.position.y = yR + p.roofHeight + 0.12;
  hall.add(rdg);
  for (const s of [-1, 1]) {
    // 正吻：脊两头翘起的一块
    const kiss = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.9, 0.4), ridgeMat);
    kiss.position.set((s * ridgeLen) / 2, yR + p.roofHeight + 0.45, 0);
    kiss.rotation.z = -s * 0.25;
    hall.add(kiss);
  }
  // 檐下一圈深色檐枋
  const fasc = new THREE.Mesh(new THREE.BoxGeometry(uw * 2 + 0.04, 0.3, ud * 2 + 0.04), wood);
  fasc.position.y = yTop - 0.2; // 顶面低于屋面 5 厘米
  hall.add(fasc);

  hall.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  hall.userData.kind = '房屋'; // 自查用
  return hall;
}
