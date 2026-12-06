import * as THREE from 'three';
import { setupPage } from './pageKit';
import { installCoplanar } from './coplanarCheck';
import { previewGroundMaterial, addGroundAttributes } from './previewGround';
import { fetchTerrainData } from '../scene/terrain';
import { createHuqingyu, hqToW } from '../landmarks/huqingyu';

/**
 * 胡庆余堂（约 1915）设计稿（design/huqingyu.html，2026-12-05 设计稿 1）。独立页面，不进主地图。考据 docs/research/胡庆余堂.md。
 * ?view=bird（东北方鸟瞰）| top（北在上）| gate（大井巷看门楼）| wall（河坊街看大字墙）| hall（营业大厅天井）| court（第二进天井）；?labels=0|1
 */
const { query, scene, label, labels, light, views, run, V } = setupPage();
const [meta, buf] = await fetchTerrainData(import.meta.env.BASE_URL);
const raw = new Int16Array(buf);
const H = (x: number, z: number) => {
  const fi = (x - meta.x0) / meta.cell, fj = (z - meta.z0) / meta.cell, i = Math.floor(fi), j = Math.floor(fj), u = fi - i, w = fj - j;
  const at = (ii: number, jj: number) => raw[jj * meta.nx + ii] * meta.unit;
  return at(i, j) * (1 - u) * (1 - w) + at(i + 1, j) * u * (1 - w) + at(i, j + 1) * (1 - u) * w + at(i + 1, j + 1) * u * w;
};
// 名字牌按局部坐标给：换成世界坐标
const site = createHuqingyu(H, (t, x, y, z) => { const [wx, wz] = hqToW(x, z); label(t, wx, y, wz, 2.2); }); scene.add(site);
const [CX, CZ] = hqToW(-48, 22);
{
  const R = 170, g = new THREE.PlaneGeometry(2 * R, 2 * R, 2 * R, 2 * R).rotateX(-Math.PI / 2);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let k = 0; k < pos.count; k++) { const x = pos.getX(k) + CX, z = pos.getZ(k) + CZ; pos.setXYZ(k, x, H(x, z), z); }
  g.computeVertexNormals(); addGroundAttributes(g);
  const land = new THREE.Mesh(g, await previewGroundMaterial()); land.receiveShadow = true; land.name = '地形'; scene.add(land);
}
installCoplanar(site);
labels.visible = query.get('labels') === '1' || (query.get('labels') !== '0' && ['bird', 'top', null].includes(query.get('view')) && !query.get('cam'));
const FL = site.userData.floors as Record<string, number>;
const L = (lx: number, y: number, lz: number) => { const [x, z] = hqToW(lx, lz); return V(x, y, z); };
(window as unknown as { __hq: unknown }).__hq = { site, H, hqToW };
light(V(CX, 10, CZ), 120);
views({
  bird: [L(40, 75, -55), L(-45, 6, 22)],
  top: [L(-48, 150, 22.01), L(-48, 0, 22)],
  gate: [L(14, H(...hqToW(14, 22)) + 1.7, 32), L(0, H(...hqToW(0, 22)) + 6, 21)], // 大井巷上往南偏西看门楼（c49 的角度）
  wall: [L(-14, H(...hqToW(-14, -30)) + 1.7, -32), L(-48, 12, 0)], // 河坊街上往西南看大字墙（c22）
  gatein: [L(-8, FL.gate + 1.6, 26), L(0, FL.gate + 2.2, 22)], // 门楼区里往东看门洞背面（12-06 用户：门在反面没有了）
  door: [L(-13, FL.gate + 1.6, 2.5), L(-21, FL.gate + 1.8, 7.5)], // 门楼区往西看隔墙门、角亭（12-06 用户：只开了一扇门？）
  lane: [L(-55, FL.lane + 1.6, 18), L(-55, FL.lane + 1.5, 5)], // 长生弄往北看两边的门
  back: [L(-71, FL.second + 1.6, 41), L(-80, FL.second + 1.6, 37)], // 第二进后院往西看通第三进的门
  hall: [L(-37.2, FL.first + 1.6, 29.5), L(-37.2, FL.first + 6.5, 12)], // 营业大厅天井里往北看（c02）
  court: [L(-65, FL.second + 1.7, 21.5), L(-72, FL.second + 3.5, 9)], // 第二进天井（c30）
}, 'bird');
run(() => {});
