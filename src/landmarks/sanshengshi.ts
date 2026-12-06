import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildSpeciesTree, speciesLeafTexture, SPECIES, type Species } from '../generators/speciesTree';
import { barkMaterial, createLeafMaterial } from '../scene/vegetation';
import { pavedRibbon } from '../generators/paving';
import { createGrassTufts } from '../design/terrainPatch';

/**
 * 三生石（下天竺寺后、莲花峰东麓，约 1915；2026-12-05 设计稿 design/sanshengshi.html；12-05 用户审过 v3 并入主地图，sanshengshiPlace.ts）。
 * 考据 docs/research/三生石.md：位置是 OSM node 4756527954（法镜寺西约 200 米的坡上）；三块灰白石灰岩挤在一起，中间一块刻篆书“三生石”红字（今天现场照片说法）；
 * 1915 年的样子没有照片，高 3–4 米、刻字大小 [推测]。今天的茶室“三生堂”、2009 年简介碑不做。
 * 坐标就是世界坐标（x 东 z 南）。石头正面朝东（−x 是坡上，路从东边上来）。
 */
type P2 = [number, number];
export const SSS = {
  c: [-4716, 2402] as P2, // 三块石头的中心（OSM -4718, 2401，往路这边挪 2 米：石前留一小块平地）
  face: Math.atan2(1, 0.12), // 正面朝向：东偏南一点（对着上来的路）
  pad: { r: 4 }, // 石前平地半径
  /** 小路：从下天竺西墙外（寺院西南角外）沿坡脚往西，再顺坡爬上来，石前收住 [推测] */
  path: [[-4506, 2446], [-4535, 2436], [-4572, 2426], [-4612, 2418], [-4650, 2412], [-4680, 2407], [-4700, 2404], [-4712.8, 2402.2]] as P2[],
  pathW: 1.3,
};

/** 地面：山上不改地貌（不削平台），石头底部埋进坡里 */
export function sssGround(H: (x: number, z: number) => number): (x: number, z: number) => number { return H; }

// ---- 3D 值噪声（石面用；固定种子） ----
function hash3(x: number, y: number, z: number, s: number): number { let h = (x * 374761393 + y * 668265263 + z * 2147483647 + s * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
function vnoise(x: number, y: number, z: number, s: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), u = x - xi, v = y - yi, w = z - zi;
  const f = (t: number) => t * t * (3 - 2 * t), U = f(u), V = f(v), W = f(w);
  const L = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (i: number, j: number, k: number) => hash3(xi + i, yi + j, zi + k, s);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), U), L(c(0, 1, 0), c(1, 1, 0), U), V), L(L(c(0, 0, 1), c(1, 0, 1), U), L(c(0, 1, 1), c(1, 1, 1), U), V), W) * 2 - 1;
}
function fbm3(x: number, y: number, z: number, s: number, oct: number): number { let a = 0.5, t = 0; for (let i = 0; i < oct; i++) { t += a * vnoise(x, y, z, s + i * 17); x *= 2.03; y *= 2.03; z *= 2.03; a *= 0.5; } return t; }

/**
 * 风化石灰岩块（照用户 2026-12-05 给的现场照片）：
 * 外形 = 方中带圆的块 + 大尺度噪声鼓包（轮廓不规整）；
 * 横向层：一层层鼓出、层底下缩成深槽，层线被噪声扭得高低起伏（不是一圈圈平环）；
 * 溶沟和裂缝：竖向窄深沟（脊状噪声取细线）；表面坑洼（中、细两档噪声）。
 * 顶点色：凹处、槽里、底部暗，凸处浅灰，黄褐水渍顺着往下流，零星青苔、地衣斑。
 */
