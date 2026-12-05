import * as THREE from 'three';
import { recomputeTerrainNormals } from '../scene/terrainNormals';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHall, type HallParams } from '../generators/hall';
import { createGableHouse, type GableHouseParams } from '../generators/gableHouse';
import { createGardenWall } from '../generators/gardenWall';
import { createStelePavilion } from '../generators/pavilion';
import { slabTexture } from '../generators/courtyard';
import { buildTree, SHAPES } from '../generators/tree';
import { leafMaterial, barkMaterial } from '../scene/vegetation';

/**
 * 净慈寺设计稿（2026-12-03，待审）：按 data/features/jingcisi.json 的 design 摆出整座寺。
 * 本地坐标：原点 = 北墙正中，X 向东、Z 向南（往寺里），y 相对路面。返回的组还没放进主场景，只在 design/jingci.html 预览。
 * 台地 → 台阶 → 院墙（外圈 + 台地之间的横墙）→ 殿（createHall，台明 0.6）→ 厢房寮舍（createGableHouse）→ 井亭。
 */
export interface JingciDesign {
  ring: [number, number][];
  eastBlock: [number, number][];
  terraces: { name: string; z0: number; z1: number; y: number }[];
  steps: { z: number; width: number }[];
  /** 中轴主路宽（米） */
  path?: { width: number };
  plaza: { x0: number; x1: number; z0: number; z1: number };
  wall: { height: number; gateWidth: number };
  crossWalls: number[];
  /** plinth：台明高（默认 0.6）；台明每边比墙面宽出 0.3（2026-12-03 用户：基座石头太大了，原来 0.8） */
  halls: { name: string; x: number; z: number; plinth?: number; hall: Omit<HallParams, never> }[];
  houses: { name: string; x: number; z: number; rot: number; house: GableHouseParams }[];
  well: { name: string; x: number; z: number; span: number };
  /** 外圈墙上的侧门、东院的门（门洞两端点，本地坐标，要在墙线上）。2026-12-03 用户：东院至少开两到三个门，和净慈连通 */
  sideGates?: { a: [number, number]; b: [number, number] }[];
  eastGates?: { a: [number, number]; b: [number, number] }[];
  /** 寺里的树（本地坐标）：shape 用 tree.ts 的 SHAPES，h 树高 */
  trees?: { x: number; z: number; shape: string; h: number; r?: number }[];
  /** 东边小院落的台面（本地 y）；不给 = 前院台面。主场景按那块地的地形定（它在坡上，比前院高） */
  eastBlockY?: number;
  /** 墙色：寺院黄墙（2026-12-03 用户） */
  colors?: { wall: string; aged?: { wall: number } };
}

/**
 * 中轴主路的石头（2026-12-03 用户：主干道的石路和周围庭院的石板要区别开）：
 * 一张 = 路宽 × 4 米；两边各一道窄边石顺路走，中间大块条石横铺（每行 0.5 米，一行一到两块），颜色偏深偏青，缝更粗。
 * 院子是小块石板错缝、偏浅偏黄（courtyard.ts slabTexture）。
 */
