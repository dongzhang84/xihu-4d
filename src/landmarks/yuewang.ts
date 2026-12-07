import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { slabTexture } from '../generators/courtyard';

/**
 * 岳王庙和岳飞墓，约 1915（2026-12-04 设计稿；考据 docs/research/岳王庙.md，数据 data/features/yuewang.json）。
 * 第 1 步只做地基（用户："先建立地基，然后是建筑，然后是墓等等"）：台地整平、挡土墙、铺地、方池、墙基、台基、台阶、墓基。
 * 本地坐标 (u, v)：原点 = 岳飞墓，u 朝东偏南 17°（墓轴），v 朝南偏西 17°（庙轴）。three.js 里 x = u、z = v，
 * 整组 rotation.y = −17° 放到世界坐标（世界 x = X0 + u cos − v sin，z = Z0 + u sin + v cos）。标高相对湖面。
 */
export type Rect = [number, number, number, number];
export interface YueData {
  frame: { x: number; z: number; angle: number };
  templeAxis: number;
  /** bank：临水一侧砌直上直下的石驳岸，不往外垫坡（郭庄临湖） */
  terraces: { name: string; rect: Rect; poly?: [number, number][]; y: number; pave: 'slab' | 'earth' | null; bank?: boolean }[]; // earth：泥地（俞楼院子，12-04 用户：院子最好是泥地、中轴一条石头路）
  /** open：这几边不砌池壁（通湖的水道口）；两池相交的地方也不砌。poly：不规则池子（郭庄，按今天的地图），rect 填它的外框 */
  pools: { name: string; rect: Rect; poly?: [number, number][]; water: number; bottom: number; open?: ('+u' | '-u' | '+v' | '-v')[] }[];
  /** 地形数据冒高的地方削成缓坡（岳王庙：大殿、古樟没扣干净）：u > u0 一带，y ≤ y0 + slope·max(0, −v − v0) */
  cap?: { u0: number; v1: number; y0: number; v0: number; slope: number };
  /** 整片往下削（郭庄：园子和门前的路），rect 里不高于 y，外面 blend 米内过渡 */
  lowers?: { rect: Rect; y: number; blend: number }[];
  /** 斜着封顶（俞楼楼后的山坡，孤山地形含树冠）：rect 里 y ≤ y0 + slope·max(0, v0 − v)（往 −v 越走越高），外面 blend 米内过渡 */
  slopeCaps?: { rect: Rect; y0: number; v0: number; slope: number; blend: number }[];
  /** 上山的坡道：沿 path 宽 w 的带子里地面是从 from 到 to 的均匀斜坡（挖高垫低），两侧 blend 米内接回原地形。台阶铺在上面（俞楼上山石阶，12-04 用户："应该是在山上开出的台阶"） */
  ramps?: { path: [number, number][]; w: number; from: number; to: number; blend: number }[];
  walls: { name: string; kind: 'white' | 'rubble'; h: number; path: [number, number][]; gates?: [[number, number], [number, number]][] }[];
  bases: { name: string; c: [number, number]; w: number; d: number; h: number }[];
  tombs: { name: string; c: [number, number]; r: number; baseH: number }[];
  steps: { name: string; c: [number, number]; w: number; from: number; to: number; dir: '+u' | '-u' | '+v' | '-v' }[];
}

export function yueFrame(D: YueData) {
  const a = THREE.MathUtils.degToRad(D.frame.angle), c = Math.cos(a), s = Math.sin(a);
  return {
    rotY: -a,
    toWorld: (u: number, v: number): [number, number] => [D.frame.x + u * c - v * s, D.frame.z + u * s + v * c],
    toLocal: (x: number, z: number): [number, number] => { const dx = x - D.frame.x, dz = z - D.frame.z; return [dx * c + dz * s, -dx * s + dz * c]; },
  };
}

