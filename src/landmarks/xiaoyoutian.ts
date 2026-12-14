import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createGableHouse } from '../generators/gableHouse';
import { addRoofUV, tileTexture } from '../generators/pavilion';
import { thatchTexture } from '../generators/courtyard';
import { buildSpeciesTree, speciesLeafTexture, bambooCulmTexture, type Species } from '../generators/speciesTree';
import { createLeafMaterial, barkMaterial } from '../scene/vegetation';
import { bambooCulm } from './taoguang';
import { stoneSlabTexture, meterUV } from './siteKit';
import { ashlarTexture } from './zhanggongci';

/**
 * 小有天园（约 1915，残园）设计稿 1（2026-12-14，用户："按残园做，开始做设计页"）。调研卡 docs/research/小有天园.md。
 * 依据：徐珂 1915 p.43"幽居洞、琴臺、丹崖、摩崖石經、南山亭——多已破損"；布里斯托 Ar01-017（约 1908–1910）门屋、石板路、茅草顶土墙、竹林；
 * 《南巡盛典》园图（1771）：坐南朝北、中轴几进、东边池塘、后山慧日峰；1929 图标"小有天園址"。房子剩多少、池子在不在都是 [推测]。
 * 本地坐标：原点 = 门屋正面中点（世界约 (-440, 3205)，湖边土路南沿），x 往东、z 往南（往山里），y 世界高度。坐南朝北，门朝路。
 */
export const XYT = {
  origin: [-440, 3205] as [number, number],
  gate: { w: 4.6, d: 4.2, h: 3.1 },
  /** 门屋东边一间矮屋（照片左边那间，有门、一扇堵上的窗） */
  wing: { x: 5.2, w: 5.4, d: 4.6 },
  /** 门屋后一座看守屋（照片里门屋屋顶后面露出的高一点的屋脊）[推测] */
  keeper: { z: 10.5, w: 9, d: 5.5 },
  /** 茅草顶土墙：门屋西头往西，再往南（照片右边）；东边乱石矮墙（照片左边） */
  mudWall: [[-2.6, 0.2], [-30, 0.2], [-30, 48]] as [number, number][],
  rubbleWall: [[8.2, 0.2], [46, 0.2], [46, 40]] as [number, number][],
  bamboo: { x0: -28, x1: -12, z0: 5, z1: 26 },
  /** 中轴旧堂的残基（《南巡盛典》中轴三进；1915 年只剩台基和柱础 [推测]） */
  ruins: [{ z: 34, w: 15, d: 10 }, { z: 60, w: 13, d: 9 }],
  pond: { x: 27, z: 38, rx: 10, rz: 7 },
  /** 坡上：幽居洞、琴台（崖壁上米芾"琴臺"、司马光"家人卦"）、南山亭残亭。位置按"拾級而登，歷幽居洞……抵琴臺……其上為南山亭"顺坡往上排 [推测] */
  cave: { x: 62, z: 158 },
  cliff: { x: 76, z: 176, w: 14 },
  terrace: { x: 76, z: 169, w: 10, d: 6 },
  pavilion: { x: 86, z: 200 },
  path: [[0, -9], [0, 4], [0, 72], [12, 95], [34, 122], [52, 145], [60, 156]] as [number, number][],
  climb: [[60, 156], [68, 162], [74, 166]] as [number, number][],
  climb2: [[82, 172], [86, 186], [86, 196]] as [number, number][],
};