export function pathTexture(): THREE.CanvasTexture {
  const W = 256, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#2e2d2a'; g.fillRect(0, 0, W, H); // 缝
  let sd = 7; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const edge = 20, rowH = H / 8;
  for (const x0 of [0, W - edge]) for (let y = 0; y < H; y += H / 2) { const v = 96 + r() * 16; g.fillStyle = `rgb(${v},${v},${v + 4})`; g.fillRect(x0 + 2, y + 2, edge - 4, H / 2 - 4); } // 边石
  for (let row = 0; row < 8; row++) {
    const split = r() < 0.55 ? 0 : edge + 30 + r() * (W - 2 * edge - 60); // 一块通长，或者两块
    const segs = split ? [[edge, split], [split, W - edge]] : [[edge, W - edge]];
    for (const [a, b] of segs) {
      const v = 108 + r() * 26;
      g.fillStyle = `rgb(${v - 2},${v},${v + 6})`;
      g.fillRect(a + 3, row * rowH + 3, b - a - 6, rowH - 6);
      for (let k = 0; k < 5; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '50,50,48' : '170,170,165'},${0.08 + r() * 0.1})`; g.fillRect(a + 6 + r() * (b - a - 20), row * rowH + 5 + r() * (rowH - 14), 6 + r() * 14, 3 + r() * 6); }
    }
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** 多边形和横线 Z = z 的交点 X（从小到大） */
function crossX(ring: [number, number][], z: number): number[] {
  const xs: number[] = [];
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];
    if ((az <= z) !== (bz <= z)) xs.push(ax + ((bx - ax) * (z - az)) / (bz - az));
  }
  return xs.sort((a, b) => a - b);
}

/** 多边形截取 z0 ≤ Z ≤ z1 一段（Sutherland–Hodgman，两刀） */
function clipBand(ring: [number, number][], z0: number, z1: number): [number, number][] {
  const cut = (pts: [number, number][], keep: (p: [number, number]) => boolean, zc: number) => {
    const out: [number, number][] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], ka = keep(a), kb = keep(b);
      if (ka) out.push(a);
      if (ka !== kb) out.push([a[0] + ((b[0] - a[0]) * (zc - a[1])) / (b[1] - a[1]), zc]);
    }
    return out;
  };
  return cut(cut(ring, (p) => p[1] >= z0, z0), (p) => p[1] <= z1, z1);
}

export function createJingciTemple(D: JingciDesign, stone?: THREE.Material): THREE.Group {
  const grp = new THREE.Group();
  grp.name = '净慈寺';
  const stoneMat = stone ?? new THREE.MeshStandardMaterial({ color: '#7a756b', roughness: 0.92 }); // 台基、台阶、台地挡土墙
  const slabMap = slabTexture();
  const floorMat = new THREE.MeshStandardMaterial({ map: slabMap, color: '#c9c3b6', roughness: 0.95 });
  const yellow = D.colors?.wall, wallAged = D.colors?.aged?.wall;
  // 超出台地范围的 Z 夹回最前 / 最后一级（2026-12-03：原来返回 0，后墙按"往外 3 米"取到 0，整道墙埋进后院台面下）
  const tz0 = Math.min(...D.terraces.map((t) => t.z0)), tz1 = Math.max(...D.terraces.map((t) => t.z1));
  const terraceY = (z: number) => { const zc = z < tz0 ? -Infinity : Math.min(z, tz1 - 0.01); for (const t of D.terraces) if (zc >= t.z0 && zc < t.z1) return t.y; return 0; };
  const shadow = (o: THREE.Object3D) => o.traverse((m) => { if (m instanceof THREE.Mesh) { m.castShadow = true; m.receiveShadow = true; } });

  // ---- 台地：多边形按 Z 切段，从 y = -1 挤到台面；台面单独一层石板（贴图按米，一张 4 米） ----
  const floorParts: THREE.BufferGeometry[] = [], blockParts: THREE.BufferGeometry[] = [];
  const addSlab = (poly: [number, number][], y: number) => {
    if (poly.length < 3) return;
    const shape = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z)));
    const blk = new THREE.ExtrudeGeometry(shape, { depth: y + 1, bevelEnabled: false });
    blk.rotateX(-Math.PI / 2); blk.translate(0, -1, 0);
    blockParts.push(blk.toNonIndexed());
    const top = new THREE.ShapeGeometry(shape);
    top.rotateX(-Math.PI / 2); top.translate(0, y + 0.01, 0);
    const uv = top.getAttribute('uv') as THREE.BufferAttribute, pos = top.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 4, pos.getZ(i) / 4);
    floorParts.push(top.toNonIndexed());
  };
  for (const t of D.terraces) addSlab(clipBand(D.ring, t.z0, t.z1), t.y);
  const eastY = D.eastBlockY ?? D.terraces[0].y;
  addSlab(D.eastBlock, eastY);
  // 门前广场不在这里做：在寺外贴地铺（jingciSurround.ts），和湖边土路齐平（2026-12-03 用户：泥路和石台高度不一样，让石台没有高度）
  // 台阶：在下一级台地上，每级高 ≤ 0.16、深 0.32
  for (const s of D.steps) {
    const lo = terraceY(s.z - 0.5), hi = terraceY(s.z + 0.5), n = Math.ceil((hi - lo) / 0.16), h = (hi - lo) / n;
    for (let k = 0; k < n; k++) {
      const b = new THREE.BoxGeometry(s.width, lo + h * (k + 1) + 1, 0.32);
      b.translate(0, (lo + h * (k + 1) - 1) / 2, s.z - (n - k - 0.5) * 0.32);
      blockParts.push(b.toNonIndexed());
    }
  }
  grp.add(new THREE.Mesh(mergeGeometries(blockParts.map((g) => { g.deleteAttribute('uv'); return g; })), stoneMat));
  grp.add(new THREE.Mesh(mergeGeometries(floorParts), floorMat));

  // ---- 院墙：外圈（北墙正中留山门）、台地之间的横墙（正中留台阶口） ----
  // 墙脚按前后 3 米内最低的台面算：跨台地时墙脚不悬在低的那级上（院墙构件会把地面高度前后平均，按台面原样给会在台地边露出一道缝）
  const groundAt = (x: number, z: number) => (x > D.ring.reduce((m, q) => Math.max(m, q[0]), -Infinity) + 5 ? eastY : Math.min(terraceY(z - 3), terraceY(z), terraceY(z + 3)));
  const ring = D.ring, gw = D.wall.gateWidth / 2;
  const [f0, f1] = [ring[0], ring[1]]; // 北墙：ring 前两个点（西 → 东）
  const onFront = (x: number): [number, number] => [x, f0[1] + ((f1[1] - f0[1]) * (x - f0[0])) / (f1[0] - f0[0])];
  const outer: [number, number][] = [onFront(gw), ...ring.slice(1), ring[0], onFront(-gw)];
  grp.add(createGardenWall({ path: outer, height: D.wall.height, thick: 0.45, seed: 31, color: yellow, aged: wallAged, gates: D.sideGates }, groundAt));
  grp.add(createGardenWall({ path: [...D.eastBlock, D.eastBlock[0]], height: D.wall.height - 0.6, thick: 0.4, seed: 32, color: yellow, aged: wallAged, gates: D.eastGates }, groundAt));
  for (const z of D.crossWalls) {
    const xs = crossX(ring, z + 0.3), half = (D.steps.find((s) => s.z === z)?.width ?? 8) / 2 + 1;
    if (xs.length < 2) continue;
    for (const seg of [[xs[0], -half], [half, xs[xs.length - 1]]]) grp.add(createGardenWall({ path: [[seg[0], z + 0.3], [seg[1], z + 0.3]], height: 3.0, thick: 0.4, seed: 33 + z, color: yellow, aged: wallAged }, groundAt));
  }

  // ---- 殿：createHall 正面 +z，转 180° 朝北；台明 0.6 ----
  for (const h of D.halls) {
    const y = terraceY(h.z), hp = h.hall as HallParams;
    const hall = createHall({ ...hp, wallColor: yellow ?? hp.wallColor });
    const ph = h.plinth ?? 0.6, PO = 0.3;
    hall.position.set(h.x, y + ph, h.z);
    hall.rotation.y = Math.PI;
    hall.name = h.name;
    shadow(hall);
    grp.add(hall);
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(hp.width + 2 * PO, ph + 1, hp.depth + 2 * PO), stoneMat);
    plinth.position.set(h.x, y + (ph - 1) / 2, h.z);
    plinth.castShadow = plinth.receiveShadow = true;
    grp.add(plinth);
    const top = new THREE.PlaneGeometry(hp.width + 2 * PO, hp.depth + 2 * PO).rotateX(-Math.PI / 2); // 台明顶面铺石板（原来素石顶面在日光下发蓝）
    { const uv = top.getAttribute('uv') as THREE.BufferAttribute; for (let k = 0; k < uv.count; k++) uv.setXY(k, (uv.getX(k) * (hp.width + 2 * PO)) / 4, (uv.getY(k) * (hp.depth + 2 * PO)) / 4); }
    const tm = new THREE.Mesh(top, floorMat);
    tm.position.set(h.x, y + ph + 0.01, h.z);
    tm.receiveShadow = true;
    grp.add(tm);
  }
  // ---- 殿的台阶（2026-12-03 用户：大门口应该有台阶）：台明顶（台面 + 0.6）下到台面，每级 ≤ 0.16、深 0.32；中轴上的殿前后都有，别的殿只有前面 ----
  const stepParts: THREE.BufferGeometry[] = [];
  const blocked: [number, number][] = []; // 中轴上被殿、台阶占住的 Z 段，主路在这里断开
  const flight = (x: number, zEdge: number, dir: 1 | -1, lo: number, hi: number, w: number) => {
    const n = Math.max(1, Math.ceil((hi - lo) / 0.16)), h = (hi - lo) / n;
    for (let k = 0; k < n; k++) { // k = 0 最上一级（贴台明）
      const top = hi - h * k, b = new THREE.BoxGeometry(w, top - lo + 0.5, 0.32);
      b.translate(x, (top + lo - 0.5) / 2, zEdge + dir * (k + 0.5) * 0.32);
      stepParts.push(b.toNonIndexed());
    }
    return n * 0.32;
  };
  for (const h of D.halls) {
    const hp = h.hall as HallParams, y = terraceY(h.z), ph = h.plinth ?? 0.6, half = hp.depth / 2 + 0.3, w = Math.min(8, hp.width * 0.5);
    const front = h.z - half, back = h.z + half;
    const lf = flight(h.x, front, -1, front - 2 < D.terraces[0].z0 ? 0.05 /* 山门前下到门前广场 */ : y, y + ph, w);
    let lb = 0;
    if (h.x === 0) lb = flight(h.x, back, 1, y, y + ph, w);
    if (h.x === 0) blocked.push([front - lf, back + lb]);
  }
  for (const st of D.steps) { const lo = terraceY(st.z - 0.5), hi = terraceY(st.z + 0.5); blocked.push([st.z - Math.ceil((hi - lo) / 0.16) * 0.32, st.z]); }
  grp.add(new THREE.Mesh(mergeGeometries(stepParts), stoneMat));
  // ---- 中轴主路：门前广场北边到后殿，被殿、台阶断开；比院子石板高 3 厘米 ----
  {
    const W = D.path?.width ?? 4, z0 = Math.min(...blocked.map((b) => b[0])), z1 = Math.max(...D.halls.filter((h) => h.x === 0).map((h) => h.z)); // 从山门台阶前起；广场上那段在寺外贴地铺
    grp.userData.pathStartZ = z0;
    const cuts: [number, number][] = [];
    let z = z0;
    for (const [a, b] of [...blocked].sort((u, v) => u[0] - v[0])) { if (a > z) cuts.push([z, a]); z = Math.max(z, b); }
    if (z < z1) cuts.push([z, z1]);
    const parts: THREE.BufferGeometry[] = [];
    for (const [a, b] of cuts) {
      // 跨台地边（前院 -1）时按台地分开
      const edges = [a, ...D.terraces.map((t) => t.z0).filter((e) => e > a && e < b), b];
      for (let i = 0; i < edges.length - 1; i++) {
        const za = edges[i], zb = edges[i + 1], y = (za + zb) / 2 < D.terraces[0].z0 ? 0.05 : terraceY((za + zb) / 2);
        const g = new THREE.PlaneGeometry(W, zb - za).rotateX(-Math.PI / 2);
        g.translate(0, y + 0.04, (za + zb) / 2);
        const uv = g.getAttribute('uv') as THREE.BufferAttribute, pos = g.getAttribute('position') as THREE.BufferAttribute;
        for (let k = 0; k < uv.count; k++) uv.setXY(k, (pos.getX(k) + W / 2) / W, pos.getZ(k) / 4);
        parts.push(g);
      }
    }
    const road = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ map: pathTexture(), color: '#a39d92' /* 压暗、偏暖：太亮在日光下发白发青 */, roughness: 0.9 }));
    road.receiveShadow = true;
    road.name = '中轴主路';
    grp.add(road);
  }
  // ---- 厢房、寮舍：createGableHouse 正面 +z，rot 度 ----
  for (const h of D.houses) {
    const y = h.x > D.ring.reduce((m, q) => Math.max(m, q[0]), -Infinity) + 5 ? eastY : terraceY(h.z), house = createGableHouse({ ...h.house, wallColor: yellow ?? h.house.wallColor, base: 0.4, sink: 1 }, stoneMat);
    house.position.set(h.x, y + 0.4, h.z);
    house.rotation.y = THREE.MathUtils.degToRad(h.rot);
    house.name = h.name;
    shadow(house);
    grp.add(house);
  }
  // ---- 运木古井：井栏 + 方井亭 ----
  {
    const w = D.well, y = terraceY(w.z);
    const pav = createStelePavilion({ sides: 4, span: w.span, columnHeight: 2.8, overhang: 0.9, roofHeight: 1.9, baseHeight: 0.3, steps: false, content: 'none' }, y - 0.5, y, { stone: slabMap, stoneMat });
    pav.position.set(w.x, 0, w.z);
    pav.name = w.name;
    grp.add(pav);
    const curbMat = stoneMat.clone();
    curbMat.side = THREE.DoubleSide;
    const curb = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.75, 0.7, 20, 1, true), curbMat);
    curb.position.set(w.x, y + 0.3 + 0.35, w.z);
    grp.add(curb);
    const water = new THREE.Mesh(new THREE.CircleGeometry(0.66, 20).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#0d0f10', roughness: 0.3 }));
    water.position.set(w.x, y + 0.45, w.z);
    grp.add(water);
  }
  // ---- 寺里的树（2026-12-03 用户：要不要加一些绿化）：鲍希曼 256 院里大树冒出院墙、灵隐照片主路两边大树 ----
  if (D.trees?.length) {
    const bark = barkMaterial();
    D.trees.forEach((t, i) => {
      const base = SHAPES[t.shape] ?? SHAPES.mid, k = t.h / base.height;
      const { trunk, leaves } = buildTree({ ...base, height: t.h, crownRadius: t.r ?? base.crownRadius * k, trunkRadius: base.trunkRadius * k, cardSize: base.cardSize * Math.sqrt(k) }, 300 + i * 17);
      const tree = new THREE.Group();
      tree.name = '寺里的树';
      if (trunk) tree.add(new THREE.Mesh(trunk, bark));
      tree.add(new THREE.Mesh(leaves, leafMaterial()));
      const east = t.x > D.ring.reduce((m, q) => Math.max(m, q[0]), -Infinity) + 5;
      tree.position.set(t.x, (east ? eastY : terraceY(t.z)) - 0.1, t.z);
      tree.rotation.y = i * 1.3;
      shadow(tree);
      grp.add(tree);
    });
  }
  return grp;
}

/**
 * 主场景：寺院范围（主院、东院、门前广场，外加一格网格的余量）里的地形点压到各级台面以下 0.25 米，台地不被地形顶穿。
 * 照杭州城的做法在运行时改地形网格（不重新生成高度图）；heightAt、随机植被用的是原始高度，不受影响。
 * origin：寺院本地原点的世界坐标；yBase：本地 y = 0（路面）的世界高度。返回改了几个点。
 */
export function carveTerrainForTemple(D: JingciDesign, mesh: THREE.Mesh, meta: { nx: number; nz: number; x0: number; z0: number; cell: number }, origin: [number, number], yBase: number): number {
  const g = mesh.geometry as THREE.BufferGeometry, pa = g.getAttribute('position') as THREE.BufferAttribute;
  const p = D.plaza, plaza: [number, number][] = [[p.x0, p.z0], [p.x1, p.z0], [p.x1, p.z1], [p.x0, p.z1]];
  const regions = [D.ring, D.eastBlock, plaza];
  const inside = (r: [number, number][], x: number, z: number) => { let c = false; for (let a = 0, b = r.length - 1; a < r.length; b = a++) { const [xi, zi] = r[a], [xj, zj] = r[b]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };
  const near = (r: [number, number][], x: number, z: number, e: number) => r.some((a, k) => { const b = r[(k + 1) % r.length], dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L2)); return Math.hypot(a[0] + t * dx - x, a[1] + t * dz - z) < e; });
  const zs = D.terraces.map((t) => [t.z0, t.z1]).flat(), zMin = Math.min(...zs), zMax = Math.max(...zs);
  const tY = (z: number) => { const zc = Math.max(zMin, Math.min(zMax - 0.01, z)); return D.terraces.find((t) => zc >= t.z0 && zc < t.z1)?.y ?? 0; };
  const all = regions.flat(), e = meta.cell * 1.05;
  const X0 = Math.min(...all.map((q) => q[0])) - e + origin[0], X1 = Math.max(...all.map((q) => q[0])) + e + origin[0];
  const Z0 = Math.min(...all.map((q) => q[1])) - e + origin[1], Z1 = Math.max(...all.map((q) => q[1])) + e + origin[1];
  let n = 0;
  for (let j = Math.max(0, Math.floor((Z0 - meta.z0) / meta.cell)); j <= Math.min(meta.nz - 1, Math.ceil((Z1 - meta.z0) / meta.cell)); j++) {
    for (let i = Math.max(0, Math.floor((X0 - meta.x0) / meta.cell)); i <= Math.min(meta.nx - 1, Math.ceil((X1 - meta.x0) / meta.cell)); i++) {
      const k = j * meta.nx + i, x = pa.getX(k) - origin[0], z = pa.getZ(k) - origin[1];
      const hit = regions.find((r) => inside(r, x, z) || near(r, x, z, e));
      if (!hit) continue;
      const lim = yBase + (hit === plaza && !inside(D.ring, x, z) ? 0.05 : hit === D.eastBlock ? D.eastBlockY ?? D.terraces[0].y : tY(z)) - 0.25;
      if (pa.getY(k) > lim) { pa.setY(k, lim); n++; }
    }
  }
  if (n) { pa.needsUpdate = true; recomputeTerrainNormals(g); }
  return n;
}

/** 点在寺院范围（主院、东院、门前广场）里或离边 margin 米内：清随机植被用（压地形的余量里树会悬空） */
export function nearTemple(D: JingciDesign, origin: [number, number], wx: number, wz: number, margin: number): boolean {
  const x = wx - origin[0], z = wz - origin[1], p = D.plaza;
  const regions: [number, number][][] = [D.ring, D.eastBlock, [[p.x0, p.z0], [p.x1, p.z0], [p.x1, p.z1], [p.x0, p.z1]]];
  return regions.some((r) => {
    let c = false; for (let a = 0, b = r.length - 1; a < r.length; b = a++) { const [xi, zi] = r[a], [xj, zj] = r[b]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; }
    return c || r.some((a, k) => { const b = r[(k + 1) % r.length], dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L2)); return Math.hypot(a[0] + t * dx - x, a[1] + t * dz - z) < margin; });
  });
}

/**
 * 同样的贴图、材质只留一份（2026-12-03 用户：去净慈一卡一卡）：每座殿、房、墙各自生成一套画布贴图（瓦、格扇、窗纸、门板、做旧墙面……），
 * 寺里约 90 张，第一次进画面一起上传显卡，顿一下。按画布内容（抽样像素）+ 平铺参数认同样的贴图，按类型、颜色、贴图等认同样的材质，换成同一个对象。
 * 只动 MeshStandardMaterial；水面（ShaderMaterial）不动。返回合并前后的贴图张数和材质个数。
 */
export function shareMaterials(root: THREE.Object3D): { textures: [number, number]; materials: [number, number] } {
  const texKey = new Map<THREE.Texture, string>(), texByKey = new Map<string, THREE.Texture>();
  const keyOf = (t: THREE.Texture | null): string => {
    if (!t) return '-';
    if (texKey.has(t)) return texKey.get(t)!;
    let k = `${t.uuid}`;
    const img = t.image as HTMLCanvasElement | undefined;
    if (img && 'getContext' in img) {
      const d = img.getContext('2d')!.getImageData(0, 0, img.width, img.height).data;
      let h = 2166136261;
      for (let i = 0; i < d.length; i += 37) h = Math.imul(h ^ d[i], 16777619);
      k = `${img.width}x${img.height}:${h >>> 0}:${t.wrapS}${t.wrapT}:${t.repeat.x},${t.repeat.y}:${t.offset.x},${t.offset.y}:${t.colorSpace}`;
    }
    texKey.set(t, k);
    if (!texByKey.has(k)) texByKey.set(k, t);
    return k;
  };
  const matByKey = new Map<string, THREE.Material>();
  const allTex = new Set<THREE.Texture>(), allMat = new Set<THREE.Material>();
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const one = (m: THREE.Material): THREE.Material => {
      allMat.add(m);
      if (!(m instanceof THREE.MeshStandardMaterial) || m instanceof THREE.MeshPhysicalMaterial) return m;
      for (const slot of ['map', 'normalMap'] as const) { const t = m[slot]; if (t) { allTex.add(t); m[slot] = texByKey.get(keyOf(t))!; } }
      const k = [m.type, m.color.getHexString(), m.roughness, m.metalness, m.side, m.vertexColors, m.transparent, m.alphaTest, m.polygonOffset, m.polygonOffsetFactor, m.polygonOffsetUnits, keyOf(m.map), keyOf(m.normalMap), JSON.stringify(m.userData)].join('|');
      if (!matByKey.has(k)) matByKey.set(k, m);
      return matByKey.get(k)!;
    };
    o.material = Array.isArray(o.material) ? o.material.map(one) : one(o.material);
  });
  return { textures: [allTex.size, texByKey.size], materials: [allMat.size, matByKey.size] };
}
