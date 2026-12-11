import * as THREE from 'three';
import { runSteps, runStepsSliced } from '../scene/steps';
import { recomputeTerrainNormals } from '../scene/terrainNormals';
import { createYueFoundation, terrPoly, yueFrame, yueGround, yueMaterials, type YueData } from './yuewang';
import { createYueBuildings, type YueBuildingData } from './yuewangBuildings';
import { createYueTomb, type YueTombData } from './yuewangTomb';

/**
 * 岳王庙放进主地图，第 1 步只打地基（2026-12-04 用户："你在3D大图上先打地基，给我review一下。注意不要和对面的曲院风荷冲突"）。
 *
 * 做法同郭庄（guozhuangPlace.ts），差别：
 * - 岳王庙转了 17°，局部地面按世界坐标的格子铺（0.5 米），每个点换到岳庙坐标算高度；地基那组照旧转 −17°。
 * - 设计稿的整平（台地、挡土墙外的垫坡、cap 削冒高）只在庙区（外墙里面和各块台地）外 6 米以内全算，14 米外完全回到原地形。
 *   最近的曲院风荷房子（后排房五）在庙前广场南边约 15 米，它脚下的地形不动。
 * - 范围往外对齐到主地形格线；里面的主地形顶点压到局部地面下 8 米，边上一圈不动，接缝对得上。
 * - 方池水面用西湖同一套静水材质，水面高 = 池子的 water。
 */
