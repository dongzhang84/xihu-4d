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
 * 阁楼山墙堆塑（12-04 用户给的近照："仔细看一下，精确复刻，颜色和墙是一个颜色"）：
 * 底色同墙的砖红；白色堆塑左右对称——两侧各一个大圆形浮雕圈（双圈边，里面卷草和团花），满墙缠枝卷草从底角沿两坡往上铺到窗边，
 * 底边一排小卷草带。中间尖拱窗套另做几何，这里中间留空。画左半再镜像。1024 × 448 对应 8 × 3.5 米
 */
function gableTexture(): THREE.CanvasTexture {
  const W = 1024, H = 448, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!;
  g.fillStyle = '#bfb6a6'; g.fillRect(0, 0, W, H); // 底：和墙上红砖同一套砖（同尺寸、同颜色公式，只是没有青砖带）——12-04 用户："颜色应该是底下的红色砖的颜色"
  { let q = 41; const rq = () => { q = (q * 9301 + 49297) % 233280; return q / 233280; }; const bh = 6.4, bw = 23;
    for (let row = 0; row * bh < H; row++) for (let x = row % 2 ? -bw / 2 : 0; x < W; x += bw) { const v = 0.84 + rq() * 0.22; g.fillStyle = `rgb(${Math.round(168 * v)},${Math.round(84 * v)},${Math.round(62 * v)})`; g.fillRect(x + 0.5, row * bh + 0.5, bw - 1, bh - 1); } }
  const half = document.createElement('canvas'); half.width = W / 2; half.height = H; const h = half.getContext('2d')!;
  h.strokeStyle = '#e0d9c8'; h.fillStyle = '#e0d9c8'; h.lineCap = 'round'; h.lineJoin = 'round';
  let sd = 23; const r = () => { sd = (sd * 9301 + 49297) % 233280; return sd / 233280; };
  const scroll = (x: number, y: number, rr: number, a0: number, lw: number) => { h.lineWidth = lw; h.beginPath(); for (let k = 0; k <= 30; k++) { const t = k / 30, a = a0 + t * Math.PI * 2.2, q = rr * (1 - t * 0.75); const px = x + Math.cos(a) * q, py = y + Math.sin(a) * q; if (k) h.lineTo(px, py); else h.moveTo(px, py); } h.stroke(); };
  const leaf = (x: number, y: number, len: number, ang: number) => { h.save(); h.translate(x, y); h.rotate(ang); h.beginPath(); h.moveTo(0, 0); h.quadraticCurveTo(len * 0.5, -len * 0.35, len, 0); h.quadraticCurveTo(len * 0.5, len * 0.35, 0, 0); h.fill(); h.restore(); };
  // 大圆形浮雕圈：双圈边 + 里面团花、卷草
  const cx = 300, cy = 300, R = 96;
  h.lineWidth = 9; h.beginPath(); h.arc(cx, cy, R, 0, Math.PI * 2); h.stroke();
  h.lineWidth = 5; h.beginPath(); h.arc(cx, cy, R - 18, 0, Math.PI * 2); h.stroke();
  h.beginPath(); h.arc(cx, cy, 16, 0, Math.PI * 2); h.fill();
  for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; scroll(cx + Math.cos(a) * 44, cy + Math.sin(a) * 44, 22, a, 5); leaf(cx + Math.cos(a) * 20, cy + Math.sin(a) * 20, 30, a); }
  // 缠枝卷草：从底角沿坡往上到窗边（中间 x > 420 留给窗套）
  const vine: [number, number][] = [[40, 410], [110, 360], [170, 250], [230, 175], [300, 130], [360, 95], [410, 70]];
  h.lineWidth = 8; h.beginPath(); h.moveTo(vine[0][0], vine[0][1]); for (let k = 1; k < vine.length; k++) h.quadraticCurveTo(vine[k - 1][0] + 20, vine[k][1] + 30, vine[k][0], vine[k][1]); h.stroke();
  vine.forEach(([x, y], k) => { scroll(x + 18, y - 16, 20 - k, k * 1.3, 5); leaf(x, y, 34, -0.6 + r() * 0.4); leaf(x - 6, y + 10, 26, 2.3 + r() * 0.4); });
  // 圆圈和窗之间再填一串卷草
  for (const [x, y] of [[430, 200], [440, 300], [420, 380], [190, 360], [230, 410]] as [number, number][]) { scroll(x, y, 22, r() * 6, 5); leaf(x - 16, y + 14, 28, r() * 6); }
  // 满铺：其余空处撒卷草和叶（避开大圆、窗套、底带），照片里墙面几乎被堆塑铺满
  for (let k = 0; k < 140; k++) {
    const x = 20 + r() * 470, y = 40 + r() * 360;
    if (Math.hypot(x - cx, y - cy) < R + 14 || x > 440 || y < 440 - x * 0.95 - 10) continue; // 避开圆、窗套和山墙轮廓外
    scroll(x, y, 10 + r() * 12, r() * 6, 4); leaf(x + 6, y + 6, 16 + r() * 10, r() * 6);
  }
  // 底边一排小卷草带
  for (let x = 30; x < 512; x += 42) scroll(x, 428, 12, x * 0.1, 4);
  h.lineWidth = 4; h.beginPath(); h.moveTo(0, 412); h.lineTo(512, 412); h.stroke();
  // 做旧：只染白色堆塑（source-atop）——灰黄污斑、往下流的雨渍
  h.globalCompositeOperation = 'source-atop';
  for (let k = 0; k < 260; k++) { h.fillStyle = `rgba(${90 + r() * 30},${80 + r() * 25},${62 + r() * 20},${0.12 + r() * 0.22})`; h.beginPath(); h.ellipse(r() * 512, r() * H, 4 + r() * 18, 3 + r() * 10, r() * 3, 0, Math.PI * 2); h.fill(); }
  for (let k = 0; k < 70; k++) { const x = r() * 512, y = r() * H * 0.7; h.fillStyle = `rgba(70,62,50,${0.1 + r() * 0.15})`; h.fillRect(x, y, 2 + r() * 3, 30 + r() * 90); }
  h.globalCompositeOperation = 'source-over';
  g.drawImage(half, 0, 0); g.save(); g.translate(W, 0); g.scale(-1, 1); g.drawImage(half, 0, 0); g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** 纯红砖（阁楼屋身）：同墙上红砖，没有青砖带。1 张 = 2 米见方 */
