import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildSpeciesTree, speciesLeafTexture, SPECIES } from '../generators/speciesTree';
import { barkMaterial, createLeafMaterial } from '../scene/vegetation';
import { limestone, limestoneMaterial } from './sanshengshi';

/**
 * 湖滨公园（一至五公园，约 1915；2026-12-05 设计稿 design/hubinpark.html，待审，不进主地图）。
 * 考据（docs/research/湖滨公园.md 摘要）：1912–1913 拆钱塘门—涌金门城墙，城基修湖滨路，路西临湖辟公园（“离湖岸起 20 公尺之地辟为公园，平草设栏，杂植花卉，设置座椅”），
 * 南起邮电路口（一公园）北到长生路口（五公园），船埠一至五埠。
 * 形制照 Turner（YMCA）相册约 1913–1915 照片“Public garden, or park, on lake front”（Commons，CC BY 4.0）：
 * 草坪平铺、中间一堆山石；临湖一道齐腰石矮墙（不是铁链栏杆——铁链、红漆铁椅、电灯柱是 1928 年整修后）；沿墙一排刚栽的细树，拿杆子撑着；
 * 靠路一侧竹篱笆，路口砖砌门垛；湖边泊一条带一排窗的大船（画舫）。
 * 不做（晚于 1915）：公众运动场（1919）、陈英士像、北伐纪念塔（1928–29）、六公园（1927–30）、法国梧桐（1920 年代）、亭子。
 * [推测]：每园长度、码头位置（一二之间、三四之间、五公园北）、树种（照片里像落叶小乔木，用枫香苗）、石凳样式。
 * 坐标是世界坐标（x 东 z 南）。湖滨路中线 = 1915 城基线（data/geo/city-1915.json 西墙临湖段北）。
 */
type P2 = [number, number];
export const HUBIN = {
  /** 湖滨路中线（城基线，北 → 南） */
  road: [[671, 110], [797, 304], [918, 507], [1026, 652], [1110, 770], [1120, 926]] as P2[],
  roadHalf: 5, // 公园东边 = 路中线往湖那边 5 米
  z0: 128, z1: 860, // 公园南北范围（北到长生路口北边码头，南到一公园南边——再往南是 1919 年才建的公众运动场，空着）
  /** 横路通到湖滨路的口（今天位置，OSM）：路口开门、门垛 */
  streets: [{ name: '长生路', z: 175 }, { name: '学士路', z: 340 }, { name: '平海路', z: 505 }, { name: '仁和路', z: 640 }, { name: '花市路', z: 770 }],
  /** 码头（石阶下水） */
  jetties: [{ name: '五埠', z: 140 }, { name: '三埠', z: 420 }, { name: '一埠', z: 705 }],
  top: 0.95, // 驳岸顶（水面 0）
  parapetH: 0.8, parapetT: 0.34,
};

/** 公园东边线（路西边）和湖岸线：从路中线往西（垂直路）找地形 0.15 米等高线 */
export function hubinLines(H: (x: number, z: number) => number) {
  const R = HUBIN.road, east: P2[] = [], shore: P2[] = [], nrm: P2[] = [];
  const along = (z: number): { p: P2; n: P2 } => { // 路中线上这个 z 的点和朝湖法向
    for (let i = 0; i + 1 < R.length; i++) {
      const [ax, az] = R[i], [bx, bz] = R[i + 1];
      if (z >= az && z <= bz) { const t = (z - az) / (bz - az), L = Math.hypot(bx - ax, bz - az); let nx = -(bz - az) / L, nz = (bx - ax) / L; if (nx > 0) { nx = -nx; nz = -nz; } return { p: [ax + (bx - ax) * t, z], n: [nx, nz] }; }
    }
    return { p: R[R.length - 1], n: [-1, 0] };
  };
  for (let z = HUBIN.z0; z <= HUBIN.z1; z += 3) {
    const { p, n } = along(z); const e: P2 = [p[0] + n[0] * HUBIN.roadHalf, p[1] + n[1] * HUBIN.roadHalf];
    let d = HUBIN.roadHalf; while (d < 120 && H(p[0] + n[0] * d, p[1] + n[1] * d) > 0.15) d += 0.5;
    east.push(e); shore.push([p[0] + n[0] * d, p[1] + n[1] * d]); nrm.push(n);
  }
  // 湖岸线平滑（等高线有锯齿、有小湾）：滑动平均两遍；离路至少 14 米（公园至少这么深）
  for (let pass = 0; pass < 3; pass++) {
    const s = shore.map((q) => [...q] as P2);
    for (let i = 2; i + 2 < shore.length; i++) for (const k of [0, 1]) shore[i][k] = (s[i - 2][k] + s[i - 1][k] + s[i][k] + s[i + 1][k] + s[i + 2][k]) / 5;
  }
  for (let i = 0; i < shore.length; i++) { const [ex, ez] = east[i], [nx, nz] = nrm[i]; const d = (shore[i][0] - ex) * nx + (shore[i][1] - ez) * nz; if (d < 14) shore[i] = [ex + nx * 14, ez + nz * 14]; }
  return { east, shore, nrm };
}

