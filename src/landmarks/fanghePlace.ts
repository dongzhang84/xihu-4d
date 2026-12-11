import * as THREE from 'three';
import { recomputeTerrainNormals } from '../scene/terrainNormals';
import { runSteps, runStepsSliced } from '../scene/steps';
import { createFanghe, fangheGround, zigPoints, FANGHE } from './fanghe';

/**
 * 放鹤亭、林和靖墓、九曲桥放进主地图（2026-12-04，用户审过 design/fanghe.html 设计稿 7："可以。并入3D大图，并merge 到main吧"）。
 * 做法同郭庄（guozhuangPlace.ts）：四周铺一块 0.5 米一格的局部地面，高度就是设计稿那套 fangheGround（自然地形取主地形当前网格），
 * 材质用主地形的；范围里的主地形顶点压到局部地面下面，边上一圈不动（接缝对得上）。湖水用主地图那一大片（y = 0）。
 * 坐标就是世界坐标（设计稿本来就用世界坐标）。
 */
export function placeFanghe(terrain: { mesh: THREE.Mesh; meta: { nx: number; x0: number; z0: number; cell: number } }, vegGroup: THREE.Object3D): THREE.Group {
  return runSteps(placeFangheSteps(terrain, vegGroup));
}
/** 后台补景点时分段跑（12-10 加载停顿，手机速度 0.4–0.5 秒一口气）。挪树、压主地形在最后一段一起做，中间让出的帧看不到半成品 */
export function placeFangheSliced(terrain: { mesh: THREE.Mesh; meta: { nx: number; x0: number; z0: number; cell: number } }, vegGroup: THREE.Object3D, slice?: () => Promise<void>): Promise<THREE.Group> {
  return runStepsSliced(placeFangheSteps(terrain, vegGroup), slice);
}
function* placeFangheSteps(terrain: { mesh: THREE.Mesh; meta: { nx: number; x0: number; z0: number; cell: number } }, vegGroup: THREE.Object3D): Generator<void, THREE.Group, void> {
  const mt = terrain.meta, geo = terrain.mesh.geometry as THREE.BufferGeometry;
  const pa = geo.getAttribute('position') as THREE.BufferAttribute, col = geo.getAttribute('color') as THREE.BufferAttribute, spl = geo.getAttribute('splat') as THREE.BufferAttribute;
  const sample = (x: number, z: number, attr: THREE.BufferAttribute, c: number) => {
    const fi = (x - mt.x0) / mt.cell, fj = (z - mt.z0) / mt.cell, i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
    const at = (ii: number, jj: number) => attr.getComponent(jj * mt.nx + ii, c);
    return at(i, j) * (1 - a) * (1 - b) + at(i + 1, j) * a * (1 - b) + at(i, j + 1) * (1 - a) * b + at(i + 1, j + 1) * a * b;
  };
  const dem = (x: number, z: number) => sample(x, z, pa, 1);
  const FG = fangheGround(dem), G = FG.ground;

  // 范围：亭、墓、九曲桥外 25 米（改动最远到桥头外 8 米、石径平地外 4 米），对齐到主地形格线
  const pts = [...zigPoints(), [FANGHE.pav.x, FANGHE.pav.z], [FANGHE.tomb.x, FANGHE.tomb.z]] as [number, number][];
  const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
  const i0 = Math.floor((Math.min(...xs) - 25 - mt.x0) / mt.cell), i1 = Math.ceil((Math.max(...xs) + 25 - mt.x0) / mt.cell);
  const j0 = Math.floor((Math.min(...zs) - 25 - mt.z0) / mt.cell), j1 = Math.ceil((Math.max(...zs) + 25 - mt.z0) / mt.cell);
  const X0 = mt.x0 + i0 * mt.cell, X1 = mt.x0 + i1 * mt.cell, Z0 = mt.z0 + j0 * mt.cell, Z1 = mt.z0 + j1 * mt.cell;
  const NX = Math.round((X1 - X0) / 0.5), NZ = Math.round((Z1 - Z0) / 0.5);
  const sm = THREE.MathUtils.smoothstep;
  // 局部地面四边 6 米内渐变回主地形（fangheGround 的改动离四边都在 17 米以上，这里只是保险）
  const ground = (x: number, z: number) => { const w = sm(Math.min(x - X0, X1 - x, z - Z0, Z1 - z), 0, 6); const n = dem(x, z); return n + (G(x, z) - n) * w; };

  const grp = new THREE.Group(); grp.name = '放鹤亭（主地图）';
  let patchPos = new Float32Array(0);
  {
    const n = (NX + 1) * (NZ + 1), pos = (patchPos = new Float32Array(n * 3)), cc = new Float32Array(n * 3), ss = new Float32Array(n * 4);
    for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
      const k = j * (NX + 1) + i, x = X0 + i * 0.5, z = Z0 + j * 0.5, y = ground(x, z);
      pos.set([x, y, z], 3 * k);
      for (let c = 0; c < 3; c++) cc[3 * k + c] = sample(x, z, col, c);
      const s0 = [0, 1, 2, 3].map((c) => sample(x, z, spl, c)), w = sm(Math.abs(dem(x, z) - y), 0.3, 1.2); // 改过的地方按主地形同一条规则（低处泥、高处草）
      const mud = 1 - sm(y, 0.4, 1.1), s1 = [Math.max(0, 1 - mud), 0, 0, mud];
      for (let c = 0; c < 4; c++) ss[4 * k + c] = s0[c] * (1 - w) + s1[c] * w;
      if (i === NX && j % 24 === 23) yield;
    }
    const idx = new Uint32Array(NX * NZ * 6); let t = 0;
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + 1, d = a + NX + 1, e = d + 1; idx[t++] = a; idx[t++] = d; idx[t++] = b; idx[t++] = b; idx[t++] = d; idx[t++] = e; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(cc, 3)); g.setAttribute('splat', new THREE.BufferAttribute(ss, 4));
    g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals();
    yield;
    { // 没改过高度的地方法线照抄主地形（四边接缝明暗一致）
      const gn = g.getAttribute('normal') as THREE.BufferAttribute, mn = geo.getAttribute('normal') as THREE.BufferAttribute, v3 = new THREE.Vector3(), v4 = new THREE.Vector3();
      for (let k = 0; k < gn.count; k++) {
        const x = pos[3 * k], z = pos[3 * k + 2], w = sm(Math.abs(pos[3 * k + 1] - dem(x, z)), 0.02, 0.4);
        v3.set(sample(x, z, mn, 0), sample(x, z, mn, 1), sample(x, z, mn, 2)).normalize().multiplyScalar(1 - w).add(v4.set(gn.getX(k), gn.getY(k), gn.getZ(k)).multiplyScalar(w)).normalize();
        gn.setXYZ(k, v3.x, v3.y, v3.z);
      }
    }
    const land = new THREE.Mesh(g, terrain.mesh.material); land.name = '放鹤亭局部地面（0.5 米）'; land.receiveShadow = true; grp.add(land);
  }
  yield;
  grp.add(createFanghe({ groundAt: ground, top: FG.top, padY: FG.padY }));
  yield;

  // 随机树：亭台、墓台、石径平地、九曲桥 10 米内和水里的缩成 0；地面改过的地方跟着上下挪（压地形以前算）
  {
    const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), p = new THREE.Vector3(), todo: [THREE.InstancedMesh, number, THREE.Matrix4][] = [];
    const near = (x: number, z: number) => pts.some(([px, pz]) => Math.hypot(x - px, z - pz) < 10) || (Math.abs(x - FANGHE.pav.x) < 20 && z > FANGHE.path.z0 - 6 && z < FANGHE.tomb.z + 8);
    vegGroup.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m4); p.setFromMatrixPosition(m4);
        if (p.x <= X0 || p.x >= X1 || p.z <= Z0 || p.z >= Z1) continue;
        const y = ground(p.x, p.z);
        if (near(p.x, p.z) || y < 0.1) { todo.push([o, i, zero]); continue; }
        const dy = y - dem(p.x, p.z);
        if (Math.abs(dy) > 0.02) { const m = m4.clone(); m.elements[13] += dy; todo.push([o, i, m]); }
      }
    });
    for (const [o, i, m] of todo) { o.setMatrixAt(i, m); o.instanceMatrix.needsUpdate = true; }
    vegGroup.traverse((o) => { if (o instanceof THREE.InstancedMesh) o.computeBoundingSphere(); });
  }
  // 主地形：范围里面的顶点压到四周一格里局部地面最低处再往下 0.3 米（同郭庄）
  const C = mt.cell, R = Math.round(C / 0.5);
  for (let j = j0 + 1; j < j1; j++) for (let i = i0 + 1; i < i1; i++) {
    const ci = (i - i0) * R, cj = (j - j0) * R; let lo = Infinity;
    for (let b = Math.max(0, cj - R); b <= Math.min(NZ, cj + R); b++) for (let a = Math.max(0, ci - R); a <= Math.min(NX, ci + R); a++) lo = Math.min(lo, patchPos[3 * (b * (NX + 1) + a) + 1]);
    const k = j * mt.nx + i; pa.setY(k, Math.min(pa.getY(k), lo - 0.3));
  }
  pa.needsUpdate = true; recomputeTerrainNormals(geo);
  return grp;
}
