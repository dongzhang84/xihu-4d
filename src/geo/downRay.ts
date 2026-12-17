import * as THREE from 'three';

/**
 * 竖直往下打射线的加速索引（2026-12-06，docs/performance/性能诊断和优化-2026-12-06.md 第 10 节第 1 步）。
 *
 * 原来几处生成时用 `Raycaster.intersectObject` 往下打射线量地面高度，three.js 每条射线把整块网格的三角形逐个试一遍
 * （灵隐到韬光接路、湖滨公园路边地面带、铁路桥找水面，开局合计约 9 秒）。这里先把三角形按世界坐标的平面格子分桶，
 * 射线只试所在格子里的三角形。
 *
 * 结果和 three.js 逐位相同：
 * - 包围球、包围盒的提前排除，世界 → 本地的射线变换，`Ray.intersectTriangle`（含正反面剔除）、交点回到世界、距离，都照 `Mesh.raycast` 原样做，用同样的 three.js 函数；
 * - 每个三角形按世界坐标的平面外接框（四周各放宽 1 厘米）进桶，桶里是“可能被打到”的超集，多试的三角形照样判，不会多出、漏掉交点；
 * - 同一个格子里按三角形原来的顺序试，最近的交点取“距离严格更小”，和 three.js 稳定排序后取第一个相同。
 * 只支持普通网格、单一材质、没有变形目标；不满足的退回 three.js 原来的射线（`fallback`）。
 * 网格的 matrixWorld 在第一次查询时取，之后不要再动它（原来的用法也都是生成时一口气查完）。
 */
export type DownHit = { y: number; point: THREE.Vector3; distance: number; face: { a: number; b: number; c: number } };

