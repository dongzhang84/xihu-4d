import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createAtmosphere, DEFAULT_ATMOSPHERE } from '../scene/atmosphere';
import { DEFAULT_TIME, parseLocalTime, sunPosition } from '../scene/sun';
import { createWater } from '../scene/water';
import { fetchTerrainData } from '../scene/terrain';
import { buildSpeciesTree, speciesLeafTexture, bambooCulmTexture, type Species } from '../generators/speciesTree';
import { buildTree, SHAPES, rng } from '../generators/tree';
import { createBaochuPagoda, type BaochuParams } from '../generators/brickPagoda';
import { barkMaterial, createLeafMaterial, leafMaterial } from '../scene/vegetation';
import { plantHills, valueNoise, type Placement } from '../scene/hillPlanting';
import baochuta from '../../data/features/baochuta.json';

/**
 * 宝石山上的树（效果图，design/baoshi.html；2026-12-04 用户："一点点改，先建模宝石山上的树"→"建模吧，先别加到 3D 大图上"）。
 * 用主地图的真实地形（宝石山一块）。照 1906–1919 老照片分四段（docs/research/山上的树.md）：
 * 山脚成团的大树；中下坡一层立体的低矮灌丛（夹小松、小苦槠）；上坡、山脊偏红的岩石堆、草坡、零星孤松；山顶保俶塔边一丛树。
 * ?now=1 看现在主地图的种法（对照）。?view=lake | photo1918 | ridge | top；?labels=0
 */
const query = new URLSearchParams(location.search), NOW = query.get('now') === '1';
// mode：'c' 着色为主（默认；12-04 用户：附近的山都这样一棵棵画太多）——灌丛、草坡、裸岩画在地面颜色图上，立体的只留山脚成团的树、山脊孤松、塔边一丛树、山脊大岩石；'3d' 立体灌丛版（效果图 1）
const MODE = NOW ? 'now' : (query.get('mode') ?? 'c');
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

// ---- 真实地形：宝石山一块（世界坐标同主地图）----
const PX = -351.5, PZ = -271.75; // 保俶塔（geo.json baochuta）
const BOX = { x0: PX - 800, x1: PX + 500, z0: PZ - 480, z1: PZ + 720 };
const [meta, buf] = await fetchTerrainData(import.meta.env.BASE_URL);
const raw = new Int16Array(buf);
const H = (x: number, z: number) => {
  const fi = (x - meta.x0) / meta.cell, fj = (z - meta.z0) / meta.cell, i = Math.floor(fi), j = Math.floor(fj), u = fi - i, w = fj - j;
  const at = (ii: number, jj: number) => raw[jj * meta.nx + ii] * meta.unit;
  return at(i, j) * (1 - u) * (1 - w) + at(i + 1, j) * u * (1 - w) + at(i, j + 1) * (1 - u) * w + at(i + 1, j + 1) * u * w;
};
const slopeAt = (x: number, z: number) => Math.hypot(H(x + 5, z) - H(x - 5, z), H(x, z + 5) - H(x, z - 5)) / 10;
const valleyAt = (x: number, z: number) => { const R = 30, y = H(x, z), ar = (H(x + R, z) + H(x - R, z) + H(x, z + R) + H(x, z - R)) / 4; return Math.max(-1, Math.min(1, (ar - y) / 8)); };
const PEAK = 100;
const ss = THREE.MathUtils.smoothstep;
/** 宝石山的地面覆盖（照片：中下坡大面积灌丛、上坡和山脊多岩石；通用 hillCover 只认陡坡，宝石山坡度不大，判不出岩石——第一版只出了 8 块） */
const cover = (x: number, z: number, y: number) => {
  const vl = valleyAt(x, z), sl = slopeAt(x, z), patch = valueNoise(x / 90, z / 90, 21), fine = valueNoise(x / 9, z / 9, 31);
  const rock = Math.min(1, ss(y, 45, 72) * (0.45 + 0.55 * ss(-vl, -0.05, 0.45)) * (0.6 + 0.6 * valueNoise(x / 40, z / 40, 13)) + 0.6 * ss(sl, 0.5, 0.9));
  const scrub = ss(y, 10, 20) * (1 - 0.7 * ss(y, 55, 80)) * (0.45 + 0.55 * patch + 0.3 * Math.max(0, vl)) * (1 - rock * 0.7);
  return { rock, scrub: Math.min(1, scrub * 1.25), mottle: fine, vl, sl };
};

