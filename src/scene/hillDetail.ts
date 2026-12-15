import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildSpeciesTree, speciesLeafTexture, type Species } from '../generators/speciesTree';
import { rng } from '../generators/tree';
import { barkMaterial, createLeafMaterial } from './vegetation';
import { valueNoise, type Placement } from './hillPlanting';
import { runCalc } from './calcWorker';
import { hillColorPixels, yueMask, gushanExclude, lingyinMask, tianzhuMask, MASKS, EXCLUDES, type HillPixelJob } from './hillColorCore';
export { lingyinMask, tianzhuMask };

/**
 * 近山"着色为主"（2026-12-04 用户审过宝石山效果图 design/baoshi.html ?mode=c："可以，就这么画"）。
 * 照 1906–1919 老照片：灌丛毯子、草坡、裸岩画在一张地面颜色图上（叠在地形上，terrain.ts setTerrainOverlay）；
 * 立体的只留看得出形状的：山脚成团的树、山脊孤松、山顶标志物边一丛树、灌丛里零星小树、山脊大岩石。
 * 先做宝石山；别的山以后按同样办法加（每座山自己的覆盖规则）。
 */
export interface HillDetailOpts {
  box: { x0: number; x1: number; z0: number; z1: number };
  heightAt: (x: number, z: number) => number;
  /** 山顶标志物（保俶塔）：塔基留空、旁边一丛树 */
  summit?: { x: number; z: number };
  /** 这些地方不算这座山（孤山等）：颜色图 alpha 0、不种 */
  exclude?: (x: number, z: number) => boolean;
  /** 渐变的让开（0 = 完全不算这座山、1 = 照常），乘在 alpha 上；景点四周用，免得一条硬边 */
  mask?: (x: number, z: number) => number;
  /** mask、exclude 是 hillColorCore.ts 里哪一个（Worker 按名字找回同一个函数）。没写就只能在主线程算 */
  maskName?: keyof typeof MASKS;
  excludeName?: keyof typeof EXCLUDES;
  /** 颜色图一个像素几米 */
  px?: number;
  /** 覆盖规则：默认宝石山（baoshiCover）；'xizhao' = 夕照山（12-14）：整座山连片林子，塔脚一圈空地 */
  cover?: 'baoshi' | 'xizhao' | 'lingyin';
  /** Worker 里记的名字 */
  label?: string;
  seed?: number;
}

const ss = THREE.MathUtils.smoothstep;

/**
 * 北山一整片（2026-12-04 用户："从宝石山一直到岳王庙后面的几个山头，要不要用宝石山同样的方式渲染"——"开始吧"）：
 * 宝石山原来的框（保俶塔往西 800 米）正好切在栖霞岭东头（x −1151），往西是一棵棵随机小树，湖上看北山半中间换画法。
 * 框往西拉到 x −2050（栖霞岭两个山头 x −1212、−1550，高 118、123 米；岳王庙西边一道 70 米的山岗），往南到 z 760（岳王庙后山坡的山脚）。
 * 让开：孤山（同原来）、岳王庙庙区外 20 米（庙里地面、树是景点自己的）。west = false 是原来只有宝石山的框（效果图对照）。
 */
export function beishanOpts(heightAt: (x: number, z: number) => number, summit: { x: number; z: number }, west = true): HillDetailOpts {
  // 岳王庙让开、孤山不算：函数在 hillColorCore.ts（颜色图放到 Worker 里算，Worker 按名字找回同一个函数）
  return {
    box: west ? { x0: -2050, x1: summit.x + 500, z0: summit.z - 480, z1: 760 } : { x0: summit.x - 800, x1: summit.x + 500, z0: summit.z - 480, z1: summit.z + 720 },
    heightAt, summit, px: 1.25,
    exclude: gushanExclude, excludeName: 'gushan',
    mask: west ? yueMask : undefined, maskName: west ? 'yue' : undefined,
  };
}

