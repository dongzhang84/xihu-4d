import * as THREE from 'three';
import { setupPage } from './pageKit';
import { installCoplanar } from './coplanarCheck';
import { previewGroundMaterial, addGroundAttributes } from './previewGround';
import { fetchTerrainData } from '../scene/terrain';
import { createBeigaofeng, beigaofengGround, bgfLevel, bgfTaLevel, BGF_PAD, BGF_TA } from '../landmarks/beigaofeng';

/**
 * 北高峰顶（约 1915）设计稿（design/beigaofeng.html，2026-12-05 设计稿 1）。独立页面，不进主地图。
 * 峰顶华光庙（一进小庙）和唐代高峰塔的残塔；考据 docs/research/北高峰.md。地形不挖：台地只往上垫。
 * ?view=bird | top（北在上）| gate（山门前往北看）| yard（院子里看正殿）| ta（残塔近看）| lake（东南方远看峰顶轮廓）| side（西边塔下往东看庙）；?labels=0|1
 */
const { query, scene, label, labels, light, views, run, V } = setupPage();
const [meta, buf] = await fetchTerrainData(import.meta.env.BASE_URL);
const raw = new Int16Array(buf);
const H = (x: number, z: number) => {
  const fi = (x - meta.x0) / meta.cell, fj = (z - meta.z0) / meta.cell, i = Math.floor(fi), j = Math.floor(fj), u = fi - i, w = fj - j;
  const at = (ii: number, jj: number) => raw[jj * meta.nx + ii] * meta.unit;
  return at(i, j) * (1 - u) * (1 - w) + at(i + 1, j) * u * (1 - w) + at(i, j + 1) * (1 - u) * w + at(i + 1, j + 1) * u * w;
};
const G = beigaofengGround(H);
const X0 = -5420, X1 = -5040, Z0 = 1300, Z1 = 1620, CX = (X0 + X1) / 2, CZ = (Z0 + Z1) / 2;
{
  const g = new THREE.PlaneGeometry(X1 - X0, Z1 - Z0, X1 - X0, Z1 - Z0).rotateX(-Math.PI / 2); // 1 米一格
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let k = 0; k < pos.count; k++) { const x = pos.getX(k) + CX, z = pos.getZ(k) + CZ; pos.setXYZ(k, x, G(x, z), z); }
  g.computeVertexNormals(); addGroundAttributes(g);
  const land = new THREE.Mesh(g, await previewGroundMaterial()); land.receiveShadow = true; land.name = '地形'; scene.add(land);
}
const site = createBeigaofeng(H, G, (t, x, y, z) => label(t, x, y, z, 2.2)); scene.add(site);
installCoplanar(site);
labels.visible = query.get('labels') === '1' || (query.get('labels') !== '0' && ['bird', 'top', null].includes(query.get('view')) && !query.get('cam'));
const L = bgfLevel(H), LT = bgfTaLevel(H), cx = (BGF_PAD.x0 + BGF_PAD.x1) / 2;
(window as unknown as { __bgf: unknown }).__bgf = { site, G, L, LT };
light(V(-5230, L, 1460), 90);
views({
  bird: [V(-5150, L + 45, 1530), V(-5225, L, 1458)],
  top: [V(-5230, 260 + L, 1460.01), V(-5230, 0, 1460)],
  gate: [V(cx, G(cx, 1484) + 1.7, 1484), V(cx, L + 3, 1455)], // 山门前坡上往北看
  ta: [V(BGF_TA.x + 14, LT + 3, BGF_TA.z + 10), V(BGF_TA.x, LT + 5, BGF_TA.z)],
  lake: [V(-4900, 360, 1900), V(-5235, 300, 1455)], // 东南方远看峰顶轮廓（双峰插云方向）
  yard: [V(cx + 1.2, L + 1.7, 1466.2), V(cx, L + 3.4, 1452)], // 院子里往北看正殿
  side: [V(BGF_TA.x - 6, LT + 2.5, BGF_TA.z + 9), V(cx, L + 2, 1462)], // 塔下往东看庙
}, 'bird');
run(() => {});
