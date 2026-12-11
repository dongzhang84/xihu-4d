import * as THREE from 'three';
import { runSteps, runStepsSliced } from '../scene/steps';
import { recomputeTerrainNormals } from '../scene/terrainNormals';
import { createYueFoundation, terrPoly, yueFrame, yueGround, yueMaterials, type YueData } from './yuewang';
import { stoneRetainingWalls } from './yulou';
import { createGushanPark, greyPaving, stoneSteps, type GushanParkData } from './gushanPark';

/**
 * 孤山公园和“日月光華”牌坊放进主地图（2026-12-04，用户审过 design/gushanpark.html 后："main里没有看到孤山公园"）。做法同俞楼（yulouPlace.ts）：
 * - 公园一带（门前孤山路、码头、两进院子，见 data/features/gushanpark.json 的 lowers 和台地）铺一块 0.5 米一格的局部地面，按公园坐标（转 −12.06°）算高度。
 * - 里面的主地形顶点压到四周一格里局部地面最低处下 0.3 米。高度没动过的地方法线照抄主地形。
 * - 院墙里面、台地上的随机树缩成 0，削低坡上的跟着往下挪。
 */
/** 挨着孤山公园、地面和公园连成一片的院子（文澜阁，2026-12-04）：用自己坐标的地基，和公园共用这一块局部地面（不另铺，免得两块叠着） */
export interface ParkNeighbor { name: string; D: YueData; build: (mats: ReturnType<typeof yueMaterials>, G: ReturnType<typeof yueGround>, shown: (u: number, v: number) => number) => THREE.Object3D[] }
type GpTerrain = { mesh: THREE.Mesh; meta: { nx: number; x0: number; z0: number; cell: number } };
export function placeGushanPark(D: YueData & GushanParkData, terrain: GpTerrain, vegGroup: THREE.Object3D, calmWater: THREE.Material, neighbors: ParkNeighbor[] = []): THREE.Group {
  return runSteps(gushanParkSteps(D, terrain, vegGroup, calmWater, neighbors));
}
/** 分段生成（后台补时传 streamSlice，2026-12-08 Part XI：普通电脑模拟上孤山公园一口气 1.6 秒）。结果和 placeGushanPark 一样 */
export function placeGushanParkSliced(D: YueData & GushanParkData, terrain: GpTerrain, vegGroup: THREE.Object3D, calmWater: THREE.Material, neighbors: ParkNeighbor[] = [], slice?: () => Promise<void>): Promise<THREE.Group> {
  return runStepsSliced(gushanParkSteps(D, terrain, vegGroup, calmWater, neighbors), slice);
}
function* gushanParkSteps(D: YueData & GushanParkData, terrain: GpTerrain, vegGroup: THREE.Object3D, calmWater: THREE.Material, neighbors: ParkNeighbor[]): Generator<void, THREE.Group, void> {
  const F = yueFrame(D), mt = terrain.meta, geo = terrain.mesh.geometry as THREE.BufferGeometry;
  const pa = geo.getAttribute('position') as THREE.BufferAttribute, col = geo.getAttribute('color') as THREE.BufferAttribute, spl = geo.getAttribute('splat') as THREE.BufferAttribute;
  const sample = (x: number, z: number, attr: THREE.BufferAttribute, c: number) => {
    const fi = (x - mt.x0) / mt.cell, fj = (z - mt.z0) / mt.cell, i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
    const at = (ii: number, jj: number) => attr.getComponent(jj * mt.nx + ii, c);
    return at(i, j) * (1 - a) * (1 - b) + at(i + 1, j) * a * (1 - b) + at(i, j + 1) * (1 - a) * b + at(i + 1, j + 1) * a * b;
  };
  const dem = (u: number, v: number) => { const [x, z] = F.toWorld(u, v); return sample(x, z, pa, 1); };
  const G = yueGround(D, dem);
  const NB = neighbors.map((n) => { const NF = yueFrame(n.D); return { ...n, F: NF, G: yueGround(n.D, (u, v) => { const [x, z] = NF.toWorld(u, v); return sample(x, z, pa, 1); }), polys: n.D.terraces.map(terrPoly) }; });
  /** 世界坐标的地面：邻院台地里（往外 1 米）取邻院地面，邻院改过、公园没改的地方也取邻院，其余取公园 */
  const worldGround = (x: number, z: number) => {
    const [u, v] = F.toLocal(x, z), pg = G.ground(u, v), d0 = sample(x, z, pa, 1);
    if (Math.abs(u) < 13.2 && v < -12.6 && v > -87.6) return pg; // 公园院墙里面一律公园地面（邻院台地往外 1 米的余量不伸进来；2026-12-05 图书馆台地铺到公园西墙脚）
    for (const n of NB) {
      const [nu, nv] = n.F.toLocal(x, z), ng = n.G.ground(nu, nv);
      if (Math.abs(ng - d0) < 0.05) continue;
      const inside = n.D.terraces.some((t) => nu > t.rect[0] - 1 && nu < t.rect[2] + 1 && nv > t.rect[1] - 1 && nv < t.rect[3] + 1);
      if (inside || Math.abs(pg - d0) < 0.05) return ng;
    }
    return pg;
  };

  // 院子范围（院墙、六一泉院、凉亭台）：随机树在这里面和外面 2 米以内的清掉
  const polys: [number, number][][] = [...D.terraces.map(terrPoly), [[-13.7, -88], [13.7, -88], [13.7, -12], [-13.7, -12]]]; // 台地 + 院墙一圈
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
  const siteDist = (u: number, v: number) => { let d = Infinity; for (const P of polys) { if (inP(P, u, v)) return 0; d = Math.min(d, distP(P, u, v)); } return d; };

  // 范围：削低范围 + 过渡、各台地 + 垫坡 6 米，再往外 2 米，换到世界坐标取外框，对齐到主地形格线
  const corners: [number, number][] = [];
  for (const L of D.lowers ?? []) { const [a, b, c, d] = L.rect, m = L.blend + 2; corners.push([a - m, b - m], [c + m, b - m], [c + m, d + m], [a - m, d + m]); }
  for (const S of D.slopeCaps ?? []) { const [a, b, c, d] = S.rect, m = S.blend + 2; corners.push([a - m, b - m], [c + m, b - m], [c + m, d + m], [a - m, d + m]); }
  for (const t of D.terraces) { const [a, b, c, d] = t.rect, m = 8; corners.push([a - m, b - m], [c + m, b - m], [c + m, d + m], [a - m, d + m]); }
  for (const n of NB) for (const t of n.D.terraces) { const [a, b, c, d] = t.rect, m = 8; for (const [cu, cv] of [[a - m, b - m], [c + m, b - m], [c + m, d + m], [a - m, d + m]]) corners.push(F.toLocal(...n.F.toWorld(cu, cv))); }
  let X0 = Infinity, X1 = -Infinity, Z0 = Infinity, Z1 = -Infinity;
  for (const [u, v] of corners) { const [x, z] = F.toWorld(u, v); X0 = Math.min(X0, x); X1 = Math.max(X1, x); Z0 = Math.min(Z0, z); Z1 = Math.max(Z1, z); }
  const i0 = Math.floor((X0 - mt.x0) / mt.cell), i1 = Math.ceil((X1 - mt.x0) / mt.cell);
  const j0 = Math.floor((Z0 - mt.z0) / mt.cell), j1 = Math.ceil((Z1 - mt.z0) / mt.cell);
  const WX0 = mt.x0 + i0 * mt.cell, WZ0 = mt.z0 + j0 * mt.cell, NX = (i1 - i0) * mt.cell * 2, NZ = (j1 - j0) * mt.cell * 2;

  const root = new THREE.Group(); root.name = '孤山公园';
  let patchPos = new Float32Array(0);
  {
    const n = (NX + 1) * (NZ + 1), pos = (patchPos = new Float32Array(n * 3)), cc = new Float32Array(n * 3), ss = new Float32Array(n * 4);
    const sm = THREE.MathUtils.smoothstep;
    for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
      if (i === 0 && j % 16 === 15) yield; // 每 16 行一段
      const k = j * (NX + 1) + i, x = WX0 + i * 0.5, z = WZ0 + j * 0.5, y = worldGround(x, z), y0 = sample(x, z, pa, 1);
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
    const land = new THREE.Mesh(g, terrain.mesh.material); land.name = '孤山公园局部地面（0.5 米）'; land.receiveShadow = true; root.add(land);
  }
  yield;
  const site = new THREE.Group(); site.name = '孤山公园（建筑）'; site.position.set(D.frame.x, 0, D.frame.z); site.rotation.y = F.rotY;
  const mats = yueMaterials();
  const found = createYueFoundation(D, mats, G); stoneRetainingWalls(found); greyPaving(mats, found); stoneSteps(found);
  yield;
  site.add(found, createGushanPark(D, mats, G));
  yield;
  for (const p of D.pools) { // 方池水面
    const [a, b, c, d] = p.rect, w = new THREE.Mesh(new THREE.PlaneGeometry(c - a, d - b).rotateX(-Math.PI / 2), calmWater);
    w.position.set((a + c) / 2, p.water, (b + d) / 2); w.name = `水面·${p.name}`; site.add(w);
  }
  root.add(site);
  for (const n of NB) { // 邻院：自己坐标的地基和建筑、池子水面
    yield;
    const ns = new THREE.Group(); ns.name = n.name; ns.position.set(n.D.frame.x, 0, n.D.frame.z); ns.rotation.y = n.F.rotY;
    const nm = yueMaterials(), nf = createYueFoundation(n.D, nm, n.G); stoneRetainingWalls(nf);
    yield; // 地基和楼之间让一下（12-10 加载停顿：文澜阁、浙江图书馆各 0.15 秒左右，手机速度）
    ns.add(nf, ...n.build(nm, n.G, (u, v) => worldGround(...n.F.toWorld(u, v)))); // shown：这块局部地面实际显示的高度（邻院台地外被公园削低、孤山路改过的地方，邻院自己的地面不知道）
    for (const p of n.D.pools) {
      const [a, b, c, d] = p.rect, w = new THREE.Mesh(new THREE.PlaneGeometry(c - a, d - b).rotateX(-Math.PI / 2), calmWater);
      w.position.set((a + c) / 2, p.water, (b + d) / 2); w.name = `水面·${p.name}`; ns.add(w);
    }
    root.add(ns);
  }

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
        if (siteDist(u, v) < 2 || NB.some((n) => { const [nu, nv] = n.F.toLocal(p.x, p.z); return n.polys.some((P) => inP(P, nu, nv) || distP(P, nu, nv) < 2); })) { o.setMatrixAt(i, zero); ch = true; continue; }
        const dy = worldGround(p.x, p.z) - sample(p.x, p.z, pa, 1);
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
