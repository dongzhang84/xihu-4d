/**
 * 点在多边形里（射线法，奇偶），加速版（2026-12-03 加载优化）。
 * 原来每次都把多边形所有边过一遍：西湖湖岸 1,197 个点，杭州城铺岸带时问几十万次，光这一项 3.3 秒（CPU 采样）。
 * 现在先把边按 z 分成 BAND 米一条的带子，查询时只看点所在那条带子里的边。
 * 每条边的判断式子和原来逐字相同（(zi > z) !== (zj > z) 且 x < (xj − xi)(z − zi)/(zj − zi) + xi），奇偶计数和边的先后无关，所以结果逐位相同。
 * 同一个多边形数组只建一次索引（WeakMap 按数组对象缓存）。
 */
type P2 = readonly [number, number] | number[];
const BAND = 10;
const cache = new WeakMap<object, (x: number, z: number) => boolean>();

export function pip(poly: readonly P2[]): (x: number, z: number) => boolean {
  const hit = cache.get(poly);
  if (hit) return hit;
  const n = poly.length;
  let z0 = Infinity, z1 = -Infinity;
  for (const p of poly) { z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
  const nb = Math.max(1, Math.floor((z1 - z0) / BAND) + 1);
  // 每条带子里的边：存 xi, zi, xj, zj（i 是当前点、j 是前一个点，和原来的循环一样）
  const bands: number[][] = Array.from({ length: nb }, () => []);
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
    if (zi === zj) continue; // 水平边永远不满足 (zi > z) !== (zj > z)
    const a = Math.max(0, Math.floor((Math.min(zi, zj) - z0) / BAND)), b = Math.min(nb - 1, Math.floor((Math.max(zi, zj) - z0) / BAND));
    for (let k = a; k <= b; k++) bands[k].push(xi, zi, xj, zj);
  }
  const fn = (x: number, z: number) => {
    if (!(z >= z0 && z <= z1)) return false; // 在所有边的 z 范围外：没有一条边满足，原来也是 false
    const e = bands[Math.min(nb - 1, Math.floor((z - z0) / BAND))];
    let c = false;
    for (let k = 0; k < e.length; k += 4) {
      const xi = e[k], zi = e[k + 1], xj = e[k + 2], zj = e[k + 3];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
    }
    return c;
  };
  cache.set(poly, fn);
  return fn;
}
