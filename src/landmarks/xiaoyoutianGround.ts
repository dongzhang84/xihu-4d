/**
 * 小有天园的纯数据和纯算术部分（2026-12-14 v5 从 xiaoyoutian.ts 拆出来）：Worker 里也要用，这个文件不引 three、不碰 DOM。
 */
/**
 * 小有天园（约 1915，残园）设计稿 1（2026-12-14，用户："按残园做，开始做设计页"）。调研卡 docs/research/小有天园.md。
 * 依据：徐珂 1915 p.43"幽居洞、琴臺、丹崖、摩崖石經、南山亭——多已破損"；布里斯托 Ar01-017（约 1908–1910）门屋、石板路、茅草顶土墙、竹林；
 * 《南巡盛典》园图（1771）：坐南朝北、中轴几进、东边池塘、后山慧日峰；1929 图标"小有天園址"。房子剩多少、池子在不在都是 [推测]。
 * 本地坐标：原点 = 门屋正面中点（世界约 (-440, 3205)，湖边土路南沿），x 往东、z 往南（往山里），y 世界高度。坐南朝北，门朝路。
 */
export const XYT = {
  origin: [-440, 3205] as [number, number],
  gate: { w: 4.6, d: 4.2, h: 3.1 },
  /** 门屋东边一间矮屋（照片左边那间，有门、一扇堵上的窗） */
  wing: { x: 5.2, w: 5.4, d: 4.6 },
  /** 门屋后一座看守屋（照片里门屋屋顶后面露出的高一点的屋脊）[推测] */
  keeper: { z: 10.5, w: 9, d: 5.5 },
  /** 茅草顶土墙：门屋西头往西，再往南（照片右边）；东边乱石矮墙（照片左边） */
  mudWall: [[-2.6, 0.2], [-30, 0.2], [-30, 48]] as [number, number][],
  rubbleWall: [[8.2, 0.2], [46, 0.2], [46, 40]] as [number, number][],
  bamboo: { x0: -28, x1: -12, z0: 5, z1: 26 },
  /** 中轴旧堂的残基（《南巡盛典》中轴三进；1915 年只剩台基和柱础 [推测]） */
  ruins: [{ z: 34, w: 15, d: 10 }, { z: 60, w: 13, d: 9 }],
  pond: { x: 27, z: 38, rx: 10, rz: 7 },
  /** 坡上：幽居洞、琴台（崖壁上米芾"琴臺"、司马光"家人卦"）、南山亭残亭。位置按"拾級而登，歷幽居洞……抵琴臺……其上為南山亭"顺坡往上排 [推测] */
  cave: { x: 62, z: 158 },
  cliff: { x: 76, z: 176, w: 14 },
  terrace: { x: 76, z: 169, w: 10, d: 6 },
  pavilion: { x: 86, z: 200 },
  path: [[0, -9], [0, 4], [0, 72], [12, 95], [34, 122], [52, 145], [60, 156]] as [number, number][],
  climb: [[60, 156], [68, 162], [74, 166]] as [number, number][],
  climb2: [[82, 172], [86, 186], [86, 196]] as [number, number][],
};

/** 池的外框（局部坐标）：设计稿 1 那个不规则椭圆，28 点 */
export function pondRingOf(): [number, number][] {
  const P = XYT.pond, n = 28, ring: [number, number][] = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, k = 1 + 0.12 * Math.sin(3 * a + 1) + 0.08 * Math.cos(5 * a); ring.push([P.x + Math.cos(a) * P.rx * k, P.z + Math.sin(a) * P.rz * k]); }
  return ring;
}
export const gpSize = () => ({ W: Math.round((GP.x1 - GP.x0) / GP.res), H: Math.round((GP.z1 - GP.z0) / GP.res) });

