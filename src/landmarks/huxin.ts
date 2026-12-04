/**
 * 湖心亭岛、阮公墩（约 1915 年）。2026-12-03 建（用户："湖心亭（连带阮公墩）你找资料，然后开始建模吧"），景点卡 docs/research/湖心亭.md，
 * 数据 data/features/huxinting.json（世界坐标）。
 *
 * 湖心亭岛：泥土草坡入水（不砌石岸）；岛上一圈白墙青瓦（四面开门，南门石牌坊；只有二手资料和 1916 示意画，用户 12-03 要保留）；院里两层重檐层楼居中朝南，后面三间敞堂、再后伸到湖上的水轩，
 * 西边一道画廊把楼和敞堂连成"匚"形（开口朝东，1937 图）；东边碑亭、东北角龙王庙；南岸码头；大冠阔叶树盖满全岛（1908–10 照片）。
 * 民国初"废圮不治"（1921《西湖新志》）→ 房子做旧。
 * 阮公墩：贴着水面的低平土墩，土岸缓坡入水，一圈柳树、西头两三棵大树，没有房子（照片、彭玉麟"软公墩"）。
 */
import * as THREE from 'three';
import { createHall } from '../generators/hall';
import { createCorridor } from '../generators/corridor';
import { createGardenWall } from '../generators/gardenWall';
import { createStonePailou } from '../generators/stonePailou';
import { createStelePavilion } from '../generators/pavilion';
import { createGableHouse } from '../generators/gableHouse';
import { buildTree, SHAPES } from '../generators/tree';
import { leafMaterial } from '../scene/vegetation';

type P2 = [number, number];
export interface HuxinData {
  huxin: { center: P2; ring: P2[]; land: number; wallInset: number; wallHeight: number };
  ruangong: { center: P2; ring: P2[]; land: number; trees: { willows: number; big: number } };
}
export interface HuxinCtx {
  stone: THREE.Material; grass?: THREE.Material; mud?: THREE.Material;
  /** 全场地形材质（按世界坐标铺草地 / 泥地贴图，要 color + splat 顶点属性）。主场景传 terrain.mesh.material（12-03 用户："湖心亭的地面很假"） */
  ground?: THREE.Material;
}
/** 给几何体加地形材质要的 color、splat：草 [1,0,0,0] → 泥 [0,0,0,1]，按 mudOf(y) 混 */
function groundAttrs(g: THREE.BufferGeometry, mudOf: (y: number) => number) {
  const pa = g.getAttribute('position'), col: number[] = [], spl: number[] = [];
  for (let k = 0; k < pa.count; k++) { const m = Math.max(0, Math.min(1, mudOf(pa.getY(k)))); const v = (0.86 + 0.12 * Math.sin(pa.getX(k) * 0.37 + pa.getZ(k) * 0.23)) * (1 - 0.62 * m); col.push(v, v, v); spl.push((1 - m) * 0.75, (1 - m) * 0.25, 0, m); } // 泥压暗一半（湿泥；不压在太阳下发灰白），草里掺一点林地色
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('splat', new THREE.Float32BufferAttribute(spl, 4));
  return g;
}

