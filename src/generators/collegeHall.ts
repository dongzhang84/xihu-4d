import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * 西式学堂楼（2026-12-05 之江大学，1911 年的慎思堂、东斋、西斋）：红砖墙，四坡红瓦顶，转角和中段石块镶边（隅石），
 * 一二层之间一道石腰线，檐下石檐口，一排排长方窗（石窗套、窗台），正面正中一段突出的门楼（石砌、拱门、两根柱子），
 * 门楼顶比檐口高出一截、石压顶（慎思堂照片）。可选高台基（慎思堂下面半层石台基、带小窗）。
 * 依据：今天的照片（建筑 1911 年原物，Commons Hangchow University 2018、Hangzhou Zhijiang Daxue 2012），1919 江上照片。
 * 局部坐标：正面朝 +z，长边沿 x，y = 0 是一层室内地面（台基顶）。尺寸按卫星图量，层高、窗数 [推测]。
 */
export interface CollegeHallParams {
  w: number; d: number;
  storeys: 2 | 3;
  floorH?: number;
  /** 台基露出地面的高（台基往下再伸 base 米埋进地里或接石台） */
  plinth?: number;
  base?: number;
  /** 正中门楼：宽、凸出 */
  centerW?: number; centerProj?: number;
  /** 窗间距 */
  bayW?: number;
  pitchDeg?: number;
  /** 正门柱子：根数、颜色（慎思堂：四根白色多立克柱） */
  columns?: 2 | 4; columnColor?: string;
  /** 屋顶：hip 四坡顶；eastern 中式重檐翘角（慎思堂 1911 原样："屋顶原有东方式的两层飞檐角"，1946 才改四坡） */
  roofStyle?: 'hip' | 'eastern';
  /** 门楼顶：arch 弧形山花（慎思堂，1912–28 合影）；gable 小三角山墙（东斋，Gamble 1919） */
  pediment?: 'arch' | 'gable';
  /** 二层拱顶窗、窗间小圆窗（慎思堂合影） */
  archWin2?: boolean;
  /** 门头上做带栏杆的阳台（慎思堂） */
  balcony?: boolean;
  /** 屋顶一头烟囱（东斋 Gamble 1919） */
  chimney?: boolean;
  /** 只做石台基（主地图打地基阶段）；userData.door 照常给 */
  podiumOnly?: boolean;
  name?: string;
}

/** 按面朝向把 UV 设成米（贴图一张 = scale 米） */
function meterUV(g: THREE.BufferGeometry, scale: number): THREE.BufferGeometry {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
    const u = ax > 0.5 ? p.getZ(i) : p.getX(i), v = ay > 0.5 ? p.getZ(i) : p.getY(i);
    uv.setXY(i, u / scale, v / scale);
  }
  return g;
}

let BRICK: THREE.CanvasTexture | null = null;
export function redBrickTexture(): THREE.CanvasTexture {
  if (BRICK) return BRICK;
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!;
  g.fillStyle = '#a9a196'; g.fillRect(0, 0, 256, 256);
  let s = 17; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const ch = 256 / 16, bw = 256 / 4;
  for (let row = 0; row < 16; row++) for (let k = -1; k < 5; k++) {
    const x = k * bw + (row % 2 ? bw / 2 : 0), y = row * ch, t = r();
    g.fillStyle = `rgb(${148 + t * 34},${66 + t * 20},${50 + t * 14})`; g.fillRect(x + 1.2, y + 1.2, bw - 2.4, ch - 2.4);
  }
  BRICK = new THREE.CanvasTexture(c); BRICK.colorSpace = THREE.SRGBColorSpace; BRICK.wrapS = BRICK.wrapT = THREE.RepeatWrapping; BRICK.anisotropy = 8;
  return BRICK;
}

let RTILE: THREE.CanvasTexture | null = null;
/** 红色平瓦（西式红瓦，一行行横缝，深浅随机） */
export function redTileTexture(): THREE.CanvasTexture {
  if (RTILE) return RTILE;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
  let s = 5; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let row = 0; row < 8; row++) for (let k = 0; k < 8; k++) { const t = r(); g.fillStyle = `rgb(${168 + t * 30},${82 + t * 18},${60 + t * 12})`; g.fillRect(k * 16 + (row % 2) * 8 - 8, row * 16, 16, 16); g.fillRect(k * 16 + (row % 2) * 8 + 8, row * 16, 16, 16); }
  g.fillStyle = 'rgba(60,25,18,0.55)'; for (let row = 0; row < 8; row++) g.fillRect(0, row * 16 + 13, 128, 3);
  for (let row = 0; row < 8; row++) for (let k = 0; k <= 8; k++) g.fillRect(k * 16 + (row % 2) * 8, row * 16, 1.5, 16);
  RTILE = new THREE.CanvasTexture(c); RTILE.colorSpace = THREE.SRGBColorSpace; RTILE.wrapS = RTILE.wrapT = THREE.RepeatWrapping; RTILE.anisotropy = 8;
  return RTILE;
}

