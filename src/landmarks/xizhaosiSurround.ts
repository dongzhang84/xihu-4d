import * as THREE from 'three';
import { buildTree, SHAPES, rng } from '../generators/tree';
import { leafMaterial, barkMaterial, createLeafMaterial } from '../scene/vegetation';
import { bambooCulmTexture, speciesLeafTexture } from '../generators/speciesTree';
import { bambooCulm } from './taoguang';
import { meshHeight, distToPolyline } from './jingciSurround';
import { XZ } from './xizhaosi';
import { XZ_PLACE } from './xizhaosiPlace';

/**
 * 夕照寺寺外（2026-12-17，用户："西照寺周围是不是多加一些树""洗澡池周围的地面多做一些，不要搞得像现在的高尔夫球场一样"）。
 * 塔北脚这块岬原来除了寺边几棵树全是一色草坪。照民国初年西湖山脚的样子 [推测]：
 *   - 树：岬上成团的杂树（大树、中树、宽冠、高瘦，高矮差一倍以上），往塔那边渐密，接上山坡；湖边稀疏几棵柳；寺墙外两小片竹子；
 *   - 灌木：树团边上、墙根一丛丛；
 *   - 土路：寺西边绕上去到雷峰塔北脚，一条踩出来的泥路；
 *   - 地面：草地上铺几十块深浅不一的斑块（树团下面深、土路边和空地上偏黄偏土色），不再一个颜色铺到底。
 * 不动地形（xihu-no-terrain-edits）。湖、寺、塔、白云庵都让开。世界坐标，地面高一律用地形网格的实际高度。?noxzsur 对照。
 */
type Meta = { nx: number; nz: number; x0: number; z0: number; cell: number };

/** 寺的本地坐标 ↔ 世界（同 xizhaosiPlace：world = (lx c + lz s, −lx s + lz c) + o） */
const [OX, OZ] = XZ_PLACE.o, C = Math.cos(XZ_PLACE.rot), S = Math.sin(XZ_PLACE.rot);
const toW = (lx: number, lz: number): [number, number] => [OX + lx * C + lz * S, OZ - lx * S + lz * C];
const toL = (x: number, z: number): [number, number] => { const dx = x - OX, dz = z - OZ; return [dx * C - dz * S, dx * S + dz * C]; };

/** 土路：寺西头驳岸边起，沿院墙西边往山里，斜上到雷峰塔北脚（本地坐标定，走向 [推测]） */
const PATH_L: [number, number][] = [[-26.9, 3.5], [-28.5, 10], [-31, 26], // 起点贴着驳岸西头收头（12-17 Codex：原来起点在草地里齐头截断、和驳岸隔一截）
   [-36, 46], [-52, 78], [-74, 112], [-98, 150], [-118, 184], [-128, 206]];
export const XZS_PATH: [number, number][] = PATH_L.map(([a, b]) => toW(a, b));

/** 范围：岬上（世界坐标框）；白云庵在 x < −450，不进 */
const BOX = { x0: -440, x1: -120, z0: 2660, z1: 2985 };
/** 雷峰塔中心（塔基、塔下平台让开 30 米） */
const TOWER: [number, number] = [-194, 3007];