/** 岸线圆滑：Chaikin 切角两轮（12-04 用户："湖心亭的岸的轮廓太有棱有角了，应该更 smooth 一点"） */
const smoothRing = (ring: P2[], n = 2): P2[] => { let r = ring; for (let k = 0; k < n; k++) { const o: P2[] = []; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); } r = o; } return r; };
/** 沿岸线法向往外推 d 米（负数往里）。岸坡用它，不用 shrink 的"从岛心放射"——凹进去的岸那样推会折叠，12-04 第一次东头翘出一片薄片 */
const offsetRing = (ring: P2[], d: number): P2[] => {
  let A = 0; for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; A += a[0] * b[1] - b[0] * a[1]; }
  const sg = A > 0 ? 1 : -1; // 让法向朝外（第一次符号反了，坡推进岛里被岛面盖住；pick 自查过）
  return ring.map((p, i) => {
    const a = ring[(i - 1 + ring.length) % ring.length], b = ring[(i + 1) % ring.length];
    const tx = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(tx, tz) || 1;
    return [p[0] + (sg * tz / l) * d, p[1] - (sg * tx / l) * d];
  });
};
const shrink = (ring: P2[], c: P2, d: number): P2[] => ring.map(([x, z]) => { const dx = x - c[0], dz = z - c[1], r = Math.hypot(dx, dz) || 1, k = Math.max(0.2, (r - d) / r); return [c[0] + dx * k, c[1] + dz * k]; });
/** 环上最靠某个方向的点（序号） */
const extreme = (ring: P2[], dx: number, dz: number) => ring.reduce((bi, p, i) => (p[0] * dx + p[1] * dz > ring[bi][0] * dx + ring[bi][1] * dz ? i : bi), 0);
function makeTree(kind: 'willow' | 'broad' | 'shrub', seed: number, s: number, bark: THREE.Material) {
  const { trunk, leaves } = buildTree(SHAPES[kind], seed);
  const t = new THREE.Group();
  if (trunk) { const m = new THREE.Mesh(trunk, bark); m.castShadow = true; t.add(m); }
  const l = new THREE.Mesh(leaves, leafMaterial()); l.castShadow = true; t.add(l);
  t.scale.setScalar(s); t.rotation.y = seed * 1.7;
  return t;
}
/** 岛面：多边形平地 + 外圈斜坡（土岸）或竖直条石墙（石岸），一直伸到水下 */
function islandGround(ring: P2[], top: number, stoneWall: boolean, c: HuxinCtx, grp: THREE.Group, _center: P2) {
  const grass = c.grass ?? new THREE.MeshStandardMaterial({ color: '#3b4a24', roughness: 1 }); // 第一稿 5a6342 太浅（照片里岛是深色的）；434d2f 在太阳下发灰，再绿一点
  const mud = c.mud ?? new THREE.MeshStandardMaterial({ color: '#33291c', roughness: 0.85 }); // 湿泥：深褐
  const sh = new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, -z)));
  const topG = new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2);
  const mudOf = (y: number) => (top - 0.3 - y) / (top * 0.5); // 坡上半截草土混杂，下半截湿泥（12-04 岛加厚以后按岛高算）
  if (c.ground) { topG.translate(0, top, 0); groundAttrs(topG, mudOf); topG.translate(0, -top, 0); const n = topG.getAttribute('normal'); for (let k = 0; k < n.count; k++) n.setXYZ(k, 0, 1, 0); }
  const top0 = new THREE.Mesh(topG, c.ground ?? grass);
  top0.position.y = top; top0.receiveShadow = true; top0.name = '岛面'; grp.add(top0);
  // 岸：石岸 = 竖直条石墙到水下 1.5 米；土岸 = 两段缓坡——上段草地（岸线外 1.8 米降到水面上 0.08），下段湿泥（再外 2.2 米到水下 0.6）
  // （12-03 用户："湖心亭岸的边缘，你画的都是白色的，不对，应该是泥土和绿草延伸到水里"；一段泥坡在太阳下发灰白，看不出土和草）
  const band = (inner: P2[], yi: number, outer: P2[], yo: number, mat: THREE.Material, name: string, cast: boolean) => {
    const pos: number[] = [];
    for (let i = 0; i < inner.length; i++) {
      const j = (i + 1) % inner.length, a = inner[i], b = inner[j], oa = outer[i], ob = outer[j];
      const q = [[a[0], yi, a[1]], [b[0], yi, b[1]], [ob[0], yo, ob[1]], [oa[0], yo, oa[1]]];
      for (const t of [0, 1, 2, 0, 2, 3]) pos.push(...q[t]);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    let mm: THREE.Material;
    if (c.ground && mat !== c.stone) { // 地形材质只画正面：三角形法向朝下就整体翻过来（第一次没翻，岸坡被剔掉，岛边成了硬边）
      const pa = g.getAttribute('position') as THREE.BufferAttribute, v = (k: number) => new THREE.Vector3().fromBufferAttribute(pa, k);
      if (v(1).sub(v(0)).cross(v(2).sub(v(0))).y < 0) { for (let k = 0; k < pa.count; k += 3) { const x = pa.getX(k + 1), y = pa.getY(k + 1), z = pa.getZ(k + 1); pa.setXYZ(k + 1, pa.getX(k + 2), pa.getY(k + 2), pa.getZ(k + 2)); pa.setXYZ(k + 2, x, y, z); } g.computeVertexNormals(); }
      groundAttrs(g, mudOf); mm = c.ground;
    }
    else { mm = (mat as THREE.MeshStandardMaterial).clone(); mm.side = THREE.DoubleSide; }
    const m = new THREE.Mesh(g, mm); m.name = name; m.receiveShadow = true; m.castShadow = cast; grp.add(m);
  };
  if (stoneWall) band(ring, top, ring, -1.5, c.stone, '条石驳岸', true);
  else {
    // 12-04 用户："岛没有厚度，应该有一定的厚度，然后斜着进入水里"：圆肩 → 约 30° 土坡 → 水线 → 水下 1.5 米
    const prof: [number, number][] = [[0, top], [0.3, top - 0.1], [0.7, top - 0.35], [1.6, 0.05], [2.3, -0.35], [4.3, -1.5]]; // 第一次 30° 缓坡从远处看和水面混成一片，看不出厚度 → 土坎约 45°
    for (let k = 0; k + 1 < prof.length; k++) {
      const [o0, y0] = prof[k], [o1, y1] = prof[k + 1];
      band(offsetRing(ring, o0), y0, offsetRing(ring, o1), y1, y1 > top * 0.4 ? grass : mud, k < 2 ? '岸肩' : '岸坡', false);
    }
  }
}

