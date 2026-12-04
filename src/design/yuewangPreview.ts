import * as THREE from 'three';
import { previewGroundMaterial, addGroundAttributes } from './previewGround';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createAtmosphere, DEFAULT_ATMOSPHERE } from '../scene/atmosphere';
import { DEFAULT_TIME, parseLocalTime, sunPosition } from '../scene/sun';
import { createWater } from '../scene/water';
import { fetchTerrainData } from '../scene/terrain';
import { createYueFoundation, yueFrame, yueGround, yueMaterials, type YueData } from '../landmarks/yuewang';
import { createYueBuildings, type YueBuildingData } from '../landmarks/yuewangBuildings';
import { createYueTomb, type YueTombData } from '../landmarks/yuewangTomb';
import data from '../../data/features/yuewang.json';

/**
 * 岳王庙设计稿（design/yuewang.html，2026-12-04）。第 1 步：地基（台地、挡土墙、铺地、方池、墙基、台基、台阶、墓基）。
 * 用主地图的真实地形（整平以后）；整个场景在岳庙自己的坐标里：x = u（朝东偏南 17°）、z = v（朝南偏西 17°），原点 = 岳飞墓。
 * ?view=bird | top（北在上、东在右）| tomb（墓道往西看三洞墓门）| pool（隔方池看门屋）| temple（庙前广场往北看）| south；?labels=0；?cam=x,y,z,tx,ty,tz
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
const raw = new Int16Array(buf);
const H = (x: number, z: number) => {
  const fi = (x - meta.x0) / meta.cell, fj = (z - meta.z0) / meta.cell, i = Math.floor(fi), j = Math.floor(fj), u = fi - i, w = fj - j;
  const at = (ii: number, jj: number) => raw[jj * meta.nx + ii] * meta.unit;
  return at(i, j) * (1 - u) * (1 - w) + at(i + 1, j) * u * (1 - w) + at(i, j + 1) * (1 - u) * w + at(i + 1, j + 1) * u * w;
};
const G = yueGround(D, (u, v) => H(...F.toWorld(u, v)));

// 地形：u −90…180、v −140…140
const U0 = -90, U1 = 180, V0 = -140, V1 = 140, N = U1 - U0, M = V1 - V0; // 0.5 米一格（台地边的陡坎要落在挡土墙里）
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
const STEP = Number(query.get('step') ?? 9); // ?step=1 只看地基，2 = 地基 + 建筑，不给 = 全部
if (STEP >= 2) scene.add(createYueBuildings(D as YueData & YueBuildingData, mats, G));
if (STEP >= 3) scene.add(createYueTomb(D as YueData & YueTombData, mats, G));

// 水：西湖（湖面 y = 0，在南边）、方池（反光、倒影，同西湖一套）
const normals = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/waternormals.jpg`);
const waters = [createWater({ width: 900, depth: 700, normals, sunDir: atmo.sunDir, waterColor: new THREE.Color('#3b4a42') })];
waters[0].mesh.position.set(50, 0, 400); scene.add(waters[0].mesh);
for (const p of D.pools) {
  const [a, b, c, d] = p.rect, w = createWater({ width: c - a, depth: d - b, normals, sunDir: atmo.sunDir, waterColor: new THREE.Color('#3b4a42') });
  w.mesh.position.set((a + c) / 2, p.water, (b + d) / 2); scene.add(w.mesh); waters.push(w);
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
for (const t of D.terraces) label(`${t.name} ${t.y.toFixed(1)}`, (t.rect[0] + t.rect[2]) / 2, t.y + 2.5, (t.rect[1] + t.rect[3]) / 2 + (t.name === '墓道' ? 4 : 0));
for (const b of D.bases) if (!b.name.includes('月台')) label(b.name, b.c[0], G.ground(b.c[0], b.c[1]) + b.h + 5, b.c[1]);
for (const t of D.tombs) label(t.name, t.c[0], G.ground(t.c[0], t.c[1]) + 4, t.c[1]);
label('方池（精忠桥下）', 60, 12, 0); label('隔墙（民国拆）', 49.5, 13, -18); label('北山路', 40, 13, 50);
labels.visible = query.get('labels') === '1' || (query.get('labels') !== '0' && ['bird', 'top', 'south', null].includes(query.get('view')) && !query.get('cam')); // 近景默认不挂标签（字太大挡画面）

// 太阳：世界方向转到岳庙坐标（整组在主地图里转 −17°，这里反转回来）
const sunDir = atmo.sunDir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(D.frame.angle));
const center = new THREE.Vector3(50, 10, -20);
const sun = new THREE.DirectionalLight(0xfff1dc, 10.5);
sun.position.copy(center).addScaledVector(sunDir, 800); sun.target.position.copy(center);
sun.castShadow = true; sun.shadow.mapSize.set(8192, 8192);
Object.assign(sun.shadow.camera, { left: -150, right: 150, top: 150, bottom: -150, near: 200, far: 1600 });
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
  bird: [V(-45, 85, 120), V(55, 9, -22)],
  top: [V(50, 230, -15.01), V(50, 0, -15)],
  tomb: [V(40, 11.4, 0.5), V(5, 11.5, 0)], // 照片 Ar02-077：墓道里往西看三洞墓门
  pool: [V(69, 11.2, 5), V(49, 10.5, 0)], // 照片 Ar01-016：隔方池看门屋（照壁西面站着）
  temple: [V(104, 12, 78), V(104, 10, -30)],
  south: [V(30, 28, 115), V(55, 10, -25)],
};
const setCam = (p: THREE.Vector3, t: THREE.Vector3) => { camera.position.copy(p); controls.target.copy(t); camera.lookAt(t); controls.update(); };
const camArg = query.get('cam')?.split(',').map(Number);
if (camArg && camArg.length === 6 && camArg.every(Number.isFinite)) setCam(V(camArg[0], camArg[1], camArg[2]), V(camArg[3], camArg[4], camArg[5]));
else { const v = VIEWS[query.get('view') ?? 'bird'] ?? VIEWS.bird; setCam(v[0], v[1]); }
if (query.get('view') === 'top') { camera.up.set(0, 0, -1); camera.lookAt(controls.target); } /* 北（−v）在上、东（+u）在右，和老地图同一朝向 */
const views = document.getElementById('views')!;
for (const v of Object.keys(VIEWS)) { const a = document.createElement('a'); a.href = `?view=${v}`; a.textContent = v; views.appendChild(a); }
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
(window as unknown as { __ready: boolean }).__ready = false;
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => { controls.update(); const t = clock.getElapsedTime(); for (const w of waters) w.update(t); renderer.render(scene, camera); (window as unknown as { __ready: boolean }).__ready = true; });
