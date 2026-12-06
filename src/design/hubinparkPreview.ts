import * as THREE from 'three';
import { previewGroundMaterial, addGroundAttributes } from './previewGround';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createAtmosphere, DEFAULT_ATMOSPHERE } from '../scene/atmosphere';
import { DEFAULT_TIME, parseLocalTime, sunPosition } from '../scene/sun';
import { fetchTerrainData } from '../scene/terrain';
import { createHubinPark, hubinLines, HUBIN } from '../landmarks/hubinPark';
import { createWater } from '../scene/water';
import { createGableHouse } from '../generators/gableHouse';
import { pavedRibbon } from '../generators/paving';

/**
 * 湖滨公园设计稿（design/hubinpark.html，2026-12-05，约 1915）。独立页面，不进主地图。
 * 世界坐标（x 东 z 南）；湖面 y = 0。
 * ?view=bird | top（北在上）| photo（照 Turner 照片：园里往西北看，远处保俶塔）| jetty（三埠码头）| lake（湖上往东看）| walk（临湖步道上）；?labels=0|1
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
const H = (x: number, z: number) => {
  const fi = (x - meta.x0) / meta.cell, fj = (z - meta.z0) / meta.cell, i = Math.floor(fi), j = Math.floor(fj), u = fi - i, w = fj - j;
  const at = (ii: number, jj: number) => raw[jj * meta.nx + ii] * meta.unit;
  return at(i, j) * (1 - u) * (1 - w) + at(i + 1, j) * u * (1 - w) + at(i, j + 1) * (1 - u) * w + at(i + 1, j + 1) * u * w;
};
const ground = H;
const landH = (x: number, z: number) => { const h = H(x, z); return h < 0.6 ? h - 1.6 : h; }; // 设计页地面：岸边水里那一溜压到水下（主图由湖岸平滑处理）

const P = { x: 900, z: 480 }, X0 = 560, X1 = 1260, Z0 = 60, Z1 = 960;
{
  const g = new THREE.PlaneGeometry(X1 - X0, Z1 - Z0, (X1 - X0) / 2, (Z1 - Z0) / 2).rotateX(-Math.PI / 2); // 2 米一格
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let k = 0; k < pos.count; k++) { const x = pos.getX(k) + (X0 + X1) / 2, z = pos.getZ(k) + (Z0 + Z1) / 2; pos.setXYZ(k, x, landH(x, z), z); }
  g.computeVertexNormals(); addGroundAttributes(g);
  const land = new THREE.Mesh(g, await previewGroundMaterial()); land.receiveShadow = true; land.name = '地形'; scene.add(land);
}
scene.add(createHubinPark(ground, H));
// 设计页才画的背景（主地图里城已经有）：湖滨路（碎石马路，宽 10 米）、路东新市场——零星几栋新房、空地、工棚（Turner 照片：1915 前后新市场还在铺路盖房，地块到 1920 才卖完）
{
  const R = HUBIN.road.map(([x, z]) => [x + 0, z] as [number, number]);
  const dense: [number, number][] = []; for (let i = 0; i + 1 < R.length; i++) for (let t = 0; t < 1; t += 0.1) dense.push([R[i][0] + (R[i + 1][0] - R[i][0]) * t, R[i][1] + (R[i + 1][1] - R[i][1]) * t]); dense.push(R[R.length - 1]);
  const roadTex = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}textures/ground/path.jpg`); roadTex.colorSpace = THREE.SRGBColorSpace; roadTex.wrapS = roadTex.wrapT = THREE.RepeatWrapping; roadTex.repeat.set(0.3, 0.3);
  const rib = pavedRibbon(dense, 10, (x, z) => Math.max(H(x, z), 1.0), 0.12, 0);
  scene.add(Object.assign(new THREE.Mesh(rib.surface, new THREE.MeshStandardMaterial({ map: roadTex, color: '#b8b2a6', roughness: 1 })), { name: '湖滨路', receiveShadow: true }));
  let sd = 5; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 26; k++) { // 新房（两层、白墙黑瓦，零零星星）+ 工棚（矮、无窗）
    const i = 1 + Math.floor(r() * (dense.length - 3)), [ax, az] = dense[i], [bx, bz] = dense[i + 1], L = Math.hypot(bx - ax, bz - az), nx = (bz - az) / L, nz = -(bx - ax) / L; // 朝城（东）
    const off = 14 + r() * 70, x = ax + nx * off, z = az + nz * off, shed = r() < 0.35;
    const h = createGableHouse(shed ? { width: 8 + r() * 4, depth: 4, wallHeight: 2.4, roofHeight: 1.0, front: 'wall', back: 'wall', wallColor: '#8f8475' } : { width: 9 + r() * 6, depth: 7, wallHeight: 6.2, roofHeight: 2.4, front: 'row', doors: 2, back: 'wall', wallColor: r() < 0.5 ? '#8c8578' : '#7d7466' }); // 工棚灰褐板墙；新房灰白、旧一点（纯白像玩具）
    h.position.set(x, H(x, z), z); h.rotation.y = Math.atan2(-nx, -nz); scene.add(h); // 正面朝湖滨路
  }
}
const normals = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/waternormals.jpg`);
const water = createWater({ width: 1600, depth: 1600, normals, sunDir: atmo.sunDir, waterColor: new THREE.Color('#3b4a42') });
water.mesh.position.set(400, 0, 500); scene.add(water.mesh);


const labels = new THREE.Group(); scene.add(labels);
const label = (text: string, x: number, y: number, z: number) => {
  const c = document.createElement('canvas'), gg = c.getContext('2d')!;
  gg.font = '600 44px "PingFang SC", "Hiragino Sans GB", sans-serif'; c.width = Math.ceil(gg.measureText(text).width) + 28; c.height = 64;
  gg.font = '600 44px "PingFang SC", "Hiragino Sans GB", sans-serif'; gg.fillStyle = 'rgba(20,22,24,.72)'; gg.fillRect(0, 0, c.width, c.height);
  gg.fillStyle = '#f4efe2'; gg.textBaseline = 'middle'; gg.fillText(text, 14, 33);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false }));
  s.scale.set((c.width / 64) * 1.6, 1.6, 1); s.position.set(x, y, z); s.renderOrder = 10; labels.add(s);
};
{ const L = hubinLines(H), at = (z: number) => L.east[Math.max(0, Math.min(L.east.length - 1, Math.round((z - HUBIN.z0) / 3)))];
  for (const st of HUBIN.streets) { const [x, z] = at(st.z); label(st.name + '口', x + 6, 9, z); }
  for (const [t, z] of [['五公园', 255], ['四公园', 420], ['三公园', 570], ['二公园', 705], ['一公园', 815]] as const) { const [x, zz] = at(z); label(t, x - 15, 6, zz); }
  for (const j of HUBIN.jetties) { const [x, z] = at(j.z); label('码头', x - 30, 5, z); } }
labels.visible = query.get('labels') === '1' || (query.get('labels') !== '0' && ['bird', 'top', null].includes(query.get('view')) && !query.get('cam'));

const center = new THREE.Vector3(P.x, 1, P.z);
const sun = new THREE.DirectionalLight(0xfff1dc, 10.5);
sun.position.copy(center).addScaledVector(atmo.sunDir, 800); sun.target.position.copy(center);
sun.castShadow = true; sun.shadow.mapSize.set(8192, 8192);
Object.assign(sun.shadow.camera, { left: -450, right: 450, top: 450, bottom: -450, near: 200, far: 1600 });
sun.shadow.camera.updateProjectionMatrix(); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(0x000000, 0x9a967f, 14), new THREE.AmbientLight(0x5a5244, 1.2));
scene.traverse((o) => {
  if (!(o instanceof THREE.Mesh)) return;
  const m = o.material;
  if (m instanceof THREE.MeshStandardMaterial && m.userData.envScale !== undefined && !m.envMap) { m.envMap = scene.environment; m.envMapIntensity = scene.environmentIntensity * m.userData.envScale; m.needsUpdate = true; }
});

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const LN = hubinLines(H), idx = (z: number) => Math.max(0, Math.min(LN.east.length - 1, Math.round((z - HUBIN.z0) / 3)));
const onShore = (z: number, d: number, up: number): THREE.Vector3 => { const i = idx(z), [sx, sz] = LN.shore[i], [nx, nz] = LN.nrm[i]; return V(sx + nx * d, up, sz + nz * d); }; // d > 0 往湖里，< 0 往园里
const VIEWS: Record<string, [THREE.Vector3, THREE.Vector3]> = {
  bird: [onShore(620, 110, 60), onShore(470, -15, 0)],
  top: [V(880, 700, 480.01), V(880, 0, 480)],
  photo: [onShore(690, -22, 3), onShore(560, -6, 1.5)], // 照 Turner 照片：园里往西北看（湖在左手）
  jetty: [onShore(395, 14, 3.2), onShore(420, 0, 0.8)],
  lake: [onShore(470, 70, 5), onShore(470, -10, 2)],
  walk: [onShore(600, -1.6, 2.7), onShore(480, -1.6, 2)],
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
renderer.setAnimationLoop(() => { controls.update(); const t = clock.getElapsedTime(); atmo.update(t); water.update(t); renderer.render(scene, camera); (window as unknown as { __ready: boolean }).__ready = true; });
