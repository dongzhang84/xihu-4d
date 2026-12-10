import * as THREE from 'three';

/**
 * 远处的树减量（2026-12-10 手机精简 3D 和加载 Part VI 第 2 节第 3 项，只给手机精简版 ?lite 用）。
 *
 * 湖边、山上的树都是实例化：叶子是一片片独立的小方片（每片 4 个点、2 个三角形，贴图带透明边，alphaTest），每棵 170–490 个三角形，
 * 树干一根圆柱 150 个左右。全场两万多棵，约 430 万个三角形，是手机显卡最大的一块。
 *
 * 每种树（场景里每一块实例网格）配一个远看版的形状：
 * - 叶子（有 alphaTest 的）：三片留一片，留下的那片以自己中心放大 1.6 倍（面积约 2.6 倍），树冠不显得稀。
 * - 树干和别的（没有 alphaTest 的）：顶点按包围盒大小的 1/5 聚点，缩成一点的三角形丢掉。
 * 镜头 NEAR 米以内的树用原来的形状，外面的用远看版。镜头每挪 STEP 米重分一次（只抄每棵的矩阵和颜色）。
 * 原来那块网格只放近处的树，另建一块放远处的树，材质共用。哪块里一棵都没有就不画，所以绘制次数基本不变。
 */
const NEAR = 120, STEP = 60, LEAF_KEEP = 3, LEAF_GROW = 1.6;

function farLeaves(g: THREE.BufferGeometry): THREE.BufferGeometry | null {
  const pa = g.getAttribute('position') as THREE.BufferAttribute, idx = g.index;
  if (!idx) return farLeavesFlat(g); // 山上的树：没有索引，每片方片 6 个点
  if (pa.count % 4 !== 0 || idx.count !== (pa.count / 4) * 6) return null; // 不是一片片独立方片，不动
  const quads = pa.count / 4, keep: number[] = [];
  for (let q = 0; q < quads; q += LEAF_KEEP) keep.push(q);
  const out = new THREE.BufferGeometry();
  for (const [name, a0] of Object.entries(g.attributes)) {
    const a = a0 as THREE.BufferAttribute, s = a.itemSize, src = a.array as Float32Array, dst = new Float32Array(keep.length * 4 * s);
    keep.forEach((q, k) => { for (let v = 0; v < 4; v++) for (let c = 0; c < s; c++) dst[(k * 4 + v) * s + c] = src[(q * 4 + v) * s + c]; });
    if (name === 'position') for (let k = 0; k < keep.length; k++) { // 以方片中心放大
      const cx = [0, 1, 2].map((c) => (dst[k * 12 + c] + dst[k * 12 + 3 + c] + dst[k * 12 + 6 + c] + dst[k * 12 + 9 + c]) / 4);
      for (let v = 0; v < 4; v++) for (let c = 0; c < 3; c++) dst[k * 12 + v * 3 + c] = cx[c] + (dst[k * 12 + v * 3 + c] - cx[c]) * LEAF_GROW;
    }
    out.setAttribute(name, new THREE.BufferAttribute(dst, s, a.normalized));
  }
  // 三角形按原来第一片方片的顺序排（朝向不变）
  const base = Array.from({ length: 6 }, (_, i) => idx.getX(i));
  const ix = new Uint16Array(keep.length * 6);
  for (let k = 0; k < keep.length; k++) for (let i = 0; i < 6; i++) ix[k * 6 + i] = k * 4 + base[i];
  out.setIndex(new THREE.BufferAttribute(ix, 1));
  out.computeBoundingSphere(); out.computeBoundingBox();
  return out;
}

