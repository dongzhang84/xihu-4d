import * as THREE from 'three';
import { recomputeTerrainNormals } from '../scene/terrainNormals';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createLingyin, createFeilaiRocks, createLingyinGrass, lingyinSlopeMask, lingyinWallsOnSlope, lingyinFrame, lingyinGround, lingyinWaterTris, type LingyinData } from './lingyin';

/**
 * 灵隐寺地基放进主地图（2026-12-04，lingyin 分支。用户："先在 3D 大图上画好灵隐寺的地基，正确找对位置和尺寸"）。
 * 第一步只放地基（台地、挡土墙、石板地、台阶、甬道、寺前路、墙基、溪驳岸、亭台石台、塔幢须弥座）；
 * 第二步（同日，"开始在上面建模吧"）换成设计页 full 那一套：殿、配房、后院、院墙、亭、桥、头山门、塔幢、石栏、香炉、树，
 * 外加飞来峰石灰岩、灌丛和草丛（createFeilaiRocks / createLingyinGrass，和设计页共用；草丛数量 opt.grass，按性能定）。
 *
 * 主地形 12.5 米一格，台地、溪槽落不到格子上。照郭庄（guozhuangPlace.ts）的做法：
 * - 寺院四周（本地 x −165…145、z −95…205 转到世界的外接框，对齐到主地形格线）铺一块 1 米一格的局部地面，
 *   高度用设计页同一套 lingyinGround（自然地形就取主地形网格本身），离框边 25 米内渐变回主地形，接缝对得上；
 *   材质、顶点色、地表权重都取主地形的，改过的地方（削低、填高、台地下）按泥、草重算。
 * - 框里的主地形顶点压到下面（边上一圈不动）；寺院台地、路、溪里的随机树缩成 0，其余按新地面上下挪。
 * - 冷泉溪水面：和西湖同一套水（createCanalWater），单独一面镜子，只画 layer 图层。
 */
