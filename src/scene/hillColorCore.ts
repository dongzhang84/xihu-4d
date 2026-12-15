import { MathUtils } from 'three';

/**
 * 北山地面颜色图逐像素那一圈（2026-12-08 普通电脑优化 Part VI 第 9 节）：从 hillDetail.ts hillColorMap 原样搬出来，
 * 主线程（效果图页面、没有 Worker 时）和 Web Worker（hillColor.worker.ts，主地图）用同一份，结果逐位相同。
 * 这里不碰 document、不碰 THREE 的类，Worker 里能直接跑。
 */
export const ss = MathUtils.smoothstep;

/** 颜色图逐像素用的快速值噪声：整数乘法散列（不用 sin），只用在颜色图里；共用的 valueNoise 不动（远山等的样子不变） */
export const fastNoise = (x: number, y: number, seed: number) => {
  const h = (i: number, j: number) => { let n = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(seed, 2147483647); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
};

const YA = MathUtils.degToRad(17), YCA = Math.cos(YA), YSA = Math.sin(YA);
/** 岳王庙本地框（原点岳飞墓，转 17°；外墙和庙前广场外放 2 米）：框里 0，框外 30 米内渐变到 1（原来硬让开 20 米，山坡上一条直边） */
export const yueMask = (x: number, z: number) => { const dx = x + 1713, dz = z - 695, u = dx * YCA + dz * YSA, v = -dx * YSA + dz * YCA, d = Math.hypot(Math.max(-28 - u, 0, u - 142), Math.max(-97 - v, 0, v - 60)); return ss(d, 0, 30); };
/** 孤山不算北山 */
export const gushanExclude = (x: number, z: number) => Math.hypot(x + 889, z - 742) < 420;

/** Worker 只能收数据：mask、exclude 用名字指明是哪一个 */
/** 灵隐一带（12-15）：灵隐寺院墙（外接圆）、韬光寺、北高峰顶、下天竺、三生石里 0，外面 30 米渐变到 1（硬边在山坡上是一道圆线） */
const LY_HOLES: [number, number, number][] = [[-5335, 1793, 55], [-5225, 1458, 50], [-4470, 2380, 75], [-4716, 2402, 30]];
const LY_RECTS = [[-46, 46, -34, 184], [46, 88, 86, 134], [-140, 60, -57, -33]]; // 灵隐寺院墙围起来的三块（寺自己的坐标）：主院、罗汉堂院、临溪那排墙
const lyIn = (x: number, z: number) => { // 12-15 用户："阴影周围有个明显的矩形……稍微 smooth 一点"：按院墙实际轮廓让开（原来用外接矩形，四角多出空坡、边只 25 米过渡），外 5 米起 55 米渐变，边线加噪声起伏
  const dx = x + 4817, dz = z - 2058, c = Math.cos(-2.8204), s = Math.sin(-2.8204), lx = dx * c - dz * s, lz = dx * s + dz * c; // rot = -2.8204，逆变换
  let d = Infinity; for (const [x0, x1, z0, z1] of LY_RECTS) d = Math.min(d, Math.hypot(Math.max(0, x0 - lx, lx - x1), Math.max(0, z0 - lz, lz - z1)));
  return ss(d + 24 * (fastNoise(x / 30, z / 30, 74) - 0.5), 5, 55);
};
export const lingyinMask = (x: number, z: number) => { let m = lyIn(x, z); for (const [cx, cz, r] of LY_HOLES) m = Math.min(m, ss(Math.hypot(x - cx, z - cz), r, r + 30)); return m; };
/** 三天竺一带（12-15 第二轮）：下、中、上天竺按院墙矩形（tianzhu.ts 的 origin、dir、wall s0–s1、±u）外 5 米起 55 米渐变加噪声（照灵隐寺）；三生石四周 60 米保持原样 */
const TZ_RECTS: [number, number, number, number, number, number][] = [[-4486, 2423, -0.661, -0.751, 85, 22], [-4777, 2790, 0.196, -0.981, 100, 25], [-5497, 3548, -0.406, -0.914, 226, 28]];
export const tianzhuMask = (x: number, z: number) => {
  let d = Infinity;
  for (const [ox, oz, a, b, s1, u] of TZ_RECTS) { const n = Math.hypot(a, b), dx = x - ox, dz = z - oz, s = (dx * a + dz * b) / n, w = Math.abs(dx * b - dz * a) / n; d = Math.min(d, Math.hypot(Math.max(0, -s, s - s1), Math.max(0, w - u))); }
  return Math.min(ss(d + 24 * (fastNoise(x / 30, z / 30, 75) - 0.5), 5, 55), ss(Math.hypot(x + 4716, z - 2402), 60, 90));
};
export const MASKS = { yue: yueMask, lingyin: lingyinMask, tianzhu: tianzhuMask } as const;
/** 南屏山（12-15）：净慈寺院墙里（footprint.ring、eastBlock 外放 3 米）不上山色 */
export const nanpingExclude = (x: number, z: number) => (x > -371 && x < -208 && z > 3232 && z < 3399) || (x > -145 && x < -89 && z > 3237 && z < 3285);
export const EXCLUDES = { gushan: gushanExclude, nanping: nanpingExclude } as const;

export interface HillPixelJob {
  box: { x0: number; x1: number; z0: number; z1: number };
  CP: number; cw: number; ch: number;
  GC: number; gw: number; gh: number;
  gRock: Float32Array; gScrub: Float32Array; gY: Float32Array;
  kind: 'data' | 'color';
}

/** 逐像素填 d（RGBA，第 0 行是 z0） */
export function hillColorPixels(p: HillPixelJob, d: Uint8ClampedArray, mask?: (x: number, z: number) => number, exclude?: (x: number, z: number) => boolean): void {
  const { box, CP, cw, ch, GC, gw, gh, gRock, gScrub, gY, kind } = p;
  const G = [124, 135, 73], S1 = [43, 53, 25], S2 = [65, 77, 38], RK = [141, 116, 100], MD = [133, 123, 98];
  const lerp3 = (a: number[], b: number[], t: number) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const bil = (A: Float32Array, x: number, z: number) => {
    const fi = (x - box.x0) / GC, fj = (z - box.z0) / GC, i = Math.min(gw - 2, Math.floor(fi)), j = Math.min(gh - 2, Math.floor(fj)), u = fi - i, w = fj - j, k = j * gw + i;
    return A[k] * (1 - u) * (1 - w) + A[k + 1] * u * (1 - w) + A[k + gw] * (1 - u) * w + A[k + gw + 1] * u * w;
  };
  for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
    const x = box.x0 + (i + 0.5) * CP, z = box.z0 + (j + 0.5) * CP, y = bil(gY, x, z), c0 = { rock: bil(gRock, x, z), scrub: bil(gScrub, x, z), mottle: fastNoise(x / 9, z / 9, 31) };
    const bush = fastNoise(x / 2.2, z / 2.2, 61), clump = fastNoise(x / 7, z / 7, 62); // 一丛丛的灌木：亮的冠顶、暗的缝
    let c = lerp3(G, lerp3(S1, S2, c0.mottle), Math.min(1, c0.scrub * (0.75 + 0.5 * clump)));
    const b = 1 + c0.scrub * (bush - 0.5) * 0.55 + (1 - c0.scrub) * (fastNoise(x / 3, z / 3, 63) - 0.5) * 0.12;
    c = c.map((v) => v * b);
    c = lerp3(c, RK.map((v) => v * (0.8 + 0.35 * fastNoise(x / 4, z / 4, 64))), c0.rock * 0.8);
    c = lerp3(c, MD, 1 - ss(y, 0.3, 1.5));
    const edge = Math.min(x - box.x0, box.x1 - x, z - box.z0, box.z1 - z);
    const mk = mask ? mask(x, z) : 1, a = exclude?.(x, z) ? 0 : ss(y, 3, 8) * ss(edge, 0, 60) * mk;
    const k = 4 * (j * cw + i);
    if (kind === 'data') {
      const sc = Math.min(1, c0.scrub * (0.75 + 0.5 * clump)), shade = b * (0.85 + 0.3 * c0.mottle) * (0.9 + 0.2 * fastNoise(x / 4, z / 4, 64) * c0.rock);
      d[k] = sc * 255; d[k + 1] = Math.min(1, c0.rock * 0.8) * 255; d[k + 2] = Math.max(0, Math.min(1, (shade - 0.6) / 0.8)) * 255; d[k + 3] = Math.round(a * 255);
    } else { const plain = lerp3(G, MD, 1 - ss(y, 0.3, 1.5)), g0 = exclude?.(x, z) ? plain : lerp3(plain, c, mk); d[k] = g0[0]; d[k + 1] = g0[1]; d[k + 2] = g0[2]; d[k + 3] = 255; } // 效果图页面没有底下的地形贴图：不透明，让开的地方画平常草地（原来 alpha 0 显成黑块）
  }
}
