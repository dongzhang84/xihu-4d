import * as THREE from 'three';
import { setupPage } from './pageKit';
import { installCoplanar } from './coplanarCheck';
import { previewGroundMaterial, addGroundAttributes } from './previewGround';
import { fetchTerrainData } from '../scene/terrain';
import { createYuqian, yuqianGround, yqWorld } from '../landmarks/yuqian';

/**
 * 于谦墓（约 1915）设计稿（design/yuqian.html，2026-12-04 设计稿 1）。独立页面，不进主地图。
 * 照二我轩老照片（Bristol HPC Ar01-022，约 1908–1910）。坐标是主地图世界坐标，地形是主地图的真实地形，不挖：只有墓台往上垫。
 * ?view=bird | top（北在上）| photo（老照片机位：墓道上往西看墓门）| tomb（墓台上）| side ；?labels=0|1
 */
const { query, scene, label, labels, light, views, run, V } = setupPage();
const [meta, buf] = await fetchTerrainData(import.meta.env.BASE_URL);
const raw = new Int16Array(buf);
const H = (x: number, z: number) => {
  const fi = (x - meta.x0) / meta.cell, fj = (z - meta.z0) / meta.cell, i = Math.floor(fi), j = Math.floor(fj), u = fi - i, w = fj - j;
  const at = (ii: number, jj: number) => raw[jj * meta.nx + ii] * meta.unit;
  return at(i, j) * (1 - u) * (1 - w) + at(i + 1, j) * u * (1 - w) + at(i, j + 1) * (1 - u) * w + at(i + 1, j + 1) * u * w;
};
const G = yuqianGround(H);
const [CX, CZ] = yqWorld(20, 0).map(Math.round);
const X0 = CX - 130, X1 = CX + 130, Z0 = CZ - 130, Z1 = CZ + 130;
{
  const g = new THREE.PlaneGeometry(X1 - X0, Z1 - Z0, X1 - X0, Z1 - Z0).rotateX(-Math.PI / 2); // 1 米一格
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let k = 0; k < pos.count; k++) { const x = pos.getX(k) + CX, z = pos.getZ(k) + CZ; pos.setXYZ(k, x, G(x, z), z); }
  g.computeVertexNormals(); addGroundAttributes(g);
  const land = new THREE.Mesh(g, await previewGroundMaterial()); land.receiveShadow = true; land.name = '地形'; scene.add(land);
}
const site = createYuqian(H, G, (t, x, y, z) => label(t, x, y, z, 2.2)); scene.add(site);
const { gateS, gateY, L } = site.userData as { gateS: number; gateY: number; L: number };
installCoplanar(site);
labels.visible = query.get('labels') === '1' || (query.get('labels') !== '0' && ['bird', 'top', null].includes(query.get('view')) && !query.get('cam'));
const W = (s: number, t: number, y: number) => { const [x, z] = yqWorld(s, t); return V(x, y, z); };
light(W(10, 0, L), 90);
views({
  bird: [W(gateS + 55, 40, gateY + 35), W(gateS - 8, 0, gateY + 2)],
  top: [V(CX, 160, CZ + 0.01), V(CX, 0, CZ)],
  photo: [W(gateS + 24, -0.4, G(...yqWorld(gateS + 24, -0.4)) + 1.6), W(gateS, 0, gateY + 2.6)],
  tomb: [W(2.5, 6, L + 2.2), W(-5, -1, L + 1.2)],
  side: [W(gateS - 2, 32, gateY + 9), W(-2, 0, L)],
}, 'photo');
run(() => {});
