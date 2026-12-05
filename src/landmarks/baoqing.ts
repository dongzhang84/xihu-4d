import * as THREE from 'three';
import { hipGable } from '../generators/hall';
import { tileTexture } from '../generators/pavilion';
import { stoneSlabTexture, stairsGeo, treeAt, meterUV } from './siteKit';

/**
 * 抱青别墅（今北山街 38–40 号，杭州国画院美术馆），1907 年南浔邢赓星建。2026-12-04 设计稿，单独页面 design/baoqing.html，不进主地图。
 * 依据 docs/research/抱青别墅.md：坐北朝南、面阔七间进深四间；红砖嵌青砖拼花；南面一二层外廊，八根砖方柱、七个圆拱券，券后七扇圆顶槅扇门；
 * 二层外廊铁艺卷花栏杆；东西墙刷黄；歇山黑瓦顶（无脊饰）；朝湖阁楼山花白灰浮雕；石砌台基、铜钱形通风孔。
 * 位置、朝向按 OSM 历史建筑轮廓 way 782582530（约 18.4 × 20.8 米，含北面"7"字形附楼和下沉院；主楼取南半 12 米）。
 * 不挖山（CLAUDE.md 第 16 条）：台基按上坡一侧地面定高，下坡一侧石砌。世界坐标（断桥原点，x 东 z 南）。
 */
/**
 * 设计地面（12-04 用户："这个别墅在平地上，没有这么高的台子"）：主地图这里的地形数据含今天的房子和树冠，北山路边被抬成了坡。
 * 修正：楼和门前院子、楼后下沉院子整平到门前路面高（楼正面外 8 米处的地面），四周 5 米渐变回原地形；
 * 楼后下沉院子北边一道石砌挡土墙接回坡（资料：北面方形下沉院子，台阶上到葛岭路）。
 */
export function baoqingGround(H: (x: number, z: number) => number): { ground: (x: number, z: number) => number; level: number; backV: number } {
  const P = BQ, cos = Math.cos(P.ang), sin = Math.sin(P.ang);
  const toW = (u: number, v: number): [number, number] => [P.cx + u * cos + v * sin, P.cz - u * sin + v * cos];
  const toL = (x: number, z: number): [number, number] => { const dx = x - P.cx, dz = z - P.cz; return [dx * cos - dz * sin, dx * sin + dz * cos]; };
  const level = H(...toW(0, P.D / 2 + 8));
  const backV = -P.D / 2 - 6; // 下沉院子北沿（挡土墙内皮）
  const u0 = P.W / 2 + 3, v1 = P.D / 2 + 8, sm = THREE.MathUtils.smoothstep;
  const ground = (x: number, z: number) => {
    const h = H(x, z), [u, v] = toL(x, z);
    if (v < backV - 0.6 && Math.abs(u) < u0 + 5) return Math.max(h, level); // 挡土墙北面：原坡（不低于院子）
    const d = Math.hypot(Math.max(0, Math.abs(u) - u0), Math.max(0, v - v1, backV - v));
    if (d >= 5) return h;
    return level + (h - level) * sm(d, 0, 5);
  };
  return { ground, level, backV };
}

export const BQ = {
  cx: -557.6, cz: 112.0, // 主楼中心（OSM 轮廓南边中点往里 6 米）
  ang: 0.613, // 正面朝向（法向 (0.575, 0.818)，偏东南对湖）
  W: 18.4, D: 12, veranda: 2.4, H1: 3.8, H2: 3.6, // 面阔、进深、外廊深、一二层高
};

