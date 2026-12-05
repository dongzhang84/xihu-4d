import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHall, type HallParams } from '../generators/hall';
import { createGableHouse, type GableHouseParams } from '../generators/gableHouse';
import { createGardenWall } from '../generators/gardenWall';
import { createCorridor } from '../generators/corridor';
import { createStelePavilion } from '../generators/pavilion';
import { createTaihuStone } from '../generators/taihuStone';
import { buildTree, SHAPES } from '../generators/tree';
import { buildSpeciesTree, speciesLeafTexture, SPECIES, type Species } from '../generators/speciesTree';
import { barkMaterial, createLeafMaterial } from '../scene/vegetation';
import { rotY } from './yuewangBuildings';
import { pathTexture } from './jingciTemple';
import { createStonePath } from '../generators/stonePath';
import { rampAt, type YueData, type YueMats, type yueGround } from './yuewang';

/**
 * 俞楼（今俞曲园纪念馆），约 1915（2026-12-04 设计稿，design/yulou.html，独立页面，不进主地图）。考据 docs/research/俞楼.md，数据 data/features/yulou.json。
 * 地基用岳王庙那一套（yuewang.ts：台地、池子、墙基、台基、台阶），这里做地上的：院墙、俞楼（两层三开间重檐歇山，'俞楼'匾、俞樾自书楹联）、
 * 院门、楼后长廊、上山石阶、半山凉亭、小池边和东边的叠石、花木，东墙外示意六一泉（泉池、亭）。
 * 坐标：x = u（沿楼的长边，朝东南偏东）、z = v（楼的正面，朝西南偏南，孤山路和湖），y = 标高（相对湖面）。
 */
type Rot = '+v' | '-v' | '+u' | '-u';
export interface YulouData {
  hall: { name: string; c: [number, number]; rot: Rot; hall: HallParams; couplet?: [string, string] };
  gateHouse: { name: string; c: [number, number]; rot: Rot; house: GableHouseParams };
  corridor: { name: string; path: [number, number][] };
  hillSteps: { path: [number, number][]; w: number };
  pavilions: { name: string; c: [number, number]; sides: number; span: number; columnHeight: number; roofHeight: number }[];
  rocks: [number, number][];
  /** 中轴石板路（院门到楼前台阶） */
  axisPath: { from: [number, number]; to: [number, number]; w: number };
  /** 小池、叠石边、绕到楼后的条石小径 */
  sidePaths: { width: number; lines: [number, number][][] };
  trees: { kind: Species | 'willow' | 'shrub'; c: [number, number]; h: number }[];
}
const WALL = '#d8d3c7';

