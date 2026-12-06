import * as THREE from 'three';
import { previewGroundMaterial, addGroundAttributes } from './previewGround';
import { createCanalWater, setReflectionSky } from '../scene/water';
import { fetchTerrainData } from '../scene/terrain';
import { createLongjing, ljToW, LJ } from '../landmarks/longjing';
import { setupPage } from './pageKit';
import { installCoplanar } from './coplanarCheck';

/**
 * 龙井设计稿（design/longjing.html，2026-12-05，约 1915）。不进主地图。龙井寺殿屋不建（用户："1915 年寺庙已经不存在了"）。
 * 机位按局部坐标（v 沿中轴往下坡东北，u 横向、面朝下坡右手为正）：[机位 u, v, 离地, 目标 u, v, 离地]。?view=名字；?cam=x,y,z,tx,ty,tz；?labels=0|1
 */
const K = setupPage();
const { scene, atmo, label, labels, V, query } = K;
const [meta, buf] = await fetchTerrainData(import.meta.env.BASE_URL);
const raw = new Int16Array(buf);
const H = (x: number, z: number) => {
  const fi = (x - meta.x0) / meta.cell, fj = (z - meta.z0) / meta.cell, i = Math.floor(fi), j = Math.floor(fj), u = fi - i, w = fj - j;
  const at = (ii: number, jj: number) => raw[jj * meta.nx + ii] * meta.unit;
  return at(i, j) * (1 - u) * (1 - w) + at(i + 1, j) * u * (1 - w) + at(i, j + 1) * (1 - u) * w + at(i + 1, j + 1) * u * w;
};
const site = createLongjing(H, label);
scene.add(site);
installCoplanar(site); (window as unknown as { __site: unknown }).__site = site;
(window as unknown as { __steps: unknown }).__steps = site.userData.steps;
const G = site.userData.ground as (x: number, z: number) => number;

// 地形：局部 u −60..60、v −50..160 的外接框，0.5 米网格
let X0 = 1e9, X1 = -1e9, Z0 = 1e9, Z1 = -1e9;
for (const u of [-60, 60]) for (const v of [-50, 160]) { const [x, z] = ljToW(u, v); X0 = Math.min(X0, x); X1 = Math.max(X1, x); Z0 = Math.min(Z0, z); Z1 = Math.max(Z1, z); }
X0 = Math.floor(X0); X1 = Math.ceil(X1); Z0 = Math.floor(Z0); Z1 = Math.ceil(Z1);
{ const g = new THREE.PlaneGeometry(X1 - X0, Z1 - Z0, (X1 - X0) * 2, (Z1 - Z0) * 2).rotateX(-Math.PI / 2);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let k = 0; k < pos.count; k++) { const x = pos.getX(k) + (X0 + X1) / 2, z = pos.getZ(k) + (Z0 + Z1) / 2; pos.setXYZ(k, x, G(x, z), z); }
  g.computeVertexNormals(); addGroundAttributes(g);
  const land = new THREE.Mesh(g, await previewGroundMaterial()); land.receiveShadow = true; land.name = '地形'; scene.add(land); }

// 水：西湖同一套反光倒影水
const normals = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/waternormals.jpg`);
setReflectionSky(atmo.sky.material as THREE.ShaderMaterial);
atmo.sky.layers.enable(3); site.traverse((o) => o.layers.enable(3)); scene.getObjectByName('地形')?.layers.enable(3); // 倒影图层：天空、景物、地面（构件库总规矩）
const waters: THREE.Object3D[] = [];
for (const w of site.userData.waters as { tris: number[] }[]) { const m = createCanalWater(w.tris, { normals, sunDir: atmo.sunDir, waterColor: new THREE.Color('#3b4a42'), layer: 3, near: () => true }); scene.add(m); waters.push(m); }

labels.visible = query.get('labels') === '1' || (query.get('labels') !== '0' && ['bird', 'top', null].includes(query.get('view')) && !query.get('cam'));
const [cx, cz] = ljToW(5, 45);
K.light(V(cx, G(cx, cz), cz), 120);
const views: Record<string, [number, number, number, number, number, number]> = {
  bird: [70, 150, 70, 0, 40, 0],
  gate: [1.5, 96, 1.7, 0, 78, 3], // 亭前泥路上往上看过溪亭（照 1915 插图、1920 年代照片）
  stair: [0.6, 70, 1.7, 0, 20, 4], // 亭后石阶往上看
  spring: [3, 4, 4.2, -1, -3, 2.2], // 泉台上看小圆池、方池、神运石
  stream: [4, 30, 2, 14, 24, 1], // 石阶边看龙泓涧、八角亭
  cuifeng: [10, 4, 2, 24, -24, 5],
  stairside: [6, 40, 1.2, 0, 30, 1.5], // 石阶侧面低处（查地面冒出踏面）
  creek: [8, 22, 2.5, 12, 34, 0], // 溪边近看
  tea: [-6, 62, 3, -18, 55, 0],
  teanear: [-9, 50, 1.6, -16, 56, 0.4], // 贴近看茶蓬
  top: [5, 45.01, 220, 5, 45, 0],
};
const VW: Record<string, [THREE.Vector3, THREE.Vector3]> = {};
for (const [k, [u, v, h, tu, tv, th]] of Object.entries(views)) { const [x, z] = ljToW(u, v), [tx, tz] = ljToW(tu, tv); VW[k] = [V(x, G(x, z) + h, z), V(tx, G(tx, tz) + th, tz)]; }
K.views(VW, 'bird');
void LJ;
K.run((t) => { for (const w of waters) (w as unknown as { update?: (t: number) => void }).update?.(t); });
