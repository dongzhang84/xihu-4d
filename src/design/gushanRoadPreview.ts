import * as THREE from 'three';
import { previewGroundMaterial, addGroundAttributes } from './previewGround';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createAtmosphere, DEFAULT_ATMOSPHERE } from '../scene/atmosphere';
import { DEFAULT_TIME, parseLocalTime, sunPosition } from '../scene/sun';
import { createWater } from '../scene/water';
import { fetchTerrainData } from '../scene/terrain';
import { createYueFoundation, yueFrame, yueGround, yueMaterials, type YueData } from '../landmarks/yuewang';
import { createGushanPark, greyPaving, stoneSteps, type GushanParkData } from '../landmarks/gushanPark';
import { createYulou, stoneRetainingWalls, yulouRocks, type YulouData } from '../landmarks/yulou';
import { prebuildTaihu } from '../generators/taihuStone';
import { createFanghe } from '../landmarks/fanghe';
import { gushanRoadModel } from '../landmarks/gushanRoad';
import { createArchBridge, headingToRotationY } from '../generators/archBridge';
import xilingqiao from '../../data/features/xilingqiao.json';
import { createCauseway } from '../scene/causeway';
import { loadTiled } from '../scene/textures';
import parkData from '../../data/features/gushanpark.json';
import yulouData from '../../data/features/yulou.json';
import roadData from '../../data/features/gushanroad.json';

