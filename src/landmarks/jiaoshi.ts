import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bambooCulm } from './taoguang';
import { stoneSlabTexture, meterUV } from './siteKit';
import { createLeafMaterial, barkMaterial } from '../scene/vegetation';
import { bambooCulmTexture } from '../generators/speciesTree';
import { createStelePavilion } from '../generators/pavilion';

/**
 * 蕉石鸣琴（约 1915）设计稿 1（2026-12-14，用户："你就用蕉石鸣琴吧……做成 1915 年的效果"）。调研卡 docs/research/丁家山.md。
 * 依据：二我轩 1911《西湖风景》第 18 页"蕉石鳴琴"照片（荒坡；右边一块高窄的立石，顶上垂下一大片藤；四棵截过干、满身瘤节的高树，一棵斜得厉害，树干爬藤；
 * 齐腰的灌木、细竹、杂草很密；前面一块平放的石头）。徐珂 1915 第 50 页（抄雍正《西湖志》）："磴道之南。石壁高丈許。前一石卓立。障如屏風。因稱蕉屏。
 * 屏以內。支石牀石几"。康有为"蕉石鸣琴"题刻 1920 年才有，不做；山上的亭、舫室 1911 照片里看不到，不做。
 * 本地坐标：原点 = 刘庄数据里的蕉石点（世界 (-1500, 2160)，丁家山东北脚），x 往东、z 往南，y 世界高度。坡往西升。
 */
export const JS = {
  origin: [-1500, 2160] as [number, number],
  /** 石壁：东西一道，面朝北（磴道在北边），高约 3.3 米（"高丈許"） */
  wall: { x0: -10, x1: 4, z: 4.5, h: 3.6 },
  /** 蕉屏：壁前卓立的一块，像芭蕉叶，宽 1.7、高 4.2 [照片比例推测]，往东北微斜 */
  screen: { x: -2.5, z: 0.4, w: 2.4, h: 5.6, t: 0.8 },
  /** 屏内（屏和壁之间）石床、石几 [文献；1915 在不在是推测] */
  bed: { x: -5.2, z: 2.2 },
  /** 磴道：东边湖岸小路上来，往西上山，残缺长草 [文献"闢磴道數十級"，走向推测] */
  steps: [[12, -6], [2, -4.5], [-10, -6.5], [-20, -9.5], [-27.6, -12.6]] as [number, number][],
  /** 截干老树（照片四棵，一棵斜）[位置推测] */
  trees: [[-11, -1.5, 14, 0], [-4.5, 7.5, 12.5, 0], [5.5, 5, 13.5, 0], [1.5, -10, 11, 0.42], [-17, 6, 12, 0], [9, -1, 10.5, 0]] as [number, number, number, number][],
  /** 灌木、细竹、杂草长满的范围（半径），磴道、屏内留空 */
  wildR: 30,
  /** 磴道口小方亭（雍正"於山半設亭"的意思，1915 在不在、在哪都是 [推测]）：坡脚、磴道起点北边，台阶朝东 */
  pavilion: { x: 17, z: 3, span: 3.2 },
  /** 八角亭残台基（"更上為八角亭……護以石欄"，亭已塌只剩台、柱础、残石栏 [推测]）：磴道上头 */
  octagon: { x: -31, z: -14, r: 3.2 },
};

let sd = 1;
const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);

/** 石头：二十面体按方向取噪声变形（同一个顶点几个面共用，起伏一致，不裂） */
function stoneLump(sx: number, sy: number, sz: number, seed: number, detail = 2): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.getAttribute('position'); sd = seed; const ph = rnd() * 10, ph2 = rnd() * 10;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 0.84 + 0.12 * Math.sin(x * 3.1 + ph) * Math.cos(z * 2.7 - ph) + 0.07 * Math.sin(y * 5.3 + x * 1.7 + ph2) + 0.04 * Math.sin(z * 9 + y * 7 + ph);
    p.setXYZ(i, x * sx * k, y * sy * k, z * sz * k);
  }
  g.computeVertexNormals(); return g;
}

