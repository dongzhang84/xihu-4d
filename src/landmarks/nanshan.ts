/**
 * 南山路（清波门—涌金门，1913 年拆城后在城基上修）和涌金闸（涌金引水河河口）。2026-12-03，数据 data/features/nanshanlu.json。
 * 南山路：西洋式碎石马路（当时还没有柏油路）[推测]，沿已拆城墙的城基线铺 8 米宽；路底下推平、城侧路肩、临湖路边石和小柳树（第二版）。
 * 涌金闸：涌金引水河截到碰到湖岸处（原来穿过湖湾又跑上岸），河口两座条石闸墩 + 木闸板 + 墩顶石板。
 */
import * as THREE from 'three';
import { buildTree, SHAPES } from '../generators/tree';
import { leafMaterial } from '../scene/vegetation';

type P2 = [number, number];
export interface NanshanData {
  road: { width: number; endTrim: number };
  sluice: { x: number; z: number; toward: P2; canalWidth: number };
}

/** 碎石马路贴图：土黄灰底、密密的碎石点、几道踩实的车辙（一张 4 米）。12-03 用户第二轮：颜色暖一点、照老照片 */
function gravelTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#787061'; g.fillRect(0, 0, 256, 256);
  let sd = 12345; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 9000; i++) {
    const v = 80 + Math.floor(r() * 70), s = 1 + r() * 2.2;
    g.fillStyle = `rgb(${v + 4},${v},${v - 10})`; g.fillRect(r() * 256, r() * 256, s, s);
  }
  for (let i = 0; i < 30; i++) { g.fillStyle = 'rgba(70,62,50,0.07)'; g.fillRect(r() * 256, 0, 8 + r() * 14, 256); } // 顺路的车辙（贴图 v 沿路）
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export interface NanshanCtx {
  /** 原始地形高（地形数据） */
  heightAt: (x: number, z: number) => number;
  /** 城里平缓地面 G′（city.userData.groundAt） */
  groundAt: (x: number, z: number) => number;
  /** 地形网格（运行时改顶点：路底下和临湖一侧推平） */
  terrainMesh: THREE.Mesh;
  terrainNX: number;
  /** 随机植被：落在路上的缩成 0，推平范围里的按新地面重新落地 */
  vegGroup: THREE.Object3D;
  /** 路边石用的条石材质 */
  stone: THREE.Material;
}

/**
 * 南山路（12-03 第二版，用户："认真建模南山路……锯齿草地都去掉……像飘在上面的带子……要么路面有起伏，要么直接推平"）。
 * - 路面高 = 城里平缓地面 G′ + 0.25（路基，沿城基线本来就平缓）；横向中间拱 6 厘米。
 * - 靠城一侧：路肩从路边铺进城里 14 米，高 = G′ + 0.06、颜色 = 城内地面色，盖住城内地面 12.5 米格子留下的锯齿草地。
 * - 靠湖一侧：条石路边石；地形网格在路边 23 米内推平到路面下 4 厘米，再往外 22 米顺坡接回；原来是水（< 0.3）的格点不动。
 * - 随机树：路上和路肩上的缩成 0；推平、顺坡范围里的按新地面挪高度（只改矩阵，不删，不让全场随机树错位，T03）。
 * - 临湖一侧一排新栽的小柳树（老照片《湖滨公园初建》1913–1925、《涌金门外湖边牌楼》1920s）[推测：树种、间距 8 米]。
 */
