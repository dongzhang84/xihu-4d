import type { Species } from '../generators/speciesTree';

/**
 * 山上种树的两种规则（2026-12-04 用户："成团种 只对远山吗，还是近处的一样做？"→"你先不要画在 3D 里，帮我画效果图建模，我来 review"）。
 * - 'uniform'：现在主场景的种法（vegetation.ts）：8 米一格随机撒，"成片"因子只在 0.5–1.5 倍之间调，远看均匀，像撒芝麻；
 * - 'cluster'：成团种：大尺度斑块 + 地形（山坳、山脚多，山脊、陡坡少）算一个"成林分"，过阈值的地方成片密林，其余大片草坡留空，
 *   山脊上零星孤松（近山的剪影），灌木只在林子边上和零星几处。总棵数和 uniform 差不多。
 * 样板页 design/hills.html。审过以后再换进 vegetation.ts（近山、远山同一套）。
 */
export interface Placement { x: number; y: number; z: number; scale: number; rot: number }
export interface PlantResult { species: Record<Species, Placement[]>; shrubs: Placement[] }

/** 值噪声（0–1），平滑插值；seed 区分不同用途 */
export function valueNoise(x: number, y: number, seed = 0) {
  const h = (i: number, j: number) => { const s = Math.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453; return s - Math.floor(s); };
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
}
const fbm = (x: number, y: number, seed: number) => 0.55 * valueNoise(x, y, seed) + 0.3 * valueNoise(x * 2.1, y * 2.1, seed + 1) + 0.15 * valueNoise(x * 4.3, y * 4.3, seed + 2);
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * 照老照片的地面覆盖（2026-12-04，docs/research/山上的树.md"老照片里的山"）：0–1。
 * scrub = 连成片的低矮灌丛（山坳、山脚、背光坡多，上坡渐稀成草坡）；rock = 裸岩（陡处、山脊）。lx、lz 是这片地自己的坐标
 */
export function hillCover(lx: number, lz: number, y: number, valley: number, slope: number, peak: number) {
  const elev = Math.min(1, y / peak);
  const scrub = smooth(0.32, 0.6, 0.55 * fbm(lx / 160, lz / 160, 21) + 0.3 * Math.max(0, valley + 0.3) + 0.35 * (1 - elev) - 0.1);
  const rock = Math.min(1, smooth(0.5, 0.85, slope) + 0.6 * smooth(0.45, 0.9, -valley) * smooth(0.55, 0.9, elev));
  return { scrub, rock, mottle: valueNoise(lx / 9, lz / 9, 31) };
}

