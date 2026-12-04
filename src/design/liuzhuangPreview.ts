import * as THREE from 'three';
import { createWater, createCanalWater, setReflectionSky } from '../scene/water';
import { createLiuzhuang, liuGround, liuGarden, liuWaterTris, type LiuData } from '../landmarks/liuzhuang';
import { prebuildTaihu } from '../generators/taihuStone';
import { setupPage } from './pageKit';
import { createTerrainPatch, gridSampler, inPoly, type HeightGrid } from './terrainPatch';
import { installCoplanar } from './coplanarCheck';
import liu from '../../data/features/liuzhuang.json';

/**
 * 刘庄（水竹居）1915 年设计稿预览页（design/liuzhuang.html，2026-12-04，用户："刘庄你要认真建模"；不进 3D 大图）。
 * 地形：主场景 heightAt 每 10 米取样（liuzhuang.json 的 terrain），细插值成 2 米网格；园里平 1.8 米，临湖驳岸外是湖底，
 * 今天园里 1.5 公顷的大水池（1950 年代挖的）填回陆地。湖、池都是西湖同一套反光倒影水。
 * ?view=lake|bird|top|court|gate|shrine|wangshan|pond|dock|hill；?labels=0；?cam=x,y,z,tx,ty,tz
 */
const K = setupPage();
const { scene, atmo, label, labels, V } = K;
const D = liu as unknown as LiuData & { terrain: HeightGrid };
const natural = gridSampler(D.terrain);
const groundAt = liuGround(D, natural);
const garden = liuGarden(D);
const stone = new THREE.MeshStandardMaterial({ color: '#6e6a62', roughness: 0.95 });

// 地面：草、林、岩、泥按位置混（园里草地，路边、树下、墙根露泥；山上林地，陡处露岩）
const segD = (x: number, z: number, p: [number, number][]) => { let m = 1e9; for (let i = 0; i + 1 < p.length; i++) { const [ax, az] = p[i], [bx, bz] = p[i + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)); m = Math.min(m, Math.hypot(x - ax - dx * t, z - az - dz * t)); } return m; };
const paths = [D.paths.spine, ...D.paths.branches.map((b) => b.pts)];
const trees = [...D.magnolia, ...D.smallTrees, ...D.willows, ...D.camphor, ...D.bamboo];
const splat = (x: number, z: number, h: number): [number, number, number, number] => {
  if (h < 0.3) return [0, 0, 0.2, 0.8];
  const slope = Math.hypot(groundAt(x + 1, z) - groundAt(x - 1, z), groundAt(x, z + 1) - groundAt(x, z - 1)) / 2;
  if (!inPoly(garden, x, z)) { const rock = h > 8 ? Math.max(0, Math.min(1, (slope - 0.55) * 2)) : 0, forest = h > 4 ? 0.65 : 0.25; /* 园墙外顺坡那一圈不露岩（原来坡陡处一圈灰蓝） */ return [Math.max(0, 1 - forest - rock) , forest * (1 - rock), rock, 0.1]; }
  let mud = 0;
  let pd = 1e9; for (const p of paths) pd = Math.min(pd, segD(x, z, p));
  mud = Math.max(mud, 0.8 * Math.max(0, 1 - (pd - 0.8) / 1.2));
  for (const [tx, tz] of trees) { const dd = Math.hypot(x - tx, z - tz); if (dd < 2.6) mud = Math.max(mud, 0.7 * Math.min(1, 1.4 * (1 - dd / 2.6))); }
  const n = Math.sin(x * 0.71 + z * 0.37) * Math.sin(x * 0.23 - z * 0.61); if (n > 0.55) mud = Math.max(mud, (n - 0.55) * 0.7);
  return [1 - mud, 0, 0, mud];
};
const box = { x0: -1720, x1: -1340, z0: 2000, z1: 2620 };
scene.add(await createTerrainPatch({ box, cell: 2, height: groundAt, splat }));

