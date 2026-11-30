import * as THREE from 'three';

export interface CausewayTextures {
  grass: THREE.Texture;
  dirt: THREE.Texture;
  revetment: THREE.Texture;
  revetmentNormal: THREE.Texture;
  slab: THREE.Texture;
}

export interface CausewayOptions {
  /** 中线（本地坐标 [x, z]） */
  line: [number, number][];
  topWidth: number;
  bottomWidth: number;
  /** 堤面离水面的高度 */
  height: number;
  /** 这些区间（沿中线的距离）不铺堤身：桥的拱洞 */
  gaps: [number, number][];
  /** 进桥的地方堤身收窄到这个半宽，藏进桥身里（桥面半宽略小一点） */
  bridgeHalfWidth?: number;
  /** 收窄段的长度 */
  taper?: number;
  tex: CausewayTextures;
}

/**
 * 白堤（1910 年代）：窄土堤。横断面从外到里：
 * 块石护坡 → 堤面两侧的草 → 中间踩出来的土路 → 正中一条石板路。
 */
export function createCauseway(o: CausewayOptions): THREE.Group {
  const group = new THREE.Group();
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
  const runs: typeof pts[] = [];
  let cur: typeof pts = [];
  for (const q of pts) {
    if (inGap(q.s)) {
      if (cur.length > 1) runs.push(cur);
      cur = [];
    } else cur.push(q);
  }
  if (cur.length > 1) runs.push(cur);

  const std = (p: THREE.MeshStandardMaterialParameters) =>
    new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, side: THREE.DoubleSide, ...p });
  const revetMat = std({ map: o.tex.revetment, normalMap: o.tex.revetmentNormal, color: '#b9b4a8' });
  const grassMat = std({ map: o.tex.grass });
  const dirtMat = std({ map: o.tex.dirt, color: '#a89a82' });
  const slabMat = std({ map: o.tex.slab, roughness: 0.85 });

  const H = o.height;
  const bh = o.bridgeHalfWidth ?? 2.8, taper = o.taper ?? 10;
  // 离最近的桥洞多远：越近堤身越窄，到洞口正好藏进桥身
  const shrink = (d: number) => {
    let near = Infinity;
    for (const [a, b] of o.gaps) near = Math.min(near, Math.abs(d - a), Math.abs(d - b));
    const t = Math.min(1, near / taper);
    return t * t * (3 - 2 * t);
  };
  for (const run of runs) {
    const line = run.map((q) => q.p);
    const dist = run.map((q) => q.s);
    const w = dist.map(shrink);
    const tw = (i: number) => bh + (o.topWidth / 2 - bh) * w[i];
    const bw = (i: number) => bh + 0.2 + (o.bottomWidth / 2 - bh - 0.2) * w[i];
    const worn = (i: number) => Math.min(1.6, tw(i) - 0.3);
    // 护坡（两侧斜面），v 方向用斜面上的长度
    group.add(new THREE.Mesh(loft(line, dist, (i) => [[-bw(i), -1.5], [-tw(i), H]]), revetMat));
    group.add(new THREE.Mesh(loft(line, dist, (i) => [[tw(i), H], [bw(i), -1.5]]), revetMat));
    // 堤面
    group.add(new THREE.Mesh(loft(line, dist, (i) => [[-tw(i), H], [-worn(i), H]]), grassMat));
    group.add(new THREE.Mesh(loft(line, dist, (i) => [[worn(i), H], [tw(i), H]]), grassMat));
    group.add(new THREE.Mesh(loft(line, dist, (i) => [[-worn(i), H + 0.01], [worn(i), H + 0.01]]), dirtMat));
    group.add(new THREE.Mesh(loft(line, dist, () => [[-0.3, H + 0.04], [0.3, H + 0.04]], -0.3), slabMat));
  }
  return group;
}

/**
 * 沿折线放样一条断面（[横向偏移, 高度]，从左到右），断面可以逐点变化。
 * UV 以米为单位：u = 横向（或斜面）位置，v = 沿中线的距离。uOrigin 让石板贴图从路的左边缘开始。
 */
function loft(
  line: THREE.Vector2[],
  dist: number[],
  profileAt: (i: number) => [number, number][],
  uOrigin = 0,
): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const m = profileAt(0).length;
  for (let i = 0; i < line.length; i++) {
    const profile = profileAt(i);
    // 断面上的累计长度
    const along = [0];
    for (let k = 1; k < m; k++) {
      along.push(along[k - 1] + Math.hypot(profile[k][0] - profile[k - 1][0], profile[k][1] - profile[k - 1][1]));
    }
    const prev = line[Math.max(i - 1, 0)], next = line[Math.min(i + 1, line.length - 1)];
    const dir = next.clone().sub(prev).normalize();
    const right = new THREE.Vector2(-dir.y, dir.x);
    profile.forEach(([off, y], k) => {
      pos.push(line[i].x + right.x * off, y, line[i].y + right.y * off);
      uv.push(profile[0][0] - uOrigin + along[k], dist[i]);
    });
    if (i > 0) {
      for (let k = 0; k < m - 1; k++) {
        const a = (i - 1) * m + k, b = a + 1, c = i * m + k, d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}