export function createNanshanRoad(line: P2[], d: NanshanData, c: NanshanCtx): { group: THREE.Group; heightAt: (x: number, z: number) => number } {
  const grp = new THREE.Group(); grp.name = '南山路';
  // 沿线每 3 米取点；北头收回 endTrim 米
  const pts: P2[] = [];
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 3));
    for (let k = i === 1 ? 0 : 1; k <= n; k++) pts.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
  }
  let cut = d.road.endTrim;
  while (cut > 0 && pts.length > 2) { const a = pts[pts.length - 1], b = pts[pts.length - 2], L = Math.hypot(a[0] - b[0], a[1] - b[1]); if (L > cut) { pts[pts.length - 1] = [a[0] + ((b[0] - a[0]) * cut) / L, a[1] + ((b[1] - a[1]) * cut) / L]; cut = 0; } else { pts.pop(); cut -= L; } }
  const hw = d.road.width / 2, n = pts.length;
  // 每个点：切向、朝城的法向（城在线的东边：法向取 (−dz, dx) 里 x 为正的那个方向）、路面高
  const T: P2[] = [], N: P2[] = [], Y: number[] = [], S: number[] = [];
  let s0 = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    let nx = -dz, nz = dx; if (nx < 0) { nx = -nx; nz = -nz; }
    T.push([dx, dz]); N.push([nx, nz]);
    if (i) s0 += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    S.push(s0);
    Y.push(c.groundAt(pts[i][0], pts[i][1]) + 0.25); // 路基比城里地面高 25 厘米（碎石马路路基、中间拱）；原来 +0.08，城内地面网格（带深度偏移）盖到路面上，路看着只剩一半宽
  }
  const at = (i: number, off: number): P2 => [pts[i][0] + N[i][0] * off, pts[i][1] + N[i][1] * off]; // off > 0 往城里

  // ---- 路面：横向五个点（湖边、1/4、中、3/4、城边），中间拱 6 厘米 ----
  {
    const cols = [-hw, -hw / 2, 0, hw / 2, hw], crown = [0, 0.045, 0.06, 0.045, 0];
    const pos: number[] = [], uv: number[] = [];
    for (let i = 1; i < n; i++) for (let k = 1; k < cols.length; k++) {
      const q = [[i - 1, k - 1], [i, k - 1], [i, k], [i - 1, k]].map(([ii, kk]) => { const [x, z] = at(ii, cols[kk]); return [x, Y[ii] + crown[kk], z, (cols[kk] + hw) / 4, S[ii] / 4]; });
      for (const t of [0, 2, 1, 0, 3, 2]) { pos.push(q[t][0], q[t][1], q[t][2]); uv.push(q[t][3], q[t][4]); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: gravelTexture(), roughness: 1, metalness: 0, side: THREE.DoubleSide }));
    m.name = '南山路（碎石马路）'; m.receiveShadow = true; grp.add(m);
  }
  // ---- 城一侧路肩：路边 → 城里 14 米，高 = G′ + 0.06，城内地面色（同 city.ts groundCol）----
  {
    const hsh = (i: number, j: number) => { const h = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return h - Math.floor(h); };
    const vn = (x: number, z: number) => { const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j, ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz); return (hsh(i, j) * (1 - ux) + hsh(i + 1, j) * ux) * (1 - uz) + (hsh(i, j + 1) * (1 - ux) + hsh(i + 1, j + 1) * ux) * uz; };
    const col = (x: number, z: number) => { const f = 0.78 + 0.28 * vn(x / 140, z / 140) + 0.14 * vn(x / 35 + 9, z / 35 + 9); return [0.19 * f, 0.172 * f, 0.145 * f]; };
    const offs = [hw - 0.05, hw + 2, hw + 5, hw + 9, hw + 14];
    const pos: number[] = [], cl: number[] = [];
    for (let i = 1; i < n; i++) for (let k = 1; k < offs.length; k++) {
      const q = [[i - 1, k - 1], [i, k - 1], [i, k], [i - 1, k]].map(([ii, kk]) => { const [x, z] = at(ii, offs[kk]); return [x, kk === 0 ? Y[ii] - 0.01 : c.groundAt(x, z) + 0.06, z]; });
      for (const t of [0, 2, 1, 0, 3, 2]) { pos.push(...q[t]); cl.push(...col(q[t][0], q[t][2])); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide, userData: { envScale: 0.3 } }));
    m.name = '南山路城侧路肩'; m.receiveShadow = true; grp.add(m);
  }
  // ---- 湖一侧路边石：条石一溜，宽 0.3、高出路面 0.15 ----
  {
    const pos: number[] = [];
    for (let i = 1; i < n; i++) {
      const [ax, az] = at(i - 1, -hw - 0.15), [bx, bz] = at(i, -hw - 0.15), L = Math.hypot(bx - ax, bz - az);
      const b = new THREE.BoxGeometry(0.3, 0.7, L - 0.03).toNonIndexed();
      b.rotateY(Math.atan2(bx - ax, bz - az)); b.translate((ax + bx) / 2, (Y[i - 1] + Y[i]) / 2 + 0.15 - 0.35, (az + bz) / 2);
      pos.push(...(b.getAttribute('position').array as Float32Array));
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, c.stone); m.name = '南山路路边石'; m.castShadow = true; m.receiveShadow = true; grp.add(m);
  }

  // ---- 地形网格：路底下和临湖一侧推平、顺坡 ----
  const FLAT = hw + 19, BLEND = 22;
  /** 到路中线最近的点：返回序号、带符号的横向距离（> 0 在城里一侧） */
  const nearest = (x: number, z: number) => {
    let bi = 0, bd = Infinity;
    for (let i = 0; i < n; i++) { const d2 = (pts[i][0] - x) ** 2 + (pts[i][1] - z) ** 2; if (d2 < bd) { bd = d2; bi = i; } }
    const off = (x - pts[bi][0]) * N[bi][0] + (z - pts[bi][1]) * N[bi][1];
    const along = (x - pts[bi][0]) * T[bi][0] + (z - pts[bi][1]) * T[bi][1];
    return { i: bi, off, along, d: Math.sqrt(bd) };
  };
  /** 推平后的地面高（不在范围里返回 null）；城一侧不动（城里地面、路肩盖着） */
  const flatY = (x: number, z: number, h0: number): number | null => {
    if (h0 < 0.3) return null;
    const q = nearest(x, z);
    if ((q.i === 0 || q.i === n - 1) && Math.abs(q.along) > 2) return null; // 两头以外不动
    if (q.off > hw) return null;
    const dist = Math.max(0, -q.off - hw); // 离湖一侧路边
    if (dist > FLAT + BLEND) return null;
    const yr = Y[q.i] - 0.04;
    if (dist <= FLAT) return yr;
    const t = (dist - FLAT) / BLEND, w = t * t * (3 - 2 * t);
    return yr * (1 - w) + h0 * w;
  };
  let xmin = Infinity, xmax = -Infinity, zmin = Infinity, zmax = -Infinity;
  for (const [x, z] of pts) { xmin = Math.min(xmin, x); xmax = Math.max(xmax, x); zmin = Math.min(zmin, z); zmax = Math.max(zmax, z); }
  const M = FLAT + BLEND + hw + 5;
  {
    const g = c.terrainMesh.geometry as THREE.BufferGeometry, pa = g.getAttribute('position') as THREE.BufferAttribute;
    let changed = 0;
    for (let k = 0; k < pa.count; k++) {
      const x = pa.getX(k), z = pa.getZ(k);
      if (x < xmin - M || x > xmax + M || z < zmin - M || z > zmax + M) continue;
      const y = flatY(x, z, pa.getY(k));
      if (y !== null && Math.abs(y - pa.getY(k)) > 0.005) { pa.setY(k, y); changed++; }
    }
    if (changed) { pa.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere(); }
    grp.userData.terrainChanged = changed;
  }
  /** 改过以后的地面高（树、别的东西放在这上面） */
  const heightAt = (x: number, z: number) => { const h0 = c.heightAt(x, z); if (x < xmin - M || x > xmax + M || z < zmin - M || z > zmax + M) return h0; const y = flatY(x, z, h0); return y ?? h0; };

  // ---- 随机植被：路上、路肩上缩成 0；推平范围里按新地面挪高度 ----
  {
    const m = new THREE.Matrix4(), p = new THREE.Vector3(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
    let hid = 0, moved = 0;
    c.vegGroup.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return;
      let hit = false;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m); p.setFromMatrixPosition(m);
        if (p.x < xmin - M || p.x > xmax + M || p.z < zmin - M || p.z > zmax + M) continue;
        const q = nearest(p.x, p.z);
        if ((q.i === 0 || q.i === n - 1) && Math.abs(q.along) > 2) continue;
        if (q.off > -hw - 1.5 && q.off < hw + 15) { o.setMatrixAt(i, zero); hit = true; hid++; continue; }
        const h0 = c.heightAt(p.x, p.z), y = flatY(p.x, p.z, h0);
        if (y !== null) { m.elements[13] += y - h0; o.setMatrixAt(i, m); hit = true; moved++; }
      }
      if (hit) { o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere(); }
    });
    grp.userData.veg = { hid, moved };
  }

  // ---- 临湖一侧新栽的小柳树：路边石外 2.5 米，每 8 米一棵 ----
  {
    const VAR = 4, bark = new THREE.MeshStandardMaterial({ color: '#4a3f35', roughness: 0.95, userData: { vege: true } });
    const spots: { x: number; y: number; z: number; r: number; s: number }[] = [];
    for (let s = 4, k = 0; s < S[n - 1] - 2; s += 8, k++) {
      let i = 0; while (i < n - 1 && S[i + 1] < s) i++;
      const [x, z] = at(i, -hw - 2.5); const h0 = c.heightAt(x, z);
      if (h0 < 0.3) continue;
      spots.push({ x, y: heightAt(x, z) - 0.05, z, r: k * 2.3, s: 0.27 + ((k * 37) % 10) * 0.008 }); // 新栽的小树，高 3–4 米（老照片：细干、稀疏）
    }
    for (let v = 0; v < VAR; v++) {
      const items = spots.filter((_, i) => i % VAR === v); if (!items.length) continue;
      const { trunk, leaves } = buildTree(SHAPES.willow, 1300 + v * 29);
      const lm = new THREE.InstancedMesh(leaves, leafMaterial(), items.length), tm = trunk ? new THREE.InstancedMesh(trunk, bark, items.length) : null;
      const mm = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
      items.forEach((t, i) => { q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.r); sc.setScalar(t.s); mm.compose(ps.set(t.x, t.y, t.z), q, sc); lm.setMatrixAt(i, mm); tm?.setMatrixAt(i, mm); });
      for (const o of [lm, tm]) if (o) { o.castShadow = true; o.receiveShadow = true; o.computeBoundingSphere(); o.name = '南山路小柳树'; grp.add(o); }
    }
    grp.userData.trees = spots.length;
  }
  return { group: grp, heightAt };
}

