import * as THREE from 'three';

/**
 * 三潭印月的岛面（R2-3，2026-12-02）：12.5 米地形格子画不出平顺的岸线（锯齿），沿格子水边线砌的驳岸又和 OSM 对不上、
 * 一道道细条漂在水里（用户："多余的木质边缘"）。改成：岛底下的地形整块压到水下，岛面自己做——
 * 岛 = OSM 外环里面、减去内湖、减去十字堤和御碑亭小岛压下去的那几块（那里是堤身构件和水），
 * 在 2 米细格子上算"离岸边多远"（有正负的距离场），按 0 等值线切出平顺的岸边（marching squares），
 * 岸边一圈竖直块石驳岸从湖面以下 1.2 米砌到岛面以上 3 厘米。
 */
export interface IslandLand {
  /** 这一点在岛面上没有 */
  inside(x: number, z: number): boolean;
  /** 到岸边的有正负距离（岛面上为正，米） */
  field(x: number, z: number): number;
  top: number;
  surface: THREE.Mesh;
  walls: THREE.Mesh;
}

type Ring = [number, number][];

function sdRing(ring: Ring, x: number, z: number): number {
  let inside = false, d = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    const dx = xj - xi, dz = zj - zi, L2 = dx * dx + dz * dz || 1e-9;
    const t = Math.max(0, Math.min(1, ((x - xi) * dx + (z - zi) * dz) / L2));
    d = Math.min(d, Math.hypot(xi + t * dx - x, zi + t * dz - z));
  }
  return inside ? d : -d;
}

export function buildIslandLand(o: {
  outer: Ring; pond: Ring; holes: Ring[]; top: number; cell?: number;
  grass: THREE.Material; wall: THREE.Material; wallBottom?: number;
}): IslandLand {
  const C = o.cell ?? 2, top = o.top, BOT = o.wallBottom ?? -1.2;
  const field = (x: number, z: number) => Math.min(sdRing(o.outer, x, z), -sdRing(o.pond, x, z), ...o.holes.map((h) => -sdRing(h, x, z)));
  const xs = o.outer.map((p) => p[0]), zs = o.outer.map((p) => p[1]);
  const x0 = Math.min(...xs) - C * 2, x1 = Math.max(...xs) + C * 2, z0 = Math.min(...zs) - C * 2, z1 = Math.max(...zs) + C * 2;
  const nx = Math.ceil((x1 - x0) / C) + 1, nz = Math.ceil((z1 - z0) / C) + 1;
  const F = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) F[j * nx + i] = field(x0 + i * C, z0 + j * C);
  const pos: number[] = [], uv: number[] = [], wpos: number[] = [], wuv: number[] = [];
  let wu = 0;
  const tri = (pts: [number, number][]) => {
    // 扇形三角化（凸多边形），法线朝上：按 x-z 逆时针（从上往下看 z 朝下）排好
    for (let k = 1; k + 1 < pts.length; k++) {
      for (const p of [pts[0], pts[k + 1], pts[k]]) { pos.push(p[0], top, p[1]); uv.push(p[0] / 4, p[1] / 4); }
    }
  };
  const wall = (a: [number, number], b: [number, number]) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1e-3) return;
    const T = top + 0.03;
    wpos.push(a[0], BOT, a[1], b[0], BOT, b[1], b[0], T, b[1], a[0], BOT, a[1], b[0], T, b[1], a[0], T, a[1]);
    wuv.push(wu, BOT, wu + L, BOT, wu + L, T, wu, BOT, wu + L, T, wu, T);
    wu += L;
  };
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    // 格子四角：0 (i,j) 1 (i+1,j) 2 (i+1,j+1) 3 (i,j+1)
    const cs: [number, number][] = [[x0 + i * C, z0 + j * C], [x0 + (i + 1) * C, z0 + j * C], [x0 + (i + 1) * C, z0 + (j + 1) * C], [x0 + i * C, z0 + (j + 1) * C]];
    const fv = [F[j * nx + i], F[j * nx + i + 1], F[(j + 1) * nx + i + 1], F[(j + 1) * nx + i]];
    const n = fv.filter((v) => v > 0).length;
    if (n === 0) continue;
    if (n === 4) { tri(cs); continue; }
    // 沿边界走一圈：陆地角 + 边上的过零点，围成陆地那一块
    const poly: [number, number][] = [], cuts: [number, number][] = [];
    for (let k = 0; k < 4; k++) {
      const a = cs[k], b = cs[(k + 1) % 4], fa = fv[k], fb = fv[(k + 1) % 4];
      if (fa > 0) poly.push(a);
      if ((fa > 0) !== (fb > 0)) { const t = fa / (fa - fb); const q: [number, number] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; poly.push(q); cuts.push(q); }
    }
    tri(poly);
    // 驳岸：两两相连的过零点（鞍点情况简单按顺序配对）
    for (let k = 0; k + 1 < cuts.length; k += 2) wall(cuts[k], cuts[k + 1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  const surface = new THREE.Mesh(g, o.grass);
  surface.receiveShadow = true;
  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.Float32BufferAttribute(wpos, 3));
  wg.setAttribute('uv', new THREE.Float32BufferAttribute(wuv.map((v) => v / 3), 2));
  wg.computeVertexNormals();
  const walls = new THREE.Mesh(wg, o.wall);
  walls.userData.revet = true;
  walls.name = '岛岸驳岸';
  walls.castShadow = true; walls.receiveShadow = true;
  return { inside: (x, z) => field(x, z) > 0, field, top, surface, walls };
}