/** 宝石山的地面覆盖：中下坡大面积灌丛、上坡和凸起处多岩石（照片；通用 hillCover 只认陡坡，宝石山判不出岩石） */
export function baoshiCover(H: (x: number, z: number) => number, x: number, z: number, y: number) {
  const R = 30, ar = (H(x + R, z) + H(x - R, z) + H(x, z + R) + H(x, z - R)) / 4, vl = Math.max(-1, Math.min(1, (ar - y) / 8));
  const sl = Math.hypot(H(x + 5, z) - H(x - 5, z), H(x, z + 5) - H(x, z - 5)) / 10;
  const patch = valueNoise(x / 90, z / 90, 21), fine = valueNoise(x / 9, z / 9, 31);
  const rock = Math.min(1, ss(y, 45, 72) * (0.45 + 0.55 * ss(-vl, -0.05, 0.45)) * (0.6 + 0.6 * valueNoise(x / 40, z / 40, 13)) + 0.6 * ss(sl, 0.5, 0.9));
  const scrub = Math.min(1, 1.25 * ss(y, 10, 20) * (1 - 0.7 * ss(y, 55, 80)) * (0.45 + 0.55 * patch + 0.3 * Math.max(0, vl)) * (1 - rock * 0.7));
  return { rock, scrub, mottle: fine, vl, sl };
}

/**
 * 夕照山的地面覆盖（2026-12-14 用户："照宝石山的办法做"，"树写意、象征性弄弄就行了"）：
 * 二我轩明信片约 1910 整座山是连片的阔叶林，看不见地面；布里斯托 1920 塔脚一圈是空地、草和矮灌木。
 * 所以海拔 8 米以上连片墨绿（斑块深浅），塔脚 16 米内是草地、到 26 米渐变回林子；岩石只零星几块。
 */
export function xizhaoCover(_H: (x: number, z: number) => number, x: number, z: number, y: number, summit?: { x: number; z: number }) {
  const patch = valueNoise(x / 60, z / 60, 41), fine = valueNoise(x / 9, z / 9, 31);
  const dTop = summit ? Math.hypot(x - summit.x, z - summit.z) : Infinity;
  const clear = ss(dTop + 6 * (valueNoise(x / 8, z / 8, 43) - 0.5), 16, 26); // 塔脚空地，边撕毛
  const rock = 0.5 * ss(valueNoise(x / 25, z / 25, 44), 0.8, 0.95) * ss(y, 15, 30) * clear;
  const gap = ss(valueNoise(x / 16, z / 16, 45) + 0.25 * (patch - 0.5), 0.2, 0.38); // 林间零星的小空地、浅色树冠（宝石山那种一丛丛、深浅斑驳；全盖满远看是一层糊的）
  const scrub = Math.min(1, ss(y, 7, 13) * (0.65 + 0.45 * patch) * (0.35 + 0.65 * gap) * clear * (1 - rock));
  return { rock, scrub, mottle: fine, vl: 0, sl: 0 };
}

/** 四周 150 米八个方向的最低处 */
function lowAround(H: (x: number, z: number) => number, x: number, z: number): number {
  let lo = H(x, z); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; lo = Math.min(lo, H(x + 150 * Math.cos(a), z + 150 * Math.sin(a))); } return lo;
}
/** lowAround 先按 25 米一格算成小表再双线性插值（12-15 手机上"灵隐山色"一段 0.62 秒，超 0.5：逐格算要上百万次取高度） */
export function lowMap(H: (x: number, z: number) => number, box: { x0: number; x1: number; z0: number; z1: number }): (x: number, z: number) => number {
  const S = 25, nx = Math.ceil((box.x1 - box.x0) / S) + 2, nz = Math.ceil((box.z1 - box.z0) / S) + 2, L = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) L[j * nx + i] = lowAround(H, box.x0 + i * S, box.z0 + j * S);
  return (x, z) => {
    const fi = Math.max(0, Math.min(nx - 1.001, (x - box.x0) / S)), fj = Math.max(0, Math.min(nz - 1.001, (z - box.z0) / S)), i = Math.floor(fi), j = Math.floor(fj), u = fi - i, w = fj - j, k = j * nx + i;
    return L[k] * (1 - u) * (1 - w) + L[k + 1] * u * (1 - w) + L[k + nx] * (1 - u) * w + L[k + nx + 1] * u * w;
  };
}

