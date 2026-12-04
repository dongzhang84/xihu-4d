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
  road: {
    width: number; endTrim: number;
    /** 绕开：离 (x, z) 沿路 len 米以内，路中线往城里挪 shift 米（平滑过渡）。涌金门遗址在城基线湖边一侧 */
    detours?: { x: number; z: number; shift: number; len: number }[];
    /** 不推平的圆（遗址按原地面放着） */
    noFlat?: { x: number; z: number; r: number }[];
    /** 路尾最后 rampEnd 米慢慢抬到 G′ + 0.7（接新市场湖滨路的路面高） */
    rampEnd?: number;
  };
  trees?: { citySide?: boolean };
  sluice: { canalWidth: number };
  bay?: { box: [number, number, number, number] };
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
  /** 城里铺到城墙线的网格，伸到路上或路外的顶点收回去：城内地面（12.5 米格子）收到路临湖边以里（藏在路下），河道岸带（城内）收到路城一侧边外（它比路面高） */
  cityGround?: { mesh: THREE.Mesh; lim: 'lake' | 'city' }[];
  /** 路边石用的条石材质 */
  stone: THREE.Material;
  /** 城里的河（路肩、城侧行道树不铺到河上） */
  inCanal?: (x: number, z: number) => boolean;
  /** 到最近一条河中线的距离减半宽（抬地形时离河 13 米以内不动：地形格子比河宽，跨河的三角形会盖住河面） */
  canalEdgeDist?: (x: number, z: number) => number;
}

/**
 * 南山路（12-03 第二版，用户："认真建模南山路……锯齿草地都去掉……像飘在上面的带子……要么路面有起伏，要么直接推平"）。
 * - 路面高 = 城里平缓地面 G′ + 0.25（路基，沿城基线本来就平缓）；横向中间拱 6 厘米。
 * - 靠城一侧：路肩从路边铺进城里 14 米，高 = G′ + 0.06、颜色 = 城内地面色，盖住城内地面 12.5 米格子留下的锯齿草地。
 * - 靠湖一侧：条石路边石；地形网格在路边 23 米内推平到路面下 4 厘米，再往外 22 米顺坡接回；原来是水（< 0.3）的格点不动。
 * - 随机树：路上和路肩上的缩成 0；推平、顺坡范围里的按新地面挪高度（只改矩阵，不删，不让全场随机树错位，T03）。
 * - 临湖一侧一排新栽的小柳树（老照片《湖滨公园初建》1913–1925、《涌金门外湖边牌楼》1920s）[推测：树种、间距 8 米]。
 */
