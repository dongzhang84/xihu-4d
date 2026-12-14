import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createAtmosphere, DEFAULT_ATMOSPHERE } from '../scene/atmosphere';
import { DEFAULT_TIME, parseLocalTime, sunPosition } from '../scene/sun';
import { createWater } from '../scene/water';
import { createXiaoyoutian, XYT } from '../landmarks/xiaoyoutian';
import { installCoplanar } from './coplanarCheck';

/**
 * 小有天园设计稿预览页（design/xiaoyoutian.html，2026-12-14），不进主场景。
 * 地面：主地图这一块的地形高度（2026-12-14 从主地图 __xihu.heightAt 每 20 米取一点，世界 x −560…−340、z 3180…3480），双线性插值。
 * ?view=photo（照 Ar01-017：门前石板路上往南看门屋）| bird | top | gate | ruins | hill | terrace；?labels=0；?cam=x,y,z,tx,ty,tz
 */
const H: number[][] = [
  [-2.5, -2.5, -0.0, 2.4, 3.4, 4.2, 4.5, 1.7, -1.8, -0.1, -2.1, 3.3],
  [-2.5, -1.6, 2.1, 3.7, 4.7, 5.1, 4.9, 4.6, 2.8, 2.7, -2.0, 2.7],
  [0.0, 2.0, 3.6, 4.9, 5.4, 5.5, 5.2, 4.9, 4.8, 4.3, 3.8, 4.0],
  [2.7, 3.9, 5.1, 5.7, 5.7, 5.6, 5.3, 5.0, 5.1, 5.4, 5.5, 5.8],
  [4.2, 5.2, 5.8, 6.1, 6.5, 6.6, 6.4, 5.8, 5.7, 6.3, 6.9, 7.4],
  [5.1, 5.7, 6.3, 7.0, 7.6, 7.8, 7.3, 6.6, 6.1, 6.5, 7.0, 7.5],
  [5.4, 5.7, 6.6, 7.6, 8.2, 8.0, 7.6, 6.9, 6.6, 6.9, 7.5, 8.2],
  [5.6, 5.4, 5.9, 6.7, 7.1, 6.9, 6.8, 6.8, 7.2, 7.6, 8.4, 9.2],
  [5.6, 5.4, 5.4, 5.5, 5.9, 6.2, 6.5, 7.3, 8.3, 9.0, 9.5, 10.3],
  [5.7, 6.1, 5.7, 4.7, 5.7, 6.8, 7.4, 8.7, 10.5, 11.7, 12.1, 12.2],
  [6.1, 6.9, 6.1, 5.2, 6.3, 7.8, 8.7, 9.9, 12.0, 14.2, 15.3, 15.3],
  [6.4, 7.1, 6.5, 6.3, 7.8, 9.3, 10.0, 10.4, 11.9, 14.7, 17.4, 18.7],
  [6.4, 6.9, 6.9, 7.9, 9.9, 11.3, 11.0, 10.5, 11.1, 13.9, 18.5, 22.8],
  [7.5, 7.7, 8.2, 9.7, 11.4, 12.2, 12.4, 12.4, 12.3, 14.3, 19.5, 26.0],
  [9.7, 10.0, 10.5, 11.5, 11.9, 12.6, 14.1, 15.2, 15.3, 17.0, 22.7, 30.4],
  [11.9, 12.9, 13.0, 12.8, 12.5, 13.5, 15.7, 17.7, 18.8, 22.0, 29.3, 38.4],
];
const [OX, OZ] = XYT.origin;
const ground = (x: number, z: number) => {
  const gx = Math.max(0, Math.min(10.999, (OX + x + 560) / 20)), gz = Math.max(0, Math.min(14.999, (OZ + z - 3180) / 20));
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
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.5, 60000);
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
  s.scale.set((c.width / 64) * 2.4, 2.4, 1); s.position.set(x, y, z); s.renderOrder = 10; labels.add(s);
};

const xyt = createXiaoyoutian({ ground, label, foundation: query.has('foundation') });
scene.add(xyt);
installCoplanar(xyt, (o) => o.name === '树' || o.name === '毛竹' || o.name === '荒园地面');
// 地面：池里压到池底（水面下 1 米）
const pond = xyt.userData.pond as { ring: [number, number][]; y: number };
const inPond = (x: number, z: number) => { let c = false; const r = pond.ring; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, zi] = r[i], [xj, zj] = r[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };
{
  const g = new THREE.PlaneGeometry(220, 290, 220, 290).rotateX(-Math.PI / 2), p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) + 30, z = p.getZ(i) + 115; p.setY(i, inPond(x, z) ? pond.y - 1 : ground(x, z) - 0.03); }
  g.computeVertexNormals();
  const land = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#56603f', roughness: 1 }));
  land.position.set(30, 0, 115); land.receiveShadow = true; land.name = '地面'; scene.add(land);
}
const normals = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/waternormals.jpg`);
const water = createWater({ width: 400, depth: 200, normals, sunDir: atmo.sunDir, waterColor: new THREE.Color('#3b4a42') });
water.mesh.position.set(-40, 0, -110); // 北边西湖（湖面 y = 0）
scene.add(water.mesh);
labels.visible = query.get('labels') !== '0';

const center = new THREE.Vector3(30, 8, 90);
const sun = new THREE.DirectionalLight(0xfff1dc, 10.5);
sun.position.copy(center).addScaledVector(atmo.sunDir, 800); sun.target.position.copy(center);
sun.castShadow = true; sun.shadow.mapSize.set(8192, 8192);
Object.assign(sun.shadow.camera, { left: -150, right: 150, top: 150, bottom: -150, near: 200, far: 1600 });
sun.shadow.camera.updateProjectionMatrix(); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(0x000000, 0x9a967f, 14));
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const VIEWS: Record<string, [THREE.Vector3, THREE.Vector3]> = {
  photo: [V(-6, 6.8, -11), V(0, 6.5, 4)], // 照 Ar01-017：门前石板路上偏西一点往南看门屋，右边茅草墙和竹林
  bird: [V(-70, 75, -60), V(30, 5, 90)],
  top: [V(30, 260, 100.01), V(30, 0, 100)],
  gate: [V(14, 9, -14), V(0, 6, 6)],
  ruins: [V(26, 15, 8), V(2, 5, 50)],
  hill: [V(10, 30, 120), V(74, 14, 175)],
  terrace: [V(70, 17, 156), V(76, 16, 177)],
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
renderer.setAnimationLoop(() => { controls.update(); water.update(clock.getElapsedTime()); renderer.render(scene, camera); (window as unknown as { __ready: boolean }).__ready = true; });