/** 文字贴图（崖壁题刻）：竖排、从右往左 */
function carvingTexture(cols: string[], w: number, h: number): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!;
  g.fillStyle = '#6f6a60'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#4c4840'; g.lineWidth = 6; g.strokeRect(6, 6, w - 12, h - 12);
  const cw = (w - 24) / cols.length; g.fillStyle = '#3a3731'; g.textAlign = 'center'; g.textBaseline = 'middle';
  cols.forEach((col, i) => { const x = w - 12 - cw * (i + 0.5), n = col.length, fs = Math.min(cw * 0.8, (h - 30) / n * 0.86); g.font = `${fs}px "Songti SC", "STSong", serif`; for (let k = 0; k < n; k++) g.fillText(col[k], x, 16 + (h - 32) * (k + 0.5) / n); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/**
 * 荒园地面（2026-12-14 设计稿 2，用户："这个地面还是跟外面山的地面是一样的颜色"，"这是个荒芜的园子……杂草画在地上，尽量简单"）。
 * 照 Ar01-017：门前石板路两边是踩实的黄土、稀稀拉拉的枯草，墙脚一丛丛杂草，没有绿草坪。
 * 一张贴图画在一块贴地的薄地皮上（不加立体的草）：院墙里枯草和黄土斑驳；路边、门前、琴台四周踩出来的光土；竹林下落叶土；旧堂残基四周碎石碎瓦和杂草斑；池边湿泥；墙脚杂草。院外山坡只画路边一条。
 */
const GP = { x0: -34, x1: 104, z0: -14, z1: 212, res: 0.5 }; /* 主地图打地基时手机上这一段 1.2 秒（超 0.5 秒上限），0.25 米一像素改 0.5 米、院外先判离路远近就跳过 */
function vnoise(x: number, z: number, seed: number) {
  const h = (i: number, j: number) => { let n = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(seed, 2147483647); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j, sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  return (h(i, j) * (1 - sx) + h(i + 1, j) * sx) * (1 - sz) + (h(i, j + 1) * (1 - sx) + h(i + 1, j + 1) * sx) * sz;
}
function segDist(pts: [number, number][], x: number, z: number) {
  let d = Infinity;
  for (let i = 0; i < pts.length - 1; i++) { const [ax, az] = pts[i], [bx, bz] = pts[i + 1], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); d = Math.min(d, Math.hypot(x - ax - dx * t, z - az - dz * t)); }
  return d;
}
function wasteGroundTexture(pondRing: [number, number][]): THREE.CanvasTexture {
  const W = Math.round((GP.x1 - GP.x0) / GP.res), Hh = Math.round((GP.z1 - GP.z0) / GP.res);
  const c = document.createElement('canvas'); c.width = W; c.height = Hh; const g = c.getContext('2d')!, im = g.createImageData(W, Hh), d = im.data;
  const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);
  // 第一次的颜色（140,130,88 一类）设计页里亮得像沙地、雪地，整体压暗、加饱和，和外面山坡的明暗接近，只是发黄发褐
  const DRY = [104, 94, 52], EARTH = [110, 86, 56], TROD = [126, 104, 72], LITTER = [56, 42, 30], WEED = [52, 62, 32], MUD = [48, 42, 32], RUBBLE = [92, 88, 80];
  const pondC = pondRing.reduce((a, [x, z]) => [a[0] + x / pondRing.length, a[1] + z / pondRing.length], [0, 0]);
  const pondR = (x: number, z: number) => { const a = Math.atan2(z - pondC[1], x - pondC[0]); let best = 0; for (const [px, pz] of pondRing) { const b = Math.atan2(pz - pondC[1], px - pondC[0]); if (Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < 0.12) best = Math.max(best, Math.hypot(px - pondC[0], pz - pondC[1])); } return best || 8; };
  const B = XYT.bamboo, ss = (e0: number, e1: number, v: number) => { const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) {
    const x = GP.x0 + (i + 0.5) * GP.res, z = GP.z0 + (j + 0.5) * GP.res;
    // 院子：墙线（西 −30、东 46、北 0）以内，往南到残基后面约 75 米渐渐淡出，边缘按噪声抖
    // 院外：离路、台都远的像素直接透明（大部分山坡像素走这里，不算噪声）
    const outY = x < -34 || x > 49 || z < -3 || z > 90;
    if (outY && Math.min(segDist(XYT.path, x, z), segDist(XYT.climb, x, z), segDist(XYT.climb2, x, z)) > 4.5 && Math.hypot(x - XYT.terrace.x, z - XYT.terrace.z) > 12 && Math.hypot(x - XYT.pavilion.x, z - XYT.pavilion.z) > 10 && Math.hypot(x - XYT.cave.x, z - XYT.cave.z + 4) > 10) { d[(j * W + i) * 4 + 3] = 0; continue; }
    const n1 = vnoise(x / 6, z / 6, 1), n2 = vnoise(x / 1.6, z / 1.6, 2), n3 = vnoise(x / 0.5, z / 0.5, 3);
    const edge = 2.5 * (n1 - 0.5);
    const inYard = ss(-31 + edge, -28 + edge, x) * (1 - ss(44 + edge, 47 + edge, x)) * ss(-1, 1.5, z) * (1 - ss(64 + 8 * n1, 80 + 8 * n1, z));
    const dPath = Math.min(segDist(XYT.path, x, z), segDist(XYT.climb, x, z), segDist(XYT.climb2, x, z));
    const trod = Math.max(1 - ss(1.3, 2.6 + 1.2 * n2, dPath), (1 - ss(5, 8 + 2 * n1, Math.hypot(x, z + 4))) * (z < 2 ? 1 : 0), 1 - ss(6, 9 + 2 * n1, Math.hypot(x - XYT.terrace.x, z - XYT.terrace.z)), 1 - ss(4, 6.5 + 2 * n1, Math.hypot(x - XYT.pavilion.x, z - XYT.pavilion.z)), 1 - ss(5, 7.5 + 2 * n1, Math.hypot(x - XYT.cave.x, z - XYT.cave.z + 4)));
    const a = Math.max(inYard, trod * (0.75 + 0.25 * n2));
    if (a < 0.01) { d[(j * W + i) * 4 + 3] = 0; continue; }
    let col = mix(DRY, EARTH, ss(0.35, 0.65, n1 * 0.6 + n2 * 0.4)); // 枯草和黄土斑驳
    col = mix(col, WEED, ss(0.68, 0.82, n2 * 0.7 + n3 * 0.3) * 0.7 * (1 - trod)); // 杂草斑
    const wallFoot = Math.min(Math.abs(x + 30) < 3 && z > 0 && z < 48 ? Math.abs(x + 30) : 9, Math.abs(x - 46) < 3 && z > 0 && z < 40 ? Math.abs(x - 46) : 9, Math.abs(z) < 3 && (x < -3 || x > 8) && x > -30 && x < 46 ? Math.abs(z) : 9);
    col = mix(col, WEED, (1 - ss(0.6, 2.4, wallFoot)) * ss(0.4, 0.6, n2) * 0.85); // 墙脚杂草
    const inBamboo = ss(B.x0 - 1.5, B.x0 + 1.5, x) * (1 - ss(B.x1 - 1.5, B.x1 + 1.5, x)) * ss(B.z0 - 1.5, B.z0 + 1.5, z) * (1 - ss(B.z1 - 1.5, B.z1 + 1.5, z));
    col = mix(col, LITTER, inBamboo * (0.75 + 0.25 * n3)); // 竹林落叶土
    for (const R of XYT.ruins) { const dx = Math.max(0, Math.abs(x) - R.w / 2), dz = Math.max(0, Math.abs(z - R.z) - R.d / 2), dr = Math.hypot(dx, dz);
      if (dr < 5) { const k = 1 - ss(1.5, 4.5 + n1, dr); col = mix(col, RUBBLE, k * ss(0.55, 0.7, n3) * 0.8); col = mix(col, WEED, k * ss(0.62, 0.75, n2) * 0.6); } } // 残基四周碎石碎瓦、杂草
    const dc = Math.hypot(x - pondC[0], z - pondC[1]), dp = dc < 18 ? dc - pondR(x, z) : 99;
    if (dp > -1 && dp < 3) col = mix(col, MUD, (1 - ss(0.3, 2.5 + n2, dp)) * 0.8); // 池边湿泥
    col = mix(col, TROD, trod * (0.7 + 0.3 * n2)); // 路边、门前、台四周踩出来的光土
    const sh = 0.88 + 0.2 * n3; // 细碎深浅
    const o = (j * W + i) * 4; d[o] = col[0] * sh; d[o + 1] = col[1] * sh; d[o + 2] = col[2] * sh; d[o + 3] = Math.min(1, a * 1.15) * 255;
  }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4; return t;
}

/**
 * 夯土墙贴图（2026-12-14 设计稿 3，用户："土墙……你现在只是个色块，稍微加一点斑驳"）。u 沿墙 4 米一张（可重复），v 从墙底（埋进地里那截，0）到墙顶（1）。
 * 黑白老照片看不出颜色，按杭州一带夯土墙的灰黄褐 [推测]：一层层夯土缝、墙头往下的雨痕、墙脚潮湿发黑和青苔、几处剥落露出的浅土、草筋。
 */
function rammedEarthTexture(): THREE.CanvasTexture {
  const W = 512, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!;
  let sd = 77; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  g.fillStyle = '#6c5e4c'; g.fillRect(0, 0, W, H); // 第一次 #857561 设计页里发白
  // 大块深浅（左右两头接得上：画在 x 和 x±W 两处）
  const blot = (x: number, y: number, rad: number, col: string) => { for (const ox of [0, -W, W]) { const gr = g.createRadialGradient(x + ox, y, 0, x + ox, y, rad); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x + ox - rad, y - rad, rad * 2, rad * 2); } };
  for (let k = 0; k < 40; k++) blot(r() * W, r() * H, 20 + r() * 60, r() < 0.5 ? `rgba(60,48,36,${0.12 + r() * 0.15})` : `rgba(170,150,118,${0.1 + r() * 0.15})`);
  // 夯土层：每层约 0.18 米（墙全高 2.1 米 ≈ 256 像素，一层约 22 像素），层缝深一点、不完全水平
  for (let y = H - 14; y > 0; y -= 20 + r() * 5) { g.strokeStyle = `rgba(55,44,32,${0.25 + r() * 0.2})`; g.lineWidth = 1.5 + r(); g.beginPath(); let yy = y; g.moveTo(0, yy); for (let x = 0; x <= W; x += 16) { yy += (r() - 0.5) * 1.5; g.lineTo(x, yy); } g.stroke(); }
  // 剥落：几块不规则的浅色土
  for (let k = 0; k < 7; k++) { const cx = r() * W, cy = 40 + r() * (H - 90), n = 9; g.fillStyle = `rgba(150,132,104,${0.25 + r() * 0.15})`; /* 剥落不要太亮（第一次像贴了纸片） */ g.beginPath(); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, rr = (8 + r() * 18) * (0.7 + 0.6 * r()); g[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * rr * 1.4, cy + Math.sin(a) * rr); } g.closePath(); g.fill(); g.strokeStyle = 'rgba(50,40,30,0.2)'; g.lineWidth = 1; g.stroke(); }
  // 雨痕：从墙头（v=1，画布顶）往下的深色竖条，越往下越淡
  for (let k = 0; k < 60; k++) { const x = r() * W, len = 30 + r() * 120, w = 1 + r() * 4, gr = g.createLinearGradient(0, 0, 0, len); gr.addColorStop(0, `rgba(45,38,30,${0.25 + r() * 0.25})`); gr.addColorStop(1, 'rgba(45,38,30,0)'); g.fillStyle = gr; g.fillRect(x, 0, w, len); }
  // 墙脚潮湿发黑（下面约 0.8 米，含埋进地里的一截）、青苔点
  { const gr = g.createLinearGradient(0, H, 0, H - 150); gr.addColorStop(0, 'rgba(34,32,24,0.75)'); gr.addColorStop(1, 'rgba(34,32,24,0)'); g.fillStyle = gr; g.fillRect(0, H - 150, W, 150); } // 下面 0.6 米埋在地里，露出来的墙脚也要看得到发黑
  for (let k = 0; k < 600; k++) { const y = H - Math.pow(r(), 1.8) * 150; g.fillStyle = `rgba(${55 + r() * 25},${70 + r() * 30},${35 + r() * 15},${0.3 + r() * 0.4})`; g.fillRect(r() * W, y, 1 + r() * 4, 1 + r() * 3); }
  // 草筋：短短的浅色斜线
  for (let k = 0; k < 400; k++) { const x = r() * W, y = r() * H, a = (r() - 0.5) * 1.2, l = 2 + r() * 5; g.strokeStyle = `rgba(190,170,120,${0.25 + r() * 0.3})`; g.lineWidth = 0.8; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  // 细颗粒
  const im = g.getImageData(0, 0, W, H), d = im.data; for (let i = 0; i < d.length; i += 4) { const k = 0.9 + r() * 0.2; d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; } g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function createXiaoyoutian(o: { ground: (x: number, z: number) => number; foundation?: boolean; label?: (t: string, x: number, y: number, z: number) => void }): THREE.Group {
  const grp = new THREE.Group(); grp.name = '小有天园';
  const G = o.ground, FD = !!o.foundation, L = o.label ?? (() => {});
  const shadow = (obj: THREE.Object3D) => obj.traverse((m) => { if (m instanceof THREE.Mesh) { m.castShadow = true; m.receiveShadow = true; } });
  const ashlar = new THREE.MeshStandardMaterial({ map: ashlarTexture(53), color: '#8a867e', roughness: 0.95 });
  const slab = new THREE.MeshStandardMaterial({ map: stoneSlabTexture(23), color: '#8e8a83', roughness: 0.93 });
  const rock = new THREE.MeshStandardMaterial({ color: '#57534b', roughness: 0.97, flatShading: true }); // 原来 #77736a 设计页里发白
  const white = (_seed: number) => new THREE.MeshStandardMaterial({ color: '#d9d3c6', roughness: 0.95 }); // 门屋墙：素白偏灰（贴做旧墙贴图在这几块墙上 UV 不对、成竖条纹，先不用）
  const wood = new THREE.MeshStandardMaterial({ color: '#4a3a2e', roughness: 0.85 });
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, scale = 1) => meterUV(new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed(), scale);
  const mesh = (parts: THREE.BufferGeometry[], mat: THREE.Material, name: string) => { const m = new THREE.Mesh(mergeGeometries(parts), mat); m.name = name; shadow(m); grp.add(m); return m; };
  const Y0 = G(0, 0);

  // ---- 门前、中轴、上山的路：长条石板（照片门前一条石板路）；上坡改成一级级踏步，每级从地面砌起 ----
  {
    const parts: THREE.BufferGeometry[] = [];
    const lay = (pts: [number, number][], w: number, step: number, steps: boolean) => {
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, az] = pts[i], [bx, bz] = pts[i + 1], len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / step)), ang = Math.atan2(bx - ax, bz - az);
        for (let k = 0; k < n; k++) {
          const t = (k + 0.5) / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, y = G(x, z), lo = Math.min(G(x - 0.8, z - 0.8), G(x + 0.8, z + 0.8), y);
          const h = steps ? y - lo + 0.5 : 0.3, g = new THREE.BoxGeometry(w, h, len / n - (steps ? 0 : 0.04)).rotateY(ang).translate(x, y + 0.08 - h / 2, z);
          parts.push(meterUV(g.toNonIndexed(), 4));
        }
      }
    };
    lay(XYT.path, 2.2, 1.1, false); lay(XYT.climb, 1.6, 0.5, true); lay(XYT.climb2, 1.6, 0.5, true);
    mesh(parts, slab, '石板路');
  }

  // ---- 门屋（照 Ar01-017）：两山白墙、正面敞开两根柱、背墙当中一个门洞，硬山小青瓦 ----
  {
    const { w, d, h } = XYT.gate, y = Y0 + 0.25, t = 0.32, parts: THREE.BufferGeometry[] = [], wm = white(81);
    mesh([box(w + 0.6, 0.6, d + 0.6, 0, Y0 - 0.05, d / 2)], ashlar, '门屋台基');
    if (!FD) {
      parts.push(box(t, h, d, -w / 2 + t / 2, y + h / 2, d / 2), box(t, h, d, w / 2 - t / 2, y + h / 2, d / 2)); // 两山
      parts.push(box((w - 1.8) / 2, h, t, -(w + 1.8) / 4, y + h / 2, d - t / 2), box((w - 1.8) / 2, h, t, (w + 1.8) / 4, y + h / 2, d - t / 2), box(1.8, h - 2.4, t, 0, y + 2.4 + (h - 2.4) / 2, d - t / 2)); // 背墙和门洞
      const rise = 1.5; // 山尖
      const tri = (x: number) => { const g = new THREE.BufferGeometry(); const zA = 0, zB = d; g.setAttribute('position', new THREE.Float32BufferAttribute([x, y + h, zA, x, y + h, zB, x, y + h + rise, d / 2, x, y + h, zB, x, y + h, zA, x, y + h + rise, d / 2], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1, 1, 0, 0, 0, 0.5, 1], 2)); g.computeVertexNormals(); return g; };
      const gable = (x: number) => mergeGeometries([tri(x - t / 2), tri(x + t / 2)]);
      parts.push(gable(-w / 2 + t / 2), gable(w / 2 - t / 2));
      mesh(parts.map((g) => (g.index ? g.toNonIndexed() : g)), wm, '门屋墙');
      mesh([...[0, 1].map((s): THREE.BufferGeometry => new THREE.CylinderGeometry(0.13, 0.15, h, 10).translate(s ? 1.2 : -1.2, y + h / 2, 0.35).toNonIndexed()), box(w - 0.4, 0.28, 0.24, 0, y + h - 0.2, 0.35)], wood, '门屋柱枋');
      mesh([box(1.8, 0.2, 0.15, 0, y + 2.3, d - t / 2)], wood, '门洞过梁');
      // 屋面：两坡，前后各出檐 0.7，两山出 0.25
      const eave = 0.7, slopeL = Math.hypot(d / 2 + eave, rise + 0.25), ang = Math.atan2(rise + 0.25, d / 2 + eave);
      const roof = (s: 1 | -1) => addRoofUV(new THREE.BoxGeometry(w + 0.5, 0.12, slopeL).rotateX(-s * ang).translate(0, y + h + rise / 2 - 0.12, d / 2 - s * (d / 4 + eave / 2)).toNonIndexed());
      const tile = new THREE.MeshStandardMaterial({ map: tileTexture(), color: '#8b8b86', roughness: 0.9 });
      mesh([roof(1), roof(-1)], tile, '门屋屋面');
      mesh([box(w + 0.6, 0.22, 0.26, 0, y + h + rise + 0.05, d / 2)], new THREE.MeshStandardMaterial({ color: '#3d3d3b', roughness: 0.9 }), '门屋屋脊');
    }
    L('门屋（照 Ar01-017）', 0, y + 6, d / 2);
  }
  // ---- 门屋东边矮屋、门屋后看守屋：硬山白墙小青瓦，做旧 [推测] ----
  if (!FD) {
    const W = XYT.wing, wing = createGableHouse({ width: W.w, depth: W.d, wallHeight: 2.6, roofHeight: 1.3, front: 'door', back: 'wall', wallColor: '#ddd8cc', base: 0.2, sink: 0.6, aged: 0.75, agedSeed: 82, pier: false }, ashlar);
    wing.position.set(W.x, G(W.x, W.d / 2) + 0.2, W.d / 2 + 0.2); wing.rotation.y = Math.PI; wing.name = '矮屋'; shadow(wing); grp.add(wing);
    const K = XYT.keeper, kh = createGableHouse({ width: K.w, depth: K.d, wallHeight: 3.4, roofHeight: 1.8, front: 'doorWindows', back: 'wall', wallColor: '#ddd8cc', base: 0.3, sink: 0.6, aged: 0.7, agedSeed: 83, pier: false, sideWindows: true }, ashlar);
    kh.position.set(0, G(0, K.z) + 0.3, K.z); kh.rotation.y = Math.PI; kh.name = '看守屋'; shadow(kh); grp.add(kh);
    L('看守屋 [推测]', 0, G(0, K.z) + 8, K.z);
  }

  // ---- 茅草顶土墙（照片右边）、乱石矮墙（照片左边） ----
  if (!FD) {
    const earth = new THREE.MeshStandardMaterial({ map: rammedEarthTexture(), roughness: 1 });
    const thatch = new THREE.MeshStandardMaterial({ map: thatchTexture(), color: '#a39474', roughness: 1, side: THREE.DoubleSide });
    const wallParts: THREE.BufferGeometry[] = [], capParts: THREE.BufferGeometry[] = [], rub: THREE.BufferGeometry[] = [];
    const run = (pts: [number, number][], f: (x: number, z: number, len: number, ang: number) => void, seg = 2) => {
      for (let i = 0; i < pts.length - 1; i++) { const [ax, az] = pts[i], [bx, bz] = pts[i + 1], len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / seg)), ang = Math.atan2(bx - ax, bz - az);
        for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; f(ax + (bx - ax) * t, az + (bz - az) * t, len / n, ang); } }
    };
    let along = 0; // 沿墙累计长度：贴图 u 接着走，段和段之间花纹连得上
    run(XYT.mudWall, (x, z, len, ang) => {
      const y = Math.min(G(x, z), G(x + 1, z + 1), G(x - 1, z - 1)), hh = 1.5, H0 = hh + 0.6;
      const bg = new THREE.BoxGeometry(0.55, H0, len + 0.02).toNonIndexed(), bp = bg.getAttribute('position'), buv = bg.getAttribute('uv');
      for (let i = 0; i < bp.count; i++) buv.setXY(i, (along + bp.getZ(i) + len / 2) / 4 + (bp.getX(i) > 0 ? 0.37 : 0), (bp.getY(i) + H0 / 2) / H0); // u 沿墙 4 米一张（两面错开一点），v 墙底 0 到墙顶 1
      along += len;
      wallParts.push(bg.rotateY(ang).translate(x, y + (hh - 0.6) / 2, z));
      // 草顶：两片斜铺的草帘，出墙 0.35，中间拱起
      for (const s of [1, -1]) capParts.push(addRoofUV(new THREE.BoxGeometry(0.75, 0.2, len + 0.05).rotateZ(s * 0.55).translate(s * 0.3, y + hh + 0.12, 0).rotateY(ang).translate(x, 0, z).toNonIndexed())); // 草帘厚 0.2、出墙约 0.35
    });
    run(XYT.rubbleWall, (x, z, len, ang) => { const y = G(x, z); rub.push(meterUV(new THREE.BoxGeometry(0.7, 1.5, len + 0.02).rotateY(ang).translate(x, y + 0.35, z).toNonIndexed(), 2)); });
    mesh(wallParts, earth, '土墙'); mesh(capParts, thatch, '茅草墙顶'); mesh(rub, ashlar, '乱石矮墙');
    L('茅草顶土墙', -16, G(-16, 0) + 4, 0.2);
  }

  // ---- 中轴旧堂残基：条石台基、一排排柱础、几块倒下的条石 [推测] ----
  {
    const base: THREE.BufferGeometry[] = [], plinths: THREE.BufferGeometry[] = [];
    let sd = 17; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    for (const R of XYT.ruins) {
      const y = Math.max(G(-R.w / 2, R.z - R.d / 2), G(R.w / 2, R.z - R.d / 2), G(-R.w / 2, R.z + R.d / 2), G(R.w / 2, R.z + R.d / 2), G(0, R.z)) + 0.35, lo = Math.min(G(-R.w / 2, R.z - R.d / 2), G(R.w / 2, R.z + R.d / 2)) - 0.4;
      base.push(box(R.w, y - lo, R.d, 0, (y + lo) / 2, R.z, 2));
      base.push(box(3, 0.3, 0.9, 0, y - 0.15 - 0.15, R.z - R.d / 2 - 0.45, 2)); // 前面一级踏步
      if (FD) continue;
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { if (r() < 0.25) continue; const x = -R.w / 2 + 1.5 + i * (R.w - 3) / 3, z = R.z - R.d / 2 + 1.5 + j * (R.d - 3) / 2; plinths.push(new THREE.CylinderGeometry(0.32, 0.38, 0.28, 10).translate(x, y + 0.14, z)); }
      for (let k = 0; k < 4; k++) { const x = -R.w / 2 + 1 + r() * (R.w - 2), z = R.z - R.d / 2 + 1 + r() * (R.d - 2); base.push(meterUV(new THREE.BoxGeometry(1.2 + r(), 0.32, 0.42).rotateY(r() * 3).translate(x, y + 0.16, z).toNonIndexed(), 2)); } // 倒下的条石
    }
    mesh(base, ashlar, '旧堂残基');
    if (plinths.length) mesh(plinths, ashlar, '柱础');
    L('旧堂残基 [推测]', 0, G(0, XYT.ruins[0].z) + 4, XYT.ruins[0].z);
  }

  // ---- 池（"泉自石罅出，匯為深池"）：东边一汪水，条石池岸，水面比地低 0.5 [推测] ----
  {
    const P = XYT.pond, n = 28, ring: [number, number][] = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, k = 1 + 0.12 * Math.sin(3 * a + 1) + 0.08 * Math.cos(5 * a); ring.push([P.x + Math.cos(a) * P.rx * k, P.z + Math.sin(a) * P.rz * k]); }
    const yW = Math.min(...ring.map(([x, z]) => G(x, z))) - 0.5;
    const sh = new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, -z)));
    const water = new THREE.Mesh(new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2).translate(0, yW, 0), new THREE.MeshStandardMaterial({ color: '#33443c', roughness: 0.08, metalness: 0.1 }));
    water.name = '池水'; grp.add(water);
    const rim: THREE.BufferGeometry[] = [];
    for (let i = 0; i < n; i++) { const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % n], len = Math.hypot(bx - ax, bz - az), x = (ax + bx) / 2, z = (az + bz) / 2, top = Math.max(G(x, z), yW + 0.35);
      rim.push(meterUV(new THREE.BoxGeometry(0.6, top - yW + 0.6, len + 0.1).rotateY(Math.atan2(bx - ax, bz - az)).translate(x, (top + yW - 0.6) / 2 + 0.05, z).toNonIndexed(), 2)); }
    mesh(rim, ashlar, '池岸');
    grp.userData.pond = { ring, y: yW };
    L('池 [推测]', P.x, yW + 4, P.z);
  }

  // ---- 坡上：幽居洞（乱石堆里一个黑洞口）、丹崖（崖壁）、琴台（崖前石砌平台，临空边栏杆）、题刻、南山亭残亭 ----
  {
    const lump = (cx: number, cz: number, sx: number, sy: number, sz: number, seed: number, sink = 0.35) => {
      const g = new THREE.IcosahedronGeometry(1, 2); const p = g.getAttribute('position'); let sd = seed; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
      const ph = r() * 10; // 同一个顶点（几个面共用）要算出同样的起伏，按方向取噪声，不能每个顶点各取随机数（否则面裂成碎片）
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.85 + 0.12 * Math.sin(x * 3.1 + ph) * Math.cos(z * 2.7 - ph) + 0.08 * Math.sin(y * 4.3 + x * 1.7 + ph); p.setXYZ(i, x * sx * k, Math.max(y, -0.6) * sy * k, z * sz * k); }
      g.computeVertexNormals(); return g.translate(cx, G(cx, cz) + sy * (1 - sink), cz);
    };
    const C = XYT.cliff, cv = XYT.cave, rocks: THREE.BufferGeometry[] = [];
    rocks.push(lump(cv.x, cv.z, 5, 3.2, 4, 301), lump(cv.x + 5, cv.z + 3, 3, 2.2, 3, 302), lump(cv.x - 4, cv.z + 2, 2.5, 1.8, 2.5, 303));
    // 崖：一道东西向的石壁，正面朝北（−z）
    for (let k = 0; k < 4; k++) rocks.push(lump(C.x - C.w / 2 + 2 + k * (C.w - 4) / 3, C.z + 1.6, 3.4, 3.6 + (k % 2) * 0.9, 1.7, 311 + k, 0.2)); // 几块压扁的大石连成一道崖面
    mesh(rocks, rock, '丹崖、乱石');
    const hole = new THREE.Mesh(new THREE.CircleGeometry(1, 20).scale(1.1, 0.9, 1).translate(cv.x, G(cv.x, cv.z - 4) + 1.1, cv.z - 3.75), new THREE.MeshBasicMaterial({ color: '#141210' }));
    hole.name = '幽居洞口'; grp.add(hole);
    L('幽居洞', cv.x, G(cv.x, cv.z) + 7, cv.z);
    // 琴台：崖前石砌平台，台面按台子里最高的地面取平，低边砌条石，临空三边石栏杆（到崖前收住）
    const T = XYT.terrace, tx0 = T.x - T.w / 2, tx1 = T.x + T.w / 2, tz0 = T.z - T.d / 2, tz1 = T.z + T.d / 2;
    let top = -Infinity, lo = Infinity; for (let x = tx0; x <= tx1; x += 1) for (let z = tz0; z <= tz1; z += 1) { top = Math.max(top, G(x, z)); lo = Math.min(lo, G(x, z)); }
    top += 0.25; lo -= 0.4;
    mesh([box(T.w, top - lo, T.d, T.x, (top + lo) / 2, T.z, 2)], ashlar, '琴台');
    if (!FD) {
      const rail: THREE.BufferGeometry[] = [], post = (x: number, z: number) => rail.push(box(0.22, 0.75, 0.22, x, top + 0.375, z));
      const edge = (ax: number, az: number, bx: number, bz: number) => { const len = Math.hypot(bx - ax, bz - az), n = Math.round(len / 1.6); for (let k = 0; k <= n; k++) post(ax + (bx - ax) * k / n, az + (bz - az) * k / n); rail.push(box(Math.abs(bx - ax) + 0.12, 0.12, Math.abs(bz - az) + 0.12, (ax + bx) / 2, top + 0.68, (az + bz) / 2)); };
      edge(tx0 + 0.11, tz1 - 0.6, tx0 + 0.11, tz0 + 0.11); edge(tx0 + 0.11, tz0 + 0.11, T.x - 1.0, tz0 + 0.11); edge(T.x + 1.0, tz0 + 0.11, tx1 - 0.11, tz0 + 0.11); edge(tx1 - 0.11, tz0 + 0.11, tx1 - 0.11, tz1 - 0.6); // 北边当中留 2 米上台口
      mesh(rail, ashlar, '琴台栏杆');
      // 题刻：崖面上两方（米芾"琴臺"、司马光"家人卦"），乾隆琴台诗碑立在台上
      const panel = (cols: string[], pw: number, ph: number, x: number, y: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph).rotateY(Math.PI).translate(x, y, C.z - 0.95), new THREE.MeshStandardMaterial({ map: carvingTexture(cols, Math.round(pw * 90), Math.round(ph * 90)), roughness: 0.95 })); m.rotation.y = 0; m.name = '题刻'; grp.add(m); };
      panel(['琴臺'], 1.4, 2.6, T.x - 2.2, top + 2.1);
      panel(['家人卦', '利女貞'], 1.8, 2.2, T.x + 2.4, top + 2.0);
      mesh([box(0.9, 1.9, 0.26, T.x + 3.4, top + 0.95, tz1 - 1.2), box(1.3, 0.35, 0.6, T.x + 3.4, top + 0.17, tz1 - 1.2)], ashlar, '琴台诗碑');
      L('琴台、丹崖题刻', T.x, top + 7, T.z);
    }
    // 南山亭：只剩方台和四根石柱（"多已破損"），一根断了半截，屋顶没了 [推测]
    const PV = XYT.pavilion, py = Math.max(G(PV.x - 2.5, PV.z - 2.5), G(PV.x + 2.5, PV.z + 2.5), G(PV.x, PV.z)) + 0.4, plo = Math.min(G(PV.x - 2.5, PV.z - 2.5), G(PV.x + 2.5, PV.z + 2.5)) - 0.4;
    mesh([box(5.2, py - plo, 5.2, PV.x, (py + plo) / 2, PV.z, 2)], ashlar, '南山亭台');
    if (!FD) {
      mesh([[-1.7, -1.7, 3.0], [1.7, -1.7, 3.0], [-1.7, 1.7, 1.3], [1.7, 1.7, 3.0]].map(([dx, dz, h]) => box(0.3, h, 0.3, PV.x + dx, py + h / 2, PV.z + dz)), ashlar, '南山亭残柱');
      mesh([box(3.6, 0.3, 0.26, PV.x, py + 2.8, PV.z - 1.7)], ashlar, '南山亭残额');
      L('南山亭（残）[推测]', PV.x, py + 6, PV.z);
    }
  }

  // ---- 竹林（照片里土墙后一片毛竹）、门前一棵高瘦的落叶树、坡上几棵树 ----
  if (!FD) {
    const culmTex = bambooCulmTexture(); culmTex.wrapS = culmTex.wrapT = THREE.RepeatWrapping;
    const culmMat = new THREE.MeshStandardMaterial({ map: culmTex, color: '#a3ad8c', roughness: 0.6 }), bLeaf = createLeafMaterial('#c9d4b4', speciesLeafTexture('bamboo'));
    const kinds = Array.from({ length: 4 }, (_, k) => bambooCulm(9300 + k * 41, 9 + (k % 2) * 2.5)), spots: [number, number, number, number][][] = kinds.map(() => []);
    let sd = 41; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    const B = XYT.bamboo, patches: [number, number, number, number][] = [[B.x0, B.x1, B.z0, B.z1], [48, 62, 140, 152], [90, 100, 170, 186]];
    for (const [x0, x1, z0, z1] of patches) { const n = Math.round((x1 - x0) * (z1 - z0) * 0.15); for (let k = 0; k < n; k++) { const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0); spots[Math.floor(r() * kinds.length)].push([x, G(x, z) - 0.2, z, r() * 6.28]); } }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), pv = new THREE.Vector3();
    kinds.forEach((k, i) => { const list = spots[i]; if (!list.length) return; for (const [geo, mat] of [[k.culm, culmMat], [k.leaves, bLeaf]] as const) { const im = new THREE.InstancedMesh(geo, mat, list.length); im.name = '毛竹'; list.forEach(([x, y, z, a], j) => { q.setFromAxisAngle(up, a); im.setMatrixAt(j, m4.compose(pv.set(x, y, z), q, one)); }); im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); grp.add(im); } });
    L('竹林', (B.x0 + B.x1) / 2, G(-17, 16) + 13, (B.z0 + B.z1) / 2);
    const bark = barkMaterial(), leaf: Partial<Record<Species, THREE.MeshStandardMaterial>> = {};
    const trees: [Species, number, number, number][] = [['sweetgum', 3.2, -2.2, 13], ['camphor', 30, 20, 12], ['camphor', -14, 66, 11], ['kuzhu', 20, 78, 9], ['pine', 70, 190, 10], ['kuzhu', 54, 170, 8], ['pine', 98, 206, 11], ['camphor', 40, 104, 10]];
    trees.forEach(([kind, x, z, h], i) => { const { trunk, leaves } = buildSpeciesTree(kind, 5100 + i * 19, { height: h }); leaf[kind] ??= createLeafMaterial(0xffffff, speciesLeafTexture(kind)); const y = G(x, z) - 0.2;
      for (const [geo, mat] of [[trunk, bark], [leaves, leaf[kind]!]] as const) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = i * 1.7; m.name = '树'; m.castShadow = true; m.receiveShadow = true; grp.add(m); } });
  }
  // ---- 荒园地面：贴地一块薄地皮（比地面高 5 厘米），透明的地方不画三角形 ----
  {
    const pond = grp.userData.pond as { ring: [number, number][] };
    const tex = wasteGroundTexture(pond.ring), img = tex.image as HTMLCanvasElement, px = img.getContext('2d')!.getImageData(0, 0, img.width, img.height).data;
    const alphaAt = (x: number, z: number) => { const i = Math.min(img.width - 1, Math.max(0, Math.floor((x - GP.x0) / GP.res))), j = Math.min(img.height - 1, Math.max(0, Math.floor((z - GP.z0) / GP.res))); return px[(j * img.width + i) * 4 + 3]; };
    const step = 1, nx = Math.round((GP.x1 - GP.x0) / step), nz = Math.round((GP.z1 - GP.z0) / step), pos: number[] = [], uv: number[] = [], idx: number[] = [];
    const inPondCell = (x: number, z: number) => { let c = false; const r = pond.ring; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, zi] = r[i], [xj, zj] = r[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = GP.x0 + i * step, z = GP.z0 + j * step; pos.push(x, G(x, z) + 0.05, z); uv.push((x - GP.x0) / (GP.x1 - GP.x0), (z - GP.z0) / (GP.z1 - GP.z0)); }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = GP.x0 + (i + 0.5) * step, z = GP.z0 + (j + 0.5) * step;
      if (inPondCell(x, z)) continue;
      let any = false; for (const [dx, dz] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5], [0, 0]]) if (alphaAt(x + dx, z + dz) > 0) { any = true; break; }
      if (!any) continue;
      const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, e = c + 1; idx.push(a, c, b, b, c, e);
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    m.name = '荒园地面'; m.receiveShadow = true; m.renderOrder = -1; grp.add(m);
  }
  return grp;
}