export function createNanshanRoad(line: P2[], d: NanshanData, c: NanshanCtx): { group: THREE.Group; heightAt: (x: number, z: number) => number; roadYAt: (x: number, z: number) => number; offsetAt: (x: number, z: number) => number } {
  const grp = new THREE.Group(); grp.name = '南山路';
  // 沿线每 3 米取点；北头收回 endTrim 米
  const pts: P2[] = [];
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 3));
    for (let k = i === 1 ? 0 : 1; k <= n; k++) pts.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
  }
  let cut = d.road.endTrim;
  while (cut > 0 && pts.length > 2) { const a = pts[pts.length - 1], b = pts[pts.length - 2], L = Math.hypot(a[0] - b[0], a[1] - b[1]); if (L > cut) { pts[pts.length - 1] = [a[0] + ((b[0] - a[0]) * cut) / L, a[1] + ((b[1] - a[1]) * cut) / L]; cut = 0; } else { pts.pop(); cut -= L; } }
  // 绕开遗址：中线往城里挪（城在东边：法向取 x 为正的那个）
  if (d.road.detours?.length) {
    const base = pts.map((q) => [q[0], q[1]] as P2);
    for (let i = 0; i < base.length; i++) {
      const a = base[Math.max(0, i - 1)], b = base[Math.min(base.length - 1, i + 1)];
      let nx = -(b[1] - a[1]), nz = b[0] - a[0]; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l; if (nx < 0) { nx = -nx; nz = -nz; }
      let sh = 0;
      for (const dt of d.road.detours) { const dd = Math.hypot(base[i][0] - dt.x, base[i][1] - dt.z); if (dd < dt.len) { const t = 1 - dd / dt.len; sh = Math.max(sh, dt.shift * t * t * (3 - 2 * t)); } }
      pts[i] = [base[i][0] + nx * sh, base[i][1] + nz * sh];
    }
  }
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
    Y.push(c.groundAt(pts[i][0], pts[i][1]) + 0.25);
  }
  if (d.road.rampEnd) for (let i = 0; i < n; i++) { const left = S[n - 1] - S[i]; if (left < d.road.rampEnd) { const t = 1 - left / d.road.rampEnd; Y[i] += 0.45 * t * t * (3 - 2 * t); } }
  // 路基比城里地面高 25 厘米（碎石马路路基、中间拱）；原来 +0.08，城内地面网格（带深度偏移）盖到路面上，路看着只剩一半宽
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
    const offs = [hw - 0.05, hw + 2, hw + 5, hw + 9, hw + 14, hw + 20, hw + 26]; // 26 米：涌金闸东边城里有一块原来是湖湾的低地，城内地面、河岸带都把它当湖跳过了
    const pos: number[] = [], cl: number[] = [];
    for (let i = 1; i < n; i++) for (let k = 1; k < offs.length; k++) {
      const q = [[i - 1, k - 1], [i, k - 1], [i, k], [i - 1, k]].map(([ii, kk]) => { const [x, z] = at(ii, offs[kk]); return [x, kk === 0 ? Y[ii] - 0.01 : c.groundAt(x, z) + 0.06, z]; });
      if (c.inCanal && c.inCanal((q[0][0] + q[2][0]) / 2, (q[0][2] + q[2][2]) / 2)) continue; // 河上不铺（涌金引水河过路处）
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
      // 路边是水（过湖湾的地方）：路边石一直砌到水下 1.5 米，成条石驳岸（老照片《湖滨驳岸码头》）
      const yTop = (Y[i - 1] + Y[i]) / 2 + 0.15, wet = Math.min(c.heightAt(ax, az), c.heightAt(bx, bz)) < 0.3;
      const yBot = wet ? -1.5 : yTop - 0.7, wide = wet ? 0.6 : 0.3;
      const b = new THREE.BoxGeometry(wide, yTop - yBot, L - 0.03).toNonIndexed();
      b.rotateY(Math.atan2(bx - ax, bz - az)); b.translate((ax + bx) / 2 - N[i][0] * (wide - 0.3) / 2, (yTop + yBot) / 2, (az + bz) / 2 - N[i][1] * (wide - 0.3) / 2);
      pos.push(...(b.getAttribute('position').array as Float32Array));
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    { const pa = g.getAttribute('position'), na = g.getAttribute('normal'), uv = new Float32Array(pa.count * 2); for (let k = 0; k < pa.count; k++) { const up = Math.abs(na.getY(k)) > 0.5; uv[k * 2] = (up ? pa.getX(k) : pa.getX(k) + pa.getZ(k)) / 4; uv[k * 2 + 1] = (up ? pa.getZ(k) : pa.getY(k)) / 4; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); } // 没有贴图坐标时条石贴图贴不上，一整块平的浅灰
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
    if (d.road.noFlat?.some((q) => Math.hypot(x - q.x, z - q.z) < q.r)) return null; // 遗址一带按原地面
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
      let y = flatY(x, z, pa.getY(k));
      if (y === null && pa.getY(k) < c.groundAt(x, z) - 0.8) { // 城一侧路边 30 米内低下去的格点（涌金闸东边：原来是湖湾，城市又沿河压低 3 米，河岸带当成湖面跳过了）：抬到城内地面下 10 厘米，路肩盖着
        const q = nearest(x, z);
        if (q.off > hw - 0.5 && q.off < hw + 30 && !((q.i === 0 || q.i === n - 1) && Math.abs(q.along) > 2) && !c.inCanal?.(x, z) && !((c.canalEdgeDist?.(x, z) ?? Infinity) < 13)) y = c.groundAt(x, z) - 0.1;
      }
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

  // ---- 城内地面伸出路临湖边的部分收回路底下（12-03 第四版，用户："南山路这段没有衔接上，很多锯齿状"）----
  // 城内地面按 12.5 米格子铺，格子中心在城墙线里就整格铺，最多伸出城墙线（= 路中线）外 8 米多，在路临湖一侧露出一圈灰色台阶。
  // 网格不共用顶点：凡是落在路临湖边以外的顶点，沿法向挪到路临湖边以里 0.3 米（三角形压扁、藏在路面底下）
  if (c.cityGround) {
    let pulled = 0;
    for (const { mesh, lim: side } of c.cityGround) {
      const pa = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      const lim = side === 'lake' ? -hw + 0.3 : hw + 0.3;
      let any = false;
      for (let k = 0; k < pa.count; k++) {
        const x = pa.getX(k), z = pa.getZ(k);
        if (x < xmin - 30 || x > xmax + 30 || z < zmin - 30 || z > zmax + 30) continue;
        const q = nearest(x, z);
        if ((q.i === 0 || q.i === n - 1) && Math.abs(q.along) > 2) continue;
        if (q.off < lim && q.off > -30) { const s2 = lim - q.off; pa.setXYZ(k, x + N[q.i][0] * s2, pa.getY(k), z + N[q.i][1] * s2); pulled++; any = true; }
      }
      if (any) { pa.needsUpdate = true; mesh.geometry.computeBoundingSphere(); mesh.geometry.computeBoundingBox(); }
    }
    grp.userData.groundPulled = pulled;
  }

  // ---- 行道柳：临湖一侧路边石外 2.5 米，每 8 米一棵；citySide 时城一侧路肩上也一排（错开 4 米）----
  // 12-03 用户："两边的树太小了吧"——原来 3 米左右（按刚种一两年），改 7–9 米、大小不一（为画面放大，比 1915 年实际可能偏大 [推测]）
  {
    const VAR = 4, bark = new THREE.MeshStandardMaterial({ color: '#4a3f35', roughness: 0.95, userData: { vege: true } });
    const spots: { x: number; y: number; z: number; r: number; s: number }[] = [];
    for (let s = 4, k = 0; s < S[n - 1] - 2; s += 8, k++) {
      let i = 0; while (i < n - 1 && S[i + 1] < s) i++;
      const [x, z] = at(i, -hw - 2.5); const h0 = c.heightAt(x, z);
      if (h0 < 0.3 || d.road.noFlat?.some((q) => Math.hypot(x - q.x, z - q.z) < q.r)) continue;
      spots.push({ x, y: heightAt(x, z) - 0.05, z, r: k * 2.3, s: 0.7 + ((k * 37) % 10) * 0.022 }); // 柳树构件高 10 米：0.7–0.9 → 7–9 米
    }
    if (d.trees?.citySide) for (let s = 8, k = 0; s < S[n - 1] - 2; s += 8, k++) {
      let i = 0; while (i < n - 1 && S[i + 1] < s) i++;
      const [x, z] = at(i, hw + 2.5);
      if (c.inCanal?.(x, z) || d.road.noFlat?.some((q) => Math.hypot(x - q.x, z - q.z) < q.r)) continue;
      spots.push({ x, y: c.groundAt(x, z) + 0.04, z, r: k * 1.7 + 0.5, s: 0.7 + ((k * 53) % 10) * 0.022 });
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
  const roadYAt = (x: number, z: number) => Y[nearest(x, z).i];
  const offsetAt = (x: number, z: number) => nearest(x, z).off;
  return { group: grp, heightAt, roadYAt, offsetAt };
}

/**
 * 涌金闸（12-03 第二版，用户："这条河……注入西湖的地方建模不行啊"）：闸墩砌在路底下（路面就是墩顶），
 * 闸板在路的临湖一边、对着湖湾；两边各一道往湖里斜出去的翼墙。河水一直画到闸板（city-1915.json drawFrom）。
 */
export function createYongjinSluice(o: { gate: P2; dir: P2; through: number; canalWidth: number; canalWater: number; topY: number; stone: THREE.Material }): THREE.Group {
  const grp = new THREE.Group(); grp.name = '涌金闸';
  grp.position.set(o.gate[0], 0, o.gate[1]);
  grp.rotation.y = Math.atan2(o.dir[0], o.dir[1]); // 本地 +z 顺河往城里，x 横跨河；z = 0 是闸板（临湖面）
  const W = o.canalWidth, bot = -1.8, top = o.topY - 0.03;
  const box = (w: number, h: number, dd: number, x: number, y0: number, z: number, m: THREE.Material, name: string, ry = 0) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, dd), m); b.position.set(x, y0 + h / 2, z); b.rotation.y = ry; b.name = name; b.castShadow = true; b.receiveShadow = true; grp.add(b); return b;
  };
  // 闸墩：从闸板往城里穿过整条路
  for (const s of [-1, 1]) box(2.4, top - bot, o.through + 0.6, s * (W / 2 + 1.2), bot, o.through / 2 - 0.3, o.stone, '涌金闸闸墩');
  // 翼墙：从闸墩临湖面往外斜 35°，5 米长，顶比墩顶低 0.4
  for (const s of [-1, 1]) {
    const a = s * 0.6, L = 5, cx = s * (W / 2 + 2.4) + Math.sin(a) * L / 2, cz = -Math.cos(a) * L / 2;
    box(0.9, top - 0.4 - bot, L, cx, bot, cz, o.stone, '涌金闸翼墙', a);
  }
  // 闸槽里的木闸板（关着）：从水下到城里河面以上 0.4
  const wood = new THREE.MeshStandardMaterial({ color: '#3d3027', roughness: 0.95 });
  box(W + 0.3, o.canalWater + 0.4 - bot, 0.22, 0, bot, 0.6, wood, '涌金闸闸板');
  const seam = new THREE.MeshStandardMaterial({ color: '#2a211b', roughness: 1 });
  for (let k = 0; k < 6; k++) box(W + 0.32, 0.03, 0.24, 0, o.canalWater + 0.4 - 0.35 * (k + 1), 0.6, seam, '闸板缝');
  // 闸板上方、路面下的一道石梁（看着是闸槽顶）
  box(W, top - o.canalWater - 0.4, 0.8, 0, o.canalWater + 0.4, 0.6, o.stone, '涌金闸石梁');
  return grp;
}