export function limestone(w: number, h: number, d: number, seed: number, o: { bands?: number; overhang?: number; detail?: number } = {}): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, o.detail ?? (o.bands ? 7 : 5)), p = g.getAttribute('position'), col: number[] = [];
  const S = seed, sg = (v: number, e: number) => Math.sign(v) * Math.pow(Math.abs(v), e);
  const box = o.bands ? 0.45 : 0.6, bands = o.bands ?? 0, sc = Math.max(w, h, d);
  for (let i = 0; i < p.count; i++) {
    const X0 = p.getX(i), Y0 = p.getY(i), Z0 = p.getZ(i);
    let X = sg(X0, box), Z = sg(Z0, box); const Y = sg(Y0, 0.7);
    const yy = (Y + 1) / 2, wx = X0 * w / 2, wy = yy * h, wz = Z0 * d / 2; // 大致的米制坐标（噪声按米取，大小石头纹理一样粗细）
    const big = fbm3(wx * 0.35, wy * 0.35, wz * 0.35, S, 2) * 0.22; // 轮廓鼓包
    const mid = fbm3(wx * 1.1, wy * 1.1, wz * 1.1, S + 5, 3) * 0.12 + (0.45 - Math.abs(fbm3(wx * 0.8, wy * 0.8, wz * 0.8, S + 7, 3))) * 0.16; // 坑洼 + 脊状（棱是尖的、窝是圆的，照片里那种溶蚀面）
    const fine = fbm3(wx * 4, wy * 4, wz * 4, S + 9, 2) * 0.025 * (2.4 / sc + 0.6);
    const rid = 1 - Math.abs(fbm3(wx * 0.5, wy * 0.12, wz * 0.5, S + 13, 3)); // 竖向拉长的脊状噪声 → 细线就是裂缝/溶沟
    const crack = -0.16 * Math.pow(Math.max(0, rid - 0.86) / 0.14, 2);
    let band = 0, groove = 0;
    if (bands) {
      const t = yy * bands + 0.15 + fbm3(wx * 0.4, 0, wz * 0.4, S + 21, 2) * 0.7, fr = t - Math.floor(t); // 层线高低扭
      const amp = 0.8 + 0.5 * fbm3(wx * 0.3, wy * 0.3, wz * 0.3, S + 25, 1);
      band = amp * (0.24 * Math.pow(Math.sin(Math.PI * fr), 0.6) - 0.16);
      groove = -0.14 * Math.pow(Math.max(0, 1 - fr / 0.12), 2) * amp; // 层底深槽（上一层挑出来）
    }
    const over = o.overhang ? o.overhang * THREE.MathUtils.smoothstep(yy, 0.66, 0.82) * (1 - THREE.MathUtils.smoothstep(yy, 0.9, 1)) : 0;
    const k = 1 + big + mid + fine + crack + band + groove + over, tp = 1 - (bands ? 0.08 : 0.3) * yy * yy;
    X *= k * tp; Z *= k * tp;
    const topR = 1 - 0.25 * THREE.MathUtils.smoothstep(yy, 0.85, 1) * (1 + mid * 3); // 顶面略收圆、不平
    p.setXYZ(i, X * w / 2 * topR, Math.max(yy, 0.0) * h * (1 + (yy > 0.9 ? big * 0.3 : 0)) - 0.04 * h, Z * d / 2 * topR);
    // 颜色
    const rec = Math.min(1, Math.max(0, -(mid * 4 + crack * 5 + groove * 6 + Math.min(0, band) * 3)));
    let v = 0.62 + mid * 0.8 + fine * 3 - 0.38 * rec - (yy < 0.12 ? 0.12 : 0) + 0.05 * yy;
    const streak = Math.max(0, fbm3(wx * 1.6, wy * 0.15, wz * 1.6, S + 31, 2)) * 1.4; // 顺着往下流的锈黄水渍
    const lich = Math.max(0, fbm3(wx * 2.5, wy * 2.5, wz * 2.5, S + 37, 2) - 0.25) * 2; // 地衣斑（发白）
    const moss = Math.max(0, (yy < 0.3 ? (0.3 - yy) * 2.5 : 0) + (groove < -0.05 ? 0.3 : 0) + fbm3(wx, wy, wz, S + 41, 2) * 0.6 - 0.2);
    v += lich * 0.08;
    col.push(v * (1 + streak * 0.1 - moss * 0.18), v * (1 + streak * 0.02 - moss * 0.02), v * (0.97 - streak * 0.22 - moss * 0.3));
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.deleteAttribute('uv'); g.deleteAttribute('normal');
  const m = mergeVertices(g, 1e-4); m.computeVertexNormals();
  // 凹处压暗（近似环境光遮蔽）：和邻点几轮平均后的位置比，往里凹的暗、凸出的亮——背光时也看得出石面起伏
  {
    const P = m.getAttribute('position'), N = m.getAttribute('normal'), C = m.getAttribute('color'), I = m.getIndex()!, n = P.count;
    const nb: number[][] = Array.from({ length: n }, () => []);
    for (let t = 0; t < I.count; t += 3) { const a = I.getX(t), b = I.getX(t + 1), c = I.getX(t + 2); nb[a].push(b, c); nb[b].push(a, c); nb[c].push(a, b); }
    let cur = Float32Array.from(P.array as ArrayLike<number>);
    const cav = new Float32Array(n);
    for (let it = 0; it < 12; it++) {
      const nx = new Float32Array(cur.length);
      for (let i = 0; i < n; i++) { let sx = 0, sy = 0, sz = 0; for (const j of nb[i]) { sx += cur[j * 3]; sy += cur[j * 3 + 1]; sz += cur[j * 3 + 2]; } const k = nb[i].length || 1; nx[i * 3] = sx / k; nx[i * 3 + 1] = sy / k; nx[i * 3 + 2] = sz / k; }
      cur = nx;
      if (it === 2 || it === 11) for (let i = 0; i < n; i++) cav[i] += ((P.getX(i) - cur[i * 3]) * N.getX(i) + (P.getY(i) - cur[i * 3 + 1]) * N.getY(i) + (P.getZ(i) - cur[i * 3 + 2]) * N.getZ(i)) * (it === 2 ? 14 : 5);
    }
    for (let i = 0; i < n; i++) { const f = THREE.MathUtils.clamp(0.72 + cav[i] * 1.6, 0.25, 1.1); C.setXYZ(i, C.getX(i) * f, C.getY(i) * f, C.getZ(i) * f); }
  }
  return m;
}

