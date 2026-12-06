import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHall, latticeTexture, type HallParams } from '../generators/hall';
import { createGableHouse } from '../generators/gableHouse';
import { createGardenWall, agedWallTexture } from '../generators/gardenWall';
import { createStelePavilion } from '../generators/pavilion';
import { createTaihuStone } from '../generators/taihuStone';
import { createFlatBridge } from '../generators/flatBridge';
import { pavedPatch, pavedRibbon, squareTileTexture } from '../generators/paving';
import { buildTree, SHAPES } from '../generators/tree';
import { buildSpeciesTree, speciesLeafTexture, SPECIES, type Species } from '../generators/speciesTree';
import { barkMaterial, createLeafMaterial } from '../scene/vegetation';
import { hallOnPlinth, embankment, rubbleTexture, stoneSlabTexture, meterUV, stairsGeo } from './siteKit';

/**
 * 张公祠（今望湖楼址，约 1915；2026-12-05 设计稿 1，design/zhanggongci.html）。景点卡 docs/research/张公祠.md。
 * 1893 年奉旨为张曜建祠，1894 年完工；断桥北口往东沿湖：空地、志水堂（1909）、张公祠、上善庵（1928 年地图）。
 * 依据范鹏《现在的望湖楼真的是苏东坡笔下的望湖楼吗？——杭州张公祠历史影像解析》（杭州网 2023-03-17）里的照片和平面复原：
 * 湖上看（国家图书馆藏，民国初年）、轿夫（华纳尔 1904–1930）、池边（立德夫人 1903、伯施曼 1914、华纳尔）、
 * 池北和北厅（弗利尔 1910）、祠堂正面和平台（弗利尔 1910）、二我轩园内小院（民国初年）、1928 年地图。
 * 尺寸照作者按湖上照片的比例估算（东门宽当 1.5 米）：全宽 72.5、参考建筑（两层阁楼）宽 15、水榭宽 6.7、祠堂宽 10.8、阁楼西墙到水榭 20。
 * 园中三楼名"望湖楼、游湖楼、翠湖楼"（张曜曾孙张铭口述），是哪三栋、哪一栋叫望湖楼不知道 [待考]，模型不标。
 *
 * 局部坐标：u 沿湖岸朝东偏北 22°，v 从湖岸往里（朝北偏西）；原点 O 在今湖岸 (184, −100)。
 * 组内坐标 x = u、z = −v（正面朝湖 = +z，和 createHall 的正面一致）；组转 22°、放在 O。
 * 地面（用户 2026-12-05 选"压低成照片的样子"）：DEM 在这一带离岸 10–40 米升到 4–13 米（北山路路面都 6.5 米，树冠没扣干净），
 * 园子、祠堂、临湖小路到石函路一带都是湖边平地，取湖面上 1 米（用户："那个位置都是平地"；原先往北渐升是跟着假 DEM 走，删了）。
 * 平地一直铺过石函路，再往外 40 米内平滑接回原地形。正殿的高是石台基砌出来的，不是地势。临湖一线条石驳岸取直。
 */
export const ZG = { O: { x: 184, z: -100 }, ang: (22 * Math.PI) / 180 };
const C = Math.cos(ZG.ang), S = Math.sin(ZG.ang);
export const zgToW = (u: number, v: number): [number, number] => [ZG.O.x + u * C - v * S, ZG.O.z - u * S - v * C];
export const zgToL = (x: number, z: number): [number, number] => { const rx = x - ZG.O.x, rz = z - ZG.O.z; return [rx * C - rz * S, -rx * S - rz * C]; };

/** 园子范围（u），北墙线（离石函路 4–6 米） */
const UW = -36.5, UE = 36;
const vN = (u: number) => 47 + (u - UW) * 0.138;
/** 志水堂（西邻）u 范围 */
const ZW0 = -72, ZW1 = -38.5;
/** 方池（v 5.0–16.4）；池东一条石板走道到云墙门 */
const POND = { u0: -20.5, u1: 3.8, v0: 5.0, v1: 16.4 };
// 12-05 晚用户："张公祠面前的小路出去还有一小块陆地，才进入湖水"——驳岸从路边（v 0.3）往湖里挪 3 米，路和驳岸之间一条草地
const LAKE_Y = -1.3, GARDEN = 1.0, SHORE_V = -2.7;
const sm = THREE.MathUtils.smoothstep;
/** 驳岸线（局部 u 范围、落坡折线的 v）：主地图局部地面把附近格点吸到这条线上，高低交界走直线不走台阶 */
export const ZG_BANK = { u0: -84, u1: 42, v: SHORE_V - 0.45 }; // 驳岸外立面（SHORE_V − 0.55）里面 0.1 米

/** 设计地面（目标，局部坐标） */
function target(u: number, v: number): number {
  if (v < SHORE_V - 0.45) return LAKE_Y; // 落坡线在驳岸外立面里 0.1 米（同 ZG_BANK.v），不能在驳岸里侧先落（12-05 晚：原来这里先落，驳岸里侧一排锯齿）
  if (u > POND.u0 && u < POND.u1 && v > POND.v0 && v < POND.v1) return -1.0; // 池底（水面 = 湖面 0）
  return GARDEN;
}
/** 设计地面（世界坐标）。H 是原地形 */
/** 平地范围：外墙外再 PAD 米（北边过石函路）；再往外 BLEND 米内平滑接回原地形（12-05 进主地图时收窄，免得压到断桥北口） */
const PAD = 12, PADN = 22, BLEND = 30;
/** 改过地面的整个范围（局部坐标），主地图铺局部地面用 */
export const ZG_REGION = { u0: ZW0 - PAD - BLEND, u1: UE + PAD + BLEND, v0: -6 - BLEND, v1: vN(UE + PAD) + PADN + BLEND };
export function zgGround(H: (x: number, z: number) => number): (x: number, z: number) => number {
  const UA = ZW0 - PAD, UB = UE + PAD, VA = -6;
  return (x, z) => {
    const [u, v] = zgToL(x, z), vb = vN(Math.max(UA, Math.min(UB, u))) + PADN; // 过石函路
    const cu = Math.max(UA, Math.min(UB, u)), cv = Math.max(VA, Math.min(vb, v));
    const d = Math.hypot(u - cu, v - cv);
    const h = H(x, z);
    // 湖里：只压不垫（原来湖底比 −1.3 深的不动）。驳岸外 3 米内从园地平滑落到湖底——原来一步从 1 米跳到 −1.3，1 米格子斜着切出一排锯齿，
    // 驳岸两头外面接自然湖岸也是一道硬坎（12-05 晚用户："岸非常突兀……变成陆地下的锯齿状，要smooth链接"）
    // 驳岸那一段：落坡收在驳岸底下（v 从 +0.3 到 −0.3，驳岸挡住）；驳岸两头往外 12 米内放宽到 7 米的缓坡，自然接回湖岸
    const dEnd = Math.max(-84 - u, u - 42, 0), wid = 0.5 + 6.5 * sm(dEnd, 0, 12), v0 = SHORE_V - 0.45 + 0.75 * sm(dEnd, 0, 12); // 起点在压顶底下（压顶 v SHORE_V−0.63…+0.03），折线的锯齿压在压顶下
    const t = cv < v0 ? Math.min(h, GARDEN + (LAKE_Y - GARDEN) * sm(v0 - cv, 0, wid)) : target(cu, cv);
    const r = d <= 0 ? t : t + (h - t) * sm(d, 0, BLEND);
    // 驳岸外面（湖里）不许高过落坡：过渡带往外接回原地形时，原地形沿岸那道假土埂（北岸削到 1 米后正好高出水面）在驳岸外冒出一片地
    //（12-05 晚用户截图："自然的被截掉后变成陆地下的锯齿状"）。驳岸两头外 12–30 米内放开，交给自然湖岸
    if (v < v0 && dEnd < 30) { const cap = GARDEN + (LAKE_Y - GARDEN) * sm(v0 - v, 0, wid); return r + (Math.min(r, cap) - r) * (1 - sm(dEnd, 12, 30)); }
    return r;
  };
}

