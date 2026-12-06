import * as THREE from 'three';
import { setupPage } from './pageKit';
import { installCoplanar } from './coplanarCheck';
import { previewGroundMaterial, addGroundAttributes } from './previewGround';
import { fetchTerrainData } from '../scene/terrain';
import { createWushan, WS_BOX, WS_CAMPHOR, WS_TEMPLE } from '../landmarks/wushan';
import { paintWushanGround } from '../landmarks/wushanGround';

/**
 * 吴山（城隍山）山上民居（约 1915）设计稿（design/wushan.html，2026-12-05 设计稿 1）。独立页面，不进主地图。考据 docs/research/吴山.md。
 * ?view=bird（东北方鸟瞰）| top（北在上）| ridge（山脊路上往北走）| camphor（大樟树下往东北看城）| temple（山顶小庙和石芽）| city（城里往南看吴山）| steps（下山石阶往上看）；?labels=0|1
 */
const { query, scene, label, labels, light, views, run, V } = setupPage();
const [meta, buf] = await fetchTerrainData(import.meta.env.BASE_URL);
const raw = new Int16Array(buf);
const H = (x: number, z: number) => {
  const fi = (x - meta.x0) / meta.cell, fj = (z - meta.z0) / meta.cell, i = Math.floor(fi), j = Math.floor(fj), u = fi - i, w = fj - j;
  const at = (ii: number, jj: number) => raw[jj * meta.nx + ii] * meta.unit;
  return at(i, j) * (1 - u) * (1 - w) + at(i + 1, j) * u * (1 - w) + at(i, j + 1) * (1 - u) * w + at(i + 1, j + 1) * u * w;
};
const site = createWushan(H, (t, x, y, z) => label(t, x, y, z, 3.2)); scene.add(site);
const G = site.userData.G as (x: number, z: number) => number; // 整平后的地面（设计稿 3：房子底下整平、平滑接回原坡）
const X0 = WS_BOX.x0 - 150, X1 = WS_BOX.x1 + 150, Z0 = WS_BOX.z0 - 150, Z1 = WS_BOX.z1 + 120, CX = (X0 + X1) / 2, CZ = (Z0 + Z1) / 2;
{
  const g = new THREE.PlaneGeometry(X1 - X0, Z1 - Z0, X1 - X0, Z1 - Z0).rotateX(-Math.PI / 2); // 1 米一格
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let k = 0; k < pos.count; k++) { const x = pos.getX(k) + CX, z = pos.getZ(k) + CZ; pos.setXYZ(k, x, G(x, z), z); }
  g.computeVertexNormals(); addGroundAttributes(g);
  if (query.get('paint') !== '0') paintWushanGround(g, H, site.userData.trodden, site.userData.houseXZ); // 12-05 晚：宝石山那样着色（?paint=0 对照原来的）
  const land = new THREE.Mesh(g, await previewGroundMaterial()); land.receiveShadow = true; land.name = '地形'; scene.add(land);
}
installCoplanar(site);
labels.visible = query.get('labels') === '1' || (query.get('labels') !== '0' && ['bird', 'top', null].includes(query.get('view')) && !query.get('cam'));
(window as unknown as { __ws: unknown }).__ws = { site, H, houses: site.userData.houses };
light(V(1340, 50, 2490), 280);
const C = WS_CAMPHOR, T = WS_TEMPLE;
views({
  bird: [V(1620, 230, 2200), V(1300, 50, 2480)],
  top: [V(1350, 700, 2490.01), V(1350, 0, 2490)],
  ridge: [V(1240, G(1240, 2566) + 1.7, 2566), V(1250, G(1250, 2470) + 3, 2470)], // 山脊路上往北走
  camphor: [V(C.x + 30, G(C.x + 30, C.z - 22) + 1.7, C.z - 22), V(C.x - 2, G(C.x, C.z) + 8, C.z + 2)], // 东北坡上往回看大樟树和树下门屋（吴山其二的角度）
  temple: [V(T.x - 4, G(T.x - 4, T.z - 32) + 2, T.z - 32), V(T.x + 6, G(T.x, T.z) + 3, T.z)],
  city: [V(1330, 60, 2150), V(1290, 55, 2470)], // 城里往南看吴山
  steps: [V(1360, G(1360, 2262) + 1.7, 2262), V(1372, G(1372, 2350) + 2, 2350)],
}, 'bird');
run(() => {});
