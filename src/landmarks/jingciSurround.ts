import * as THREE from 'three';
import { recomputeTerrainNormals } from '../scene/terrainNormals';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildTree, SHAPES, rng } from '../generators/tree';
import { leafMaterial, barkMaterial } from '../scene/vegetation';

/**
 * 净慈寺寺外（2026-12-03，用户："如何从净慈连线到前面的雷峰塔的碑亭子"、"要不要在净慈加一些绿化"）：
 * 湖边土路、万工池、碑亭前石板路、碑亭东边上塔的石阶路、寺东侧门到东院的石板路、寺后山坡的树林。
 * 依据：二我轩 1911《南屏晚钟》（寺前石板广场 → 土路 → 碑亭）、1937 年地图（路北万工池、南屏晚钟，虚线小路上山到塔）、
 * 鲍希曼 256（石阶路从山脚白墙东边弯上去）、《杭州佛教史》（碑亭"于万工池北"，1933 修马路才移到山门前）。走向、宽度 [推测]。
 * 世界坐标。地面高度一律用地形网格的实际高度（meshHeight），寺院范围压低过的地形也对得上。
 */
export interface JingciSurround {
  road: { pts: [number, number][]; width: number };
  pond: { ring: [number, number][] };
  pavilionPath: { pts: [number, number][]; width: number };
  eastLink: { pts: [number, number][]; width: number };
  stairs: { pts: [number, number][]; width: number };
  forest: { x0: number; x1: number; z0: number; z1: number; count: number; seed: number };
}

type Meta = { nx: number; nz: number; x0: number; z0: number; cell: number };

/** 地形网格在 (x, z) 处的实际高度：和网格的三角剖分一致（每格 a-d-b、b-d-e 两个三角形） */
export function meshHeight(mesh: THREE.Mesh, m: Meta): (x: number, z: number) => number {
  const pa = (mesh.geometry as THREE.BufferGeometry).getAttribute('position') as THREE.BufferAttribute;
  return (x, z) => {
    const fx = THREE.MathUtils.clamp((x - m.x0) / m.cell, 0, m.nx - 1.001), fz = THREE.MathUtils.clamp((z - m.z0) / m.cell, 0, m.nz - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, a = j * m.nx + i;
    const ya = pa.getY(a), yb = pa.getY(a + 1), yd = pa.getY(a + m.nx), ye = pa.getY(a + m.nx + 1);
    return u + v <= 1 ? ya + (yb - ya) * u + (yd - ya) * v : ye + (yd - ye) * (1 - u) + (yb - ye) * (1 - v);
  };
}

function inside(r: [number, number][], x: number, z: number) {
  let c = false;
  for (let a = 0, b = r.length - 1; a < r.length; b = a++) { const [xi, zi] = r[a], [xj, zj] = r[b]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; }
  return c;
}
/** 点到折线的距离 */
export function distToPolyline(pts: [number, number][], x: number, z: number) {
  let d = Infinity;
  for (let k = 0; k < pts.length - 1; k++) {
    const [ax, az] = pts[k], [bx, bz] = pts[k + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
    d = Math.min(d, Math.hypot(ax + t * dx - x, az + t * dz - z));
  }
  return d;
}

/** 顺地面铺的带子（路面）：沿折线每 1 米一段、横向约每米一段，离地 off；贴图按米（一张 tile 米） */
function strip(pts: [number, number][], W: number, h: (x: number, z: number) => number, off: number, tile: number): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [];
  let s0 = 0;
  for (let k = 0; k < pts.length - 1; k++) {
    const [ax, az] = pts[k], [bx, bz] = pts[k + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L)), nx = -(bz - az) / L, nz = (bx - ax) / L;
    const P = (t: number, l: number) => { const x = ax + (bx - ax) * t + nx * l, z = az + (bz - az) * t + nz * l; return [x, h(x, z) + off, z]; };
    const nc = Math.max(3, Math.ceil(W)); // 横向约每米一段（广场 56 米宽，只分 3 段时跟不上地面起伏，草从中间顶出来）
    for (let i = 0; i < n; i++) for (let c = 0; c < nc; c++) {
      const t0 = i / n, t1 = (i + 1) / n, l0 = -W / 2 + (c * W) / nc, l1 = -W / 2 + ((c + 1) * W) / nc;
      const q = [P(t0, l0), P(t1, l0), P(t0, l1), P(t1, l1)], u = [[s0 + t0 * L, l0], [s0 + t1 * L, l0], [s0 + t0 * L, l1], [s0 + t1 * L, l1]];
      for (const idx of [0, 2, 1, 1, 2, 3]) { pos.push(...q[idx]); uv.push(u[idx][0] / tile, u[idx][1] / tile); }
    }
    s0 += L;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** 石阶路：沿折线每 0.42 米一块条石（宽 W、厚 0.3），顶面按地面高度，坡陡的地方就是一级级台阶 */
function stairs(pts: [number, number][], W: number, h: (x: number, z: number) => number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < pts.length - 1; k++) {
    const [ax, az] = pts[k], [bx, bz] = pts[k + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 0.42));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, y = h(x, z);
      const b = new THREE.BoxGeometry(W + (((i * 7 + k) % 3) - 1) * 0.08, 0.5, L / n + 0.02);
      b.rotateY(Math.atan2(bx - ax, bz - az));
      b.translate(x, y + 0.08 - 0.25, z);
      parts.push(b.toNonIndexed());
    }
  }
  return mergeGeometries(parts);
}

