import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHall, type HallParams } from '../generators/hall';
import { buildTree, SHAPES } from '../generators/tree';
import { barkMaterial, createLeafMaterial, leafMaterial } from '../scene/vegetation';

/**
 * 景点里常用的小件（2026-12-04 刘庄、灵隐寺起用）：台阶、台阶两边的实心栏板、厅堂 + 台明 + 台阶、贴地树。
 * 叠面（Z01）在这里就处理好：台阶是一整块挤出体（侧面一张，不是一级一个盒子，相邻盒子侧面同平面）；最上一级比台明低一级，最下一级比地面高一级。
 */
type P2 = [number, number];

/**
 * 一段台阶：从 u = 0（台明 / 高台边）往 +z 走下去，hi 是上面的面高，lo 是下面的地面高，宽 w（x 向居中）。
 * 每级高 ≤ rise、踏面 tread；第一级踏面比 hi 低一级、最后一级比 lo 高一级（都不和上下的面同高）；底下埋到 lo − bury。
 * 返回几何和水平长度（run）。
 */
export function stairsGeo(w: number, hi: number, lo: number, tread = 0.32, rise = 0.16, bury = 0.4): { geo: THREE.BufferGeometry; run: number } {
  const n = Math.max(2, Math.ceil((hi - lo) / rise)), h = (hi - lo) / n;
  const sh = new THREE.Shape();
  sh.moveTo(0, lo - bury); sh.lineTo(0, hi - h);
  for (let i = 0; i < n - 1; i++) { sh.lineTo((i + 1) * tread, hi - (i + 1) * h); if (i < n - 2) sh.lineTo((i + 1) * tread, hi - (i + 2) * h); }
  sh.lineTo((n - 1) * tread, lo - bury); sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: w, bevelEnabled: false });
  // 形状在 xy（x = 往外走的距离 u），挤出沿 z；转成：u → +z，宽 → x
  g.translate(0, 0, -w / 2); g.rotateY(-Math.PI / 2);
  return { geo: g, run: (n - 1) * tread };
}

/** 台阶两边的实心石栏板（顺坡）+ 方望柱带柱帽：照刘庄 Ar01-033 门亭前的石阶 */
export function stairParapets(w: number, hi: number, lo: number, run: number, t = 0.22, h = 0.75): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    const sh = new THREE.Shape(); sh.moveTo(0, lo - 0.3); sh.lineTo(0, hi + h); sh.lineTo(run, lo + h); sh.lineTo(run, lo - 0.3); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false }); g.translate(0, 0, -t / 2); g.rotateY(-Math.PI / 2); g.translate(s * (w / 2 + t / 2), 0, 0);
    parts.push(g.toNonIndexed());
    for (const [u, y] of [[0.12, hi], [run - 0.05, lo]] as const) { // 望柱：比栏板宽 6 厘米、高 25 厘米，柱帽再宽一圈
      parts.push(new THREE.BoxGeometry(t + 0.06, h + 0.55, t + 0.06).translate(s * (w / 2 + t / 2), y + (h + 0.55) / 2 - 0.3, u).toNonIndexed());
      parts.push(new THREE.BoxGeometry(t + 0.14, 0.1, t + 0.14).translate(s * (w / 2 + t / 2), y + h + 0.3, u).toNonIndexed());
    }
  }
  return mergeGeometries(parts.map((g) => { g.deleteAttribute('uv'); return g; }))!;
}

/**
 * 厅堂 + 台明 + 台阶（本地坐标：正面朝 +z，原点在台明底下地面中心，地面 y = 0）。
 * 台明每边比墙宽 0.3（有外廊时比廊柱宽 0.3），高 plinth；台明顶面另放一块 6 厘米石板（比台明边多出 2 厘米，顶面不和台明盒子顶面同高）。
 * steps：'front' 只正面，'both' 前后都有；台阶宽 stepW（不给 = 面阔的 0.4，最多 6 米）。
 */
