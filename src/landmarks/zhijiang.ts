import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createCollegeHall } from '../generators/collegeHall';
import { createArcadeVilla } from '../generators/arcadeVilla';
import { buildSpeciesTree, speciesLeafTexture, SPECIES } from '../generators/speciesTree';
import { barkMaterial, createLeafMaterial } from '../scene/vegetation';

/**
 * 之江大学（Hangchow Christian College，约 1915）设计稿 1（2026-12-05）。景点卡 docs/research/之江大学.md。
 * 1915 年在的：慎思堂、东斋、西斋（1911）、灰房、上红房、下红房（1911）、费城观象台（1913，1937 毁）；都克堂 1919、白房绿房 1920 还没有。
 * 位置、长宽：今天的卫星图量（楼都还在）；朝向同卫星图（三栋长边都是东北—西南，正面朝东南）。
 * 布局对 1911 校园规划图：大草坪（campus）在中间，慎思堂在草坪西北、隔草坪望江，东斋在东北、西斋在西南，住宅在西北坡上，观象台在最高处。
 * 不改地形：楼找占地最高点，低边石台基接地；草坪顺坡铺；慎思堂前一段石阶下到草坪。
 */
type HallSpec = { name: string; c: [number, number]; rot: number; w: number; d: number; storeys: 2 | 3; floorH: number; plinth: number; centerW: number; centerProj: number };
export const ZJ = {
  halls: [
    { name: '慎思堂', c: [-2502, 7282], rot: 0.693, w: 44, d: 13.5, storeys: 3, floorH: 4.0, plinth: 0.7, centerW: 10, centerProj: 1.4 }, // 浙大文章："红色的三层主楼"，"四根洁白的多立克柱"，"屋顶原有东方式的两层飞檐角"（1946 改四坡）
    { name: '东斋', c: [-2410, 7270], rot: 0.807, w: 38, d: 13, storeys: 3, floorH: 3.7, plinth: 0.7, centerW: 7, centerProj: 0.9 },
    { name: '西斋', c: [-2514, 7396], rot: 0.693, w: 42, d: 12.5, storeys: 3, floorH: 3.7, plinth: 0.7, centerW: 7, centerProj: 0.9 },
  ] as HallSpec[],
  houses: [
    { name: '上红房', c: [-2600, 7213] as [number, number], rot: 0.7, w: 14, d: 12, color: '#9a5a44', arches: 4 },
    { name: '下红房', c: [-2628, 7266] as [number, number], rot: 0.7, w: 12, d: 10, color: '#a0604a', arches: 3 },
    { name: '灰房', c: [-2560, 7228] as [number, number], rot: 0.7, w: 14, d: 11, color: '#8f8b84', arches: 3 },
  ],
  observatory: { c: [-2690, 7135] as [number, number] }, // 1911 图最西北角 [推测：具体位置、形制]
  lawn: { c: [-2470.6, 7319.7] as [number, number], rot: 0.693, size: 52 }, // 卫星图量的中心 (-2462, 7325)，挪到慎思堂正前方 49 米（量测误差内），大台阶正对草坪主路
};

/**
 * 门前台阶（2026-12-05 用户："你所有的楼梯都做的很差……有悬浮的、有和建筑有空挡的"）：
 * 从墙面（台基外皮）起先做 1.2 米平台、紧贴台基不留缝；再往外一级一级往下（踏步高 0.16、宽 0.34），
 * 每一级量脚下地面，踏步顶落到地面上就停；每一级都实心砌到脚下最低地面以下 0.4 米，不悬空。
 * (x0, z0) 墙面上门的中点，(dx, dz) 往外方向，(ax, az) 沿墙方向，topY 平台顶（比室内地面低 6 厘米，不和台基顶同平面）。
 */
export function stairsDown(H: (x: number, z: number) => number, x0: number, z0: number, dx: number, dz: number, ax: number, az: number, topY: number, width: number, mat: THREE.Material, name: string): THREE.Mesh {
  const gs: THREE.BufferGeometry[] = [], ang = Math.atan2(dx, dz);
  const lowest = (s0: number, s1: number) => { let lo = Infinity; for (const s of [s0, (s0 + s1) / 2, s1]) for (const a of [-width / 2, 0, width / 2]) lo = Math.min(lo, H(x0 + dx * s + ax * a, z0 + dz * s + az * a)); return lo; };
  const highest = (s0: number, s1: number) => { let hi = -Infinity; for (const s of [s0, (s0 + s1) / 2, s1]) for (const a of [-width / 2, 0, width / 2]) hi = Math.max(hi, H(x0 + dx * s + ax * a, z0 + dz * s + az * a)); return hi; };
  const block = (s0: number, s1: number, top: number) => { const bot = lowest(s0, s1) - 0.4, sm = (s0 + s1) / 2; gs.push(new THREE.BoxGeometry(width, top - bot, s1 - s0).translate(0, (top + bot) / 2, 0).rotateY(ang).translate(x0 + dx * sm, 0, z0 + dz * sm)); };
  block(-0.05, 1.2, topY); // 平台：往台基里伸 5 厘米
  let s = 1.2, top = topY;
  for (let k = 0; k < 300; k++) {
    const next = top - 0.16;
    if (next <= highest(s, s + 0.34) + 0.02) break; // 这一级已经落到地面：停
    block(s, s + 0.34, next); s += 0.34; top = next; // 相邻踏步前后面贴着、不重叠（重叠的话两侧面同平面）
  }
  const m = new THREE.Mesh(mergeGeometries(gs), mat); m.name = name; m.castShadow = true; m.receiveShadow = true; return m;
}

