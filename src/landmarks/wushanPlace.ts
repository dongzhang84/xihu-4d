import * as THREE from 'three';
import { recomputeTerrainNormals } from '../scene/terrainNormals';
import { createWushan, createWushanSliced, WS_BOX } from './wushan';
import { paintWushanDirt, wushanOverlay, insideRing, WUSHAN_TINT, WS_PAINT, type WushanCover } from './wushanGround';
import { setTerrainOverlay } from '../scene/terrain';

/**
 * 吴山（城隍山）山上民居、大樟树、山顶小庙放进主地图（2026-12-05 用户审过 design/wushan.html 设计稿 4："加点窗和门之后，就可以直接 merge 到 3D 的那个 main branch 了"）。
 * 做法同北高峰（beigaofengPlace.ts），在城（createCity）之后放：
 * - 山上（主地形格四角都高于 SLOPE_MIN 的格子）铺 0.5 米一格的局部地面，按世界坐标对齐主地形格线，高度用 createWushan 整平后的地面 G
 *   （房子底下整平、四周平滑接回原坡；别处 G 就是主地形的双线性取样，沿格线和主地形三角形一致，接缝对得上）。
 * - 四周都是局部地面的主地形顶点压到附近局部地面最低处下 0.3 米。
 * - 路、房子、小院、樟树、小庙一带和整平后地面动过的地方，随机植被缩成 0。
 * - 城里的院落、树（cityHouses）让开吴山上这一块（wushanReserve）。
 */
type Terrain = { mesh: THREE.Mesh; meta: { nx: number; x0: number; z0: number; cell: number } };
const SLOPE_MIN = 22; // 低于这个高度是山脚的城里，不铺局部地面、不清城里的院落

/** 城里留出来的地方：吴山范围里地面高于 SLOPE_MIN 的 */
export function wushanReserve(H: (x: number, z: number) => number): { box: [number, number, number, number]; at: (x: number, z: number) => boolean } {
  return { box: [WS_BOX.x0, WS_BOX.x1, WS_BOX.z0, WS_BOX.z1], at: (x, z) => x >= WS_BOX.x0 && x <= WS_BOX.x1 && z >= WS_BOX.z0 && z <= WS_BOX.z1 && H(x, z) >= SLOPE_MIN };
}

