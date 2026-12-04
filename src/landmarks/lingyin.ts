import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHall, type HallParams } from '../generators/hall';
import { createGableHouse } from '../generators/gableHouse';
import { createGardenWall, wallUV } from '../generators/gardenWall';
import { pavedRibbon, pebbleTexture, branchJoin } from '../generators/paving';
import { slabTexture } from '../generators/courtyard';
import { pathTexture } from './jingciTemple';
import { hallOnPlinth, stairsGeo, treeAt, offsetLine, rubbleTexture } from './siteKit';
import { createGrassTufts, mudPatches } from '../design/terrainPatch';

/**
 * 灵隐寺（云林禅寺）约 1915 年，设计稿，2026-12-04。资料 docs/research/灵隐寺.md。
 * 用户："方法是先打地基，然后做建筑。"——mode 'foundation' 只画台地、台基、甬道、台阶、墙基、溪岸；'full' 再放殿、房、墙、亭、塔、幢、树。
 * 寺院本地坐标（见 lingyin.json notes）：原点天王殿中心，+z 沿中轴往里，y 是绝对高度。整组放到世界里：position = origin、rotation.y = rot。
 */
type P2 = [number, number];
export interface Terrace { name: string; x0: number; x1: number; z0: number; z1: number; y: number; slab?: boolean; blend?: number }
export interface LingyinData {
  origin: P2; rot: number; Y0: number; waterY: number;
  terraces: Terrace[];
  stairs: { name: string; x: number; z: number; w: number; from: string; to: string; ramp?: number; axis?: 'x' }[];
  halls: { name: string; x: number; z: number; rot?: number; plinth: number; steps: 'front' | 'both'; stepW: number; hall: HallParams }[];
  houses: { name: string; x: number; z: number; rot: number; width: number; depth: number; wallHeight: number; roofHeight: number }[];
  walls: { height: number; heights?: number[]; color: string; lines: P2[][]; gates: { line: number; a: P2; b: P2 }[]; follow?: number[] }; /* follow：顺陡坡走的墙，墙脚只取墙两侧 3 米内最低（不取前后，前后取会把上坡那头整个埋进坡里） */
  pagodas: P2[]; pillars: P2[]; stream: P2[]; road: P2[];
  lengquan: { x: number; z: number }; helei: { x: number; z: number }; chuncong: { x: number; z: number }; ligong: { x: number; z: number }; gate: { x: number; z: number };
}

/** 本地 ↔ 世界 */
export function lingyinFrame(d: LingyinData) {
  const c = Math.cos(d.rot), s = Math.sin(d.rot), [ox, oz] = d.origin;
  return {
    toWorld: (lx: number, lz: number): P2 => [ox + lx * c + lz * s, oz - lx * s + lz * c],
    toLocal: (x: number, z: number): P2 => { const vx = x - ox, vz = z - oz; return [vx * c - vz * s, vx * s + vz * c]; },
  };
}
const segDist = (p: P2[], x: number, z: number) => { let m = 1e9; for (let i = 0; i + 1 < p.length; i++) { const [ax, az] = p[i], [bx, bz] = p[i + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)); m = Math.min(m, Math.hypot(x - ax - dx * t, z - az - dz * t)); } return m; };
const lerpAlong = (p: P2[], x: number) => { if (x <= p[0][0]) return p[0][1]; for (let i = 0; i + 1 < p.length; i++) { const [ax, az] = p[i], [bx, bz] = p[i + 1]; const lo = Math.min(ax, bx), hi = Math.max(ax, bx); if (x >= lo && x <= hi) return az + ((bz - az) * (x - ax)) / (bx - ax || 1); } return p[p.length - 1][1]; };
const sstep = (t: number) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
/** 溪的半宽、溪底比水面低多少 */
const HALF = 3.6, BED = 0.8;

/**
 * 地面（本地坐标）：台地里是台面；寺前路一带顺成路面高；台地边 8 米内高出台面的山坡削下来；溪里挖到溪底。
 * natural 是主场景地形（世界坐标）。返回 { ground（含台面）, terrain（台地底下压到台面下 0.4，给地形网格） }。
 */
export function lingyinGround(d: LingyinData, natural: (x: number, z: number) => number) {
  const F = lingyinFrame(d), Y0 = d.Y0;
  const roadPts = [...d.road].sort((a, b) => a[0] - b[0]);
  // 路面高：沿路每 5 米取地形，前后 20 米平均
  const xs: number[] = [], hs: number[] = [];
  for (let x = roadPts[0][0] - 10; x <= roadPts[roadPts.length - 1][0] + 10; x += 5) { xs.push(x); const [wx, wz] = F.toWorld(x, lerpAlong(roadPts, x)); hs.push(natural(wx, wz)); }
  const roadH = (x: number) => { let s = 0, n = 0; for (let i = 0; i < xs.length; i++) if (Math.abs(xs[i] - x) <= 20) { s += hs[i]; n++; } return Math.max(n ? s / n : Y0, d.waterY + 1.0); };
  const terr = (lx: number, lz: number) => d.terraces.find((t) => lx >= t.x0 && lx <= t.x1 && lz >= t.z0 && lz <= t.z1);
  const rectD = (t: Terrace, x: number, z: number) => Math.hypot(Math.max(t.x0 - x, 0, x - t.x1), Math.max(t.z0 - z, 0, z - t.z1));
  let cutDepth = 0; // 上一次 base() 里台地边削掉了多深（给护坡用）
  const base = (lx: number, lz: number) => {
    const [wx, wz] = F.toWorld(lx, lz);
    let n = natural(wx, wz);
    const rz = lerpAlong(roadPts, lx), rh = roadH(lx), dr = Math.abs(lz - rz);
    if (lz < rz + 9 && lz > -75) n = n + (rh - n) * (1 - sstep((dr - 5) / 6)); // 寺前路一带：顺成路面高
    const n0 = n;
    for (const t of d.terraces) { const ty = Y0 + t.y, dt = rectD(t, lx, lz), bl = t.blend ?? 10; if (dt < bl && n > ty) n = ty + (n - ty) * sstep(dt / bl); } // 台地边：高出台面的坡削下来（后院高台 28 米慢慢接上后山，第三轮：原来 10 米内削出一道陡坡）
    cutDepth = n0 - n;
    const dc = segDist(d.stream, lx, lz);
    if (dc < HALF + 0.3) { cutDepth = 0; return d.waterY - BED; }
    if (dc < HALF + 6) { cutDepth = 0; n = Math.max(n, d.waterY + 0.9); } // 岸顶比水面高
    return n;
  };
  return {
    ground: (lx: number, lz: number) => { const t = terr(lx, lz); return t ? Y0 + t.y : base(lx, lz); },
    terrain: (lx: number, lz: number) => { const t = terr(lx, lz); return t ? Math.min(Y0 + t.y - 0.4, base(lx, lz)) : base(lx, lz); }, /* 台地底下不抬高：抬到台面下时，斜着的地形格子从挡土墙外露出一圈锯齿 */
    terraceY: (name: string) => { const t = d.terraces.find((q) => q.name === name); return t ? Y0 + t.y : NaN; },
    /** 台地外的地面高 + 台地边削掉的深度（护坡用；台地里、溪边削深算 0） */
    cut: (lx: number, lz: number): [number, number] => { if (terr(lx, lz)) return [NaN, 0]; const h = base(lx, lz); return [h, cutDepth]; },
  };
}

