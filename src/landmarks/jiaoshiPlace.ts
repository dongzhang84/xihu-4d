import * as THREE from 'three';
import { createJiaoshi, JS } from './jiaoshi';

/**
 * 主地图放蕉石鸣琴（2026-12-14，用户审过 design/jiaoshi.html 设计稿 2："基本可以这样子……首先建立地基"）。
 * 位置照设计稿：原点 = 刘庄数据里的蕉石点，世界 (-1500, 2160)，丁家山东北脚；刘庄丁家山脚院墙在南边 50 米外（z 2210–2224），不碰。
 * 地面：不铲不垫。这一块在刘庄局部地面里，按刘庄交出来的 shownAt（看得见的地面高）取高；没有它才按主地形网格的真实三角面取高。不改地形。
 * 刘庄里原来的蕉石（一块圆石 + 一块小石板）去掉，由这里的石壁、蕉屏代替。
 */
export function placeJiaoshi(terrain: { mesh: THREE.Mesh; meta: { nx: number; nz: number; x0: number; z0: number; cell: number } }, vegGroups: THREE.Object3D[], opt: { foundation: boolean; shownAt?: (x: number, z: number) => number }): THREE.Group {
  const mt = terrain.meta, pa = (terrain.mesh.geometry as THREE.BufferGeometry).getAttribute('position') as THREE.BufferAttribute;
  const [ox, oz] = JS.origin;
  const hv = (i: number, j: number) => pa.getY(Math.min(mt.nz - 1, Math.max(0, j)) * mt.nx + Math.min(mt.nx - 1, Math.max(0, i)));
  // 地形网格每格两个三角 (a, d, b)、(b, d, e)，对角线 b–d（terrain.ts）
  // 刘庄在丁家山脚铺了一块局部地面（比主地形高，主地形在它下面压低了）：有它就按它取高，不然石头、地皮埋进地里
  const T = (lx: number, lz: number) => {
    const fx = (ox + lx - mt.x0) / mt.cell, fz = (oz + lz - mt.z0) / mt.cell, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const a = hv(i, j), b = hv(i + 1, j), d = hv(i, j + 1), e = hv(i + 1, j + 1);
    return u + v < 1 ? a + u * (b - a) + v * (d - a) : e + (1 - u) * (d - e) + (1 - v) * (b - e);
  };
  /* 两者取高：局部地面边上（没铺的格子）shownAt 读的是双线性，比主地形三角面低，地皮会被主地形盖住一块 */
  const G = (lx: number, lz: number) => { const t = T(lx, lz), y = opt.shownAt?.(ox + lx, oz + lz); return y !== undefined && Number.isFinite(y) ? Math.max(t, y) : t; };
  const g = createJiaoshi({ ground: G, foundation: opt.foundation });
  // 山上自动种的树：荒坡、八角台四周、磴道两边让开（这里换成截干老树和灌木细竹）
  const nearSteps = (lx: number, lz: number) => JS.steps.some(([x, z], i) => { if (i === JS.steps.length - 1) return false; const [bx, bz] = JS.steps[i + 1], dx = bx - x, dz = bz - z, t = Math.max(0, Math.min(1, ((lx - x) * dx + (lz - z) * dz) / (dx * dx + dz * dz))); return Math.hypot(lx - x - dx * t, lz - z - dz * t) < 3; });
  const inSite = (lx: number, lz: number) => Math.hypot(lx, lz) < JS.wildR || Math.hypot(lx - JS.octagon.x, lz - JS.octagon.z) < 11 || nearSteps(lx, lz);
  const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), p = new THREE.Vector3();
  let hid = 0;
  for (const vg of vegGroups) vg.traverse((o) => {
    if (!(o instanceof THREE.InstancedMesh)) return; let hit = false;
    for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); p.setFromMatrixPosition(m4); const lx = p.x - ox, lz = p.z - oz; if (Math.abs(lx + 10) > 50 || Math.abs(lz) > 50) continue; if (inSite(lx, lz)) { o.setMatrixAt(i, zero); hit = true; hid++; } }
    if (hit) { o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere(); }
  });
  g.position.set(ox, 0, oz);
  g.userData.vegHidden = hid;
  return g;
}