/** 没有索引的叶子：每 6 个点（两个三角形）一片方片（前 6 个点里只有 4 个不同位置才算），三片留一片、放大 1.6 倍 */
function farLeavesFlat(g: THREE.BufferGeometry): THREE.BufferGeometry | null {
  const pa = g.getAttribute('position') as THREE.BufferAttribute;
  if (pa.count % 6 !== 0 || pa.count < 12) return null;
  const u = new Set<string>(); for (let i = 0; i < 6; i++) u.add(`${pa.getX(i)},${pa.getY(i)},${pa.getZ(i)}`);
  if (u.size !== 4) return null;
  const cards = pa.count / 6, keep: number[] = [];
  for (let q = 0; q < cards; q += LEAF_KEEP) keep.push(q);
  const out = new THREE.BufferGeometry();
  for (const [name, a0] of Object.entries(g.attributes)) {
    const a = a0 as THREE.BufferAttribute, s = a.itemSize, src = a.array as Float32Array, dst = new Float32Array(keep.length * 6 * s);
    keep.forEach((q, k) => { for (let v = 0; v < 6; v++) for (let c = 0; c < s; c++) dst[(k * 6 + v) * s + c] = src[(q * 6 + v) * s + c]; });
    if (name === 'position') for (let k = 0; k < keep.length; k++) {
      const cx = [0, 1, 2].map((c) => { let t = 0; for (let v = 0; v < 6; v++) t += dst[k * 18 + v * 3 + c]; return t / 6; });
      for (let v = 0; v < 6; v++) for (let c = 0; c < 3; c++) dst[k * 18 + v * 3 + c] = cx[c] + (dst[k * 18 + v * 3 + c] - cx[c]) * LEAF_GROW;
    }
    out.setAttribute(name, new THREE.BufferAttribute(dst, s, a.normalized));
  }
  out.computeBoundingSphere(); out.computeBoundingBox();
  return out;
}

function farSolid(g: THREE.BufferGeometry): THREE.BufferGeometry | null {
  const pa = g.getAttribute('position') as THREE.BufferAttribute, na = g.getAttribute('normal') as THREE.BufferAttribute | undefined, ua = g.getAttribute('uv') as THREE.BufferAttribute | undefined;
  if (!g.boundingBox) g.computeBoundingBox();
  const sz = g.boundingBox!.getSize(new THREE.Vector3()), cell = Math.max(sz.x, sz.y, sz.z) / 5;
  if (!(cell > 0)) return null;
  const map = new Map<string, number>(), sum: number[] = [], rep: number[] = [], ids = new Int32Array(pa.count);
  for (let i = 0; i < pa.count; i++) {
    const k = `${Math.floor(pa.getX(i) / cell)},${Math.floor(pa.getY(i) / cell)},${Math.floor(pa.getZ(i) / cell)}`;
    let id = map.get(k); if (id === undefined) { id = rep.length; map.set(k, id); rep.push(i); sum.push(0, 0, 0, 0); }
    sum[id * 4] += pa.getX(i); sum[id * 4 + 1] += pa.getY(i); sum[id * 4 + 2] += pa.getZ(i); sum[id * 4 + 3]++; ids[i] = id;
  }
  const n = rep.length, P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2);
  for (let j = 0; j < n; j++) {
    const w = sum[j * 4 + 3]; P[3 * j] = sum[j * 4] / w; P[3 * j + 1] = sum[j * 4 + 1] / w; P[3 * j + 2] = sum[j * 4 + 2] / w;
    if (na) { N[3 * j] = na.getX(rep[j]); N[3 * j + 1] = na.getY(rep[j]); N[3 * j + 2] = na.getZ(rep[j]); }
    if (ua) { U[2 * j] = ua.getX(rep[j]); U[2 * j + 1] = ua.getY(rep[j]); }
  }
  const tri: number[] = [], ix = g.index, cnt = ix ? ix.count : pa.count;
  for (let t = 0; t + 2 < cnt; t += 3) {
    const a = ids[ix ? ix.getX(t) : t], b = ids[ix ? ix.getX(t + 1) : t + 1], c = ids[ix ? ix.getX(t + 2) : t + 2];
    if (a !== b && b !== c && a !== c) tri.push(a, b, c);
  }
  if (!tri.length || tri.length >= cnt * 0.8) return null; // 省不了多少，不做
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3));
  if (na) out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  if (ua) out.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  out.setIndex(new THREE.BufferAttribute(new Uint16Array(tri), 1));
  if (!na) out.computeVertexNormals();
  out.computeBoundingSphere(); out.computeBoundingBox();
  return out;
}

type Pair = { near: THREE.InstancedMesh; far: THREE.InstancedMesh; mats: Float32Array; cols: Float32Array | null; pos: Float32Array; total: number };