/** 溪水面（世界坐标三角形，给 createCanalWater） */
export function lingyinWaterTris(d: LingyinData): number[] {
  const F = lingyinFrame(d), L = offsetLine(d.stream, HALF), R = offsetLine(d.stream, -HALF), pos: number[] = [];
  for (let i = 0; i + 1 < d.stream.length; i++) {
    const q = [L[i], R[i], R[i + 1], L[i], R[i + 1], L[i + 1]].map(([x, z]) => F.toWorld(x, z));
    for (const [x, z] of q) pos.push(x, d.waterY, z);
  }
  return pos;
}

/** 八角（或六角）多层石塔：须弥座 + 每层塔身 + 檐，层层收；顶上塔刹。石塔一对（八角九层 11 米）、理公塔（六面七层 8 米）用 */
function stoneTower(sides: number, tiers: number, H: number, r0: number, mat: THREE.Material, baseOnly = false): THREE.Group {
  const g = new THREE.Group(), parts: THREE.BufferGeometry[] = [];
  const cyl = (rt: number, rb: number, h: number, y: number) => parts.push(new THREE.CylinderGeometry(rt, rb, h, sides).translate(0, y + h / 2, 0).toNonIndexed());
  const bh = H * 0.1; cyl(r0 * 1.25, r0 * 1.35, bh * 0.35, 0); cyl(r0 * 1.0, r0 * 1.05, bh * 0.4, bh * 0.35); cyl(r0 * 1.2, r0 * 1.0, bh * 0.25, bh * 0.75); // 须弥座
  if (!baseOnly) {
    let y = bh, r = r0 * 0.8; const th = (H * 0.8) / tiers;
    for (let i = 0; i < tiers; i++) {
      const bodyH = th * 0.62; cyl(r * 0.97, r, bodyH, y); y += bodyH;
      cyl(r * 1.45, r * 1.05, th * 0.14, y); y += th * 0.14; // 檐（下收上放的一圈）
      cyl(r * 0.9, r * 1.42, th * 0.24, y); y += th * 0.24; // 檐顶
      r *= 0.9;
    }
    parts.push(new THREE.ConeGeometry(r * 0.5, H - y, sides).translate(0, y + (H - y) / 2, 0).toNonIndexed()); // 塔刹（残）
  }
  g.add(new THREE.Mesh(mergeGeometries(parts.map((q) => { q.deleteAttribute('uv'); return q; })), mat));
  return g;
}
/** 经幢：八面石幢，基座 + 幢身几段 + 宝盖 + 顶 */
function dharani(H: number, mat: THREE.Material, baseOnly = false): THREE.Group {
  const g = new THREE.Group(), parts: THREE.BufferGeometry[] = [];
  const cyl = (rt: number, rb: number, h: number, y: number) => parts.push(new THREE.CylinderGeometry(rt, rb, h, 8).translate(0, y + h / 2, 0).toNonIndexed());
  cyl(0.95, 1.05, 0.35, 0); cyl(0.7, 0.8, 0.5, 0.35); cyl(0.85, 0.7, 0.2, 0.85); // 基座
  if (!baseOnly) {
    let y = 1.05; const segs = [[0.34, 2.6], [0.3, 1.8], [0.26, 1.4], [0.22, 1.0]];
    for (const [r, h] of segs) { cyl(r, r, h, y); y += h; cyl(r * 2.0, r * 1.1, 0.12, y); y += 0.12; cyl(r * 1.1, r * 2.0, 0.16, y); y += 0.16; } // 幢身一段 + 宝盖
    parts.push(new THREE.ConeGeometry(0.22, Math.max(0.5, H - y), 8).translate(0, y + Math.max(0.5, H - y) / 2, 0).toNonIndexed());
  }
  g.add(new THREE.Mesh(mergeGeometries(parts.map((q) => { q.deleteAttribute('uv'); return q; })), mat));
  return g;
}