const tl = new THREE.TextureLoader();
function tex(path: string, rep: number): THREE.Texture { const t = tl.load(`${import.meta.env.BASE_URL}${path}`); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.repeat.set(rep, rep); return t; }

/** 沿折线拉一道竖墙（矩形截面），UV 用米 */
function wallAlong(pts: P2[], y0: (x: number, z: number) => number, y1: (x: number, z: number) => number, off: number, t: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az); if (L < 0.05) continue;
    const ux = (bx - ax) / L, uz = (bz - az) / L, nx = -uz, nz = ux; // 左法向
    const mx = (ax + bx) / 2 + nx * off, mz = (az + bz) / 2 + nz * off, lo = Math.min(y0(ax, az), y0(bx, bz)), hi = (y1(ax, az) + y1(bx, bz)) / 2;
    const b = new THREE.BoxGeometry(L + 0.02, hi - lo, t); b.rotateY(-Math.atan2(uz, ux)); b.translate(mx, (hi + lo) / 2, mz);
    const uv = b.getAttribute('uv') as THREE.BufferAttribute, p = b.getAttribute('position');
    for (let k = 0; k < uv.count; k++) uv.setXY(k, (p.getX(k) * ux + p.getZ(k) * uz) / 1.5 + p.getZ(k) * nz * 0, p.getY(k) / 1.5);
    parts.push(b);
  }
  return mergeGeometries(parts);
}

/** 竹篱笆贴图（编的竹片，透空） */
function fenceTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d')!;
  g.clearRect(0, 0, 256, 128);
  for (let x = 4; x < 256; x += 9) { g.fillStyle = `rgb(${120 + (x * 7) % 30},${104 + (x * 5) % 24},${70})`; g.fillRect(x, 6 + (x % 3), 4, 122); } // 竖竹片
  g.strokeStyle = '#6e5a3c'; g.lineWidth = 5; for (const y of [30, 90]) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); } // 两道横档
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t;
}

/** 画舫（照片里泊在岸边那条：平底长船，上面一长条船舱，一排玻璃窗，平顶） */
function houseboat(): THREE.Group {
  const g = new THREE.Group(); g.name = '画舫';
  const wood = new THREE.MeshStandardMaterial({ color: '#5a4636', roughness: 0.85 }), white = new THREE.MeshStandardMaterial({ color: '#b9b3a5', roughness: 0.85 });
  const glass = new THREE.MeshStandardMaterial({ color: '#39424a', roughness: 0.3, metalness: 0.1 }), roof = new THREE.MeshStandardMaterial({ color: '#3d3a36', roughness: 0.9 });
  const hull = new THREE.Mesh(new THREE.BoxGeometry(15, 0.9, 3.4), wood); hull.position.y = 0.2; g.add(hull);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(11, 1.9, 2.8), white); cab.position.y = 1.6; g.add(cab);
  for (const s of [-1, 1]) for (let k = 0; k < 9; k++) { const w = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.8), glass); w.position.set(-4.6 + k * 1.15, 1.85, s * 1.41); if (s < 0) w.rotation.y = Math.PI; g.add(w); }
  const top = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.14, 3.2), roof); top.position.y = 2.62; g.add(top);
  return g;
}

