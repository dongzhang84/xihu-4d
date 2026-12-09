import * as THREE from 'three';
import { recomputeTerrainNormals } from '../scene/terrainNormals';
import { createZhanggongci, zgGround, zgToW, zgToL, ZG_REGION, ZG_BANK } from './zhanggongci';

/**
 * 张公祠（今望湖楼址，约 1915）进主地图（2026-12-05，用户审过 design/zhanggongci.html 设计稿 1："可以了。3D main先打地基"）。
 * 地面：这一带 DEM 被树冠顶高（北山路面都 6.5 米），用户选"压低成照片的样子"——园子、祠堂、志水堂到石函路整片湖面上 1 米平地，
 * 再往外 30 米平滑接回（zgGround，和设计页同一套）。做法同抱青别墅（baoqingPlace.ts）：范围里铺一块 1 米一格的局部地面，材质用主地形的；
 * 范围里的主地形顶点压到局部地面下面，边上一圈不动。方池挖到湖面以下，水就是西湖那一面。
 * 第一步只打地基（opt.foundation）。景点墙里的随机树缩成 0，其余跟着地面上下挪。
 */
export function placeZhanggongci(terrain: { mesh: THREE.Mesh; meta: { nx: number; x0: number; z0: number; cell: number } }, vegGroups: THREE.Object3D[], opt: { foundation?: boolean } = {}): THREE.Group {
  const grp = placeZhanggongciGround(terrain, vegGroups, opt);
  grp.add((grp.userData.buildings as () => THREE.Group)());
  return grp;
}

/**
 * 只做张公祠的地面（2026-12-08 普通电脑优化 Part VI 第 9 节，第三方意见 C）：削北岸、铺局部地面、挪随机树、压主地形，断桥碑亭按它落地。
 * 房子、墙、树、太湖石、船（createZhanggongci）不做，放在 userData.buildings() 里，开场以后在后台再调。
 * 房子按“削岸以后、压主地形以前”的地面放（demS 读主地形）：这里先把那一片主地形的高抄一份，后来再调也按抄下的算，
 * 中间别的景点（昭庆寺等）再改主地形也不影响，和原来接着调结果逐位相同。
 */