/** 太湖石 [u, v, 高, 种子]：生成前要 await prebuildTaihu(ZG_TAIHU.map(([, , h, sd]) => [h, sd]))（踩坑 P05） */
export const ZG_TAIHU: [number, number, number, number][] = [[-16.5, 19.0, 2.4, 31], [-12.2, 20.2, 1.6, 33], [-3.0, 19.4, 2.0, 35], [1.6, 20.6, 1.4, 32], [9.2, 21.0, 2.6, 34], [17.8, 15.5, 2.0, 36], [10.0, 13.6, 1.3, 30]];

/** 园里满铺的细碎石（伯施曼 1914、弗利尔 1910：浅灰细碎石，散铺，不分格、不嵌瓦）—— 一张贴图 1 米 */
export function gravelTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d')!;
  let sd = 61; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  g.fillStyle = '#6f6b63'; g.fillRect(0, 0, 512, 512);
  for (let k = 0; k < 7000; k++) {
    const x = r() * 512, y = r() * 512, a = 3 + r() * 6, v = r() < 0.4 ? 185 + r() * 40 : 125 + r() * 50;
    g.fillStyle = `rgb(${v | 0},${(v - 2) | 0},${(v - 7) | 0})`; g.beginPath(); g.ellipse(x, y, a, a * (0.6 + r() * 0.35), r() * 3, 0, Math.PI * 2); g.fill();
  }
  for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '70,68,62' : '190,186,176'},${0.04 + r() * 0.05})`; g.beginPath(); g.ellipse(r() * 512, r() * 512, 30 + r() * 80, 20 + r() * 60, r() * 3, 0, Math.PI * 2); g.fill(); } // 深浅斑
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
/** 临湖墙外小路（轿夫照片 1904–30、立德夫人）：泥土路，两边草，靠墙一侧一溜窄条石。横向 0..1 = 路宽 2.4 米（0 靠墙），一张贴图沿路 2.4 米 */
function lakePathTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!, pm = 256 / 2.4;
  let sd = 29; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  for (let y = 0; y < 256; y++) { const e = Math.min(y, 255 - y) / 40, w = Math.min(1, e); g.fillStyle = `rgb(${Math.round(92 + 36 * w)},${Math.round(104 + 12 * w)},${Math.round(62 + 30 * w)})`; g.fillRect(0, y, 256, 1); } // 两边草、中间土
  for (let k = 0; k < 2500; k++) { const x = r() * 256, y = r() * 256, e = Math.min(y, 255 - y); const grass = e < 40 && r() < 1 - e / 40; g.fillStyle = grass ? `rgba(${70 + r() * 30},${100 + r() * 30},${50 + r() * 20},.6)` : `rgba(${120 + r() * 40},${108 + r() * 30},${88 + r() * 25},.5)`; g.fillRect(x, y, 1 + r() * 2, grass ? 2 + r() * 4 : 1 + r() * 2); }
  const y0 = 0.7 * pm, h = 0.42 * pm; // 条石：离墙 0.7 米，宽 0.42 米，每块 0.6–1.0 米长
  g.fillStyle = '#3e3b35'; g.fillRect(0, y0, 256, h);
  for (let x = 0; x < 256;) { const L = (0.6 + r() * 0.4) * pm, v = 150 + r() * 30; g.fillStyle = `rgb(${v | 0},${(v - 4) | 0},${(v - 12) | 0})`; g.fillRect(x + 1.5, y0 + 1.5, Math.min(L, 256 - x) - 3, h - 3); x += L; }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 8; return t;
}
/** 条石砌台壁（弗利尔 1910 正殿台基：一层层 30 厘米高的灰条石，长短错缝，石面深浅不一、有雨水竖向污痕，墙脚发暗）—— 一张贴图 2 米 */
export function ashlarTexture(seed = 37): THREE.CanvasTexture {
  const S = 512, pm = S / 2, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!;
  let sd = seed; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  g.fillStyle = '#34322e'; g.fillRect(0, 0, S, S);
  for (let row = 0, y = 0; y < S; row++) {
    const h = 0.32 * pm; let x = -r() * 0.6 * pm;
    while (x < S) {
      const L = (0.45 + r() * 0.55) * pm, v = 92 + r() * 34, w = r() * 6;
      g.fillStyle = `rgb(${(v + w) | 0},${(v + w * 0.5) | 0},${(v - 4) | 0})`; g.fillRect(x + 2.5, y + 2.5, L - 5, h - 5);
      for (let k = 0; k < 60; k++) { const q = v + (r() - 0.5) * 40; g.fillStyle = `rgba(${q | 0},${q | 0},${(q - 4) | 0},0.45)`; g.fillRect(x + 3 + r() * (L - 8), y + 3 + r() * (h - 8), 1 + r() * 3, 1 + r() * 3); }
      g.fillStyle = 'rgba(255,255,255,0.06)'; g.fillRect(x + 2.5, y + 2.5, L - 5, 2); // 上棱受光
      x += L;
    }
    y += h;
  }
  for (let k = 0; k < 10; k++) { const x = r() * S, w = 20 + r() * 50, y0 = r() * S * 0.6, gr = g.createLinearGradient(0, y0, 0, y0 + 80 + r() * 200); gr.addColorStop(0, 'rgba(30,30,26,0.28)'); gr.addColorStop(1, 'rgba(30,30,26,0)'); g.fillStyle = gr; g.fillRect(x, y0, w, 300); } // 雨水污痕
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.repeat.set(0.5, 0.5); return t;
}
/** 平地上的一块铺地（局部坐标，组内 x = u、z = −v），可带洞 */
function flatPatch(poly: [number, number][], holes: [number, number][][], y: number): THREE.BufferGeometry {
  const sh = new THREE.Shape(poly.map(([u, v]) => new THREE.Vector2(u, v)));
  for (const h of holes) sh.holes.push(new THREE.Path(h.map(([u, v]) => new THREE.Vector2(u, v))));
  const g = new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2); g.translate(0, y, 0); // (u, v) → (x = u, z = −v)
  return meterUV(g, 1);
}

type Tree = { kind: Species | 'willow'; u: number; v: number; h: number };

export function createZhanggongci(H: (x: number, z: number) => number, label?: (t: string, x: number, y: number, z: number) => void, opt: { foundation?: boolean } = {}): THREE.Group {
  const root = new THREE.Group(); root.name = '张公祠';
  const G = zgGround(H);
  const grp = new THREE.Group(); grp.name = '张公祠·本地'; grp.position.set(ZG.O.x, 0, ZG.O.z); grp.rotation.y = ZG.ang; root.add(grp);
  const GL = (lx: number, lz: number) => G(...zgToW(lx, -lz)); // 组内坐标的地面
  const gU = (u: number, v: number) => G(...zgToW(u, v));
  const tag = (t: string, u: number, v: number, y: number) => { if (!label) return; const [x, z] = zgToW(u, v); label(t, x, y, z); };

  const WALL = '#d8d3c7';
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#a8a49a', roughness: 0.92 });
  const rubble = rubbleTexture(); rubble.repeat.set(1, 1);
  const rubbleMat = new THREE.MeshStandardMaterial({ map: rubble, roughness: 0.95 });
  const slabTex = stoneSlabTexture(9); const slabMat = new THREE.MeshStandardMaterial({ map: slabTex, roughness: 0.92 });
  const gravelMat = new THREE.MeshStandardMaterial({ map: gravelTexture(), color: '#aaa69d', roughness: 0.97 }) /* 压暗：照片里碎石是浅灰，不是白 */;
  const ashlarMat = new THREE.MeshStandardMaterial({ map: ashlarTexture(), color: '#7a7771', roughness: 0.95 }); // 条石台壁：几何 UV 用米（meterUV(g, 1)）
  const stepMat = new THREE.MeshStandardMaterial({ map: stoneSlabTexture(13), color: '#8e8a83', roughness: 0.93 }); // 长条石踏步：UV 一张 4 米
  const railMat = new THREE.MeshStandardMaterial({ map: agedWallTexture(173, 0.7, 0.1), color: '#8a857b', roughness: 0.95 });
  const brickMat = new THREE.MeshStandardMaterial({ map: squareTileTexture(), color: '#a3a29c', roughness: 0.93 }); // 祠堂院子、台面：方砖墁地（弗利尔 1910 正殿前院、前廊）
  const tileCap = new THREE.MeshStandardMaterial({ color: '#1d1e1f', roughness: 0.9, userData: { envScale: 0.25 } });
  const plaster = new THREE.MeshStandardMaterial({ map: agedWallTexture(141, 0.55), color: WALL, roughness: 0.97 });
  const latMat = new THREE.MeshStandardMaterial({ map: latticeTexture(), roughness: 0.9, side: THREE.DoubleSide });

  // ---------------- 墙 ----------------
  { // 张公祠外墙一圈：临湖长白墙（东门 1.5、西门 3.3、祠门 [推测]），西、北、东三面；北墙顺坡
    const ring: [number, number][] = [[UW, -4], [UE, -4], [UE, -vN(UE)], [UW, -vN(UW)], [UW, -4]];
    const w = createGardenWall({ path: ring, height: 3.2, thick: 0.42, seed: 141, color: WALL, aged: 0.6,
      gates: [{ a: [-30.6, -4], b: [-27.3, -4] }, { a: [12.65, -4], b: [14.15, -4] }, { a: [27.6, -4], b: [29.8, -4] }] }, GL);
    w.name = '张公祠外墙（临湖长墙）'; grp.add(w);
    // 园子和祠堂之间的隔墙（矮 0.25，墙帽不和外墙同高叠面），中间一门
    const d = createGardenWall({ path: [[21.4, -4.05], [21.4, -vN(21.4) + 0.05]], height: 2.95, thick: 0.36, seed: 142, color: WALL, aged: 0.6,
      gates: [{ a: [21.4, -27.6], b: [21.4, -29.0] }] }, GL);
    d.name = '园祠隔墙'; grp.add(d);
    // 志水堂院墙 [推测：照民国初年断桥北口往东照片，只见高白墙和墙里两层屋顶]
    const zr: [number, number][] = [[ZW0, -4], [ZW1, -4], [ZW1, -vN(ZW1)], [ZW0, -vN(ZW0)], [ZW0, -4]];
    const z = createGardenWall({ path: zr, height: 3.6, thick: 0.42, seed: 143, color: '#dcd8ce', aged: 0.45, gates: [{ a: [-59.2, -4], b: [-56.8, -4] }] }, GL);
    z.name = '志水堂院墙'; grp.add(z);
  }

  // ---------------- 临湖：条石驳岸、湖边小路、柳 ----------------
  {
    const bank = embankment([[-84, -SHORE_V], [42, -SHORE_V]], 0.55, GARDEN + 0.04, LAKE_Y - 0.3, 1);
    meterUV(bank, 2); const bm = rubbleMat.clone(); bm.side = THREE.DoubleSide; const m = new THREE.Mesh(bank, bm); m.name = '临湖条石驳岸'; grp.add(m); // 双面：embankment 的外立面朝里，单面从湖上看被剔掉，露出地面的竖墙（12-05 晚）
    const cap = new THREE.Mesh(new THREE.BoxGeometry(126.3, 0.14, 0.66).translate(-21, GARDEN + 0.09, -SHORE_V + 0.3), slabMat); cap.name = '驳岸压顶'; meterUV(cap.geometry as THREE.BufferGeometry, 2); grp.add(cap);
    const rib = pavedRibbon([[-84, -2.05], [42, -2.05]], 2.4, GL, 0.03, 0);
    { const p = rib.surface.getAttribute('position'), uv = new Float32Array(p.count * 2); // 沿路每 2.4 米一张，横向 0（靠墙 z = −3.25）到 1（靠水）
      for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) / 2.4; uv[i * 2 + 1] = 1 - (p.getZ(i) + 3.25) / 2.4; }
      rib.surface.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); }
    const pm = new THREE.Mesh(rib.surface, new THREE.MeshStandardMaterial({ map: lakePathTexture(), color: '#b4ada2', roughness: 0.97 })); pm.name = '湖边小路（泥路、靠墙一溜条石）'; grp.add(pm);
  }

  // ---------------- 方池、池岸、石板走道、碎石场 ----------------
  {
    const P = POND, t = 0.45, top = GARDEN + 0.06, bot = -1.15, geos: THREE.BufferGeometry[] = [];
    const L = P.u1 - P.u0 + 2 * t, D = P.v1 - P.v0;
    geos.push(new THREE.BoxGeometry(L, top - bot, t).translate((P.u0 + P.u1) / 2, (top + bot) / 2, -(P.v0 - t / 2)));
    geos.push(new THREE.BoxGeometry(L, top - bot, t).translate((P.u0 + P.u1) / 2, (top + bot) / 2, -(P.v1 + t / 2)));
    geos.push(new THREE.BoxGeometry(t, top - bot, D).translate(P.u0 - t / 2, (top + bot) / 2, -(P.v0 + P.v1) / 2));
    geos.push(new THREE.BoxGeometry(t, top - bot, D).translate(P.u1 + t / 2, (top + bot) / 2, -(P.v0 + P.v1) / 2));
    const g = mergeGeometries(geos.map((q) => q.toNonIndexed())); meterUV(g, 2);
    grp.add(Object.assign(new THREE.Mesh(g, rubbleMat), { name: '方池石岸' }));
    // 池东石板走道（池岸到云墙），池北碎石场（太湖石、矮树，弗利尔 1910）
    const walk = pavedPatch([[P.u1 + t, -P.v0 + 0.5], [6.0 - 0.2, -P.v0 + 0.5], [6.0 - 0.2, -P.v1 - t], [P.u1 + t, -P.v1 - t]], GARDEN + 0.04);
    meterUV(walk, 3); grp.add(Object.assign(new THREE.Mesh(walk, slabMat), { name: '池东石板走道' }));
    // 园内满铺细碎石（照片里园子没有草地）：外墙里、隔墙西，方池挖空
    const gN = (u: number) => vN(u) - 0.25;
    const yard = flatPatch([[UW + 0.25, 4.25], [21.2, 4.25], [21.2, gN(21.2)], [UW + 0.25, gN(UW + 0.25)]], [[[P.u0 - t, P.v0 - t], [P.u1 + t, P.v0 - t], [P.u1 + t, P.v1 + t], [P.u0 - t, P.v1 + t]]], GARDEN + 0.015);
    grp.add(Object.assign(new THREE.Mesh(yard, gravelMat), { name: '园内细碎石铺地' }));
    // 祠堂三进的院子：方砖墁地
    const court = flatPatch([[21.6, 4.25], [UE - 0.25, 4.25], [UE - 0.25, gN(UE - 0.25)], [21.6, gN(21.6)]], [], GARDEN + 0.015);
    grp.add(Object.assign(new THREE.Mesh(court, brickMat), { name: '祠堂院子方砖铺地' }));
    tag('方池（木栏平板曲桥）', -8, 10.5, 6);
  }

  // ---------------- 平板曲桥（石墩、条石桥面、木栏，立德夫人 1903、伯施曼 1914）----------------
  {
    const mats = { deck: slabMat, pier: stoneMat };
    const a = createFlatBridge({ path: [[-12.6, -10.6], [-12.6, -11.6], [-4.05, -11.6], [-4.05, -13.8], [P_END(), -13.8]], width: 1.4, deckY: 0.88, rail: 'wood', span: 1.9, openEnds: 0.62 }, mats);
    a.name = '曲桥'; grp.add(a);
    const b = createFlatBridge({ path: [[-8.4, -12.33], [-8.4, -POND.v1 - 0.6]], width: 1.2, deckY: 0.85, rail: 'wood', span: 1.9, openEnds: 0.6 }, mats);
    b.name = '曲桥北支'; grp.add(b);
  }
  function P_END() { return POND.u1 + 0.8; }

  // ---------------- 两层阁楼（文中"参考建筑"，宽 15；湖上看墙里露上层，下层墙上开小门停船）----------------
  {
    const hp: HallParams = { width: 15, depth: 6.6, bays: 5, storeys: 2, storey1: 3.9, storey2: 3.0, upperInset: 0.25, skirtOver: 0.7,
      roofOver: 1.25, roofHeight: 2.6, lift: 0.95, front: 'window', back: 'window', sillHeight: 1.0, wallColor: WALL, aged: 0.4, agedSeed: 151 };
    const o = createHall(hp); o.position.set(13.4, GARDEN + 0.15, -(5.0 + 3.3)); o.name = '两层阁楼（参考建筑）'; grp.add(o);
    // 上层两山也满开格子窗（池边照片：歇山山面下一排窗、平座栏杆）：贴在上层山墙外皮外 6 厘米
    { const uw = hp.width / 2 - hp.upperInset!, ud = hp.depth / 2 - hp.upperInset!, uy = hp.storey1 + 0.7, H2 = hp.storey2!;
      for (const sx of [1, -1]) { const pane = new THREE.Mesh(new THREE.PlaneGeometry(ud * 2 - 0.5, H2 - 0.45).rotateY(sx * Math.PI / 2), latMat); pane.position.set(sx * (uw + 0.06), uy + (H2 - 0.45) / 2 + 0.1, 0); o.add(pane); } }
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(15.5, 0.6, 7.1).translate(13.4, GARDEN + 0.15 - 0.3 + 0.0, -(5.0 + 3.3)), stoneMat); plinth.name = '阁楼台基'; grp.add(plinth);
    // 西山墙（朝池）一扇方漏窗（照片：石框、满格花心）
    const win = new THREE.Group();
    win.add(new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.5, 1.5), stoneMat), new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.2).rotateY(-Math.PI / 2).translate(-0.05, 0, 0), latMat));
    win.position.set(13.4 - 7.5 - 0.04, GARDEN + 0.15 + 1.9, -(5.0 + 3.3)); grp.add(win);
    tag('两层阁楼（参考建筑，宽约 15 米）', 13.4, 8.3, GARDEN + 11);
  }

  // ---------------- 水榭（池南、贴湖墙，宽约 6.7，四面敞开、翼角高翘）----------------
  {
    const base = new THREE.Mesh(new THREE.BoxGeometry(6.4, GARDEN + 0.1 + 1.2, 4.9).translate(-12.6, (GARDEN + 0.1 - 1.2) / 2, -8.0), rubbleMat); meterUV(base.geometry as THREE.BufferGeometry, 2); base.name = '水榭台基'; grp.add(base);
    const topS = new THREE.Mesh(new THREE.BoxGeometry(6.44, 0.06, 4.94).translate(-12.6, GARDEN + 0.13, -8.0), slabMat); topS.name = '水榭台面'; grp.add(topS);
    const o = createHall({ width: 5.6, depth: 4.0, bays: 3, storeys: 1, storey1: 3.1, roofOver: 1.0, roofHeight: 2.1, lift: 0.9, front: 'open', back: 'open', sides: 'open', wallColor: WALL });
    o.position.set(-12.6, GARDEN + 0.16, -8.0); o.name = '水榭'; grp.add(o);
    // 一圈矮木栏（照片：柱间格子栏）；北面留口接曲桥
    const rails: THREE.BufferGeometry[] = [];
    const rail = (x0: number, z0: number, x1: number, z1: number) => { const L = Math.hypot(x1 - x0, z1 - z0), g = new THREE.BoxGeometry(L, 0.55, 0.06).rotateY(-Math.atan2(z1 - z0, x1 - x0)).translate((x0 + x1) / 2, GARDEN + 0.16 + 0.3, (z0 + z1) / 2); rails.push(g); };
    rail(-15.4, -6.0, -9.8, -6.0); rail(-15.4, -6.0, -15.4, -10.0); rail(-9.8, -6.0, -9.8, -10.0); rail(-15.4, -10.0, -13.25, -10.0); rail(-11.95, -10.0, -9.8, -10.0); // 栏杆穿柱中线（不和柱面叠）
    grp.add(Object.assign(new THREE.Mesh(mergeGeometries(rails), latMat), { name: '水榭栏杆' }));
    tag('水榭', -12.6, 8, GARDEN + 7);
  }

  // ---------------- 云墙（阁楼北、池东，波浪墙顶，葫芦、海棠漏窗，六角门洞；二我轩园内小院、华纳尔池边）----------------
  {
    const v0 = 11.95, v1 = 24.0, L = v1 - v0, h = 2.7, amp = 0.32, wl = 4.0;
    const topAt = (s: number) => h + amp * Math.sin((s / wl) * Math.PI * 2 + 0.5);
    const sh = new THREE.Shape(); sh.moveTo(0, -0.3); sh.lineTo(L, -0.3); // 墙脚埋 0.3
    for (let s = L; s >= 0; s -= 0.25) sh.lineTo(s, topAt(s));
    sh.lineTo(0, -0.3);
    const holes: { s: number; kind: 'door' | 'gourd' | 'begonia' | 'square' }[] = [{ s: 0.95, kind: 'gourd' }, { s: 2.25, kind: 'door' }, { s: 3.75, kind: 'begonia' }, { s: 7.2, kind: 'square' }, { s: 10.2, kind: 'gourd' }];
    const holePath = (c: number, kind: string, shrink = 0) => {
      const p = new THREE.Path();
      if (kind === 'door') { const w = 0.55 - shrink, y0 = -0.3, y1 = 2.05 - shrink, k = 0.25; p.moveTo(c - w + k, y0); p.lineTo(c + w - k, y0); p.lineTo(c + w, 0.5); p.lineTo(c + w, y1 - 0.4); p.lineTo(c + w - k, y1); p.lineTo(c - w + k, y1); p.lineTo(c - w, y1 - 0.4); p.lineTo(c - w, 0.5); p.lineTo(c - w + k, y0); return p; } // 六角（长八角）门洞
      if (kind === 'gourd') { p.absarc(c, 1.25, 0.26, -Math.PI / 2, Math.PI * 1.5, false); return p; }
      if (kind === 'begonia') { p.absellipse(c, 1.45, 0.34, 0.42, 0, Math.PI * 2, false, 0); return p; }
      p.moveTo(c - 0.4, 1.0); p.lineTo(c + 0.4, 1.0); p.lineTo(c + 0.4, 1.8); p.lineTo(c - 0.4, 1.8); p.lineTo(c - 0.4, 1.0); return p;
    };
    for (const q of holes) { sh.holes.push(holePath(q.s, q.kind)); if (q.kind === 'gourd') sh.holes.push(((): THREE.Path => { const p = new THREE.Path(); p.absarc(q.s, 1.72, 0.18, -Math.PI / 2, Math.PI * 1.5, false); return p; })()); }
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.3, bevelEnabled: false, curveSegments: 20 }).translate(0, 0, -0.15);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) / 6, uv.getY(k) / h);
    const wall = new THREE.Group(); wall.add(new THREE.Mesh(g, plaster));
    // 墙帽：沿波浪顶一条黑瓦压顶（上 0.13、下 0.03，宽 0.62）
    const capS = new THREE.Shape(); capS.moveTo(-0.15, topAt(0) - 0.03);
    for (let s = 0; s <= L + 0.001; s += 0.25) capS.lineTo(s, topAt(s) + 0.13);
    capS.lineTo(L + 0.15, topAt(L) + 0.13); capS.lineTo(L + 0.15, topAt(L) - 0.03);
    for (let s = L; s >= 0; s -= 0.25) capS.lineTo(s, topAt(s) - 0.03);
    const cg = new THREE.ExtrudeGeometry(capS, { depth: 0.62, bevelEnabled: false }).translate(0, 0, -0.31);
    wall.add(new THREE.Mesh(cg, tileCap));
    // 漏窗花心（深色木格，嵌在洞里），门洞一圈石门套
    for (const q of holes) {
      if (q.kind === 'door') { const ring = new THREE.Shape(), c = q.s, w = 0.51, k = 0.25, y1 = 2.01; /* 门套：底下开口的一圈（不和墙洞底叠），洞口比墙洞小 4 厘米（侧面不叠） */
        ring.moveTo(c - 0.7, -0.32); ring.lineTo(c - w + k, -0.32); ring.lineTo(c - w, 0.5); ring.lineTo(c - w, y1 - 0.4); ring.lineTo(c - w + k, y1); ring.lineTo(c + w - k, y1); ring.lineTo(c + w, y1 - 0.4); ring.lineTo(c + w, 0.5); ring.lineTo(c + w - k, -0.32); ring.lineTo(c + 0.7, -0.32); ring.lineTo(c + 0.7, 2.2); ring.lineTo(c - 0.7, 2.2); ring.lineTo(c - 0.7, -0.32); wall.add(new THREE.Mesh(new THREE.ExtrudeGeometry(ring, { depth: 0.38, bevelEnabled: false }).translate(0, 0, -0.19), stoneMat), new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.1, 0.5).translate(q.s, 0.03, 0), stoneMat)); continue; } // 石门槛
      const pg = q.kind === 'square' ? new THREE.PlaneGeometry(0.8, 0.8).translate(q.s, 1.4, 0) : q.kind === 'begonia' ? new THREE.CircleGeometry(1, 24).scale(0.34, 0.42, 1).translate(q.s, 1.45, 0) : mergeGeometries([new THREE.CircleGeometry(0.26, 20).translate(q.s, 1.25, 0), new THREE.CircleGeometry(0.18, 20).translate(q.s, 1.72, 0)]);
      wall.add(new THREE.Mesh(pg, latMat));
    }
    wall.position.set(6.0, gU(6, (v0 + v1) / 2) - 0.02, -v0); wall.rotation.y = Math.PI / 2; wall.name = '云墙（葫芦、海棠漏窗，六角门洞）'; grp.add(wall);
    // 小院北头接一道矮墙到园祠隔墙（围成阁楼北边小院）
    const n = createGardenWall({ path: [[6.0, -v1], [21.32, -v1]], height: 2.5, thick: 0.32, seed: 144, color: WALL, aged: 0.6, gates: [{ a: [13, -v1], b: [14.3, -v1] }] }, GL);
    n.name = '小院北墙'; grp.add(n);
    tag('云墙小院', 13.5, 18, GARDEN + 5);
  }

  // ---------------- 北厅（池北，五开间、前廊、块石台；弗利尔 1910）----------------
  {
    const hp: HallParams = { width: 14.4, depth: 7.4, bays: 5, storeys: 1, storey1: 3.7, veranda: 1.1, roofOver: 1.1, roofHeight: 2.5, lift: 0.75, front: 'lattice', back: 'window', wallColor: WALL, aged: 0.35, agedSeed: 152 };
    const o = hallOnPlinth(hp, { plinth: 0.95, steps: 'front', stepW: 3.2, stone: rubbleMat, floor: slabMat, name: '北厅' });
    o.position.set(-6.6, GARDEN, -28.3); grp.add(o);
    tag('北厅', -6.6, 28.3, GARDEN + 8);
  }
  // ---------------- 池西两层楼（湖上照片左边大歇山顶）----------------
  {
    const o = hallOnPlinth({ width: 8.6, depth: 8.6, bays: 3, storeys: 2, storey1: 3.6, storey2: 3.0, upperInset: 0.6, skirtOver: 1.0, roofOver: 1.25, roofHeight: 2.8, lift: 0.95, front: 'lattice', back: 'window', wallColor: WALL, aged: 0.4, agedSeed: 153 },
      { plinth: 0.45, steps: 'front', stepW: 2.4, stone: stoneMat, name: '池西两层楼' });
    o.position.set(-25.8, GARDEN, -25.6); grp.add(o);
    tag('池西两层楼', -25.8, 25.6, GARDEN + 11);
  }
  // ---------------- 西北角小屋 [推测：平面图上一块] ----------------
  {
    const u = -29.6, v = 38.2, y = Math.max(gU(u - 4, v + 2.6), gU(u + 4, v + 2.6));
    const o = createGableHouse({ width: 8, depth: 5, wallHeight: 3.3, roofHeight: 1.8, front: 'doorWindows', back: 'windows2', base: 0.25, sink: 2.2, wallColor: WALL, aged: 0.45, agedSeed: 154, pier: false, sideWindows: true }, rubbleMat);
    o.position.set(u, y, -v); o.name = '西北小屋'; grp.add(o);
  }
  // ---------------- 北边高台方亭（靠石函路，地基很高；湖上照片）----------------
  {
    const u = 12.5, v = 43.4, g0 = Math.max(gU(u, v + 2), gU(u, v - 2)) + 0.2;
    const pav = createStelePavilion({ sides: 4, span: 3.0, columnHeight: 2.9, overhang: 0.95, roofHeight: 2.0, baseHeight: 1.7, steps: true, content: 'none' }, gU(u, v - 3) - 0.6, g0);
    pav.position.set(u, 0, -v); pav.name = '北亭（高台）'; grp.add(pav);
    // 做旧（用户：北亭要做旧一点）：瓦褪成灰、木作发暗发灰、石台和台阶用带水渍的旧石
    const oldStone = new THREE.MeshStandardMaterial({ map: agedWallTexture(171, 0.6, 0.15), color: '#c2bdb2', roughness: 0.97 }), done = new Map<THREE.Material, THREE.Material>();
    pav.traverse((q) => {
      if (!(q instanceof THREE.Mesh) || Array.isArray(q.material)) return;
      const m0 = q.material as THREE.MeshStandardMaterial; if (!m0.color) return;
      if (!done.has(m0)) {
        let m: THREE.Material;
        if (m0.userData?.roof) { const c = m0.clone(); c.color.lerp(new THREE.Color('#8f8d86'), 0.45); m = c; }
        else if (!m0.map && m0.color.r + m0.color.g + m0.color.b > 1.2) m = oldStone; // 石柱、柱础
        else { const c = m0.clone(); c.color.multiplyScalar(0.78).lerp(new THREE.Color('#5a5049'), 0.35); m = c; }
        done.set(m0, m);
      }
      q.material = done.get(m0)!;
      if (q.material === oldStone) { // 大块（台基、台阶）换条石台壁，UV 按米
        q.geometry.computeBoundingBox(); const b = q.geometry.boundingBox!;
        if (b.min.y < g0 - 0.3) { q.geometry = meterUV(q.geometry.clone(), 1); q.material = ashlarMat; }
      }
    });
    tag('北亭', u, v, g0 + 7);
  }

  // ---------------- 祠堂（园东、一墙之隔，三进两院；正殿在今望湖楼位置）----------------
  {
    const cu = 28.7;
    // 头进（门厅），中进，后进正殿（高石台、大台阶、"功在生民"匾，弗利尔 1910）
    const front = hallOnPlinth({ width: 10.8, depth: 6.0, bays: 3, storeys: 1, storey1: 3.6, roofOver: 1.0, roofHeight: 2.4, lift: 0.6, front: 'lattice', back: 'lattice', frontBays: ['kanchuang', 'geshan', 'kanchuang'], backBays: ['geshan', 'geshan', 'geshan'], wallColor: WALL, aged: 0.35, agedSeed: 155 },
      { plinth: 0.35, steps: 'both', stepW: 2.6, stone: stoneMat, floor: brickMat, name: '祠堂头进' });
    front.position.set(cu, GARDEN, -11.0); grp.add(front);
    const mid = hallOnPlinth({ width: 10.8, depth: 7.0, bays: 3, storeys: 1, storey1: 3.9, roofOver: 1.1, roofHeight: 2.6, lift: 0.6, front: 'lattice', back: 'lattice', frontBays: ['geshan', 'geshan', 'geshan'], backBays: ['geshan', 'geshan', 'geshan'], wallColor: WALL, aged: 0.35, agedSeed: 156 },
      { plinth: 0.5, steps: 'both', stepW: 3.0, stone: stoneMat, floor: brickMat, name: '祠堂中进' });
    mid.position.set(cu, GARDEN, -24.5); grp.add(mid);
    // 正殿：平地上砌高石台（弗利尔 1910 正殿照片）：台壁灰条石一层层错缝，台高 2.3；台前一道 0.55 高的月台（全宽窄条，台阶前一块大平台），
    // 上段十一级踏步夹在两条顺坡的厚石垂带之间，下段四级踏步更宽，直落前院方砖地；台沿雕花石栏，台阶口断开
    const vC = 43.0, d = 9.0, yFront = gU(cu, vC - d / 2 - 4), PH = 2.3, yTop = yFront + PH;
    const main = hallOnPlinth({ width: 10.8, depth: d, bays: 3, storeys: 1, storey1: 4.4, roofOver: 1.25, roofHeight: 3.1, lift: 0.55, front: 'lattice', back: 'wall', frontBays: ['kanchuang', 'geshan', 'kanchuang'], plaque: '功在生民', wallColor: WALL, aged: 0.35, agedSeed: 157 },
      { plinth: PH, steps: 'none', stone: ashlarMat, floor: brickMat, name: '祠堂正殿' });
    main.position.set(cu, yFront, -vC); grp.add(main);
    main.traverse((q) => { if (q instanceof THREE.Mesh && q.name === '台明') meterUV(q.geometry as THREE.BufferGeometry, 1); });
    const fp = main.userData.footprint as { w: number; d: number }, zF = -vC + fp.d / 2; // 台壁正面
    {
      const LH = 0.55, SW = 3.0, CW = 0.45, up = stairsGeo(SW, PH, LH, 0.3, 0.16), Lland = up.run + 0.35 + 0.5, LW = SW + 2 * CW + 1.4;
      const steps: THREE.BufferGeometry[] = [], walls: THREE.BufferGeometry[] = [];
      steps.push(meterUV(up.geo.clone().translate(cu, yFront, zF + 0.02).toNonIndexed(), 4)); // 上段
      const lo = stairsGeo(LW, LH, 0, 0.32, 0.14); steps.push(meterUV(lo.geo.clone().translate(cu, yFront, zF + Lland + 0.02).toNonIndexed(), 4)); // 下段
      walls.push(new THREE.BoxGeometry(LW, LH + 0.4, Lland).translate(cu, yFront + LH - (LH + 0.4) / 2, zF + Lland / 2)); // 台阶前大平台
      for (const sx of [-1, 1]) walls.push(new THREE.BoxGeometry(fp.w / 2 - LW / 2 + 0.04, LH - 0.02 + 0.4, 1.0).translate(cu + sx * (LW / 2 - 0.02 + (fp.w / 2 - LW / 2 + 0.04) / 2), yFront + LH - 0.02 - (LH + 0.38) / 2, zF + 0.5)); // 两边窄月台（低 2 厘米，不和大平台顶面叠）
      const land = mergeGeometries(walls.map((q) => meterUV(q.toNonIndexed(), 1))); grp.add(Object.assign(new THREE.Mesh(land, ashlarMat), { name: '正殿月台' }));
      const lt = new THREE.Mesh(meterUV(new THREE.BoxGeometry(LW + 0.04, 0.06, Lland + 0.04).translate(cu, yFront + LH + 0.03, zF + Lland / 2 + 0.0).toNonIndexed(), 4), stepMat); lt.name = '月台面条石'; grp.add(lt);
      // 垂带：顺坡的厚石，上头齐台面、下头落在大平台上，外侧到底是实的
      const cheek: THREE.BufferGeometry[] = [];
      for (const sx of [-1, 1]) {
        const sh = new THREE.Shape(); sh.moveTo(0, LH - 0.1); sh.lineTo(0, PH + 0.04); sh.lineTo(up.run + 0.35, LH + 0.3); sh.lineTo(up.run + 0.35, LH - 0.1); sh.closePath();
        const g = new THREE.ExtrudeGeometry(sh, { depth: CW, bevelEnabled: false }); g.translate(0, 0, -CW / 2); g.rotateY(-Math.PI / 2);
        cheek.push(meterUV(g.translate(cu + sx * (SW / 2 + CW / 2), yFront, zF + 0.01).toNonIndexed(), 4));
      }
      grp.add(Object.assign(new THREE.Mesh(mergeGeometries(steps), stepMat), { name: '正殿踏步（长条石）' }), Object.assign(new THREE.Mesh(mergeGeometries(cheek), stepMat), { name: '正殿垂带' }));
    }
    // 台沿雕花石栏（栏板、望柱），台阶口（含垂带）断开
    { const zf = zF - 0.12, y = yTop, rails: THREE.BufferGeometry[] = [], half = 1.5 + 0.45 + 0.08;
      for (const [x0, x1] of [[cu - fp.w / 2 + 0.15, cu - half], [cu + half, cu + fp.w / 2 - 0.15]] as [number, number][]) {
        rails.push(new THREE.BoxGeometry(x1 - x0, 0.62, 0.14).translate((x0 + x1) / 2, y + 0.31 + 0.01, zf));
        for (let x = x0; x <= x1 + 0.01; x += (x1 - x0) / Math.max(1, Math.round((x1 - x0) / 1.6))) rails.push(new THREE.BoxGeometry(0.22, 0.86, 0.22).translate(x, y + 0.43 + 0.012, zf));
      }
      grp.add(Object.assign(new THREE.Mesh(mergeGeometries(rails.map((q) => meterUV(q.toNonIndexed(), 1))), railMat), { name: '正殿石栏' })); }
    // 正殿前院两厢 [推测]
    for (const [su, ry] of [[23.6, Math.PI / 2], [33.8, -Math.PI / 2]] as [number, number][]) {
      const y = Math.max(gU(su, 36.5), gU(su, 30.5));
      const h = createGableHouse({ width: 6.0, depth: 3.6, wallHeight: 2.9, roofHeight: 1.6, front: 'doorWindows', back: 'wall', base: 0.25, sink: 1.6, wallColor: WALL, aged: 0.4, agedSeed: 158, pier: false }, stoneMat);
      h.position.set(su, y, -33.5); h.rotation.y = ry; h.name = '祠堂厢房'; grp.add(h);
    }
    tag('祠堂正殿（"功在生民"，今望湖楼位置）', cu, vC, yTop + 10);
    for (const h of [front, mid, main]) h.traverse((q) => { if (q instanceof THREE.Mesh && q.name === '台明面') meterUV(q.geometry as THREE.BufferGeometry, 1); }); // 方砖按米铺
    tag('祠堂头进、中进', cu, 18, GARDEN + 8);
  }

  // ---------------- 志水堂（1909）----------------
  // 夏志水牧师的子女为纪念父亲出资建的教堂（马时雍《杭州的寺院教堂》）；《西湖新志》："绿柔湖舍，在张公祠西，一名志水堂，为吴兴张氏别业"。
  // 样子只有民国初年活佛照相馆断桥北口往东那张照片（图-3）能看：高白墙里，北边一座 X 形斜撑的木架高塔（顶上小方顶，[推测] 钟架），
  // 正中一座长长的小青瓦大屋（[推测] 礼拜堂，面朝西），屋前一个人字顶小门廊，靠湖一侧一根白色尖碑（[推测] 纪念碑）和一座浅色屋顶的楼。
  // 尺寸都是照片里比着院墙（3.6 米）估的 [推测]。
  {
    const zMat = '#dcd8ce';
    // 礼拜堂：五开间单檐，面朝西（−u）
    const hall = hallOnPlinth({ width: 17.5, depth: 9.6, bays: 5, storeys: 1, storey1: 4.8, roofOver: 1.1, roofHeight: 3.0, lift: 0.4, front: 'window', back: 'window', wallColor: zMat, aged: 0.45, agedSeed: 160 },
      { plinth: 0.5, steps: 'none', stone: stoneMat, name: '志水堂礼拜堂' });
    hall.position.set(-59.5, GARDEN, -26); hall.rotation.y = -Math.PI / 2; grp.add(hall);
    // 堂前人字顶小门廊（照片：大屋前一个白山墙小屋顶）
    const porch = createGableHouse({ width: 5.2, depth: 3.4, wallHeight: 3.3, roofHeight: 1.5, front: 'doorWindows', back: 'windows2', base: 0.25, sink: 0.6, wallColor: zMat, aged: 0.4, agedSeed: 161, pier: false }, stoneMat);
    porch.position.set(-66.95, GARDEN, -26); porch.rotation.y = -Math.PI / 2; porch.name = '志水堂门廊'; grp.add(porch);
    // 木架高塔（X 形斜撑，四柱，顶上平台和小方顶）[推测 钟架]
    {
      const tw = new THREE.MeshStandardMaterial({ color: '#4d3f33', roughness: 0.9 }), geos: THREE.BufferGeometry[] = [];
      const a = 1.25, Htop = 10.5, cx = -64, cz = -39.5, y0 = GARDEN;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) geos.push(new THREE.BoxGeometry(0.24, Htop + 0.5, 0.24).translate(cx + sx * a, y0 + (Htop - 0.5) / 2, cz + sz * a));
      const brace = (x0: number, y0b: number, z0: number, x1: number, y1: number, z1: number) => { const L = Math.hypot(x1 - x0, y1 - y0b, z1 - z0), g = new THREE.BoxGeometry(0.12, L, 0.12); const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(x1 - x0, y1 - y0b, z1 - z0).normalize()); g.applyQuaternion(q).translate((x0 + x1) / 2, (y0b + y1) / 2, (z0 + z1) / 2); geos.push(g); };
      const lv = [0.3, 3.7, 7.1, Htop - 0.3];
      for (let k = 0; k + 1 < lv.length; k++) {
        const ya = y0 + lv[k], yb = y0 + lv[k + 1];
        for (const s of [-1, 1]) { // 四面各一对交叉斜撑（贴柱外侧 0.15）
          brace(cx - a, ya, cz + s * (a + 0.15), cx + a, yb, cz + s * (a + 0.15)); brace(cx + a, ya, cz + s * (a + 0.17), cx - a, yb, cz + s * (a + 0.17));
          brace(cx + s * (a + 0.15), ya, cz - a, cx + s * (a + 0.15), yb, cz + a); brace(cx + s * (a + 0.17), ya, cz + a, cx + s * (a + 0.17), yb, cz - a);
        }
        geos.push(new THREE.BoxGeometry(2 * a + 0.5, 0.16, 0.16).translate(cx, yb, cz - a - 0.3), new THREE.BoxGeometry(2 * a + 0.5, 0.16, 0.16).translate(cx, yb, cz + a + 0.3)); // 横枋
      }
      geos.push(new THREE.BoxGeometry(2 * a + 0.8, 0.14, 2 * a + 0.8).translate(cx, y0 + Htop + 0.07, cz)); // 顶上平台
      grp.add(Object.assign(new THREE.Mesh(mergeGeometries(geos.map((q) => q.toNonIndexed())), tw), { name: '志水堂木架高塔（用途不明）' }));
      const cap = new THREE.Group(); cap.position.set(cx, y0 + Htop + 0.14, cz);
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) cap.add(new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.9, 0.14).translate(sx * (a - 0.1), 0.95, sz * (a - 0.1)), tw));
      cap.add(new THREE.Mesh(new THREE.ConeGeometry((a + 0.7) * Math.SQRT2, 1.5, 4, 1).rotateY(Math.PI / 4).translate(0, 1.9 + 0.75, 0), new THREE.MeshStandardMaterial({ color: '#3a3a38', roughness: 0.9 })));
      cap.name = '高塔顶'; grp.add(cap);
    }
    // 白色尖碑（[推测] 纪念夏志水牧师）
    {
      const wm = new THREE.MeshStandardMaterial({ map: agedWallTexture(172, 0.5), color: '#e2ded4', roughness: 0.9 }), cx = -61.5, cz = -13.5, y0 = GARDEN;
      const geos = [new THREE.BoxGeometry(1.8, 0.5, 1.8).translate(cx, y0 + 0.1, cz), new THREE.BoxGeometry(1.2, 1.0, 1.2).translate(cx, y0 + 0.85, cz),
        new THREE.CylinderGeometry(0.3 * Math.SQRT2, 0.48 * Math.SQRT2, 6.2, 4, 1).rotateY(Math.PI / 4).translate(cx, y0 + 1.35 + 3.1, cz),
        new THREE.ConeGeometry(0.3 * Math.SQRT2, 0.8, 4, 1).rotateY(Math.PI / 4).translate(cx, y0 + 1.35 + 6.2 + 0.4, cz)];
      grp.add(Object.assign(new THREE.Mesh(mergeGeometries(geos.map((q) => q.toNonIndexed())), wm), { name: '志水堂白色尖顶物（用途不明）' }));
    }
    // 靠湖的楼（照片右边一长溜窗；屋顶在照片里发亮，分不清是浅色屋面还是青瓦反光，按青瓦做）[推测]
    {
      const h = createGableHouse({ width: 12, depth: 8, wallHeight: 5.6, roofHeight: 2.6, front: 'row', doors: 1, back: 'windows2', base: 0.35, sink: 0.6, wallColor: zMat, aged: 0.35, agedSeed: 162, pier: false, upperWindows: true, sideWindows: true }, stoneMat);
      h.position.set(-46, GARDEN, -12.5); h.name = '志水堂靠湖楼'; /* 和堂屋檐口隔开 5 米多（原来两座檐口叠在一起） */ grp.add(h);
    }
    tag('志水堂（1909；一说教堂，一说张石铭别业"绿柔湖舍"）', -58, 26, GARDEN + 12);
    // 院里地面：没有照片 [推测]，照张公祠园子满铺细碎石，大门到门廊一条方砖路
    { const gN = (u: number) => vN(u) - 0.25;
      grp.add(Object.assign(new THREE.Mesh(flatPatch([[ZW0 + 0.25, 4.25], [ZW1 - 0.25, 4.25], [ZW1 - 0.25, gN(ZW1 - 0.25)], [ZW0 + 0.25, gN(ZW0 + 0.25)]], [], GARDEN + 0.015), gravelMat), { name: '志水堂院内细碎石' }));
      const W = 0.75, pts: [number, number][] = [[-58, 4.25], [-58, 9.5], [-70.2, 9.5], [-70.2, 26], [-68.7, 26]], strips: THREE.BufferGeometry[] = [];
      for (let k = 0; k + 1 < pts.length; k++) { const [a, b] = [pts[k], pts[k + 1]], u0 = Math.min(a[0], b[0]) - W, u1 = Math.max(a[0], b[0]) + W, v0 = Math.min(a[1], b[1]) - (k === 0 ? 0 : W), v1 = Math.max(a[1], b[1]) + W;
        strips.push(flatPatch([[u0, v0], [u1, v0], [u1, v1], [u0, v1]], [], GARDEN + 0.03 + k * 0.008)); } // 每段高 8 毫米错开，接头不叠面
      grp.add(Object.assign(new THREE.Mesh(mergeGeometries(strips), brickMat), { name: '志水堂方砖路' })); }
  }

  // ---------------- 门前游船（湖上照片、华纳尔：带篷画舫，停在东门口）----------------
  {
    const boat = new THREE.Group(), hullMat = new THREE.MeshStandardMaterial({ color: '#3b2c22', roughness: 0.8 });
    const hs = new THREE.Shape(); hs.moveTo(-4.6, 0.55); hs.quadraticCurveTo(-4.9, 0.9, -5.2, 1.0); hs.lineTo(5.0, 1.0); hs.quadraticCurveTo(4.8, 0.7, 4.3, 0.2); hs.lineTo(-4.0, 0.2); hs.lineTo(-4.6, 0.55);
    const hull = new THREE.ExtrudeGeometry(hs, { depth: 2.3, bevelEnabled: false }).translate(0, -0.45, -1.15);
    boat.add(new THREE.Mesh(hull, hullMat));
    boat.add(new THREE.Mesh(new THREE.BoxGeometry(6.2, 1.5, 2.0).translate(-0.3, 0.55 + 0.75, 0), new THREE.MeshStandardMaterial({ color: '#cdbf9f', roughness: 0.9 })));
    for (const zs of [1, -1]) boat.add(new THREE.Mesh(new THREE.PlaneGeometry(5.6, 0.8).rotateY(zs > 0 ? 0 : Math.PI).translate(-0.3, 1.45, zs * 1.012), latMat));
    const roof = new THREE.CylinderGeometry(1.25, 1.25, 6.6, 16, 1, false, -0.85, 1.7).rotateZ(Math.PI / 2).scale(1, 0.4, 1).translate(-0.3, 1.95, 0);
    boat.add(new THREE.Mesh(roof, new THREE.MeshStandardMaterial({ color: '#4d4537', roughness: 0.9, side: THREE.DoubleSide })));
    boat.position.set(13.6, 0, 5.6); /* 12-06 驳岸往湖里挪了 3 米（小路外一条草地），船跟着挪出去，停在驳岸外 */ boat.name = '游船（东门口）'; grp.add(boat);
  }

  // ---------------- 太湖石（池北碎石场、小院）----------------
  {
    const list = ZG_TAIHU;
    if (!opt.foundation) list.forEach(([u, v, h, seed], i) => { /* 打地基时不放石头（不用预先算） */ const st = createTaihuStone(h, seed); st.position.set(u, GARDEN - 0.15, -v); st.rotation.y = i * 1.7; st.name = '太湖石'; grp.add(st); });
  }

  // ---------------- 树 ----------------
  {
    const trees: Tree[] = [
      // 湖边一排（轿夫照片：墙外湖边小路靠水一侧高树）
      ...[-84, -66, -47, -33, -22, 40].map((u, i): Tree => ({ kind: i % 3 === 1 ? 'camphor' : 'willow', u: u + ((i * 7) % 3), v: 1.1, h: 8 + (i % 4) })), // 轿夫照片：墙外湖边小路靠水一侧几棵高树（池西楼一带）；湖上照片阁楼、祠堂前没有树
      { kind: 'camphor', u: 16.5, v: 19.0, h: 12 }, { kind: 'sweetgum', u: 9.5, v: 17.0, h: 6.5 }, // 小院
      { kind: 'kuzhu', u: -18.5, v: 21.5, h: 5.5 }, { kind: 'sweetgum', u: -12.0, v: 22.4, h: 5 } /* 原在北厅台阶正前（用户：挪开），挪到台阶西边 4 米 */, { kind: 'kuzhu', u: 3.0, v: 22.0, h: 4.8 }, // 碎石场矮树（弗利尔 1910）
      { kind: 'camphor', u: -30.5, v: 14.0, h: 13 }, { kind: 'kuzhu', u: -2.0, v: 37.0, h: 9 }, { kind: 'camphor', u: 4.0, v: 44.0, h: 14 }, { kind: 'pine', u: -18.0, v: 41.0, h: 10 },
      { kind: 'camphor', u: 24.6, v: 18.0, h: 11 }, { kind: 'camphor', u: 33.0, v: 18.5, h: 10 }, // 祠堂中院（华纳尔：祠堂南侧两座房子间的树）
      { kind: 'kuzhu', u: -69.5, v: 33, h: 9 }, { kind: 'camphor', u: -44, v: 36, h: 12 },
    ];
    const bark = barkMaterial(), mats = new Map<string, THREE.Material>(), pitRing: THREE.BufferGeometry[] = [], pitSoil: THREE.BufferGeometry[] = [];
    trees.forEach((t, i) => {
      const [x, z] = [t.u, -t.v], y = GL(x, z), tree = new THREE.Group();
      if (t.kind === 'willow') {
        if (!mats.has('willow')) mats.set('willow', createLeafMaterial(new THREE.Color().setHSL(0.21, 0.5, 0.82)));
        const k = t.h / SHAPES.willow.height, { trunk, leaves } = buildTree({ ...SHAPES.willow, height: t.h, crownRadius: SHAPES.willow.crownRadius * k, trunkRadius: SHAPES.willow.trunkRadius * k }, 1900 + i * 11);
        if (trunk) tree.add(new THREE.Mesh(trunk, bark)); tree.add(new THREE.Mesh(leaves, mats.get('willow')!));
      } else {
        if (!mats.has(t.kind)) mats.set(t.kind, createLeafMaterial(SPECIES[t.kind].tint, speciesLeafTexture(t.kind)));
        const { trunk, leaves } = buildSpeciesTree(t.kind, 9100 + i * 41, { height: t.h, detail: 'high' });
        tree.add(new THREE.Mesh(trunk, bark), new THREE.Mesh(leaves, mats.get(t.kind)!));
      }
      tree.position.set(x, y - 0.1, z); tree.rotation.y = i * 1.9; tree.name = `树·${t.kind}`; grp.add(tree);
      // 园里、祠堂院里的树脚下一圈圆树池（伯施曼 1914、弗利尔 1910：碎石场里的树都立在圆座里）：砖砌圈，里面是土
      if (t.u > UW && t.u < UE && t.v > 4.5 && t.v < vN(t.u)) {
        const R = 0.45 + t.h * 0.03;
        pitRing.push(new THREE.CylinderGeometry(R, R + 0.04, 0.5, 20, 1, true).translate(x, y + 0.2 - 0.25 + 0.0, z), new THREE.RingGeometry(R - 0.12, R, 20).rotateX(-Math.PI / 2).translate(x, y + 0.2, z),
          new THREE.CylinderGeometry(R - 0.12, R - 0.12, 0.5, 20, 1, true).translate(x, y + 0.2 - 0.25, z));
        pitSoil.push(new THREE.CircleGeometry(R - 0.12, 20).rotateX(-Math.PI / 2).translate(x, y + 0.12, z));
      }
    });
    if (pitRing.length) {
      grp.add(Object.assign(new THREE.Mesh(mergeGeometries(pitRing.map((q) => meterUV(q.toNonIndexed(), 1))), new THREE.MeshStandardMaterial({ color: '#6c6a64', roughness: 0.95, side: THREE.DoubleSide })), { name: '树池（砖圈）' }));
      grp.add(Object.assign(new THREE.Mesh(mergeGeometries(pitSoil.map((q) => q.toNonIndexed())), new THREE.MeshStandardMaterial({ color: '#4a3f33', roughness: 1 })), { name: '树池土' }));
    }
  }

  // 先打地基（主地图第一步）：只留地面上的东西——驳岸、湖边小路、铺地、池岸、曲桥、各座房子的台明和台阶、正殿月台垂带石栏、北亭石台、树池；房子、墙、树、石、船后放
  if (opt.foundation) {
    const keep = new Set(['临湖条石驳岸', '驳岸压顶', '湖边小路（泥路、靠墙一溜条石）', '方池石岸', '池东石板走道', '园内细碎石铺地', '祠堂院子方砖铺地', '志水堂院内细碎石', '志水堂方砖路',
      '曲桥', '曲桥北支', '阁楼台基', '水榭台基', '水榭台面', '正殿月台', '月台面条石', '正殿踏步（长条石）', '正殿垂带', '正殿石栏', '树池（砖圈）', '树池土']);
    for (const c of [...grp.children]) {
      if (keep.has(c.name)) continue;
      if (c.children.some((q) => q.name === '台明')) { for (const q of [...c.children]) if (!['台明', '台明面', '台阶'].includes(q.name)) c.remove(q); continue; }
      if (c.name === '北亭（高台）') { const drop: THREE.Object3D[] = []; c.traverse((q) => { if (q instanceof THREE.Mesh && q.material !== ashlarMat) drop.push(q); }); for (const q of drop) q.parent?.remove(q); continue; }
      grp.remove(c);
    }
  }
  grp.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  root.userData.G = G;
  root.userData.box = { u0: ZW0 - 80, u1: UE + 80, v0: -60, v1: 140 };
  return root;
}
