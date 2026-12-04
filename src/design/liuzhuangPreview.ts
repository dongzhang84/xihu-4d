import * as THREE from 'three';
import { createWater, createCanalWater, setReflectionSky } from '../scene/water';
import { createLiuzhuang, liuGround, liuInGarden, liuIsland, liuWaterTris, shoreAt, type LiuData } from '../landmarks/liuzhuang';
import { prebuildTaihu } from '../generators/taihuStone';
import { setupPage } from './pageKit';
import { createTerrainPatch, createGrassTufts, gridSampler, inPoly, mudPatches, type HeightGrid } from './terrainPatch';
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
const GR = liuGround(D, natural), groundAt = GR.ground;
const inGarden = (x: number, z: number) => liuInGarden(D, x, z);
const stone = new THREE.MeshStandardMaterial({ color: '#6e6a62', roughness: 0.95 });

// 地面：草、林、岩、泥按位置混（园里草地，路边、树下、墙根露泥；山上林地，陡处露岩）
const segD = (x: number, z: number, p: [number, number][]) => { let m = 1e9; for (let i = 0; i + 1 < p.length; i++) { const [ax, az] = p[i], [bx, bz] = p[i + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)); m = Math.min(m, Math.hypot(x - ax - dx * t, z - az - dz * t)); } return m; };
const paths = [D.paths.spine, ...D.paths.branches.map((b) => b.pts)];
const trees = [...D.magnolia, ...D.smallTrees, ...D.camphor, ...D.bamboo];
const splat = (x: number, z: number, h: number): [number, number, number, number] => {
  if (h < 0.3) return [0, 0, 0.2, 0.8];
  const slope = Math.hypot(groundAt(x + 1, z) - groundAt(x - 1, z), groundAt(x, z + 1) - groundAt(x, z - 1)) / 2;
  if (!inGarden(x, z)) { if (liuIsland(D, x, z)) return [0.75, 0.1, 0, 0.15]; /* 南岛西半：园外田地 */ const rock = h > 8 ? Math.max(0, Math.min(1, (slope - 0.55) * 2)) : 0, forest = h > 4 ? 0.65 : 0.25; /* 园墙外顺坡那一圈不露岩（原来坡陡处一圈灰蓝） */ return [Math.max(0, 1 - forest - rock) , forest * (1 - rock), rock, 0.1]; }
  let mud = 0;
  let pd = 1e9; for (const p of paths) pd = Math.min(pd, segD(x, z, p));
  mud = Math.max(mud, 0.8 * Math.max(0, 1 - (pd - 0.8) / 1.2));
  for (const [tx, tz] of trees) { const dd = Math.hypot(x - tx, z - tz); if (dd < 2.6) mud = Math.max(mud, 0.7 * Math.min(1, 1.4 * (1 - dd / 2.6))); }
  mud = Math.max(mud, 0.6 * mudPatches(x, z)); // 草地上自然露泥的斑块（多尺度噪声，没有方向性）
  const sh = shoreAt(D, x, z); if (liuIsland(D, x, z) && !sh.hard && sh.e < 1.6) mud = Math.max(mud, 0.65 * (1 - sh.e / 1.6)); // 土岸入水处露泥
  return [1 - mud, 0, 0, mud];
};
const box = { x0: -1720, x1: -1340, z0: 2000, z1: 2620 };
scene.add(await createTerrainPatch({ box, cell: 1, height: GR.terrain, splat })); // 1 米格子：岛岸 0.9 米内压到水下，2 米格子的斜面会从驳岸石条外露出来

