import * as THREE from 'three';
import { runStepsSliced } from '../scene/steps';
import { recomputeTerrainNormals } from '../scene/terrainNormals';
import { liuzhuangSteps, liuGround, liuIsland, liuInGarden, liuWaterTris, type LiuData } from './liuzhuang';
import { polyDist, mudPatches } from '../design/terrainPatch';
import { mergeStatic } from './lingyinPlace';

/**
 * 刘庄（水竹居）地基放进主地图（2026-12-04，liuzhuang 分支。用户批准："先打地基，位置要对"）。
 * 设计页 design/liuzhuang.html 的 foundation 那一套：驳岸、临水平台（开口、石阶）、台基、院子铺地、园路、码头、墙基、月华池；不放房子、亭、桥、树。
 * 照灵隐寺（lingyinPlace.ts）的做法：
 * - 园子四周（设计页同一个框，对齐主地形格线）铺约 0.96 米一格的局部地面，高度用设计页同一套 liuGround（自然地形取主地形网格本身），
 *   离框边 25 米内渐变回主地形；只铺改过高度的主地形格子（外加一圈），主地形顶点压到局部地面下面。
 * - 园中大水面就是西湖本身：局部地面低于 0 的地方露出主场景的西湖水面（同一面反光水），不另铺水面，不会两层水叠在一起。
 *   离岛 10 米外、主地形本来就在水下的湖底不动（设计页把整片湖底压到 −1.5，看不见，主场景不必改）。
 * - 月华池（比湖面高 1.2 米）单独一面镜子（createCanalWater），只画 layer 图层。
 * - 园里、水里的随机树缩成 0，其余按新地面上下挪。
 */
