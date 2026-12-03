import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * 构件库：石板平桥 / 曲桥（2026-12-02 入库）。九曲桥、岛上的小平桥都用它。
 *
 * 形制（1905–1927 年老照片：布里斯托 GJ01-058、DC-s07，二我轩 1911《三潭印月》，《亜東印画輯》1926–1927）：
 * - 贴水的低平桥，桥面离水面半米多；条石桥面（石板一跨一跨搭在石墩上）；
 * - 石墩：每隔两三米一排，方石柱立在水里，柱顶一道石横梁托桥面；
 * - 栏杆：九曲桥 1905–1927 照片是木的（方木望柱 + 两道横木）；二我轩 1911 南曲桥按用户读图是石栏（方望柱 + 两道横栏），两种都有（`rail`）；
 * - 曲桥：中线是折线，转角处桥面按斜接拼，不重叠（叠面会闪，踩坑清单 Z01）。
 *
 * 输入的折线是本组的局部坐标 [x, z]；组的原点在湖面高度。
 */
export interface FlatBridgeParams {
  /** 中线折线（本地坐标，米） */
  path: [number, number][];
  /** 桥面宽 */
  width?: number;
  /** 桥面顶离湖面高 */
  deckY?: number;
  /** 石墩间距 */
  span?: number;
  /** 栏杆：'wood' 木栏杆（默认）；'stone' 石栏（方望柱 + 两道横栏，用桥墩的石材）；'none' 不要 */
  rail?: 'wood' | 'stone' | 'none';
  /** 栏杆高 */
  railHeight?: number;
  /** 两头不装栏杆的长度（上下桥口） */
  openEnds?: number;
  /** 这些区间（沿中线距离）不装栏杆，比如桥上从中间穿过的亭子 */
  railGaps?: [number, number][];
  /**
   * 两头接什么（2026-12-02 三潭印月 R2-1、R2-2）：
   * - 'seat'：接亭子基座（桥端已用 attachToSeat 放在基座边上）。栏杆一直到桥端，端头一根端柱；
   * - 'land'：落岸（R3-1 平接，照 1910s 九曲桥老照片）：桥端往回找到岸线，桥面伸上岸 onLand 米、直接搭在驳岸压顶上，
   *   栏杆止于岸线（端柱）。没有桥台、平台、台阶——岸边驳岸、岸上的路由景点做到和桥面同高（返回的 ends[].head）；
   * - 'bridge'：落在别的桥上（九曲桥东支），两头留 openEnds 不装栏杆；
   * 不给：和以前一样（两头各留 openEnds）。
   */
  ends?: { start?: 'seat' | 'land' | 'bridge'; end?: 'seat' | 'land' | 'bridge' };
  /** 'land' 用：这一点是陆地就返回地面高，是水返回 null */
  landAt?: (x: number, z: number) => number | null;
  /** 'land' 用：桥面伸上岸多少（搭在驳岸压顶上），默认 0.45 */
  onLand?: number;
  /** 栏杆上这一点不装（按位置判断，2026-12-02 三潭印月 R5：不进亭子基座、岔口处让开路）；断口两头各补一根端柱 */
  railSkip?: (x: number, z: number) => boolean;
}

export interface FlatBridgeMaterials {
  deck: THREE.Material;
  pier: THREE.Material;
}

/** 折线的左右偏移（斜接），返回左、右两条线 */
function offsets(path: THREE.Vector2[], half: number) {
  const L: THREE.Vector2[] = [], R: THREE.Vector2[] = [];
  for (let i = 0; i < path.length; i++) {
    const a = path[Math.max(0, i - 1)], b = path[i], c = path[Math.min(path.length - 1, i + 1)];
    const d0 = b.clone().sub(a), d1 = c.clone().sub(b);
    if (d0.lengthSq() < 1e-9) d0.copy(d1);
    if (d1.lengthSq() < 1e-9) d1.copy(d0);
    d0.normalize(); d1.normalize();
    const n0 = new THREE.Vector2(-d0.y, d0.x), n1 = new THREE.Vector2(-d1.y, d1.x);
    const m = n0.clone().add(n1);
    if (m.lengthSq() < 1e-6) m.copy(n0); // 折回 180°：退化，取前一段的法向
    m.normalize();
    const s = half / Math.max(0.35, m.dot(n0)); // 斜接长度，夹角太尖时封顶
    L.push(b.clone().addScaledVector(m, s));
    R.push(b.clone().addScaledVector(m, -s));
  }
  return { L, R };
}

