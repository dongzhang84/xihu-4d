import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createAtmosphere, DEFAULT_ATMOSPHERE } from '../scene/atmosphere';
import { DEFAULT_TIME, parseLocalTime, sunPosition } from '../scene/sun';
import { createWater } from '../scene/water';
import { buildSpeciesTree, speciesLeafTexture, bambooCulmTexture, speciesBillboardGeometry, type Species } from '../generators/speciesTree';
import { buildTree, SHAPES, rng } from '../generators/tree';
import { barkMaterial, createLeafMaterial, leafMaterial, billboardTreeMaterial } from '../scene/vegetation';
import { plantHills, valueNoise, hillCover, type Placement, type PlantResult } from '../scene/hillPlanting';

/**
 * 山上种树效果图（design/hills.html，2026-12-04 用户："你先不要画在 3D 里，帮我画效果图建模，我来 review"）。
 * 同一座假山做两份并排：A 现在的种法（均匀撒，含现在的灌木）、B 照老照片（地面是深浅斑驳的灌丛毯子、上坡草坡、山脊露岩，
 * 树只在山脚山坳成团，山脊零星孤松）。后面 4–5 公里一道远山：A 一棵棵贴片，B 粗画（只画地面明暗，不种树）。湖在前面。
 * ?view=lake | a | b | close | far；?labels=0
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

// ---- 假山：主脊在后面，几道支脊伸向湖，中间是山坳；湖边一条平地 ----
const W = 1400, D = 900;
const hLocal = (lx: number, lz: number) => {
  const ridge = 200 * Math.exp(-(((lz - 600) / 300) ** 2)) * (0.62 + 0.38 * (0.5 + 0.5 * Math.sin(lx / 190 + 1.1)) * (0.6 + 0.4 * Math.cos(lx / 97)));
  const spurs = 0.62 + 0.38 * Math.cos(lx / 115) * Math.exp(-(((lz - 330) / 320) ** 2)); // 支脊和山坳
  const shore = Math.min(1, Math.max(0, (lz - 40) / 160));
  return (ridge * spurs + 16 * (valueNoise(lx / 140, lz / 140, 3) - 0.3)) * shore + 1.5;
};
// 面朝 +z（湖上看山）时 +x 在左手：A 放 +x 一侧才在画面左边
const RANGES = [{ key: 'A', x0: 100, mode: 'uniform' as const, label: 'A 现在：均匀撒' }, { key: 'B', x0: -1500, mode: 'photo' as const, label: 'B 照老照片：灌丛毯子 + 山脚成团的林子' }];
const grassMat = new THREE.MeshStandardMaterial({ color: '#7d8656', roughness: 1 });
const heightAt = (x: number, z: number) => {
  for (const R of RANGES) if (x >= R.x0 && x <= R.x0 + W && z >= 0 && z <= D) return hLocal(x - R.x0, z);
  return 1.5;
};
// 照老照片的地面颜色：草坡（浅）、灌丛（深、斑驳）、裸岩（灰）；按 hillCover
const GRASS = new THREE.Color('#9da36a'), SCRUB = new THREE.Color('#2f3a1c'), SCRUB2 = new THREE.Color('#46522a'), ROCK = new THREE.Color('#a8a396');
const coverColor = (h: (x: number, z: number) => number, lx: number, lz: number, peak: number, out: THREE.Color) => {
  const y = h(lx, lz), R = 40, ar = (h(lx + R, lz) + h(lx - R, lz) + h(lx, lz + R) + h(lx, lz - R)) / 4, vl = Math.max(-1, Math.min(1, (ar - y) / 10));
  const sl = Math.hypot(h(lx + 4, lz) - h(lx - 4, lz), h(lx, lz + 4) - h(lx, lz - 4)) / 8;
  const c = hillCover(lx, lz, y, vl, sl, peak);
  out.copy(GRASS).lerp(SCRUB.clone().lerp(SCRUB2, c.mottle), c.scrub).lerp(ROCK, c.rock * 0.85);
  return out;
};
const vcMat = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 1 });
for (const R of RANGES) {
  const g = new THREE.PlaneGeometry(W, D, 280, 180).rotateX(-Math.PI / 2);
  const pa = g.getAttribute('position') as THREE.BufferAttribute, cols: number[] = [], c = new THREE.Color();
  for (let i = 0; i < pa.count; i++) {
    const lx = pa.getX(i) + W / 2, lz = pa.getZ(i) + D / 2; pa.setY(i, hLocal(lx, lz));
    if (R.mode === 'photo') { coverColor(hLocal, lx, lz, 200, c); cols.push(c.r, c.g, c.b); }
  }
  if (cols.length) g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, R.mode === 'photo' ? vcMat : grassMat); m.position.set(R.x0 + W / 2, 0, D / 2); m.receiveShadow = true; scene.add(m);
}
{ const g = new THREE.PlaneGeometry(14000, 7000).rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, grassMat); m.position.set(0, 1.4, 3500); m.receiveShadow = true; scene.add(m); } // 湖岸以后一整块平地（两座山之间、后面）
const normals = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/waternormals.jpg`);
const water = createWater({ width: 9000, depth: 3000, normals, sunDir: atmo.sunDir, waterColor: new THREE.Color('#3b4a42') });
water.mesh.position.set(0, 0, -1500); scene.add(water.mesh);

// ---- 种树 ----
const leafMats = Object.fromEntries((['pine', 'kuzhu', 'sweetgum', 'camphor', 'bamboo'] as Species[]).map((k) => [k, createLeafMaterial(0xffffff, speciesLeafTexture(k))])) as Record<Species, THREE.MeshStandardMaterial>;
const culmTex = bambooCulmTexture(); culmTex.wrapS = culmTex.wrapT = THREE.RepeatWrapping;
const culmMat = new THREE.MeshStandardMaterial({ map: culmTex, roughness: 0.6, metalness: 0 });
const bark = barkMaterial(), shrubLeaf = leafMaterial();
const geoCache = new Map<string, { trunk: THREE.BufferGeometry | null; leaves: THREE.BufferGeometry }>();
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3(), col = new THREE.Color();
const inst = (geo: THREE.BufferGeometry, mat: THREE.Material, items: Placement[], tint: (p: Placement) => THREE.Color | null, shadow = true, rotate = true) => {
  if (!items.length) return;
  const im = new THREE.InstancedMesh(geo, mat, items.length);
  items.forEach((p, i) => { q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotate ? p.rot : 0); sc.setScalar(p.scale); im.setMatrixAt(i, m4.compose(pos.set(p.x, p.y, p.z), q, sc)); const c = tint(p); if (c) im.setColorAt(i, c); });
  im.castShadow = shadow; im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im);
};
const rr = rng(7);
const counts: Record<string, string> = {};
const plantRange = (res: PlantResult) => {
  (Object.keys(res.species) as Species[]).forEach((k, ki) => {
    const L = res.species[k];
    for (let v = 0; v < 3; v++) {
      const part = L.filter((_, i) => i % 3 === v), key = k + v;
      if (!geoCache.has(key)) geoCache.set(key, buildSpeciesTree(k, 3000 + ki * 97 + v * 13, { detail: 'low' }));
      const g = geoCache.get(key)!;
      inst(g.leaves, leafMats[k], part, () => col.setHSL(0.25, 0.1, 0.86 + rr() * 0.14));
      if (g.trunk) inst(g.trunk, k === 'bamboo' ? culmMat : bark, part, () => null);
    }
  });
  for (let v = 0; v < 3; v++) {
    const key = 'shrub' + v;
    if (!geoCache.has(key)) geoCache.set(key, buildTree(SHAPES.shrub, 51 + v * 101, 'low'));
    inst(geoCache.get(key)!.leaves, shrubLeaf, res.shrubs.filter((_, i) => i % 3 === v), () => new THREE.Color().setHSL(0.14 + rr() * 0.06, 0.2 + rr() * 0.15, 0.55 + rr() * 0.2));
  }
};
for (const R of RANGES) {
  const res = plantHills({ x0: R.x0, x1: R.x0 + W, z0: 0, z1: D, heightAt, rng: rng(R.key === 'A' ? 11 : 12), mode: R.mode, peak: 200 });
  plantRange(res);
  const n = Object.values(res.species).reduce((a, L) => a + L.length, 0);
  counts[R.key] = `树 ${n} 棵（${Object.entries(res.species).map(([k, L]) => `${k} ${L.length}`).join('、')}），灌木 ${res.shrubs.length}`;
}
// ---- 远山（4–5 公里）：树影贴片；A 半边一样深，B 半边越远越淡 ----
{
  const hFar = (x: number, z: number) => 230 * Math.exp(-(((z - 4600) / 450) ** 2)) * (0.55 + 0.45 * (0.5 + 0.5 * Math.sin(x / 420)) * (0.7 + 0.3 * Math.cos(x / 180)));
  for (const half of [-1, 1]) { // A 半边（+x）草绿一色 + 贴片；B 半边（−x）粗画：地面颜色画大块明暗，不种树
    const g = new THREE.PlaneGeometry(4500, 1800, 200, 80).rotateX(-Math.PI / 2);
    const pa = g.getAttribute('position') as THREE.BufferAttribute, cols: number[] = [], c = new THREE.Color();
    for (let i = 0; i < pa.count; i++) {
      const wx = pa.getX(i) + half * 2250, wz = pa.getZ(i) + 4600; pa.setY(i, hFar(wx, wz));
      if (half < 0) { coverColor(hFar, wx, wz, 230, c); cols.push(c.r, c.g, c.b); }
    }
    if (cols.length) g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, half < 0 ? vcMat : grassMat); m.position.set(half * 2250, 0, 4600); scene.add(m);
  }
  const haze = new THREE.Color('#c3cdd2');
  for (const half of [1]) { // 只有 A 半边种贴片
    const res = plantHills({ x0: half < 0 ? -4500 : 0, x1: half < 0 ? 0 : 4500, z0: 3800, z1: 5400, step: 22, heightAt: hFar, rng: rng(half < 0 ? 21 : 22), mode: half > 0 ? 'uniform' : 'cluster', peak: 230 });
    (Object.keys(res.species) as Species[]).forEach((k) => inst(speciesBillboardGeometry(k), billboardTreeMaterial(k), res.species[k], (p) => {
      const c = new THREE.Color(1.45, 1.45, 1.45);
      if (half < 0) c.lerp(haze.clone().multiplyScalar(1.6), Math.min(0.7, Math.max(0, (p.z - 3500) / 2500))); // B：越远越淡
      return c;
    }, false, false));
  }
}

const labels = new THREE.Group(); scene.add(labels);
const label = (text: string, x: number, y: number, z: number, s = 22) => {
  const c = document.createElement('canvas'), gg = c.getContext('2d')!;
  gg.font = '600 44px "PingFang SC", "Hiragino Sans GB", sans-serif';
  c.width = Math.ceil(gg.measureText(text).width) + 28; c.height = 64;
  gg.font = '600 44px "PingFang SC", "Hiragino Sans GB", sans-serif';
  gg.fillStyle = 'rgba(20,22,24,.72)'; gg.fillRect(0, 0, c.width, c.height);
  gg.fillStyle = '#f4efe2'; gg.textBaseline = 'middle'; gg.fillText(text, 14, 33);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false }));
  sp.scale.set((c.width / 64) * s, s, 1); sp.position.set(x, y, z); sp.renderOrder = 10; labels.add(sp);
};
for (const R of RANGES) label(R.label, R.x0 + W / 2, 290, 400);
labels.visible = query.get('labels') !== '0';
document.getElementById('hud')!.textContent += ` · A：${counts.A} · B：${counts.B}`;
console.info('[hills]', JSON.stringify(counts));

const center = new THREE.Vector3(0, 0, 450);
const sun = new THREE.DirectionalLight(0xfff1dc, 10.5);
sun.position.copy(center).addScaledVector(atmo.sunDir, 2500); sun.target.position.copy(center);
sun.castShadow = true; sun.shadow.mapSize.set(8192, 8192);
Object.assign(sun.shadow.camera, { left: -1700, right: 1700, top: 1700, bottom: -1700, near: 500, far: 5000 });
sun.shadow.camera.updateProjectionMatrix(); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.1;
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(0x000000, 0x9a967f, 14));
scene.traverse((o) => {
  if (!(o instanceof THREE.Mesh)) return;
  const m = o.material;
  if (m instanceof THREE.MeshStandardMaterial && m.userData.envScale !== undefined && !m.envMap) { m.envMap = scene.environment; m.envMapIntensity = scene.environmentIntensity * m.userData.envScale; m.needsUpdate = true; }
});
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const VIEWS: Record<string, [THREE.Vector3, THREE.Vector3]> = {
  lake: [V(0, 4, -1150), V(0, 110, 500)], // 湖上平看两座山（约 1.2–1.5 公里，同湖上看宝石山）
  a: [V(800, 4, -700), V(800, 100, 500)],
  b: [V(-800, 4, -700), V(-800, 100, 500)],
  close: [V(-800, 40, -150), V(-800, 60, 500)],
  far: [V(0, 260, 300), V(0, 150, 4600)], // 越过两座山看远山（左 A 右 B）
};
const setCam = (p: THREE.Vector3, t: THREE.Vector3) => { camera.position.copy(p); controls.target.copy(t); camera.lookAt(t); controls.update(); };
const camArg = query.get('cam')?.split(',').map(Number);
if (camArg && camArg.length === 6 && camArg.every(Number.isFinite)) setCam(V(camArg[0], camArg[1], camArg[2]), V(camArg[3], camArg[4], camArg[5]));
else { const v = VIEWS[query.get('view') ?? 'lake'] ?? VIEWS.lake; setCam(v[0], v[1]); }
const views = document.getElementById('views')!;
for (const v of Object.keys(VIEWS)) { const a = document.createElement('a'); a.href = `?view=${v}`; a.textContent = v; views.appendChild(a); }
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
(window as unknown as { __ready: boolean }).__ready = false;
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => { controls.update(); water.update(clock.getElapsedTime()); renderer.render(scene, camera); (window as unknown as { __ready: boolean }).__ready = true; });
