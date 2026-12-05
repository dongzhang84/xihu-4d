import * as THREE from 'three';
import { previewGroundMaterial, addGroundAttributes } from './previewGround';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createAtmosphere, DEFAULT_ATMOSPHERE } from '../scene/atmosphere';
import { DEFAULT_TIME, parseLocalTime, sunPosition } from '../scene/sun';
import { createWater } from '../scene/water';
import { fetchTerrainData } from '../scene/terrain';
import { createYueFoundation, yueFrame, yueGround, yueMaterials, type YueData } from '../landmarks/yuewang';
import { createGuozhuang, guozhuangRocks, type GuoData } from '../landmarks/guozhuang';
import { prebuildTaihu } from '../generators/taihuStone';
import data from '../../data/features/guozhuang.json';

/**
 * 郭庄设计稿（design/guozhuang.html，2026-12-04；1915 年叫宋庄、端友别墅）。地基用岳王庙那一套（yuewang.ts），地上的东西 guozhuang.ts。
 * 用主地图的真实地形（削低、整平以后）；坐标 x = u（朝东，湖）、z = v（朝南），原点 = 世界 (−1880, 1670)，不转角。
 * ?view=bird | top（北在上）| lake（湖上看景苏阁、月洞门）| pond（两宜轩南看浣池、香雪分春）| outer（外池西岸看）| court（静必居天井）；?labels=0|1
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
const rocksReady = prebuildTaihu(guozhuangRocks(D as unknown as GuoData & { pools: { name: string; rect: number[] }[] }).map((r) => [r.h, r.seed] as [number, number])); // 假山石后台先算（加载第二轮，踩坑 P05）

const raw = new Int16Array(buf);
const H = (x: number, z: number) => {
  const fi = (x - meta.x0) / meta.cell, fj = (z - meta.z0) / meta.cell, i = Math.floor(fi), j = Math.floor(fj), u = fi - i, w = fj - j;
  const at = (ii: number, jj: number) => raw[jj * meta.nx + ii] * meta.unit;
  return at(i, j) * (1 - u) * (1 - w) + at(i + 1, j) * u * (1 - w) + at(i, j + 1) * (1 - u) * w + at(i + 1, j + 1) * u * w;
};
const G = yueGround(D, (u, v) => H(...F.toWorld(u, v)));

// 地形：u −90…180、v −140…140
const U0 = -100, U1 = 110, V0 = -120, V1 = 120, N = U1 - U0, M = V1 - V0; // 0.5 米一格（台地边的陡坎要落在挡土墙里）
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
scene.add(createYueFoundation(D, mats, G));
await rocksReady;
if (query.get('step') !== '1') scene.add(createGuozhuang(D as YueData & GuoData, mats, G)); // ?step=1 只看地基

// 水：西湖和园里的池子同一个水面（池子通湖，水位一样，y = 0），一面镜子
const normals = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/waternormals.jpg`);
const waters = [createWater({ width: 400, depth: V1 - V0, normals, sunDir: atmo.sunDir, waterColor: new THREE.Color('#3b4a42') })];
waters[0].mesh.position.set(-35 + 200, 0, (V0 + V1) / 2); scene.add(waters[0].mesh); /* 只铺园子西墙以东（园里的池子 + 西湖），西边地形网格外不露水 */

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
for (const b of D.bases) label(b.name, b.c[0], G.ground(b.c[0], b.c[1]) + 8, b.c[1]);
for (const p of D.pools) label(p.name, (p.rect[0] + p.rect[2]) / 2, 3, (p.rect[1] + p.rect[3]) / 2);
for (const p of (D as unknown as GuoData).pavilions) label(p.name, p.c[0], G.ground(p.c[0], p.c[1]) + (p.name.startsWith('赏心') ? 11 : 7), p.c[1]);
label('西湖（西里湖）', 55, 3, 0); label('路（今杨公堤）', -52, 5, 0);
labels.visible = query.get('labels') === '1' || (query.get('labels') !== '0' && ['bird', 'top', 'south', null].includes(query.get('view')) && !query.get('cam')); // 近景默认不挂标签（字太大挡画面）

// 太阳（郭庄坐标不转角）
const sunDir = atmo.sunDir.clone();
const center = new THREE.Vector3(0, 2, 0);
const sun = new THREE.DirectionalLight(0xfff1dc, 10.5);
sun.position.copy(center).addScaledVector(sunDir, 800); sun.target.position.copy(center);
sun.castShadow = true; sun.shadow.mapSize.set(8192, 8192);
Object.assign(sun.shadow.camera, { left: -110, right: 110, top: 110, bottom: -110, near: 200, far: 1600 });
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
  bird: [V(85, 70, 95), V(-2, 0, 0)],
  top: [V(-2, 190, 0.01), V(-2, 0, 0)],
  lake: [V(75, 6, 18), V(10, 4, 4)], // 湖上看景苏阁、月洞门、假山
  pond: [V(-3, 4.2, -3.2), V(-4, 3, 30)], // 两宜轩往南看浣池、香雪分春（对景）
  outer: [V(-31, 4, -32), V(10, 1.5, -30)], // 外池西岸看一镜天开
  court: [V(-4, 3.2, 44), V(-4, 3, 30)], // 静必居天井看香雪分春背面
};
const setCam = (p: THREE.Vector3, t: THREE.Vector3) => { camera.position.copy(p); controls.target.copy(t); camera.lookAt(t); controls.update(); };
const camArg = query.get('cam')?.split(',').map(Number);
if (camArg && camArg.length === 6 && camArg.every(Number.isFinite)) setCam(V(camArg[0], camArg[1], camArg[2]), V(camArg[3], camArg[4], camArg[5]));
else { const v = VIEWS[query.get('view') ?? 'bird'] ?? VIEWS.bird; setCam(v[0], v[1]); }
if (query.get('view') === 'top') { camera.up.set(0, 0, -1); camera.lookAt(controls.target); } /* 北在上、东在右，和老地图同一朝向 */
const views = document.getElementById('views')!;
for (const v of Object.keys(VIEWS)) { const a = document.createElement('a'); a.href = `?view=${v}`; a.textContent = v; views.appendChild(a); }
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
(window as unknown as { __ready: boolean }).__ready = false;
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => { controls.update(); const t = clock.getElapsedTime(); for (const w of waters) w.update(t); renderer.render(scene, camera); (window as unknown as { __ready: boolean }).__ready = true; });