export function createXizhaosiSurround(o: { mesh: THREE.Mesh; meta: Meta; inLake: (x: number, z: number) => boolean; dirt: THREE.Texture; seed?: number }): THREE.Group {
  const grp = new THREE.Group(); grp.name = '夕照寺寺外';
  const h = meshHeight(o.mesh, o.meta), r = rng(o.seed ?? 1717);
  // 离湖多远（往 8 个方向探，最多 30 米）：树离岸至少几米，柳树贴岸
  const shoreDist = (x: number, z: number) => { for (let d = 1; d <= 30; d += 1.5) for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4; if (o.inLake(x + Math.cos(a) * d, z + Math.sin(a) * d)) return d; } return 31; };
  const inTemple = (x: number, z: number, m: number) => { const [lx, lz] = toL(x, z); return Math.abs(lx) < XZ.wall.x + m && lz > -3 - m && lz < XZ.wall.z1 + m; };
  const nearTower = (x: number, z: number) => Math.hypot(x - TOWER[0], z - TOWER[1]) < 30;
  // 干地：湖岸多边形和地形网格的岸线对不齐（12-17 Codex 复测：1 棵柳、4 丛灌木地面在水面下），落点再查一次实际地面高，四周 1.5 米也要高出水面
  const dry = (x: number, z: number) => !o.inLake(x, z) && h(x, z) > 0.3 && [0, 1, 2, 3].every((k) => h(x + Math.cos(k * 1.571) * 1.5, z + Math.sin(k * 1.571) * 1.5) > 0.1);
  const free = (x: number, z: number, m = 6) => x > BOX.x0 && x < BOX.x1 && z > BOX.z0 && z < BOX.z1 && dry(x, z) && !inTemple(x, z, m) && !nearTower(x, z) && distToPolyline(XZS_PATH, x, z) > 3.5;

  // ---- 树：先撒树团中心，往塔（山）那边多；每团 7–15 棵，团内高斯散开；再撒零星几棵 ----
  const shapes = ['big', 'mid', 'mid', 'broad', 'tall', 'mid'] as const;
  const variants = shapes.map((s, i) => buildTree(SHAPES[s], 1700 + i * 37));
  const spots: { x: number; z: number; v: number; s: number }[] = [];
  const ok = (x: number, z: number, gap: number) => spots.every((p) => Math.hypot(p.x - x, p.z - z) > gap);
  const gauss = () => (r() + r() + r() - 1.5) / 1.5;
  let clusters = 0;
  for (let tries = 0; tries < 600 && clusters < 18; tries++) {
    const cx = BOX.x0 + r() * (BOX.x1 - BOX.x0), cz = BOX.z0 + r() * (BOX.z1 - BOX.z0);
    // 越往南（往山）越容易成团；离岸 12 米内不成团（湖边留出开阔的草岸）
    if (!free(cx, cz, 14) || shoreDist(cx, cz) < 12 || r() > 0.35 + 0.65 * (cz - BOX.z0) / (BOX.z1 - BOX.z0)) continue;
    const n = 7 + Math.floor(r() * 9), rad = 7 + r() * 8; // 成片：一团 7–15 棵，挤在 7–15 米内（第一版 4–9 棵散在 9–18 米，看着一颗颗点子）
    for (let k = 0; k < n; k++) {
      const x = cx + gauss() * rad * 1.8, z = cz + gauss() * rad * 1.8; // gauss 的标准差只有 1/3，乘 1.8 让一团真的铺开到 rad 左右
      if (!free(x, z, 10) || shoreDist(x, z) < 5 || !ok(x, z, 3.8)) continue; // 离院墙 10 米以上（第一次一团树贴着东墙，宣传片那个角度挡住寺）
      spots.push({ x, z, v: Math.floor(r() * shapes.length), s: 0.75 + r() * 0.75 });
    }
    clusters++;
  }
  for (let tries = 0; tries < 300; tries++) { // 零星的
    if (spots.length > 150) break;
    const x = BOX.x0 + r() * (BOX.x1 - BOX.x0), z = BOX.z0 + r() * (BOX.z1 - BOX.z0);
    if (!free(x, z, 8) || shoreDist(x, z) < 8 || !ok(x, z, 22) || r() < 0.85) continue;
    spots.push({ x, z, v: Math.floor(r() * shapes.length), s: 0.75 + r() * 0.6 });
  }
  const bark = barkMaterial(), leafMat = leafMaterial(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const inst = (geo: THREE.BufferGeometry, mat: THREE.Material, list: { x: number; y: number; z: number; a: number; s: number }[], name: string, tint?: (k: number) => THREE.Color) => {
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((p, k) => { q.setFromAxisAngle(up, p.a); m4.compose(new THREE.Vector3(p.x, p.y, p.z), q, new THREE.Vector3(p.s, p.s, p.s)); im.setMatrixAt(k, m4); if (tint) im.setColorAt(k, tint(k)); });
    im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); im.name = name; grp.add(im); return im;
  };
  const tr = rng(91);
  // 叶色：和净慈寺寺后树林、山上的树一个调子（12-15 用户嫌浅色树"像花菜"），每棵深浅差一点
  const leafTint = () => { const v = 0.85 + tr() * 0.3; return new THREE.Color(0.17 * v, 0.23 * v, 0.12 * v); };
  variants.forEach((vr, i) => {
    const list = spots.filter((p) => p.v === i).map((p) => ({ x: p.x, y: h(p.x, p.z) - 0.2, z: p.z, a: r() * 6.28, s: p.s }));
    if (!list.length) return;
    inst(vr.leaves, leafMat, list, '寺外树林', leafTint);
    if (vr.trunk) inst(vr.trunk, bark, list, '寺外树林');
  });
  // 湖边柳：寺两头沿岸各几棵，离岸 2–5 米，疏（寺正面前不种，不挡从湖上看山门）
  {
    const wl: { x: number; y: number; z: number; a: number; s: number }[] = [];
    for (let lx = -110; lx <= 110; lx += 9 + r() * 8) {
      if (Math.abs(lx) < 34) continue;
      for (let lz = -6; lz < 40; lz += 1) { const [x, z] = toW(lx, lz); if (!dry(x, z)) continue; const sd = shoreDist(x, z); if (sd < 2) continue; if (sd > 7) break; // 往岸里找到第一块干地
        if (free(x, z, 4) && ok(x, z, 6) && r() < 0.8) { const s = 0.75 + r() * 0.4; wl.push({ x, y: h(x, z) - 0.2, z, a: r() * 6.28, s }); spots.push({ x, z, v: -1, s }); } break; }
    }
    if (wl.length) { const w = buildTree(SHAPES.willow, 1791); inst(w.leaves, createLeafMaterial('#b9c98f'), wl, '湖边柳'); if (w.trunk) inst(w.trunk, bark, wl, '湖边柳'); }
  }
  // 竹子：院墙东、西两边墙外各一小片（毛竹，约 3 米一根）
  {
    const culmTex = bambooCulmTexture(); culmTex.wrapS = culmTex.wrapT = THREE.RepeatWrapping;
    const culmMat = new THREE.MeshStandardMaterial({ map: culmTex, color: '#a3ad8c', roughness: 0.6 }), bLeaf = createLeafMaterial('#c9d4b4', speciesLeafTexture('bamboo'));
    const kinds = Array.from({ length: 4 }, (_, k) => bambooCulm(9500 + k * 29, 9 + (k % 2) * 2.5));
    const lists: { x: number; y: number; z: number; a: number; s: number }[][] = kinds.map(() => []);
    for (const [cx, cz, rr] of [[31, 30, 6], [-33, 36, 5]] as const) for (let k = 0; k < rr * rr * 0.4; k++) {
      const a = r() * 6.28, d = Math.sqrt(r()) * rr, [x, z] = toW(cx + Math.cos(a) * d, cz + Math.sin(a) * d);
      if (!dry(x, z) || inTemple(x, z, 1.5) || distToPolyline(XZS_PATH, x, z) < 2.5) continue;
      lists[k % kinds.length].push({ x, y: h(x, z) - 0.2, z, a: r() * 6.28, s: 0.85 + r() * 0.3 });
    }
    kinds.forEach((kd, i) => { if (!lists[i].length) return; inst(kd.culm, culmMat, lists[i], '寺外竹'); inst(kd.leaves, bLeaf, lists[i], '寺外竹'); });
  }
  // 灌木：树团边上、院墙根、土路两边零星（山上的灌木那种）
  {
    const sh = buildTree(SHAPES.shrub, 1771), list: { x: number; y: number; z: number; a: number; s: number }[] = [];
    for (const p of spots) { if (p.v < 0) continue; const nk = r() < 0.6 ? 1 + Math.floor(r() * 3) : 0; for (let k = 0; k < nk; k++) { const a = r() * 6.28, d = 4 + r() * 5, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d; if (free(x, z, 1.5) && shoreDist(x, z) > 3) list.push({ x, y: h(x, z) - 0.1, z, a: r() * 6.28, s: 0.7 + r() * 0.8 }); } }
    for (let k = 0; k < 26; k++) { // 院墙根（东、南、西三面墙外 1–3 米）
      const side = Math.floor(r() * 3), t = r(), off = 1.2 + r() * 1.8;
      const [lx, lz] = side === 0 ? [XZ.wall.x + off, 6 + t * 34] : side === 1 ? [-XZ.wall.x - off, 6 + t * 34] : [-XZ.wall.x + t * 2 * XZ.wall.x, XZ.wall.z1 + off];
      const [x, z] = toW(lx, lz); if (dry(x, z) && distToPolyline(XZS_PATH, x, z) > 2.2) list.push({ x, y: h(x, z) - 0.1, z, a: r() * 6.28, s: 0.6 + r() * 0.5 });
    }
    for (let k = 0; k < 160; k++) { // 空地上零星的灌木、长草丛（三五丛一窝），草坪不再一色到底
      const cx = BOX.x0 + r() * (BOX.x1 - BOX.x0), cz = BOX.z0 + r() * (BOX.z1 - BOX.z0); if (!free(cx, cz, 4) || shoreDist(cx, cz) < 4) continue;
      const nk = 2 + Math.floor(r() * 4); for (let j = 0; j < nk; j++) { const x = cx + (r() - 0.5) * 5, z = cz + (r() - 0.5) * 5; if (free(x, z, 3)) list.push({ x, y: h(x, z) - 0.1, z, a: r() * 6.28, s: 0.45 + r() * 0.7 }); }
    }
    const sl = createLeafMaterial('#7f9160');
    if (list.length) { inst(sh.leaves, sl, list, '寺外灌木', () => { const v = 0.8 + tr() * 0.4; return new THREE.Color(v, v, v); }); if (sh.trunk) inst(sh.trunk, bark, list, '寺外灌木'); }
  }

  // ---- 土路：宽 1.6 米的泥路，贴地（离地 5 厘米），白堤泥路贴图 ----
  {
    const dirt = o.dirt.clone(); dirt.wrapS = dirt.wrapT = THREE.RepeatWrapping; dirt.needsUpdate = true;
    const g = ribbon(XZS_PATH, 1.6, h, 0.05, 3); // 转角共用截面（12-17 Codex：逐段取法向，转角外侧裂开约 17 厘米的草缝）
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: dirt, color: '#8b8a7a', roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    m.receiveShadow = true; m.name = '上塔土路'; grp.add(m);
  }

  // ---- 地面斑块：软边、带噪点的半透明块，贴地铺（离地 3 厘米、polygonOffset），三种颜色 ----
  {
    const tex = blotchTexture();
    const kinds = [
      { col: '#2f431c', op: 0.8, name: '深色草（树下）' },
      { col: '#6f6d38', op: 0.5, name: '黄草' },
      { col: '#6f6048', op: 0.55, name: '土色（踩秃的地）' },
    ];
    const geos: THREE.BufferGeometry[][] = kinds.map(() => []);
    // 斑块半径：不伸出范围（西边是白云庵），陡坡上缩小（12-17 Codex：大斑块跨陡坡，最远高出地面 9 米）——圆周上 8 点高差超过半径的 15% 就缩
    const add = (k: number, x: number, z: number, R: number) => {
      if (!dry(x, z) || inTemple(x, z, 1)) return;
      R = Math.min(R, x - BOX.x0, BOX.x1 - x, z - BOX.z0 + 20, BOX.z1 - z + 20);
      for (let it = 0; it < 6 && R > 3; it++) { const hs = [0, 1, 2, 3, 4, 5, 6, 7].map((j) => h(x + Math.cos(j * 0.785) * R, z + Math.sin(j * 0.785) * R)); if (Math.max(...hs) - Math.min(...hs) <= 0.15 * R) break; R *= 0.65; }
      if (R < 3) return;
      geos[k].push(disc(x, z, R, h, 0.03, r() * 6.28, 0.6 + r() * 0.5));
    };
    for (const p of spots) if (p.v >= 0 && r() < 0.55) add(0, p.x + (r() - 0.5) * 4, p.z + (r() - 0.5) * 4, 8 + r() * 8); // 树团下深一块
    for (let k = 0; k < 34; k++) { const x = BOX.x0 + r() * (BOX.x1 - BOX.x0), z = BOX.z0 + r() * (BOX.z1 - BOX.z0); if (!o.inLake(x, z) && !nearTower(x, z)) add(1, x, z, 10 + r() * 16); }
    for (let k = 0; k < XZS_PATH.length - 1; k += 1) { const [ax, az] = XZS_PATH[k], [bx, bz] = XZS_PATH[k + 1]; if (r() < 0.7) add(2, (ax + bx) / 2 + (r() - 0.5) * 3, (az + bz) / 2 + (r() - 0.5) * 3, 3 + r() * 3); }
    kinds.forEach((kd, i) => {
      if (!geos[i].length) return;
      const m = new THREE.Mesh(merge(geos[i]), new THREE.MeshStandardMaterial({ color: kd.col, alphaMap: tex, transparent: true, opacity: kd.op, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 - i, polygonOffsetUnits: -1 - i }));
      m.receiveShadow = true; m.renderOrder = 1 + i; m.name = `寺外地面斑块·${kd.name}`; grp.add(m);
    });
  }
  grp.userData.trees = spots.length;
  // 自查用：每棵树的位置、大小（树高约 SHAPES 里的高 × 缩放），镜头会不会穿树（tools 里的视频路线检查读它）
  grp.userData.treeList = spots.map((p) => ({ x: p.x, z: p.z, y: h(p.x, p.z), ht: (p.v < 0 ? SHAPES.willow.height : SHAPES[shapes[p.v]].height) * p.s, cr: (p.v < 0 ? SHAPES.willow.crownRadius : SHAPES[shapes[p.v]].crownRadius) * p.s }));
  return grp;
}

