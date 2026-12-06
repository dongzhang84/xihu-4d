import * as THREE from 'three';
import { previewGroundMaterial, addGroundAttributes } from './previewGround';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createAtmosphere, DEFAULT_ATMOSPHERE } from '../scene/atmosphere';
import { DEFAULT_TIME, parseLocalTime, sunPosition } from '../scene/sun';
import { fetchTerrainData } from '../scene/terrain';
import { createSanshengshi, sssGround, SSS } from '../landmarks/sanshengshi';
import { createTianzhu, TZ_XIA } from '../landmarks/tianzhu';

/**
 * 三生石设计稿（design/sanshengshi.html，2026-12-05，约 1915）。独立页面，不进主地图。
 * 世界坐标（x 东 z 南）；东边摆上已有的下天竺法镜寺（tianzhu.ts）看小路怎么从寺边过来。
 * ?view=bird | top（北在上）| front（石前正看）| path（小路上往上看）| temple（寺边往西看）；?labels=0|1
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
const atmo = createAtmosphere(renderer, scene, { ...DEFAULT_ATMOSPHERE, elevation: sunAt.elevation, azimuth: sunAt.azimuth, style: 'painted' }); // 天空同主地图（docs/天空和云.md）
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
const ground = sssGround(H);

const P = { x: SSS.c[0], z: SSS.c[1] }, X0 = P.x - 90, X1 = P.x + 300, Z0 = P.z - 110, Z1 = P.z + 110;
{
  const g = new THREE.PlaneGeometry(X1 - X0, Z1 - Z0, (X1 - X0) * 2, (Z1 - Z0) * 2).rotateX(-Math.PI / 2); // 0.5 米一格
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let k = 0; k < pos.count; k++) { const x = pos.getX(k) + (X0 + X1) / 2, z = pos.getZ(k) + (Z0 + Z1) / 2; pos.setXYZ(k, x, ground(x, z), z); }
  g.computeVertexNormals(); addGroundAttributes(g);
  const land = new THREE.Mesh(g, await previewGroundMaterial()); land.receiveShadow = true; land.name = '地形'; scene.add(land);
}
scene.add(createSanshengshi(ground));
scene.add(createTianzhu(TZ_XIA, H)); // 下天竺（已有模型，看小路接法）


const labels = new THREE.Group(); scene.add(labels);
const label = (text: string, x: number, y: number, z: number) => {
  const c = document.createElement('canvas'), gg = c.getContext('2d')!;
  gg.font = '600 44px "PingFang SC", "Hiragino Sans GB", sans-serif'; c.width = Math.ceil(gg.measureText(text).width) + 28; c.height = 64;
  gg.font = '600 44px "PingFang SC", "Hiragino Sans GB", sans-serif'; gg.fillStyle = 'rgba(20,22,24,.72)'; gg.fillRect(0, 0, c.width, c.height);
  gg.fillStyle = '#f4efe2'; gg.textBaseline = 'middle'; gg.fillText(text, 14, 33);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false }));
  s.scale.set((c.width / 64) * 1.6, 1.6, 1); s.position.set(x, y, z); s.renderOrder = 10; labels.add(s);
};
label('三生石', P.x, ground(P.x, P.z) + 7, P.z); label('下天竺法镜寺', -4520, 75, 2392); label('小路', -4620, ground(-4620, 2418) + 5, 2418);
labels.visible = query.get('labels') === '1' || (query.get('labels') !== '0' && ['bird', 'top', null].includes(query.get('view')) && !query.get('cam'));

const center = new THREE.Vector3(P.x + 60, ground(P.x, P.z), P.z);
const sun = new THREE.DirectionalLight(0xfff1dc, 10.5);
sun.position.copy(center).addScaledVector(atmo.sunDir, 800); sun.target.position.copy(center);
sun.castShadow = true; sun.shadow.mapSize.set(8192, 8192);
Object.assign(sun.shadow.camera, { left: -180, right: 180, top: 180, bottom: -180, near: 200, far: 1600 });
sun.shadow.camera.updateProjectionMatrix(); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(0x000000, 0x9a967f, 14), new THREE.AmbientLight(0x5a5244, 1.2));
scene.traverse((o) => {
  if (!(o instanceof THREE.Mesh)) return;
  const m = o.material;
  if (m instanceof THREE.MeshStandardMaterial && m.userData.envScale !== undefined && !m.envMap) { m.envMap = scene.environment; m.envMapIntensity = scene.environmentIntensity * m.userData.envScale; m.needsUpdate = true; }
});

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const gy = ground(P.x, P.z);
const VIEWS: Record<string, [THREE.Vector3, THREE.Vector3]> = {
  bird: [V(P.x + 140, gy + 70, P.z + 110), V(P.x + 60, gy - 15, P.z)],
  top: [V(P.x + 100, gy + 260, P.z + 0.01), V(P.x + 100, gy - 20, P.z)],
  front: [V(P.x + 11, gy + 1.7, P.z + 1.2), V(P.x, gy + 2.6, P.z)], // 石前平地上正看
  path: [V(P.x + 32, gy - 6, P.z + 3), V(P.x, gy + 1.5, P.z)], // 小路上往上看
  temple: [V(-4500, ground(-4500, 2450) + 4, 2452), V(-4640, ground(-4640, 2412) + 2, 2412)], // 寺边往西看小路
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
renderer.setAnimationLoop(() => { controls.update(); atmo.update(clock.getElapsedTime()); renderer.render(scene, camera); (window as unknown as { __ready: boolean }).__ready = true; });
