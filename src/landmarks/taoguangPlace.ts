import * as THREE from 'three';
import { recomputeTerrainNormals } from '../scene/terrainNormals';
import { createTaoguang, taoguangGround, TG_O, TG_PATH, BAMBOO_PATCHES } from './taoguang';

/**
 * 韬光寺放进主地图，第一步只打地基（2026-12-05 用户审过 design/taoguang.html 设计稿 6："可以了……接下来你在那个真的 3D 图上把地基先打一下，在 main branch 上面打，然后我再看一下"）。
 * 做法同于谦墓（yuqianPlace.ts）：
 * - 寺址和整条韬光径一带铺 0.5 米一格的局部地面，按世界坐标对齐主地形格线。高度用 taoguangGround：台地里是台面，别处就是主地形（双线性取样），接缝对得上。
 * - 里面的主地形顶点压到四周一格里局部地面最低处下 0.3 米，边上一圈不动。高度没动过的地方法线照抄主地形。
 * - 寺院一片（台地、石阶）、韬光径两边 3 米、寺门前竹林和寺边竹子那几片的随机树、立体植物缩成 0。
 * 第一步只放地基（createTaoguang(..., { foundation: true })）；用户看过（"看到地基了，没问题，开始做吧"）后放全套：寺门、大殿、观海楼、僧房、金莲池小院、观海亭、潜龙池、丹崖宝洞、毛竹和寺里的树
 * （{ mainMap: true }：山坡上稀疏的松树、苦槠不种，用主地图自己的随机树）。
 */
type Terrain = { mesh: THREE.Mesh; meta: { nx: number; x0: number; z0: number; cell: number } };
const BOX = { x0: -5388, x1: -5112, z0: 1766, z1: 1962 }; // 寺址（到丹崖宝洞）和整条韬光径

/** 能不能留随机树：寺院一片（寺门以东 4 米到丹崖宝洞）、韬光径两边 3 米、寺门前那段竹林（两边 12 米）和寺边几片竹子不留 */
function keepAt(x: number, z: number): boolean {
  const s = TG_O.x - x, t = z - TG_O.z;
  if (s > -4 && s < 76 && t > -25 && t < 23) return false;
  if (BAMBOO_PATCHES.some(([cs, ct, rr]) => Math.hypot(s - cs, t - ct) < rr + 2)) return false;
  for (let i = 0; i < TG_PATH.length - 1; i++) {
    const [ax, az] = TG_PATH[i], [bx, bz] = TG_PATH[i + 1], vx = bx - ax, vz = bz - az, u = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz)));
    const d = Math.hypot(x - ax - u * vx, z - az - u * vz);
    if (d < 3 || (d < 12 && x < -5238 && x > -5306)) return false;
  }
  return true;
}

