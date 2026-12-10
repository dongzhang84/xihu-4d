import * as THREE from 'three';

/**
 * 局部地面变粗（2026-12-10 手机精简 3D 和加载 Part V 8.4 第二条，只给手机精简版 ?lite 用）。
 * 各景点的局部地面都铺在同一张 0.5 米的全局格网上（对齐主地形格线：主地形一格 12.5 米 = 25 个 0.5 米），
 * 有的是整块长方形（岳王庙、郭庄……），有的是沿路一个个主地形格子铺（孤山路）。
 * 全部景点生成完以后（后面不会再有人改它），每个主地形格子里只留偶数位置的格线（格子边线位置为 0，所以边线一律留下），
 * 在留下的格线之间重新连成四边形：大多 1 米一格，每个主地形格子最后一条是 0.5 米。顶点数约四分之一。
 * 相邻格子共用的边线两边留的点一样，不会裂。和主地形相接的外边，原来的点就在主地形那条直边上（按主地形双线性取的高），抽掉一部分还在直线上，接缝不变。
 * 留下的格点高度、颜色、混合权重、法线都是原来的值。三角形朝向同原来（a, d, b / b, d, e）。
 * 代价：池边、台阶、路沿这些不到 1 米的形状变粗。返回省了多少字节；不在格网上的不动，返回 0
 */
export function coarsenGridPatch(mesh: THREE.Mesh, meta: { x0: number; z0: number; cell: number }): number {
  const g = mesh.geometry as THREE.BufferGeometry;
  const pa = g.getAttribute('position') as THREE.BufferAttribute;
  if (!pa || !g.index || !pa.count) return 0;
  const H = 0.5, P = Math.round(meta.cell / H);
  const n = pa.count, gi = new Int32Array(n), gj = new Int32Array(n);
  const at = new Map<number, number>(); // (gi, gj) → 顶点
  const KEY = 1 << 16;
  for (let k = 0; k < n; k++) {
    const fi = (pa.getX(k) - meta.x0) / H, fj = (pa.getZ(k) - meta.z0) / H, i = Math.round(fi), j = Math.round(fj);
    if (Math.abs(fi - i) > 1e-3 || Math.abs(fj - j) > 1e-3 || i < 0 || j < 0 || i >= KEY || j >= KEY) return 0;
    gi[k] = i; gj[k] = j; at.set(j * KEY + i, k);
  }
  const kept = (i: number) => (i % P) % 2 === 0; // 主地形格子里的偶数位置（含边线 0）
  const next = (i: number) => { let t = i + 1; while (!kept(t)) t++; return t; };
  const before = Object.values(g.attributes).reduce((s, a) => s + (a as THREE.BufferAttribute).array.byteLength, 0) + g.index.array.byteLength;
  // 新顶点：留下的格点
  const newOf = new Map<number, number>(), order: number[] = [];
  const nv = (key: number) => { let v = newOf.get(key); if (v === undefined) { v = order.length; newOf.set(key, v); order.push(at.get(key)!); } return v; };
  const tri: number[] = [];
  for (let k = 0; k < n; k++) {
    const i = gi[k], j = gj[k];
    if (!kept(i) || !kept(j)) continue;
    const i2 = next(i), j2 = next(j);
    const a = j * KEY + i, b = j * KEY + i2, d = j2 * KEY + i, e = j2 * KEY + i2;
    if (!at.has(b) || !at.has(d) || !at.has(e)) continue; // 这一格原来没铺
    const A = nv(a), B = nv(b), D = nv(d), E = nv(e);
    tri.push(A, D, B, B, D, E);
  }
  if (!tri.length) return 0;
  const ng = new THREE.BufferGeometry();
  for (const [name, a0] of Object.entries(g.attributes)) {
    const a = a0 as THREE.BufferAttribute, s = a.itemSize, src = a.array as Float32Array;
    const dst = new (src.constructor as new (n: number) => Float32Array)(order.length * s);
    for (let v = 0; v < order.length; v++) { const o = order[v] * s; for (let c = 0; c < s; c++) dst[v * s + c] = src[o + c]; }
    ng.setAttribute(name, new THREE.BufferAttribute(dst, s, a.normalized));
  }
  const idx = order.length < 65536 ? new Uint16Array(tri) : new Uint32Array(tri);
  ng.setIndex(new THREE.BufferAttribute(idx, 1));
  ng.computeBoundingSphere(); ng.computeBoundingBox();
  const after = Object.values(ng.attributes).reduce((s, a) => s + (a as THREE.BufferAttribute).array.byteLength, 0) + idx.byteLength;
  mesh.geometry = ng; g.dispose();
  return before - after;
}
