import * as THREE from 'three';
import { previewGroundMaterial, addGroundAttributes } from './previewGround';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createAtmosphere, DEFAULT_ATMOSPHERE } from '../scene/atmosphere';
import { DEFAULT_TIME, parseLocalTime, sunPosition } from '../scene/sun';
import { createWater } from '../scene/water';
import { fetchTerrainData } from '../scene/terrain';
import { createYueFoundation, yueFrame, yueGround, yueMaterials, type YueData } from '../landmarks/yuewang';
import { stoneRetainingWalls } from '../landmarks/yulou';
import { createWenlange, wenlangeRocks, type WenlanData } from '../landmarks/wenlange';
import { prebuildTaihu } from '../generators/taihuStone';
import { createGushanPark, greyPaving, stoneSteps, type GushanParkData } from '../landmarks/gushanPark';
import { gushanRoadModel } from '../landmarks/gushanRoad';
import { installCoplanar } from './coplanarCheck';
import data from '../../data/features/wenlange.json';
import parkData from '../../data/features/gushanpark.json';

/**
 * 文澜阁设计稿（design/wenlange.html，2026-12-04，约 1915）。独立页面，不进主地图。
 * 坐标：u 顺孤山路朝东、v 朝湖，原点 = 临湖大门前沿正中，转 −12.06°（和孤山公园平行）。孤山路（已上线）、西边的孤山公园一起摆上。
 * ?view=bird | top | gate（孤山路上看大门）| rock（假山山洞）| pool（池边看阁，同 Ar01-014 照片）| hall | east（东院碑亭）；?step=1 只看地基；?labels=0|1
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

const [meta, buf] = await fetchTerrainData(import.meta.env.BASE_URL);
const raw = new Int16Array(buf);
const H = (x: number, z: number) => {
  const fi = (x - meta.x0) / meta.cell, fj = (z - meta.z0) / meta.cell, i = Math.floor(fi), j = Math.floor(fj), u = fi - i, w = fj - j;
  const at = (ii: number, jj: number) => raw[jj * meta.nx + ii] * meta.unit;
  return at(i, j) * (1 - u) * (1 - w) + at(i + 1, j) * u * (1 - w) + at(i, j + 1) * (1 - u) * w + at(i + 1, j + 1) * u * w;
};
const baidi = ((await (await fetch(`${import.meta.env.BASE_URL}data/geo.json`)).json()) as { baidi: [number, number][] }).baidi;
const RM = gushanRoadModel(H, baidi);
const D = data as unknown as YueData & WenlanData, F = yueFrame(D);
const G = yueGround(D, (u, v) => H(...F.toWorld(u, v))); // 同主地图：文澜阁按原地形做台地，孤山路按文澜阁的地面接（gushanRoad.ts 的 sites 里有文澜阁）
const PD = parkData as unknown as YueData & GushanParkData, PF = yueFrame(PD), PG = yueGround(PD, (u, v) => H(...PF.toWorld(u, v)));
/** 本页地面（文澜阁坐标）：孤山公园整平过的地方取公园地面，其余取文澜阁地面 */
const ground = (u: number, v: number) => {
  const [x, z] = F.toWorld(u, v), [pu, pv] = PF.toLocal(x, z), pg = PG.ground(pu, pv);
  if (Math.abs(pg - H(x, z)) > 0.05 && u < D.terraces[0].rect[0] - 0.3) return pg;
  return G.ground(u, v);
};
// 世界坐标 → 文澜阁坐标
const toLocal = new THREE.Matrix4().makeRotationY(F.rotY).setPosition(D.frame.x, 0, D.frame.z).invert();