/** 落岸处的信息（给拼装和自查用）：landing 是落地平台外沿中点和高 */
export interface BridgeEndInfo {
  end: 'start' | 'end'; kind: string;
  /** 桥面端（岸上那头）的点和桥面高：接岸上的路用 */
  landing?: [number, number, number];
  railGap: number;
  /** 桥头：岸线上的点、往岸上的方向、桥面半宽、桥面高（R3-1：景点据此做平接的驳岸、自查） */
  head?: { x: number; z: number; dx: number; dz: number; hw: number; y: number };
}

export function createFlatBridge(p: FlatBridgeParams, mats: FlatBridgeMaterials): THREE.Group {
  const grp = new THREE.Group();
  const W = p.width ?? 1.8, Y = p.deckY ?? 0.6, T = 0.22, span = p.span ?? 2.6;
  let path = p.path.map(([x, z]) => new THREE.Vector2(x, z));
  const endInfo: BridgeEndInfo[] = [];
  // ---- 落岸的一头（R3-1，照 1910s 老照片改成"平接"）：找岸线，桥面直接搭到岸边驳岸压顶上（伸上岸 onLand 米），
  //      没有桥台方墩、落地平台、台阶；桥面和岸上同高（岸边、岸上的路由景点做到和桥面一样高）。栏杆止于岸线 ----
  const shoreAt: { start?: number; end?: number } = {};
  for (const which of ['start', 'end'] as const) {
    if ((p.ends?.[which]) !== 'land' || !p.landAt) continue;
    const pts = which === 'end' ? path.slice().reverse() : path.slice(); // pts[0] 是落岸的这一头
    // 从桥端往桥里走，找到第一个是水的地方：岸线
    let ds = -1, acc = 0;
    for (let i = 0; i < pts.length - 1 && ds < 0; i++) {
      const a = pts[i], b = pts[i + 1], len = a.distanceTo(b);
      for (let t = 0; t <= len; t += 0.05) { const q = a.clone().lerp(b, t / len); if (p.landAt(q.x, q.y) === null) { ds = acc + t; break; } }
      acc += len;
    }
    if (ds < 0) continue;
    const dir = pts[1].clone().sub(pts[0]).normalize(); // 从岸往桥里
    const at = (d: number) => { // 沿桥线离桥端 d 米的点（d < 0 就沿第一段往岸上延）
      if (d <= 0) return pts[0].clone().addScaledVector(dir, d);
      let rest = d;
      for (let i = 0; i < pts.length - 1; i++) { const len = pts[i].distanceTo(pts[i + 1]); if (rest <= len) return pts[i].clone().lerp(pts[i + 1], rest / len); rest -= len; }
      return pts[pts.length - 1].clone();
    };
    const onLand = p.onLand ?? 0.45, dEnd = ds - onLand; // 桥面端：岸线往岸上 onLand 米
    let cut = Math.max(0, dEnd), k = 0;
    while (k < pts.length - 1 && cut > pts[k].distanceTo(pts[k + 1])) { cut -= pts[k].distanceTo(pts[k + 1]); k++; }
    const newPts = [at(dEnd), ...pts.slice(dEnd <= 0 ? 0 : k + 1)];
    if (dEnd <= 0) newPts.splice(1, 0); // 桥端在岸线以内不够 onLand 时，沿第一段往岸上延
    path = which === 'end' ? newPts.reverse() : newPts;
    const shore = at(ds), endP = at(dEnd);
    shoreAt[which] = onLand;
    endInfo.push({ end: which, kind: 'land', landing: [endP.x, Y, endP.y], railGap: 0, head: { x: shore.x, z: shore.y, dx: -dir.x, dz: -dir.y, hw: W / 2, y: Y } });
  }
  const { L, R } = offsets(path, W / 2);

  // 桥面：斜接的带子，上面、下面、两侧
  const pos: number[] = [];
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) => {
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
  };
  const v = (q: THREE.Vector2, y: number) => new THREE.Vector3(q.x, y, q.y);
  for (let i = 0; i < path.length - 1; i++) {
    const l0 = L[i], l1 = L[i + 1], r0 = R[i], r1 = R[i + 1];
    quad(v(l0, Y), v(l1, Y), v(r1, Y), v(r0, Y)); // 顶（逆时针朝上）
    quad(v(l0, Y - T), v(r0, Y - T), v(r1, Y - T), v(l1, Y - T)); // 底
    quad(v(l0, Y - T), v(l1, Y - T), v(l1, Y), v(l0, Y)); // 左侧
    quad(v(r0, Y - T), v(r0, Y), v(r1, Y), v(r1, Y - T)); // 右侧
  }
  // 两头的端面
  for (const [a, b] of [[R[0], L[0]], [L[L.length - 1], R[R.length - 1]]] as const) quad(v(a, Y - T), v(b, Y - T), v(b, Y), v(a, Y));
  const deckGeo = new THREE.BufferGeometry();
  deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  // 贴图坐标：顶面按米铺（x, z），侧面凑合
  const uv: number[] = [];
  for (let i = 0; i < pos.length; i += 3) uv.push(pos[i] / 2 + pos[i + 1] / 2, pos[i + 2] / 2);
  deckGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  deckGeo.computeVertexNormals();
  const deck = new THREE.Mesh(deckGeo, mats.deck);
  grp.add(deck);

  // 石墩：每个折点、每隔 span 一排；每排两根方石柱 + 一道横梁，柱子从水下 1.5 米起
  const pierParts: THREE.BufferGeometry[] = [];
  const addBent = (c: THREE.Vector2, dir: THREE.Vector2) => {
    const n = new THREE.Vector2(-dir.y, dir.x);
    const ang = Math.atan2(dir.x, dir.y);
    for (const s of [-1, 1]) {
      const g = new THREE.BoxGeometry(0.32, Y - T + 1.5, 0.32);
      g.rotateY(ang);
      g.translate(c.x + n.x * s * (W / 2 - 0.3), (Y - T - 1.5) / 2, c.y + n.y * s * (W / 2 - 0.3));
      pierParts.push(g);
    }
    const beam = new THREE.BoxGeometry(W - 0.1, 0.18, 0.36);
    beam.rotateY(ang);
    beam.translate(c.x, Y - T - 0.09 - 0.01, c.y);
    pierParts.push(beam);
  };
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1];
    const d = b.clone().sub(a); const len = d.length(); d.normalize();
    const n = Math.max(1, Math.round(len / span));
    for (let k = i === 0 ? 0 : 1; k <= n; k++) addBent(a.clone().lerp(b, k / n), d);
  }
  grp.add(new THREE.Mesh(mergeGeometries(pierParts.map((g) => g.toNonIndexed())), mats.pier));

  // 木栏杆：两侧，望柱 + 两道横木
  if ((p.rail ?? 'wood') !== 'none') {
    const stoneRail = p.rail === 'stone';
    const wood = stoneRail ? mats.pier : new THREE.MeshStandardMaterial({ color: '#5b4a3c', roughness: 0.9 });
    const RH = p.railHeight ?? 0.85, open = p.openEnds ?? 0.6;
    const total = path.reduce((s, q, i) => (i ? s + q.distanceTo(path[i - 1]) : 0), 0);
    const gaps = p.railGaps ?? [];
    // 两头栏杆从哪到哪：接亭、落岸（桥台外沿）的一头栏杆一直到桥端，端头一根端柱；其余留 openEnds（R2-1）
    const toEnd = (w: 'start' | 'end') => p.ends?.[w] === 'seat' || p.ends?.[w] === 'land';
    // 落岸的一头：栏杆止于岸线（桥面再往岸上伸 onLand 米搭在驳岸压顶上，R3-1）
    const r0 = toEnd('start') ? 0.09 + (shoreAt.start ?? 0) : open, r1 = toEnd('end') ? total - 0.09 - (shoreAt.end ?? 0) : total - open;
    const inRail = (s: number) => s >= r0 - 1e-6 && s <= r1 + 1e-6 && !gaps.some(([a, b]) => s > a && s < b);
    const parts: THREE.BufferGeometry[] = [];
    const inset = 0.12;
    const { L: Li, R: Ri } = offsets(path, W / 2 - inset);
    const skip = (x: number, z: number) => p.railSkip?.(x, z) ?? false;
    const pw0 = stoneRail ? 0.2 : 0.15;
    for (const side of [Li, Ri]) {
      let s0 = 0;
      let prevOn: boolean | null = null;
      for (let i = 0; i < side.length - 1; i++) {
        const a = side[i], b = side[i + 1];
        const segLen = path[i].distanceTo(path[i + 1]);
        const d = b.clone().sub(a); const len = d.length(); d.normalize();
        const ang = Math.atan2(d.x, d.y);
        // 望柱：每段两头 + 中间每 1.6 米一根
        const n = Math.max(1, Math.round(len / 1.6));
        for (let k = 0; k <= n; k++) {
          const sAlong = s0 + (segLen * k) / n;
          if (!inRail(sAlong)) continue;
          const q = a.clone().lerp(b, k / n);
          if (skip(q.x, q.y)) continue;
          const pw = stoneRail ? 0.18 : 0.13;
          const g = new THREE.BoxGeometry(pw, RH + 0.08, pw);
          g.translate(q.x, Y + (RH + 0.08) / 2, q.y);
          parts.push(g);
        }
        // 横木：按 0.5 米一小段铺，落在不装栏杆的区间就断开
        const m = Math.max(1, Math.ceil(len / 0.5));
        for (let k = 0; k < m; k++) {
          const sMid = s0 + (segLen * (k + 0.5)) / m;
          const q0 = a.clone().lerp(b, k / m), q1 = a.clone().lerp(b, (k + 1) / m);
          const c = q0.clone().add(q1).multiplyScalar(0.5), l = q0.distanceTo(q1) + 0.02;
          const on = inRail(sMid) && !skip(c.x, c.y);
          // 按位置断开的地方（railSkip），断口两头补端柱
          if (p.railSkip && on !== prevOn && prevOn !== null) { const g = new THREE.BoxGeometry(pw0, RH + 0.14, pw0); g.translate(q0.x, Y + (RH + 0.14) / 2, q0.y); parts.push(g); }
          prevOn = on;
          if (!on) continue;
          for (const [hy, th] of (stoneRail ? [[RH - 0.04, 0.13], [RH * 0.4, 0.11]] : [[RH, 0.11], [RH * 0.45, 0.08]]) as [number, number][]) {
            const g = new THREE.BoxGeometry(th, th, l);
            g.rotateY(ang);
            g.translate(c.x, Y + hy, c.y);
            parts.push(g);
          }
        }
        s0 += segLen;
      }
    }
    // 端柱：r0、r1 处各一根（两侧）
    const sideAt = (side: THREE.Vector2[], s: number) => {
      let acc = 0;
      for (let i = 0; i < path.length - 1; i++) { const len = path[i].distanceTo(path[i + 1]); if (s <= acc + len) return side[i].clone().lerp(side[i + 1], (s - acc) / len); acc += len; }
      return side[side.length - 1].clone();
    };
    const pw = stoneRail ? 0.2 : 0.15;
    for (const side of [Li, Ri]) for (const s of [r0, r1]) {
      if (!inRail(s)) continue;
      const q = sideAt(side, s);
      if (skip(q.x, q.y)) continue;
      const g = new THREE.BoxGeometry(pw, RH + 0.14, pw); g.translate(q.x, Y + (RH + 0.14) / 2, q.y); parts.push(g);
    }
    for (const w of ['start', 'end'] as const) {
      const e = endInfo.find((q) => q.end === w);
      const gap = (w === 'start' ? r0 : total - r1) - (shoreAt[w] ?? 0); // 落岸的一头量到岸线
      if (e) e.railGap = +gap.toFixed(2); else endInfo.push({ end: w, kind: p.ends?.[w] ?? 'open', railGap: +gap.toFixed(2) });
    }
    if (parts.length) grp.add(new THREE.Mesh(mergeGeometries(parts.map((g) => g.toNonIndexed())), wood));
  }
  grp.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  grp.userData.kind = '桥';
  grp.userData.ends = endInfo;
  grp.userData.path = path.map((q) => [q.x, q.y]);
  return grp;
}