/** 红砖墙面，一丁一顺里嵌青砖菱形拼花（12-04 用户要的"洋房"：照今天修复后的立面） */
function brickTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512; const g = c.getContext('2d')!;
  g.fillStyle = '#c9c2b4'; g.fillRect(0, 0, 512, 512); // 灰缝
  let s = 5; const r = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  const bh = 16, bw = 48;
  for (let row = 0; row < 32; row++) {
    const header = row % 2 === 1, w = header ? bw / 2 : bw, off = header ? 0 : (row % 4 === 0 ? 0 : bw / 2);
    for (let x = -off; x < 512; x += w) {
      const col = Math.floor((x + off) / w), cx = (x + w / 2) / 512, cy = (row + 0.5) / 32;
      const dia = Math.abs(((cx * 4) % 1) - 0.5) + Math.abs(((cy * 4) % 1) - 0.5); // 菱形网格
      const grey = Math.abs(dia - 0.5) < 0.09;
      const v = 0.85 + r() * 0.2;
      g.fillStyle = grey ? `rgb(${Math.round(96 * v)},${Math.round(104 * v)},${Math.round(100 * v)})` : `rgb(${Math.round(150 * v)},${Math.round(68 * v)},${Math.round(52 * v)})`;
      g.fillRect(x + 1, row * bh + 1, w - 2, bh - 2);
      void col;
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

/** 平面形状挖圆拱洞，挤出成拱券墙（局部 x 沿面阔、y 往上、z 厚度） */
function arcadeWall(W: number, H: number, n: number, pier: number, spring: number, t: number, bot = 0): THREE.ExtrudeGeometry {
  const sh = new THREE.Shape(); sh.moveTo(-W / 2, -bot); sh.lineTo(W / 2, -bot); sh.lineTo(W / 2, H); sh.lineTo(-W / 2, H); sh.closePath();
  const ow = (W - (n + 1) * pier) / n, rr = ow / 2;
  for (let i = 0; i < n; i++) {
    const x0 = -W / 2 + pier + i * (ow + pier), h = new THREE.Path();
    h.moveTo(x0, 0.06); h.lineTo(x0 + ow, 0.06); h.lineTo(x0 + ow, spring); h.absarc(x0 + rr, spring, rr, 0, Math.PI, false); h.lineTo(x0, 0.06); /* 券洞底留 6 厘米砖槛，不和台面、楼板同面 */
    sh.holes.push(h);
  }
  const g = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false, curveSegments: 10 }); g.translate(0, 0, -t / 2);
  return g;
}

