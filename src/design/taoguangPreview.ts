import * as THREE from 'three';
import { setupPage } from './pageKit';
import { installCoplanar } from './coplanarCheck';
import { previewGroundMaterial, addGroundAttributes } from './previewGround';
import { fetchTerrainData } from '../scene/terrain';
import { createTaoguang, taoguangGround, tgWorld, tgLevels, TG_STAIR_STATS } from '../landmarks/taoguang';

/**
 * 韬光寺（约 1915）设计稿（design/taoguang.html，2026-12-04 设计稿 1）。独立页面，不进主地图。
 * 照二我轩老照片（Bristol HPC Ar01-045，约 1908–1910）做寺门和竹林石阶；寺里布局按文献推测。地形不挖：台地只往上垫。
 * ?view=photo（老照片机位：寺门前石阶上往上看）| bird | top（北在上）| side（南边看层层台地）| yard（大殿前往上看）| pool（金莲池）| lou（观海楼楼上往东看）| path（韬光径半路）；?labels=0|1
 */
const { query, scene, label, labels, light, views, run, V } = setupPage();
const [meta, buf] = await fetchTerrainData(import.meta.env.BASE_URL);
const raw = new Int16Array(buf);
const H = (x: number, z: number) => {
  const fi = (x - meta.x0) / meta.cell, fj = (z - meta.z0) / meta.cell, i = Math.floor(fi), j = Math.floor(fj), u = fi - i, w = fj - j;
  const at = (ii: number, jj: number) => raw[jj * meta.nx + ii] * meta.unit;
  return at(i, j) * (1 - u) * (1 - w) + at(i + 1, j) * u * (1 - w) + at(i, j + 1) * (1 - u) * w + at(i + 1, j + 1) * u * w;
};
const G = taoguangGround(H);
const X0 = -5440, X1 = -5090, Z0 = 1680, Z1 = 2000, CX = (X0 + X1) / 2, CZ = (Z0 + Z1) / 2;
{
  const g = new THREE.PlaneGeometry(X1 - X0, Z1 - Z0, X1 - X0, Z1 - Z0).rotateX(-Math.PI / 2); // 1 米一格
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let k = 0; k < pos.count; k++) { const x = pos.getX(k) + CX, z = pos.getZ(k) + CZ; pos.setXYZ(k, x, G(x, z), z); }
  g.computeVertexNormals(); addGroundAttributes(g);
  const land = new THREE.Mesh(g, await previewGroundMaterial()); land.receiveShadow = true; land.name = '地形'; scene.add(land);
}
const site = createTaoguang(H, G, (t, x, y, z) => label(t, x, y, z, 2.2)); scene.add(site);
installCoplanar(site);
labels.visible = query.get('labels') === '1' || (query.get('labels') !== '0' && ['bird', 'top', null].includes(query.get('view')) && !query.get('cam'));
const L = tgLevels(H);
(window as unknown as { __tg: unknown }).__tg = { site, G, L, stairs: TG_STAIR_STATS }; // 调试：查石阶悬空、各台面高
const W = (s: number, t: number, y: number) => { const [x, z] = tgWorld(s, t); return V(x, y, z); };
const g = (s: number, t: number) => G(...tgWorld(s, t));
light(W(30, 0, L[4]), 120);
views({
  photo: [W(-16, 0.3, g(-16, 0.3) + 1.6), W(1.6, 0, L[0] + 2.4)],
  bird: [W(-55, 55, L[0] + 60), W(30, 0, L[2])],
  top: [V(-5330, 330, 1810.01), V(-5330, 0, 1810)],
  lou: [W(34.3, -2.5, L[4] + 6.6), W(-400, 60, L[0] - 25)], // 观海楼楼上往东南远看
  side: [W(14, 85, L[1] + 52), W(36, 0, L[3])], // 南边竹梢上方看层层台地
  yard: [W(12.8, 4.5, L[1] + 1.7), W(40, -2, L[4] + 6)], // 大殿前往上看观海楼
  pool: [W(23.5, -11.5, L[2] + 5.5), W(16.5, -17, L[2])], // 金莲池
  path: [V(-5212, G(-5212, 1805.5) + 1.8, 1805.5), V(-5262, G(-5262, 1794) + 5, 1794)], // 韬光径半路往上看
}, 'photo');
run(() => {});
