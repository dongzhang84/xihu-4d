import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createGableHouse } from '../generators/gableHouse';
import { createCorridor } from '../generators/corridor';
import { createStelePavilion } from '../generators/pavilion';
import { tileTexture } from '../generators/pavilion';
import { latticeTexture } from '../generators/hall';
import { agedWallTexture, wallUV } from '../generators/gardenWall';
import { meterUV, stoneSlabTexture, treeAt } from './siteKit';
import { pavedRibbon, sideBrickTexture } from '../generators/paving';
import { xilingStone } from './xiling';

/**
 * 胡庆余堂（约 1915）设计稿 1（2026-12-05，用户："开始建模"）。调研 docs/research/胡庆余堂.md。
 *
 * 位置：大井巷 95 号，河坊街南侧、吴山北麓。范围按 OSM 今天的轮廓（东大井巷、北河坊街、西小井巷、南安荣巷），约 97 × 44 米。
 * 局部坐标：原点东北角（世界 1677, 2058），局部 +x 朝东（沿北墙，略偏北 6°）、+z 朝南；组转 HQ_ROT。整座在 x −97..0、z 0..44。
 *
 * 照片依据（pictures/胡庆余堂/，Commons 现状照片）：
 * - 东面大井巷石库门楼：整面青石斜方块（菱形）贴面，两头石柱、顶上一道檐口和一排小格，"慶餘堂"金字黑底大匾，石框门洞（c49、c00、c23、c37）。
 * - 北面河坊街白封火墙，黑色大字"胡慶餘堂"，从右往左写、居中（12-06 用户：墙上几个字要从右向左写；又说不要"國藥號"三个字；现状照片 c22、馆内模型 c42 是从左往右，按老规矩改），"胡"字左边小字"戊寅年夏月"（戊寅 = 1878）。
 * - 营业大厅：两层木构围着天井，楼上一圈走马廊栏杆，天井上盖玻璃天棚（c02、c26、c27、c45）。今天屋架里的金属件不做（1915 是木构）。
 * - 第二进：两层四合院，深色木格扇、楼上回廊，四面屋顶连成一圈（c30、c31、c35、c44），后面小花园白墙（c29）。
 * - 馆内模型（c42）：四周高封火墙、墙头一道瓦檐、墙顶分段高低；门楼一头窄条长廊；两大组天井院。
 * 推测 [推测]：鹤颈长廊的走法和角亭位置（文字：进门曲折长廊、尽头角亭接第一进）；长生弄宽 3 米、放大缸；
 * 第三进药材仓库（1957 年起拆了，没有照片）：按文字"楼上空敞"做两层、楼上敞开，旁边碾药、熬胶小屋；各进地坪高差和台阶。
 */
export const HQ_ORIGIN: [number, number] = [1677, 2058];
export const HQ_ROT = 0.1082; // 局部 +x → 世界 (0.9945, −0.108)

type HFn = (x: number, z: number) => number;

/** 局部 → 世界 */
export function hqToW(lx: number, lz: number): [number, number] {
  const c = Math.cos(HQ_ROT), s = Math.sin(HQ_ROT);
  return [HQ_ORIGIN[0] + lx * c + lz * s, HQ_ORIGIN[1] - lx * s + lz * c];
}

/** 一块块斜铺的青石贴面（门楼）：45° 方块，灰白、青灰、带黄斑，石缝深 */
function diamondStoneTexture(): THREE.CanvasTexture {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!;
  let sd = 7; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  g.fillStyle = '#3e403e'; g.fillRect(0, 0, S, S);
  const n = 4, d = S / n; // 一张贴图 4 × 4 块（对角线方向），一块对角 1 米
  g.save(); g.translate(S / 2, S / 2); g.rotate(Math.PI / 4); g.translate(-S, -S);
  const q = (S * Math.SQRT2) / (n * Math.SQRT2);
  for (let i = 0; i < 2 * S / q + 2; i++) for (let j = 0; j < 2 * S / q + 2; j++) {
    const v = 78 + r() * 62, warm = r() < 0.25 ? 8 : 0, blue = r() < 0.3 ? 5 : 0;
    g.fillStyle = `rgb(${v + warm},${v + warm * 0.6 + 2},${v + blue - warm * 0.3})`;
    g.fillRect(i * q + 2, j * q + 2, q - 4, q - 4);
    g.fillStyle = `rgba(40,42,40,${0.08 + r() * 0.12})`; g.fillRect(i * q + 2, j * q + q * 0.6, q - 4, q * 0.4 - 2); // 下半发暗（雨渍）
  }
  g.restore(); void d;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}

