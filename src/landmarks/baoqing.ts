import * as THREE from 'three';
import { hipGable } from '../generators/hall';
import { tileTexture } from '../generators/pavilion';
import { stoneSlabTexture, stairsGeo, treeAt, meterUV } from './siteKit';

/**
 * 抱青别墅（今北山街 38–40 号，杭州国画院美术馆），1907 年南浔邢赓星建。设计稿 design/baoqing.html。
 * 设计稿 3（2026-12-04）照用户给的今天南立面照片重做：
 * - 直接坐在路面上，台基约 0.3 米；七开间横向舒展，一层约 4.2、二层约 3.8 米；
 * - 红砖、青砖一层层横向相间成条纹（柱、拱券墙），廊后墙面点缀青砖菱形；
 * - 八根方柱有砖柱础、外挑砖柱头，拱从柱头起，拱圈一圈外凸的浅色砖券；
 * - 一二层券洞下半都有铁艺栏杆（一层正中开门那间没有），券后深色木框门窗，一层正中圆顶大门加扇形亮子；
 * - 檐口厚重的砖叠涩线脚，屋顶坡缓、出檐短，正面几乎看不到瓦；
 * - 巴洛克曲线山花：和立面同一平面、从檐口直接升起，约占立面三分之一宽，中间尖起，红底满布白色卷草浮雕，正中一扇木框方窗。
 * 位置、朝向按 OSM 历史建筑轮廓 way 782582530。世界坐标（断桥原点，x 东 z 南）。
 */
export const BQ = {
  cx: -557.6, cz: 112.0, // 主楼中心（OSM 轮廓南边中点往里 6 米）
  ang: 0.613, // 正面朝向（法向 (0.575, 0.818)，偏东南对湖）
  W: 18.4, D: 12, veranda: 2.4, H1: 4.2, H2: 3.8, // 面阔、进深、外廊深、一二层高
};

/**
 * 设计地面：主地图这里的地形数据含今天的房子和树冠，北山路边被抬成了坡（用户："这个别墅在平地上"）。
 * 楼和门前院子整平到门前路面高，四周 18 米内缓缓接回后面的地势，不砌挡土墙、不留陡坎（12-04 用户："就算把它地面整平，也要缓缓地连上后面的地势，千万不要有突兀的地方"）。
 */
export function baoqingGround(H: (x: number, z: number) => number): { ground: (x: number, z: number) => number; level: number } {
  const P = BQ, cos = Math.cos(P.ang), sin = Math.sin(P.ang);
  const toW = (u: number, v: number): [number, number] => [P.cx + u * cos + v * sin, P.cz - u * sin + v * cos];
  const toL = (x: number, z: number): [number, number] => { const dx = x - P.cx, dz = z - P.cz; return [dx * cos - dz * sin, dx * sin + dz * cos]; };
  const level = H(...toW(0, P.D / 2 + 8));
  const u0 = P.W / 2 + 3, v0 = -P.D / 2 - 2, v1 = P.D / 2 + 8, sm = THREE.MathUtils.smoothstep, R = 18;
  const ground = (x: number, z: number) => {
    const h = H(x, z), [u, v] = toL(x, z);
    const d = Math.hypot(Math.max(0, Math.abs(u) - u0), Math.max(0, v - v1, v0 - v));
    if (d >= R) return h;
    return level + (h - level) * sm(d, 0, R);
  };
  return { ground, level };
}

