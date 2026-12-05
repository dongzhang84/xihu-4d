import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { recomputeTerrainNormals } from '../scene/terrainNormals';
import { createArcadeVilla, type ArcadeVillaParams } from '../generators/arcadeVilla';
import { createGableHouse, type GableHouseParams } from '../generators/gableHouse';
import { createStelePavilion } from '../generators/pavilion';
import { pavedRibbon } from '../generators/paving';
import { pathTexture } from './jingciTemple';
import { buildSpeciesTree, speciesLeafTexture, type Species } from '../generators/speciesTree';
import { barkMaterial, createLeafMaterial } from '../scene/vegetation';

/**
 * 保俶塔边的楼和亭（约 1915）。设计页 design/baochu.html 和主地图共用这一份（2026-12-04 用户审过设计稿 1："可以了……建模并入 3D 大图"）。
 * 数据 data/features/baochu-surround.json（坐标相对保俶塔，x 东、z 南）；考据 docs/research/保俶塔.md“塔周边的建筑”。
 * - createBaochuSite：拱廊洋楼、塔脚白楼、塔东白屋、山顶方亭、山脊路和下山路、木篱笆、几棵树（世界坐标）。
 * - padGround：楼和亭下压成台地（外放 1.5 米压平，再 5 米渐变回原地形）。
 * - siteKeep：立体植物、岩石让开楼、亭、路。
 * - placeBaochuSurround（主地图）：楼一带铺 0.5 米局部地面，主地形顶点压到局部地面下，山上的树和岩石让开、跟着地面挪。做法同俞楼（yulouPlace.ts）。
 */
export interface BaochuSite {
  origin: [number, number];
  buildings: { name: string; type: string; c: [number, number]; rot: number; pad: number; params: Record<string, unknown> }[];
  pavilion: { name: string; c: [number, number]; pad: number; span: number; columnHeight: number; roofHeight: number };
  paths: { name: string; w: number; line: [number, number][] }[];
  fence: [number, number][];
  trees: { kind: Species; c: [number, number]; h: number }[];
}
type HFn = (x: number, z: number) => number;

/** 台地：楼（含台基、正面台阶）外放 1.5 米压平，再 5 米渐变回原地形 */
export function padGround(S: BaochuSite, H: HFn): HFn {
  const [PX, PZ] = S.origin;
  const pads = [
    ...S.buildings.map((b) => { const p = b.params as { width: number; depth: number }; return { x: PX + b.c[0], z: PZ + b.c[1], hw: p.width / 2 + 0.4 + 1.5, hd: p.depth / 2 + 0.4 + 1.5 + 1.2, y: b.pad }; }),
    { x: PX + S.pavilion.c[0], z: PZ + S.pavilion.c[1], hw: S.pavilion.span / 2 + 1.5, hd: S.pavilion.span / 2 + 1.5, y: S.pavilion.pad },
  ];
  const ss = THREE.MathUtils.smoothstep;
  return (x, z) => {
    let y = H(x, z);
    for (const p of pads) {
      const d = Math.hypot(Math.max(Math.abs(x - p.x) - p.hw, 0), Math.max(Math.abs(z - p.z) - p.hd, 0));
      if (d < 5) y += (p.y - y) * (1 - ss(d, 0, 5));
    }
    return y;
  };
}

/** 世界坐标 (x, z) 上能不能留立体植物、岩石（楼外 4–5 米、亭 6 米、路边 3 米以内不留） */
export function siteKeep(S: BaochuSite): (x: number, z: number) => boolean {
  const [PX, PZ] = S.origin;
  return (x, z) => {
    const lx = x - PX, lz = z - PZ;
    if (Math.abs(lx) > 260 || Math.abs(lz) > 260) return true;
    for (const b of S.buildings) { const p = b.params as { width: number; depth: number }; if (Math.abs(lx - b.c[0]) < p.width / 2 + 4 && Math.abs(lz - b.c[1]) < p.depth / 2 + 5) return false; }
    if (Math.hypot(lx - S.pavilion.c[0], lz - S.pavilion.c[1]) < 6) return false;
    for (const p of S.paths) for (let k = 0; k + 1 < p.line.length; k++) {
      const [ax, az] = p.line[k], [bx, bz] = p.line[k + 1], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((lx - ax) * dx + (lz - az) * dz) / (dx * dx + dz * dz)));
      if (Math.hypot(lx - ax - dx * t, lz - az - dz * t) < p.w / 2 + 3) return false; // 岩石半径到 3 米，近了压在路上
    }
    return true;
  };
}

