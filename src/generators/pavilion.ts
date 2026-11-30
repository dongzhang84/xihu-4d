import * as THREE from 'three';

/** 方形碑亭：石台基、四根柱、四角攒尖顶，中间一块碑。size 为台基边长，height 为到屋脊的总高。 */
export function createStelePavilion(size: number, height: number, baseBottom = -1.5, baseTop = 1.2): THREE.Group {
  const g = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ roughness: 0.92, color: '#8b887d' });
  const wood = new THREE.MeshStandardMaterial({ roughness: 0.92, color: '#5a3d2e' });
  const tile = new THREE.MeshStandardMaterial({ roughness: 0.92, color: '#3f4243' });

  const base = new THREE.Mesh(new THREE.BoxGeometry(size + 1, baseTop - baseBottom, size + 1), stone);
  base.position.y = (baseTop + baseBottom) / 2;
  g.add(base);

  const postH = height * 0.6;
  const off = size / 2 - 0.4;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, postH, 8), wood);
    post.position.set(sx * off, baseTop + postH / 2, sz * off);
    g.add(post);
  }
  const roofH = height - postH;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(size * 0.85, roofH, 4), tile);
  roof.rotation.y = Math.PI / 4;
  roof.position.y = baseTop + postH + roofH / 2;
  g.add(roof);

  const stele = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.8, 0.3), stone);
  stele.position.y = baseTop + 0.9;
  g.add(stele);
  return g;
}