export async function placeLiuzhuang(D: LiuData, terrain: { mesh: THREE.Mesh; meta: { nx: number; x0: number; z0: number; cell: number } }, vegGroup: THREE.Object3D,
  water: { normals: THREE.Texture; sunDir: THREE.Vector3; color: THREE.Color; layer: number; create: typeof import('../scene/water').createCanalWater }, opt: { foundation?: boolean; merge?: boolean; slice?: () => Promise<void> } = {}): Promise<{ group: THREE.Group; waterMesh: THREE.Mesh }> {
  let tS = performance.now();
  const slice = async () => { if (opt.slice && performance.now() - tS > 40) { await opt.slice(); tS = performance.now(); } }; // 分段让帧（?stream 后台补时传，2026-12-07 小步 7）。不给就一口气算完，结果一样

  const mt = terrain.meta, geo = terrain.mesh.geometry as THREE.BufferGeometry;
  const pa = geo.getAttribute('position') as THREE.BufferAttribute, col = geo.getAttribute('color') as THREE.BufferAttribute, spl = geo.getAttribute('splat') as THREE.BufferAttribute;
  const sample = (x: number, z: number, attr: THREE.BufferAttribute, c: number) => {
    const fi = (x - mt.x0) / mt.cell, fj = (z - mt.z0) / mt.cell, i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
    const at = (ii: number, jj: number) => attr.getComponent(jj * mt.nx + ii, c);
    return at(i, j) * (1 - a) * (1 - b) + at(i + 1, j) * a * (1 - b) + at(i, j + 1) * (1 - a) * b + at(i + 1, j + 1) * a * b;
  };
  const natural = (x: number, z: number) => sample(x, z, pa, 1);
  const na = geo.getAttribute('normal') as THREE.BufferAttribute, nrm0 = new Float32Array(na.array as Float32Array);
  const GR = liuGround(D, natural);
  const i0 = Math.floor((-1720 - mt.x0) / mt.cell), i1 = Math.ceil((-1340 - mt.x0) / mt.cell), j0 = Math.floor((2000 - mt.z0) / mt.cell), j1 = Math.ceil((2620 - mt.z0) / mt.cell);
  const X0 = mt.x0 + i0 * mt.cell, X1 = mt.x0 + i1 * mt.cell, Z0 = mt.z0 + j0 * mt.cell, Z1 = mt.z0 + j1 * mt.cell;
  const SUB = 13, CELL = mt.cell / SUB, NX = (i1 - i0) * SUB, NZ = (j1 - j0) * SUB;
  const sm = THREE.MathUtils.smoothstep;
  const edgeW = (x: number, z: number) => sm(Math.min(x - X0, X1 - x, z - Z0, Z1 - z), 2, 25);
  const isl = (x: number, z: number) => Math.min(polyDist(D.islands.A, x, z), polyDist(D.islands.B, x, z));
  // 省时间（第二步，原来这一步 1.3 秒）：离两岛外接框 12 米以外、又不在丁家山脚那块（外接框）里的点，设计地面只可能是湖底，不必算岸线距离
  const bb = (P: [number, number][], m: number) => { let a = 1e9, b = -1e9, c = 1e9, e = -1e9; for (const [x, z] of P) { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, z); e = Math.max(e, z); } return [a - m, b + m, c - m, e + m]; };
  const IB = bb([...D.islands.A, ...D.islands.B], 0), WB = bb(D.westShore, 0);
  const inB = (B: number[], x: number, z: number) => x > B[0] && x < B[1] && z > B[2] && z < B[3];
  const bDist = (x: number, z: number) => Math.hypot(Math.max(IB[0] - x, 0, x - IB[1]), Math.max(IB[2] - z, 0, z - IB[3]));
  const design = (x: number, z: number) => {
    const n = natural(x, z);
    if (bDist(x, z) > 12 && !inB(WB, x, z)) return n < 0 ? n : -1.5; // 同 liuGround：岛外、西岸外是湖底（离岛 10 米外原来就在水下的照旧）
    const g = GR.terrain(x, z); if (g < 0 && n < 0 && !liuIsland(D, x, z) && isl(x, z) > 10) return n; return g;
  };
  const ground = (x: number, z: number) => { const n = natural(x, z), w = edgeW(x, z); return n + (design(x, z) - n) * w; };

  const T: [string, number][] = [['start', performance.now()]], tm = (n: string) => T.push([n, Math.round(performance.now() - T[0][1])]);
  const grp = new THREE.Group(); grp.name = '刘庄（主地图）';
  let keep = new Uint8Array(0), mism: string[] = [], patchPos = new Float32Array(0);
  {
    const n = (NX + 1) * (NZ + 1), pos = new Float32Array(n * 3); patchPos = pos; const cc = new Float32Array(n * 3), ss = new Float32Array(n * 4);
    // 地面高：先算隔一个的格点；四角都和主地形一样的小方块，里面的点直接取主地形（结果和逐点算一样，省大半时间：原来 0.8 秒）
    const Y = new Float32Array(n), same = new Uint8Array(n);
    for (let j = 0; j <= NZ; j += 2) { await slice(); for (let i = 0; i <= NX; i += 2) { const k = j * (NX + 1) + i, x = X0 + i * CELL, z = Z0 + j * CELL, y = ground(x, z); Y[k] = y; same[k] = Math.abs(y - natural(x, z)) < 1e-6 ? 1 : 0; } }
    for (let j = 0; j <= NZ; j++) { await slice(); for (let i = 0; i <= NX; i++) {
      if (i % 2 === 0 && j % 2 === 0) continue;
      const k = j * (NX + 1) + i, x = X0 + i * CELL, z = Z0 + j * CELL, ia = i - (i % 2), ja = j - (j % 2), ib = Math.min(ia + 2, NX - (NX % 2)), jb = Math.min(ja + 2, NZ - (NZ % 2));
      const ok = same[ja * (NX + 1) + ia] && same[ja * (NX + 1) + ib] && same[jb * (NX + 1) + ia] && same[jb * (NX + 1) + ib] && ib >= i && jb >= j;
      Y[k] = ok ? natural(x, z) : ground(x, z);
    } }
    for (let j = 0; j <= NZ; j++) { await slice(); for (let i = 0; i <= NX; i++) {
      const k = j * (NX + 1) + i, x = X0 + i * CELL, z = Z0 + j * CELL, y = Y[k], n0 = natural(x, z);
      pos.set([x, y, z], 3 * k);
      for (let c = 0; c < 3; c++) cc[3 * k + c] = sample(x, z, col, c);
      const s0 = [0, 1, 2, 3].map((c) => sample(x, z, spl, c)), w = sm(Math.abs(n0 - y), 0.3, 1.5);
      let s1: number[];
      if (y < 0.3) s1 = [0, 0, 0.2, 0.8]; // 水下、入水处：泥
      else if (liuInGarden(D, x, z)) { const m = 0.6 * mudPatches(x, z); s1 = [1 - m, 0, 0, m]; } // 园里草地，自然露泥
      else s1 = [s0[0] + s0[1] * 0.6, s0[1] * 0.4, s0[2], s0[3] + 0.15];
      const ww = liuInGarden(D, x, z) ? 1 : w;
      for (let c = 0; c < 4; c++) ss[4 * k + c] = s0[c] * (1 - ww) + s1[c] * ww;
    } }
    tm('grid');
    { // 自查（压主地形以前）：主地形原来是陆地、设计成了水，或反过来，按 40 米一格数（每 4 个格点取一个）
      const bins = new Map<string, number>();
      for (let j = 0; j <= NZ; j += 4) for (let i = 0; i <= NX; i += 4) { const k = j * (NX + 1) + i, x = pos[3 * k], z = pos[3 * k + 2], nn = natural(x, z), y = pos[3 * k + 1]; const kind = nn > 0.2 && y < 0 ? '原陆地→水' : nn < 0 && y > 0.2 ? '原水→陆地' : ''; if (!kind) continue; const key = kind + ' ' + Math.round(x / 40) * 40 + ',' + Math.round(z / 40) * 40; bins.set(key, (bins.get(key) ?? 0) + 1); }
      mism = [...bins.entries()].map(([k, v]) => k + ' ×' + v).sort();
    }
    const CI = i1 - i0, CJ = j1 - j0, edited = new Uint8Array(CI * CJ);
    for (let cj = 0; cj < CJ; cj++) for (let ci = 0; ci < CI; ci++) { let mx = 0; for (let b2 = 0; b2 <= SUB; b2++) for (let a2 = 0; a2 <= SUB; a2++) { const k = (cj * SUB + b2) * (NX + 1) + ci * SUB + a2; mx = Math.max(mx, Math.abs(pos[3 * k + 1] - natural(pos[3 * k], pos[3 * k + 2]))); } if (mx > 0.02) edited[cj * CI + ci] = 1; }
    keep = new Uint8Array(CI * CJ);
    for (let cj = 0; cj < CJ; cj++) for (let ci = 0; ci < CI; ci++) if (edited[cj * CI + ci]) for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const a2 = ci + di, b2 = cj + dj; if (a2 >= 0 && a2 < CI && b2 >= 0 && b2 < CJ) keep[b2 * CI + a2] = 1; }
    const idxL: number[] = [];
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { if (!keep[Math.floor(j / SUB) * CI + Math.floor(i / SUB)]) continue; const a = j * (NX + 1) + i, b = a + 1, d = a + NX + 1, e = d + 1; idxL.push(a, d, b, b, d, e); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(cc, 3)); g.setAttribute('splat', new THREE.BufferAttribute(ss, 4));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(idxL), 1)); g.computeVertexNormals();
    { // 法线：框边、没改过高度的地方用主地形原来的法线（接缝两边光照一样）
      const gn = g.getAttribute('normal') as THREE.BufferAttribute, v = new THREE.Vector3(), m = new THREE.Vector3();
      for (let j = 0; j <= NZ; j++) { await slice(); for (let i = 0; i <= NX; i++) {
        const x = X0 + i * CELL, z = Z0 + j * CELL, k = j * (NX + 1) + i, w = Math.min(sm(Math.min(x - X0, X1 - x, z - Z0, Z1 - z), 0, 12), sm(Math.abs(pos[3 * k + 1] - natural(x, z)), 0.05, 0.8)); if (w >= 1) continue;
        const fi = (x - mt.x0) / mt.cell, fj = (z - mt.z0) / mt.cell, ii = Math.floor(fi), jj = Math.floor(fj), a2 = fi - ii, b2 = fj - jj;
        m.set(0, 0, 0); for (const [di, dj, q2] of [[0, 0, (1 - a2) * (1 - b2)], [1, 0, a2 * (1 - b2)], [0, 1, (1 - a2) * b2], [1, 1, a2 * b2]] as const) { const q = 3 * ((jj + dj) * mt.nx + ii + di); m.x += nrm0[q] * q2; m.y += nrm0[q + 1] * q2; m.z += nrm0[q + 2] * q2; }
        v.fromBufferAttribute(gn, k).lerp(m.normalize(), 1 - w).normalize(); gn.setXYZ(k, v.x, v.y, v.z);
      } }
    }
    tm('mesh');
    const land = new THREE.Mesh(g, terrain.mesh.material); land.name = '刘庄局部地面（1 米）'; land.receiveShadow = true; land.userData.noCastShadow = true; grp.add(land);
    // 主地形：四周四个格子都铺了局部地面的顶点压到这四格局部地面最低处下面 2 米
    for (let jj = j0 + 1; jj < j1; jj++) for (let ii = i0 + 1; ii < i1; ii++) {
      const ci = ii - i0, cj = jj - j0, kp = (a: number, b: number) => a >= 0 && a < CI && b >= 0 && b < CJ && keep[b * CI + a] === 1;
      if (!(kp(ci - 1, cj - 1) && kp(ci, cj - 1) && kp(ci - 1, cj) && kp(ci, cj))) continue;
      let lo = 1e9; for (let b2 = -SUB; b2 <= SUB; b2++) for (let a2 = -SUB; a2 <= SUB; a2++) lo = Math.min(lo, pos[3 * ((cj * SUB + b2) * (NX + 1) + ci * SUB + a2) + 1]);
      const k = jj * mt.nx + ii; pa.setY(k, Math.min(pa.getY(k), lo - 2));
    }
  }
  tm('press');
  // 第一步只放地基（设计页 ?mode=foundation）；第二步（同日，用户："刘庄地基okay了，开始在上面建模"）放设计页全套：楼、临水楼、长白墙楼和门亭、家祠、水榭、梦香阁、亭、桥、门楼、院墙、内院、树、竹、蕉石
  const stone = new THREE.MeshStandardMaterial({ color: '#6e6a62', roughness: 0.95 });
  // 丁家山脚院墙一道墙专用：大图里实际看得见的地面高（12-04 用户："外面的围墙……怎么在地底下转出来断断续续"——原来按设计地面砌，没铺局部地面的格子露的是主地形，比设计地面高，墙埋进坡里）
  const NATY = (x: number, z: number) => sample(x, z, pa, 1); // 没铺局部地面的格子主地形没压，就是看得见的地面
  const shown = (x: number, z: number) => {
    if (x > X0 && x < X1 && z > Z0 && z < Z1) { const ci = Math.floor((x - X0) / mt.cell), cj = Math.floor((z - Z0) / mt.cell);
      if (keep[cj * (i1 - i0) + ci]) { const fi = (x - X0) / CELL, fj = (z - Z0) / CELL, i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j, Y = (ii: number, jj: number) => patchPos[3 * (jj * (NX + 1) + ii) + 1]; return Y(i, j) * (1 - a) * (1 - b) + Y(i + 1, j) * a * (1 - b) + Y(i, j + 1) * (1 - a) * b + Y(i + 1, j + 1) * a * b; } }
    return NATY(x, z);
  };
  const wallGround = (x: number, z: number) => Math.max(shown(x, z), shown(x + 0.4, z), shown(x - 0.4, z), shown(x, z + 0.4), shown(x, z - 0.4)); // 墙厚两边取高的，坡上那侧不埋
  await slice();
  const found = await runStepsSliced(liuzhuangSteps(D, { stone, groundAt: GR.ground, wallGround, foundation: !!opt.foundation }), slice);
  found.name = '刘庄'; grp.add(found);
  if (opt.merge !== false) mergeStatic(found, false, true); // 同材质的静态网格按房子合并（照灵隐）；叠面检查用 ?lzmerge=0
  tm('found');
  // 月华池水面
  const waterMesh = water.create(liuWaterTris(D), { normals: water.normals, sunDir: water.sunDir, waterColor: water.color, layer: water.layer, near: (p) => p.y < 60 && Math.hypot(p.x - D.shrine.pond[0], p.z - D.shrine.pond[1]) < 120 }); // 池子只有 8 米，镜子多画一遍全场景（远处看不出倒影），只在 120 米内、60 米以下才更新
  waterMesh.name = '月华池水面';
  // 随机树：园里（两岛、丁家山脚院墙以内）、水里的缩成 0；其余按新地面上下挪（压地形以前的高度算）
  {
    const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), p = new THREE.Vector3(), todo: [THREE.InstancedMesh, number, THREE.Matrix4][] = [];
    vegGroup.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m4); p.setFromMatrixPosition(m4);
        if (p.x <= X0 || p.x >= X1 || p.z <= Z0 || p.z >= Z1) continue;
        const y = ground(p.x, p.z), wallD = segLine(D.shoreWall.pts, p.x, p.z);
        if (liuIsland(D, p.x, p.z) || isl(p.x, p.z) < 3 || wallD < 6 || y < 0.3) { todo.push([o, i, zero]); continue; }
        const dy = y - p.y; // 树根原来在主地形上：按新地面挪
        if (Math.abs(dy) > 0.02) { const m = m4.clone(); m.elements[13] += dy; todo.push([o, i, m]); }
      }
    });
    for (const [o, i, m] of todo) { o.setMatrixAt(i, m); o.instanceMatrix.needsUpdate = true; }
    vegGroup.traverse((o) => { if (o instanceof THREE.InstancedMesh) o.computeBoundingSphere(); });
  }
  tm('veg');
  pa.needsUpdate = true; recomputeTerrainNormals(geo);
  tm('normals');
  const CI = i1 - i0, CJ = j1 - j0;
  const restoreNormals = () => {
    for (let jj = j0 - 1; jj <= j1 + 1; jj++) for (let ii = i0 - 1; ii <= i1 + 1; ii++) {
      const ci = ii - i0, cj = jj - j0, kp = (a: number, b: number) => a >= 0 && a < CI && b >= 0 && b < CJ && keep[b * CI + a] === 1;
      if (kp(ci - 1, cj - 1) && kp(ci, cj - 1) && kp(ci - 1, cj) && kp(ci, cj)) continue; // 压下去的顶点不管
      const k = jj * mt.nx + ii, q = 3 * k; na.setXYZ(k, nrm0[q], nrm0[q + 1], nrm0[q + 2]);
    }
    na.needsUpdate = true;
  };
  restoreNormals(); grp.userData.restoreNormals = restoreNormals;
  grp.userData.shownAt = shown; // 大图里看得见的地面高（局部地面铺了的格子读局部地面，没铺的读主地形）；蕉石鸣琴在丁家山脚按它放（2026-12-14）
  { const lp = (grp.children[0] as THREE.Mesh).geometry.getAttribute('position') as THREE.BufferAttribute;
    grp.userData.surfaceAt = (x: number, z: number) => { // 相机限高用
      const fi = (x - X0) / CELL, fj = (z - Z0) / CELL; if (fi < 0 || fj < 0 || fi >= NX || fj >= NZ) return NaN;
      const i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j, k = j * (NX + 1) + i, y = (q: number) => lp.getY(q);
      return y(k) * (1 - a) * (1 - b) + y(k + 1) * a * (1 - b) + y(k + NX + 1) * (1 - a) * b + y(k + NX + 2) * a * b;
    }; }
  const W = window as unknown as Record<string, unknown>; W.__liuT = T;
  W.__liuSeam = () => { // 自查：局部地面边上一圈和主地形差多少
    const lp = (grp.children[0] as THREE.Mesh).geometry.getAttribute('position') as THREE.BufferAttribute; let mx = 0, n = 0;
    for (let i = 0; i <= NX; i++) for (const j of [0, NZ]) { const k = j * (NX + 1) + i; mx = Math.max(mx, Math.abs(lp.getY(k) - sample(lp.getX(k), lp.getZ(k), pa, 1))); n++; }
    for (let j = 0; j <= NZ; j++) for (const i of [0, NX]) { const k = j * (NX + 1) + i; mx = Math.max(mx, Math.abs(lp.getY(k) - sample(lp.getX(k), lp.getZ(k), pa, 1))); n++; }
    return [+mx.toFixed(3), n];
  };
  W.__liuMismatch = () => mism;
  return { group: grp, waterMesh };
}
const segLine = (p: [number, number][], x: number, z: number) => { let m = 1e9; for (let i = 0; i + 1 < p.length; i++) { const [ax, az] = p[i], [bx, bz] = p[i + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)); m = Math.min(m, Math.hypot(x - ax - dx * t, z - az - dz * t)); } return m; };
