import * as THREE from 'three';
import { pip } from '../geo/pip';
import { rng } from '../generators/rng';
import type { CityData } from './city';

/**
 * 简化的杭州城（2026-12-10 手机精简 3D 和加载 Part V 7.6）：手机精简版（?lite）不生成整座杭州城，湖东岸原来空着一片草地，
 * 像没做完。这里放一层很轻的城：城墙一圈，城里成片的白墙灰瓦房子，用最简单的方块，不要细节。远看像城就行，近看是方块。
 * 上限 20 MB。
 *
 * - 房子：一个单位房子（四面白墙 + 灰瓦两坡顶，顶点色分墙和瓦），全城共用这一个形状，用实例化，每栋只记位置、大小、朝向、深浅。
 *   按城的主轴（data/geo/city-1915.json extent.axis_bearing_deg）排成行列，每隔几行几列空一条巷子。
 *   避开：主街、河道（按各自宽度再留几米）、旗营旧址（1914 年营内建筑拆光）、西湖、陡坡和高处（吴山）、城墙脚、调用方给的地方（精简版留着的景点）。
 *   全城切成约 600 米一块，各块单独一个网格，镜头看不到的块不画。不投影（几万栋投影太费），受影。
 * - 城墙：1915 年立着的几段，沿墙线每段不超过 20 米摆一个长方块（高 8 米、宽 6 米），顺着地形，墙脚埋下去 1 米。
 * - 城门：1915 年在的旱门做城台（方块）+ 城楼（单位房子放大）。水门不做。
 * 数据同整座杭州城（city-1915.json），随机数固定种子，每次一样。
 */