const dirs = (rot: number) => ({ ux: Math.cos(rot), uz: -Math.sin(rot), nx: Math.sin(rot), nz: Math.cos(rot) }); // 局部 x（长边）、局部 +z（正面）在世界里的方向

export function createZhijiang(H: (x: number, z: number) => number): THREE.Group {
  const grp = new THREE.Group(); grp.name = '之江大学';
  const stoneM = new THREE.MeshStandardMaterial({ color: '#8a8378', roughness: 0.95, userData: { envScale: 0.3 } });
  const range = (cx: number, cz: number, rot: number, w: number, d: number) => { const { ux, uz, nx, nz } = dirs(rot); let lo = Infinity, hi = -Infinity; for (const a of [-1, -0.5, 0, 0.5, 1]) for (const b of [-1, -0.5, 0, 0.5, 1]) { const h = H(cx + ux * a * w / 2 + nx * b * d / 2, cz + uz * a * w / 2 + nz * b * d / 2); lo = Math.min(lo, h); hi = Math.max(hi, h); } return { lo, hi }; };
  // ---- 三栋学堂楼 ----
  for (const s of ZJ.halls) {
    const [cx, cz] = s.c, r = range(cx, cz, s.rot, s.w + 2, s.d + 4), floorY = r.hi + s.plinth;
    const g = createCollegeHall({ w: s.w, d: s.d, storeys: s.storeys, floorH: s.floorH, plinth: s.plinth, base: floorY - s.plinth - r.lo + 0.8, centerW: s.centerW, centerProj: s.centerProj, name: s.name,
      ...(s.name === '慎思堂' ? { columns: 4 as const, columnColor: '#e9e5dc', roofStyle: 'eastern' as const } : {}) });
    g.position.set(cx, floorY, cz); g.rotation.y = s.rot; grp.add(g);
    const { ux, uz, nx, nz } = dirs(s.rot), dz = g.userData.door.z as number;
    grp.add(stairsDown(H, cx + nx * dz, cz + nz * dz, nx, nz, ux, uz, floorY - 0.06, g.userData.door.width + (s.name === '慎思堂' ? 1.2 : 0), stoneM, `${s.name}门前台阶`));
  }
  // ---- 住宅（红砖 / 灰抹灰两层洋楼，底层拱廊）----
  for (const h of ZJ.houses) {
    const [cx, cz] = h.c, r = range(cx, cz, h.rot, h.w + 2, h.d + 2), floorY = r.hi + 0.5;
    const v = createArcadeVilla({ width: h.w, depth: h.d, storey1: 3.6, storey2: 3.4, arches: h.arches, loggia: 2.4, plinth: floorY - r.lo + 0.2, wallColor: h.color, roofTile: 'red', steps: false, aged: 0.25, agedSeed: h.w * 7 });
    v.position.set(cx, floorY, cz); v.rotation.y = h.rot; v.name = h.name; grp.add(v);
    { const { ux, uz, nx, nz } = dirs(h.rot), dz = v.userData.door.z as number; grp.add(stairsDown(H, cx + nx * dz, cz + nz * dz, nx, nz, ux, uz, floorY - 0.06, v.userData.door.width, stoneM, `${h.name}门前台阶`)); }
  }
  // ---- 费城观象台（1913，1937 毁）：石砌圆台、两层圆楼、金属圆顶 [推测] ----
  {
    const [cx, cz] = ZJ.observatory.c, r = range(cx, cz, 0, 9, 9), y = r.hi + 0.4;
    const o = new THREE.Group(); o.name = '费城观象台';
    const brick = new THREE.MeshStandardMaterial({ color: '#a2604a', roughness: 0.9 }), dome = new THREE.MeshStandardMaterial({ color: '#8d9496', roughness: 0.4, metalness: 0.6, userData: { envScale: 0.6 } });
    o.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(9, y - r.lo + 0.6, 9).translate(0, -(y - r.lo + 0.6) / 2 + 0.0, 0), stoneM), { name: '台' }));
    o.add(Object.assign(new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.8, 6.5, 24).translate(0, 3.2, 0), brick), { name: '圆楼' }));
    o.add(Object.assign(new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.1, 0.3, 24).translate(0, 6.55, 0), stoneM), { name: '檐' }));
    o.add(Object.assign(new THREE.Mesh(new THREE.SphereGeometry(2.7, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 6.75, 0), dome), { name: '圆顶' }));
    o.position.set(cx, y, cz); o.traverse((q) => { if (q instanceof THREE.Mesh) { q.castShadow = q.receiveShadow = true; } }); grp.add(o);
    grp.add(stairsDown(H, cx, cz + 4.5, 0, 1, 1, 0, y - 0.06, 2.4, stoneM, '观象台台阶'));
  }
  // ---- 大草坪（顺坡，格子 2 米）+ 当中小圆、四条斜路 ----
  const L = ZJ.lawn, { ux, uz, nx, nz } = dirs(L.rot), half = L.size / 2;
  const toW = (a: number, b: number): [number, number] => [L.c[0] + ux * a + nx * b, L.c[1] + uz * a + nz * b];
  {
    const N = 26, pos: number[] = [], idx: number[] = [], uv: number[] = [];
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const [x, z] = toW(-half + (i / N) * L.size, -half + (j / N) * L.size); pos.push(x, H(x, z) + 0.15, z); uv.push(x / 3, z / 3); }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const tex = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}textures/ground/grass.jpg`); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    grp.add(Object.assign(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, color: '#a8cf78', roughness: 1, side: THREE.DoubleSide })), { name: '大草坪', receiveShadow: true }));
    // 路：沿线 1.6 米宽，贴草坪上 6 厘米
    const pathM = new THREE.MeshStandardMaterial({ color: '#b9ad94', roughness: 1, side: THREE.DoubleSide });
    const strip = (pts: [number, number][], w: number) => {
      const P: number[] = [], I: number[] = [];
      pts.forEach(([a, b], k) => { const [pa, pb] = pts[Math.max(0, k - 1)], [qa, qb] = pts[Math.min(pts.length - 1, k + 1)], ta = qa - pa, tb = qb - pb, tl = Math.hypot(ta, tb) || 1, oa = -tb / tl, ob = ta / tl;
        for (const s of [-1, 1]) { const [x, z] = toW(a + oa * s * w / 2, b + ob * s * w / 2); P.push(x, H(x, z) + 0.21, z); } });
      for (let k = 0; k + 1 < pts.length; k++) { const a = k * 2; I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g2.setIndex(I); g2.computeVertexNormals(); return g2;
    };
    const ps: THREE.BufferGeometry[] = [], R0 = 4;
    const circ: [number, number][] = []; for (let k = 0; k <= 32; k++) circ.push([R0 * Math.cos((k / 32) * Math.PI * 2), R0 * Math.sin((k / 32) * Math.PI * 2)]);
    ps.push(strip(circ, 1.4));
    for (const [sa, sb] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const pts: [number, number][] = []; for (let t = R0 + 0.6; t <= half * 1.38; t += 2) pts.push([sa * t / Math.SQRT2, sb * t / Math.SQRT2]); ps.push(strip(pts, 1.6)); }
    { const pts: [number, number][] = []; for (let t = R0 + 0.6; t <= half; t += 2) pts.push([0, -t]); ps.push(strip(pts, 2.4)); } // 正对慎思堂的主路
    grp.add(Object.assign(new THREE.Mesh(mergeGeometries(ps), pathM), { name: '草坪路', receiveShadow: true }));
  }
  // ---- 树：樟、枫香、苦槠，散在楼和草坪四周的坡上（避开楼和草坪）----
  {
    const bark = barkMaterial(), kinds = ['camphor', 'sweetgum', 'kuzhu', 'camphor'] as const, mats = new Map<string, THREE.Material>();
    let sd = 41; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    const blocked = (x: number, z: number) => [...ZJ.halls.map((h) => ({ c: h.c, rr: h.w / 2 + 6 })), ...ZJ.houses.map((h) => ({ c: h.c, rr: h.w / 2 + 4 })), { c: L.c, rr: half * 1.45 }, { c: ZJ.observatory.c, rr: 8 }].some((b) => Math.hypot(x - b.c[0], z - b.c[1]) < b.rr) || H(x, z) < 3;
    let k = 0;
    for (let tries = 0; tries < 1500 && k < 220; tries++) { // 1919 江上照片：满坡树林，楼从林子里露出来
      const x = -2780 + r() * 560, z = 7060 + r() * 520; if (blocked(x, z)) continue;
      const kind = kinds[Math.floor(r() * kinds.length)]; if (!mats.has(kind)) mats.set(kind, createLeafMaterial(SPECIES[kind].tint, speciesLeafTexture(kind)));
      const { trunk, leaves } = buildSpeciesTree(kind, 5100 + k * 13, { height: 9 + r() * 9, detail: 'low' });
      const t = new THREE.Group(); t.add(new THREE.Mesh(trunk, bark), new THREE.Mesh(leaves, mats.get(kind)!)); t.position.set(x, H(x, z) - 0.2, z); t.rotation.y = k * 2.1; t.name = `树·${kind}`;
      t.traverse((q) => { if (q instanceof THREE.Mesh) q.castShadow = true; }); grp.add(t); k++;
    }
  }
  return grp;
}