/**
 * 灵隐一带（2026-12-15）：谷底本身海拔 40–70 米，宝石山、夕照山按海拔分山坡的规则会把谷底也涂满，这里按"比四周最低处高出多少"分：
 * 高出 5 米起渐变成灌丛，凹处（山沟）灌丛更密；陡处、凸的山脊露石，飞来峰（寺南，石灰岩）一圈露石多
 */
export function lingyinCover(H: (x: number, z: number) => number, x: number, z: number, y: number, low?: (x: number, z: number) => number, pre?: { ar: number; sl: number }) {
  const rel = y - Math.min(y, low ? low(x, z) : lowAround(H, x, z));
  const R = 30, ar = pre ? pre.ar : (H(x + R, z) + H(x - R, z) + H(x, z + R) + H(x, z - R)) / 4, vl = Math.max(-1, Math.min(1, (ar - y) / 8));
  const sl = pre ? pre.sl : Math.hypot(H(x + 5, z) - H(x - 5, z), H(x, z + 5) - H(x, z - 5)) / 10;
  const patch = valueNoise(x / 80, z / 80, 71), fine = valueNoise(x / 9, z / 9, 31);
  const feilai = 1 - ss(Math.hypot(x + 4800, z - 2290), 90, 170);
  const rock = Math.min(1, 0.55 * ss(sl, 0.55, 0.95) + ss(-vl, 0.15, 0.6) * ss(rel, 30, 70) * (0.25 + 0.5 * valueNoise(x / 35, z / 35, 72)) + feilai * ss(rel, 6, 20) * (0.3 + 0.5 * valueNoise(x / 18, z / 18, 73)));
  const scrub = Math.min(1, (0.4 + 0.6 * ss(rel, 5, 18)) * (0.55 + 0.45 * patch + 0.3 * Math.max(0, vl)) * (1 - rock * 0.7)); // 谷底也铺浅一点的灌丛（12-15，原来留成一整片浅绿，像一块）
  return { rock, scrub, mottle: fine, vl, sl };
}

/** 颜色图的粗网格：覆盖度先在 5 米一格上算（每点要取 10 次地形高），像素上插值；只有细的斑点逐像素算。原来逐像素算，主地图加载多 0.7 秒（12-04）。
 *  要读地形，只能在主线程算 */
function hillColorJob(o: HillDetailOpts, kind: 'data' | 'color'): HillPixelJob {
  const { box, heightAt: H } = o, CP = o.px ?? 1.25;
  const cw = Math.round((box.x1 - box.x0) / CP), ch = Math.round((box.z1 - box.z0) / CP);
  const GC = 5, gw = Math.ceil((box.x1 - box.x0) / GC) + 2, gh = Math.ceil((box.z1 - box.z0) / GC) + 2;
  const gRock = new Float32Array(gw * gh), gScrub = new Float32Array(gw * gh), gY = new Float32Array(gw * gh);
  // 灵隐：先取一张外扩 6 格（30 米）的高度表，坡度（±5 米）、四周平均（±30 米）都从表里取，不再逐格读地形（手机上这一段超 0.5 秒）
  const low = o.cover === 'lingyin' ? lowMap(H, box) : undefined, M = 6, ew = gw + 2 * M, Y = low ? new Float32Array(ew * (gh + 2 * M)) : undefined;
  if (Y) for (let j = 0; j < gh + 2 * M; j++) for (let i = 0; i < ew; i++) Y[j * ew + i] = H(box.x0 + (i - M) * GC, box.z0 + (j - M) * GC);
  const yA = (i: number, j: number) => Y![(j + M) * ew + i + M];
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    const x = box.x0 + i * GC, z = box.z0 + j * GC, y = Y ? yA(i, j) : H(x, z), k = j * gw + i;
    const c = o.cover === 'xizhao' ? xizhaoCover(H, x, z, y, o.summit) : o.cover === 'lingyin' ? lingyinCover(H, x, z, y, low, { ar: (yA(i + M, j) + yA(i - M, j) + yA(i, j + M) + yA(i, j - M)) / 4, sl: Math.hypot(yA(i + 1, j) - yA(i - 1, j), yA(i, j + 1) - yA(i, j - 1)) / 10 }) : baoshiCover(H, x, z, y);
    gRock[k] = c.rock; gScrub[k] = c.scrub; gY[k] = y;
  }
  return { box: { ...box }, CP, cw, ch, GC, gw, gh, gRock, gScrub, gY, kind };
}
function hillColorTexture(job: HillPixelJob, d: Uint8ClampedArray<ArrayBuffer>): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = job.cw; cv.height = job.ch;
  cv.getContext('2d')!.putImageData(new ImageData(d, job.cw, job.ch), 0, 0);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = job.kind === 'data' ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.anisotropy = 8; t.premultiplyAlpha = false;
  return t;
}

