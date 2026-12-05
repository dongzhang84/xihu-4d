import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHall } from '../generators/hall';
import { agedWallTexture, wallUV } from '../generators/gardenWall';
import { buildSpeciesTree, speciesLeafTexture, type Species } from '../generators/speciesTree';
import { barkMaterial, createLeafMaterial } from '../scene/vegetation';
import { stoneSlabTexture, meterUV, stairsGeo } from './siteKit';
import { xilingStone, rubbleWall } from './xiling';

/**
 * 北高峰顶（约 1915）设计稿 1（2026-12-05）。用户："我们要不要也做一个简单的寺庙，还有一个废掉的塔？"……"老规矩做"。考据 docs/research/北高峰.md。
 * 有依据的只有两样：峰顶一座供五显的小庙（明清叫华光庙，今灵顺寺；张岱"上有华光庙，以祀五圣"），和唐代七层砖塔的残塔
 * （乾隆《西湖志纂》"止存三层"，Fitch 1922 "now in ruins"，1916 年图上塔旁一座小房子）。
 * - 残塔：放在峰顶最高处（模型地形 (−5263, 1448) 约 304 米；OSM 峰顶点 (−5283, 1444) 313 米，模型地形扣了树冠、顶上圆钝）。
 *   设计稿 2（用户："应该是白颜色的，你找找华严经幢那样的，唐朝不可能做这么大的雷峰塔，在北高峰"）：改成白石小塔的残段，
 *   照杭州吴越的白石塔做（闸口白塔：八面九级仿木楼阁式石塔，通高 14.4 米；灵隐寺大殿前一对八角九层石塔，约 11 米）：
 *   须弥座上剩三层，底下两层完整（塔身、角柱、隔面一个拱门龛、出檐、平座），第三层塔身断成参差的一截，顶上长草和一丛小灌木；
 *   檐角缺了几处。底下一圈八角毛石台。剩几层、尺寸都是推测（乾隆《西湖志纂》"止存三层"）。
 * - 华光庙：放在今天灵顺寺大殿的位置（OSM way 676045761 中心 (−5199, 1444)），往南挪到山脊顶 (−5200, 1462) 一带最平的地方。
 *   今天的寺沿山脊铺了 200 米长，1915 年是"小庙"，只做一进：南边山门（三间，白墙正中拱门，匾"華光廟"）、院子、北边正殿（三开间单檐，匾"華光殿"）、
 *   东西两间小厢房，四周白粉院墙 [推测：布局、尺寸、匾]。坐北朝南。
 * - 地形不挖：台面取占地里最高的地面，低的几边毛石台帮、条石压顶；山门前几级条石踏步下到坡上。
 * - 四周：二我轩"双峰插云"老照片里山上多是草、灌木和稀疏的松树，这里只在庙和塔边种几棵松、苦槠。
 * 上山的路（韬光往上"三十六湾"）这一稿不做。
 */
type HFn = (x: number, z: number) => number;
type Label = (t: string, x: number, y: number, z: number) => void;

/** 残塔中心 */
export const BGF_TA = { x: -5263, z: 1448 };
/** 庙的台面（世界坐标，坐北朝南：北 z0、南 z1） */
export const BGF_PAD = { x0: -5214, x1: -5186, z0: 1451, z1: 1471 };

export function bgfLevel(H: HFn): number {
  let hi = -Infinity;
  for (let x = BGF_PAD.x0; x <= BGF_PAD.x1 + 1e-6; x += 0.5) for (let z = BGF_PAD.z0; z <= BGF_PAD.z1 + 1e-6; z += 0.5) hi = Math.max(hi, H(x, z));
  return Math.round(hi * 100) / 100;
}
const TA_R = 4.4; // 塔台外角半径（对边 8 米）
export function bgfTaLevel(H: HFn): number {
  let hi = -Infinity;
  for (let a = 0; a < 16; a++) for (const r of [0, 1.5, 3, TA_R]) hi = Math.max(hi, H(BGF_TA.x + r * Math.cos(a * Math.PI / 8), BGF_TA.z + r * Math.sin(a * Math.PI / 8)));
  return Math.round(hi * 100) / 100;
}
/** 地面：庙台里是台面，别处原地形（塔台是实心台子，自己盖住地面） */
export function beigaofengGround(H: HFn): HFn {
  const L = bgfLevel(H);
  return (x, z) => (x >= BGF_PAD.x0 && x <= BGF_PAD.x1 && z >= BGF_PAD.z0 && z <= BGF_PAD.z1 ? Math.max(H(x, z), L) : H(x, z));
}