/** 顺地面的带子：折线先按约 1 米重采样，每个采样点用前后两点定一个截面（相邻两段共用，转角不裂缝），横向 3 段，离地 off；uv 按米（一张 tile 米） */
function ribbon(pts: [number, number][], W: number, h: (x: number, z: number) => number, off: number, tile: number): THREE.BufferGeometry {
  const P: [number, number][] = [];
  for (let k = 0; k < pts.length - 1; k++) { const [ax, az] = pts[k], [bx, bz] = pts[k + 1], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az))); for (let i = 0; i < n; i++) P.push([ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n]); }
  P.push(pts[pts.length - 1]);
  const nc = 3, rows: { p: number[]; u: number[] }[][] = []; let s = 0;
  for (let i = 0; i < P.length; i++) {
    if (i > 0) s += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L;
    const row: { p: number[]; u: number[] }[] = [];
    for (let c = 0; c <= nc; c++) { const l = -W / 2 + (c * W) / nc, x = P[i][0] + nx * l, z = P[i][1] + nz * l; row.push({ p: [x, h(x, z) + off, z], u: [s / tile, l / tile] }); }
    rows.push(row);
  }
  const pos: number[] = [], uv: number[] = [];
  for (let i = 0; i < rows.length - 1; i++) for (let c = 0; c < nc; c++) {
    const q = [rows[i][c], rows[i + 1][c], rows[i][c + 1], rows[i + 1][c + 1]];
    for (const idx of [0, 2, 1, 1, 2, 3]) { pos.push(...q[idx].p); uv.push(...q[idx].u); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
  return g;
}

/** 贴地的椭圆块：极坐标网格（8 圈 × 20 份），每个顶点按地面高；uv 0–1 对 alphaMap */
function disc(cx: number, cz: number, R: number, h: (x: number, z: number) => number, off: number, rot: number, squash: number): THREE.BufferGeometry {
  const NR = 8, NA = 20, pos: number[] = [], uv: number[] = [];
  const P = (ri: number, ai: number) => { const rr = (ri / NR) * R, a = (ai / NA) * Math.PI * 2, ex = Math.cos(a) * rr, ez = Math.sin(a) * rr * squash;
    const x = cx + ex * Math.cos(rot) - ez * Math.sin(rot), z = cz + ex * Math.sin(rot) + ez * Math.cos(rot); return { p: [x, h(x, z) + off, z], u: [0.5 + (Math.cos(a) * ri) / NR / 2, 0.5 + (Math.sin(a) * ri) / NR / 2] }; };
  for (let ri = 0; ri < NR; ri++) for (let ai = 0; ai < NA; ai++) {
    const a = P(ri, ai), b = P(ri + 1, ai), c = P(ri + 1, ai + 1), d = P(ri, ai + 1);
    for (const v of ri === 0 ? [a, c, b] : [a, c, b, a, d, c]) { pos.push(...v.p); uv.push(...v.u); } // 最里一圈 a = d，只出一个三角形（Codex：原来多 20 个零面积三角形）
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
  return g;
}

function merge(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let n = 0; for (const g of gs) n += g.getAttribute('position').count;
  const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), nor = new Float32Array(n * 3); let o = 0;
  for (const g of gs) { const c = g.getAttribute('position').count; pos.set(g.getAttribute('position').array as Float32Array, o * 3); uv.set(g.getAttribute('uv').array as Float32Array, o * 2); nor.set(g.getAttribute('normal').array as Float32Array, o * 3); o += c; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return g;
}

/** 斑块的透明度贴图：中间实、边上软，边缘用几层噪点打散（不是正圆） */
function blotchTexture(): THREE.CanvasTexture {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!, r = rng(5);
  g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
  for (let k = 0; k < 160; k++) {
    const a = r() * Math.PI * 2, d = Math.pow(r(), 0.8) * S * 0.36, x = S / 2 + Math.cos(a) * d, y = S / 2 + Math.sin(a) * d, rr = 10 + r() * 34;
    const gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, `rgba(255,255,255,${0.12 + r() * 0.12})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}
