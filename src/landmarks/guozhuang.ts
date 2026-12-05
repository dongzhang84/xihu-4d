import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHall, type HallParams } from '../generators/hall';
import { createGableHouse, type GableHouseParams } from '../generators/gableHouse';
import { createGardenWall, agedWallTexture } from '../generators/gardenWall';
import { createCorridor } from '../generators/corridor';
import { createStelePavilion } from '../generators/pavilion';
import { createTaihuStone } from '../generators/taihuStone';
import { createFlatBridge } from '../generators/flatBridge';
import { createStonePath } from '../generators/stonePath';
import { buildTree, SHAPES } from '../generators/tree';
import { buildSpeciesTree, speciesLeafTexture, SPECIES, type Species } from '../generators/speciesTree';
import { barkMaterial, createLeafMaterial } from '../scene/vegetation';
import { rotY } from './yuewangBuildings';
import type { YueData, YueMats, yueGround } from './yuewang';

/**
 * 郭庄（1915 年叫宋庄、端友别墅；2026-12-04 设计稿）。地基用岳王庙那一套（yuewang.ts：台地、池子、驳岸、墙基、台基、台阶），
 * 这里做地上的东西：院墙、香雪分春厅、西山爽气、厢房、门厅、景苏阁（二层）、两宜轩、乘风邀月轩、廊、三座方亭、太湖石假山、
 * 月洞门矮墙（枕湖、摩月）、卧波曲桥、石板小路、树。考据 docs/research/郭庄.md，数据 data/features/guozhuang.json。
 * 坐标：x = u（朝东，湖）、z = v（朝南），y = 标高（相对湖面）。
 */
type Rot = '+v' | '-v' | '+u' | '-u';
export interface GuoData {
  halls: { name: string; c: [number, number]; rot: Rot; hall: HallParams }[];
  houses: { name: string; c: [number, number]; rot: Rot; house: GableHouseParams }[];
  corridors: { name: string; path: [number, number][] }[];
  pavilions: { name: string; c: [number, number]; span: number; columnHeight: number; roofHeight: number; base: number }[];
  rockery: { rect: [number, number, number, number]; top: number };
  moonWall: { u: number; v0: number; v1: number; h: number; r?: number; gates: { v: number; text: string }[] };
  zigzag: { path: [number, number][]; deckY: number; width: number };
  paths: { width: number; lines: [number, number][][] };
  trees: { kind: Species | 'willow' | 'shrub'; c: [number, number]; h: number }[];
}
const WALL = '#d8d3c7';

/** 石刻小匾（月洞门上）：浅灰石面、深色字，从右往左 */
function stoneTablet(text: string): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 192; c.height = 80;
  const g = c.getContext('2d')!;
  g.fillStyle = '#9a968c'; g.fillRect(0, 0, 192, 80); g.strokeStyle = '#6e6a62'; g.lineWidth = 5; g.strokeRect(3, 3, 186, 74);
  g.fillStyle = '#2e2c28'; g.font = '700 50px "Kaiti SC", "STKaiti", "Songti SC", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const chars = [...text], step = 160 / chars.length; chars.forEach((ch, i) => g.fillText(ch, 96 + 80 - step * (i + 0.5), 42)); // 从右往左
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** 假山四周的太湖石（高度、种子、位置、朝向）。主场景开局按这张单子交给后台线程先算（prebuildTaihu），生成郭庄之前只等这几块（2026-12-04 加载第二轮）。
 * 原来写在 createGuozhuang 的循环里，主场景的预生成清单漏了它们，主线程现算 5.8 秒（踩坑 P05）。数字和原来的循环逐字相同。 */
