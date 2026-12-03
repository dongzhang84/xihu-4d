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
  gates: { name: string; kind: string; exists_1915: boolean | null; x: number; z: number }[];
}

export function createCity(d: CityData, c: { heightAt: (x: number, z: number) => number; wallMat: THREE.Material; groundTex?: THREE.Texture; terrainMeta: { x0: number; z0: number; cell: number; nx: number; nz: number } }): THREE.Group {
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
      const q = [[xa, za], [xb, za], [xb, zb], [xa, zb]].map(([x, z]) => [x, Y(x, z), z]);
      pos.push(...q[0], ...q[2], ...q[1], ...q[0], ...q[3], ...q[2]);
      for (const k of [0, 2, 1, 0, 3, 2]) uv.push(q[k][0] / 64, q[k][2] / 64);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    // 法线一律朝上：按格子各算会一格一格明暗不连续（远看是方格网）
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    // 深浅：不用贴图（一张贴图 64 米一重复，远看是规律的条纹），按位置的低频噪声给顶点色，连续、不重复
    const hsh = (i: number, j: number) => { const h = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return h - Math.floor(h); };
    const vn = (x: number, z: number) => { const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j, ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz); return (hsh(i, j) * (1 - ux) + hsh(i + 1, j) * ux) * (1 - uz) + (hsh(i, j + 1) * (1 - ux) + hsh(i + 1, j + 1) * ux) * uz; };
    const col: number[] = [];
    for (let k = 0; k < pos.length; k += 3) {
      const x = pos[k], z = pos[k + 2];
      const f = 0.78 + 0.28 * vn(x / 140, z / 140) + 0.14 * vn(x / 35 + 9, z / 35 + 9);
      col.push(0.19 * f, 0.172 * f, 0.145 * f); // 线性值：灰土色，反照率约 0.18（和草地差不多；0.27 时远看灰白一片）
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, userData: { envScale: 0.3 } }); // 天光压低，不泛蓝
    const m = new THREE.Mesh(g, mat);
    m.name = '城内地面'; m.receiveShadow = true;
    grp.add(m);
  }
  return grp;
}