export function hallOnPlinth(hp: HallParams, o: { plinth?: number; steps?: 'front' | 'both' | 'none'; stepW?: number; stone: THREE.Material; floor?: THREE.Material; name?: string; noHall?: boolean; stepLo?: number }): THREE.Group {
  const g = new THREE.Group(); g.name = o.name ?? '殿';
  const ph = o.plinth ?? 0.6, ver = hp.veranda ?? 0, PW = hp.width + 2 * ver + 0.6, PD = hp.depth + 2 * ver + 0.6;
  if (!o.noHall) { const hall = createHall(hp); hall.position.y = ph; if (o.name) hall.name = o.name; g.add(hall); } /* noHall：只要台明和台阶（先打地基那一版） */
  const base = new THREE.Mesh(new THREE.BoxGeometry(PW, ph - 0.06 + 1.0, PD).translate(0, (ph - 0.06 - 1.0) / 2, 0), o.stone); base.name = '台明'; g.add(base);
  const top = new THREE.Mesh(new THREE.BoxGeometry(PW + 0.04, 0.06, PD + 0.04).translate(0, ph - 0.03, 0), o.floor ?? o.stone); top.name = '台明面'; g.add(top);
  const sw = o.stepW ?? Math.min(6, hp.width * 0.4);
  const st = stairsGeo(sw, ph, o.stepLo ?? 0); /* stepLo：台阶下面接的铺地面高（不给 = 地面 0） */
  const parts: THREE.BufferGeometry[] = [];
  if ((o.steps ?? 'front') !== 'none') parts.push(st.geo.clone().translate(0, 0, PD / 2 + 0.02));
  if (o.steps === 'both') parts.push(st.geo.clone().rotateY(Math.PI).translate(0, 0, -PD / 2 - 0.02));
  if (parts.length) { const m = new THREE.Mesh(mergeGeometries(parts), o.stone); m.name = '台阶'; g.add(m); }
  g.userData.footprint = { w: PW, d: PD, run: st.run };
  g.traverse((q) => { if (q instanceof THREE.Mesh) { q.castShadow = true; q.receiveShadow = true; } });
  return g;
}

/** 一棵树（tree.ts 的形状），落在 groundAt 上（埋 5 厘米） */
let bark: THREE.Material | null = null;
// 带颜色的叶片材质按颜色共用一份（12-11 手机第 5 步）：原来每棵树新建一个，材质带自定义着色器，合并网格只能按材质对象认，
// 放鹤亭 39 棵梅、坚匏别墅 16 棵各自一次绘制。材质只由颜色决定，共用以后画面不变
const tinted = new Map<string, THREE.Material>(), TINT_PER_TREE = typeof location !== 'undefined' && new URLSearchParams(location.search).has('tintpertree'); // ?tintpertree 对照：回到每棵一个
export function treeAt(kind: keyof typeof SHAPES, seed: number, s: number, x: number, z: number, y: number, tint?: string): THREE.Group {
  bark ??= barkMaterial();
  const { trunk, leaves } = buildTree(SHAPES[kind], seed);
  const t = new THREE.Group();
  if (trunk) t.add(new THREE.Mesh(trunk, bark));
  t.add(new THREE.Mesh(leaves, tint ? (TINT_PER_TREE ? createLeafMaterial(tint) : tinted.get(tint) ?? (tinted.set(tint, createLeafMaterial(tint)), tinted.get(tint)!)) : leafMaterial()));
  t.scale.setScalar(s); t.rotation.y = seed * 1.3; t.position.set(x, y - 0.05, z);
  t.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true; });
  return t;
}

/** 折线往外偏 d（左手法向，(−dz, dx)），端点按相邻两段的平均法向 */
export function offsetLine(p: P2[], d: number): P2[] {
  return p.map((q, i) => {
    const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [q[0] - ((b[1] - a[1]) / l) * d, q[1] + ((b[0] - a[0]) / l) * d];
  });
}

/**
 * 沿折线的条石驳岸：一整条挤出（顶面 + 朝外的立面 + 两头端面），顶 y = top，砌到 bottom。外侧 = 左手法向一侧（side = 1）或右手（−1）。
 * 一整个网格，转角不叠（不是一段一个盒子）。
 */
