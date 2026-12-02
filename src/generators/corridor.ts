import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { addRoofUV, tileTexture } from './pavilion';

/**
 * 构件库：廊（2026-12-02 入库，三潭印月卍字亭第一次用）。
 * 一段段直廊沿折线走：方木柱、柱头枋、两坡黑瓦顶（有厚度：瓦面 + 暗色底面）、正脊；柱间下半截坐凳栏杆（美人靠从简成一道横板）。
 * 转角处两段廊的屋面相交（不共面，不闪）。依据：関野貞 1918《西湖卍亭》：一排方柱、回纹挂落和栏杆 [细节从简]。
 * 输入折线是本组局部坐标 [x, z]，原点在廊的地面。
 */
export interface CorridorParams {
  path: [number, number][];
  width?: number;
  /** 柱高（檐口） */
  height?: number;
  /** 屋顶高（檐口到脊） */
  roofHeight?: number;
  /** 柱距 */
  bay?: number;
}

export function createCorridor(p: CorridorParams): THREE.Group {
  const W = p.width ?? 2.2, H = p.height ?? 2.6, RH = p.roofHeight ?? 0.9, bay = p.bay ?? 2.4, o = 0.5;
  const grp = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: '#5a2c20', roughness: 0.85 });
  const tile = new THREE.MeshStandardMaterial({ map: tileTexture(), roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.25, roof: true } });
  const under = new THREE.MeshStandardMaterial({ color: '#21150f', roughness: 0.95, side: THREE.DoubleSide, userData: { envScale: 0.3 } });
  const ridgeMat = new THREE.MeshStandardMaterial({ color: '#161718', roughness: 0.85, userData: { envScale: 0.25, roof: true } });
  const woods: THREE.BufferGeometry[] = [], roofs: THREE.BufferGeometry[] = [], unders: THREE.BufferGeometry[] = [], ridges: THREE.BufferGeometry[] = [];
  const pts = p.path.map(([x, z]) => new THREE.Vector2(x, z));
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const d = b.clone().sub(a); const L = d.length(); d.normalize();
    const ang = Math.atan2(d.x, d.y); // 段的方向是局部 +z
    const c = a.clone().add(b).multiplyScalar(0.5);
    const local: THREE.BufferGeometry[] = [];
    const n = Math.max(1, Math.round(L / bay));
    for (let k = 0; k <= n; k++) {
      const z = -L / 2 + (L * k) / n;
      for (const s of [-1, 1]) {
        const g = new THREE.BoxGeometry(0.2, H - 0.05, 0.2); g.translate(s * (W / 2), (H - 0.05) / 2, z); local.push(g);
      }
    }
    for (const s of [-1, 1]) {
      const beam = new THREE.BoxGeometry(0.18, 0.28, L + 0.2); beam.translate(s * (W / 2), H - 0.22, 0); local.push(beam); // 柱头枋
      const seat = new THREE.BoxGeometry(0.35, 0.08, L - 0.2); seat.translate(s * (W / 2 - 0.1), 0.45, 0); local.push(seat); // 坐凳
      const rail = new THREE.BoxGeometry(0.08, 0.35, L - 0.2); rail.translate(s * (W / 2 + 0.02), 0.23, 0); local.push(rail);
    }
    const tf = (g: THREE.BufferGeometry) => { g.rotateY(ang); g.translate(c.x, 0, c.y); return g; };
    for (const g of local) woods.push(tf(g.toNonIndexed()));
    // 两坡屋面：檐口在 H（外伸 o），脊在 H + RH；两头各伸出 0.5
    const half = W / 2 + o, Lh = L / 2 + 0.5;
    for (const s of [-1, 1]) {
      for (const [arr, dy] of [[roofs, 0], [unders, -0.12]] as const) {
        const g = new THREE.BufferGeometry();
        const e0 = [s * half, H - 0.15 + dy, -Lh], r0 = [0, H + RH + dy, -Lh], r1 = [0, H + RH + dy, Lh], e1 = [s * half, H - 0.15 + dy, Lh];
        // 绕向：法线朝外朝上（s = −1 那面倒过来）
        const v = (s > 0 ? [e0, r0, r1, e0, r1, e1] : [e0, r1, r0, e0, e1, r1]).flat();
        g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
        g.computeVertexNormals();
        if (arr === roofs) addRoofUV(g);
        else g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(12).fill(0), 2));
        arr.push(tf(g));
      }
    }
    const rg = new THREE.BoxGeometry(0.22, 0.22, L + 1.0); rg.translate(0, H + RH + 0.08, 0); ridges.push(tf(rg.toNonIndexed()));
  }
  grp.add(new THREE.Mesh(mergeGeometries(woods), wood));
  grp.add(new THREE.Mesh(mergeGeometries(roofs), tile));
  grp.add(new THREE.Mesh(mergeGeometries(unders), under));
  grp.add(new THREE.Mesh(mergeGeometries(ridges), ridgeMat));
  grp.traverse((m) => { if (m instanceof THREE.Mesh) { m.castShadow = true; m.receiveShadow = true; } });
  grp.userData.kind = '亭';
  return grp;
}
