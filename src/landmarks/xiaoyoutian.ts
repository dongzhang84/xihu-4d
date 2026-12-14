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

import { XYT, GP, gpSize, pondRingOf, wastePixels } from './xiaoyoutianGround';
export { XYT };

/** 文字贴图（崖壁题刻）：竖排、从右往左 */
function carvingTexture(cols: string[], w: number, h: number): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!;
  g.fillStyle = '#6f6a60'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#4c4840'; g.lineWidth = 6; g.strokeRect(6, 6, w - 12, h - 12);
  const cw = (w - 24) / cols.length; g.fillStyle = '#3a3731'; g.textAlign = 'center'; g.textBaseline = 'middle';
  cols.forEach((col, i) => { const x = w - 12 - cw * (i + 0.5), n = col.length, fs = Math.min(cw * 0.8, (h - 30) / n * 0.86); g.font = `${fs}px "Songti SC", "STSong", serif`; for (let k = 0; k < n; k++) g.fillText(col[k], x, 16 + (h - 32) * (k + 0.5) / n); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** 荒园地面贴图：像素给了就用（主地图 Worker 算好的），没给就在这里算。直接做 DataTexture，不经画布（v6：0.25 米一像素以后画布 putImageData、再读回 getImageData 在手机上要几十毫秒） */
function wasteGroundTexture(px?: Uint8ClampedArray<ArrayBuffer>): { tex: THREE.DataTexture; data: Uint8ClampedArray<ArrayBuffer>; W: number; H: number } {
  const { W, H } = gpSize(), data = px ?? wastePixels();
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = 4; tex.needsUpdate = true;
  return { tex, data, W, H };
}
/**
 * 荒园地面的近看颗粒（2026-12-14 v6，用户："地面还是比较模糊"，选了"两样一起做"）：一张 256 像素、1.5 米一张的灰底小图，四边接得上，
 * 土粒、枯草茎、小石子，乘在大颜色图上（灰 128 = 不变）。只画一次，大图管颜色斑驳、它管近看的质感
 */
const GRAIN_M = 1.5;
function wasteGrainTexture(): THREE.CanvasTexture {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!;
  let sd = 913; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  g.fillStyle = '#808080'; g.fillRect(0, 0, S, S);
  const wrap = (f: (ox: number, oy: number) => void) => { for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) f(ox, oy); };
  for (let k = 0; k < 2600; k++) { const x = r() * S, y = r() * S, w = 1 + r() * 2.2, v = r() < 0.55 ? 70 + r() * 40 : 150 + r() * 40; g.fillStyle = `rgba(${v},${v * 0.97},${v * 0.92},${0.35 + r() * 0.35})`; g.fillRect(x, y, w, w); } // 土粒（1–2 像素约 1 厘米，不跨边）
  for (let k = 0; k < 230; k++) { const x = r() * S, y = r() * S, a = r() * Math.PI, l = 8 + r() * 22, light = r() < 0.65; g.strokeStyle = light ? `rgba(196,186,140,${0.45 + r() * 0.3})` : `rgba(70,66,50,${0.35 + r() * 0.3})`; g.lineWidth = 0.8 + r() * 0.9;
    wrap((ox, oy) => { g.beginPath(); g.moveTo(x + ox, y + oy); g.quadraticCurveTo(x + ox + Math.cos(a) * l * 0.5 + (r() - 0.5) * 4, y + oy + Math.sin(a) * l * 0.5, x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l); g.stroke(); }); } // 枯草茎（5–15 厘米）
  for (let k = 0; k < 45; k++) { const x = r() * S, y = r() * S, rx = 2.5 + r() * 4, ry = rx * (0.6 + r() * 0.3), rot = r() * 3, v = 120 + r() * 50;
    wrap((ox, oy) => { g.fillStyle = 'rgba(50,48,44,0.45)'; g.beginPath(); g.ellipse(x + ox + 1, y + oy + 1.2, rx, ry, rot, 0, 7); g.fill(); g.fillStyle = `rgb(${v},${v * 0.98},${v * 0.93})`; g.beginPath(); g.ellipse(x + ox, y + oy, rx, ry, rot, 0, 7); g.fill(); }); } // 小石子（带一点影子）
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; // 线性（不当颜色）：乘子，128 灰 = 0.5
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
  // 细颗粒：零散小点（原来逐像素读写整张画布，手机上太慢，12-14 v5）
  for (let k = 0; k < 1500; k++) { const v = r() < 0.5 ? '40,32,24' : '180,160,128'; g.fillStyle = `rgba(${v},${0.12 + r() * 0.15})`; g.fillRect(r() * W, r() * H, 1 + r() * 2, 1 + r() * 2); }
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function createXiaoyoutian(o: { ground: (x: number, z: number) => number; foundation?: boolean; groundPixels?: Uint8ClampedArray<ArrayBuffer>; label?: (t: string, x: number, y: number, z: number) => void }): THREE.Group {
  const grp = new THREE.Group(); grp.name = '小有天园';
  const G = o.ground, FD = !!o.foundation, L = o.label ?? (() => {});
  const shadow = (obj: THREE.Object3D) => obj.traverse((m) => { if (m instanceof THREE.Mesh) { m.castShadow = true; m.receiveShadow = true; } });
  const ashlar = new THREE.MeshStandardMaterial({ map: ashlarTexture(53), color: '#8a867e', roughness: 0.95 });
  const slab = new THREE.MeshStandardMaterial({ map: stoneSlabTexture(23), color: '#8e8a83', roughness: 0.93 });
  const rock = new THREE.MeshStandardMaterial({ color: '#57534b', roughness: 0.97, flatShading: true }); rock.userData.envScale = 0.35; /* 主地图天光强，石头发白（12-14 盖房子时看到）：envScale 让主地图给它挂自己的环境贴图、天光按比例降（同黑瓦） */ // 原来 #77736a 设计页里发白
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
    const W = XYT.wing, wing = createGableHouse({ width: W.w, depth: W.d, wallHeight: 2.6, roofHeight: 1.3, front: 'door', back: 'wall', wallColor: '#ddd8cc', base: 0.2, sink: 0.6, aged: 0.7, agedSeed: 9, /* 和湖心亭龙王庙同一组参数：贴图缓存里已有，不另画（12-14 v5 压生成时间） */ pier: false }, ashlar);
    wing.position.set(W.x, G(W.x, W.d / 2) + 0.2, W.d / 2 + 0.2); wing.rotation.y = Math.PI; wing.name = '矮屋'; shadow(wing); grp.add(wing);
    const K = XYT.keeper, kh = createGableHouse({ width: K.w, depth: K.d, wallHeight: 3.4, roofHeight: 1.8, front: 'doorWindows', back: 'wall', wallColor: '#ddd8cc', base: 0.3, sink: 0.6, aged: 0.7, agedSeed: 9, pier: false, sideWindows: true }, ashlar);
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
    const P = XYT.pond, ring = pondRingOf(), n = ring.length;
    const yW = Math.min(...ring.map(([x, z]) => G(x, z))) - 0.5;
    const sh = new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, -z)));
    const water = new THREE.Mesh(new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2).translate(0, yW, 0), new THREE.MeshStandardMaterial({ color: '#33443c', roughness: 0.22, metalness: 0.1, userData: { envScale: 0.4 } }) /* 主地图里把天反得发白，像结冰：天光降到四成 */);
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
    const built: Partial<Record<Species, { trunk: THREE.BufferGeometry; leaves: THREE.BufferGeometry; h: number }>> = {}; // 同种只生成一次、其他按高缩放（12-14 v5：手机上这一段超时，八棵现生成要 18 毫秒）
    trees.forEach(([kind, x, z, h], i) => { const b = (built[kind] ??= { ...buildSpeciesTree(kind, 5100 + i * 19, { height: h }), h }), { trunk, leaves } = b, sc = h / b.h; leaf[kind] ??= createLeafMaterial(0xffffff, speciesLeafTexture(kind)); const y = G(x, z) - 0.2;
      for (const [geo, mat] of [[trunk, bark], [leaves, leaf[kind]!]] as const) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = i * 1.7; m.scale.setScalar(sc); m.name = '树'; m.castShadow = true; m.receiveShadow = true; grp.add(m); } });
  }
  // ---- 荒园地面：贴地一块薄地皮（比地面高 5 厘米），透明的地方不画三角形 ----
  {
    const pond = grp.userData.pond as { ring: [number, number][] };
    const { tex, data: px, W: IW, H: IH } = wasteGroundTexture(o.groundPixels);
    const alphaAt = (x: number, z: number) => { const i = Math.min(IW - 1, Math.max(0, Math.floor((x - GP.x0) / GP.res))), j = Math.min(IH - 1, Math.max(0, Math.floor((z - GP.z0) / GP.res))); return px[(j * IW + i) * 4 + 3]; };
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
    const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const grain = wasteGrainTexture(), rep = new THREE.Vector2((GP.x1 - GP.x0) / GRAIN_M, (GP.z1 - GP.z0) / GRAIN_M);
    mat.onBeforeCompile = (sh) => { // 颜色乘颗粒（×2：128 灰不变），透明度不动
      sh.uniforms.tGrain = { value: grain }; sh.uniforms.uGrainRep = { value: rep };
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tGrain;\nuniform vec2 uGrainRep;')
        .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= mix(vec3(1.0), texture2D(tGrain, vMapUv * uGrainRep).rgb * 2.0, 0.85);');
    };
    mat.customProgramCacheKey = () => 'xyt-waste-grain';
    const m = new THREE.Mesh(geo, mat);
    m.name = '荒园地面'; m.receiveShadow = true; m.renderOrder = -1; grp.add(m);
  }
  return grp;
}