/** 红青砖横条：三皮红、两皮青相间；diamond = true 时在红砖带里点缀青砖菱形（廊后墙面）。1 张 = 2 米见方 */
function bandBrick(diamond: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512; const g = c.getContext('2d')!;
  g.fillStyle = '#bfb6a6'; g.fillRect(0, 0, 512, 512);
  let s = diamond ? 9 : 5; const r = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  const rows = 40, bh = 512 / rows, bw = 46;
  for (let row = 0; row < rows; row++) {
    const greyBand = row % 5 >= 3, off = row % 2 ? bw / 2 : 0;
    for (let x = -off; x < 512; x += bw) {
      const cx = (x + bw / 2) / 512, cy = (row + 0.5) / rows;
      const dia = diamond && !greyBand && Math.abs(Math.abs(((cx * 3) % 1) - 0.5) + Math.abs(((cy * 3) % 1) - 0.5) - 0.32) < 0.06;
      const grey = greyBand || dia, v = 0.84 + r() * 0.22;
      g.fillStyle = grey ? `rgb(${Math.round(92 * v)},${Math.round(98 * v)},${Math.round(96 * v)})` : `rgb(${Math.round(168 * v)},${Math.round(84 * v)},${Math.round(62 * v)})`;
      g.fillRect(x + 1, row * bh + 1, bw - 2, bh - 2);
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

/**
 * 山花堆塑（12-04 用户："太浮夸了……颜色根本不对和下面不符合"）：资料"粉底白色的西式缠枝花纹堆塑"，照片里底色和下面砖墙同一种砖红。
 * 底色取红砖带的平均色；白色缠枝卷草左右对称，从中轴往两边铺开（只画左半，再镜像）。宽 1024 对应山花宽、高 512 对应山花高
 */
function gableTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d')!;
  g.fillStyle = '#7a3a2b'; g.fillRect(0, 0, 1024, 512); /* 灯光下会提亮，底色取得比砖带深一档，看上去和下面砖墙一致 */
  const half = document.createElement('canvas'); half.width = 512; half.height = 512; const h = half.getContext('2d')!;
  h.strokeStyle = '#eee8dc'; h.fillStyle = '#eee8dc'; h.lineCap = 'round';
  // 主藤两道：一道沿底边往外，一道在中部往外上方，每个波峰挂一个卷和两片叶（铺满半边）
  for (const [y00, dy, n] of [[460, 14, 9], [300, 22, 7]] as const) {
    const pts: [number, number][] = [];
    for (let i = 0; i <= n; i++) pts.push([512 - i * (470 / n), y00 - i * dy + (i % 2 ? -34 : 26)]);
    h.lineWidth = 12; h.beginPath(); h.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) h.quadraticCurveTo((pts[i - 1][0] + pts[i][0]) / 2, pts[i - 1][1] + (i % 2 ? -46 : 46), pts[i][0], pts[i][1]);
    h.stroke();
    pts.slice(1).forEach(([x, y], i) => {
      const up = i % 2 === 0, rr = 34 - i * 1.5;
      h.lineWidth = 9; h.beginPath(); h.arc(x, y + (up ? -rr : rr), rr, up ? 0.5 : -2.6, up ? 4.6 : 1.5); h.stroke();
      h.lineWidth = 6; h.beginPath(); h.arc(x + 9, y + (up ? -rr : rr), rr * 0.45, 0, Math.PI * 1.7); h.stroke();
      for (const sg of [-1, 1]) { h.beginPath(); h.ellipse(x - 22, y + sg * 24, 22, 10, sg * 0.6, 0, Math.PI * 2); h.fill(); }
    });
  }
  // 中轴底部一朵团花
  h.beginPath(); h.arc(512, 470, 26, 0, Math.PI * 2); h.fill();
  g.drawImage(half, 0, 0); g.save(); g.translate(1024, 0); g.scale(-1, 1); g.drawImage(half, 0, 0); g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** 平面形状挖圆拱洞，挤出成拱券墙（局部 x 沿面阔、y 往上、z 厚度）；洞底留 0.06 米砖槛 */
function arcadeWall(W: number, H: number, n: number, pier: number, spring: number, t: number, bot = 0): THREE.ExtrudeGeometry {
  const sh = new THREE.Shape(); sh.moveTo(-W / 2, -bot); sh.lineTo(W / 2, -bot); sh.lineTo(W / 2, H); sh.lineTo(-W / 2, H); sh.closePath();
  const ow = (W - (n + 1) * pier) / n, rr = ow / 2;
  for (let i = 0; i < n; i++) {
    const x0 = -W / 2 + pier + i * (ow + pier), h = new THREE.Path();
    h.moveTo(x0, 0.06); h.lineTo(x0 + ow, 0.06); h.lineTo(x0 + ow, spring); h.absarc(x0 + rr, spring, rr, 0, Math.PI, false); h.lineTo(x0, 0.06);
    sh.holes.push(h);
  }
  const g = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false, curveSegments: 12 }); g.translate(0, 0, -t / 2);
  return g;
}