/** 楹联一条：深底、金字，从上往下 */
function coupletTexture(text: string): THREE.CanvasTexture {
  const chars = [...text], c = document.createElement('canvas'); c.width = 64; c.height = 40 + chars.length * 52;
  const g = c.getContext('2d')!;
  g.fillStyle = '#2c2a26'; g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = '#8a6d3b'; g.lineWidth = 4; g.strokeRect(3, 3, c.width - 6, c.height - 6);
  g.fillStyle = '#c9a75c'; g.font = '600 42px "Kaiti SC", "STKaiti", "Songti SC", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  chars.forEach((ch, i) => g.fillText(ch, 32, 20 + 26 + i * 52));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

/** 第 i 块叠石的（高度、种子）。主场景开局按这张单子交给后台线程先算（prebuildTaihu，2026-12-04 加载第二轮） */
export const yulouRock = (i: number): [number, number] => [1.4 + ((i * 7) % 5) * 0.35, 40 + (i % 6)];
export const yulouRocks = (D: { rocks: unknown[] }): [number, number][] => D.rocks.map((_, i) => yulouRock(i));

export function createYulou(D: YueData & YulouData, M: YueMats, G: ReturnType<typeof yueGround>): THREE.Group {
  const grp = new THREE.Group(); grp.name = '俞楼';
  const baseTop = (name: string, c: [number, number]) => { const b = D.bases.find((q) => q.name === name); return G.ground(c[0], c[1]) + (b ? b.h : 0); };

  // ---- 院墙（白粉墙、瓦帽）----
  D.walls.forEach((w, i) => {
    const wall = createGardenWall({ path: w.path, height: w.h, thick: 0.38, seed: 210 + i, color: WALL, aged: 0.6, gates: w.gates?.map(([a, b]) => ({ a, b })) }, (u, v) => G.ground(u, v));
    wall.name = w.name; grp.add(wall);
  });

  // ---- 俞楼：两层三开间重檐歇山，'俞楼'匾（hall 自带，从右往左），前檐当心间两柱挂楹联 ----
  {
    const h = D.hall, o = createHall({ ...h.hall, wallColor: WALL });
    if (h.couplet) {
      const bay = h.hall.width / h.hall.bays, len = Math.min(h.hall.storey1 - 0.7, 3.1);
      h.couplet.forEach((text, k) => { // 上联挂右（从楼前看是 +x）、下联挂左
        const m = new THREE.Mesh(new THREE.PlaneGeometry(0.34, len), new THREE.MeshStandardMaterial({ map: coupletTexture(text), roughness: 0.7, userData: { envScale: 0.3 } }));
        m.position.set((k === 0 ? 1 : -1) * bay / 2, 0.45 + len / 2, h.hall.depth / 2 + 0.2); m.name = k === 0 ? '上联' : '下联'; o.add(m);
      });
    }
    o.position.set(h.c[0], baseTop(h.name, h.c), h.c[1]); o.rotation.y = rotY(h.rot); o.name = h.name; grp.add(o);
  }
  // ---- 院门 ----
  { const h = D.gateHouse, o = createGableHouse({ ...h.house, wallColor: WALL, base: 0, sink: 0 }, M.stone); o.position.set(h.c[0], baseTop(h.name, h.c), h.c[1]); o.rotation.y = rotY(h.rot); o.name = h.name; grp.add(o); }

  // ---- 楼后长廊（楼台面上 0.1 起） ----
  { const c = D.corridor, y = G.ground(c.path[0][0], c.path[0][1]); const cor = createCorridor({ path: c.path, width: 2.0, height: 2.6, roofHeight: 0.9 }); cor.position.y = y + 0.1; cor.name = c.name; grp.add(cor); }

  // ---- 上山石阶：开在坡里（地基的坡道把这条带子挖高垫低成均匀斜坡，见 data 的 ramps），每级一样高、一级接一级，
  // 踏面高出坡面不到一级、下面只埋浅浅一截，两边垂带石比踏面高 0.12。
  // 12-04 用户：第一版每级顺坡摆一块薄石板（一排三角），第二版架在坡上、下面一道陡墙（像悬崖），都不对 ----
  {
    const R = D.ramps![0], W = D.hillSteps.w, total = rampAt(R, R.path[0][0], R.path[0][1]).total;
    const n = Math.max(1, Math.ceil((R.to - R.from) / 0.16)), run = total / n, rise = (R.to - R.from) / n;
    const seg = R.path.slice(0, -1).map((p, i) => ({ a: p, b: R.path[i + 1], L: Math.hypot(R.path[i + 1][0] - p[0], R.path[i + 1][1] - p[1]) }));
    const at = (dd: number) => { for (const q of seg) { if (dd <= q.L) { const t = dd / q.L; return { u: q.a[0] + (q.b[0] - q.a[0]) * t, v: q.a[1] + (q.b[1] - q.a[1]) * t, ang: Math.atan2(q.b[0] - q.a[0], q.b[1] - q.a[1]) }; } dd -= q.L; } const q = seg[seg.length - 1]; return { u: q.b[0], v: q.b[1], ang: Math.atan2(q.b[0] - q.a[0], q.b[1] - q.a[1]) }; };
    const parts: THREE.BufferGeometry[] = [], cheeks: THREE.BufferGeometry[] = [];
    for (let k = 0; k < n; k++) {
      const p = at((k + 0.5) * run), top = R.from + (k + 1) * rise, bot = R.from + k * rise - 0.35;
      parts.push(new THREE.BoxGeometry(W, top - bot, run + 0.02).translate(0, (top + bot) / 2, 0).rotateY(p.ang).translate(p.u, 0, p.v));
      for (const side of [-1, 1]) cheeks.push(new THREE.BoxGeometry(0.28, top + 0.12 - bot, run + 0.02).translate(side * (W / 2 + 0.14), (top + 0.12 + bot) / 2, 0).rotateY(p.ang).translate(p.u, 0, p.v));
    }
    const m = new THREE.Mesh(mergeGeometries(parts), M.stone); m.name = '上山石阶'; grp.add(m);
    const c = new THREE.Mesh(mergeGeometries(cheeks), M.rubble); c.name = '石阶垂带'; grp.add(c);
  }

  // ---- 亭：半山凉亭、六一泉亭（方亭） ----
  for (const p of D.pavilions) {
    const g0 = G.ground(p.c[0], p.c[1]);
    const pav = createStelePavilion({ sides: p.sides, span: p.span, columnHeight: p.columnHeight, overhang: 0.8, roofHeight: p.roofHeight, baseHeight: 0.35, steps: false, content: 'none' }, g0 - 0.6, g0, { stone: null as unknown as THREE.Texture, stoneMat: M.stone }); // 台基、石柱用院子同一种旧石头（12-04 用户：亭子太白了，做旧一下）
    pav.position.set(p.c[0], 0, p.c[1]); pav.name = p.name; grp.add(pav);
  }

  // ---- 中轴石板路（12-04 用户：院子最好是泥地、中轴一条石头路）：青石板，同岳王庙中轴路。顶面比泥地高 5 厘米 ----
  {
    const P = D.axisPath, [a, b] = P.from, [c, d] = P.to, L = Math.hypot(c - a, d - b), y = G.ground((a + c) / 2, (b + d) / 2);
    const tex = pathTexture(); tex.repeat.set(1, L / P.w);
    const m = new THREE.Mesh(new THREE.BoxGeometry(P.w, 0.12, L), new THREE.MeshStandardMaterial({ map: tex, color: '#b4b8b8', roughness: 0.9, userData: { envScale: 0.15 } }));
    m.position.set((a + c) / 2, y + 0.1 - 0.06 + 0.05, (b + d) / 2); m.rotation.y = Math.atan2(c - a, d - b); m.name = '中轴石板路'; m.receiveShadow = true; grp.add(m);
  }
  // ---- 条石小径 ----
  { const m = createStonePath(D.sidePaths.lines, D.sidePaths.width, (u, v) => G.ground(u, v) + 0.07, M.paving); if (m) { m.name = '条石小径'; grp.add(m); } }

  // ---- 叠石：小池边一圈、东边一小堆 ----
  D.rocks.forEach(([u, v], i) => { const [h, seed] = yulouRock(i); const st = createTaihuStone(h, seed); st.position.set(u, G.ground(u, v) - 0.15, v); st.rotation.y = i * 1.37; st.name = '叠石'; grp.add(st); });

  // ---- 树（铺地上的长在圆形土坑里，同郭庄） ----
  {
    const bark = barkMaterial(), mats = new Map<string, THREE.Material>(), beds: THREE.BufferGeometry[] = [], rims: THREE.BufferGeometry[] = [];
    D.trees.forEach((t, i) => {
      const [u, v] = t.c, y = G.ground(u, v), tree = new THREE.Group();
      if (t.kind === 'willow') {
        if (!mats.has('willow')) mats.set('willow', createLeafMaterial(new THREE.Color().setHSL(0.21, 0.5, 0.82)));
        const k = t.h / SHAPES.willow.height, { trunk, leaves } = buildTree({ ...SHAPES.willow, height: t.h, crownRadius: SHAPES.willow.crownRadius * k, trunkRadius: SHAPES.willow.trunkRadius * k }, 1300 + i * 11);
        if (trunk) tree.add(new THREE.Mesh(trunk, bark)); tree.add(new THREE.Mesh(leaves, mats.get('willow')!));
      } else if (t.kind === 'shrub') {
        if (!mats.has('shrub')) mats.set('shrub', createLeafMaterial(new THREE.Color('#c9d2b8'), speciesLeafTexture('kuzhu')));
        const { trunk, leaves } = buildSpeciesTree('kuzhu', 8700 + i * 29, { height: t.h, detail: 'low' });
        tree.add(new THREE.Mesh(trunk, bark), new THREE.Mesh(leaves, mats.get('shrub')!));
      } else {
        if (!mats.has(t.kind)) mats.set(t.kind, createLeafMaterial(SPECIES[t.kind].tint, speciesLeafTexture(t.kind)));
        const { trunk, leaves } = buildSpeciesTree(t.kind, 9100 + i * 41, { height: t.h, detail: 'high' });
        tree.add(new THREE.Mesh(trunk, bark), new THREE.Mesh(leaves, mats.get(t.kind)!));
      }
      tree.position.set(u, y - 0.1, v); tree.rotation.y = i * 1.9; tree.name = `树·${t.kind}`; grp.add(tree);
      if (G.terraceAt(u, v)?.pave === 'slab') { // 泥地上的树直接种在土里
        const r = t.kind === 'bamboo' ? 2.2 : t.kind === 'shrub' ? 1.0 : 1.5;
        beds.push(new THREE.CircleGeometry(r, 28).rotateX(-Math.PI / 2).translate(u, y + 0.1, v));
        rims.push(new THREE.CylinderGeometry(r + 0.12, r + 0.12, 0.24, 28, 1, true).translate(u, y + 0.1, v), new THREE.RingGeometry(r, r + 0.12, 28).rotateX(-Math.PI / 2).translate(u, y + 0.22, v));
      }
    });
    if (beds.length) {
      grp.add(Object.assign(new THREE.Mesh(mergeGeometries(beds), new THREE.MeshStandardMaterial({ color: '#4a3d2e', roughness: 1, userData: { envScale: 0.2 } })), { name: '树坑土面' }));
      grp.add(Object.assign(new THREE.Mesh(mergeGeometries(rims.map((g) => g.toNonIndexed())), M.rubble), { name: '树坑石沿' }));
    }
  }

  grp.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  return grp;
}

/**
 * 俞楼的挡土墙、池壁贴石墙贴图（12-04 用户："背后的垂直的石板，要增加石头的质感"）。只改俞楼这一组，岳王庙、郭庄不动。
 * 地基里的挡土墙是一块块长方块合起来的，原来的贴图坐标每个面 0–1；这里按米重算（竖面横向沿墙、纵向按高度，1.5 米一张），贴主地图石桥用的那张石墙图。
 */
export function stoneRetainingWalls(foundation: THREE.Object3D): void {
  const tex = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}textures/stone/wall.jpg`); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const nor = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}textures/stone/wall_nor.jpg`); nor.wrapS = nor.wrapT = THREE.RepeatWrapping;
  const mat = new THREE.MeshStandardMaterial({ map: tex, normalMap: nor, color: '#b8b2a6', roughness: 0.95, userData: { envScale: 0.3 } });
  foundation.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !['挡土墙', '池岸乱石驳岸', '方池池壁'].includes(o.name)) return;
    const g = o.geometry as THREE.BufferGeometry, p = g.getAttribute('position') as THREE.BufferAttribute, n = g.getAttribute('normal') as THREE.BufferAttribute, uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let k = 0; k < p.count; k++) {
      const nx = Math.abs(n.getX(k)), ny = Math.abs(n.getY(k)), nz = Math.abs(n.getZ(k)), S = 1.5;
      if (ny > 0.7) uv.setXY(k, p.getX(k) / S, p.getZ(k) / S);
      else if (nx > nz) uv.setXY(k, p.getZ(k) / S, p.getY(k) / S);
      else uv.setXY(k, p.getX(k) / S, p.getY(k) / S);
    }
    uv.needsUpdate = true; o.material = mat;
  });
}

