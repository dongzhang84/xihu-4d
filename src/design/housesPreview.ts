import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createAtmosphere, DEFAULT_ATMOSPHERE } from '../scene/atmosphere';
import { DEFAULT_TIME, parseLocalTime, sunPosition } from '../scene/sun';
import { rng } from '../generators/tree';
import { courtyardWallTier } from '../generators/courtyard';
import { createStelePavilion } from '../generators/pavilion';
import { TIER_COL, TING_PARAMS, XIPENG_COLORS, minorMaterials, minorParts, xipengGeometry } from '../landmarks/cityHouses';
import { COURTYARD_VARIANTS, slabTexture, courtyardMaterials, courtyardVariant, courtyardVariantParams, type CourtyardGeometry, type CourtyardTemplate } from '../generators/courtyard';

/**
 * 杭州城房子样板页（design/houses.html；原来根目录 showcase.html，2026-12-03 用户："这些房子的 design 应该进入 design"）：
 * 城里用到的十种房子全摆出来——五种院落模板（T1 … T5，每列从前往后是全部变体，前面各一条巷子）+ 一排小房子（木板屋 6、小庙、凉棚 2、路亭、席棚）。
 * 构件和城里（landmarks/cityHouses.ts）是同一份：院落 generators/courtyard.ts，小房子 cityHouses.ts 的 minorParts / xipengGeometry / TING_PARAMS。
 * ?aged=0|1|2 白墙做旧三档（同城里 courtyardWallTier + TIER_COL，默认 1 中），?labels=0 不显示名字牌。
 * 灯光、天空照主场景（main.ts）简化：同一套大气、ACES 曝光 0.42、直射 10.5、天光 0.9、地面反光 14、瓦面 envScale。
 * ?view=all | T1 … T5 | top | far 选机位（截图用 tools/showcase_shots.mjs）；?cam=x,y,z,tx,ty,tz 任意机位。
 */
const query = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = Number(query.get('exposure') ?? 0.42);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const sunAt = sunPosition(parseLocalTime(query.get('t') ?? DEFAULT_TIME) ?? parseLocalTime(DEFAULT_TIME)!);
const scene = new THREE.Scene();
const atmo = createAtmosphere(renderer, scene, { ...DEFAULT_ATMOSPHERE, elevation: sunAt.elevation, azimuth: sunAt.azimuth });
scene.fog = new THREE.FogExp2(atmo.fogColor, 0.00012);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.5, 60000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI / 2 - 0.02;

// ---- 摆放：五列，每列三个变体从前往后排，院落之间一条 5.5 米的巷子 ----
const TEMPLATES: CourtyardTemplate[] = ['T1', 'T2', 'T3', 'T4', 'T5'];
const LANE = 5.5;
const placed: { t: CourtyardTemplate; i: number; cg: CourtyardGeometry; x: number; z: number }[] = [];
const columns: Record<string, { x0: number; x1: number; z0: number; z1: number }> = {};
let cx = 0;
const laneMat = new THREE.MeshStandardMaterial({ map: slabTexture(), color: '#cfc9bd', roughness: 0.95 }); // 巷子也是石板（2026-12-02 用户）
for (const t of TEMPLATES) {
  const cgs = Array.from({ length: COURTYARD_VARIANTS[t] }, (_, i) => courtyardVariant(t, i)); // 全部变体（原来只摆 0、1、2，T1、T2、T5 各少一个）
  const colW = Math.max(...cgs.map((c) => c.spec.width));
  const x = cx + colW / 2;
  let z = 0;
  for (let i = 0; i < cgs.length; i++) {
    placed.push({ t, i, cg: cgs[i], x, z });
    // 巷子：院落正面前 0.3–5.3 米（比地面高 4 厘米，院地 2 厘米，互不叠）
    const laneG = new THREE.PlaneGeometry(colW + 8, LANE - 0.6).rotateX(-Math.PI / 2);
    { const uv = laneG.getAttribute('uv') as THREE.BufferAttribute; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * (colW + 8) / 4, uv.getY(k) * (LANE - 0.6) / 4); } // 石板按米：一张 4 米
    const lane = new THREE.Mesh(laneG, laneMat);
    lane.position.set(x, 0.04, z + 0.3 + (LANE - 0.6) / 2);
    lane.receiveShadow = true;
    scene.add(lane);
    z -= cgs[i].spec.depth + LANE;
  }
  columns[t] = { x0: cx, x1: cx + colW, z0: z + LANE, z1: LANE };
  cx += colW + 12;
}
const X1 = cx - 12;
const Z0 = Math.min(...Object.values(columns).map((c) => c.z0));
const center = new THREE.Vector3(X1 / 2, 0, Z0 / 2);

