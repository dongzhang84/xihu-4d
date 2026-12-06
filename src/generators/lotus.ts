import * as THREE from 'three';

/**
 * 荷叶（2026-12-05 昭庆寺青莲池，用户："那个池子里面你加一点莲花的叶子，不要是一个空池子"）。构件库。
 * 浮叶：圆盘中间稍凹、边缘微翘，带一个缺口（叶柄处），贴图画放射叶脉；立叶：一根细柄撑起、叶面外翻成浅碗。
 * 只撒在给定的水面矩形（世界坐标的局部框）里，成团成片、留出空水面；固定种子。
 */
function leafTexture(): THREE.CanvasTexture {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(S / 2, S / 2, 4, S / 2, S / 2, S / 2); gr.addColorStop(0, '#7f9a4a'); gr.addColorStop(0.7, '#5d7a34'); gr.addColorStop(1, '#4d6a2c');
  g.fillStyle = gr; g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 2, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(190,210,140,0.55)'; g.lineWidth = 2; for (let k = 0; k < 20; k++) { const a = (k / 20) * Math.PI * 2; g.beginPath(); g.moveTo(S / 2, S / 2); g.lineTo(S / 2 + Math.cos(a) * (S / 2 - 6), S / 2 + Math.sin(a) * (S / 2 - 6)); g.stroke(); }
  g.fillStyle = 'rgba(210,225,160,0.7)'; g.beginPath(); g.arc(S / 2, S / 2, 6, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** 一片叶（半径 1，原点叶心，叶面朝 +y）：cup > 0 中间凹、< 0 外翻成碗 */
function leafGeo(cup: number, notch = 0.35): THREE.BufferGeometry {
  const seg = 28, rings = 4, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  pos.push(0, 0, 0); uv.push(0.5, 0.5);
  for (let r = 1; r <= rings; r++) for (let k = 0; k <= seg; k++) {
    const a = notch / 2 + (k / seg) * (Math.PI * 2 - notch), t = r / rings, y = cup * t * t + 0.03 * Math.sin(a * 5) * t;
    pos.push(Math.cos(a) * t, y, Math.sin(a) * t); uv.push(0.5 + Math.cos(a) * t * 0.49, 0.5 + Math.sin(a) * t * 0.49);
  }
  for (let k = 0; k < seg; k++) idx.push(0, 1 + k + 1, 1 + k);
  for (let r = 1; r < rings; r++) for (let k = 0; k < seg; k++) { const a = 1 + (r - 1) * (seg + 1) + k, b = a + seg + 1; idx.push(a, a + 1, b + 1, a, b + 1, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

export function createLotus(o: { center: [number, number]; rot: number; halfL: number; halfW: number; y: number; cover?: number; seed?: number }): THREE.Group {
  const grp = new THREE.Group(); grp.name = '荷叶';
  let sd = Math.max(1, Math.abs(Math.round(o.seed ?? 17))); const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const mat = new THREE.MeshStandardMaterial({ map: leafTexture(), roughness: 0.55, side: THREE.DoubleSide, userData: { envScale: 0.4 } });
  const stemMat = new THREE.MeshStandardMaterial({ color: '#5f7a3a', roughness: 0.8 });
  const flat = leafGeo(-0.04), bowl = leafGeo(-0.32, 0.12), stem = new THREE.CylinderGeometry(0.012, 0.016, 1, 5).translate(0, 0.5, 0);
  const c = Math.cos(o.rot), s = Math.sin(o.rot), toW = (a: number, b: number): [number, number] => [o.center[0] + a * c + b * s, o.center[1] - a * s + b * c];
  // 几团叶丛的中心，叶子按离团心的距离稀疏
  const clumps = Array.from({ length: 4 + Math.floor(r() * 3) }, () => [(r() * 2 - 1) * o.halfL * 0.8, (r() * 2 - 1) * o.halfW * 0.75, 3.5 + r() * 4] as [number, number, number]);
  const floats: THREE.Matrix4[] = [], ups: THREE.Matrix4[] = [], stems: THREE.Matrix4[] = [], q = new THREE.Quaternion(), e = new THREE.Euler();
  const N = Math.round(o.halfL * o.halfW * 4 * (o.cover ?? 0.35) / 0.4);
  for (let k = 0, tries = 0; k < N && tries < N * 20; tries++) {
    const a = (r() * 2 - 1) * (o.halfL - 0.4), b = (r() * 2 - 1) * (o.halfW - 0.4);
    const near = Math.min(...clumps.map(([ca, cb, cr]) => Math.hypot(a - ca, b - cb) / cr)); if (r() > Math.exp(-near * near)) continue;
    k++; const [x, z] = toW(a, b), sc = 0.3 + r() * 0.35;
    if (r() < 0.82) { e.set(0, r() * Math.PI * 2, 0); q.setFromEuler(e); floats.push(new THREE.Matrix4().compose(new THREE.Vector3(x, o.y + 0.02, z), q, new THREE.Vector3(sc, sc, sc))); }
    else { const h = 0.35 + r() * 0.6, tilt = (r() - 0.5) * 0.5; e.set(tilt, r() * Math.PI * 2, (r() - 0.5) * 0.4); q.setFromEuler(e); ups.push(new THREE.Matrix4().compose(new THREE.Vector3(x, o.y + h, z), q, new THREE.Vector3(sc * 1.2, sc * 1.2, sc * 1.2)));
      stems.push(new THREE.Matrix4().compose(new THREE.Vector3(x, o.y - 0.3, z), new THREE.Quaternion(), new THREE.Vector3(1, h + 0.3, 1))); }
  }
  for (const [geo, m, L, nm] of [[flat, mat, floats, '浮叶'], [bowl, mat, ups, '立叶'], [stem, stemMat, stems, '叶柄']] as const) {
    if (!L.length) continue; const im = new THREE.InstancedMesh(geo, m, L.length); L.forEach((mm, i) => im.setMatrixAt(i, mm)); im.name = nm; im.castShadow = nm !== '浮叶'; im.receiveShadow = true; grp.add(im);
  }
  return grp;
}
