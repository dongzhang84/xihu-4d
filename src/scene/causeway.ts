import * as THREE from 'three';

export interface CausewayOptions {
  /** 中线（本地坐标 [x, z]） */
  line: [number, number][];
  topWidth: number;
  bottomWidth: number;
  /** 堤面离水面的高度 */
  height: number;
  /** 这些区间（沿中线的距离）不铺堤身，留给桥 */
  gaps: [number, number][];
}

/**
 * 白堤：沿中线放样一个梯形断面的堤身，堤面土色，正中一条石板路。
 */
export function createCauseway(o: CausewayOptions): THREE.Group {
  const group = new THREE.Group();
  // 沿中线按 2 米重采样，记录累计距离
  const pts: { p: THREE.Vector2; s: number }[] = [];
  let s = 0;
  for (let i = 0; i < o.line.length - 1; i++) {
    const a = new THREE.Vector2(...o.line[i]);
    const b = new THREE.Vector2(...o.line[i + 1]);
    const len = a.distanceTo(b);
    const n = Math.max(1, Math.ceil(len / 2));
    for (let k = 0; k < n; k++) pts.push({ p: a.clone().lerp(b, k / n), s: s + (len * k) / n });
    s += len;
  }
  pts.push({ p: new THREE.Vector2(...o.line[o.line.length - 1]), s });

  const inGap = (d: number) => o.gaps.some(([a, b]) => d > a && d < b);
  // 断开成若干段
  const runs: typeof pts[] = [];
  let cur: typeof pts = [];
  for (const q of pts) {
    if (inGap(q.s)) {
      if (cur.length > 1) runs.push(cur);
      cur = [];
    } else cur.push(q);
  }
  if (cur.length > 1) runs.push(cur);

  const bodyMat = new THREE.MeshStandardMaterial({ roughness: 0.92, color: '#7c7560', side: THREE.DoubleSide });
  const pathMat = new THREE.MeshStandardMaterial({ roughness: 0.92, color: '#a8a59a', side: THREE.DoubleSide });
  for (const run of runs) {
    group.add(new THREE.Mesh(loft(run.map((q) => q.p), [
      [-o.bottomWidth / 2, -1.5], [-o.topWidth / 2, o.height], [o.topWidth / 2, o.height], [o.bottomWidth / 2, -1.5],
    ]), bodyMat));
    group.add(new THREE.Mesh(loft(run.map((q) => q.p), [[-0.3, o.height + 0.03], [0.3, o.height + 0.03]]), pathMat));
  }
  return group;
}

/** 沿折线放样一个横断面（[横向偏移, 高度]，从左到右），返回三角网 */
function loft(line: THREE.Vector2[], profile: [number, number][]): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const m = profile.length;
  for (let i = 0; i < line.length; i++) {
    const prev = line[Math.max(i - 1, 0)], next = line[Math.min(i + 1, line.length - 1)];
    const dir = next.clone().sub(prev).normalize();
    const right = new THREE.Vector2(-dir.y, dir.x); // xz 平面里朝右（x 东 z 南）
    for (const [off, y] of profile) {
      pos.push(line[i].x + right.x * off, y, line[i].y + right.y * off);
    }
    if (i > 0) {
      for (let k = 0; k < m - 1; k++) {
        const a = (i - 1) * m + k, b = a + 1, c = i * m + k, d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}