/** 地面颜色图（sRGB，第 0 行是 z0）。alpha：山上 1，山脚（海拔 3–8 米）、框边 60 米内渐变到 0，exclude 处 0 */
export function hillColorMap(o: HillDetailOpts, kind: 'data' | 'color' = 'data'): THREE.CanvasTexture {
  // 'data'（主地图）：r 灌丛、g 裸岩、b 深浅、a 盖多少，地形着色器用细贴图按它混（12-04 第二版，近看不糊）；
  // 'color'（效果图页面，没有地形贴图）：直接是地面颜色
  const job = hillColorJob(o, kind), d = new Uint8ClampedArray(job.cw * job.ch * 4);
  hillColorPixels(job, d, o.mask, o.exclude);
  return hillColorTexture(job, d);
}

/** 同 hillColorMap，逐像素那一圈放到 Web Worker 里算（主地图用，2026-12-08 Part VI 第 9 节）：粗网格在主线程先算好（要读当时的地形），
 *  像素在另一个 CPU 核上和随后的景点同时算，结果逐位相同。没有 Worker、mask/exclude 不是有名字的那几个、Worker 出错时，退回主线程算 */
/** 同 hillColorMap，逐像素那一圈放到 Web Worker 里算（主地图用，2026-12-08 Part VI 第 9 节）：粗网格在主线程先算好（要读当时的地形），
 *  像素在另一个 CPU 核上和随后的景点同时算，结果逐位相同。没有 Worker、mask/exclude 不是有名字的那几个、Worker 出错时，退回主线程算 */
export async function hillColorMapAsync(o: HillDetailOpts, kind: 'data' | 'color' = 'data'): Promise<THREE.CanvasTexture> {
  const job = hillColorJob(o, kind);
  const named = (!o.mask || (o.maskName && MASKS[o.maskName] === o.mask)) && (!o.exclude || (o.excludeName && EXCLUDES[o.excludeName] === o.exclude));
  const d = named ? await runCalc<Uint8ClampedArray<ArrayBuffer>>(o.label ?? '北山颜色图', { type: 'hill', job, mask: o.maskName, exclude: o.excludeName }) : null;
  if (d) return hillColorTexture(job, d);
  const d2 = new Uint8ClampedArray(job.cw * job.ch * 4); hillColorPixels(job, d2, o.mask, o.exclude);
  return hillColorTexture(job, d2);
}

/** 这一点归这座山管（颜色图盖住、原来的随机植被要清掉）：同 alpha > 0.5 */
export function hillOwns(o: HillDetailOpts, x: number, z: number): boolean {
  const { box } = o;
  if (x < box.x0 + 30 || x > box.x1 - 30 || z < box.z0 + 30 || z > box.z1 - 30) return false;
  if (o.exclude?.(x, z)) return false;
  if (o.mask && o.mask(x, z) < 0.5) return false;
  return o.heightAt(x, z) > 5.5;
}

/** 岩石：变形的二十面体，偏红深灰褐的凝灰岩（"宝石流霞"），竖向略压、嵌进坡里 */
const rockGeos = () => [0, 1, 2, 3].map((s) => {
  const g = new THREE.IcosahedronGeometry(1, 2), pa = g.getAttribute('position') as THREE.BufferAttribute, rr = rng(300 + s);
  const bumps = Array.from({ length: 6 }, () => [rr() * 2 - 1, rr() * 2 - 1, rr() * 2 - 1, rr() * 0.35] as const);
  for (let i = 0; i < pa.count; i++) {
    const p = new THREE.Vector3().fromBufferAttribute(pa, i).normalize();
    let k = 1 + 0.12 * (valueNoise(p.x * 3 + s, p.z * 3 + p.y, 50) - 0.5) * 2;
    for (const [bx, by, bz, a] of bumps) k += a * Math.max(0, p.dot(new THREE.Vector3(bx, by, bz).normalize()) - 0.6);
    p.multiplyScalar(k); p.y *= 0.8; pa.setXYZ(i, p.x * (1.15 + (s % 2) * 0.25), p.y, p.z);
  }
  g.computeVertexNormals(); return mergeGeometries([g.toNonIndexed()]);
});

