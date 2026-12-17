import * as THREE from 'three';

/**
 * 数据压缩存放（2026-12-07 省内存第 4 项，docs/performance/普通电脑和手机优化-2026-12-07.md）。几何数据第一次传上显卡之前换成省地方的格式，传上去以后不再改
 * （改了显卡里旧的那份不会放掉）。
 * - 法线：32 位小数 ×3 → 8 位整数 ×4（第四位补 0，凑够 4 字节），归一化。每个顶点 12 字节 → 4 字节。
 * - 顶点坐标：只压合并出来的网格（mergeScene 生成的，几何体独一份、自己没有位移旋转缩放、没有子物件），半边长不超过 maxHalf 米的
 *   （精度 maxHalf / 32767，100 米时约 3 毫米，不会闪）。存成 16 位整数 ×4（凑够 8 字节），偏移和缩放挪到网格自己的位置、缩放上。
 *   缩放不是各向相同的，法线要先乘缩放再归一化（画的时候法线矩阵会再除回去）。
 * - 索引：顶点不到 65536 个的，32 位 → 16 位。
 * 返回省了多少字节。
 */
export function compressMesh(mesh: THREE.Mesh, opt: { maxHalf: number; positions: boolean }): number {
  const g = mesh.geometry as THREE.BufferGeometry;
  if (!g || Object.keys(g.morphAttributes).length) return 0;
  for (const a of Object.values(g.attributes)) if ((a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute || (a as THREE.BufferAttribute).usage !== THREE.StaticDrawUsage) return 0;
  let saved = 0;
  const pos = g.getAttribute('position') as THREE.BufferAttribute | undefined;
  let nrm = g.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const scale = new THREE.Vector3(1, 1, 1);

  // 顶点坐标
  if (opt.positions && pos && pos.array instanceof Float32Array && pos.itemSize === 3 && mesh.children.length === 0
    && mesh.position.lengthSq() === 0 && mesh.scale.x === 1 && mesh.scale.y === 1 && mesh.scale.z === 1 && mesh.quaternion.w === 1) {
    if (!g.boundingBox) g.computeBoundingBox();
    const bb = g.boundingBox!, c = bb.getCenter(new THREE.Vector3()), h = bb.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    if (Math.max(h.x, h.y, h.z) <= opt.maxHalf) {
      h.set(Math.max(h.x, 1e-4), Math.max(h.y, 1e-4), Math.max(h.z, 1e-4));
      const n = pos.count, q = new Int16Array(n * 4), p = pos.array;
      for (let i = 0; i < n; i++) {
        q[4 * i] = Math.round(((p[3 * i] - c.x) / h.x) * 32767);
        q[4 * i + 1] = Math.round(((p[3 * i + 1] - c.y) / h.y) * 32767);
        q[4 * i + 2] = Math.round(((p[3 * i + 2] - c.z) / h.z) * 32767);
      }
      const qa = new THREE.BufferAttribute(q, 4, true);
      g.setAttribute('position', qa);
      // position 是 4 个分量（第四个是 0），three.js 按 count 画、着色器只取前三个；包围盒、包围球按新的（-1…1）重算
      saved += p.byteLength - q.byteLength;
      mesh.position.copy(c); mesh.scale.copy(h); mesh.updateMatrix(); mesh.updateMatrixWorld(true);
      scale.copy(h);
      g.boundingBox = null; g.boundingSphere = null; g.computeBoundingBox(); g.computeBoundingSphere();
    }
  }

  // 法线（缩放补偿后再归一化）
  if (nrm && nrm.array instanceof Float32Array && nrm.itemSize === 3) {
    const n = nrm.count, q = new Int8Array(n * 4), a = nrm.array, v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      v.set(a[3 * i] * scale.x, a[3 * i + 1] * scale.y, a[3 * i + 2] * scale.z);
      const L = v.length() || 1;
      q[4 * i] = Math.round((v.x / L) * 127); q[4 * i + 1] = Math.round((v.y / L) * 127); q[4 * i + 2] = Math.round((v.z / L) * 127);
    }
    g.setAttribute('normal', new THREE.BufferAttribute(q, 4, true));
    saved += a.byteLength - q.byteLength;
    nrm = undefined;
  }

  // 索引
  const idx = g.index;
  if (idx && idx.array instanceof Uint32Array && (pos?.count ?? 0) < 65536) {
    const q = Uint16Array.from(idx.array);
    g.setIndex(new THREE.BufferAttribute(q, 1));
    saved += idx.array.byteLength - q.byteLength;
  }
  return saved;
}