const inRect = (r: Rect, u: number, v: number, m = 0) => u >= r[0] - m && u <= r[2] + m && v >= r[1] - m && v <= r[3] + m;
const rectDist = (r: Rect, u: number, v: number) => Math.hypot(Math.max(r[0] - u, 0, u - r[2]), Math.max(r[1] - v, 0, v - r[3]));
type Terr = YueData['terraces'][number];
/** 台地轮廓（逆时针、外法线朝外）：给了 poly 用 poly（墓台跟着弧形墙走），否则用 rect */
export const terrPoly = (t: Terr): [number, number][] => t.poly ?? [[t.rect[0], t.rect[1]], [t.rect[2], t.rect[1]], [t.rect[2], t.rect[3]], [t.rect[0], t.rect[3]]];
const inPoly = (P: [number, number][], u: number, v: number) => {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [ui, vi] = P[i], [uj, vj] = P[j]; if ((vi > v) !== (vj > v) && u < ((uj - ui) * (v - vi)) / (vj - vi) + ui) c = !c; }
  return c;
};
/** 点到多边形外接框的距离：到多边形边的距离一定不小于它（2026-12-04 加载第二轮：先用它粗筛，远处的点不必逐边算，结果不变） */
const boxOf = new WeakMap<object, [number, number, number, number]>();
const polyBox = (P: [number, number][]) => { let b = boxOf.get(P); if (!b) { b = [Infinity, Infinity, -Infinity, -Infinity]; for (const [u, v] of P) { b[0] = Math.min(b[0], u); b[1] = Math.min(b[1], v); b[2] = Math.max(b[2], u); b[3] = Math.max(b[3], v); } boxOf.set(P, b); } return b; };
const boxDist = (b: [number, number, number, number], u: number, v: number) => Math.hypot(Math.max(b[0] - u, 0, u - b[2]), Math.max(b[1] - v, 0, v - b[3]));
/** 台地外接框（rect 台地就是 rect 本身；poly 台地按 poly） */
const terrBox = (t: Terr) => (t.poly ? polyBox(t.poly) : (boxOf.get(t) ?? (boxOf.set(t, [Math.min(t.rect[0], t.rect[2]), Math.min(t.rect[1], t.rect[3]), Math.max(t.rect[0], t.rect[2]), Math.max(t.rect[1], t.rect[3])]), boxOf.get(t)!)));
/* 外接框外 1e-3 米以上：点不在多边形里，到边的距离也 > 1e-6（判断和原来一样，只是不算） */
const inTerr = (t: Terr, u: number, v: number) => (t.poly ? boxDist(polyBox(t.poly), u, v) <= 1e-3 && (inPoly(t.poly, u, v) || polyDist(t.poly, u, v) < 1e-6) : inRect(t.rect, u, v));
const polyDist = (P: [number, number][], u: number, v: number) => {
  let d = Infinity;
  for (let i = 0; i < P.length; i++) {
    const [a, b] = P[i], [c, e] = P[(i + 1) % P.length], L2 = (c - a) ** 2 + (e - b) ** 2, t = Math.max(0, Math.min(1, ((u - a) * (c - a) + (v - b) * (e - b)) / L2));
    d = Math.min(d, Math.hypot(u - a - t * (c - a), v - b - t * (e - b)));
  }
  return d;
};
type Pool = YueData['pools'][number];
/** (u, v) 在池子里（m：往外放宽 m 米） */
/* 外接框外 m + 1 毫米以上：不在多边形里，到边的距离也 ≥ m，判断和原来一样，只是不算（2026-12-06 加载 Part IV 小步 3：孤山路逐点问池子，原来每点都逐边算） */
export const inPool = (p: Pool, u: number, v: number, m = 0) => (p.poly ? boxDist(polyBox(p.poly), u, v) <= m + 1e-3 && (inPoly(p.poly, u, v) || (m > 0 && polyDist(p.poly, u, v) < m)) : inRect(p.rect, u, v, m));
const terrDist = (t: Terr, u: number, v: number) => (inTerr(t, u, v) ? 0 : polyDist(terrPoly(t), u, v));
const smooth = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