/** 篆书刻字（照现场照片，用户 2026-12-05 给）：细红笔画，一个字一块，约 0.3 米见方。
 *  三 = 三道横；生 = 中竖、两边往上弯的两枝（屮）、底一横；石 = 厂（上横 + 左边弯下一撇）里右下一个方口。 */
function sealChar(ch: string): THREE.Mesh {
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!;
  g.strokeStyle = '#9e2a22'; g.lineWidth = 8; g.lineCap = 'round'; g.lineJoin = 'round';
  const L = (pts: number[][]) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x * S, y * S) : g.moveTo(x * S, y * S))); g.stroke(); };
  if (ch === '三') { L([[0.15, 0.22], [0.85, 0.2]]); L([[0.2, 0.5], [0.8, 0.5]]); L([[0.12, 0.8], [0.88, 0.79]]); }
  if (ch === '生') {
    L([[0.5, 0.12], [0.5, 0.82]]); // 中竖
    g.beginPath(); g.moveTo(0.18 * S, 0.3 * S); g.quadraticCurveTo(0.2 * S, 0.58 * S, 0.5 * S, 0.58 * S); g.quadraticCurveTo(0.8 * S, 0.58 * S, 0.82 * S, 0.3 * S); g.stroke(); // 两枝
    L([[0.3, 0.6], [0.7, 0.6]]); L([[0.12, 0.84], [0.88, 0.84]]); // 腰横、底横
  }
  if (ch === '石') {
    L([[0.1, 0.18], [0.88, 0.16]]); // 上横
    g.beginPath(); g.moveTo(0.3 * S, 0.17 * S); g.quadraticCurveTo(0.28 * S, 0.6 * S, 0.12 * S, 0.9 * S); g.stroke(); // 左边弯下
    L([[0.45, 0.45], [0.82, 0.45], [0.82, 0.78], [0.45, 0.78], [0.45, 0.45]]); // 口
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.36), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }));
}