/** 楼、亭、路、篱笆、树（世界坐标）；label 给设计页挂名字牌用 */
export function createBaochuSite(S: BaochuSite, G: HFn, label?: (text: string, x: number, y: number, z: number) => void): THREE.Group {
  const [PX, PZ] = S.origin, W = (x: number, z: number): [number, number] => [PX + x, PZ + z];
  const grp = new THREE.Group(); grp.name = '保俶塔周边';
  const stone = new THREE.MeshStandardMaterial({ color: '#8f8b80', roughness: 0.95, userData: { envScale: 0.3 } });
  for (const b of S.buildings) {
    const [x, z] = W(...b.c);
    let o: THREE.Group, top: number;
    if (b.type === 'arcade') { const p = b.params as unknown as ArcadeVillaParams; o = createArcadeVilla(p); o.position.set(x, b.pad + (p.plinth ?? 0.6), z); top = p.storey1 + p.storey2 + (p.roofHeight ?? 3) + 2; }
    else { const p = b.params as unknown as GableHouseParams; o = createGableHouse(p, stone); o.position.set(x, b.pad + (p.base ?? 0.4), z); top = p.wallHeight + p.roofHeight + 2; } /* 必须传台基材质，不传就不做台基、房子悬空（踩坑 G22） */
    o.rotation.y = b.rot; o.name = b.name; grp.add(o);
    label?.(b.name, x, b.pad + top + 2, z);
  }
  {
    const P = S.pavilion, [x, z] = W(...P.c);
    const t = createStelePavilion({ sides: 4, span: P.span, columnHeight: P.columnHeight, overhang: 1.0, roofHeight: P.roofHeight, baseHeight: 0.45, steps: true, content: 'none' }, P.pad - 1.2, P.pad,
      { stone: null as unknown as THREE.Texture, stoneMat: new THREE.MeshStandardMaterial({ color: '#8a857a', roughness: 0.95, userData: { envScale: 0.3 } }) }); /* 柱、台基灰石（默认石色在天光下发白；照片里亭柱是深色） */
    t.position.set(x, 0, z); t.rotation.y = Math.PI / 2; t.name = P.name; grp.add(t); /* 台阶朝东，对山脊路 */
    label?.(P.name, x, P.pad + 8, z);
  }
  { // 路：条石路面，贴着压平后的地面
    const geo: THREE.BufferGeometry[] = [];
    for (const p of S.paths) geo.push(pavedRibbon(p.line.map(([x, z]) => W(x, z)), p.w, G, 0.06, 0).surface);
    const m = new THREE.Mesh(mergeGeometries(geo), new THREE.MeshStandardMaterial({ map: pathTexture(), color: '#c2b8a4', roughness: 0.93 }));
    m.receiveShadow = true; m.name = '山路'; grp.add(m);
  }
  { // 矮篱笆（甘博 1919：洋楼前坡边一道木栅）：桩 2 米一根、两道横杆
    const g: THREE.BufferGeometry[] = [], F = S.fence.map(([x, z]) => W(x, z));
    for (let k = 0; k + 1 < F.length; k++) {
      const [ax, az] = F[k], [bx, bz] = F[k + 1], L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / 2), ang = Math.atan2(bz - az, bx - ax);
      for (let i = 0; i <= n; i++) { const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n, y = G(x, z); const p = new THREE.BoxGeometry(0.1, 1.3, 0.1); p.translate(x, y + 0.5, z); g.push(p); }
      for (const hy of [0.45, 0.95]) {
        const segs = Math.ceil(L / 1);
        for (let i = 0; i < segs; i++) {
          const t0 = i / segs, t1 = (i + 1) / segs, x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0, x1 = ax + (bx - ax) * t1, z1 = az + (bz - az) * t1;
          const r = new THREE.BoxGeometry(L / segs + 0.02, 0.06, 0.05); r.rotateY(-ang); r.translate((x0 + x1) / 2, (G(x0, z0) + G(x1, z1)) / 2 + hy, (z0 + z1) / 2); g.push(r);
        }
      }
    }
    const m = new THREE.Mesh(mergeGeometries(g), new THREE.MeshStandardMaterial({ color: '#5d554b', roughness: 0.9 })); m.castShadow = true; m.name = '篱笆'; grp.add(m);
  }
  { // 树：照片里楼边有大树（樟、苦槠），塔边松
    const bark = barkMaterial(), leaf: Partial<Record<Species, THREE.MeshStandardMaterial>> = {};
    S.trees.forEach((t, i) => {
      const g = buildSpeciesTree(t.kind, 700 + i * 31, { height: t.h }), [x, z] = W(...t.c), y = G(x, z) - 0.2;
      leaf[t.kind] ??= createLeafMaterial(0xffffff, speciesLeafTexture(t.kind));
      for (const [geo, mat] of [[g.trunk, bark], [g.leaves, leaf[t.kind]!]] as const) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = i * 1.7; m.castShadow = true; grp.add(m); }
    });
  }
  return grp;
}