export function createBeigaofeng(H: HFn, G: HFn, label?: Label): THREE.Group {
  const root = new THREE.Group(); root.name = '北高峰顶（约 1915）';
  const M = xilingStone(), L = bgfLevel(H), P = BGF_PAD, cx = (P.x0 + P.x1) / 2;
  const slab = new THREE.MeshStandardMaterial({ map: stoneSlabTexture(17), color: '#c9c6bf', roughness: 0.94, userData: { envScale: 0.3 } });

  // ---- 庙台：四边毛石台帮（外面最低地面下 0.3 砌到台面上 0.15，条石压顶），台面铺石板 ----
  const edge = (xa: number, za: number, xb: number, zb: number, ox: number, oz: number, top: number, ext: number, name: string) => {
    let lo = L; const n = Math.ceil(Math.hypot(xb - xa, zb - za));
    for (let k = 0; k <= n; k++) lo = Math.min(lo, H(xa + ((xb - xa) * k) / n + ox, za + ((zb - za) * k) / n + oz));
    if (L - lo < 0.05) return;
    const len = Math.hypot(xb - xa, zb - za) + 2 * ext;
    rubbleWall(root, M, (xa + xb) / 2 + ox / 2, (za + zb) / 2 + oz / 2, xa === xb ? 1.1 : len, xa === xb ? len : 1.1, top, lo - 0.3, name);
  };
  edge(P.x0, P.z0, P.x1, P.z0, 0, -1, L + 0.15, 1.05, '庙台北台帮');
  edge(P.x0, P.z1, P.x1, P.z1, 0, 1, L + 0.15, 1.05, '庙台南台帮');
  edge(P.x0, P.z0, P.x0, P.z1, -1, 0, L + 0.14, 0.3, '庙台西台帮'); // 伸进南北台帮里，顶低 1 厘米不叠面
  edge(P.x1, P.z0, P.x1, P.z1, 1, 0, L + 0.14, 0.3, '庙台东台帮');
  { const m = new THREE.Mesh(meterUV(new THREE.BoxGeometry(P.x1 - P.x0 + 0.1, 0.08, P.z1 - P.z0 + 0.1), 4), slab);
    m.position.set(cx, L + 0.02, (P.z0 + P.z1) / 2); m.receiveShadow = true; m.name = '庙台石板地'; root.add(m); }

  // ---- 房子（createHall 正面朝 +z = 南） ----
  const put = (o: THREE.Object3D, x: number, z: number, y: number, name: string, rot = 0) => { o.position.set(x, y, z); o.rotation.y = rot; o.name = name; root.add(o); };
  const plinth = (x: number, z: number, sx: number, sz: number, top: number, name: string) => rubbleWall(root, M, x, z, sx, sz, top, L - 0.4, name);
  { // 正殿：三开间单檐，供五显（华光）
    const z = P.z0 + 5.2, f = L + 0.55; plinth(cx, z, 12.4, 8.8, f, '正殿台基');
    put(createHall({ width: 10.4, depth: 7.0, bays: 3, storeys: 1, storey1: 3.9, roofOver: 1.0, roofHeight: 2.5, lift: 0.45, front: 'window', back: 'wall', frontBays: ['kanchuang', 'geshan', 'kanchuang'], plaque: '華光殿', aged: 0.45, agedSeed: 91 }), cx, z, f, '正殿（华光殿）');
    const st = stairsGeo(2.6, f, L + 0.06, 0.32, 0.16, 0.1); const sm = new THREE.Mesh(st.geo, M.slab); sm.position.set(cx, 0, z + 4.4 - 0.02); sm.name = '正殿踏步'; sm.castShadow = sm.receiveShadow = true; root.add(sm);
  }
  for (const side of [-1, 1]) { // 东西厢房：一间小屋，门朝院子
    const x = cx + side * 10.2, z = P.z0 + 12.6, f = L + 0.3; plinth(x, z, 4.6, 5.6, f, side < 0 ? '西厢房台基' : '东厢房台基');
    put(createHall({ width: 4.8, depth: 3.6, bays: 1, storeys: 1, storey1: 3.0, roofOver: 0.7, roofHeight: 1.6, lift: 0.2, front: 'window', back: 'wall', plainFront: ['door'], plainBack: ['wall'], aged: 0.55, agedSeed: 92 + side }), x, z, f, side < 0 ? '西厢房' : '东厢房', -side * Math.PI / 2);
  }
  { // 山门：三间，白墙，正中拱门（照韬光寺门的路数，小一号）
    const z = P.z1 - 1.9, f = L + 0.3; plinth(cx, z, 8.6, 4.2, f, '山门台基');
    put(createHall({ width: 7.6, depth: 3.2, bays: 3, storeys: 1, storey1: 3.3, roofOver: 0.8, roofHeight: 1.8, lift: 0.3, front: 'window', back: 'window', frontBays: ['wall', 'gate', 'wall'], backBays: ['wall', 'gate', 'wall'], plaque: '華光廟', aged: 0.5, agedSeed: 95 }), cx, z, f, '山门（华光庙）');
    // 山门外几级条石踏步下到坡上（台帮外最低处）
    const zo = P.z1 + 1.15, lo = Math.min(H(cx - 1.3, zo + 1.5), H(cx + 1.3, zo + 1.5), H(cx, zo + 2.5));
    if (L + 0.15 - lo > 0.2) { const st = stairsGeo(2.4, L + 0.15 - 0.02, lo, 0.32, 0.16, 0.3); const sm = new THREE.Mesh(st.geo, M.slab); sm.position.set(cx, 0, zo - 0.02); sm.name = '山门外踏步'; sm.castShadow = sm.receiveShadow = true; root.add(sm); }
  }
  { // 院墙：东西两边沿台边，南边接山门两侧，北边通长
    const wm = new THREE.MeshStandardMaterial({ map: agedWallTexture(97, 0.8, 0.2), color: '#e0dbcf', roughness: 0.96 }), h = 2.2, t = 0.3;
    const segs: [number, number, number, number, number][] = [
      [P.x0 + 0.35, P.z0 + 0.6, P.x0 + 0.35, P.z1 - 0.35, h], [P.x1 - 0.35, P.z0 + 0.6, P.x1 - 0.35, P.z1 - 0.35, h], // 西、东（贴台边往里 0.35）
      [P.x0 + 0.52, P.z1 - 0.35, cx - 4.35, P.z1 - 0.35, h - 0.04], [cx + 4.35, P.z1 - 0.35, P.x1 - 0.52, P.z1 - 0.35, h - 0.04], // 南边山门两侧（转角收进东西墙里，矮 4 厘米不叠面）
      [P.x0 + 0.52, P.z0 + 0.6, P.x1 - 0.52, P.z0 + 0.6, h - 0.04], // 北边通长（正殿后墙离它 1.1 米）
    ];
    segs.forEach(([xa, za, xb, zb, hh], i) => {
      const len = Math.hypot(xb - xa, zb - za), m = new THREE.Mesh(wallUV(new THREE.BoxGeometry(xa === xb ? t : len, hh, xa === xb ? len : t).toNonIndexed(), 0, hh), wm);
      m.position.set((xa + xb) / 2, L + 0.06 + hh / 2 + i * 0.002, (za + zb) / 2); m.castShadow = m.receiveShadow = true; m.name = '院墙'; root.add(m);
    });
  }

  // ---- 残塔 ----
  {
    const ly = bgfTaLevel(H), ta = whiteStoneRuin(M.rubble);
    ta.position.set(BGF_TA.x, ly + 0.36, BGF_TA.z); // 塔台高出峰顶最高处 0.3 米（只垫不挖） ta.rotation.y = 0.3; ta.name = '高峰塔（残塔）';
    root.add(ta);
  }

  // ---- 树：庙边、塔边几棵松和苦槠，山顶别处是草（二我轩老照片） ----
  {
    const bark = barkMaterial(), leaf: Partial<Record<Species, THREE.MeshStandardMaterial>> = {};
    const TR: [Species, number, number, number][] = [
      ['pine', -5227, 1458, 11], ['pine', -5176, 1456, 12], ['kuzhu', -5222, 1476, 8], ['pine', -5181, 1478, 9], ['kuzhu', -5196, 1446, 9], ['pine', -5208, 1444, 13],
      ['pine', -5276, 1438, 10], ['pine', -5250, 1462, 8], ['kuzhu', -5272, 1460, 7], ['pine', -5244, 1436, 12],
    ];
    TR.forEach(([kind, x, z, hgt], i) => {
      const tg = buildSpeciesTree(kind, 900 + i * 37, { height: hgt }), y = G(x, z) - 0.2;
      leaf[kind] ??= createLeafMaterial(0xffffff, speciesLeafTexture(kind));
      const g = new THREE.Group(); g.name = `树（${kind}）`;
      const a = new THREE.Mesh(tg.trunk, bark), b = new THREE.Mesh(tg.leaves, leaf[kind]!); a.castShadow = b.castShadow = true; g.add(a, b);
      g.position.set(x, y, z); g.rotation.y = i * 1.7; root.add(g);
    });
  }

  if (label) {
    label('华光庙（今灵顺寺）', cx, L + 9, P.z0 + 5); label('高峰塔（残塔）', BGF_TA.x, bgfTaLevel(H) + 10, BGF_TA.z);
  }
  return root;
}