export async function placeWushan(terrain: Terrain, vegGroups: THREE.Object3D[], opts: { roads?: { pts: [number, number][]; width: number }[]; wallRing?: [number, number][]; slice?: () => Promise<void> } = {}): Promise<THREE.Group> {
  const slice = async () => { if (opts.slice) await opts.slice(); }; // 几大步之间让一帧（?stream 后台补时传，2026-12-07 小步 7）。不给就一口气算完，结果一样
  const mt = terrain.meta, geo = terrain.mesh.geometry as THREE.BufferGeometry;
  const pa = geo.getAttribute('position') as THREE.BufferAttribute, col = geo.getAttribute('color') as THREE.BufferAttribute, spl = geo.getAttribute('splat') as THREE.BufferAttribute;
  const sample = (x: number, z: number, attr: THREE.BufferAttribute, c: number) => {
    const fi = (x - mt.x0) / mt.cell, fj = (z - mt.z0) / mt.cell, i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
    const at = (ii: number, jj: number) => attr.getComponent(jj * mt.nx + ii, c);
    return at(i, j) * (1 - a) * (1 - b) + at(i + 1, j) * a * (1 - b) + at(i, j + 1) * (1 - a) * b + at(i + 1, j + 1) * a * b;
  };
  const dem = (x: number, z: number) => sample(x, z, pa, 1);
  const site = opts.slice ? await createWushanSliced(dem, undefined, { roads: opts.roads }, opts.slice) : createWushan(dem, undefined, { roads: opts.roads });
  console.log('[吴山] 接城里的路', JSON.stringify(site.userData.connectors));
  const G = site.userData.G as (x: number, z: number) => number, clearVeg = site.userData.clearVeg as (x: number, z: number) => boolean;
  const cover = site.userData.cover as (x: number, z: number) => WushanCover;

  const i0 = Math.floor((WS_BOX.x0 - mt.x0) / mt.cell), i1 = Math.ceil((WS_BOX.x1 - mt.x0) / mt.cell);
  const j0 = Math.floor((WS_BOX.z0 - mt.z0) / mt.cell), j1 = Math.ceil((WS_BOX.z1 - mt.z0) / mt.cell);
  const R = Math.round(mt.cell / 0.5), NX = (i1 - i0) * R, NZ = (j1 - j0) * R, WX0 = mt.x0 + i0 * mt.cell, WZ0 = mt.z0 + j0 * mt.cell;
  // 哪些主地形格铺局部地面：四角都在山上
  const CW = i1 - i0, CH = j1 - j0, mask = new Uint8Array(CW * CH); // 先算好（后面压主地形顶点会改高度）
  for (let cj = 0; cj < CH; cj++) for (let ci = 0; ci < CW; ci++) mask[cj * CW + ci] = [[0, 0], [1, 0], [0, 1], [1, 1]].every(([a, b]) => pa.getY((j0 + cj + b) * mt.nx + i0 + ci + a) >= SLOPE_MIN) ? 1 : 0;
  const inCell = (ci: number, cj: number) => ci >= 0 && cj >= 0 && ci < CW && cj < CH && mask[cj * CW + ci] === 1;

  const root = new THREE.Group(); root.name = '吴山（主地图）';
  const patchPos = new Float32Array((NX + 1) * (NZ + 1) * 3);
  await slice();
  {
    const n = (NX + 1) * (NZ + 1), cc = new Float32Array(n * 3), ss = new Float32Array(n * 4);
    for (let j = 0; j <= NZ; j++) {
      if (j % 32 === 31) await slice(); // 每 32 行看一眼要不要让一帧（2026-12-08 Part XI）
      for (let i = 0; i <= NX; i++) {
        const k = j * (NX + 1) + i, x = WX0 + i * 0.5, z = WZ0 + j * 0.5;
        patchPos.set([x, G(x, z), z], 3 * k);
        for (let c = 0; c < 3; c++) cc[3 * k + c] = sample(x, z, col, c);
        for (let c = 0; c < 4; c++) ss[4 * k + c] = sample(x, z, spl, c);
      }
    }
    const idx: number[] = [];
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      if (!inCell(Math.floor(i / R), Math.floor(j / R))) continue;
      const a = j * (NX + 1) + i, b = a + 1, d = a + NX + 1, e = d + 1; idx.push(a, d, b, b, d, e);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(patchPos, 3)); g.setAttribute('color', new THREE.BufferAttribute(cc, 3)); g.setAttribute('splat', new THREE.BufferAttribute(ss, 4));
    g.setIndex(idx); g.computeVertexNormals();
    await paintWushanDirt(g, cover, opts.slice); // 12-05 晚：局部地面只画踩出来的土，草、灌丛、岩石交给叠加图（框里框外一张图，接缝对得上）
    { // 高度没动过的地方法线照抄主地形，整平过的地方用自己的
      const gn = g.getAttribute('normal') as THREE.BufferAttribute, mn = geo.getAttribute('normal') as THREE.BufferAttribute, v3 = new THREE.Vector3(), v4 = new THREE.Vector3();
      for (let k = 0; k < gn.count; k++) {
        const wx = patchPos[3 * k], wz = patchPos[3 * k + 2], w = THREE.MathUtils.smoothstep(Math.abs(patchPos[3 * k + 1] - dem(wx, wz)), 0.02, 0.4);
        v3.set(sample(wx, wz, mn, 0), sample(wx, wz, mn, 1), sample(wx, wz, mn, 2)).normalize().multiplyScalar(1 - w).add(v4.set(gn.getX(k), gn.getY(k), gn.getZ(k)).multiplyScalar(w)).normalize();
        gn.setXYZ(k, v3.x, v3.y, v3.z);
      }
    }
    const land = new THREE.Mesh(g, terrain.mesh.material); land.name = '吴山局部地面（0.5 米）'; land.receiveShadow = true; root.add(land);
  }
  root.add(site);

  // 叠加图（第二张）：整座吴山城墙里的山坡（12-05 晚用户："这一片为什么没有渲染？"）
  const inside = opts.wallRing ? insideRing(opts.wallRing) : () => 1;
  await slice();
  { const t0 = performance.now(), ov = await wushanOverlay(cover, inside, opts.slice); setTerrainOverlay(terrain.mesh, ov.tex, ov.box, 2, WUSHAN_TINT); console.log('[吴山] 叠加图', Math.round(performance.now() - t0), 'ms'); }
  // 随机树、立体植物
  await slice();
  {
    const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), p = new THREE.Vector3();
    for (const vg of vegGroups) vg.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return;
      let ch = false;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m4); p.setFromMatrixPosition(m4);
        if (p.x < WS_PAINT.x0 || p.x > WS_PAINT.x1 || p.z < WS_PAINT.z0 || p.z > WS_PAINT.z1) continue;
        // 12-05 晚：吴山框里山上（≥ 26 米）的树全用吴山自己种的；整片着色范围里墨绿带不种，草坡上原来的随机树留三分之一（太密、一片小点）
        const inB = p.x > WS_BOX.x0 && p.x < WS_BOX.x1 && p.z > WS_BOX.z0 && p.z < WS_BOX.z1;
        const cv = cover(p.x, p.z), own = cv.a * inside(p.x, p.z);
        const h = ((Math.imul(Math.round(p.x * 10), 73856093) ^ Math.imul(Math.round(p.z * 10), 19349663)) >>> 0) / 4294967296;
        if ((inB && clearVeg(p.x, p.z)) || (own > 0.3 && ((inB && dem(p.x, p.z) >= 26) || cv.scrub > 0.15 || h > 0.35))) { o.setMatrixAt(i, zero); ch = true; }
      }
      if (ch) { o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere(); }
    });
  }
  // 主地形：四周都铺了局部地面的顶点，压到附近局部地面最低处下 0.3 米
  for (let cj = 1; cj < j1 - j0; cj++) for (let ci = 1; ci < i1 - i0; ci++) {
    if (!(inCell(ci - 1, cj - 1) && inCell(ci, cj - 1) && inCell(ci - 1, cj) && inCell(ci, cj))) continue;
    const pi = ci * R, pj = cj * R; let lo = Infinity;
    for (let b = pj - R; b <= pj + R; b++) for (let a = pi - R; a <= pi + R; a++) lo = Math.min(lo, patchPos[3 * (b * (NX + 1) + a) + 1]);
    const k = (j0 + cj) * mt.nx + i0 + ci; pa.setY(k, Math.min(pa.getY(k), lo - 0.3));
  }
  pa.needsUpdate = true; recomputeTerrainNormals(geo);
  return root;
}