/** 半圆环（拱圈外凸的一圈砖券）：内半径 r、宽 w、厚 t，圆心在原点，开口朝下 */
function archRing(r: number, w: number, t: number): THREE.ExtrudeGeometry {
  const sh = new THREE.Shape(); sh.absarc(0, 0, r + w, 0, Math.PI, false); sh.lineTo(-r, 0); sh.absarc(0, 0, r, Math.PI, 0, true); sh.lineTo(r + w, 0);
  return new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false, curveSegments: 16 });
}

export function createBaoqing(G: (x: number, z: number) => number, site?: { level: number }): THREE.Group {
  const root = new THREE.Group(); root.name = '抱青别墅';
  const P = BQ, cos = Math.cos(P.ang), sin = Math.sin(P.ang);
  const toW = (u: number, v: number): [number, number] => [P.cx + u * cos + v * sin, P.cz - u * sin + v * cos];
  let lo = 1e9, hi = -1e9;
  for (let u = -P.W / 2 - 1; u <= P.W / 2 + 1; u += 1) for (let v = -P.D / 2 - 1; v <= P.D / 2 + 1; v += 1) { const y = G(...toW(u, v)); lo = Math.min(lo, y); hi = Math.max(hi, y); }
  const floor = site ? site.level + 0.3 : hi + 0.3; // 直接坐在路面上，台基约 0.3 米
  const grp = new THREE.Group(); grp.position.set(P.cx, floor, P.cz); grp.rotation.y = P.ang; root.add(grp);
  const brick = new THREE.MeshStandardMaterial({ map: bandBrick(false), roughness: 0.92, userData: { envScale: 0.25 } });
  const brickD = new THREE.MeshStandardMaterial({ map: bandBrick(true), roughness: 0.92, userData: { envScale: 0.25 } });
  const trim = new THREE.MeshStandardMaterial({ color: '#c98d68', roughness: 0.9, userData: { envScale: 0.25 } }); // 柱头、柱础、拱圈：浅橙砖
  const yellow = new THREE.MeshStandardMaterial({ color: '#d8bf7a', roughness: 0.95, userData: { envScale: 0.3 } }); // 东西墙刷黄
  const stone = (() => { const t = stoneSlabTexture(31); t.wrapS = t.wrapT = THREE.RepeatWrapping; return new THREE.MeshStandardMaterial({ map: t, color: '#a9a39a', roughness: 0.95, userData: { envScale: 0.2 } }); })();
  const wood = new THREE.MeshStandardMaterial({ color: '#3d2a20', roughness: 0.8, userData: { envScale: 0.25 } }); // 深色木框
  const glass = new THREE.MeshStandardMaterial({ color: '#2b3236', roughness: 0.3, metalness: 0.1, userData: { envScale: 0.6 } });
  const iron = new THREE.MeshStandardMaterial({ color: '#1d1e1f', roughness: 0.6, metalness: 0.3 });
  const cornice = new THREE.MeshStandardMaterial({ color: '#7d4a3c', roughness: 0.9, userData: { envScale: 0.25 } });
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); grp.add(o); return o; };
  const W = P.W, D = P.D, V = P.veranda, H1 = P.H1, H2 = P.H2, HT = H1 + H2;
  const n = 7, pier = 0.66, ow = (W - (n + 1) * pier) / n, rr = ow / 2, sp1 = H1 - rr - 0.55, sp2 = H2 - rr - 0.5;
  const fz = D / 2 - V, az = D / 2 - 0.25; // 廊后墙中线、拱券墙中线
  const bayX = (i: number) => -W / 2 + pier + ow / 2 + i * (ow + pier), pierX = (i: number) => -W / 2 + pier / 2 + i * (ow + pier);
  // ---- 台基：0.3 米石台，往下埋到地面以下 ----
  const ph = 0.3 + Math.max(0.5, floor - lo);
  add(meterUV(new THREE.BoxGeometry(W + 0.6, ph, D + 0.6), 2), stone, 0, -ph / 2, 0);
  // ---- 墙体：后墙、两山（黄）、廊后墙（菱形点缀）；墙脚插进台基 12 厘米，墙顶错开藏进檐口 ----
  add(meterUV(new THREE.BoxGeometry(W - 0.06, HT + 0.06, 0.4), 2), brick, 0, (HT - 0.18) / 2, -D / 2 + 0.23);
  for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.4, HT + 0.12, D - 0.45), yellow, sx * (W / 2 - 0.2), (HT - 0.12) / 2, -0.225);
  add(meterUV(new THREE.BoxGeometry(W - 0.82, HT + 0.04, 0.3), 2), brickD, 0, (HT - 0.2) / 2, fz);
  // ---- 南面两层拱券墙（八方柱七圆券），红青横条 ----
  add(meterUV(arcadeWall(W + 0.08, H1, n, pier, sp1, 0.5, 0.12), 2), brick, 0, 0, az);
  add(meterUV(arcadeWall(W + 0.04, H2 - 0.1, n, pier, sp2, 0.48), 2), brick, 0, H1, az);
  // 柱础、柱头（外挑）、拱圈（外凸浅色砖券），两层
  for (const [y0, sp] of [[0, sp1], [H1, sp2]] as const) {
    for (let i = 0; i <= n; i++) {
      const px = pierX(i), ew = i === 0 || i === n ? pier * 0.5 : 0, sx = i === 0 ? ew / 2 : i === n ? -ew / 2 : 0; // 两头的柱只往里挑
      add(new THREE.BoxGeometry(pier + 0.16 - ew, 0.34, 0.66), trim, px + sx, y0 + 0.17 + (y0 ? 0.3 : 0.0), az + 0.005); // 柱础（二层的放在腰线上）
      add(new THREE.BoxGeometry(pier + 0.2 - ew, 0.2, 0.7), trim, px + sx, y0 + sp - 0.1, az + 0.01); // 柱头
    }
    for (let i = 0; i < n; i++) { const ring = new THREE.Mesh(archRing(rr, 0.2, 0.08), trim); ring.position.set(bayX(i), y0 + sp, az + 0.25); grp.add(ring); }
  }
  // 腰线（二层楼板处一道凸砖带）
  add(new THREE.BoxGeometry(W + 0.2, 0.22, 0.74), trim, 0, H1 + 0.04, az + 0.02);
  add(meterUV(new THREE.BoxGeometry(W - 0.84, 0.25, V - 0.4), 2), stone, 0, H1 - 0.205, (fz + az) / 2 + 0.03); // 二层廊楼板
  // ---- 铁艺栏杆：一二层券洞下半（一层正中开门那间没有）----
  for (const [y0, skip] of [[0, 3], [H1, -1]] as const) for (let i = 0; i < n; i++) {
    if (i === skip) continue;
    const x = bayX(i), rw = ow - 0.04, yb = y0 + (y0 ? 0.15 : 0);
    add(new THREE.BoxGeometry(rw, 0.07, 0.1), wood, x, yb + 1.0, az - 0.02); // 木扶手
    add(new THREE.BoxGeometry(rw, 0.04, 0.04), iron, x, yb + 0.16, az - 0.02);
    for (let k = 0; k < 11; k++) add(new THREE.BoxGeometry(0.022, 0.82, 0.022), iron, x - rw / 2 + 0.1 + k * (rw - 0.2) / 10, yb + 0.57, az - 0.02);
    for (const dx of [-rw / 4, rw / 4]) add(new THREE.TorusGeometry(0.13, 0.014, 6, 16), iron, x + dx, yb + 0.6, az + 0.05); // 卷花
  }
  // ---- 廊后门窗：深色木框；一层正中圆顶大门 + 扇形亮子，其余方头木格门窗（上带横亮子）----
  for (const [y0, hh] of [[0, H1], [H1, H2]] as const) for (let i = 0; i < n; i++) {
    const x = bayX(i), dw = ow * 0.58, mid = y0 === 0 && i === 3, dh = mid ? hh * 0.55 : hh * 0.6;
    add(new THREE.BoxGeometry(dw, dh, 0.04), glass, x, y0 + 0.1 + dh / 2, fz + 0.2);
    for (const fx of [-dw / 2, 0, dw / 2]) add(new THREE.BoxGeometry(0.09, dh, 0.06), wood, x + fx, y0 + 0.1 + dh / 2, fz + 0.33);
    add(new THREE.BoxGeometry(dw - 0.1, 0.09, 0.06), wood, x, y0 + 0.1 + dh / 2, fz + 0.43); // 中横档（在竖框前 10 厘米）
    if (mid) { // 圆顶亮子 + 扇形分隔
      add(new THREE.CylinderGeometry(dw / 2, dw / 2, 0.02, 20, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(-Math.PI / 2), glass, x, y0 + 0.1 + dh, fz + 0.26); /* 亮子玻璃比门玻璃靠前 6 厘米 */
      for (let k = 1; k < 4; k++) { const a = (k / 4) * Math.PI, bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, dw / 2, 0.05), wood); bar.position.set(x - Math.cos(a) * dw / 4, y0 + 0.1 + dh + Math.sin(a) * dw / 4, fz + 0.45 + k * 0.07); /* 三根放射条前后错开，中心不同面 */ bar.rotation.z = a - Math.PI / 2; grp.add(bar); }
      const arcF = new THREE.Mesh(archRing(dw / 2, 0.09, 0.06), wood); arcF.position.set(x, y0 + 0.1 + dh, fz + 0.4); grp.add(arcF);
    } else {
      add(new THREE.BoxGeometry(dw + 0.12, 0.09, 0.06), wood, x, y0 + 0.1 + dh + 0.05, fz + 0.43); // 门楣
      add(new THREE.BoxGeometry(dw, 0.45, 0.02), glass, x, y0 + 0.1 + dh + 0.32, fz + 0.26); // 横亮子（比门玻璃靠前 6 厘米）
    }
  }
  // ---- 檐口：厚重的砖叠涩线脚（三层一层比一层挑出）----
  add(new THREE.BoxGeometry(W + 0.24, 0.22, D + 0.24), cornice, 0, HT + 0.03, 0);
  add(new THREE.BoxGeometry(W + 0.44, 0.2, D + 0.44), trim, 0, HT + 0.24, 0);
  add(new THREE.BoxGeometry(W + 0.64, 0.18, D + 0.64), cornice, 0, HT + 0.43, 0);
  // ---- 屋顶：缓坡、短出檐的黑瓦（正面几乎看不到）----
  const tile = new THREE.MeshStandardMaterial({ map: tileTexture(), roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.25, roof: true } });
  const soffit = new THREE.MeshStandardMaterial({ color: '#1a120d', roughness: 0.95, side: THREE.DoubleSide, userData: { envScale: 0.3 } });
  const hg = hipGable(W / 2 + 0.4, D / 2 + 0.4, 2.0, 0.08);
  const roof = new THREE.Group(); roof.position.set(0, HT + 0.52, 0); grp.add(roof);
  for (const [g, m] of [[hg.roof, tile], [hg.under, soffit], [hg.fascia, soffit]] as const) roof.add(new THREE.Mesh(g, m));
  roof.add(new THREE.Mesh(hg.gables, new THREE.MeshStandardMaterial({ color: '#2a1d16', roughness: 0.95, side: THREE.DoubleSide })));
  // ---- 阁楼山墙（山花）：照片量得约 7 米宽、3 米高（12-04 用户："太浮夸了，你能量一下这个的尺寸吗"）；和拱券墙同一平面，坐在檐口上。
  //      轮廓：两肩先凹后凸的缓 S 形，中间收成一个矮尖，顶上一颗小圆珠；砖红底白缠枝堆塑，沿边白线脚；正中木框方窗、白窗套，窗上小拱龛（资料：拱顶内一人物图案）----
  {
    const gw = 7.0, gh = 3.0, y0 = HT + 0.5, t = 0.35, gz = az + 0.25 + 0.4;
    const sh = new THREE.Shape();
    sh.moveTo(-gw / 2, 0);
    sh.bezierCurveTo(-gw * 0.46, gh * 0.22, -gw * 0.4, gh * 0.3, -gw * 0.33, gh * 0.36); // 凹
    sh.bezierCurveTo(-gw * 0.24, gh * 0.44, -gw * 0.2, gh * 0.7, -gw * 0.1, gh * 0.82); // 凸肩
    sh.quadraticCurveTo(-gw * 0.04, gh * 0.9, 0, gh); sh.quadraticCurveTo(gw * 0.04, gh * 0.9, gw * 0.1, gh * 0.82); // 矮尖
    sh.bezierCurveTo(gw * 0.2, gh * 0.7, gw * 0.24, gh * 0.44, gw * 0.33, gh * 0.36);
    sh.bezierCurveTo(gw * 0.4, gh * 0.3, gw * 0.46, gh * 0.22, gw / 2, 0); sh.closePath();
    const geo = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false, curveSegments: 16 });
    const uv = geo.getAttribute('uv') as THREE.BufferAttribute, pos = geo.getAttribute('position') as THREE.BufferAttribute;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, (pos.getX(k) + gw / 2) / gw, pos.getY(k) / gh);
    const face = new THREE.Mesh(geo, [new THREE.MeshStandardMaterial({ map: gableTexture(), roughness: 0.9, userData: { envScale: 0.25 } }), new THREE.MeshStandardMaterial({ color: '#eee8dc', roughness: 0.9 })]);
    face.position.set(0, y0, gz - t); grp.add(face);
    const edge = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.08, bevelEnabled: false, curveSegments: 16 }), new THREE.MeshStandardMaterial({ color: '#eee8dc', roughness: 0.9 }));
    edge.scale.set(1.035, 1.05, 1); edge.position.set(0, y0 - 0.04, gz - t - 0.08); grp.add(edge); // 背后大一圈的白边 = 正面一道白线脚
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8), new THREE.MeshStandardMaterial({ color: '#eee8dc', roughness: 0.9 })); ball.position.set(0, y0 + gh * 1.05 + 0.12, gz - t / 2); grp.add(ball); // 顶上小圆珠
    const wy = y0 + 1.05, ww = 0.8, wh = 1.1;
    add(new THREE.BoxGeometry(ww + 0.36, wh + 0.36, 0.05), new THREE.MeshStandardMaterial({ color: '#eee8dc', roughness: 0.9 }), 0, wy, gz + 0.03); // 白窗套
    add(new THREE.BoxGeometry(ww, wh, 0.04), glass, 0, wy, gz + 0.09);
    for (const fx of [-ww / 2, 0, ww / 2]) add(new THREE.BoxGeometry(0.07, wh, 0.05), wood, fx, wy, gz + 0.16);
    add(new THREE.BoxGeometry(ww, 0.07, 0.05), wood, 0, wy, gz + 0.23);
    const nich = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.05, 16, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#f3efe6', roughness: 0.9 })); // 窗上拱龛（人物浮雕处）
    nich.position.set(0, wy + wh / 2 + 0.2, gz + 0.3); grp.add(nich);
  }
  // ---- 门前：台基正中一两级石阶 ----
  { const st = stairsGeo(3.4, floor + 0.02, floor - 0.32, 0.36, 0.15, 0.4), sm = new THREE.Mesh(meterUV(st.geo, 2), stone); const [sx, sz] = toW(0, D / 2 + 0.32); sm.position.set(sx, 0, sz); sm.rotation.y = P.ang; root.add(sm); }
  // ---- 树：门前两棵（照片里门前一排悬铃木）、屋后两棵 ----
  for (const [u, v, kind] of [[-11.5, D / 2 + 3.5, 'tall'], [11.5, D / 2 + 3.5, 'tall'], [-12, -9, 'big'], [11, -10, 'broad']] as const) { const [x, z] = toW(u, v); root.add(treeAt(kind, Math.round(u * 7 + v), 1, x, z, G(x, z))); }
  root.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  root.userData.kind = '房屋';
  return root;
}
