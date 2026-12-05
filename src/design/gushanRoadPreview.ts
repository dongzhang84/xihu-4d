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
import { createFanghe, fangheGround, zigPoints } from '../landmarks/fanghe';
import { createArchBridge, headingToRotationY } from '../generators/archBridge';
import xilingqiao from '../../data/features/xilingqiao.json';
import { createCauseway } from '../scene/causeway';
import { loadTiled } from '../scene/textures';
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

// ---- 两座桥的桥头：路在桥头先顺着桥的方向走 6 米，再圆滑地拐（12-04 用户：和放鹤亭下的桥、西泠桥下来都要 smooth 连接）----
const XP = xilingqiao.placement, xq = xilingqiao.states[0].params;
const xAx = [Math.sin(THREE.MathUtils.degToRad(XP.heading)), -Math.cos(THREE.MathUtils.degToRad(XP.heading))]; // 桥轴，往东南（孤山那头）为正
const xEnd: [number, number] = [XP.x + xAx[0] * (xq.length / 2 - 0.3), XP.z + xAx[1] * (xq.length / 2 - 0.3)]; // 东南头桥面末端（主地图那 6 米落地石板由路来接）
const xFootY = xq.footHeight - 0.04; // 路面顶 = y + 0.06，和桥面末端齐平
const Z = zigPoints(), unit = (a: number[], b: number[]) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; };
// 九曲桥桥面在岸上那段不搭（桥面从岸线往岸上 0.4 米才开始），路要接到桥面真正的端头：先搭一遍放鹤亭读桥的 userData.ends
const fhProbe = createFanghe({ groundAt: FG.ground, top: FG.top, padY: FG.padY });
type BEnd = { end: 'start' | 'end'; landing: [number, number, number]; head: { dx: number; dz: number } };
const bEnds = ((fhProbe.getObjectByName('九曲桥')?.userData.ends ?? []) as BEnd[]);
const bStart = bEnds.find((e) => e.end === 'start'), bEnd = bEnds.find((e) => e.end === 'end');
// 端头位置、往桥里的方向（head.dx 朝岸外，取反）；读不到就退回桥线端点
const zA = bStart ? [bStart.landing[0], bStart.landing[2]] : Z[0], zAd = bStart ? [-bStart.head.dx, -bStart.head.dz] : unit(Z[0], Z[1]);
const zE = bEnd ? [bEnd.landing[0], bEnd.landing[2]] : Z[Z.length - 1], zEd = bEnd ? [bEnd.head.dx, bEnd.head.dz] : unit(Z[Z.length - 2], Z[Z.length - 1]); // 出桥方向 = 朝岸外
const zDeckY = (bStart?.landing[1] ?? 1.15) - 0.09; // 路面顶比桥面低 3 厘米（不和桥面叠在同一平面上闪）
const UNDER = 2; // 路往桥面底下伸 2 米：桥面端头不露缝
zA[0] += zAd[0] * UNDER; zA[1] += zAd[1] * UNDER; zE[0] -= zEd[0] * UNDER; zE[1] -= zEd[1] * UNDER;
const STUB = 6;
// 白堤（同主地图 createCauseway：堤面宽 8、高 0.8，中间 0.7 米条石小径；西端多铺 8 米伸进孤山）。孤山路两头在堤上接进这条小径（12-04 用户：从断的地方连到白堤，smooth 相连）
const baidiAll = ((await (await fetch(`${import.meta.env.BASE_URL}data/geo.json`)).json()) as { baidi: [number, number][] }).baidi;
const bdTail = baidiAll.filter((p) => p[0] < -400);
const bdA = bdTail[bdTail.length - 2], bdB = bdTail[bdTail.length - 1], bdDir = unit(bdA, bdB); // 往孤山（西北）
const bdTip: [number, number] = [bdB[0] + bdDir[0] * 8, bdB[1] + bdDir[1] * 8];
const BD_TOP = 0.8, BD_PATH_W = 0.7;
// 白堤在孤山东头钻进地里的那一段（从堤头往东到出地面的点 (−570, 724.5)，再往东地形低于堤面）
const bdOutI = bdTail.findIndex((p) => p[0] === -570 && p[1] === 724.5);
const bdLand = bdTail.slice(bdOutI, bdTail.length); // 东 → 西（第一点是白堤出地面处）
const bdNE = unit(bdTail[bdOutI], bdTail[bdOutI - 1]); // 出地面后往东北（断桥方向）
const fixEnds = (name: string, pts: [number, number][]): [number, number][] => {
  const q = pts.slice();
  if (name.startsWith('南段')) q.splice(0, 2, xEnd, [xEnd[0] + xAx[0] * STUB, xEnd[1] + xAx[1] * STUB]); // 西泠桥头 → 顺桥 6 米 → 接今天线位（去掉原来贴桥的两点）
  if (name.startsWith('北段西')) {
    q.splice(0, 1, xEnd, [xEnd[0] + xAx[0] * STUB, xEnd[1] + xAx[1] * STUB]); // 同一个桥头分岔往东
    q.splice(q.length - 1, 1, [zA[0] - zAd[0] * STUB, zA[1] - zAd[1] * STUB], [zA[0], zA[1]]); // 顺九曲桥第一段的方向进桥头
  }
  if (name.startsWith('北段东')) q.splice(0, 1, [zE[0], zE[1]], [zE[0] + zEd[0] * STUB, zE[1] + zEd[1] * STUB]); // 顺最后一段直桥的方向出桥头
  // 南段：孤山东头白堤埋在地里（地形 4–5 米、堤面 0.8），大地图上这一百米没有路 → 顺白堤原线位沿东岸铺到白堤出地面的地方，再顺堤往东北走 6 米收进堤上石径
  if (name.startsWith('南段')) q.splice(q.length - 1, 1, ...bdLand.slice().reverse()); // 到白堤出地面处 bdOut 为止，头对头接上，不往堤上伸（12-04 用户：对接就可以了，不要覆盖白堤）
  // 北段东：从西北沿东岸下来，最后顺堤向（东北）在堤上收进石径
  // 北段东：最后 5 米正对堤上石径的侧边走过去，停在石径边上（离中线 0.45 米），不沿着石径走
  if (name.startsWith('北段东')) {
    const C = bdTail[bdTail.length - 5], prev = q[q.length - 2]; let n = [bdNE[1], -bdNE[0]];
    if ((prev[0] - C[0]) * n[0] + (prev[1] - C[1]) * n[1] < 0) n = [-n[0], -n[1]]; // 朝小径来的那一侧
    q.splice(q.length - 1, 1, [C[0] + n[0] * 5, C[1] + n[1] * 5], [C[0] + n[0] * 0.45, C[1] + n[1] * 0.45]);
  }
  return q;
};
/** Chaikin 割角 4 遍：拐角变圆弧，两头点不动、头尾一段方向不变（桥头顺接） */
const chaikin = (pts: [number, number][], n = 4): [number, number][] => {
  let p = pts;
  for (let it = 0; it < n; it++) {
    const q: [number, number][] = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const [a, b] = [p[i], p[i + 1]];
      if (i > 0) q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
      if (i < p.length - 2) q.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    q.push(p[p.length - 1]); p = q;
  }
  return p;
};