/** 立体的东西：山脚成团的树、山顶标志物边一丛树、山脊孤松和大岩石、灌丛里零星小树、草坡偶尔一棵松 */
export function createHillDetail(o: HillDetailOpts): { group: THREE.Group; counts: Record<string, number> } {
  const { box, heightAt: H } = o, r = rng(o.seed ?? 2026), grp = new THREE.Group(); grp.name = '近山着色为主·立体';
  const T: Record<Species, Placement[]> = { pine: [], kuzhu: [], sweetgum: [], camphor: [], bamboo: [] }, rocks: Placement[] = [];
  const pick = (v: number): Species => (v < 0.35 ? 'kuzhu' : v < 0.65 ? 'camphor' : v < 0.85 ? 'sweetgum' : 'pine');
  for (let x = box.x0; x < box.x1; x += 4) for (let z = box.z0; z < box.z1; z += 4) {
    const px = x + r() * 4, pz = z + r() * 4, u = r(), v = r(), sc = r(), rot = r() * Math.PI * 2;
    if (!hillOwns(o, px, pz)) continue;
    const y = H(px, pz), cv = baoshiCover(H, px, pz, y);
    const dTop = o.summit ? Math.hypot(px - o.summit.x, pz - o.summit.z) : Infinity;
    if (dTop < 14) continue; // 塔基
    if (dTop < 55 && y > 40) { if (u < 0.05) T[v < 0.6 ? 'kuzhu' : 'camphor'].push({ x: px, y: y - 0.3, z: pz, scale: 0.7 + sc * 0.4, rot }); continue; }
    if (y < 14) { if (valueNoise(px / 70, pz / 70, 5) > 0.45 && u < 0.09) T[pick(v)].push({ x: px, y: y - 0.3, z: pz, scale: 0.8 + sc * 0.45, rot }); continue; }
    if (cv.rock > 0.45) {
      if (u < 0.05 * cv.rock * (0.3 + valueNoise(px / 22, pz / 22, 9))) rocks.push({ x: px, y: y - 0.4, z: pz, scale: 1.3 + sc * sc * 2.4, rot });
      else if (cv.vl < -0.3 && u < 0.058) T.pine.push({ x: px, y: y - 0.3, z: pz, scale: 0.6 + sc * 0.45, rot });
      continue;
    }
    if (cv.scrub > 0.35 && u < 0.004) T[v < 0.6 ? 'pine' : 'kuzhu'].push({ x: px, y: y - 0.3, z: pz, scale: 0.45 + sc * 0.35, rot });
    else if (u < 0.0015) T.pine.push({ x: px, y: y - 0.3, z: pz, scale: 0.6 + sc * 0.4, rot });
  }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3(), pv = new THREE.Vector3();
  const inst = (geo: THREE.BufferGeometry, mat: THREE.Material, items: Placement[], tint?: () => THREE.Color) => {
    if (!items.length) return;
    const im = new THREE.InstancedMesh(geo, mat, items.length);
    items.forEach((p, i) => { q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.rot); sv.setScalar(p.scale); im.setMatrixAt(i, m4.compose(pv.set(p.x, p.y, p.z), q, sv)); if (tint) im.setColorAt(i, tint()); });
    im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); grp.add(im);
  };
  const bark = barkMaterial(), tr = rng(91);
  (Object.keys(T) as Species[]).forEach((k, ki) => {
    if (!T[k].length) return;
    const lm = createLeafMaterial(0xffffff, speciesLeafTexture(k));
    for (let v = 0; v < 3; v++) {
      const part = T[k].filter((_, i) => i % 3 === v); if (!part.length) continue;
      const g = buildSpeciesTree(k, 5000 + ki * 97 + v * 13, { detail: 'low' });
      inst(g.leaves, lm, part, () => new THREE.Color().setHSL(0.25, 0.1, 0.86 + tr() * 0.14));
      inst(g.trunk, bark, part);
    }
  });
  const rockMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, userData: { envScale: 0.4 } }), rt = rng(88);
  rockGeos().forEach((g, s) => inst(g, rockMat, rocks.filter((_, i) => i % 4 === s), () => new THREE.Color().setHSL(0.05 + rt() * 0.04, 0.12 + rt() * 0.1, 0.13 + rt() * 0.08)));
  return { group: grp, counts: { 树: Object.values(T).reduce((a, L) => a + L.length, 0), 岩石: rocks.length } };
}