/**
 * 白石小塔的残段（北高峰塔，设计稿 2）。原点在塔台顶面中心。八角，角朝 0°、45°……
 * 轮廓用一圈圈"环"（每个角各自的高、半径）连成侧面：没有叠在一起的盖面（不叠面）。
 */
function whiteStoneRuin(rubble: THREE.Material): THREE.Group {
  const g = new THREE.Group(), N = 8;
  let sd = 31; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const stone = new THREE.MeshStandardMaterial({ map: whiteStoneTexture(), color: '#d6d1c4', roughness: 0.93, userData: { envScale: 0.3 } });
  type Ring = { y: number[]; r: number[] };
  const ring = (y: number, r: number, jit = 0): Ring => ({ y: Array(N).fill(y), r: Array.from({ length: N }, () => r * (1 + jit * (rnd() * 2 - 1))) });
  const pt = (R: Ring, k: number) => { const a = (k % N) * Math.PI * 2 / N; return new THREE.Vector3(R.r[k % N] * Math.cos(a), R.y[k % N], R.r[k % N] * Math.sin(a)); };
  const pos: number[] = [], uv: number[] = [];
  const side = (A: Ring, B: Ring) => {
    for (let k = 0; k < N; k++) {
      const a0 = pt(A, k), a1 = pt(A, k + 1), b0 = pt(B, k), b1 = pt(B, k + 1), w = a0.distanceTo(a1);
      for (const [P, u, v] of [[a0, 0, a0.y], [b1, w, b1.y], [a1, w, a1.y], [a0, 0, a0.y], [b0, 0, b0.y], [b1, w, b1.y]] as const) { pos.push(P.x, P.y, P.z); uv.push(u + k * 1.3, v); }
    }
  };
  // 轮廓（自下而上）：须弥座 → 三层（塔身、檐下叠涩、檐口、檐面、平座）→ 第三层断口
  const rings: Ring[] = [];
  const push = (y: number, r: number, jit = 0) => rings.push(ring(y, r, jit));
  push(-0.05, 1.5); push(0.28, 1.5); push(0.28, 1.2); push(0.72, 1.14); push(0.72, 1.38); push(0.95, 1.38); // 须弥座
  let y = 0.95, r = 1.08;
  const bodyH = [1.65, 1.45, 1.3], doors: { y: number; h: number; r: number }[] = [];
  for (let i = 0; i < 3; i++) {
    push(y, r); doors.push({ y, h: bodyH[i], r });
    if (i === 2) { // 断口：塔身断在 40%–100% 之间，角上参差
      const top: Ring = { y: Array.from({ length: N }, () => y + bodyH[i] * (0.4 + rnd() * 0.6)), r: Array(N).fill(r * 0.98) };
      rings.push(top); break;
    }
    y += bodyH[i]; push(y, r * 0.98);
    push(y + 0.12, r * 1.22); // 檐下叠涩
    const chip = (k: number) => (i === 1 && (k === 2 || k === 3 || k === 6)) || (i === 0 && k === 5) ? 0.72 : 1; // 檐角缺了几处
    rings.push({ y: Array(N).fill(y + 0.22), r: Array.from({ length: N }, (_, k) => r * 1.62 * chip(k)) }); // 檐口下沿
    rings.push({ y: Array(N).fill(y + 0.32), r: Array.from({ length: N }, (_, k) => r * 1.62 * chip(k)) }); // 檐口上沿
    push(y + 0.66, r * 1.02); // 檐面收到平座
    push(y + 0.66, r * 1.12); push(y + 0.8, r * 1.12); // 平座
    y += 0.8; r *= 0.9;
  }
  for (let i = 0; i < rings.length - 1; i++) side(rings[i], rings[i + 1]);
  { // 断口顶：从参差的边往中间塌下去（中心比最低的角再低 0.25），坑坑洼洼
    const T = rings[rings.length - 1], lo = Math.min(...T.y) - 0.25, c = new THREE.Vector3(0, lo, 0);
    for (let k = 0; k < N; k++) { const a = pt(T, k), b = pt(T, k + 1), m = new THREE.Vector3((a.x + b.x) * 0.35, (a.y + b.y) / 2 - 0.1 - rnd() * 0.2, (a.z + b.z) * 0.35);
      for (const P of [a, m, b, c, b, m]) { pos.push(P.x, P.y, P.z); uv.push(P.x, P.z); } }
  }
  let geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.computeVertexNormals();
  // 绕序：侧面按上面的顺序是朝外的（检查一块）；不对就整个翻
  { const p = geo.getAttribute('position'), n = geo.getAttribute('normal'); const i = 6 * 2; if (p.getX(i) * n.getX(i) + p.getZ(i) * n.getZ(i) < 0) { const a = pos.slice(); for (let t = 0; t < a.length; t += 9) for (let q = 0; q < 3; q++) [a[t + 3 + q], a[t + 6 + q]] = [a[t + 6 + q], a[t + 3 + q]];
      const u = uv.slice(); for (let t = 0; t < u.length; t += 6) for (let q = 0; q < 2; q++) [u[t + 2 + q], u[t + 4 + q]] = [u[t + 4 + q], u[t + 2 + q]];
      geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); geo.computeVertexNormals(); } }
  const body = new THREE.Mesh(geo, stone); body.castShadow = body.receiveShadow = true; body.name = '塔身（白石）'; g.add(body);
  // 角柱：每层八根细倚柱，凸出塔身 4 厘米
  const cols: THREE.BufferGeometry[] = [];
  doors.slice(0, 2).forEach((d) => { for (let k = 0; k < N; k++) { const a = k * Math.PI * 2 / N; cols.push(new THREE.BoxGeometry(0.14, d.h - 0.04, 0.14).rotateY(-a).translate((d.r + 0.0) * Math.cos(a), d.y + d.h / 2, (d.r + 0.0) * Math.sin(a))); } });
  { const d = doors[2]; for (let k = 0; k < N; k++) { const a = k * Math.PI * 2 / N, h = d.h * (0.35 + 0.3 * ((k * 5) % 3) / 2); cols.push(new THREE.BoxGeometry(0.14, h, 0.14).rotateY(-a).translate(d.r * Math.cos(a), d.y + h / 2, d.r * Math.sin(a))); } }
  const cm = new THREE.Mesh(mergeGeometriesSafe(cols), stone); cm.castShadow = true; cm.name = '角柱'; g.add(cm);
  // 拱门龛：隔一面一个（底层朝四正面），石框凸出 5 厘米，里面深色
  const frames: THREE.BufferGeometry[] = [], holes: THREE.BufferGeometry[] = [];
  doors.slice(0, 2).forEach((d, i) => {
    for (let k = 0; k < N; k += 2) {
      const a = (k + 0.5) * Math.PI * 2 / N, apo = d.r * Math.cos(Math.PI / N), w = i === 0 ? 0.62 : 0.5, h = d.h * (i === 0 ? 0.62 : 0.55), yb = d.y + (d.h - h) * 0.45;
      const sh = new THREE.Shape(); sh.moveTo(-w / 2, 0); sh.lineTo(-w / 2, h - w / 2); sh.absarc(0, h - w / 2, w / 2, Math.PI, 0, true); sh.lineTo(w / 2, 0); sh.closePath();
      const fr = new THREE.Shape(); const W = w + 0.16; fr.moveTo(-W / 2, -0.04); fr.lineTo(-W / 2, h - w / 2); fr.absarc(0, h - w / 2, W / 2, Math.PI, 0, true); fr.lineTo(W / 2, -0.04); fr.closePath(); fr.holes.push(sh);
      const place = (geo2: THREE.BufferGeometry, out: number) => geo2.rotateY(Math.PI / 2 - a).translate((apo + out) * Math.cos(a), yb, (apo + out) * Math.sin(a));
      frames.push(place(new THREE.ExtrudeGeometry(fr, { depth: 0.06, bevelEnabled: false }).translate(0, 0, -0.01), 0));
      holes.push(place(new THREE.ShapeGeometry(sh), 0.012));
    }
  });
  const fm = new THREE.Mesh(mergeGeometriesSafe(frames), stone); fm.castShadow = true; fm.name = '拱门龛石框'; g.add(fm);
  const hm = new THREE.Mesh(mergeGeometriesSafe(holes), new THREE.MeshStandardMaterial({ color: '#1d1b18', roughness: 1 })); hm.name = '拱门龛'; g.add(hm);
  // 塔台：八角毛石台，顶面就是原点
  const plat = new THREE.Mesh(meterUV(new THREE.CylinderGeometry(2.6, 2.75, 3.4, 8, 1).translate(0, -1.7 - 0.06, 0), 3), rubble); plat.rotation.y = Math.PI / 8; plat.castShadow = plat.receiveShadow = true; plat.name = '塔台'; g.add(plat);
  // 断口上的草和一丛小灌木
  const T = rings[rings.length - 1], tops = Math.min(...T.y);
  { const tg = buildSpeciesTree('kuzhu', 4242, { height: 1.8 }), lm = createLeafMaterial(0xffffff, speciesLeafTexture('kuzhu')), sg = new THREE.Group(); sg.add(new THREE.Mesh(tg.trunk, barkMaterial()), new THREE.Mesh(tg.leaves, lm)); sg.position.set(0.2, tops - 0.3, -0.1); sg.name = '断口上的小灌木'; g.add(sg); }
  const grass: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 40; k++) { const a = rnd() * Math.PI * 2, rr = 0.2 + rnd() * 0.65, hh = 0.25 + rnd() * 0.35; grass.push(new THREE.ConeGeometry(0.05, hh, 3).translate(rr * Math.cos(a), tops - 0.2 + hh / 2 + rnd() * 0.15, rr * Math.sin(a))); }
  const gm = new THREE.Mesh(mergeGeometriesSafe(grass), new THREE.MeshStandardMaterial({ color: '#6f7d48', roughness: 1 })); gm.name = '断口上的草'; g.add(gm);
  return g;
}