/**
 * 万工池（2026-12-03 第二版，用户："水池大小和围栏不同""水要反光倒映，和西湖一样，就是没有波浪"）：
 * 第一版只压了池里的网格点，池边一圈地形斜着高出水面，水面比石岸小一圈。现在：
 * 水面 = 池边地面的中位数 L；池里的网格点压到 L − 1.5，池外 12.6 米（一格）内的点压到 L − 0.3（池周围一圈平地，比水面略低），
 * 这样池里任何一处地形都在水面下，水一直铺到石岸；keep 里的点（碑亭、白墙底下）不动。
 * 水面本身由 main.ts 用 createCanalWater 做（和西湖同一套水、静水、单独一面镜子在池水高度）。这里返回池岸和水面三角形。
 */
function pond(ring: [number, number][], mesh: THREE.Mesh, m: Meta, h0: (x: number, z: number) => number, stone: THREE.Material, keep: (x: number, z: number) => boolean): { group: THREE.Group; waterY: number; waterPos: number[]; carved: number } {
  const grp = new THREE.Group();
  grp.name = '万工池';
  const gs: number[] = [];
  for (let k = 0; k < ring.length; k++) { const [ax, az] = ring[k], [bx, bz] = ring[(k + 1) % ring.length]; for (let t = 0; t < 1; t += 0.1) gs.push(h0(ax + (bx - ax) * t, az + (bz - az) * t)); }
  gs.sort((u, v) => u - v);
  const L = gs[Math.floor(gs.length / 2)], water = L;
  const pa = (mesh.geometry as THREE.BufferGeometry).getAttribute('position') as THREE.BufferAttribute;
  let n = 0;
  const xs = ring.map((q) => q[0]), zs = ring.map((q) => q[1]), E = m.cell * 1.01;
  for (let j = Math.floor((Math.min(...zs) - 2 * E - m.z0) / m.cell); j <= Math.ceil((Math.max(...zs) + 2 * E - m.z0) / m.cell); j++) {
    for (let i = Math.floor((Math.min(...xs) - 2 * E - m.x0) / m.cell); i <= Math.ceil((Math.max(...xs) + 2 * E - m.x0) / m.cell); i++) {
      const k = j * m.nx + i, x = pa.getX(k), z = pa.getZ(k);
      const inP = inside(ring, x, z), d = inP ? 0 : distToPolyline([...ring, ring[0]], x, z);
      if (!inP && (d > 2 * E || keep(x, z))) continue;
      // 池里压到 L − 1.5；池外一格内整平到 L − 0.3；一到两格之间取原地面和平地的一半，接回坡上（12-03 用户：放生池好像是斜的——池子坐在坡上，四周的地斜）
      pa.setY(k, inP ? L - 1.5 : d <= E ? L - 0.3 : (pa.getY(k) + L - 0.3) / 2);
      n++;
    }
  }
  if (n) { pa.needsUpdate = true; recomputeTerrainNormals(mesh.geometry); }
  // 池岸：条石墙，压顶比水面高 0.3，往下砌到水面下 1.6；宽 0.7，墙中线在池边线上
  const parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < ring.length; k++) {
    const [ax, az] = ring[k], [bx, bz] = ring[(k + 1) % ring.length], Lk = Math.hypot(bx - ax, bz - az);
    const b = new THREE.BoxGeometry(0.7, 1.9, Lk + 0.7);
    b.rotateY(Math.atan2(bx - ax, bz - az));
    b.translate((ax + bx) / 2, water + 0.3 - 0.95, (az + bz) / 2);
    parts.push(b.toNonIndexed());
  }
  const wall = new THREE.Mesh(mergeGeometries(parts), stone);
  wall.castShadow = wall.receiveShadow = true;
  grp.add(wall);
  // 水面三角形（世界坐标），铺到池边线（石岸里侧被墙盖住，不留缝）
  const pts = ring.map(([x, z]) => new THREE.Vector2(x, z));
  const tris = THREE.ShapeUtils.triangulateShape(pts, []);
  const waterPos: number[] = [];
  for (const t of tris) for (const idx of t) waterPos.push(pts[idx].x, water, pts[idx].y);
  return { group: grp, waterY: water, waterPos, carved: n };
}