export function placeZhanggongciGround(terrain: { mesh: THREE.Mesh; meta: { nx: number; x0: number; z0: number; cell: number } }, vegGroups: THREE.Object3D[], opt: { foundation?: boolean } = {}): THREE.Group {
  const mt = terrain.meta, geo = terrain.mesh.geometry as THREE.BufferGeometry;
  const pa = geo.getAttribute('position') as THREE.BufferAttribute, col = geo.getAttribute('color') as THREE.BufferAttribute, spl = geo.getAttribute('splat') as THREE.BufferAttribute;
  const sample = (x: number, z: number, attr: THREE.BufferAttribute, c: number) => {
    const fi = (x - mt.x0) / mt.cell, fj = (z - mt.z0) / mt.cell, i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
    const at = (ii: number, jj: number) => attr.getComponent(jj * mt.nx + ii, c);
    return at(i, j) * (1 - a) * (1 - b) + at(i + 1, j) * a * (1 - b) + at(i, j + 1) * (1 - a) * b + at(i + 1, j + 1) * a * b;
  };
  const dem = (x: number, z: number) => sample(x, z, pa, 1);
  const sm0 = THREE.MathUtils.smoothstep;
  // 12-05 用户："这里岸也不长，从断桥的亭子到护城河，都给我压低海拔到张公祠的海拔……后面的斜坡也太突兀，要缓缓地倾斜"：
  // DEM 沿北岸是一道 4–13 米的假土埂（树冠没扣干净），埂后城外平地本来就只有 0.8 米。断桥碑亭（49, −51）以东到西护城河口（551, −201）这一条湖岸，
  // 削到不高于张公祠园子（1 米），往北到 zN(x)；西头（碑亭往西）60 米、北边 70 米、东头 30 米缓缓接回原地形。碑亭脚下原来 1.6 米，削到 1 米，台基往下本来埋到 −1.5，不悬空。
  const SHORE = { x0: 55, x1: 545, Z: [[60, -300], [170, -300], [200, -245], [330, -245], [370, -290], [560, -290]] as [number, number][] };
  const zN = (x: number) => { const Z = SHORE.Z; if (x <= Z[0][0]) return Z[0][1]; for (let k = 0; k + 1 < Z.length; k++) if (x <= Z[k + 1][0]) return Z[k][1] + ((Z[k + 1][1] - Z[k][1]) * (x - Z[k][0])) / (Z[k + 1][0] - Z[k][0]); return Z[Z.length - 1][1]; };
  // 昭庆寺（原点 250, −300，往北 200 米，左右各 50 米；门前青莲池到 −272）一带不削、不铺局部地面（12-05 晚用户："昭庆寺的地面和寺庙前的路呢？怎么都不见了？"）：
  // 原来削岸范围往北到 −370，局部地面盖住昭庆寺前半、主地形被压低，昭庆寺按压低后的地面放，地面和门前的路沉到这块地面下面
  const ZQX = { x0: 188, x1: 312, z1: -236 }, zqD = (x: number, z: number) => Math.hypot(Math.max(ZQX.x0 - x, 0, x - ZQX.x1), Math.max(z - ZQX.z1, 0)); // 到昭庆寺保留框的距离（框里 0）
  const shoreW = (x: number, z: number) => (1 - sm0(SHORE.x0 - x, 0, 60)) * (1 - sm0(x - SHORE.x1, 0, 30)) * (1 - sm0(zN(x) - z, 0, 70)) * sm0(zqD(x, z), 0, 25);
  const demS = (x: number, z: number) => { const h = dem(x, z), w = shoreW(x, z); return w > 0 ? h + (Math.min(h, 1.0) - h) * w : h; };
  const G0 = zgGround(demS);

  // 范围：ZG_REGION 的外接框，对齐主地形格线，外加 1 格
  let X0 = 1e9, X1 = -1e9, Z0 = 1e9, Z1 = -1e9;
  for (const u of [ZG_REGION.u0, ZG_REGION.u1]) for (const v of [ZG_REGION.v0, ZG_REGION.v1]) { const [x, z] = zgToW(u, v); X0 = Math.min(X0, x); X1 = Math.max(X1, x); Z0 = Math.min(Z0, z); Z1 = Math.max(Z1, z); }
  X0 = Math.min(X0, SHORE.x0 - 60); X1 = Math.max(X1, SHORE.x1 + 30); Z0 = Math.min(Z0, -300 - 70); Z1 = Math.max(Z1, -20); // 加上整条北岸（湖里那边到 −20 已经全是水）
  const i0 = Math.floor((X0 - mt.x0) / mt.cell) - 1, i1 = Math.ceil((X1 - mt.x0) / mt.cell) + 1, j0 = Math.floor((Z0 - mt.z0) / mt.cell) - 1, j1 = Math.ceil((Z1 - mt.z0) / mt.cell) + 1;
  X0 = mt.x0 + i0 * mt.cell; X1 = mt.x0 + i1 * mt.cell; Z0 = mt.z0 + j0 * mt.cell; Z1 = mt.z0 + j1 * mt.cell;
  const S = 1.0, NX = Math.round((X1 - X0) / S), NZ = Math.round((Z1 - Z0) / S);
  const sm = THREE.MathUtils.smoothstep;
  const ground = (x: number, z: number) => { const w = sm(Math.min(x - X0, X1 - x, z - Z0, Z1 - z), 0, 6); const n = dem(x, z); return n + (G0(x, z) - n) * w; }; // 四边 6 米保险

  // 主地形格子：中心在昭庆寺保留框里（外放 6 米）的不铺局部地面、不压主地形
  const cellOn = (ci: number, cj: number) => { const cx = X0 + (ci + 0.5) * mt.cell, cz = Z0 + (cj + 0.5) * mt.cell; return zqD(cx, cz) > 6; };
  const grp = new THREE.Group(); grp.name = '张公祠（主地图）';
  // 主地图用：断桥碑亭按削低后的地面重新落地。取局部地面格点的高（双线性）：不能直接用 ground()——它读主地形，放完以后主地形已经压到局部地面下面，取回来是 −2.8（12-06 碑亭第一次就这样埋进土里）
  grp.userData.groundAt = (x: number, z: number) => {
    const fi = Math.max(0, Math.min(NX - 1e-6, (x - X0) / S)), fj = Math.max(0, Math.min(NZ - 1e-6, (z - Z0) / S)), i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
    const y = (ii: number, jj: number) => pos[3 * (jj * (NX + 1) + ii) + 1];
    return y(i, j) * (1 - a) * (1 - b) + y(i + 1, j) * a * (1 - b) + y(i, j + 1) * (1 - a) * b + y(i + 1, j + 1) * a * b;
  };
  const n = (NX + 1) * (NZ + 1), pos = new Float32Array(n * 3);
  {
    const cc = new Float32Array(n * 3), ss = new Float32Array(n * 4);
    for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
      const k = j * (NX + 1) + i; let x = X0 + i * S, z = Z0 + j * S, y = ground(x, z);
      { // 驳岸线两边半米内的格点吸到线上（岸上一侧取园地高、湖里一侧取湖底），高低交界顺着驳岸走直线；原来是正南北方格切斜线，一排锯齿（12-05 晚用户截图）
        const [u, v] = zgToL(x, z);
        if (u > ZG_BANK.u0 && u < ZG_BANK.u1 && Math.abs(v - ZG_BANK.v) < 1.5 * S) /* 两边各 1.5 米：跨线的三角形两头都在线上，只剩一刀竖直的，藏在驳岸立面后面 */ { const lake = v < ZG_BANK.v; [x, z] = zgToW(u, ZG_BANK.v + (lake ? -0.01 : 0.01)); y = lake ? Math.min(y, -1.3) : ground(...zgToW(u, ZG_BANK.v + 0.3)); }
      }
      pos.set([x, y, z], 3 * k);
      for (let c = 0; c < 3; c++) cc[3 * k + c] = sample(x, z, col, c);
      const s0 = [0, 1, 2, 3].map((c) => sample(x, z, spl, c)), w = sm(Math.abs(dem(x, z) - y), 0.3, 1.2); // 改过的地方：低处泥、高处草（同抱青别墅）
      const mud = 1 - sm(y, 0.4, 1.1), s1 = [Math.max(0, 1 - mud), 0, 0, mud];
      for (let c = 0; c < 4; c++) ss[4 * k + c] = s0[c] * (1 - w) + s1[c] * w;
    }
    const idx = new Uint32Array(NX * NZ * 6); let t = 0;
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { if (!cellOn(Math.floor((i * S) / mt.cell), Math.floor((j * S) / mt.cell))) continue; const a = j * (NX + 1) + i, b = a + 1, d = a + NX + 1, e = d + 1; idx[t++] = a; idx[t++] = d; idx[t++] = b; idx[t++] = b; idx[t++] = d; idx[t++] = e; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(cc, 3)); g.setAttribute('splat', new THREE.BufferAttribute(ss, 4));
    g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals();
    { // 没改过高度的地方法线照抄主地形（四边接缝明暗一致）
      const gn = g.getAttribute('normal') as THREE.BufferAttribute, mn = geo.getAttribute('normal') as THREE.BufferAttribute, v3 = new THREE.Vector3(), v4 = new THREE.Vector3();
      for (let k = 0; k < gn.count; k++) {
        const x = pos[3 * k], z = pos[3 * k + 2], w = sm(Math.abs(pos[3 * k + 1] - dem(x, z)), 0.02, 0.4);
        v3.set(sample(x, z, mn, 0), sample(x, z, mn, 1), sample(x, z, mn, 2)).normalize().multiplyScalar(1 - w).add(v4.set(gn.getX(k), gn.getY(k), gn.getZ(k)).multiplyScalar(w)).normalize();
        gn.setXYZ(k, v3.x, v3.y, v3.z);
      }
    }
    const land = new THREE.Mesh(g, terrain.mesh.material); land.name = '张公祠局部地面（1 米）'; land.receiveShadow = true; grp.add(land);
  }
  { // 房子以后再做：主地形这一片（外加 8 格）的高先抄下来，demS 按抄下的读；范围外读当时的主地形（正常用不到）
    const si0 = i0 - 8, si1 = i1 + 8, sj0 = j0 - 8, sj1 = j1 + 8, sw = si1 - si0 + 1, snap = new Float32Array(sw * (sj1 - sj0 + 1));
    for (let j = sj0; j <= sj1; j++) for (let i = si0; i <= si1; i++) snap[(j - sj0) * sw + i - si0] = pa.getY(j * mt.nx + i);
    let outside = 0;
    const demSnap = (x: number, z: number) => {
      const fi = (x - mt.x0) / mt.cell, fj = (z - mt.z0) / mt.cell, i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
      if (i < si0 || i + 1 > si1 || j < sj0 || j + 1 > sj1) { outside++; return dem(x, z); }
      const at = (ii: number, jj: number) => snap[(jj - sj0) * sw + ii - si0];
      return at(i, j) * (1 - a) * (1 - b) + at(i + 1, j) * a * (1 - b) + at(i, j + 1) * (1 - a) * b + at(i + 1, j + 1) * a * b;
    };
    const demSS = (x: number, z: number) => { const h = demSnap(x, z), w = shoreW(x, z); return w > 0 ? h + (Math.min(h, 1.0) - h) * w : h; };
    grp.userData.buildings = () => { const b = createZhanggongci(demSS, undefined, opt); if (outside) console.warn('[张公祠] 房子取地面超出抄下的范围', outside, '次'); return b; };
  }

  // 随机树：外墙里（志水堂到祠堂，湖边到北墙）缩成 0；其余范围里跟着地面上下挪（压地形以前算）
  {
    const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), p = new THREE.Vector3(), todo: [THREE.InstancedMesh, number, THREE.Matrix4][] = [];
    for (const vg of vegGroups) vg.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m4); p.setFromMatrixPosition(m4);
        if (p.x <= X0 || p.x >= X1 || p.z <= Z0 || p.z >= Z1) continue;
        const [u, v] = zgToL(p.x, p.z);
        if (u > -76 && u < 40 && v > -1 && v < 66) { todo.push([o, i, zero]); continue; } // 园墙里、湖边小路（北墙 v 约 47–57）
        const dy = ground(p.x, p.z) - dem(p.x, p.z);
        if (Math.abs(dy) > 0.02) { const m = m4.clone(); m.elements[13] += dy; todo.push([o, i, m]); }
      }
    });
    for (const [o, i, m] of todo) { o.setMatrixAt(i, m); o.instanceMatrix.needsUpdate = true; }
    for (const vg of vegGroups) vg.traverse((o) => { if (o instanceof THREE.InstancedMesh) o.computeBoundingSphere(); });
  }
  // 主地形：范围里面的顶点压到四周一格里局部地面最低处再往下 0.3 米
  const C = mt.cell, R = Math.round(C / S);
  for (let j = j0 + 1; j < j1; j++) for (let i = i0 + 1; i < i1; i++) {
    if (!(cellOn(i - i0 - 1, j - j0 - 1) && cellOn(i - i0, j - j0 - 1) && cellOn(i - i0 - 1, j - j0) && cellOn(i - i0, j - j0))) continue; // 四周格子都铺了才压
    const ci = (i - i0) * R, cj = (j - j0) * R; let lo = Infinity;
    for (let b = Math.max(0, cj - R); b <= Math.min(NZ, cj + R); b++) for (let a = Math.max(0, ci - R); a <= Math.min(NX, ci + R); a++) lo = Math.min(lo, pos[3 * (b * (NX + 1) + a) + 1]);
    const k = j * mt.nx + i; pa.setY(k, Math.min(pa.getY(k), lo - 0.3));
  }
  pa.needsUpdate = true; recomputeTerrainNormals(geo);
  return grp;
}
