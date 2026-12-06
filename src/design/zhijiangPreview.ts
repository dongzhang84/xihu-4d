import * as THREE from 'three';
import { previewGroundMaterial, addGroundAttributes } from './previewGround';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createAtmosphere, DEFAULT_ATMOSPHERE } from '../scene/atmosphere';
import { DEFAULT_TIME, parseLocalTime, sunPosition } from '../scene/sun';
import { fetchTerrainData } from '../scene/terrain';
import { installCoplanar } from './coplanarCheck';
import { createWater } from '../scene/water';
import { createZhijiang, zhijiangGround, ZJ } from '../landmarks/zhijiang';

/**
 * 之江大学设计稿（design/zhijiang.html，2026-12-05，约 1915）。独立页面，不进主地图。景点卡 docs/research/之江大学.md。
 * 世界坐标（x 东 z 南，同主地图）；钱塘江水面 y = -3（比西湖低 3 米，同主地图）。
 * ?view=bird | river（照 1919 江上照片）| lawn（草坪上看慎思堂，照今天照片）| east（东斋）| west（西斋）| houses（坡上住宅、观象台）| top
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
const H0 = (x: number, z: number) => {
  const fi = (x - meta.x0) / meta.cell, fj = (z - meta.z0) / meta.cell, i = Math.floor(fi), j = Math.floor(fj), u = fi - i, w = fj - j;
  const at = (ii: number, jj: number) => raw[jj * meta.nx + ii] * meta.unit;
  return at(i, j) * (1 - u) * (1 - w) + at(i + 1, j) * u * (1 - w) + at(i, j + 1) * (1 - u) * w + at(i + 1, j + 1) * u * w;
};
const RIVER = -3;
const H = zhijiangGround(H0); // 校园一带地形修正（慎思堂一带 DEM 虚高）
const landH = (x: number, z: number) => { const h = H(x, z); return h < 1.3 ? RIVER - 1.5 : h; }; // 江边压到水下
const X0 = -2860, X1 = -2200, Z0 = 7020, Z1 = 7760;
{
  const g = new THREE.PlaneGeometry(X1 - X0, Z1 - Z0, (X1 - X0) / 2, (Z1 - Z0) / 2).rotateX(-Math.PI / 2);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let k = 0; k < pos.count; k++) { const x = pos.getX(k) + (X0 + X1) / 2, z = pos.getZ(k) + (Z0 + Z1) / 2; pos.setXYZ(k, x, landH(x, z), z); }
  g.computeVertexNormals(); addGroundAttributes(g);
  const land = new THREE.Mesh(g, await previewGroundMaterial()); land.receiveShadow = true; land.name = '地形'; scene.add(land);
}
const zj = createZhijiang(H, { groundMat: await previewGroundMaterial(), prepGround: addGroundAttributes }); scene.add(zj); // 平台地、土坡用和地形同一种地面材质
const normals = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/waternormals.jpg`);
const water = createWater({ width: 2400, depth: 1600, normals, sunDir: atmo.sunDir, waterColor: new THREE.Color('#8c8a66') }); // 钱塘江：浑黄偏灰（同主地图）
water.mesh.position.set(-2400, RIVER, 8100); scene.add(water.mesh);
installCoplanar(zj, (o) => o.name.startsWith('树')); // 叠面检查 window.__coplanar()
const center = new THREE.Vector3(-2500, 40, 7320);
const sun = new THREE.DirectionalLight(0xfff1dc, 10.5);
sun.position.copy(center).addScaledVector(atmo.sunDir, 800); sun.target.position.copy(center);
sun.castShadow = true; sun.shadow.mapSize.set(8192, 8192);
Object.assign(sun.shadow.camera, { left: -350, right: 350, top: 350, bottom: -350, near: 200, far: 1600 });
sun.shadow.camera.updateProjectionMatrix(); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(0x000000, 0x9a967f, 14), new THREE.AmbientLight(0x5a5244, 1.2));
scene.traverse((o) => {
  if (!(o instanceof THREE.Mesh)) return;
  const m = o.material;
  if (m instanceof THREE.MeshStandardMaterial && m.userData.envScale !== undefined && !m.envMap) { m.envMap = scene.environment; m.envMapIntensity = scene.environmentIntensity * m.userData.envScale; m.needsUpdate = true; }
});
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const hall = (n: string) => ZJ.halls.find((h) => h.name === n)!;
const front = (n: string, d: number, up: number): THREE.Vector3 => { const h = hall(n), nx = Math.sin(h.rot), nz = Math.cos(h.rot), x = h.c[0] + nx * d, z = h.c[1] + nz * d; return V(x, H(x, z) + up, z); };
const side = (n: string, d: number, a: number, up: number): THREE.Vector3 => { const h = hall(n), nx = Math.sin(h.rot), nz = Math.cos(h.rot), ux = Math.cos(h.rot), uz = -Math.sin(h.rot), x = h.c[0] + nx * d + ux * a, z = h.c[1] + nz * d + uz * a; return V(x, H(x, z) + up, z); };
const VIEWS: Record<string, [THREE.Vector3, THREE.Vector3]> = {
  bird: [V(-2280, 150, 7640), V(-2500, 40, 7300)],
  river: [V(-2330, RIVER + 4, 7760), V(-2490, 45, 7320)],
  lawn: [front('慎思堂', 62, 1.7), front('慎思堂', 0, 8)],
  photo: [front('慎思堂', 40, 1.7), front('慎思堂', 0, 7)], // 照慎思堂全体合影：空地上正对
  east: [front('东斋', 45, 4), front('东斋', 0, 6)],
  west: [front('西斋', 45, 4), front('西斋', 0, 6)],
  houses: [V(-2540, 95, 7330), V(-2630, 72, 7200)],
  // 台阶近看（斜侧面，查悬空、和墙之间的缝）
  stairS: [side('慎思堂', 22, 14, 4), side('慎思堂', 12, 0, 1)],
  stairE: [side('东斋', 20, 12, 3), side('东斋', 9, 0, 1)],
  stairW: [side('西斋', 20, 12, 3), side('西斋', 9, 0, 1)],
  stairH: (() => { const h = ZJ.houses[2], nx = Math.sin(h.rot), nz = Math.cos(h.rot), ux = Math.cos(h.rot), uz = -Math.sin(h.rot), P = (d: number, a: number, up: number) => { const x = h.c[0] + nx * d + ux * a, z = h.c[1] + nz * d + uz * a; return V(x, H(x, z) + up, z); }; return [P(18, 10, 3), P(7, 0, 0)] as [THREE.Vector3, THREE.Vector3]; })(),
  top: [V(-2500, 600, 7320.01), V(-2500, 0, 7320)],
};
(window as unknown as { __views: unknown }).__views = VIEWS;
const setCam = (p: THREE.Vector3, t: THREE.Vector3) => { camera.position.copy(p); controls.target.copy(t); camera.lookAt(t); controls.update(); };
const camArg = query.get('cam')?.split(',').map(Number);
if (camArg && camArg.length === 6 && camArg.every(Number.isFinite)) setCam(V(camArg[0], camArg[1], camArg[2]), V(camArg[3], camArg[4], camArg[5]));
else { const v = VIEWS[query.get('view') ?? 'bird'] ?? VIEWS.bird; setCam(v[0], v[1]); }
if (query.get('view') === 'top') { camera.up.set(0, 0, -1); camera.lookAt(controls.target); }
const views = document.getElementById('views')!;
for (const v of Object.keys(VIEWS)) { const a = document.createElement('a'); a.href = `?view=${v}`; a.textContent = v; views.appendChild(a); }
(window as unknown as { __ready: boolean }).__ready = false;
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => { controls.update(); const t = clock.getElapsedTime(); atmo.update(t); water.update(t); renderer.render(scene, camera); (window as unknown as { __ready: boolean }).__ready = true; });
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
