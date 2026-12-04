import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createAtmosphere, DEFAULT_ATMOSPHERE } from '../scene/atmosphere';
import { DEFAULT_TIME, parseLocalTime, sunPosition } from '../scene/sun';
import { createQianwangci, type QianwangciData } from '../landmarks/qianwangci';
import data from '../../data/features/qianwangci.json';

/**
 * 钱王祠设计稿预览页（design/qianwangci.html，2026-12-03）：平地 + 门前两口池（参照），不进主场景。
 * 按 1928 年 1:5000《杭州市近旁图·吴山》（docs/research/钱王祠.md）。
 * ?view=front（门外看山门）| bird | top | axis（前院看正殿）| north（北院）；?labels=0；?cam=x,y,z,tx,ty,tz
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
scene.fog = new THREE.FogExp2(atmo.fogColor, 0.00012);
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.5, 60000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI / 2 - 0.02;

const D = data as unknown as QianwangciData & { ponds: { x: number; z: number; rx: number; rz: number }[] };
const land = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#56603f', roughness: 1 }));
land.position.set(10, -0.02, 30); land.receiveShadow = true; scene.add(land);
const stone = new THREE.MeshStandardMaterial({ color: '#8a857b', roughness: 0.92 });
const paving = new THREE.MeshStandardMaterial({ color: '#9b958a', roughness: 0.95 });
scene.add(createQianwangci(D, { stone, paving }));
// 门前两口池（参照；主场景里属柳浪闻莺）
const pondMat = new THREE.MeshStandardMaterial({ color: '#33423d', roughness: 0.55 }); /* 只作参照，不做反光 */
for (const p of D.ponds) {
  const m = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), pondMat);
  m.scale.set(p.rx, 1, p.rz); m.position.set(p.x, 0.01, p.z); scene.add(m);
  const rim = new THREE.Mesh(new THREE.RingGeometry(1, 1.06, 48).rotateX(-Math.PI / 2), stone);
  rim.scale.set(p.rx, 1, p.rz); rim.position.set(p.x, 0.03, p.z); scene.add(rim);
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
  s.scale.set((c.width / 64) * 2.6, 2.6, 1); s.position.set(x, y, z); s.renderOrder = 10; labels.add(s);
};
label('山门', D.gate.x, 11, D.gate.z); label('门前池（参照）', 0, 3, -17); label('八字墙', 9, 6, -2);
for (const h of D.halls) label(h.name, h.x, 13, h.z);
labels.visible = query.get('labels') !== '0';

const center = new THREE.Vector3(10, 0, 30);
const sun = new THREE.DirectionalLight(0xfff1dc, 10.5);
sun.position.copy(center).addScaledVector(atmo.sunDir, 800); sun.target.position.copy(center);
sun.castShadow = true; sun.shadow.mapSize.set(8192, 8192);
Object.assign(sun.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, near: 200, far: 1600 });
sun.shadow.camera.updateProjectionMatrix(); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(0x000000, 0x9a967f, 14));
scene.traverse((o) => {
  if (!(o instanceof THREE.Mesh)) return;
  const m = o.material;
  if (m instanceof THREE.MeshStandardMaterial && m.userData.envScale !== undefined && !m.envMap) { m.envMap = scene.environment; m.envMapIntensity = scene.environmentIntensity * m.userData.envScale; m.needsUpdate = true; }
});
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const VIEWS: Record<string, [THREE.Vector3, THREE.Vector3]> = {
  front: [V(-6, 2.2, -38), V(0, 4, 10)], // 门外（湖那边）看山门、八字墙
  bird: [V(-60, 70, -55), V(10, 0, 32)],
  top: [V(10, 170, 32.01), V(10, 0, 32)],
  axis: [V(-1.5, 2, 10), V(0, 5, 40)], // 前院看正殿
  north: [V(12, 18, 4), V(32, 2, 30)],
};
const setCam = (p: THREE.Vector3, t: THREE.Vector3) => { camera.position.copy(p); controls.target.copy(t); camera.lookAt(t); controls.update(); };
const camArg = query.get('cam')?.split(',').map(Number);
if (camArg && camArg.length === 6 && camArg.every(Number.isFinite)) setCam(V(camArg[0], camArg[1], camArg[2]), V(camArg[3], camArg[4], camArg[5]));
else { const v = VIEWS[query.get('view') ?? 'bird'] ?? VIEWS.bird; setCam(v[0], v[1]); }
if (query.get('view') === 'top') { camera.up.set(1, 0, 0); camera.lookAt(controls.target); } /* 和 1928 年图同一朝向：中轴朝右、北院（+X）在上 */
const views = document.getElementById('views')!;
for (const v of Object.keys(VIEWS)) { const a = document.createElement('a'); a.href = `?view=${v}`; a.textContent = v; views.appendChild(a); }
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
(window as unknown as { __ready: boolean }).__ready = false;
renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); (window as unknown as { __ready: boolean }).__ready = true; });
