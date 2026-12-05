import * as THREE from 'three';
import { tileTexture } from '../generators/pavilion';
import { stoneSlabTexture, stairsGeo, treeAt, meterUV } from './siteKit';

/**
 * 孤云草舍（今新新饭店西楼，北山街 58 号），1912 年南浔刘家（一说刘梯青）建。设计稿 design/guyun.html。
 * 资料：杭州网 2019-10-14「葛岭孤云在凤林梵音逝」（"西楼（前身为孤云草舍）"，配民国明信片《百年新新》）；维基共享资源 Category:Hangzhou The New Hotel 2014-03 西楼一组照片。
 * 用户：这房子没变过——照今天照片做：
 * - 三层灰色水泥拉毛洋楼，正面、两侧三面外廊（1910 年代明信片里东侧也是三层通透券廊）；
 * - 正面：两翼各三个圆券（方柱、券脚线脚）；正中两根大方柱夹一组"小券—大券—小券"，券脚落在成对的科林斯柱上；二、三层券下铸铁花栏杆；
 * - 每层楼板处一道带齿饰的檐带，顶上厚重的齿饰大檐口；
 * - 两根大方柱冲出檐口成小塔，顶上圆球穹顶、红色避雷尖；
 * - 正中檐口上一道浅三角山花（卷草浮雕），后面八角形塔亭，正面一只红框圆窗（牛眼窗），红色八角攒尖顶、顶上铁圈和避雷针；
 * - 屋顶低矮四坡黑瓦，站在路上看不见；后墙、侧面门窗 [推测]。
 * 位置：OSM way 706922783（标的是"新新饭店配楼"，按轮廓位置、尺寸和明信片里三栋楼西→东的次序认定是西楼）。世界坐标（断桥原点，x 东 z 南）。
 */
export const GY = {
  cx: -800.3, cz: 304.8, // 轮廓中心
  ang: 0.504, // 正面法向 (0.483, 0.876)，朝南偏东对湖
  W: 19.8, D: 17.4, V: 2.6, // 面阔、进深、外廊深
  H: [4.4, 4.2, 4.2], // 三层层高
};

/** 设计地面：楼和门前整平到门前路面高，四周 18 米缓缓接回原地形（同抱青别墅：不砌挡土墙、不留陡坎） */
export function guyunGround(Hf: (x: number, z: number) => number): { ground: (x: number, z: number) => number; level: number } {
  const P = GY, cos = Math.cos(P.ang), sin = Math.sin(P.ang);
  const toW = (u: number, v: number): [number, number] => [P.cx + u * cos + v * sin, P.cz - u * sin + v * cos];
  const toL = (x: number, z: number): [number, number] => { const dx = x - P.cx, dz = z - P.cz; return [dx * cos - dz * sin, dx * sin + dz * cos]; };
  const level = Hf(...toW(0, P.D / 2 + 9));
  const u0 = P.W / 2 + 4, v0 = -P.D / 2 - 3, v1 = P.D / 2 + 9, sm = THREE.MathUtils.smoothstep, R = 18;
  const ground = (x: number, z: number) => {
    const h = Hf(x, z), [u, v] = toL(x, z);
    const d = Math.hypot(Math.max(0, Math.abs(u) - u0), Math.max(0, v - v1, v0 - v));
    if (d >= R) return h;
    return level + (h - level) * sm(d, 0, R);
  };
  return { ground, level };
}

const rnd = (seed: number) => { let s = seed; return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; }; };

/** 灰色水泥拉毛墙面（略带黄、雨渍），1 张 = 2 米见方 */
function stuccoTexture(seed: number, base: [number, number, number]): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!, r = rnd(seed);
  g.fillStyle = `rgb(${base.join(',')})`; g.fillRect(0, 0, 256, 256);
  for (let k = 0; k < 2600; k++) { const v = (r() - 0.5) * 26; g.fillStyle = `rgba(${base.map((b) => Math.round(b + v)).join(',')},0.5)`; g.fillRect(r() * 256, r() * 256, 2, 2); }
  for (let k = 0; k < 14; k++) { g.fillStyle = `rgba(60,58,52,${0.04 + r() * 0.06})`; g.fillRect(r() * 256, 0, 3 + r() * 10, 256); } // 雨渍
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

