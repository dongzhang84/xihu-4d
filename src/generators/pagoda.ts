import * as THREE from 'three';

/**
 * 1933 年重修以前的保俶塔：六面实心砖塔，没有出挑的塔檐，下半段近直筒，上部收分，顶上细长塔刹。
 * 比例取自 docs/research/保俶塔.md（塔身高约为底宽 4.5 倍，塔刹约占全高四分之一）。
 */
export function createPagoda(totalHeight = 45): THREE.Group {
  const g = new THREE.Group();
  const bodyH = totalHeight * 0.75;
  const baseR = bodyH / 4.5 / 2 / Math.cos(Math.PI / 6);
  // 轮廓：下段微收，上段收得快，顶端圆收
  const prof: THREE.Vector2[] = [];
  const N = 24;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const r = baseR * (1 - 0.12 * t - 0.45 * Math.pow(t, 3.2));
    prof.push(new THREE.Vector2(r, t * bodyH));
  }
  prof.push(new THREE.Vector2(0.01, bodyH + 0.6));
  prof.unshift(new THREE.Vector2(0.01, -3));
  prof.splice(1, 0, new THREE.Vector2(baseR * 1.05, -3));
  const body = new THREE.Mesh(
    new THREE.LatheGeometry(prof, 6),
    new THREE.MeshStandardMaterial({ roughness: 0.92, color: '#6f6559', flatShading: true }),
  );
  g.add(body);

  const iron = new THREE.MeshStandardMaterial({ roughness: 0.92, color: '#2f2d2b' });
  const spireH = totalHeight - bodyH;
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.3, spireH, 6), iron);
  spire.position.y = bodyH + spireH / 2;
  g.add(spire);
  for (let i = 0; i < 7; i++) {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.9 - i * 0.07, 0.9 - i * 0.07, 0.25, 12), iron);
    ring.position.y = bodyH + 1.5 + i * 0.9;
    g.add(ring);
  }
  return g;
}
