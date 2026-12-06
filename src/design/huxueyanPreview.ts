import * as THREE from 'three';
import { setupPage } from './pageKit';
import { installCoplanar } from './coplanarCheck';
import { previewGroundMaterial, addGroundAttributes } from './previewGround';
import { fetchTerrainData } from '../scene/terrain';
import { createCanalWater } from '../scene/water';
import { prebuildTaihu } from '../generators/taihuStone';
import { createHuxueyan, hxyToW, huxueyanRocks, hxyInside } from '../landmarks/huxueyan';

/**
 * 胡雪岩故居（约 1915）设计稿（design/huxueyan.html，2026-12-05 设计稿 1）。独立页面，不进主地图。考据 docs/research/胡雪岩故居.md。
 * ?view=bird（东南方鸟瞰）| top（北在上）| street（元宝街看大门）| garden（池南楼厅前看芝园）| axis（中轴轿厅前）| court（东院天井）| side（东院侧门）| back（后门）| sw（西南墙角）| pit（后门里台阶井）| path（芝园小路）| gatein（大门里面）| sidein（侧门里面）；?labels=0|1
 */
const { query, scene, atmo, label, labels, light, views, run, V } = setupPage();
const rocksReady = prebuildTaihu(huxueyanRocks()); // 太湖石后台先算（P05）
const [meta, buf] = await fetchTerrainData(import.meta.env.BASE_URL);
const raw = new Int16Array(buf);
const H = (x: number, z: number) => {
  const fi = (x - meta.x0) / meta.cell, fj = (z - meta.z0) / meta.cell, i = Math.floor(fi), j = Math.floor(fj), u = fi - i, w = fj - j;
  const at = (ii: number, jj: number) => raw[jj * meta.nx + ii] * meta.unit;
  return at(i, j) * (1 - u) * (1 - w) + at(i + 1, j) * u * (1 - w) + at(i, j + 1) * (1 - u) * w + at(i + 1, j + 1) * u * w;
};
await rocksReady;
const site = createHuxueyan(H, (t, x, y, z) => { const [wx, wz] = hxyToW(x, z); label(t, wx, y, wz, 2.2); }, { foundation: query.get('mode') === 'foundation' }); scene.add(site); // ?mode=foundation 只看地基（同主地图第一步）；12-06 原来这行注释吞了 scene.add(site)，设计页地基以后一直空着
const [CX, CZ] = hxyToW(56, -36);
{
  const pit = site.userData.pit as { poly: [number, number][]; y: number } | undefined;
  const inPit = (x: number, z: number) => { if (!pit) return false; let c = false; const P = pit.poly; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { if ((P[i][1] > z) !== (P[j][1] > z) && x < ((P[j][0] - P[i][0]) * (z - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; } return c; };
  const R = 170, g = new THREE.PlaneGeometry(2 * R, 2 * R, 2 * R, 2 * R).rotateX(-Math.PI / 2);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let k = 0; k < pos.count; k++) { const x = pos.getX(k) + CX, z = pos.getZ(k) + CZ; pos.setXYZ(k, x, inPit(x, z) ? Math.min(H(x, z), pit!.y) : H(x, z) - (hxyInside(x, z, 1.5) ? 4 : 0), z); } // 墙里 1.5 米以内压低 4 米、后门台阶井压到井底以下（都藏在地坪、台阶下面），墙外不动
  g.computeVertexNormals(); addGroundAttributes(g);
  const land = new THREE.Mesh(g, await previewGroundMaterial()); land.receiveShadow = true; land.name = '地形'; scene.add(land);
}
// 芝园水池：和西湖同一套反光水
const normals = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/waternormals.jpg`);
atmo.sky.layers.enable(3); site.traverse((o) => o.layers.enable(3)); scene.getObjectByName('地形')?.layers.enable(3);
for (const w of site.userData.waters as { tris: number[]; color: string; rough: Parameters<typeof createCanalWater>[1]['rough'] }[]) scene.add(createCanalWater(w.tris, { normals, sunDir: atmo.sunDir, waterColor: new THREE.Color(w.color), layer: 3, near: () => true, rough: w.rough }));
installCoplanar(site);
labels.visible = query.get('labels') === '1' || (query.get('labels') !== '0' && ['bird', 'top', null].includes(query.get('view')) && !query.get('cam'));
const FL = site.userData.floor as number;
const L = (lx: number, y: number, lz: number) => { const [x, z] = hxyToW(lx, lz); return V(x, y, z); };
(window as unknown as { __hxy: unknown }).__hxy = { site, H, hxyToW };
light(V(CX, 10, CZ), 120);
views({
  bird: [L(120, FL + 70, 40), L(52, FL + 4, -36)],
  top: [L(56, FL + 170, -36.01), L(56, FL, -36)],
  street: [L(49, FL + 1.7, 2.3), L(58, FL + 3.8, -3)], // 元宝街上往东北看大门
  garden: [L(26, FL + 2.2, -17.8), L(17, FL + 5, -48)], // 池南楼厅前往北看假山楼阁（c54 的角度）
  axis: [L(58, FL + 1.8, -16.2), L(58, FL + 6, -32)], // 轿厅后看百狮楼、两边玉兰
  court: [L(88, FL + 1.7, -14), L(97, FL + 5, -30)], // 东院一进天井
  side: [L(80, FL + 1.7, 3), L(92.5, FL + 3.5, -3)], // 元宝街看东院侧门
  back: [L(80, FL + 30, -110), L(80, FL, -50)], // 北面高处看后门、东院
  sw: [L(-10, FL + 12, 8), L(10, FL + 4, -20)], // 西南墙角
  pit: [L(100, FL + 3.6, -69.2), L(92, FL - 1.2, -70.5)], // 后门里台阶井
  path: [L(41, FL + 11, -21), L(24, FL, -32)], // 芝园泥地、铺石小路
  gatein: [L(51, FL + 1.8, -5.6), L(58, FL + 2, -3.3)], // 大门里面
  sidein: [L(86, FL + 1.7, -3.9), L(92.5, FL + 1.5, -3.3)], // 东院侧门里面（墙和东院南排之间的夹弄）
}, 'bird');
run(() => {});
