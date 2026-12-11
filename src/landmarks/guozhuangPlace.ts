import * as THREE from 'three';
import { recomputeTerrainNormals } from '../scene/terrainNormals';
import { createYueFoundation, yueFrame, yueGround, yueMaterials, type YueData } from './yuewang';
import { createGuozhuang, type GuoData } from './guozhuang';
import { runSteps, runStepsSliced } from '../scene/steps';

/**
 * 郭庄放进主地图（2026-12-04，用户审过 design/guozhuang.html 后："先把郭庄加入3D，注意位置和地形都要对"）。
 *
 * 主地形 12.5 米一格，园里的池子、台地、驳岸落不到格子上。做法：
 * - 园子四周（削低范围 + 过渡 30 米，再往外对齐到主地形格线）铺一块 0.5 米一格的局部地面，高度就是设计稿那套 yueGround（同一份地形数据、同一套削低、台地、池底），
 *   材质用主地形的同一个材质（草、泥的贴图和颜色接得上）。
 * - 这块范围里面的主地形顶点压到湖面下 8 米（藏在局部地面下面）；边上一圈顶点不动，局部地面在边上和主地形同高（过渡已经走完），接缝对得上。
 * - 园里、门厅前的随机树缩成 0；削低坡上的随机树跟着往下挪。
 * - 湖水用主地图那一大片湖面（y = 0），池底低于 0 自然有水。
 */