/**
 * 荒园地面（2026-12-14 设计稿 2，用户："这个地面还是跟外面山的地面是一样的颜色"，"这是个荒芜的园子……杂草画在地上，尽量简单"）。
 * 照 Ar01-017：门前石板路两边是踩实的黄土、稀稀拉拉的枯草，墙脚一丛丛杂草，没有绿草坪。
 * 一张贴图画在一块贴地的薄地皮上（不加立体的草）：院墙里枯草和黄土斑驳；路边、门前、琴台四周踩出来的光土；竹林下落叶土；旧堂残基四周碎石碎瓦和杂草斑；池边湿泥；墙脚杂草。院外山坡只画路边一条。
 */
export const GP = { x0: -34, x1: 104, z0: -14, z1: 212, res: 0.25 }; /* v6 回到 0.25 米（用户："地面还是比较模糊"）：像素在 Worker 里算，主线程只传显卡 */ /* 主地图打地基时手机上这一段 1.2 秒（超 0.5 秒上限），0.25 米一像素改 0.5 米、院外先判离路远近就跳过 */
export function vnoise(x: number, z: number, seed: number) {
  const h = (i: number, j: number) => { let n = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(seed, 2147483647); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j, sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  return (h(i, j) * (1 - sx) + h(i + 1, j) * sx) * (1 - sz) + (h(i, j + 1) * (1 - sx) + h(i + 1, j + 1) * sx) * sz;
}
export function segDist(pts: [number, number][], x: number, z: number) {
  let d = Infinity;
  for (let i = 0; i < pts.length - 1; i++) { const [ax, az] = pts[i], [bx, bz] = pts[i + 1], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); d = Math.min(d, Math.hypot(x - ax - dx * t, z - az - dz * t)); }
  return d;
}
/** 荒园地面逐像素（纯算术，不碰 DOM / three：主地图交给 Worker 算，calc.worker.ts；设计页、Worker 起不来时主线程算同一个函数） */
export function wastePixels(): Uint8ClampedArray<ArrayBuffer> {
  const { W, H: Hh } = gpSize(), d = new Uint8ClampedArray(W * Hh * 4), pondRing = pondRingOf();
  const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);
  // 第一次的颜色（140,130,88 一类）设计页里亮得像沙地、雪地，整体压暗、加饱和，和外面山坡的明暗接近，只是发黄发褐
  const DRY = [104, 94, 52], EARTH = [110, 86, 56], TROD = [126, 104, 72], LITTER = [56, 42, 30], WEED = [52, 62, 32], MUD = [48, 42, 32], RUBBLE = [92, 88, 80];
  const pondC = pondRing.reduce((a, [x, z]) => [a[0] + x / pondRing.length, a[1] + z / pondRing.length], [0, 0]);
  const pondR = (x: number, z: number) => { const a = Math.atan2(z - pondC[1], x - pondC[0]); let best = 0; for (const [px, pz] of pondRing) { const b = Math.atan2(pz - pondC[1], px - pondC[0]); if (Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < 0.12) best = Math.max(best, Math.hypot(px - pondC[0], pz - pondC[1])); } return best || 8; };
  const B = XYT.bamboo, ss = (e0: number, e1: number, v: number) => { const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) {
    const x = GP.x0 + (i + 0.5) * GP.res, z = GP.z0 + (j + 0.5) * GP.res;
    // 院子：墙线（西 −30、东 46、北 0）以内，往南到残基后面约 75 米渐渐淡出，边缘按噪声抖
    // 院外：离路、台都远的像素直接透明（大部分山坡像素走这里，不算噪声）
    const outY = x < -34 || x > 49 || z < -3 || z > 90;
    if (outY && Math.min(segDist(XYT.path, x, z), segDist(XYT.climb, x, z), segDist(XYT.climb2, x, z)) > 4.5 && Math.hypot(x, z + 4) > 11 /* 门前那一圈 */ && Math.hypot(x - XYT.terrace.x, z - XYT.terrace.z) > 12 && Math.hypot(x - XYT.pavilion.x, z - XYT.pavilion.z) > 10 && Math.hypot(x - XYT.cave.x, z - XYT.cave.z + 4) > 10) { d[(j * W + i) * 4 + 3] = 0; continue; }
    const n1 = vnoise(x / 6, z / 6, 1), n2 = vnoise(x / 1.6, z / 1.6, 2), n3 = vnoise(x / 0.5, z / 0.5, 3);
    const edge = 2.5 * (n1 - 0.5);
    const inYard = ss(-31 + edge, -28 + edge, x) * (1 - ss(44 + edge, 47 + edge, x)) * ss(-1, 1.5, z) * (1 - ss(64 + 8 * n1, 80 + 8 * n1, z));
    const dPath = Math.min(segDist(XYT.path, x, z), segDist(XYT.climb, x, z), segDist(XYT.climb2, x, z));
    const trod = Math.max(1 - ss(1.3, 2.6 + 1.2 * n2, dPath), (1 - ss(5, 8 + 2 * n1, Math.hypot(x, z + 4))) * (z < 2 ? 1 : 0), 1 - ss(6, 9 + 2 * n1, Math.hypot(x - XYT.terrace.x, z - XYT.terrace.z)), 1 - ss(4, 6.5 + 2 * n1, Math.hypot(x - XYT.pavilion.x, z - XYT.pavilion.z)), 1 - ss(5, 7.5 + 2 * n1, Math.hypot(x - XYT.cave.x, z - XYT.cave.z + 4)));
    const a = Math.max(inYard, trod * (0.75 + 0.25 * n2));
    if (a < 0.01) { d[(j * W + i) * 4 + 3] = 0; continue; }
    let col = mix(DRY, EARTH, ss(0.35, 0.65, n1 * 0.6 + n2 * 0.4)); // 枯草和黄土斑驳
    col = mix(col, WEED, ss(0.68, 0.82, n2 * 0.7 + n3 * 0.3) * 0.7 * (1 - trod)); // 杂草斑
    const wallFoot = Math.min(Math.abs(x + 30) < 3 && z > 0 && z < 48 ? Math.abs(x + 30) : 9, Math.abs(x - 46) < 3 && z > 0 && z < 40 ? Math.abs(x - 46) : 9, Math.abs(z) < 3 && (x < -3 || x > 8) && x > -30 && x < 46 ? Math.abs(z) : 9);
    col = mix(col, WEED, (1 - ss(0.6, 2.4, wallFoot)) * ss(0.4, 0.6, n2) * 0.85); // 墙脚杂草
    const inBamboo = ss(B.x0 - 1.5, B.x0 + 1.5, x) * (1 - ss(B.x1 - 1.5, B.x1 + 1.5, x)) * ss(B.z0 - 1.5, B.z0 + 1.5, z) * (1 - ss(B.z1 - 1.5, B.z1 + 1.5, z));
    col = mix(col, LITTER, inBamboo * (0.75 + 0.25 * n3)); // 竹林落叶土
    for (const R of XYT.ruins) { const dx = Math.max(0, Math.abs(x) - R.w / 2), dz = Math.max(0, Math.abs(z - R.z) - R.d / 2), dr = Math.hypot(dx, dz);
      if (dr < 5) { const k = 1 - ss(1.5, 4.5 + n1, dr); col = mix(col, RUBBLE, k * ss(0.55, 0.7, n3) * 0.8); col = mix(col, WEED, k * ss(0.62, 0.75, n2) * 0.6); } } // 残基四周碎石碎瓦、杂草
    const dc = Math.hypot(x - pondC[0], z - pondC[1]), dp = dc < 18 ? dc - pondR(x, z) : 99;
    if (dp > -1 && dp < 3) col = mix(col, MUD, (1 - ss(0.3, 2.5 + n2, dp)) * 0.8); // 池边湿泥
    col = mix(col, TROD, trod * (0.7 + 0.3 * n2)); // 路边、门前、台四周踩出来的光土
    const sh = 0.88 + 0.2 * n3; // 细碎深浅
    const o = (j * W + i) * 4; d[o] = col[0] * sh; d[o + 1] = col[1] * sh; d[o + 2] = col[2] * sh; d[o + 3] = Math.min(1, a * 1.15) * 255;
  }
  return d;
}