export function createHuxinting(d: HuxinData, c: HuxinCtx): THREE.Group {
  const grp = new THREE.Group(); grp.name = '湖心亭';
  const H = { ...d.huxin, ring: smoothRing(d.huxin.ring) }, C = H.center, Y = H.land;
  const bark = new THREE.MeshStandardMaterial({ color: '#4a3f35', roughness: 0.95, userData: { vege: true } });
  islandGround(H.ring, Y, false, c, grp, C); // 岸边泥土、草坡缓缓伸进水里（12-03 用户："湖心亭岸的边缘，你画的都是白色的，不对，应该是泥土和绿草延伸到水里"；1908–10 照片岸很低、深色）
  // ---- 围墙：岛岸往里 wallInset 米，四面开门 ----
  const wall = shrink(H.ring, C, H.wallInset);
  const gate = (i: number, half: number): { a: P2; b: P2 } => {
    const p = wall[i], q = wall[(i + 1) % wall.length], r = wall[(i - 1 + wall.length) % wall.length];
    const tx = q[0] - r[0], tz = q[1] - r[1], l = Math.hypot(tx, tz) || 1;
    return { a: [p[0] - (tx / l) * half, p[1] - (tz / l) * half], b: [p[0] + (tx / l) * half, p[1] + (tz / l) * half] };
  };
  const iS = extreme(wall, 0, 1), iN = extreme(wall, 0, -1), iE = extreme(wall, 1, 0), iW = extreme(wall, -1, 0);
  // 门：四正向各一扇（南门最宽、带牌坊），四个斜角再各一扇（12-03 用户："注意围墙多开几扇门"）
  const r2 = Math.SQRT1_2;
  const diag = [extreme(wall, r2, r2), extreme(wall, -r2, r2), extreme(wall, r2, -r2), extreme(wall, -r2, -r2)];
  const gates = [gate(iS, 2.2), gate(iN, 1.4), gate(iE, 1.4), gate(iW, 1.4), ...diag.map((i) => gate(i, 1.2))];
  const w = createGardenWall({ path: [...wall, wall[0]], height: H.wallHeight, thick: 0.35, gates, seed: 31, aged: 0.8 }, () => Y);
  w.name = '湖心亭围墙'; grp.add(w);
  // 南门石牌坊（两柱一间，额不写字：没查到）
  { const g = gates[0], mx = (g.a[0] + g.b[0]) / 2, mz = (g.a[1] + g.b[1]) / 2;
    const pl = createStonePailou({ center: 3.4, side: 0, height: 5.2, text: '', base: { h: 0.25, below: Y + 1.5, depth: 2 } });
    pl.position.set(mx, Y, mz + 0.6); pl.name = '南门石牌坊'; grp.add(pl); }
  // ---- 房子（相对岛心，+z 朝南） ----
  const at = (x: number, z: number) => [C[0] + x, C[1] + z] as P2;
  const put = (o: THREE.Object3D, x: number, z: number, y = Y + 0.3, ry = 0) => { const [wx, wz] = at(x, z); o.position.set(wx, y, wz); o.rotation.y = ry; grp.add(o); return o; };
  const base = (x: number, z: number, wd: number, dp: number, h = 0.5) => { const m = new THREE.Mesh(new THREE.BoxGeometry(wd, h + 1.5, dp), c.stone); const [wx, wz] = at(x, z); m.position.set(wx, Y + h - (h + 1.5) / 2, wz); m.receiveShadow = true; m.castShadow = true; grp.add(m); };
  // 层楼：两层重檐歇山，3 间，朝南
  base(0, 2, 13, 11);
  put(createHall({ width: 11, depth: 9, bays: 3, storeys: 2, storey1: 4.2, storey2: 3.4, upperInset: 1.0, skirtOver: 1.1, veranda: 0, roofOver: 1.2, roofHeight: 3.2, lift: 0.7, front: 'lattice', back: 'lattice', aged: 0.6, agedSeed: 3 }), 0, 2, Y + 0.5).name = '湖心亭层楼';
  // 敞堂：三间，前后敞开
  base(0, -13, 12.5, 8.5, 0.4);
  put(createHall({ width: 11, depth: 7, bays: 3, storeys: 1, storey1: 3.8, roofOver: 1.0, roofHeight: 2.6, lift: 0.5, front: 'open', back: 'open', aged: 0.6, agedSeed: 4 }), 0, -13, Y + 0.4).name = '敞堂';
  // 水轩：岛北岸外，架在湖上（条石墩）
  { const zN = H.ring[extreme(H.ring, 0, -1)][1] - C[1], zx = zN - 1.5;
    for (const sx of [-2.6, 2.6]) for (const sz of [-1.8, 1.8]) { const pier = new THREE.Mesh(new THREE.BoxGeometry(0.7, Y + 1.8, 0.7), c.stone); const [wx, wz] = at(sx, zx + sz); pier.position.set(wx, (Y + 0.3 - 1.5) / 2, wz); grp.add(pier); }
    const deck = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.3, 5.4), c.stone); const [dx, dz] = at(0, zx); deck.position.set(dx, Y + 0.15, dz); deck.receiveShadow = true; grp.add(deck);
    put(createHall({ width: 6, depth: 4.2, bays: 3, storeys: 1, storey1: 3.0, roofOver: 0.9, roofHeight: 1.9, lift: 0.5, front: 'open', back: 'lattice', sides: 'open', aged: 0.6, agedSeed: 5 }), 0, zx, Y + 0.3, Math.PI).name = '水轩'; }
  // 画廊：西边，把层楼和敞堂连起来（"匚"形开口朝东）
  { const cor = createCorridor({ path: [[-5.6, 2], [-11, 2], [-11, -13], [-5.6, -13]], width: 2.4, height: 2.7, roofHeight: 1.0 }); put(cor, 0, 0, Y + 0.1).name = '画廊'; }
  // 碑亭：东边
  { const t = createStelePavilion({ sides: 4, span: 3.2, columnHeight: 2.8, overhang: 1.0, roofHeight: 2.0, baseHeight: 0.4, steps: true, content: 'stele' }, Y - 0.5, Y); const [wx, wz] = at(12, -2); t.position.set(wx, 0, wz); t.rotation.y = -Math.PI / 2; t.name = '碑亭'; grp.add(t); }
  // 龙王庙：东北角小庙（硬山小屋，土黄墙）
  put(createGableHouse({ width: 6, depth: 5, wallHeight: 3.2, roofHeight: 1.8, front: 'door', back: 'wall', wallColor: '#c9a86a', aged: 0.7, agedSeed: 9 }), 13, -17, Y, -Math.PI / 2).name = '龙王庙';
  // 码头：南岸外，条石台伸进水里、两级台阶
  { const iSr = extreme(H.ring, 0, 1), zS = H.ring[iSr][1] - C[1], xS = H.ring[iSr][0] - C[0];
    const dk = new THREE.Mesh(new THREE.BoxGeometry(6, Y + 0.06 + 1.5, 4), c.stone); const [wx, wz] = at(xS, zS + 1.6); dk.position.set(wx, (Y + 0.06 - 1.5) / 2, wz); /* 台面比岛面高 6 厘米：码头伸进岛里 0.4 米，原来和岛面同高，重叠处闪（12-04 用户：水边的台阶还在闪烁；Z01） */ dk.castShadow = true; dk.receiveShadow = true; dk.name = '码头'; grp.add(dk);
    for (let k = 1; k <= Math.floor((Y - 0.12) / 0.25); k++) { /* 岛加厚以后台阶多几级；最下一级离水面至少 0.12（原来 ceil 算到 0.0，和湖面重合闪烁，12-04 用户；Z01） */ const st = new THREE.Mesh(new THREE.BoxGeometry(4, Y - 0.25 * k + 1.5, 0.45), c.stone); const [sx, sz] = at(xS, zS + 3.6 + 0.45 * k - 0.2); st.position.set(sx, (Y - 0.25 * k - 1.5) / 2, sz); grp.add(st); } }
  // ---- 树：大冠阔叶树盖满全岛（照片），围墙内外 ----
  // 树（12-03 第二稿，用户："很多树你画到水里了，而且你确认湖心亭上树这么多吗？……亭子模型我看不清楚"）：
  // 照片 1908–10 树盖满全岛，1930 树在两头、中间长条大屋顶露出来 → 10 棵，放东西两头和北边，正中层楼前后留空；
  // 每棵都要在岸里 2 米以内（岛按 1937 面积缩小以后，第一稿排的有几棵落进水里）
  const landIn = shrink(H.ring, C, 2);
  const onLand = (x: number, z: number) => { let ins = false; for (let i = 0, j = landIn.length - 1; i < landIn.length; j = i++) if ((landIn[i][1] > z) !== (landIn[j][1] > z) && x < ((landIn[j][0] - landIn[i][0]) * (z - landIn[i][1])) / (landIn[j][1] - landIn[i][1]) + landIn[i][0]) ins = !ins; return ins; };
  const spots: [number, number, number][] = [[-24, -4, 1.8], [-22, 10, 1.7], [-20, -21, 1.9], [23, -7, 1.8], [24, 8, 1.7], [21, -25, 1.75], [-8, -29, 1.65], [9, -30, 1.6], [-18, 22, 1.55], [19, 21, 1.55],
    [-27, -14, 1.7], [26, -17, 1.65]]; // 12-03 用户："再加一两棵树" → 西北、东北各加一棵
  let planted = 0;
  spots.forEach(([x, z, s], k) => {
    let px = C[0] + x, pz = C[1] + z;
    for (let n = 0; n < 60 && !onLand(px, pz); n++) { px -= x * 0.02; pz -= z * 0.02; } // 落在水里就往岛心挪
    if (!onLand(px, pz)) return;
    const t = makeTree('broad', 1200 + k * 13, s, bark); t.position.set(px, Y - 0.1, pz); grp.add(t); planted++;
  });
  grp.userData.trees = planted;
  // 灌木丛：围墙里外、房子之间零散十几丛（地面不再空荡荡）
  for (let k = 0; k < 16; k++) {
    const a = k * 2.399, r = 14 + ((k * 37) % 13);
    const px = C[0] + Math.cos(a) * r, pz = C[1] + Math.sin(a) * r;
    if (!onLand(px, pz) || (Math.abs(px - C[0]) < 13 && pz - C[1] > -20 && pz - C[1] < 9)) continue; // 房子那一块不种
    const t = makeTree('shrub', 1300 + k * 7, 0.9 + ((k * 13) % 5) * 0.12, bark); t.position.set(px, Y - 0.05, pz); grp.add(t);
  }
  grp.userData.center = C;
  return grp;
}

