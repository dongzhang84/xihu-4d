import * as THREE from 'three';
import { createHall } from '../generators/hall';
import { createLeifengRuin } from '../generators/brickPagoda';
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
 *   八角形灰砖塔芯，剩两层多（底层 4.5、二层 3.6、上面残一截 2.4 米），顶上残堆长草和小灌木；底下一圈八角毛石台。形状照雷峰塔残芯的做法，尺寸小得多 [推测]。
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
    const ly = bgfTaLevel(H);
    const ta = createLeifengRuin({ baseRadius: 3.6, storeys: [4.5, 3.6, 2.4], taper: [1, 0.93, 0.87], undercut: 0, crown: 1.6, platform: { acrossFlats: 8, height: 0.5 }, brickColor: '#433e37', holeScale: 0.42 });
    ta.position.set(BGF_TA.x, ly - 0.45, BGF_TA.z); ta.rotation.y = 0.3; ta.name = '高峰塔（残塔）';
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
    label('华光庙（今灵顺寺）', cx, L + 9, P.z0 + 5); label('高峰塔（残塔）', BGF_TA.x, bgfTaLevel(H) + 14, BGF_TA.z);
  }
  return root;
}