// 白墙做旧档（同城里：每档一套墙面贴图 + 墙色，cityHouses.ts）
const AGED = Math.max(0, Math.min(2, Number(query.get('aged') ?? 1))) as 0 | 1 | 2;
const tierWall = courtyardWallTier(AGED).clone(); tierWall.color.setRGB(TIER_COL[AGED][0], TIER_COL[AGED][1], TIER_COL[AGED][2]);
for (const p of placed) {
  const m = { ...courtyardMaterials(p.cg.spec.aged), wall: tierWall };
  const g = new THREE.Group();
  for (const k of ['wall', 'tile', 'dark', 'door', 'yard'] as const) {
    const mesh = new THREE.Mesh(p.cg[k], m[k]);
    mesh.castShadow = k !== 'yard';
    mesh.receiveShadow = true;
    g.add(mesh);
  }
  g.position.set(p.x, 0, p.z);
  g.userData = { template: p.t, variant: p.i };
  scene.add(g);
}

// ---- 小房子一排（院落前面 30 米）：木板屋 6 个变体、小庙、凉棚 2 个、路亭、席棚。和城里同一份造法 ----
const labels: { text: string; x: number; y: number; z: number }[] = [];
for (const p of placed) labels.push({ text: `${p.t}-${p.i}`, x: p.x, y: 9, z: p.z - p.cg.spec.depth / 2 });
const MINOR_Z = LANE + 30;
const minorBox = { x0: 0, x1: 0 };
{
  const mm = minorMaterials();
  const items: { name: string; w: number; build: () => THREE.Object3D }[] = [];
  const parts = (kind: 'cot' | 'temple' | 'shed', v: number) => () => { const g = new THREE.Group(); for (const q of minorParts(kind, v, mm)) { const me = new THREE.Mesh(q.g, q.mat); me.castShadow = q.cast; me.receiveShadow = true; me.name = q.name; g.add(me); } return g; };
  const COT_NAMES = ['木板屋 小（瓦）', '木板屋 中（瓦）', '木板屋 大（瓦）', '木板屋 小（草）', '木板屋 中（草）', '木板屋 大（草）'];
  for (let v = 0; v < 6; v++) items.push({ name: COT_NAMES[v], w: [5, 7, 9][v % 3], build: parts('cot', v) });
  items.push({ name: '小庙', w: 6, build: parts('temple', 0) });
  items.push({ name: '凉棚（瓦）', w: 4, build: parts('shed', 0) });
  items.push({ name: '凉棚（草）', w: 6, build: parts('shed', 1) });
  items.push({ name: '路亭', w: 5.2, build: () => createStelePavilion({ ...TING_PARAMS }, -0.3, 0) });
  items.push({ name: '席棚（新市场）', w: 16, build: () => {
    const g = new THREE.Group(), xp = xipengGeometry(16, 5, 2.75);
    for (const [geo, col, nm] of [[xp.wall, XIPENG_COLORS.wall, '席棚板墙'], [xp.roof, XIPENG_COLORS.roof, '席棚顶']] as const) { const me = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: col, roughness: 1, side: THREE.DoubleSide, userData: { envScale: 0.3 } })); me.castShadow = true; me.receiveShadow = true; me.name = nm; g.add(me); }
    return g;
  } });
  let x = 0;
  for (const it of items) {
    const o = it.build(); o.position.set(x + it.w / 2, 0, MINOR_Z); scene.add(o);
    labels.push({ text: it.name, x: x + it.w / 2, y: 6.5, z: MINOR_Z });
    x += it.w + 6;
  }
  minorBox.x0 = 0; minorBox.x1 = x - 6;
  const laneG = new THREE.PlaneGeometry(x + 6, 5).rotateX(-Math.PI / 2);
  { const uv = laneG.getAttribute('uv') as THREE.BufferAttribute; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * (x + 6) / 4, uv.getY(k) * 5 / 4); }
  const lane = new THREE.Mesh(laneG, laneMat); lane.position.set((x - 6) / 2, 0.04, MINOR_Z + 6); lane.receiveShadow = true; scene.add(lane);
}
// 名字牌（?labels=0 不显示）
if (query.get('labels') !== '0') for (const l of labels) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 96;
  const g2 = cv.getContext('2d')!; g2.fillStyle = 'rgba(30,34,36,0.72)'; g2.fillRect(0, 0, 512, 96);
  g2.fillStyle = '#f2efe6'; g2.font = '52px system-ui, "PingFang SC", sans-serif'; g2.textAlign = 'center'; g2.textBaseline = 'middle'; g2.fillText(l.text, 256, 50);
  const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, depthTest: false, transparent: true })); sp.scale.set(9.6, 1.8, 1); sp.position.set(l.x, l.y, l.z); sp.renderOrder = 10; sp.name = '名字牌'; scene.add(sp);
}

