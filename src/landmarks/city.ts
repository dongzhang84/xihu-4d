import * as THREE from 'three';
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
}

export function createCity(d: CityData, c: {
  /** 原始地面高（不含为河道挖下去的格子；main.ts 传 vegHeightAt） */
  heightAt: (x: number, z: number) => number; wallMat: THREE.Material; groundTex?: THREE.Texture;
  terrainMeta: { x0: number; z0: number; cell: number; nx: number; nz: number };
  /** 地形网格（城外岸带用地形自己的材质、splat 权重和顶点色，接缝看不出） */
  terrainMesh?: THREE.Mesh;
}): THREE.Group {
  const grp = new THREE.Group();
  grp.name = '杭州城';
  const ground = (x: number, z: number) => Math.max(c.heightAt(x, z), 0.3);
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
      const [ax, az] = p[i - 1], [bx, bz] = p[i], m = cn.w / 2 + 20;
      for (let gx = Math.floor((Math.min(ax, bx) - m) / CG); gx <= Math.floor((Math.max(ax, bx) + m) / CG); gx++)
        for (let gz = Math.floor((Math.min(az, bz) - m) / CG); gz <= Math.floor((Math.max(az, bz) + m) / CG); gz++) {
          const k = gx + ',' + gz; let b2 = buckets.get(k); if (!b2) { b2 = []; buckets.set(k, b2); } b2.push([ax, az, bx, bz, cn.w / 2, ci]);
        }
    }
  });
  const canalDist = (x: number, z: number, skip = -1) => {
    const segs = buckets.get(Math.floor(x / CG) + ',' + Math.floor(z / CG));
    if (!segs) return Infinity;
    let best = Infinity;
    for (const [ax, az, bx, bz, hw, ci] of segs) {
      if (ci === skip) continue;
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
    const Y = (x: number, z: number) => c.heightAt(x, z) + 0.12;
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
      const xa = x0 + i * cell, za = z0 + j * cell, xb = xa + cell, zb = za + cell;
      const cx = xa + cell / 2, cz = za + cell / 2;
      if (!inside(cx, cz)) continue;
      const hs = [c.heightAt(xa, za), c.heightAt(xb, za), c.heightAt(xb, zb), c.heightAt(xa, zb)];
      if (Math.max(...hs) > 12 || Math.min(...hs) < 0.3) continue; // 山坡、水面不铺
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
    for (let k = 0; k < pos.length; k += 3) col.push(...groundCol(pos[k], pos[k + 2]));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const mat = groundMat;
    const m = new THREE.Mesh(g, mat);
    m.name = '城内地面'; m.receiveShadow = true;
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
    canals.forEach((cn, ci) => {
      const p = cn.pts, n = p.length, hw = cn.w / 2;
      const nrm = (i: number) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
      // 两岸地面高（原始地面，前后 25 个点平均）→ 水面
      const g0 = p.map(([x, z]) => Math.max(c.heightAt(x, z), 0.3));
      const gs = g0.map((_, i) => { let s2 = 0, k2 = 0; for (let k = Math.max(0, i - 12); k <= Math.min(n - 1, i + 12); k++) { s2 += g0[k]; k2++; } return s2 / k2; });
      const wy = gs.map((g) => g - 1.2);
      const outside = !inRing(p[Math.floor(n / 2)][0], p[Math.floor(n / 2)][1]);
      const at = (i: number, o: number) => { const [ax, az] = nrm(i); return [p[i][0] + ax * o, p[i][1] + az * o]; };
      for (let i = 0; i < n - 1; i++) {
        // 水面（只在别的河岸带外的部分也画：汇流处两条河的水面同高附近，略错开 1 厘米免得叠面）
        const [lx0, lz0] = at(i, -hw - 0.3), [rx0, rz0] = at(i, hw + 0.3), [lx1, lz1] = at(i + 1, -hw - 0.3), [rx1, rz1] = at(i + 1, hw + 0.3);
        const y0 = wy[i] + ci * 0.01, y1 = wy[i + 1] + ci * 0.01;
        waterPos.push(lx0, y0, lz0, rx1, y1, rz1, rx0, y0, rz0, lx0, y0, lz0, lx1, y1, lz1, rx1, y1, rz1);
        for (const sg of [-1, 1]) {
          const [ax, az] = at(i, sg * hw), [bx, bz] = at(i + 1, sg * hw);
          const mx = (ax + bx) / 2, mz = (az + bz) / 2;
          if (canalDist(mx, mz, ci) < 0.5) continue; // 汇流口：这段岸是别的河的水面，不砌墙、不铺岸
          // 驳岸：竖直墙，水下 1.5 米到岸带面上 0.08
          const top0 = Math.max(c.heightAt(ax, az), 0.3) + 0.26, top1 = Math.max(c.heightAt(bx, bz), 0.3) + 0.26, b0 = wy[i] - 1.5, b1 = wy[i + 1] - 1.5;
          wallPos.push(ax, b0, az, bx, b1, bz, bx, top1, bz, ax, b0, az, bx, top1, bz, ax, top0, az);
          const u0 = i * 2 / 4, u1 = (i + 1) * 2 / 4; wallUv.push(u0, b0 / 4, u1, b1 / 4, u1, top1 / 4, u0, b0 / 4, u1, top1 / 4, u0, top0 / 4);
          // 岸带：墙外 0 → BANK 米，横向每 4 米一条
          const steps = [0, 1, 2, 4, 8, 12, 16, 20, 24, 28, 32, BANK];
          for (let k = 0; k < steps.length - 1; k++) {
            const o0 = sg * (hw + steps[k]), o1 = sg * (hw + steps[k + 1]);
            const q = [at(i, o0), at(i + 1, o0), at(i + 1, o1), at(i, o1)];
            const cxq = (q[0][0] + q[2][0]) / 2, czq = (q[0][1] + q[2][1]) / 2;
            if (canalDist(cxq, czq, ci) < 0.3 || canalDist(cxq, czq) < -0.1) continue; // 别的河的水面上不铺
            if (c.heightAt(cxq, czq) < 0.3 && !inRing(cxq, czq)) continue; // 湖面上不铺
            const ys = q.map(([x, z]) => Math.max(c.heightAt(x, z), 0.3) + (k === 0 ? 0.24 : 0.18)); // 贴墙那一条是压顶石，略高
            const tri = [0, 2, 1, 0, 3, 2];
            const useIn = !outside || inRing(cxq, czq);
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
    const wm = new THREE.Mesh(water, waterMat); wm.name = '城内河道水面'; wm.receiveShadow = true; grp.add(wm);
    const wl = mk(wallPos); wl.setAttribute('uv', new THREE.Float32BufferAttribute(wallUv, 2)); wl.computeVertexNormals();
    const wlm = new THREE.Mesh(wl, c.wallMat); wlm.name = '河道驳岸'; wlm.castShadow = true; wlm.receiveShadow = true; grp.add(wlm);
    if (bankIn.pos.length) {
      const g = mk(bankIn.pos); g.setAttribute('normal', new THREE.Float32BufferAttribute(up(bankIn.pos.length), 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(bankIn.col, 3));
      const m = new THREE.Mesh(g, groundMat); m.name = '河道岸带（城内）'; m.receiveShadow = true; grp.add(m);
    }
    if (bankOut.pos.length && tm) {
      const g = mk(bankOut.pos); g.setAttribute('normal', new THREE.Float32BufferAttribute(up(bankOut.pos.length), 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(bankOut.col, 3)); g.setAttribute('splat', new THREE.Float32BufferAttribute(bankOut.splat, 4));
      const m = new THREE.Mesh(g, tm.material); m.name = '河道岸带（城外）'; m.receiveShadow = true; grp.add(m);
    }
  }
  return grp;
}
