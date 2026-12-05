import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { setupPage } from './pageKit';
import { installCoplanar } from './coplanarCheck';
import { createWater } from '../scene/water';
import { fetchTerrainData } from '../scene/terrain';
import { createBaochuPagoda, type BaochuParams } from '../generators/brickPagoda';
import { createArcadeVilla, type ArcadeVillaParams } from '../generators/arcadeVilla';
import { createGableHouse, type GableHouseParams } from '../generators/gableHouse';
import { createStelePavilion } from '../generators/pavilion';
import { pavedRibbon } from '../generators/paving';
import { pathTexture } from '../landmarks/jingciTemple';
import { buildSpeciesTree, speciesLeafTexture, type Species } from '../generators/speciesTree';
import { barkMaterial, createLeafMaterial } from '../scene/vegetation';
import { hillColorMap, createHillDetail, beishanOpts, type HillDetailOpts } from '../scene/hillDetail';
import baochuta from '../../data/features/baochuta.json';
import site from '../../data/features/baochu-surround.json';

/**
 * 保俶塔边的楼和亭（design/baochu.html，2026-12-04 设计稿 v1，独立页面，不进主地图）。考据 docs/research/保俶塔.md“塔周边的建筑”，数据 data/features/baochu-surround.json。
 * 塔西山脊上拱廊洋楼（新构件 arcadeVilla.ts）、塔脚白楼（同构件不开拱廊）、塔东白屋（硬山房）、山顶岩石上的方亭、山脊路和下山路、矮篱笆、几棵树。
 * 地面：主地图的真实地形，楼下按台地压平（边上 5 米渐变）；颜色和山上的树、岩石同主地图（scene/hillDetail.ts）。
 * ?view=bird | top（北在上）| lake1918（湖上，甘博 1918 方向）| photo1919（塔西岩石上往东，甘博 1919）| yadong（西南岩石往塔，亜東 1920s）| pavilion；?labels=0|1
 */
const { query, scene, atmo, label, labels, light, views, run, V } = setupPage();
type Bld = { name: string; type: string; c: [number, number]; rot: number; pad: number; params: Record<string, unknown> };
const S = site as unknown as { origin: [number, number]; buildings: Bld[]; pavilion: { name: string; c: [number, number]; pad: number; span: number; columnHeight: number; roofHeight: number }; paths: { name: string; w: number; line: [number, number][] }[]; fence: [number, number][]; trees: { kind: Species; c: [number, number]; h: number }[] };
const [PX, PZ] = S.origin;
const W = (x: number, z: number): [number, number] => [PX + x, PZ + z]; // 局部 → 世界

const [meta, buf] = await fetchTerrainData(import.meta.env.BASE_URL);
const raw = new Int16Array(buf);
const H = (x: number, z: number) => {
  const fi = (x - meta.x0) / meta.cell, fj = (z - meta.z0) / meta.cell, i = Math.floor(fi), j = Math.floor(fj), u = fi - i, w = fj - j;
  const at = (ii: number, jj: number) => raw[jj * meta.nx + ii] * meta.unit;
  return at(i, j) * (1 - u) * (1 - w) + at(i + 1, j) * u * (1 - w) + at(i, j + 1) * (1 - u) * w + at(i + 1, j + 1) * u * w;
};
// 台地：楼（含台基、台阶）外放 1.5 米压平，再 5 米渐变回原地形
const pads = [
  ...S.buildings.map((b) => { const p = b.params as { width: number; depth: number }; return { c: W(...b.c), hw: p.width / 2 + 0.4 + 1.5, hd: p.depth / 2 + 0.4 + 1.5 + 1.2, y: b.pad }; }),
  { c: W(...S.pavilion.c), hw: S.pavilion.span / 2 + 1.5, hd: S.pavilion.span / 2 + 1.5, y: S.pavilion.pad },
];
const ss = THREE.MathUtils.smoothstep;
const G = (x: number, z: number) => {
  let y = H(x, z);
  for (const p of pads) {
    const d = Math.hypot(Math.max(Math.abs(x - p.c[0]) - p.hw, 0), Math.max(Math.abs(z - p.c[1]) - p.hd, 0));
    if (d < 5) y += (p.y - y) * (1 - ss(d, 0, 5));
  }
  return y;
};

