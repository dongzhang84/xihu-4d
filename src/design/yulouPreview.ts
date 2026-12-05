import * as THREE from 'three';
import { previewGroundMaterial, addGroundAttributes } from './previewGround';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createAtmosphere, DEFAULT_ATMOSPHERE } from '../scene/atmosphere';
import { DEFAULT_TIME, parseLocalTime, sunPosition } from '../scene/sun';
import { createWater } from '../scene/water';
import { fetchTerrainData } from '../scene/terrain';
import { createYueFoundation, yueFrame, yueGround, yueMaterials, type YueData } from '../landmarks/yuewang';
import { createYulou, stoneRetainingWalls, yulouRocks, type YulouData } from '../landmarks/yulou';
import { prebuildTaihu } from '../generators/taihuStone';
import data from '../../data/features/yulou.json';

/**
 * 俞楼设计稿（design/yulou.html，2026-12-04；今俞曲园纪念馆，约 1915）。独立页面，不进主地图。地基用岳王庙那一套（yuewang.ts），地上的东西 yulou.ts。
 * 用主地图的真实地形（整平以后）；坐标 x = u（沿楼的长边，朝东南偏东）、z = v（楼的正面，朝西南偏南），原点 = 世界 (−1196.5, 896.0)，转 26.6°。
 * ?view=bird | top（北在上）| front（孤山路上看院门和楼）| court（下院看楼）| hill（半山凉亭往下看）| lake（湖上看）；?step=1 只看地基；?labels=0|1
 */
const query = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.42;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);
const sunAt = sunPosition(parseLocalTime(DEFAULT_TIME)!);
const scene = new THREE.Scene();
const atmo = createAtmosphere(renderer, scene, { ...DEFAULT_ATMOSPHERE, elevation: sunAt.elevation, azimuth: sunAt.azimuth });
scene.fog = new THREE.FogExp2(atmo.fogColor, 0.0006);
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.3, 20000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI / 2 - 0.02;

const D = data as unknown as YueData;
const F = yueFrame(D);
const [meta, buf] = await fetchTerrainData(import.meta.env.BASE_URL);
const rocksReady = prebuildTaihu(yulouRocks(D as unknown as YulouData)); // 叠石后台先算（加载第二轮，踩坑 P05）

const raw = new Int16Array(buf);
const H = (x: number, z: number) => {
  const fi = (x - meta.x0) / meta.cell, fj = (z - meta.z0) / meta.cell, i = Math.floor(fi), j = Math.floor(fj), u = fi - i, w = fj - j;
  const at = (ii: number, jj: number) => raw[jj * meta.nx + ii] * meta.unit;
  return at(i, j) * (1 - u) * (1 - w) + at(i + 1, j) * u * (1 - w) + at(i, j + 1) * (1 - u) * w + at(i + 1, j + 1) * u * w;
};
const G = yueGround(D, (u, v) => H(...F.toWorld(u, v)));

// 地形：u −70…70、v −60…60
const U0 = -70, U1 = 70, V0 = -60, V1 = 60, N = U1 - U0, M = V1 - V0; // 0.5 米一格（台地边的陡坎要落在挡土墙里）
{
  const g = new THREE.PlaneGeometry(N, M, N * 2, M * 2).rotateX(-Math.PI / 2);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let k = 0; k < pos.count; k++) { const u = pos.getX(k) + (U0 + U1) / 2, v = pos.getZ(k) + (V0 + V1) / 2; pos.setXYZ(k, u, G.ground(u, v), v); }
  g.computeVertexNormals();
  addGroundAttributes(g);
  const land = new THREE.Mesh(g, await previewGroundMaterial()); // 同主地图的草地贴图（12-04 用户：草质感太假）
  land.receiveShadow = true; land.name = '地形（整平后）'; scene.add(land);
}
const mats = yueMaterials();
{ const found = createYueFoundation(D, mats, G); stoneRetainingWalls(found); scene.add(found); }
await rocksReady;
if (query.get('step') !== '1') scene.add(createYulou(D as YueData & YulouData, mats, G)); // ?step=1 只看地基