export function createLingyin(d: LingyinData, c: { stone: THREE.Material; ground: (lx: number, lz: number) => number; terraceY: (name: string) => number }, mode: 'foundation' | 'full'): THREE.Group {
  const grp = new THREE.Group(); grp.name = '灵隐寺'; grp.userData.kind = '寺院';
  grp.position.set(d.origin[0], 0, d.origin[1]); grp.rotation.y = d.rot;
  const G = c.ground, Y0 = d.Y0, full = mode === 'full';
  const add = (o: THREE.Object3D, name: string) => { o.name = name; o.traverse((q) => { if (q instanceof THREE.Mesh) { q.castShadow = true; q.receiveShadow = true; } }); grp.add(o); return o; };
  const rubble = new THREE.MeshStandardMaterial({ map: rubbleTexture(), color: '#a8a296', roughness: 0.97 });
  const slabMap = slabTexture(); slabMap.wrapS = slabMap.wrapT = THREE.RepeatWrapping;
  const floor = new THREE.MeshStandardMaterial({ map: slabMap, color: '#b3ada0', roughness: 0.95 });
  const tY = (name: string) => (name === '地面' ? NaN : c.terraceY(name));

  // ---- 台地：块石挡土墙（四面）+ 顶上一块 6 厘米石板（比墙边多出 2 厘米，顶面不和墙块顶面同高，Z01） ----
  for (const t of d.terraces) {
    const top = Y0 + t.y, w = t.x1 - t.x0, dz = t.z1 - t.z0, cx = (t.x0 + t.x1) / 2, cz = (t.z0 + t.z1) / 2, bot = Math.min(top - 1.5, d.waterY - 1);
    const blk = new THREE.BoxGeometry(w, top - 0.06 - bot, dz).translate(cx, (top - 0.06 + bot) / 2, cz); blk.deleteAttribute('uv'); blk.computeVertexNormals();
    wallUV(blk, bot, 3); { const uv = blk.getAttribute('uv') as THREE.BufferAttribute; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * 2, uv.getY(k) * (top - bot) / 3); } // 一张 3 米
    add(new THREE.Mesh(blk, rubble), `${t.name}（挡土墙）`);
    const sl = new THREE.BoxGeometry(w + 0.04, 0.06, dz + 0.04).translate(cx, top - 0.03, cz);
    { const uv = sl.getAttribute('uv') as THREE.BufferAttribute, p = sl.getAttribute('position'); for (let k = 0; k < uv.count; k++) uv.setXY(k, p.getX(k) / 4, p.getZ(k) / 4); }
    add(new THREE.Mesh(sl, floor), `${t.name}（石板）`);
  }
  // ---- 台阶：放在低的一侧，从台地边往外走下去；有御路的当中一块斜石板 ----
  for (const s of d.stairs) {
    const hiN = Number.isNaN(tY(s.from)) ? NaN : Math.max(tY(s.from), tY(s.to));
    const a = s.axis === 'x';
    // 低的一侧：两边各取一点看哪边是低台地 / 地面
    const probe = (k: number): number => a ? G(s.x + k, s.z) : G(s.x, s.z + k);
    const sideLow = probe(-0.6) < probe(0.6) ? -1 : 1;
    const hi = Number.isNaN(hiN) ? tY(s.to) : hiN, lo = s.from === '地面' ? probe(sideLow * 3) : Math.min(tY(s.from), tY(s.to));
    const parts: THREE.BufferGeometry[] = [];
    let run = 0;
    const flight = (w: number, off: number) => { const st = stairsGeo(w, hi, lo); run = st.run; parts.push(st.geo.translate(off, 0, 0.02)); };
    if (s.ramp) { const sw = (s.w - s.ramp) / 2; for (const sg of [-1, 1]) flight(sw, sg * (s.ramp / 2 + sw / 2));
      // 御路石：当中斜放的一块（顶面从台面下 3 厘米斜到下面地面上 3 厘米）
      const L = Math.hypot(run, hi - lo), ang = Math.atan2(hi - lo, run);
      parts.push(new THREE.BoxGeometry(s.ramp - 0.04, 0.4, L).translate(0, -0.2, 0).rotateX(ang).translate(0, (hi + lo) / 2 - 0.03, run / 2 + 0.02));
    } else flight(s.w, 0);
    const g2 = mergeGeometries(parts.map((q) => (q.index ? q.toNonIndexed() : q)).map((q) => { if (q.getAttribute('uv')) q.deleteAttribute('uv'); return q; }))!;
    g2.rotateY(a ? (sideLow > 0 ? Math.PI / 2 : -Math.PI / 2) : (sideLow > 0 ? 0 : Math.PI)); // 台阶从台地边往低的一侧走
    const m = new THREE.Mesh(g2, c.stone); m.position.set(s.x, 0, s.z); add(m, s.name);
    (s as unknown as { run: number }).run = run;
  }
  // ---- 殿：台明 + 台阶（地基版只要台明）；殿面朝 −z（山门方向）----
  const hallRun: Record<string, { front: number; back: number }> = {};
  for (const h of d.halls) {
    const ty = G(h.x, h.z), wall = h.hall.wallColor;
    const g2 = hallOnPlinth({ ...h.hall, wallColor: wall } as HallParams, { plinth: h.plinth, steps: h.steps, stepW: h.stepW, stone: c.stone, floor, name: h.name, noHall: !full });
    g2.position.set(h.x, ty, h.z); g2.rotation.y = h.rot ?? Math.PI; add(g2, h.name); /* 不给 rot：面朝 −z（山门方向） */
    const fp = g2.userData.footprint as { d: number; run: number }; hallRun[h.name] = { front: h.z - fp.d / 2 - 0.02 - fp.run, back: h.z + fp.d / 2 + 0.02 + fp.run };
  }
  // ---- 配房、檀越堂、方丈、禅堂：硬山白墙，台基 0.4（地基版只画台基） ----
  for (const [k, h] of d.houses.entries()) {
    const ty = G(h.x, h.z);
    if (full) { const o = createGableHouse({ width: h.width, depth: h.depth, wallHeight: h.wallHeight, roofHeight: h.roofHeight, front: 'row', doors: Math.max(1, Math.round(h.width / 12)), back: 'wall', base: 0.4, aged: 0.45, agedSeed: 60 + k }, c.stone); o.position.set(h.x, ty + 0.4, h.z); /* 原点在台基顶面：抬 0.4 台基才露出来（原来放在 ty，台基整个埋进石板，2026-12-04 主场景自查查出） */ o.rotation.y = h.rot; add(o, h.name); }
    else { const b = new THREE.Mesh(new THREE.BoxGeometry(h.width + 0.4, 0.4 + 0.8, h.depth + 0.4).translate(0, 0.4 - 0.6, 0), c.stone); b.position.set(h.x, ty, h.z); b.rotation.y = h.rot; add(b, `${h.name}（台基）`); }
  }
  // ---- 中轴甬道：深色条石横铺，宽 4 米，被殿、台阶断开；离台面 6 厘米 ----
  { const pmat = new THREE.MeshStandardMaterial({ map: pathTexture(), color: '#bcb6aa', roughness: 0.93, side: THREE.DoubleSide });
    const st = Object.fromEntries(d.stairs.map((s) => [s.name, s as unknown as { z: number; run: number }]));
    const segs: [number, number][] = [
      [st['门前广场台阶'].z + 0.05, st['天王殿前大台阶'].z - st['天王殿前大台阶'].run - 0.05],
      [st['天王殿前大台阶'].z + 0.05, hallRun['天王殿'].front - 0.05],
      [hallRun['天王殿'].back + 0.05, st['中院台阶'].z - st['中院台阶'].run - 0.05],
      [st['中院台阶'].z + 0.05, st['大殿下跑'].z - st['大殿下跑'].run - 0.05],
      [st['大殿下跑'].z + 0.05, hallRun['大雄宝殿'].front - 0.05],
      // 第二轮：大殿后面一级级往上的后院（殿后院 → 联灯阁院 → 后院高台）
      [hallRun['大雄宝殿'].back + 0.05, st['殿后台阶'].z - st['殿后台阶'].run - 0.05],
      [st['殿后台阶'].z + 0.05, st['联灯阁院台阶'].z - st['联灯阁院台阶'].run - 0.05],
      [st['联灯阁院台阶'].z + 0.05, hallRun['联灯阁'].front - 0.05],
      [hallRun['联灯阁'].back + 0.05, st['后院高台台阶'].z - st['后院高台台阶'].run - 0.05],
    ];
    for (const [z0, z1] of segs) if (z1 - z0 > 0.5) { const r = pavedRibbon([[0, z0], [0, z1]], 4, G, 0.06, 0); add(new THREE.Mesh(r.surface, pmat), '中轴甬道'); } }
  // ---- 寺前路：当中条石、两边卵石（"三道路"），宽 4.4；接门前广场一段 ----
  { const pmat = new THREE.MeshStandardMaterial({ map: pathTexture(), color: '#c4beb2', roughness: 0.93, side: THREE.DoubleSide }), peb = new THREE.MeshStandardMaterial({ map: pebbleTexture(), color: '#9a958a', roughness: 0.95, side: THREE.DoubleSide });
    const road = d.road, fs = d.stairs.find((s) => s.name === '门前广场台阶') as unknown as { z: number; run: number };
    const br: P2[] = [[0, lerpAlong(road, 0)], [0, fs.z - fs.run - 0.05]], j = branchJoin(road, 4.4, 0.9, br, 6);
    const r = pavedRibbon(road, 4.4, G, 0.06, 0.9, { gaps: [j.gap] }); add(new THREE.Mesh(r.surface, pmat), '寺前路'); add(new THREE.Mesh(r.edges!, peb), '寺前路卵石');
    const r2 = pavedRibbon(br, 6, G, 0.06, 0.9, { clip: j.clip }); add(new THREE.Mesh(r2.surface, pmat), '门前路'); add(new THREE.Mesh(r2.edges!, peb), '门前路卵石'); }
  // ---- 溪岸：两边块石驳岸，从溪底下到岸顶（岸顶顺地面）；地基版、完整版都有 ----
  { const parts: THREE.BufferGeometry[] = [];
    for (const sg of [1, -1]) {
      const P = offsetLine(d.stream, sg * HALF), Q = offsetLine(d.stream, sg * (HALF + 0.5)), pos: number[] = [];
      const dense = (A: P2[]) => { const o: P2[] = []; for (let i = 0; i + 1 < A.length; i++) { const n = Math.ceil(Math.hypot(A[i + 1][0] - A[i][0], A[i + 1][1] - A[i][1])); for (let k = 0; k < n; k++) o.push([A[i][0] + ((A[i + 1][0] - A[i][0]) * k) / n, A[i][1] + ((A[i + 1][1] - A[i][1]) * k) / n]); } o.push(A[A.length - 1]); return o; };
      const p = dense(P), q = dense(Q), m = Math.min(p.length, q.length), bot = d.waterY - BED - 0.3;
      for (let i = 0; i + 1 < m; i++) {
        const ya = G(q[i][0], q[i][1]) + 0.08, yb = G(q[i + 1][0], q[i + 1][1]) + 0.08;
        pos.push(p[i][0], bot, p[i][1], p[i + 1][0], bot, p[i + 1][1], p[i + 1][0], yb, p[i + 1][1], p[i][0], bot, p[i][1], p[i + 1][0], yb, p[i + 1][1], p[i][0], ya, p[i][1]); // 朝水的立面
        pos.push(p[i][0], ya, p[i][1], p[i + 1][0], yb, p[i + 1][1], q[i + 1][0], yb, q[i + 1][1], p[i][0], ya, p[i][1], q[i + 1][0], yb, q[i + 1][1], q[i][0], ya, q[i][1]); // 岸顶压石
      }
      const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g2.computeVertexNormals(); wallUV(g2, bot, 3);
      parts.push(g2);
    }
    add(new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ map: (rubble.map as THREE.Texture), color: '#8f897d', roughness: 0.97, side: THREE.DoubleSide })), '溪岸'); }
  // ---- 墙：地基版画墙基（贴地的条石带）；完整版画杏黄院墙 ----
  for (const [k, line] of d.walls.lines.entries()) {
    // 墙脚按前后 3 米内最低的地面（跨台地时墙脚不悬在低的那级上）
    const WG0 = (x: number, z: number) => Math.max(Math.min(G(x, z), G(x + 3, z), G(x - 3, z), G(x, z + 3), G(x, z - 3)), d.waterY + 0.3); // 砌进溪里那截：按水面上 0.3 米算墙高、墙脚埋到水下（照蒋庄）
    const WGf = (x: number, z: number) => { // 顺坡的墙：找最近的一段，只往两侧（垂直墙线）取最低
      let best = 1e9, nx = 0, nz = 1;
      for (let i = 0; i + 1 < line.length; i++) { const [ax, az] = line[i], [bx, bz] = line[i + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)), dd = Math.hypot(x - ax - dx * t, z - az - dz * t); if (dd < best) { best = dd; const l = Math.sqrt(L2); nx = -dz / l; nz = dx / l; } }
      return Math.max(Math.min(G(x, z), G(x + nx * 3, z + nz * 3), G(x - nx * 3, z - nz * 3)), d.waterY + 0.3);
    };
    const WG = d.walls.follow?.includes(k) ? WGf : WG0;
    if (full) { const gates = d.walls.gates.filter((q) => q.line === k).map((q) => ({ a: q.a, b: q.b })); add(createGardenWall({ path: line, height: d.walls.heights?.[k] ?? d.walls.height, thick: 0.45, seed: 81 + k, color: d.walls.color, aged: 0.45, gates }, WG), `院墙 ${k + 1}`); }
    else { const r = pavedRibbon(line, 0.9, WG, 0.25 + 0.06 * k, 0); add(new THREE.Mesh(r.surface, c.stone), `墙基 ${k + 1}`); } /* 每道墙基高差 6 厘米：墙线在转角处相接，同高的两条带子叠在一起会闪（Z01） */
  }
  // ---- 冷泉亭（溪南岸、一半在水上）、壑雷亭（对岸路边）：石台 ----
  const pav = (P: { x: number; z: number }, name: string, top: number, size: number, intoWater: boolean, rot = 0) => {
    const t = new THREE.Group(), bot = intoWater ? d.waterY - BED - 0.3 : top - 1.5;
    t.add(new THREE.Mesh(new THREE.BoxGeometry(size, top - 0.06 - bot, size).translate(0, (top - 0.06 + bot) / 2, 0), c.stone));
    t.add(new THREE.Mesh(new THREE.BoxGeometry(size + 0.04, 0.06, size + 0.04).translate(0, top - 0.03, 0), floor));
    if (full) { const h = createHall({ width: size - 1.6, depth: size - 1.6, bays: 1, storeys: 1, storey1: 3.4, roofOver: 1.1, roofHeight: 2.2, lift: 0.75, front: 'open', back: 'open', sides: 'open', aged: 0.4, agedSeed: 91 }); h.position.y = top; t.add(h); }
    t.position.set(P.x, 0, P.z); t.rotation.y = rot; add(t, name);
  };
  pav(d.lengquan, '冷泉亭', Math.max(d.waterY + 1.6, G(d.lengquan.x, d.lengquan.z - 3.5) + 0.3), 7.6, true); // 台面比溪南岸地面高 0.3（第一次按水面上 1.6 米，岸上那半边埋进土里、亭柱插在土里）
  pav(d.helei, '壑雷亭', G(d.helei.x, d.helei.z) + 0.45, 7.2, false);
  // ---- 春淙亭 + 回龙桥：条石平桥跨溪，桥上重檐方亭（完整版） ----
  { const C = d.chuncong, nb = G(C.x, C.z + 5.5), sb = G(C.x, C.z - 5.5), top = Math.max(nb, sb) + 0.25, t = new THREE.Group();
    t.add(new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.5, 14).translate(0, top - 0.25, 0), c.stone)); // 桥面（两头搭在岸上）
    for (const sz of [-1, 1]) t.add(new THREE.Mesh(new THREE.BoxGeometry(1.2, top - 0.5 - (d.waterY - BED - 0.3), 6.4).translate(sz * 2.2, (top - 0.5 + d.waterY - BED - 0.3) / 2, 0).rotateY(Math.PI / 2), c.stone)); // 桥墩（顺水流方向）
    if (full) { const h = createHall({ width: 5.4, depth: 5.4, bays: 1, storeys: 2, storey1: 3.4, storey2: 1.6, upperInset: 0.9, skirtOver: 1.0, roofOver: 1.0, roofHeight: 2.0, lift: 0.7, front: 'open', back: 'open', aged: 0.4, agedSeed: 93 }); h.position.y = top; t.add(h); }
    t.position.set(C.x, 0, C.z); add(t, '春淙亭、回龙桥'); }
  // ---- 头山门：骑在寺前路上，朝东（−x）；石台 ----
  { const P = d.gate, top = G(P.x, P.z) + 0.3, t = new THREE.Group();
    t.add(new THREE.Mesh(new THREE.BoxGeometry(9.4, 1.8 - 0.06, 7.2).translate(0, top - 0.06 - 0.87, 0), c.stone));
    t.add(new THREE.Mesh(new THREE.BoxGeometry(9.44, 0.06, 7.24).translate(0, top - 0.03, 0), floor));
    if (full) { const h = createHall({ width: 8.6, depth: 6.4, bays: 3, storeys: 1, storey1: 4.6, roofOver: 1.2, roofHeight: 2.8, lift: 0.9, front: 'lattice', back: 'lattice', frontBays: ['wall', 'gate', 'wall'], backBays: ['wall', 'gate', 'wall'], wallColor: '#d2b46e', aged: 0.4, agedSeed: 95 }); h.position.y = top; t.add(h); }
    t.position.set(P.x, 0, P.z); t.rotation.y = -Math.PI / 2; add(t, '头山门'); }
  // ---- 石塔一对（大殿前）、经幢一对（天王殿前）、理公塔（飞来峰脚）：地基版只画须弥座 ----
  const pstone = new THREE.MeshStandardMaterial({ color: '#5c5850', roughness: 0.95 }); // 浅了在太阳下发白
  for (const [x, z] of d.pagodas) { const t = stoneTower(8, 9, 11, 1.15, pstone, !full); t.position.set(x, G(x, z) - 0.05, z); add(t, '石塔（吴越）'); }
  for (const [x, z] of d.pillars) { const t = dharani(10, pstone, !full); t.position.set(x, G(x, z) - 0.05, z); add(t, '经幢'); }
  { const L = d.ligong, t = stoneTower(6, 7, 8, 1.1, pstone, !full); t.position.set(L.x, G(L.x, L.z) - 0.1, L.z); add(t, '理公塔'); }

  // ---- 大殿台地前沿石栏（照 Ar01-042：台基周边石栏，台阶口断开）、殿前铜香炉（完整版） ----
  if (full) {
    const T = d.terraces.find((t) => t.name === '大殿台地')!, y = Y0 + T.y, z = T.z0 + 0.35, st = d.stairs.find((q) => q.name === '大殿下跑')!, parts: THREE.BufferGeometry[] = [];
    for (const [a0, a1] of [[T.x0 + 0.6, -st.w / 2 - 0.3], [st.w / 2 + 0.3, T.x1 - 0.6]]) {
      const n = Math.max(1, Math.round((a1 - a0) / 2.2)), L = (a1 - a0) / n;
      for (let k = 0; k <= n; k++) parts.push(new THREE.BoxGeometry(0.24, 1.05, 0.24).translate(a0 + k * L, y + 0.5, z), new THREE.BoxGeometry(0.3, 0.12, 0.3).translate(a0 + k * L, y + 1.08, z)); // 望柱 + 柱头
      for (let k = 0; k < n; k++) { const xm = a0 + (k + 0.5) * L; parts.push(new THREE.BoxGeometry(L - 0.24, 0.62, 0.14).translate(xm, y + 0.45, z), new THREE.BoxGeometry(L - 0.24, 0.1, 0.2).translate(xm, y + 0.85, z)); } // 栏板 + 扶手（夹在两根望柱之间，端面藏进柱里 0）
    }
    add(new THREE.Mesh(mergeGeometries(parts.map((q) => q.toNonIndexed())), c.stone), '大殿台地石栏');
    const bronze = new THREE.MeshStandardMaterial({ color: '#3b342a', roughness: 0.55, metalness: 0.6 }), cz = st.z + 2.6, cy = y + 0.06;
    const cg = [new THREE.BoxGeometry(1.4, 0.3, 1.4).translate(0, 0.15, 0), new THREE.CylinderGeometry(0.55, 0.45, 0.8, 16).translate(0, 0.7, 0), new THREE.CylinderGeometry(0.5, 0.62, 0.25, 16).translate(0, 1.22, 0), new THREE.CylinderGeometry(0.32, 0.5, 0.5, 6).translate(0, 1.6, 0), new THREE.ConeGeometry(0.42, 0.55, 6).translate(0, 2.12, 0)];
    for (const sg of [-1, 1]) cg.push(new THREE.BoxGeometry(0.08, 0.45, 0.3).translate(sg * 0.62, 1.25, 0)); // 两耳
    const cm = new THREE.Mesh(mergeGeometries(cg.map((q) => q.toNonIndexed())), bronze); cm.position.set(0, cy + 0.02, cz); add(cm, '铜香炉');
  }
  // ---- 树（完整版）：院里大树（照片：天王殿—大殿院子两侧大树）、寺前溪边大树 ----
  if (full) {
    const trees: [number, number, number][] = [[-14, 30, 0], [14, 30, 0], [-14, 50, 1], [14, 50, 1], [-26, -28, 2], [26, -28, 2], [-60, -47, 1], [30, -47, 2], [60, -47, 0], [-100, -47, 2], [120, -48, 1], [-14, 110, 1], [14, 110, 1], [-18, 136, 0], [18, 136, 0], [-20, 175, 2], [20, 175, 2], [-34, 174, 1], [34, 174, 1]]; // 后院：联灯阁前一对大树、后院高台两对
    trees.forEach(([x, z, k], i) => grp.add(treeAt(k === 0 ? 'big' : k === 1 ? 'tall' : 'mid', 7100 + i * 13, 1.0 + (i % 3) * 0.12, x, z, G(x, z))));
  }
  return grp;
}

