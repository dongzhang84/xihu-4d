/**
 * 柳浪闻莺（约 1915 年）= 钱王祠门前临湖一带（2026-12-03 建，景点卡 docs/research/柳浪闻莺.md，数据 data/features/liulangwenying.json）。
 * 功德坊（石牌坊构件）、坊下条石台、北边码头台、两口方池（条石池岸 + 水面）、坊到祠门的石板道、沿岸石板小路、
 * 康熙"柳浪闻莺"御碑亭 + 几块湖石、柳树和阔叶树；钱王祠只做院墙轮廓和门屋（以后单独做）。
 * 地形：钱王祠门前到湖岸压到离水 0.7–1.0 米（data/geo/pads.json lowers"柳浪闻莺（钱王祠门前）"）。
 */
import * as THREE from 'three';
import { createStonePailou } from '../generators/stonePailou';
import { createStelePavilion, type PavilionParams } from '../generators/pavilion';
import { createStonePath } from '../generators/stonePath';
import { createTaihuStone } from '../generators/taihuStone';
import { createGardenWall } from '../generators/gardenWall';
import { createHall } from '../generators/hall';
import { buildTree, SHAPES } from '../generators/tree';
import { leafMaterial } from '../scene/vegetation';

type P2 = [number, number];
export interface LiulangData {
  axisOut: P2; axisAlong: P2;
  pailou: { x: number; z: number; text: string };
  dock: { along: number; out: number; width: number; depth: number; top: number };
  ponds: { rings: P2[][] };
  walk: { gate: P2; width: number };
  shorePath: { pts: P2[]; width: number };
  stelePavilion: { x: number; z: number; params: PavilionParams };
  rocks: { x: number; z: number; height: number; seed: number }[];
  qianwangci: { wall: P2[]; wallHeight: number; gateHall: { width: number; depth: number; bays: number; storey1: number } };
  trees: { kind: 'willow' | 'broad'; x: number; z: number; s: number }[];
}
export interface LiulangCtx {
  heightAt: (x: number, z: number) => number;
  /** 条石（台、池岸、路），同三潭印月桥面那种浅灰条石 */
  stone: THREE.Material;
  /** 钱王祠已经单独做了（12-03，landmarks/qianwangci.ts）：不画这里的院墙 + 门屋轮廓 */
  skipQianwangci?: boolean;
  /** 这些地方不种树（钱王祠院子里） */
  treeSkip?: (x: number, z: number) => boolean;
  /** 先不种树（等东岸湖岸平滑的岸带铺好以后用 regroundLiulang 按最终地面种） */
  deferTrees?: boolean;
}

