import * as THREE from 'three';
import { createHall, type HallParams } from '../generators/hall';
import { buildSpeciesTree, speciesLeafTexture, type Species } from '../generators/speciesTree';
import { barkMaterial, createLeafMaterial } from '../scene/vegetation';

/**
 * 西泠印社早期四座（约 1915，design/xiling.html 设计稿 1）。考据 docs/research/西泠印社.md。
 * 只做 1915 年已经有的四座：仰贤亭（1905）、宝印山房（1912）、四照阁和题襟馆（1914）。
 * 观乐楼（1920）、汉三老石室（1922）、鹤庐（1923）、华严经塔（1924，建在四照阁旧址）都还没有。
 * 坐标是主地图世界坐标（断桥原点，x 东、z 南），都朝南（+z）对湖。
 * 位置：宝印山房按 OSM 轮廓；四照阁放在今天华严经塔的位置（1924 年迁走以前的原址）；题襟馆在山顶平台、塔东（“左有观乐楼，右有题襟馆”）；
 * 仰贤亭在山川雨露图书室东边 [推测]。样子都是按文字推测（没找到 1915 年前后的照片）。
 */
export interface XilingBuilding { name: string; year: number; x: number; z: number; pad: number; hall: HallParams }

export const XILING: XilingBuilding[] = [
  { // 封闭小屋，粉墙黛瓦，里面嵌印人画像石刻；一间、正面开门
    name: '仰贤亭', year: 1905, x: -1121, z: 899, pad: 17.0,
    hall: { width: 4.4, depth: 4.4, bays: 1, storeys: 1, storey1: 3.2, roofOver: 0.8, roofHeight: 1.9, lift: 0.35, front: 'window', back: 'wall', plainFront: ['door'], plainBack: ['wall'] },
  },
  { // OSM 轮廓 12 × 7；三开间平房，正面落地长窗
    name: '宝印山房', year: 1912, x: -1107, z: 887, pad: 20.0,
    hall: { width: 11.5, depth: 6.8, bays: 3, storeys: 1, storey1: 3.8, roofOver: 1.0, roofHeight: 2.3, lift: 0.4, front: 'lattice', back: 'wall' },
  },
  { // 1914 年重建，在山顶（今华严经塔处）；“四照”：两层，四面开窗
    name: '四照阁', year: 1914, x: -1128, z: 844, pad: 23.0,
    hall: { width: 7.2, depth: 7.2, bays: 3, storeys: 2, storey1: 3.6, storey2: 3.0, upperInset: 0.5, skirtOver: 1.0, roofOver: 1.0, roofHeight: 2.4, lift: 0.55, front: 'window', back: 'window', sillHeight: 0.9 },
  },
  { // 约 70 平方米，砖木；又名隐闲楼：两层，上层白墙开窗
    name: '题襟馆', year: 1914, x: -1110, z: 840, pad: 23.0,
    hall: { width: 10, depth: 7, bays: 3, storeys: 2, storey1: 3.6, storey2: 3.0, upperInset: 0.4, skirtOver: 0.9, roofOver: 0.9, roofHeight: 2.2, lift: 0.4, front: 'window', back: 'wall', upperPlain: true, upperWin: { front: 'all' }, sillHeight: 0.9 },
  },
];
const BASE = 0.45; // 台基露出地面
const MARGIN = 0.6; // 台基比墙外放

type HFn = (x: number, z: number) => number;
/** 山顶平台（四照阁、题襟馆共用）：DEM 30 米一格抹平了山顶，最高处落在两座房子南边，削成一块平地 [推测] */
export const XILING_TOP = { x0: -1140, x1: -1098, z0: 830, z1: 874, y: 23.0, blend: 7 };
/** 台地：山顶平台；各房子台基外 1.5 米压平，再 4 米渐变回原地形 */
export function xilingGround(H: HFn): HFn {
  const ss = THREE.MathUtils.smoothstep, T = XILING_TOP;
  return (x, z) => {
    let y = H(x, z);
    { const d = Math.hypot(Math.max(T.x0 - x, x - T.x1, 0), Math.max(T.z0 - z, z - T.z1, 0)); if (d < T.blend) y += (T.y - y) * (1 - ss(d, 0, T.blend)); }
    for (const b of XILING) {
      const hw = b.hall.width / 2 + MARGIN + 1.5, hd = b.hall.depth / 2 + MARGIN + 1.5 + 1;
      const d = Math.hypot(Math.max(Math.abs(x - b.x) - hw, 0), Math.max(Math.abs(z - b.z) - hd, 0));
      if (d < 4) y += (b.pad - y) * (1 - ss(d, 0, 4));
    }
    return y;
  };
}

/** 四座房子、石台基（往下埋到坡底以下）、正面台阶、几棵树 */
export function createXiling(H: HFn, G: HFn, label?: (t: string, x: number, y: number, z: number) => void): THREE.Group {
  const grp = new THREE.Group(); grp.name = '西泠印社（1915）';
  const stone = new THREE.MeshStandardMaterial({ color: '#8f8b80', roughness: 0.95, userData: { envScale: 0.3 } });
  for (const b of XILING) {
    const h = createHall({ ...b.hall, aged: 0.3, agedSeed: b.year });
    h.position.set(b.x, b.pad + BASE, b.z); h.name = b.name; grp.add(h);
    // 台基：顶面 pad + BASE，底面埋到台基范围里原地形最低处下 0.5 米（坡上看是石砌台地）
    const W = b.hall.width + 2 * MARGIN, D = b.hall.depth + 2 * MARGIN;
    let lo = b.pad;
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) lo = Math.min(lo, H(b.x - W / 2 + (W * i) / 8, b.z - D / 2 + (D * j) / 8));
    const bot = lo - 0.5, top = b.pad + BASE;
    const base = new THREE.Mesh(new THREE.BoxGeometry(W, top - bot, D), stone);
    base.position.set(b.x, (top + bot) / 2, b.z); base.castShadow = base.receiveShadow = true; base.name = `${b.name}台基`; grp.add(base);
    // 正面台阶：三级
    for (let k = 0; k < 3; k++) {
      const sh = (BASE * (3 - k)) / 3, s = new THREE.Mesh(new THREE.BoxGeometry(1.8, sh + 0.5, 0.32), stone);
      s.position.set(b.x, b.pad + sh / 2 - 0.25, b.z + D / 2 + 0.16 + k * 0.32); s.receiveShadow = true; grp.add(s);
    }
    label?.(`${b.name}（${b.year}）`, b.x, b.pad + 12, b.z);
  }
  { // 树：山上樟、苦槠，房子边上让开
    const bark = barkMaterial(), leaf: Partial<Record<Species, THREE.MeshStandardMaterial>> = {};
    const T: [Species, number, number, number][] = [
      ['camphor', -1140, 860, 14], ['camphor', -1095, 860, 15], ['kuzhu', -1135, 905, 11], ['kuzhu', -1092, 898, 12],
      ['camphor', -1150, 880, 13], ['kuzhu', -1120, 826, 11], ['pine', -1098, 875, 12], ['camphor', -1140, 828, 13],
    ];
    T.forEach(([kind, x, z, hgt], i) => {
      const g = buildSpeciesTree(kind, 900 + i * 37, { height: hgt }), y = G(x, z) - 0.2;
      leaf[kind] ??= createLeafMaterial(0xffffff, speciesLeafTexture(kind));
      for (const [geo, mat] of [[g.trunk, bark], [g.leaves, leaf[kind]!]] as const) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = i * 1.9; m.castShadow = true; grp.add(m); }
    });
  }
  return grp;
}