/** 四坡顶（屋面，无厚度）：外框 w×d，屋檐在 y0 */
export function hipRoofGeo(w: number, d: number, y0: number, pitch: number, lift = 0): THREE.BufferGeometry {
  const hw = w / 2, hd = d / 2, h = Math.min(hw, hd) * Math.tan(pitch), rl = Math.max(0, hw - hd), rd = Math.max(0, hd - hw), yc = y0 + lift; // lift：四个檐角往上翘
  const A = [-hw, yc, hd], B = [hw, yc, hd], C = [hw, yc, -hd], D = [-hw, yc, -hd], R1 = [-rl, y0 + h, rd], R2 = [rl, y0 + h, rd], R3 = [rl, y0 + h, -rd], R4 = [-rl, y0 + h, -rd];
  const pos = [A, B, R2, A, R2, R1, B, C, R3, B, R3, R2, C, D, R4, C, R4, R3, D, A, R1, D, R1, R4].flat();
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const uv: number[] = []; for (let i = 0; i < pos.length; i += 3) uv.push((pos[i] + pos[i + 2]) / 1.6, pos[i + 1] / 0.5);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
}

export function createCollegeHall(p: CollegeHallParams): THREE.Group {
  const grp = new THREE.Group(); grp.name = p.name ?? '学堂楼';
  const W = p.w, D = p.d, n = p.storeys, fh = p.floorH ?? 3.8, PL = p.plinth ?? 0.6, BASE = p.base ?? 1.5;
  const CW = p.centerW ?? 9, CP = p.centerProj ?? 1.2, BAY = p.bayW ?? 3.3, H = n * fh;
  const brickM = new THREE.MeshStandardMaterial({ map: redBrickTexture(), roughness: 0.9, userData: { envScale: 0.25 } });
  const stoneM = new THREE.MeshStandardMaterial({ color: '#8f887c', roughness: 0.9, userData: { envScale: 0.3 } });
  const glassM = new THREE.MeshStandardMaterial({ color: '#2a3236', roughness: 0.35, metalness: 0.2, userData: { envScale: 0.6 } });
  const frameM = new THREE.MeshStandardMaterial({ color: '#7a2f22', roughness: 0.8, userData: { envScale: 0.2 } }); // 窗框漆成暗红（照片）
  const roofM = new THREE.MeshStandardMaterial({ map: redTileTexture(), roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.25, roof: true } });
  const B: THREE.BufferGeometry[] = [], S: THREE.BufferGeometry[] = [], G: THREE.BufferGeometry[] = [], F: THREE.BufferGeometry[] = [];
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  // 墙身（往台基里埋 5 厘米）、正中门楼（往墙身里伸 5 厘米；顶比檐口高 0.9，石压顶）
  B.push(meterUV(box(W, H + 0.05, D, 0, (H + 0.05) / 2 - 0.05, 0), 3));
  const EAST = p.roofStyle === 'eastern', CH = EAST ? H : H + 0.9; // 中式顶：门楼不出女儿墙
  B.push(meterUV(box(CW, CH + 0.05, CP + 0.05, 0, (CH + 0.05) / 2 - 0.05, D / 2 + CP / 2 - 0.025), 3));
  // 台基（石）：比墙外皮各出 0.15，往下伸 BASE
  const PB: THREE.BufferGeometry[] = [];
  PB.push(meterUV(box(W + 0.3, PL + BASE, D + 0.3, 0, (PL - BASE) / 2 - PL, 0), 2.5), meterUV(box(CW + 0.3, PL + BASE, CP + 0.3, 0, (PL - BASE) / 2 - PL, D / 2 + CP / 2), 2.5)); // 台基：粗石墙贴图
  if (p.podiumOnly) { // 打地基：只要台基；门的位置、宽度同下面正门（四柱 / 两柱）
    const baseTex = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}textures/stone/wall.jpg`); baseTex.colorSpace = THREE.SRGBColorSpace; baseTex.wrapS = baseTex.wrapT = THREE.RepeatWrapping;
    const m = new THREE.Mesh(mergeGeometries(PB.map((g) => (g.index ? g.toNonIndexed() : g))), new THREE.MeshStandardMaterial({ map: baseTex, color: '#9a9284', roughness: 0.95, userData: { envScale: 0.3 } })); m.name = '石台基'; m.castShadow = m.receiveShadow = true; grp.add(m);
    const dw = 2.2, c0 = (p.columns ?? 2) === 4 ? dw / 2 + 1.5 : dw / 2 + 0.9;
    grp.userData.door = { z: D / 2 + CP + 0.15, width: c0 * 2 + 1.6 };
    return grp;
  }
  // 腰线（一二层之间）凸 0.18、檐口凸 0.25（隅石凸 0.06 / 端头 0.11，都错开 5 厘米以上）
  S.push(box(W + 0.36, 0.32, D + 0.36, 0, fh + 0.05, 0), box(W + 0.5, 0.42, D + 0.5, 0, H - 0.16, 0));
  S.push(box(CW + 0.36, 0.32, CP + 0.36, 0, fh + 0.05, D / 2 + CP / 2 - 0.02), box(CW + 0.5, 0.38, CP + 0.5, 0, CH - 0.12, D / 2 + CP / 2 - 0.02));
  // 隅石：四个角 + 门楼两侧，长短交错
  const corner = (x: number, z: number, sx: number, sz: number, top: number) => { // 转角：两面各一列，交错长短
    for (let y = 0.15, k = 0; y < top - 0.45; y += 0.62, k++) {
      const a = k % 2 ? 0.45 : 0.8, b = k % 2 ? 0.8 : 0.45;
      S.push(box(a, 0.5, 0.12, x - sx * a / 2 + sx * 0.11, y + 0.25, z), box(0.12, 0.5, b, x, y + 0.25, z - sz * b / 2 + sz * 0.11)); // 一半埋墙里、凸 6 厘米；两块端头各伸出转角 11 厘米，和另一块面错开 5 厘米
    }
  };
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) corner(sx * W / 2, sz * D / 2, sx, sz, H - 0.4);
  for (const sx of [-1, 1]) corner(sx * CW / 2, D / 2 + CP, sx, 1, CH - 0.4);
  // 窗：石窗套（凸 0.06）+ 窗台（凸 0.16）+ 暗红窗框（凸 0.12）+ 玻璃（凸 0.18）
  const win = (x: number, y: number, z: number, rot: number, w = 1.2, h = 2.0, arch = false) => {
    const parts: [THREE.BufferGeometry, THREE.BufferGeometry[]][] = [
      [box(w + 0.36, h + 0.36, 0.12, 0, 0, 0), S], [box(w + 0.5, 0.14, 0.32, 0, -h / 2 - 0.2, 0.1), S],
      [box(w + 0.08, h + 0.08, 0.12, 0, 0, 0.06), F], [new THREE.PlaneGeometry(w - 0.12, h - 0.12).translate(0, 0, 0.18), G],
    ];
    if (arch) { // 拱顶：窗上一道半圆砖券（石色）+ 券里暗色半圆（亮子），凸 0.12–0.18
      const r = w / 2 + 0.25;
      parts.push([new THREE.RingGeometry(r - 0.22, r, 18, 1, 0, Math.PI).translate(0, h / 2 + 0.18, 0.13), S], [new THREE.CircleGeometry(r - 0.24, 18, 0, Math.PI).translate(0, h / 2 + 0.18, 0.18), G]);
    }
    for (const [g, arr] of parts) arr.push(g.rotateY(rot).translate(x, y, z));
  };
  const row = (L: number, skipC: boolean) => { const k = Math.max(1, Math.floor((L - 2.4) / BAY)), out: number[] = []; for (let i = 0; i < k; i++) { const x = -((k - 1) * BAY) / 2 + i * BAY; if (skipC && Math.abs(x) < CW / 2 + 0.9) continue; out.push(x); } return out; };
  for (let s = 0; s < n; s++) {
    const y = s * fh + fh * 0.55, wh = Math.min(2.1, fh * 0.55);
    const arch = !!p.archWin2 && s === 1, wh2 = arch ? wh * 0.85 : wh;
    for (const x of row(W, true)) { win(x, y - (arch ? 0.25 : 0), D / 2, 0, 1.4, wh2, arch); }
    for (const x of row(W, false)) win(x, y - (arch ? 0.25 : 0), -D / 2, Math.PI, 1.4, wh2, arch);
    if (arch) { const xs = row(W, true); for (let i = 0; i + 1 < xs.length; i++) { if (xs[i + 1] - xs[i] > BAY * 1.5) continue; const xm = (xs[i] + xs[i + 1]) / 2, yo = y + wh2 / 2 + 0.25; S.push(new THREE.RingGeometry(0.22, 0.36, 16).translate(xm, yo, D / 2 + 0.13)); G.push(new THREE.CircleGeometry(0.22, 16).translate(xm, yo, D / 2 + 0.16)); } } // 窗间小圆窗
    for (const z of row(D, false)) { win(W / 2, y, z, Math.PI / 2, 1.2, wh); win(-W / 2, y, z, -Math.PI / 2, 1.2, wh); }
    // 门楼上的窗（底层是门）
    if (s > 0) for (const x of [-CW / 3, 0, CW / 3]) win(x, y, D / 2 + CP, 0, 1.1, wh);
  }
  if (PL > 1.0) for (const x of row(W, true)) { S.push(box(0.9, 0.5, 0.1, x, -PL / 2, D / 2 + 0.2)); G.push(new THREE.PlaneGeometry(0.7, 0.35).translate(x, -PL / 2, D / 2 + 0.31)); } // 半地下层小窗
  // 正门：石门套 + 半圆拱门（暗色）+ 两根柱子 + 门前台阶
  {
    const z = D / 2 + CP, dw = 2.2, dh = 3.2;
    const sh = new THREE.Shape(); sh.moveTo(-dw / 2, 0); sh.lineTo(dw / 2, 0); sh.lineTo(dw / 2, dh - dw / 2); sh.absarc(0, dh - dw / 2, dw / 2, 0, Math.PI, false); sh.lineTo(-dw / 2, 0);
    G.push(new THREE.ShapeGeometry(sh, 12).translate(0, 0.05, z + 0.2));
    S.push(box(dw + 1.0, dh + 0.6, 0.14, 0, (dh + 0.6) / 2, z + 0.07));
    const colM = new THREE.MeshStandardMaterial({ color: p.columnColor ?? '#b3ab9d', roughness: 0.85, userData: { envScale: 0.3 } }), cols: THREE.BufferGeometry[] = [];
    const cx = (p.columns ?? 2) === 4 ? [-(dw / 2 + 1.5), -(dw / 2 + 0.55), dw / 2 + 0.55, dw / 2 + 1.5] : [-(dw / 2 + 0.9), dw / 2 + 0.9]; // 四根：两两成对（合影）
    for (const x of cx) cols.push(new THREE.CylinderGeometry(0.24, 0.28, dh + 0.36, 16).translate(x, (dh + 0.36) / 2 - 0.06, z + 0.6), box(0.66, 0.24, 0.66, x, dh + 0.42, z + 0.6), box(0.7, 0.2, 0.7, x, 0.04, z + 0.6)); // 柱脚伸到台阶平台面（地面下 6 厘米）
    S.push(box(Math.abs(cx[0]) * 2 + 1.0, 0.4, 1.3, 0, dh + 0.74, z + 0.55)); // 门头（柱上横梁）
    if (p.balcony) { // 门头上的阳台栏杆（合影：瓶式栏杆）
      const bw = Math.abs(cx[0]) * 2 + 0.9, bz = z + 1.1, y0 = dh + 0.94;
      S.push(box(bw, 0.14, 0.24, 0, y0 + 0.95, bz), box(bw, 0.12, 0.22, 0, y0 + 0.08, bz));
      for (let x = -bw / 2 + 0.15; x <= bw / 2 - 0.1; x += 0.26) S.push(new THREE.CylinderGeometry(0.06, 0.08, 0.76, 8).translate(x, y0 + 0.52, bz));
      for (const sx of [-1, 1]) S.push(box(0.32, 1.0, 0.32, sx * (bw / 2 - 0.16), y0 + 0.5, bz));
    }
    const cm = new THREE.Mesh(mergeGeometries(cols.map((g) => (g.index ? g.toNonIndexed() : g))), colM); cm.name = '门柱'; cm.castShadow = cm.receiveShadow = true; grp.add(cm);
    // 门前台阶不在这里做：交给 userData.door，按真实地面逐级做到地面（landmarks/zhijiang.ts stairsDown）
    grp.userData.door = { z: z + 0.15, width: Math.abs(cx[0]) * 2 + 1.6 };
  }
  // 四坡红瓦顶（檐口上 5 厘米起坡）+ 门楼后面的小坡顶
  if (!EAST && p.pediment) { // 门楼顶山花：贴在门楼正面顶上（厚 0.45，压顶石）
    const z = D / 2 + CP - 0.25, sh = new THREE.Shape();
    if (p.pediment === 'arch') { const R = (CW * CW / 4 + 1.6 * 1.6) / (2 * 1.6), cy = 1.6 - R, a0 = Math.asin((CW / 2) / R); sh.moveTo(-CW / 2, 0); sh.lineTo(CW / 2, 0); sh.absarc(0, cy, R, Math.PI / 2 - a0, Math.PI / 2 + a0, false); sh.lineTo(-CW / 2, 0); }
    else { sh.moveTo(-CW / 2, 0); sh.lineTo(CW / 2, 0); sh.lineTo(0, 1.5); sh.lineTo(-CW / 2, 0); }
    B.push(meterUV(new THREE.ExtrudeGeometry(sh, { depth: 0.45, bevelEnabled: false, curveSegments: 16 }).translate(0, CH - 0.02, z - 0.225), 3));
    const R2 = p.pediment === 'arch' ? 1.1 : 1.5; S.push(box(CW + 0.5, 0.2, 0.62, 0, CH + 0.08, z)); void R2; // 山花底下一道压线
  }
  if (p.chimney) S.push(box(0.9, 4.2, 0.9, W / 2 - 2.5, H + 1.6, -D / 4), box(1.1, 0.2, 1.1, W / 2 - 2.5, H + 3.75, -D / 4));
  const pitch = THREE.MathUtils.degToRad(p.pitchDeg ?? 26);
  const roof = EAST ? (() => {
    // 重檐：下层腰檐（外框 W+2.6 起翘 0.6，往里收到 W-2）+ 一段矮砖墙 + 上层四坡顶（翘角 0.5）[推测：形制按"两层飞檐角"]
    const ow = W + 2.6, od = D + 2.6, iw = W - 2, id = D - 2, y0 = H + 0.1, y1 = y0 + ((ow - iw) / 2) * Math.tan(THREE.MathUtils.degToRad(24)), lift = 0.6;
    const o = [[-ow / 2, y0 + lift, od / 2], [ow / 2, y0 + lift, od / 2], [ow / 2, y0 + lift, -od / 2], [-ow / 2, y0 + lift, -od / 2]], i = [[-iw / 2, y1, id / 2], [iw / 2, y1, id / 2], [iw / 2, y1, -id / 2], [-iw / 2, y1, -id / 2]];
    const pos: number[] = []; for (let k = 0; k < 4; k++) { const k2 = (k + 1) % 4; pos.push(...o[k], ...o[k2], ...i[k2], ...o[k], ...i[k2], ...i[k]); }
    const sk = new THREE.BufferGeometry(); sk.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); const uv: number[] = []; for (let k = 0; k < pos.length; k += 3) uv.push((pos[k] + pos[k + 2]) / 1.6, pos[k + 1] / 0.5); sk.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); sk.computeVertexNormals();
    B.push(meterUV(box(iw - 0.4, 1.9, id - 0.4, 0, y1 + 0.95 - 0.3, 0), 3)); // 两层檐之间的矮墙（下端埋进腰檐 0.3）
    const up = hipRoofGeo(iw + 0.8, id + 0.8, y1 + 1.6, pitch, 0.5);
    return mergeGeometries([sk, up]);
  })() : hipRoofGeo(W + 1.2, D + 1.2, H + 0.1, pitch);
  const add = (gs: THREE.BufferGeometry[], m: THREE.Material, nm: string) => { if (!gs.length) return; const mesh = new THREE.Mesh(mergeGeometries(gs.map((g) => (g.index ? g.toNonIndexed() : g))), m); mesh.name = nm; mesh.castShadow = true; mesh.receiveShadow = true; grp.add(mesh); };
  const baseTex = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}textures/stone/wall.jpg`); baseTex.colorSpace = THREE.SRGBColorSpace; baseTex.wrapS = baseTex.wrapT = THREE.RepeatWrapping;
  add(PB, new THREE.MeshStandardMaterial({ map: baseTex, color: '#9a9284', roughness: 0.95, userData: { envScale: 0.3 } }), '石台基');
  add(B, brickM, '砖墙'); add(S, stoneM, '石作'); add(G, glassM, '玻璃门洞'); add(F, frameM, '窗框');
  grp.add(Object.assign(new THREE.Mesh(roof, roofM), { name: '红瓦屋面', castShadow: true, receiveShadow: true }));
  grp.userData.footprint = { w: W + 1.2, d: D + CP + 1.6 };
  grp.userData.height = H;
  return grp;
}