// ---- 远看用的一片"城"（只在远看机位显示）：按类型卡占比随机铺，背靠背成街坊；同一变体用 InstancedMesh 一次画（以后铺全城的做法） ----
const town = new THREE.Group();
town.visible = false;
scene.add(town);
const townStats = { courtyards: 0, drawCalls: 0, triangles: 0 };
{
  const r = rng(2026);
  const cache = new Map<string, CourtyardGeometry>();
  const geo = (t: CourtyardTemplate, i: number) => { const k = `${t}-${i}`; if (!cache.has(k)) cache.set(k, courtyardVariant(t, i)); return cache.get(k)!; };
  const inst = new Map<string, THREE.Matrix4[]>();
  const WEIGHT: Record<CourtyardTemplate, number> = { T1: 0.4, T2: 0.25, T3: 0.15, T4: 0.08, T5: 0.12 };
  const pick = (allowed: CourtyardTemplate[], w: Partial<Record<CourtyardTemplate, number>> = {}) => {
    const ws = allowed.map((t) => w[t] ?? WEIGHT[t]), sum = ws.reduce((a, b) => a + b, 0);
    let q = r() * sum;
    for (let k = 0; k < allowed.length; k++) { q -= ws[k]; if (q <= 0) return allowed[k]; }
    return allowed[allowed.length - 1];
  };
  const BLOCK = 46, LW = 4, XA = -260, XB = X1 + 260;
  const lanes: number[] = [];
  let L = Z0 - 14;
  for (let k = 0; k < 6; k++, L -= LW + BLOCK) {
    lanes.push(L);
    const main = k % 3 === 0; // 每隔两条巷子一条大街：临街多是店屋排
    const front: [number, number, number][] = [];
    for (let x = XA; x < XB;) {
      const t = pick(['T1', 'T2', 'T3', 'T4', 'T5'], main ? { T5: 1.2 } : { T5: 0 });
      const i = Math.floor(r() * COURTYARD_VARIANTS[t]), cg = geo(t, i);
      if (cg.spec.depth > BLOCK - 0.3) { x += 2; continue; }
      inst.set(`${t}-${i}`, [...(inst.get(`${t}-${i}`) ?? []), new THREE.Matrix4().makeTranslation(x + cg.spec.width / 2, 0, L - LW / 2)]);
      front.push([x, x + cg.spec.width, cg.spec.depth]);
      x += cg.spec.width + 0.3 + (r() < 0.15 ? 2 + r() * 6 : 0); // 偶尔空一块（菜地、空地）
    }
    const back = L - LW - BLOCK + LW / 2; // 下一条巷子朝北的一排：背靠背
    for (let x = XA; x < XB;) {
      const used = Math.max(0, ...front.filter((f) => f[1] > x && f[0] < x + 20).map((f) => f[2]));
      let ok = false;
      for (let tries = 0; tries < 4 && !ok; tries++) {
        const t = pick(['T1', 'T2', 'T3']), i = Math.floor(r() * COURTYARD_VARIANTS[t]), cg = geo(t, i);
        const u = Math.max(0, ...front.filter((f) => f[1] > x && f[0] < x + cg.spec.width).map((f) => f[2]));
        if (u + cg.spec.depth > BLOCK - 0.3) continue;
        inst.set(`${t}-${i}`, [...(inst.get(`${t}-${i}`) ?? []), new THREE.Matrix4().makeRotationY(Math.PI).setPosition(x + cg.spec.width / 2, 0, back)]);
        x += cg.spec.width + 0.3;
        ok = true;
      }
      if (!ok) x += used > 30 ? 4 : 2;
    }
  }
  for (const [key, ms] of inst) {
    const [t, i] = key.split('-');
    const cg = geo(t as CourtyardTemplate, Number(i)), m = courtyardMaterials(cg.spec.aged);
    for (const k of ['wall', 'tile', 'dark', 'door', 'yard'] as const) {
      const im = new THREE.InstancedMesh(cg[k], m[k], ms.length);
      ms.forEach((mt, j) => im.setMatrixAt(j, mt));
      im.castShadow = k !== 'yard';
      im.receiveShadow = true;
      town.add(im);
      townStats.drawCalls++;
    }
    townStats.courtyards += ms.length;
    townStats.triangles += cg.triangles * ms.length;
  }
  const laneGeo = new THREE.PlaneGeometry(XB - XA, LW - 0.4).rotateX(-Math.PI / 2);
  for (const z of lanes) { const m = new THREE.Mesh(laneGeo, laneMat); m.position.set((XA + XB) / 2, 0.04, z); m.receiveShadow = true; town.add(m); }
}