export function placeTaoguang(terrain: Terrain, vegGroups: THREE.Object3D[]): THREE.Group {
  const mt = terrain.meta, geo = terrain.mesh.geometry as THREE.BufferGeometry;
  const pa = geo.getAttribute('position') as THREE.BufferAttribute, col = geo.getAttribute('color') as THREE.BufferAttribute, spl = geo.getAttribute('splat') as THREE.BufferAttribute;
  const sample = (x: number, z: number, attr: THREE.BufferAttribute, c: number) => {
    const fi = (x - mt.x0) / mt.cell, fj = (z - mt.z0) / mt.cell, i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
    const at = (ii: number, jj: number) => attr.getComponent(jj * mt.nx + ii, c);
    return at(i, j) * (1 - a) * (1 - b) + at(i + 1, j) * a * (1 - b) + at(i, j + 1) * (1 - a) * b + at(i + 1, j + 1) * a * b;
  };
  const dem = (x: number, z: number) => sample(x, z, pa, 1);
  const G = taoguangGround(dem);

  const i0 = Math.floor((BOX.x0 - mt.x0) / mt.cell), i1 = Math.ceil((BOX.x1 - mt.x0) / mt.cell);
  const j0 = Math.floor((BOX.z0 - mt.z0) / mt.cell), j1 = Math.ceil((BOX.z1 - mt.z0) / mt.cell);
  const WX0 = mt.x0 + i0 * mt.cell, WZ0 = mt.z0 + j0 * mt.cell, NX = (i1 - i0) * mt.cell * 2, NZ = (j1 - j0) * mt.cell * 2;
  const X0 = WX0, X1 = WX0 + NX * 0.5, Z0 = WZ0, Z1 = WZ0 + NZ * 0.5;

  const root = new THREE.Group(); root.name = '韬光寺（主地图）';
  const patchPos = new Float32Array((NX + 1) * (NZ + 1) * 3);
  {
    const n = (NX + 1) * (NZ + 1), cc = new Float32Array(n * 3), ss = new Float32Array(n * 4);
    for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
      const k = j * (NX + 1) + i, x = WX0 + i * 0.5, z = WZ0 + j * 0.5;
      patchPos.set([x, G(x, z), z], 3 * k);
      for (let c = 0; c < 3; c++) cc[3 * k + c] = sample(x, z, col, c);
      for (let c = 0; c < 4; c++) ss[4 * k + c] = sample(x, z, spl, c);
    }
    const idx = new Uint32Array(NX * NZ * 6); let t = 0;
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + 1, d = a + NX + 1, e = d + 1; idx[t++] = a; idx[t++] = d; idx[t++] = b; idx[t++] = b; idx[t++] = d; idx[t++] = e; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(patchPos, 3)); g.setAttribute('color', new THREE.BufferAttribute(cc, 3)); g.setAttribute('splat', new THREE.BufferAttribute(ss, 4));
    g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals();
    { // 高度没动过的地方法线照抄主地形，台地里用自己的
      const gn = g.getAttribute('normal') as THREE.BufferAttribute, mn = geo.getAttribute('normal') as THREE.BufferAttribute, v3 = new THREE.Vector3(), v4 = new THREE.Vector3();
      for (let k = 0; k < gn.count; k++) {
        const wx = patchPos[3 * k], wz = patchPos[3 * k + 2], w = THREE.MathUtils.smoothstep(Math.abs(patchPos[3 * k + 1] - dem(wx, wz)), 0.02, 0.4);
        v3.set(sample(wx, wz, mn, 0), sample(wx, wz, mn, 1), sample(wx, wz, mn, 2)).normalize().multiplyScalar(1 - w).add(v4.set(gn.getX(k), gn.getY(k), gn.getZ(k)).multiplyScalar(w)).normalize();
        gn.setXYZ(k, v3.x, v3.y, v3.z);
      }
    }
    const land = new THREE.Mesh(g, terrain.mesh.material); land.name = '韬光寺局部地面（0.5 米）'; land.receiveShadow = true; root.add(land);
  }
  root.add(createTaoguang(dem, G, undefined, { mainMap: true }));

  // 随机树、立体植物：寺院一片、韬光径两边缩成 0
  {
    const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), p = new THREE.Vector3();
    for (const vg of vegGroups) vg.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return;
      let ch = false;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m4); p.setFromMatrixPosition(m4);
        if (p.x < X0 - 5 || p.x > X1 + 5 || p.z < Z0 - 5 || p.z > Z1 + 5) continue;
        if (!keepAt(p.x, p.z)) { o.setMatrixAt(i, zero); ch = true; }
      }
      if (ch) { o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere(); }
    });
  }
  // 主地形：范围里的顶点压到四周一格里局部地面最低处下 0.3 米（同于谦墓）
  const R = Math.round(mt.cell / 0.5);
  for (let j = j0 + 1; j < j1; j++) for (let i = i0 + 1; i < i1; i++) {
    const ci = (i - i0) * R, cj = (j - j0) * R; let lo = Infinity;
    for (let b = Math.max(0, cj - R); b <= Math.min(NZ, cj + R); b++) for (let a = Math.max(0, ci - R); a <= Math.min(NX, ci + R); a++) lo = Math.min(lo, patchPos[3 * (b * (NX + 1) + a) + 1]);
    const k = j * mt.nx + i; pa.setY(k, Math.min(pa.getY(k), lo - 0.3));
  }
  pa.needsUpdate = true; recomputeTerrainNormals(geo);
  return root;
}
