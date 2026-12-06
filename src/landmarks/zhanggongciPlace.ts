import * as THREE from 'three';
import { recomputeTerrainNormals } from '../scene/terrainNormals';
import { createZhanggongci, zgGround, zgToW, zgToL, ZG_REGION } from './zhanggongci';

/**
 * 张公祠（今望湖楼址，约 1915）进主地图（2026-12-05，用户审过 design/zhanggongci.html 设计稿 1："可以了。3D main先打地基"）。
 * 地面：这一带 DEM 被树冠顶高（北山路面都 6.5 米），用户选"压低成照片的样子"——园子、祠堂、志水堂到石函路整片湖面上 1 米平地，
 * 再往外 30 米平滑接回（zgGround，和设计页同一套）。做法同抱青别墅（baoqingPlace.ts）：范围里铺一块 1 米一格的局部地面，材质用主地形的；
 * 范围里的主地形顶点压到局部地面下面，边上一圈不动。方池挖到湖面以下，水就是西湖那一面。
 * 第一步只打地基（opt.foundation）。景点墙里的随机树缩成 0，其余跟着地面上下挪。
 */
export function placeZhanggongci(terrain: { mesh: THREE.Mesh; meta: { nx: number; x0: number; z0: number; cell: number } }, vegGroups: THREE.Object3D[], opt: { foundation?: boolean } = {}): THREE.Group {
  const mt = terrain.meta, geo = terrain.mesh.geometry as THREE.BufferGeometry;
  const pa = geo.getAttribute('position') as THREE.BufferAttribute, col = geo.getAttribute('color') as THREE.BufferAttribute, spl = geo.getAttribute('splat') as THREE.BufferAttribute;
  const sample = (x: number, z: number, attr: THREE.BufferAttribute, c: number) => {
    const fi = (x - mt.x0) / mt.cell, fj = (z - mt.z0) / mt.cell, i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
    const at = (ii: number, jj: number) => attr.getComponent(jj * mt.nx + ii, c);
    return at(i, j) * (1 - a) * (1 - b) + at(i + 1, j) * a * (1 - b) + at(i, j + 1) * (1 - a) * b + at(i + 1, j + 1) * a * b;
  };
  const dem = (x: number, z: number) => sample(x, z, pa, 1);
  const G0 = zgGround(dem);

  // 范围：ZG_REGION 的外接框，对齐主地形格线，外加 1 格
  let X0 = 1e9, X1 = -1e9, Z0 = 1e9, Z1 = -1e9;
  for (const u of [ZG_REGION.u0, ZG_REGION.u1]) for (const v of [ZG_REGION.v0, ZG_REGION.v1]) { const [x, z] = zgToW(u, v); X0 = Math.min(X0, x); X1 = Math.max(X1, x); Z0 = Math.min(Z0, z); Z1 = Math.max(Z1, z); }
  const i0 = Math.floor((X0 - mt.x0) / mt.cell) - 1, i1 = Math.ceil((X1 - mt.x0) / mt.cell) + 1, j0 = Math.floor((Z0 - mt.z0) / mt.cell) - 1, j1 = Math.ceil((Z1 - mt.z0) / mt.cell) + 1;
  X0 = mt.x0 + i0 * mt.cell; X1 = mt.x0 + i1 * mt.cell; Z0 = mt.z0 + j0 * mt.cell; Z1 = mt.z0 + j1 * mt.cell;
  const S = 1.0, NX = Math.round((X1 - X0) / S), NZ = Math.round((Z1 - Z0) / S);
  const sm = THREE.MathUtils.smoothstep;
  const ground = (x: number, z: number) => { const w = sm(Math.min(x - X0, X1 - x, z - Z0, Z1 - z), 0, 6); const n = dem(x, z); return n + (G0(x, z) - n) * w; }; // 四边 6 米保险

  const grp = new THREE.Group(); grp.name = '张公祠（主地图）';
  const n = (NX + 1) * (NZ + 1), pos = new Float32Array(n * 3);
  {
    const cc = new Float32Array(n * 3), ss = new Float32Array(n * 4);
    for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
      const k = j * (NX + 1) + i, x = X0 + i * S, z = Z0 + j * S, y = ground(x, z);
      pos.set([x, y, z], 3 * k);
      for (let c = 0; c < 3; c++) cc[3 * k + c] = sample(x, z, col, c);
      const s0 = [0, 1, 2, 3].map((c) => sample(x, z, spl, c)), w = sm(Math.abs(dem(x, z) - y), 0.3, 1.2); // 改过的地方：低处泥、高处草（同抱青别墅）
      const mud = 1 - sm(y, 0.4, 1.1), s1 = [Math.max(0, 1 - mud), 0, 0, mud];
      for (let c = 0; c < 4; c++) ss[4 * k + c] = s0[c] * (1 - w) + s1[c] * w;
    }
    const idx = new Uint32Array(NX * NZ * 6); let t = 0;
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + 1, d = a + NX + 1, e = d + 1; idx[t++] = a; idx[t++] = d; idx[t++] = b; idx[t++] = b; idx[t++] = d; idx[t++] = e; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(cc, 3)); g.setAttribute('splat', new THREE.BufferAttribute(ss, 4));
    g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals();
    { // 没改过高度的地方法线照抄主地形（四边接缝明暗一致）
      const gn = g.getAttribute('normal') as THREE.BufferAttribute, mn = geo.getAttribute('normal') as THREE.BufferAttribute, v3 = new THREE.Vector3(), v4 = new THREE.Vector3();
      for (let k = 0; k < gn.count; k++) {
        const x = pos[3 * k], z = pos[3 * k + 2], w = sm(Math.abs(pos[3 * k + 1] - dem(x, z)), 0.02, 0.4);
        v3.set(sample(x, z, mn, 0), sample(x, z, mn, 1), sample(x, z, mn, 2)).normalize().multiplyScalar(1 - w).add(v4.set(gn.getX(k), gn.getY(k), gn.getZ(k)).multiplyScalar(w)).normalize();
        gn.setXYZ(k, v3.x, v3.y, v3.z);
      }
    }
    const land = new THREE.Mesh(g, terrain.mesh.material); land.name = '张公祠局部地面（1 米）'; land.receiveShadow = true; grp.add(land);
  }
  grp.add(createZhanggongci(dem, undefined, opt));

  // 随机树：外墙里（志水堂到祠堂，湖边到北墙）缩成 0；其余范围里跟着地面上下挪（压地形以前算）
  {
    const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), p = new THREE.Vector3(), todo: [THREE.InstancedMesh, number, THREE.Matrix4][] = [];
    for (const vg of vegGroups) vg.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m4); p.setFromMatrixPosition(m4);
        if (p.x <= X0 || p.x >= X1 || p.z <= Z0 || p.z >= Z1) continue;
        const [u, v] = zgToL(p.x, p.z);
        if (u > -76 && u < 40 && v > -1 && v < 66) { todo.push([o, i, zero]); continue; } // 园墙里、湖边小路（北墙 v 约 47–57）
        const dy = ground(p.x, p.z) - dem(p.x, p.z);
        if (Math.abs(dy) > 0.02) { const m = m4.clone(); m.elements[13] += dy; todo.push([o, i, m]); }
      }
    });
    for (const [o, i, m] of todo) { o.setMatrixAt(i, m); o.instanceMatrix.needsUpdate = true; }
    for (const vg of vegGroups) vg.traverse((o) => { if (o instanceof THREE.InstancedMesh) o.computeBoundingSphere(); });
  }
  // 主地形：范围里面的顶点压到四周一格里局部地面最低处再往下 0.3 米
  const C = mt.cell, R = Math.round(C / S);
  for (let j = j0 + 1; j < j1; j++) for (let i = i0 + 1; i < i1; i++) {
    const ci = (i - i0) * R, cj = (j - j0) * R; let lo = Infinity;
    for (let b = Math.max(0, cj - R); b <= Math.min(NZ, cj + R); b++) for (let a = Math.max(0, ci - R); a <= Math.min(NX, ci + R); a++) lo = Math.min(lo, pos[3 * (b * (NX + 1) + a) + 1]);
    const k = j * mt.nx + i; pa.setY(k, Math.min(pa.getY(k), lo - 0.3));
  }
  pa.needsUpdate = true; recomputeTerrainNormals(geo);
  return grp;
}