export async function placeLingyin(D: LingyinData, terrain: { mesh: THREE.Mesh; meta: { nx: number; x0: number; z0: number; cell: number } }, vegGroup: THREE.Object3D,
  water: { normals: THREE.Texture; sunDir: THREE.Vector3; color: THREE.Color; layer: number; create: typeof import('../scene/water').createCanalWater }, opt: { grass?: number; merge?: boolean; slice?: () => Promise<void> } = {}): Promise<{ group: THREE.Group; waterMesh: THREE.Mesh }> {
  let tS = performance.now();
  const slice = async () => { if (opt.slice && performance.now() - tS > 40) { await opt.slice(); tS = performance.now(); } }; // 分段让帧（?stream 后台补时传，2026-12-07 小步 7）。不给就一口气算完，结果一样

  const F = lingyinFrame(D), mt = terrain.meta, geo = terrain.mesh.geometry as THREE.BufferGeometry;
  const pa = geo.getAttribute('position') as THREE.BufferAttribute, col = geo.getAttribute('color') as THREE.BufferAttribute, spl = geo.getAttribute('splat') as THREE.BufferAttribute;
  const sample = (x: number, z: number, attr: THREE.BufferAttribute, c: number) => {
    const fi = (x - mt.x0) / mt.cell, fj = (z - mt.z0) / mt.cell, i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
    const at = (ii: number, jj: number) => attr.getComponent(jj * mt.nx + ii, c);
    return at(i, j) * (1 - a) * (1 - b) + at(i + 1, j) * a * (1 - b) + at(i, j + 1) * (1 - a) * b + at(i + 1, j + 1) * a * b;
  };
  const natural = (x: number, z: number) => sample(x, z, pa, 1);
  const na = geo.getAttribute('normal') as THREE.BufferAttribute, nrm0 = new Float32Array(na.array as Float32Array); // 压地形以前的法线：接缝两边的光照对上
  const GR = lingyinGround(D, natural);

  // 局部地面范围：本地矩形转到世界的外接框，对齐主地形格线
  const LX0 = -165, LX1 = 145, LZ0 = -95, LZ1 = 205;
  const corners = [[LX0, LZ0], [LX1, LZ0], [LX1, LZ1], [LX0, LZ1]].map(([u, v]) => F.toWorld(u, v));
  const i0 = Math.floor((Math.min(...corners.map((c) => c[0])) - mt.x0) / mt.cell), i1 = Math.ceil((Math.max(...corners.map((c) => c[0])) - mt.x0) / mt.cell);
  const j0 = Math.floor((Math.min(...corners.map((c) => c[1])) - mt.z0) / mt.cell), j1 = Math.ceil((Math.max(...corners.map((c) => c[1])) - mt.z0) / mt.cell);
  const X0 = mt.x0 + i0 * mt.cell, X1 = mt.x0 + i1 * mt.cell, Z0 = mt.z0 + j0 * mt.cell, Z1 = mt.z0 + j1 * mt.cell;
  const SUB = 13, CELL = mt.cell / SUB, NX = (i1 - i0) * SUB, NZ = (j1 - j0) * SUB; // 约 0.96 米一格，正好把主地形一格分成 13 份：框边和主地形格线对齐（按 1 米取整时框边差半米，露出一道沟线）
  const sm = THREE.MathUtils.smoothstep;
  /** 改过的地面：离外接框边 25 米内渐变回主地形（接缝处和主地形同高） */
  const edgeW = (x: number, z: number) => sm(Math.min(x - X0, X1 - x, z - Z0, Z1 - z), 2, 25);
  const ground = (x: number, z: number) => { const [u, v] = F.toLocal(x, z), n = natural(x, z), w = edgeW(x, z); return n + (GR.terrain(u, v) - n) * w; };

  const grp = new THREE.Group(); grp.name = '灵隐寺（主地图）';
  const slope = lingyinSlopeMask(D, GR.cut); // 台地边削出来的坡：地表全换成岩石（设计页同一套），草丛、随机树让开
  (window as unknown as { __lyWallsOnSlope: unknown }).__lyWallsOnSlope = () => lingyinWallsOnSlope(D, slope);
  let keep = new Uint8Array(0);
  {
    const n = (NX + 1) * (NZ + 1), pos = new Float32Array(n * 3), cc = new Float32Array(n * 3), ss = new Float32Array(n * 4);
    for (let j = 0; j <= NZ; j++) { await slice(); for (let i = 0; i <= NX; i++) {
      const k = j * (NX + 1) + i, x = X0 + i * CELL, z = Z0 + j * CELL, y = ground(x, z), n0 = natural(x, z);
      pos.set([x, y, z], 3 * k);
      for (let c = 0; c < 3; c++) cc[3 * k + c] = sample(x, z, col, c);
      // 地表：原样取主地形；削低、填高过的地方（差半米以上）改成草里露泥（台地挡土墙前、路边、溪边）
      const s0 = [0, 1, 2, 3].map((c) => sample(x, z, spl, c)), w = sm(Math.abs(n0 - y), 0.5, 2.5), s1 = [s0[0] + s0[1] * 0.6, s0[1] * 0.4, s0[2], s0[3] + 0.15]; // 削、填得多的地方：林地换成草、多一点泥（原来整片换成浅草泥，比周围亮一档）
      const rk = slope.rock(...F.toLocal(x, z)); // 削出来的坡：灰色岩石
      for (let c = 0; c < 4; c++) ss[4 * k + c] = (s0[c] * (1 - w) + s1[c] * w) * (1 - rk) + (c === 2 ? rk : 0);
    } }
    // 只在"改过高度"的主地形格子（12.5 米）里铺局部地面，外加一圈：没改过的地方照旧露主地形（框内一整块都换掉时，整片山坡的光照和框外不一样，框边一道线）
    const CI = i1 - i0, CJ = j1 - j0, edited = new Uint8Array(CI * CJ);
    for (let cj = 0; cj < CJ; cj++) for (let ci = 0; ci < CI; ci++) { let mx = 0; for (let b2 = 0; b2 <= SUB; b2++) for (let a2 = 0; a2 <= SUB; a2++) { const k = (cj * SUB + b2) * (NX + 1) + ci * SUB + a2, x = pos[3 * k], z = pos[3 * k + 2]; mx = Math.max(mx, Math.abs(pos[3 * k + 1] - natural(x, z))); } if (mx > 0.02) edited[cj * CI + ci] = 1; }
    keep = new Uint8Array(CI * CJ);
    for (let cj = 0; cj < CJ; cj++) for (let ci = 0; ci < CI; ci++) if (edited[cj * CI + ci]) for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const a2 = ci + di, b2 = cj + dj; if (a2 >= 0 && a2 < CI && b2 >= 0 && b2 < CJ) keep[b2 * CI + a2] = 1; }
    const idxL: number[] = [];
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { if (!keep[Math.floor(j / SUB) * CI + Math.floor(i / SUB)]) continue; const a = j * (NX + 1) + i, b = a + 1, d = a + NX + 1, e = d + 1; idxL.push(a, d, b, b, d, e); }
    const idx = new Uint32Array(idxL);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(cc, 3)); g.setAttribute('splat', new THREE.BufferAttribute(ss, 4));
    g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals();
    { // 法线：框边 12 米内、以及没改过高度的地方，用主地形原来的法线（1 米格子和 12.5 米格子的法线不一样，框边会出现一道亮线、框里整片发浅）
      const pos = g.getAttribute('position').array as Float32Array, gn = g.getAttribute('normal') as THREE.BufferAttribute, v = new THREE.Vector3(), m = new THREE.Vector3();
      for (let j = 0; j <= NZ; j++) { await slice(); for (let i = 0; i <= NX; i++) {
        const x = X0 + i * CELL, z = Z0 + j * CELL, k0 = j * (NX + 1) + i, w = Math.min(sm(Math.min(x - X0, X1 - x, z - Z0, Z1 - z), 0, 12), sm(Math.abs(pos[3 * k0 + 1] - natural(x, z)), 0.05, 0.8)); if (w >= 1) continue; // 没改过的地面用主地形原来的法线（光照和框外一模一样）；改过的（台地、路、溪）用自己的
        const k = j * (NX + 1) + i, fi = (x - mt.x0) / mt.cell, fj = (z - mt.z0) / mt.cell, ii = Math.floor(fi), jj = Math.floor(fj), a2 = fi - ii, b2 = fj - jj;
        m.set(0, 0, 0); for (const [di, dj, ww] of [[0, 0, (1 - a2) * (1 - b2)], [1, 0, a2 * (1 - b2)], [0, 1, (1 - a2) * b2], [1, 1, a2 * b2]] as const) { const q = 3 * ((jj + dj) * mt.nx + ii + di); m.x += nrm0[q] * ww; m.y += nrm0[q + 1] * ww; m.z += nrm0[q + 2] * ww; }
        v.fromBufferAttribute(gn, k).lerp(m.normalize(), 1 - w).normalize(); gn.setXYZ(k, v.x, v.y, v.z);
      } }
    }
    const land = new THREE.Mesh(g, terrain.mesh.material); land.name = '灵隐寺局部地面（1 米）'; land.receiveShadow = true; land.userData.noCastShadow = true; grp.add(land);
  }
  // 地基：设计页 foundation 那一套（对象的地面 = 设计页 ground，台地上是台面；框边渐变只影响地形，地基都在框中间）
  const stone = new THREE.MeshStandardMaterial({ color: '#5f5b53', roughness: 0.95 });
  await slice();
  const found = createLingyin(D, { stone, ground: GR.ground, terraceY: GR.terraceY }, 'full');
  found.name = '灵隐寺'; grp.add(found);
  if (opt.merge !== false) mergeStatic(found); // 同材质的静态网格合成一个（570 多个网格 → 几十个，绘制次数从远处看也少；叠面检查要用 ?lymerge=0 不合的）
  // 飞来峰石、灌丛、草丛：地面高取主场景这块局部地面（框外就是主地形）
  const terrLocal = (lx: number, lz: number) => ground(...F.toWorld(lx, lz));
  await slice();
  const rocks = createFeilaiRocks(D, terrLocal); grp.add(rocks);
  await slice();
  if ((opt.grass ?? 0) > 0) { const gt = createLingyinGrass(D, terrLocal, opt.grass!, slope.inBand); gt.name = '灵隐草丛'; grp.add(gt); }
  // 冷泉溪水面
  const waterMesh = water.create(lingyinWaterTris(D), { normals: water.normals, sunDir: water.sunDir, waterColor: water.color, layer: water.layer, near: (p) => p.y < 400 && Math.hypot(p.x - D.origin[0], p.z - D.origin[1]) < 600 });
  waterMesh.name = '冷泉溪水面';

  // 随机树：寺院台地、寺前路、溪、门前广场里的缩成 0；其余按新地面上下挪（压地形以前算）
  {
    const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), p = new THREE.Vector3(), todo: [THREE.InstancedMesh, number, THREE.Matrix4][] = [];
    vegGroup.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m4); p.setFromMatrixPosition(m4);
        if (p.x <= X0 || p.x >= X1 || p.z <= Z0 || p.z >= Z1) continue;
        const [u, v] = F.toLocal(p.x, p.z);
        const inTemple = D.terraces.some((q) => u > q.x0 - 3 && u < q.x1 + 3 && v > q.z0 - 3 && v < q.z1 + 3);
        const onRoad = Math.abs(v + 40) < 6 && u > -160 && u < 155, nearWall = D.walls.lines.some((L) => L.some((q, k) => k > 0 && segD(u, v, L[k - 1], q) < 2.5));
        const y = ground(p.x, p.z);
        if (inTemple || onRoad || nearWall || slope.inBand(u, v) || y < D.waterY + 0.3) { todo.push([o, i, zero]); continue; }
        const dy = y - natural(p.x, p.z);
        if (Math.abs(dy) > 0.02) { const m = m4.clone(); m.elements[13] += dy; todo.push([o, i, m]); }
      }
    });
    for (const [o, i, m] of todo) { o.setMatrixAt(i, m); o.instanceMatrix.needsUpdate = true; }
    vegGroup.traverse((o) => { if (o instanceof THREE.InstancedMesh) o.computeBoundingSphere(); });
  }
  // 主地形：框里的顶点压到局部地面下面（边上一圈不动）
  await slice();
  { // 主地形：四周四个格子都铺了局部地面的顶点才压下去（局部地面边上的顶点不动，接缝对得上）
    const CI = i1 - i0, CJ = j1 - j0, kp = (ci: number, cj: number) => ci >= 0 && ci < CI && cj >= 0 && cj < CJ && keep[cj * CI + ci] === 1;
    for (let j = j0 + 1; j < j1; j++) for (let i = i0 + 1; i < i1; i++) { const ci = i - i0, cj = j - j0; if (kp(ci - 1, cj - 1) && kp(ci, cj - 1) && kp(ci - 1, cj) && kp(ci, cj)) { const k = j * mt.nx + i; pa.setY(k, Math.min(pa.getY(k), 30)); } }
  }
  pa.needsUpdate = true; recomputeTerrainNormals(geo);
  // 没压的主地形顶点（框外一圈、框里没铺局部地面的地方）法线还原成压之前的：主地形后面别的景点（净慈寺、杭州城）还会重算法线，所以挂成函数，全部建完再调一次
  const restoreNormals = () => {
    for (let j = j0 - 1; j <= j1 + 1; j++) for (let i = i0 - 1; i <= i1 + 1; i++) { const k = j * mt.nx + i; if (pa.getY(k) <= 30.0001 && i > i0 && i < i1 && j > j0 && j < j1) continue; const q = 3 * k; na.setXYZ(k, nrm0[q], nrm0[q + 1], nrm0[q + 2]); } // 没压的顶点（框外一圈、框里没铺局部地面的地方）法线还原
    na.needsUpdate = true;
  };
  restoreNormals(); grp.userData.restoreNormals = restoreNormals;
  grp.userData.box = { X0, X1, Z0, Z1 };
  { // 相机限高用的地面（main.ts 按它，不按主地形原来的高度：后院削低了十来米，按原来的山顶相机进不了后院）
    const lp = (grp.children[0] as THREE.Mesh).geometry.getAttribute('position') as THREE.BufferAttribute;
    grp.userData.surfaceAt = (x: number, z: number) => {
      const fi = (x - X0) / CELL, fj = (z - Z0) / CELL; if (fi < 0 || fj < 0 || fi >= NX || fj >= NZ) return NaN;
      const i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j, k = j * (NX + 1) + i, y = (q: number) => lp.getY(q);
      return y(k) * (1 - a) * (1 - b) + y(k + 1) * a * (1 - b) + y(k + NX + 1) * (1 - a) * b + y(k + NX + 2) * a * b;
    };
  }
  (window as unknown as { __lyGrp: THREE.Object3D }).__lyGrp = grp; // 调试
  // 自查：殿、房（userData.kind）底面和脚下地面（局部地面 + 台地石板，从上往下打）差多少；正 = 悬空，负 = 埋进去
  (window as unknown as { __lingyinContact: () => unknown }).__lingyinContact = () => {
    const out: [string, number, number][] = [], rc = new THREE.Raycaster(), bx = new THREE.Box3(), c = new THREE.Vector3(), hosts: THREE.Object3D[] = [];
    grp.updateMatrixWorld(true);
    const ks: THREE.Object3D[] = []; found.traverse((o) => { if (o !== found && o.userData?.kind) ks.push(o); });
    found.children.forEach((o) => { if (!ks.includes(o)) hosts.push(o); }); hosts.push(grp.children[0]);
    for (const k of ks) {
      bx.setFromObject(k); bx.getCenter(c); const hy: number[] = [];
      for (const [fx, fz] of [[0, 0], [0.3, 0.3], [-0.3, 0.3], [0.3, -0.3], [-0.3, -0.3]]) {
        rc.set(new THREE.Vector3(c.x + (bx.max.x - bx.min.x) * fx, bx.max.y + 50, c.z + (bx.max.z - bx.min.z) * fz), new THREE.Vector3(0, -1, 0));
        const h = rc.intersectObjects(hosts, true).find((q) => q.point.y < bx.min.y + 3); if (h) hy.push(h.point.y);
      }
      out.push([k.name || k.userData.kind, +(bx.min.y - Math.max(...hy)).toFixed(2), +(bx.min.y - Math.min(...hy)).toFixed(2)]);
    }
    return out;
  };
  // 自查：框边一圈，主地形现在的高度和局部地面边上的高度差多少（加载完以后别的步骤要是又改了主地形，这里看得出来）
  (window as unknown as { __lingyinSeam: () => number[] }).__lingyinSeam = () => {
    const land = grp.children[0] as THREE.Mesh, lp = land.geometry.getAttribute('position') as THREE.BufferAttribute; let mx = 0, sum = 0, n = 0;
    for (let i = 0; i <= NX; i++) for (const j of [0, NZ]) { const k = j * (NX + 1) + i, d = Math.abs(lp.getY(k) - sample(lp.getX(k), lp.getZ(k), pa, 1)); mx = Math.max(mx, d); sum += d; n++; }
    for (let j = 0; j <= NZ; j++) for (const i of [0, NX]) { const k = j * (NX + 1) + i, d = Math.abs(lp.getY(k) - sample(lp.getX(k), lp.getZ(k), pa, 1)); mx = Math.max(mx, d); sum += d; n++; }
    return [+mx.toFixed(3), +(sum / n).toFixed(3), n];
  };
  return { group: grp, waterMesh };
}
const segD = (x: number, z: number, a: [number, number], b: [number, number]) => { const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L2)); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); };

