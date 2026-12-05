import * as THREE from 'three';
import { pebbleTexture } from '../generators/paving';
import { pathTexture } from './jingciTemple';
import { stoneSlabTexture } from './siteKit';
import { TG_PATH } from './taoguang';

/**
 * 灵隐寺前路 → 韬光径的接路（2026-12-05，用户："灵隐的那条路和韬光寺上山的路是否可以衔接起来……在衔接上的地方渐渐地从灵隐的路变成韬光的路，渐变"）。
 * 线位：OSM way 51714161“韬光寺路”下半截（模型里的韬光径只做了 (−5127, 1952) 往上那段），从灵隐寺前路西头起，顺着路的方向出去再沿 OSM 上山，
 * 接到韬光径第一级石阶前。约 300 米、升 28 米（坡 1:10，不用台阶，一条贴地的路面）。
 * 渐变：开头是灵隐的样子（中间条石 2.6 米 + 两边卵石各 0.9 米，宽 4.4，石色 #c4beb2），中段 25%–60% 逐渐变成韬光的样子
 * （整条条石 1.7 米，石板贴图 #c9c6bf）：中间路面按顶点上的 blend 在两张贴图之间混色，同时变窄；两边卵石带收窄到 0 消失。
 * 高度：灵隐局部地面框里取它的地面（userData.ground），框外取主地形（双线性和三角面两种插值取高的，路面不陷进任何一种），路面高出 6 厘米、卵石 7.5 厘米（同灵隐寺前路）；
 * 最后几米降到地面上 2 厘米，碰到韬光径第一级踢面（那级比地面高 5 厘米），看上去是上了一级石阶。
 */
type Terrain = { mesh: THREE.Mesh; meta: { nx: number; x0: number; z0: number; cell: number } };

/** 线位（世界坐标），起点 = 灵隐寺前路西头（lingyin.json road 末点换到世界），终点 = 韬光径第一点 */
function routeFrom(lyEnd: [number, number], lyDir: [number, number]): [number, number][] {
  const osm: [number, number][] = [[-4964.0, 2129.3], [-4990.5, 2106.3], [-5035.0, 2073.3], [-5052.4, 2054.4], [-5059.8, 2032.0], [-5063.6, 2016.0], [-5076.2, 1979.8], [-5095.4, 1984.8], [-5109.2, 1981.2], [-5119.9, 1973.4], [-5122.9, 1966.8], [-5125.5, 1957.8]];
  const [tx, tz] = TG_PATH[0], [nx, nz] = TG_PATH[1], tl = Math.hypot(nx - tx, nz - tz), td = [(nx - tx) / tl, (nz - tz) / tl];
  const pts: [number, number][] = [[lyEnd[0] + lyDir[0] * 0.02, lyEnd[1] + lyDir[1] * 0.02], [lyEnd[0] + lyDir[0] * 12, lyEnd[1] + lyDir[1] * 12], ...osm, [tx - td[0] * 5, tz - td[1] * 5], [tx, tz]];
  // Chaikin 割角：拐角变圆，头尾两段方向不变（接灵隐寺前路、接韬光径都顺）
  let p = pts;
  for (let it = 0; it < 4; it++) {
    const q: [number, number][] = [p[0]];
    for (let i = 0; i < p.length - 1; i++) { const [a, b] = [p[i], p[i + 1]]; if (i > 0) q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]); if (i < p.length - 2) q.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); }
    q.push(p[p.length - 1]); p = q;
  }
  // 按 1 米重采样
  const out: [number, number][] = [p[0]];
  for (let i = 0; i + 1 < p.length; i++) { const [a, b] = [p[i], p[i + 1]], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]))); for (let k = 1; k <= n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); }
  return out;
}