/** 铸铁花栏杆（透明底，竖条 + 卷花），1 张 = 一段 1.2 米宽、1 米高 */
function grilleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 256; c.height = 212; const g = c.getContext('2d')!;
  g.strokeStyle = '#1e1f1f'; g.lineCap = 'round';
  g.lineWidth = 7; g.strokeRect(4, 4, 248, 204);
  g.lineWidth = 4;
  for (const x of [64, 128, 192]) { g.beginPath(); g.moveTo(x, 4); g.lineTo(x, 208); g.stroke(); }
  for (const cx of [32, 96, 160, 224]) { // 每格一对对称卷叶
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(cx, 190); g.bezierCurveTo(cx + s * 30, 150, cx + s * 30, 70, cx + s * 4, 40); g.stroke();
      g.beginPath(); g.arc(cx + s * 12, 48, 10, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.arc(cx + s * 16, 150, 9, 0, Math.PI * 2); g.stroke(); }
    g.beginPath(); g.moveTo(cx, 30); g.lineTo(cx, 200); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t;
}

/** 山花卷草浮雕：灰底、浅色卷草，左右对称 */
function pedimentTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d')!, r = rnd(31);
  g.fillStyle = '#a7a194'; g.fillRect(0, 0, 512, 128);
  g.strokeStyle = '#d6d0c2'; g.fillStyle = '#d6d0c2'; g.lineCap = 'round';
  for (let k = 0; k < 26; k++) { const x = 30 + r() * 220, y = 60 + r() * 55, rr = 8 + r() * 14, a = r() * 6;
    for (const xx of [x, 512 - x]) { g.lineWidth = 4; g.beginPath(); g.arc(xx, y, rr, a, a + 4.2); g.stroke(); g.beginPath(); g.ellipse(xx + rr, y, 8, 4, a, 0, 6.3); g.fill(); } }
  g.beginPath(); g.arc(256, 80, 22, 0, 6.3); g.fill(); // 正中团花
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