/**
 * 同材质、同阴影设置、同顶点属性的静态网格合成一个（灵隐寺主场景，2026-12-04）。
 * 不动：InstancedMesh、多材质网格、透明和 alphaTest 的（树叶、标签）。带 userData.kind 的（殿、房，自查按它找）各自在自己里面合，kind 留在它身上。
 * 合完以后各殿的名字没了，叠面检查（只查不同网格之间）要在不合并的版本上做（?lymerge=0）。
 */
/** 材质"长得一样"就算同一种（各构件各自 new 材质，按 uuid 分几乎合不了） */
function matKey(m: THREE.Material): string {
  const q = m as THREE.MeshStandardMaterial & { [k: string]: unknown }, tex = (t: unknown) => (t as THREE.Texture | null)?.uuid ?? '-';
  return [q.type, q.color?.getHexString(), q.emissive?.getHexString(), q.roughness, q.metalness, q.side, q.vertexColors, q.flatShading, q.polygonOffset, q.polygonOffsetFactor, q.polygonOffsetUnits,
    q.depthWrite, q.opacity, tex(q.map), tex(q.normalMap), tex(q.roughnessMap), tex(q.bumpMap), tex(q.aoMap), tex(q.alphaMap), q.normalScale?.x, q.bumpScale, JSON.stringify(q.userData), q.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile ? q.uuid : ''].join(',');
}
export function mergeStatic(root: THREE.Object3D, inner = false, leaves = false): void { /* 刘庄也用（2026-12-04）；leaves：alphaTest 的树叶也合（不透明裁剪，不涉及排序；刘庄几十棵树各自一网格，绘制次数多） */
  root.updateMatrixWorld(true);
  if (!inner) { const ks: THREE.Object3D[] = []; root.traverse((o) => { if (o !== root && o.userData?.kind && !ks.some((k) => isAncestor(k, o))) ks.push(o); }); for (const k of ks) mergeStatic(k, true, leaves); }
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), bins = new Map<string, { mat: THREE.Material; cast: boolean; recv: boolean; geos: THREE.BufferGeometry[]; src: THREE.Mesh[] }>();
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh || Array.isArray(o.material) || !o.visible) return;
    const m = o.material as THREE.Material & { alphaTest?: number };
    if (m.transparent || (!leaves && (m.alphaTest ?? 0) > 0)) return;
    for (let q: THREE.Object3D | null = o; q && q !== root; q = q.parent) if (q.userData?.kind) return; // 在 kind 物体里面合过了
    const g0 = o.geometry as THREE.BufferGeometry; if (g0.morphAttributes.position) return;
    const g = (g0.index ? g0.toNonIndexed() : g0.clone()); g.clearGroups(); g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    const key = matKey(m) + '|' + o.castShadow + o.receiveShadow + '|' + Object.keys(g.attributes).sort().map((k) => k + g.getAttribute(k).itemSize).join(',');
    let b = bins.get(key); if (!b) bins.set(key, (b = { mat: m, cast: o.castShadow, recv: o.receiveShadow, geos: [], src: [] }));
    b.geos.push(g); b.src.push(o);
  });
  for (const b of bins.values()) {
    if (b.src.length < 2) { b.geos[0].dispose(); continue; }
    const merged = mergeGeometries(b.geos); if (!merged) continue;
    for (const o of b.src) o.removeFromParent();
    for (const g of b.geos) g.dispose();
    const mesh = new THREE.Mesh(merged, b.mat); mesh.castShadow = b.cast; mesh.receiveShadow = b.recv; mesh.name = '合并（' + b.src[0].name + ' 等 ' + b.src.length + ' 个）';
    root.add(mesh);
  }
}
const isAncestor = (a: THREE.Object3D, o: THREE.Object3D) => { for (let q = o.parent; q; q = q.parent) if (q === a) return true; return false; };
