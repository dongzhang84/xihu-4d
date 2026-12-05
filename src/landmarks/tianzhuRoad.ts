import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pavedRibbon } from '../generators/paving';
import { pathTexture } from './jingciTemple';
import { rampSteps } from './tianzhu';

/**
 * 天竺香道（2026-12-05，用户："是不是有一条路，直接从灵隐上到上天竺？……开始做，做完了直接加入3D"）。调研 docs/research/天竺香道.md。
 * 走向取 OSM 今天的天竺路（灵竺路口 → 下天竺 → 中天竺）接梅灵北路、进上天竺东门、沿寺南边往西到东南头山门门前的小路（走向和旧香道差不多 [推测]）；1915 年是 2.5 米宽石板香道，不是今天的柏油路。
 * 贴地铺，不挖：缓处石板路带，坡度 > 12% 的地方改成顺坡踏步（rampSteps，每级从地面砌起）。世界坐标（断桥原点，x 东 z 南）。
 */
export const TZ_ROAD: [number, number][] = [[-4443.5, 2070.3], [-4439.2, 2098.2], [-4431.9, 2134.3], [-4429.6, 2140.8], [-4416.5, 2178.3], [-4410.6, 2195.2], [-4404.7, 2211.9], [-4398.5, 2227.6], [-4392.1, 2242.4], [-4383.9, 2261.5], [-4374.6, 2283.0], [-4370.0, 2293.7], [-4367.9, 2299.0], [-4361.1, 2316.4], [-4359.4, 2325.9], [-4359.8, 2328.6], [-4361.1, 2338.1], [-4367.2, 2349.6], [-4380.9, 2367.5], [-4421.2, 2400.1], [-4466.4, 2436.6], [-4470.3, 2440.2], [-4518.8, 2485.0], [-4537.2, 2505.8], [-4573.7, 2568.4], [-4605.8, 2623.4], [-4619.9, 2636.9], [-4633.8, 2644.0], [-4645.4, 2652.4], [-4653.0, 2664.6], [-4657.0, 2678.5], [-4666.8, 2707.7], [-4673.1, 2722.7], [-4680.7, 2740.2], [-4701.9, 2765.8], [-4745.1, 2818.2], [-4778.7, 2837.9], [-4802.5, 2848.9], [-4832.5, 2858.1], [-4851.9, 2869.5], [-4869.4, 2884.1], [-4890.3, 2902.5], [-4915.4, 2922.4], [-4936.3, 2942.7], [-4952.4, 2960.5], [-4961.3, 2980.3], [-4968.7, 3003.9], [-5009.4, 3120.5], [-5026.2, 3151.7], [-5038.7, 3177.1], [-5059.9, 3208.0], [-5075.6, 3238.1], [-5079.0, 3269.5], [-5081.6, 3300.1], [-5080.4, 3323.9], [-5082.4, 3338.3], [-5085.8, 3362.6], [-5089.8, 3375.2], [-5104.2, 3420.0], [-5110.5, 3442.9], [-5114.7, 3465.6], [-5117.8, 3483.8], [-5120.6, 3501.7], [-5130.8, 3526.5], [-5148.7, 3552.6], [-5166.8, 3568.6], [-5240.3, 3636.4], [-5252.3, 3644.6], [-5264.9, 3644.1], [-5282.5, 3654.8], [-5301.2, 3664.9], [-5321.6, 3668.3], [-5340.3, 3665.9], [-5357.3, 3660.7], [-5371.8, 3648.3], [-5381.8, 3634.1], [-5385.7, 3630.9], [-5382.4, 3613.5], [-5381.1, 3606.7], [-5365.1, 3541.1], [-5376.3, 3536.0], [-5387.4, 3530.9], [-5392.9, 3528.8], [-5401.8, 3525.5], [-5420.5, 3522.2], [-5436.7, 3526.3], [-5457.8, 3535.2], [-5474.0, 3546.0], [-5485.0, 3556.0], [-5491.0, 3561.0]];

export function createTianzhuRoad(G: (x: number, z: number) => number, w = 2.5): THREE.Group {
  const grp = new THREE.Group(); grp.name = '天竺香道';
  const ribbons: THREE.BufferGeometry[] = [], ramps: THREE.BufferGeometry[] = [];
  // 先按 4 米一小段重新取点，再把连续的缓段、陡段各自合成一段
  const pts: [number, number][] = [];
  for (let i = 0; i + 1 < TZ_ROAD.length; i++) { const [ax, az] = TZ_ROAD[i], [bx, bz] = TZ_ROAD[i + 1], n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 4)); for (let k = 0; k < n; k++) pts.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]); }
  pts.push(TZ_ROAD[TZ_ROAD.length - 1]);
  const steep = (a: [number, number], b: [number, number]) => Math.abs(G(...b) - G(...a)) / Math.max(0.1, Math.hypot(b[0] - a[0], b[1] - a[1])) > 0.12;
  let run: [number, number][] = [pts[0]], runSteep = steep(pts[0], pts[1]);
  const flush = () => {
    if (run.length < 2) return;
    if (runSteep) { for (let k = 0; k + 1 < run.length; k++) { const r = rampSteps(run[k], run[k + 1], w, G); if (r) ramps.push(r); } }
    else ribbons.push(pavedRibbon(run, w, G, 0.07, 0).surface);
  };
  for (let i = 1; i < pts.length; i++) {
    const s = i + 1 < pts.length ? steep(pts[i], pts[i + 1]) : runSteep;
    run.push(pts[i]);
    if (s !== runSteep) { flush(); run = [pts[i]]; runSteep = s; }
  }
  flush();
  const pm = new THREE.MeshStandardMaterial({ map: pathTexture(), color: '#bdb39f', roughness: 0.95, side: THREE.DoubleSide });
  if (ribbons.length) { const m = new THREE.Mesh(mergeGeometries(ribbons.map((q) => (q.index ? q.toNonIndexed() : q))), pm); m.name = '香道石板路'; m.receiveShadow = true; grp.add(m); }
  if (ramps.length) { const sm = new THREE.MeshStandardMaterial({ color: '#a9a397', roughness: 0.95 }); const m = new THREE.Mesh(mergeGeometries(ramps), sm); m.name = '香道踏步'; m.receiveShadow = m.castShadow = true; grp.add(m); }
  return grp;
}

/** 这点离香道多远（清树用） */
export function tianzhuRoadDist(x: number, z: number): number {
  let d = 1e9; for (let i = 0; i + 1 < TZ_ROAD.length; i++) { const [x0, z0] = TZ_ROAD[i], [x1, z1] = TZ_ROAD[i + 1], dx = x1 - x0, dz = z1 - z0, t = Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / (dx * dx + dz * dz))); d = Math.min(d, Math.hypot(x0 + dx * t - x, z0 + dz * t - z)); } return d;
}
