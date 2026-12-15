import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createAtmosphere, DEFAULT_ATMOSPHERE } from '../scene/atmosphere';
import { DEFAULT_TIME, parseLocalTime, sunPosition } from '../scene/sun';
import { createWater } from '../scene/water';
import { createJiaoshi, JS } from '../landmarks/jiaoshi';
import { installCoplanar } from './coplanarCheck';

/**
 * 蕉石鸣琴设计稿预览页（design/jiaoshi.html，2026-12-14），不进主场景。
 * 地面：主地图这一块的地形高度（2026-12-14 从主地图 __xihu.heightAt 每 5 米取一点，世界 x −1570…−1430、z 2090…2230），双线性插值。
 * ?view=photo（照 1911 二我轩：坡下往西南看立石和老树）| bird | top | steps | bed | rocks | side | pavilion | octagon；?labels=0；?cam=x,y,z,tx,ty,tz
 */
const H: number[][] = [
  [21.2,19.9,18.6,17.3,16.0,14.9,13.7,12.7,11.8,10.8,10.2,9.6,9.0,8.6,8.1,7.6,7.1,6.5,5.7,5.0,3.5,2.1,0.6,-0.9,-2.5,-2.5,-2.5,-2.5,-2.5],
  [22.1,20.8,19.5,18.2,16.9,15.8,14.7,13.6,12.7,11.7,11.0,10.4,9.8,9.3,8.8,8.3,7.8,7.1,6.4,5.7,4.4,3.2,1.5,-0.5,-2.5,-2.5,-2.5,-2.5,-2.5],
  [22.9,21.6,20.4,19.1,17.9,16.7,15.6,14.5,13.6,12.6,11.9,11.2,10.5,10.0,9.4,8.9,8.4,7.8,7.1,6.4,5.3,4.2,2.5,-0.0,-2.5,-2.5,-2.5,-2.5,-2.5],
  [23.1,22.0,20.8,19.6,18.4,17.2,16.1,15.0,14.1,13.1,12.3,11.6,10.9,10.3,9.7,9.1,8.6,8.0,7.3,6.7,5.6,4.6,2.8,0.4,-2.1,-2.2,-2.4,-2.5,-2.5],
  [23.4,22.3,21.1,20.0,18.9,17.7,16.6,15.5,14.6,13.6,12.8,12.0,11.3,10.6,10.0,9.4,8.8,8.2,7.6,7.0,5.9,4.9,3.2,0.8,-1.6,-2.0,-2.3,-2.5,-2.5],
  [23.5,22.4,21.3,20.2,19.1,18.0,16.9,15.9,14.8,13.8,13.0,12.2,11.4,10.7,10.0,9.4,8.8,8.2,7.6,7.1,6.1,5.1,3.6,1.5,-0.6,-1.3,-2.1,-2.4,-2.5],
  [23.4,22.4,21.3,20.2,19.2,18.1,17.0,16.0,14.9,13.9,13.0,12.1,11.3,10.6,9.9,9.3,8.7,8.1,7.5,7.0,6.0,5.1,3.9,2.4,1.0,-0.3,-1.6,-2.3,-2.4],
  [23.3,22.3,21.3,20.2,19.2,18.2,17.1,16.1,15.0,13.9,13.0,12.1,11.2,10.5,9.7,9.1,8.5,7.9,7.4,6.9,6.0,5.1,4.2,3.4,2.6,0.7,-1.2,-2.2,-2.3],
  [23.2,22.2,21.2,20.1,19.1,18.0,17.0,15.9,14.8,13.7,12.7,11.8,10.9,10.1,9.3,8.7,8.1,7.6,7.1,6.6,5.9,5.2,4.4,3.7,3.0,1.4,-0.2,-1.3,-1.9],
  [23.0,22.0,21.1,20.0,19.0,17.9,16.8,15.7,14.6,13.5,12.5,11.5,10.5,9.7,8.9,8.3,7.7,7.2,6.8,6.3,5.8,5.3,4.7,4.0,3.4,2.1,0.9,-0.3,-1.4],
  [22.8,21.8,20.8,19.8,18.8,17.7,16.6,15.5,14.3,13.2,12.1,11.1,10.1,9.3,8.4,7.8,7.2,6.7,6.4,6.0,5.6,5.2,4.7,4.2,3.7,2.7,1.7,0.6,-0.6],
  [22.5,21.5,20.5,19.5,18.5,17.4,16.3,15.1,13.9,12.7,11.7,10.6,9.6,8.7,7.9,7.3,6.7,6.2,5.9,5.5,5.2,4.9,4.6,4.2,3.8,3.2,2.5,1.6,0.6],
  [22.3,21.2,20.2,19.2,18.2,17.1,16.0,14.8,13.5,12.3,11.2,10.1,9.1,8.2,7.3,6.7,6.2,5.7,5.4,5.1,4.9,4.7,4.5,4.2,4.0,3.6,3.3,2.6,1.7],
  [21.9,20.9,19.8,18.8,17.8,16.7,15.6,14.4,13.1,11.9,10.8,9.6,8.6,7.7,6.9,6.3,5.7,5.3,5.0,4.7,4.6,4.5,4.4,4.3,4.2,3.9,3.6,3.0,2.3],
  [21.5,20.5,19.5,18.5,17.5,16.3,15.2,14.0,12.7,11.5,10.3,9.2,8.2,7.3,6.4,5.9,5.3,4.9,4.6,4.4,4.3,4.3,4.3,4.3,4.3,4.1,3.9,3.4,2.8],
  [21.1,20.1,19.1,18.1,17.1,15.9,14.8,13.6,12.4,11.1,10.0,8.8,7.8,6.9,6.1,5.5,5.0,4.6,4.3,4.1,4.1,4.1,4.2,4.3,4.4,4.3,4.1,3.8,3.2],
  [20.6,19.6,18.7,17.7,16.7,15.6,14.4,13.2,12.0,10.8,9.6,8.5,7.5,6.6,5.8,5.2,4.7,4.3,4.1,3.8,3.9,4.0,4.1,4.3,4.5,4.4,4.3,4.0,3.4],
  [20.1,19.2,18.2,17.3,16.3,15.2,14.1,12.9,11.6,10.4,9.3,8.2,7.2,6.3,5.5,5.0,4.5,4.1,3.8,3.6,3.7,3.8,4.0,4.3,4.6,4.6,4.5,4.2,3.7],
  [19.5,18.5,17.6,16.7,15.7,14.7,13.6,12.5,11.3,10.1,9.0,8.0,7.0,6.2,5.4,4.9,4.4,4.0,3.8,3.6,3.7,3.9,4.1,4.4,4.7,4.7,4.7,4.4,3.9],
  [18.8,17.9,17.0,16.1,15.2,14.2,13.1,12.0,10.9,9.8,8.8,7.8,6.9,6.1,5.3,4.8,4.3,4.0,3.8,3.6,3.8,3.9,4.2,4.5,4.8,4.9,4.9,4.6,4.1],
  [18.0,17.1,16.3,15.4,14.6,13.6,12.6,11.6,10.5,9.5,8.5,7.6,6.7,6.0,5.2,4.8,4.4,4.1,3.9,3.7,3.8,4.0,4.2,4.6,5.0,5.0,5.1,4.8,4.3],
  [17.1,16.3,15.5,14.7,13.9,13.0,12.1,11.2,10.2,9.2,8.3,7.4,6.6,5.9,5.3,4.9,4.5,4.2,4.0,3.8,4.0,4.1,4.4,4.8,5.1,5.2,5.3,5.0,4.5],
  [16.2,15.5,14.7,14.0,13.3,12.5,11.6,10.7,9.8,8.9,8.1,7.2,6.5,5.9,5.3,4.9,4.6,4.3,4.2,4.0,4.1,4.2,4.5,4.9,5.3,5.4,5.5,5.3,4.8],
  [15.2,14.6,13.9,13.3,12.6,11.9,11.1,10.3,9.5,8.6,7.9,7.1,6.5,5.9,5.4,5.1,4.8,4.5,4.4,4.2,4.4,4.5,4.6,4.8,5.0,5.1,5.1,4.9,4.5],
  [14.3,13.7,13.1,12.5,11.9,11.3,10.6,9.9,9.1,8.3,7.7,7.0,6.4,5.9,5.5,5.2,4.9,4.7,4.6,4.5,4.6,4.7,4.8,4.8,4.7,4.8,4.8,4.6,4.3],
  [13.5,13.0,12.4,11.9,11.4,10.7,10.1,9.5,8.8,8.1,7.5,6.9,6.4,5.9,5.5,5.2,5.0,4.8,4.7,4.6,4.7,4.8,4.7,4.4,4.1,3.9,3.6,3.3,3.0],
  [12.8,12.3,11.9,11.4,10.9,10.3,9.7,9.2,8.6,8.0,7.4,6.8,6.3,6.0,5.6,5.2,4.9,4.7,4.6,4.6,4.6,4.7,4.4,3.8,3.2,2.4,1.6,1.0,0.7],
  [12.2,11.7,11.3,10.8,10.4,9.9,9.4,8.8,8.3,7.8,7.3,6.8,6.3,6.0,5.6,5.2,4.8,4.6,4.6,4.6,4.6,4.6,4.1,3.2,2.2,0.9,-0.4,-1.2,-1.7],
  [11.6,11.2,10.8,10.4,10.0,9.5,9.0,8.6,8.1,7.7,6.9,6.1,5.6,5.4,5.2,4.8,4.5,3.8,2.9,1.9,1.9,1.9,1.7,1.3,0.9,0.7,0.4,-0.2,-1.1]
];
const [OX, OZ] = JS.origin;
const ground = (x: number, z: number) => {
  const gx = Math.max(0, Math.min(27.999, (OX + x + 1570) / 5)), gz = Math.max(0, Math.min(27.999, (OZ + z - 2090) / 5));
  const i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j;
  return (H[j][i] * (1 - fx) + H[j][i + 1] * fx) * (1 - fz) + (H[j + 1][i] * (1 - fx) + H[j + 1][i + 1] * fx) * fz;
};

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
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.3, 60000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI / 2 - 0.02;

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
  s.scale.set((c.width / 64) * 1.6, 1.6, 1); s.position.set(x, y, z); s.renderOrder = 10; labels.add(s);
};