await prebuildTaihu([[0.9, 40], [1.2, 41], [1.5, 42]]);
const site = createLiuzhuang(D, { stone, groundAt, foundation: K.query.get('mode') === 'foundation' }); // ?mode=foundation：只看地基（主场景第一步那一套）
scene.add(site);
{ // 草丛（第三轮"草地没有质感"）：园里草地、丁家山脚；铺地、房子、路、块石驳岸、水边、树下不长
  const paved = site.userData.paved as [number, number][][];
  const weight = (x: number, z: number) => {
    const h = groundAt(x, z); if (h < 0.4) return 0;
    if (!liuIsland(D, x, z)) return h < 12 ? 0.5 : 0.2;
    if (paved.some((q) => inPoly(q, x, z))) return 0;
    for (const p of paths) if (segD(x, z, p) < 1.3) return 0;
    const sh = shoreAt(D, x, z); if (sh.hard && sh.e < 2.8) return 0;
    for (const [tx, tz] of trees) if (Math.hypot(x - tx, z - tz) < 2.2) return 0;
    return 1 - 0.8 * mudPatches(x, z);
  };
  scene.add(createGrassTufts({ box: { x0: -1640, x1: -1400, z0: 2190, z1: 2560 }, count: 45000, weight, height: groundAt }));
}
{ // 丁家山上的树（布景，不进叠面检查）：苦槠、樟、松混种，山脚稀、山上密；园外田边零星几棵 [推测]
  const { buildSpeciesTree, speciesLeafTexture } = await import('../generators/speciesTree');
  const { barkMaterial, createLeafMaterial } = await import('../scene/vegetation');
  const bark = barkMaterial(), mats = { kuzhu: createLeafMaterial('#ffffff', speciesLeafTexture('kuzhu')), camphor: createLeafMaterial('#ffffff', speciesLeafTexture('camphor')), pine: createLeafMaterial('#ffffff', speciesLeafTexture('pine')) };
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const hill = new THREE.Group(); hill.name = '丁家山树';
  for (let k = 0; k < 1400 && hill.children.length < 170; k++) {
    const x = box.x0 + rnd() * (box.x1 - box.x0), z = box.z0 + rnd() * (box.z1 - box.z0), h = groundAt(x, z);
    if (h < 3 || liuIsland(D, x, z) || Math.hypot(x - D.jiaoshi.x, z - D.jiaoshi.z) < 8) continue;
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
label('主楼（今 1 号楼位置）', D.mainHall.x, 17, D.mainHall.z, 2.2);
label('门亭', D.longHall.x, 8, D.longHall.z + 9);
label('内院（卵石地）', -1452, 4.5, 2400);
for (const b of D.longBuildings) label(b.name, b.x, 12, b.z);
label('刘氏家祠', D.shrine.hall.x, 10, D.shrine.hall.z);
label('月华池、生圹', D.shrine.tombs.x - 4, 5, D.shrine.tombs.z);
label('临湖碑亭', D.tabletPavilion.x, 10, D.tabletPavilion.z);
label('湖山春晓（水榭）', D.waterHall.x, 9, D.waterHall.z);
if (!D.wangshan.removed) label('望山楼', D.wangshan.x, 15, D.wangshan.z);
label('梦香阁', D.mengxiang.x, 14, D.mengxiang.z);
label('园中大水面（通西里湖）', -1540, 3, 2405, 2); label('曲桥', -1542, 4, 2441);
label('水竹居（竹亭）', D.bambooPavilion.x, 8, D.bambooPavilion.z);
label('码头', D.dock.x + 3, 4.5, D.dock.z);
label('门楼、丁家山脚院墙、东北角石桥', D.gate.x, 8, D.gate.z); label('两岛间石桥', -1426, 5, 2350);
label('丁家山', -1690, 52, 2110, 3);
label('蕉石鸣琴', D.jiaoshi.x, groundAt(D.jiaoshi.x, D.jiaoshi.z) + 7, D.jiaoshi.z);
label('西里湖', -1360, 3, 2330, 2.4);
labels.visible = K.query.get('labels') !== '0';

K.light(V(-1480, 0, 2370), 220);
// 池水镜子只画图层 3：除了名字牌，所有东西都进这个图层
scene.traverse((o) => { if (o !== pond && !labels.children.includes(o as THREE.Sprite) && o !== labels) o.layers.enable(POND_LAYER); });
installCoplanar(site);
(window as unknown as { __site: THREE.Object3D }).__site = site;
(window as unknown as { __site: THREE.Object3D }).__site = site;

K.views({
  lake: [V(-1335, 6, 2335), V(-1450, 6, 2330)], // 西里湖上往西看：驳岸、碑亭、码头、水榭、临水楼，后面丁家山
  bird: [V(-1340, 110, 2520), V(-1475, 0, 2370)],
  top: [V(-1490, 360, 2380.01), V(-1490, 0, 2380)],
  court: [V(-1446, 4, 2412), V(-1452, 4.5, 2378)], // 内院往北看门亭、长楼（照 Ar01-033 机位）
  gate: [V(-1442, 9, 2183), V(-1432, 3, 2240)], // 丁家山脚看门楼、东北角石桥
  channel: [V(-1433, 4.5, 2222), V(-1505, 3, 2262)], // 东北角石桥上往西看北边水道、临水楼甲
  shrine: [V(-1445, 16, 2308), V(-1495, 3, 2285)],
  middle: [V(-1404, 4, 2349), V(-1460, 4, 2350)], // 东边水口往西看两岛间水道、两岛间石桥、临水楼乙、长楼背面
  west: [V(-1548, 6, 2432), V(-1540, 3, 2380)], // 大水面西北看北岛西头（第四轮望山楼、临水楼戊去掉后改回园林）
  pond: [V(-1495, 14, 2475), V(-1545, 1, 2405)], // 南岛上看大水面、曲桥、竹亭、临水楼戊
  dock: [V(-1392, 3, 2300), V(-1418, 3, 2292)],
  main: [V(-1360, 7, 2405), V(-1420, 7, 2399)], // 西里湖上看主楼（今 1 号楼位置）
  deck: [V(-1463, 5.5, 2223), V(-1447, 2, 2236)], // 北边水道上看临水楼甲前的临水平台、石栏
  grass: [V(-1478, 3.2, 2318), V(-1500, 1.5, 2340)], // 北岛草地近看（离地 3 米）
  wall: [V(-1470, 14, 2190), V(-1450, 3, 2225)], // 丁家山上看院墙、门楼
  hill: [V(-1420, 45, 2120), V(-1480, 0, 2330)],
}, 'lake');
K.run((t) => water.update(t));