/** 匾 / 墙字贴图。dir：'rtl' 从右往左（匾额规矩），'ltr' 从左往右（河坊街墙字，照片如此） */
function charsTexture(text: string, o: { dir: 'rtl' | 'ltr'; fg: string; bg?: string; frame?: string; font?: string; px?: number }): THREE.CanvasTexture {
  const chars = [...text], px = o.px ?? 160, pad = o.frame ? px * 0.35 : 0;
  const c = document.createElement('canvas'); c.width = Math.round(chars.length * px + 2 * pad); c.height = Math.round(px + 2 * pad); const g = c.getContext('2d')!;
  if (o.bg) { g.fillStyle = o.bg; g.fillRect(0, 0, c.width, c.height); }
  if (o.frame) { g.strokeStyle = o.frame; g.lineWidth = pad * 0.45; g.strokeRect(pad * 0.3, pad * 0.3, c.width - pad * 0.6, c.height - pad * 0.6); g.lineWidth = pad * 0.1; g.strokeRect(pad * 0.75, pad * 0.75, c.width - pad * 1.5, c.height - pad * 1.5); }
  g.fillStyle = o.fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${o.font ?? '700'} ${Math.round(px * 0.86)}px "STKaiti", "Kaiti SC", "KaiTi", "PingFang SC", serif`;
  chars.forEach((ch, i) => { const k = o.dir === 'rtl' ? chars.length - 1 - i : i; g.fillText(ch, pad + (k + 0.5) * px, pad + px * 0.54); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/** 竖写小字（"戊寅年夏月"、墙界石） */
function verticalTexture(text: string, fg: string, bg?: string): THREE.CanvasTexture {
  const chars = [...text], px = 96, c = document.createElement('canvas'); c.width = px * 1.3; c.height = chars.length * px + px * 0.4; const g = c.getContext('2d')!;
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); }
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `600 ${px * 0.8}px "STKaiti", "Kaiti SC", "KaiTi", "PingFang SC", serif`;
  chars.forEach((ch, i) => g.fillText(ch, c.width / 2, px * 0.2 + (i + 0.5) * px));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** 带门洞的一整块墙（不拼块，免得块与块之间出共面）：外框 z0–z1 × y0–y1，洞 hz0–hz1 × hy0–hy1，厚度 x 从 xa 到 xb */
const holedSlab = (z0: number, z1: number, y0: number, y1: number, hz0: number, hz1: number, hy0: number, hy1: number, xa: number, xb: number) => {
  const sh = new THREE.Shape([new THREE.Vector2(-z1, y0), new THREE.Vector2(-z0, y0), new THREE.Vector2(-z0, y1), new THREE.Vector2(-z1, y1)]);
  sh.holes.push(new THREE.Path([new THREE.Vector2(-hz1, hy0), new THREE.Vector2(-hz1, hy1), new THREE.Vector2(-hz0, hy1), new THREE.Vector2(-hz0, hy0)]));
  return new THREE.ExtrudeGeometry(sh, { depth: xb - xa, bevelEnabled: false }).rotateY(Math.PI / 2).translate(xa, 0, 0); // 形状 x = −z；绕 y 转 90° 后挤出方向成 +x
};
const box = (sx: number, sy: number, sz: number, x: number, y: number, z: number) => new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z);

/** opt.foundation：只要地基（各进地坪、台阶、街面石板），主地图第一步；opt.cityStreet：主地图里河坊街由城里的街画，这里不铺 */
export function createHuqingyu(H: HFn, label?: (t: string, x: number, y: number, z: number) => void, opt: { foundation?: boolean; cityStreet?: boolean } = {}): THREE.Group {
  const root = new THREE.Group(); root.name = '胡庆余堂（约 1915）';
  root.position.set(HQ_ORIGIN[0], 0, HQ_ORIGIN[1]); root.rotation.y = HQ_ROT;
  const G = (lx: number, lz: number) => H(...hqToW(lx, lz)); // 局部坐标的原地面
  const M = xilingStone();
  const tileMat = new THREE.MeshStandardMaterial({ map: tileTexture(), roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.25, roof: true } });
  const ridgeMat = new THREE.MeshStandardMaterial({ color: '#161718', roughness: 0.85, userData: { envScale: 0.25, roof: true } });
  const wood = new THREE.MeshStandardMaterial({ color: '#2a1a14', roughness: 0.85 }); // 照片里木构深褐近黑（c02、c30）
  const latticeMat = new THREE.MeshStandardMaterial({ map: latticeTexture(), color: '#5e4a40', roughness: 0.9 });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], name: string, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.name = name; m.castShadow = shadow; m.receiveShadow = true; root.add(m); return m; };

  // ---- 地坪：每块按占地里最高的原地面 + 0.15（不挖山，低的一边砌台基），台基侧面藏在封火墙里 ----
  const maxG = (x0: number, x1: number, z0: number, z1: number) => { let m = -Infinity; for (let x = x0; x <= x1 + 1e-6; x += 2) for (let z = z0; z <= z1 + 1e-6; z += 2) m = Math.max(m, G(x, z)); return m; };
  const minG = (x0: number, x1: number, z0: number, z1: number) => { let m = Infinity; for (let x = x0; x <= x1 + 1e-6; x += 2) for (let z = z0; z <= z1 + 1e-6; z += 2) m = Math.min(m, G(x, z)); return m; };
  const ZONES = {
    gate: [-21, -0.4, 0.4, 43.6], // 门楼、鹤颈长廊、角亭
    first: [-53.5, -21, 0.4, 43.6], // 第一进：营业大厅
    lane: [-56.5, -53.5, 0.4, 43.6], // 长生弄
    second: [-80, -56.5, 0.4, 43.6], // 第二进：制丸散膏丹工场
    third: [-96.6, -80, 0.4, 43.6], // 第三进：药材仓库 [推测]
  } as const;
  // 院里地面：青灰石板，冷灰、平整（12-06 用户给的门内照片：地面灰白，不是原来的米黄条石；12-06 第二次："还是偏黄，应该再偏青一点"）
  // 背阴处（长生弄、门楼区）朝上的面只吃到蓝天的环境光，染成藏青：加一点中性的自发光（贴图同一张，石缝纹理不丢），背阴也是青灰
  const floorTex = stoneSlabTexture(11);
  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, emissiveMap: floorTex, color: '#97a4a8', emissive: '#c0cbd0', roughness: 0.9, userData: { envScale: 0 } });
  const FL: Record<keyof typeof ZONES, number> = {} as never;
  for (const [k, [x0, x1, z0, z1]] of Object.entries(ZONES) as [keyof typeof ZONES, readonly number[]][]) {
    const top = Math.round((maxG(x0, x1, z0, z1) + 0.15) * 20) / 20, bot = minG(x0, x1, z0, z1) - 0.4;
    FL[k] = top;
    add(meterUV(box(x1 - x0, top - bot, z1 - z0, (x0 + x1) / 2, (top + bot) / 2, (z0 + z1) / 2), 4), floorMat, `地坪（${k}）`, false);
  }

  // ---- 封火墙：四周一圈，墙脚到原地面下 0.5，墙顶分段高低（馆内模型 c42），墙头一道瓦檐 ----
  const T = 0.5;
  const whiteTex = agedWallTexture(1874, 0.55, 0.05, 0.6);
  const whiteMat = new THREE.MeshStandardMaterial({ map: whiteTex, color: '#e2ddd2', roughness: 0.95 });
  const capGeos: THREE.BufferGeometry[] = [];
  /** 一段直墙：a→b（局部），顶高 top（绝对高度），厚 t；墙帽每边出 0.18，压进墙顶 6 厘米 */
  const wallSeg = (a: [number, number], b: [number, number], top: number, t = T, name = '封火墙', door?: { z: number; w: number; y: number; h: number }) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), ang = Math.atan2(dz, dx);
    let lo = Infinity; for (let s = 0; s <= 1.0001; s += 0.05) lo = Math.min(lo, G(a[0] + dx * s, a[1] + dz * s));
    const bot = lo - 0.5, cx = (a[0] + b[0]) / 2, cz = (a[1] + b[1]) / 2;
    if (door) { // 南北向的墙开门洞（只用于隔墙：a、b 同 x）：一整块挤出体
      add(wallUV(holedSlab(Math.min(a[1], b[1]), Math.max(a[1], b[1]), bot, top, door.z - door.w / 2, door.z + door.w / 2, door.y, door.y + door.h, a[0] - t / 2, a[0] + t / 2), bot, top - bot), whiteMat, name);
    } else {
      const g = wallUV(new THREE.BoxGeometry(L, top - bot, t).translate(0, (top + bot) / 2, 0), bot, top - bot);
      g.rotateY(-ang).translate(cx, 0, cz);
      add(g, whiteMat, name);
    }
    // 墙帽：两坡小瓦顶（瓦面）+ 脊
    const cw = t / 2 + 0.18, ch = 0.32, y0 = top - 0.06;
    const cap = new THREE.BufferGeometry();
    const Lh = L / 2 + 0.02;
    const P = (u: number, y: number, v: number) => [u, y, v];
    const v = [
      ...P(-Lh, y0, cw), ...P(Lh, y0, cw), ...P(Lh, y0 + ch, 0), ...P(-Lh, y0, cw), ...P(Lh, y0 + ch, 0), ...P(-Lh, y0 + ch, 0),
      ...P(-Lh, y0, -cw), ...P(Lh, y0 + ch, 0), ...P(Lh, y0, -cw), ...P(-Lh, y0, -cw), ...P(-Lh, y0 + ch, 0), ...P(Lh, y0 + ch, 0),
      ...P(-Lh, y0, -cw), ...P(Lh, y0, -cw), ...P(Lh, y0, cw), ...P(-Lh, y0, -cw), ...P(Lh, y0, cw), ...P(-Lh, y0, cw), // 檐底
      ...P(-Lh, y0, -cw), ...P(-Lh, y0, cw), ...P(-Lh, y0 + ch, 0), ...P(Lh, y0, cw), ...P(Lh, y0, -cw), ...P(Lh, y0 + ch, 0), // 两头山面
    ];
    cap.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); cap.computeVertexNormals();
    const uv = new Float32Array((v.length / 3) * 2); for (let i = 0; i < v.length / 3; i++) { uv[i * 2] = v[i * 3] / 0.3; uv[i * 2 + 1] = (v[i * 3 + 2] + v[i * 3 + 1]) / 1.2; }
    cap.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    capGeos.push(cap.rotateY(-ang).translate(cx, 0, cz));
    const rg = box(L + 0.06, 0.1, 0.16, 0, y0 + ch + 0.01, 0).rotateY(-ang).translate(cx, 0, cz); capGeos.push(rg);
  };
  // 北墙（河坊街）：中间 60 米大字段 12 米高，两头 9.5 米；墙段之间错开：高的那段两头各伸进低段 0.3、厚 0.06（端面不同平面，Z01）
  const gTop = (x0: number, x1: number, z0: number, z1: number, h: number) => Math.round((minG(x0, x1, z0, z1) + h) * 10) / 10;
  const north12 = gTop(-76, -16, 0, 0, 12), north9 = gTop(-97, 0, 0, 0, 9.5);
  wallSeg([-97, 0], [-75.7, 0], north9);
  wallSeg([-76, 0], [-16, 0], north12, T + 0.06, '北封火墙（河坊街大字）');
  wallSeg([-16.3, 0], [0, 0], north9);
  // 西墙、南墙：9 米；东墙：门楼两边 8.5 米
  wallSeg([-97, 0], [-97, 44], gTop(-97, -97, 0, 44, 9));
  wallSeg([-97, 44], [0, 44], gTop(-97, 0, 44, 44, 8.5));
  const eTop = gTop(0, 0, 0, 44, 8.5);
  wallSeg([0, 0], [0, 13.6], eTop); wallSeg([0, 30.4], [0, 44], eTop);
  // 进与进之间的隔墙（防火）：门楼区/第一进、第一进/长生弄、长生弄/第二进、第二进/第三进
  // 12-06 用户："只开了一扇门？"——原来隔墙是死墙，从门楼进去哪儿也走不到。每道隔墙开一个门洞（石框，两面都有），对着两边房子山墙上的门：
  // 门楼区→第一进（角亭南边，z 7.5）、第一进→长生弄（z 8）、长生弄→第二进（z 5.8）、第二进后院→第三进（z 38，第二进西山墙离隔墙只 0.4 米放不下台阶）。
  // 门槛按两边地坪高的那边，低的一边一段台阶（每级约 0.15 高、0.28 深，一整块挤出，不拼块）[推测：位置]
  const frameMat = new THREE.MeshStandardMaterial({ color: '#5d5c57', roughness: 0.95, userData: { envScale: 0.3 } });
  const PART: [number, number, string, number, keyof typeof ZONES, keyof typeof ZONES][] = [[-21, 10, '隔墙（第一进东）', 7.5, 'gate', 'first'], [-53.5, 10.5, '隔墙（长生弄东）', 8, 'first', 'lane'], [-56.5, 10.5, '隔墙（长生弄西）', 5.8, 'lane', 'second'], [-80, 9.5, '隔墙（第三进东）', 38, 'second', 'third']];
  for (const [x, h, nm, dz, za, zb] of PART) {
    const dy = Math.max(FL[za], FL[zb]), dw = 1.8, dh = 2.8;
    wallSeg([x, 0.45], [x, 43.55], gTop(x, x, 0, 44, h), 0.44, nm, { z: dz, w: dw + 0.1, y: dy + 0.01, h: dh + 0.04 }); // 墙帽端头离外墙里皮几厘米（Z01）
    for (const s of [-1, 1]) add(meterUV(holedSlab(dz - dw / 2 - 0.35, dz + dw / 2 + 0.35, dy - 0.12, dy + dh + 0.35, dz - dw / 2, dz + dw / 2, dy + 0.03, dy + dh, x + s * 0.2 - 0.06, x + s * 0.2 + 0.06), 1.5), frameMat, `${nm}门框`);
    for (const [zk, s] of [[za, 1], [zb, -1]] as const) {
      const lo = FL[zk], rise = dy - 0.01 - lo; if (rise < 0.04) continue;
      const n = Math.max(1, Math.round(rise / 0.15)), X = (d: number) => x + s * d, pts: THREE.Vector2[] = [new THREE.Vector2(X(0.2), lo - 0.3), new THREE.Vector2(X(0.26 + n * 0.28), lo - 0.3)];
      for (let k = 0; k < n; k++) { const yk = lo + ((k + 1) * rise) / n; pts.push(new THREE.Vector2(X(0.26 + (n - k) * 0.28), yk), new THREE.Vector2(X(k === n - 1 ? 0.2 : 0.26 + (n - k - 1) * 0.28), yk)); }
      const sg = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: dw + 0.3, bevelEnabled: false }).translate(0, 0, dz - (dw + 0.3) / 2);
      add(meterUV(sg, 1.5), M.slab, `${nm}门外台阶`);
    }
  }
  /** 房子山墙上的门（房子是封闭的盒子，门做成石框 + 深色门扇）：山墙外皮 x、朝向 dir（±1 = ±x）、门中 z、地坪 y；fancy = 第一进那道（用户给的门内照片：青石门框、两边黑底金字对联） */
  const gableDoor = (x: number, dir: number, z: number, y: number, fancy = false) => {
    const dw = 1.8, dh = 2.8, o = (d: number) => x + dir * d;
    add(box(0.08, dh + 0.1, dw + 0.1, o(-0.06 + 0.04), y + 0.15 + (dh + 0.1) / 2 - 0.05, z), new THREE.MeshStandardMaterial({ color: '#1a120e', roughness: 1 }), '门扇', false);
    add(meterUV(holedSlab(z - dw / 2 - 0.4, z + dw / 2 + 0.4, y - 0.1, y + 0.15 + dh + 0.45, z - dw / 2, z + dw / 2, y + 0.15, y + 0.15 + dh, Math.min(o(-0.03), o(0.12)), Math.max(o(-0.03), o(0.12))), 1.5), frameMat, '山墙门框');
    if (fancy) {
      const ct = (t: string) => new THREE.MeshStandardMaterial({ map: verticalTexture(t, '#d8b24a', '#141210'), roughness: 0.7 });
      const black = new THREE.MeshStandardMaterial({ color: '#141210', roughness: 0.7 });
      // 对联（照片 现状）：站门外看，右边"野山高麗東西洋參"、左边"暹邏官燕毛角鹿茸"
      for (const [t, side] of [['野山高麗東西洋參', 1], ['暹邏官燕毛角鹿茸', -1]] as const) {
        const zz = z + side * -dir * (dw / 2 + 0.75); // 朝 +x 看过去：右手是 −z（dir=1 时）
        const mats = [black, black, black, black, black, black]; mats[dir > 0 ? 0 : 1] = ct(t);
        add(new THREE.BoxGeometry(0.06, 3.0, 0.5).translate(o(0.17), y + 0.15 + 1.6, zz), mats, '对联', false);
      }
    }
  };
  add(mergeGeometries(capGeos.map((g) => g.index ? g.toNonIndexed() : g).map((g) => { if (!g.getAttribute('uv')) meterUV(g, 1); return g; })), tileMat, '墙头瓦檐');

  // ---- 河坊街大字"胡慶餘堂"（12-06 用户：从右往左、居中，不要"國藥號"三个字；墙外皮外 3 厘米，落款"戊寅年夏月"在左手末尾）----
  {
    const TXT = '胡慶餘堂', zf = -(T + 0.06) / 2 - 0.03, cw = 4.6, gap = 3.55, n = [...TXT].length, Ltot = n * cw + (n - 1) * gap, xc = -46, yc = north12 - 6.2;
    const tex = charsTexture(TXT, { dir: 'rtl', fg: '#151515', px: 220 });
    // 一张大贴图拉不出字距：每个字一块
    [...TXT].forEach((ch, i) => {
      const t = charsTexture(ch, { dir: 'ltr', fg: '#141414', px: 256 });
      const m = add(new THREE.PlaneGeometry(cw, cw), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.95, depthWrite: false }), `墙字 ${ch}`, false);
      m.rotation.y = Math.PI; m.position.set(xc - Ltot / 2 + cw / 2 + i * (cw + gap), yc, zf); // 朝北（−z）：站河坊街往南看，右手是西——从右往左写，"胡"在西头、"堂"在东头；四个字在大字墙段（xc）居中
    });
    tex.dispose();
    const ins = add(new THREE.PlaneGeometry(0.55, 2.6), new THREE.MeshStandardMaterial({ map: verticalTexture('戊寅年夏月', '#222'), transparent: true, depthWrite: false, roughness: 0.95 }), '墙字落款', false);
    ins.rotation.y = Math.PI; ins.position.set(xc + Ltot / 2 + 1.3, yc + 0.6, zf);
  }

  // ---- 东面大井巷石库门楼：整面斜方块青石贴面，宽 16.8、高约 10.5，两头石柱、顶上檐口和一排小格，"慶餘堂"大匾（从右往左），石框门 ----
  {
    const z0 = 13.6, z1 = 30.4, zc = (z0 + z1) / 2, W = z1 - z0, foot = minG(0, 0, z0, z1), top = Math.round((foot + 10.5) * 10) / 10;
    const stoneTex = diamondStoneTexture(); // 照片 c49 一块对角约 0.6 米；贴图 2.4 米一张，UV 按米（meterUV），门洞四边接得上
    const face = new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.92, userData: { envScale: 0.3 } });
    const pillar = new THREE.MeshStandardMaterial({ color: '#6f6d66', roughness: 0.95, userData: { envScale: 0.3 } });
    const dw = 2.3, dh = 3.6, sill = foot + 0.15;
    // 12-06 用户："门在反面没有了"——原来门洞只是贴在街面一块黑板，墙里面一侧没门。改：墙上真开一个穿透的门洞，两面都看得见门、看得进去
    add(meterUV(holedSlab(z0, z1, foot - 0.5, top - 0.1, zc - dw / 2 - 0.05, zc + dw / 2 + 0.05, sill, sill + dh, -0.7, 0.2), 2.4), face, '门楼石墙'); // 墙顶藏进檐口 10 厘米（Z01）
    for (const z of [z0 + 0.45, z1 - 0.45]) add(meterUV(box(1.3, top - foot + 0.8, 1.0, 0.0, (top + foot - 0.2) / 2 + 0.1, z), 2), pillar, '门楼石柱');
    add(meterUV(box(1.1, 0.5, W - 1.6, 0.02, top - 1.55, zc), 2), pillar, '门楼腰线');
    // 檐口下一排小格（c49 顶上一排长方小格）
    const strip = new THREE.MeshStandardMaterial({ color: '#4b4c49', roughness: 0.95 });
    for (let k = 0; k < 8; k++) add(box(0.06, 0.55, (W - 2.4) / 8 - 0.3, 0.22 + 0.02, top - 0.85, z0 + 1.2 + (k + 0.5) * ((W - 2.4) / 8)), strip, '檐下小格', false);
    add(meterUV(box(1.6, 0.24, W + 0.8, 0.05, top - 0.12, zc), 2), pillar, '门楼檐口');
    { // 门楼顶一道瓦檐（两坡小瓦顶，脊沿南北）
      const capW = 1.25, y0 = top - 0.02, ch = 0.45, L = W + 1.0;
      const g = new THREE.BufferGeometry(), P = (x: number, y: number, z: number) => [x, y, z];
      const v = [...P(capW, y0, -L / 2), ...P(capW, y0, L / 2), ...P(0, y0 + ch, L / 2), ...P(capW, y0, -L / 2), ...P(0, y0 + ch, L / 2), ...P(0, y0 + ch, -L / 2),
        ...P(-capW, y0, -L / 2), ...P(0, y0 + ch, L / 2), ...P(-capW, y0, L / 2), ...P(-capW, y0, -L / 2), ...P(0, y0 + ch, -L / 2), ...P(0, y0 + ch, L / 2)];
      g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals();
      const uv = new Float32Array(12 * 2); for (let i = 0; i < 12; i++) { uv[i * 2] = v[i * 3 + 2] / 0.3; uv[i * 2 + 1] = (v[i * 3] + v[i * 3 + 1]) / 1.2; }
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.translate(0.05, 0, zc);
      add(g, tileMat, '门楼瓦檐'); add(box(0.18, 0.14, L, 0.05, y0 + ch + 0.02, zc), ridgeMat, '门楼脊');
    }
    // 门：石框（米黄）+ 深色门洞，门槛离街 0.15
    const tan = new THREE.MeshStandardMaterial({ color: '#b7a886', roughness: 0.95, userData: { envScale: 0.3 } });
    // 街面石框：比墙上的洞每边收进 5 厘米，底下一道门槛石高出 3 厘米；墙里面一侧也做一圈石框（照片里门内是同样的青石门框）
    add(meterUV(holedSlab(zc - 2.3, zc + 2.3, sill - 0.15, sill + 4.85, zc - dw / 2, zc + dw / 2, sill + 0.03, sill + dh - 0.05, 0.18, 0.32), 2), tan, '门框石');
    add(meterUV(holedSlab(zc - 1.9, zc + 1.9, sill - 0.15, sill + dh + 0.55, zc - dw / 2, zc + dw / 2, sill + 0.03, sill + dh - 0.05, -0.8, -0.66), 2), pillar, '门框石（里）');
    add(meterUV(box(0.2, 0.4, 2.5, -0.75, sill - 0.01 - 0.2, zc), 2), M.slab, '门里垫石'); // 墙里皮到第一级踏步之间的空当
    // 匾：慶餘堂（从右往左），金字黑底金框，墙外 0.12
    const plWood = new THREE.MeshStandardMaterial({ color: '#2e2a24', roughness: 0.8 });
    const pl = add(new THREE.BoxGeometry(0.14, 2.6, 6.2), [new THREE.MeshStandardMaterial({ map: charsTexture('慶餘堂', { dir: 'rtl', fg: '#d8b24a', bg: '#2e2a24', frame: '#c9a043', px: 200 }), roughness: 0.6, metalness: 0.2 }), plWood, plWood, plWood, plWood, plWood], '慶餘堂匾', false); // +x 面（朝街）是字
    pl.position.set(0.36, sill + dh + 2.45, zc);
    // 门边石界碑"胡慶餘堂墻界"（c49 右边那根）
    const st = add(new THREE.BoxGeometry(0.5, 3.2, 0.5), [pillar, pillar, pillar, pillar, new THREE.MeshStandardMaterial({ map: verticalTexture('胡慶餘堂墻界', '#3a3832', '#9a978d'), roughness: 0.95 }), pillar], '墙界石');
    st.position.set(0.95, foot + 1.6 - 0.1, z1 + 0.2); st.rotation.y = Math.PI / 2;
    // 门里一段石阶：门槛 → 门楼区地坪（文字没说，按地坪高差 [推测]）
    const rise = FL.gate - 0.03 - sill; /* 最后一级比地坪低 3 厘米（Z01） */ const nStep = Math.max(0, Math.round(rise / 0.16));
    for (let k = 0; k < nStep; k++) add(meterUV(box(0.34, sill + (k + 1) * (rise / nStep) - (foot - 0.3), 2.6, -1.0 - k * 0.34, (sill + (k + 1) * (rise / nStep) + foot - 0.3) / 2, zc), 2), M.slab, '门内踏步');
    label?.('门楼（大井巷）', 4, top + 3, zc);
  }

  // ---- 鹤颈长廊 + 角亭（[推测] 走法）：门内往西，折北，再往西到角亭，接第一进 ----
  {
    const y = FL.gate;
    const cor = createCorridor({ path: [[-1.0 - Math.max(0, 3) * 0.34 - 1.2, 22], [-9, 22], [-9, 12], [-14.5, 12]], width: 2.2, height: 2.7, roofHeight: 0.9, bay: 2.4 });
    cor.position.y = y; cor.name = '鹤颈长廊'; root.add(cor);
    const pav = createStelePavilion({ sides: 4, span: 3.6, columnHeight: 3.1, overhang: 1.1, roofHeight: 2.2, baseHeight: 0.3, content: 'none' }, -0.3, 0);
    pav.position.set(-17.5, y, 12); pav.name = '角亭'; root.add(pav);
    { // 12-06 用户："里面亭子做旧一点"：瓦褪灰、木作（原来粉红）发暗发灰、浅色石作换带水渍的旧石
      const oldStone = new THREE.MeshStandardMaterial({ map: agedWallTexture(171, 0.6, 0.15), color: '#a6a39a', roughness: 0.97 }), done = new Map<THREE.Material, THREE.Material>();
      pav.traverse((q) => {
        if (!(q instanceof THREE.Mesh) || Array.isArray(q.material)) return;
        const m0 = q.material as THREE.MeshStandardMaterial; if (!m0.color) return;
        if (!done.has(m0)) {
          let m: THREE.Material;
          if (m0.userData?.roof) { const c = m0.clone(); c.color.lerp(new THREE.Color('#8f8d86'), 0.45); m = c; }
          else if (!m0.map && m0.color.r + m0.color.g + m0.color.b > 1.2 && Math.abs(m0.color.r - m0.color.b) < 0.15) m = oldStone; // 浅色、不偏红的：石作
          else { const c = m0.clone(); c.color.multiplyScalar(0.62).lerp(new THREE.Color('#4a3a33'), 0.45); m = c; } // 木作
          done.set(m0, m);
        }
        q.material = done.get(m0)!;
      });
    }
    // 门楼区小天井里两棵树
    root.add(treeAt('mid', 41, 1.35, -15, 30, y), treeAt('broad', 43, 1.3, -6, 36, y)); // 12-06 用户：两棵树太小（0.75、0.7 → 1.35、1.3）
    label?.('鹤颈长廊、角亭', -11, y + 7, 17);
  }

  // ---- 天井院：四面两层楼（硬山、白外墙），朝天井一面是深色木格扇、楼上一道走马廊栏杆 ----
  /** 院：中心 (cx, cz)，外包 W × D，楼深 d，檐墙高 h。北、南两排通长，东、西两排夹在中间、矮 0.2（屋面交接不同平面） */
  const court = (cx: number, cz: number, W: number, D: number, d: number, h: number, y: number, name: string, seed: number) => {
    const g = new THREE.Group(); g.name = name; g.position.set(cx, y, cz); root.add(g);
    const wing = (len: number, hh: number, x: number, z: number, rot: number) => {
      const house = createGableHouse({ width: len, depth: d, wallHeight: hh, roofHeight: 2.3, eave: 0.7, front: 'wall', back: 'wall', base: 0.15, sink: 0.4, pier: false, aged: 0.35, agedSeed: seed });
      house.position.set(x, 0, z); house.rotation.y = rot; g.add(house);
      // 朝天井一面（+z 那面）：木格扇两层 + 楼板腰枋 + 栏杆；离墙 6–12 厘米
      const f = new THREE.Group(); f.position.copy(house.position); f.rotation.y = rot; g.add(f);
      const zf = d / 2, inner = len - 0.8;
      const add2 = (geo: THREE.BufferGeometry, mat: THREE.Material) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; f.add(m); };
      const pl1 = new THREE.PlaneGeometry(inner, hh * 0.44); { const uv = pl1.getAttribute('uv') as THREE.BufferAttribute; for (let k = 0; k < uv.count; k++) uv.setXY(k, (uv.getX(k) * inner) / 1.2, (uv.getY(k) * hh * 0.44) / 1.6); }
      const lat = latticeMat.clone(); lat.map = latticeMat.map!.clone(); lat.map.wrapS = lat.map.wrapT = THREE.RepeatWrapping; lat.map.needsUpdate = true;
      add2(pl1.clone().translate(0, 0.25 + hh * 0.22, zf + 0.07), lat);
      add2(pl1.clone().translate(0, hh * 0.52 + hh * 0.22, zf + 0.07), lat);
      add2(box(inner + 0.2, 0.32, 0.16, 0, hh * 0.49, zf + 0.12), wood); // 楼板腰枋
      add2(box(inner + 0.2, 0.08, 0.1, 0, hh * 0.52 + 1.0, zf + 0.55), wood); // 栏杆扶手
      add2(box(inner + 0.2, 0.62, 0.05, 0, hh * 0.52 + 0.62, zf + 0.55), new THREE.MeshStandardMaterial({ color: '#2e1c15', roughness: 0.85 })); // 栏板
      add2(box(inner + 0.2, 0.1, 0.62, 0, hh * 0.52 + 0.27, zf + 0.33), wood); // 走马廊楼板挑出
      const nP = Math.max(2, Math.round(inner / 3.6));
      for (let k = 0; k <= nP; k++) add2(box(0.22, hh - 0.37, 0.22, -inner / 2 + (inner * k) / nP, (hh - 0.37) / 2, zf + 0.2), wood); // 檐柱（柱顶比楼内顶面低，Z01）
    };
    const hw = W / 2, hd = D / 2;
    // 正面（木格扇那面）朝天井：北排不转（+z 朝南）、南排转 180°、西排 +90°（朝东）、东排 −90°（朝西）
    wing(W, h, 0, -hd + d / 2, 0);
    wing(W, h, 0, hd - d / 2, Math.PI);
    const sideLen = D - 2 * d + 0.8; // 东西排两头山墙伸进南北排 0.4：山墙里皮（往里 0.3）落在南北排前墙墙身里，不和前墙外皮同平面（Z01）
    wing(sideLen, h - 0.2, -hw + d / 2 + 0.06, 0, Math.PI / 2); // 往里 6 厘米：背墙外皮不和南北排山墙外皮同平面（Z01）
    wing(sideLen, h - 0.2, hw - d / 2 - 0.06, 0, -Math.PI / 2);
    return g;
  };

  // 第一进：营业大厅，外包 30 × 34，楼深 7.5，天井 15 × 19 上盖玻璃天棚（c02、c26）
  {
    const y = FL.first, cx = -37.2, cz = 21.5, W = 30, D = 34, d = 7.5, h = 7.4;
    court(cx, cz, W, D, d, h, y, '第一进 营业大厅', 61);
    gableDoor(cx + W / 2, 1, 7.5, y, true); gableDoor(cx - W / 2, -1, 8, y); // 北排两头山墙：东头对角亭边的隔墙门，西头通长生弄
    // 玻璃天棚：两坡，脊沿南北，檐在 h + 0.3，脊高 1.6；木框
    const gw = W - 2 * d + 0.4, gd = D - 2 * d + 0.4, y0 = y + h + 0.35, rh = 1.6;
    const glass = new THREE.MeshStandardMaterial({ color: '#cfe0e6', transparent: true, opacity: 0.28, roughness: 0.08, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false, userData: { envScale: 1 } });
    const gg = new THREE.BufferGeometry(), P = (x: number, yy: number, z: number) => [x, yy, z];
    gg.setAttribute('position', new THREE.Float32BufferAttribute([
      ...P(-gw / 2, y0, -gd / 2), ...P(0, y0 + rh, -gd / 2), ...P(0, y0 + rh, gd / 2), ...P(-gw / 2, y0, -gd / 2), ...P(0, y0 + rh, gd / 2), ...P(-gw / 2, y0, gd / 2),
      ...P(gw / 2, y0, -gd / 2), ...P(0, y0 + rh, gd / 2), ...P(0, y0 + rh, -gd / 2), ...P(gw / 2, y0, -gd / 2), ...P(gw / 2, y0, gd / 2), ...P(0, y0 + rh, gd / 2),
    ], 3)); gg.computeVertexNormals(); gg.translate(cx, 0, cz);
    add(gg, glass, '玻璃天棚', false);
    const bars: THREE.BufferGeometry[] = [];
    const slopeL = Math.hypot(gw / 2, rh), ang = Math.atan2(rh, gw / 2);
    for (let k = 0; k <= Math.round(gd / 1.2); k++) for (const s of [-1, 1]) {
      const z = -gd / 2 + (gd * k) / Math.round(gd / 1.2);
      bars.push(box(slopeL, 0.06, 0.05, 0, 0, 0).rotateZ(s * ang).translate(s * gw / 4, y0 + rh / 2 + 0.04, z));
    }
    bars.push(box(0.12, 0.12, gd + 0.2, 0, y0 + rh + 0.05, 0), box(0.1, 0.1, gd + 0.2, -gw / 2, y0 + 0.02, 0), box(0.1, 0.1, gd + 0.2, gw / 2, y0 + 0.02, 0));
    add(mergeGeometries(bars.map((b) => b.toNonIndexed())).translate(cx, 0, cz), wood, '天棚木框');
    label?.('第一进 营业大厅（天井玻璃天棚）', cx, y + 14, cz);
  }

  // 长生弄：宽 3 米，靠墙一排接雨水、防火的大缸 [推测：数量、位置]
  {
    const y = FL.lane, jar = new THREE.MeshStandardMaterial({ color: '#2b2621', roughness: 0.55, userData: { envScale: 0.5 } });
    const water = new THREE.MeshStandardMaterial({ color: '#1d2a2c', roughness: 0.1 });
    const prof = [new THREE.Vector2(0.01, 0), new THREE.Vector2(0.42, 0.02), new THREE.Vector2(0.58, 0.45), new THREE.Vector2(0.55, 0.85), new THREE.Vector2(0.5, 0.95), new THREE.Vector2(0.53, 1.0)];
    const jg = new THREE.LatheGeometry(prof, 20);
    for (let k = 0; k < 6; k++) {
      const z = 11.5 + k * 6.1, m = add(jg.clone().translate(-55.6, y + 0.02, z), jar, '太平缸');
      void m; add(new THREE.CircleGeometry(0.47, 20).rotateX(-Math.PI / 2).translate(-55.6, y + 0.88, z), water, '缸里的水', false);
    }
    label?.('长生弄（防火大缸）', -55, y + 12, 24);
  }

  // 第二进：制丸散膏丹的工场，两层四合院（c30、c31、c35），外包 22 × 26，后面（南）小花园白墙（c29）
  {
    const y = FL.second, cx = -68.2, cz = 15.5, W = 22.4, D = 26, d = 6, h = 6.8;
    court(cx, cz, W, D, d, h, y, '第二进 工场', 63);
    gableDoor(cx + W / 2, 1, 5.8, y);
    // 天井里几盆、一棵小树；南边小花园
    root.add(treeAt('young', 51, 0.55, cx - 2.5, cz + 2, y), treeAt('broad', 55, 0.85, -63, 36.5, y), treeAt('mid', 57, 0.75, -72, 39, y));
    const shrub = new THREE.MeshStandardMaterial({ color: '#4c6a3a', roughness: 0.9 });
    for (let k = 0; k < 7; k++) add(new THREE.IcosahedronGeometry(0.7 + (k % 3) * 0.2, 1).scale(1, 0.7, 1).translate(-77 + k * 2.7, y + 0.4, 34 + (k % 2) * 4), shrub, '花园灌木');
    label?.('第二进 制丸散膏丹工场（今中药博物馆）', cx, y + 13, cz);
    label?.('后院小花园', -68, y + 6, 37);
  }

  // 第三进：药材仓库 [推测]：两层，楼上四面敞开（文字"楼上空敞"）；南边碾药房、熬胶房两小间
  {
    const y = FL.third, cx = -88.3;
    // 楼上敞开：两层硬山房，楼上正面开一长条敞口、立柱（[推测]）
    const wh2 = createGableHouse({ width: 14.4, depth: 10, wallHeight: 7.0, roofHeight: 2.6, eave: 0.8, front: 'row', doors: 2, back: 'wall', base: 0.15, sink: 0.4, pier: false, upperWindows: true, sideWindows: true, aged: 0.4, agedSeed: 71 });
    wh2.position.set(cx, y, 9); root.add(wh2);
    const op = new THREE.Mesh(new THREE.PlaneGeometry(13.2, 2.2), new THREE.MeshStandardMaterial({ color: '#1b130f', roughness: 1 }));
    op.position.set(cx, y + 5.3, 9 + 5 + 0.08); op.name = '楼上敞口'; root.add(op);
    for (let k = 0; k <= 4; k++) add(box(0.24, 2.4, 0.24, cx - 6.6 + k * 3.3, y + 5.3, 9 + 5 + 0.2), wood, '楼上柱');
    for (const [x, z, w] of [[-91, 33, 8], [-83.5, 33, 6]] as const) {
      const hh = createGableHouse({ width: w, depth: 5.5, wallHeight: 3.4, roofHeight: 1.8, eave: 0.6, front: 'doorWindows', back: 'wall', base: 0.15, sink: 0.4, pier: false, aged: 0.45, agedSeed: 73 });
      hh.position.set(x, y, z); hh.rotation.y = Math.PI; root.add(hh);
    }
    label?.('第三进 药材仓库 [推测]（1957 年起拆除）', cx, y + 13, 20);
  }

  // 封火墙外：河坊街、大井巷石板路（设计页参照用，主地图另有街）
  {
    // 12-06 用户截图："把这个锯齿状的改掉，应该是外面的青砖"——原来每 2 米一块平盒子，坡上一级级错开成锯齿。改：顺着地面的一整条带子（每 0.5 米一段），青砖侧砌、两边立砖收边
    const brick = new THREE.MeshStandardMaterial({ map: sideBrickTexture(), color: '#b4b8b8', roughness: 0.95, userData: { envScale: 0.3 } });
    const edgeMat = new THREE.MeshStandardMaterial({ color: '#5e605e', roughness: 0.95, userData: { envScale: 0.3 } });
    const street = (path: [number, number][], w: number, name: string) => {
      const r = pavedRibbon(path, w, G, 0.08, 0.14);
      add(r.surface, brick, name, false); if (r.edges) add(r.edges, edgeMat, `${name}收边`, false);
    };
    if (!opt.cityStreet) street([[-100, -3.6], [6, -3.6]], 6, '河坊街石板路');
    street([[3.3, -0.6], [3.3, 48]], 5, '大井巷石板路'); // 大井巷从河坊街南沿起铺（两条带子边对边，不叠）
    label?.('河坊街', -46, G(-46, -4) + 15, -6);
    label?.('大井巷', 4, G(4, 40) + 6, 40);
  }
  root.userData.floors = FL;
  if (opt.foundation) { // 只留地基：各进地坪、门内外台阶、街面石板
    const keep = ['地坪', '门内踏步', '门里垫石', '门外台阶', '河坊街石板路', '大井巷石板路'];
    for (const ch of [...root.children]) if (!keep.some((k) => ch.name.includes(k))) root.remove(ch);
  }
  return root;
}