const U0 = -70, U1 = 60, V0 = -125, V1 = 40;
{
  const g = new THREE.PlaneGeometry(U1 - U0, V1 - V0, (U1 - U0) * 2, (V1 - V0) * 2).rotateX(-Math.PI / 2);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let k = 0; k < pos.count; k++) { const u = pos.getX(k) + (U0 + U1) / 2, v = pos.getZ(k) + (V0 + V1) / 2; pos.setXYZ(k, u, ground(u, v), v); }
  g.computeVertexNormals(); addGroundAttributes(g);
  const land = new THREE.Mesh(g, await previewGroundMaterial()); land.receiveShadow = true; land.name = '地形'; scene.add(land);
}
const mats = yueMaterials();
const wl = new THREE.Group(); wl.name = '文澜阁（含地基）'; scene.add(wl);
{ const found = createYueFoundation(D, mats, G); stoneRetainingWalls(found); wl.add(found); }
await prebuildTaihu(wenlangeRocks(D));
if (query.get('step') !== '1') wl.add(createWenlange(D, mats, G));
installCoplanar(wl); // 叠面检查 window.__coplanar()（踩坑 Z01）
{ // 孤山路（世界坐标）和孤山公园（公园坐标）换到本页
  const road = RM.meshes(); road.applyMatrix4(toLocal); scene.add(road);
  const pm = yueMaterials(), site = new THREE.Group(), pf = createYueFoundation(PD, pm, PG); stoneRetainingWalls(pf); greyPaving(pm, pf); stoneSteps(pf);
  site.add(pf, createGushanPark(PD, pm, PG)); site.position.set(PD.frame.x, 0, PD.frame.z); site.rotation.y = PF.rotY; site.updateMatrix();
  site.applyMatrix4(toLocal); scene.add(site);
}
// 大池水面
const normals = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/waternormals.jpg`);
const P0 = D.pools[0];
const pool = createWater({ width: P0.rect[2] - P0.rect[0], depth: P0.rect[3] - P0.rect[1], normals, sunDir: atmo.sunDir, waterColor: new THREE.Color('#34402f') });
pool.mesh.position.set((P0.rect[0] + P0.rect[2]) / 2, P0.water, (P0.rect[1] + P0.rect[3]) / 2); scene.add(pool.mesh);
const lake = createWater({ width: 500, depth: 300, normals, sunDir: atmo.sunDir, waterColor: new THREE.Color('#3b4a42') });
lake.mesh.position.set(0, 0, 60); scene.add(lake.mesh);

const labels = new THREE.Group(); scene.add(labels);
const label = (text: string, x: number, y: number, z: number) => {
  const c = document.createElement('canvas'), gg = c.getContext('2d')!;
  gg.font = '600 44px "PingFang SC", "Hiragino Sans GB", sans-serif'; c.width = Math.ceil(gg.measureText(text).width) + 28; c.height = 64;
  gg.font = '600 44px "PingFang SC", "Hiragino Sans GB", sans-serif'; gg.fillStyle = 'rgba(20,22,24,.72)'; gg.fillRect(0, 0, c.width, c.height);
  gg.fillStyle = '#f4efe2'; gg.textBaseline = 'middle'; gg.fillText(text, 14, 33);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false }));
  s.scale.set((c.width / 64) * 2.6, 2.6, 1); s.position.set(x, y, z); s.renderOrder = 10; labels.add(s);
};
for (const n of [D.gate, D.chuihua, D.yuzuo, D.hall, ...D.side]) label(n.name, n.c[0], G.ground(n.c[0], n.c[1]) + (n === D.hall ? 18 : 8), n.c[1]);
label('假山', 0, 10, -24); label('大池·仙人峰', 0, 12, -65); label('孤山路', -30, 6, 5); label('孤山公园', -40, 14, -40); label('西湖', 0, 3, 30);
labels.visible = query.get('labels') === '1' || (query.get('labels') !== '0' && ['bird', 'top', null].includes(query.get('view')) && !query.get('cam'));

const sunDir = atmo.sunDir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -F.rotY);
const center = new THREE.Vector3(5, 6, -50);
const sun = new THREE.DirectionalLight(0xfff1dc, 10.5);
sun.position.copy(center).addScaledVector(sunDir, 800); sun.target.position.copy(center);
sun.castShadow = true; sun.shadow.mapSize.set(8192, 8192);
Object.assign(sun.shadow.camera, { left: -80, right: 80, top: 80, bottom: -80, near: 200, far: 1600 });
sun.shadow.camera.updateProjectionMatrix(); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(0x000000, 0x9a967f, 14), new THREE.AmbientLight(0x5a5244, 1.2));
scene.traverse((o) => {
  if (!(o instanceof THREE.Mesh)) return;
  const m = o.material;
  if (m instanceof THREE.MeshStandardMaterial && m.userData.envScale !== undefined && !m.envMap) { m.envMap = scene.environment; m.envMapIntensity = scene.environmentIntensity * m.userData.envScale; m.needsUpdate = true; }
});

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const VIEWS: Record<string, [THREE.Vector3, THREE.Vector3]> = {
  bird: [V(70, 60, 45), V(2, 5, -48)],
  top: [V(5, 200, -45.01), V(5, 0, -45)],
  gate: [V(-8, 3.8, 14), V(0, 5, -4)],
  rock: [V(3, 5.2, -8), V(0, 5, -26)],
  pool: [V(14, 8.2, -55), V(4, 10, -84)], // 池东南角看阁的东半（同 Ar01-014）
  hall: [V(-4, 9.5, -60), V(0, 12, -87)],
  east: [V(10, 8.5, -52), V(18.5, 8, -74)],
};
const setCam = (p: THREE.Vector3, t: THREE.Vector3) => { camera.position.copy(p); controls.target.copy(t); camera.lookAt(t); controls.update(); };
const camArg = query.get('cam')?.split(',').map(Number);
if (camArg && camArg.length === 6 && camArg.every(Number.isFinite)) setCam(V(camArg[0], camArg[1], camArg[2]), V(camArg[3], camArg[4], camArg[5]));
else { const v = VIEWS[query.get('view') ?? 'bird'] ?? VIEWS.bird; setCam(v[0], v[1]); }
if (query.get('view') === 'top') { camera.up.set(0, 0, -1); camera.lookAt(controls.target); }
const views = document.getElementById('views')!;
for (const v of Object.keys(VIEWS)) { const a = document.createElement('a'); a.href = `?view=${v}`; a.textContent = v; views.appendChild(a); }
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
(window as unknown as { __ready: boolean }).__ready = false;
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => { controls.update(); const t = clock.getElapsedTime(); pool.update(t); lake.update(t); renderer.render(scene, camera); (window as unknown as { __ready: boolean }).__ready = true; });