/** 石灰岩材质：顶点色（凹处暗、水渍、苔）× 三向投影的岩面照片（Poly Haven rock_face_03 去色调浅，CC0）——石面有真实的裂纹、溶蚀小坑 */
export function limestoneMaterial(color = '#c9c5bb'): THREE.MeshStandardMaterial {
  const tex = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}textures/stone/limestone.jpg`); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 8;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, color, roughness: 0.95, userData: { envScale: 0.25 } }); // color：底色，吴山石芽深一些（2026-12-05）
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uRock = { value: tex };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;\nvarying vec3 vWN;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uRock;\nvarying vec3 vWP;\nvarying vec3 vWN;')
      .replace('#include <map_fragment>', `
        vec3 bw = pow(abs(normalize(vWN)), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
        float sc = 0.45; // 一张贴图 2.2 米
        vec3 tx = texture2D(uRock, vWP.zy * sc).rgb, ty = texture2D(uRock, vWP.xz * sc).rgb, tz = texture2D(uRock, vWP.xy * sc).rgb;
        vec3 rk = tx * bw.x + ty * bw.y + tz * bw.z;
        diffuseColor.rgb *= rk * 1.25;`);
  };
  m.customProgramCacheKey = () => 'limestoneTri';
  return m;
}

export function createSanshengshi(G: (x: number, z: number) => number): THREE.Group {
  const grp = new THREE.Group(); grp.name = '三生石';
  const [cx, cz] = SSS.c, a = SSS.face, fx = Math.sin(a), fz = Math.cos(a), rx = fz, rz = -fx; // f 朝前（路这边），r 朝右
  const at = (f: number, rr: number): P2 => [cx + fx * f + rx * rr, cz + fz * f + rz * rr];
  const rockMat = limestoneMaterial();
  // 一整块大石（约 4.6 米高宽，现场照片 2026-12-05 用户给）+ 左前一小块圆石、右后一块竖石、右前一块矮石
  const rocks: [number, number, number, number, number, number, number][] = [ // [前后, 左右, 宽, 高, 厚, 转, 种子]
    [0, 0, 4.6, 4.6, 3.0, 0.05, 11], [0.6, -2.7, 1.1, 1.5, 1.0, -0.4, 23], [-0.8, 2.9, 2.0, 3.4, 1.8, 0.5, 37], [1.4, 1.2, 1.6, 0.7, 1.2, 0.3, 53],
    // 周围再加三块小的（用户 12-05："周围再加上两三块小一点的石头"）：左后一块中等、左前一块矮扁、右前一块半埋
    [-1.4, -3.6, 1.9, 2.0, 1.6, 0.9, 61], [1.9, -1.7, 1.3, 0.6, 1.0, -0.7, 67], [2.3, 3.4, 1.1, 0.8, 0.9, 1.3, 71],
  ];
  const geos: THREE.BufferGeometry[] = [];
  let frontOfMid = 0, midTopY = 0;
  rocks.forEach(([f, rr, w, h, d, rot, sd], k) => {
    const [x, z] = at(f, rr), y = Math.min(G(x, z), G(...at(f + d / 2, rr)), G(...at(f - d / 2, rr))) - 0.35;
    const g = limestone(w, h, d, sd, k === 0 ? { bands: 3.2, overhang: 0.22 } : {}).rotateY(a + rot).translate(x, y, z); geos.push(g);
    if (k === 0) { frontOfMid = d / 2; midTopY = y + h; }
  });
  grp.add(Object.assign(new THREE.Mesh(mergeGeometries(geos), rockMat), { name: '三生石（大石 + 周围小石）' }));
  // 刻字：大石正面上部、挑檐下，横排从右往左（三 生 石），字距 0.42 米；每个字往回打射线找石面，贴面外 3 厘米
  {
    const mid = grp.children[0] as THREE.Mesh, ray = new THREE.Raycaster(); mid.updateMatrixWorld();
    ['三', '生', '石'].forEach((ch, i) => {
      const y = midTopY - 1.55, rr = 0.5 - i * 0.5, [ox, oz] = at(frontOfMid + 4, rr); // 面朝前看：右手是 −r
      ray.set(new THREE.Vector3(ox, y, oz), new THREE.Vector3(-fx, 0, -fz));
      const hit = ray.intersectObject(mid, false)[0]; if (!hit || !hit.face) return;
      const n = hit.face.normal.clone(); n.y *= 0.3; n.normalize();
      const m = sealChar(ch); m.position.copy(hit.point).addScaledVector(n, 0.03); m.lookAt(m.position.clone().add(n)); m.name = `刻字·${ch}`; grp.add(m);
    });
  }
  // 藤：石头侧面、背面垂下来几挂（细茎 + 一片片小叶，深绿），正面刻字那块不长
  {
    const leafMat = new THREE.MeshStandardMaterial({ color: '#2c4423', roughness: 0.9, side: THREE.DoubleSide });
    const parts: THREE.BufferGeometry[] = []; let s = 5; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const mid = grp.children[0] as THREE.Mesh, ray = new THREE.Raycaster();
    for (let cl = 0; cl < 9; cl++) {
      const side = cl % 2 ? -1 : 1, rr0 = side * (1.3 + r() * 1.6), back = cl % 3 !== 0, top = 1.4 + r() * 1.3;
      for (let k = 0; k < 40; k++) { // 从上往下垂，越往下越稀
        const yy = top - k * 0.05, rr = rr0 + Math.sin(k * 0.4 + cl) * 0.12 + (r() - 0.5) * 0.18;
        if (yy < 0.1 || r() < k / 60) continue;
        const [x0, z0] = at(back ? -4 : 4, rr), [tx, tz] = at(0, rr * 0.8);
        ray.set(new THREE.Vector3(x0, G(tx, tz) + yy, z0), new THREE.Vector3(tx - x0, 0, tz - z0).normalize());
        const hit = ray.intersectObject(mid, false)[0]; if (!hit || !hit.face) continue;
        const n = hit.face.normal, sz = 0.07 + r() * 0.06;
        const q = new THREE.PlaneGeometry(sz, sz * 1.1); q.rotateZ(r() * 6); q.lookAt(n.clone().add(new THREE.Vector3((r() - 0.5) * 0.8, 0.3, (r() - 0.5) * 0.8)));
        q.translate(hit.point.x + n.x * 0.04, hit.point.y + n.y * 0.04, hit.point.z + n.z * 0.04); parts.push(q);
      }
    }
    if (parts.length) grp.add(Object.assign(new THREE.Mesh(mergeGeometries(parts), leafMat), { name: '石上藤' }));
  }
  // 小路：泥路（用户："石头前用泥路不用铺石路"）——踩实的土路贴坡，和白堤泥路同一张贴图
  {
    const tex = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}textures/ground/path.jpg`); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(0.4, 0.4);
    const mat = new THREE.MeshStandardMaterial({ map: tex, color: '#aaa69c', roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 });
    const rib = pavedRibbon(SSS.path, SSS.pathW, G, 0.06, 0);
    grp.add(Object.assign(new THREE.Mesh(rib.surface, mat), { name: '三生石小路（泥路）' }));
  }
  // 树：林间（樟、苦槠、松），石后一丛竹；路和石前空出来
  {
    const bark = barkMaterial(), mats = new Map<string, THREE.Material>();
    const T: [Species, number, number, number][] = [
      ['camphor', -4728, 2390, 14], ['camphor', -4705, 2418, 13], ['kuzhu', -4730, 2414, 9], ['pine', -4740, 2400, 15], ['kuzhu', -4700, 2392, 8],
      ['bamboo', -4726, 2404, 11], ['bamboo', -4724, 2398, 10], ['bamboo', -4727, 2409, 10],
      ['camphor', -4685, 2395, 12], ['kuzhu', -4672, 2418, 9], ['pine', -4655, 2400, 13], ['camphor', -4640, 2425, 14], ['kuzhu', -4625, 2405, 8],
      ['camphor', -4600, 2432, 13], ['pine', -4590, 2412, 12], ['kuzhu', -4565, 2440, 9], ['camphor', -4550, 2418, 12],
    ];
    { // 再撒一片林子：小路两边 4–30 米，樟、苦槠、松、竹丛（固定种子）
      let sd = 41; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
      const P = SSS.path, kinds: Species[] = ['camphor', 'kuzhu', 'kuzhu', 'pine', 'bamboo', 'sweetgum'];
      for (let k = 0; k < 46; k++) {
        const i = Math.floor(r() * (P.length - 1)), t = r(), [ax, az] = P[i], [bx, bz] = P[i + 1], L = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / L, nz = (bx - ax) / L;
        const off = (r() < 0.5 ? -1 : 1) * (4 + r() * 26), x = ax + (bx - ax) * t + nx * off, z = az + (bz - az) * t + nz * off;
        if (Math.hypot(x - cx, z - cz) < 7 || (x - cx > 0 && x - cx < 22 && Math.abs(z - cz) < 9)) continue; // 石前正面看过去那一片空着
        const kind = kinds[Math.floor(r() * kinds.length)]; T.push([kind, x, z, kind === 'bamboo' ? 9 + r() * 3 : 8 + r() * 8]);
      }
    }
    T.forEach(([kind, x, z, h], i) => {
      if (!mats.has(kind)) mats.set(kind, createLeafMaterial(SPECIES[kind].tint, speciesLeafTexture(kind)));
      const { trunk, leaves } = buildSpeciesTree(kind, 7300 + i * 29, { height: h, detail: 'high' });
      const t = new THREE.Group(); t.add(new THREE.Mesh(trunk, bark), new THREE.Mesh(leaves, mats.get(kind)!));
      t.position.set(x, G(x, z) - 0.1, z); t.rotation.y = i * 1.7; t.name = `树·${kind}`; grp.add(t);
    });
  }
  // 林下草：路上、石前平地不长
  {
    const near = (x: number, z: number) => { const P = SSS.path; let d = 1e9; for (let i = 0; i + 1 < P.length; i++) { const [ax, az] = P[i], [bx, bz] = P[i + 1], vx = bx - ax, vz = bz - az, u = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz))); d = Math.min(d, Math.hypot(x - ax - u * vx, z - az - u * vz)); } return d; };
    const grass = createGrassTufts({ box: { x0: cx - 40, x1: cx + 220, z0: cz - 40, z1: cz + 50 }, count: 2600, seed: 17,
      weight: (x, z) => (near(x, z) < SSS.pathW / 2 + 0.2 || Math.hypot(x - cx, z - cz) < 3.2 ? 0 : 1), height: (x, z) => G(x, z) - 0.02 });
    grass.name = '林下草'; grp.add(grass);
  }
  grp.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
  return grp;
}