/** 两张贴图按顶点 blend 混色的材质：0 = 灵隐寺前路的条石，1 = 韬光径的石板 */
function blendMaterial(): THREE.MeshStandardMaterial {
  const A = pathTexture(), B = stoneSlabTexture(13);
  for (const t of [A, B]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; }
  const m = new THREE.MeshStandardMaterial({ map: A, roughness: 0.94, side: THREE.DoubleSide }); // 贴图按米（同韬光径石阶、灵隐寺前路）；天光设置同灵隐寺前路，起头接上不变色
  const colA = new THREE.Color('#c4beb2'), colB = new THREE.Color('#c9c6bf');
  m.onBeforeCompile = (sh) => {
    sh.uniforms.mapB = { value: B }; sh.uniforms.colA = { value: colA }; sh.uniforms.colB = { value: colB };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float blend;\nvarying float vBlend;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvBlend = blend;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D mapB;\nuniform vec3 colA;\nuniform vec3 colB;\nvarying float vBlend;')
      .replace('#include <map_fragment>', '#ifdef USE_MAP\n  vec4 tA = texture2D( map, vMapUv ) * vec4( colA, 1.0 );\n  vec4 tB = texture2D( mapB, vMapUv ) * vec4( colB, 1.0 );\n  diffuseColor *= mix( tA, tB, smoothstep( 0.0, 1.0, vBlend ) );\n#endif');
  };
  m.customProgramCacheKey = () => 'lyTgBlend';
  return m;
}

