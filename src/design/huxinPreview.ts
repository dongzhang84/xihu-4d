import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createAtmosphere, DEFAULT_ATMOSPHERE } from '../scene/atmosphere';
import { DEFAULT_TIME, parseLocalTime, sunPosition } from '../scene/sun';
import { createWater, setReflectionSky } from '../scene/water';
import { createHuxinting, createRuangongdun, type HuxinData } from '../landmarks/huxin';
import huxin from '../../data/features/huxinting.json';

/**
 * 湖心亭、阮公墩设计稿预览页（design/huxin.html，2026-12-03）：西湖湖心一片水（和西湖同一套水）+ 两个岛，不进主场景。
 * ?view=photo（二我轩 1908–10 Ar01-025 的方向：西边湖上往东，左阮公墩右湖心亭）| bird | top | huxin | gate | tower | ruan；?labels=0；?cam=x,y,z,tx,ty,tz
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

const D = huxin as unknown as HuxinData;
const stone = new THREE.MeshStandardMaterial({ color: '#8a857b', roughness: 0.92 });
scene.add(createHuxinting(D, { stone }));
scene.add(createRuangongdun(D, { stone }));

// 湖：和西湖同一套水
const normals = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/waternormals.jpg`);
const water = createWater({ width: 1600, depth: 1200, normals, sunDir: atmo.sunDir, waterColor: new THREE.Color('#3b4a42') });
water.mesh.position.set(-830, 0, 1370);
scene.add(water.mesh);
setReflectionSky(atmo.sky.material as THREE.ShaderMaterial); // 倒影里不画太阳硬边圆盘（同主场景）

// 名字标签
const labels = new THREE.Group();
scene.add(labels);
const label = (text: string, x: number, y: number, z: number) => {
  const c = document.createElement('canvas'), gg = c.getContext('2d')!;
  gg.font = '600 44px "PingFang SC", "Hiragino Sans GB", sans-serif';
  c.width = Math.ceil(gg.measureText(text).width) + 28; c.height = 64;
  gg.font = '600 44px "PingFang SC", "Hiragino Sans GB", sans-serif';
  gg.fillStyle = 'rgba(20,22,24,.72)'; gg.fillRect(0, 0, c.width, c.height);
  gg.fillStyle = '#f4efe2'; gg.textBaseline = 'middle'; gg.fillText(text, 14, 33);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false }));
  s.scale.set((c.width / 64) * 3, 3, 1); s.position.set(x, y, z); s.renderOrder = 10;
  labels.add(s);
};
const HC = D.huxin.center, RC = D.ruangong.center;
label('湖心亭层楼', HC[0], 17, HC[1] + 2);
label('敞堂', HC[0], 9, HC[1] - 13);
label('水轩', HC[0], 7, HC[1] - 38);
label('画廊', HC[0] - 11, 6, HC[1] - 5);
label('碑亭', HC[0] + 12, 8, HC[1] - 2);
label('龙王庙', HC[0] + 13, 8, HC[1] - 17);
label('南门石牌坊', HC[0], 8, HC[1] + 30);
label('码头', HC[0], 4, HC[1] + 40);
label('阮公墩', RC[0], 9, RC[1]);
labels.visible = query.get('labels') !== '0';
water.hideInReflection.push(labels); // 名字牌不进倒影

const center = new THREE.Vector3(-830, 0, 1370);
const sun = new THREE.DirectionalLight(0xfff1dc, 10.5);
sun.position.copy(center).addScaledVector(atmo.sunDir, 800);
sun.target.position.copy(center);
sun.castShadow = true;
sun.shadow.mapSize.set(8192, 8192);
Object.assign(sun.shadow.camera, { left: -260, right: 260, top: 260, bottom: -260, near: 200, far: 1600 });
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(0x000000, 0x9a967f, 14));
scene.traverse((o) => {
  if (!(o instanceof THREE.Mesh)) return;
  const m = o.material;
  if (m instanceof THREE.MeshStandardMaterial && m.userData.envScale !== undefined && !m.envMap) { m.envMap = scene.environment; m.envMapIntensity = scene.environmentIntensity * m.userData.envScale; m.needsUpdate = true; }
});

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const VIEWS: Record<string, [THREE.Vector3, THREE.Vector3]> = {
  photo: [V(-1130, 3, 1520), V(-830, 5, 1370)], // 二我轩 1908–10 Ar01-025：西南湖上往东北，左阮公墩、右湖心亭
  bird: [V(-560, 90, 1520), V(-760, 0, 1380)],
  top: [V(-830, 380, 1370.01), V(-830, 0, 1370)],
  huxin: [V(-640, 22, 1460), V(-692, 6, 1390)],
  gate: [V(-695, 3, 1450), V(-692, 4, 1410)],
  tower: [V(-676, 7, 1436), V(-692, 8, 1392)], // 层楼近看（南面湖上）
  ruan: [V(-940, 8, 1420), V(-978, 2, 1350)],
};
const setCam = (p: THREE.Vector3, t: THREE.Vector3) => { camera.position.copy(p); controls.target.copy(t); camera.lookAt(t); controls.update(); };
const camArg = query.get('cam')?.split(',').map(Number);
if (camArg && camArg.length === 6 && camArg.every(Number.isFinite)) setCam(V(camArg[0], camArg[1], camArg[2]), V(camArg[3], camArg[4], camArg[5]));
else { const v = VIEWS[query.get('view') ?? 'photo'] ?? VIEWS.photo; setCam(v[0], v[1]); }
if (query.get('view') === 'top') { camera.up.set(0, 0, -1); camera.lookAt(controls.target); }
const views = document.getElementById('views')!;
for (const v of Object.keys(VIEWS)) { const a = document.createElement('a'); a.href = `?view=${v}`; a.textContent = v; views.appendChild(a); }
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
(window as unknown as { __ready: boolean }).__ready = false;
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => { controls.update(); water.update(clock.getElapsedTime()); renderer.render(scene, camera); (window as unknown as { __ready: boolean }).__ready = true; });
