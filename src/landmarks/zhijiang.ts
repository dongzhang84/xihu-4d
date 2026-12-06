import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createCollegeHall } from '../generators/collegeHall';
import { createArcadeVilla } from '../generators/arcadeVilla';
import { buildSpeciesTree, speciesLeafTexture, SPECIES } from '../generators/speciesTree';
import { barkMaterial, createLeafMaterial } from '../scene/vegetation';

/**
 * 之江大学（Hangchow Christian College，约 1915）设计稿 2（2026-12-05）。景点卡 docs/research/之江大学.md。
 * 1915 年在的：慎思堂、东斋、西斋（1911）、坡上住宅（1911 起）、费城观象台（1913，1937 毁）；都克堂 1919、白房绿房 1920 还没有。
 * 位置、长宽：今天卫星图（楼都还在）；布局对 1911 校园规划图。
 * 设计稿 3（用户："这三栋楼是不是在一个平面上？"——查证是；DEM 慎思堂一带虚高，用户同意压低）：三栋楼和操场同一个平台，慎思堂高 1.5 米；见 zhijiangGround。
 * 设计稿 2（用户给的江上照片、慎思堂全体合影、Gamble 1919 照片；方案用户定："斜面，四坡顶，补到五六栋"）：
 * - 三栋学堂楼各坐在一块平台地上（台面 = 一层地面下台基高），低边长草的土坡收回原地形，靠山一边接原地形——不挖山；门口四五级台阶。
 * - 慎思堂前空地：光土，做成一个平整的斜面（拟合原地形的平面、整体抬到原地形上面，只填不挖），和慎思堂平台之间草坡 + 一段台阶，台阶脚一对石狮。
 * - 坡上住宅六栋：一层地面放在门前地面上约 1 米，几级台阶；靠山一边墙埋进坡里（地形不动）。
 * - 山上 1919 年基本是光的：只在楼边零星几棵小树。
 */