/**
 * 整平后的地面 (u, v) → y。dem 是原地形（相对湖面）。
 * 庙那一块（u > 70）地形数据冒到 13–28 米：今天的大殿、古樟没扣干净 [推测]，削成从北山路缓缓往北升的坡（每米 0.09）。
 * 台地里取台地标高（后列的盖前列的），池子里取池底。台地外：比台地低的地方 6 米内垫平过渡；比台地高的地方不动，砌挡土墙（yueFoundation）。
 */
/** (u, v) 到坡道中线的距离 d、投影处的坡面高 h */
export function rampAt(R: NonNullable<YueData['ramps']>[number], u: number, v: number) {
  const P = R.path; let total = 0; const L: number[] = [];
  for (let i = 0; i < P.length - 1; i++) { L.push(Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1])); total += L[i]; }
  let best = Infinity, s = 0, acc = 0;
  for (let i = 0; i < P.length - 1; i++) {
    const [a, b] = P[i], [c, e] = P[i + 1], t = Math.max(0, Math.min(1, ((u - a) * (c - a) + (v - b) * (e - b)) / (L[i] * L[i] || 1e-9)));
    const d = Math.hypot(u - a - t * (c - a), v - b - t * (e - b));
    if (d < best) { best = d; s = acc + t * L[i]; }
    acc += L[i];
  }
  return { d: best, h: R.from + ((R.to - R.from) * s) / (total || 1), s, total };
}

export function yueGround(D: YueData, dem: (u: number, v: number) => number) {
  const B = 6;
  const base = (u: number, v: number) => {
    let y = dem(u, v);
    if (D.cap) { const C = D.cap, f = smooth((u - C.u0) / 10) * (1 - smooth((v - C.v1) / 12)); y = y * (1 - f) + Math.min(y, C.y0 + C.slope * Math.max(0, -v - C.v0)) * f; }
    for (const L of D.lowers ?? []) { const w = smooth(1 - rectDist(L.rect, u, v) / L.blend); if (w > 0) y = y * (1 - w) + Math.min(y, L.y) * w; }
    for (const S of D.slopeCaps ?? []) { const w = smooth(1 - rectDist(S.rect, u, v) / S.blend); if (w > 0) y = y * (1 - w) + Math.min(y, S.y0 + S.slope * Math.max(0, S.v0 - v)) * w; }
    return y;
  };
  const terraceAt = (u: number, v: number) => { let t: Terr | null = null; for (const q of D.terraces) if (inTerr(q, u, v)) t = q; return t; };
  const ground = (u: number, v: number) => {
    for (const p of D.pools) if (inPool(p, u, v)) return p.bottom;
    const t = terraceAt(u, v); if (t) return t.y;
    const b = base(u, v);
    for (const R of D.ramps ?? []) { // 坡道：带子里取斜坡高，两侧过渡
      const r = rampAt(R, u, v);
      if (r.d <= R.w / 2) return r.h;
      if (r.d < R.w / 2 + R.blend) { const w = smooth((r.d - R.w / 2) / R.blend); return r.h * (1 - w) + b * w; }
    }
    // 挖方一侧：台地边外 0.35 米以内还算台地，陡坎落在挡土墙里（墙从边里 0.2 到边外 0.9，地形网格 0.5 米）
    /* 外接框距离已经 ≥ 门槛（多留 1 毫米）的台地，到台地的距离也 ≥ 门槛，判断结果不变，跳过不算（加载第二轮） */
    for (const q of D.terraces) if (b > q.y && boxDist(terrBox(q), u, v) < 0.351 && terrDist(q, u, v) < 0.35) return q.y;
    let best = b, bw = 0;
    for (const q of D.terraces) {
      if (b >= q.y || q.bank) continue;
      if (boxDist(terrBox(q), u, v) >= B + 1e-3) continue; /* 离台地 ≥ 6 米：w = 0，不会更新 best */
      const w = smooth(1 - terrDist(q, u, v) / B);
      if (w > bw) { bw = w; best = q.y * w + b * (1 - w); }
    }
    return best;
  };
  return { ground, base, terraceAt };
}

