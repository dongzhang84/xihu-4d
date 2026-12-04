import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createAtmosphere, DEFAULT_ATMOSPHERE } from '../scene/atmosphere';
import { DEFAULT_TIME, parseLocalTime, sunPosition } from '../scene/sun';
import { createJingciTemple, type JingciDesign } from '../landmarks/jingciTemple';
import jingcisi from '../../data/features/jingcisi.json';

/**
 * 净慈寺设计稿预览页（design/jingci.html，2026-12-03）：只放寺院本身，平地，不进主场景，给用户审。
 * 灯光、天空照 showcase.ts。?view=bird | top | north | south | axis；?labels=0 不显示名字；?cam=x,y,z,tx,ty,tz。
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

const sunAt = sunPosition(parseLocalTime(query.get('t') ?? DEFAULT_TIME) ?? parseLocalTime(DEFAULT_TIME)!);
const scene = new THREE.Scene();
const atmo = createAtmosphere(renderer, scene, { ...DEFAULT_ATMOSPHERE, elevation: sunAt.elevation, azimuth: sunAt.azimuth });
scene.fog = new THREE.FogExp2(atmo.fogColor, 0.00012);
const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.5, 60000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI / 2 - 0.02;

const D = (jingcisi as unknown as { design: JingciDesign & { halls: { name: string }[] } }).design;
const temple = createJingciTemple(D);
scene.add(temple);

// 地面（路面高度 0 以下一点）、北边一条路
const ground = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#6c6a4e', roughness: 1 }));
ground.position.y = -0.02;
ground.receiveShadow = true;
scene.add(ground);
const road = new THREE.Mesh(new THREE.PlaneGeometry(400, 6).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#8a8270', roughness: 1 }));
road.position.set(0, 0.01, -24);
road.receiveShadow = true;
scene.add(road);

// 名字标签
const labels = new THREE.Group();
scene.add(labels);
const label = (text: string, x: number, y: number, z: number) => {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  g.font = '600 44px "PingFang SC", "Hiragino Sans GB", sans-serif';
  c.width = Math.ceil(g.measureText(text).width) + 28; c.height = 64;
  g.font = '600 44px "PingFang SC", "Hiragino Sans GB", sans-serif';
  g.fillStyle = 'rgba(20,22,24,.72)'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#f4efe2'; g.textBaseline = 'middle'; g.fillText(text, 14, 33);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false }));
  s.scale.set(c.width / 64 * 3.2, 3.2, 1);
  s.position.set(x, y, z);
  s.renderOrder = 10;
  labels.add(s);
};
const ty = (z: number) => D.terraces.find((t) => z >= t.z0 && z < t.z1)?.y ?? 0;
for (const h of D.halls) label(h.name, h.x, ty(h.z) + 16, h.z);
for (const h of D.houses) label(h.name, h.x, ty(h.z) + 10, h.z);
label(D.well.name, D.well.x, ty(D.well.z) + 8, D.well.z);
for (const t of D.terraces) label(`${t.name} +${t.y} 米`, -D.ring.reduce((m, p) => Math.max(m, -p[0]), 0) - 18, t.y + 2, (t.z0 + t.z1) / 2);
label('石板广场', 0, 3, (D.plaza.z0 + D.plaza.z1) / 2);
labels.visible = query.get('labels') !== '0';

const center = new THREE.Vector3(10, 0, 75);
const sun = new THREE.DirectionalLight(0xfff1dc, 10.5);
sun.position.copy(center).addScaledVector(atmo.sunDir, 800);
sun.target.position.copy(center);
sun.castShadow = true;
sun.shadow.mapSize.set(8192, 8192);
Object.assign(sun.shadow.camera, { left: -170, right: 170, top: 170, bottom: -170, near: 200, far: 1600 });
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.bias = -0.0003;
sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(0x000000, 0x9a967f, 14));
scene.traverse((o) => {
  if (!(o instanceof THREE.Mesh)) return;
  const m = o.material;
  if (m instanceof THREE.MeshStandardMaterial && m.userData.envScale !== undefined && !m.envMap) {
    m.envMap = scene.environment;
    m.envMapIntensity = scene.environmentIntensity * m.userData.envScale;
    m.needsUpdate = true;
  }
});

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const VIEWS: Record<string, [THREE.Vector3, THREE.Vector3]> = {
  bird: [V(-150, 120, -110), V(5, 0, 70)], // 西北高处
  top: [V(10, 330, 75.01), V(10, 0, 75)], // 正上方（北在上）
  north: [V(-12, 1.6, -40), V(0, 6, 40)], // 路上平视，看山门（照片机位方向）
  south: [V(30, 70, 260), V(0, 0, 50)], // 南边山上往北俯拍（鲍希曼 256 的方向）
  axis: [V(0, 30, -70), V(0, 4, 60)], // 中轴上方往南
};
function setCam(p: THREE.Vector3, t: THREE.Vector3) { camera.position.copy(p); controls.target.copy(t); camera.lookAt(t); controls.update(); }
const camArg = query.get('cam')?.split(',').map(Number);
if (camArg && camArg.length === 6 && camArg.every(Number.isFinite)) setCam(V(camArg[0], camArg[1], camArg[2]), V(camArg[3], camArg[4], camArg[5]));
else { const v = VIEWS[query.get('view') ?? 'bird'] ?? VIEWS.bird; setCam(v[0], v[1]); }
// 正上方看时北在上：相机 up 设成 -z
if (query.get('view') === 'top') { camera.up.set(0, 0, -1); camera.lookAt(controls.target); }

const views = document.getElementById('views')!;
for (const v of Object.keys(VIEWS)) { const a = document.createElement('a'); a.href = `?view=${v}`; a.textContent = v; views.appendChild(a); }

addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
(window as unknown as { __ready: boolean }).__ready = false;
renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); (window as unknown as { __ready: boolean }).__ready = true; });