// ---- 地面：外圈 6.25 米一格、中间一块 1.25 米一格（框边落在同一条格线上，接缝不裂）；颜色图和主地图同一份 ----
const BOX = { x0: -1150, x1: 150, z0: -750, z1: 450 }; // 对齐地形 12.5 米格子
const FINE = { x0: -587.5, x1: -262.5, z0: -375, z1: -125 };
const HD: HillDetailOpts = { ...beishanOpts(G, { x: PX, z: PZ }, false), box: BOX };
const colorMap = hillColorMap(HD, 'color');
const groundMat = new THREE.MeshStandardMaterial({ map: colorMap, roughness: 1, userData: { envScale: 0.45 } });
const gridMesh = (bx: typeof BOX, step: number, skip?: typeof BOX) => {
  const nx = Math.round((bx.x1 - bx.x0) / step), nz = Math.round((bx.z1 - bx.z0) / step), pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const x = bx.x0 + i * step, z = bx.z0 + j * step;
    pos.push(x, G(x, z), z); uv.push((x - BOX.x0) / (BOX.x1 - BOX.x0), 1 - (z - BOX.z0) / (BOX.z1 - BOX.z0));
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = bx.x0 + (i + 0.5) * step, z = bx.z0 + (j + 0.5) * step;
    if (skip && x > skip.x0 && x < skip.x1 && z > skip.z0 && z < skip.z1) continue;
    const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, groundMat); m.receiveShadow = true; scene.add(m); return m;
};
gridMesh(BOX, 6.25, FINE).name = '地形（外圈）';
gridMesh(FINE, 1.25).name = '地形（塔边，台地压平）';