export function createJingciSurround(S: JingciSurround, o: {
  mesh: THREE.Mesh; meta: Meta; stone: THREE.Material; slab: THREE.Material; dirt: THREE.Texture;
  avoid: (x: number, z: number) => boolean;
  /** 点在西湖里（土路过夕照山南脚那条水湾要架桥） */
  inLake: (x: number, z: number) => boolean;
  /** 不许压的地形（碑亭、白墙底下） */
  keep: (x: number, z: number) => boolean;
  /** 门前广场（世界坐标矩形）、广场材质；中轴主路从广场北沿铺到山门台阶前（axis：x、z0、z1、宽、材质） */
  plaza: { x0: number; x1: number; z0: number; z1: number; mat: THREE.Material };
  axis: { x: number; z0: number; z1: number; width: number; mat: THREE.Material };
}): THREE.Group & { userData: { pondWaterPos: number[]; pondWaterY: number } } {
  const grp = new THREE.Group();
  grp.name = '净慈寺寺外';
  // 万工池先做（要压地形），路、小路再按压过的网格高度铺
  const h0 = meshHeight(o.mesh, o.meta);
  const p = pond(S.pond.ring, o.mesh, o.meta, h0, o.stone, o.keep);
  grp.add(p.group);
  grp.userData.pondWaterPos = p.waterPos;
  grp.userData.pondWaterY = p.waterY;
  const h = meshHeight(o.mesh, o.meta);

  // 门前广场：贴地铺，离地 6 厘米，和湖边土路齐平（第一版在寺里挤出成石台，比路高出一截）
  {
    const P = o.plaza, xm = (P.x0 + P.x1) / 2;
    const pl = new THREE.Mesh(strip([[xm, P.z0], [xm, P.z1]], P.x1 - P.x0, h, 0.06, 4), P.mat);
    pl.receiveShadow = true;
    pl.name = '寺前石板广场';
    grp.add(pl);
    const A = o.axis; // 广场上的中轴主路：比广场高 2 厘米，贴图一张 = 路宽 × 4 米
    const ag = strip([[A.x, A.z0], [A.x, A.z1]], A.width, h, 0.08, 4);
    const uv = ag.getAttribute('uv') as THREE.BufferAttribute;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getY(k) * 4 / A.width + 0.5, uv.getX(k)); // strip 的 uv：u 沿路、v 横向 → 换成 u 横向（0–1）、v 沿路
    const am = new THREE.Mesh(ag, A.mat);
    am.receiveShadow = true;
    am.name = '寺前中轴主路';
    grp.add(am);
  }

  // 土路过水湾：沿路每 0.5 米查一次在不在湖里，连续在湖里的一段两头各放宽 2 米架石板平桥（12-03 用户：路断了。
  // 那是今天西湖轮廓伸到夕照山南脚的一条水湾，1937 图这里画着一条细水道通到万工池，路过要有桥）
  const spans: { a: [number, number]; b: [number, number]; ha: number; hb: number }[] = [];
  {
    const R = S.road.pts, samp: [number, number][] = [];
    for (let k = 0; k < R.length - 1; k++) { const [ax, az] = R[k], [bx, bz] = R[k + 1], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5); for (let i = 0; i < n; i++) samp.push([ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n]); }
    let i0 = -1;
    for (let i = 0; i <= samp.length; i++) {
      const wet = i < samp.length && o.inLake(samp[i][0], samp[i][1]);
      if (wet && i0 < 0) i0 = i;
      if (!wet && i0 >= 0) { const a = samp[Math.max(0, i0 - 4)], b = samp[Math.min(samp.length - 1, i + 3)]; spans.push({ a, b, ha: h(a[0], a[1]), hb: h(b[0], b[1]) }); i0 = -1; }
    }
  }
  const onBridge = (x: number, z: number) => {
    for (const sp of spans) {
      const dx = sp.b[0] - sp.a[0], dz = sp.b[1] - sp.a[1], L2 = dx * dx + dz * dz, t = ((x - sp.a[0]) * dx + (z - sp.a[1]) * dz) / L2;
      if (t >= 0 && t <= 1 && Math.abs((x - sp.a[0]) * dz - (z - sp.a[1]) * dx) / Math.sqrt(L2) < S.road.width) return sp.ha + (sp.hb - sp.ha) * t + 0.35;
    }
    return null;
  };
  const hRoad = (x: number, z: number) => onBridge(x, z) ?? h(x, z);
  for (const sp of spans) { // 桥：条石桥面（厚 0.45）+ 两道矮栏石 + 水里每 3 米一个石墩
    const L = Math.hypot(sp.b[0] - sp.a[0], sp.b[1] - sp.a[1]), ang = Math.atan2(sp.b[0] - sp.a[0], sp.b[1] - sp.a[1]), W = S.road.width + 0.6;
    const parts: THREE.BufferGeometry[] = [];
    const n = Math.ceil(L / 1.2);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = sp.a[0] + (sp.b[0] - sp.a[0]) * t, z = sp.a[1] + (sp.b[1] - sp.a[1]) * t, y = sp.ha + (sp.hb - sp.ha) * t + 0.35;
      const deck = new THREE.BoxGeometry(W, 0.45, L / n + 0.02); deck.rotateY(ang); deck.translate(x, y - 0.2, z); parts.push(deck.toNonIndexed());
      for (const sg of [-1, 1]) { const c = new THREE.BoxGeometry(0.3, 0.35, L / n + 0.02); c.translate(sg * (W / 2 - 0.15), 0, 0); c.rotateY(ang); c.translate(x, y + 0.2, z); parts.push(c.toNonIndexed()); }
      if (i % 3 === 1 && o.inLake(x, z)) { const pier = new THREE.BoxGeometry(W - 0.4, y + 2, 0.8); pier.rotateY(ang); pier.translate(x, (y - 2) / 2 - 0.2, z); parts.push(pier.toNonIndexed()); }
    }
    const br = new THREE.Mesh(mergeGeometries(parts), o.stone);
    br.castShadow = br.receiveShadow = true;
    br.name = '水湾石板桥';
    grp.add(br);
  }
  // 湖边土路：路面离地 6 厘米，泥路贴图（白堤的），两边一道矮边沿（照片里路边一条线）
  const dirt = o.dirt.clone(); dirt.wrapS = dirt.wrapT = THREE.RepeatWrapping; dirt.needsUpdate = true;
  const road = new THREE.Mesh(strip(S.road.pts, S.road.width, hRoad, 0.06, 4), new THREE.MeshStandardMaterial({ map: dirt, color: '#c9bea6', roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  road.receiveShadow = true;
  road.name = '湖边土路';
  grp.add(road);
  // 碑亭前石板路、寺东侧门到东院的石板路：条石横铺（贴图），离地 8 厘米
  for (const [path, name] of [[S.pavilionPath, '碑亭前石板路'], [S.eastLink, '东院石板路']] as const) {
    const m = new THREE.Mesh(strip(path.pts, path.width, h, 0.08, 4), o.slab);
    m.receiveShadow = true;
    m.name = name;
    grp.add(m);
  }
  // 上塔的石阶路
  const st = new THREE.Mesh(stairs(S.stairs.pts, S.stairs.width, h), o.stone);
  st.castShadow = st.receiveShadow = true;
  st.name = '上雷峰塔的石阶路';
  grp.add(st);

  // 寺后山坡的树林：在给的范围里随机撒，避开寺院、路、池、石阶
  const f = S.forest, r = rng(f.seed);
  const shapes = ['big', 'mid', 'mid', 'broad', 'tall'] as const;
  const variants = shapes.map((s, i) => buildTree(SHAPES[s], 500 + i * 31));
  const bark = barkMaterial();
  const leafMat = leafMaterial();
  const mats: THREE.Matrix4[][] = shapes.map(() => []);
  let placed = 0;
  for (let tries = 0; tries < f.count * 6 && placed < f.count; tries++) {
    const x = f.x0 + r() * (f.x1 - f.x0), z = f.z0 + r() * (f.z1 - f.z0);
    if (o.avoid(x, z) || distToPolyline(S.road.pts, x, z) < 7 || distToPolyline(S.stairs.pts, x, z) < 5 || inside(S.pond.ring, x, z)) continue;
    const vi = Math.floor(r() * shapes.length), sc = 0.8 + r() * 0.45;
    mats[vi].push(new THREE.Matrix4().compose(new THREE.Vector3(x, h(x, z) - 0.2, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6.28), new THREE.Vector3(sc, sc, sc)));
    placed++;
  }
  variants.forEach((v, i) => {
    if (!mats[i].length) return;
    for (const [geo, mat] of [[v.leaves, leafMat], [v.trunk, bark]] as const) {
      if (!geo) continue;
      const im = new THREE.InstancedMesh(geo, mat, mats[i].length);
      mats[i].forEach((mm, k) => im.setMatrixAt(k, mm));
      // 12-15 用户："墨绿色上面种了很多淡颜色的树，像花菜一样……把它颜色稍微改一改"：叶子压暗、往山上的树（南屏山、夕照山）那种绿靠，每棵深浅差一点；树干不染
      if (mat === leafMat) { const tr = rng(f.seed + 101); mats[i].forEach((_, k) => { const v = 0.85 + tr() * 0.25; im.setColorAt(k, new THREE.Color(0.17 * v, 0.23 * v, 0.12 * v)); }); }
      im.castShadow = true; im.receiveShadow = true;
      im.computeBoundingSphere();
      im.name = '寺后树林';
      grp.add(im);
    }
  });
  return grp as THREE.Group & { userData: { pondWaterPos: number[]; pondWaterY: number } };
}