export function createYongjinSluice(d: NanshanData, canalWater: number, stone: THREE.Material): THREE.Group {
  const grp = new THREE.Group(); grp.name = '涌金闸';
  const sl = d.sluice, dx0 = sl.toward[0] - sl.x, dz0 = sl.toward[1] - sl.z, n = Math.hypot(dx0, dz0);
  grp.position.set(sl.x, 0, sl.z);
  grp.rotation.y = Math.atan2(dx0 / n, dz0 / n); // 本地 +z 顺河往城里，x 横跨河
  const W = sl.canalWidth, top = canalWater + 1.2, bot = -1.8;
  const box = (w: number, h: number, dd: number, x: number, y0: number, z: number, m: THREE.Material, name: string) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, dd), m); b.position.set(x, y0 + h / 2, z); b.name = name; b.castShadow = true; b.receiveShadow = true; grp.add(b); return b;
  };
  for (const s of [-1, 1]) box(2.2, top - bot, 7, s * (W / 2 + 1.1), bot, -1.5, stone, '涌金闸闸墩');
  // 墩顶石板（过闸的路面）
  box(W + 4.4 + 0.4, 0.35, 3.2, 0, top, -1.5, stone, '涌金闸墩顶石板');
  // 闸槽里的木闸板：从水下到城里河面以上 0.4，关着
  const wood = new THREE.MeshStandardMaterial({ color: '#3d3027', roughness: 0.95 });
  box(W + 0.3, canalWater + 0.4 - bot, 0.22, 0, bot, -1.5, wood, '涌金闸闸板');
  for (let k = 0; k < 6; k++) box(W + 0.32, 0.03, 0.24, 0, canalWater + 0.4 - 0.35 * (k + 1), -1.5, new THREE.MeshStandardMaterial({ color: '#2a211b', roughness: 1 }), '闸板缝');
  return grp;
}
