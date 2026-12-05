import * as THREE from 'three';
import { setupPage } from './pageKit';
import { installCoplanar } from './coplanarCheck';
import { previewGroundMaterial, addGroundAttributes } from './previewGround';
import { createWater } from '../scene/water';
import { fetchTerrainData } from '../scene/terrain';
import { createXiling, xilingGround, padOf, XILING } from '../landmarks/xiling';

/**
 * 西泠印社早期四座设计稿（design/xiling.html，2026-12-04 设计稿 1，约 1915）。独立页面，不进主地图。
 * 仰贤亭（1905）、宝印山房（1912）、四照阁和题襟馆（1914）。坐标是主地图世界坐标，地形是主地图的真实地形，一点不动：房子地面取所在处最高的地面，高的一边开门，低的几边石砌高台托起（设计稿 4）。
 * ?view=bird | top（北在上）| lake（湖上往北）| summit（山顶两座）| side（西边坡下看四照阁）| front（宝印山房、仰贤亭正面）；?labels=0|1
 */
const { query, scene, atmo, label, labels, light, views, run, V } = setupPage();
const [meta, buf] = await fetchTerrainData(import.meta.env.BASE_URL);
const raw = new Int16Array(buf);
const H = (x: number, z: number) => {
  const fi = (x - meta.x0) / meta.cell, fj = (z - meta.z0) / meta.cell, i = Math.floor(fi), j = Math.floor(fj), u = fi - i, w = fj - j;
  const at = (ii: number, jj: number) => raw[jj * meta.nx + ii] * meta.unit;
  return at(i, j) * (1 - u) * (1 - w) + at(i + 1, j) * u * (1 - w) + at(i, j + 1) * (1 - u) * w + at(i + 1, j + 1) * u * w;
};
const HS = H, G = xilingGround(H); // 地形照 DEM，不挖：只有山腰台地往外垫、四边石磡（设计稿 6）
const CX = -1118, CZ = 870;
const X0 = CX - 160, X1 = CX + 160, Z0 = CZ - 140, Z1 = CZ + 140;
{
  const g = new THREE.PlaneGeometry(X1 - X0, Z1 - Z0, X1 - X0, Z1 - Z0).rotateX(-Math.PI / 2); // 1 米一格
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let k = 0; k < pos.count; k++) { const x = pos.getX(k) + CX, z = pos.getZ(k) + CZ; pos.setXYZ(k, x, G(x, z), z); }
  g.computeVertexNormals(); addGroundAttributes(g);
  const land = new THREE.Mesh(g, await previewGroundMaterial()); land.receiveShadow = true; land.name = '地形'; scene.add(land);
}
const normals = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/waternormals.jpg`);
const water = createWater({ width: 1500, depth: 1500, normals, sunDir: atmo.sunDir, waterColor: new THREE.Color('#3b4a42') });
water.mesh.position.set(CX, 0, CZ); scene.add(water.mesh);

const site = createXiling(HS, G, (t, x, y, z) => label(t, x, y, z, 2.2)); scene.add(site);
label('孤山路', -1120, 8, 948, 2.2); label('（1924 年后这里建华严经塔）', XILING[2].x, padOf(G, XILING[2]) + 14, XILING[2].z, 1.6);
installCoplanar(site);
labels.visible = query.get('labels') === '1' || (query.get('labels') !== '0' && ['bird', 'top', null].includes(query.get('view')) && !query.get('cam'));
light(new THREE.Vector3(CX, 18, CZ), 120);
views({
  bird: [V(CX + 40, 70, CZ + 130), V(CX, 18, CZ - 5)],
  top: [V(CX, 200, CZ + 0.01), V(CX, 0, CZ)],
  lake: [V(CX + 10, 3, CZ + 230), V(CX, 18, CZ)],
  summit: [V(-1118, 27, 878), V(-1119, 23, 858)],
  side: [V(-1150, 22, 830), V(-1122, 22, 856)],
  front: [V(-1112, 19, 920), V(-1112, 20, 890)],
}, 'bird');
run((t) => water.update(t));