/**
 * 飞来峰北坡的石灰岩露头（布景）[推测]：灰白石灰岩，表面多尺度起伏、竖向溶蚀纹，缝里压暗；石头上、石缝里长灌丛。
 * terr(本地 x, 本地 z) 给地面高（设计页、主场景各传自己的）。设计页、主场景共用（2026-12-04 主场景建筑）。
 */
export function createFeilaiRocks(D: LingyinData, terr: (lx: number, lz: number) => number): THREE.Group {
  const F = lingyinFrame(D), g = new THREE.Group(); g.name = '飞来峰石';
  const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, color: '#4e4c46', roughness: 0.97 }); // 顶点色只管缝里压暗；底色压暗（设计页天光对竖面打得很亮，浅了发白）
  const bushMat = new THREE.MeshStandardMaterial({ color: '#2f4220', roughness: 1 });
  let sd = 5; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const bushes: THREE.BufferGeometry[] = [], rocks: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 34; k++) {
    const lx = -150 + r() * 300, lz = -68 - r() * 55, [x, z] = F.toWorld(lx, lz), geo = new THREE.IcosahedronGeometry(1, 4), p = geo.getAttribute('position'), col: number[] = [];
    const sx = 2.5 + r() * 5, sy = 1.6 + r() * 3.5, sz = 2 + r() * 4, ph = r() * 10, rot = r() * 6;
    for (let i = 0; i < p.count; i++) {
      const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i);
      const n = 1 + 0.22 * Math.sin(X * 3.1 + ph) * Math.cos(Z * 2.7 + ph) + 0.12 * Math.sin(X * 7.3 + Y * 5.1 + ph) + 0.06 * Math.sin(Y * 17 + X * 3); // 竖向溶蚀纹
      p.setXYZ(i, X * sx * n, Math.max(Y, -0.3) * sy * n, Z * sz * n);
      const cav = 0.5 + 0.5 * Math.sin(X * 7.3 + Y * 5.1 + ph), v = 0.55 + 0.3 * cav - (Y < 0 ? 0.2 : 0) + (Y > 0.6 ? 0.1 : 0); // 凸处亮、缝里暗、底部发暗
      col.push(v, v * 0.98, v * 0.92);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.deleteAttribute('uv');
    const gy = terr(lx, lz); geo.rotateY(rot).translate(x, gy - 0.4, z); geo.computeVertexNormals(); rocks.push(geo); // 合成一个网格（主场景少几十次绘制）
    for (let b = 0; b < 3 + Math.floor(r() * 4); b++) { // 石头顶上、边上的灌丛
      const a = r() * Math.PI * 2, rr = 0.4 + r() * 0.7, bx = x + Math.cos(a) * sx * rr, bz = z + Math.sin(a) * sz * rr, s2 = 0.6 + r() * 1.1;
      bushes.push(new THREE.IcosahedronGeometry(s2, 1).scale(1, 0.75, 1).translate(bx, gy - 0.4 + sy * (1 - rr * 0.8) * 0.9 + s2 * 0.4, bz));
    }
  }
  g.add(new THREE.Mesh(mergeGeometries(rocks), rockMat), new THREE.Mesh(mergeGeometries(bushes.map((q) => { q.deleteAttribute('uv'); return q; })), bushMat));
  g.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}