export function createCityLite(d: CityData, o: {
  heightAt: (x: number, z: number) => number;
  inLake: (x: number, z: number) => boolean;
  /** 这里不放房子（精简版留着的景点） */
  avoid?: (x: number, z: number) => boolean;
}): THREE.Group {
  const grp = new THREE.Group(); grp.name = '简化的杭州城';
  const ring: [number, number][] = [];
  for (const w of d.wall) for (const p of w.pts) { const l = ring[ring.length - 1]; if (!l || Math.hypot(l[0] - p[0], l[1] - p[1]) > 0.5) ring.push(p); }
  const inRing = pip(ring);
  type Seg = [number, number, number, number, number]; // ax az bx bz 留空半宽
  const segs: Seg[] = [];
  const addLine = (pts: [number, number][], half: number) => { for (let i = 0; i + 1 < pts.length; i++) segs.push([pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], half]); };
  for (const s of d.streets ?? []) addLine(s.pts, (s.width ?? 4) / 2 + 4);
  for (const c of d.canals ?? []) addLine(c.pts, (c.width ?? 6) / 2 + 6);
  for (const r of d.qiying?.newmarket_roads ?? []) addLine(r.pts, (r.width ?? 6) / 2 + 3);
  addLine([...ring, ring[0]], 16); // 城墙脚
  const inQiying = d.qiying ? pip(d.qiying.polygon) : () => false;
  // 线段按 100 米分格（12-10 加载停顿：原来每栋房子和全城几千条线段逐条比，手机速度下这一步 1 秒）。
  // 每条线段放进它外扩“留空半宽 + 房子最大半径”以后碰到的格子，查的时候只看房子所在那一格，判断和逐条比完全一样
  const GC = 100, R_MAX = 8, grid = new Map<string, Seg[]>();
  for (const sg of segs) {
    const [ax, az, bx, bz, h] = sg, pad = h + R_MAX;
    for (let gx = Math.floor((Math.min(ax, bx) - pad) / GC); gx <= Math.floor((Math.max(ax, bx) + pad) / GC); gx++)
      for (let gz = Math.floor((Math.min(az, bz) - pad) / GC); gz <= Math.floor((Math.max(az, bz) + pad) / GC); gz++) {
        const k = gx + ',' + gz; let l = grid.get(k); if (!l) grid.set(k, (l = [])); l.push(sg);
      }
  }
  const blocked = (x: number, z: number, r: number) => {
    if (r > R_MAX) throw new Error('cityLite: 房子半径超过分格外扩');
    for (const [ax, az, bx, bz, h] of grid.get(Math.floor(x / GC) + ',' + Math.floor(z / GC)) ?? []) {
      const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
      if (Math.hypot(x - ax - t * dx, z - az - t * dz) < h + r) return true;
    }
    return false;
  };

  // ---- 单位房子：x、z 在 ±0.5，墙高 0→1，屋脊沿 x，顶高 1→1.45，瓦檐出挑 ----
  const houseGeo = (() => {
    const P: number[] = [], C: number[] = [];
    const wallC = new THREE.Color('#c9c3b4'), roofC = new THREE.Color('#38393c'), gableC = new THREE.Color('#bdb6a6');
    const quad = (a: number[], b: number[], c: number[], e: number[], col: THREE.Color) => { for (const v of [a, b, c, a, c, e]) { P.push(...v); C.push(col.r, col.g, col.b); } };
    const tri = (a: number[], b: number[], c: number[], col: THREE.Color) => { for (const v of [a, b, c]) { P.push(...v); C.push(col.r, col.g, col.b); } };
    const h = 0.5;
    quad([-h, 0, h], [h, 0, h], [h, 1, h], [-h, 1, h], wallC); // 南
    quad([h, 0, -h], [-h, 0, -h], [-h, 1, -h], [h, 1, -h], wallC); // 北
    quad([h, 0, h], [h, 0, -h], [h, 1, -h], [h, 1, h], wallC); // 东
    quad([-h, 0, -h], [-h, 0, h], [-h, 1, h], [-h, 1, -h], wallC); // 西
    tri([h, 1, h], [h, 1, -h], [h, 1.45, 0], gableC); // 山墙
    tri([-h, 1, -h], [-h, 1, h], [-h, 1.45, 0], gableC);
    const ox = 0.54, oz = 0.58, ey = 0.96; // 檐口出挑、略低于墙顶
    quad([-ox, ey, oz], [ox, ey, oz], [ox, 1.47, 0], [-ox, 1.47, 0], roofC);
    quad([ox, ey, -oz], [-ox, ey, -oz], [-ox, 1.47, 0], [ox, 1.47, 0], roofC);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    g.computeVertexNormals();
    return g;
  })();
  const houseMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, userData: { envScale: 0.3 } }); // 天光压低，瓦不泛蓝

  // ---- 房子摆位：按主轴排行列 ----
  const R = rng(19150415);
  const th = ((d.extent?.axis_bearing_deg ?? 0) * Math.PI) / 180;
  const ux = Math.sin(th), uz = -Math.cos(th); // 主轴（偏北偏东）
  const vx = -uz, vz = ux; // 横向
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of ring) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2, ext = Math.hypot(maxX - minX, maxZ - minZ) / 2 + 50;
  const CU = 14, CV = 13, LANE_U = 7, LANE_V = 6; // 一格（沿主轴、横向），每几格一条巷
  const TILE = 600;
  const tiles = new Map<string, { m: THREE.Matrix4[]; c: THREE.Color[] }>();
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), scl = new THREE.Vector3();
  const slopeOK = (x: number, z: number, y: number) => Math.max(Math.abs(o.heightAt(x + 8, z) - y), Math.abs(o.heightAt(x - 8, z) - y), Math.abs(o.heightAt(x, z + 8) - y), Math.abs(o.heightAt(x, z - 8) - y)) < 2.5;
  let n = 0;
  for (let i = -Math.ceil(ext / CU); i <= Math.ceil(ext / CU); i++) {
    if (((i % LANE_U) + LANE_U) % LANE_U === 0) continue;
    for (let j = -Math.ceil(ext / CV); j <= Math.ceil(ext / CV); j++) {
      if (((j % LANE_V) + LANE_V) % LANE_V === 0) continue;
      const r1 = R(), r2 = R(), r3 = R(), r4 = R(), r5 = R(), r6 = R();
      if (r1 < 0.06) continue; // 空地、院子
      const x = cx + ux * i * CU + vx * j * CV + (r2 - 0.5) * 2, z = cz + uz * i * CU + vz * j * CV + (r3 - 0.5) * 2;
      if (!inRing(x, z) || inQiying(x, z) || o.inLake(x, z) || o.avoid?.(x, z)) continue;
      const w = 11.5 + r4 * 3, dd = 10 + r5 * 2.5, hh = 3.4 + r6 * 2.6; // 面阔、进深、墙高
      if (blocked(x, z, Math.max(w, dd) / 2)) continue;
      const y = o.heightAt(x, z);
      if (!(y < 22) || !slopeOK(x, z, y)) continue; // 吴山等高处、陡坡不放
      const rot = (r2 < 0.5 ? 0 : Math.PI / 2) * (r3 < 0.7 ? 1 : 0); // 多数屋脊沿横向（坐北朝南），少数转 90 度
      q.setFromAxisAngle(up, -th + rot + Math.PI / 2);
      m4.compose(pos.set(x, y - 0.3, z), q, scl.set(w, hh, dd));
      const k = `${Math.floor(x / TILE)},${Math.floor(z / TILE)}`;
      let t = tiles.get(k); if (!t) tiles.set(k, (t = { m: [], c: [] }));
      t.m.push(m4.clone());
      const s = 0.8 + R() * 0.2; t.c.push(new THREE.Color(s, s, s * 0.99));
      n++;
    }
  }
  for (const [k, t] of tiles) {
    const im = new THREE.InstancedMesh(houseGeo, houseMat, t.m.length);
    t.m.forEach((m, i) => { im.setMatrixAt(i, m); im.setColorAt(i, t.c[i]); });
    im.name = `简化的城·房子 ${k}`; im.userData.noCastShadow = true; im.castShadow = false; im.receiveShadow = true;
    im.computeBoundingSphere(); im.computeBoundingBox();
    grp.add(im);
  }

  // ---- 城墙、城门 ----
  const wallMat = new THREE.MeshStandardMaterial({ color: '#83817a', roughness: 0.95, metalness: 0, userData: { envScale: 0.35 } });
  const box = new THREE.BoxGeometry(1, 1, 1); box.translate(0, 0.5, 0);
  const wm: THREE.Matrix4[] = [];
  for (const w of d.wall) {
    if (!w.standing) continue;
    for (let i = 0; i + 1 < w.pts.length; i++) {
      const [ax, az] = w.pts[i], [bx, bz] = w.pts[i + 1], L = Math.hypot(bx - ax, bz - az); if (L < 1) continue;
      const k = Math.ceil(L / 20), ang = Math.atan2(bz - az, bx - ax);
      q.setFromAxisAngle(up, -ang);
      for (let s = 0; s < k; s++) {
        const t0 = s / k, t1 = (s + 1) / k, mx = ax + (bx - ax) * (t0 + t1) / 2, mz = az + (bz - az) * (t0 + t1) / 2;
        const y = Math.min(o.heightAt(ax + (bx - ax) * t0, az + (bz - az) * t0), o.heightAt(mx, mz), o.heightAt(ax + (bx - ax) * t1, az + (bz - az) * t1));
        wm.push(new THREE.Matrix4().compose(new THREE.Vector3(mx, y - 1, mz), q, new THREE.Vector3(L / k + 0.6, 9, 6)));
      }
    }
  }
  // 城门：找最近的墙段定朝向
  const towerM: THREE.Matrix4[] = [];
  for (const g of d.gates) {
    if (g.kind !== '旱门' || !g.exists_1915) continue;
    let best = Infinity, ang = 0;
    for (let i = 0; i + 1 < ring.length; i++) { const [ax, az] = ring[i], [bx, bz] = ring[i + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((g.x - ax) * dx + (g.z - az) * dz) / L2)), dist = Math.hypot(g.x - ax - t * dx, g.z - az - t * dz); if (dist < best) { best = dist; ang = Math.atan2(dz, dx); } }
    q.setFromAxisAngle(up, -ang);
    const y = o.heightAt(g.x, g.z);
    wm.push(new THREE.Matrix4().compose(new THREE.Vector3(g.x, y - 1, g.z), q, new THREE.Vector3(26, 11.5, 14))); // 城台
    towerM.push(new THREE.Matrix4().compose(new THREE.Vector3(g.x, y + 10.5, g.z), q, new THREE.Vector3(18, 5.5, 10))); // 城楼
  }
  const wallIM = new THREE.InstancedMesh(box, wallMat, wm.length);
  wm.forEach((m, i) => wallIM.setMatrixAt(i, m));
  wallIM.name = '简化的城·城墙'; wallIM.userData.noCastShadow = true; wallIM.castShadow = false; wallIM.receiveShadow = true;
  wallIM.computeBoundingSphere(); wallIM.computeBoundingBox();
  grp.add(wallIM);
  if (towerM.length) {
    const tw = new THREE.InstancedMesh(houseGeo, houseMat, towerM.length);
    towerM.forEach((m, i) => tw.setMatrixAt(i, m));
    tw.name = '简化的城·城楼'; tw.userData.noCastShadow = true; tw.castShadow = false; tw.receiveShadow = true;
    tw.computeBoundingSphere(); tw.computeBoundingBox();
    grp.add(tw);
  }
  grp.userData.stat = { 房子: n, 块: tiles.size, 城墙段: wm.length, 城楼: towerM.length };
  return grp;
}

