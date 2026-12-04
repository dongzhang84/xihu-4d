import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createAtmosphere, DEFAULT_ATMOSPHERE } from '../scene/atmosphere';
import { DEFAULT_TIME, parseLocalTime, sunPosition } from '../scene/sun';
import { createWater } from '../scene/water';
import { createArchBridge, headingToRotationY, type ArchBridgeParams } from '../generators/archBridge';
import { createQuyuan, type QuyuanData } from '../landmarks/quyuan';
import quyuan from '../../data/features/quyuan.json';
import sudi from '../../data/features/sudi.json';

/**
 * 曲院风荷设计稿预览页（design/quyuan.html，2026-12-03）：平地 + 岳湖水面（和西湖同一套水）+ 跨虹桥（苏堤同一套桥参数）做参照，不进主场景。
 * ?view=photo（二我轩 1911 的方向）| bird | top | pavilion | shore；?labels=0；?cam=x,y,z,tx,ty,tz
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

const D = quyuan as unknown as QuyuanData;
const LAND = 1.0; // 岸上地面比湖面高 1 米
// 岸线以北是地，以南是水：地面用岸线做一块多边形
const shore = D.shore.line;
const landShape = new THREE.Shape([new THREE.Vector2(-2100, -600), new THREE.Vector2(-1300, -600), new THREE.Vector2(-1300, -shore[shore.length - 1][1]), ...[...shore].reverse().map(([x, z]) => new THREE.Vector2(x, -z)), new THREE.Vector2(-2100, -shore[0][1])]);
const land = new THREE.Mesh(new THREE.ShapeGeometry(landShape).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#56603f' /* 草地（预览页没有地形贴图） */, roughness: 1 }));
land.position.y = LAND;
land.receiveShadow = true;
scene.add(land);
const stone = new THREE.MeshStandardMaterial({ color: '#8a857b', roughness: 0.92 });
scene.add(createQuyuan(D, { groundAt: () => LAND, stone }));

// 跨虹桥：苏堤同一套桥参数（主场景里已有，这里做参照）；苏堤北头一段堤
const bp = (sudi as unknown as { states: { params: { bridge: ArchBridgeParams } }[] }).states[0].params.bridge;
const br = createArchBridge({ ...bp, profile: 'arc' }, { wall: stone, deck: stone, ring: stone }, 25);
br.position.set(-1515.2, 0, 903.8);
br.rotation.y = headingToRotationY(165.1);
scene.add(br);

// 岳湖：和西湖同一套水
const normals = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/waternormals.jpg`);
const water = createWater({ width: 1200, depth: 900, normals, sunDir: atmo.sunDir, waterColor: new THREE.Color('#3b4a42') });
water.mesh.position.set(-1600, 0, 1200);
scene.add(water.mesh);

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
label('曲院风荷御碑亭', D.stelePavilion.x, 9, D.stelePavilion.z);
label('跨虹桥', -1515, 12, 904);
label('岳湖', -1650, 4, 960);
for (const b of D.buildings) label(b.name, b.x, 12, b.z);
label('临水白色矮栏', -1760, 4, 899);
labels.visible = query.get('labels') !== '0';

const center = new THREE.Vector3(-1700, 0, 900);
const sun = new THREE.DirectionalLight(0xfff1dc, 10.5);
sun.position.copy(center).addScaledVector(atmo.sunDir, 800);
sun.target.position.copy(center);
sun.castShadow = true;
sun.shadow.mapSize.set(8192, 8192);
Object.assign(sun.shadow.camera, { left: -250, right: 250, top: 250, bottom: -250, near: 200, far: 1600 });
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
  photo: [V(-1765, 2.5, 1060), V(-1650, 6, 885)], // 二我轩 1911：岳湖西南岸往东北
  bird: [V(-1840, 90, 1080), V(-1680, 0, 890)],
  top: [V(-1700, 420, 900.01), V(-1700, 0, 900)],
  pavilion: [V(-1540, 4, 912), V(-1552, 3, 886)],
  shore: [V(-1700, 3, 940), V(-1760, 4, 885)],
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
