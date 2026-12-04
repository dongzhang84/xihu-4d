import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createAtmosphere, DEFAULT_ATMOSPHERE } from '../scene/atmosphere';
import { DEFAULT_TIME, parseLocalTime, sunPosition } from '../scene/sun';
import { buildSpeciesTree, speciesLeafTexture, bambooCulmTexture, SPECIES, type Species } from '../generators/speciesTree';
import { buildTree, SHAPES, rng } from '../generators/tree';
import { barkMaterial, createLeafMaterial, leafMaterial } from '../scene/vegetation';

/**
 * 山上五种树的样板页（design/trees.html，2026-12-03 用户："我要你建模五种树，replace 现在山上的树。不过你先建模树，在修改 3D 图之前给我 review"）。
 * 近看一排：马尾松、苦槠、枫香、樟树、毛竹各三棵（高矮不同），最后是现在山上用的树和灌木作对照；远看一片山坡：五种混种。
 * ?view=row | pine | kuzhu | sweetgum | camphor | bamboo | hill | top；?labels=0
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

const grassMat = new THREE.MeshStandardMaterial({ color: '#5d6a42', roughness: 1 });
const land = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600).rotateX(-Math.PI / 2), grassMat);
land.position.set(0, -0.02, -200); land.receiveShadow = true; scene.add(land);

const leafMats = Object.fromEntries((Object.keys(SPECIES) as Species[]).map((k) => [k, createLeafMaterial(SPECIES[k].tint, speciesLeafTexture(k))])) as Record<Species, THREE.MeshStandardMaterial>;
const culmTex = bambooCulmTexture(); culmTex.wrapS = culmTex.wrapT = THREE.RepeatWrapping;
const culmMat = new THREE.MeshStandardMaterial({ map: culmTex, roughness: 0.6, metalness: 0, userData: { envScale: 0.5 } });
const bark = barkMaterial();
const place = (kind: Species, x: number, z: number, h: number, seed: number, detail: 'high' | 'low' = 'high', rot = 0) => {
  const { trunk, leaves } = buildSpeciesTree(kind, seed, { height: h, detail });
  const g = new THREE.Group();
  g.add(new THREE.Mesh(trunk, kind === 'bamboo' ? culmMat : bark), new THREE.Mesh(leaves, leafMats[kind]));
  g.position.set(x, 0, z); g.rotation.y = rot;
  g.traverse((m) => { if (m instanceof THREE.Mesh) { m.castShadow = true; m.receiveShadow = true; } });
  scene.add(g); return g;
};

const labels = new THREE.Group(); scene.add(labels);
const label = (text: string, x: number, y: number, z: number, s = 2.6) => {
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

// ---- 近看一排：每种三棵（0.8、1.0、1.15 倍高）----
const ORDER: Species[] = ['pine', 'kuzhu', 'sweetgum', 'camphor', 'bamboo'];
const COL = 30, X0 = -2 * COL;
ORDER.forEach((kind, i) => {
  const H = SPECIES[kind].height, cx = X0 + i * COL;
  [[-9, 0.8], [0, 1.0], [9, 1.15]].forEach(([dx, f], j) => place(kind, cx + dx, (j - 1) * 3, H * f, 100 + i * 10 + j));
  label(`${SPECIES[kind].name}（${Math.round(H * 0.8)}–${Math.round(H * 1.15)} 米）`, cx, H * 1.25 + 2, 0);
});
// 对照：现在山上的树（mid 缩到 0.5–0.9）和灌木
{
  const cx = X0 + 5 * COL + 6;
  for (const [dx, sh, sc, sd] of [[-8, SHAPES.mid, 0.7, 37], [0, SHAPES.shrub, 1.2, 51], [8, SHAPES.shrub, 3, 67]] as const) {
    const { trunk, leaves } = buildTree(sh, sd);
    const g = new THREE.Group();
    if (trunk) g.add(new THREE.Mesh(trunk, bark));
    g.add(new THREE.Mesh(leaves, leafMaterial()));
    g.scale.setScalar(sc); g.position.set(cx + dx, 0, 0); scene.add(g);
  }
  label('对照：现在山上的树和灌木', cx, 12, 0);
}

// ---- 远看一片山坡：一座 300 米宽的小山，五种混种（马尾松多、山脚樟树、两片竹林）----
{
  const HX = 0, HZ = -520, R = 260, peak = 70;
  const hAt = (x: number, z: number) => { const d = Math.hypot(x - HX, (z - HZ) * 1.3) / R; return d >= 1 ? 0 : peak * (0.5 + 0.5 * Math.cos(Math.PI * d)) * (1 + 0.08 * Math.sin(x * 0.03) * Math.cos(z * 0.025)); };
  const geo = new THREE.PlaneGeometry(2 * R + 40, 2 * R + 40, 120, 120).rotateX(-Math.PI / 2);
  const pa = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pa.count; i++) pa.setY(i, hAt(pa.getX(i) + HX, pa.getZ(i) + HZ));
  geo.computeVertexNormals();
  const hill = new THREE.Mesh(geo, grassMat); hill.position.set(HX, 0, HZ); hill.receiveShadow = true; scene.add(hill);
  const r = rng(2026);
  const variants = new Map<string, { trunk: THREE.BufferGeometry; leaves: THREE.BufferGeometry }>();
  const get = (kind: Species, v: number) => { const key = kind + v; if (!variants.has(key)) variants.set(key, buildSpeciesTree(kind, 500 + v * 31 + kind.length, { detail: 'low' })); return variants.get(key)!; };
  const lists: Record<Species, THREE.Matrix4[]> = { pine: [], kuzhu: [], sweetgum: [], camphor: [], bamboo: [] };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  for (let x = HX - R; x < HX + R; x += 9) for (let z = HZ - R; z < HZ + R; z += 9) {
    const px = x + r() * 9, pz = z + r() * 9, y = hAt(px, pz);
    if (y < 1) continue;
    const u = r(), low = y < peak * 0.25, grove = Math.hypot(px - (HX - 90), pz - (HZ + 120)) < 35 || Math.hypot(px - (HX + 110), pz - (HZ + 90)) < 28;
    let kind: Species | null = null;
    if (grove) kind = u < 0.8 ? 'bamboo' : null;
    else if (u < 0.22) kind = 'pine';
    else if (u < 0.3) kind = 'kuzhu';
    else if (u < 0.34) kind = 'sweetgum';
    else if (low && u < 0.4) kind = 'camphor';
    if (!kind) continue;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * Math.PI * 2); s.setScalar(0.75 + r() * 0.5);
    lists[kind].push(m4.clone().compose(new THREE.Vector3(px, y - 0.3, pz), q, s));
  }
  for (const kind of ORDER) {
    const L = lists[kind], per = Math.ceil(L.length / 3);
    for (let v = 0; v < 3; v++) {
      const part = L.slice(v * per, (v + 1) * per); if (!part.length) continue;
      const { trunk, leaves } = get(kind, v);
      for (const [gm, mat] of [[trunk, kind === 'bamboo' ? culmMat : bark], [leaves, leafMats[kind]]] as const) {
        const im = new THREE.InstancedMesh(gm, mat, part.length);
        part.forEach((m, i) => im.setMatrixAt(i, m)); im.castShadow = true; im.receiveShadow = true; scene.add(im);
      }
    }
  }
  label('山坡：五种混种（远看）', HX, peak + 30, HZ);
}
labels.visible = query.get('labels') !== '0';

const center = new THREE.Vector3(0, 0, -150);
const sun = new THREE.DirectionalLight(0xfff1dc, 10.5);
sun.position.copy(center).addScaledVector(atmo.sunDir, 1200); sun.target.position.copy(center);
sun.castShadow = true; sun.shadow.mapSize.set(8192, 8192);
Object.assign(sun.shadow.camera, { left: -420, right: 420, top: 420, bottom: -420, near: 200, far: 2600 });
sun.shadow.camera.updateProjectionMatrix(); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.05;
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(0x000000, 0x9a967f, 14));
scene.traverse((o) => {
  if (!(o instanceof THREE.Mesh)) return;
  const m = o.material;
  if (m instanceof THREE.MeshStandardMaterial && m.userData.envScale !== undefined && !m.envMap) { m.envMap = scene.environment; m.envMapIntensity = scene.environmentIntensity * m.userData.envScale; m.needsUpdate = true; }
});
const Vv = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const colView = (i: number): [THREE.Vector3, THREE.Vector3] => { const cx = X0 + i * COL, H = SPECIES[ORDER[i]].height; return [Vv(cx + 6, H * 0.45, 26), Vv(cx, H * 0.5, 0)]; };
const VIEWS: Record<string, [THREE.Vector3, THREE.Vector3]> = {
  row: [Vv(20, 14, 95), Vv(10, 7, 0)],
  pine: colView(0), kuzhu: colView(1), sweetgum: colView(2), camphor: colView(3), bamboo: colView(4),
  hill: [Vv(60, 40, -60), Vv(0, 30, -520)],
  top: [Vv(0, 600, -519.99), Vv(0, 0, -520)],
};
const setCam = (p: THREE.Vector3, t: THREE.Vector3) => { camera.position.copy(p); controls.target.copy(t); camera.lookAt(t); controls.update(); };
const camArg = query.get('cam')?.split(',').map(Number);
if (camArg && camArg.length === 6 && camArg.every(Number.isFinite)) setCam(Vv(camArg[0], camArg[1], camArg[2]), Vv(camArg[3], camArg[4], camArg[5]));
else { const v = VIEWS[query.get('view') ?? 'row'] ?? VIEWS.row; setCam(v[0], v[1]); }
const views = document.getElementById('views')!;
for (const v of Object.keys(VIEWS)) { const a = document.createElement('a'); a.href = `?view=${v}`; a.textContent = v; views.appendChild(a); }
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
(window as unknown as { __ready: boolean }).__ready = false;
renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); (window as unknown as { __ready: boolean }).__ready = true; });
