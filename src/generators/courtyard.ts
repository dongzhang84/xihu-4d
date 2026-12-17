import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { addRoofUV, tileTexture } from './pavilion';
import { agedWallTexture, wallUV } from './gardenWall';
import { rng } from './tree';

/**
 * 构件库：杭州城院落（C 类城市背景，2026-12-02 入库）。五种模板见 docs/research/杭州民居类型卡.md 第二版：
 * T1 小户、T2 三合院、T3 四合院（一进）、T4 两进宅院、T5 沿街店屋排。
 *
 * 一个院落 = 一圈白墙（小青瓦墙帽）+ 1–7 栋最简单的白墙黑瓦两坡硬山房 + 一块院地。远看用的背景，不做门窗细节：
 * 房子正面一道深色门洞；T5 店屋一层每户一块深色排门板、二层一道深色窗带。
 *
 * 规矩（踩坑清单 W01、W02、W06、W07、W09、Z01）：
 * - 屋面黑瓦（`tileTexture`，`addRoofUV` 出瓦垄），有厚度：瓦面 + 暗色底面 + 前后封檐 + 两头山面封口，正脊是三角断面的长条；
 * - 墙顶一律压在瓦面下：前后檐墙顶比瓦面低 6 厘米、山墙顶比瓦面低 3 厘米，都高于屋面底面（藏在屋面厚度里，不留缝也不戳出）；
 *   院墙墙身顶藏在墙帽的楔形里；
 * - 任何两个平行的面错开 ≥ 5 厘米：房子离院墙内皮 6 厘米，门板离墙 6 厘米，院地高 0.02（地面 0）；
 * - 院墙是闭合的一圈（转角斜接，墙帽在转角正好交成斜脊、斜沟，不留缝）；墙门不断墙：门洞是贴在墙外 6 厘米的深色门板，
 *   T2–T4 门洞处墙加厚一段（门垛）、上面一个小两坡门头。
 * - 房子挨着院墙时屋檐从墙帽上方挑出去：院墙高 ≤ 相邻房子檐高 − 0.7 米（倒座前的门头要更低：≤ 檐高 − 1.3 米）。
 *
 * 性能：按材质合并成 5 块几何（白墙、瓦面、暗色底面/封檐/屋脊、门窗、院地），每个院落 100–380 个三角形。
 * 以后铺全城：`courtyardVariant(模板, 序号)` 拿某个变体的合并几何，同一变体用 InstancedMesh 一次画；
 * 材质用 `courtyardMaterials(做旧程度)`（按 0.05 一档缓存，全城共用几套）。
 *
 * 坐标：原点在地块正面（临巷 / 临街）中点、地面高 0，+z 朝巷子，地块占 x ∈ [−宽/2, 宽/2]、z ∈ [−深, 0]。
 * 院墙外皮比地块边线往里缩 5 厘米：两个院落背靠背时两道墙之间留 10 厘米，墙面不叠。房子后檐、厢房外檐会挑出地块 0.1–0.2 米。
 * 尺寸都是 [推测]，依据 1908 甘博两张俯瞰、类型卡附录单栋照片。
 */
export type CourtyardTemplate = 'T1' | 'T2' | 'T3' | 'T4' | 'T5';

export interface CourtyardParams {
  template: CourtyardTemplate;
  /** 随机种子：决定没给的各项（地块、开间、厢房有无、檐高、屋面坡度、院墙高、做旧） */
  seed?: number;
  /** 地块面宽、进深（米）；T5 的面宽 = 户数 × 每户面宽，给了 width 就按 4 米一户折算户数 */
  width?: number;
  depth?: number;
  /** 屋面坡度（度，26–32） */
  pitch?: number;
  /** 做旧程度（0.2–0.4） */
  aged?: number;
  /** 院墙高 */
  wallHeight?: number;
  /** 厢房：T2、T3、T4 后院 'both' | 'left' | 'right'；T4 前院还可以 'none' */
  wings?: 'both' | 'left' | 'right' | 'none';
  /** T4 前院厢房 */
  frontWings?: 'both' | 'left' | 'right' | 'none';
  /** T5 户数（4–10） */
  units?: number;
  /**
   * 院门开在哪面墙（合院 T1–T4）：'front' 前墙（默认，带门头）；'back' 后墙、'left' / 'right' 西 / 东侧墙（简单木门，不带门头——门里挨着房子，门垛会戳进去）。
   * 2026-12-03 用户同意：住宅一律坐北朝南（正面 +z 朝南），巷子在北边就开后门、在东西边开侧门。
   */
  gateSide?: 'front' | 'back' | 'left' | 'right';
}

/** 解析后的参数（随机取值之后），写进 userData，文档里报 */
export interface CourtyardSpec {
  template: CourtyardTemplate;
  seed: number;
  width: number;
  depth: number;
  pitch: number;
  aged: number;
  wallHeight: number;
  houses: { name: string; w: number; d: number; eave: number }[];
  units?: number;
}

export interface CourtyardGeometry {
  wall: THREE.BufferGeometry;
  tile: THREE.BufferGeometry;
  dark: THREE.BufferGeometry;
  door: THREE.BufferGeometry;
  yard: THREE.BufferGeometry;
  triangles: number;
  spec: CourtyardSpec;
}

/** 每种模板做几个变体（`courtyardVariant` 的序号范围） */
export const COURTYARD_VARIANTS: Record<CourtyardTemplate, number> = { T1: 4, T2: 4, T3: 3, T4: 3, T5: 4 };

type P3 = [number, number, number];
type Key = 'wall' | 'tile' | 'dark' | 'door' | 'yard';

/** 一个部件（一栋房子、一圈墙、一个门头）：各材质的三角形，最后整体变换、算贴图坐标再并进去 */
/** 门窗贴图（`doorAtlasTexture`）里的四格：院门、房门（槅扇）、木格窗、店屋排门板。u0, v0, u1, v1 */
export const ATLAS = { gate: [0.004, 0.504, 0.496, 0.996], house: [0.504, 0.504, 0.996, 0.996], window: [0.004, 0.004, 0.496, 0.496], boards: [0.504, 0.004, 0.996, 0.496] } as const;
type AtlasKey = keyof typeof ATLAS;

