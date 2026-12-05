import * as THREE from 'three';
import { createHall, latticeTexture, type HallParams } from '../generators/hall';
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
export interface XilingBuilding { name: string; year: number; x: number; z: number; hall: HallParams }

export const XILING: XilingBuilding[] = [
  { // 封闭小屋，粉墙黛瓦，里面嵌印人画像石刻；一间、正面开门
    name: '仰贤亭', year: 1905, x: -1121, z: 899,
    hall: { width: 4.4, depth: 4.4, bays: 1, storeys: 1, storey1: 3.2, roofOver: 0.8, roofHeight: 1.9, lift: 0.35, front: 'window', back: 'wall', plainFront: ['door'], plainBack: ['wall'] },
  },
  { // OSM 轮廓 12 × 7；三开间平房，正面落地长窗
    name: '宝印山房', year: 1912, x: -1107, z: 887,
    hall: { width: 11.5, depth: 6.8, bays: 3, storeys: 1, storey1: 3.8, roofOver: 1.0, roofHeight: 2.3, lift: 0.4, front: 'lattice', back: 'wall' },
  },
  { // 1914 年重建，在山顶（今华严经塔处）；“四周皆为明窗”：单层，四面开窗（两山的窗见 sideWindows）。没有两层的记载
    name: '四照阁', year: 1914, x: -1128, z: 844,
    hall: { width: 7.2, depth: 7.2, bays: 3, storeys: 1, storey1: 3.8, roofOver: 1.0, roofHeight: 2.6, lift: 0.55, front: 'window', back: 'window', sillHeight: 0.9 },
  },
  { // 约 70 平方米（10 × 7 单层正好），砖木，依山取势、坐北朝南，前有门廊；名“隐闲楼”，但面积只够一层
    name: '题襟馆', year: 1914, x: -1110, z: 840,
    hall: { width: 10, depth: 7, bays: 3, storeys: 1, storey1: 3.8, roofOver: 1.0, roofHeight: 2.3, lift: 0.4, front: 'window', back: 'wall', sillHeight: 0.9 },
  },
];
const BASE = 0.45; // 台基露出地面
const MARGIN = 0.6; // 台基比墙外放

type HFn = (x: number, z: number) => number;
/** 地面标高：取房子正中的原地形（依山而建：上坡一半略挖进去，下坡一半露石砌台基） */
export const padOf = (H: HFn, b: XilingBuilding) => Math.round(H(b.x, b.z) * 10) / 10;
/** 地面：不铲平。只在台基外 0.8 米以内、比地面标高高的地方挖到地面标高（上坡一侧），再 1.5 米渐变回原地形；下坡一侧不填，露台基 */
export function xilingGround(H: HFn): HFn {
  const ss = THREE.MathUtils.smoothstep;
  const P = XILING.map((b) => ({ b, y: padOf(H, b), hw: b.hall.width / 2 + MARGIN + 0.8, hd: b.hall.depth / 2 + MARGIN + 0.8 }));
  return (x, z) => {
    let y = H(x, z);
    for (const p of P) {
      const d = Math.hypot(Math.max(Math.abs(x - p.b.x) - p.hw, 0), Math.max(Math.abs(z - p.b.z) - p.hd, 0));
      if (d < 1.5 && y > p.y) y += (p.y - y) * (1 - ss(d, 0, 1.5));
    }
    return y;
  };
}

/** 两山开窗（四照阁“四周皆为明窗”；createHall 两山只有白墙或敞开）：每山两樘格子窗，贴墙外 2 厘米，木框 */
function sideWindows(grp: THREE.Group, b: XilingBuilding, floor: number) {
  const lat = new THREE.MeshStandardMaterial({ map: latticeTexture(), roughness: 0.9 }), wood = new THREE.MeshStandardMaterial({ color: '#5a2c20', roughness: 0.85 });
  const hw = b.hall.width / 2, sill = b.hall.sillHeight ?? 0.9, h = b.hall.storey1 - sill - 0.6, w = b.hall.depth / 2 - 0.9;
  for (const sx of [-1, 1]) for (const oz of [-1, 1]) {
    const cz = b.z + oz * (b.hall.depth / 4), cy = floor + sill + h / 2, x = b.x + sx * (hw + 0.02);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), lat); p.rotation.y = sx * Math.PI / 2; p.position.set(x, cy, cz); grp.add(p);
    for (const [bw, bh, dy, dz] of [[0.1, h + 0.2, 0, -w / 2 - 0.05], [0.1, h + 0.2, 0, w / 2 + 0.05], [w, 0.1, h / 2 + 0.05, 0], [w, 0.1, -h / 2 - 0.05, 0]] /* 横框只到竖框里沿，不叠面 */) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.08, bh, bw), wood); f.position.set(x + sx * 0.02, cy + dy, cz + dz); grp.add(f);
    }
  }
}

/** 四座房子、石台基（往下埋到坡底以下）、正面台阶、几棵树 */
export function createXiling(H: HFn, G: HFn, label?: (t: string, x: number, y: number, z: number) => void): THREE.Group {
  const grp = new THREE.Group(); grp.name = '西泠印社（1915）';
  const stone = new THREE.MeshStandardMaterial({ color: '#8f8b80', roughness: 0.95, userData: { envScale: 0.3 } });
  for (const b of XILING) {
    const pad = padOf(H, b);
    const h = createHall({ ...b.hall, aged: 0.3, agedSeed: b.year });
    h.position.set(b.x, pad + BASE, b.z); h.name = b.name; grp.add(h);
    // 台基：顶面 pad + BASE，底面埋到台基范围里原地形最低处下 0.5 米（坡上看是石砌台地）
    const W = b.hall.width + 2 * MARGIN, D = b.hall.depth + 2 * MARGIN;
    let lo = pad;
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) lo = Math.min(lo, H(b.x - W / 2 + (W * i) / 8, b.z - D / 2 + (D * j) / 8));
    const bot = lo - 0.5, top = pad + BASE;
    const base = new THREE.Mesh(new THREE.BoxGeometry(W, top - bot, D), stone);
    base.position.set(b.x, (top + bot) / 2, b.z); base.castShadow = base.receiveShadow = true; base.name = `${b.name}台基`; grp.add(base);
    // 正面台阶：从台基顶一级级下到门前地面（坡上可能要好几级）
    { const zf = b.z + D / 2, fg = G(b.x, zf + 0.6), n = Math.max(2, Math.ceil((top - fg) / 0.16)), rise = (top - fg) / n;
      for (let k = 1; k <= n; k++) { const yt = top - k * rise, s = new THREE.Mesh(new THREE.BoxGeometry(1.8, yt - (fg - 0.6), 0.32), stone); s.position.set(b.x, (yt + fg - 0.6) / 2, zf + 0.16 + (k - 1) * 0.32); s.receiveShadow = true; grp.add(s); } }
    if (b.name === '四照阁') sideWindows(grp, b, top);
    label?.(`${b.name}（${b.year}）`, b.x, pad + 12, b.z);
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