/** 藤叶贴图：透明底上几片深绿的心形小叶 */
function ivyTexture(): THREE.CanvasTexture {
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!; sd = 77;
  for (let k = 0; k < 7; k++) {
    const x = 20 + rnd() * 88, y = 20 + rnd() * 88, r = 13 + rnd() * 10, a = rnd() * 6.3, v = 0.75 + rnd() * 0.5;
    g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = `rgb(${Math.round(52 * v)},${Math.round(70 * v)},${Math.round(36 * v)})`;
    g.beginPath(); g.moveTo(0, r); g.bezierCurveTo(-r * 1.2, r * 0.1, -r * 0.6, -r * 1.0, 0, -r * 0.45); g.bezierCurveTo(r * 0.6, -r * 1.0, r * 1.2, r * 0.1, 0, r); g.fill();
    g.strokeStyle = 'rgba(25,32,18,0.5)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, r * 0.9); g.lineTo(0, -r * 0.4); g.stroke(); g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** 灌木贴图：透明底上一团密密的小叶和细枝，边缘参差 */
function shrubTexture(): THREE.CanvasTexture {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!; sd = 191;
  g.strokeStyle = 'rgba(58,48,36,0.9)'; g.lineWidth = 2;
  for (let k = 0; k < 14; k++) { const x0 = S / 2 + (rnd() - 0.5) * 40; g.beginPath(); g.moveTo(x0, S); g.lineTo(x0 + (rnd() - 0.5) * 200, 30 + rnd() * 120); g.stroke(); }
  for (let k = 0; k < 1300; k++) {
    const a = rnd() * Math.PI, rr = Math.sqrt(rnd()), x = S / 2 + Math.cos(a) * rr * S * 0.47 * (rnd() < 0.5 ? -1 : 1), y = S - Math.sin(a) * rr * S * 0.9 - 6;
    const v = 0.6 + rnd() * 0.6, dry = rnd() < 0.25;
    g.fillStyle = dry ? `rgba(${Math.round(120 * v)},${Math.round(106 * v)},${Math.round(64 * v)},0.95)` : `rgba(${Math.round(56 * v)},${Math.round(72 * v)},${Math.round(38 * v)},0.95)`;
    g.beginPath(); g.ellipse(x, y, 3 + rnd() * 4, 1.6 + rnd() * 2, rnd() * 3, 0, 7); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** 细竹、高草贴图：透明底上一丛细长的竹叶和草叶 */
function reedTexture(): THREE.CanvasTexture {
  const W = 128, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!; sd = 233;
  for (let k = 0; k < 40; k++) {
    const x0 = W / 2 + (rnd() - 0.5) * 50, top = 10 + rnd() * 120, bend = (rnd() - 0.5) * 70, v = 0.65 + rnd() * 0.5, dry = rnd() < 0.35;
    g.strokeStyle = dry ? `rgba(${Math.round(150 * v)},${Math.round(136 * v)},${Math.round(86 * v)},0.95)` : `rgba(${Math.round(66 * v)},${Math.round(86 * v)},${Math.round(44 * v)},0.95)`;
    g.lineWidth = 1.5 + rnd() * 1.6; g.beginPath(); g.moveTo(x0, H); g.quadraticCurveTo(x0 + bend * 0.3, (H + top) / 2, x0 + bend, top); g.stroke();
    if (rnd() < 0.3) for (let j = 0, yy = top + 10 + rnd() * 30; j < 3 && yy < H - 40; j++, yy += 25 + rnd() * 40) { const xx = x0 + bend * (1 - (yy - top) / (H - top)) * 0.9, sx = rnd() < 0.5 ? -1 : 1; g.lineWidth = 2 + rnd() * 1.5; g.beginPath(); g.moveTo(xx, yy); g.quadraticCurveTo(xx + sx * 8, yy + 2, xx + sx * (12 + rnd() * 14), yy + 10 + rnd() * 14); g.stroke(); } // 细竹的竹叶
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** 荒坡地面：落叶、枯草、土，边缘透明（画布画，不逐像素算） */
function wildGroundTexture(R: number): THREE.CanvasTexture {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!; sd = 517;
  g.fillStyle = '#4f5034'; g.fillRect(0, 0, S, S);
  for (let k = 0; k < 160; k++) { const x = rnd() * S, y = rnd() * S, r = 12 + rnd() * 50, gr = g.createRadialGradient(x, y, 0, x, y, r), pick = rnd(); const col = pick < 0.4 ? '74,66,42' : pick < 0.75 ? '54,64,34' : pick < 0.9 ? '96,84,56' : '40,36,26'; gr.addColorStop(0, `rgba(${col},0.55)`); gr.addColorStop(1, `rgba(${col},0)`); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
  for (let k = 0; k < 2600; k++) { const x = rnd() * S, y = rnd() * S, v = 0.6 + rnd() * 0.7; g.fillStyle = rnd() < 0.5 ? `rgba(${Math.round(128 * v)},${Math.round(98 * v)},${Math.round(58 * v)},0.6)` : `rgba(${Math.round(70 * v)},${Math.round(60 * v)},${Math.round(40 * v)},0.6)`; g.beginPath(); g.ellipse(x, y, 1.5 + rnd() * 2.5, 0.8 + rnd() * 1.2, rnd() * 3, 0, 7); g.fill(); } // 落叶
  for (let k = 0; k < 900; k++) { const x = rnd() * S, y = rnd() * S, a = rnd() * 3.14, l = 3 + rnd() * 8; g.strokeStyle = `rgba(${150 + rnd() * 40},${136 + rnd() * 30},${90 + rnd() * 20},0.45)`; g.lineWidth = 0.8; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); } // 枯草茎
  void R;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; // 平铺，一张 8 米；淡出交给顶点透明度
}

/** 截干老树：直、高，树干上一段段瘤节（截干后萌出的"拳头"），顶上几根细枝、稀疏的叶子 */
function pollardTree(h: number, lean: number, seed: number): { trunk: THREE.BufferGeometry; leafPts: [number, number, number, number][] } {
  sd = seed; const parts: THREE.BufferGeometry[] = [], leafPts: [number, number, number, number][] = [];
  const r0 = 0.32 + rnd() * 0.08, lx = Math.sin(lean), ly = Math.cos(lean), dir = rnd() * 6.28;
  const at = (s: number): [number, number, number] => { const d = s * h; return [Math.cos(dir) * lx * d, ly * d, Math.sin(dir) * lx * d]; };
  const t = new THREE.CylinderGeometry(r0 * 0.6, r0, h, 9, 10, true).translate(0, h / 2, 0), p = t.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const y = p.getY(i), a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + 0.08 * Math.sin(a * 3 + y * 1.3) + 0.06 * Math.sin(y * 4.1); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
  t.rotateZ(-lean).rotateY(-dir); parts.push(t.toNonIndexed());
  for (const s of [0.42, 0.62, 0.8, 0.96]) { // 截干的"拳头"：每一截干处几个鼓包
    const n = 2 + Math.floor(rnd() * 3), [cx, cy, cz] = at(s), rr = r0 * (1 - 0.4 * s);
    for (let k = 0; k < n; k++) { const a = rnd() * 6.28, q = stoneLump(rr * (0.55 + rnd() * 0.4), rr * (0.7 + rnd() * 0.5), rr * (0.55 + rnd() * 0.4), seed * 7 + k + Math.round(s * 100), 1); q.translate(cx + Math.cos(a) * rr * 0.75, cy, cz + Math.sin(a) * rr * 0.75); parts.push(q.toNonIndexed()); }
    // 从拳头上萌出的细枝
    const nb = s > 0.7 ? 3 + Math.floor(rnd() * 3) : Math.floor(rnd() * 2);
    for (let k = 0; k < nb; k++) {
      const len = (s > 0.9 ? 2.8 : 1.6) + rnd() * 2, a = rnd() * 6.28, up = 0.35 + rnd() * 0.8, br = new THREE.CylinderGeometry(0.025, 0.06, len, 5).translate(0, len / 2, 0);
      br.rotateZ(-(Math.PI / 2 - up)).rotateY(-a).translate(cx, cy, cz); parts.push(br.toNonIndexed());
      const ex = cx + Math.cos(a) * Math.cos(up) * len, ey = cy + Math.sin(up) * len, ez = cz + Math.sin(a) * Math.cos(up) * len;
      leafPts.push([ex, ey, ez, 0.9 + rnd() * 0.8], [(cx + ex) / 2, (cy + ey) / 2 + 0.2, (cz + ez) / 2, 0.6 + rnd() * 0.5]);
    }
  }
  return { trunk: mergeGeometries(parts), leafPts };
}

export function createJiaoshi(o: { ground: (x: number, z: number) => number; foundation?: boolean; label?: (t: string, x: number, y: number, z: number) => void }): THREE.Group {
  const grp = new THREE.Group(); grp.name = '蕉石鸣琴';
  const G = o.ground, FD = !!o.foundation, L = o.label ?? (() => {});
  const rock = new THREE.MeshStandardMaterial({ color: '#4a463e', roughness: 0.97, flatShading: true }); rock.userData.envScale = 0.3;
  const slab = new THREE.MeshStandardMaterial({ map: stoneSlabTexture(29), color: '#7c7870', roughness: 0.95 }); slab.userData.envScale = 0.4;
  const rockParts: THREE.BufferGeometry[] = [], slabParts: THREE.BufferGeometry[] = []; /* 12-14 帧率：同材质的石头并成一块、磴道和八角台并成一块，少几次绘制 */
  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, name: string) => { const m = new THREE.Mesh(geo, mat); m.name = name; m.castShadow = true; m.receiveShadow = true; grp.add(m); return m; };
  const W = JS.wall, S = JS.screen, B = JS.bed;
  const ivyPts: [THREE.Vector3, THREE.Vector3, number][] = []; // 位置、法线、大小

  // ---- 石壁：几块压扁的大石连成一道，面朝北，高约 3.3 米；下半截埋进坡里 ----
  {
    const parts: THREE.BufferGeometry[] = [], n = 7;
    for (let k = 0; k < n; k++) {
      const x = W.x0 + (k + 0.5) * (W.x1 - W.x0) / n, z = W.z, base = Math.min(G(x - 1.5, z), G(x + 1.5, z), G(x, z - 1)), hh = W.h * (0.85 + 0.3 * ((k * 37) % 10) / 10);
      const g = stoneLump((W.x1 - W.x0) / n * 0.95, hh * 0.62, 1.2 + (k % 3) * 0.3, 401 + k); g.rotateZ((k % 2 ? 1 : -1) * 0.12).translate(x, base + hh * 0.38, z + 0.3 * Math.sin(k * 2.1)); parts.push(g); /* 几块挤在一起、互相咬进去，读成一道连着的石壁 */
    }
    const wall = mergeGeometries(parts); rockParts.push(wall);
    // 藤：壁面、壁顶
    const p = wall.getAttribute('position'), nn = wall.getAttribute('normal'); sd = 911;
    for (let i = 0; i < p.count; i += 3) { const y = p.getY(i) - G(p.getX(i), p.getZ(i)); if (y < 0.3 || rnd() > 0.55) continue; const nv = new THREE.Vector3(nn.getX(i), nn.getY(i), nn.getZ(i)); ivyPts.push([new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i)).addScaledVector(nv, 0.05), nv, 0.32 + rnd() * 0.2]); }
    L('石壁（高丈许）', (W.x0 + W.x1) / 2, G(-3, W.z) + 5.5, W.z);
  }
  // ---- 蕉屏：壁前卓立一块，高窄、上头略宽略弯，像一片芭蕉叶；往东北微斜（照片：立石顶上垂下一大片藤） ----
  {
    const g = stoneLump(S.w / 2, S.h / 2, S.t / 2, 433, 3), p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) { const y = p.getY(i) / (S.h / 2); p.setX(i, p.getX(i) * (0.8 + 0.3 * (y + 1) / 2)); p.setZ(i, p.getZ(i) - 0.25 * y * y); } // 上宽下窄、叶面往后弯
    g.computeVertexNormals();
    const base = G(S.x, S.z) - 0.5; g.rotateZ(-0.07).rotateX(-0.05).translate(S.x, base + S.h / 2, S.z);
    rockParts.push(g);
    const q = g.getAttribute('position'), nn = g.getAttribute('normal'); sd = 919;
    for (let i = 0; i < q.count; i += 2) { const y = (q.getY(i) - base) / S.h; if (y < 0.35 + rnd() * 0.25) continue; const nv = new THREE.Vector3(nn.getX(i), nn.getY(i), nn.getZ(i)); ivyPts.push([new THREE.Vector3(q.getX(i), q.getY(i), q.getZ(i)).addScaledVector(nv, 0.03), nv, 0.2 + rnd() * 0.12]); }
    // 顶上垂下来的藤帘：一串串从顶上往下挂，每一片叶子都用射线找到石面，贴着石面往外 5–25 厘米（原来挂在一个平面上，侧面看和石头分开，像一张纸）
    { const scr = new THREE.Mesh(g), rc = new THREE.Raycaster(), o3 = new THREE.Vector3(), d3 = new THREE.Vector3(), nm = new THREE.Vector3();
      for (let k = 0; k < 34; k++) {
        const a = -Math.PI / 2 + (rnd() - 0.5) * 2.6 + (rnd() < 0.25 ? Math.PI : 0), len = 1.4 + rnd() * 2.8; /* 多数挂在北面（朝磴道），一些在两侧和背面 */
        for (let t = 0.05; t < len; t += 0.15) {
          const y = base + S.h - t; o3.set(S.x + Math.cos(a) * 4, y, S.z + Math.sin(a) * 4); d3.set(-Math.cos(a), 0, -Math.sin(a)); rc.set(o3, d3);
          const hit = rc.intersectObject(scr, false)[0]; if (!hit) continue;
          nm.copy(hit.face!.normal); const off = 0.02 + 0.04 * rnd(); /* 贴着石面 2–6 厘米，叶片小，到轮廓也不翘出去 */
          ivyPts.push([hit.point.clone().addScaledVector(nm, off), nm.clone(), 0.18 + rnd() * 0.12]);
        }
      } }
    L('蕉屏', S.x, base + S.h + 1.6, S.z);
  }
  // ---- 屏内石床、石几（"屏以內。支石牀石几"；照片前景一块平放的石头）[推测] ----
  {
    const bedY = G(B.x, B.z), g1 = stoneLump(1.1, 0.28, 0.6, 451, 1); g1.translate(B.x, bedY + 0.22, B.z);
    const g2 = stoneLump(0.45, 0.25, 0.4, 452, 1); g2.translate(B.x + 1.9, G(B.x + 1.9, B.z - 0.4) + 0.3, B.z - 0.4);
    const legs = [stoneLump(0.3, 0.25, 0.3, 453, 1).translate(B.x - 0.7, bedY - 0.05, B.z), stoneLump(0.3, 0.25, 0.3, 454, 1).translate(B.x + 0.7, bedY - 0.05, B.z)];
    rockParts.push(mergeGeometries([g1, g2, ...legs]));
    L('石床、石几 [推测]', B.x + 1, bedY + 2.2, B.z);
  }
  // ---- 磴道：一级级条石，从地面砌起；残缺（缺级、歪斜、沉陷）[推测] ----
  {
    const parts: THREE.BufferGeometry[] = []; sd = 461;
    const pts = JS.steps;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1], len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 0.55)), ang = Math.atan2(bx - ax, bz - az);
      for (let k = 0; k < n; k++) {
        if (rnd() < 0.18) continue; // 缺级
        const t = (k + 0.5) / n, x = ax + (bx - ax) * t + (rnd() - 0.5) * 0.15, z = az + (bz - az) * t, y = G(x, z), lo = Math.min(G(x - 0.7, z - 0.7), G(x + 0.7, z + 0.7), y) - 0.25, sink = rnd() * 0.08;
        const w = 1.3 + (rnd() - 0.5) * 0.4, top = y + 0.1 - sink, h = top - lo;
        const g = new THREE.BoxGeometry(w, h, 0.5).rotateZ((rnd() - 0.5) * 0.06).rotateY(ang + (rnd() - 0.5) * 0.12).translate(x, top - h / 2, z);
        parts.push(meterUV(g.toNonIndexed(), 2));
      }
    }
    slabParts.push(mergeGeometries(parts));
    L('磴道（残）[推测]', -14, G(-14, -8) + 3.5, -8);
  }
  if (!FD) {
    // ---- 截干老树 ----
    const bark = barkMaterial(), leafMat = createLeafMaterial('#9fae7c', ivyTexture()), trunks: THREE.BufferGeometry[] = [], leafAt: [number, number, number, number][] = [];
    JS.trees.forEach(([x, z, h, lean], i) => {
      const { trunk, leafPts } = pollardTree(h, lean, 601 + i * 13), y = G(x, z) - 0.3;
      trunks.push(trunk.translate(x, y, z)); for (const [a, b, c, s] of leafPts) leafAt.push([a + x, b + y, c + z, s]);
      // 树干上爬藤
      sd = 700 + i; for (let k = 0; k < 40; k++) { const s = rnd() * 0.55 * h, a = rnd() * 6.28, dx = Math.sin(lean) * s; ivyPts.push([new THREE.Vector3(x + Math.cos(a) * 0.36 + dx * 0.0, y + s, z + Math.sin(a) * 0.36), new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), 0.3 + rnd() * 0.15]); }
    });
    mesh(mergeGeometries(trunks), bark, '截干老树');
    // 稀疏的叶团：小卡片
    { const geo = new THREE.PlaneGeometry(1, 1), im = new THREE.InstancedMesh(geo, leafMat, leafAt.length * 6), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(); let n = 0; sd = 811;
      for (const [x, y, z, s] of leafAt) for (let k = 0; k < 6; k++) { e.set(rnd() * 6.28, rnd() * 6.28, 0); q.setFromEuler(e); m4.compose(new THREE.Vector3(x + (rnd() - 0.5) * s * 1.6, y + (rnd() - 0.5) * s, z + (rnd() - 0.5) * s * 1.6), q, new THREE.Vector3(s, s, s)); im.setMatrixAt(n++, m4); }
      im.count = n; im.name = '老树叶'; grp.add(im); } /* 不投影（帧率） */
    // ---- 藤：小叶卡片贴着石面、树干 ----
    { const mat = createLeafMaterial('#9aa585', ivyTexture()); mat.side = THREE.DoubleSide;
      const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, ivyPts.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), z = new THREE.Vector3(0, 0, 1), spin = new THREE.Quaternion(); sd = 821;
      ivyPts.forEach(([p, nv, s], i) => { q.setFromUnitVectors(z, nv.clone().normalize()); spin.setFromAxisAngle(z, rnd() * 6.28); q.multiply(spin); m4.compose(p, q, new THREE.Vector3(s, s, s)); im.setMatrixAt(i, m4); });
      im.name = '藤'; grp.add(im); } /* 贴在石面上，投影看不出，不投影（帧率：几千片卡片进阴影图） */
    // ---- 灌木、细竹、高草：交叉卡片，长满坡上；磴道两边 1 米、屏内留空 ----
    {
      const cross = (n: number) => { const parts: THREE.BufferGeometry[] = []; for (let k = 0; k < n; k++) parts.push(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0).rotateY((k / n) * Math.PI)); const g = mergeGeometries(parts), nn = g.getAttribute('normal'); for (let i = 0; i < nn.count; i++) nn.setXYZ(i, 0, 1, 0); return g; }; /* 法线朝上（同 weeds.ts），卡片不会一面亮一面黑 */
      const near = (pts: [number, number][], x: number, z: number) => { let d = Infinity; for (let i = 0; i < pts.length - 1; i++) { const [ax, az] = pts[i], [bx, bz] = pts[i + 1], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); d = Math.min(d, Math.hypot(x - ax - dx * t, z - az - dz * t)); } return d; };
      const free = (x: number, z: number) => (Math.hypot(x, z) < JS.wildR || Math.hypot(x - JS.octagon.x, z - JS.octagon.z) < 11) && near(JS.steps, x, z) > 1.3 && !(x > B.x - 2 && x < B.x + 3 && z > B.z - 1.4 && z < B.z + 1.4) && Math.hypot(x - JS.pavilion.x, z - JS.pavilion.z) > 4.5 && Math.hypot(x - JS.octagon.x, z - JS.octagon.z) > JS.octagon.r + 2 && G(x, z) > 0.6;
      const scatter = (mat: THREE.Material, n: number, hmin: number, hmax: number, wmul: number, name: string, seed: number) => {
        const im = new THREE.InstancedMesh(cross(2), mat, n), /* 2 片交叉（原 3 片）：近景像素重复绘制少三分之一 */ m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0); let c = 0; sd = seed;
        for (let k = 0; k < n * 3 && c < n; k++) { const oct = rnd() < 0.15, R0 = oct ? 11 : JS.wildR, r = R0 * Math.sqrt(rnd()), a = rnd() * 6.28, x = (oct ? JS.octagon.x : 0) + Math.cos(a) * r, z = (oct ? JS.octagon.z : 0) + Math.sin(a) * r; if (!free(x, z) || rnd() < Math.max(0, (r / R0 - 0.6) / 0.4)) continue; /* 一成半种在八角亭残台基四周 */ /* 外圈 40% 越往外越稀，和山上的草接上 */ const h = hmin + rnd() * (hmax - hmin); q.setFromAxisAngle(up, rnd() * 6.28); m4.compose(new THREE.Vector3(x, G(x, z) - 0.08, z), q, new THREE.Vector3(h * wmul * (0.8 + rnd() * 0.4), h, h * wmul * (0.8 + rnd() * 0.4))); im.setMatrixAt(c++, m4); }
        im.count = c; im.name = name; grp.add(im);
      };
      const shrubMat = createLeafMaterial('#b4bd98', shrubTexture()); shrubMat.userData.envScale = 0.55; shrubMat.side = THREE.DoubleSide;
      const reedMat = createLeafMaterial('#b8bf98', reedTexture()); reedMat.userData.envScale = 0.55; reedMat.side = THREE.DoubleSide;
      scatter(shrubMat, 700, 0.8, 1.6, 1.5, '灌木', 831); /* 12-14 帧率：1400 → 700 丛（Codex 复测近景掉 20%，查出是交叉卡片植被） */
      scatter(reedMat, 950, 0.9, 2.1, 0.7, '细竹高草', 841); /* 2000 → 950，贴图画密一些补回来 */
      // 石脚一圈矮草，贴着石头长（插进石头 10–30 厘米），石和地接上
      { const im = new THREE.InstancedMesh(cross(2), reedMat, 230), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0); let c = 0; sd = 861;
        for (let k = 0; k < 230; k++) { let x: number, z: number;
          if (k >= 160) { const a = rnd() * 6.28, rr = JS.octagon.r + 0.1 + rnd() * 0.5; x = JS.octagon.x + Math.cos(a) * rr; z = JS.octagon.z + Math.sin(a) * rr; }
          else if (k < 50) { const a = rnd() * 6.28, rr = S.w * 0.35 + rnd() * 0.5; x = S.x + Math.cos(a) * rr; z = S.z + Math.sin(a) * (S.t * 0.4 + rnd() * 0.4); }
          else { x = W.x0 + rnd() * (W.x1 - W.x0); z = W.z + (rnd() < 0.7 ? -1 : 1) * (0.9 + rnd() * 0.6); }
          const h = 0.5 + rnd() * 0.7; q.setFromAxisAngle(up, rnd() * 6.28); m4.compose(new THREE.Vector3(x, G(x, z) - 0.1, z), q, new THREE.Vector3(h * 0.9, h, h * 0.9)); im.setMatrixAt(c++, m4); }
        im.count = c; im.name = '石脚草'; grp.add(im); }
      // 几丛真的细竹竿（照片里竹子细而直）
      const culmTex = bambooCulmTexture(); culmTex.wrapS = culmTex.wrapT = THREE.RepeatWrapping;
      const k = bambooCulm(9711, 3.2), culmMat = new THREE.MeshStandardMaterial({ map: culmTex, color: '#9aa483', roughness: 0.7 }), bl = createLeafMaterial('#c9d4b4', reedTexture());
      const spots: [number, number][] = []; sd = 851; for (let j = 0; j < 60 && spots.length < 20; /* 34 → 20 丛（帧率） */ j++) { const cx = (rnd() - 0.5) * 40, cz = (rnd() - 0.5) * 40; if (free(cx, cz)) spots.push([cx, cz]); }
      for (const [geo, mat] of [[k.culm, culmMat], [k.leaves, bl]] as const) { const im = new THREE.InstancedMesh(geo, mat, spots.length), m4 = new THREE.Matrix4(); spots.forEach(([x, z], i) => { m4.makeRotationY(i * 1.3).setPosition(x, G(x, z) - 0.1, z); im.setMatrixAt(i, m4); }); im.name = '细竹'; grp.add(im); }
    }
  }
  // ---- 磴道口小方亭 [推测]：旧方亭，石台基低边砌高，台阶朝东（湖边小路） ----
  {
    const P = JS.pavilion, half = P.span / 2 + 0.9, hs: number[] = [];
    for (const dx of [-half, 0, half]) for (const dz of [-half, 0, half]) hs.push(G(P.x + dx, P.z + dz));
    const hi = Math.max(...hs), lo = Math.min(...hs), gEast = G(P.x + half + 0.6, P.z), top = hi + 0.3;
    const pav = createStelePavilion({ sides: 4, span: P.span, columnHeight: 2.7, overhang: 0.95, roofHeight: 1.9, baseHeight: top - gEast, steps: !FD, content: 'none' }, lo - 0.4, gEast, { stone: slab.map!, stoneMat: slab });
    pav.position.set(P.x, 0, P.z); pav.name = '磴道口方亭';
    if (FD) pav.children.slice(1).forEach((c) => (c.visible = false));
    pav.traverse((c) => { if ((c as THREE.Mesh).isMesh) { c.castShadow = true; c.receiveShadow = true; } }); grp.add(pav);
    L('磴道口方亭 [推测]', P.x, top + 6, P.z);
  }
  // ---- 八角亭残台基 [推测]：八角石台（坡上，低边石砌高）、八个柱础两截残柱、台边残石栏（缺几段） ----
  {
    const O = JS.octagon, hs: number[] = []; for (let k = 0; k < 8; k++) hs.push(G(O.x + Math.cos(k * Math.PI / 4) * O.r, O.z + Math.sin(k * Math.PI / 4) * O.r));
    const hi = Math.max(...hs, G(O.x, O.z)), lo = Math.min(...hs), top = hi + 0.25, parts: THREE.BufferGeometry[] = [];
    const sh = new THREE.Shape(Array.from({ length: 8 }, (_, k) => new THREE.Vector2(Math.cos(k * Math.PI / 4 + Math.PI / 8) * O.r, -Math.sin(k * Math.PI / 4 + Math.PI / 8) * O.r)));
    const plat = new THREE.ExtrudeGeometry(sh, { depth: top - lo + 0.4, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(O.x, lo - 0.4, O.z);
    parts.push(meterUV(plat.toNonIndexed(), 2));
    sd = 471; const rc = O.r - 1.1;
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 + Math.PI / 8, x = O.x + Math.cos(a) * rc, z = O.z + Math.sin(a) * rc;
      parts.push(meterUV(new THREE.BoxGeometry(0.55, 0.16, 0.55).translate(x, top + 0.08, z).toNonIndexed(), 2));
      if (k === 2 || k === 5) { const h = k === 2 ? 1.3 : 0.6; parts.push(meterUV(new THREE.CylinderGeometry(0.16, 0.18, h, 8).translate(x, top + 0.16 + h / 2, z).toNonIndexed(), 2)); } }
    // 残石栏：台边每一边一段（望柱 + 栏板），东边对磴道开口，另缺一段、一段只剩望柱
    for (let k = 0; k < 8; k++) { if (k === 7 || k === 0 || k === 3) continue; /* 7、0 两段对磴道开口，3 缺一段 */
      const a0 = k * Math.PI / 4 + Math.PI / 8, a1 = a0 + Math.PI / 4, r = O.r - 0.15, x0 = O.x + Math.cos(a0) * r, z0 = O.z + Math.sin(a0) * r, x1 = O.x + Math.cos(a1) * r, z1 = O.z + Math.sin(a1) * r;
      const len = Math.hypot(x1 - x0, z1 - z0), ang = Math.atan2(x1 - x0, z1 - z0);
      parts.push(meterUV(new THREE.BoxGeometry(0.2, 0.95, 0.2).translate(x0, top + 0.47, z0).toNonIndexed(), 2));
      if (k !== 4) parts.push(meterUV(new THREE.BoxGeometry(0.1, 0.5, len - 0.25).rotateY(ang).translate((x0 + x1) / 2, top + 0.35, (z0 + z1) / 2).toNonIndexed(), 2)); }
    slabParts.push(mergeGeometries(parts));
    L('八角亭残台基 [推测]', O.x, top + 3.5, O.z);
  }
  // ---- 荒坡地面：一整块贴地薄地皮（高 5 厘米），贴图 8 米一张平铺；淡出用顶点透明度，蕉石一圈、八角台一圈两个圆取大的（原来两块各自淡出，重叠处出一块亮三角） ----
  {
    const O = JS.octagon, R1 = JS.wildR + 6, R2 = 14, x0 = -R1, x1 = R1, z0 = Math.min(-R1, O.z - R2), z1 = R1, xs = Math.min(x0, O.x - R2), step = 1;
    const nx = Math.round((x1 - xs) / step), nz = Math.round((z1 - z0) / step), pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], al: number[] = [];
    const fade = (d: number, r: number) => { const t = Math.max(0, Math.min(1, (1 - d / r) / 0.45)); return t * t * (3 - 2 * t); };
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = xs + i * step, z = z0 + j * step, a = Math.max(fade(Math.hypot(x, z), R1), fade(Math.hypot(x - O.x, z - O.z), R2)); pos.push(x, G(x, z) + 0.05, z); uv.push(x / 8, -z / 8); col.push(1, 1, 1, a); al.push(a); }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, e = c + 1; if (al[a] + al[b] + al[c] + al[e] === 0) continue; idx.push(a, c, b, b, c, e); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); geo.setIndex(idx); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: wildGroundTexture(0), vertexColors: true, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    m.name = '荒坡地面'; m.receiveShadow = true; m.renderOrder = -1; grp.add(m);
  }
  { const rm = mesh(mergeGeometries(rockParts.map((g) => g.index ? g.toNonIndexed() : g)), rock, '石壁蕉屏'); void rm; const sm = mesh(mergeGeometries(slabParts), slab, '磴道台基'); sm.castShadow = false; }
  grp.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m && m.userData.envScale === undefined) m.userData.envScale = 0.4; }); // 叶、树皮、地皮天光都压一档，不然被天空冲成灰白
  return grp;
}