/**
 * 孤山路设计稿（design/gushanroad.html，2026-12-04，约 1915）：环孤山一圈的石板游步道。独立页面，不进主地图。
 * 考据 docs/research/孤山路.md，线位 data/features/gushanroad.json（今天 OSM 的孤山路、孤山后山路，世界坐标）。
 * 已经进主地图的俞楼、孤山公园、放鹤亭一起摆上，看路怎么从门前经过。
 * 路面高度：经过这几处整平过的地方，取它们的地面；其余地方取地形的下包络再顺一顺（孤山地形数据含树冠，不能贴着原地形走）。路两边 4 米内地形接回。
 * ?view=bird | top | xiling | yulou | park | north | east；?labels=0|1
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
scene.fog = new THREE.FogExp2(atmo.fogColor, 0.0004);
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

// ---- 路（共用 gushanRoad.ts）----
const baidiAll = ((await (await fetch(`${import.meta.env.BASE_URL}data/geo.json`)).json()) as { baidi: [number, number][] }).baidi;
const RM = gushanRoadModel(H, baidiAll), ground = RM.ground, FG = RM.FG;
const PD = parkData as unknown as YueData & GushanParkData, YD = yulouData as unknown as YueData & YulouData;
const sites = [PD, YD].map((D) => { const F = yueFrame(D); return { D, F, G: yueGround(D, (u, v) => H(...F.toWorld(u, v))) }; });
const XP = xilingqiao.placement, xq = xilingqiao.states[0].params;
const bdTail = baidiAll.filter((p) => p[0] < -400), BD_TOP = 0.8;
const unit = (a: number[], b: number[]) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; };
const bdDir = unit(bdTail[bdTail.length - 2], bdTail[bdTail.length - 1]), bdB = bdTail[bdTail.length - 1];
const bdTip: [number, number] = [bdB[0] + bdDir[0] * 8, bdB[1] + bdDir[1] * 8];

// ---- 地形：x −1320…−500、z 520…1000，1 米一格 ----
const X0 = -1320, X1 = -500, Z0 = 520, Z1 = 1000;
{
  const g = new THREE.PlaneGeometry(X1 - X0, Z1 - Z0, X1 - X0, Z1 - Z0).rotateX(-Math.PI / 2);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let k = 0; k < pos.count; k++) { const x = pos.getX(k) + (X0 + X1) / 2, z = pos.getZ(k) + (Z0 + Z1) / 2; pos.setXYZ(k, x, ground(x, z), z); }
  g.computeVertexNormals(); addGroundAttributes(g);
  const land = new THREE.Mesh(g, await previewGroundMaterial()); land.receiveShadow = true; land.name = '地形'; scene.add(land);
}

scene.add(RM.meshes());

// ---- 景点：孤山公园、俞楼、放鹤亭 ----
{
  await prebuildTaihu(yulouRocks(YD));
  for (const s of sites) {
    const mats = yueMaterials(), site = new THREE.Group();
    site.position.set(s.D.frame.x, 0, s.D.frame.z); site.rotation.y = s.F.rotY;
    const found = createYueFoundation(s.D, mats, s.G); stoneRetainingWalls(found);
    if (s.D === PD) { greyPaving(mats, found); stoneSteps(found); site.add(found, createGushanPark(PD, mats, s.G)); }
    else site.add(found, createYulou(YD, mats, s.G));
    scene.add(site);
  }
  scene.add(createFanghe({ groundAt: ground, top: FG.top, padY: FG.padY }));
  // 西泠桥（同主地图：浅灰花岗石拱桥，尺寸 data/features/xilingqiao.json）+ 东南头 6 米落地石板
  const L = new THREE.TextureLoader(), base = import.meta.env.BASE_URL;
  const wt = L.load(`${base}textures/stone/wall.jpg`), dt = L.load(`${base}textures/stone/deck.jpg`);
  for (const t of [wt, dt]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; }
  const sm = (map: THREE.Texture, c: string) => new THREE.MeshStandardMaterial({ map, color: c, roughness: 0.92, userData: { envScale: 0.25 } });
  const xb = createArchBridge({ ...(xq as unknown as Parameters<typeof createArchBridge>[0]), profile: 'arc' }, { wall: sm(wt, '#e8e6e0'), deck: sm(dt, '#bdbab4'), ring: sm(wt, '#efece6') }, 9);
  xb.position.set(XP.x, 0, XP.z); xb.rotation.y = headingToRotationY(XP.heading); xb.name = '西泠桥'; scene.add(xb);
}

if (query.has('debug')) for (const [x, z] of RM.debugPoints) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 12), new THREE.MeshBasicMaterial({ color: 'red' })); m.position.set(x, 6, z); scene.add(m); } // 桥头标记
{ // 白堤西段（主地图同款）
  const [grass, dirt, dirtNormal, worn, revetment, revetmentNormal, slab] = await Promise.all([
    loadTiled('textures/ground/grass.jpg', 1), loadTiled('textures/ground/path.jpg', 1), loadTiled('textures/ground/path_nor.jpg', 1, false), loadTiled('textures/ground/path_worn.jpg', 1),
    loadTiled('textures/ground/revetment.jpg', 2.5), loadTiled('textures/ground/revetment_nor.jpg', 2.5, false), loadTiled('textures/stone/deck.jpg', 2.5)]);
  const cw = createCauseway({ tex: { grass, dirt, dirtNormal, worn, revetment, revetmentNormal, slab }, line: [...bdTail, bdTip], topWidth: 8, bottomWidth: 12, height: BD_TOP, gaps: [] });
  cw.name = '白堤'; scene.add(cw);
}
// 湖（y = 0）
const normals = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/waternormals.jpg`);
const water = createWater({ width: 1400, depth: 1000, normals, sunDir: atmo.sunDir, waterColor: new THREE.Color('#3b4a42') });
water.mesh.position.set((X0 + X1) / 2, 0, (Z0 + Z1) / 2); scene.add(water.mesh);

// 标签：屏幕上固定大小
const labels = new THREE.Group(); scene.add(labels);
for (const [text, x, z] of roadData.labels as unknown as [string, number, number][]) {
  const c = document.createElement('canvas'), gg = c.getContext('2d')!;
  gg.font = '600 44px "PingFang SC", "Hiragino Sans GB", sans-serif'; c.width = Math.ceil(gg.measureText(text).width) + 28; c.height = 64;
  gg.font = '600 44px "PingFang SC", "Hiragino Sans GB", sans-serif'; gg.fillStyle = 'rgba(20,22,24,.72)'; gg.fillRect(0, 0, c.width, c.height);
  gg.fillStyle = '#f4efe2'; gg.textBaseline = 'middle'; gg.fillText(text, 14, 33);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, sizeAttenuation: false }));
  s.scale.set((c.width / 64) * 0.035, 0.035, 1); s.position.set(x, ground(x, z) + 14, z); s.renderOrder = 10; labels.add(s);
}
labels.visible = query.get('labels') === '1' || (query.get('labels') !== '0' && ['bird', 'top', null].includes(query.get('view')) && !query.get('cam'));

const center = new THREE.Vector3(-900, 5, 760);
const sun = new THREE.DirectionalLight(0xfff1dc, 10.5);
sun.position.copy(center).addScaledVector(atmo.sunDir, 1200); sun.target.position.copy(center);
sun.castShadow = true; sun.shadow.mapSize.set(8192, 8192);
Object.assign(sun.shadow.camera, { left: -450, right: 450, top: 450, bottom: -450, near: 300, far: 2400 });
sun.shadow.camera.updateProjectionMatrix(); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05;
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(0x000000, 0x9a967f, 14), new THREE.AmbientLight(0x5a5244, 1.2));
scene.traverse((o) => {
  if (!(o instanceof THREE.Mesh)) return;
  if (o !== water.mesh && !o.name.startsWith('地形')) o.castShadow = true;
  if (o !== water.mesh) o.receiveShadow = true;
  const m = o.material;
  if (m instanceof THREE.MeshStandardMaterial && m.userData.envScale !== undefined && !m.envMap) { m.envMap = scene.environment; m.envMapIntensity = scene.environmentIntensity * m.userData.envScale; m.needsUpdate = true; }
});

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const VIEWS: Record<string, [THREE.Vector3, THREE.Vector3]> = {
  bird: [V(-760, 330, 1180), V(-900, 0, 760)], // 南边湖上高处看整个孤山
  top: [V(-900, 700, 760.01), V(-900, 0, 760)],
  xiling: [V(-1262, 12, 800), V(-1240, 3, 870)], // 西泠桥南头，看南段往南转弯
  yulou: [V(-1230, 6, 952), V(-1180, 3, 935)], // 俞楼门前的路
  park: [V(-960, 5, 965), V(-900, 2.5, 945)], // 孤山公园门前的路和牌坊
  north: [V(-880, 8, 540), V(-800, 3, 562)], // 北岸小径到放鹤亭亭前
  east: [V(-600, 10, 640), V(-660, 3, 600)], // 孤山东北角小径往白堤
};
const setCam = (p: THREE.Vector3, t: THREE.Vector3) => { camera.position.copy(p); controls.target.copy(t); camera.lookAt(t); controls.update(); };
const camArg = query.get('cam')?.split(',').map(Number);
if (camArg && camArg.length === 6 && camArg.every(Number.isFinite)) setCam(V(camArg[0], camArg[1], camArg[2]), V(camArg[3], camArg[4], camArg[5]));
else { const v = VIEWS[query.get('view') ?? 'bird'] ?? VIEWS.bird; setCam(v[0], v[1]); }
if (query.get('view') === 'top') { camera.up.set(0, 0, -1); camera.lookAt(controls.target); } // 北在上
const views = document.getElementById('views')!;
for (const v of Object.keys(VIEWS)) { const a = document.createElement('a'); a.href = `?view=${v}`; a.textContent = v; views.appendChild(a); }
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
(window as unknown as { __ready: boolean }).__ready = false;
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => { controls.update(); water.update(clock.getElapsedTime()); renderer.render(scene, camera); (window as unknown as { __ready: boolean }).__ready = true; });