/**
 * 桥端接到亭子（2026-12-02 三潭印月 R1-3、R1-4 加）：亭子的基座是正多边形（攒尖亭 `createStelePavilion` 的台基，
 * 边心距 = 柱网 / 2 + 0.9），桥端落在基座某条边的中点、桥最后一段垂直于这条边进去。
 * 以前桥按 OSM 桥线放、亭按 OSM 点放，桥端离基座一两米，没接上（用户第一轮审阅）。
 */
export interface PavilionSeat {
  x: number;
  z: number;
  /** 台基边数 */
  sides: number;
  /** 台基边心距（中心到边） */
  apothem: number;
  /** 亭子绕竖轴的转角（rotation.y） */
  rot: number;
}

/** 让亭子的一条边正对 axis 方向（[dx, dz]）时的 rotation.y。边的外法线在本地是 k·(2π/n) 方向 */
export function seatRotation(axis: [number, number]): number {
  return Math.atan2(-axis[1], axis[0]);
}

/** 基座各条边外法线的世界方向 */
/** 点在不在亭子基座里（基座边往外 margin 米也算） */
export function inSeat(s: PavilionSeat, x: number, z: number, margin = 0): boolean {
  return edgeNormals(s).every(([nx, nz]) => (x - s.x) * nx + (z - s.z) * nz <= s.apothem + margin);
}

