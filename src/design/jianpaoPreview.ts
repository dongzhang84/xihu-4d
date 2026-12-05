import * as THREE from 'three';
import { previewGroundMaterial, addGroundAttributes } from './previewGround';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createAtmosphere, DEFAULT_ATMOSPHERE } from '../scene/atmosphere';
import { DEFAULT_TIME, parseLocalTime, sunPosition } from '../scene/sun';
import { createWater } from '../scene/water';
import { fetchTerrainData } from '../scene/terrain';
import { createJianpao, jianpaoGround, JP } from '../landmarks/jianpao';
import { installCoplanar } from './coplanarCheck';

/**
 * 坚匏别墅设计稿（design/jianpao.html，2026-12-04；约 1915）。独立页面，不进主地图。主地图真实地形、世界坐标（湖在南，+z）。
 * ?view=bird | top | gate（北山街上看门楼）| pond（小莲庄池塘）| main（台地看主楼）| lake（湖上看）；?labels=0|1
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
const ground = jianpaoGround(H);

const X0 = -320, X1 = -100, Z0 = -280, Z1 = -40;
{
  const g = new THREE.PlaneGeometry(X1 - X0, Z1 - Z0, X1 - X0, Z1 - Z0).rotateX(-Math.PI / 2); // 1 米一格
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let k = 0; k < pos.count; k++) { const x = pos.getX(k) + (X0 + X1) / 2, z = pos.getZ(k) + (Z0 + Z1) / 2; pos.setXYZ(k, x, ground(x, z), z); }
  g.computeVertexNormals();
  addGroundAttributes(g);
  const land = new THREE.Mesh(g, await previewGroundMaterial());
  land.receiveShadow = true; land.name = '地形'; scene.add(land);
}
const jp = createJianpao(ground);
scene.add(jp);
installCoplanar(jp); // 叠面检查 window.__coplanar()

// 湖：北里湖（y = 0），铺满整块，陆地盖住
const normals = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/waternormals.jpg`);
const water = createWater({ width: 1200, depth: 1000, normals, sunDir: atmo.sunDir, waterColor: new THREE.Color('#3b4a42') });
water.mesh.position.set((X0 + X1) / 2, 0, (Z0 + Z1) / 2 + 400); scene.add(water.mesh); /* 湖在南 */
const PD = jp.userData.pond as { x0: number; x1: number; z0: number; z1: number; water: number }, pondW = createWater({ width: PD.x1 - PD.x0, depth: PD.z0 - PD.z1, normals, sunDir: atmo.sunDir, waterColor: new THREE.Color('#5f7d76') }); /* 小池水色调浅：围在驳岸里只照到墙和地，原色发黑（12-04 用户） */
pondW.mesh.position.set((PD.x0 + PD.x1) / 2, PD.water, (PD.z0 + PD.z1) / 2); scene.add(pondW.mesh);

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
  s.scale.set((c.width / 64) * 2.4, 2.4, 1); s.position.set(x, y, z); s.renderOrder = 10; labels.add(s);
};
const MX = (JP.x0 + JP.x1) / 2;
label('大门楼', JP.gate.x, ground(JP.gate.x, JP.gate.z) + 9, JP.gate.z); label('小池', (PD.x0 + PD.x1) / 2, PD.water + 3, (PD.z0 + PD.z1) / 2); label('桂花厅', JP.gui.x, ground(JP.gui.x, JP.gui.z) + 9, JP.gui.z);
label('回廊', JP.corridor[1][0], ground(JP.corridor[1][0], JP.corridor[1][1]) + 6, JP.corridor[1][1]); label('坚匏主楼', JP.main.x, ground(JP.main.x, JP.main.z) + 15, JP.main.z); label('宝石山', MX, 60, -250);
labels.visible = query.get('labels') === '1' || (query.get('labels') !== '0' && ['bird', 'top', null].includes(query.get('view')) && !query.get('cam'));

const center = new THREE.Vector3(MX, 25, -155);
const sun = new THREE.DirectionalLight(0xfff1dc, 10.5);
sun.position.copy(center).addScaledVector(atmo.sunDir, 800); sun.target.position.copy(center);
sun.castShadow = true; sun.shadow.mapSize.set(8192, 8192);
Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 200, far: 1600 });
sun.shadow.camera.updateProjectionMatrix(); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(0x000000, 0x9a967f, 14), new THREE.AmbientLight(0x5a5244, 1.2));
scene.traverse((o) => {
  if (!(o instanceof THREE.Mesh)) return;
  const m = o.material;
  if (m instanceof THREE.MeshStandardMaterial && m.userData.envScale !== undefined && !m.envMap) { m.envMap = scene.environment; m.envMapIntensity = scene.environmentIntensity * m.userData.envScale; m.needsUpdate = true; }
});

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const gy = (x: number, z: number) => ground(x, z);
const VIEWS: Record<string, [THREE.Vector3, THREE.Vector3]> = {
  bird: [V(MX + 80, 75, -40), V(MX, 20, -160)],
  top: [V(MX, 200, -154.99), V(MX, 0, -155)],
  gate: [V(JP.gate.x + 0.6, gy(JP.gate.x, JP.gate.z + 7) + 1.4, JP.gate.z + 7), V(JP.gate.x, gy(JP.gate.x, JP.gate.z) + 4.5, JP.gate.z)], // 门楼正面略仰视（同用户给的照片）
  lane: [V(JP.gate.x, gy(JP.gate.x, JP.gate.z - 1) + 1.7, JP.gate.z - 1), V(JP.gate.x, gy(JP.gate.x, JP.gate.z - 14) + 1.6, JP.gate.z - 14)], // 夹道里往北看
  pond: [V(JP.pond.x1 + 8, gy(JP.pond.x1 + 8, JP.pond.z0 + 6) + 5, JP.pond.z0 + 6), V((JP.pond.x0 + JP.pond.x1) / 2, PD.water, (JP.pond.z0 + JP.pond.z1) / 2 - 2)], // 东南坡上看小池，后面桂花厅
  main: [V(JP.main.x + 12, gy(JP.main.x + 12, -165) + 3, -165), V(JP.main.x, gy(JP.main.x, JP.main.z) + 5, JP.main.z)],
  lake: [V(MX + 20, 4, 60), V(MX, 20, -150)],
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
renderer.setAnimationLoop(() => { controls.update(); water.update(clock.getElapsedTime()); pondW.update(clock.getElapsedTime()); renderer.render(scene, camera); (window as unknown as { __ready: boolean }).__ready = true; });