/**
 * 涌金闸前的湖湾（12-03 用户："这里有很多锯齿状的，要修改 smooth"）：湖湾水边原来是地形 12.5 米格子和湖面相交的锯齿。
 * 按地形 0.15 米等高线（2 米网格 marching squares + Chaikin 平滑）画一条光滑岸线，砌条石驳岸（水下 1.5 米到岸面上 0.1），
 * 岸上铺 30 米岸带（地形材质、草地色），把锯齿盖住；驳岸两侧 12.5 米内的地形格点压到水下（不然格子斜面从水里冒出来）。
 * 路底下、路的城一侧不砌（路边已经是驳岸）。
 */
export function createYongjinBay(o: {
  box: [number, number, number, number]; heightAt: (x: number, z: number) => number; landAt: (x: number, z: number) => number;
  roadOffset: (x: number, z: number) => number; hw: number;
  terrainMesh: THREE.Mesh; meta: { x0: number; z0: number; cell: number; nx: number }; stone: THREE.Material;
}): THREE.Group {
  const grp = new THREE.Group(); grp.name = '涌金闸前湖湾驳岸';
  const [X0, X1, Z0, Z1] = o.box, G = 2, L = 0.15;
  const nx = Math.round((X1 - X0) / G), nz = Math.round((Z1 - Z0) / G);
  const f: number[] = []; for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) f.push(o.heightAt(X0 + i * G, Z0 + j * G) - L);
  const F = (i: number, j: number) => f[j * (nx + 1) + i];
  // marching squares：每格的线段
  const segs: [P2, P2][] = [];
  const lerp = (i0: number, j0: number, i1: number, j1: number): P2 => { const a = F(i0, j0), b = F(i1, j1), t = a / (a - b); return [X0 + (i0 + (i1 - i0) * t) * G, Z0 + (j0 + (j1 - j0) * t) * G]; };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const c0 = F(i, j) > 0 ? 1 : 0, c1 = F(i + 1, j) > 0 ? 2 : 0, c2 = F(i + 1, j + 1) > 0 ? 4 : 0, c3 = F(i, j + 1) > 0 ? 8 : 0, k = c0 | c1 | c2 | c3;
    if (k === 0 || k === 15) continue;
    const e = [lerp(i, j, i + 1, j), lerp(i + 1, j, i + 1, j + 1), lerp(i, j + 1, i + 1, j + 1), lerp(i, j, i, j + 1)]; // 下、右、上、左
    const T: Record<number, [number, number][]> = { 1: [[3, 0]], 2: [[0, 1]], 3: [[3, 1]], 4: [[1, 2]], 5: [[3, 0], [1, 2]], 6: [[0, 2]], 7: [[3, 2]], 8: [[2, 3]], 9: [[2, 0]], 10: [[0, 1], [2, 3]], 11: [[2, 1]], 12: [[1, 3]], 13: [[1, 0]], 14: [[0, 3]] };
    for (const [a, b] of T[k]) segs.push([e[a], e[b]]);
  }
  // 串成折线
  const key = (p: P2) => `${p[0].toFixed(3)},${p[1].toFixed(3)}`;
  const byKey = new Map<string, number[]>();
  segs.forEach((sg, si) => { for (const p of sg) { const k = key(p); (byKey.get(k) ?? byKey.set(k, []).get(k)!).push(si); } });
  const used = new Set<number>(), chains: P2[][] = [];
  for (let si = 0; si < segs.length; si++) {
    if (used.has(si)) continue;
    used.add(si); const ch: P2[] = [segs[si][0], segs[si][1]];
    for (const dir of [1, 0]) {
      for (;;) {
        const end = dir ? ch[ch.length - 1] : ch[0];
        const nb = (byKey.get(key(end)) ?? []).find((q) => !used.has(q)); if (nb === undefined) break;
        used.add(nb); const [a, b] = segs[nb]; const nxt = key(a) === key(end) ? b : a;
        if (dir) ch.push(nxt); else ch.unshift(nxt);
      }
    }
    if (ch.length > 15) chains.push(ch);
  }
  // Chaikin 平滑两遍，再按 2 米重新取点
  const chaikin = (p: P2[]) => { const o2: P2[] = [p[0]]; for (let i = 0; i < p.length - 1; i++) { const [a, b] = [p[i], p[i + 1]]; o2.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); } o2.push(p[p.length - 1]); return o2; };
  const resample = (p: P2[], step: number) => { const o2: P2[] = [p[0]]; let carry = 0; for (let i = 1; i < p.length; i++) { const [a, b] = [p[i - 1], p[i]]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); let t = step - carry; while (t <= l) { o2.push([a[0] + (b[0] - a[0]) * t / l, a[1] + (b[1] - a[1]) * t / l]); t += step; } carry = (carry + l) % step; } return o2; };
  const inner = (p: P2) => p[0] > X0 + 3 && p[0] < X1 - 3 && p[1] > Z0 + 3 && p[1] < Z1 - 3 && o.roadOffset(p[0], p[1]) < -o.hw - 0.8; // 框边和路上的不砌
  const runs: P2[][] = [];
  for (const ch of chains) {
    const sm = resample(chaikin(chaikin(ch)), 2);
    let cur: P2[] = [];
    for (const p of sm) { const prev = cur[cur.length - 1]; if (prev && Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 4) { if (cur.length > 2) runs.push(cur); cur = []; } if (inner(p)) cur.push(p); else { if (cur.length > 2) runs.push(cur); cur = []; } } // 相邻点超过 4 米 = 等高线在框边断开又接上，断开（不然一道墙斜着伸进湖里）
    if (cur.length > 2) runs.push(cur);
  }
  // 驳岸、岸带
  const wallPos: number[] = [], stripPos: number[] = [], stripCol: number[] = [], stripSplat: number[] = [];
  const tg = o.terrainMesh.geometry as THREE.BufferGeometry, tCol = tg.getAttribute('color') as THREE.BufferAttribute | undefined;
  const vIdx = (x: number, z: number) => Math.round((z - o.meta.z0) / o.meta.cell) * o.meta.nx + Math.round((x - o.meta.x0) / o.meta.cell);
  const landTop = (x: number, z: number) => Math.max(o.landAt(x, z), 0.35);
  const wallSegs: [P2, P2, P2][] = []; // a, b, 朝陆地的法向
  for (const run of runs) {
    // 陆地在哪一侧：整段一起投票（逐段判断会来回翻，岸带左右乱翻成一串放射线）
    let vote = 0;
    for (let i = 1; i < run.length; i++) { const a = run[i - 1], b = run[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, px = -(b[1] - a[1]) / l, pz = (b[0] - a[0]) / l, mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2; vote += o.heightAt(mx + px * 4, mz + pz * 4) - o.heightAt(mx - px * 4, mz - pz * 4); }
    const sgn = vote >= 0 ? 1 : -1;
    for (let i = 1; i < run.length; i++) {
      const a = run[i - 1], b = run[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const px = (-(b[1] - a[1]) / l) * sgn, pz = ((b[0] - a[0]) / l) * sgn; // 法向朝陆地
      wallSegs.push([a, b, [px, pz]]);
      const ta = landTop(a[0] + px * 1, a[1] + pz * 1) + 0.1, tb = landTop(b[0] + px * 1, b[1] + pz * 1) + 0.1;
      // 墙：厚 0.6，外皮在岸线上
      const q = [[a[0], -1.5, a[1]], [b[0], -1.5, b[1]], [b[0], tb, b[1]], [a[0], ta, a[1]]];
      for (const t of [0, 1, 2, 0, 2, 3]) wallPos.push(...q[t]);
      const qi = q.map(([x, y, z]) => [x + px * 0.6, y, z + pz * 0.6]); // 内皮（不太看得到，补上免得看穿）
      for (const t of [0, 2, 1, 0, 3, 2]) wallPos.push(...qi[t]);
      const qt = [[a[0], ta, a[1]], [b[0], tb, b[1]], [qi[2][0], tb, qi[2][2]], [qi[3][0], ta, qi[3][2]]]; // 压顶
      for (const t of [0, 2, 1, 0, 3, 2]) wallPos.push(...qt[t]);
    }
  }
  // 岸带：墙内 0.6 → 30 米。按每个点的平均法向往外推，相邻两段共用边线（逐段各推各的，弯道外侧会裂开一道道楔形缝）
  for (const run of runs) {
    const m = run.length;
    const nrm: P2[] = run.map((_, i) => { const a = run[Math.max(0, i - 1)], b = run[Math.min(m - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; });
    let vote = 0; for (let i = 0; i < m; i++) vote += o.heightAt(run[i][0] + nrm[i][0] * 4, run[i][1] + nrm[i][1] * 4) - o.heightAt(run[i][0] - nrm[i][0] * 4, run[i][1] - nrm[i][1] * 4);
    const sg = vote >= 0 ? 1 : -1;
    const W = [0.6, 2, 5, 10, 16, 22, 30];
    const P = (i: number, w: number) => { const x = run[i][0] + nrm[i][0] * sg * w, z = run[i][1] + nrm[i][1] * sg * w; return [x, w === 0.6 ? landTop(run[i][0] + nrm[i][0] * sg, run[i][1] + nrm[i][1] * sg) + 0.04 : landTop(x, z) + 0.04, z]; };
    for (let i = 1; i < m; i++) for (let k = 1; k < W.length; k++) {
      const pq = [P(i - 1, W[k - 1]), P(i, W[k - 1]), P(i, W[k]), P(i - 1, W[k])];
      const cx = (pq[0][0] + pq[2][0]) / 2, cz = (pq[0][2] + pq[2][2]) / 2;
      if (o.roadOffset(cx, cz) > -o.hw - 0.3 || o.heightAt(cx, cz) < L) continue; // 路上、对岸水上不铺
      const cy = (pq[1][2] - pq[0][2]) * (pq[2][0] - pq[0][0]) - (pq[1][0] - pq[0][0]) * (pq[2][2] - pq[0][2]);
      for (const t of (cy > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2])) {
        stripPos.push(...pq[t]);
        const k2 = vIdx(pq[t][0], pq[t][2]);
        if (tCol) stripCol.push(tCol.getX(k2), tCol.getY(k2), tCol.getZ(k2)); else stripCol.push(1, 1, 1);
        stripSplat.push(1, 0, 0, 0);
      }
    }
  }
  const mk = (pos: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g; };
  if (wallPos.length) {
    const g = mk(wallPos), pa = g.getAttribute('position'), uv = new Float32Array(pa.count * 2);
    for (let k = 0; k < pa.count; k++) { uv[k * 2] = (pa.getX(k) + pa.getZ(k)) / 4; uv[k * 2 + 1] = pa.getY(k) / 4; }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const wm = (o.stone as THREE.MeshStandardMaterial).clone(); wm.side = THREE.DoubleSide; // 两面画（三角形朝向按走向定，一侧会被剔除）
    const m = new THREE.Mesh(g, wm); m.name = '涌金闸前湖湾驳岸'; m.castShadow = true; m.receiveShadow = true; grp.add(m);
  }
  if (stripPos.length) {
    const g = mk(stripPos); g.setAttribute('color', new THREE.Float32BufferAttribute(stripCol, 3)); g.setAttribute('splat', new THREE.Float32BufferAttribute(stripSplat, 4));
    const nrm = g.getAttribute('normal'); for (let k = 0; k < nrm.count; k++) nrm.setXYZ(k, 0, 1, 0);
    const m = new THREE.Mesh(g, o.terrainMesh.material as THREE.Material); m.name = '涌金闸前湖湾岸带'; m.receiveShadow = true; grp.add(m);
  }
  // 地形格点：驳岸两侧 12.5 米内（陆地一侧）和岸线水一侧压到水下
  {
    const pa = tg.getAttribute('position') as THREE.BufferAttribute; let changed = 0;
    for (let k = 0; k < pa.count; k++) {
      const x = pa.getX(k), z = pa.getZ(k);
      if (x < X0 - 15 || x > X1 + 15 || z < Z0 - 15 || z > Z1 + 15) continue;
      if (o.roadOffset(x, z) > -o.hw - 0.5) continue; // 路底下、城一侧不动
      let bd = Infinity, bside = 0;
      for (const [a, b, nn] of wallSegs) {
        const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2));
        const ex = a[0] + dx * t - x, ez = a[1] + dz * t - z, dd = Math.hypot(ex, ez);
        if (dd < bd) { bd = dd; bside = -(ex * nn[0] + ez * nn[1]); }
      }
      if (bd < 13.5 && pa.getY(k) > -1.2) { pa.setY(k, -1.2); changed++; } // 驳岸两侧一格内压到水下
      else if (bd >= 13.5 && bd < 45 && bside > 0 && pa.getY(k) < 0.3) { pa.setY(k, 0.4); changed++; } // 陆地一侧的小洼（原来低于水面，露出一小块湖水）填平
    }
    if (changed) { pa.needsUpdate = true; tg.computeVertexNormals(); }
    grp.userData.terrainChanged = changed;
  }
  grp.userData.runs = runs.length; grp.userData.wallLen = wallSegs.length * 2;
  grp.userData.debug = { chains: chains.map((c) => [c.length, c[0].map(Math.round), c[c.length - 1].map(Math.round)]), runs: runs.map((r) => [r.length, r[0].map(Math.round), r[r.length - 1].map(Math.round)]) };
  return grp;
}