export function createBaoqing(G: (x: number, z: number) => number, site?: { level: number; backV: number }): THREE.Group {
  const root = new THREE.Group(); root.name = '抱青别墅';
  const P = BQ, cos = Math.cos(P.ang), sin = Math.sin(P.ang);
  const toW = (u: number, v: number): [number, number] => [P.cx + u * cos + v * sin, P.cz - u * sin + v * cos]; // 本地 u 沿面阔、v 朝湖
  // ---- 台基：按台基范围里最高地面 + 0.4 定（不挖山），石板贴面往下砌到最低地面下 0.5 ----
  let lo = 1e9, hi = -1e9;
  for (let u = -P.W / 2 - 1; u <= P.W / 2 + 1; u += 1) for (let v = -P.D / 2 - 1; v <= P.D / 2 + 1; v += 1) { const y = G(...toW(u, v)); lo = Math.min(lo, y); hi = Math.max(hi, y); }
  const floor = site ? site.level + 0.5 : hi + 0.4; // 平地上：台基只高出门前地面 0.5 米
  const grp = new THREE.Group(); grp.position.set(P.cx, floor, P.cz); grp.rotation.y = P.ang; root.add(grp);
  const brick = new THREE.MeshStandardMaterial({ map: brickTexture(), roughness: 0.92, userData: { envScale: 0.25 } });
  const yellow = new THREE.MeshStandardMaterial({ color: '#d8bf7a', roughness: 0.95, userData: { envScale: 0.3 } }); // 东西墙刷黄
  const stone = (() => { const t = stoneSlabTexture(31); t.wrapS = t.wrapT = THREE.RepeatWrapping; return new THREE.MeshStandardMaterial({ map: t, color: '#b4afa4', roughness: 0.95, userData: { envScale: 0.2 } }); })();
  const wood = new THREE.MeshStandardMaterial({ color: '#7a2b1f', roughness: 0.8, userData: { envScale: 0.25 } }); // 朱红木作
  const glass = new THREE.MeshStandardMaterial({ color: '#2b3236', roughness: 0.35, metalness: 0.1, userData: { envScale: 0.6 } });
  const iron = new THREE.MeshStandardMaterial({ color: '#1d1e1f', roughness: 0.6, metalness: 0.3 });
  const white = new THREE.MeshStandardMaterial({ color: '#ece8de', roughness: 0.9, userData: { envScale: 0.35 } });
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); grp.add(o); return o; };
  const W = P.W, D = P.D, V = P.veranda, H1 = P.H1, H2 = P.H2, HT = H1 + H2;
  // 台基（本地坐标；比墙每边出 0.4）
  const pb = site ? 1.0 : floor - lo + 0.5; add(meterUV(new THREE.BoxGeometry(W + 0.8, pb, D + 0.8), 2), stone, 0, -pb / 2, 0);
  for (let i = 0; i < 6; i++) { const cc = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.04, 16).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#59544b', roughness: 1 })); cc.position.set(-W / 2 + 1.6 + i * (W - 3.2) / 5, -0.22, D / 2 + 0.42); grp.add(cc); } // 铜钱形通风孔
  // ---- 墙体：后墙、两山（黄）、廊后正面墙（红砖），一二层通高 ----
  const fz = D / 2 - V; // 廊后正面墙中线
  add(meterUV(new THREE.BoxGeometry(W - 0.06, HT + 0.06, 0.4), 3), brick, 0, (HT - 0.18) / 2, -D / 2 + 0.23); /* 墙顶错开：山墙到 HT、后墙低 6 厘米、正面墙低 8 厘米、二层拱券低 10 厘米，都藏在檐口线脚里 */ /* 墙脚插进台基 12 厘米，底面不和台面同面 */
  for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.4, HT + 0.12, D - 0.45), yellow, sx * (W / 2 - 0.2), (HT - 0.12) / 2, -0.225); /* 山墙前端插进拱券墙 20 厘米，端面藏在墙里 */
  add(meterUV(new THREE.BoxGeometry(W - 0.82, HT + 0.04, 0.3), 3), brick, 0, (HT - 0.2) / 2, fz); // 比两山内皮窄 1 厘米，不同面
  // 廊后每层七扇圆顶槅扇门（玻璃 + 朱红框），对着拱券
  const n = 7, pier = 0.55, ow = (W - (n + 1) * pier) / n;
  for (const [y0, hh] of [[0, H1], [H1, H2]] as const) for (let i = 0; i < n; i++) {
    const x = -W / 2 + pier + ow / 2 + i * (ow + pier), dw = ow * 0.62, dh = hh * 0.66;
    add(new THREE.BoxGeometry(dw, dh, 0.04), glass, x, y0 + 0.1 + dh / 2, fz + 0.2); /* 玻璃、亮子、木框前后各错 10 厘米，不同面 */
    add(new THREE.BoxGeometry(dw + 0.16, 0.1, 0.06), wood, x, y0 + 0.1 + dh + 0.05, fz + 0.4); add(new THREE.BoxGeometry(0.08, dh, 0.06), wood, x, y0 + 0.1 + dh / 2, fz + 0.4); // 门楣、中梃
    add(new THREE.CylinderGeometry(dw / 2, dw / 2, 0.04, 16, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(-Math.PI / 2), glass, x, y0 + 0.1 + dh + 0.1, fz + 0.3); // 圆顶亮子
  }
  // ---- 南面外廊：两层拱券墙（八根方柱七个圆拱）；二层楼板；二层铁艺栏杆 ----
  const az = D / 2 - 0.25;
  add(meterUV(arcadeWall(W + 0.08, H1, n, pier + 0.01, H1 * 0.62, 0.5, 0.12), 2), brick, 0, 0, az); /* 拱券墙两头包住山墙端面（宽出 4 厘米） */
  add(meterUV(arcadeWall(W + 0.04, H2 - 0.1, n, pier + 0.005, H2 * 0.6, 0.48), 2), brick, 0, H1, az); // 二层比一层窄 2 厘米、薄 2 厘米，接缝不同面
  add(meterUV(new THREE.BoxGeometry(W - 0.84, 0.25, V - 0.4), 3), stone, 0, H1 - 0.205, (fz + az) / 2 + 0.03); // 二层廊楼板（面比拱券墙层顶低 8 厘米）
  add(new THREE.BoxGeometry(W - 0.84, 0.04, V - 0.42), white, 0, HT - 0.04, (fz + az) / 2 + 0.03); // 廊顶天花
  for (let i = 0; i < n; i++) { // 二层券洞里一道铁艺栏杆（扶手 + 卷花立杆）
    const x = -W / 2 + pier + ow / 2 + i * (ow + pier);
    add(new THREE.BoxGeometry(ow - 0.04, 0.06, 0.08), wood, x, H1 + 1.0, az);
    for (let k = 0; k < 9; k++) add(new THREE.BoxGeometry(0.025, 0.9, 0.025), iron, x - ow / 2 + 0.12 + k * (ow - 0.24) / 8, H1 + 0.5, az);
    add(new THREE.TorusGeometry(0.16, 0.015, 6, 16), iron, x, H1 + 0.55, az + 0.07); // 卷花圈在立杆前 7 厘米
  }
  // 腰线、檐口线脚（白灰）
  add(new THREE.BoxGeometry(W + 0.12, 0.18, D + 0.12 - 0.01), white, 0, H1, -0.005); /* 腰线：一圈凸出 6 厘米 */
  add(new THREE.BoxGeometry(W + 0.3, 0.3, D + 0.3), white, 0, HT + 0.12, 0); // 檐口线脚
  // ---- 歇山黑瓦顶（无脊饰），朝湖一面阁楼山花（白灰浮雕）----
  const tile = new THREE.MeshStandardMaterial({ map: tileTexture(), roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.25, roof: true } });
  const soffit = new THREE.MeshStandardMaterial({ color: '#1a120d', roughness: 0.95, side: THREE.DoubleSide, userData: { envScale: 0.3 } });
  const hg = hipGable(W / 2 + 0.7, D / 2 + 0.7, 3.4, 0.25);
  const roof = new THREE.Group(); roof.position.set(0, HT + 0.27, 0); grp.add(roof);
  for (const [g, m] of [[hg.roof, tile], [hg.under, soffit], [hg.fascia, soffit]] as const) roof.add(new THREE.Mesh(g, m));
  roof.add(new THREE.Mesh(hg.gables, new THREE.MeshStandardMaterial({ color: '#2a1d16', roughness: 0.95, side: THREE.DoubleSide })));
  roof.add(new THREE.Mesh(new THREE.BoxGeometry(W / 2 + 0.7 + 0.3, 0.22, 0.24).translate(0, 3.4 + 0.08, 0), new THREE.MeshStandardMaterial({ color: '#161718', roughness: 0.85 }))); // 平脊（无吻兽）
  { // 阁楼山花：朝湖屋面正中一座小山墙（白灰），中间一扇圆顶窗，两边卷草浮雕（简化成白色凸边）
    const gw = 4.2, gh = 2.6, gz = D / 2 + 0.2;
    const sh = new THREE.Shape(); sh.moveTo(-gw / 2, 0); sh.lineTo(gw / 2, 0); sh.lineTo(gw / 2, gh * 0.55); sh.quadraticCurveTo(gw / 4, gh * 0.75, 0, gh); sh.quadraticCurveTo(-gw / 4, gh * 0.75, -gw / 2, gh * 0.55); sh.closePath();
    const pedi = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 2.2, bevelEnabled: false }), white); pedi.position.set(0, HT + 0.27, gz - 2.2); grp.add(pedi);
    add(new THREE.BoxGeometry(0.9, 1.1, 0.06), glass, 0, HT + 0.27 + 0.95, gz + 0.04);
    add(new THREE.CylinderGeometry(0.45, 0.45, 0.06, 16, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(-Math.PI / 2), glass, 0, HT + 0.27 + 1.5, gz + 0.11); /* 圆顶亮子在窗前 7 厘米 */
  }
  // ---- 门前：台基正中一道石阶下到坡上（踏面贴坡，几级）----
  {
    for (let k = 0; k < 12; k++) { const [x, z] = toW(0, D / 2 + 0.4 + 0.16 + k * 0.32); const y = floor - (k + 1) * 0.16; if (y < G(x, z) - 0.05) break; const st = new THREE.Mesh(meterUV(new THREE.BoxGeometry(3.0 - 0.12 * (k % 2), 0.6, 0.34 + 0.02 * (k % 2)), 2), stone); st.position.set(x, y - 0.3, z); st.rotation.y = P.ang; root.add(st); }
  }
  // ---- 楼后下沉院子北沿：石砌挡土墙（墙顶 = 墙外原坡最高处 + 0.2），东头一道石阶上去 ----
  if (site) {
    const bv = site.backV - 0.3; let top = site.level;
    for (let u = -P.W / 2 - 3; u <= P.W / 2 + 3; u += 1) top = Math.max(top, G(...toW(u, bv - 1.2)));
    top += 0.2;
    if (top > site.level + 0.3) {
      const L = P.W + 6, wh = top - site.level + 0.5, wall = new THREE.Mesh(meterUV(new THREE.BoxGeometry(L, wh, 0.6), 2), stone);
      const [wx, wz] = toW(0, bv); wall.position.set(wx, site.level - 0.5 + wh / 2, wz); wall.rotation.y = P.ang; root.add(wall);
      const st = stairsGeo(1.6, top + 0.02, site.level, 0.3, 0.16, 0.4), sm = new THREE.Mesh(meterUV(st.geo, 2), stone); // 东头贴墙一道石阶（往南下到院子）
      const [sx, sz] = toW(P.W / 2 + 1.6, bv + 0.31); sm.position.set(sx, 0, sz); sm.rotation.y = P.ang; root.add(sm);
    }
  }
  // ---- 树：屋后樟树、门前两棵 ----
  for (const [u, v, kind] of [[-12, -9, 'big'], [11, -10, 'tall'], [-13, 8, 'broad'], [13, 9, 'mid']] as const) { const [x, z] = toW(u, v); root.add(treeAt(kind, Math.round(u * 7 + v), 1, x, z, G(x, z))); }
  root.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  root.userData.kind = '房屋';
  return root;
}
