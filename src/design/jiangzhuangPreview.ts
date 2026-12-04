import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createAtmosphere, DEFAULT_ATMOSPHERE } from '../scene/atmosphere';
import { DEFAULT_TIME, parseLocalTime, sunPosition } from '../scene/sun';
import { createWater, setReflectionSky } from '../scene/water';
import { createJiangzhuang, jiangSplat, type JiangData } from '../landmarks/jiangzhuang';
import { createSplatMaterial } from '../scene/terrain';
import { loadTiled } from '../scene/textures';
import { createFlatBridge } from '../generators/flatBridge';
import { prebuildTaihu } from '../generators/taihuStone';
import jiang from '../../data/features/jiangzhuang.json';
import huagang from '../../data/features/huagang.json';

/**
 * 蒋庄（1915 年叫小万柳堂）设计稿预览页（design/jiangzhuang.html，2026-12-04，用户："开始建模，不要加入 3D 大图"）。
 * 一块按主场景岸线描的平地（地面 1.6 米），东边定香桥水道、南边小南湖，用和西湖同一套水；定香桥按 huagang.json 的位置。
 * ?view=lake（小南湖上往北看）| bird | top | main | moon | bridge | ting；?labels=0；?cam=x,y,z,tx,ty,tz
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

const stone = new THREE.MeshStandardMaterial({ color: '#6e6a62', roughness: 0.95 }); // 8a857b 在太阳下发白
const GY = 1.6;
// 岸线（主场景 heightAt 每 4 米取样描的，2026-12-04）：北边、西边接花港 / 高庄的陆地
const shore: [number, number][] = [[-1010, 2975], [-904, 2975], [-902, 2995], [-900.5, 3012], [-901.5, 3020], [-903, 3026], [-906, 3036], [-909, 3046], [-914, 3055], [-921, 3062], [-930, 3066.5], [-978, 3067.5], [-995, 3070], [-1010, 3074]];
const inside = (x: number, z: number) => { let c = false; for (let i = 0, j = shore.length - 1; i < shore.length; j = i++) if ((shore[i][1] > z) !== (shore[j][1] > z) && x < ((shore[j][0] - shore[i][0]) * (z - shore[i][1])) / (shore[j][1] - shore[i][1]) + shore[i][0]) c = !c; return c; };
const groundAt = (x: number, z: number) => (inside(x, z) ? GY : 0);
{ // 平地 + 一圈土坡入水
  const grass = new THREE.MeshStandardMaterial({ color: '#4d5a30', roughness: 1 }), mud = new THREE.MeshStandardMaterial({ color: '#3a3022', roughness: 1, side: THREE.DoubleSide });
  const sh = new THREE.Shape(shore.map(([x, z]) => new THREE.Vector2(x, -z)));
  void sh; void grass;
  // 地面：1 米格子，和主场景同一套草地 / 泥地贴图，按 jiangSplat 铺（12-04 用户："地有点假"）
  const [tg, tf, tr, tm] = await Promise.all(['grass', 'forest', 'rock', 'mud'].map((k) => loadTiled(`textures/ground/${k}.jpg`, 1)));
  const splatOf = jiangSplat(jiang as unknown as JiangData);
  const X0 = -1010, X1 = -895, Z0 = 2975, Z1 = 3075, nx = X1 - X0, nz = Z1 - Z0;
  const gpos: number[] = [], col: number[] = [], spl: number[] = [], idx: number[] = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = X0 + i, z = Z0 + j; gpos.push(x, GY, z); const sp = splatOf(x, z), v = (0.9 + 0.1 * Math.sin(x * 0.53 + z * 0.29)) * (1 - 0.45 * sp[3]) * (1 - 0.25 * sp[1]); col.push(v, v * 0.97, v * 0.93); spl.push(...sp); /* 泥压暗（泥贴图偏浅，混进草里看不出来） */ }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c2 = a + nx + 1, d2 = c2 + 1; if (inside(X0 + i + 0.5, Z0 + j + 0.5)) idx.push(a, c2, b, b, c2, d2); }
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gpos, 3)); gg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); gg.setAttribute('splat', new THREE.Float32BufferAttribute(spl, 4)); gg.setIndex(idx); gg.computeVertexNormals();
  const top = new THREE.Mesh(gg, createSplatMaterial({ grass: tg, forest: tf, rock: tr, mud: tm })); top.receiveShadow = true; scene.add(top);
  const pos: number[] = []; let A = 0; for (let i = 0; i < shore.length; i++) { const a = shore[i], b = shore[(i + 1) % shore.length]; A += a[0] * b[1] - b[0] * a[1]; }
  const sg = A > 0 ? 1 : -1;
  const off = (i: number, d: number): [number, number] => { const a = shore[(i - 1 + shore.length) % shore.length], b = shore[(i + 1) % shore.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [shore[i][0] + (sg * (b[1] - a[1]) / l) * d, shore[i][1] - (sg * (b[0] - a[0]) / l) * d]; };
  for (let i = 0; i < shore.length; i++) { const j = (i + 1) % shore.length, a = shore[i], b = shore[j], oa = off(i, 3), ob = off(j, 3); pos.push(a[0], GY, a[1], b[0], GY, b[1], ob[0], -1.2, ob[1], a[0], GY, a[1], ob[0], -1.2, ob[1], oa[0], -1.2, oa[1]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  const bank = new THREE.Mesh(g, mud); bank.receiveShadow = true; scene.add(bank);
}
const D = jiang as unknown as JiangData;
await prebuildTaihu(D.rocks.map(([, , h, s]) => [h, s] as [number, number]));
scene.add(createJiangzhuang(D, { stone, groundAt }));
// 定香桥（huagang.json 的位置，西头接到岸上）
{ const q = (huagang as unknown as { dingxiang: { path: [number, number][]; width: number; deckY: number } }).dingxiang;
  const path: [number, number][] = [q.path[0], [-901.2, 3015.9]];
  const br = createFlatBridge({ path, width: q.width, deckY: q.deckY, rail: 'stone', span: 3.2 }, { deck: stone, pier: stone }); scene.add(br); }

const normals = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/waternormals.jpg`);
const water = createWater({ width: 1200, depth: 900, normals, sunDir: atmo.sunDir, waterColor: new THREE.Color('#3b4a42') });
water.mesh.position.set(-940, 0, 3040);
scene.add(water.mesh);
setReflectionSky(atmo.sky.material as THREE.ShaderMaterial);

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
  s.scale.set((c.width / 64) * 1.6, 1.6, 1); s.position.set(x, y, z); s.renderOrder = 10;
  labels.add(s);
};
label('主楼（走马廊楼）', D.main.x, 16, D.main.z);
label('西楼', D.west.x, 13, D.west.z);
label('游廊', -963, 7, 3036);
for (const h of D.service) label(h.name, h.x, 7, h.z);

label('寂照亭', D.jizhao.x, 9, D.jizhao.z);
label('月洞门', D.wall.moonGate[0], 6.5, D.wall.moonGate[1]);
label('定香桥头铁门', D.ironGate.x, 6.5, D.ironGate.z);
label('定香桥', -878, 4.5, 3010);
label('南岸石栏', -950, 4.5, 3064);
label('广玉兰', -946, 11, 3053.5);
label('小南湖', -950, 2.5, 3110);
labels.visible = query.get('labels') !== '0';
water.hideInReflection.push(labels);

const center = new THREE.Vector3(-940, 0, 3035);
const sun = new THREE.DirectionalLight(0xfff1dc, 10.5);
sun.position.copy(center).addScaledVector(atmo.sunDir, 800);
sun.target.position.copy(center);
sun.castShadow = true;
sun.shadow.mapSize.set(8192, 8192);
Object.assign(sun.shadow.camera, { left: -140, right: 140, top: 140, bottom: -140, near: 200, far: 1600 });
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
  lake: [V(-930, 4, 3140), V(-945, 6, 3035)], // 小南湖上往北看：南岸石栏、庭院、主楼
  bird: [V(-870, 70, 3110), V(-945, 0, 3035)],
  top: [V(-940, 170, 3035.01), V(-940, 0, 3035)],
  main: [V(-925, 5, 3060), V(-946, 6, 3038)],
  moon: [V(-950, 3.2, 2985), V(-950, 2.6, 3000)], // 北墙外看月洞门
  bridge: [V(-872, 3, 3008), V(-905, 3, 3018)], // 定香桥上往西看铁门
  ting: [V(-885, 3, 3052), V(-905, 3, 3040)], // 水道上看寂照亭
  villa: [V(-934, 3.5, 3052), V(-946, 5, 3039)], // 主楼正面近看
  wing: [V(-958, 3, 3046), V(-972, 5, 3036)], // 西楼和游廊
  gate: [V(-908, 2.5, 3024), V(-902, 2, 3016)], // 院内看铁门
  back: [V(-945, 6, 3022), V(-966, 3, 3010)], // 院子北头：附属平房、西楼北端
};
const setCam = (p: THREE.Vector3, t: THREE.Vector3) => { camera.position.copy(p); controls.target.copy(t); camera.lookAt(t); controls.update(); };
const camArg = query.get('cam')?.split(',').map(Number);
if (camArg && camArg.length === 6 && camArg.every(Number.isFinite)) setCam(V(camArg[0], camArg[1], camArg[2]), V(camArg[3], camArg[4], camArg[5]));
else { const v = VIEWS[query.get('view') ?? 'lake'] ?? VIEWS.lake; setCam(v[0], v[1]); }
if (query.get('view') === 'top') { camera.up.set(0, 0, -1); camera.lookAt(controls.target); }
const views = document.getElementById('views')!;
for (const v of Object.keys(VIEWS)) { const a = document.createElement('a'); a.href = `?view=${v}`; a.textContent = v; views.appendChild(a); }
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
(window as unknown as { __ready: boolean }).__ready = false;
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => { controls.update(); water.update(clock.getElapsedTime()); renderer.render(scene, camera); (window as unknown as { __ready: boolean }).__ready = true; });