/** 主地图：局部地面 + 楼、亭、路；hillGroups 里的立体植物、岩石让开或跟着地面挪 */
export function placeBaochuSurround(S: BaochuSite, terrain: { mesh: THREE.Mesh; meta: { nx: number; x0: number; z0: number; cell: number } }, hillGroups: THREE.Object3D[]): THREE.Group {
  const mt = terrain.meta, geo = terrain.mesh.geometry as THREE.BufferGeometry;
  const pa = geo.getAttribute('position') as THREE.BufferAttribute, col = geo.getAttribute('color') as THREE.BufferAttribute, spl = geo.getAttribute('splat') as THREE.BufferAttribute;
  const sample = (x: number, z: number, attr: THREE.BufferAttribute, c: number) => {
    const fi = (x - mt.x0) / mt.cell, fj = (z - mt.z0) / mt.cell, i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
    const at = (ii: number, jj: number) => attr.getComponent(jj * mt.nx + ii, c);
    return at(i, j) * (1 - a) * (1 - b) + at(i + 1, j) * a * (1 - b) + at(i, j + 1) * (1 - a) * b + at(i + 1, j + 1) * a * b;
  };
  const dem = (x: number, z: number) => sample(x, z, pa, 1);
  const G = padGround(S, dem), keep = siteKeep(S);
  const [PX, PZ] = S.origin;

  // 局部地面范围：各台地 + 渐变 5 米 + 2 米、路两边 4 米，对齐到主地形格线
  let X0 = Infinity, X1 = -Infinity, Z0 = Infinity, Z1 = -Infinity;
  const ext = (x: number, z: number, hw: number, hd: number) => { X0 = Math.min(X0, x - hw); X1 = Math.max(X1, x + hw); Z0 = Math.min(Z0, z - hd); Z1 = Math.max(Z1, z + hd); };
  for (const b of S.buildings) { const p = b.params as { width: number; depth: number }; ext(PX + b.c[0], PZ + b.c[1], p.width / 2 + 9, p.depth / 2 + 10); }
  ext(PX + S.pavilion.c[0], PZ + S.pavilion.c[1], S.pavilion.span / 2 + 9, S.pavilion.span / 2 + 9);
  for (const p of S.paths) for (const [x, z] of p.line) ext(PX + x, PZ + z, 4, 4); // 路也铺在局部地面上（主地形 12.5 米三角形和双线性高度差几十厘米，路会埋进土里）
  const i0 = Math.floor((X0 - mt.x0) / mt.cell), i1 = Math.ceil((X1 - mt.x0) / mt.cell);
  const j0 = Math.floor((Z0 - mt.z0) / mt.cell), j1 = Math.ceil((Z1 - mt.z0) / mt.cell);
  const WX0 = mt.x0 + i0 * mt.cell, WZ0 = mt.z0 + j0 * mt.cell, NX = (i1 - i0) * mt.cell * 2, NZ = (j1 - j0) * mt.cell * 2;

  const root = new THREE.Group(); root.name = '保俶塔周边（主地图）';
  const patchPos = new Float32Array((NX + 1) * (NZ + 1) * 3);
  {
    const n = (NX + 1) * (NZ + 1), cc = new Float32Array(n * 3), ssA = new Float32Array(n * 4);
    for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
      const k = j * (NX + 1) + i, x = WX0 + i * 0.5, z = WZ0 + j * 0.5;
      patchPos.set([x, G(x, z), z], 3 * k);
      for (let c = 0; c < 3; c++) cc[3 * k + c] = sample(x, z, col, c);
      for (let c = 0; c < 4; c++) ssA[4 * k + c] = sample(x, z, spl, c); // 地表权重照抄（宝石山颜色在叠加图上，按世界坐标取，局部地面也一样）
    }
    const idx = new Uint32Array(NX * NZ * 6); let t = 0;
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + 1, d = a + NX + 1, e = d + 1; idx[t++] = a; idx[t++] = d; idx[t++] = b; idx[t++] = b; idx[t++] = d; idx[t++] = e; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(patchPos, 3)); g.setAttribute('color', new THREE.BufferAttribute(cc, 3)); g.setAttribute('splat', new THREE.BufferAttribute(ssA, 4));
    g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals();
    { // 没压平的地方法线照抄主地形（接缝不显），压平过的用自己的
      const gn = g.getAttribute('normal') as THREE.BufferAttribute, mn = geo.getAttribute('normal') as THREE.BufferAttribute, v3 = new THREE.Vector3(), v4 = new THREE.Vector3();
      for (let k = 0; k < gn.count; k++) {
        const wx = patchPos[3 * k], wz = patchPos[3 * k + 2], w = THREE.MathUtils.smoothstep(Math.abs(patchPos[3 * k + 1] - dem(wx, wz)), 0.02, 0.4);
        v3.set(sample(wx, wz, mn, 0), sample(wx, wz, mn, 1), sample(wx, wz, mn, 2)).normalize().multiplyScalar(1 - w).add(v4.set(gn.getX(k), gn.getY(k), gn.getZ(k)).multiplyScalar(w)).normalize();
        gn.setXYZ(k, v3.x, v3.y, v3.z);
      }
    }
    const land = new THREE.Mesh(g, terrain.mesh.material); land.name = '保俶塔周边局部地面（0.5 米）'; land.receiveShadow = true; root.add(land);
  }
  root.add(createBaochuSite(S, G));

  // 立体植物、岩石：楼、亭、路边的缩成 0；局部地面范围里的跟着地面上下挪（按压地形以前的原高度算）
  {
    const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), p = new THREE.Vector3();
    const X1w = WX0 + NX * 0.5, Z1w = WZ0 + NZ * 0.5;
    for (const hg of hillGroups) hg.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return;
      let ch = false;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m4); p.setFromMatrixPosition(m4);
        if (Math.abs(p.x - PX) > 260 || Math.abs(p.z - PZ) > 260) continue;
        if (!keep(p.x, p.z)) { o.setMatrixAt(i, zero); ch = true; continue; }
        if (p.x <= WX0 || p.x >= X1w || p.z <= WZ0 || p.z >= Z1w) continue;
        const dy = G(p.x, p.z) - dem(p.x, p.z);
        if (Math.abs(dy) > 0.02) { m4.elements[13] += dy; o.setMatrixAt(i, m4); ch = true; }
      }
      if (ch) { o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere(); }
    });
  }
  // 主地形：范围里的顶点压到四周一格里局部地面最低处下 0.3 米（同俞楼）
  const C = mt.cell, R = Math.round(C / 0.5);
  for (let j = j0 + 1; j < j1; j++) for (let i = i0 + 1; i < i1; i++) {
    const ci = (i - i0) * R, cj = (j - j0) * R; let lo = Infinity;
    for (let b = Math.max(0, cj - R); b <= Math.min(NZ, cj + R); b++) for (let a = Math.max(0, ci - R); a <= Math.min(NX, ci + R); a++) lo = Math.min(lo, patchPos[3 * (b * (NX + 1) + a) + 1]);
    const k = j * mt.nx + i; pa.setY(k, Math.min(pa.getY(k), lo - 0.3));
  }
  pa.needsUpdate = true; recomputeTerrainNormals(geo);
  return root;
}