// 地面
const ground = new THREE.Mesh(new THREE.PlaneGeometry(8000, 8000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#6c6a4e', roughness: 1 }));
ground.receiveShadow = true;
scene.add(ground);

// ---- 灯光：直射（一盏，阴影框住整排院落）+ 地面反光 ----
const sun = new THREE.DirectionalLight(0xfff1dc, 10.5);
sun.position.copy(center).addScaledVector(atmo.sunDir, 800);
sun.target.position.copy(center);
sun.castShadow = true;
sun.shadow.mapSize.set(8192, 8192);
/** 阴影框：近看只框展示的一排（约 2 厘米一个阴影像素），远看连"城"一起框 */
const shadowBox = (far: boolean) => {
  const ext = far ? X1 / 2 + 300 : Math.max(X1, -Z0) / 2 + 30;
  Object.assign(sun.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 200, far: 1600 });
  sun.shadow.camera.updateProjectionMatrix();
};
shadowBox(false);
sun.shadow.bias = -0.0003;
sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(0x000000, 0x9a967f, 14));

// 瓦面、暗色件：自带环境贴图，天光按比例降（同 main.ts，屋面朝天不被照成蓝灰）
scene.traverse((o) => {
  if (!(o instanceof THREE.Mesh)) return;
  const m = o.material;
  if (m instanceof THREE.MeshStandardMaterial && m.userData.envScale !== undefined && !m.envMap) {
    m.envMap = scene.environment;
    m.envMapIntensity = scene.environmentIntensity * m.userData.envScale;
    m.needsUpdate = true;
  }
});