/**
 * 夕照山立体的树（2026-12-14 用户："一棵树都没有也不行"，"看雷峰夕照的老照片再做决定"）。照宝石山"立体的只留看得出形状的"：
 * 布里斯托、1911 照片集《雷峰夕照》从湖上看，山脊天际线上一棵棵树冠突出来，塔右边（东）一丛；波尔希曼 1906–09 从南屏山看，南坡林子里看得出树干。
 * 所以只种三种：山脊一排（隔 9 米左右、六成有）、塔东边一丛、林子里零星小树，都只在塔四周 90 米内（塔所在的山头）；塔脚 18 米内、夕照寺、白云庵、南屏碑亭四周不种。
 * 两种树（苦槠两个样子、马尾松一个），一共 4 组实例，绘制次数加得很少。
 */
export function createXizhaoTrees(H: (x: number, z: number) => number, summit: { x: number; z: number }, avoid: [number, number, number][]): { group: THREE.Group; count: number } {
  const r = rng(1915), grp = new THREE.Group(); grp.name = '夕照山·树';
  const T: Placement[][] = [[], [], []]; // 苦槠 a、苦槠 b、马尾松
  // 12-14 用户："树种得太蔓延了，只要在雷峰塔那个山头种树就行"：只种塔四周 90 米内、海拔 15 米以上，西头、东头的山头只着色不种
  const ok = (x: number, z: number) => { const d = Math.hypot(x - summit.x, z - summit.z); return d > 18 && d < 90 && H(x, z) > 15 && avoid.every(([ax, az, ar]) => Math.hypot(x - ax, z - az) > ar); };
  const put = (x: number, z: number, scale: number, pine = false) => { if (!ok(x, z)) return; T[pine ? 2 : r() < 0.5 ? 0 : 1].push({ x, y: H(x, z) - 0.3, z, scale, rot: r() * Math.PI * 2 }); };
  // 山脊：每隔约 9 米找这一列最高的地方
  for (let x = summit.x - 90; x <= summit.x + 90; x += 7 + r() * 4) {
    let bz = 0, by = -1; for (let z = 2880; z <= 3160; z += 4) { const y = H(x, z); if (y > by) { by = y; bz = z; } }
    if (by > 18 && r() < 0.6) put(x + (r() - 0.5) * 4, bz + (r() - 0.5) * 10, 0.8 + r() * 0.45, r() < 0.2);
  }
  // 塔东边一丛（照片里塔右边）
  for (let i = 0; i < 7; i++) { const a = -0.6 + r() * 1.4, d = 20 + r() * 14; put(summit.x + Math.cos(a) * d, summit.z + Math.sin(a) * d, 0.75 + r() * 0.4); }
  // 林子里零星小树：12 米一格，坡上（海拔 12 米以上）一成左右
  for (let x = summit.x - 90; x < summit.x + 90; x += 12) for (let z = summit.z - 90; z < summit.z + 90; z += 12) {
    const px = x + r() * 12, pz = z + r() * 12, y = H(px, pz);
    if (y > 12 && r() < 0.1) put(px, pz, 0.5 + r() * 0.35, r() < 0.25);
  }
  instHillTrees(grp, T);
  return { group: grp, count: T[0].length + T[1].length + T[2].length };
}