/** 给场景里所有实例化的树做远看版，返回每帧调用的 update(camera) */
export function createFarTrees(scene: THREE.Scene, skip: (o: THREE.InstancedMesh) => boolean) {
  const list: THREE.InstancedMesh[] = [];
  scene.traverse((o) => { const m = o as THREE.InstancedMesh; if (m.isInstancedMesh && !skip(m)) list.push(m); });
  const pairs: Pair[] = []; const geoCache = new Map<THREE.BufferGeometry, THREE.BufferGeometry | null>();
  let before = 0, after = 0;
  for (const m of list) {
    const g = m.geometry as THREE.BufferGeometry, tri = (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    if (tri < 100 || m.count < 4 || !m.parent) continue;
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material & { alphaTest?: number };
    if (!geoCache.has(g)) geoCache.set(g, (mat.alphaTest ?? 0) > 0 ? farLeaves(g) : farSolid(g));
    const fg = geoCache.get(g); if (!fg) continue;
    const total = m.count, mats = new Float32Array(m.instanceMatrix.array as Float32Array), cols = m.instanceColor ? new Float32Array(m.instanceColor.array as Float32Array) : null;
    const pos = new Float32Array(total * 3); for (let i = 0; i < total; i++) { pos[3 * i] = mats[16 * i + 12]; pos[3 * i + 1] = mats[16 * i + 13]; pos[3 * i + 2] = mats[16 * i + 14]; }
    const far = new THREE.InstancedMesh(fg, m.material, total);
    far.name = (m.name || '树') + '·远看版'; far.castShadow = m.castShadow; far.receiveShadow = m.receiveShadow; far.layers.mask = m.layers.mask;
    far.position.copy(m.position); far.quaternion.copy(m.quaternion); far.scale.copy(m.scale); far.raycast = () => {};
    if (cols) far.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cols.length), 3);
    m.parent.add(far);
    const ftri = (fg.index ? fg.index.count : fg.getAttribute('position').count) / 3;
    before += tri * total; after += ftri * total;
    pairs.push({ near: m, far, mats, cols, pos, total });
  }
  const last = new THREE.Vector3(Infinity, 0, 0), cam = new THREE.Vector3(), w = new THREE.Vector3();
  const assign = () => {
    for (const p of pairs) {
      const nm = p.near.instanceMatrix.array as Float32Array, fm = p.far.instanceMatrix.array as Float32Array;
      const nc = p.near.instanceColor?.array as Float32Array | undefined, fc = p.far.instanceColor?.array as Float32Array | undefined;
      p.near.updateMatrixWorld(); let a = 0, b = 0;
      for (let i = 0; i < p.total; i++) {
        w.set(p.pos[3 * i], p.pos[3 * i + 1], p.pos[3 * i + 2]).applyMatrix4(p.near.matrixWorld);
        const isNear = w.distanceTo(cam) < NEAR;
        if (isNear) { nm.set(p.mats.subarray(16 * i, 16 * i + 16), 16 * a); if (nc && p.cols) nc.set(p.cols.subarray(3 * i, 3 * i + 3), 3 * a); a++; }
        else { fm.set(p.mats.subarray(16 * i, 16 * i + 16), 16 * b); if (fc && p.cols) fc.set(p.cols.subarray(3 * i, 3 * i + 3), 3 * b); b++; }
      }
      p.near.count = a; p.far.count = b; p.near.visible = a > 0; p.far.visible = b > 0;
      p.near.instanceMatrix.needsUpdate = true; p.far.instanceMatrix.needsUpdate = true;
      if (p.near.instanceColor) p.near.instanceColor.needsUpdate = true; if (p.far.instanceColor) p.far.instanceColor.needsUpdate = true;
      if (a) p.near.computeBoundingSphere(); if (b) p.far.computeBoundingSphere();
    }
  };
  const update = (camera: THREE.Camera) => {
    camera.getWorldPosition(cam);
    if (cam.distanceTo(last) < STEP) return;
    last.copy(cam); assign();
  };
  const stat = { 块: pairs.length, 棵: pairs.reduce((s, p) => s + p.total, 0), 原来万三角形: Math.round(before / 1e4), 全用远看版万三角形: Math.round(after / 1e4) };
  return { update, stat };
}
