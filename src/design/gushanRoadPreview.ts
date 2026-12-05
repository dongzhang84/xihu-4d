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
import { createFanghe, fangheGround } from '../landmarks/fanghe';
import { pathTexture } from '../landmarks/jingciTemple';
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

// ---- 三处已有的景点：各自的整平地面 ----
const PD = parkData as unknown as YueData & GushanParkData, YD = yulouData as unknown as YueData & YulouData;
const sites = [PD, YD].map((D) => { const F = yueFrame(D); return { D, F, G: yueGround(D, (u, v) => H(...F.toWorld(u, v))) }; });
const FG = fangheGround(H);
/** 景点整平以后的地面（世界坐标）；flag：这里有没有被景点改过 */
const siteGround = (x: number, z: number): [number, boolean] => {
  const h0 = H(x, z);
  for (const s of sites) { const [u, v] = s.F.toLocal(x, z); const g = s.G.ground(u, v); if (Math.abs(g - h0) > 0.05) return [g, true]; }
  const g = FG.ground(x, z); if (Math.abs(g - h0) > 0.05) return [g, true];
  return [h0, false];
};

// ---- 路：按 1 米重采样，算路面高度 ----
interface Road { name: string; w: number; p: THREE.Vector2[]; y: number[]; s: number[] }
const roads: Road[] = (roadData.paths as unknown as { name: string; w: number; pts: [number, number][] }[]).map((P) => {
  const p: THREE.Vector2[] = [], s: number[] = [];
  let acc = 0;
  for (let i = 0; i < P.pts.length - 1; i++) {
    const a = new THREE.Vector2(...P.pts[i]), b = new THREE.Vector2(...P.pts[i + 1]), L = a.distanceTo(b), n = Math.max(1, Math.ceil(L));
    for (let k = i === 0 ? 0 : 1; k <= n; k++) { const q = a.clone().lerp(b, k / n); if (p.length) acc += q.distanceTo(p[p.length - 1]); p.push(q); s.push(acc); }
  }
  const base = p.map((q) => siteGround(q.x, q.y)), N = p.length;
  // 下包络（±4 米最低）再平均（±8 米），景点里固定取景点地面，其余松弛几十遍接顺
  const env = base.map((_, i) => Math.min(...base.slice(Math.max(0, i - 4), i + 5).map((b) => b[0])));
  let y = env.map((_, i) => { const w = env.slice(Math.max(0, i - 8), i + 9); return w.reduce((t, v) => t + v, 0) / w.length; });
  for (let it = 0; it < 60; it++) y = y.map((v, i) => (base[i][1] ? base[i][0] : i === 0 || i === N - 1 ? v : (y[i - 1] + v * 2 + y[i + 1]) / 4));
  y = y.map((v, i) => (base[i][1] ? base[i][0] : Math.max(0.7, v)));
  return { name: P.name, w: P.w, p, y, s };
});
// 最近的路点：4 米一格的哈希
const HC = 4, hash = new Map<string, [number, number][]>();
roads.forEach((r, ri) => r.p.forEach((q, i) => { const k = `${Math.floor(q.x / HC)},${Math.floor(q.y / HC)}`; (hash.get(k) ?? hash.set(k, []).get(k)!).push([ri, i]); }));
const nearest = (x: number, z: number): [number, Road, number] | null => {
  let best: [number, Road, number] | null = null; const ci = Math.floor(x / HC), cj = Math.floor(z / HC);
  for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (const [ri, i] of hash.get(`${ci + a},${cj + b}`) ?? []) {
    const q = roads[ri].p[i], d = Math.hypot(q.x - x, q.y - z); if (!best || d < best[0]) best = [d, roads[ri], i];
  }
  return best;
};
const BLEND = 4; // 路两边接回的宽度（米）
const ground = (x: number, z: number) => {
  const [g] = siteGround(x, z), n = nearest(x, z);
  if (!n) return g;
  const [d, r, i] = n, half = r.w / 2 + 0.4, ry = r.y[i] - 0.04;
  if (d <= half) return ry;
  // 路边 20 米内的地形不高过路面 + 0.3 + 坡 35%（孤山地形含树冠：沿湖那一侧鼓起的土包比路还高，路像在沟里）；景点整平过的地方不动
  const [, flagged] = siteGround(x, z);
  const capped = flagged || d > half + 20 ? g : Math.min(g, ry + 0.3 + 0.35 * (d - half));
  if (d >= half + BLEND) return capped;
  return ry + (capped - ry) * THREE.MathUtils.smoothstep(d, half, half + BLEND);
};

// ---- 地形：x −1320…−500、z 520…1000，1 米一格 ----
const X0 = -1320, X1 = -500, Z0 = 520, Z1 = 1000;
{
  const g = new THREE.PlaneGeometry(X1 - X0, Z1 - Z0, X1 - X0, Z1 - Z0).rotateX(-Math.PI / 2);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let k = 0; k < pos.count; k++) { const x = pos.getX(k) + (X0 + X1) / 2, z = pos.getZ(k) + (Z0 + Z1) / 2; pos.setXYZ(k, x, ground(x, z), z); }
  g.computeVertexNormals(); addGroundAttributes(g);
  const land = new THREE.Mesh(g, await previewGroundMaterial()); land.receiveShadow = true; land.name = '地形'; scene.add(land);
}

// ---- 路面：青石板（同岳王庙、俞楼中轴路的贴图），面比地高 6 厘米，两边石沿下到地里 ----
{
  const tex = pathTexture(); tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  const mat = new THREE.MeshStandardMaterial({ map: tex, color: '#c4c8c8', roughness: 0.9, userData: { envScale: 0.15 } });
  const edge = new THREE.MeshStandardMaterial({ color: '#6f6c66', roughness: 0.95, userData: { envScale: 0.2 } });
  for (const r of roads) {
    const top: number[] = [], uv: number[] = [], idx: number[] = [], side: number[] = [], sidx: number[] = [], N = r.p.length;
    for (let i = 0; i < N; i++) {
      const a = r.p[Math.max(0, i - 1)], b = r.p[Math.min(N - 1, i + 1)], t = b.clone().sub(a).normalize(), nx = -t.y, nz = t.x, y = r.y[i] + 0.06;
      for (const sg of [-1, 1]) { const x = r.p[i].x + nx * sg * r.w / 2, z = r.p[i].y + nz * sg * r.w / 2; top.push(x, y, z); uv.push(sg < 0 ? 0 : 1, r.s[i] / r.w); side.push(x, y, z, x, y - 0.4, z); }
      if (i < N - 1) {
        const k = 2 * i; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); // 朝上
        for (const o of [0, 2]) { const q = 4 * i + o; sidx.push(q, q + 1, q + 4, q + 4, q + 1, q + 5); }
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(top, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.name = `路面·${r.name}`; m.receiveShadow = true; scene.add(m);
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(side, 3)); sg.setIndex(sidx); sg.computeVertexNormals();
    const em = new THREE.Mesh(sg, edge); edge.side = THREE.DoubleSide; em.name = `路沿·${r.name}`; scene.add(em);
  }
}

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