const js = createJiaoshi({ ground, label, foundation: query.has('foundation') });
scene.add(js);
// 同主地图 main.ts：带 userData.envScale 的材质自带环境贴图、天光按比例降
js.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m?.userData.envScale !== undefined) { m.envMap = scene.environment; m.envMapIntensity = scene.environmentIntensity * m.userData.envScale; } });
installCoplanar(js, (o) => o.name === '荒坡地面' || o.name === '藤' || o.name === '老树叶');
{
  const g = new THREE.PlaneGeometry(140, 140, 140, 140).rotateX(-Math.PI / 2), p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, Math.max(-2.5, ground(x, z)) - 0.03); }
  g.computeVertexNormals();
  const land = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#56603f', roughness: 1 }));
  land.receiveShadow = true; land.name = '地面'; scene.add(land);
}
const normals = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/waternormals.jpg`);
const water = createWater({ width: 300, depth: 300, normals, sunDir: atmo.sunDir, waterColor: new THREE.Color('#3b4a42') });
water.mesh.position.set(160, 0, 0); // 东边西里湖（湖面 y = 0）
scene.add(water.mesh);
labels.visible = query.get('labels') !== '0';

const center = new THREE.Vector3(0, 6, 0);
const sun = new THREE.DirectionalLight(0xfff1dc, 10.5);
sun.position.copy(center).addScaledVector(atmo.sunDir, 600); sun.target.position.copy(center);
sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -50, right: 50, top: 50, bottom: -50, near: 100, far: 1200 });
sun.shadow.camera.updateProjectionMatrix(); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(0x000000, 0x9a967f, 14));
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const VIEWS: Record<string, [THREE.Vector3, THREE.Vector3]> = {
  photo: [V(9, 7.2, -9), V(-3, 7.5, 2)], // 照 1911 二我轩：坡下灌木丛里往西南看，右边蕉屏，几棵截干高树
  bird: [V(30, 28, -32), V(-3, 4, 1)],
  top: [V(0, 80, 0.01), V(0, 0, 0)],
  steps: [V(14, 6.5, -4), V(-16, 9, -9)],
  bed: [V(-4, 8, -5), V(-4, 6, 2)],
  rocks: [V(5, 9.5, -6), V(-3, 6, 2.5)],
  side: [V(-9, 8.5, -2), V(-2.5, 8, 0.5)], // 侧面看蕉屏和藤帘贴不贴石面
  pavilion: [V(32, 10, -10), V(14, 5, 2)],
  octagon: [V(-16, 20, -24), V(-31, 13, -14)],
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
