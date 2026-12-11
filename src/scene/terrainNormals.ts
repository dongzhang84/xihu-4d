import * as THREE from 'three';

/**
 * 主地形法线只重算改动过的地方（2026-12-04 加载第二轮）。
 *
 * 原来每个景点改完主地形（压平、削低、压到局部地面下面）都调一次 `computeVertexNormals()`，整张 881×881 的地形重算一遍，
 * 开局十几次，合计 1 秒多。`recomputeTerrainNormals(geo)` 的结果和整张重算逐位相同，只是只算需要算的顶点：
 * - 上次重算以后位置变了的顶点：它四周四个格子的所有角点都要重算（这些格子的三角形变了）；
 * - 上次重算以后法线被别处手动改过的顶点（例如局部地面接缝"恢复原法线"）：整张重算会把它冲掉，这里也照样重算。
 * 其余顶点的法线本来就等于按当前位置算出来的值，不用动。
 *
 * 逐位相同的做法：照 three.js `computeVertexNormals` 的算法和顺序——要重算的顶点先清零，按三角形在索引里的顺序
 * 一个个累加（同样用 Vector3、同样读写 Float32 数组），最后逐个 normalize。每个顶点累加的三角形和顺序都和整张算时一样。
 * 依赖地形网格的索引排法（terrain.ts：格子按行排，每格两个三角形 a,d,b / b,d,e）；`trackTerrainNormals` 时核对，不对就退回整张重算。
 */
type Track = { nx: number; nz: number; pos: Float32Array; nrm: Float32Array };
const tracked = new WeakMap<THREE.BufferGeometry, Track>();

/** 地形刚建好、法线刚整张算过时登记（terrain.ts 调） */
export function trackTerrainNormals(geo: THREE.BufferGeometry, nx: number, nz: number): void {
  const idx = geo.index?.array, pa = geo.getAttribute('position'), na = geo.getAttribute('normal');
  if (!idx || !pa || !na || pa.count !== nx * nz || idx.length !== (nx - 1) * (nz - 1) * 6) return;
  // 抽查索引排法（第一格、最后一格）
  const ok = (i: number, j: number) => { const t = (j * (nx - 1) + i) * 6, a = j * nx + i, b = a + 1, d = a + nx, e = d + 1; return idx[t] === a && idx[t + 1] === d && idx[t + 2] === b && idx[t + 3] === b && idx[t + 4] === d && idx[t + 5] === e; };
  if (!ok(0, 0) || !ok(nx - 2, nz - 2)) return;
  tracked.set(geo, { nx, nz, pos: new Float32Array(pa.array as Float32Array), nrm: new Float32Array(na.array as Float32Array) });
}

/** 全部出齐以后不再改地形：放掉底本（两份 881×881×3 的数组，约 19 MB），之后再调 recomputeTerrainNormals 就整张重算（2026-12-09 手机第 2 步） */
export function untrackTerrainNormals(geo: THREE.BufferGeometry): void { tracked.delete(geo); }

const pA = new THREE.Vector3(), pB = new THREE.Vector3(), pC = new THREE.Vector3(), cb = new THREE.Vector3(), ab = new THREE.Vector3(), nV = new THREE.Vector3();

/** 代替 `geo.computeVertexNormals()`：登记过的主地形只重算改动处（结果逐位相同），别的几何体照旧整张算 */
export function recomputeTerrainNormals(geo: THREE.BufferGeometry): void {
  const T = tracked.get(geo);
  const pa = geo.getAttribute('position') as THREE.BufferAttribute, na = geo.getAttribute('normal') as THREE.BufferAttribute | undefined;
  if (!T || !na || pa.array.length !== T.pos.length || na.array.length !== T.nrm.length || !geo.index) { geo.computeVertexNormals(); if (T) tracked.delete(geo); return; }
  const { nx, nz } = T, pos = pa.array as Float32Array, nrm = na.array as Float32Array, idx = geo.index.array;
  const n = nx * nz, CX = nx - 1;
  const dirty = new Uint8Array(n), cell = new Uint8Array(CX * (nz - 1));
  const markCellsAround = (k: number) => {
    const i = k % nx, j = (k - i) / nx;
    for (let cj = j - 1; cj <= j; cj++) for (let ci = i - 1; ci <= i; ci++) {
      if (ci < 0 || cj < 0 || ci >= CX || cj >= nz - 1) continue;
      const a = cj * nx + ci; dirty[a] = dirty[a + 1] = dirty[a + nx] = dirty[a + nx + 1] = 1;
    }
  };
  let any = false, lo = n, hi = -1;
  // 按位比（12-10 加载停顿：按浮点比慢一些）。按位不同而数值相同的只有 +0/-0，多算几个点结果照样逐位相同
  const pI = new Int32Array(pos.buffer, pos.byteOffset, pos.length), tpI = new Int32Array(T.pos.buffer, T.pos.byteOffset, T.pos.length);
  const nI = new Int32Array(nrm.buffer, nrm.byteOffset, nrm.length), tnI = new Int32Array(T.nrm.buffer, T.nrm.byteOffset, T.nrm.length);
  for (let k = 0, q = 0; k < n; k++, q += 3) {
    if (pI[q] !== tpI[q] || pI[q + 1] !== tpI[q + 1] || pI[q + 2] !== tpI[q + 2]) { markCellsAround(k); any = true; if (k < lo) lo = k; hi = k; }
    else if (nI[q] !== tnI[q] || nI[q + 1] !== tnI[q + 1] || nI[q + 2] !== tnI[q + 2]) { dirty[k] = 1; any = true; if (k < lo) lo = k; hi = k; }
  }
  if (!any) { na.needsUpdate = true; return; }
  // 要累加的格子：任一角点要重算的格子
  for (let cj = 0; cj < nz - 1; cj++) for (let ci = 0; ci < CX; ci++) { const a = cj * nx + ci; if (dirty[a] || dirty[a + 1] || dirty[a + nx] || dirty[a + nx + 1]) cell[cj * CX + ci] = 1; }
  for (let k = 0; k < n; k++) if (dirty[k]) na.setXYZ(k, 0, 0, 0);
  for (let c = 0; c < cell.length; c++) {
    if (!cell[c]) continue;
    for (let t = c * 6; t < c * 6 + 6; t += 3) {
      const vA = idx[t], vB = idx[t + 1], vC = idx[t + 2];
      pA.fromBufferAttribute(pa, vA); pB.fromBufferAttribute(pa, vB); pC.fromBufferAttribute(pa, vC);
      cb.subVectors(pC, pB); ab.subVectors(pA, pB); cb.cross(ab);
      for (const v of [vA, vB, vC]) if (dirty[v]) { nV.fromBufferAttribute(na, v); nV.add(cb); na.setXYZ(v, nV.x, nV.y, nV.z); }
    }
  }
  for (let k = 0; k < n; k++) if (dirty[k]) { nV.fromBufferAttribute(na, k); nV.normalize(); na.setXYZ(k, nV.x, nV.y, nV.z); }
  na.needsUpdate = true;
  // 底本只更新动过的那几行（12-10：原来两份 9 MB 整张拷）。改动的顶点在 lo–hi 之间，重算的法线在它们上下左右一格以内，外扩一行
  const a = Math.max(0, lo - nx - 1) * 3, b = Math.min(n, hi + nx + 2) * 3;
  T.pos.set(pos.subarray(a, b), a); T.nrm.set(nrm.subarray(a, b), a);
}