// 水：西湖（湖面 y = 0，孤山路南边）、院里小池和六一泉池（各自水位）
const normals = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/waternormals.jpg`);
const waters = [createWater({ width: 600, depth: 400, normals, sunDir: atmo.sunDir, waterColor: new THREE.Color('#3b4a42') })];
waters[0].mesh.position.set(0, 0, 40 + 200); scene.add(waters[0].mesh); /* 北边到 v = 40（孤山路外），山那边没有水 */
for (const p of D.pools) {
  const [a, b, c, d] = p.rect, w = createWater({ width: c - a, depth: d - b, normals, sunDir: atmo.sunDir, waterColor: new THREE.Color('#3b4a42') });
  w.mesh.position.set((a + c) / 2, p.water, (b + d) / 2); scene.add(w.mesh); waters.push(w); /* 外框：池壁外是台地，地面高过水面，盖住 */
}

const labels = new THREE.Group(); scene.add(labels);
const label = (text: string, x: number, y: number, z: number) => {
  const c = document.createElement('canvas'), gg = c.getContext('2d')!;
  gg.font = '600 44px "PingFang SC", "Hiragino Sans GB", sans-serif';
  c.width = Math.ceil(gg.measureText(text).width) + 28; c.height = 64;
  gg.font = '600 44px "PingFang SC", "Hiragino Sans GB", sans-serif';
  gg.fillStyle = 'rgba(20,22,24,.72)'; gg.fillRect(0, 0, c.width, c.height);
  gg.fillStyle = '#f4efe2'; gg.textBaseline = 'middle'; gg.fillText(text, 14, 33);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false }));
  s.scale.set((c.width / 64) * 3, 3, 1); s.position.set(x, y, z); s.renderOrder = 10; labels.add(s);
};
for (const b of D.bases) label(b.name, b.c[0], G.ground(b.c[0], b.c[1]) + (b.name === '俞楼' ? 13 : 6), b.c[1]);
for (const p of D.pools) label(p.name, (p.rect[0] + p.rect[2]) / 2, p.water + 3, (p.rect[1] + p.rect[3]) / 2);
for (const p of (D as unknown as YulouData).pavilions) label(p.name, p.c[0], G.ground(p.c[0], p.c[1]) + 7, p.c[1]);
label('孤山路', -25, 5, 37); label('西湖', 0, 3, 55); label('孤山', 0, 22, -45);
labels.visible = query.get('labels') === '1' || (query.get('labels') !== '0' && ['bird', 'top', 'south', null].includes(query.get('view')) && !query.get('cam')); // 近景默认不挂标签（字太大挡画面）

// 太阳：世界方向转到俞楼坐标（整组在主地图里转 −26.6°，这里反转回来）
const sunDir = atmo.sunDir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(D.frame.angle));
const center = new THREE.Vector3(0, 8, 0);
const sun = new THREE.DirectionalLight(0xfff1dc, 10.5);
sun.position.copy(center).addScaledVector(sunDir, 800); sun.target.position.copy(center);
sun.castShadow = true; sun.shadow.mapSize.set(8192, 8192);
Object.assign(sun.shadow.camera, { left: -75, right: 75, top: 75, bottom: -75, near: 200, far: 1600 });
sun.shadow.camera.updateProjectionMatrix(); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(0x000000, 0x9a967f, 14), new THREE.AmbientLight(0x5a5244, 1.2)); // 暖色环境光：阴影里不发蓝
scene.traverse((o) => {
  if (!(o instanceof THREE.Mesh)) return;
  const m = o.material;
  if (m instanceof THREE.MeshStandardMaterial && m.userData.envScale !== undefined && !m.envMap) { m.envMap = scene.environment; m.envMapIntensity = scene.environmentIntensity * m.userData.envScale; m.needsUpdate = true; }
});

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const VIEWS: Record<string, [THREE.Vector3, THREE.Vector3]> = {
  bird: [V(-55, 55, 80), V(2, 8, -2)],
  top: [V(4, 130, 0.01), V(4, 0, 0)],
  front: [V(-3, 4.2, 46), V(0, 7, 0)], // 孤山路上看院门和楼
  court: [V(7, 4.3, 27), V(0, 7.5, 0)], // 下院看楼、匾和楹联
  hill: [V(19, 14.5, -33), V(-1, 4, 10)], // 半山凉亭后面往下看楼和院子
  lake: [V(-35, 3, 95), V(0, 9, 0)], // 湖上看
};
const setCam = (p: THREE.Vector3, t: THREE.Vector3) => { camera.position.copy(p); controls.target.copy(t); camera.lookAt(t); controls.update(); };
const camArg = query.get('cam')?.split(',').map(Number);
if (camArg && camArg.length === 6 && camArg.every(Number.isFinite)) setCam(V(camArg[0], camArg[1], camArg[2]), V(camArg[3], camArg[4], camArg[5]));
else { const v = VIEWS[query.get('view') ?? 'bird'] ?? VIEWS.bird; setCam(v[0], v[1]); }
if (query.get('view') === 'top') { camera.up.set(0, 0, -1); camera.lookAt(controls.target); } /* 楼背（孤山）在上 */
const views = document.getElementById('views')!;
for (const v of Object.keys(VIEWS)) { const a = document.createElement('a'); a.href = `?view=${v}`; a.textContent = v; views.appendChild(a); }
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
(window as unknown as { __ready: boolean }).__ready = false;
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => { controls.update(); const t = clock.getElapsedTime(); for (const w of waters) w.update(t); renderer.render(scene, camera); (window as unknown as { __ready: boolean }).__ready = true; });
