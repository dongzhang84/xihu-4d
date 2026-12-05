import * as THREE from 'three';

/**
 * 叠面检查（踩坑清单 Z01），设计页用。算法和 main.ts 的 `__xihu.coplanar` 一样，抽出来给设计页复用（2026-12-04 刘庄、灵隐寺）。
 * 找"在同一平面上、又互相盖住一块"的两个三角形（来自不同的网格）：
 *  - 三角形按平面（法线 1/60、到原点距离 1 厘米量化）分桶；
 *  - 同桶里两两投到平面上，各往里收 1 厘米后还重叠就算一对；
 *  - 背对背贴着、两面都单面的不算（看不见、不会闪）；透明、alphaTest 的（树叶、标签）不查。
 * 返回按"组"汇总：组 = root 下面第一层子物体（名字），也可以用 `depth` 指定按第几层分组。
 */
export interface CoplanarHit { group: string; pairs: number; where: number[]; detail: string[] }

export function coplanarCheck(root: THREE.Object3D, opt: { skip?: (o: THREE.Object3D) => boolean; byGroup?: boolean } = {}): CoplanarHit[] {
  root.updateWorldMatrix(true, true);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), e1 = new THREE.Vector3();
  type Tri = { p: THREE.Vector3[]; id: number; n: THREE.Vector3; n0: THREE.Vector3; ds: boolean; m: string; g: string };
  const buckets = new Map<string, Tri[]>();
  let id = 0;
  const groupOf = (o: THREE.Object3D): string => { let q: THREE.Object3D | null = o; while (q && q.parent && q.parent !== root) q = q.parent; return (q && q.name) || '(未命名)'; };
  const nameOf = (o: THREE.Object3D): string => o.name || (o.parent && o.parent.name) || '?';
  const O = new THREE.Box3().setFromObject(root).getCenter(new THREE.Vector3());
  root.traverse((q) => {
    if (!(q instanceof THREE.Mesh) || q instanceof THREE.InstancedMesh) return;
    let v: THREE.Object3D | null = q; while (v) { if (!v.visible) return; if (opt.skip && opt.skip(v)) return; v = v.parent; }
    const mats = Array.isArray(q.material) ? q.material : [q.material];
    const geo = q.geometry as THREE.BufferGeometry, pos = geo.getAttribute('position'), idx = geo.getIndex();
    if (!pos) return;
    const groups = geo.groups.length && Array.isArray(q.material) ? geo.groups : [{ start: 0, count: idx ? idx.count : pos.count, materialIndex: 0 }];
    for (const gr of groups) {
      const mat = mats[gr.materialIndex ?? 0] as THREE.MeshStandardMaterial;
      if (!mat || mat.transparent || (mat.alphaTest ?? 0) > 0) continue;
      const mname = (mat.color ? '#' + mat.color.getHexString() : mat.type) + (mat.map ? '+tex' : '');
      const end = Math.min(gr.start + gr.count, idx ? idx.count : pos.count);
      for (let t = gr.start; t + 2 < end; t += 3) {
        const i0 = idx ? idx.getX(t) : t, i1 = idx ? idx.getX(t + 1) : t + 1, i2 = idx ? idx.getX(t + 2) : t + 2;
        a.fromBufferAttribute(pos, i0).applyMatrix4(q.matrixWorld); b.fromBufferAttribute(pos, i1).applyMatrix4(q.matrixWorld); c.fromBufferAttribute(pos, i2).applyMatrix4(q.matrixWorld);
        n.subVectors(b, a).cross(e1.subVectors(c, a));
        if (n.length() / 2 < 1e-4) continue;
        n.normalize();
        const lead = Math.abs(n.x) > 1e-6 ? n.x : Math.abs(n.y) > 1e-6 ? n.y : n.z, sgn = lead < 0 ? -1 : 1;
        const nn = n.clone().multiplyScalar(sgn), d = nn.dot(e1.subVectors(a, O));
        const key = `${Math.round(nn.x * 60)},${Math.round(nn.y * 60)},${Math.round(nn.z * 60)}|${Math.round(d * 20)}`; /* 平面距离按 5 厘米分桶、离局部原点算（世界坐标离原点几公里，法线一点误差 d 就差几米，2026-12-04 刘庄查出误报） */
        (buckets.get(key) ?? buckets.set(key, []).get(key)!).push({ n0: n.clone(), ds: mat.side === THREE.DoubleSide, p: [a.clone(), b.clone(), c.clone()], id, n: nn, m: `${nameOf(q)}${mname}`, g: groupOf(q) });
      }
    }
    id++;
  });
  const hits = new Map<string, CoplanarHit>();
  let hiddenDown = 0;
  const bbOf = (t: Tri) => [Math.min(t.p[0].x, t.p[1].x, t.p[2].x), Math.max(t.p[0].x, t.p[1].x, t.p[2].x), Math.min(t.p[0].y, t.p[1].y, t.p[2].y), Math.max(t.p[0].y, t.p[1].y, t.p[2].y), Math.min(t.p[0].z, t.p[1].z, t.p[2].z), Math.max(t.p[0].z, t.p[1].z, t.p[2].z)];
  for (const [key, own] of buckets) {
    const [nk, dk] = key.split('|'), next = buckets.get(`${nk}|${+dk + 1}`) ?? [];
    const list = [...own, ...next];
    if (list.length < 2 || new Set(list.map((t) => t.id)).size < 2) continue;
    const bb = list.map(bbOf);
    for (let i = 0; i < own.length; i++) for (let j = i + 1; j < list.length; j++) {
      const A = list[i], B = list[j];
      if (A.id === B.id) continue;
      // 真的同平面：法线夹角 < 1°，B 的三个顶点离 A 的平面都 < 6 毫米
      if (A.n.dot(B.n) < 0.99985 || B.p.some((q) => Math.abs(e1.subVectors(q, A.p[0]).dot(A.n)) > 0.006)) continue;
      const ba = bb[i], bq = bb[j]; /* 包围盒不相交的先排除（不限桶大小：大片地面和贴地铺装同高也要查到） */
      if (ba[1] < bq[0] || bq[1] < ba[0] || ba[3] < bq[2] - 0.02 || bq[3] < ba[2] - 0.02 || ba[5] < bq[4] || bq[5] < ba[4]) continue;
      if (A.n0.dot(B.n0) < 0 && !A.ds && !B.ds) continue;
      const nn = A.n, u = Math.abs(nn.y) < 0.9 ? new THREE.Vector3(0, 1, 0).cross(nn).normalize() : new THREE.Vector3(1, 0, 0).cross(nn).normalize(), v = nn.clone().cross(u);
      const P = (t: Tri) => { const cx = (t.p[0].dot(u) + t.p[1].dot(u) + t.p[2].dot(u)) / 3, cy = (t.p[0].dot(v) + t.p[1].dot(v) + t.p[2].dot(v)) / 3; return t.p.map((q) => { const px = q.dot(u), py = q.dot(v), L = Math.hypot(px - cx, py - cy) || 1; const k = Math.max(0, L - 0.01) / L; return [cx + (px - cx) * k, cy + (py - cy) * k]; }); };
      const ta = P(A), tb = P(B);
      let sep = false;
      for (const tri of [ta, tb]) for (let e = 0; e < 3 && !sep; e++) {
        const [x0, y0] = tri[e], [x1, y1] = tri[(e + 1) % 3], ax = -(y1 - y0), ay = x1 - x0;
        const pa = ta.map(([px, py]) => px * ax + py * ay), pb = tb.map(([px, py]) => px * ax + py * ay);
        if (Math.max(...pa) <= Math.min(...pb) + 1e-6 || Math.max(...pb) <= Math.min(...pa) + 1e-6) sep = true;
      }
      if (sep) continue;
      if (A.n0.y < -0.95 && B.n0.y < -0.95) { hiddenDown++; continue; } // 两个都朝下的底面（房子墙脚、柱脚压在台明上）：看不见，单独计数
      const g = opt.byGroup === false ? '全部' : A.g === B.g ? A.g : `${A.g} × ${B.g}`;
      const h = hits.get(g) ?? hits.set(g, { group: g, pairs: 0, where: [], detail: [] }).get(g)!;
      h.pairs++;
      if (!h.where.length) h.where = [+A.p[0].x.toFixed(2), +A.p[0].y.toFixed(2), +A.p[0].z.toFixed(2)];
      const k2 = `${A.m} × ${B.m} n=${A.n.x.toFixed(1)},${A.n.y.toFixed(1)},${A.n.z.toFixed(1)} @${A.p.map((q) => q.toArray().map((v) => v.toFixed(2)).join(',')).join(' ')} | ${B.p.map((q) => q.toArray().map((v) => v.toFixed(2)).join(',')).join(' ')}`;
      if (!h.detail.includes(k2) && h.detail.length < ((window as unknown as { __coplanarMax?: number }).__coplanarMax ?? 30)) h.detail.push(k2);
    }
  }
  const out = [...hits.values()].sort((p, q) => q.pairs - p.pairs);
  (out as unknown as { hiddenDown: number }).hiddenDown = hiddenDown;
  return out;
}

/** 设计页挂到 window.__coplanar()：不给参数查整个 root；返回 { total, hits } */
export function installCoplanar(root: THREE.Object3D, skip?: (o: THREE.Object3D) => boolean): void {
  (window as unknown as { __coplanar: () => { total: number; hiddenDown: number; hits: CoplanarHit[] } }).__coplanar = () => {
    const hits = coplanarCheck(root, { skip });
    return { total: hits.reduce((s, h) => s + h.pairs, 0), hiddenDown: (hits as unknown as { hiddenDown: number }).hiddenDown, hits };
  };
}
