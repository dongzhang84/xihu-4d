import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createAtmosphere, DEFAULT_ATMOSPHERE } from '../scene/atmosphere';
import { DEFAULT_TIME, parseLocalTime, sunPosition } from '../scene/sun';
import { createWater } from '../scene/water';
import { createXizhaosi, XZ } from '../landmarks/xizhaosi';
import { installCoplanar } from './coplanarCheck';

/**
 * 雷峰夕照寺设计稿预览页（design/xizhaosi.html，2026-12-06）：岸上平地、寺后往南升起的夕照山坡（示意，不是实测地形）、门前湖面，不进主场景。
 * ?view=photo（明信片方向：湖上往南看长白墙）| bird | top | gate | yard | back；?labels=0；?cam=x,y,z,tx,ty,tz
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

// 地面：岸上平地，后墙外 3 米起平滑升成山坡（每米升 0.45，示意夕照山北坡）
const Y = XZ.Y, hillStart = XZ.wall.z1 + 3;
const ss = (t: number) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const groundAt = (x: number, z: number) => Y + 28 * ss((z - hillStart) / 70) * (0.75 + 0.25 * Math.cos(x / 60)); // 后墙外缓缓升起、70 米外到顶约 28 米（夕照山北坡示意）
{
  const g = new THREE.PlaneGeometry(240, 160, 120, 80).rotateX(-Math.PI / 2), p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) { const z = p.getZ(i) + 76; p.setY(i, z < 1 ? Y - 0.02 - (1 - z) * 0.5 : groundAt(p.getX(i), z) - 0.02); } // 驳岸两头以外的岸：1 米往外坡进水里（原来地面边缘悬在水上，漏一道白）
  g.computeVertexNormals();
  const land = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#56603f', roughness: 1 }));
  land.position.set(0, 0, 76); land.receiveShadow = true; land.name = '地面'; scene.add(land);
}
const stone = new THREE.MeshStandardMaterial({ color: '#6c675e', roughness: 0.92 }); // 原来 #8a857b 在设计页里发白，和白墙分不开
const zx = createXizhaosi({ stone, ground: groundAt });
scene.add(zx);
installCoplanar(zx, (o) => o.name === '树' || o.parent?.name === '树');
const normals = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/waternormals.jpg`);
const water = createWater({ width: 600, depth: 400, normals, sunDir: atmo.sunDir, waterColor: new THREE.Color('#3b4a42') });
water.mesh.position.set(0, 0, -197); // 伸进岸下 3 米，岸边不漏天
scene.add(water.mesh);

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
label('山门“夕照寺”', 0, 10, XZ.gate.z); label('大殿 [推测]', 0, 13, XZ.hall.z); label('后楼 [推测]', 0, 16, XZ.back.z);
label('厢房', XZ.wings[0].x, 9, XZ.wings[0].z); label('厢房', XZ.wings[1].x, 9, XZ.wings[1].z); label('石埠头', 0, 3, -1.5);
labels.visible = query.get('labels') !== '0';

const center = new THREE.Vector3(0, 0, 20);
const sun = new THREE.DirectionalLight(0xfff1dc, 10.5);
sun.position.copy(center).addScaledVector(atmo.sunDir, 800); sun.target.position.copy(center);
sun.castShadow = true; sun.shadow.mapSize.set(8192, 8192);
Object.assign(sun.shadow.camera, { left: -80, right: 80, top: 80, bottom: -80, near: 200, far: 1600 });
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
  photo: [V(6, 2, -70), V(0, 6, 20)], // 明信片方向：湖上往南平视，长白墙、墙中段高出来的屋身、后面山坡
  bird: [V(55, 50, -45), V(0, 2, 20)],
  top: [V(0, 140, 20.01), V(0, 0, 20)],
  gate: [V(4, 2.2, -10), V(0, 4, 4)],
  yard: [V(-12, 4, 8), V(4, 4, 24)],
  back: [V(34, 14, 66), V(0, 4, 26)],
  backyard: [V(11, 3.5, 28.2), V(0, 1.8, 25)], // 大殿后门、后院甬道、后楼台阶（12-06 用户："大殿为什么没有后门"）
};
const setCam = (p: THREE.Vector3, t: THREE.Vector3) => { camera.position.copy(p); controls.target.copy(t); camera.lookAt(t); controls.update(); };
const camArg = query.get('cam')?.split(',').map(Number);
if (camArg && camArg.length === 6 && camArg.every(Number.isFinite)) setCam(V(camArg[0], camArg[1], camArg[2]), V(camArg[3], camArg[4], camArg[5]));
else { const v = VIEWS[query.get('view') ?? 'bird'] ?? VIEWS.bird; setCam(v[0], v[1]); }
if (query.get('view') === 'top') { camera.up.set(0, 0, 1); camera.lookAt(controls.target); }
const views = document.getElementById('views')!;
for (const v of Object.keys(VIEWS)) { const a = document.createElement('a'); a.href = `?view=${v}`; a.textContent = v; views.appendChild(a); }
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
(window as unknown as { __ready: boolean }).__ready = false;
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => { controls.update(); water.update(clock.getElapsedTime()); renderer.render(scene, camera); (window as unknown as { __ready: boolean }).__ready = true; });