class Part {
  a: Record<Key, number[]> = { wall: [], tile: [], dark: [], door: [], yard: [] };
  /** 门窗的贴图坐标（每个顶点两个数），和 a.door 一一对应 */
  doorUV: number[] = [];
  tri(k: Key, p: P3, q: P3, r: P3) { this.a[k].push(...p, ...q, ...r); }
  quad(k: Key, p: P3, q: P3, r: P3, s: P3) { this.tri(k, p, q, r); this.tri(k, p, r, s); }
  /** 门窗面：p 左下、q 右下、r 右上、s 左上（从外面看），贴图取 ATLAS 里的一格 */
  opening(kind: AtlasKey, p: P3, q: P3, r: P3, s: P3) {
    this.quad('door', p, q, r, s);
    const [u0, v0, u1, v1] = ATLAS[kind];
    this.doorUV.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
  }
}

const YARD_EARTH = new THREE.Color('#d8d2c6'); // 石板院子（用户 2026-12-02：院落里基本上是石板）——顶点色只微调深浅，纹理在石板贴图
const YARD_STONE = new THREE.Color('#ebe7de');

class Collector {
  g: Record<Key, THREE.BufferGeometry[]> = { wall: [], tile: [], dark: [], door: [], yard: [] };
  /** m：部件放到院落坐标的变换；wallH：白墙贴图 v 从 0（地面）到 1 的高度 */
  add(p: Part, m: THREE.Matrix4 | null, wallH: number, yardColor = YARD_EARTH) {
    for (const k of Object.keys(p.a) as Key[]) {
      const arr = p.a[k];
      if (!arr.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
      if (m) g.applyMatrix4(m);
      g.computeVertexNormals();
      if (k === 'wall') wallUV(g, 0, wallH);
      if (k === 'tile') addRoofUV(g);
      if (k === 'door') g.setAttribute('uv', new THREE.Float32BufferAttribute(p.doorUV, 2));
      if (k === 'yard') {
        const c = new Float32Array((arr.length / 3) * 3);
        for (let i = 0; i < c.length; i += 3) { c[i] = yardColor.r; c[i + 1] = yardColor.g; c[i + 2] = yardColor.b; }
        g.setAttribute('color', new THREE.BufferAttribute(c, 3));
        // 石板贴图坐标：按米，一张贴图 4 米见方（院落坐标）
        const ps = g.getAttribute('position'), uv = new Float32Array(ps.count * 2);
        for (let i = 0; i < ps.count; i++) { uv[i * 2] = ps.getX(i) / 4; uv[i * 2 + 1] = ps.getZ(i) / 4; }
        g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      }
      this.g[k].push(g);
    }
  }
}

const rot = (x: number, z: number, angle = 0) => new THREE.Matrix4().makeRotationY(angle).setPosition(x, 0, z);

/**
 * 两坡硬山屋面（局部坐标：脊沿 x、在 z = 0；前后墙外皮在 z = ±hd，檐墙顶高 H 处瓦面正好过墙外皮；山墙外皮在 x = ±hw）。
 * 瓦面、底面（瓦面往下 th）、前后封檐、两头山面封口（暗色）往山墙外伸 5 厘米；正脊三角断面，两头缩进山墙 8 厘米（端面不和山墙同平面）。
 */
function gableRoof(p: Part, hw: number, hd: number, H: number, R: number, ev: number, th: number, ridgeHalf = 0.13, ridgeUp = 0.16) {
  const slope = R / hd, xe = hw + 0.05, ze = hd + ev, ye = H + R - ze * slope, top = H + R;
  for (const s of [1, -1]) {
    const z1 = s * ze;
    p.quad('tile', [-xe, top, 0], [xe, top, 0], [xe, ye, z1], [-xe, ye, z1]);
    p.quad('dark', [-xe, top - th, 0], [xe, top - th, 0], [xe, ye - th, z1], [-xe, ye - th, z1]);
    p.quad('dark', [-xe, ye, z1], [xe, ye, z1], [xe, ye - th, z1], [-xe, ye - th, z1]); // 封檐
    for (const sx of [1, -1]) { const x = sx * xe; p.quad('dark', [x, ye, z1], [x, top, 0], [x, top - th, 0], [x, ye - th, z1]); } // 山面封口
  }
  // 正脊：底边压在瓦面下 4 厘米（瓦面在 z = ±ridgeHalf 处的高度再往下），脊顶高出 ridgeUp
  const rb = top - ridgeHalf * slope - 0.04, ra = top + ridgeUp, xr = Math.max(0.2, hw - 0.08);
  for (const s of [1, -1]) p.quad('dark', [-xr, rb, s * ridgeHalf], [xr, rb, s * ridgeHalf], [xr, ra, 0], [-xr, ra, 0]);
  for (const sx of [1, -1]) p.tri('dark', [sx * xr, rb, ridgeHalf], [sx * xr, rb, -ridgeHalf], [sx * xr, ra, 0]);
}

interface HouseOpts {
  w: number; d: number; H: number; R: number; ev: number;
  /** 正面门洞：门宽（0 = 不开）、门中心 x */
  door?: number; doorX?: number;
  /** 店屋：每户面宽（一层排门板、二层窗带、背面一樘后门） */
  shopUnit?: number;
}

/** 一栋白墙黑瓦硬山房（局部坐标：中心在原点，正面朝 +z，脊沿 x）。墙身从地下 0.2 米起 */
function house(o: HouseOpts): Part {
  const p = new Part();
  const hw = o.w / 2, hd = o.d / 2, H = o.H, R = o.R, yb = -0.2;
  for (const s of [1, -1]) p.quad('wall', [-hw, yb, s * hd], [hw, yb, s * hd], [hw, H - 0.06, s * hd], [-hw, H - 0.06, s * hd]); // 前后檐墙：顶比瓦面低 6 厘米
  for (const sx of [1, -1]) { // 山墙：顶边比瓦面低 3 厘米
    const x = sx * hw, t = H - 0.03;
    p.tri('wall', [x, yb, -hd], [x, yb, hd], [x, t, hd]);
    p.tri('wall', [x, yb, -hd], [x, t, hd], [x, t, -hd]);
    p.tri('wall', [x, t, -hd], [x, t, hd], [x, H + R - 0.03, 0]);
  }
  gableRoof(p, hw, hd, H, R, o.ev, 0.18);
  const zf = hd + 0.06; // 门窗贴墙外 6 厘米
  if (o.door) {
    const dw = o.door, dx = o.doorX ?? 0, dh = Math.min(2.5, H - 0.8);
    p.opening('house', [dx - dw / 2, 0.05, zf], [dx + dw / 2, 0.05, zf], [dx + dw / 2, dh, zf], [dx - dw / 2, dh, zf]);
    // 门两边各一樘木格窗（2026-12-02 用户：门窗不要一块黑），窗台 0.9 米，放得下才放
    const ww = Math.min(1.5, (hw - Math.abs(dx) - dw / 2) * 0.55), wy0 = 0.95, wy1 = Math.min(dh, H - 0.7);
    if (ww > 0.7 && wy1 - wy0 > 0.8) for (const sg of [-1, 1]) {
      const cx = dx + sg * (dw / 2 + 0.55 + ww / 2);
      if (Math.abs(cx) + ww / 2 > hw - 0.4) continue;
      p.opening('window', [cx - ww / 2, wy0, zf], [cx + ww / 2, wy0, zf], [cx + ww / 2, wy1, zf], [cx - ww / 2, wy1, zf]);
    }
  }
  if (o.shopUnit) {
    const n = Math.round(o.w / o.shopUnit), u = o.w / n;
    const w0 = 0.05, w1 = Math.min(2.9, H * 0.45), v0 = H * 0.6, v1 = Math.min(H - 0.55, v0 + 1.1);
    for (let k = 0; k < n; k++) {
      const xc = -hw + u * (k + 0.5);
      p.opening('boards', [xc - u / 2 + 0.22, w0, zf], [xc + u / 2 - 0.22, w0, zf], [xc + u / 2 - 0.22, w1, zf], [xc - u / 2 + 0.22, w1, zf]); // 排门板
      p.opening('window', [xc - u / 2 + 0.45, v0, zf], [xc + u / 2 - 0.45, v0, zf], [xc + u / 2 - 0.45, v1, zf], [xc - u / 2 + 0.45, v1, zf]); // 二层木格窗
      p.opening('house', [xc + 0.5, 0.05, -zf], [xc - 0.5, 0.05, -zf], [xc - 0.5, 2.2, -zf], [xc + 0.5, 2.2, -zf]); // 后门（通后院）
    }
  }
  return p;
}

interface WallOpts {
  /** 墙身高（墙帽檐口高） */
  H: number;
  /** 墙厚 */
  T: number;
  /** 墙帽出墙面、坡高 */
  over?: number; rise?: number;
  closed: boolean;
  /** 开口的墙两头封口（墙头露在外面时要；埋进房子里的不用） */
  endCaps?: boolean;
}

/**
 * 院墙（白墙 + 两坡小青瓦墙帽 + 瓦脊），沿折线放样，转角按斜接算（墙面、墙帽在转角正好对上，不留缝不叠）。
 * 墙帽断面：坡顶在中线 H + rise，檐口在墙面外 over、高 H；底面从檐口斜到墙面 H − 0.12（楔形，檐口不用另做封檐）；
 * 墙身顶 H − 0.05，藏在楔形里。
 */
function wallRun(pts: [number, number][], o: WallOpts): Part {
  const p = new Part();
  const n = pts.length, T = o.T, over = o.over ?? 0.2, rise = o.rise ?? 0.2, H = o.H, e = T / 2 + over;
  const nE = o.closed ? n : n - 1;
  const en = (i: number) => { const a = pts[i % n], b = pts[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
  const miter = (i: number) => {
    let n1: number[], n2: number[];
    if (o.closed) { n1 = en((i - 1 + n) % n); n2 = en(i % n); } else { n1 = en(Math.max(0, i - 1)); n2 = en(Math.min(n - 2, i)); }
    const mx = n1[0] + n2[0], mz = n1[1] + n2[1], l = Math.hypot(mx, mz), k = 1 / ((mx / l) * n1[0] + (mz / l) * n1[1]);
    return [(mx / l) * k, (mz / l) * k];
  };
  const M = pts.map((_, i) => miter(i));
  const P = (i: number, off: number, y: number): P3 => { const j = i % n; return [pts[j][0] + M[j][0] * off, y, pts[j][1] + M[j][1] * off]; };
  // 瓦脊：开口的墙封口时，脊两头缩进 6 厘米（脊的端面不和墙帽端面同平面，Z01）
  const inset = !o.closed && o.endCaps ? 0.06 : 0;
  const PR = (i: number, off: number, y: number): P3 => {
    const q = P(i, off, y);
    if (!inset || (i !== 0 && i !== n - 1)) return q;
    const a = pts[i], b = pts[i === 0 ? 1 : n - 2], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [q[0] + ((b[0] - a[0]) / l) * inset, q[1], q[2] + ((b[1] - a[1]) / l) * inset];
  };
  const yb = -0.3, yt = H - 0.05, yu = H - 0.12, top = H + rise;
  const rw = 0.08, rb = top - rw * (rise / e) - 0.03, ra = top + 0.07;
  for (let i = 0; i < nE; i++) {
    const j = i + 1;
    for (const s of [1, -1]) {
      p.quad('wall', P(i, s * T / 2, yb), P(j, s * T / 2, yb), P(j, s * T / 2, yt), P(i, s * T / 2, yt));
      p.quad('tile', P(i, 0, top), P(j, 0, top), P(j, s * e, H), P(i, s * e, H));
      p.quad('dark', P(i, s * e, H), P(j, s * e, H), P(j, s * T / 2, yu), P(i, s * T / 2, yu));
      p.quad('dark', PR(i, s * rw, rb), PR(j, s * rw, rb), PR(j, 0, ra), PR(i, 0, ra));
    }
  }
  if (!o.closed && o.endCaps) {
    for (const i of [0, n - 1]) {
      p.quad('wall', P(i, -T / 2, yb), P(i, T / 2, yb), P(i, T / 2, yu), P(i, -T / 2, yu)); // 墙身端面只到底面高度，上面是墙帽端面（不叠）
      p.tri('dark', P(i, -e, H), P(i, -T / 2, yu), P(i, T / 2, yu));
      p.tri('dark', P(i, -e, H), P(i, T / 2, yu), P(i, e, H));
      p.tri('dark', P(i, -e, H), P(i, e, H), P(i, 0, top));
      p.tri('dark', PR(i, -rw, rb), PR(i, rw, rb), PR(i, 0, ra));
    }
  }
  return p;
}

/**
 * 墙门（局部坐标：门洞中心在墙中线、地面 0，x 沿墙，+z 朝巷子）。
 * withHead：门洞处墙加厚一段（门垛，每边比墙面凸出 12 厘米），上面一个小两坡门头（屋脊顺墙，两坡朝门里门外，不倒扣）；
 * 不带门头（T1）就只在墙两面贴深色门板。inner：墙里面也贴门板（门里是院子时；门里是倒座就不用）。
 */
function gate(o: { T: number; wallH: number; gw: number; withHead: boolean; inner: boolean; pitch: number }): { part: Part; height: number } {
  const p = new Part();
  const dh = Math.min(2.6, o.wallH - 0.45);
  if (!o.withHead) {
    for (const s of o.inner ? [1, -1] : [1]) {
      const z = s * (o.T / 2 + 0.06);
      p.opening('gate', s > 0 ? [-o.gw / 2, 0.05, z] : [o.gw / 2, 0.05, z], s > 0 ? [o.gw / 2, 0.05, z] : [-o.gw / 2, 0.05, z], s > 0 ? [o.gw / 2, dh, z] : [-o.gw / 2, dh, z], s > 0 ? [-o.gw / 2, dh, z] : [o.gw / 2, dh, z]);
    }
    return { part: p, height: o.wallH };
  }
  const bl = o.gw + 1.1, bt = o.T / 2 + 0.12, Hg = o.wallH + 0.45, yb = -0.25;
  // 门垛：前后两面 + 两头
  for (const s of [1, -1]) {
    p.quad('wall', [-bl / 2, yb, s * bt], [bl / 2, yb, s * bt], [bl / 2, Hg - 0.05, s * bt], [-bl / 2, Hg - 0.05, s * bt]);
    p.quad('wall', [s * bl / 2, yb, -bt], [s * bl / 2, yb, bt], [s * bl / 2, Hg - 0.05, bt], [s * bl / 2, Hg - 0.05, -bt]);
  }
  gableRoof(p, bl / 2, bt, Hg, bt * Math.tan(THREE.MathUtils.degToRad(o.pitch + 2)), 0.32, 0.1, 0.08, 0.1);
  const dh2 = Math.min(2.6, Hg - 0.7);
  for (const s of o.inner ? [1, -1] : [1]) {
    const z = s * (bt + 0.06);
    p.opening('gate', s > 0 ? [-o.gw / 2, 0.05, z] : [o.gw / 2, 0.05, z], s > 0 ? [o.gw / 2, 0.05, z] : [-o.gw / 2, 0.05, z], s > 0 ? [o.gw / 2, dh2, z] : [-o.gw / 2, dh2, z], s > 0 ? [-o.gw / 2, dh2, z] : [o.gw / 2, dh2, z]);
  }
  return { part: p, height: Hg + bt * Math.tan(THREE.MathUtils.degToRad(o.pitch + 2)) + 0.1 };
}

/** 一块院地（高 0.02，比地面高 2 厘米，不和地面共面） */
function yardPart(x0: number, x1: number, z0: number, z1: number): Part {
  const p = new Part();
  p.quad('yard', [x0, 0.02, z1], [x1, 0.02, z1], [x1, 0.02, z0], [x0, 0.02, z0]);
  return p;
}

function hashSeed(n: number) { let h = (n * 2654435761) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13; return h >>> 0 || 1; }

/** 生成一个院落的合并几何（不建材质，不碰 DOM，可以在 worker 里跑） */
export function courtyardGeometry(params: CourtyardParams): CourtyardGeometry {
  const t = params.template;
  const seed = params.seed ?? 1;
  const r = rng(hashSeed(seed + 7919 * ('T1T2T3T4T5'.indexOf(t) + 1)));
  for (let i = 0; i < 3; i++) r();
  const U = (a: number, b: number) => a + (b - a) * r();
  const pitch = params.pitch ?? U(26, 32);
  const tanP = Math.tan(THREE.MathUtils.degToRad(pitch));
  const aged = params.aged ?? U(0.2, 0.4);
  const col = new Collector();
  const houses: CourtyardSpec['houses'] = [];
  const GAP = 0.06; // 房子外墙离院墙内皮
  const T = t === 'T4' ? 0.36 : t === 'T5' ? 0.24 : 0.3;
  const yardColor = r() < 0.5 ? YARD_STONE : YARD_EARTH;

  /** 放一栋房子：中心 (x, z)、转角 a（0 = 正面朝 +z 巷子；π = 朝里；±π/2 = 厢房朝院子中间） */
  const put = (name: string, o: HouseOpts, x: number, z: number, a: number) => {
    col.add(house(o), rot(x, z, a), o.H + o.R);
    houses.push({ name, w: +o.w.toFixed(2), d: +o.d.toFixed(2), eave: +o.H.toFixed(2) });
  };
  const roofR = (d: number) => (d / 2) * tanP;

  let W: number, D: number, wallH: number, units: number | undefined;

  if (t === 'T5') {
    // ---- 沿街店屋排：两层连排，一条长屋脊，正面朝大街；后面每户一个小院，户与户之间矮隔墙 ----
    units = params.units ?? (params.width ? Math.max(2, Math.round(params.width / 4)) : 4 + Math.floor(r() * 7));
    const uw = params.width ? params.width / units : U(3.8, 4.2);
    W = uw * units;
    const bd = U(8, 10), H = U(6, 7), yardD = U(6, 8), setback = 0.6;
    D = params.depth ?? setback + bd + yardD;
    const bw = W - 0.1, zb = -setback - bd; // 店屋后墙外皮
    put('店屋排', { w: bw, d: bd, H, R: roofR(bd), ev: 0.6, shopUnit: uw }, 0, -setback - bd / 2, 0);
    wallH = params.wallHeight ?? U(2.4, 3);
    const xs = W / 2 - 0.12 - T / 2, zr = -D + 0.05 + T / 2;
    // 后院围墙：U 形，两头伸进店屋 0.3 米（端头封口，露在山墙外的那一小截也是封好的）
    col.add(wallRun([[xs, zb + 0.3], [xs, zr], [-xs, zr], [-xs, zb + 0.3]], { H: wallH, T, closed: false, endCaps: true }), null, wallH);
    // 户间隔墙：矮 0.45 米，两头分别埋进店屋和后墙，不用封口
    for (let k = 1; k < units; k++) {
      const x = -W / 2 + uw * k;
      col.add(wallRun([[x, zb + 0.3], [x, zr]], { H: wallH - 0.45, T: 0.2, over: 0.12, rise: 0.14, closed: false }), null, wallH);
    }
    col.add(yardPart(-xs, xs, zr, zb + 0.1), null, 1, YARD_EARTH);
  } else {
    // ---- 合院：一圈闭合院墙 + 房子 ----
    const range: Record<string, [number, number, number, number]> = { T1: [10, 14, 12, 18], T2: [14, 18, 18, 22], T3: [16, 20, 20, 25], T4: [18, 24, 32, 45] };
    const [w0, w1, d0, d1] = range[t];
    W = params.width ?? U(w0, w1);
    D = params.depth ?? U(d0, d1);
    const xi = W / 2 - 0.05 - T; // 院墙内皮
    const zFront = -0.05 - T, zRear = -D + 0.05 + T;
    const wingSide = (v: string | undefined, def: () => 'both' | 'left' | 'right' | 'none') => (v ?? def()) as 'both' | 'left' | 'right' | 'none';
    const pickWings = () => { const q = r(); return q < 0.6 ? 'both' : q < 0.8 ? 'left' : 'right'; };
    // 按房子算院墙上限：挨墙的房子檐口要从墙帽上方挑出去
    let wallMax = Infinity, gateMax = Infinity;
    const touch = (H: number) => { wallMax = Math.min(wallMax, H - 0.7); };
    const iw = 2 * xi - 2 * GAP; // 满宽房子的面阔
    let gateInner = true; // 门里是院子（不是倒座）
    let gx = 0;
    const wingPair = (which: string, zA: number, zB: number, H: number, dw: number) => {
      // 厢房：脊沿 z（顺院子方向），正面朝院子中间；占 z ∈ [zB, zA]
      const len = zA - zB;
      if (len < 3) return;
      for (const s of [-1, 1]) {
        if (which === 'none' || (which === 'left' && s > 0) || (which === 'right' && s < 0)) continue;
        put(s < 0 ? '西厢' : '东厢', { w: len, d: dw, H, R: roofR(dw), ev: 0.4, door: 1.2 }, s * (xi - GAP - dw / 2), (zA + zB) / 2, -s * Math.PI / 2);
        touch(H);
      }
    };
    if (t === 'T1') {
      const hw = Math.min(U(9, 11), iw), hd = U(6, 7), H = U(3.5, 4);
      const hx = (r() - 0.5) * Math.max(0, iw - hw);
      put('正屋', { w: hw, d: hd, H, R: roofR(hd), ev: 0.5, door: 1.4 }, hx, zRear + GAP + hd / 2, 0);
      touch(H);
      gx = (r() - 0.5) * Math.min(3, W - 4);
    } else if (t === 'T2') {
      const md = U(6.5, 7.2), mH = U(4, 4.5), mev = 0.5;
      put('正屋', { w: iw, d: md, H: mH, R: roofR(md), ev: mev, door: 1.6 }, 0, zRear + GAP + md / 2, 0);
      touch(mH);
      const zA = zRear + GAP + md + mev + 0.15, wl = Math.min(U(6, 7), zFront - 2.5 - zA);
      wingPair(wingSide(params.wings, pickWings), zA + wl, zA, U(3.4, 3.6), U(3.6, 4.2));
    } else if (t === 'T3') {
      const md = U(6.5, 7.5), mH = U(4.4, 5), mev = 0.5;
      const fd = U(5, 6), fH = U(4.1, 4.6), fev = 0.5;
      put('正屋', { w: iw, d: md, H: mH, R: roofR(md), ev: mev, door: 1.6 }, 0, zRear + GAP + md / 2, 0);
      put('倒座', { w: iw, d: fd, H: fH, R: roofR(fd), ev: fev, door: 1.4 }, 0, zFront - GAP - fd / 2, Math.PI);
      touch(mH); touch(fH); gateMax = fH - 1.3; gateInner = false;
      const zB = zFront - GAP - fd - fev - 0.15, zA = zRear + GAP + md + mev + 0.15;
      wingPair(wingSide(params.wings, () => (r() < 0.7 ? 'both' : r() < 0.5 ? 'left' : 'right')), zB, zA, U(3.8, 4.2), U(3.6, 4.2));
    } else {
      // T4 两进：倒座 — 前院（厢房可有可无）— 前厅 — 后院（两厢）— 后堂
      const fd = U(5, 6), fH = U(5.4, 6), hd1 = U(7.5, 8.5), hH1 = U(5.4, 6), hd2 = U(7.5, 8.5), hH2 = U(5.5, 6), ev = 0.55;
      const inner = zFront - zRear;
      const court = inner - 2 * GAP - fd - hd1 - hd2;
      const c1 = court * 0.45;
      const zFd = zFront - GAP - fd / 2, zH1 = zFront - GAP - fd - c1 - hd1 / 2, zH2 = zRear + GAP + hd2 / 2;
      put('倒座', { w: iw, d: fd, H: fH, R: roofR(fd), ev, door: 1.6 }, 0, zFd, Math.PI);
      put('前厅', { w: iw, d: hd1, H: hH1, R: roofR(hd1), ev, door: 2 }, 0, zH1, 0);
      put('后堂', { w: iw, d: hd2, H: hH2, R: roofR(hd2), ev, door: 2 }, 0, zH2, 0);
      touch(fH); touch(hH1); touch(hH2); gateMax = fH - 1.3; gateInner = false;
      const wH = U(4.9, 5.3), wd = U(3.8, 4.4);
      // 前院：倒座和前厅之间
      wingPair(wingSide(params.frontWings, () => { const q = r(); return q < 0.4 ? 'both' : q < 0.7 ? 'none' : q < 0.85 ? 'left' : 'right'; }),
        zFront - GAP - fd - ev - 0.15, zH1 + hd1 / 2 + ev + 0.15, wH, wd);
      // 后院：前厅和后堂之间
      wingPair(wingSide(params.wings, () => 'both'), zH1 - hd1 / 2 - ev - 0.15, zH2 + hd2 / 2 + ev + 0.15, wH, wd);
    }
    const [h0, h1] = t === 'T4' ? [4, 5] : t === 'T1' ? [2.5, 3.2] : [2.5, 3.5];
    wallH = params.wallHeight ?? Math.min(U(h0, h1), wallMax, gateMax);
    const xo = W / 2 - 0.05 - T / 2, zo0 = -0.05 - T / 2, zo1 = -D + 0.05 + T / 2;
    col.add(wallRun([[-xo, zo0], [xo, zo0], [xo, zo1], [-xo, zo1]], { H: wallH, T, closed: true }), null, wallH);
    const side = params.gateSide ?? 'front';
    if (side === 'front') {
      const g = gate({ T, wallH, gw: t === 'T4' ? 1.8 : t === 'T1' ? 1.2 : 1.5, withHead: t !== 'T1', inner: gateInner, pitch });
      col.add(g.part, rot(gx, zo0, 0), g.height);
    } else {
      // 后门、侧门：只在墙外面贴一樘木门（门里是房子或厢房的墙，不贴里面）
      const g = gate({ T, wallH, gw: 1.1, withHead: false, inner: false, pitch });
      if (side === 'back') col.add(g.part, rot(Math.max(-xo + 1.2, Math.min(xo - 1.2, gx)), zo1, Math.PI), g.height);
      else col.add(g.part, rot(side === 'right' ? xo : -xo, zo0 + (zo1 - zo0) * 0.35, side === 'right' ? Math.PI / 2 : -Math.PI / 2), g.height);
    }
    col.add(yardPart(-xo, xo, zo1, zo0), null, 1, yardColor);
  }

  const merge = (k: Key) => {
    const gs = col.g[k];
    if (!gs.length) { const e = new THREE.BufferGeometry(); e.setAttribute('position', new THREE.Float32BufferAttribute([], 3)); return e; }
    return mergeGeometries(gs)!;
  };
  const out = { wall: merge('wall'), tile: merge('tile'), dark: merge('dark'), door: merge('door'), yard: merge('yard') };
  const triangles = Object.values(out).reduce((s, g) => s + g.getAttribute('position').count / 3, 0);
  return {
    ...out,
    triangles,
    spec: { template: t, seed, width: +W.toFixed(2), depth: +D.toFixed(2), pitch: +pitch.toFixed(1), aged: +aged.toFixed(2), wallHeight: +wallH.toFixed(2), houses, units },
  };
}

/** 某模板第 i 个变体（i 从 0 起，< COURTYARD_VARIANTS[模板]）：参数固定，全城同一变体共用这份几何 */
export function courtyardVariantParams(t: CourtyardTemplate, i: number): CourtyardParams {
  const base: CourtyardParams = { template: t, seed: 101 + i * 37 };
  if (t === 'T2') base.wings = (['both', 'both', 'left', 'right'] as const)[i % 4];
  if (t === 'T3') base.wings = (['both', 'both', 'left'] as const)[i % 3];
  if (t === 'T4') base.frontWings = (['both', 'none', 'left'] as const)[i % 3];
  if (t === 'T5') base.units = [4, 6, 8, 10][i % 4];
  return base;
}

export function courtyardVariant(t: CourtyardTemplate, i: number, gateSide: CourtyardParams['gateSide'] = 'front'): CourtyardGeometry {
  return courtyardGeometry({ ...courtyardVariantParams(t, i), gateSide });
}

/**
 * 门窗贴图（四格，见 ATLAS）。2026-12-02 用户："门怎么就是一块黑色？稍微做一下门的细节。窗户也都是黑色的"。
 * 依据：用户给的宅院照片（墙门、槅扇、木格窗）、类型卡附录的店屋照片（排门板）。颜色：门板栗褐、门框深褐、格心浅褐、格后暗。
 */
export function doorAtlasTexture(): THREE.CanvasTexture {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d')!;
  const cell = (u0: number, v0: number, f: (x: number, y: number, w: number, h: number) => void) => { const x = u0 * S, y = (1 - v0 - 0.5) * S; g.save(); g.translate(x, y); f(0, 0, S / 2, S / 2); g.restore(); };
  const wood = '#5a3a26', frame = '#2e1d13', light = '#7a5638', dark = '#140d09';
  // 院门：门框、门楣、两扇木板门（竖向拼板 + 三道横档）、门环、石门槛
  cell(0, 0.5, (_x, _y, w, h) => {
    g.fillStyle = frame; g.fillRect(0, 0, w, h);
    g.fillStyle = '#6e6a62'; g.fillRect(0, h - 14, w, 14); // 石门槛
    g.fillStyle = '#3a2618'; g.fillRect(10, 10, w - 20, 26); // 门楣
    for (const k of [0, 1]) {
      const lx = 16 + k * ((w - 32) / 2 + 2), lw = (w - 32) / 2 - 2, ly = 40, lh = h - 58;
      g.fillStyle = wood; g.fillRect(lx, ly, lw, lh);
      g.strokeStyle = '#3d2719'; g.lineWidth = 2;
      for (let p = lx + 14; p < lx + lw; p += 16) { g.beginPath(); g.moveTo(p, ly); g.lineTo(p, ly + lh); g.stroke(); } // 拼板缝
      g.fillStyle = '#4a2f1f'; for (const t of [0.15, 0.5, 0.85]) g.fillRect(lx, ly + lh * t - 5, lw, 10); // 横档
      g.strokeStyle = '#b08a4a'; g.lineWidth = 3; g.beginPath(); g.arc(k ? lx + 14 : lx + lw - 14, ly + lh * 0.5, 7, 0, Math.PI * 2); g.stroke(); // 门环
    }
    g.fillStyle = dark; g.fillRect(w / 2 - 2, 40, 4, h - 58); // 两扇之间的缝
  });
  // 房门：槅扇两扇（上格心、下裙板）
  cell(0.5, 0.5, (_x, _y, w, h) => {
    g.fillStyle = frame; g.fillRect(0, 0, w, h);
    for (const k of [0, 1]) {
      const lx = 10 + k * (w / 2 - 5), lw = w / 2 - 15, ly = 10, lh = h - 20;
      g.fillStyle = wood; g.fillRect(lx, ly, lw, lh);
      const gx = lx + 10, gy = ly + 10, gw = lw - 20, gh = lh * 0.55;
      g.fillStyle = dark; g.fillRect(gx, gy, gw, gh); // 格心后面暗
      g.strokeStyle = light; g.lineWidth = 3;
      for (let p = gx; p <= gx + gw; p += gw / 5) { g.beginPath(); g.moveTo(p, gy); g.lineTo(p, gy + gh); g.stroke(); }
      for (let p = gy; p <= gy + gh; p += gh / 8) { g.beginPath(); g.moveTo(gx, p); g.lineTo(gx + gw, p); g.stroke(); }
      g.fillStyle = '#4a2f1f'; g.fillRect(gx, gy + gh + 12, gw, 10); // 腰串
      g.strokeStyle = '#3d2719'; g.lineWidth = 2; g.strokeRect(gx + 6, gy + gh + 32, gw - 12, lh - gh - 52); // 裙板线脚
    }
  });
  // 木格窗：窗框 + 方格（照片里的格子窗）
  cell(0, 0, (_x, _y, w, h) => {
    g.fillStyle = frame; g.fillRect(0, 0, w, h);
    const gx = 18, gy = 18, gw = w - 36, gh = h - 36;
    g.fillStyle = dark; g.fillRect(gx, gy, gw, gh);
    g.strokeStyle = light; g.lineWidth = 3;
    for (let p = gx; p <= gx + gw + 0.5; p += gw / 8) { g.beginPath(); g.moveTo(p, gy); g.lineTo(p, gy + gh); g.stroke(); }
    for (let p = gy; p <= gy + gh + 0.5; p += gh / 8) { g.beginPath(); g.moveTo(gx, p); g.lineTo(gx + gw, p); g.stroke(); }
    g.fillStyle = '#4a2f1f'; g.fillRect(w / 2 - 4, gy, 8, gh); // 两扇窗之间的竖框
  });
  // 店屋排门板：一块块竖板，上面一道横楣
  cell(0.5, 0, (_x, _y, w, h) => {
    g.fillStyle = frame; g.fillRect(0, 0, w, h);
    g.fillStyle = '#3a2618'; g.fillRect(0, 0, w, 22);
    const n = 8, bw = (w - 16) / n;
    for (let k = 0; k < n; k++) {
      g.fillStyle = k % 2 ? '#5d3d28' : '#563824'; g.fillRect(8 + k * bw + 2, 26, bw - 4, h - 34);
      g.fillStyle = 'rgba(255,240,200,0.12)'; g.fillRect(8 + k * bw + 2, 26, 3, h - 34);
    }
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** 石板铺地贴图（一张 4 米见方）：长条石错缝铺（照片里院子的石板），深浅不一、石缝发暗。院子和巷子共用 */
export function slabTexture(): THREE.CanvasTexture {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.fillStyle = '#3e3c38'; g.fillRect(0, 0, S, S); // 石缝
  let sd = 3; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const rowH = S / 8; // 一行 0.5 米
  for (let row = 0; row < 8; row++) {
    let x = -r() * 60;
    while (x < S) {
      const w = 70 + r() * 70; // 0.55–1.1 米长
      const v = 112 + r() * 40, tint = r() * 10;
      g.fillStyle = `rgb(${v + tint},${v + tint * 0.6},${v - 4})`;
      g.fillRect(x + 2, row * rowH + 2, w - 4, rowH - 4);
      if (x + w > S) { g.fillRect(x + 2 - S, row * rowH + 2, w - 4, rowH - 4); } // 横向无缝
      for (let k = 0; k < 6; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '60,58,52' : '190,185,175'},${0.08 + r() * 0.1})`; g.fillRect(x + 4 + r() * (w - 12), row * rowH + 4 + r() * (rowH - 12), 4 + r() * 10, 3 + r() * 6); }
      x += w;
    }
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export interface CourtyardMaterials {
  wall: THREE.MeshStandardMaterial;
  tile: THREE.MeshStandardMaterial;
  dark: THREE.MeshStandardMaterial;
  door: THREE.MeshStandardMaterial;
  yard: THREE.MeshStandardMaterial;
}

const matCache = new Map<number, CourtyardMaterials>();
let shared: Omit<CourtyardMaterials, 'wall'> | null = null;

/** 院落材质：做旧程度按 0.05 一档缓存（全城几套），瓦、暗色、门、院地全城共用一套 */
export function courtyardMaterials(aged: number): CourtyardMaterials {
  const lv = Math.round(aged * 20) / 20;
  const hit = matCache.get(lv);
  if (hit) return hit;
  if (!shared) {
    shared = {
      tile: new THREE.MeshStandardMaterial({ map: tileTexture(), roughness: 0.9, side: THREE.DoubleSide, userData: { envScale: 0.25, roof: true } }),
      dark: new THREE.MeshStandardMaterial({ color: '#1b1b1c', roughness: 0.92, side: THREE.DoubleSide, userData: { envScale: 0.3 } }),
      door: new THREE.MeshStandardMaterial({ map: doorAtlasTexture(), roughness: 0.85, side: THREE.DoubleSide, userData: { envScale: 0.3 } }),
      yard: new THREE.MeshStandardMaterial({ map: slabTexture(), vertexColors: true, roughness: 0.95, side: THREE.DoubleSide, userData: { envScale: 0.4 } }),
    };
  }
  const wall = new THREE.MeshStandardMaterial({ map: agedWallTexture(17 + Math.round(lv * 100), lv, 0), color: '#dcd7cc', roughness: 0.95, side: THREE.DoubleSide });
  wall.map!.wrapT = THREE.ClampToEdgeWrapping;
  const m = { wall, ...shared };
  matCache.set(lv, m);
  return m;
}

/**
 * 杭州城的小房子（2026-12-03 用户："有空的地方，是不是可以搭一些凉亭，木头房屋？现在大都是砖墙的房子"）。
 * 一栋不带院墙的两坡房（和院落里的房子同一套几何：墙、瓦、暗色底面封檐屋脊、门窗），墙面材质由调用方换：
 * 木板屋用木板贴图（`plankTexture`）、小庙刷土黄、草顶用 `thatchTexture`。原点在正面墙中点、地面 0，+z 朝正面。
 */
export function cottageGeometry(w: number, d: number, H: number, pitchDeg: number, door = 1.1): CourtyardGeometry {
  const col = new Collector();
  const R = (d / 2) * Math.tan(THREE.MathUtils.degToRad(pitchDeg));
  col.add(house({ w, d, H, R, ev: 0.45, door }), rot(0, -d / 2 - 0.06, 0), H + R);
  const merge = (k: Key) => { const gs = col.g[k]; if (!gs.length) { const e = new THREE.BufferGeometry(); e.setAttribute('position', new THREE.Float32BufferAttribute([], 3)); return e; } return mergeGeometries(gs)!; };
  const out = { wall: merge('wall'), tile: merge('tile'), dark: merge('dark'), door: merge('door'), yard: merge('yard') };
  const triangles = Object.values(out).reduce((sum, g) => sum + g.getAttribute('position').count / 3, 0);
  return { ...out, triangles, spec: { template: 'T1', seed: 0, width: w, depth: d + 0.12, pitch: pitchDeg, aged: 0.5, wallHeight: 0, houses: [{ name: '小屋', w, d, eave: H }] } };
}

/**
 * 凉棚、茶棚：四或六根木柱 + 两坡顶（瓦或草），没有墙。原点在正面中点、地面 0，+z 朝正面。返回柱子、顶（带屋面贴图坐标）、檐下暗面
 */
export function shedGeometry(w: number, d: number, H: number, pitchDeg: number): { posts: THREE.BufferGeometry; roof: THREE.BufferGeometry; under: THREE.BufferGeometry } {
  const posts: THREE.BufferGeometry[] = [];
  const nx = w > 5 ? 3 : 2;
  for (let i = 0; i < nx; i++) for (const zz of [-0.4, -d + 0.4]) {
    const x = -w / 2 + 0.4 + ((w - 0.8) * i) / (nx - 1);
    posts.push(new THREE.BoxGeometry(0.16, H + 0.3, 0.16).translate(x, (H + 0.3) / 2 - 0.3, zz));
  }
  const R = (d / 2 + 0.5) * Math.tan(THREE.MathUtils.degToRad(pitchDeg)), hw = w / 2 + 0.5, z0 = 0.1, z1 = -d - 0.1, zm = -d / 2;
  const q = (a: number[], b: number[], c: number[], e: number[]) => [...a, ...b, ...c, ...a, ...c, ...e];
  const roofPos = [...q([-hw, H, z0], [hw, H, z0], [hw, H + R, zm], [-hw, H + R, zm]), ...q([hw, H, z1], [-hw, H, z1], [-hw, H + R, zm], [hw, H + R, zm])];
  const roof = new THREE.BufferGeometry(); roof.setAttribute('position', new THREE.Float32BufferAttribute(roofPos, 3)); roof.computeVertexNormals(); addRoofUV(roof);
  const under = new THREE.BufferGeometry(); // 檐下：比瓦面低 8 厘米的一层暗面（从下往上看不是透的）
  under.setAttribute('position', new THREE.Float32BufferAttribute(roofPos.map((v, i) => (i % 3 === 1 ? v - 0.08 : v)), 3)); under.computeVertexNormals();
  return { posts: mergeGeometries(posts)!, roof, under };
}

/** 木板墙贴图（6 米宽一张，和白墙贴图坐标一样）：竖拼木板、板缝暗、下半截发黑 */
export function plankTexture(): THREE.CanvasTexture {
  const W = 512, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  let sd = 5; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const bw = W / 24; // 一块板 0.25 米
  for (let k = 0; k < 24; k++) { const v = 88 + r() * 30; g.fillStyle = `rgb(${v},${v * 0.72},${v * 0.5})`; g.fillRect(k * bw, 0, bw, H); g.fillStyle = 'rgba(25,15,8,0.8)'; g.fillRect(k * bw, 0, 1.5, H); }
  for (let k = 0; k < 600; k++) { g.fillStyle = `rgba(30,20,12,${r() * 0.25})`; g.fillRect(r() * W, r() * H, 1, 4 + r() * 20); }
  const gr = g.createLinearGradient(0, H * 0.75, 0, H); gr.addColorStop(0, 'rgba(20,15,10,0)'); gr.addColorStop(1, 'rgba(20,15,10,0.6)'); g.fillStyle = gr; g.fillRect(0, H * 0.75, W, H * 0.25);
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** 草顶贴图（屋面贴图坐标）：稻草色、顺坡的草茎纹、发灰 */
export function thatchTexture(): THREE.CanvasTexture {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d')!;
  let sd = 9; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  g.fillStyle = '#6d6250'; g.fillRect(0, 0, S, S);
  for (let k = 0; k < 2500; k++) { const v = 70 + r() * 60; g.fillStyle = `rgba(${v + 20},${v + 8},${v - 15},0.5)`; g.fillRect(r() * S, r() * S, 1, 6 + r() * 14); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}

/**
 * 杭州城做旧三档的白墙材质（2026-12-03 用户：至少要有新、中等新、旧三个档次）：0 新（几乎没痕迹）、1 中（轻微雨痕）、2 旧（雨痕、墙脚泛潮明显）。
 * 贴图去色 0.7（青苔斑不发绿，旧是发灰发黄）。每档全城共用一份
 */
const tierCache: THREE.MeshStandardMaterial[] = [];
export function courtyardWallTier(tier: 0 | 1 | 2): THREE.MeshStandardMaterial {
  if (tierCache[tier]) return tierCache[tier];
  const strength = [0.1, 0.45, 0.95][tier];
  const wall = new THREE.MeshStandardMaterial({ map: agedWallTexture(41 + tier * 13, strength, 0, 0.7), color: '#dcd7cc', roughness: 0.95, side: THREE.DoubleSide });
  wall.map!.wrapT = THREE.ClampToEdgeWrapping;
  return (tierCache[tier] = wall);
}

/** 院落：返回一组 5 块网格（白墙、瓦面、暗色、门窗、院地），userData.spec 是取值、userData.triangles 是三角形数 */
export function createCourtyard(params: CourtyardParams): THREE.Group {
  const cg = courtyardGeometry(params);
  const m = courtyardMaterials(cg.spec.aged);
  const g = new THREE.Group();
  g.name = `院落 ${cg.spec.template}`;
  for (const k of ['wall', 'tile', 'dark', 'door', 'yard'] as const) {
    if (!cg[k].getAttribute('position').count) continue;
    const mesh = new THREE.Mesh(cg[k], m[k]);
    mesh.castShadow = k !== 'yard';
    mesh.receiveShadow = true;
    mesh.name = k;
    g.add(mesh);
  }
  g.userData.kind = '院落';
  g.userData.spec = cg.spec;
  g.userData.triangles = cg.triangles;
  return g;
}