type Opening = { x0: number; w: number; spring: number };
/** 一段券廊墙：平面形状挖圆券洞，挤出（局部 x 沿墙、y 往上、z 厚度居中）；洞底留 0.06 米 */
function arcadeGeo(len: number, H: number, ops: Opening[], t: number, bot: number): THREE.BufferGeometry {
  const sh = new THREE.Shape(); sh.moveTo(-len / 2, -bot); sh.lineTo(len / 2, -bot); sh.lineTo(len / 2, H); sh.lineTo(-len / 2, H); sh.closePath();
  for (const o of ops) { const r = o.w / 2, h = new THREE.Path(); h.moveTo(o.x0, 0.06); h.lineTo(o.x0 + o.w, 0.06); h.lineTo(o.x0 + o.w, o.spring); h.absarc(o.x0 + r, o.spring, r, 0, Math.PI, false); h.lineTo(o.x0, 0.06); sh.holes.push(h); }
  const g = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false, curveSegments: 14 }); g.translate(0, 0, -t / 2);
  return meterUV(g, 2);
}
/** 半圆环（券圈线脚）：内半径 r、宽 w、厚 t */
function ringGeo(r: number, w: number, t: number): THREE.ExtrudeGeometry {
  const sh = new THREE.Shape(); sh.absarc(0, 0, r + w, 0, Math.PI, false); sh.lineTo(-r, 0); sh.absarc(0, 0, r, Math.PI, 0, true); sh.lineTo(r + w, 0);
  return new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false, curveSegments: 16 });
}
/** 简单四坡顶：底 2hw × 2hd，高 h（四个面） */
function hipGeo(hw: number, hd: number, h: number): THREE.BufferGeometry {
  const rx = Math.max(0, hw - hd), A = [-hw, 0, -hd], B = [hw, 0, -hd], C = [hw, 0, hd], Dd = [-hw, 0, hd], R1 = [-rx, h, 0], R2 = [rx, h, 0];
  const p: number[] = []; const tri = (a: number[], b: number[], c: number[]) => p.push(...a, ...b, ...c);
  tri(Dd, C, R2); tri(Dd, R2, R1); tri(B, A, R1); tri(B, R1, R2); tri(C, B, R2); tri(A, Dd, R1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals();
  const uv: number[] = []; for (let i = 0; i < p.length; i += 3) uv.push((p[i] + p[i + 2]) / 2, p[i + 1] * 1.4 / 2); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

export function createGuyun(G: (x: number, z: number) => number, site?: { level: number }): THREE.Group {
  const root = new THREE.Group(); root.name = '孤云草舍';
  const P = GY, cos = Math.cos(P.ang), sin = Math.sin(P.ang);
  const toW = (u: number, v: number): [number, number] => [P.cx + u * cos + v * sin, P.cz - u * sin + v * cos];
  let lo = 1e9, hi = -1e9;
  for (let u = -P.W / 2 - 1; u <= P.W / 2 + 1; u += 1) for (let v = -P.D / 2 - 1; v <= P.D / 2 + 1; v += 1) { const y = G(...toW(u, v)); lo = Math.min(lo, y); hi = Math.max(hi, y); }
  const floor = (site ? site.level : hi) + 0.45; // 台基 0.45 米，门前三级石阶
  const grp = new THREE.Group(); grp.position.set(P.cx, floor, P.cz); grp.rotation.y = P.ang; root.add(grp);
  const env = { envScale: 0.25 };
  const stucco = new THREE.MeshStandardMaterial({ map: stuccoTexture(3, [170, 154, 126]), roughness: 0.95, userData: env });
  const trimM = new THREE.MeshStandardMaterial({ map: stuccoTexture(8, [152, 137, 112]), roughness: 0.95, userData: env }); // 线脚、檐带：略深
  const inner = new THREE.MeshStandardMaterial({ map: stuccoTexture(5, [176, 162, 136]), roughness: 0.95, userData: env }); // 廊内墙
  const stone = (() => { const t = stoneSlabTexture(23); t.wrapS = t.wrapT = THREE.RepeatWrapping; return new THREE.MeshStandardMaterial({ map: t, color: '#a9a39a', roughness: 0.95, userData: { envScale: 0.2 } }); })();
  const wood = new THREE.MeshStandardMaterial({ color: '#3a2a20', roughness: 0.8, userData: env });
  const glass = new THREE.MeshStandardMaterial({ color: '#2a3134', roughness: 0.3, metalness: 0.1, userData: { envScale: 0.6 } });
  const red = new THREE.MeshStandardMaterial({ color: '#a23a2e', roughness: 0.7, userData: env });
  const grille = new THREE.MeshStandardMaterial({ map: grilleTexture(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.3 });
  const iron = new THREE.MeshStandardMaterial({ color: '#1e1f1f', roughness: 0.6, metalness: 0.3 });
  const tile = new THREE.MeshStandardMaterial({ map: (() => { const t = tileTexture(); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; })(), roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.25, roof: true } });
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, par: THREE.Object3D = grp) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); par.add(o); return o; };
  const W = P.W, D = P.D, V = P.V, [H1, H2, H3] = P.H, HT = H1 + H2 + H3, Y0 = [0, H1, H1 + H2];
  const fz = D / 2 - V, az = D / 2 - 0.25, ax = W / 2 - 0.25; // 廊后墙线、正面券墙中线、侧面券墙中线

  // ---- 正面开间：两翼各三券；正中"小券—大券—小券"（双柱）。x0 都从 -W/2 起算 ----
  const wingOps = (h: number): Opening[] => { const s = h - 1.0 - 0.75, o: Opening[] = []; for (const x0 of [-9.2, -7.1, -5.0]) { o.push({ x0, w: 1.5, spring: s }, { x0: -x0 - 1.5, w: 1.5, spring: s }); } return o; };
  const midOps = (h: number): Opening[] => { const top = h - 0.85, s = top - 0.95; return [{ x0: -2.5, w: 0.85, spring: s }, { x0: -0.95, w: 1.9, spring: s }, { x0: 1.65, w: 0.85, spring: s }]; };
  const sideOps = (h: number): Opening[] => { const ow = (D - 0.5 - 1.4 - 6 * 0.6) / 7, s = h - 1.0 - ow / 2, o: Opening[] = []; for (let i = 0; i < 7; i++) o.push({ x0: -(D - 0.5) / 2 + 0.7 + i * (ow + 0.6), w: ow, spring: s }); return o; };

  // ---- 台基、门前石阶 ----
  { const ph = 0.45 + Math.max(0.6, floor - 0.45 - lo); add(meterUV(new THREE.BoxGeometry(W + 0.7, ph, D + 0.7), 2), stone, 0, -ph / 2, 0); }
  { const st = stairsGeo(3.2, floor + 0.0, floor - 0.47, 0.34, 0.15, 0.4), sm = new THREE.Mesh(meterUV(st.geo, 2), stone); const [sx, sz] = toW(0, D / 2 + 0.35); sm.position.set(sx, 0, sz); sm.rotation.y = P.ang; root.add(sm); }

  // ---- 三层券廊墙：正面（全宽）、两侧（从后墙到正面券墙里 10 厘米）；侧墙上下错开顶面 7 厘米 ----
  for (let f = 0; f < 3; f++) {
    const y0 = Y0[f], h = P.H[f];
    add(arcadeGeo(W + 0.12, h, [...wingOps(h), ...midOps(h)], 0.5, f ? 0 : 0.12), stucco, 0, y0, az);
    for (const sx of [-1, 1]) { const sg = arcadeGeo(D - 0.5 + 0.1 - 0.02 - (f === 1 ? 0.12 : 0), h - 0.07, sideOps(h), f === 1 ? 0.44 : 0.5, f ? 0.1 : 0.14); /* 上下层搭接 3 厘米：二层墙薄 6 厘米、两头各短 6 厘米，免得内外皮、端头同面 */ const m = add(sg, stucco, sx * ax, y0, -0.25 + 0.04); m.rotation.y = sx * Math.PI / 2; }
    // 券圈线脚
    for (const o of [...wingOps(h), ...midOps(h)]) { const r = new THREE.Mesh(ringGeo(o.w / 2, 0.12, 0.06), trimM); r.position.set(o.x0 + o.w / 2, y0 + o.spring, D / 2); grp.add(r); }
    for (const sx of [-1, 1]) for (const o of sideOps(h)) { const r = new THREE.Mesh(ringGeo(o.w / 2, 0.12, 0.06), trimM); r.rotation.y = sx * Math.PI / 2; const zc = -(o.x0 + o.w / 2) * sx; r.position.set(sx * (W / 2 + 0.01), y0 + o.spring, sx > 0 ? -(o.x0 + o.w / 2) - 0.21 : (o.x0 + o.w / 2) - 0.21); void zc; grp.add(r); }
    // 两翼方柱券脚线脚（券脚高度一圈）
    const s = h - 1.75;
    for (const px of [-9.55, -7.4, -5.3, 5.3, 7.4, 9.55]) add(new THREE.BoxGeometry(px === -9.55 || px === 9.55 ? 0.72 : 0.72, 0.16, 0.62), trimM, px + (px === -9.55 ? 0.03 : px === 9.55 ? -0.03 : 0), y0 + s - 0.08, az + 0.03);
    // 正中双柱（贴在墙面前，科林斯柱头、方柱础）
    const sm = h - 0.85 - 0.95;
    for (const cx0 of [-1.3, 1.3]) for (const dx of [-0.18, 0.18]) {
      const x = cx0 + dx;
      const c0 = (f ? 1.15 : 0.6) - 0.06; add(new THREE.CylinderGeometry(0.13, 0.14, sm - c0 - 0.1, 14), stucco, x, y0 + c0 + (sm - c0 - 0.1) / 2, D / 2 + 0.02); /* 柱脚插进柱座 6 厘米、柱顶插进柱头 */
      add(new THREE.CylinderGeometry(0.175, 0.13, 0.3, 14), trimM, x, y0 + sm - 0.15, D / 2 + 0.02 + (dx > 0 ? 0.0 : 0.0)); // 柱头（喇叭形）
    }
    for (const cx0 of [-1.3, 1.3]) { add(new THREE.BoxGeometry(0.84, f ? 1.15 : 0.6, 0.7), trimM, cx0, y0 + (f ? 1.15 : 0.6) / 2, az + 0.06); add(new THREE.BoxGeometry(0.9, 0.12, 0.74), trimM, cx0, y0 + sm + 0.06, az + 0.08); /* 后面比券墙背面缩进 4 厘米 */ } // 柱座、柱顶垫块
    // 铸铁花栏杆：二、三层所有券洞（双柱段除外）
    if (f) {
      const rail = (len: number, x: number, z: number, ry: number) => { const pl = new THREE.PlaneGeometry(len, 1.0); const uv = pl.getAttribute('uv') as THREE.BufferAttribute; for (let k = 0; k < uv.count; k++) uv.setX(k, uv.getX(k) * len / 1.2); const m = add(pl, grille, x, y0 + 0.56, z); m.rotation.y = ry; const tr = add(new THREE.BoxGeometry(len, 0.06, 0.08), iron, x, y0 + 1.09, z); tr.rotation.y = ry; };
      for (const o of [...wingOps(h), ...midOps(h)]) rail(o.w - 0.02, o.x0 + o.w / 2, az - 0.05, 0);
      for (const sx of [-1, 1]) for (const o of sideOps(h)) rail(o.w - 0.02, sx * (ax - 0.05), -0.25 + 0.04 - sx * sx * (o.x0 + o.w / 2) * sx, Math.PI / 2);
    }
    // 楼板（廊内）
    if (f) { add(meterUV(new THREE.BoxGeometry(W - 0.9, 0.3, V - 0.4), 2), stone, 0, y0 - 0.16, (fz + az) / 2 + 0.02); for (const sx of [-1, 1]) add(meterUV(new THREE.BoxGeometry(V - 0.4, 0.3, 14.74), 2), stone, sx * (W / 2 - V / 2 - 0.02), y0 - 0.17, -1.07); }
    // 檐带（每层顶）：正面、两侧
    const by = y0 + h;
    add(new THREE.BoxGeometry(W + 0.36, 0.5, 0.2), trimM, 0, by - 0.1, D / 2 + 0.1);
    for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.2, 0.42, D + 0.3), trimM, sx * (W / 2 + 0.1), by - 0.14, 0.0);
  }
  // ---- 廊后墙（门窗）、后墙 ----
  add(new THREE.BoxGeometry(W - 2 * V + 0.2, HT + 0.1, 0.3), inner, 0, (HT + 0.1) / 2 - 0.05, fz);
  for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.3, HT + 0.04, fz + 0.1 + D / 2 - 0.3), inner, sx * (W / 2 - V), (HT + 0.04) / 2 - 0.02, (fz + 0.1 - D / 2 + 0.3) / 2);
  add(meterUV(new THREE.BoxGeometry(W - 1.0, HT + 0.16, 0.4), 2), stucco, 0, (HT + 0.16) / 2 - 0.08, -D / 2 + 0.2); // 两头顶到侧墙内皮
  const door = (x: number, y: number, z: number, ry: number, w: number, h: number) => {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; grp.add(g);
    add(new THREE.BoxGeometry(w, h, 0.02), glass, 0, h / 2, 0.07, g);
    for (const fx of [-w / 2, 0, w / 2]) add(new THREE.BoxGeometry(0.08, h + 0.06, 0.05), wood, fx, h / 2, 0.14, g);
    for (const fy of [0, h * 0.72, h]) add(new THREE.BoxGeometry(w, 0.07, 0.05), wood, 0, fy, 0.22, g);
  };
  for (let f = 0; f < 3; f++) {
    const y0 = Y0[f] + 0.05, h = P.H[f];
    for (const o of [...wingOps(h), ...midOps(h)]) door(o.x0 + o.w / 2, y0, fz + 0.15, 0, Math.min(1.2, o.w * 0.7), h * 0.62);
    for (const sx of [-1, 1]) for (const [i, o] of sideOps(h).entries()) if (i % 2 === 1 && -(o.x0 + o.w / 2) * sx < fz - 1) door(sx * (W / 2 - V + 0.15), y0, -0.25 + 0.04 - (o.x0 + o.w / 2) * (sx > 0 ? 1 : -1) * -1 * -1, sx * Math.PI / 2, 1.0, h * 0.62);
    for (const x of [-7.4, -3.7, 0, 3.7, 7.4]) door(x, y0 + 0.9, -D / 2, Math.PI, 1.1, h * 0.45); // 后墙窗 [推测]
  }
  // ---- 大檐口：三层叠出，中间一排齿饰 ----
  add(new THREE.BoxGeometry(W + 0.46, 0.32, D + 0.46), trimM, 0, HT + 0.12, 0);
  add(new THREE.BoxGeometry(W + 0.66, 0.22, D + 0.66), stucco, 0, HT + 0.39, 0);
  add(new THREE.BoxGeometry(W + 1.0, 0.3, D + 1.0), trimM, 0, HT + 0.65, 0);
  { // 齿饰（实例化小方块，绕一圈）
    const pts: [number, number, number][] = [];
    for (let x = -W / 2 - 0.25; x <= W / 2 + 0.25; x += 0.18) { pts.push([x, D / 2 + 0.38, 0]); pts.push([x, -D / 2 - 0.38, 0]); }
    for (let z = -D / 2 - 0.1; z <= D / 2 + 0.1; z += 0.18) { pts.push([W / 2 + 0.38, z, 1]); pts.push([-W / 2 - 0.38, z, 1]); }
    for (let f = 0; f < 3; f++) for (let x = -W / 2 - 0.1; x <= W / 2 + 0.1; x += 0.18) pts.push([x, D / 2 + 0.23, 2 + f]);
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(0.08, 0.1, 0.1), trimM, pts.length), m4 = new THREE.Matrix4();
    pts.forEach(([a, b, k], i) => { const y = k < 2 ? HT + 0.43 : Y0[k - 2] + P.H[k - 2] - 0.42; m4.makeTranslation(k === 1 ? a : a, y, k === 1 ? b : b); if (k === 1) m4.makeTranslation(a, y, b); im.setMatrixAt(i, k === 1 ? new THREE.Matrix4().makeTranslation(a, y, b) : new THREE.Matrix4().makeTranslation(a, y, b)); });
    grp.add(im);
  }
  // ---- 屋顶：低矮四坡黑瓦；后面两座烟囱 ----
  add(hipGeo(W / 2 + 0.3, D / 2 + 0.3, 2.4), tile, 0, HT + 0.8, 0);
  for (const sx of [-1, 1]) { add(meterUV(new THREE.BoxGeometry(0.8, 2.6, 0.8), 2), stucco, sx * 6.2, HT + 2.2, -4.8); add(new THREE.BoxGeometry(1.0, 0.18, 1.0), trimM, sx * 6.2, HT + 3.55, -4.8); }
  // ---- 两根大方柱：通高、冲出檐口成小塔，圆球穹顶 + 红色避雷尖 ----
  for (const sx of [-1, 1]) {
    const x = sx * 3.0;
    add(meterUV(new THREE.BoxGeometry(0.9, HT + 0.9, 0.9), 2), stucco, x, (HT + 0.9) / 2, D / 2 - 0.15); /* 比墙垛窄 10 厘米，侧面不和券洞侧面同面 */
    for (let f = 0; f < 3; f++) add(new THREE.BoxGeometry(1.16, 0.3, 1.06), trimM, x, Y0[f] + P.H[f] - 0.05, D / 2 - 0.13); // 每层一道线脚
    add(new THREE.BoxGeometry(1.24, 0.34, 1.14), trimM, x, HT + 0.97, D / 2 - 0.15); // 檐口高的大线脚
    add(new THREE.CylinderGeometry(0.4, 0.44, 1.6, 16), stucco, x, HT + 1.94, D / 2 - 0.15); // 塔身
    add(new THREE.CylinderGeometry(0.52, 0.52, 0.18, 16), trimM, x, HT + 2.83, D / 2 - 0.15);
    add(new THREE.SphereGeometry(0.42, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), stucco, x, HT + 2.92, D / 2 - 0.15); // 圆球穹顶
    add(new THREE.ConeGeometry(0.035, 1.1, 6), red, x, HT + 3.85, D / 2 - 0.15); // 避雷尖
  }
  // ---- 山花：两塔之间一道浅三角，卷草浮雕 ----
  { const sh = new THREE.Shape(); sh.moveTo(-2.62, 0); sh.lineTo(2.62, 0); sh.lineTo(0, 0.95); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.4, bevelEnabled: false }); const uv = g.getAttribute('uv') as THREE.BufferAttribute, pos = g.getAttribute('position') as THREE.BufferAttribute;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, (pos.getX(k) + 2.62) / 5.24, pos.getY(k) / 0.95 * 0.75);
    add(g, new THREE.MeshStandardMaterial({ map: pedimentTexture(), roughness: 0.95, userData: env }), 0, HT + 0.8, D / 2 - 0.3 - 0.4 + 0.33);
    const cap = new THREE.Shape(); cap.moveTo(-2.75, 0); cap.lineTo(0, 1.04); cap.lineTo(2.75, 0); cap.lineTo(2.55, 0); cap.lineTo(0, 0.86); cap.lineTo(-2.55, 0); cap.closePath(); // 山花压顶线脚
    add(new THREE.ExtrudeGeometry(cap, { depth: 0.5, bevelEnabled: false }), trimM, 0, HT + 0.8, D / 2 - 0.3 - 0.4 + 0.27); }
  // ---- 八角塔亭：鼓座、牛眼窗、红色八角攒尖、铁圈和避雷针 ----
  { const tz = D / 2 - 2.6, r = 1.9, y0 = HT + 0.6;
    add(new THREE.CylinderGeometry(r, r, 2.5, 8, 1, false, Math.PI / 8), stucco, 0, y0 + 1.25, tz);
    add(new THREE.CylinderGeometry(r + 0.14, r + 0.14, 0.24, 8, 1, false, Math.PI / 8), trimM, 0, y0 + 2.58, tz);
    add(new THREE.ConeGeometry(r + 0.3, 1.5, 8, 1, false, Math.PI / 8), red, 0, y0 + 3.45, tz);
    const ring = add(new THREE.TorusGeometry(0.22, 0.025, 6, 16), iron, 0, y0 + 4.25, tz); ring.rotation.x = Math.PI / 2;
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; add(new THREE.BoxGeometry(0.02, 0.22, 0.02), iron, Math.cos(a) * 0.22, y0 + 4.15, tz + Math.sin(a) * 0.22); }
    add(new THREE.CylinderGeometry(0.03, 0.03, 1.4, 6), red, 0, y0 + 4.7, tz);
    const fd = r * Math.cos(Math.PI / 8); // 正面那一面到中心的距离
    const ox = add(new THREE.TorusGeometry(0.34, 0.07, 8, 24), red, 0, y0 + 1.45, tz + fd + 0.03); void ox;
    add(new THREE.CircleGeometry(0.3, 20), glass, 0, y0 + 1.45, tz + fd + 0.02);
    add(new THREE.BoxGeometry(0.6, 0.04, 0.04), red, 0, y0 + 1.45, tz + fd + 0.09); add(new THREE.BoxGeometry(0.04, 0.6, 0.04), red, 0, y0 + 1.45, tz + fd + 0.15);
    const sur = add(new THREE.TorusGeometry(0.48, 0.05, 8, 24), trimM, 0, y0 + 1.45, tz + fd + 0.02); void sur; }
  // ---- 树（12-05 用户：不要太对称）：门前东边一棵、西边偏前一棵悬铃木，西侧一棵樟树，屋后东北一棵 ----
  for (const [u, v, kind] of [[-14.5, D / 2 + 8.5, 'tall'], [10.8, D / 2 + 4.2, 'tall'], [-15.5, -3.5, 'broad'], [9, -14.5, 'big']] as const) { const [x, z] = toW(u, v); root.add(treeAt(kind, Math.round(u * 5 + v), 1, x, z, G(x, z))); }
  root.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  root.userData.kind = '房屋';
  return root;
}
