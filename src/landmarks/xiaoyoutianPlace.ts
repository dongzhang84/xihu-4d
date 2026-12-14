import * as THREE from 'three';
import { createXiaoyoutian, XYT } from './xiaoyoutian';
import { recomputeTerrainNormals } from '../scene/terrainNormals';
import { runCalc } from '../scene/calcWorker';

/**
 * 主地图放小有天园（2026-12-14，用户审过 design/xiaoyoutian.html 设计稿 3："可以了，接下来你就去原土 3D 上打地基吧"）。
 * 位置照设计稿：门屋正面中点在世界 (-440, 3205)，湖边土路南沿，坐南朝北，不转。主地图这块原来是空的绿坡，没有树、房子要让。
 * 地面：不铲不垫（山上不改地貌），所有东西都按主地形网格的真实三角面取高（不是双线性插值：12.5 米一格，坡上两者差得出几十厘米，贴地的地皮会被地形顶穿）。
 * 只改一处地形：池子范围压到池水下 0.3 米，不然池里的地形盖住水面（和设计页一样）。压的是池子碰到的那几格的格点，池外一格以内跟着往下斜，在院子里，被荒园地面盖住。
 */
/** 荒园地面像素提前交给 Worker（v6：0.25 米一像素以后，轮到这一段才发要等它算完，手机上这一段 0.52 秒；后台补景点一开始就发，轮到时早算好了） */
let groundP: Promise<Uint8ClampedArray<ArrayBuffer> | null> | null = null;
export function prefetchXiaoyoutianGround(): void { groundP ??= runCalc<Uint8ClampedArray<ArrayBuffer>>('小有天园荒园地面', { type: 'xytGround' }); }

export async function placeXiaoyoutian(terrain: { mesh: THREE.Mesh; meta: { nx: number; nz: number; x0: number; z0: number; cell: number } }, vegGroups: THREE.Object3D[], opt: { foundation: boolean }): Promise<THREE.Group> {
  const mt = terrain.meta, geo = terrain.mesh.geometry as THREE.BufferGeometry, pa = geo.getAttribute('position') as THREE.BufferAttribute;
  const [ox, oz] = XYT.origin;
  // 改格点之前把这一块原来的高度抄一份：景点里所有东西都按原地面放
  const I0 = Math.floor((ox - 60 - mt.x0) / mt.cell), I1 = Math.ceil((ox + 130 - mt.x0) / mt.cell), J0 = Math.floor((oz - 40 - mt.z0) / mt.cell), J1 = Math.ceil((oz + 240 - mt.z0) / mt.cell), W = I1 - I0 + 1;
  const h0 = new Float32Array(W * (J1 - J0 + 1));
  for (let j = J0; j <= J1; j++) for (let i = I0; i <= I1; i++) h0[(j - J0) * W + (i - I0)] = pa.getY(j * mt.nx + i);
  const hv = (i: number, j: number) => h0[(Math.min(J1, Math.max(J0, j)) - J0) * W + (Math.min(I1, Math.max(I0, i)) - I0)];
  // 地形网格每格两个三角 (a, d, b)、(b, d, e)，对角线 b–d（terrain.ts）
  const Gw = (x: number, z: number) => {
    const fx = (x - mt.x0) / mt.cell, fz = (z - mt.z0) / mt.cell, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const a = hv(i, j), b = hv(i + 1, j), d = hv(i, j + 1), e = hv(i + 1, j + 1);
    return u + v < 1 ? a + u * (b - a) + v * (d - a) : e + (1 - u) * (d - e) + (1 - v) * (b - e);
  };
  const G = (lx: number, lz: number) => Gw(ox + lx, oz + lz);
  // 荒园地面贴图逐像素交给 Worker（手机上主线程算要 0.4 秒），Worker 起不来就在主线程算
  prefetchXiaoyoutianGround(); const px = await groundP; groundP = null;
  const g = createXiaoyoutian({ ground: G, foundation: opt.foundation, groundPixels: px ?? undefined });
  // 池：池子外框碰到的格子，四角格点都压到池水下 0.3 米
  const pond = g.userData.pond as { ring: [number, number][]; y: number };
  let changed = 0;
  {
    const xs = pond.ring.map(([x]) => ox + x), zs = pond.ring.map(([, z]) => oz + z);
    const i0 = Math.floor((Math.min(...xs) - mt.x0) / mt.cell), i1 = Math.ceil((Math.max(...xs) - mt.x0) / mt.cell), j0 = Math.floor((Math.min(...zs) - mt.z0) / mt.cell), j1 = Math.ceil((Math.max(...zs) - mt.z0) / mt.cell);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * mt.nx + i, y = Math.min(pa.getY(k), pond.y - 0.3); if (y < pa.getY(k) - 0.01) { pa.setY(k, y); changed++; } }
    if (changed) { pa.needsUpdate = true; recomputeTerrainNormals(geo); }
  }
  // 自动生成的树、灌木：院子、路两边、坡上几处让开（现在这块本来就空，防以后植被变了长进院子）
  const inSite = (lx: number, lz: number) => {
    if (lx > -33 && lx < 49 && lz > -3 && lz < 70) return true;
    const near = (pts: [number, number][], r: number) => pts.some(([x, z], i) => { if (i === pts.length - 1) return false; const [bx, bz] = pts[i + 1], dx = bx - x, dz = bz - z, t = Math.max(0, Math.min(1, ((lx - x) * dx + (lz - z) * dz) / (dx * dx + dz * dz))); return Math.hypot(lx - x - dx * t, lz - z - dz * t) < r; });
    return near(XYT.path, 4) || near(XYT.climb, 4) || near(XYT.climb2, 4) || [XYT.cave, XYT.terrace, XYT.pavilion].some((p) => Math.hypot(lx - p.x, lz - p.z) < 12);
  };
  const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), p = new THREE.Vector3();
  let hid = 0;
  for (const vg of vegGroups) vg.traverse((o) => {
    if (!(o instanceof THREE.InstancedMesh)) return; let hit = false;
    for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); p.setFromMatrixPosition(m4); const lx = p.x - ox, lz = p.z - oz; if (lx < -40 || lx > 120 || lz < -10 || lz > 220) continue; if (inSite(lx, lz)) { o.setMatrixAt(i, zero); hit = true; hid++; } }
    if (hit) { o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere(); }
  });
  g.position.set(ox, 0, oz);
  g.userData.terrainChanged = changed; g.userData.vegHidden = hid;
  return g;
}