/** 草丛：寺外草地、飞来峰脚；台地、寺前路、门前路、溪、陡坡不长（设计页、主场景共用；count 主场景按性能减） */
export function createLingyinGrass(D: LingyinData, terr: (lx: number, lz: number) => number, count: number, skip?: (lx: number, lz: number) => boolean): THREE.InstancedMesh {
  const F = lingyinFrame(D);
  const weight = (x: number, z: number) => {
    const [lx, lz] = F.toLocal(x, z), h = terr(lx, lz);
    if (h < D.waterY + 0.6) return 0;
    if (skip?.(lx, lz)) return 0; // 护坡上不长
    if (D.terraces.some((t) => lx > t.x0 - 0.5 && lx < t.x1 + 0.5 && lz > t.z0 - 0.5 && lz < t.z1 + 0.5)) return 0;
    if (Math.abs(lz + 40) < 3.2 || (Math.abs(lx) < 6 && lz > -40 && lz < -33)) return 0; // 寺前路、门前路
    const sl = Math.abs(terr(lx + 1, lz) - terr(lx - 1, lz)) + Math.abs(terr(lx, lz + 1) - terr(lx, lz - 1));
    return sl > 1.6 ? 0.15 : (1 - 0.8 * mudPatches(x, z)) * (lz < -60 ? 0.5 : 1);
  };
  return createGrassTufts({ box: { x0: -4990, x1: -4630, z0: 1900, z1: 2240 }, count, weight, height: (x, z) => terr(...F.toLocal(x, z)) });
}