export function guozhuangRocks(D: GuoData & { pools: { name: string; rect: number[] }[] }): { h: number; seed: number; u: number; v: number; rotY: number }[] {
  const [u0, v0, u1, v1] = D.rockery.rect, water = D.pools.find((p) => p.name.startsWith('引水道'))!.rect, out: { h: number; seed: number; u: number; v: number; rotY: number }[] = [];
  let s = 3;
  for (let u = u0 + 0.8; u < u1; u += 2.1) for (const v of [v0 + 0.6, v1 - 0.6]) {
    const h = 2.2 + ((s * 7) % 5) * 0.4, seed = 30 + (s++ % 6); out.push({ h, seed, u: u + ((s * 13) % 7) * 0.08, v, rotY: s * 1.3 });
  }
  for (let v = v0 + 2; v < v1 - 1; v += 2.4) for (const u of [u0 + 0.6, u1 - 0.6]) {
    if (v > water[1] - 0.5 && v < water[3] + 0.5) continue; // 水道口让开
    const h = 2.6 + ((s * 5) % 4) * 0.4, seed = 30 + (s++ % 6); out.push({ h, seed, u, v, rotY: s * 0.9 });
  }
  return out;
}

export function createGuozhuang(D: YueData & GuoData, M: YueMats, G: ReturnType<typeof yueGround>): THREE.Group {
  const grp = new THREE.Group(); grp.name = '郭庄';
  const baseTop = (name: string, c: [number, number]) => { const b = D.bases.find((q) => q.name === name); return G.ground(c[0], c[1]) + (b ? b.h : 0); };

  // ---- 院墙（白粉墙、瓦帽）----
  D.walls.forEach((w, i) => {
    const wall = createGardenWall({ path: w.path, height: w.h, thick: w.h < 2 ? 0.35 : 0.42, seed: 120 + i, color: WALL, aged: 0.6, gates: w.gates?.map(([a, b]) => ({ a, b })) }, (u, v) => G.ground(u, v));
    wall.name = w.name; grp.add(wall);
  });

  // ---- 厅堂、门厅、厢房 ----
  for (const h of D.halls) { const o = createHall({ ...h.hall, wallColor: WALL }); o.position.set(h.c[0], baseTop(h.name, h.c), h.c[1]); o.rotation.y = rotY(h.rot); o.name = h.name; grp.add(o); }
  for (const h of D.houses) { const o = createGableHouse({ ...h.house, wallColor: WALL, base: 0, sink: 0 }, M.stone); o.position.set(h.c[0], baseTop(h.name, h.c), h.c[1]); o.rotation.y = rotY(h.rot); o.name = h.name; grp.add(o); }

  // ---- 廊（地面上 0.1 起，叠面错开）----
  for (const c of D.corridors) {
    const y = G.ground(c.path[0][0], c.path[0][1]);
    const cor = createCorridor({ path: c.path, width: 2.0, height: 2.6, roofHeight: 0.9 }); cor.position.y = y + 0.1; cor.name = c.name; grp.add(cor);
  }

  // ---- 太湖石假山（下面架空过水），山顶方亭 ----
  {
    const [u0, v0, u1, v1] = D.rockery.rect, y0 = G.terraceAt(u0 - 1, (v0 + v1) / 2)?.y ?? 1.0, top = D.rockery.top;
    const core = new THREE.Group(); core.name = '假山';
    // 过水的石梁（架在引水道上）+ 山体芯（两段，水道两边），外面围一圈太湖石
    const water = D.pools.find((p) => p.name.startsWith('引水道'))!.rect;
    core.add(new THREE.Mesh(new THREE.BoxGeometry(u1 - u0 - 2, 0.6, water[3] - water[1] + 1.2).translate((u0 + u1) / 2, y0 + 0.5, (water[1] + water[3]) / 2), M.rubble));
    for (const [a, b] of [[v0, water[1] - 0.6], [water[3] + 0.6, v1]] as [number, number][]) {
      const h = top - y0 - 0.3;
      core.add(new THREE.Mesh(new THREE.BoxGeometry(u1 - u0 - 3, h, b - a - 0.8).translate((u0 + u1) / 2, y0 + h / 2, (a + b) / 2), M.rubble));
    }
    core.add(new THREE.Mesh(new THREE.BoxGeometry(6.4, 1.2, 6.4).translate(20, top - 0.6, -3.5), M.rubble)); // 亭基下的山顶平台
    for (const r of guozhuangRocks(D)) { const st = createTaihuStone(r.h, r.seed); st.position.set(r.u, y0 - 0.2, r.v); st.rotation.y = r.rotY; core.add(st); }
    grp.add(core);
  }
  // ---- 方亭（迎风映月、如沐春风在外池西；赏心悦目在假山顶）----
  for (const p of D.pavilions) {
    const g0 = p.base > 2 ? D.rockery.top : G.ground(p.c[0], p.c[1]);
    const pav = createStelePavilion({ sides: 4, span: p.span, columnHeight: p.columnHeight, overhang: 0.9, roofHeight: p.roofHeight, baseHeight: p.base > 2 ? 0.3 : p.base, steps: false, content: 'none' }, g0 - 0.6, g0);
    pav.position.set(p.c[0], 0, p.c[1]); pav.name = p.name; grp.add(pav);
  }

  // ---- 景苏阁前矮墙、两个月洞门（枕湖、摩月），门上石刻小匾 ----
  {
    const W = D.moonWall, y = G.ground(W.u - 1, (W.v0 + W.v1) / 2), L = W.v1 - W.v0, R = W.r ?? 1.05;
    const sh = new THREE.Shape([new THREE.Vector2(-L / 2, 0), new THREE.Vector2(L / 2, 0), new THREE.Vector2(L / 2, W.h), new THREE.Vector2(-L / 2, W.h)]);
    for (const gt of W.gates) { const c = gt.v - (W.v0 + W.v1) / 2, hole = new THREE.Path(); hole.absarc(c, R + 0.05, R, 0, Math.PI * 2, false); sh.holes.push(hole); }
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.36, bevelEnabled: false, curveSegments: 24 }); g.translate(0, 0, -0.18);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) / 6, uv.getY(k) / W.h);
    const plaster = new THREE.MeshStandardMaterial({ map: agedWallTexture(83, 0.6), color: WALL, roughness: 0.97 });
    const wall = new THREE.Group(); wall.add(new THREE.Mesh(g, plaster));
    const cap = new THREE.Mesh(new THREE.BoxGeometry(L + 0.4, 0.16, 0.8).translate(0, W.h + 0.08, 0), new THREE.MeshStandardMaterial({ color: '#1d1e1f', roughness: 0.9, userData: { envScale: 0.25 } })); wall.add(cap);
    for (const gt of W.gates) { // 门洞一圈石门套（比墙面各凸出 4 厘米），落地的门洞底下一道石门槛
      const c = gt.v - (W.v0 + W.v1) / 2, ring = new THREE.Shape(); ring.absarc(0, 0, R + 0.16, 0, Math.PI * 2, false);
      const inner = new THREE.Path(); inner.absarc(0, 0, R, 0, Math.PI * 2, true); ring.holes.push(inner);
      const rg = new THREE.ExtrudeGeometry(ring, { depth: 0.44, bevelEnabled: false, curveSegments: 32 }).translate(c, R + 0.05, -0.22);
      wall.add(new THREE.Mesh(rg, M.stone), new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 0.5).translate(c, 0.04, 0), M.stone));
    }
    for (const gt of W.gates) { // 匾顶比墙顶低 0.25（矮墙，帽下）
      const c = gt.v - (W.v0 + W.v1) / 2, t = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.46), new THREE.MeshStandardMaterial({ map: stoneTablet(gt.text), roughness: 0.9 }));
      t.position.set(c, Math.min(W.h - 0.25 - 0.23, 2 * R + 0.05 + 0.4), 0.18 + 0.06); wall.add(t);
    }
    wall.position.set(W.u, y, (W.v0 + W.v1) / 2); wall.rotation.y = Math.PI / 2; wall.name = '月洞门矮墙'; grp.add(wall); // 墙面朝 +u（湖）
  }

  // ---- 水门：临湖矮墙跨过通湖水道的地方，墙下架一道石梁，梁上照砌墙身、瓦帽 ----
  for (const w of D.walls) for (const [[a, b], [, d]] of w.gates ?? []) {
    if (!D.pools.some((p) => p.name.startsWith('引水道') && b > p.rect[1] - 1 && d < p.rect[3] + 1 && a >= p.rect[0] && a <= p.rect[2] + 0.1)) continue;
    const y = G.terraceAt(a - 1, b - 1)?.y ?? 1.0, L = Math.abs(d - b) + 0.8, vc = (b + d) / 2, th = 0.35;
    grp.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.45, L).translate(a, y - 0.3, vc), M.stone), { name: '水门石梁' }));
    grp.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(th, w.h, L).translate(a, y - 0.075 + w.h / 2, vc), new THREE.MeshStandardMaterial({ map: agedWallTexture(91, 0.6), color: WALL, roughness: 0.97 })), { name: '水门墙身' }));
    grp.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.14, L + 0.1).translate(a, y - 0.075 + w.h + 0.07, vc), new THREE.MeshStandardMaterial({ color: '#1d1e1f', roughness: 0.9, userData: { envScale: 0.25 } })), { name: '水门瓦帽' }));
  }

  // ---- 卧波曲桥（外池东北角，石栏）----
  {
    const Z = D.zigzag, br = createFlatBridge({ path: Z.path, width: Z.width, deckY: Z.deckY, rail: 'stone', span: 2.6, openEnds: 0.8 }, { deck: M.paving, pier: M.stone });
    br.position.y = 0; br.name = '卧波曲桥'; grp.add(br);
  }

  // ---- 石板小路 ----
  { const m = createStonePath(D.paths.lines, D.paths.width, (u, v) => G.ground(u, v) + 0.07, M.paving); if (m) { m.name = '石板小路'; grp.add(m); } }

  // ---- 树 ----
  {
    const bark = barkMaterial(), mats = new Map<string, THREE.Material>();
    const beds: THREE.BufferGeometry[] = [], rims: THREE.BufferGeometry[] = [];
    D.trees.forEach((t, i) => {
      const [u, v] = t.c, y = G.ground(u, v), tree = new THREE.Group();
      if (t.kind === 'willow') {
        if (!mats.has('willow')) mats.set('willow', createLeafMaterial(new THREE.Color().setHSL(0.21, 0.5, 0.82)));
        const k = t.h / SHAPES.willow.height, { trunk, leaves } = buildTree({ ...SHAPES.willow, height: t.h, crownRadius: SHAPES.willow.crownRadius * k, trunkRadius: SHAPES.willow.trunkRadius * k }, 900 + i * 11);
        if (trunk) tree.add(new THREE.Mesh(trunk, bark)); tree.add(new THREE.Mesh(leaves, mats.get('willow')!));
      } else if (t.kind === 'shrub') { // 桂花、山茶一类的灌木：苦槠的小样，叶色深一点
        if (!mats.has('shrub')) mats.set('shrub', createLeafMaterial(new THREE.Color('#c9d2b8'), speciesLeafTexture('kuzhu')));
        const { trunk, leaves } = buildSpeciesTree('kuzhu', 8300 + i * 29, { height: t.h, detail: 'low' });
        tree.add(new THREE.Mesh(trunk, bark), new THREE.Mesh(leaves, mats.get('shrub')!));
      } else {
        if (!mats.has(t.kind)) mats.set(t.kind, createLeafMaterial(SPECIES[t.kind].tint, speciesLeafTexture(t.kind)));
        const { trunk, leaves } = buildSpeciesTree(t.kind, 8100 + i * 41, { height: t.h, detail: 'high' });
        tree.add(new THREE.Mesh(trunk, bark), new THREE.Mesh(leaves, mats.get(t.kind)!));
      }
      tree.position.set(u, y - 0.1, v); tree.rotation.y = i * 1.9; tree.name = `树·${t.kind}`; grp.add(tree);
      if (G.terraceAt(u, v)?.pave === 'slab') { // 铺地上的树长在圆形土坑里：土面高出铺地 5 厘米，一圈乱石矮沿
        const r = t.kind === 'bamboo' ? 2.4 : t.kind === 'shrub' ? 1.0 : 1.5;
        beds.push(new THREE.CircleGeometry(r, 28).rotateX(-Math.PI / 2).translate(u, y + 0.1, v));
        rims.push(new THREE.CylinderGeometry(r + 0.12, r + 0.12, 0.24, 28, 1, true).translate(u, y + 0.1, v), new THREE.CylinderGeometry(r, r, 0.24, 28, 1, true).translate(u, y + 0.1, v), new THREE.RingGeometry(r, r + 0.12, 28).rotateX(-Math.PI / 2).translate(u, y + 0.22, v));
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