export function downRayIndex(mesh: THREE.Mesh, cell = 8) {
  const geo = mesh.geometry as THREE.BufferGeometry, mat = mesh.material as THREE.Material;
  const pos = geo.getAttribute('position') as THREE.BufferAttribute, index = geo.index;
  const fallback = Array.isArray(mesh.material) || (mesh as THREE.Object3D as THREE.InstancedMesh).isInstancedMesh || Object.keys(geo.morphAttributes).length > 0 || !pos;
  const rc = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), from = new THREE.Vector3();
  let built = false, x0 = 0, z0 = 0, nx = 0, nz = 0;
  let starts: Int32Array, tris: Int32Array; // 每格三角形编号（按原顺序）：tris[starts[k] .. starts[k+1])
  let triA: Int32Array, triB: Int32Array, triC: Int32Array;
  const sphere = new THREE.Sphere(), inv = new THREE.Matrix4(), rayL = new THREE.Ray(), rayN = new THREE.Ray(), hitAt = new THREE.Vector3();
  const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3(), pt = new THREE.Vector3(), ptW = new THREE.Vector3();
  const build = () => {
    built = true;
    const mw = mesh.matrixWorld;
    let start: number, end: number;
    if (index) { start = Math.max(0, geo.drawRange.start); end = Math.min(index.count, geo.drawRange.start + geo.drawRange.count); }
    else { start = Math.max(0, geo.drawRange.start); end = Math.min(pos.count, geo.drawRange.start + geo.drawRange.count); }
    const n = Math.max(0, Math.ceil((end - start) / 3));
    triA = new Int32Array(n); triB = new Int32Array(n); triC = new Int32Array(n);
    const bx0 = new Float64Array(n), bx1 = new Float64Array(n), bz0 = new Float64Array(n), bz1 = new Float64Array(n);
    let X0 = Infinity, X1 = -Infinity, Z0 = Infinity, Z1 = -Infinity, t = 0;
    for (let i = start; i < end; i += 3, t++) { // 同 three.js：i < end，读 i、i+1、i+2
      const a = index ? index.getX(i) : i, b = index ? index.getX(i + 1) : i + 1, c = index ? index.getX(i + 2) : i + 2;
      triA[t] = a; triB[t] = b; triC[t] = c;
      let lx = Infinity, hx = -Infinity, lz = Infinity, hz = -Infinity;
      for (const k of [a, b, c]) { pt.fromBufferAttribute(pos, k).applyMatrix4(mw); lx = Math.min(lx, pt.x); hx = Math.max(hx, pt.x); lz = Math.min(lz, pt.z); hz = Math.max(hz, pt.z); }
      bx0[t] = lx - 0.01; bx1[t] = hx + 0.01; bz0[t] = lz - 0.01; bz1[t] = hz + 0.01;
      X0 = Math.min(X0, bx0[t]); X1 = Math.max(X1, bx1[t]); Z0 = Math.min(Z0, bz0[t]); Z1 = Math.max(Z1, bz1[t]);
    }
    if (!n || !Number.isFinite(X0)) { starts = new Int32Array(1); tris = new Int32Array(0); nx = nz = 0; return; }
    x0 = X0; z0 = Z0; nx = Math.max(1, Math.ceil((X1 - X0) / cell)); nz = Math.max(1, Math.ceil((Z1 - Z0) / cell));
    const cnt = new Int32Array(nx * nz + 1);
    const span = (t2: number, f: (k: number) => void) => {
      const i0 = Math.max(0, Math.floor((bx0[t2] - x0) / cell)), i1 = Math.min(nx - 1, Math.floor((bx1[t2] - x0) / cell));
      const j0 = Math.max(0, Math.floor((bz0[t2] - z0) / cell)), j1 = Math.min(nz - 1, Math.floor((bz1[t2] - z0) / cell));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(j * nx + i);
    };
    for (let k = 0; k < n; k++) span(k, (c) => cnt[c + 1]++);
    for (let c = 0; c < nx * nz; c++) cnt[c + 1] += cnt[c];
    starts = cnt.slice(); tris = new Int32Array(cnt[nx * nz]);
    const fill = cnt.slice();
    for (let k = 0; k < n; k++) span(k, (c) => { tris[fill[c]++] = k; }); // k 从小到大，每格里保持原顺序
  };

  /** 从 (x, y0, z) 竖直往下打，返回所有交点（顺序同 three.js：按距离从近到远，距离相同按三角形原顺序） */
  const all = (x: number, z: number, y0: number, layers?: THREE.Layers): DownHit[] => {
    if (fallback) {
      from.set(x, y0, z); rc.set(from, down); if (layers) rc.layers.mask = layers.mask; else rc.layers.set(0);
      return rc.intersectObject(mesh, false).map((h) => ({ y: h.point.y, point: h.point, distance: h.distance, face: h.face! }));
    }
    if (!mesh.layers.test(layers ?? new THREE.Layers())) return [];
    if (!built) build();
    from.set(x, y0, z); rc.set(from, down);
    // 照 Mesh.raycast：包围球（世界）、包围盒（本地）排除
    if (geo.boundingSphere === null) geo.computeBoundingSphere();
    sphere.copy(geo.boundingSphere!).applyMatrix4(mesh.matrixWorld);
    rayN.copy(rc.ray).recast(rc.near);
    if (sphere.containsPoint(rayN.origin) === false) {
      if (rayN.intersectSphere(sphere, hitAt) === null) return [];
      if (rayN.origin.distanceToSquared(hitAt) > (rc.far - rc.near) ** 2) return [];
    }
    inv.copy(mesh.matrixWorld).invert();
    rayL.copy(rc.ray).applyMatrix4(inv);
    if (geo.boundingBox !== null && rayL.intersectsBox(geo.boundingBox) === false) return [];
    const i = Math.floor((x - x0) / cell), j = Math.floor((z - z0) / cell);
    if (i < 0 || j < 0 || i >= nx || j >= nz) return [];
    const c = j * nx + i, out: DownHit[] = [];
    for (let q = starts[c]; q < starts[c + 1]; q++) {
      const t = tris[q], a = triA[t], b = triB[t], cc = triC[t];
      vA.fromBufferAttribute(pos, a); vB.fromBufferAttribute(pos, b); vC.fromBufferAttribute(pos, cc);
      const hit = mat.side === THREE.BackSide ? rayL.intersectTriangle(vC, vB, vA, true, pt) : rayL.intersectTriangle(vA, vB, vC, mat.side === THREE.FrontSide, pt);
      if (hit === null) continue;
      ptW.copy(pt).applyMatrix4(mesh.matrixWorld);
      const distance = rc.ray.origin.distanceTo(ptW);
      if (distance < rc.near || distance > rc.far) continue;
      out.push({ y: ptW.y, point: ptW.clone(), distance, face: { a, b, c: cc } });
    }
    out.sort((p, q) => p.distance - q.distance); // 稳定排序，同 three.js
    return out;
  };
  /** 最近的一个交点（同 `intersectObject(mesh, false)[0]`），没打到返回 undefined */
  const first = (x: number, z: number, y0: number, layers?: THREE.Layers): DownHit | undefined => all(x, z, y0, layers)[0];
  return { all, first, fallback };
}
