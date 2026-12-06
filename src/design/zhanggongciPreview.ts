import * as THREE from 'three';
import { setupPage } from './pageKit';
import { installCoplanar } from './coplanarCheck';
import { previewGroundMaterial, addGroundAttributes } from './previewGround';
import { createWater, setReflectionSky } from '../scene/water';
import { fetchTerrainData } from '../scene/terrain';
import { createZhanggongci, zgToW, ZG_TAIHU } from '../landmarks/zhanggongci';
import { prebuildTaihu } from '../generators/taihuStone';

/**
 * 张公祠（今望湖楼址，约 1915）设计稿（design/zhanggongci.html，2026-12-05 设计稿 1）。独立页面，不进主地图。景点卡 docs/research/张公祠.md。
 * 机位按局部坐标 [u, v, 离地, 目标 u, v, 离地]（u 沿湖岸朝东，v 往岸里）。?view=bird|lake|kiaofu|pond|court|north|shrine|zhishui|ting|top；?cam=…；?labels=0|1
 */
const K = setupPage();
const { scene, atmo, labels, V, query } = K;
const [meta, buf] = await fetchTerrainData(import.meta.env.BASE_URL);
const raw = new Int16Array(buf);
const H = (x: number, z: number) => {
  const fi = (x - meta.x0) / meta.cell, fj = (z - meta.z0) / meta.cell, i = Math.floor(fi), j = Math.floor(fj), u = fi - i, w = fj - j;
  const at = (ii: number, jj: number) => raw[jj * meta.nx + ii] * meta.unit;
  return at(i, j) * (1 - u) * (1 - w) + at(i + 1, j) * u * (1 - w) + at(i, j + 1) * (1 - u) * w + at(i + 1, j + 1) * u * w;
};
await prebuildTaihu(ZG_TAIHU.map(([, , h, sd]) => [h, sd] as [number, number]));
const site = createZhanggongci(H, (t, x, y, z) => K.label(t, x, y, z, 2.2), { foundation: query.get('mode') === 'foundation' }); scene.add(site); // ?mode=foundation 只看地基（同主地图第一步）
const G = site.userData.G as (x: number, z: number) => number;
{ // 地面：局部框的外接矩形，0.5 米网格
  const b = site.userData.box as { u0: number; u1: number; v0: number; v1: number };
  let X0 = 1e9, X1 = -1e9, Z0 = 1e9, Z1 = -1e9;
  for (const u of [b.u0, b.u1]) for (const v of [b.v0, b.v1]) { const [x, z] = zgToW(u, v); X0 = Math.min(X0, x); X1 = Math.max(X1, x); Z0 = Math.min(Z0, z); Z1 = Math.max(Z1, z); }
  X0 = Math.floor(X0); X1 = Math.ceil(X1); Z0 = Math.floor(Z0); Z1 = Math.ceil(Z1);
  const g = new THREE.PlaneGeometry(X1 - X0, Z1 - Z0, (X1 - X0) * 2, (Z1 - Z0) * 2).rotateX(-Math.PI / 2);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let k = 0; k < pos.count; k++) { const x = pos.getX(k) + (X0 + X1) / 2, z = pos.getZ(k) + (Z0 + Z1) / 2; pos.setXYZ(k, x, G(x, z), z); }
  g.computeVertexNormals(); addGroundAttributes(g);
  const land = new THREE.Mesh(g, await previewGroundMaterial()); land.receiveShadow = true; land.name = '地形'; scene.add(land);
}
// 西湖（y = 0）：园里的方池挖到湖面以下，也是这面水
const normals = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/waternormals.jpg`);
const water = createWater({ width: 1400, depth: 1400, normals, sunDir: atmo.sunDir, waterColor: new THREE.Color('#3b4a42') });
water.mesh.position.set(100, 0, 300); scene.add(water.mesh);
setReflectionSky(atmo.sky.material as THREE.ShaderMaterial);
water.hideInReflection.push(labels);
installCoplanar(site);
(window as unknown as { __zg: unknown }).__zg = { site, G };
labels.visible = query.get('labels') === '1' || (query.get('labels') !== '0' && ['bird', 'top', null].includes(query.get('view')) && !query.get('cam'));
const [cx, cz] = zgToW(0, 25);
K.light(V(cx, 3, cz), 110);
const views: Record<string, [number, number, number, number, number, number]> = {
  bird: [40, -95, 70, 0, 25, 0],
  lake: [-2, -85, 3, -2, 12, 4], // 湖上往北看（国家图书馆那张"西湖張公祠"）
  kiaofu: [-17, 2.6, 1.7, 20, 3.2, 3.0], // 湖边小路上往东（轿夫那张）
  pond: [-22, 15.2, 1.7, 13, 8.5, 4.5], // 池西往东看阁楼、云墙（立德夫人、伯施曼、华纳尔）
  court: [-20, 23.5, 1.8, 0, 19, 2.5], // 碎石场往东（弗利尔 1910）
  north: [-4, 13.5, 1.8, -6.6, 28, 3], // 池北看北厅
  shrine: [26.5, 30.2, 1.7, 29.5, 38.5, 1.0], // 祠堂正殿前（弗利尔 1910）
  zhishui: [-95, -8, 9, -56, 24, 5], // 断桥北口往东看志水堂（活佛照相馆照片的方向）
  ting: [3, 33, 1.7, 12.5, 43.4, 3.5], // 北亭
  top: [0, 20.01, 220, 0, 20, 0],
};
const VW: Record<string, [THREE.Vector3, THREE.Vector3]> = {};
for (const [k, [u, v, h, tu, tv, th]] of Object.entries(views)) { const [x, z] = zgToW(u, v), [tx, tz] = zgToW(tu, tv); VW[k] = [V(x, Math.max(0, G(x, z)) + h, z), V(tx, Math.max(0, G(tx, tz)) + th, tz)]; }
K.views(VW, 'bird');
K.run((t) => { (water as unknown as { update?: (t: number) => void }).update?.(t); });