function redBrick(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512; const g = c.getContext('2d')!;
  g.fillStyle = '#bfb6a6'; g.fillRect(0, 0, 512, 512); let q = 7; const r = () => { q = (q * 9301 + 49297) % 233280; return q / 233280; };
  for (let row = 0; row < 40; row++) for (let x = row % 2 ? -23 : 0; x < 512; x += 46) { const v = 0.84 + r() * 0.22; g.fillStyle = `rgb(${Math.round(168 * v)},${Math.round(84 * v)},${Math.round(62 * v)})`; g.fillRect(x + 1, row * 12.8 + 1, 44, 10.8); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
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
  const yellow = new THREE.MeshStandardMaterial({ color: '#d2a443', roughness: 0.95, userData: { envScale: 0.3 } }); // 东西墙刷黄（照片：偏深的土黄）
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
  // 两山黄墙只到廊后墙（12-04 用户侧面照片：外廊两头是红青砖拱券，不是黄墙）；墙脚一道黑色勒脚、二层楼板处一道细腰线
  const yz0 = -D / 2, yz1 = fz + 0.15, ylen = yz1 - yz0, yzc = (yz0 + yz1) / 2;
  for (const sx of [-1, 1]) {
    add(new THREE.BoxGeometry(0.4, HT + 0.12, ylen), yellow, sx * (W / 2 - 0.2), (HT - 0.12) / 2, yzc);
    add(new THREE.BoxGeometry(0.06, 0.5, ylen - 0.1), new THREE.MeshStandardMaterial({ color: '#2a2a28', roughness: 0.9 }), sx * (W / 2 + 0.03), 0.13, yzc - 0.05); // 黑勒脚
    add(new THREE.BoxGeometry(0.1, 0.12, ylen - 0.16), new THREE.MeshStandardMaterial({ color: '#bb9036', roughness: 0.95, userData: { envScale: 0.3 } }), sx * (W / 2 + 0.05), H1 + 0.02, yzc - 0.08); // 腰线
  }
  // 外廊两头：两层红青砖拱券（一跨），拱顶和正面拱顶齐平；拱圈浅色砖券、柱头；二层券下铁栏杆
  { const ez0 = fz + 0.05, ez1 = az - 0.15, ew = ez1 - ez0, /* 两头插进廊后墙、拱券墙 10 厘米 */ ep = 0.3, er = (ew - 2 * ep) / 2;
    for (const sx of [-1, 1]) {
      const eg = new THREE.Group(); eg.position.set(sx * (W / 2 - 0.12), 0, (ez0 + ez1) / 2); /* 外皮比正面拱券墙端头再出 6 厘米、内皮比黄墙内皮缩 6 厘米 */ eg.rotation.y = sx * Math.PI / 2; grp.add(eg);
      for (const [y0, hh, top] of [[0, H1 + 0.13, sp1 + rr], [H1, H2 - 0.16, sp2 + rr]] as const) {
        const spE = top - er, wm = new THREE.Mesh(meterUV(arcadeWall(ew, hh, 1, ep, spE, 0.44, y0 ? 0.09 : 0.18), 2), brick); wm.position.set(y0 ? 0.06 : 0, y0, y0 ? 0.06 : 0); /* 上下两层端头前后、外皮里外各错开 6 厘米 */ eg.add(wm);
        const ring = new THREE.Mesh(archRing(er, 0.16, 0.07), trim); ring.position.set(y0 ? 0.06 : 0, y0 + spE, y0 ? 0.28 : 0.22); eg.add(ring);
        for (const s2 of [-1, 1]) { const cap = new THREE.Mesh(new THREE.BoxGeometry(ep, 0.18, 0.56), trim); cap.position.set(s2 * (ew / 2 - ep / 2 - 0.05), y0 + spE - 0.09, 0.02); eg.add(cap); }
        if (y0) { const rl = new THREE.Mesh(new THREE.BoxGeometry(er * 2 - 0.04, 0.07, 0.1), wood); rl.position.set(0, y0 + 1.15, -0.02); eg.add(rl);
          for (let k = 0; k < 6; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.82, 0.022), iron); b.position.set(-er + 0.15 + k * (er * 2 - 0.3) / 5, y0 + 0.72, -0.02); eg.add(b); } }
      }
    }
  }
  add(meterUV(new THREE.BoxGeometry(W - 0.82, HT + 0.04, 0.3), 2), brickD, 0, (HT - 0.2) / 2, fz);
  // ---- 南面两层拱券墙（八方柱七圆券），红青横条 ----
  add(meterUV(arcadeWall(W + 0.08, H1, n, pier, sp1, 0.5, 0.12), 2), brick, 0, 0, az);
  add(meterUV(arcadeWall(W + 0.04, H2 - 0.1, n, pier, sp2, 0.48, 0.08), 2), brick, 0, H1, az);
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
  add(new THREE.BoxGeometry(W - 0.04, 0.22, 0.74), trim, 0, H1 + 0.04, az + 0.02); /* 两头藏进外廊端头拱券墙 */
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
  // ---- 两山、后墙开窗（12-04 用户："侧面也开些窗户，背面也开些窗户！"）：每层一排木框窗，石窗台、砖窗楣；
  //      原点在墙外皮，局部 +z 朝外；玻璃、竖框、横档、窗台、窗楣前后各错开 5 厘米以上 ----
  const win = (x: number, z: number, ry: number, y: number, ww: number, wh: number, plain = false) => {
    const w = new THREE.Group(); w.position.set(x, y, z); w.rotation.y = ry; grp.add(w);
    const put = (g: THREE.BufferGeometry, m: THREE.Material, px: number, py: number, pz: number) => { const o = new THREE.Mesh(g, m); o.position.set(px, py, pz); w.add(o); };
    put(new THREE.BoxGeometry(ww, wh, 0.02), glass, 0, 0, 0.07);
    for (const fx of [-ww / 2, 0, ww / 2]) put(new THREE.BoxGeometry(0.08, wh + 0.06, 0.05), wood, fx, 0, 0.14);
    for (const fy of [-wh / 2, wh * 0.2, wh / 2]) put(new THREE.BoxGeometry(ww, 0.07, 0.05), wood, 0, fy, 0.22);
    if (plain) return; // 两山黄墙上的窗：照片里没有窗台窗楣，只是深色木窗
    put(new THREE.BoxGeometry(ww + 0.3, 0.1, 0.3), trim, 0, -wh / 2 - 0.1, 0.15); // 窗台
    put(new THREE.BoxGeometry(ww + 0.36, 0.2, 0.36), trim, 0, wh / 2 + 0.14, 0.18); // 窗楣
  };
  for (const [y0, hh] of [[0, H1], [H1, H2]] as const) {
    const wh = hh * 0.46, wy = y0 + hh * 0.46;
    for (let i = 0; i < n; i++) win(bayX(i), -D / 2 + 0.03, Math.PI, wy, 1.1, wh); // 后墙：七开间对齐正面
    for (const sx of [-1, 1]) for (const z of [-4.0, 1.0]) win(sx * W / 2, z, sx * Math.PI / 2, wy + (y0 ? 0.1 : 0), 1.05, wh, true); // 两山：每层两扇（照片），前一扇离外廊约 2.5 米、后一扇离后墙约 2 米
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
  // ---- 阁楼山墙：照用户近照复刻（约 8 米宽、3.5 米高，跨三个开间）。底两角各鼓一个圆耳，往上两边微凹斜边收成圆尖；
  //      整圈一道砖红凸边线脚；底色同墙；白色堆塑（gableTexture）；正中白色尖拱窗套，里面深色木框六格窗，窗上尖拱里一尊坐像 ----
  {
    const gw = 8.0, gh = 3.5, y0 = HT + 0.5, t = 0.35, gz = az + 0.25 + 0.4;
    const sh = new THREE.Shape();
    sh.moveTo(-gw / 2, 0);
    sh.bezierCurveTo(-gw * 0.52, gh * 0.2, -gw * 0.5, gh * 0.4, -gw * 0.42, gh * 0.42); // 左下圆耳
    sh.bezierCurveTo(-gw * 0.38, gh * 0.43, -gw * 0.36, gh * 0.42, -gw * 0.34, gh * 0.45);
    sh.bezierCurveTo(-gw * 0.24, gh * 0.62, -gw * 0.14, gh * 0.86, -gw * 0.06, gh * 0.96); // 微凹的斜边
    sh.quadraticCurveTo(0, gh * 1.02, gw * 0.06, gh * 0.96); // 圆尖
    sh.bezierCurveTo(gw * 0.14, gh * 0.86, gw * 0.24, gh * 0.62, gw * 0.34, gh * 0.45);
    sh.bezierCurveTo(gw * 0.36, gh * 0.42, gw * 0.38, gh * 0.43, gw * 0.42, gh * 0.42);
    sh.bezierCurveTo(gw * 0.5, gh * 0.4, gw * 0.52, gh * 0.2, gw / 2, 0); sh.closePath();
    const geo = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false, curveSegments: 18 });
    const uv = geo.getAttribute('uv') as THREE.BufferAttribute, pos = geo.getAttribute('position') as THREE.BufferAttribute;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, (pos.getX(k) + gw / 2) / gw, pos.getY(k) / gh);
    const wallRed = new THREE.MeshStandardMaterial({ color: '#9c4d3a', roughness: 0.92, userData: { envScale: 0.25 } });
    const face = new THREE.Mesh(geo, [new THREE.MeshStandardMaterial({ map: gableTexture(), roughness: 0.92, userData: { envScale: 0.25 } }), wallRed]);
    face.position.set(0, y0, gz - t); grp.add(face);
    const edge = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: false, curveSegments: 18 }), new THREE.MeshStandardMaterial({ color: '#8a4232', roughness: 0.9 }));
    edge.scale.set(1.03, 1.04, 1); edge.position.set(0, y0 - 0.03, gz - t - 0.12); grp.add(edge); // 背后大一圈 = 正面一道砖红凸边
    // 尖拱窗套（白）：外轮廓尖拱，中间挖窗洞
    const ow = 1.5, oh = 2.55, oy = y0 + 0.35, ar = ow * 0.62;
    const lan = new THREE.Shape(); lan.moveTo(-ow / 2, 0); lan.lineTo(ow / 2, 0); lan.lineTo(ow / 2, oh - ar * 0.8); lan.quadraticCurveTo(ow / 2, oh - 0.15, 0, oh); lan.quadraticCurveTo(-ow / 2, oh - 0.15, -ow / 2, oh - ar * 0.8); lan.closePath();
    const iw = 1.05, ih = 2.2, inner = new THREE.Path(); inner.moveTo(-iw / 2, 0.15); inner.lineTo(iw / 2, 0.15); inner.lineTo(iw / 2, ih - ar * 0.7); inner.quadraticCurveTo(iw / 2, ih - 0.1, 0, ih); inner.quadraticCurveTo(-iw / 2, ih - 0.1, -iw / 2, ih - ar * 0.7); inner.closePath(); lan.holes.push(inner);
    const lanM = new THREE.Mesh(new THREE.ExtrudeGeometry(lan, { depth: 0.1, bevelEnabled: false, curveSegments: 12 }), new THREE.MeshStandardMaterial({ color: '#d8d0bd', roughness: 0.95 })); lanM.position.set(0, oy, gz); grp.add(lanM);
    // 窗：深色木框六格（窗洞下部），上面尖拱里砖红底 + 白色坐像
    const ww = 0.85, wh = 1.25, wy = oy + 0.2 + wh / 2;
    add(new THREE.BoxGeometry(ww, wh, 0.04), glass, 0, wy, gz + 0.04);
    for (const fx of [-ww / 2, 0, ww / 2]) add(new THREE.BoxGeometry(0.07, wh + 0.07, 0.05), new THREE.MeshStandardMaterial({ color: '#5a2c20', roughness: 0.8 }), fx, wy, gz + 0.12);
    for (const fy of [-wh / 2, -wh / 6, wh / 6, wh / 2]) add(new THREE.BoxGeometry(ww, 0.06, 0.05), new THREE.MeshStandardMaterial({ color: '#5a2c20', roughness: 0.8 }), 0, wy + fy, gz + 0.2);
    { const fig = new THREE.Group(), wm = new THREE.MeshStandardMaterial({ color: '#d8d0bd', roughness: 0.95 }); // 坐像：头、身、两臂、膝
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), wm); head.position.set(0, 0.42, 0); fig.add(head);
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.3, 0.06), wm); body.position.set(0, 0.2, 0.015); fig.add(body);
      const lap = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.1, 0.07), wm); lap.position.set(0, 0.03, 0.035); fig.add(lap);
      for (const s of [-1, 1]) { const arm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.05), wm); arm.position.set(s * 0.2, 0.26, 0.06 + s * 0.01); arm.rotation.z = s * 0.5; fig.add(arm); }
      fig.position.set(0, oy + 0.2 + wh + 0.2, gz + 0.07); grp.add(fig); }
    // 山墙背后的阁楼（12-04 用户："既然它有窗户，背后应该连着一个屋顶上的阁楼才对"）：
    // 红砖五边形屋身从山墙背后往里伸到大屋顶后坡，两坡黑瓦小屋顶，屋脊比山墙尖低（正面看不到），后面露一个小山尖
    { const aw = 2.4, ae = 1.6, ar2 = 2.7, zb = -1.6, zf = gz - t - 0.2;
      const ps = new THREE.Shape(); ps.moveTo(-aw, -0.1); ps.lineTo(aw, -0.1); ps.lineTo(aw, ae); ps.lineTo(0, ar2); ps.lineTo(-aw, ae); ps.closePath();
      const body = new THREE.Mesh(meterUV(new THREE.ExtrudeGeometry(ps, { depth: zf - zb, bevelEnabled: false }), 2), new THREE.MeshStandardMaterial({ map: redBrick(), roughness: 0.92, userData: { envScale: 0.25 } }));
      body.position.set(0, y0, zb); grp.add(body);
      const sl = Math.hypot(aw, ar2 - ae), ang = Math.atan2(ar2 - ae, aw);
      for (const sx of [-1, 1]) { const pl = new THREE.Mesh(new THREE.BoxGeometry(sl + 0.4, 0.08, zf - zb + 0.25 + (sx > 0 ? -0.12 : 0)), tile); pl.position.set(sx * (aw / 2 - 0.1), y0 + (ae + ar2) / 2 + 0.1, (zf + zb) / 2 - 0.12); /* 两坡前后端各错开 7 厘米 */ pl.rotation.z = -sx * ang; grp.add(pl); }
    }
  }
  // ---- 门前：台基正中一两级石阶 ----
  { const st = stairsGeo(3.4, floor + 0.02, floor - 0.32, 0.36, 0.15, 0.4), sm = new THREE.Mesh(meterUV(st.geo, 2), stone); const [sx, sz] = toW(0, D / 2 + 0.32); sm.position.set(sx, 0, sz); sm.rotation.y = P.ang; root.add(sm); }
  // ---- 树：门前两棵（照片里门前一排悬铃木）、屋后两棵 ----
  for (const [u, v, kind] of [[-11.5, D / 2 + 3.5, 'tall'], [11.5, D / 2 + 3.5, 'tall'], [-12, -9, 'big'], [11, -10, 'broad']] as const) { const [x, z] = toW(u, v); root.add(treeAt(kind, Math.round(u * 7 + v), 1, x, z, G(x, z))); }
  root.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  root.userData.kind = '房屋';
  return root;
}