/**
 * 台地边削出来的坡（护坡）范围（2026-12-04 用户："斜面要有石头的质感"）。
 * 本地 1 米格子：台地外、削深 > 0.3 米、周围 5 × 5 米平均坡度 > 0.3、离台地边 10 米以内的地方算护坡（f > 0）；台地里贴边 2 米内取外面的值（护坡一直铺到台地边，石板底下那截看不见）。
 * 第一版用"附近 2 米内最大坡度"，最大值滤波出来的边是一排方齿；也没限离台地多远，后院高台背后 28 米的缓坡整片成了石头。
 * cut = lingyinGround(...).cut。同一个 cut 函数只算一次。
 */
export interface SlopeMask { f: (lx: number, lz: number) => number; inBand: (lx: number, lz: number) => boolean; lines: P2[][] }
const maskMemo = new WeakMap<object, SlopeMask>();
export function lingyinSlopeMask(d: LingyinData, cut: (lx: number, lz: number) => [number, number]): SlopeMask {
  const hit = maskMemo.get(cut); if (hit) return hit;
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const t of d.terraces) { const b = Math.min(t.blend ?? 10, 20) + 3; x0 = Math.min(x0, t.x0 - b); x1 = Math.max(x1, t.x1 + b); z0 = Math.min(z0, t.z0 - b); z1 = Math.max(z1, t.z1 + b); }
  x0 = Math.floor(x0); z0 = Math.floor(z0); const NX = Math.ceil(x1) - x0, NZ = Math.ceil(z1) - z0, W = NX + 1, N = W * (NZ + 1);
  const h = new Float32Array(N), cd = new Float32Array(N), sl = new Float32Array(N), f = new Float32Array(N);
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) { const [a, b] = cut(x0 + i, z0 + j); h[j * W + i] = a; cd[j * W + i] = b; }
  const H = (i: number, j: number) => (i < 0 || j < 0 || i > NX || j > NZ ? NaN : h[j * W + i]);
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
    const c0 = H(i, j); if (Number.isNaN(c0)) { sl[j * W + i] = 0; continue; }
    const g = (a: number, b: number) => (Number.isNaN(a) ? (Number.isNaN(b) ? 0 : b - c0) : Number.isNaN(b) ? c0 - a : (b - a) / 2);
    sl[j * W + i] = Math.hypot(g(H(i - 1, j), H(i + 1, j)), g(H(i, j - 1), H(i, j + 1)));
  }
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
    const k = j * W + i; if (Number.isNaN(h[k])) { f[k] = -1; continue; }
    let S = 0, n = 0; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const ii = i + a, jj = j + b; if (ii >= 0 && jj >= 0 && ii <= NX && jj <= NZ) { S += sl[jj * W + ii]; n++; } }
    const lx = x0 + i, lz = z0 + j; let dt = 1e9; for (const t of d.terraces) dt = Math.min(dt, Math.hypot(Math.max(t.x0 - lx, 0, lx - t.x1), Math.max(t.z0 - lz, 0, lz - t.z1)));
    f[k] = Math.min(cd[k] - 0.3, S / n - 0.3, (10 - dt) * 0.2);
  }
  { const f2 = f.slice(); // 台地里贴边：取 2 米内外面最大的值（护坡铺到台地边）；两块台地相接处四周都是台地，不会长出来
    for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) { const k = j * W + i; if (!Number.isNaN(h[k])) continue; let m = -1; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const ii = i + a, jj = j + b; if (ii >= 0 && jj >= 0 && ii <= NX && jj <= NZ && !Number.isNaN(h[jj * W + ii])) m = Math.max(m, f[jj * W + ii]); } f2[k] = m; }
    f.set(f2); }
  const F = (lx: number, lz: number) => {
    const u = lx - x0, v = lz - z0; if (u < 0 || v < 0 || u >= NX || v >= NZ) return -1;
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * W + i;
    return f[k] * (1 - a) * (1 - b) + f[k + 1] * a * (1 - b) + f[k + W] * (1 - a) * b + f[k + W + 1] * a * b;
  };
  // 坡顶线：等值线 f = 0 上、外侧比里侧高的那几段（压顶条石沿它铺）
  const segs: [string, string, P2, P2][] = [];
  const P = (k: number): P2 => [x0 + (k % W), z0 + Math.floor(k / W)];
  const ek = (p: number, q: number) => (p < q ? p + ',' + q : q + ',' + p);
  const cross = (p: number, q: number): P2 => { const t = f[p] / (f[p] - f[q]), A = P(p), B = P(q); return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]; };
  const tri = (A: number, B: number, C: number) => {
    const ins = [A, B, C].filter((q) => f[q] > 0), out = [A, B, C].filter((q) => f[q] <= 0);
    if (!ins.length || !out.length) return;
    const [e1, e2] = ins.length === 1 ? [[ins[0], out[0]], [ins[0], out[1]]] : [[ins[0], out[0]], [ins[1], out[0]]];
    const p1 = cross(e1[0], e1[1]), p2 = cross(e2[0], e2[1]), m: P2 = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2];
    const ci = ins.reduce((s, q) => [s[0] + P(q)[0] / ins.length, s[1] + P(q)[1] / ins.length], [0, 0]);
    let nx = m[0] - ci[0], nz = m[1] - ci[1]; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    const [ho] = cut(m[0] + nx * 1.2, m[1] + nz * 1.2), [hi] = cut(m[0] - nx * 1.2, m[1] - nz * 1.2);
    if (!Number.isNaN(ho) && !Number.isNaN(hi) && ho - hi > 0.3) segs.push([ek(e1[0], e1[1]), ek(e2[0], e2[1]), p1, p2]);
  };
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * W + i, b = a + 1, c = a + W, e = c + 1; tri(a, c, b); tri(b, c, e); }
  // 串成折线
  const byKey = new Map<string, number[]>(); segs.forEach((s, n) => { for (const key of [s[0], s[1]]) { const l = byKey.get(key) ?? []; l.push(n); byKey.set(key, l); } });
  const used = new Uint8Array(segs.length), lines: P2[][] = [];
  for (let s0 = 0; s0 < segs.length; s0++) {
    if (used[s0]) continue; used[s0] = 1;
    const line: P2[] = [segs[s0][2], segs[s0][3]];
    for (const dir of [1, 0]) { // 1：从尾往后接；0：从头往前接
      let key = dir ? segs[s0][1] : segs[s0][0];
      for (;;) { const nxt = (byKey.get(key) ?? []).find((n) => !used[n]); if (nxt === undefined) break; used[nxt] = 1; const s = segs[nxt], fwd = s[0] === key; const p = fwd ? s[3] : s[2]; if (dir) line.push(p); else line.unshift(p); key = fwd ? s[1] : s[0]; }
    }
    // 磨圆：两遍三点平均，再按 1 米重采样；太短的（< 4 米）不要
    let q = line; for (let it = 0; it < 3; it++) q = q.map((p, n) => (n === 0 || n === q.length - 1 ? p : [(q[n - 1][0] + 2 * p[0] + q[n + 1][0]) / 4, (q[n - 1][1] + 2 * p[1] + q[n + 1][1]) / 4] as P2));
    let L = 0; for (let n = 1; n < q.length; n++) L += Math.hypot(q[n][0] - q[n - 1][0], q[n][1] - q[n - 1][1]);
    if (L < 4) continue;
    const r: P2[] = [q[0]], step = L / Math.ceil(L); let acc = 0, need = step;
    for (let n = 1; n < q.length; n++) { const sl2 = Math.hypot(q[n][0] - q[n - 1][0], q[n][1] - q[n - 1][1]); while (acc + sl2 >= need - 1e-6 && r.length < Math.ceil(L)) { const t = (need - acc) / (sl2 || 1); r.push([q[n - 1][0] + (q[n][0] - q[n - 1][0]) * t, q[n - 1][1] + (q[n][1] - q[n - 1][1]) * t]); need += step; } acc += sl2; }
    r.push(q[q.length - 1]); lines.push(r);
  }
  const out: SlopeMask = { f: F, inBand: (lx, lz) => F(lx, lz) > -0.15, lines };
  maskMemo.set(cut, out); return out;
}