/**
 * 城里的地面改成灰土（泥为主、略压暗），盖掉房子之间的绿草。改的是主地形的混合权重（草、林、石、泥）和顶点色，不加网格、不占内存。
 * 城墙圈里、不在湖里、不在 avoid 里的地形格点才改。旗营旧址也改（1914 年拆光，是空场）。返回改了几个格点
 */
/** undo：传进来就记下改过的格点原来的值，生成整座城之前用 restoreCityGround 逐位还原（12-11 电脑上杭州城等用户去了再生成） */
export type CityGroundUndo = { k: number[]; s: number[]; c: number[] };
export function restoreCityGround(geo: THREE.BufferGeometry, u: CityGroundUndo) {
  const ca = geo.getAttribute('color') as THREE.BufferAttribute, sa = geo.getAttribute('splat') as THREE.BufferAttribute;
  u.k.forEach((k, i) => { sa.setXYZW(k, u.s[4 * i], u.s[4 * i + 1], u.s[4 * i + 2], u.s[4 * i + 3]); ca.setXYZ(k, u.c[3 * i], u.c[3 * i + 1], u.c[3 * i + 2]); });
  sa.needsUpdate = true; ca.needsUpdate = true;
}
export function paintCityGround(d: CityData, geo: THREE.BufferGeometry, o: { inLake: (x: number, z: number) => boolean; avoid?: (x: number, z: number) => boolean; undo?: CityGroundUndo }): number {
  const ring: [number, number][] = [];
  for (const w of d.wall) for (const p of w.pts) { const l = ring[ring.length - 1]; if (!l || Math.hypot(l[0] - p[0], l[1] - p[1]) > 0.5) ring.push(p); }
  const inRing = pip(ring);
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of ring) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
  const pa = geo.getAttribute('position') as THREE.BufferAttribute, ca = geo.getAttribute('color') as THREE.BufferAttribute, sa = geo.getAttribute('splat') as THREE.BufferAttribute;
  let n = 0;
  for (let k = 0; k < pa.count; k++) {
    const x = pa.getX(k), z = pa.getZ(k);
    if (x < minX || x > maxX || z < minZ || z > maxZ || !inRing(x, z) || o.inLake(x, z) || o.avoid?.(x, z)) continue;
    if (sa.getZ(k) > 0.3) continue; // 陡处露岩（吴山）照旧
    if (o.undo) { o.undo.k.push(k); o.undo.s.push(sa.getX(k), sa.getY(k), sa.getZ(k), sa.getW(k)); o.undo.c.push(ca.getX(k), ca.getY(k), ca.getZ(k)); }
    sa.setXYZW(k, 0.12, 0, 0.18, 0.7);
    ca.setXYZ(k, ca.getX(k) * 0.9, ca.getY(k) * 0.9, ca.getZ(k) * 0.9);
    n++;
  }
  sa.needsUpdate = true; ca.needsUpdate = true;
  return n;
}
