import * as THREE from 'three';
import { hillCover } from './hillPlanting';

/**
 * 远山粗画（2026-12-04 用户审过效果图 design/hills.html 的 B："远处的山这么画"→"你先把远山画了"）。
 * 照 1906–1919 老照片：两三公里外的山只看得出平滑的剪影和大块明暗，看不出单棵的树（docs/research/山上的树.md）。
 * 所以远山不种逐棵的树和灌木，只改地形顶点：按 hillCover 把四层贴图的比例改成灌丛（林地贴图，深）、草坡（草地贴图，浅）、
 * 裸岩（岩石贴图）；顶点亮度叠一层斑驳的深浅，灌丛处再压暗一点。近山范围（near）以内不动，出了边界 400 米内渐变，不留接缝。
 */
export function paintFarHills(mesh: THREE.Mesh, meta: { nx: number; nz: number; x0: number; z0: number; cell: number },
  near: { x0: number; x1: number; z0: number; z1: number }, o: { peak?: number; fade?: number; minY?: number } = {}): number {
  const g = mesh.geometry as THREE.BufferGeometry;
  const pos = g.getAttribute('position') as THREE.BufferAttribute, splat = g.getAttribute('splat') as THREE.BufferAttribute, col = g.getAttribute('color') as THREE.BufferAttribute;
  const { nx, nz, cell } = meta, peak = o.peak ?? 300, fade = o.fade ?? 400, minY = o.minY ?? 10;
  const hAt = (i: number, j: number) => pos.getY(Math.min(nz - 1, Math.max(0, j)) * nx + Math.min(nx - 1, Math.max(0, i)));
  const ss = THREE.MathUtils.smoothstep, R = 3;
  let n = 0;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, x = pos.getX(k), z = pos.getZ(k), y = pos.getY(k);
    if (y < minY) continue;
    const d = Math.hypot(Math.max(near.x0 - x, 0, x - near.x1), Math.max(near.z0 - z, 0, z - near.z1));
    if (d <= 0) continue;
    const w = ss(d, 0, fade) * ss(y, minY, minY + 8);
    const around = (hAt(i + R, j) + hAt(i - R, j) + hAt(i, j + R) + hAt(i, j - R)) / 4, valley = Math.max(-1, Math.min(1, (around - y) / 10));
    const slope = Math.hypot(hAt(i + 1, j) - hAt(i - 1, j), hAt(i, j + 1) - hAt(i, j - 1)) / (2 * cell);
    const c = hillCover(x, z, y, valley, slope, peak);
    const rock = c.rock * 0.85, scrub = c.scrub * (1 - rock), grass = (1 - c.scrub) * (1 - rock);
    const s0 = splat.getX(k), s1 = splat.getY(k), s2 = splat.getZ(k), s3 = splat.getW(k);
    splat.setXYZW(k, s0 * (1 - w) + grass * w, s1 * (1 - w) + scrub * w, s2 * (1 - w) + rock * w, s3 * (1 - w));
    // 灌丛压暗、草坡提亮：林地和草地两张贴图在这套光照下颜色差不多，只换比例看不出效果图那种明暗（第一次试过）
    const b = 1 + w * ((0.88 + 0.2 * c.mottle) * (1 - 0.42 * scrub) * (1 + 0.1 * grass) - 1);
    col.setXYZ(k, col.getX(k) * b, col.getY(k) * b, col.getZ(k) * b);
    n++;
  }
  splat.needsUpdate = true; col.needsUpdate = true;
  return n;
}