export interface YueMats { stone: THREE.Material; rubble: THREE.Material; paving: THREE.Material; plaster: THREE.Material; earth: THREE.Material }

export function yueMaterials(): YueMats {
  const tex = slabTexture(); tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return {
    stone: new THREE.MeshStandardMaterial({ color: '#77726a', roughness: 0.92, userData: { envScale: 0.25 } }),
    rubble: new THREE.MeshStandardMaterial({ color: '#625d53', roughness: 1, userData: { envScale: 0.25 } }),
    paving: new THREE.MeshStandardMaterial({ map: tex, color: '#d8dad8', roughness: 0.95, userData: { envScale: 0.12 } }), // 天光压低：阴影里不发蓝
    plaster: new THREE.MeshStandardMaterial({ color: '#d8d3c7', roughness: 0.95, userData: { envScale: 0.4 } }),
    earth: (() => { // 泥地：同白堤、苏堤路面的土路贴图（path.jpg + 法线，色调乘 0.95/0.9/0.85，2.5 米一张）。12-04 用户：原来用 mud.jpg（水边湿泥）太深
      const load = (n: string, srgb: boolean) => { const t = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}textures/ground/${n}`); t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
      return new THREE.MeshStandardMaterial({ map: load('path.jpg', true), normalMap: load('path_nor.jpg', false), normalScale: new THREE.Vector2(1.2, 1.2), color: new THREE.Color().setRGB(0.95, 0.9, 0.85, THREE.LinearSRGBColorSpace), roughness: 1, userData: { envScale: 1 } }); // 天光给满，同白堤路面（压低了偏橙）
    })(),
  };
}

/** 一段 (u0,v0)→(u1,v1) 的长方块，底 y0、顶 y1、厚 t（以线为中线；off 把它往线的左/右挪） */
function bar(u0: number, v0: number, u1: number, v1: number, y0: number, y1: number, t: number, off = 0, y1End?: number) {
  const L = Math.hypot(u1 - u0, v1 - v0), nu = -(v1 - v0) / L, nv = (u1 - u0) / L;
  const g = new THREE.BoxGeometry(L, y1 - y0, t);
  if (y1End !== undefined) { // 顶面斜：起点顶 y1、终点顶 y1End（挡土墙顶顺着坡走，不成锯齿）
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    for (let k = 0; k < pos.count; k++) if (pos.getY(k) > 0) pos.setY(k, (y1 - y0) / 2 + (pos.getX(k) > 0 ? y1End - y1 : 0));
    g.computeVertexNormals();
  }
  g.rotateY(-Math.atan2(v1 - v0, u1 - u0));
  g.translate((u0 + u1) / 2 + nu * off, (y0 + y1) / 2, (v0 + v1) / 2 + nv * off);
  return g;
}

export function createYueFoundation(D: YueData, M: YueMats, G: ReturnType<typeof yueGround>): THREE.Group {
  const grp = new THREE.Group(); grp.name = '岳王庙地基';
  const add = (gs: THREE.BufferGeometry[], m: THREE.Material, name: string) => {
    if (!gs.length) return; const mesh = new THREE.Mesh(mergeGeometries(gs), m); mesh.name = name; mesh.castShadow = mesh.receiveShadow = true; grp.add(mesh);
  };
  /** (u,v) 这一点、沿 (du,dv) 方向的台地边上是不是正好有一道院墙（离墙中线 0.45 米内、方向平行） */
  const onWall = (u: number, v: number, du: number, dv: number) => {
    const L0 = Math.hypot(du, dv) || 1;
    return D.walls.some((w) => w.path.some((p, i) => {
      if (i === w.path.length - 1) return false;
      const [a, b] = p, [c, d] = w.path[i + 1], dx = c - a, dz = d - b, L = Math.hypot(dx, dz) || 1;
      if (Math.abs((dx * dv - dz * du) / (L * L0)) > 0.2) return false;
      const t = Math.max(0, Math.min(1, ((u - a) * dx + (v - b) * dz) / (L * L)));
      return Math.hypot(a + dx * t - u, b + dz * t - v) < 0.45;
    }));
  };
  const stepRects: Rect[] = D.steps.map((s) => {
    const n = Math.max(1, Math.ceil((s.to - s.from) / 0.16)), run = n * 0.32, along = s.dir.endsWith('u');
    return along ? [s.c[0] - run / 2, s.c[1] - s.w / 2, s.c[0] + run / 2, s.c[1] + s.w / 2] : [s.c[0] - s.w / 2, s.c[1] - run / 2, s.c[0] + s.w / 2, s.c[1] + run / 2];
  });

  // 铺地：台地标高上 5 厘米（Z01：上下叠着的面至少错开 5 厘米），池子挖洞
  for (const t of D.terraces) {
    if (!t.pave) continue;
    const sh = new THREE.Shape(terrPoly(t).map(([a, b]) => new THREE.Vector2(a, -b)));
    for (const p of D.pools) if (inRect(t.rect, (p.rect[0] + p.rect[2]) / 2, (p.rect[1] + p.rect[3]) / 2)) {
      const [a, b, c, d] = p.rect;
      sh.holes.push(new THREE.Path(p.poly ? p.poly.map(([x, z]) => new THREE.Vector2(x, -z)) : [new THREE.Vector2(a, -b), new THREE.Vector2(a, -d), new THREE.Vector2(c, -d), new THREE.Vector2(c, -b)]));
    }
    const g = new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2);
    const pos = g.getAttribute('position') as THREE.BufferAttribute, uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let k = 0; k < pos.count; k++) uv.setXY(k, pos.getX(k) / (t.pave === 'earth' ? 2.5 : 4), pos.getZ(k) / (t.pave === 'earth' ? 2.5 : 4));
    g.translate(0, t.y + 0.05, 0);
    const m = new THREE.Mesh(g, t.pave === 'earth' ? M.earth : M.paving); m.name = `铺地·${t.name}`; m.receiveShadow = true; grp.add(m);
  }

  // 挡土墙：台地边外面的地比台地高 0.25 米以上的地方（沿边每米一块；台阶处让开）
  const retain: THREE.BufferGeometry[] = [];
  for (const t of D.terraces) {
    const P = terrPoly(t);
    for (let e = 0; e < P.length; e++) {
      const [a, b] = P[e], [c, d] = P[(e + 1) % P.length], L = Math.hypot(c - a, d - b), n = Math.max(1, Math.round(L));
      let nu = (d - b) / L, nv = -(c - a) / L; // 边的一侧法线，指向台地外面的那一侧
      if (inTerr(t, (a + c) / 2 + nu * 0.3, (b + d) / 2 + nv * 0.3)) { nu = -nu; nv = -nv; }
      for (let k = 0; k < n; k++) {
        const s0 = k / n, s1 = (k + 1) / n, mu = a + (c - a) * (s0 + s1) / 2, mv = b + (d - b) * (s0 + s1) / 2;
        const ou = mu + nu * 1.0, ov = mv + nv * 1.0;
        if (stepRects.some((r) => inRect(r, ou, ov, 0.3))) continue;
        if (D.pools.some((p) => inPool(p, mu - nu * 0.3, mv - nv * 0.3))) continue; // 池子、通湖水道口不砌
        if (onWall(mu, mv, c - a, d - b)) continue; // 台地边上已经有院墙：墙自己挡土，不另砌挡土墙（原来挡土墙内面和墙面重合，闪烁，2026-12-04 文澜阁用户截图，叠面检查 263 对）
        const outAt = (q: number) => { const pu = a + (c - a) * q, pv = b + (d - b) * q; return Math.max(G.ground(pu + nu, pv + nv), G.ground(pu + nu * 0.6, pv + nv * 0.6)); };
        const out = Math.max(G.ground(ou, ov), G.ground(mu + nu * 0.6, mv + nv * 0.6));
        const low = G.terraceAt(mu + nu * 0.4, mv + nv * 0.4);
        if (t.bank && !low && t.y - G.ground(mu + nu * 0.8, mv + nv * 0.8) > 0.4) { // 临水驳岸：条石直墙，从水下砌到台地面上 0.12
          retain.push(bar(a + (c - a) * s0 + nu * 0.25, b + (d - b) * s0 + nv * 0.25, a + (c - a) * s1 + nu * 0.25, b + (d - b) * s1 + nv * 0.25, Math.min(G.ground(mu + nu * 0.8, mv + nv * 0.8), -0.6) - 0.3, t.y + 0.12, 0.6));
          continue;
        }
        if (low && low !== t && t.y - low.y > 0.2) { // 往下一级台地：边上砌一道石坎（地形陡坎落在低处台地边 0.5 米内），坎顶高出铺地 7 厘米
          retain.push(bar(a + (c - a) * s0 + nu * 0.25, b + (d - b) * s0 + nv * 0.25, a + (c - a) * s1 + nu * 0.25, b + (d - b) * s1 + nv * 0.25, low.y - 0.3, t.y + 0.12, 0.6));
          continue;
        }
        if (out - t.y < 0.25) continue;
        const o = 0.35; // 墙中线往外挪 0.35、厚 1.1：盖住边里 0.2 到边外 0.9
        retain.push(bar(a + (c - a) * s0 + nu * o, b + (d - b) * s0 + nv * o, a + (c - a) * s1 + nu * o, b + (d - b) * s1 + nv * o, t.y - 0.3, Math.max(t.y + 0.1, outAt(s0)) + 0.12, 1.1, 0, Math.max(t.y + 0.1, outAt(s1)) + 0.12));
      }
    }
  }
  add(retain, M.rubble, '挡土墙');

  // 方池：条石池壁（从池底到台地上 0.25），内面贴池边
  const pool: THREE.BufferGeometry[] = [], rock: THREE.BufferGeometry[] = [];
  for (const p of D.pools) {
    if (p.poly) { // 不规则池子：沿轮廓每米一块乱石驳岸，从池边里 0.6 到池边外 0.3（地形 0.5 米一格，岸线不落在格线上，池边里那半格的斜坡要盖住），顶高出岸上地面 0.15；和别的池子、水道相通处不砌
      const P = p.poly, t = 0.9, off = -0.15;
      for (let e = 0; e < P.length; e++) {
        const [a, b] = P[e], [c, d] = P[(e + 1) % P.length], L = Math.hypot(c - a, d - b), n = Math.max(1, Math.round(L));
        let nu = (d - b) / L, nv = -(c - a) / L;
        if (inPool(p, (a + c) / 2 + nu * 0.3, (b + d) / 2 + nv * 0.3)) { nu = -nu; nv = -nv; }
        for (let k = 0; k < n; k++) {
          const s0 = k / n, s1 = (k + 1) / n, mu = a + (c - a) * (s0 + s1) / 2, mv = b + (d - b) * (s0 + s1) / 2;
          if (D.pools.some((q) => q !== p && inPool(q, mu + nu * 0.8, mv + nv * 0.8))) continue;
          const top = (G.terraceAt(mu + nu * 1.2, mv + nv * 1.2)?.y ?? p.water + 0.7) + 0.15;
          rock.push(bar(a + (c - a) * s0, b + (d - b) * s0, a + (c - a) * s1, b + (d - b) * s1, p.bottom - 0.2, top, t, 0).translate(nu * off, 0, nv * off));
        }
      }
      continue;
    }
    const [u0, v0, u1, v1] = p.rect, t = 0.6;
    const sides: ['-v' | '+v' | '-u' | '+u', number, number, number, number, number, number][] = [['-v', u0 - t, v0 - t / 2, u1 + t, v0 - t / 2, 0, -1], ['+v', u0 - t, v1 + t / 2, u1 + t, v1 + t / 2, 0, 1], ['-u', u0 - t / 2, v0, u0 - t / 2, v1, -1, 0], ['+u', u1 + t / 2, v0, u1 + t / 2, v1, 1, 0]];
    for (const [side, a, b, c, d, nu, nv] of sides) {
      if (p.open?.includes(side)) continue;
      const L = Math.hypot(c - a, d - b), n = Math.max(1, Math.round(L));
      for (let k = 0; k < n; k++) {
        const s0 = k / n, s1 = (k + 1) / n, mu = a + (c - a) * (s0 + s1) / 2, mv = b + (d - b) * (s0 + s1) / 2;
        if (D.pools.some((q) => q !== p && inPool(q, mu + nu * 0.5, mv + nv * 0.5) && inPool(q, mu - nu * 0.5, mv - nv * 0.5, 1))) continue; // 两池相通处不砌
        const top = (G.terraceAt(mu + nu * 1.2, mv + nv * 1.2)?.y ?? p.water + 0.7) + 0.25;
        pool.push(bar(a + (c - a) * s0, b + (d - b) * s0, a + (c - a) * s1, b + (d - b) * s1, p.bottom - 0.2, top, t));
      }
    }
  }
  add(pool, M.stone, '方池池壁'); add(rock, M.rubble, '池岸乱石驳岸');

  // 墙基：墙线上 0.7 宽、露出地面 0.5 的石基（第 2 步再在上面砌墙身），门洞让开
  const footW: THREE.BufferGeometry[] = [], footR: THREE.BufferGeometry[] = [];
  for (const w of D.walls) {
    for (let i = 0; i < w.path.length - 1; i++) {
      let [a, b] = w.path[i], [c, d] = w.path[i + 1];
      { // 墙两头墙基缩进 4 厘米：端面藏进墙里，不和墙的端面同在一个平面（叠面检查，2026-12-04）
        const l = Math.hypot(c - a, d - b) || 1, ex = (c - a) / l * 0.04, ez = (d - b) / l * 0.04;
        if (i === 0) { a += ex; b += ez; }
        if (i === w.path.length - 2) { c -= ex; d -= ez; }
      }
      const L = Math.hypot(c - a, d - b), n = Math.max(1, Math.round(L));
      for (let k = 0; k < n; k++) {
        const s0 = k / n, s1 = (k + 1) / n, mu = a + (c - a) * (s0 + s1) / 2, mv = b + (d - b) * (s0 + s1) / 2;
        if (w.gates?.some(([[ga, gb], [gc, gd]]) => mu >= Math.min(ga, gc) - 0.01 && mu <= Math.max(ga, gc) + 0.01 && mv >= Math.min(gb, gd) - 0.01 && mv <= Math.max(gb, gd) + 0.01)) continue;
        { // 门洞两边 1 米（门垛和墙身断头）也不铺墙基：门垛自己砌到地下，墙基端面和门垛端面会叠（叠面，2026-12-04）
          const p0u = a + (c - a) * s0, p0v = b + (d - b) * s0, p1u = a + (c - a) * s1, p1v = b + (d - b) * s1;
          const nearGate = w.gates?.some(([[ga, gb], [gc, gd]]) => { const gm = [(ga + gc) / 2, (gb + gd) / 2], hw = Math.hypot(gc - ga, gd - gb) / 2 + 1.0; return Math.hypot(p0u - gm[0], p0v - gm[1]) < hw || Math.hypot(p1u - gm[0], p1v - gm[1]) < hw; });
          if (nearGate) continue;
        }
        const gs = [G.ground(mu, mv), G.ground(mu + 0.5, mv), G.ground(mu - 0.5, mv), G.ground(mu, mv + 0.5), G.ground(mu, mv - 0.5), G.ground(a + (c - a) * s0, b + (d - b) * s0), G.ground(a + (c - a) * s1, b + (d - b) * s1)];
        const y = Math.max(...gs.slice(0, 5)), yLow = Math.min(...gs); // 底面伸到最低点：墙横穿下切的坡（孤山公园后墙接台阶）时墙基不悬空、不和墙面贴着闪（2026-12-04 用户截图）
        // 顶面顺坡：两头各取端点四周最高的地面 + 0.5，前后段在端点上同高，接成一条斜线（原来每米一个平顶方块，沿山坡成一级级锯齿，2026-12-04 文澜阁用户：上山的地方到处都是台阶）
        // 顶面取墙脚这一点自己的地面（不取四周最高：墙贴着削进山坡的台地边时，墙外的山高出四五米，墙基跟着长成一道灰墙，12-04 文澜阁用户：背后大块灰色）
        const topAt = (q: number) => { const pu = a + (c - a) * q, pv = b + (d - b) * q; return G.ground(pu, pv) + 0.5; };
        const t0 = topAt(s0), t1 = topAt(s1);
        (w.kind === 'rubble' ? footR : footW).push(bar(a + (c - a) * s0, b + (d - b) * s0, a + (c - a) * s1, b + (d - b) * s1, Math.min(y, yLow) - 0.6, t0, w.kind === 'rubble' ? 0.9 : 0.7, 0, t1));
      }
    }
  }
  add(footW, M.stone, '墙基'); add(footR, M.rubble, '隔墙墙基');

  // 台基：底埋到地面下 0.4，顶 = 中心地面 + h
  const bases: THREE.BufferGeometry[] = [];
  for (const b of D.bases) {
    const y = G.ground(b.c[0], b.c[1]);
    bases.push(new THREE.BoxGeometry(b.w, b.h + 0.4, b.d).translate(b.c[0], y + b.h / 2 - 0.2, b.c[1]));
  }
  add(bases, M.stone, '台基');
  { // 台基顶面铺石板（敞开的门楼里看得见地面，光是石头底色在阴影里发蓝）：高出台基顶 2 厘米
    const tops = D.bases.map((b) => {
      const g = new THREE.PlaneGeometry(b.w - 0.1, b.d - 0.1).rotateX(-Math.PI / 2), uv = g.getAttribute('uv') as THREE.BufferAttribute;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * (b.w - 0.1) / 4, uv.getY(k) * (b.d - 0.1) / 4);
      return g.translate(b.c[0], G.ground(b.c[0], b.c[1]) + b.h + 0.02, b.c[1]);
    });
    if (tops.length) { const m = new THREE.Mesh(mergeGeometries(tops), M.paving); m.name = '台基铺地'; m.receiveShadow = true; grp.add(m); }
  }
  // 墓基：圆形石座（第 3 步在上面砌三合土圆顶）
  const tombs: THREE.BufferGeometry[] = [];
  for (const t of D.tombs) { const y = G.ground(t.c[0], t.c[1]); tombs.push(new THREE.CylinderGeometry(t.r, t.r + 0.15, t.baseH + 0.3, 48).translate(t.c[0], y + t.baseH / 2 - 0.15, t.c[1])); }
  add(tombs, M.stone, '墓基');

  // 台阶：每级高不过 0.16、深 0.32；最高一级贴着高处，往 dir 方向一级级下
  const steps: THREE.BufferGeometry[] = [];
  D.steps.forEach((s, i) => {
    const n = Math.max(1, Math.ceil((s.to - s.from) / 0.16)), rise = (s.to - s.from) / n, run = n * 0.32;
    const sgn = s.dir.startsWith('+') ? 1 : -1, along = s.dir.endsWith('u');
    void i;
    for (let k = 0; k < n; k++) { // 第 k 级（从高往低数），沿 dir 从高处那头排到低处那头，下面实心埋 0.3
      const top = s.to - k * rise + 0.03, h = top - s.from + 0.3, off = sgn * (-run / 2 + (k + 0.5) * 0.32); // 高出 3 厘米：顶上一级伸进上一级台地的那一截不和地面同高（叠面，2026-12-04）
      const g = along ? new THREE.BoxGeometry(0.32, h, s.w) : new THREE.BoxGeometry(s.w, h, 0.32);
      steps.push(g.translate(along ? s.c[0] + off : s.c[0], s.from - 0.3 + h / 2, along ? s.c[1] : s.c[1] + off));
    }
  });
  add(steps, M.stone, '台阶');
  return grp;
}