// 地面：6.25 米一格，颜色按 hillCover（草坡浅、灌丛深而斑驳、裸岩偏红灰、湖边泥地）
const GRASS = new THREE.Color('#68733f'), SCRUB = new THREE.Color('#2b3519'), SCRUB2 = new THREE.Color('#414d26'), ROCK = new THREE.Color('#8d7464'), MUD = new THREE.Color('#857b62'), PLAIN = new THREE.Color('#7d8656');
{
  const nx = Math.round((BOX.x1 - BOX.x0) / 6.25), nz = Math.round((BOX.z1 - BOX.z0) / 6.25);
  const g = new THREE.PlaneGeometry(BOX.x1 - BOX.x0, BOX.z1 - BOX.z0, nx, nz).rotateX(-Math.PI / 2);
  g.translate((BOX.x0 + BOX.x1) / 2, 0, (BOX.z0 + BOX.z1) / 2);
  const pa = g.getAttribute('position') as THREE.BufferAttribute, cols: number[] = [], c = new THREE.Color();
  for (let i = 0; i < pa.count; i++) {
    const x = pa.getX(i), z = pa.getZ(i), y = H(x, z); pa.setY(i, y);
    if (NOW) c.copy(PLAIN);
    else {
      const cv = cover(x, z, y);
      c.copy(GRASS).lerp(SCRUB.clone().lerp(SCRUB2, cv.mottle), cv.scrub).lerp(ROCK, cv.rock * 0.75);
    }
    c.lerp(MUD, 1 - THREE.MathUtils.smoothstep(y, 0.3, 1.5));
    cols.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3)); g.computeVertexNormals();
  let mat: THREE.MeshStandardMaterial;
  if (MODE === 'c') { // 地面颜色图：1.25 米一个像素，灌丛里成丛的深浅斑点（远近都靠它出"灌丛毯子"）
    const CP = 1.25, cw = Math.round((BOX.x1 - BOX.x0) / CP), ch = Math.round((BOX.z1 - BOX.z0) / CP);
    const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
    const ctx = cv.getContext('2d')!, img = ctx.createImageData(cw, ch), d = img.data;
    const G = [124, 135, 73], S1 = [43, 53, 25], S2 = [65, 77, 38], RK = [141, 116, 100], MD = [133, 123, 98];
    const lerp3 = (a: number[], b: number[], t: number) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
      const x = BOX.x0 + (i + 0.5) * CP, z = BOX.z0 + (j + 0.5) * CP, y = H(x, z), c0 = cover(x, z, y);
      const bush = valueNoise(x / 2.2, z / 2.2, 61), clump = valueNoise(x / 7, z / 7, 62); // 一丛丛的灌木：亮的冠顶、暗的缝
      let c = lerp3(G, lerp3(S1, S2, c0.mottle), Math.min(1, c0.scrub * (0.75 + 0.5 * clump)));
      const b = 1 + c0.scrub * (bush - 0.5) * 0.55 + (1 - c0.scrub) * (valueNoise(x / 3, z / 3, 63) - 0.5) * 0.12;
      c = c.map((v) => v * b);
      c = lerp3(c, RK.map((v) => v * (0.8 + 0.35 * valueNoise(x / 4, z / 4, 64))), c0.rock * 0.8);
      c = lerp3(c, MD, 1 - THREE.MathUtils.smoothstep(y, 0.3, 1.5));
      const k = 4 * (j * cw + i); d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    mat = new THREE.MeshStandardMaterial({ map: t, roughness: 1, userData: { envScale: 0.45 } });
    console.info('[baoshi] 地面颜色图', cw, '×', ch, '约', ((cw * ch * 4 * 1.33) / 1e6).toFixed(1), 'MB 显存');
  } else mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, userData: { envScale: 0.45 } });
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true; scene.add(m); /* 天光压低：不压的话被天空环境光照成浅灰白（W01 同类） */
}
const normals = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/waternormals.jpg`);
const water = createWater({ width: 3000, depth: 3000, normals, sunDir: atmo.sunDir, waterColor: new THREE.Color('#3b4a42') });
water.mesh.position.set(PX, 0, PZ + 600); scene.add(water.mesh);
{ const pg = createBaochuPagoda(baochuta.states[0].params as BaochuParams); pg.position.set(PX, H(PX, PZ), PZ); scene.add(pg); }

// ---- 植物 ----
const leafMats = Object.fromEntries((['pine', 'kuzhu', 'sweetgum', 'camphor', 'bamboo'] as Species[]).map((k) => [k, createLeafMaterial(0xffffff, speciesLeafTexture(k))])) as Record<Species, THREE.MeshStandardMaterial>;
const culmTex = bambooCulmTexture(); culmTex.wrapS = culmTex.wrapT = THREE.RepeatWrapping;
const culmMat = new THREE.MeshStandardMaterial({ map: culmTex, roughness: 0.6 });
const bark = barkMaterial(), shrubLeaf = leafMaterial();
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3(), pv = new THREE.Vector3();
const inst = (geo: THREE.BufferGeometry, mat: THREE.Material, items: Placement[], tint?: (p: Placement, i: number) => THREE.Color, shadow = true) => {
  if (!items.length) return;
  const im = new THREE.InstancedMesh(geo, mat, items.length);
  items.forEach((p, i) => { q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.rot); sv.setScalar(p.scale); im.setMatrixAt(i, m4.compose(pv.set(p.x, p.y, p.z), q, sv)); if (tint) im.setColorAt(i, tint(p, i)); });
  im.castShadow = shadow; im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im);
};
const treeGeo = new Map<string, { trunk: THREE.BufferGeometry; leaves: THREE.BufferGeometry }>();
const plantTrees = (L: Record<Species, Placement[]>) => (Object.keys(L) as Species[]).forEach((k, ki) => {
  for (let v = 0; v < 3; v++) {
    const part = L[k].filter((_, i) => i % 3 === v), key = k + v;
    if (!treeGeo.has(key)) treeGeo.set(key, buildSpeciesTree(k, 5000 + ki * 97 + v * 13, { detail: 'low' }));
    const g = treeGeo.get(key)!, r = rng(ki * 7 + v);
    inst(g.leaves, leafMats[k], part, () => new THREE.Color().setHSL(0.25, 0.1, 0.86 + r() * 0.14));
    inst(g.trunk, k === 'bamboo' ? culmMat : bark, part);
  }
});
const shrubGeos = [0, 1, 2].map((v) => buildTree({ ...SHAPES.shrub, cards: 22, crownRadius: 1.3 }, 61 + v * 101, 'low').leaves);
const plantShrubs = (L: Placement[], tone: () => THREE.Color) => shrubGeos.forEach((g, v) => inst(g, shrubLeaf, L.filter((_, i) => i % 3 === v), () => tone()));
// 岩石：变形的二十面体，偏红灰的凝灰岩（"宝石流霞"），压扁、嵌进坡里
const rockGeos = [0, 1, 2, 3].map((s) => {
    const g = new THREE.IcosahedronGeometry(1, 2), pa = g.getAttribute('position') as THREE.BufferAttribute, rr = rng(300 + s);
    const bumps = Array.from({ length: 6 }, () => [rr() * 2 - 1, rr() * 2 - 1, rr() * 2 - 1, rr() * 0.35] as const);
    for (let i = 0; i < pa.count; i++) {
      const p = new THREE.Vector3().fromBufferAttribute(pa, i).normalize();
      let k = 1 + 0.12 * (valueNoise(p.x * 3 + s, p.z * 3 + p.y, 50) - 0.5) * 2;
      for (const [bx, by, bz, a] of bumps) k += a * Math.max(0, p.dot(new THREE.Vector3(bx, by, bz).normalize()) - 0.6);
      p.multiplyScalar(k); p.y *= 0.8; pa.setXYZ(i, p.x * (1.15 + (s % 2) * 0.25), p.y, p.z); // 第一版压到 0.55，像扁平的白石子
    }
    g.computeVertexNormals(); return mergeGeometries([g.toNonIndexed()]);
  });
const rockMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, userData: { envScale: 0.4 } }), rt = rng(88); /* 天光压低（W01 同类：没有 envScale 的材质被天光照成浅灰白） */
const plantRocks = (rocks: Placement[]) => rockGeos.forEach((g, s) => inst(g, rockMat, rocks.filter((_, i) => i % 4 === s), () => new THREE.Color().setHSL(0.05 + rt() * 0.04, 0.12 + rt() * 0.1, 0.13 + rt() * 0.08))); // 偏红的深灰褐（第一、二版在这套光照下发白、发粉）
const counts: Record<string, number> = {};

if (NOW) { // 对照：现在主地图的种法（近山 3 倍、灌木）
  const res = plantHills({ ...BOX, heightAt: H, rng: rng(5), mode: 'uniform', peak: PEAK, minY: 10 });
  plantTrees(res.species); const r = rng(9);
  plantShrubs(res.shrubs, () => new THREE.Color().setHSL(0.14 + r() * 0.06, 0.2 + r() * 0.15, 0.55 + r() * 0.2));
  counts['树'] = Object.values(res.species).reduce((a, L) => a + L.length, 0); counts['灌木'] = res.shrubs.length;
} else if (MODE === 'c') { // 着色为主：立体的只留看得出形状的
  const r = rng(2026), T: Record<Species, Placement[]> = { pine: [], kuzhu: [], sweetgum: [], camphor: [], bamboo: [] }, rocks: Placement[] = [];
  const pick = (v: number): Species => (v < 0.35 ? 'kuzhu' : v < 0.65 ? 'camphor' : v < 0.85 ? 'sweetgum' : 'pine');
  for (let x = BOX.x0; x < BOX.x1; x += 4) for (let z = BOX.z0; z < BOX.z1; z += 4) {
    const px = x + r() * 4, pz = z + r() * 4, y = H(px, pz), u = r(), v = r(), sc = r(), rot = r() * Math.PI * 2;
    if (y < 1.2) continue;
    const cv = cover(px, pz, y), dTop = Math.hypot(px - PX, pz - PZ);
    if (dTop < 14) continue;
    if (dTop < 55 && y > 40) { if (u < 0.05) T[v < 0.6 ? 'kuzhu' : 'camphor'].push({ x: px, y: y - 0.3, z: pz, scale: 0.7 + sc * 0.4, rot }); continue; } // 塔边一丛树
    if (y < 14) { if (valueNoise(px / 70, pz / 70, 5) > 0.45 && u < 0.09) T[pick(v)].push({ x: px, y: y - 0.3, z: pz, scale: 0.8 + sc * 0.45, rot }); continue; } // 山脚成团的树
    if (cv.rock > 0.45) { // 山脊：大岩石（只要大的）、孤松
      if (u < 0.05 * cv.rock * (0.3 + valueNoise(px / 22, pz / 22, 9))) rocks.push({ x: px, y: y - 0.4, z: pz, scale: 1.3 + sc * sc * 2.4, rot });
      else if (cv.vl < -0.3 && u < 0.058) T.pine.push({ x: px, y: y - 0.3, z: pz, scale: 0.6 + sc * 0.45, rot });
      continue;
    }
    if (cv.scrub > 0.35 && u < 0.004) T[v < 0.6 ? 'pine' : 'kuzhu'].push({ x: px, y: y - 0.3, z: pz, scale: 0.45 + sc * 0.35, rot }); // 灌丛里零星冒出的小树
    else if (u < 0.0015) T.pine.push({ x: px, y: y - 0.3, z: pz, scale: 0.6 + sc * 0.4, rot }); // 草坡偶尔一棵松
  }
  plantTrees(T);
  plantRocks(rocks);
  counts['树'] = Object.values(T).reduce((a, L) => a + L.length, 0); counts['岩石'] = rocks.length;
} else {
  const r = rng(2026), T: Record<Species, Placement[]> = { pine: [], kuzhu: [], sweetgum: [], camphor: [], bamboo: [] };
  const scrub: Placement[] = [], young: Record<'pine' | 'kuzhu', Placement[]> = { pine: [], kuzhu: [] }, rocks: Placement[] = [];
  const pick = (v: number): Species => (v < 0.35 ? 'kuzhu' : v < 0.65 ? 'camphor' : v < 0.85 ? 'sweetgum' : 'pine');
  for (let x = BOX.x0; x < BOX.x1; x += 4) for (let z = BOX.z0; z < BOX.z1; z += 4) {
    const px = x + r() * 4, pz = z + r() * 4, y = H(px, pz), u = r(), v = r(), sc = r(), rot = r() * Math.PI * 2;
    if (y < 1.2) continue;
    const cv = cover(px, pz, y), vl = cv.vl, dTop = Math.hypot(px - PX, pz - PZ);
    if (dTop < 14) continue; // 塔基
    if (dTop < 55 && y > 40) { if (u < 0.05) T[v < 0.6 ? 'kuzhu' : 'camphor'].push({ x: px, y: y - 0.3, z: pz, scale: 0.7 + sc * 0.4, rot }); continue; } // 山顶塔边一丛树
    if (y < 14) { // 山脚：成团的大树（斑块）
      const grove = valueNoise(px / 70, pz / 70, 5);
      if (grove > 0.45 && u < 0.09) T[pick(v)].push({ x: px, y: y - 0.3, z: pz, scale: 0.8 + sc * 0.45, rot });
      else if (u < 0.03) scrub.push({ x: px, y: y - 0.3, z: pz, scale: 0.6 + sc * 0.6, rot });
      continue;
    }
    if (cv.rock > 0.45) { // 上坡、山脊、陡处：岩石堆，夹灌木、孤松
      if (u < 0.3 * cv.rock * (0.3 + valueNoise(px / 22, pz / 22, 9))) rocks.push({ x: px, y: y - 0.3, z: pz, scale: 0.5 + sc * sc * 2.8, rot });
      else if (u < 0.3) scrub.push({ x: px, y: y - 0.3, z: pz, scale: 0.35 + sc * 0.4, rot });
      else if (vl < -0.3 && u < 0.305) T.pine.push({ x: px, y: y - 0.3, z: pz, scale: 0.6 + sc * 0.45, rot });
      continue;
    }
    if (cv.scrub > 0.35) { // 中下坡：连成片的灌丛，夹小松、小苦槠
      const dens = 0.6 * cv.scrub;
      if (u < dens) scrub.push({ x: px, y: y - 0.4, z: pz, scale: 0.7 + sc * 0.8, rot });
      else if (u < dens + 0.035) young[v < 0.55 ? 'pine' : 'kuzhu'].push({ x: px, y: y - 0.3, z: pz, scale: 0.3 + sc * 0.3, rot });
      continue;
    }
    // 草坡：零星灌木、偶尔一棵松
    if (u < 0.05) scrub.push({ x: px, y: y - 0.3, z: pz, scale: 0.4 + sc * 0.5, rot });
    else if (u < 0.053) T.pine.push({ x: px, y: y - 0.3, z: pz, scale: 0.6 + sc * 0.4, rot });
  }
  plantTrees(T);
  plantTrees({ pine: young.pine, kuzhu: young.kuzhu, sweetgum: [], camphor: [], bamboo: [] });
  const tr = rng(77);
  plantShrubs(scrub, () => new THREE.Color().setHSL(0.2 + tr() * 0.07, 0.3 + tr() * 0.15, 0.17 + tr() * 0.13)); // 灌丛：深、深浅不一（前两版太浅，像浅绿的小球）
  plantRocks(rocks);
  counts['大树'] = Object.values(T).reduce((a, L) => a + L.length, 0); counts['小树'] = young.pine.length + young.kuzhu.length; counts['灌木'] = scrub.length; counts['岩石'] = rocks.length;
}
document.getElementById('hud')!.textContent += ' · ' + Object.entries(counts).map(([k, v]) => `${k} ${v}`).join('、');
console.info('[baoshi]', MODE, JSON.stringify(counts));

const center = new THREE.Vector3(PX - 150, 0, PZ + 100);
const sun = new THREE.DirectionalLight(0xfff1dc, 10.5);
sun.position.copy(center).addScaledVector(atmo.sunDir, 1500); sun.target.position.copy(center);
sun.castShadow = true; sun.shadow.mapSize.set(8192, 8192);
Object.assign(sun.shadow.camera, { left: -800, right: 800, top: 800, bottom: -800, near: 300, far: 3000 });
sun.shadow.camera.updateProjectionMatrix(); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.08;
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(0x000000, 0x9a967f, 14));
scene.traverse((o) => {
  if (!(o instanceof THREE.Mesh)) return;
  const m = o.material;
  if (m instanceof THREE.MeshStandardMaterial && m.userData.envScale !== undefined && !m.envMap) { m.envMap = scene.environment; m.envMapIntensity = scene.environmentIntensity * m.userData.envScale; m.needsUpdate = true; }
});
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const VIEWS: Record<string, [THREE.Vector3, THREE.Vector3]> = {
  lake: [V(PX - 120, 4, PZ + 950), V(PX - 220, 45, PZ)], // 湖上看宝石山（1910 年明信片的方向）
  photo1918: [V(PX + 60, 3, PZ + 420), V(PX, 45, PZ)], // 湖边仰看保俶塔南坡（甘博 1918）
  ridge: [V(PX - 420, 110, PZ + 40), V(PX - 150, 60, PZ - 10)], // 山脊上看岩石和塔
  top: [V(PX - 150, 900, PZ + 120.01), V(PX - 150, 0, PZ + 120)],
};
const setCam = (p: THREE.Vector3, t: THREE.Vector3) => { camera.position.copy(p); controls.target.copy(t); camera.lookAt(t); controls.update(); };
const camArg = query.get('cam')?.split(',').map(Number);
if (camArg && camArg.length === 6 && camArg.every(Number.isFinite)) setCam(V(camArg[0], camArg[1], camArg[2]), V(camArg[3], camArg[4], camArg[5]));
else { const v = VIEWS[query.get('view') ?? 'lake'] ?? VIEWS.lake; setCam(v[0], v[1]); }
if (query.get('view') === 'top') { camera.up.set(0, 0, -1); camera.lookAt(controls.target); }
const views = document.getElementById('views')!;
for (const v of Object.keys(VIEWS)) { const a = document.createElement('a'); a.href = `?view=${v}${NOW ? '&now=1' : `&mode=${MODE}`}`; a.textContent = v; views.appendChild(a); }
for (const [m, t] of [['c', '着色为主'], ['3d', '立体灌丛'], ['now', '现在的种法']] as const) { const a = document.createElement('a'); a.href = `?view=${query.get('view') ?? 'lake'}${m === 'now' ? '&now=1' : `&mode=${m}`}`; a.textContent = (MODE === m ? '● ' : '') + t; views.appendChild(a); }
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
(window as unknown as { __ready: boolean }).__ready = false;
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => { controls.update(); water.update(clock.getElapsedTime()); renderer.render(scene, camera); (window as unknown as { __ready: boolean }).__ready = true; });