type YueTerrain = { mesh: THREE.Mesh; meta: { nx: number; x0: number; z0: number; cell: number } };
export function placeYuewang(D: YueData, terrain: YueTerrain, vegGroup: THREE.Object3D, calmWater: THREE.Material): THREE.Group {
  return runSteps(yuewangSteps(D, terrain, vegGroup, calmWater));
}
/** 分段生成（后台补景点时传 streamSlice，2026-12-08 Part XI：普通电脑模拟上岳王庙一口气 1.8 秒）。结果和 placeYuewang 一样 */
export function placeYuewangSliced(D: YueData, terrain: YueTerrain, vegGroup: THREE.Object3D, calmWater: THREE.Material, slice?: () => Promise<void>): Promise<THREE.Group> {
  return runStepsSliced(yuewangSteps(D, terrain, vegGroup, calmWater), slice);
}
function* yuewangSteps(D: YueData, terrain: YueTerrain, vegGroup: THREE.Object3D, calmWater: THREE.Material): Generator<void, THREE.Group, void> {
  const F = yueFrame(D), mt = terrain.meta, geo = terrain.mesh.geometry as THREE.BufferGeometry;
  const pa = geo.getAttribute('position') as THREE.BufferAttribute, col = geo.getAttribute('color') as THREE.BufferAttribute, spl = geo.getAttribute('splat') as THREE.BufferAttribute;
  const sample = (x: number, z: number, attr: THREE.BufferAttribute, c: number) => {
    const fi = (x - mt.x0) / mt.cell, fj = (z - mt.z0) / mt.cell, i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
    const at = (ii: number, jj: number) => attr.getComponent(jj * mt.nx + ii, c);
    return at(i, j) * (1 - a) * (1 - b) + at(i + 1, j) * a * (1 - b) + at(i, j + 1) * (1 - a) * b + at(i + 1, j + 1) * a * b;
  };
  const dem = (u: number, v: number) => { const [x, z] = F.toWorld(u, v); return sample(x, z, pa, 1); };
  const G = yueGround(D, dem);

  // 庙区：外墙围起来的地 + 各块台地（庙前广场在外墙外）
  const outer = D.walls.find((w) => w.name === '外墙')!.path;
  const polys: [number, number][][] = [outer, ...D.terraces.map(terrPoly)];
  const inP = (P: [number, number][], u: number, v: number) => {
    let c = false;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [ui, vi] = P[i], [uj, vj] = P[j]; if ((vi > v) !== (vj > v) && u < ((uj - ui) * (v - vi)) / (vj - vi) + ui) c = !c; }
    return c;
  };
  const distP = (P: [number, number][], u: number, v: number) => {
    let d = Infinity;
    for (let i = 0; i < P.length; i++) {
      const [a, b] = P[i], [c, e] = P[(i + 1) % P.length], L2 = (c - a) ** 2 + (e - b) ** 2 || 1e-9, t = Math.max(0, Math.min(1, ((u - a) * (c - a) + (v - b) * (e - b)) / L2));
      d = Math.min(d, Math.hypot(u - a - t * (c - a), v - b - t * (e - b)));
    }
    return d;
  };
  // 2026-12-04 加载第二轮（原来这里 1.6 秒）：先看点到各多边形外接框的距离，≥ OUT（多留 1 毫米）的多边形点不在里面、到边的距离也 ≥ OUT，
  // 不逐边算。用到 siteDist 的地方只关心"< OUT 时的准确值"（ground 的过渡带、清树的 2 米），所以结果和原来逐位相同
  const FULL = 6, OUT = 14;
  const boxes = polys.map((P) => { let a = Infinity, b = Infinity, c = -Infinity, e = -Infinity; for (const [u, v] of P) { a = Math.min(a, u); b = Math.min(b, v); c = Math.max(c, u); e = Math.max(e, v); } return [a, b, c, e]; });
  const siteDist = (u: number, v: number) => { let d = Infinity; for (let q = 0; q < polys.length; q++) { const B = boxes[q]; if (Math.hypot(Math.max(B[0] - u, 0, u - B[2]), Math.max(B[1] - v, 0, v - B[3])) >= OUT + 1e-3) continue; const P = polys[q]; if (inP(P, u, v)) return 0; d = Math.min(d, distP(P, u, v)); } return d; };
  const ground = (u: number, v: number) => {
    const d = siteDist(u, v); if (d <= FULL) return G.ground(u, v);
    if (d >= OUT) return dem(u, v);
    const t = (d - FULL) / (OUT - FULL), w = t * t * (3 - 2 * t);
    return G.ground(u, v) * (1 - w) + dem(u, v) * w;
  };

  // 范围：庙区外框（世界坐标）往外 OUT + 2 米，对齐到主地形格线
  let X0 = Infinity, X1 = -Infinity, Z0 = Infinity, Z1 = -Infinity;
  for (const P of polys) for (const [u, v] of P) { const [x, z] = F.toWorld(u, v); X0 = Math.min(X0, x); X1 = Math.max(X1, x); Z0 = Math.min(Z0, z); Z1 = Math.max(Z1, z); }
  const i0 = Math.floor((X0 - OUT - 2 - mt.x0) / mt.cell), i1 = Math.ceil((X1 + OUT + 2 - mt.x0) / mt.cell);
  const j0 = Math.floor((Z0 - OUT - 2 - mt.z0) / mt.cell), j1 = Math.ceil((Z1 + OUT + 2 - mt.z0) / mt.cell);
  const WX0 = mt.x0 + i0 * mt.cell, WZ0 = mt.z0 + j0 * mt.cell, NX = (i1 - i0) * mt.cell * 2, NZ = (j1 - j0) * mt.cell * 2;

  const root = new THREE.Group(); root.name = '岳王庙';
  let patchPos = new Float32Array(0);
  {
    const n = (NX + 1) * (NZ + 1), pos = (patchPos = new Float32Array(n * 3)), cc = new Float32Array(n * 3), ss = new Float32Array(n * 4);
    const sm = THREE.MathUtils.smoothstep;
    // 粗筛（加载第二轮）：每 4 个格点（2 米）先算一次到庙区的准确距离 dc。到庙区的距离挪 r 米最多变 r 米，
    // 所以格点离它左下角那个粗点 r 米时，距离在 [dc − r, dc + r] 里：整段 ≤ FULL 的直接取设计地面，整段 ≥ OUT 的直接取原地形，
    // 只有落在过渡带附近的点才逐边算距离（多留 1 毫米）。每个点取到的值和原来 ground() 逐位相同
    const S4 = 4, CN = Math.floor(NX / S4) + 1, coarse = new Float64Array(CN * (Math.floor(NZ / S4) + 1));
    const exact = (u: number, v: number) => { let d = Infinity; for (const P of polys) { if (inP(P, u, v)) return 0; d = Math.min(d, distP(P, u, v)); } return d; };
    for (let j = 0; j <= NZ; j += S4) {
      if (j && j % (S4 * 16) === 0) yield; // 粗筛也分段（12-10 加载停顿：原来这一段一口气 0.3 秒，手机速度）
      for (let i = 0; i <= NX; i += S4) { const [u, v] = F.toLocal(WX0 + i * 0.5, WZ0 + j * 0.5); coarse[(j / S4) * CN + i / S4] = exact(u, v); }
    }
    const groundFast = (i: number, j: number, u: number, v: number) => {
      const dc = coarse[Math.floor(j / S4) * CN + Math.floor(i / S4)], r = Math.hypot((i % S4) * 0.5, (j % S4) * 0.5) + 1e-3;
      if (dc + r <= FULL) return G.ground(u, v);
      if (dc - r >= OUT) return dem(u, v);
      return ground(u, v);
    };
    for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
      if (i === 0 && j % 16 === 15) yield; // 每 16 行一段
      const k = j * (NX + 1) + i, x = WX0 + i * 0.5, z = WZ0 + j * 0.5, [u, v] = F.toLocal(x, z), y = groundFast(i, j, u, v), y0 = sample(x, z, pa, 1);
      pos.set([x, y, z], 3 * k);
      for (let c = 0; c < 3; c++) cc[3 * k + c] = sample(x, z, col, c);
      // 整平过的地方（和原地形差半米以上）地表权重重算：没有林地和岩石，只有草和水边泥
      const s0 = [0, 1, 2, 3].map((c) => sample(x, z, spl, c)), w = sm(Math.abs(y0 - y), 0.3, 1.2), mud = 1 - sm(y, 0.4, 1.1), s1 = [Math.max(0, 1 - mud), 0, 0, mud];
      for (let c = 0; c < 4; c++) ss[4 * k + c] = s0[c] * (1 - w) + s1[c] * w;
    }
    const idx = new Uint32Array(NX * NZ * 6); let t = 0;
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + 1, d = a + NX + 1, e = d + 1; idx[t++] = a; idx[t++] = d; idx[t++] = b; idx[t++] = b; idx[t++] = d; idx[t++] = e; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(cc, 3)); g.setAttribute('splat', new THREE.BufferAttribute(ss, 4));
    g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals();
    { // 高度没动过的地方法线照抄主地形（主地形 12.5 米一格算的法线和 0.5 米算的不一样，坡上明暗差一点，四边看得出接缝）；整平过的地方用自己的
      const gn = g.getAttribute('normal') as THREE.BufferAttribute, mn = geo.getAttribute('normal') as THREE.BufferAttribute, p3 = g.getAttribute('position') as THREE.BufferAttribute, v3 = new THREE.Vector3();
      for (let k = 0; k < gn.count; k++) {
        const [wx, wz] = [p3.getX(k), p3.getZ(k)], w = THREE.MathUtils.smoothstep(Math.abs(p3.getY(k) - sample(wx, wz, pa, 1)), 0.02, 0.4);
        v3.set(sample(wx, wz, mn, 0), sample(wx, wz, mn, 1), sample(wx, wz, mn, 2)).normalize().multiplyScalar(1 - w).add(new THREE.Vector3(gn.getX(k), gn.getY(k), gn.getZ(k)).multiplyScalar(w)).normalize();
        gn.setXYZ(k, v3.x, v3.y, v3.z);
      }
    }
    const land = new THREE.Mesh(g, terrain.mesh.material); land.name = '岳王庙局部地面（0.5 米）'; land.receiveShadow = true; root.add(land);
  }
  const site = new THREE.Group(); site.name = '岳王庙'; site.position.set(D.frame.x, 0, D.frame.z); site.rotation.y = F.rotY;
  const mats = yueMaterials();
  yield;
  site.add(createYueFoundation(D, mats, G));
  yield;
  // 第 2 步（12-04 用户："岳王庙的地基没有问题，开始在上面建模吧"）：建筑、墓园（圆顶墓、碑、石像生、铁跪像）、树，同设计稿
  site.add(createYueBuildings(D as YueData & YueBuildingData, mats, G));
  yield;
  site.add(createYueTomb(D as YueData & YueTombData, mats, G));
  yield;
  for (const p of D.pools) { // 方池水面
    const [a, b, c, d] = p.rect, w = new THREE.Mesh(new THREE.PlaneGeometry(c - a, d - b).rotateX(-Math.PI / 2), calmWater);
    w.position.set((a + c) / 2, p.water, (b + d) / 2); w.name = `水面·${p.name}`; site.add(w);
  }
  root.add(site);

  yield;
  // 随机树：庙区里面和外面 2 米以内的缩成 0；整平过渡带上的跟着地面上下挪（按压地形以前的原高度算）
  {
    const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), p = new THREE.Vector3();
    const X0w = WX0, X1w = WX0 + NX * 0.5, Z0w = WZ0, Z1w = WZ0 + NZ * 0.5;
    vegGroup.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return;
      let ch = false;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m4); p.setFromMatrixPosition(m4);
        if (p.x <= X0w || p.x >= X1w || p.z <= Z0w || p.z >= Z1w) continue;
        const [u, v] = F.toLocal(p.x, p.z);
        if (siteDist(u, v) < 2) { o.setMatrixAt(i, zero); ch = true; continue; }
        const dy = ground(u, v) - sample(p.x, p.z, pa, 1);
        if (Math.abs(dy) > 0.02) { m4.elements[13] += dy; o.setMatrixAt(i, m4); ch = true; }
      }
      if (ch) { o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere(); }
    });
  }
  yield;
  // 主地形：范围里面的顶点压到它四周一格（±12.5 米）里局部地面最低处再往下 0.3 米——整格三角形都在局部地面下面，
  // 又不像压到湖面下 8 米那样把边上一圈顶点的法线拽歪（后面别的景点还会整张重算法线，12-04 接缝就是这么来的）
  const C = mt.cell, R = Math.round(C / 0.5);
  for (let j = j0 + 1; j < j1; j++) for (let i = i0 + 1; i < i1; i++) {
    const ci = (i - i0) * R, cj = (j - j0) * R; let lo = Infinity;
    for (let b = Math.max(0, cj - R); b <= Math.min(NZ, cj + R); b++) for (let a = Math.max(0, ci - R); a <= Math.min(NX, ci + R); a++) lo = Math.min(lo, patchPos[3 * (b * (NX + 1) + a) + 1]);
    const k = j * mt.nx + i; pa.setY(k, Math.min(pa.getY(k), lo - 0.3));
  }
  pa.needsUpdate = true; recomputeTerrainNormals(geo);
  return root;
}
