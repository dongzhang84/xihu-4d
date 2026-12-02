import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * 构件库：条石小路（2026-12-02 入库，三潭印月 R1-5 第一次用；做法同花港观鱼的条石小路，那边的代码没动）。
 * 一块块条石沿折线铺，块长约 1.1 米、块间留 12 厘米缝，每块略转一点角度；顶面高出地面 3 厘米。
 * groundAt 给出每块石头下的地面高度；返回 null 的地方（水上、房子里）不铺。
 */
export function createStonePath(
  paths: [number, number][][], width: number, groundAt: (x: number, z: number) => number | null, mat: THREE.Material,
): THREE.Mesh | null {
  const parts: THREE.BufferGeometry[] = [];
  for (const path of paths) {
    for (let i = 0; i < path.length - 1; i++) {
      const [ax, az] = path[i], [bx, bz] = path[i + 1], L = Math.hypot(bx - ax, bz - az);
      if (L < 0.2) continue;
      const n = Math.max(1, Math.round(L / 1.1));
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
        const g0 = groundAt(x, z);
        if (g0 === null) continue;
        const g = new THREE.BoxGeometry(width, 0.16, Math.max(0.2, L / n - 0.12));
        g.rotateY(Math.atan2(bx - ax, bz - az) + ((((i * 7 + k) * 37) % 5) - 2) * 0.01);
        g.translate(x, g0 + 0.03 - 0.08, z);
        parts.push(g);
      }
    }
  }
  if (!parts.length) return null;
  const m = new THREE.Mesh(mergeGeometries(parts), mat);
  m.castShadow = false;
  m.receiveShadow = true;
  return m;
}
