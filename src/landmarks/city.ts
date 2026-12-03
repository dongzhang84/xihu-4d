import * as THREE from 'three';
import { buildStreets } from './cityStreets';
import { buildHouses } from './cityHouses';
import { buildCityTrees } from './cityTrees';
import { createGardenWall } from '../generators/gardenWall';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHall } from '../generators/hall';

/**
 * 杭州城（1915 年前后，C 类背景）第 1 步：城的范围——城墙、城门、城内地面。
 * 数据：data/geo/city-1915.json（第 ② 步把 1913–1915 老地图对齐到模型坐标描的骨架，见 docs/调研/杭州城.md 第 8 节）。
 * 2026-12-02 用户："先把杭州城的范围和街道勾勒出来，而不是一下子就上房屋。"
 *
 * - 城墙：1915 年还在的东、北、南三面和西墙北段立墙；西面临湖钱塘门—涌金门—清波门段 1912–1914 已拆，不立。
 *   墙高 8 米、底宽 7 米、顶宽 5 米（[推测]：杭州城墙"高三丈"上下），外侧一道垛墙；墙脚、墙顶顺着地形（每 4 米取地面高、前后平均）。
 * - 城门：1915 年在的旱门做城台（比墙宽高一点，两面画门洞）+ 上面一座两层重檐城楼（构件库"杭州厅堂"）；水门只做低拱口。存疑的（清波门）不做城楼，只留城台。
 * - 城内地面：城墙圈里（含已拆的西墙线）铺一层灰土色地面，贴着地形走；吴山等 12 米以上的坡不铺。
 */
export interface CityData {
  wall: { name: string; standing: boolean; pts: [number, number][] }[];
  canals?: { name: string; width?: number; pts: [number, number][] }[];
  gates: { name: string; kind: string; exists_1915: boolean | null; x: number; z: number }[];
  streets?: { name: string; width?: number; pts: [number, number][] }[];
  qiying?: { polygon: [number, number][]; newmarket_roads: { name: string; width?: number; pts: [number, number][] }[] };
  extent?: { axis_bearing_deg?: number };
}

