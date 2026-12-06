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
  // 法向在路拐弯前后 ±45 米内平滑过渡（2026-12-05 用户截图闪烁：花市路口拐 32°，法向一下跳过去，湖一侧几十米长的横带交叉折叠，草坪自己叠成几层）
  const smoothN = (z: number): P2 => { let sx = 0, sz = 0; for (let dz = -45; dz <= 45; dz += 3) { const w = 46 - Math.abs(dz), q = along(Math.max(HUBIN.z0, Math.min(R[R.length - 1][1], z + dz))).n; sx += q[0] * w; sz += q[1] * w; } const l = Math.hypot(sx, sz); return [sx / l, sz / l]; };
  for (let z = HUBIN.z0; z <= HUBIN.z1; z += 3) {
    const { p } = along(z), n = smoothN(z); const e: P2 = [p[0] + n[0] * HUBIN.roadHalf, p[1] + n[1] * HUBIN.roadHalf];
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
function wallAlong(pts: P2[], y0: (x: number, z: number) => number, y1: (x: number, z: number) => number, off: number, t: number, ext = 0.02): THREE.BufferGeometry { // ext：每段两头多出的长度（相邻段接缝；两道墙沿同一条线时要错开 5 厘米以上，不然端面同平面闪烁）
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az); if (L < 0.05) continue;
    const ux = (bx - ax) / L, uz = (bz - az) / L, nx = -uz, nz = ux; // 左法向
    const mx = (ax + bx) / 2 + nx * off, mz = (az + bz) / 2 + nz * off, lo = Math.min(y0(ax, az), y0(bx, bz)), hi = (y1(ax, az) + y1(bx, bz)) / 2;
    const b = new THREE.BoxGeometry(L + ext, hi - lo, t); b.rotateY(-Math.atan2(uz, ux)); b.translate(mx, (hi + lo) / 2, mz);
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
    const lawn = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex('textures/ground/grass.jpg', 1), color: '#a8cf78', roughness: 1, side: THREE.DoubleSide })); // 贴图偏黄褐，压绿
    lawn.name = '草坪'; lawn.receiveShadow = true; grp.add(lawn);
    // 自检：草坪横带有没有翻折（相邻两条交叉，三角朝向反了 → 同一张网格自己叠，闪烁；叠面检查只查不同网格之间，查不到）
    let pz = 0, nz2 = 0; for (let t = 0; t < idx.length; t += 3) { const [a2, b2, c2] = [idx[t], idx[t + 1], idx[t + 2]].map((v) => [pos[v * 3], pos[v * 3 + 2]]); const cr = (b2[0] - a2[0]) * (c2[1] - a2[1]) - (b2[1] - a2[1]) * (c2[0] - a2[0]); if (cr > 1e-6) pz++; else if (cr < -1e-6) nz2++; }
    const flip = Math.min(pz, nz2);
    if (flip) console.warn(`湖滨公园草坪：${flip} 个三角翻折（会叠面闪烁）`);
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
    for (let i = 0; i < n; i++) { if (nearJetty(zOf(i), 2.4)) { if (cur.length > 1) runs.push(cur); cur = []; } else cur.push(shore[i]); } // 矮墙用和驳岸同一条岸线、同一套逐段法线，往岸上退 8 厘米（原来按平滑法线挪点，有几段面和驳岸面重合，闪烁）
    if (cur.length > 1) runs.push(cur);
    const wallMat = new THREE.MeshStandardMaterial({ map: tex('textures/stone/wall.jpg', 1), color: '#a8a296', roughness: 0.95 }), cap = new THREE.MeshStandardMaterial({ color: '#8c867b', roughness: 0.95 }); // 压顶石：素色（贴图在窄顶面上拉成条纹）
    for (const r of runs) {
      grp.add(Object.assign(new THREE.Mesh(wallAlong(r, () => T - 0.1, () => T + 0.15 + HUBIN.parapetH - 0.08, -(HUBIN.parapetT / 2 + 0.08), HUBIN.parapetT, 0.14), wallMat), { name: '临湖矮墙', castShadow: true, receiveShadow: true }));
      grp.add(Object.assign(new THREE.Mesh(wallAlong(r, () => T + 0.15 + HUBIN.parapetH - 0.08, () => T + 0.15 + HUBIN.parapetH, -(HUBIN.parapetT / 2 + 0.08), HUBIN.parapetT + 0.08, 0.26), cap), { name: '矮墙压顶石', castShadow: true }));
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
    // 船不画（12-05 用户：“湖上的船别画了”）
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
      // 山石一长溜（照片：草坪当中一溜十来块，大的齐腰高），顺着岸的方向摆，约 9 米长
      const [anx, anz] = nrm[i], tx = -anz, tz = anx; // 沿岸方向
      for (let r = 0; r < 16; r++) {
        const u = (r / 15 - 0.5) * 9 + Math.sin(r * 3.1 + p) * 0.6, v = Math.sin(r * 1.7 + p * 2) * 1.1, w = 0.7 + ((r * 13 + p) % 7) * 0.16 + (Math.abs(r - 7) < 3 ? 0.4 : 0);
        rocks.push(limestone(w, w * (0.55 + (r % 3) * 0.2), w * 0.85, 300 + p * 31 + r * 7).rotateY(r * 2.39 + p).translate(cx + tx * u + anx * v, y - 0.1, cz + tz * u + anz * v));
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
  // 砖边花坛（照片前景：两三层砖高的矮墙围一块，接着门垛；文字“杂植花卉”）：每个路口门里两边各一个，每园当中再一个；里面种矮花
  {
    const soil = new THREE.MeshStandardMaterial({ color: '#5e5040', roughness: 1 });
    const walls: THREE.BufferGeometry[] = [], soils: THREE.BufferGeometry[] = [], flowers: { p: THREE.Vector3; c: number }[] = [];
    const STONES = Array.from({ length: 12 }, (_, k) => limestone(1, 1, 1, 900 + k * 13, { detail: 3 })); // 花坛边石样板（单位大小，下面缩放）
    const COLS = [0xc23a48, 0xe0a33a, 0xe8e2d0, 0xb0569c, 0xd9682e]; let sd = 7; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    const bed = (i: number, off: number, L: number, Wd: number) => { // i 第几个断面，off 离路边往园里多远（米），L 沿岸长，Wd 宽
      const [ex, ez] = east[i], [nx, nz] = nrm[i], tx = -nz, tz = nx, cx = ex + nx * (off + Wd / 2), cz = ez + nz * (off + Wd / 2), y = surf(cx, cz), ang = Math.atan2(tx, tz) - Math.PI / 2;
      const h = 0.15; // 土面比草坪高 15 厘米
      // 一圈乱石边（半埋，大小、朝向、高低都不一样，挨着放）
      const ca = Math.cos(ang), sa = Math.sin(ang), place = (u: number, v: number) => {
        const sw = 0.34 + r() * 0.22, sh = 0.2 + r() * 0.16, sd = 0.28 + r() * 0.14, wx = cx + ca * u + sa * v, wz = cz - sa * u + ca * v;
        walls.push(STONES[Math.floor(r() * STONES.length)].clone().scale(sw, sh, sd).rotateY(ang + (r() - 0.5) * 0.5).translate(wx, surf(wx, wz) + sh * 0.25 - 0.04, wz));
      };
      for (let u = -L / 2; u <= L / 2 + 0.01; u += 0.36 + r() * 0.08) { place(u, -Wd / 2); place(u, Wd / 2); }
      for (let v = -Wd / 2 + 0.4; v < Wd / 2 - 0.2; v += 0.36 + r() * 0.08) { place(-L / 2, v); place(L / 2, v); }
      soils.push(new THREE.BoxGeometry(L - 0.3, 0.25, Wd - 0.3).translate(0, y + h - 0.125, 0).rotateY(ang).translate(cx, 0, cz));
      for (let k = 0; k < L * Wd * 3.2; k++) { const u = (r() - 0.5) * (L - 0.5), v = (r() - 0.5) * (Wd - 0.5); flowers.push({ p: new THREE.Vector3(cx + Math.cos(-ang) * u - Math.sin(-ang) * v, y + h - 0.05, cz + Math.sin(-ang) * u + Math.cos(-ang) * v), c: COLS[Math.floor(r() * COLS.length)] }); }
    };
    for (const st of HUBIN.streets) for (const dz of [-9, 9]) { const i = Math.round((st.z + dz - HUBIN.z0) / 3); if (i > 1 && i < n - 2) bed(i, 1.5, 7, 3); }
    const parks = [HUBIN.z0, ...HUBIN.streets.map((s2) => s2.z), HUBIN.z1].sort((a, b) => a - b);
    for (let p = 0; p + 1 < parks.length; p++) { if (parks[p + 1] - parks[p] < 60) continue; for (const f of [0.28, 0.72]) { const i = Math.round((parks[p] + (parks[p + 1] - parks[p]) * f - HUBIN.z0) / 3); bed(i, 4, 5, 2.4); } }
    grp.add(Object.assign(new THREE.Mesh(mergeGeometries(walls), limestoneMaterial()), { name: '花坛边石', castShadow: true, receiveShadow: true }));
    grp.add(Object.assign(new THREE.Mesh(mergeGeometries(soils), soil), { name: '花坛土', receiveShadow: true }));
    // 花：一簇簇矮花（绿叶团 + 顶上一点花色），实例化
    const leafG = new THREE.IcosahedronGeometry(0.16, 0).scale(1, 0.7, 1), flowerG = new THREE.IcosahedronGeometry(0.07, 0);
    const lm = new THREE.InstancedMesh(leafG, new THREE.MeshStandardMaterial({ color: '#4d6a34', roughness: 0.9, flatShading: true }), flowers.length);
    const fm = new THREE.InstancedMesh(flowerG, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8 }), flowers.length);
    const m4 = new THREE.Matrix4(), col = new THREE.Color();
    flowers.forEach((f, k) => { m4.makeTranslation(f.p.x, f.p.y + 0.12, f.p.z); lm.setMatrixAt(k, m4); m4.makeTranslation(f.p.x, f.p.y + 0.26, f.p.z); fm.setMatrixAt(k, m4); fm.setColorAt(k, col.setHex(f.c)); });
    lm.name = '花叶'; fm.name = '花'; grp.add(lm, fm);
  }
  // 老树（旗营时代留下来的：照片右边一棵粗老树，远处成丛）：靠路一侧 3–9 米、路口两边成丛；靠湖一侧只有新栽的小树
  {
    const bark = barkMaterial(), kinds = ['camphor', 'sweetgum', 'camphor', 'kuzhu'] as const, mats = new Map<string, THREE.Material>();
    let sd = 19; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    const isGate = (z: number) => HUBIN.streets.some((s2) => Math.abs(s2.z - z) < 6), nearBed = (z: number) => HUBIN.streets.some((s2) => Math.abs(Math.abs(s2.z - z) - 9) < 5);
    let k = 0;
    for (let z = HUBIN.z0 + 6; z < HUBIN.z1 - 4; z += 20 + r() * 18) { // 12-05 用户：大树太多，间距从 7–16 米拉到 20–38 米
      if (isGate(z) || nearBed(z) || nearJetty(z, 6)) continue;
      const near = HUBIN.streets.some((s2) => Math.abs(s2.z - z) < 30); if (!near && r() < 0.6) continue; // 路口一带多些，园中间稀
      const i = Math.round((z - HUBIN.z0) / 3), [ex, ez] = east[i], [nx, nz] = nrm[i], off = 3 + r() * 6, x = ex + nx * off, zz = ez + nz * off;
      const kind = kinds[Math.floor(r() * kinds.length)]; if (!mats.has(kind)) mats.set(kind, createLeafMaterial(SPECIES[kind].tint, speciesLeafTexture(kind)));
      const { trunk, leaves } = buildSpeciesTree(kind, 8800 + k * 17, { height: 10 + r() * 7, detail: 'high' });
      const t = new THREE.Group(); t.add(new THREE.Mesh(trunk, bark), new THREE.Mesh(leaves, mats.get(kind)!)); t.position.set(x, surf(x, zz) - 0.1, zz); t.rotation.y = k * 1.9; t.name = `老树·${kind}`; grp.add(t); k++;
    }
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
    const brick = new THREE.MeshStandardMaterial({ color: '#6b6257', roughness: 0.95 }), piers: THREE.BufferGeometry[] = [];
    for (const s of HUBIN.streets) for (const dz of [-3.8, 3.8]) {
      const i = Math.round((s.z + dz - HUBIN.z0) / 3); if (i < 0 || i >= n) continue; const [x, z] = east[i], y = surf(x, z) - 0.05;
      piers.push(new THREE.BoxGeometry(0.5, 1.6, 0.5).translate(x, y + 0.75, z), new THREE.BoxGeometry(0.62, 0.1, 0.62).translate(x, y + 1.6, z));
    }
    grp.add(Object.assign(new THREE.Mesh(mergeGeometries(piers), brick), { name: '路口砖门垛', castShadow: true }));
  }
  grp.traverse((o) => { if (o instanceof THREE.Mesh && o.castShadow === false && o.name !== '竹篱笆') o.receiveShadow = true; });
  return grp;
}