export function createRuangongdun(d: HuxinData, c: HuxinCtx): THREE.Group {
  const grp = new THREE.Group(); grp.name = '阮公墩';
  const R = { ...d.ruangong, ring: smoothRing(d.ruangong.ring) }, C = R.center, Y = R.land;
  const bark = new THREE.MeshStandardMaterial({ color: '#4a3f35', roughness: 0.95, userData: { vege: true } });
  islandGround(R.ring, Y, false, c, grp, C);
  // 一圈柳树（岸里 3 米），西头两三棵大阔叶树
  const inner = shrink(R.ring, C, 3);
  let L = 0; const seg: number[] = []; for (let i = 0; i < inner.length; i++) { const a = inner[i], b = inner[(i + 1) % inner.length]; seg.push(Math.hypot(b[0] - a[0], b[1] - a[1])); L += seg[i]; }
  const at = (s: number): P2 => { let acc = 0; for (let i = 0; i < inner.length; i++) { if (acc + seg[i] >= s) { const t = (s - acc) / seg[i], a = inner[i], b = inner[(i + 1) % inner.length]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; } acc += seg[i]; } return inner[0]; };
  const xMin = Math.min(...R.ring.map((p) => p[0]));
  for (let k = 0; k < R.trees.willows; k++) {
    const [x, z] = at((k + 0.3) * L / R.trees.willows);
    if (x < xMin + 14) continue; // 西头留给大树
    const t = makeTree('willow', 1400 + k * 7, 0.9 + ((k * 37) % 10) * 0.04, bark); t.position.set(x, Y - 0.1, z); grp.add(t);
  }
  // 墩子中间：杂树、灌木（12-03 用户："阮公墩上什么都没有？"——荒墩不加房子，长满杂树和灌木）
  for (let k = 0; k < 14; k++) {
    const a = k * 2.399, r = 4 + ((k * 29) % 17);
    const px = C[0] + Math.cos(a) * r, pz = C[1] + Math.sin(a) * r;
    const kind = k % 3 === 0 ? 'mid' : 'shrub';
    const t = new THREE.Group();
    const { trunk, leaves } = buildTree(SHAPES[kind], 1600 + k * 5); if (trunk) { const m = new THREE.Mesh(trunk, bark); m.castShadow = true; t.add(m); } const l = new THREE.Mesh(leaves, leafMaterial()); l.castShadow = true; t.add(l);
    t.scale.setScalar(kind === 'mid' ? 0.9 + (k % 4) * 0.08 : 1 + (k % 3) * 0.2); t.rotation.y = k * 1.3; t.position.set(px, Y - 0.05, pz); grp.add(t);
  }
  for (let k = 0; k < R.trees.big; k++) { const t = makeTree('broad', 1500 + k * 11, 1.6 + k * 0.15, bark); t.position.set(xMin + 8 + k * 5, Y - 0.1, C[1] - 6 + k * 7); grp.add(t); }
  grp.userData.center = C;
  return grp;
}