/**
 * 护坡（块石贴面 + 坡顶压顶条石），2026-12-04。
 * 贴面：把画出来的地形网格（世界坐标，terrainGeo）在护坡范围里的三角形抄一份、整体抬高 0.12 米（坡陡到 55° 时离地形面的垂直距离还有 7 厘米，Z01）。
 *   这样贴面和地形处处平行，不会被地形格子顶穿（设计页地形 2 米一格、主场景约 1 米一格，各传各的）。
 * 压顶：坡顶线（mask.lines）上铺一条 0.5 米宽的条石，顶面比两边地面高的那边再高 0.3 米，往下伸 0.7 米埋进土里。
 * 返回世界坐标的一组（调用方用 attach 挂到寺院组里）。
 */
export function lingyinRevetment(d: LingyinData, mask: SlopeMask, terrainGeo: THREE.BufferGeometry, terr: (lx: number, lz: number) => number): THREE.Group {
  const F = lingyinFrame(d), g = new THREE.Group(); g.name = '护坡';
  const pa = terrainGeo.getAttribute('position'), idx = terrainGeo.getIndex(), nT = (idx ? idx.count : pa.count) / 3;
  const LIFT = 0.12, pos: number[] = [], uv: number[] = [], cr = Math.cos(d.rot), sr = Math.sin(d.rot);
  const fv = new Float32Array(pa.count); for (let i = 0; i < pa.count; i++) { const [lx, lz] = F.toLocal(pa.getX(i), pa.getZ(i)); fv[i] = mask.f(lx, lz); }
  const V = (i: number) => [pa.getX(i), pa.getY(i), pa.getZ(i), fv[i]];
  const lerp = (A: number[], B: number[]) => { const t = A[3] / (A[3] - B[3]); return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t, 0]; };
  const emit = (q: number[][]) => { // 一个三角形：贴图按朝向（坡朝本地 ±x 还是 ±z）取横向坐标，竖向取高 + 水平进深（顺坡一张 3 米）
    const [A, B, C] = q, ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; if (Math.hypot(nx, ny, nz) < 1e-5) return;
    const lnx = nx * cr - nz * sr, lnz = nx * sr + nz * cr, alongX = Math.abs(lnx) < Math.abs(lnz); // 坡面法线在本地主要朝 z：横向用本地 x
    for (const p of q) {
      const [lx, lz] = F.toLocal(p[0], p[2]), across = alongX ? lx : lz, deep = alongX ? lz * Math.sign(lnz) : lx * Math.sign(lnx);
      pos.push(p[0], p[1] + LIFT, p[2]); uv.push(across / 3, (p[1] - deep) / 3);
    }
  };
  for (let t = 0; t < nT; t++) {
    const ia = idx ? idx.getX(3 * t) : 3 * t, ib = idx ? idx.getX(3 * t + 1) : 3 * t + 1, ic = idx ? idx.getX(3 * t + 2) : 3 * t + 2;
    const T = [V(ia), V(ib), V(ic)], ins = T.filter((p) => p[3] > 0).length;
    if (ins === 0) continue;
    if (ins === 3) { emit(T); continue; }
    // 裁到 f > 0 那一半（顺序保持原来的绕向）
    const poly: number[][] = [];
    for (let k = 0; k < 3; k++) { const P = T[k], Q = T[(k + 1) % 3]; if (P[3] > 0) poly.push(P); if ((P[3] > 0) !== (Q[3] > 0)) poly.push(lerp(P, Q)); }
    for (let k = 1; k + 1 < poly.length; k++) emit([poly[0], poly[k], poly[k + 1]]);
  }
  if (pos.length) {
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); bg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); bg.computeVertexNormals();
    const m = new THREE.Mesh(bg, new THREE.MeshStandardMaterial({ map: rubbleTexture(), color: '#8f897d', roughness: 0.97 })); m.name = '护坡块石'; m.receiveShadow = true; g.add(m); // 和冷泉溪驳岸同一种块石、同一个颜色
  }
  // 压顶条石
  const cp: number[] = [], cu: number[] = [], HW = 0.25;
  for (const L of mask.lines) {
    const A = offsetLine(L, HW), B = offsetLine(L, -HW);
    const ys = L.map((p, n) => Math.max(terr(A[n][0], A[n][1]), terr(B[n][0], B[n][1]), terr(p[0], p[1])) + 0.3);
    const ys2 = ys.map((y, n) => Math.max(y, ((ys[n - 1] ?? y) + y + (ys[n + 1] ?? y)) / 3));
    let s = 0;
    for (let n = 0; n + 1 < L.length; n++) {
      const ds = Math.hypot(L[n + 1][0] - L[n][0], L[n + 1][1] - L[n][1]);
      const a0 = [A[n][0], ys2[n], A[n][1]], a1 = [A[n + 1][0], ys2[n + 1], A[n + 1][1]], b0 = [B[n][0], ys2[n], B[n][1]], b1 = [B[n + 1][0], ys2[n + 1], B[n + 1][1]];
      const dn = (p: number[]) => [p[0], p[1] - 0.7, p[2]];
      const quad = (p: number[], q: number[], r: number[], w: number[], u0: number, u1: number, v0: number, v1: number) => { for (const [P, U, Vv] of [[p, u0, v0], [q, u1, v0], [r, u1, v1], [p, u0, v0], [r, u1, v1], [w, u0, v1]] as [number[], number, number][]) { const [wx, wz] = F.toWorld(P[0], P[2]); cp.push(wx, P[1], wz); cu.push(U, Vv); } };
      quad(b0, b1, a1, a0, s, s + ds, 0, 0.5); // 顶面
      quad(dn(a0), dn(a1), a1, a0, s, s + ds, 0, 0.7); quad(dn(b1), dn(b0), b0, b1, s + ds, s, 0, 0.7); // 两侧
      if (n === 0) quad(dn(b0), dn(a0), a0, b0, 0, 0.5, 0, 0.7);
      if (n + 2 === L.length) quad(dn(a1), dn(b1), b1, a1, 0, 0.5, 0, 0.7);
      s += ds;
    }
  }
  if (cp.length) {
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3)); cg.setAttribute('uv', new THREE.Float32BufferAttribute(cu.map((v) => v / 1.5), 2)); cg.computeVertexNormals();
    const tex = slabTexture(); tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    const m = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ map: tex, color: '#a39d90', roughness: 0.93, side: THREE.DoubleSide })); m.name = '护坡压顶'; m.castShadow = m.receiveShadow = true; g.add(m);
  }
  return g;
}