export function createHubinPark(G: (x: number, z: number) => number, H: (x: number, z: number) => number): THREE.Group {
  const grp = new THREE.Group(); grp.name = '湖滨公园';
  const { east, shore, nrm } = hubinLines(H), T = HUBIN.top, n = shore.length;
  const zOf = (i: number) => HUBIN.z0 + i * 3;
  /** 园地面：临湖 8 米平（岸顶 + 15 厘米），再往路边顺坡接到路面高（路边那头的地面）。不改地形，园地面盖在上面 */
  const surf = (x: number, z: number): number => {
    const i = Math.max(0, Math.min(n - 1, Math.round((z - HUBIN.z0) / 3))), [sx, sz] = shore[i], [ex, ez] = east[i], [nx, nz] = nrm[i];
    const W = (sx - ex) * nx + (sz - ez) * nz, d = (sx - x) * nx + (sz - z) * nz; // d：离岸（往园里）多远
    const yr = Math.max(G(ex, ez), T) + 0.15, t = THREE.MathUtils.smoothstep(d, 8, Math.max(9, W));
    return T + 0.15 + (yr - T - 0.15) * t;
  };
  const nearJetty = (z: number, w: number) => HUBIN.jetties.some((j) => Math.abs(j.z - z) < w);
  // 草坪：路边到岸，横向 8 段；高 = max(地面, 岸顶) + 3 厘米（不改地形，草坪盖在上面）
  {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [], M = 8;
    for (let i = 0; i < n; i++) for (let k = 0; k <= M; k++) {
      const t = k / M, x = east[i][0] + (shore[i][0] - east[i][0]) * t, z = east[i][1] + (shore[i][1] - east[i][1]) * t;
      pos.push(x, Math.max(surf(x, z), G(x, z) + 0.08), z); uv.push(x / 3, z / 3); // 抬 15 厘米：设计页地形 2 米一格、主图 12.5 米一格，插值不同，低了地面从草坪里冒出来
    }
    for (let i = 0; i + 1 < n; i++) for (let k = 0; k < M; k++) { const a = i * (M + 1) + k, b = a + M + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
    const lawn = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex('textures/ground/grass.jpg', 1), color: '#e6f2b4', roughness: 1, side: THREE.DoubleSide }));
    lawn.name = '草坪'; lawn.receiveShadow = true; grp.add(lawn);
  }
  // 临湖步道：矮墙里侧 1.2 米宽的土路（踩实的泥土，压在草坪上 4 厘米）
  {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let i = 0; i < n; i++) { const [nx, nz] = nrm[i]; for (const o of [-HUBIN.parapetT - 1.3, -HUBIN.parapetT - 0.05]) { const x = shore[i][0] + nx * o, z = shore[i][1] + nz * o; pos.push(x, surf(x, z) + 0.04, z); uv.push(x / 2, z / 2); } }
    for (let i = 0; i + 1 < n; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
    grp.add(Object.assign(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex('textures/ground/path.jpg', 1), color: '#a3a39a', roughness: 1, side: THREE.DoubleSide })), { name: '临湖步道', receiveShadow: true }));
  }
  // 条石驳岸（水下 1.5 米到岸顶）+ 齐腰石矮墙（码头处断开）
  {
    const stone = new THREE.MeshStandardMaterial({ map: tex('textures/stone/wall.jpg', 1), color: '#b3ada2', roughness: 0.95 });
    const rev = wallAlong(shore, () => -1.5, () => T, -0.3, 0.6);
    grp.add(Object.assign(new THREE.Mesh(rev, stone), { name: '条石驳岸' }));
    const runs: P2[][] = []; let cur: P2[] = [];
    for (let i = 0; i < n; i++) { if (nearJetty(zOf(i), 2.4)) { if (cur.length > 1) runs.push(cur); cur = []; } else { const [nx, nz] = nrm[i]; cur.push([shore[i][0] - nx * (HUBIN.parapetT / 2 + 0.02), shore[i][1] - nz * (HUBIN.parapetT / 2 + 0.02)]); } }
    if (cur.length > 1) runs.push(cur);
    const wallMat = new THREE.MeshStandardMaterial({ map: tex('textures/stone/wall.jpg', 1), color: '#a8a296', roughness: 0.95 }), cap = new THREE.MeshStandardMaterial({ color: '#8c867b', roughness: 0.95 }); // 压顶石：素色（贴图在窄顶面上拉成条纹）
    for (const r of runs) {
      grp.add(Object.assign(new THREE.Mesh(wallAlong(r, () => T - 0.1, () => T + 0.15 + HUBIN.parapetH - 0.08, 0, HUBIN.parapetT), wallMat), { name: '临湖矮墙', castShadow: true, receiveShadow: true }));
      grp.add(Object.assign(new THREE.Mesh(wallAlong(r, () => T + 0.15 + HUBIN.parapetH - 0.08, () => T + 0.15 + HUBIN.parapetH, 0, HUBIN.parapetT + 0.08), cap), { name: '矮墙压顶石', castShadow: true }));
    }
  }
  // 码头：岸边开口，石阶往湖里下到水面（宽 3 米，6 级）+ 两边挡墙
  {
    const st = new THREE.MeshStandardMaterial({ map: tex('textures/stone/deck.jpg', 1), color: '#bab4a8', roughness: 0.9 }), parts: THREE.BufferGeometry[] = [];
    for (const j of HUBIN.jetties) {
      const i = Math.round((j.z - HUBIN.z0) / 3); if (i < 0 || i >= n) continue;
      const [sx, sz] = shore[i], [nx, nz] = nrm[i], ang = Math.atan2(nx, nz), N = 6, tread = 0.38;
      for (let k = 0; k < N; k++) {
        const top = T + 0.15 - (k + 1) * (T + 0.3) / N, d = 0.2 + k * tread;
        const b = new THREE.BoxGeometry(3, top + 1.6, tread + 0.02); b.translate(0, (top - 1.6) / 2, d + tread / 2); b.rotateY(ang); b.translate(sx, 0, sz); parts.push(b);
      }
      for (const s of [-1, 1]) { const b = new THREE.BoxGeometry(0.35, T + 1.6 + 0.3, N * tread + 0.2); b.translate(s * 1.68, (T + 0.3 - 1.6) / 2, 0.1 + (N * tread) / 2); b.rotateY(ang); b.translate(sx, 0, sz); parts.push(b); }
    }
    grp.add(Object.assign(new THREE.Mesh(mergeGeometries(parts), st), { name: '码头石阶', castShadow: true, receiveShadow: true }));
    // 中间那个码头（三埠）泊一条画舫，一埠泊两条小划子（简化：平底小船）
    const j3 = HUBIN.jetties[1], i3 = Math.round((j3.z - HUBIN.z0) / 3), [x3, z3] = shore[i3], [nx3, nz3] = nrm[i3];
    const hb = houseboat(); hb.position.set(x3 + nx3 * 5.5 + nz3 * 9, 0, z3 + nz3 * 5.5 - nx3 * 9); hb.rotation.y = Math.atan2(nx3, nz3) + Math.PI / 2; grp.add(hb);
    const j1 = HUBIN.jetties[2], i1 = Math.round((j1.z - HUBIN.z0) / 3), [x1, z1] = shore[i1], [nx1, nz1] = nrm[i1];
    const boatMat = new THREE.MeshStandardMaterial({ color: '#4e3d2f', roughness: 0.85 });
    for (const [o, a] of [[4.5, 0.2], [6.5, -0.15]] as const) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(6, 0.45, 1.5), boatMat); b.position.set(x1 + nx1 * o - nz1 * 3, 0.12, z1 + nz1 * o + nx1 * 3); b.rotation.y = Math.atan2(nx1, nz1) + Math.PI / 2 + a; b.name = '小划子'; grp.add(b);
    }
  }
  // 沿矮墙一排新栽的细树（杆子撑着）：每 9 米一棵，离墙 2.2 米
  {
    const bark = barkMaterial(), leaf = createLeafMaterial(SPECIES.sweetgum.tint, speciesLeafTexture('sweetgum')), stakeMat = new THREE.MeshStandardMaterial({ color: '#7a6448', roughness: 0.9 });
    const stakes: THREE.BufferGeometry[] = [];
    let k = 0;
    for (let i = 1; i < n; i += 3) {
      if (nearJetty(zOf(i), 4)) continue;
      const [nx, nz] = nrm[i], x = shore[i][0] - nx * 2.2, z = shore[i][1] - nz * 2.2, y = surf(x, z), h = 3.6 + ((k * 37) % 10) / 10;
      const { trunk, leaves } = buildSpeciesTree('sweetgum', 9100 + k * 13, { height: h, detail: 'low' });
      const t = new THREE.Group(); t.add(new THREE.Mesh(trunk, bark), new THREE.Mesh(leaves, leaf)); t.position.set(x, y, z); t.rotation.y = k * 2.1; t.name = '新栽小树'; grp.add(t);
      for (let s = 0; s < 3; s++) { const a = (s / 3) * Math.PI * 2 + k, c = new THREE.CylinderGeometry(0.025, 0.03, 1.9, 5); c.rotateZ(0.32); c.rotateY(a); c.translate(x + Math.cos(a) * 0.32, y + 0.85, z - Math.sin(a) * 0.32); stakes.push(c); }
      k++;
    }
    grp.add(Object.assign(new THREE.Mesh(mergeGeometries(stakes), stakeMat), { name: '树撑杆' }));
  }
  // 草坪中间一堆山石（每园一堆，椭圆小土台上）、石凳（面朝湖）
  {
    const rocks: THREE.BufferGeometry[] = [], bench: THREE.BufferGeometry[] = [];
    const parks = [HUBIN.z0, ...HUBIN.streets.map((s) => s.z), HUBIN.z1].sort((a, b) => a - b);
    for (let p = 0; p + 1 < parks.length; p++) {
      const zm = (parks[p] + parks[p + 1]) / 2, i = Math.min(n - 1, Math.round((zm - HUBIN.z0) / 3)); if (parks[p + 1] - parks[p] < 30) continue;
      const [ex, ez] = east[i], [sx, sz] = shore[i], cx = ex + (sx - ex) * 0.5, cz = ez + (sz - ez) * 0.5, y = surf(cx, cz);
      for (let r = 0; r < 9; r++) {
        const a = r * 2.39 + p, rr = 0.6 + (r % 4) * 0.7, w = 0.6 + ((r * 13 + p) % 7) * 0.12;
        rocks.push(limestone(w, w * (0.6 + (r % 3) * 0.25), w * 0.8, 300 + p * 31 + r * 7).rotateY(a).translate(cx + Math.cos(a) * rr * 1.6, y - 0.08, cz + Math.sin(a) * rr));
      }
      for (const f of [-0.3, 0.3]) { // 两张石凳：步道里侧，面朝湖
        const ii = Math.min(n - 1, Math.max(0, i + Math.round((f * (parks[p + 1] - parks[p])) / 3))); const [nx, nz] = nrm[ii], bx = shore[ii][0] - nx * 2.0, bz = shore[ii][1] - nz * 2.0, by = surf(bx, bz), ang = Math.atan2(nx, nz) + Math.PI / 2;
        const seat = new THREE.BoxGeometry(1.8, 0.1, 0.45).translate(0, 0.45, 0), l1 = new THREE.BoxGeometry(0.16, 0.42, 0.4).translate(-0.7, 0.2, 0), l2 = l1.clone().translate(1.4, 0, 0);
        for (const q of [seat, l1, l2]) bench.push(q.rotateY(ang).translate(bx, by, bz));
      }
    }
    grp.add(Object.assign(new THREE.Mesh(mergeGeometries(rocks), limestoneMaterial()), { name: '草坪山石', castShadow: true, receiveShadow: true }));
    grp.add(Object.assign(new THREE.Mesh(mergeGeometries(bench), new THREE.MeshStandardMaterial({ map: tex('textures/stone/deck.jpg', 1), color: '#c2bcb0', roughness: 0.9 })), { name: '石凳', castShadow: true }));
  }
  // 靠路一侧竹篱笆（高 1 米），路口断开立两根砖门垛
  {
    const fmat = new THREE.MeshStandardMaterial({ map: fenceTexture(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.95 });
    const isGate = (z: number) => HUBIN.streets.some((s) => Math.abs(s.z - z) < 3.5);
    const pos: number[] = [], uv: number[] = [], idx: number[] = []; let acc = 0;
    for (let i = 0; i + 1 < n; i++) {
      const [ax, az] = east[i], [bx, bz] = east[i + 1], L = Math.hypot(bx - ax, bz - az);
      if (!isGate(zOf(i)) && !isGate(zOf(i + 1))) {
        const ya = surf(ax, az) - 0.05, yb = surf(bx, bz) - 0.05, b = pos.length / 3;
        pos.push(ax, ya, az, bx, yb, bz, bx, yb + 1.05, bz, ax, ya + 1.05, az); uv.push(acc / 2, 0, (acc + L) / 2, 0, (acc + L) / 2, 1, acc / 2, 1); idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
      acc += L;
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
    grp.add(Object.assign(new THREE.Mesh(geo, fmat), { name: '竹篱笆' }));
    const brick = new THREE.MeshStandardMaterial({ color: '#8a8378', roughness: 0.95 }), piers: THREE.BufferGeometry[] = [];
    for (const s of HUBIN.streets) for (const dz of [-3.8, 3.8]) {
      const i = Math.round((s.z + dz - HUBIN.z0) / 3); if (i < 0 || i >= n) continue; const [x, z] = east[i], y = surf(x, z) - 0.05;
      piers.push(new THREE.BoxGeometry(0.5, 1.6, 0.5).translate(x, y + 0.75, z), new THREE.BoxGeometry(0.62, 0.1, 0.62).translate(x, y + 1.6, z));
    }
    grp.add(Object.assign(new THREE.Mesh(mergeGeometries(piers), brick), { name: '路口砖门垛', castShadow: true }));
  }
  grp.traverse((o) => { if (o instanceof THREE.Mesh && o.castShadow === false && o.name !== '竹篱笆') o.receiveShadow = true; });
  return grp;
}
