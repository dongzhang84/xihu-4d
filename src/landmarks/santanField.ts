/**
 * 三潭印月岛面的距离场（从 santanLand.ts 原样搬出来，2026-12-08 普通电脑优化 Part VI 第 9 节）：
 * 纯算术，不碰 THREE、document，主线程和 Web Worker（scene/calc.worker.ts）用同一份，结果逐位相同。
 */
export type Ring = [number, number][];

export function sdRing(ring: Ring, x: number, z: number): number {
  let inside = false, d = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    const dx = xj - xi, dz = zj - zi, L2 = dx * dx + dz * dz || 1e-9;
    const t = Math.max(0, Math.min(1, ((x - xi) * dx + (z - zi) * dz) / L2));
    const ex = xi + t * dx - x, ez = zi + t * dz - z;
    if (Math.max(Math.abs(ex), Math.abs(ez)) >= d) continue; // hypot ≥ max(|ex|, |ez|)：不可能更小，省掉 hypot（12-03 加载优化，结果逐位不变）
    d = Math.min(d, Math.hypot(ex, ez));
  }
  return inside ? d : -d;
}

export interface IslandFieldGrid { x0: number; z0: number; nx: number; nz: number; F: Float32Array }

/** 岛 = 外环里面、减去内湖、减去几块洞；在 cell 米的格点上算有正负距离（岛面上为正） */
export function islandFieldGrid(o: { outer: Ring; pond: Ring; holes: Ring[]; cell: number }): IslandFieldGrid {
  const C = o.cell;
  const field = (x: number, z: number) => Math.min(sdRing(o.outer, x, z), -sdRing(o.pond, x, z), ...o.holes.map((h) => -sdRing(h, x, z)));
  const xs = o.outer.map((p) => p[0]), zs = o.outer.map((p) => p[1]);
  const x0 = Math.min(...xs) - C * 2, x1 = Math.max(...xs) + C * 2, z0 = Math.min(...zs) - C * 2, z1 = Math.max(...zs) + C * 2;
  const nx = Math.ceil((x1 - x0) / C) + 1, nz = Math.ceil((z1 - z0) / C) + 1;
  const F = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) F[j * nx + i] = field(x0 + i * C, z0 + j * C);
  return { x0, z0, nx, nz, F };
}