type HallSpec = { name: string; c: [number, number]; rot: number; w: number; d: number; storeys: 2 | 3; floorH: number; plinth: number; centerW: number; centerProj: number };
type HouseSpec = { name: string; c: [number, number]; rot: number; w: number; d: number; color: string; arches: number; tile?: 'red' };
export const ZJ = {
  halls: [
    { name: '慎思堂', c: [-2502, 7282], rot: 0.693, w: 44, d: 13.5, storeys: 3, floorH: 4.0, plinth: 0.75, centerW: 10, centerProj: 1.4 }, // 三层，四坡顶、门楼弧形山花，成对四柱、阳台（1912–28 合影）
    { name: '东斋', c: [-2410, 7270], rot: 0.807, w: 38, d: 13, storeys: 3, floorH: 3.7, plinth: 0.5, centerW: 7, centerProj: 0.9 },
    { name: '西斋', c: [-2514, 7396], rot: 0.693, w: 42, d: 12.5, storeys: 3, floorH: 3.7, plinth: 0.5, centerW: 7, centerProj: 0.9 },
  ] as HallSpec[],
  houses: [
    { name: '上红房', c: [-2600, 7213], rot: 0.7, w: 14, d: 12, color: '#9a5a44', arches: 4, tile: 'red' },
    { name: '下红房', c: [-2628, 7266], rot: 0.7, w: 12, d: 10, color: '#a0604a', arches: 3, tile: 'red' },
    { name: '灰房', c: [-2560, 7228], rot: 0.7, w: 14, d: 11, color: '#8f8b84', arches: 3, tile: 'red' },
    // 1911 规划图上还有的（江上照片坡上五六栋）：位置照图上相对关系 [推测]
    { name: 'Sy. Pres. 住宅', c: [-2665, 7172], rot: 0.7, w: 12, d: 10, color: '#a2614b', arches: 3, tile: 'red' },
    { name: 'Rochester 住宅', c: [-2633, 7190], rot: 0.7, w: 12, d: 10, color: '#9c5c46', arches: 3, tile: 'red' },
    { name: '中方教授宿舍', c: [-2660, 7292], rot: 0.7, w: 16, d: 9, color: '#d6d0c2', arches: 0 }, // 1915；1918 照片是中式屋顶的两层小楼 → 白墙小青瓦
  ] as HouseSpec[],
  observatory: { c: [-2690, 7135] as [number, number] }, // 1911 图最西北角 [推测：具体位置、形制]
  field: { c: [-2470.6, 7319.7] as [number, number], rot: 0.693, size: 50 }, // 慎思堂前操场（1911 图 campus）
  /** 校园平台（操场局部坐标：u 沿慎思堂长边，v 朝江）：三栋楼和操场同一个平面，高 T（今天地形里草坪、东斋、西斋一带 35–39 米；慎思堂那里 53 米是树冠没扣干净，用户同意压低，12-05） */
  terrace: { T: 37.5, u0: -108, u1: 102, v0: -57, v1: 48 },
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

/** 一块场地：中心、朝向、局部矩形 [u0,u1]×[v0,v1]，台面高 top(u, v)；矩形外按 1 : 1.6 的土坡往下收 */
type Site = { c: [number, number]; rot: number; u0: number; u1: number; v0: number; v1: number; top: (u: number, v: number) => number };
const SLOPE = 0.62;
function siteY(st: Site, x: number, z: number): number {
  const { ux, uz, nx, nz } = dirs(st.rot), dx = x - st.c[0], dz = z - st.c[1], u = dx * ux + dz * uz, v = dx * nx + dz * nz;
  const cu = Math.max(st.u0, Math.min(st.u1, u)), cv = Math.max(st.v0, Math.min(st.v1, v)), d = Math.hypot(u - cu, v - cv);
  return st.top(cu, cv) - d * SLOPE;
}
/** 场地网格（2 米一格，矩形外伸 margin 米做土坡；土坡低于原地形的部分被地形盖住） */
function siteMesh(st: Site, margin: number, mat: THREE.Material, prep?: (g: THREE.BufferGeometry) => void): THREE.Mesh {
  const { ux, uz, nx, nz } = dirs(st.rot), U0 = st.u0 - margin, U1 = st.u1 + margin, V0 = st.v0 - margin, V1 = st.v1 + margin;
  const nu = Math.ceil((U1 - U0) / 2), nv = Math.ceil((V1 - V0) / 2), pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = U0 + (i / nu) * (U1 - U0), v = V0 + (j / nv) * (V1 - V0), x = st.c[0] + ux * u + nx * v, z = st.c[1] + uz * u + nz * v; pos.push(x, siteY(st, x, z), z); uv.push(x / 3, z / 3); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  if (g.getAttribute('normal').getY(0) < 0) { for (let t = 0; t < idx.length; t += 3) { const q = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = q; } g.setIndex(idx); g.computeVertexNormals(); }
  prep?.(g);
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true; return m;
}

/**
 * 校园地形修正（2026-12-05 用户同意："开始吧"）：DEM 在慎思堂一带比草坪高十几米（大香樟树冠没扣干净），三栋楼本来在一个平面上。
 * 平台矩形里高于平台的地形压到平台高；矩形外 R 米内由近到远接回原地形（先快后慢：背后紧接着就是山坡）；只往下压，不往上垫。
 * 设计页的地形网格、楼、台阶都用修正后的这个高度。
 */
export function zhijiangGround(H: (x: number, z: number) => number): (x: number, z: number) => number {
  const TR = ZJ.terrace, F = ZJ.field, { ux, uz, nx, nz } = dirs(F.rot), R = 32;
  return (x, z) => {
    const h = H(x, z); if (h <= TR.T) return h;
    const dx = x - F.c[0], dz = z - F.c[1], u = dx * ux + dz * uz, v = dx * nx + dz * nz;
    const d = Math.hypot(Math.max(TR.u0 - u, 0, u - TR.u1), Math.max(TR.v0 - v, 0, v - TR.v1));
    if (d >= R) return h;
    const t = d / R, s = 1 - (1 - t) * (1 - t);
    return TR.T + (h - TR.T) * s;
  };
}

export function createZhijiang(H: (x: number, z: number) => number, opt: { groundMat?: THREE.Material; prepGround?: (g: THREE.BufferGeometry) => void } = {}): THREE.Group {
  const grp = new THREE.Group(); grp.name = '之江大学';
  const stoneM = new THREE.MeshStandardMaterial({ color: '#8a8378', roughness: 0.95, userData: { envScale: 0.3 } });
  const grassTex = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}textures/ground/grass.jpg`); grassTex.colorSpace = THREE.SRGBColorSpace; grassTex.wrapS = grassTex.wrapT = THREE.RepeatWrapping;
  const bankM = opt.groundMat ?? new THREE.MeshStandardMaterial({ map: grassTex, color: '#b9c98a', roughness: 1 });
  const dirtTex = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}textures/ground/path.jpg`); dirtTex.colorSpace = THREE.SRGBColorSpace; dirtTex.wrapS = dirtTex.wrapT = THREE.RepeatWrapping;
  const fieldM = new THREE.MeshStandardMaterial({ map: dirtTex, color: '#cdbfa3', roughness: 1 });
  const range = (cx: number, cz: number, rot: number, u0: number, u1: number, v0: number, v1: number) => { const { ux, uz, nx, nz } = dirs(rot); let lo = Infinity, hi = -Infinity; for (let a = 0; a <= 4; a++) for (let b = 0; b <= 4; b++) { const u = u0 + (u1 - u0) * a / 4, v = v0 + (v1 - v0) * b / 4, h = H(cx + ux * u + nx * v, cz + uz * u + nz * v); lo = Math.min(lo, h); hi = Math.max(hi, h); } return { lo, hi }; };
  const sites: Site[] = [];
  const surf = (x: number, z: number, skip?: Site) => { let y = H(x, z); for (const st of sites) if (st !== skip) y = Math.max(y, siteY(st, x, z)); return y; };
  const TR = ZJ.terrace, T = TR.T, F = ZJ.field;
  // ---- 校园平台：三栋楼和操场同一个平面（1911 规划图、江上照片、合影；设计稿 3）。高于平台的地形已在 zhijiangGround 里压到平台高，低的一边填土、草坡收回 ----
  const terrace: Site = { c: F.c, rot: F.rot, u0: TR.u0, u1: TR.u1, v0: TR.v0, v1: TR.v1, top: () => T };
  sites.push(terrace);
  // 慎思堂高出平台 1.5 米：一块台地，前面草坡（1 : 1.6）下到操场；背后接压低后又升起来的山坡
  const S0 = ZJ.halls[0], STEP = 1.5;
  const step: Site = { c: S0.c, rot: S0.rot, u0: -S0.w / 2 - 4, u1: S0.w / 2 + 4, v0: -S0.d / 2 - 6, v1: S0.d / 2 + S0.centerProj + 5, top: () => T + STEP };
  sites.push(step);
  grp.add(Object.assign(siteMesh(terrace, 24, bankM, opt.prepGround), { name: '校园平台' }), Object.assign(siteMesh(step, 6, bankM, opt.prepGround), { name: '慎思堂台地' }));
  // 操场：平台上一块光土（比平台面高 6 厘米，不同平面）
  {
    const { ux, uz, nx, nz } = dirs(F.rot), half = F.size / 2, pos: number[] = [], uv: number[] = [], idx: number[] = [], N = 10;
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const u = -half + (i / N) * F.size, v = -half + (j / N) * F.size, x = F.c[0] + ux * u + nx * v, z = F.c[1] + uz * u + nz * v; pos.push(x, T + 0.06, z); uv.push(x / 3, z / 3); }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a2 = j * (N + 1) + i, b2 = a2 + 1, c2 = a2 + N + 1, d2 = c2 + 1; idx.push(a2, c2, b2, b2, c2, d2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    if (g.getAttribute('normal').getY(0) < 0) { for (let t = 0; t < idx.length; t += 3) { const q = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = q; } g.setIndex(idx); g.computeVertexNormals(); }
    grp.add(Object.assign(new THREE.Mesh(g, fieldM), { name: '操场', receiveShadow: true }));
  }
  // ---- 学堂楼：东斋、西斋直接坐平台上；慎思堂坐台地上 ----
  ZJ.halls.forEach((s) => {
    const [cx, cz] = s.c, main = s.name === '慎思堂', ground = main ? T + STEP : T, floorY = ground + s.plinth;
    const g = createCollegeHall({ w: s.w, d: s.d, storeys: s.storeys, floorH: s.floorH, plinth: s.plinth, base: floorY - s.plinth - Math.min(ground, range(cx, cz, s.rot, -s.w / 2, s.w / 2, -s.d / 2, s.d / 2).lo) + 1.0, centerW: s.centerW, centerProj: s.centerProj, name: s.name,
      ...(main ? { columns: 4 as const, columnColor: '#e9e5dc', pediment: 'arch' as const, archWin2: true, balcony: true } : { pediment: 'gable' as const, chimney: true }) });
    g.position.set(cx, floorY, cz); g.rotation.y = s.rot; grp.add(g);
    const { ux, uz, nx, nz } = dirs(s.rot), dz = g.userData.door.z as number;
    const door = stairsDown((x, z) => surf(x, z), cx + nx * dz, cz + nz * dz, nx, nz, ux, uz, floorY - 0.06, g.userData.door.width + (main ? 1.4 : 0), stoneM, `${s.name}门前台阶`);
    grp.add(door);
    if (main) {
      // 门前台阶两边一对石狮（Gamble 1919 慎思堂门口）
      const lionM = new THREE.MeshStandardMaterial({ color: '#77736a', roughness: 0.95, userData: { envScale: 0.3 } }), bb = new THREE.Box3().setFromObject(door);
      const dFoot = Math.max(...[0, 1].map((k) => ((k ? bb.max : bb.min).x - cx) * nx + ((k ? bb.max : bb.min).z - cz) * nz)), off = g.userData.door.width / 2 + 1.6;
      for (const sx of [-1, 1]) { const d0 = dFoot - 0.8, x = cx + nx * d0 + ux * sx * off, z = cz + nz * d0 + uz * sx * off, y = surf(x, z);
        const l = new THREE.Group(); l.add(new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.6, 1.3).translate(0, 0.3, 0), lionM), new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 10).scale(1, 1.25, 1).translate(0, 1.0, 0.12), lionM), new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8).translate(0, 1.4, 0.4), lionM));
        l.position.set(x, y - 0.05, z); l.rotation.y = s.rot; l.name = '石狮'; l.traverse((q) => { if (q instanceof THREE.Mesh) q.castShadow = true; }); grp.add(l); }
      // 台地前沿正对大门：嵌在草坡里一段台阶，上接台地、下接操场（地面不算台地自己）
      const e = step.v1;
      grp.add(stairsDown((x, z) => surf(x, z, step), cx + nx * e, cz + nz * e, nx, nz, ux, uz, T + STEP - 0.06, 5, stoneM, '慎思堂台地下操场台阶'));
    }
  });
  // ---- 坡上住宅：一层地面在门前地面上约 1 米，几级台阶；靠山一边墙埋进坡里 ----
  for (const h of ZJ.houses) {
    const [cx, cz] = h.c, { ux, uz, nx, nz } = dirs(h.rot), fx = cx + nx * (h.d / 2 + 1.5), fz = cz + nz * (h.d / 2 + 1.5);
    const r = range(cx, cz, h.rot, -h.w / 2 - 0.5, h.w / 2 + 0.5, -h.d / 2 - 0.5, h.d / 2 + 0.5), floorY = H(fx, fz) + 1.0;
    const v = createArcadeVilla({ width: h.w, depth: h.d, storey1: 3.6, storey2: 3.4, arches: h.arches, loggia: 2.4, plinth: Math.max(0.6, floorY - r.lo + 0.3), wallColor: h.color, roofTile: h.tile, steps: false, aged: 0.25, agedSeed: h.w * 7 });
    v.position.set(cx, floorY, cz); v.rotation.y = h.rot; v.name = h.name; grp.add(v);
    const dz = v.userData.door.z as number; grp.add(stairsDown(H, cx + nx * dz, cz + nz * dz, nx, nz, ux, uz, floorY - 0.06, v.userData.door.width, stoneM, `${h.name}门前台阶`));
  }
  // ---- 费城观象台（1913，1937 毁）：石砌圆台、圆楼、金属圆顶 [推测]；台基高出门前地面约 1 米，靠山一边埋进坡里 ----
  {
    const [cx, cz] = ZJ.observatory.c, r = range(cx, cz, 0, -4.5, 4.5, -4.5, 4.5), y = H(cx, cz + 6) + 1.0;
    const o = new THREE.Group(); o.name = '费城观象台';
    const brick = new THREE.MeshStandardMaterial({ color: '#a2604a', roughness: 0.9 }), dome = new THREE.MeshStandardMaterial({ color: '#8d9496', roughness: 0.4, metalness: 0.6, userData: { envScale: 0.6 } });
    o.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(9, y - r.lo + 0.6, 9).translate(0, -(y - r.lo + 0.6) / 2, 0), stoneM), { name: '台' }));
    o.add(Object.assign(new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.8, 6.5, 24).translate(0, 3.2, 0), brick), { name: '圆楼' }));
    o.add(Object.assign(new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.1, 0.3, 24).translate(0, 6.55, 0), stoneM), { name: '檐' }));
    o.add(Object.assign(new THREE.Mesh(new THREE.SphereGeometry(2.7, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 6.75, 0), dome), { name: '圆顶' }));
    o.position.set(cx, y, cz); o.traverse((q) => { if (q instanceof THREE.Mesh) { q.castShadow = q.receiveShadow = true; } }); grp.add(o);
    grp.add(stairsDown(H, cx, cz + 4.5, 0, 1, 1, 0, y - 0.06, 2.4, stoneM, '观象台台阶'));
  }
  // ---- 树：1919 年山上基本是光的，只在楼边零星几棵小树 ----
  {
    const bark = barkMaterial(), kinds = ['camphor', 'sweetgum', 'kuzhu'] as const, mats = new Map<string, THREE.Material>();
    let sd = 41; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    const anchors = [...ZJ.halls.map((h) => ({ c: h.c, rr: h.w / 2 + 8 })), ...ZJ.houses.map((h) => ({ c: h.c, rr: h.w / 2 + 6 }))];
    const blocked = (x: number, z: number) => [...ZJ.halls.map((h) => ({ c: h.c, rr: h.w / 2 + 5 })), ...ZJ.houses.map((h) => ({ c: h.c, rr: h.w / 2 + 3 })), { c: F.c, rr: F.size / 2 * 1.45 }, { c: ZJ.observatory.c, rr: 7 }].some((b) => Math.hypot(x - b.c[0], z - b.c[1]) < b.rr) || H(x, z) < 3;
    let k = 0;
    for (let tries = 0; tries < 600 && k < 30; tries++) {
      const an = anchors[Math.floor(r() * anchors.length)], a = r() * Math.PI * 2, d = an.rr + r() * 10, x = an.c[0] + Math.cos(a) * d, z = an.c[1] + Math.sin(a) * d; if (blocked(x, z)) continue;
      const kind = kinds[Math.floor(r() * kinds.length)]; if (!mats.has(kind)) mats.set(kind, createLeafMaterial(SPECIES[kind].tint, speciesLeafTexture(kind)));
      const { trunk, leaves } = buildSpeciesTree(kind, 5100 + k * 13, { height: 4 + r() * 4, detail: 'low' }); // 1911 年才盖：小树
      const t = new THREE.Group(); t.add(new THREE.Mesh(trunk, bark), new THREE.Mesh(leaves, mats.get(kind)!)); t.position.set(x, surf(x, z) - 0.2, z); t.rotation.y = k * 2.1; t.name = `树·${kind}`;
      t.traverse((q) => { if (q instanceof THREE.Mesh) q.castShadow = true; }); grp.add(t); k++;
    }
  }
  return grp;
}