// ---- 路：按 1 米重采样，算路面高度 ----
interface Road { name: string; w: number; p: THREE.Vector2[]; y: number[]; s: number[]; wv: number[] }
const roads: Road[] = (roadData.paths as unknown as { name: string; w: number; pts: [number, number][] }[]).map((P0) => {
  const P = { ...P0, pts: chaikin(fixEnds(P0.name, P0.pts)) };
  const p: THREE.Vector2[] = [], s: number[] = [];
  let acc = 0;
  for (let i = 0; i < P.pts.length - 1; i++) {
    const a = new THREE.Vector2(...P.pts[i]), b = new THREE.Vector2(...P.pts[i + 1]), L = a.distanceTo(b), n = Math.max(1, Math.ceil(L));
    for (let k = i === 0 ? 0 : 1; k <= n; k++) { const q = a.clone().lerp(b, k / n); if (p.length) acc += q.distanceTo(p[p.length - 1]); p.push(q); s.push(acc); }
  }
  const base = p.map((q) => siteGround(q.x, q.y)), N = p.length;
  if (P0.name.startsWith('南段') || P0.name.startsWith('北段西')) base[0] = [xFootY, true]; // 桥头钉在桥面末端高度，往后松弛接顺
  if (P0.name.startsWith('北段西')) base[N - 1] = [zDeckY, true]; // 九曲桥西头：和桥面齐平
  const onBaidi = P0.name.startsWith('南段') || P0.name.startsWith('北段东'), taper = P0.name.startsWith('南段'); // 南段收窄到石径宽、头对头接；北段从侧边接，不收
  // 走在露出地面的白堤堤面上的那几米（离堤中线 4.6 米内、原地形低于堤面）：路面顶 0.92，比堤上条石（顶 0.86–0.885）高 3 厘米，不被堤面盖住、也不贴着闪
  const bdDist = (x: number, z: number) => { let d = 1e9; for (let i = 0; i + 1 < bdTail.length; i++) { const [ax, az] = bdTail[i], [bx, bz] = bdTail[i + 1], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); d = Math.min(d, Math.hypot(ax + dx * t - x, az + dz * t - z)); } return d; };
  if (onBaidi) p.forEach((q, i) => { if (bdDist(q.x, q.y) < 4.6 && H(q.x, q.y) < BD_TOP + 0.3) base[i] = [BD_TOP + 0.03, true]; }); // 路面顶 0.89：高过堤面草地、和堤上条石（0.86–0.885）齐平对接
  if (P0.name.startsWith('北段东')) base[0] = [zDeckY, true]; // 九曲桥东头
  // 下包络（±4 米最低）再平均（±8 米），景点里固定取景点地面，其余松弛几十遍接顺
  const env = base.map((_, i) => Math.min(...base.slice(Math.max(0, i - 4), i + 5).map((b) => b[0])));
  let y = env.map((_, i) => { const w = env.slice(Math.max(0, i - 8), i + 9); return w.reduce((t, v) => t + v, 0) / w.length; });
  for (let it = 0; it < 60; it++) y = y.map((v, i) => (base[i][1] ? base[i][0] : i === 0 || i === N - 1 ? v : (y[i - 1] + v * 2 + y[i + 1]) / 4));
  y = y.map((v, i) => (base[i][1] ? base[i][0] : Math.max(0.7, v)));
  // 上白堤的最后 14 米路宽收到堤上条石小径的宽度（2.5 / 1.5 → 0.7），顺着接进去
  const tot = s[N - 1], wv = s.map((d) => (taper ? P.w + (BD_PATH_W - P.w) * THREE.MathUtils.smoothstep(d, tot - 14, tot) : P.w));
  return { name: P.name, w: P.w, p, y, s, wv };
});
// 最近的路点：4 米一格的哈希
const HC = 4, hash = new Map<string, [number, number][]>();
roads.forEach((r, ri) => r.p.forEach((q, i) => { const k = `${Math.floor(q.x / HC)},${Math.floor(q.y / HC)}`; (hash.get(k) ?? hash.set(k, []).get(k)!).push([ri, i]); }));
const nearest = (x: number, z: number): [number, Road, number] | null => {
  let best: [number, Road, number] | null = null; const ci = Math.floor(x / HC), cj = Math.floor(z / HC);
  for (let a = -7; a <= 7; a++) for (let b = -7; b <= 7; b++) for (const [ri, i] of hash.get(`${ci + a},${cj + b}`) ?? []) {
    const q = roads[ri].p[i], d = Math.hypot(q.x - x, q.y - z); if (!best || d < best[0]) best = [d, roads[ri], i];
  }
  return best;
};
const BLEND = 4; // 路两边接回的宽度（米）
const ground = (x: number, z: number) => {
  const [g] = siteGround(x, z), n = nearest(x, z);
  if (!n) return g;
  const [d, r, i] = n, half = r.wv[i] / 2 + 0.4, ry = r.y[i] - 0.04;
  if (d <= half) return ry;
  const capped = g; // 原来路边 20 米内削土包（坡 35%、20 米处一刀切回原地形），切出陡坎 → 去掉（12-04 用户：明显挖山的痕迹）
  // 接回原地形的宽度按高差放坡：不陡于 1:6（挖深 4 米就放 24 米），不切出陡坎（12-04 用户：要缓缓，不要挖山）
  const bl = Math.max(BLEND, 6 * Math.abs(capped - ry));
  if (d >= half + bl) return capped;
  return ry + (capped - ry) * THREE.MathUtils.smoothstep(d, half, half + bl);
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
  { // 浅灰（12-04 用户：灰色石头颜色太深）：贴图提亮、压低反差，石缝还看得出
    const c = tex.image as HTMLCanvasElement, g = c.getContext('2d')!, im = g.getImageData(0, 0, c.width, c.height), q = im.data;
    for (let i = 0; i < q.length; i += 4) { const l = 0.3 * q[i] + 0.59 * q[i + 1] + 0.11 * q[i + 2], v = 118 + l * 0.62; q[i] = v * 0.98; q[i + 1] = v * 0.99; q[i + 2] = v; }
    g.putImageData(im, 0, 0); tex.needsUpdate = true;
  }
  const mat = new THREE.MeshStandardMaterial({ map: tex, color: '#d6d8d8', roughness: 0.9, userData: { envScale: 0.15 } });
  const edge = new THREE.MeshStandardMaterial({ color: '#6f6c66', roughness: 0.95, userData: { envScale: 0.2 } });
  for (const r of roads) {
    const top: number[] = [], uv: number[] = [], idx: number[] = [], side: number[] = [], sidx: number[] = [], N = r.p.length;
    for (let i = 0; i < N; i++) {
      const a = r.p[Math.max(0, i - 1)], b = r.p[Math.min(N - 1, i + 1)], t = b.clone().sub(a).normalize(), nx = -t.y, nz = t.x, y = r.y[i] + 0.06;
      for (const sg of [-1, 1]) { const x = r.p[i].x + nx * sg * r.wv[i] / 2, z = r.p[i].y + nz * sg * r.wv[i] / 2; top.push(x, y, z); uv.push(sg < 0 ? 0 : 1, r.s[i] / r.w); side.push(x, y, z, x, y - 0.4, z); }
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
  // 西泠桥（同主地图：浅灰花岗石拱桥，尺寸 data/features/xilingqiao.json）+ 东南头 6 米落地石板
  const L = new THREE.TextureLoader(), base = import.meta.env.BASE_URL;
  const wt = L.load(`${base}textures/stone/wall.jpg`), dt = L.load(`${base}textures/stone/deck.jpg`);
  for (const t of [wt, dt]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; }
  const sm = (map: THREE.Texture, c: string) => new THREE.MeshStandardMaterial({ map, color: c, roughness: 0.92, userData: { envScale: 0.25 } });
  const xb = createArchBridge({ ...(xq as unknown as Parameters<typeof createArchBridge>[0]), profile: 'arc' }, { wall: sm(wt, '#e8e6e0'), deck: sm(dt, '#bdbab4'), ring: sm(wt, '#efece6') }, 9);
  xb.position.set(XP.x, 0, XP.z); xb.rotation.y = headingToRotationY(XP.heading); xb.name = '西泠桥'; scene.add(xb);
}

if (query.has('debug')) for (const [x, z] of [zA, zE, xEnd]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 12), new THREE.MeshBasicMaterial({ color: 'red' })); m.position.set(x, 6, z); scene.add(m); } // 桥头标记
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