// ---- 机位 ----
const fitDist = (size: number) => size / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / Math.min(1, camera.aspect);
const orbit = (target: THREE.Vector3, dist: number, elevDeg: number, azDeg: number) => {
  const el = THREE.MathUtils.degToRad(elevDeg), az = THREE.MathUtils.degToRad(azDeg);
  return { pos: target.clone().add(new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(dist)), target };
};
function view(name: string): { pos: THREE.Vector3; target: THREE.Vector3 } {
  if (name === 'top') { const c = center.clone().setZ((Z0 + LANE) / 2); return { pos: c.clone().add(new THREE.Vector3(0, fitDist(Math.max((X1 + 12) / camera.aspect, LANE - Z0 + 8)), 0.01)), target: c }; }
  // 远看：从西湖上看城，约 500 米外、眼高 15 米（far2 同一位置，长焦 16°）
  if (name === 'far' || name === 'far2') return { pos: center.clone().add(new THREE.Vector3(-150, 15, 500)), target: center.clone().add(new THREE.Vector3(0, 8, -60)) };
  // 近看自查：门头、墙角、店屋后院
  const at = (t: string, i: number) => placed.find((p) => p.t === t && p.i === i)!;
  if (name === 'gate') { const p = at('T3', 0); return { pos: new THREE.Vector3(p.x + 7, 4.5, p.z + 8), target: new THREE.Vector3(p.x, 3, p.z - 1.5) }; }
  if (name === 'corner') { const p = at('T2', 0), w = p.cg.spec.width; return { pos: new THREE.Vector3(p.x - w / 2 - 5, 5.5, p.z + 4), target: new THREE.Vector3(p.x - w / 2 + 1.5, 3, p.z - 3) }; }
  if (name === 'back') { const p = at('T5', 0), w = p.cg.spec.width, d = p.cg.spec.depth; return { pos: new THREE.Vector3(p.x + w / 2 + 5, 8, p.z - d - 3), target: new THREE.Vector3(p.x + w / 2 - 3, 3, p.z - d + 4) }; }
  if (name === 'eave') { const p = at('T4', 0); return { pos: new THREE.Vector3(p.x + p.cg.spec.width / 2 + 4, 7, p.z - 12), target: new THREE.Vector3(p.x + p.cg.spec.width / 2 - 2, 4.5, p.z - 16) }; }
  if (name === 'minor') { const tg = new THREE.Vector3((minorBox.x0 + minorBox.x1) / 2, 2, MINOR_Z); return orbit(tg, fitDist((minorBox.x1 - minorBox.x0 + 12) / camera.aspect) * 1.1, 24, 0); }
  if (name === 'minor-top') { const tg = new THREE.Vector3((minorBox.x0 + minorBox.x1) / 2, 0, MINOR_Z); return { pos: tg.clone().add(new THREE.Vector3(0, fitDist((minorBox.x1 - minorBox.x0 + 10) / camera.aspect), 0.01)), target: tg }; }
  if (name === 'everything') { const W2 = Math.max(X1, minorBox.x1) + 16, tg = new THREE.Vector3(W2 / 2 - 8, 0, (Z0 + MINOR_Z + 8) / 2); return orbit(tg, fitDist(Math.max(W2 / camera.aspect, (MINOR_Z + 8 - Z0) * 0.9)) * 1.45, 58, 0); }
  const c = columns[name];
  if (c) {
    const tg = new THREE.Vector3((c.x0 + c.x1) / 2, 2, (c.z0 + c.z1) / 2 + 3);
    return orbit(tg, fitDist(Math.max((c.x1 - c.x0) / camera.aspect, (c.z1 - c.z0) * 0.62)) * 1.05, 40, 28);
  }
  return orbit(center.clone().add(new THREE.Vector3(0, 0, 4)), fitDist(Math.max(X1 / camera.aspect, -Z0 * 0.7)) * 1.75, 45, 18);
}
function setView(name: string) {
  town.visible = name === 'far' || name === 'far2';
  shadowBox(town.visible);
  camera.fov = name === 'far2' ? 16 : 50;
  camera.updateProjectionMatrix();
  const v = view(name);
  camera.position.copy(v.pos);
  controls.target.copy(v.target);
  controls.update();
}
function setCam(p: number[], t: number[]) { camera.position.set(p[0], p[1], p[2]); controls.target.set(t[0], t[1], t[2]); controls.update(); }
const camArg = query.get('cam')?.split(',').map(Number);
if (camArg && camArg.length === 6 && camArg.every(Number.isFinite)) setCam(camArg.slice(0, 3), camArg.slice(3));
else setView(query.get('view') ?? 'everything');

const views = document.getElementById('views')!;
for (const v of ['everything', 'all', ...TEMPLATES, 'minor', 'minor-top', 'top', 'far', 'far2']) {
  const a = document.createElement('a');
  a.href = `?view=${v}`; a.textContent = v === 'everything' ? '十种全部' : v === 'all' ? '院落' : v === 'minor' ? '小房子' : v === 'minor-top' ? '小房子俯视' : v === 'top' ? '院落俯视' : v === 'far' ? '远看' : v === 'far2' ? '远看长焦' : v;
  a.onclick = (e) => { e.preventDefault(); setView(v); };
  views.appendChild(a);
}

