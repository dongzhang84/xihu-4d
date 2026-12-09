import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildSpeciesTree, speciesLeafTexture, type Species } from '../generators/speciesTree';
import { rng } from '../generators/tree';
import { barkMaterial, createLeafMaterial } from './vegetation';
import { valueNoise, type Placement } from './hillPlanting';
import { runCalc } from './calcWorker';
import { hillColorPixels, yueMask, gushanExclude, MASKS, EXCLUDES, type HillPixelJob } from './hillColorCore';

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

/** 颜色图的粗网格：覆盖度先在 5 米一格上算（每点要取 10 次地形高），像素上插值；只有细的斑点逐像素算。原来逐像素算，主地图加载多 0.7 秒（12-04）。
 *  要读地形，只能在主线程算 */
function hillColorJob(o: HillDetailOpts, kind: 'data' | 'color'): HillPixelJob {
  const { box, heightAt: H } = o, CP = o.px ?? 1.25;
  const cw = Math.round((box.x1 - box.x0) / CP), ch = Math.round((box.z1 - box.z0) / CP);
  const GC = 5, gw = Math.ceil((box.x1 - box.x0) / GC) + 2, gh = Math.ceil((box.z1 - box.z0) / GC) + 2;
  const gRock = new Float32Array(gw * gh), gScrub = new Float32Array(gw * gh), gY = new Float32Array(gw * gh);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    const x = box.x0 + i * GC, z = box.z0 + j * GC, y = H(x, z), c = baoshiCover(H, x, z, y), k = j * gw + i;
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
  const d = named ? await runCalc<Uint8ClampedArray<ArrayBuffer>>('北山颜色图', { type: 'hill', job, mask: o.maskName, exclude: o.excludeName }) : null;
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