await prebuildTaihu([[0.9, 40], [1.2, 41], [1.5, 42]]);
const site = createLiuzhuang(D, { stone, groundAt });
scene.add(site);
{ // 丁家山上的树（布景，不进叠面检查）：苦槠、樟、松混种，山脚稀、山上密；园外田边零星几棵 [推测]
  const { buildSpeciesTree, speciesLeafTexture } = await import('../generators/speciesTree');
  const { barkMaterial, createLeafMaterial } = await import('../scene/vegetation');
  const bark = barkMaterial(), mats = { kuzhu: createLeafMaterial('#ffffff', speciesLeafTexture('kuzhu')), camphor: createLeafMaterial('#ffffff', speciesLeafTexture('camphor')), pine: createLeafMaterial('#ffffff', speciesLeafTexture('pine')) };
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const hill = new THREE.Group(); hill.name = '丁家山树';
  for (let k = 0; k < 1400 && hill.children.length < 170; k++) {
    const x = box.x0 + rnd() * (box.x1 - box.x0), z = box.z0 + rnd() * (box.z1 - box.z0), h = groundAt(x, z);
    if (h < 3 || inPoly(garden, x, z) || Math.hypot(x - D.jiaoshi.x, z - D.jiaoshi.z) < 8) continue;
    const dens = h > 12 ? 1 : 0.25; if (rnd() > dens) continue;
    const sp = (['kuzhu', 'camphor', 'pine', 'kuzhu'] as const)[Math.floor(rnd() * 4)];
    const { trunk, leaves } = buildSpeciesTree(sp, 5000 + k, { height: 7 + rnd() * 7, detail: 'low' });
    const t = new THREE.Group(); t.add(new THREE.Mesh(trunk, bark), new THREE.Mesh(leaves, mats[sp])); t.position.set(x, h - 0.1, z);
    t.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true; }); hill.add(t);
  }
  scene.add(hill);
}

// 西湖（西里湖）：y = 0
const normals = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/waternormals.jpg`);
const water = createWater({ width: 1600, depth: 1600, normals, sunDir: atmo.sunDir, waterColor: new THREE.Color('#3b4a42') });
water.mesh.position.set(-1500, 0, 2350);
scene.add(water.mesh);
setReflectionSky(atmo.sky.material as THREE.ShaderMaterial);
// 园内水池、月华池：高出湖面 1.2 米，单独一面镜子（createCanalWater），只画图层 3
const POND_LAYER = 3;
const pond = createCanalWater(liuWaterTris(D), { normals, sunDir: atmo.sunDir, waterColor: new THREE.Color('#3b4a42'), layer: POND_LAYER, near: () => true, hide: [water.mesh] });
scene.add(pond);
water.hideInReflection.push(labels, pond);

label('长白墙楼（照片 Ar01-033）', D.longHall.x, 13, D.longHall.z);
label('门亭', D.longHall.x - 9, 8, D.longHall.z);
label('内院（卵石地）', -1503, 4.5, 2366);
label('刘氏家祠', D.shrine.hall.x, 10, D.shrine.hall.z);
label('月华池、生圹', D.shrine.tombs.x - 4, 5, D.shrine.tombs.z);
label('临湖碑亭', D.tabletPavilion.x, 10, D.tabletPavilion.z);
label('湖山春晓（水榭）', D.waterHall.x, 9, D.waterHall.z);
label('望山楼', D.wangshan.x, 15, D.wangshan.z);
label('梦香阁', D.mengxiang.x, 14, D.mengxiang.z);
label('水池、曲桥', -1524, 4.5, 2455);
label('水竹居（竹亭）', D.bambooPavilion.x, 8, D.bambooPavilion.z);
label('码头', D.dock.x + 3, 4.5, D.dock.z);
label('大门', D.wall.gate[0], 7, D.wall.gate[1] - 2);
label('丁家山', -1690, 52, 2110, 3);
label('蕉石鸣琴', D.jiaoshi.x, groundAt(D.jiaoshi.x, D.jiaoshi.z) + 7, D.jiaoshi.z);
label('西里湖', -1360, 3, 2330, 2.4);
labels.visible = K.query.get('labels') !== '0';

K.light(V(-1480, 0, 2370), 220);
// 池水镜子只画图层 3：除了名字牌，所有东西都进这个图层
scene.traverse((o) => { if (o !== pond && !labels.children.includes(o as THREE.Sprite) && o !== labels) o.layers.enable(POND_LAYER); });
installCoplanar(site);
(window as unknown as { __site: THREE.Object3D }).__site = site;

K.views({
  lake: [V(-1335, 6, 2395), V(-1450, 6, 2380)], // 西里湖上往西看：驳岸、碑亭、水榭、望山楼，后面丁家山
  bird: [V(-1340, 110, 2520), V(-1475, 0, 2380)],
  top: [V(-1475, 330, 2380.01), V(-1475, 0, 2380)],
  court: [V(-1516, 4, 2366), V(-1486, 4, 2374)], // 内院往东看门亭（照 Ar01-033 机位）
  gate: [V(-1498, 6, 2228), V(-1495, 3, 2265)], // 北墙外看大门
  shrine: [V(-1445, 16, 2308), V(-1495, 3, 2285)], // 家祠：门屋、石板院、祠、月华池、生圹（东南高处往西北）
  wangshan: [V(-1405, 5, 2465), V(-1441, 6, 2446)],
  pond: [V(-1490, 15, 2405), V(-1522, 2, 2445)], // 东北高处看水池、曲桥、竹亭
  dock: [V(-1392, 3, 2328), V(-1420, 3, 2335)],
  hill: [V(-1420, 45, 2120), V(-1480, 0, 2330)], // 丁家山上往南看园子
}, 'lake');
K.run((t) => water.update(t));