// ---- 自查：叠面（两个三角形同平面、内部重叠，Z01）、白墙顶露在屋面外（W02） ----
type Tri = { a: THREE.Vector3; b: THREE.Vector3; c: THREE.Vector3; n: THREE.Vector3; d: number; k: string };
function tris(cg: CourtyardGeometry): Tri[] {
  const out: Tri[] = [];
  for (const k of ['wall', 'tile', 'dark', 'door', 'yard'] as const) {
    const p = cg[k].getAttribute('position');
    for (let i = 0; i + 2 < p.count; i += 3) {
      const a = new THREE.Vector3().fromBufferAttribute(p, i), b = new THREE.Vector3().fromBufferAttribute(p, i + 1), c = new THREE.Vector3().fromBufferAttribute(p, i + 2);
      const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
      if (n.length() < 1e-6) continue;
      n.normalize();
      const s = Math.abs(n.x) > 1e-6 ? Math.sign(n.x) : Math.abs(n.y) > 1e-6 ? Math.sign(n.y) : Math.sign(n.z);
      n.multiplyScalar(s);
      out.push({ a, b, c, n, d: n.dot(a), k });
    }
  }
  return out;
}
/** 共面三角形内部是否重叠（投到平面上做分离轴检测，只碰边不算） */
function overlap2(A: THREE.Vector2[], B: THREE.Vector2[]): boolean {
  for (const P of [A, B]) for (let i = 0; i < 3; i++) {
    const e = P[(i + 1) % 3].clone().sub(P[i]), ax = new THREE.Vector2(-e.y, e.x).normalize();
    const pa = A.map((q) => q.dot(ax)), pb = B.map((q) => q.dot(ax));
    if (Math.min(Math.max(...pa), Math.max(...pb)) - Math.max(Math.min(...pa), Math.min(...pb)) < 0.005) return false;
  }
  return true;
}
const f3 = (q: THREE.Vector3) => `${q.x.toFixed(2)},${q.y.toFixed(2)},${q.z.toFixed(2)}`;
function coplanar(cg: CourtyardGeometry, gap = 0.045) {
  const T = tris(cg), hits: string[] = [];
  for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) {
    const A = T[i], B = T[j];
    if (A.n.dot(B.n) < 0.999 || Math.abs(A.d - B.d) > gap + 0.5) continue;
    // 按 B 的三个顶点到 A 平面的距离判断（原点很远时 d 差不说明问题）
    if (Math.max(...[B.a, B.b, B.c].map((q) => Math.abs(A.n.dot(q) - A.d))) > gap) continue;
    const u = Math.abs(A.n.y) < 0.9 ? new THREE.Vector3(0, 1, 0).cross(A.n).normalize() : new THREE.Vector3(1, 0, 0).cross(A.n).normalize(), v = A.n.clone().cross(u);
    const pr = (q: THREE.Vector3) => new THREE.Vector2(q.dot(u), q.dot(v));
    if (overlap2([pr(A.a), pr(A.b), pr(A.c)], [pr(B.a), pr(B.b), pr(B.c)])) hits.push(`${A.k}/${B.k} Δ${(Math.abs(A.d - B.d) * 100).toFixed(1)}cm A[${[A.a, A.b, A.c].map(f3).join(' ')}] B[${[B.a, B.b, B.c].map(f3).join(' ')}]`);
  }
  return hits;
}
/** 白墙每个顶点、每条边中点往上打线，必须先打到瓦面或暗色件（墙顶压在屋面下） */
function exposed(cg: CourtyardGeometry) {
  const cover = new THREE.Group();
  for (const k of ['tile', 'dark'] as const) cover.add(new THREE.Mesh(cg[k], new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })));
  cover.updateMatrixWorld(true);
  const rc = new THREE.Raycaster(), up = new THREE.Vector3(0, 1, 0), out: string[] = [];
  const p = cg.wall.getAttribute('position');
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i + 2 < p.count; i += 3) {
    const v = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, i + k));
    pts.push(...v, v[0].clone().add(v[1]).multiplyScalar(0.5), v[1].clone().add(v[2]).multiplyScalar(0.5), v[2].clone().add(v[0]).multiplyScalar(0.5));
  }
  for (const q of pts) {
    if (q.y < 0) continue; // 地下的不管
    rc.set(q.clone().add(new THREE.Vector3(0, 0.002, 0)), up);
    if (!rc.intersectObject(cover, true).length) out.push(`(${q.x.toFixed(2)},${q.y.toFixed(2)},${q.z.toFixed(2)})`);
  }
  return [...new Set(out)];
}

const stats = TEMPLATES.map((t) => ({
  template: t,
  variants: Array.from({ length: COURTYARD_VARIANTS[t] }, (_, i) => {
    const cg = courtyardVariant(t, i);
    return { i, params: courtyardVariantParams(t, i), triangles: cg.triangles, spec: cg.spec };
  }),
}));

function check() {
  const out: Record<string, { coplanar: string[]; exposed: string[]; triangles: number }> = {};
  for (const t of TEMPLATES) for (let i = 0; i < COURTYARD_VARIANTS[t]; i++) {
    const cg = courtyardVariant(t, i);
    out[`${t}-${i}`] = { coplanar: coplanar(cg).slice(0, 10), exposed: exposed(cg).slice(0, 10), triangles: cg.triangles };
  }
  return out;
}

addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
function loop() { controls.update(); renderer.render(scene, camera); requestAnimationFrame(loop); }
loop();
(window as unknown as { __showcase: object }).__showcase = { setView, setCam, stats, townStats, check, ready: true };