/** 山上写意树：三组摆放（苦槠 a、苦槠 b、马尾松）做成实例，叶子提亮往黄绿拉（夕照山 12-14 定的颜色，南屏山同用） */
function instHillTrees(grp: THREE.Group, T: Placement[][], bright = 1): void {
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3(), pv = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), tr = rng(92);
  const inst = (geo: THREE.BufferGeometry, mat: THREE.Material, items: Placement[], tint?: () => THREE.Color) => {
    if (!items.length) return;
    const im = new THREE.InstancedMesh(geo, mat, items.length);
    items.forEach((p, i) => { q.setFromAxisAngle(up, p.rot); sv.setScalar(p.scale); im.setMatrixAt(i, m4.compose(pv.set(p.x, p.y, p.z), q, sv)); if (tint) im.setColorAt(i, tint()); });
    im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); grp.add(im);
  };
  const bark = barkMaterial();
  ([['kuzhu', 0, 7101], ['kuzhu', 1, 7102], ['pine', 2, 7103]] as [Species, number, number][]).forEach(([k, i, seed]) => {
    const g = buildSpeciesTree(k, seed, { detail: 'low' });
    // 12-14 用户："山下的树是淡绿色的，山上的树是深绿色的……区别那么大"：山上五种树的叶片贴图本来深绿，这里只给夕照山这几棵提亮、往黄绿拉，接近山下景点的树，留一点深浅（宝石山那套不动）
    inst(g.leaves, createLeafMaterial(0xffffff, speciesLeafTexture(k)), T[i], () => { const v = 0.9 + tr() * 0.2; return new THREE.Color(1.45 * v * bright, 1.55 * v * bright, 0.95 * v * bright); });
    inst(g.trunk, bark, T[i]);
  });
}

/** 南屏山（净慈寺背后，2026-12-15 用户：“山你可以稍微虚构一下……山跟别的山没什么太大区别”）：照夕照山，山脊一排、山头几丛、坡上零星，
 *  净慈寺、小有天园、寺后原有那片树林（jingcisi.json surround.forest）让开 */
export function createNanpingTrees(H: (x: number, z: number) => number, avoidBoxes: [number, number, number, number][]): { group: THREE.Group; count: number } {
  const r = rng(1916), grp = new THREE.Group(); grp.name = '南屏山·树';
  const T: Placement[][] = [[], [], []];
  const ok = (x: number, z: number) => H(x, z) > 18 && avoidBoxes.every(([x0, z0, x1, z1]) => x < x0 || x > x1 || z < z0 || z > z1);
  const put = (x: number, z: number, scale: number, pine = false) => { if (!ok(x, z)) return; T[pine ? 2 : r() < 0.5 ? 0 : 1].push({ x, y: H(x, z) - 0.3, z, scale, rot: r() * Math.PI * 2 }); };
  // 山脊：一丛一丛，不排成一条线（第一版每列一棵，像一排篱笆）。沿山脊每 6 米看一次，噪声高的地方才种，丛里前后错开
  for (let x = -760; x <= -40; x += 6) {
    if (valueNoise(x / 45, 3.7, 52) < 0.58) continue;
    let bz = 0, by = -1; for (let z = 3280; z <= 3950; z += 5) { const y = H(x, z); if (y > by) { by = y; bz = z; } }
    if (by > 30 && r() < 0.7) put(x + (r() - 0.5) * 8, bz + (r() - 0.5) * 26, 0.75 + r() * 0.5, r() < 0.3);
  }
  // 山头几丛：主峰、寺东南小山头、西南山头
  for (const [cx, cz, n] of [[-420, 3730, 9], [-110, 3420, 7], [-560, 3880, 7]] as [number, number, number][])
    for (let i = 0; i < n; i++) { const a = r() * Math.PI * 2, d = 6 + r() * 22; put(cx + Math.cos(a) * d, cz + Math.sin(a) * d, 0.75 + r() * 0.45, r() < 0.25); }
  // 坡上零星：14 米一格，约 4%（12-15 用户：“把山坡上的树稍微砍掉几棵”，原来 8%）
  for (let x = -760; x < 0; x += 14) for (let z = 3300; z < 3950; z += 14) {
    const px = x + r() * 14, pz = z + r() * 14;
    if (H(px, pz) > 25 && r() < 0.04) put(px, pz, 0.5 + r() * 0.35, r() < 0.3);
  }
  instHillTrees(grp, T);
  return { group: grp, count: T[0].length + T[1].length + T[2].length };
}