function mergeGeometriesSafe(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const norm = list.map((q) => { const n = q.index ? q.toNonIndexed() : q; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k); if (!n.getAttribute('uv')) n.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n.getAttribute('position').count * 2), 2)); if (!n.getAttribute('normal')) n.computeVertexNormals(); return n; });
  return mergeGeometries(norm)!;
}

/** 白石贴图：灰白石块（一皮约 0.35 米），竖向雨痕发灰，零星青苔、黑斑。一张 2 米 */
function whiteStoneTexture(): THREE.CanvasTexture {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d')!;
  let sd = 5; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  x.fillStyle = '#ddd8cc'; x.fillRect(0, 0, S, S);
  const row = S / (2 / 0.35);
  for (let y = 0; y < S; y += row) { let u = -r() * 60; while (u < S) { const w = 60 + r() * 70, v = 205 + r() * 30; x.fillStyle = `rgb(${v},${v - 4},${v - 12})`; x.fillRect(u + 2, y + 2, w - 4, row - 4); u += w; } }
  x.strokeStyle = 'rgba(90,85,75,0.5)'; x.lineWidth = 2; for (let y = 0; y < S; y += row) { x.beginPath(); x.moveTo(0, y); x.lineTo(S, y); x.stroke(); }
  for (let k = 0; k < 50; k++) { const u = r() * S, w = 3 + r() * 16, y0 = r() * S * 0.5, gr = x.createLinearGradient(0, y0, 0, y0 + S * (0.2 + r() * 0.5)); gr.addColorStop(0, 'rgba(60,58,52,0.22)'); gr.addColorStop(1, 'rgba(60,58,52,0)'); x.fillStyle = gr; x.fillRect(u, y0, w, S); }
  for (let k = 0; k < 90; k++) { x.fillStyle = r() < 0.5 ? `rgba(95,110,70,${0.15 + r() * 0.2})` : `rgba(40,38,34,${0.1 + r() * 0.15})`; x.beginPath(); x.ellipse(r() * S, r() * S, 3 + r() * 14, 2 + r() * 8, r() * 3, 0, Math.PI * 2); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(0.5, 0.5); return t;
}