export function createLiulang(d: LiulangData, c: LiulangCtx): THREE.Group {
  const grp = new THREE.Group();
  grp.name = '柳浪闻莺';
  const O = d.axisOut, A = d.axisAlong;
  const faceOut = Math.atan2(O[0], O[1]); // 本地 +z 朝湖
  const rotAlong = Math.atan2(-A[1], A[0]); // 本地 +x 沿正面
  const at = (p: P2, da: number, dO: number): P2 => [p[0] + A[0] * da + O[0] * dO, p[1] + A[1] * da + O[1] * dO];
  const gAt = (x: number, z: number) => c.heightAt(x, z);
  /** 盒子：w 沿正面、dd 沿轴线 */
  const slab = (x: number, z: number, w: number, dd: number, y0: number, y1: number, name: string) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, y1 - y0, dd), c.stone);
    m.position.set(x, (y0 + y1) / 2, z); m.rotation.y = rotAlong; m.name = name; m.castShadow = true; m.receiveShadow = true;
    grp.add(m); return m;
  };

  // ---- 功德坊 ----
  const P: P2 = [d.pailou.x, d.pailou.z];
  const gy = Math.max(gAt(P[0], P[1]), 0.6);
  const pl = createStonePailou({ text: d.pailou.text, base: { h: 0.35, below: gy + 1.5, depth: 2.6 } });
  pl.position.set(P[0], gy + 0.35, P[1]); pl.rotation.y = faceOut;
  pl.name = '功德坊';
  grp.add(pl);

  // ---- 码头台（坊北边湖岸）：条石台伸进水里，朝湖两级台阶 ----
  {
    const D = at(P, d.dock.along, d.dock.out);
    slab(D[0], D[1], d.dock.width, d.dock.depth, -1.5, d.dock.top, '码头台');
    for (let k = 1; k <= 2; k++) { const q = at(D, 0, d.dock.depth / 2 + 0.3 * k - 0.15); slab(q[0], q[1], d.dock.width * 0.6, 0.3, -1.5, d.dock.top - 0.17 * k, '码头台阶'); }
  }

  // ---- 方池：条石池岸（顶面高出池边最高地面 0.15）+ 水面（低于池岸顶 0.1，盖过池里的地形；照片里水几乎齐岸）----
  // 水面不在这里画：两口池子一样高，三角形顶点交给 main.ts 用西湖同一套水（createCanalWater，反光 + 倒影，一面镜子）。
  // 12-03 用户："是否你给了西湖水的属性……以后的水池、河流一定要这样做"（构件库"总规矩"、踩坑 R15）
  const pondTop = Math.max(...d.ponds.rings.flat().map(([x, z]) => gAt(x, z))) + 0.15;
  const pondWaterPos: number[] = [];
  for (const r of d.ponds.rings) {
    const top = pondTop;
    const sh = new THREE.Shape(r.map(([x, z]) => new THREE.Vector2(x, z)));
    const tg = new THREE.ShapeGeometry(sh).toNonIndexed();
    const tp = tg.getAttribute('position');
    for (let i = 0; i < tp.count; i++) pondWaterPos.push(tp.getX(i), top - 0.04, tp.getY(i)); // 水几乎齐岸（12-03 用户：方池要和西湖一样反光倒影；原来低 0.1，从高处看像井）
    for (let i = 0; i < r.length; i++) {
      const p0 = r[i], p1 = r[(i + 1) % r.length], L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      const e = new THREE.Mesh(new THREE.BoxGeometry(L + 0.5, top + 1.3, 0.5), c.stone);
      e.position.set((p0[0] + p1[0]) / 2, (top - 1.3) / 2, (p0[1] + p1[1]) / 2);
      e.rotation.y = Math.atan2(-(p1[1] - p0[1]), p1[0] - p0[0]); e.name = '方池池岸'; e.castShadow = true; e.receiveShadow = true;
      grp.add(e);
    }
  }
  grp.userData.pondWaterPos = pondWaterPos;
  grp.userData.center = [P[0] + 20, P[1] + 10];

  // ---- 石板道（坊 → 两池中间 → 祠门）、沿岸石板小路 ----
  const G = d.walk.gate;
  const inPond = (x: number, z: number) => d.ponds.rings.some((r) => { let ins = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) ins = !ins; return ins; });
  const walkFrom = at(P, 0, -1.6);
  const paths = createStonePath([[walkFrom, G]], d.walk.width, (x, z) => (inPond(x, z) ? null : Math.max(gAt(x, z), 0.6)), c.stone);
  if (paths) { paths.name = '功德坊到祠门石板道'; grp.add(paths); }
  const shore = createStonePath([d.shorePath.pts], d.shorePath.width, (x, z) => { const h = gAt(x, z); return h > 0.3 ? h : null; }, c.stone);
  if (shore) { shore.name = '沿岸石板小路'; grp.add(shore); }

  // ---- 御碑亭 + 湖石 ----
  {
    const T = d.stelePavilion, ty = gAt(T.x, T.z);
    const map = (c.stone as THREE.MeshStandardMaterial).map ?? undefined;
    const pav = createStelePavilion(T.params, ty - 0.8, ty, map ? { stone: map, stoneMat: c.stone } : undefined);
    pav.position.set(T.x, 0, T.z); pav.rotation.y = faceOut + Math.PI / 2; // 台阶（+x）朝湖
    pav.name = '柳浪闻莺御碑亭';
    grp.add(pav);
    for (const r of d.rocks) {
      const s = createTaihuStone(r.height, r.seed);
      s.position.set(r.x, gAt(r.x, r.z) - 0.1, r.z); s.rotation.y = r.seed * 1.7;
      grp.add(s);
    }
  }

  // ---- 钱王祠轮廓：院墙（门屋处留口）+ 门屋（钱王祠单独做了以后不画） ----
  if (!c.skipQianwangci) {
    const q = d.qianwangci, gh = q.gateHall;
    const ga = at(G, -gh.width / 2 + 0.3, 0), gb = at(G, gh.width / 2 - 0.3, 0);
    const wall = createGardenWall({ path: q.wall, height: q.wallHeight, thick: 0.35, gates: [{ a: ga, b: gb }], seed: 17 }, gAt);
    wall.name = '钱王祠院墙'; grp.add(wall);
    const C0 = at(G, 0, -gh.depth / 2 + 0.6); // 门屋正面出墙线 0.6 米，院墙断头藏进门屋山墙里（贴着墙线会叠面闪烁，自查 Z01）
    const hall = createHall({ width: gh.width, depth: gh.depth, bays: gh.bays, storeys: 1, storey1: gh.storey1, roofOver: 0.9, roofHeight: 2.5, lift: 0.5, front: 'window', back: 'window', doorBays: [1], backDoorBays: [1], sillHeight: 0.9, aged: 0.35, agedSeed: 5 });
    hall.position.set(C0[0], Math.max(gAt(C0[0], C0[1]), gAt(G[0], G[1])) + 0.3, C0[1]); hall.rotation.y = faceOut;
    hall.name = '钱王祠门屋'; grp.add(hall);
    slab(C0[0], C0[1], gh.width + 1.2, gh.depth + 1.2, hall.position.y - 1.5, hall.position.y, '钱王祠门屋台基');
  }

  // ---- 树（deferTrees 时由 regroundLiulang 种）----
  if (!c.deferTrees) {
    const bark = new THREE.MeshStandardMaterial({ color: '#4a3f35', roughness: 0.95, userData: { vege: true } });
    d.trees.forEach((t, i) => {
      const { trunk, leaves } = buildTree(t.kind === 'willow' ? SHAPES.willow : SHAPES.broad, 900 + i * 17);
      const tree = new THREE.Group();
      if (trunk) tree.add(new THREE.Mesh(trunk, bark));
      tree.add(new THREE.Mesh(leaves, leafMaterial()));
      // 落在水里（地面低于 0.4）就沿朝岸方向（−axisOut）往里挪，最多 60 米；还在水里就不种
      if (c.treeSkip?.(t.x, t.z)) return;
      let tx = t.x, tz = t.z;
      for (let k = 0; k < 120 && gAt(tx, tz) < 0.4; k++) { tx -= O[0] * 0.5; tz -= O[1] * 0.5; }
      if (gAt(tx, tz) < 0.4) return;
      tree.position.set(tx, gAt(tx, tz) - 0.1, tz);
      tree.scale.setScalar(t.s); tree.rotation.y = i * 1.9;
      grp.add(tree);
    });
  }
  return grp;
}