/** 灵隐、飞来峰、韬光、北高峰一带（2026-12-15，第一轮）：照南屏山，山脊、山头成丛；谷底、寺四周山脚成团（颜色浅一点）；坡上零星很少。
 *  holes：寺院让开（圆）。山上的用深色，山脚的提亮一点（12-15 定：院墙里、路边浅，山上深） */
export function createLingyinTrees(H: (x: number, z: number) => number, box: { x0: number; x1: number; z0: number; z1: number }, holes: [number, number, number][], more?: { mask: (x: number, z: number) => number; seed: number; name: string }): { group: THREE.Group; count: number } {
  const r = rng(more?.seed ?? 1917), grp = new THREE.Group(); grp.name = more?.name ?? '灵隐山·树'; // more：第二轮三天竺（12-15）按 mask 让开寺院
  const hill: Placement[][] = [[], [], []], foot: Placement[][] = [[], [], []];
  const lowAt = lowMap(H, box);
  const free = (x: number, z: number, pad: number) => x > box.x0 + 40 && x < box.x1 - 40 && z > box.z0 + 40 && z < box.z1 - 40 && holes.every(([cx, cz, cr]) => Math.hypot(x - cx, z - cz) > cr + pad) && (!more || more.mask(x, z) > 0.95);
  const put = (T: Placement[][], x: number, z: number, scale: number, pine: boolean) => T[pine ? 2 : r() < 0.5 ? 0 : 1].push({ x, y: H(x, z) - 0.3, z, scale, rot: r() * Math.PI * 2 });
  const clump = (T: Placement[][], cx: number, cz: number, n: number, rad: number, pad: number, pineP: number) => { for (let i = 0; i < n; i++) { const a = r() * Math.PI * 2, d = rad * Math.sqrt(r()), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d; if (free(x, z, pad)) put(T, x, z, 0.75 + r() * 0.5, r() < pineP); } };
  // 山脊、山头：20 米一格找局部最高（比四周 40 米都高）、比谷底高 40 米以上的点，按噪声成丛
  for (let x = box.x0 + 40; x < box.x1 - 40; x += 20) for (let z = box.z0 + 40; z < box.z1 - 40; z += 20) {
    const y = H(x, z), ridge = (H(x + 40, z) < y && H(x - 40, z) < y) || (H(x, z + 40) < y && H(x, z - 40) < y);
    if (!ridge || y - lowAt(x, z) < 40 || valueNoise(x / 70, z / 70, 81) < 0.55 || r() > 0.5) continue;
    clump(hill, x, z, 2 + Math.floor(r() * 3), 10, 10, 0.35);
  }
  // 山脚、谷底成团：寺四周外圈、比谷底高 0–25 米的地方，噪声高处一团 4–8 棵
  for (let x = box.x0 + 40; x < box.x1 - 40; x += 30) for (let z = box.z0 + 40; z < box.z1 - 40; z += 30) {
    if (H(x, z) - lowAt(x, z) > 25 || valueNoise(x / 60, z / 60, 82) < 0.62 || r() > 0.45) continue; // 顺序别改：改了随机数序列，树就挪位置
    clump(foot, x + (r() - 0.5) * 20, z + (r() - 0.5) * 20, 4 + Math.floor(r() * 5), 14, 15, 0.15);
  }
  // 坡上零星：很少（南屏山的教训）
  for (let x = box.x0 + 40; x < box.x1 - 40; x += 16) for (let z = box.z0 + 40; z < box.z1 - 40; z += 16) {
    const px = x + r() * 16, pz = z + r() * 16;
    if (r() < 0.025 && H(px, pz) - lowAt(px, pz) > 25 && free(px, pz, 10)) put(hill, px, pz, 0.5 + r() * 0.35, r() < 0.3);
  }
  const g1 = new THREE.Group(), g2 = new THREE.Group(); instHillTrees(g1, hill); instHillTrees(g2, foot); grp.add(g1, g2);
  const n = (T: Placement[][]) => T[0].length + T[1].length + T[2].length;
  return { group: grp, count: n(hill) + n(foot) };
}