export function embankment(p: P2[], width: number, top: number, bottom: number, side: 1 | -1): THREE.BufferGeometry {
  const inner = p, outer = offsetLine(p, side * width);
  const pos: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i + 1 < p.length; i++) {
    const i0 = [inner[i][0], top, inner[i][1]], i1 = [inner[i + 1][0], top, inner[i + 1][1]], o0 = [outer[i][0], top, outer[i][1]], o1 = [outer[i + 1][0], top, outer[i + 1][1]];
    quad(i0, i1, o1, o0); // 顶面
    quad(o0, o1, [o1[0], bottom, o1[2]], [o0[0], bottom, o0[2]]); // 外立面
  }
  for (const k of [0, p.length - 1]) { const i0 = [inner[k][0], top, inner[k][1]], o0 = [outer[k][0], top, outer[k][1]]; quad(i0, o0, [o0[0], bottom, o0[2]], [i0[0], bottom, i0[2]]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return g;
}

/** 块石挡土墙贴图（台地四边）：不规则块石、深色灰缝，一张 3 米 */
export function rubbleTexture(): THREE.CanvasTexture {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d')!; g.fillStyle = '#3a3833'; g.fillRect(0, 0, S, S);
  let sd = 11; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  for (let row = 0, y = 0; y < S; row++) {
    const h = 34 + r() * 30; let x = -r() * 40;
    while (x < S) { const w = 40 + r() * 60, v = 105 + r() * 50; g.fillStyle = `rgb(${v},${v - 4},${v - 12})`; g.beginPath(); g.moveTo(x + 3 + r() * 5, y + 3); g.lineTo(x + w - 3, y + 2 + r() * 5); g.lineTo(x + w - 2 - r() * 6, y + h - 3); g.lineTo(x + 2, y + h - 2 - r() * 5); g.closePath(); g.fill(); x += w; }
    y += h;
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}


/**
 * 条石铺面贴图（临水平台、院子用；2026-12-04 刘庄第三轮，用户："这里的铺砖太假"）：一张 4 米见方。
 * 一行 0.5 米宽的条石，长 0.8–1.6 米错缝；每块深浅不一、带细斑；石缝深色；几处水渍（暗斑）、缝边青苔（绿点）。
 */
export function stoneSlabTexture(seed = 5): THREE.CanvasTexture {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d')!; g.fillStyle = '#2f2d29'; g.fillRect(0, 0, S, S);
  let sd = seed; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const px = S / 4; // 一米多少像素
  for (let row = 0; row < 8; row++) {
    let x = -r() * px; const y = row * px * 0.5;
    while (x < S) {
      const L = px * (0.8 + r() * 0.8), v = 128 + r() * 46, warm = r() * 8;
      g.fillStyle = `rgb(${v + warm},${v + warm * 0.5},${v - 6})`; g.fillRect(x + 2, y + 2, L - 4, px * 0.5 - 4);
      for (let k = 0; k < 40; k++) { const q = v + (r() - 0.5) * 34; g.fillStyle = `rgba(${q},${q},${q - 4},0.5)`; g.fillRect(x + 2 + r() * (L - 6), y + 2 + r() * (px * 0.5 - 6), 2 + r() * 4, 2 + r() * 3); }
      x += L;
    }
  }
  for (let k = 0; k < 9; k++) { const gx = r() * S, gy = r() * S, rr = 20 + r() * 60, gr = g.createRadialGradient(gx, gy, 0, gx, gy, rr); gr.addColorStop(0, 'rgba(40,40,34,0.35)'); gr.addColorStop(1, 'rgba(40,40,34,0)'); g.fillStyle = gr; g.fillRect(gx - rr, gy - rr, rr * 2, rr * 2); } // 水渍
  for (let k = 0; k < 500; k++) { const row = Math.floor(r() * 8), y = row * px * 0.5 + (r() < 0.5 ? 1 : px * 0.5 - 3) + (r() - 0.5) * 4; g.fillStyle = `rgba(${60 + r() * 30},${85 + r() * 35},${40 + r() * 20},${0.35 + r() * 0.4})`; g.fillRect(r() * S, y, 1 + r() * 3, 1 + r() * 2); } // 缝边青苔
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** 盒子的贴图坐标改成按米（顶面 x、z，侧面沿边、y），一张 scale 米 */
export function meterUV(g: THREE.BufferGeometry, scale = 4): THREE.BufferGeometry {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { const ny = Math.abs(n.getY(i)), nx = Math.abs(n.getX(i)); uv[i * 2] = (ny > 0.5 ? p.getX(i) : nx > 0.5 ? p.getZ(i) : p.getX(i)) / scale; uv[i * 2 + 1] = (ny > 0.5 ? p.getZ(i) : p.getY(i)) / scale; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
}

/**
 * 顺坡石阶（12-05 用户："台阶又悬浮在空中，你台阶总是画不好！"，踩坑 G22）：一级一级的条石块，每级从这一级正下方最低的地面再往下 0.3 米砌起，
 * 不再是一整块斜板——坡怎么陡都不悬空。从台面边（局部 v0）往 +v 下，逐级算这一级底下的地面，台阶面低于地面就停（台阶落地）；最多 120 级。
 * Gl(u, v)：局部坐标的地面高。合成一个网格，没有可下的就返回 null。
 */
export interface SlopeStepsOpt {
  /** 起点（局部 u, v；台阶第一级的后沿中点）和下行方向（单位向量），不给 = (0, v0) 往 +v */
  start?: [number, number]; dir?: [number, number];
  /** 每走几级加一个平台、平台长（12-05 抱朴道院：长台阶中间歇一歇） */
  landingEvery?: number; landing?: number;
  /** 这一点（局部 u, v）不能占（别的台基、台阶）：撞上就整道不出，返回 null */
  blocked?: (u: number, v: number) => boolean;
}
export function slopeSteps(w: number, top: number, v0: number, Gl: (u: number, v: number) => number, rise = 0.16, tread = 0.32, opt: SlopeStepsOpt = {}): THREE.BufferGeometry | null {
  const parts: THREE.BufferGeometry[] = [], [su, sv] = opt.start ?? [0, v0], [du, dv] = opt.dir ?? [0, 1], pu = dv, pv = -du; // pu,pv：横向
  const at = (s: number, o: number): [number, number] => [su + du * s + pu * o, sv + dv * s + pv * o];
  const box = (s0: number, s1: number, y: number, bot: number) => { const b = new THREE.BoxGeometry(w, y - bot, s1 - s0); b.translate(0, (y + bot) / 2, (s0 + s1) / 2); b.applyMatrix4(new THREE.Matrix4().makeRotationY(Math.atan2(du, dv))); b.translate(su, 0, sv); parts.push(meterUV(b, 2).toNonIndexed()); };
  let s = 0, y = top;
  for (let k = 1; k <= 120; k++) {
    if (opt.landingEvery && k > 1 && (k - 1) % opt.landingEvery === 0) { // 平台：同一高度往前走一段
      const L = opt.landing ?? 1.2; let gmin = 1e9; for (const o of [-w / 2, 0, w / 2]) for (const q of [s, s + L / 2, s + L]) { const [u, v] = at(q, o); if (opt.blocked?.(u, v)) return null; gmin = Math.min(gmin, Gl(u, v)); }
      if (y < gmin + 0.05) break; box(s, s + L, y, gmin - 0.3); s += L;
    }
    const yk = y - rise, s0 = s, s1 = s + tread;
    let gmin = 1e9, gmax = -1e9; for (const o of [-w / 2, 0, w / 2]) for (const q of [s0, (s0 + s1) / 2, s1]) { const [u, v] = at(q, o), gg = Gl(u, v); gmin = Math.min(gmin, gg); gmax = Math.max(gmax, gg); }
    if (yk < gmax - 0.05) break;
    for (const o of [-w / 2, 0, w / 2]) for (const q of [s0, s1]) { const [u, v] = at(q, o); if (opt.blocked?.(u, v)) return null; }
    box(s0, s1, yk, gmin - 0.3); s = s1; y = yk;
  }
  return parts.length ? mergeGeometries(parts) : null;
}