export function plantHills(o: {
  x0: number; x1: number; z0: number; z1: number; step?: number;
  heightAt: (x: number, z: number) => number; rng: () => number; mode: 'uniform' | 'cluster' | 'photo';
  /** 山顶大致多高（算"山脚"用） */ peak: number;
  /** 海拔低于这个不种（湖边平地） */ minY?: number;
  /** 斑块噪声的横向偏移（不同的山取不同的斑块） */ noiseOffset?: number;
}): PlantResult {
  const step = o.step ?? 8, r = o.rng, H = o.heightAt, minY = o.minY ?? 10;
  const species: Record<Species, Placement[]> = { pine: [], kuzhu: [], sweetgum: [], camphor: [], bamboo: [] };
  const shrubs: Placement[] = [];
  const slope = (x: number, z: number) => Math.hypot(H(x + 4, z) - H(x - 4, z), H(x, z + 4) - H(x, z - 4)) / 8;
  const pick = (low: boolean, v: number): Species => (low ? (v < 0.3 ? 'pine' : v < 0.6 ? 'kuzhu' : v < 0.8 ? 'camphor' : 'sweetgum') : (v < 0.7 ? 'pine' : v < 0.9 ? 'kuzhu' : 'sweetgum'));
  const put = (k: Species, x: number, y: number, z: number) => species[k].push({ x, y: y - 0.3, z, scale: 0.72 + r() * 0.5, rot: r() * Math.PI * 2 });
  const shrub = (x: number, y: number, z: number) => shrubs.push({ x, y: y - 0.3, z, scale: 0.7 + r() * 0.8, rot: r() * Math.PI * 2 });
  for (let x = o.x0; x < o.x1; x += step) for (let z = o.z0; z < o.z1; z += step) {
    const px = x + r() * step, pz = z + r() * step, y = H(px, pz);
    if (y < minY) continue;
    const sl = slope(px, pz);
    if (sl > 0.9) continue;
    const low = y < 35, u = r(), v = r();
    if (o.mode === 'uniform') { // 同 vegetation.ts（3 倍）
      const g = 0.5 + 0.5 * Math.sin(px / 210 + Math.sin(pz / 170) * 1.7) * Math.cos(pz / 190 + Math.sin(px / 260) * 1.3);
      if (u < 0.022 * 3 * (1 - sl) * (0.5 + g)) put(pick(low, v), px, y, pz);
      else if (u < 0.3 * (0.4 + 0.6 * g) * (1 - sl * 0.7)) shrub(px, y, pz);
      continue;
    }
    if (o.mode === 'photo') { // 照老照片：地面是灌丛毯子（着色），树只在山脚、山坳成团，山脊零星孤松，灌丛里撒低矮灌木
      const R2 = 40, ar = (H(px + R2, pz) + H(px - R2, pz) + H(px, pz + R2) + H(px, pz - R2)) / 4, vl = Math.max(-1, Math.min(1, (ar - y) / 10));
      const lx = px - o.x0 + (o.noiseOffset ?? 0), lz = pz - o.z0, cov = hillCover(lx, lz, y, vl, sl, o.peak), el = y / o.peak;
      const grove = fbm(lx / 260, lz / 260, 41) * 0.6 + 0.35 * Math.max(0, vl) + 0.3 * (1 - el) * (el < 0.3 ? 1 : 0.3);
      if (cov.rock > 0.6) { if (u < 0.002) put('pine', px, y, pz); continue; }
      if (grove > 0.62) { // 山脚、山坳成团的林子
        if (vl > 0.15 && y < 60 && fbm(lx / 120, lz / 120, 11) > 0.6) { if (u < 0.35) put('bamboo', px, y, pz); continue; }
        if (u < 0.28 * smooth(0.62, 0.75, grove)) { put(pick(low, v), px, y, pz); continue; }
      }
      if (vl < -0.35 && u < 0.006) { put('pine', px, y, pz); continue; } // 山脊孤松
      if (u < 0.0015) { put('pine', px, y, pz); continue; } // 坡上偶尔一棵
      if (cov.scrub > 0.45 && v < 0.3 * cov.scrub) shrubs.push({ x: px, y: y - 0.35, z: pz, scale: 0.45 + r() * 0.45, rot: r() * Math.PI * 2 }); // 灌丛里低矮的灌木
      continue;
    }
    // 成团：斑块（几百米）+ 山坳（比四周低）+ 山脚（低处）− 陡坡 − 山脊
    const R = 40, around = (H(px + R, pz) + H(px - R, pz) + H(px, pz + R) + H(px, pz - R)) / 4, valley = Math.max(-1, Math.min(1, (around - y) / 10));
    const lx = px - o.x0 + (o.noiseOffset ?? 0), lz = pz - o.z0; // 斑块按这片地自己的坐标（样板页两座山对调位置结果不变；主场景传 0）
    const patch = fbm(lx / 380, lz / 380, 7), elev = Math.min(1, y / o.peak);
    const score = 0.72 * patch + 0.3 * valley + 0.2 * (1 - elev) - 0.35 * sl;
    const T = 0.6, inGrove = score > T, edge = score > T - 0.06 && !inGrove;
    if (inGrove) {
      const dens = 0.19 + 0.34 * smooth(T, T + 0.15, score); // 林子里头密、边上疏
      if (valley > 0.1 && y < 60 && fbm(lx / 120, lz / 120, 11) > 0.6) { if (u < dens * 1.6) put('bamboo', px, y, pz); continue; } // 山坳里成片毛竹
      if (u < dens) put(pick(low, v), px, y, pz);
      else if (u < dens + 0.05) shrub(px, y, pz);
    } else if (edge) {
      if (u < 0.05) put(pick(low, v), px, y, pz); else if (u < 0.3) shrub(px, y, pz); // 林缘：灌木多、零星树
    } else if (valley < -0.35 && u < 0.012) put('pine', px, y, pz); // 山脊孤松（剪影）
    else if (u < 0.0035) put('pine', px, y, pz); // 草坡上偶尔一棵
    else if (u < 0.02) shrub(px, y, pz);
  }
  return { species, shrubs };
}
