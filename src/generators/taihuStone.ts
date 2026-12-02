import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './tree';

/**
 * 构件库：太湖石（立峰）。2026-12-02 入库，三潭印月九狮石第一次用。
 * 形制：竖长、上大下小、表面凹凸多孔的单块石峰，立在水里的块石基座上；
 * 依据：布里斯托 GJ01-058（1905–1911）、《亜東印画輯》02 047（1926–1927）里的九狮石。
 * 做法：几块变形的二十面体叠成石峰（每块顶点按噪声推拉出凹凸），底下一圈小块石。原点在湖面。
 */
export function createTaihuStone(height = 3.6, seed = 7): THREE.Group {
  const r = rng(seed);
  const grp = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: '#8c8a82', roughness: 0.95, flatShading: true });
  const parts: THREE.BufferGeometry[] = [];
  const lump = (rad: number, sx: number, sy: number, sz: number, x: number, y: number, z: number) => {
    const g = new THREE.IcosahedronGeometry(rad, 2);
    const p = g.attributes.position as THREE.BufferAttribute;
    const ph = [r() * 6, r() * 6, r() * 6];
    for (let i = 0; i < p.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(p, i);
      const n = v.clone().normalize();
      const f = 1 + 0.22 * Math.sin(n.x * 5 + ph[0]) * Math.sin(n.y * 6 + ph[1]) + 0.14 * Math.sin(n.z * 7 + ph[2]) - (r() < 0.12 ? 0.3 : 0);
      v.multiplyScalar(f);
      p.setXYZ(i, v.x * sx + x, v.y * sy + y, v.z * sz + z);
    }
    parts.push(g.toNonIndexed());
  };
  // 底座块石（半截在水里）
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + r();
    lump(0.45 + r() * 0.25, 1.2, 0.6, 1, Math.cos(a) * 0.9, 0.05, Math.sin(a) * 0.9);
  }
  // 石峰：从下往上，越往上越宽，略歪
  const n = 5;
  let x = 0, z = 0;
  for (let k = 0; k < n; k++) {
    const t = k / (n - 1);
    const y = 0.4 + t * (height - 0.9);
    x += (r() - 0.5) * 0.35; z += (r() - 0.5) * 0.3;
    const rad = 0.35 + t * 0.35 + r() * 0.12;
    lump(rad, 1.1, 0.9 + r() * 0.3, 0.8, x, y, z);
  }
  // 侧面伸出的一两块
  lump(0.35, 1.3, 0.8, 0.8, x + 0.6, height * 0.62, z);
  lump(0.3, 1, 0.8, 1, x - 0.5, height * 0.45, z + 0.2);
  const g = mergeGeometries(parts);
  g.computeVertexNormals();
  grp.add(new THREE.Mesh(g, mat));
  grp.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  return grp;
}