/**
 * 东岸湖岸平滑（杭州城 v25）的岸带铺在柳浪闻莺上面，还把岸边十几米的地形压到水下（12-03 用户："钱王祠前的路断了""几棵树在水里"）。
 * 岸带铺好以后调这个：topAt = 地形网格和岸带两者取高。功德坊到祠门的石板道、沿岸石板小路按 topAt 重铺（高出地面 5 厘米以上）；
 * 原来的树按 topAt 落地，落在水里的沿朝岸方向往里挪，挪不出来就不种；再沿湖岸种一排柳树（12-03 用户选 B："否则太荒凉了"）[推测]。
 */
export function regroundLiulang(grp: THREE.Group, d: LiulangData, c: LiulangCtx, topAt: (x: number, z: number) => number): { willows: number; moved: number; dropped: number } {
  const O = d.axisOut, A = d.axisAlong, P: P2 = [d.pailou.x, d.pailou.z], G = d.walk.gate;
  const inPond = (x: number, z: number, m = 0) => d.ponds.rings.some((r) => {
    const xs = r.map((q) => q[0]), zs = r.map((q) => q[1]);
    if (x < Math.min(...xs) - m || x > Math.max(...xs) + m || z < Math.min(...zs) - m || z > Math.max(...zs) + m) return false;
    if (m > 0) return true;
    let ins = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) ins = !ins; return ins;
  });
  for (const nm of ['功德坊到祠门石板道', '沿岸石板小路']) { const o = grp.getObjectByName(nm); if (o) { grp.remove(o); (o as THREE.Mesh).geometry.dispose(); } }
  const walkFrom: P2 = [P[0] - O[0] * 1.6, P[1] - O[1] * 1.6];
  const walk = createStonePath([[walkFrom, G]], d.walk.width, (x, z) => (inPond(x, z) ? null : Math.max(topAt(x, z), 0.6) + 0.05), c.stone);
  if (walk) { walk.name = '功德坊到祠门石板道'; grp.add(walk); }
  const shore = createStonePath([d.shorePath.pts], d.shorePath.width, (x, z) => { const h = topAt(x, z); return h > 0.3 ? h + 0.05 : null; }, c.stone);
  if (shore) { shore.name = '沿岸石板小路'; grp.add(shore); }

  // 树：原来的 + 沿湖岸一排柳树
  const bark = new THREE.MeshStandardMaterial({ color: '#4a3f35', roughness: 0.95, userData: { vege: true } });
  let sd = 20261203; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const list: { kind: 'willow' | 'broad'; x: number; z: number; s: number }[] = d.trees.map((t) => ({ ...t }));
  const T = d.stelePavilion;
  for (let s = -115; s <= 115; s += 10.5) {
    if (Math.abs(s) < 9) continue; // 功德坊正前方留空，看得见坊
    const along = s + (rnd() - 0.5) * 3;
    let x = P[0] + A[0] * along + O[0] * 30, z = P[1] + A[1] * along + O[1] * 30, k = 0;
    for (; k < 160 && topAt(x, z) < 0.5; k++) { x -= O[0] * 0.5; z -= O[1] * 0.5; } // 从湖里往岸上走，到岸
    if (k >= 160) continue;
    const inl = 2.5 + rnd() * 3.5; x -= O[0] * inl; z -= O[1] * inl;
    if (inPond(x, z, 3) || c.treeSkip?.(x, z) || Math.hypot(x - T.x, z - T.z) < 7 || list.some((t) => Math.hypot(t.x - x, t.z - z) < 6)) continue;
    list.push({ kind: 'willow', x, z, s: 0.75 + rnd() * 0.5 });
  }
  let moved = 0, dropped = 0, willows = 0;
  list.forEach((t, i) => {
    if (c.treeSkip?.(t.x, t.z)) return;
    let tx = t.x, tz = t.z, k = 0;
    for (; k < 80 && topAt(tx, tz) < 0.4; k++) { tx -= O[0] * 0.5; tz -= O[1] * 0.5; }
    if (topAt(tx, tz) < 0.4) { dropped++; return; }
    if (k) moved++;
    const { trunk, leaves } = buildTree(t.kind === 'willow' ? SHAPES.willow : SHAPES.broad, 900 + i * 17);
    const tree = new THREE.Group();
    if (trunk) tree.add(new THREE.Mesh(trunk, bark));
    tree.add(new THREE.Mesh(leaves, leafMaterial()));
    tree.position.set(tx, topAt(tx, tz) - 0.1, tz);
    tree.scale.setScalar(t.s); tree.rotation.y = i * 1.9; tree.name = '柳浪闻莺树';
    tree.traverse((m) => { if (m instanceof THREE.Mesh) { m.castShadow = true; m.receiveShadow = true; } });
    grp.add(tree);
    if (t.kind === 'willow') willows++;
  });
  return { willows, moved, dropped };
}