type GzTerrain = { mesh: THREE.Mesh; meta: { nx: number; x0: number; z0: number; cell: number } };
export function placeGuozhuang(D: YueData & GuoData, terrain: GzTerrain, vegGroup: THREE.Object3D): THREE.Group {
  return runSteps(guozhuangSteps(D, terrain, vegGroup));
}
/** 后台补景点时分段跑（12-10 加载停顿：郭庄原来一口气 1.2 秒，手机速度）。段之间只在建自己的东西，挪树、压主地形在最后一段一起做，中间让出的帧看不到半成品 */
export function placeGuozhuangSliced(D: YueData & GuoData, terrain: GzTerrain, vegGroup: THREE.Object3D, slice?: () => Promise<void>): Promise<THREE.Group> {
  return runStepsSliced(guozhuangSteps(D, terrain, vegGroup), slice);
}
function* guozhuangSteps(D: YueData & GuoData, terrain: GzTerrain, vegGroup: THREE.Object3D): Generator<void, THREE.Group, void> {
  const F = yueFrame(D), mt = terrain.meta, geo = terrain.mesh.geometry as THREE.BufferGeometry;
  const pa = geo.getAttribute('position') as THREE.BufferAttribute, col = geo.getAttribute('color') as THREE.BufferAttribute, spl = geo.getAttribute('splat') as THREE.BufferAttribute;
  /** 主地形当前网格上的双线性取值（高度、颜色、权重） */
  const sample = (x: number, z: number, attr: THREE.BufferAttribute, c: number) => {
    const fi = (x - mt.x0) / mt.cell, fj = (z - mt.z0) / mt.cell, i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
    const at = (ii: number, jj: number) => attr.getComponent(jj * mt.nx + ii, c);
    return at(i, j) * (1 - a) * (1 - b) + at(i + 1, j) * a * (1 - b) + at(i, j + 1) * (1 - a) * b + at(i + 1, j + 1) * a * b;
  };
  const dem = (u: number, v: number) => { const [x, z] = F.toWorld(u, v); return sample(x, z, pa, 1); };
  const G = yueGround(D, dem);

  // 局部地面的范围：削低范围 + 过渡，往外对齐到主地形格线（世界坐标；郭庄不转角，本地 = 世界 − 原点）
  let ux0 = Infinity, ux1 = -Infinity, vz0 = Infinity, vz1 = -Infinity;
  for (const L of D.lowers ?? []) { ux0 = Math.min(ux0, L.rect[0] - L.blend); vz0 = Math.min(vz0, L.rect[1] - L.blend); ux1 = Math.max(ux1, L.rect[2] + L.blend); vz1 = Math.max(vz1, L.rect[3] + L.blend); }
  const i0 = Math.floor((D.frame.x + ux0 - mt.x0) / mt.cell), i1 = Math.ceil((D.frame.x + ux1 - mt.x0) / mt.cell);
  const j0 = Math.floor((D.frame.z + vz0 - mt.z0) / mt.cell), j1 = Math.ceil((D.frame.z + vz1 - mt.z0) / mt.cell);
  const X0 = mt.x0 + i0 * mt.cell, X1 = mt.x0 + i1 * mt.cell, Z0 = mt.z0 + j0 * mt.cell, Z1 = mt.z0 + j1 * mt.cell;
  const U0 = X0 - D.frame.x, V0 = Z0 - D.frame.z, NU = Math.round((X1 - X0) / 0.5), NV = Math.round((Z1 - Z0) / 0.5);

  let patchPos = new Float32Array(0);
  const grp = new THREE.Group(); grp.name = '郭庄'; grp.position.set(D.frame.x, 0, D.frame.z); grp.rotation.y = F.rotY;
  {
    const n = (NU + 1) * (NV + 1), pos = (patchPos = new Float32Array(n * 3)), cc = new Float32Array(n * 3), ss = new Float32Array(n * 4);
    const sm = THREE.MathUtils.smoothstep;
    for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
      const k = j * (NU + 1) + i, u = U0 + i * 0.5, v = V0 + j * 0.5, [x, z] = F.toWorld(u, v), y = G.ground(u, v);
      pos.set([u, y, v], 3 * k);
      for (let c = 0; c < 3; c++) cc[3 * k + c] = sample(x, z, col, c);
      // 地表权重：原样取主地形的；削低、整平过的地方（比原地形低半米以上）按主地形同一条规则重算（低地是草、水边是泥，没有林地）
      const s0 = [0, 1, 2, 3].map((c) => sample(x, z, spl, c)), w = sm(dem(u, v) - y, 0.3, 1.2);
      const mud = 1 - sm(y, 0.4, 1.1), s1 = [Math.max(0, 1 - mud), 0, 0, mud];
      for (let c = 0; c < 4; c++) ss[4 * k + c] = s0[c] * (1 - w) + s1[c] * w;
      if (i === NU && j % 24 === 23) yield;
    }
    const idx = new Uint32Array(NU * NV * 6); let t = 0;
    for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * (NU + 1) + i, b = a + 1, d = a + NU + 1, e = d + 1; idx[t++] = a; idx[t++] = d; idx[t++] = b; idx[t++] = b; idx[t++] = d; idx[t++] = e; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(cc, 3)); g.setAttribute('splat', new THREE.BufferAttribute(ss, 4));
    g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals();
    yield;
    { // 高度没动过的地方法线照抄主地形（主地形 12.5 米一格算的法线和 0.5 米算的不一样，坡上明暗差一点，四边看得出接缝）；整平过的地方用自己的
      const gn = g.getAttribute('normal') as THREE.BufferAttribute, mn = geo.getAttribute('normal') as THREE.BufferAttribute, p3 = g.getAttribute('position') as THREE.BufferAttribute, v3 = new THREE.Vector3();
      for (let k = 0; k < gn.count; k++) {
        const [wx, wz] = F.toWorld(p3.getX(k), p3.getZ(k)), w = THREE.MathUtils.smoothstep(Math.abs(p3.getY(k) - sample(wx, wz, pa, 1)), 0.02, 0.4);
        v3.set(sample(wx, wz, mn, 0), sample(wx, wz, mn, 1), sample(wx, wz, mn, 2)).normalize().multiplyScalar(1 - w).add(new THREE.Vector3(gn.getX(k), gn.getY(k), gn.getZ(k)).multiplyScalar(w)).normalize();
        gn.setXYZ(k, v3.x, v3.y, v3.z);
      }
    }
    const land = new THREE.Mesh(g, terrain.mesh.material); land.name = '郭庄局部地面（0.5 米）'; land.receiveShadow = true; grp.add(land);
  }
  yield;
  const mats = yueMaterials();
  const fd = createYueFoundation(D, mats, G);
  yield;
  grp.add(fd, createGuozhuang(D, mats, G));
  yield;

  // 主地形：范围里面的顶点压到局部地面下面（边上一圈不动）。压之前记下原高度，随机树要用
  const before = (x: number, z: number) => sample(x, z, pa, 1);
  const veg: [THREE.InstancedMesh, number, THREE.Matrix4][] = [];
  { // 先按原地面算树的新位置（压地形以后就取不到原高度了）
    const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), p = new THREE.Vector3();
    vegGroup.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m4); p.setFromMatrixPosition(m4);
        if (p.x <= X0 || p.x >= X1 || p.z <= Z0 || p.z >= Z1) continue;
        const [u, v] = F.toLocal(p.x, p.z);
        const inGarden = D.terraces.some((q) => u > q.rect[0] - 2.5 && u < q.rect[2] + 2.5 && v > q.rect[1] - 2.5 && v < q.rect[3] + 2.5);
        const y = G.ground(u, v);
        if (inGarden || y < 0.1) { veg.push([o, i, zero]); continue; } // 园里、水里的不要
        const dy = y - before(p.x, p.z);
        if (Math.abs(dy) > 0.02) { const m = m4.clone(); m.elements[13] += dy; veg.push([o, i, m]); }
      }
    });
    for (const [o, i, m] of veg) { o.setMatrixAt(i, m); o.instanceMatrix.needsUpdate = true; }
    vegGroup.traverse((o) => { if (o instanceof THREE.InstancedMesh) o.computeBoundingSphere(); });
  }
  // 主地形：范围里面的顶点压到它四周一格里局部地面最低处再往下 0.3 米（同岳王庙：压太深会把边上一圈的法线拽歪，接缝看得出来）
  const C = mt.cell, R = Math.round(C / 0.5);
  for (let j = j0 + 1; j < j1; j++) for (let i = i0 + 1; i < i1; i++) {
    const ci = (i - i0) * R, cj = (j - j0) * R; let lo = Infinity;
    for (let b = Math.max(0, cj - R); b <= Math.min(NV, cj + R); b++) for (let a = Math.max(0, ci - R); a <= Math.min(NU, ci + R); a++) lo = Math.min(lo, patchPos[3 * (b * (NU + 1) + a) + 1]);
    const k = j * mt.nx + i; pa.setY(k, Math.min(pa.getY(k), lo - 0.3));
  }
  pa.needsUpdate = true; recomputeTerrainNormals(geo);
  return grp;
}