const normals = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/waternormals.jpg`);
const water = createWater({ width: 4500, depth: 3000, normals, sunDir: atmo.sunDir, waterColor: new THREE.Color('#3b4a42') });
water.mesh.position.set(PX - 700, 0, PZ + 140 + 1500); scene.add(water.mesh); /* 只铺山南（北里湖）；山北平地比湖面低的地方不放水 */

// ---- 塔和周边 ----
const siteGrp = new THREE.Group(); siteGrp.name = '保俶塔周边'; scene.add(siteGrp);
{ const pg = createBaochuPagoda(baochuta.states[0].params as BaochuParams); pg.position.set(PX, H(PX, PZ), PZ); scene.add(pg); }
for (const b of S.buildings) {
  const [x, z] = W(...b.c);
  let o: THREE.Group, top: number;
  if (b.type === 'arcade') { const p = b.params as unknown as ArcadeVillaParams; o = createArcadeVilla(p); o.position.set(x, b.pad + (p.plinth ?? 0.6), z); top = p.storey1 + p.storey2 + (p.roofHeight ?? 3) + 2; }
  else { const p = b.params as unknown as GableHouseParams; o = createGableHouse(p, new THREE.MeshStandardMaterial({ color: '#8f8b80', roughness: 0.95, userData: { envScale: 0.3 } })); /* 必须传台基材质，不传就不做台基、房子悬空 0.4 米（12-04 用户截图） */ o.position.set(x, b.pad + (p.base ?? 0.4), z); top = p.wallHeight + p.roofHeight + 2; }
  o.rotation.y = b.rot; o.name = b.name; siteGrp.add(o);
  label(b.name, x, b.pad + top + 2, z, 2.4);
}
{
  const P = S.pavilion, [x, z] = W(...P.c);
  const t = createStelePavilion({ sides: 4, span: P.span, columnHeight: P.columnHeight, overhang: 1.0, roofHeight: P.roofHeight, baseHeight: 0.45, steps: true, content: 'none' }, P.pad - 1.2, P.pad, { stone: null as unknown as THREE.Texture, stoneMat: new THREE.MeshStandardMaterial({ color: '#8a857a', roughness: 0.95, userData: { envScale: 0.3 } }) }); /* 柱、台基灰石（默认石色在天光下发白；照片里亭柱是深色） */
  t.position.set(x, 0, z); t.rotation.y = Math.PI / 2; t.name = P.name; siteGrp.add(t); /* 台阶朝东，对山脊路 */
  label(P.name, x, P.pad + 8, z, 2.4);
}
label('保俶塔', PX, H(PX, PZ) + 50, PZ, 2.4);
// 路：条石路面，贴着压平后的地面
{
  const geo: THREE.BufferGeometry[] = [];
  for (const p of S.paths) geo.push(pavedRibbon(p.line.map(([x, z]) => W(x, z)), p.w, G, 0.06, 0).surface);
  const m = new THREE.Mesh(mergeGeometries(geo), new THREE.MeshStandardMaterial({ map: pathTexture(), color: '#c2b8a4', roughness: 0.93 }));
  m.receiveShadow = true; m.name = '山路'; siteGrp.add(m);
}
// 矮篱笆（甘博 1919：洋楼前坡边一道木栅）：桩 2 米一根、两道横杆
{
  const g: THREE.BufferGeometry[] = [], F = S.fence.map(([x, z]) => W(x, z));
  for (let k = 0; k + 1 < F.length; k++) {
    const [ax, az] = F[k], [bx, bz] = F[k + 1], L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / 2), ang = Math.atan2(bz - az, bx - ax);
    for (let i = 0; i <= n; i++) { const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n, y = G(x, z); const p = new THREE.BoxGeometry(0.1, 1.3, 0.1); p.translate(x, y + 0.5, z); g.push(p); }
    for (const hy of [0.45, 0.95]) {
      const segs = Math.ceil(L / 1); for (let i = 0; i < segs; i++) {
        const t0 = i / segs, t1 = (i + 1) / segs, x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0, x1 = ax + (bx - ax) * t1, z1 = az + (bz - az) * t1;
        const r = new THREE.BoxGeometry(L / segs + 0.02, 0.06, 0.05); r.rotateY(-ang); r.translate((x0 + x1) / 2, (G(x0, z0) + G(x1, z1)) / 2 + hy, (z0 + z1) / 2); g.push(r);
      }
    }
  }
  const m = new THREE.Mesh(mergeGeometries(g), new THREE.MeshStandardMaterial({ color: '#5d554b', roughness: 0.9 })); m.castShadow = true; m.name = '篱笆'; siteGrp.add(m);
}
// 树：照片里楼边有大树（樟、苦槠），塔边松
{
  const bark = barkMaterial(), leaf: Partial<Record<Species, THREE.MeshStandardMaterial>> = {};
  S.trees.forEach((t, i) => {
    const g = buildSpeciesTree(t.kind, 700 + i * 31, { height: t.h }), [x, z] = W(...t.c), y = G(x, z) - 0.2;
    leaf[t.kind] ??= createLeafMaterial(0xffffff, speciesLeafTexture(t.kind));
    for (const [geo, mat] of [[g.trunk, bark], [g.leaves, leaf[t.kind]!]] as const) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = i * 1.7; m.castShadow = true; siteGrp.add(m); }
  });
}
// 山上着色以外立体的树、岩石（同主地图）；楼、路、亭周围让开，其余按压平后的地面落地
{
  const det = createHillDetail(HD); scene.add(det.group);
  const keep = (x: number, z: number) => {
    const lx = x - PX, lz = z - PZ;
    for (const b of S.buildings) { const p = b.params as { width: number; depth: number }; if (Math.abs(lx - b.c[0]) < p.width / 2 + 4 && Math.abs(lz - b.c[1]) < p.depth / 2 + 5) return false; }
    if (Math.hypot(lx - S.pavilion.c[0], lz - S.pavilion.c[1]) < 6) return false;
    for (const p of S.paths) for (let k = 0; k + 1 < p.line.length; k++) {
      const [ax, az] = p.line[k], [bx, bz] = p.line[k + 1], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((lx - ax) * dx + (lz - az) * dz) / (dx * dx + dz * dz)));
      if (Math.hypot(lx - ax - dx * t, lz - az - dz * t) < p.w / 2 + 1.2) return false;
    }
    return true;
  };
  const m4 = new THREE.Matrix4(), v = new THREE.Vector3(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
  let gone = 0;
  det.group.traverse((o) => {
    if (!(o instanceof THREE.InstancedMesh)) return;
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, m4); v.setFromMatrixPosition(m4);
      if (Math.abs(v.x - PX) > 250 || Math.abs(v.z - PZ) > 250) continue;
      if (!keep(v.x, v.z)) { o.setMatrixAt(i, zero); gone++; }
    }
    o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere();
  });
  console.info('[baochu] 让开的立体植物、岩石', gone, JSON.stringify(det.counts));
}
installCoplanar(siteGrp);
(window as unknown as { __site: THREE.Object3D }).__site = siteGrp; // 调试

labels.visible = query.get('labels') === '1' || (query.get('labels') !== '0' && ['bird', 'top', null].includes(query.get('view')) && !query.get('cam'));
light(new THREE.Vector3(PX - 50, 60, PZ + 20), 260);

const L = (x: number, y: number, z: number) => V(PX + x, y, PZ + z);
views({
  bird: [L(10, 125, 150), L(-50, 60, 12)],
  top: [L(-50, 330, 20.01), L(-50, 0, 20)],
  lake1918: [L(30, 3, 430), L(-40, 62, 0)], // 湖上往北（甘博 1918：塔、洋楼、亭的左右次序）
  photo1919: [L(-100, 82, 38), L(-20, 63, 6)], // 塔西岩石上往东看洋楼和塔（甘博 1919）
  yadong: [L(-78, 73, 58), L(-6, 66, 2)], // 西南岩石上看塔脚白楼（亜東 1920s）
  pavilion: [L(-152, 73, 74), L(-128, 70, 52)],
  front: [L(-46, 71, 62), L(-55, 69, 20)], // 洋楼正面（拱廊）
}, 'bird');
run((t) => water.update(t));