export function createCity(d: CityData, c: {
  /** 原始地面高（不含为河道挖下去的格子；main.ts 传 vegHeightAt） */
  heightAt: (x: number, z: number) => number; wallMat: THREE.Material; groundTex?: THREE.Texture;
  terrainMeta: { x0: number; z0: number; cell: number; nx: number; nz: number };
  /** 地形网格（城外岸带用地形自己的材质、splat 权重和顶点色，接缝看不出） */
  terrainMesh?: THREE.Mesh;
  /** 这一点在不在西湖里（岸带不铺进湖；护城河一带今天也是水格子，不能按"原地形是水"判断） */
  inLake?: (x: number, z: number) => boolean;
}): THREE.Group {
  const grp = new THREE.Group();
  grp.name = '杭州城';
  // ---- 城内平缓地面 G′（2026-12-02 用户：侧面看河床不对、河的颜色突然变化）----
  // 原始地形是今天的高程扣掉房屋算的，城里高高低低（同一条河两岸差 6–8 米），河面跟着起伏、交汇处对不上。
  // 1915 年城内除吴山外基本是平地：原始地形（水面按 1 米）做大范围平滑（盒式模糊半径 12 格 ≈ 150 米，两遍），
  // 山脚过渡：原始 ≥ 12 米处取原值，8–12 米之间线性过渡。城墙、城门、城内地面、河岸、河面都按它放。
  const { x0: TX0, z0: TZ0, cell: TC } = c.terrainMeta;
  let bx0 = Infinity, bx1 = -Infinity, bz0 = Infinity, bz1 = -Infinity;
  for (const w of d.wall) for (const [x, z] of w.pts) { bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x); bz0 = Math.min(bz0, z); bz1 = Math.max(bz1, z); }
  const GI0 = Math.floor((bx0 - 400 - TX0) / TC), GI1 = Math.ceil((bx1 + 400 - TX0) / TC), GJ0 = Math.floor((bz0 - 400 - TZ0) / TC), GJ1 = Math.ceil((bz1 + 400 - TZ0) / TC);
  const GW = GI1 - GI0 + 1, GH = GJ1 - GJ0 + 1;
  const raw = new Float32Array(GW * GH);
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) raw[j * GW + i] = Math.max(c.heightAt(TX0 + (GI0 + i) * TC, TZ0 + (GJ0 + j) * TC), 1.0);
  const blur = (a: Float32Array, r: number) => {
    const t = new Float32Array(a.length), o = new Float32Array(a.length);
    for (let j = 0; j < GH; j++) { let sum = 0, n = 0; for (let i = -r; i < GW + r; i++) { const add = i + r, rem = i - r - 1; if (add >= 0 && add < GW) { sum += a[j * GW + add]; n++; } if (rem >= 0 && rem < GW) { sum -= a[j * GW + rem]; n--; } if (i >= 0 && i < GW) t[j * GW + i] = sum / n; } }
    for (let i = 0; i < GW; i++) { let sum = 0, n = 0; for (let j = -r; j < GH + r; j++) { const add = j + r, rem = j - r - 1; if (add >= 0 && add < GH) { sum += t[add * GW + i]; n++; } if (rem >= 0 && rem < GH) { sum -= t[rem * GW + i]; n--; } if (j >= 0 && j < GH) o[j * GW + i] = sum / n; } }
    return o;
  };
  const sm = blur(blur(raw, 12), 12);
  const Gg = new Float32Array(GW * GH);
  for (let k = 0; k < Gg.length; k++) { const h0 = raw[k], w = Math.min(1, Math.max(0, (h0 - 8) / 4)); Gg[k] = sm[k] * (1 - w) + h0 * w; }
  const Gat = (x: number, z: number) => {
    const fx = (x - TX0) / TC - GI0, fz = (z - TZ0) / TC - GJ0;
    if (fx < 0 || fz < 0 || fx >= GW - 1 || fz >= GH - 1) return Math.max(c.heightAt(x, z), 0.3);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    return Gg[j * GW + i] * (1 - u) * (1 - v) + Gg[j * GW + i + 1] * u * (1 - v) + Gg[(j + 1) * GW + i] * (1 - u) * v + Gg[(j + 1) * GW + i + 1] * u * v;
  };
  const ground = Gat;
  grp.userData.groundAt = Gat; // 以后放院落、城里的树用
  const H = 8, BOT = 7, TOP = 5, PARA = 1.2;

  // ---- 城墙：每段沿线每 4 米取一点，断面梯形 + 外侧垛墙 ----
  const wallGeo: THREE.BufferGeometry[] = [];
  const sample = (pts: [number, number][], step: number) => {
    const out: [number, number][] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / step));
      for (let k = i === 0 ? 0 : 1; k <= n; k++) out.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
    }
    return out;
  };
  // 一个闭合墙圈的方向：用来确定"外侧"（垛墙在外侧）
  const ring = d.wall.flatMap((w) => w.pts);
  let area = 0;
  for (let i = 0; i < ring.length; i++) { const [x1, z1] = ring[i], [x2, z2] = ring[(i + 1) % ring.length]; area += x1 * z2 - x2 * z1; }
  const outSign = area > 0 ? -1 : 1; // 法向 (−dz, dx) 乘这个符号指向圈外
  for (const w of d.wall) {
    if (!w.standing) continue;
    const pts = sample(w.pts, 4);
    const g0 = pts.map(([x, z]) => ground(x, z));
    const gs = g0.map((_, i) => { let s = 0, n = 0; for (let k = Math.max(0, i - 3); k <= Math.min(g0.length - 1, i + 3); k++) { s += g0[k]; n++; } return s / n; });
    const pos: number[] = [];
    const nrm = (i: number) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(-(b[1] - a[1]) / l) * outSign, ((b[0] - a[0]) / l) * outSign]; };
    // 断面（相对中线的偏移 o（正 = 外侧），高 y）：内墙脚 → 内墙顶 → 外墙顶（垛墙内侧脚）→ 垛墙顶 → 外墙顶外沿 → 外墙脚
    const prof = (g: number): [number, number][] => [
      [-BOT / 2, g - 1], [-TOP / 2, g + H], [TOP / 2 - 0.5, g + H], [TOP / 2 - 0.5, g + H + PARA], [TOP / 2, g + H + PARA], [BOT / 2, g - 1],
    ];
    const P = (i: number, o: number, y: number) => { const [nx, nz] = nrm(i); return [pts[i][0] + nx * o, y, pts[i][1] + nz * o]; };
    for (let i = 0; i < pts.length - 1; i++) {
      const pa = prof(gs[i]), pb = prof(gs[i + 1]);
      for (let k = 0; k < pa.length - 1; k++) {
        const a0 = P(i, ...pa[k]), a1 = P(i, ...pa[k + 1]), b0 = P(i + 1, ...pb[k]), b1 = P(i + 1, ...pb[k + 1]);
        pos.push(...a0, ...b0, ...b1, ...a0, ...b1, ...a1);
      }
    }
    // 两头封口（城墙在拆掉的地方断开）
    for (const e of [0, pts.length - 1]) {
      const pr = prof(gs[e]).map(([o, y]) => P(e, o, y));
      for (let k = 1; k < pr.length - 1; k++) pos.push(...pr[0], ...pr[k], ...pr[k + 1]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    // 贴图坐标：u 沿墙（米 / 4），v = 高（米 / 4）——块石贴图一块约 4 米见方
    const uv: number[] = [];
    for (let i = 0; i < pos.length; i += 3) uv.push((pos[i] + pos[i + 2]) / 4, pos[i + 1] / 4);
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    wallGeo.push(g);
  }
  const wallMesh = new THREE.Mesh(mergeGeometries(wallGeo), c.wallMat);
  wallMesh.name = '城墙'; wallMesh.castShadow = true; wallMesh.receiveShadow = true;
  grp.add(wallMesh);

  // ---- 城门：城台 + 城楼（1915 年在的旱门）；水门低拱口 ----
  const dark = new THREE.MeshStandardMaterial({ color: '#141210', roughness: 1 });
  const nearestDir = (x: number, z: number) => { // 城门所在那段墙的走向
    let best = Infinity, dir: [number, number] = [1, 0];
    for (const w of d.wall) for (let i = 1; i < w.pts.length; i++) {
      const [ax, az] = w.pts[i - 1], [bx, bz] = w.pts[i], L = Math.hypot(bx - ax, bz - az), t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (L * L)));
      const dd = Math.hypot(ax + t * (bx - ax) - x, az + t * (bz - az) - z);
      if (dd < best) { best = dd; dir = [(bx - ax) / L, (bz - az) / L]; }
    }
    return dir;
  };
  for (const gt of d.gates) {
    if (gt.exists_1915 === false) continue;
    const [dx, dz] = nearestDir(gt.x, gt.z), ang = Math.atan2(dx, dz); // 局部 z 沿墙
    const g = new THREE.Group();
    const y0 = ground(gt.x, gt.z);
    if (gt.kind === '旱门') {
      const tw = 24, td = BOT + 4, th = H + 1.5; // 城台：沿墙 24 米、厚 11 米、高 9.5 米 [推测]
      const tai = new THREE.Mesh(new THREE.BoxGeometry(td, th + 1, tw), c.wallMat);
      tai.position.y = y0 + (th + 1) / 2 - 1;
      g.add(tai);
      for (const s of [-1, 1]) { // 两面门洞（深色拱形面片，贴在城台外 5 厘米）
        const sh = new THREE.Shape(); const w = 4.5, h = 6;
        sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(w / 2, h - w / 2); sh.absarc(0, h - w / 2, w / 2, 0, Math.PI, false); sh.lineTo(-w / 2, 0);
        const m = new THREE.Mesh(new THREE.ShapeGeometry(sh, 12), dark);
        m.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2;
        m.position.set(s * (td / 2 + 0.05), y0, 0);
        g.add(m);
      }
      if (gt.exists_1915) { // 城楼：两层重檐（照片：钱塘门、清泰门城楼）[推测：尺寸]
        const hall = createHall({ width: 16, depth: 8, bays: 5, storeys: 2, storey1: 3.6, storey2: 3.0, upperInset: 0.6, skirtOver: 1.0, veranda: 0, roofOver: 1.1, roofHeight: 2.8, lift: 0.7, front: 'window', back: 'window', sillHeight: 1.0, aged: 0.4, agedSeed: 71 });
        hall.rotation.y = Math.PI / 2; // 厅的面阔（x）沿墙
        hall.position.y = y0 + th;
        g.add(hall);
      }
    } else {
      const sh = new THREE.Shape(); const w = 6, h = 4;
      sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(w / 2, h - w / 2); sh.absarc(0, h - w / 2, w / 2, 0, Math.PI, false); sh.lineTo(-w / 2, 0);
      for (const s of [-1, 1]) {
        const m = new THREE.Mesh(new THREE.ShapeGeometry(sh, 12), dark);
        m.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2;
        m.position.set(s * (BOT / 2 + 0.3), Math.max(0, y0 - 1), 0);
        g.add(m);
      }
    }
    g.position.set(gt.x, 0, gt.z);
    g.rotation.y = ang;
    g.name = gt.name;
    g.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
    grp.add(g);
  }

  // ---- 城内地面的颜色（地面、河岸带共用）：按位置的低频噪声，灰土色 ----
  const hsh = (i: number, j: number) => { const h = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return h - Math.floor(h); };
  const vn = (x: number, z: number) => { const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j, ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz); return (hsh(i, j) * (1 - ux) + hsh(i + 1, j) * ux) * (1 - uz) + (hsh(i, j + 1) * (1 - ux) + hsh(i + 1, j + 1) * ux) * uz; };
  const groundCol = (x: number, z: number): [number, number, number] => { const f = 0.78 + 0.28 * vn(x / 140, z / 140) + 0.14 * vn(x / 35 + 9, z / 35 + 9); return [0.19 * f, 0.172 * f, 0.145 * f]; };
  const groundMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, userData: { envScale: 0.3 } });
  const ringPoly = ring;
  const inRing = (x: number, z: number) => { let c2 = false; for (let i = 0, j = ringPoly.length - 1; i < ringPoly.length; j = i++) { const [xi, zi] = ringPoly[i], [xj, zj] = ringPoly[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c2 = !c2; } return c2; };
  // 河道：中线用向心 Catmull-Rom 重新取点（每 2 米），光滑；水面、驳岸、岸带见下
  const canals = (d.canals ?? []).map((cn) => {
    const curve = new THREE.CatmullRomCurve3(cn.pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
    const n = Math.max(8, Math.round(curve.getLength() / 2));
    return { name: cn.name, w: cn.width ?? 8, pts: curve.getSpacedPoints(n).map((v) => [v.x, v.z] as [number, number]) };
  });
  // 到最近一条河岸线的距离（< 0 = 在水里）。只用来和 ≤ 10 米的阈值比，所以离河 20 米以外一律返回 Infinity。
  // 河道小段按 40 米网格分桶（每段放进它外扩 20 米的包围盒碰到的格子），一次查询只看所在格子里的几段——
  // 原来每次都把 12 条河几千段从头算一遍，城内地面 8 万格、岸带每段十几条都要问，页面要 64 秒才起来（2026-12-02 用户：load 不出来了）
  const CG = 40, buckets = new Map<string, [number, number, number, number, number, number][]>(); // [ax, az, bx, bz, 半宽, 河序号]
  canals.forEach((cn, ci) => {
    const p = cn.pts;
    for (let i = 1; i < p.length; i++) {
      const [ax, az] = p[i - 1], [bx, bz] = p[i], m = cn.w / 2 + 40; // 外扩 40 米：岸带重叠判断要看到 36 米
      for (let gx = Math.floor((Math.min(ax, bx) - m) / CG); gx <= Math.floor((Math.max(ax, bx) + m) / CG); gx++)
        for (let gz = Math.floor((Math.min(az, bz) - m) / CG); gz <= Math.floor((Math.max(az, bz) + m) / CG); gz++) {
          const k = gx + ',' + gz; let b2 = buckets.get(k); if (!b2) { b2 = []; buckets.set(k, b2); } b2.push([ax, az, bx, bz, cn.w / 2, ci]);
        }
    }
  });
  const canalDist = (x: number, z: number, skip = -1, only = -1) => {
    const segs = buckets.get(Math.floor(x / CG) + ',' + Math.floor(z / CG));
    if (!segs) return Infinity;
    let best = Infinity;
    for (const [ax, az, bx, bz, hw, ci] of segs) {
      if (ci === skip || (only >= 0 && ci !== only)) continue;
      const L2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1e-6, t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / L2));
      best = Math.min(best, Math.hypot(ax + t * (bx - ax) - x, az + t * (bz - az) - z) - hw);
    }
    return best;
  };

  // ---- 城内地面：墙圈（含已拆西墙线）里，按地形格点铺一层灰土色面，抬 0.12 米；12 米以上的坡不铺 ----
  {
    const poly = ring;
    const inside = (x: number, z: number) => { let c2 = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i], [xj, zj] = poly[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c2 = !c2; } return c2; };
    const { x0, z0, cell } = c.terrainMeta;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [x, z] of poly) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
    const i0 = Math.floor((minX - x0) / cell), i1 = Math.ceil((maxX - x0) / cell), j0 = Math.floor((minZ - z0) / cell), j1 = Math.ceil((maxZ - z0) / cell);
    const pos: number[] = [], uv: number[] = [];
    const Y = (x: number, z: number) => Gat(x, z) + 0.12;
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
      const xa = x0 + i * cell, za = z0 + j * cell, xb = xa + cell, zb = za + cell;
      const cx = xa + cell / 2, cz = za + cell / 2;
      if (!inside(cx, cz)) continue;
      const hs = [c.heightAt(xa, za), c.heightAt(xb, za), c.heightAt(xb, zb), c.heightAt(xa, zb)];
      if (Math.max(...hs) > 12 || Math.min(...hs) < 0.3) continue; // 山坡、水面不铺（按原始地形判断）
      if (canalDist(cx, cz) < cell * 0.72) continue; // 河道上留空：格子中心离水边不到半条对角线（9 米）就整格不铺，格子边由河岸带盖住（只按 2 米留空，窄河被格子盖住一段段看不见）
      const q = [[xa, za], [xb, za], [xb, zb], [xa, zb]].map(([x, z]) => [x, Y(x, z), z]);
      pos.push(...q[0], ...q[2], ...q[1], ...q[0], ...q[3], ...q[2]);
      for (const k of [0, 2, 1, 0, 3, 2]) uv.push(q[k][0] / 64, q[k][2] / 64);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    // 法线一律朝上：按格子各算会一格一格明暗不连续（远看是方格网）
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    const col: number[] = [];
    // 旗营旧址（新市场）：营内建筑 1914 年拆光，照片上是荒地、菜地 → 底色偏土绿（12-03）
    const qp = d.qiying?.polygon ?? [];
    const inQY = (x: number, z: number) => { let c2 = false; for (let i = 0, j = qp.length - 1; i < qp.length; j = i++) { const [xi, zi] = qp[i], [xj, zj] = qp[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c2 = !c2; } return c2; };
    for (let k = 0; k < pos.length; k += 3) { const gc = groundCol(pos[k], pos[k + 2]); col.push(...(inQY(pos[k], pos[k + 2]) ? [gc[0] * 0.82, gc[1] * 0.98, gc[2] * 0.66] : gc)); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const mat = groundMat;
    const m = new THREE.Mesh(g, mat);
    m.name = '城内地面'; m.receiveShadow = true; m.userData.noCastShadow = true;
    grp.add(m);
  }

  // ---- 河道（第 2 步）：光滑水面（比岸低 1.2 米）+ 两岸竖直条石驳岸 + 岸带（盖住为河道挖下去的地形格子，城里用城内地面色，城外用地形自己的材质）----
  // 地形脚本把中线两侧 w/2 + 18 米的格点压低了 3 米；挖下去的影响最远到 w/2 + 18 + 17.7 米，所以岸带铺到 w/2 + 36 米
  {
    const waterMat = new THREE.MeshStandardMaterial({ color: '#1f2b28', roughness: 0.3, metalness: 0, side: THREE.DoubleSide, userData: { envScale: 0.22 } }); // 城里的河窄、两岸有房子，水色深；天光压低（0.6 时泛成一条亮蓝带）
    const tm = c.terrainMesh, tg = tm?.geometry as THREE.BufferGeometry | undefined;
    const tSplat = tg?.getAttribute('splat') as THREE.BufferAttribute | undefined, tCol = tg?.getAttribute('color') as THREE.BufferAttribute | undefined;
    const { x0, z0, cell, nx } = c.terrainMeta;
    const sampleAttr = (a: THREE.BufferAttribute, x: number, z: number, n: number) => { // 地形格点属性双线性插值
      const fx = (x - x0) / cell, fz = (z - z0) / cell, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, out: number[] = [];
      for (let k = 0; k < n; k++) {
        const g0 = a.getComponent(j * nx + i, k), g1 = a.getComponent(j * nx + i + 1, k), g2 = a.getComponent((j + 1) * nx + i, k), g3 = a.getComponent((j + 1) * nx + i + 1, k);
        out.push(g0 * (1 - u) * (1 - v) + g1 * u * (1 - v) + g2 * (1 - u) * v + g3 * u * v);
      }
      return out;
    };
    const waterPos: number[] = [], wallPos: number[] = [], wallUv: number[] = [];
    const bankIn = { pos: [] as number[], col: [] as number[] }, bankOut = { pos: [] as number[], col: [] as number[], splat: [] as number[] };
    const BANK = 36;
    // 岸面高：城墙圈里按平缓地面 G′，城外按原来的地形（城外的地形没压平，岸带要和它接平）
    const bankY = (x: number, z: number) => (inRing(x, z) ? Gat(x, z) : Math.max(c.heightAt(x, z), 0.3));
    canals.forEach((cn, ci) => {
      const p = cn.pts, n = p.length, hw = cn.w / 2;
      const nrm = (i: number) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
      // 两岸地面高（原始地面，前后 25 个点平均）→ 水面
      const g0 = p.map(([x, z]) => Gat(x, z));
      const gs = g0.map((_, i) => { let s2 = 0, k2 = 0; for (let k = Math.max(0, i - 25); k <= Math.min(n - 1, i + 25); k++) { s2 += g0[k]; k2++; } return s2 / k2; });
      const wy = gs.map((g) => g - 1.5); // 比平缓地面低 1.5 米，沿河前后 100 米平均
      const at = (i: number, o: number) => { const [ax, az] = nrm(i); return [p[i][0] + ax * o, p[i][1] + az * o]; };
      for (let i = 0; i < n - 1; i++) {
        // 水面（只在别的河岸带外的部分也画：汇流处两条河的水面同高附近，略错开 1 厘米免得叠面）
        const [lx0, lz0] = at(i, -hw - 0.3), [rx0, rz0] = at(i, hw + 0.3), [lx1, lz1] = at(i + 1, -hw - 0.3), [rx1, rz1] = at(i + 1, hw + 0.3);
        const y0 = wy[i] + ci * 0.03, y1 = wy[i + 1] + ci * 0.03; // 汇流处两条河水面错开 3 厘米，不叠面
        waterPos.push(lx0, y0, lz0, rx1, y1, rz1, rx0, y0, rz0, lx0, y0, lz0, lx1, y1, lz1, rx1, y1, rz1);
        for (const sg of [-1, 1]) {
          const [ax, az] = at(i, sg * hw), [bx, bz] = at(i + 1, sg * hw);
          const mx = (ax + bx) / 2, mz = (az + bz) / 2;
          if (canalDist(mx, mz, ci) < 0.5) continue; // 汇流口：这段岸是别的河的水面，不砌墙、不铺岸
          // 驳岸：竖直墙，水下 1.5 米到岸带面上 0.08
          const top0 = bankY(ax, az) + 0.26, top1 = bankY(bx, bz) + 0.26, b0 = wy[i] - 1.5, b1 = wy[i + 1] - 1.5;
          wallPos.push(ax, b0, az, bx, b1, bz, bx, top1, bz, ax, b0, az, bx, top1, bz, ax, top0, az);
          const u0 = i * 2 / 4, u1 = (i + 1) * 2 / 4; wallUv.push(u0, b0 / 4, u1, b1 / 4, u1, top1 / 4, u0, b0 / 4, u1, top1 / 4, u0, top0 / 4);
          // 岸带：墙外 0 → BANK 米，横向每 4 米一条
          const steps = [0, 1, 2, 4, 8, 12, 16, 20, 24, 28, 32, BANK];
          for (let k = 0; k < steps.length - 1; k++) {
            const o0 = sg * (hw + steps[k]), o1 = sg * (hw + steps[k + 1]);
            const q = [at(i, o0), at(i + 1, o0), at(i + 1, o1), at(i, o1)];
            const cxq = (q[0][0] + q[2][0]) / 2, czq = (q[0][1] + q[2][1]) / 2;
            if (canalDist(cxq, czq, ci) < 0.3 || canalDist(cxq, czq) < -0.1) continue; // 别的河的水面上不铺

            if (c.inLake?.(cxq, czq)) continue; // 西湖湖面上不铺（原来按"原地形是水"判断，护城河两岸今天也是水格子，被跳过、露出挖开的泥地）
            const ys = q.map(([x, z]) => bankY(x, z) + (k === 0 ? 0.24 : 0.18) + ci * 0.03); // 每条河的岸带错开 3 厘米：汇流处两条河的岸带重叠，同高会叠面闪（Z01）；按"让编号靠前的铺"在河的尽头会漏一块 // 贴墙那一条是压顶石，略高
            const tri = [0, 2, 1, 0, 3, 2];
            const useIn = inRing(cxq, czq); // 按这块岸带自己在不在城墙圈里定（东河出艮山水门那一小段在城外）
            const tgt = useIn || !tSplat ? bankIn : bankOut;
            // 正面朝上：按叉积定顶点顺序（城外岸带用地形材质，单面）
            const cy = (q[1][1] - q[0][1]) * (q[2][0] - q[0][0]) - (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]);
            for (const t of (cy > 0 ? [0, 1, 2, 0, 2, 3] : tri)) {
              const [x, z] = q[t];
              tgt.pos.push(x, ys[t], z);
              if (tgt === bankIn) tgt.col.push(...groundCol(x, z));
              else { bankOut.col.push(...sampleAttr(tCol!, x, z, 3)); bankOut.splat.push(1, 0, 0, 0); } // 草地：地形的 splat 是按挖下去的高度算的，取它会把岸带染成泥滩
            }
          }
        }
      }
    });
    const up = (n: number) => new Float32Array(n).map((_, i) => (i % 3 === 1 ? 1 : 0));
    const mk = (pos: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); return g; };
    const water = mk(waterPos); water.setAttribute('normal', new THREE.Float32BufferAttribute(up(waterPos.length), 3));
    const wm = new THREE.Mesh(water, waterMat); wm.name = '城内河道水面'; wm.receiveShadow = true; wm.userData.noCastShadow = true; grp.add(wm);
    const wl = mk(wallPos); wl.setAttribute('uv', new THREE.Float32BufferAttribute(wallUv, 2)); wl.computeVertexNormals();
    const wlm = new THREE.Mesh(wl, c.wallMat); wlm.name = '河道驳岸'; wlm.castShadow = true; wlm.receiveShadow = true; grp.add(wlm);
    if (bankIn.pos.length) {
      const g = mk(bankIn.pos); g.setAttribute('normal', new THREE.Float32BufferAttribute(up(bankIn.pos.length), 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(bankIn.col, 3));
      const m = new THREE.Mesh(g, groundMat); m.name = '河道岸带（城内）'; m.receiveShadow = true; m.userData.noCastShadow = true; grp.add(m);
    }
    if (bankOut.pos.length && tm) {
      const g = mk(bankOut.pos); g.setAttribute('normal', new THREE.Float32BufferAttribute(up(bankOut.pos.length), 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(bankOut.col, 3)); g.setAttribute('splat', new THREE.Float32BufferAttribute(bankOut.splat, 4));
      const m = new THREE.Mesh(g, tm.material); m.name = '河道岸带（城外）'; m.receiveShadow = true; m.userData.noCastShadow = true; grp.add(m);
    }
  }
  // ---- 第 3 步：街道、巷子、街坊（cityStreets.ts）----
  if (d.streets && d.qiying) {
    const st = buildStreets({
      streets: d.streets, newmarketRoads: d.qiying.newmarket_roads, newmarketPoly: d.qiying.polygon, ring, axisBearingDeg: d.extent?.axis_bearing_deg ?? 8.9,
      Gat, heightAt: c.heightAt, inRing, canalDist: (x, z) => canalDist(x, z), canalWidthMax: Math.max(...(d.canals ?? []).map((cn) => cn.width ?? 8)), canals,
    });
    grp.add(st.group);
    grp.userData.streets = st;
    // ---- 第 4 步：院落（cityHouses.ts）。密度：城西（沿湖、湖滨、吴山脚下）铺满，往东到贴沙河逐渐稀到 0.75（12-03 由 0.5 提高：用户问为什么有空地）----
    const nmPoly = d.qiying.polygon;
    const inNM = (x: number, z: number) => { let c2 = false; for (let i = 0, j = nmPoly.length - 1; i < nmPoly.length; j = i++) { const [xi, zi] = nmPoly[i], [xj, zj] = nmPoly[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c2 = !c2; } return c2; };
    // 旗营营墙（2026-12-03 用户：把内墙线画起来；照片里营内是菜地、散落的房子，一道矮墙横过去）：1864 年重建时是约 3 米高的土墙。
    // 北、东、南三面立（新市场范围的前 7 个点），西面临湖段 1912–1914 已拆（湖滨路）。路穿过的地方断开
    const qyWall = nmPoly.slice(0, 7) as [number, number][];
    {
      const gaps: { a: [number, number]; b: [number, number] }[] = [];
      for (let k = 1; k < qyWall.length; k++) {
        const [ax, az] = qyWall[k - 1], [bx, bz] = qyWall[k], dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
        for (const r of st.roads) for (let q = 1; q < r.pts.length; q++) {
          if (r.kind === 'riverhouse') continue;
          const [cx, cz] = r.pts[q - 1], [ex, ez] = r.pts[q], fx = ex - cx, fz = ez - cz, den = dx * fz - dz * fx;
          if (Math.abs(den) < 1e-9) continue;
          const t = ((cx - ax) * fz - (cz - az) * fx) / den, u = ((cx - ax) * dz - (cz - az) * dx) / den;
          if (t < 0 || t > 1 || u < 0 || u > 1) continue;
          const half = (r.width / 2 + 1.5) / L;
          gaps.push({ a: [ax + dx * Math.max(0, t - half), az + dz * Math.max(0, t - half)], b: [ax + dx * Math.min(1, t + half), az + dz * Math.min(1, t + half)] });
        }
      }
      // 河穿过的地方也断开（水门）
      for (let k = 1; k < qyWall.length; k++) {
        const [ax, az] = qyWall[k - 1], [bx, bz] = qyWall[k], L = Math.hypot(bx - ax, bz - az);
        let inW = false, t0 = 0;
        for (let q = 0; q <= Math.ceil(L); q++) { const t = q / Math.ceil(L), w = canalDist(ax + (bx - ax) * t, az + (bz - az) * t) < 2; if (w && !inW) { inW = true; t0 = t; } if (!w && inW) { inW = false; gaps.push({ a: [ax + (bx - ax) * t0, az + (bz - az) * t0], b: [ax + (bx - ax) * t, az + (bz - az) * t] }); } }
      }
      const wall = createGardenWall({ path: qyWall, height: 3.2, thick: 0.8, gates: gaps, seed: 1864 }, (x, z) => Gat(x, z) + (canalDist(x, z) < 40 ? 0.6 : 0.15));
      wall.name = '旗营营墙';
      wall.traverse((o) => { if (o instanceof THREE.Mesh && (o.material as THREE.MeshStandardMaterial).map && !(o.material as THREE.MeshStandardMaterial).userData.roof) (o.material as THREE.MeshStandardMaterial).color.set('#9c9182'); }); // 土墙：灰土色，不是白粉墙
      grp.add(wall);
      grp.userData.qyWallGaps = gaps.length;
    }
    const hs = buildHouses({
      roads: st.roads, baseAt: st.baseAt, newMarketAt: inNM, Gat, canalDist: (x, z) => canalDist(x, z), grid: st.grid,
      gates: d.gates.filter((g) => g.exists_1915 !== false), newmarketPoly: nmPoly, walls: [qyWall], terrainAt: c.heightAt, inLake: c.inLake, density: (x) => (x < 1700 ? 1 : Math.max(0.75, 1 - ((x - 1700) / 1500) * 0.25)), axisBearingDeg: d.extent?.axis_bearing_deg ?? 8.9,
    });
    grp.add(hs.group);
    grp.userData.houses = hs;
    const tr = buildCityTrees(hs.trees);
    grp.add(tr.group);
    grp.userData.trees = tr.stats;
  }
  // ---- 地形让位（运行时改地形网格）：城墙圈里压平到平缓地面；河道两侧 w/2 + 20 米压到地面以下 3 米。
  //      随机植被、自查用的是原始高度（vegHeightAt / heightAt），不受影响；城里的随机树在 main.ts 里缩成 0 ----
  if (c.terrainMesh) {
    const g = c.terrainMesh.geometry as THREE.BufferGeometry, pa = g.getAttribute('position') as THREE.BufferAttribute, { nx: NX } = c.terrainMeta;
    let changed = 0;
    for (let j = GJ0; j <= GJ1; j++) for (let i = GI0; i <= GI1; i++) {
      const k = j * NX + i; if (i < 0 || j < 0 || i >= NX || k >= pa.count) continue;
      const x = pa.getX(k), z = pa.getZ(k), y = pa.getY(k), G = Gat(x, z);
      const lim = canalDist(x, z) < 20 ? G - 3 : inRing(x, z) ? G : Infinity; // 城里压平到 G′（城内地面在 G′ + 0.12 盖住；没铺地面的格子也不会是坑）
      if (y > lim) { pa.setY(k, lim); changed++; }
    }
    if (changed) { pa.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere(); }
  }
  grp.userData.flatAt = (x: number, z: number) => inRing(x, z) && c.heightAt(x, z) < 12; // 城内平地（铺了地面的地方）
  grp.userData.canalDist = canalDist; // 离河边多远（< 0 在水里）
  return grp;
}