export function placeLyTgPath(terrain: Terrain, dem0: Float32Array, ly: { patch: THREE.Mesh; box: { X0: number; X1: number; Z0: number; Z1: number } } | null, lyEnd: [number, number], lyDir: [number, number], vegGroups: THREE.Object3D[]): THREE.Group {
  const mt = terrain.meta, C = mt.cell, nx = mt.nx, pa = (terrain.mesh.geometry as THREE.BufferGeometry).getAttribute('position') as THREE.BufferAttribute;
  // 主地形高度：双线性、三角面（索引 a,d,b / b,d,e：对角线 b–d）两种取高的
  const H = (x: number, z: number, src: (k: number) => number) => {
    const fi = (x - mt.x0) / C, fj = (z - mt.z0) / C, i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j, k = j * nx + i;
    const a = src(k), b = src(k + 1), d = src(k + nx), e = src(k + nx + 1);
    const bil = a * (1 - u) * (1 - v) + b * u * (1 - v) + d * (1 - u) * v + e * u * v;
    const tri = u + v <= 1 ? a + (b - a) * u + (d - a) * v : e + (d - e) * (1 - u) + (b - e) * (1 - v);
    return Math.max(bil, tri);
  };
  const inLy = (x: number, z: number) => !!ly && x > ly.box.X0 && x < ly.box.X1 && z > ly.box.Z0 && z < ly.box.Z1;
  // 灵隐局部地面框里：往下打一条射线取它实际显示的高度（局部地面是约 0.96 米一格的网格，函数取样和网格插值差几厘米到十几厘米，路会埋进去）
  const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), from = new THREE.Vector3();
  if (ly) ly.patch.updateMatrixWorld(true);
  const ground = (x: number, z: number) => {
    // 主地形现在的顶点（各景点压过以后）；灵隐框外再和原地形取高的：韬光寺的局部地面按原地形算，那里主地形被压到下面了，只看现在的顶点路会埋进去
    let y = H(x, z, (k) => pa.getY(k));
    if (!inLy(x, z)) y = Math.max(y, H(x, z, (k) => dem0[k]));
    if (inLy(x, z)) { from.set(x, 1000, z); ray.set(from, down); const hit = ray.intersectObject(ly!.patch, false)[0]; if (hit) y = Math.max(y, hit.point.y); }
    return y;
  };

  const P = routeFrom(lyEnd, lyDir), N = P.length;
  const S = [0]; for (let i = 1; i < N; i++) S.push(S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const L = S[N - 1], sm = THREE.MathUtils.smoothstep;
  const blendAt = (s: number) => sm(s, L * 0.25, L * 0.6);
  const nrm = (i: number): [number, number] => { const a = P[Math.max(0, i - 1)], b = P[Math.min(N - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
  const lift = (s: number) => 0.06 - 0.04 * sm(s, L - 4, L - 0.5); // 最后几米降到地面上 2 厘米，碰韬光径第一级踢面

  // 中间路面：每排 5 个点（4 格），宽从 2.6 变到 1.7
  const COLS = 4, pos: number[] = [], uv: number[] = [], bl: number[] = [], idx: number[] = [];
  for (let i = 0; i < N; i++) {
    const t = blendAt(S[i]), hw = (2.6 * (1 - t) + 1.7 * t) / 2, [ox, oz] = nrm(i);
    for (let c = 0; c <= COLS; c++) {
      const o = -hw + (2 * hw * c) / COLS, x = P[i][0] + ox * o, z = P[i][1] + oz * o;
      pos.push(x, ground(x, z) + lift(S[i]), z); uv.push(o, S[i]); bl.push(t);
    }
    if (i) for (let c = 0; c < COLS; c++) { const a = (i - 1) * (COLS + 1) + c, b = a + COLS + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  const surf = new THREE.BufferGeometry();
  surf.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); surf.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); surf.setAttribute('blend', new THREE.Float32BufferAttribute(bl, 1));
  surf.setIndex(idx); surf.computeVertexNormals();
  if ((surf.getAttribute('normal') as THREE.BufferAttribute).getY(0) < 0) { surf.setIndex(idx.map((_, j) => idx[j - (j % 3) + [0, 2, 1][j % 3]])); surf.computeVertexNormals(); }

  // 两边卵石带：从中间路面边往外 0.9 米，随 blend 收到 0；收完以后不再出面
  const epos: number[] = [], euv: number[] = [], eidx: number[] = [];
  let last = -1;
  for (const sg of [-1, 1]) {
    last = -1;
    for (let i = 0; i < N; i++) {
      const t = blendAt(S[i]); if (t > 0.999) { last = -1; continue; }
      const hw = (2.6 * (1 - t) + 1.7 * t) / 2, ew = 0.9 * (1 - t), [ox, oz] = nrm(i), base = epos.length / 3;
      for (const o of [hw, hw + ew]) { const x = P[i][0] + ox * o * sg, z = P[i][1] + oz * o * sg; epos.push(x, ground(x, z) + lift(S[i]) + 0.015, z); euv.push(o * sg, S[i]); }
      if (last >= 0) eidx.push(last, base, last + 1, last + 1, base, base + 1);
      last = base;
    }
  }
  const edges = new THREE.BufferGeometry();
  edges.setAttribute('position', new THREE.Float32BufferAttribute(epos, 3)); edges.setAttribute('uv', new THREE.Float32BufferAttribute(euv, 2)); edges.setIndex(eidx); edges.computeVertexNormals();
  { const n = edges.getAttribute('normal') as THREE.BufferAttribute, ix = edges.getIndex()!; let up = 0; for (let k = 0; k < n.count; k++) up += n.getY(k); if (up < 0) { for (let k = 0; k < ix.count; k += 3) { const t = ix.getX(k + 1); ix.setX(k + 1, ix.getX(k + 2)); ix.setX(k + 2, t); } edges.computeVertexNormals(); } }
  const peb = pebbleTexture(); peb.wrapS = peb.wrapT = THREE.RepeatWrapping;

  const grp = new THREE.Group(); grp.name = '灵隐到韬光的接路';
  const m1 = new THREE.Mesh(surf, blendMaterial()); m1.name = '接路路面（灵隐→韬光渐变）'; m1.receiveShadow = true;
  const m2 = new THREE.Mesh(edges, new THREE.MeshStandardMaterial({ map: peb, color: '#9a958a', roughness: 0.95, side: THREE.DoubleSide })); m2.name = '接路卵石'; m2.receiveShadow = true;
  grp.add(m1, m2);

  // 随机树、立体植物：路中线两边 3 米以内的缩成 0
  {
    const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), p = new THREE.Vector3();
    const xs = P.map((q) => q[0]), zs = P.map((q) => q[1]), bx0 = Math.min(...xs) - 4, bx1 = Math.max(...xs) + 4, bz0 = Math.min(...zs) - 4, bz1 = Math.max(...zs) + 4;
    const near = (x: number, z: number) => { for (let i = 0; i + 1 < N; i++) { const [ax, az] = P[i], [bx, bz] = P[i + 1], vx = bx - ax, vz = bz - az, u = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz || 1))); if (Math.hypot(x - ax - u * vx, z - az - u * vz) < 3) return true; } return false; };
    for (const g of vegGroups) g.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return;
      let ch = false;
      for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); p.setFromMatrixPosition(m4); if (p.x < bx0 || p.x > bx1 || p.z < bz0 || p.z > bz1) continue; if (near(p.x, p.z)) { o.setMatrixAt(i, zero); ch = true; } }
      if (ch) { o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere(); }
    });
  }
  return grp;
}