function edgeNormals(s: PavilionSeat): [number, number][] {
  const seg = (Math.PI * 2) / s.sides;
  return Array.from({ length: s.sides }, (_, k) => [Math.cos(k * seg - s.rot), Math.sin(k * seg - s.rot)] as [number, number]);
}

/**
 * 把桥的一头（'start' 或 'end'）接到亭子基座上：找朝着桥来向的那条边，桥端放在边中点（往基座里伸 2 厘米，接缝藏在基座里），
 * 前面补一个引桥点（边外 approach 米），最后一段垂直进边。
 */
export function attachToSeat(path: [number, number][], which: 'start' | 'end', s: PavilionSeat, approach = 1.5): [number, number][] {
  const p = which === 'end' ? path.slice() : path.slice().reverse();
  // 桥从哪边来：用离亭子够远的那个点定方向
  let k = p.length - 2;
  while (k > 0 && Math.hypot(p[k][0] - s.x, p[k][1] - s.z) < s.apothem + approach + 0.5) k--;
  const from = p[k];
  const dx = from[0] - s.x, dz = from[1] - s.z;
  const n = edgeNormals(s).reduce((best, q) => (q[0] * dx + q[1] * dz > best[0] * dx + best[1] * dz ? q : best));
  const out = p.slice(0, k + 1);
  const ap: [number, number] = [s.x + n[0] * (s.apothem + approach), s.z + n[1] * (s.apothem + approach)];
  if (Math.hypot(ap[0] - from[0], ap[1] - from[1]) > 0.3) out.push(ap);
  out.push([s.x + n[0] * (s.apothem - 0.02), s.z + n[1] * (s.apothem - 0.02)]);
  return which === 'end' ? out : out.reverse();
}

/** 桥端接到长方形台基（厅堂的台明）正面中点：center、半宽 hw、半深 hd、rotation.y = rot（正面朝本地 +z） */
export function attachToRect(path: [number, number][], which: 'start' | 'end', r: { x: number; z: number; hd: number; rot: number }, approach = 1.5): [number, number][] {
  const p = which === 'end' ? path.slice() : path.slice().reverse();
  const n: [number, number] = [Math.sin(r.rot), Math.cos(r.rot)]; // 正面外法线
  const out = p.slice(0, p.length - 1);
  out.push([r.x + n[0] * (r.hd + approach), r.z + n[1] * (r.hd + approach)]);
  out.push([r.x + n[0] * (r.hd - 0.02), r.z + n[1] * (r.hd - 0.02)]);
  return which === 'end' ? out : out.reverse();
}
