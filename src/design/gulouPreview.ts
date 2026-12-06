import * as THREE from 'three';
import { setupPage } from './pageKit';
import { installCoplanar } from './coplanarCheck';
import { previewGroundMaterial, addGroundAttributes } from './previewGround';
import { fetchTerrainData } from '../scene/terrain';
import { createGulou, glToW } from '../landmarks/gulou';

/**
 * 杭州鼓楼（约 1915）设计稿（design/gulou.html，2026-12-06 设计稿 1）。独立页面，不进主地图。考据 docs/research/鼓楼.md。
 * ?view=bird | north（御街北边往南看，1933 照片的角度）| front（正面近看，1934 照片）| side | stair（台阶顶接台）| top；?labels=0|1
 */
const { query, scene, label, labels, light, views, run, V } = setupPage();
const [meta, buf] = await fetchTerrainData(import.meta.env.BASE_URL);
const raw = new Int16Array(buf);
const H = (x: number, z: number) => {
  const fi = (x - meta.x0) / meta.cell, fj = (z - meta.z0) / meta.cell, i = Math.floor(fi), j = Math.floor(fj), u = fi - i, w = fj - j;
  const at = (ii: number, jj: number) => raw[jj * meta.nx + ii] * meta.unit;
  return at(i, j) * (1 - u) * (1 - w) + at(i + 1, j) * u * (1 - w) + at(i, j + 1) * (1 - u) * w + at(i + 1, j + 1) * u * w;
};
const site = createGulou(H, (t, x, y, z) => { const [wx, wz] = glToW(x, z); label(t, wx, y, wz, 1.6); }, { foundation: query.get('mode') === 'foundation' }); /* ?mode=foundation 只看地基（同主地图第一步） */
scene.add(site);
const [CX, CZ] = glToW(0, 0);
{
  const R = 120, g = new THREE.PlaneGeometry(2 * R, 2 * R, 2 * R, 2 * R).rotateX(-Math.PI / 2);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let k = 0; k < pos.count; k++) { const x = pos.getX(k) + CX, z = pos.getZ(k) + CZ; pos.setXYZ(k, x, H(x, z), z); }
  g.computeVertexNormals(); addGroundAttributes(g);
  const land = new THREE.Mesh(g, await previewGroundMaterial()); land.receiveShadow = true; land.name = '地形'; scene.add(land);
}
installCoplanar(site);
labels.visible = query.get('labels') === '1' || (query.get('labels') !== '0' && ['bird', null].includes(query.get('view')) && !query.get('cam'));
const Y = site.userData.floor as number;
const L = (lx: number, y: number, lz: number) => { const [x, z] = glToW(lx, lz); return V(x, y, z); };
(window as unknown as { __gl: unknown }).__gl = { site, H, glToW };
light(V(CX, 10, CZ), 60);
views({
  bird: [L(38, Y + 30, 40), L(0, Y + 8, 0)],
  north: [L(-3, Y + 1.7, 32), L(0, Y + 9, 0)], // 御街北边往南看（1933 照片）
  front: [L(0, Y + 3, 24), L(0, Y + 11, 0)], // 正面近看（1934 照片）
  side: [L(30, Y + 6, 4), L(0, Y + 10, 0)],
  stair: [L(22, Y + 15, 12), L(11, Y + 8.5, 3)], // 西侧台阶顶、垛墙口（12-06）
  top: [L(0, Y + 80, 0.01), L(0, Y, 0)],
}, 'bird');
run(() => {});
