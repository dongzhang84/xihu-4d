import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export interface CausewayTextures {
  grass: THREE.Texture;
  /** 泥路：颜色、法线（UV 以米为单位） */
  dirt: THREE.Texture;
  dirtNormal: THREE.Texture;
  /** 石径两旁踩得最多的一带：更深、有脚印坑 */
  worn: THREE.Texture;
  revetment: THREE.Texture;
  revetmentNormal: THREE.Texture;
  slab: THREE.Texture;
}

export interface CausewayOptions {
  /** 中线（本地坐标 [x, z]） */
  line: [number, number][];
  topWidth: number;
  bottomWidth: number;
  /** 堤面离水面的高度 */
  height: number;
  /** 这些区间（沿中线的距离）不铺堤身：桥的拱洞 */
  gaps: [number, number][];
  /** 进桥的地方堤身收窄到这个半宽，藏进桥身里（桥面半宽略小一点） */
  bridgeHalfWidth?: number;
  /** 收窄段的长度 */
  taper?: number;
  tex: CausewayTextures;
  /** 两头（和桥洞处）封上：块石砌的端墙从堤面一直砌到湖底。不封时断面是空的，从侧面能看见堤身底下的空隙
   *（2026-12-02 三潭印月 R2-2 用户："陆地突然出现，下面居然还有空隙"）。默认不封，白堤、苏堤不变 */
  caps?: boolean | 'start' | 'end';
  /** 两边砌竖直块石驳岸（在草坡外沿之外，湖底砌到堤面上 3 厘米，加压顶石；2026-12-02 Y2-1 金沙堤用）。不给就是草坡 + 水边散块石 */
  walls?: THREE.Material;
  /** 端墙材质（不给用水边块石的材质） */
  capMaterial?: THREE.Material;
}

/**
 * 白堤（1910 年代）：窄土堤。横断面从外到里：
 * 水边一线零散的块石 → 草坡斜下到水边（堤顶边缘圆滑）→ 堤面两侧的草 → 中间踩出来的泥地 → 正中一条石径小道。
 * 依据：1911《白堤其一》《白堤其二》、YMCA 1913–1925 白堤近景、布里斯托 1908–1910 白堤（考证见 docs/research/白堤.md）。
 */
export function createCauseway(o: CausewayOptions): THREE.Group {
  const group = new THREE.Group();
  const pts: { p: THREE.Vector2; s: number }[] = [];
  let s = 0;
  for (let i = 0; i < o.line.length - 1; i++) {
    const a = new THREE.Vector2(...o.line[i]);
    const b = new THREE.Vector2(...o.line[i + 1]);
    const len = a.distanceTo(b);
    const n = Math.max(1, Math.ceil(len / 2));
    for (let k = 0; k < n; k++) pts.push({ p: a.clone().lerp(b, k / n), s: s + (len * k) / n });
    s += len;
  }
  pts.push({ p: new THREE.Vector2(...o.line[o.line.length - 1]), s });

  const inGap = (d: number) => o.gaps.some(([a, b]) => d > a && d < b);
  const runs: typeof pts[] = [];
  let cur: typeof pts = [];
  for (const q of pts) {
    if (inGap(q.s)) {
      if (cur.length > 1) runs.push(cur);
      cur = [];
    } else cur.push(q);
  }
  if (cur.length > 1) runs.push(cur);

  const std = (p: THREE.MeshStandardMaterialParameters) =>
    new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, side: THREE.DoubleSide, ...p });
  // 水边块石：贴图反照率 0.105，颜色按线性值乘到约 0.18（2026-12-01）
  const revetMat = std({ map: o.tex.revetment, normalMap: o.tex.revetmentNormal, color: new THREE.Color().setRGB(1.75, 1.72, 1.62, THREE.LinearSRGBColorSpace) });
  const topMat = causewayTopMaterial(o.tex);
  const slabMat = std({ map: o.tex.slab, roughness: 0.85, color: '#d6d0c2' });

  const H = o.height;
  const bh = o.bridgeHalfWidth ?? 2.8, taper = o.taper ?? 10;
  // 离最近的桥洞多远：越近堤身越窄，到洞口正好藏进桥身
  const shrink = (d: number) => {
    let near = Infinity;
    for (const [a, b] of o.gaps) near = Math.min(near, Math.abs(d - a), Math.abs(d - b));
    const t = Math.min(1, near / taper);
    return t * t * (3 - 2 * t);
  };
  for (const run of runs) {
    const line = run.map((q) => q.p);
    const dist = run.map((q) => q.s);
    const w = dist.map(shrink);
    const tw = (i: number) => bh + (o.topWidth / 2 - bh) * w[i];
    const bw = (i: number) => bh + 0.2 + (o.bottomWidth / 2 - bh - 0.2) * w[i];
    // 堤面 + 两侧草坡：一整片，圆滑的堤顶边缘，草坡斜下到水边、再没入水下。
    // UV 的 x 用水平距离，着色器按它分泥路和草地（坡上全是草）
    const side = (i: number, k: number): [number, number][] => {
      const t = tw(i), sw = bw(i) - t;
      return [
        [k * (t - 0.35), H], [k * (t - 0.1), H - 0.04], [k * (t + 0.15), H - 0.15],
        [k * (t + 0.45 * sw), H * 0.42], [k * (t + 0.78 * sw), -0.05], [k * bw(i), -1.5],
      ];
    };
    group.add(new THREE.Mesh(
      loft(line, dist, (i) => [...side(i, -1).reverse(), [0, H], ...side(i, 1)], 0, true),
      topMat,
    ));
    // 端墙（caps）：断面轮廓围成的面，块石贴图，砌到湖底
    if (o.caps) {
      for (const at of (o.caps === 'start' ? [0] : o.caps === 'end' ? [line.length - 1] : [0, line.length - 1])) {
        const prof = [...side(at, -1).reverse(), [0, H] as [number, number], ...side(at, 1)];
        const prev = line[Math.max(at - 1, 0)], next = line[Math.min(at + 1, line.length - 1)];
        const dir = next.clone().sub(prev).normalize(), right = new THREE.Vector2(-dir.y, dir.x);
        const tri = THREE.ShapeUtils.triangulateShape(prof.map(([a, b]) => new THREE.Vector2(a, b)), []);
        const cp: number[] = [], cu: number[] = [];
        for (const t of tri) for (const k of t) {
          const [off, y] = prof[k];
          cp.push(line[at].x + right.x * off, y, line[at].y + right.y * off);
          cu.push(off / 2.5, y / 2.5);
        }
        const cg = new THREE.BufferGeometry();
        cg.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3));
        cg.setAttribute('uv', new THREE.Float32BufferAttribute(cu, 2));
        cg.computeVertexNormals();
        const cm = new THREE.Mesh(cg, o.capMaterial ?? revetMat);
        cm.userData.revet = true;
        group.add(cm);
      }
    }
    // 两边竖直块石驳岸 + 压顶石（walls）
    if (o.walls) {
      const pos: number[] = [], uvs: number[] = [];
      let u = 0;
      const nrm = (q: number) => { const a0 = line[Math.max(0, q - 1)], a1 = line[Math.min(line.length - 1, q + 1)], d = a1.clone().sub(a0).normalize(); return new THREE.Vector2(-d.y, d.x); };
      for (const sg of [-1, 1]) for (let i = 0; i < line.length - 1; i++) {
        const a = line[i], b = line[i + 1], L = a.distanceTo(b), n0 = nrm(i), n1 = nrm(i + 1);
        const off0 = sg * (bw(i) + 0.05), off1 = sg * (bw(i + 1) + 0.05), ci0 = sg * (tw(i) - 0.2), ci1 = sg * (tw(i + 1) - 0.2);
        const p0 = a.clone().addScaledVector(n0, off0), p1 = b.clone().addScaledVector(n1, off1);
        const q0 = a.clone().addScaledVector(n0, ci0), q1 = b.clone().addScaledVector(n1, ci1);
        const T = H + 0.03, B = -1.2;
        pos.push(p0.x, B, p0.y, p1.x, B, p1.y, p1.x, T, p1.y, p0.x, B, p0.y, p1.x, T, p1.y, p0.x, T, p0.y);
        uvs.push(u, B, u + L, B, u + L, T, u, B, u + L, T, u, T);
        pos.push(q0.x, T, q0.y, q1.x, T, q1.y, p1.x, T, p1.y, q0.x, T, q0.y, p1.x, T, p1.y, p0.x, T, p0.y);
        uvs.push(u, 0, u + L, 0, u + L, 1, u, 0, u + L, 1, u, 1);
        u += L;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs.map((v) => v / 3), 2));
      g.computeVertexNormals();
      const wm = new THREE.Mesh(g, o.walls);
      wm.userData.revet = true;
      group.add(wm);
    }
    // 水边一线零散的块石（收窄进桥的地方不放）
    const rocks = o.walls ? null : waterlineRocks(line, dist, w, tw, bw, revetMat); // 有竖直驳岸就不放水边散块石（Y2-1：桥头那块浮在水上的石头）
    if (rocks) group.add(rocks);
    // 石径小道：一块块条石，宽 0.7 米、长 0.9–1.4 米，缝 2–3 厘米，高低和角度略有不同
    group.add(new THREE.Mesh(slabPath(line, dist, H), slabMat));
  }
  return group;
}

/**
 * 堤面材质：石径两边是泥路，泥路外侧是草地。
 * UV 的 x 就是离中线的距离（米），y 是沿中线的距离（米）。
 * - 泥路半宽约 1.6 米，沿堤缓慢变宽变窄，边缘用噪声打乱：草丛伸进泥里、泥踩进草里；
 * - 紧挨石径的一带踩得最多，颜色更深、有脚印坑；
 * - 泥路中间零星几簇草；
 * - 法线贴图（土粒、碎石的起伏）只在泥路上起作用，草地上压平。
 */
function causewayTopMaterial(tex: CausewayTextures): THREE.MeshStandardMaterial {
  const DIRT_TILE = 2.5;
  for (const t of [tex.dirt, tex.dirtNormal]) t.repeat.set(1 / DIRT_TILE, 1 / DIRT_TILE);
  const mat = new THREE.MeshStandardMaterial({
    map: tex.dirt,
    normalMap: tex.dirtNormal,
    normalScale: new THREE.Vector2(1.2, 1.2),
    // 不用粗糙度贴图：它让平视时的泥地反光发白，像湿水泥
    roughness: 1,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.tGrass = { value: tex.grass };
    sh.uniforms.tWorn = { value: tex.worn };
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D tGrass, tWorn;
float gMix;
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y);
}`)
      .replace('#include <map_fragment>', `
vec2 m = vMapUv * ${DIRT_TILE.toFixed(1)};   // 米：x 横向（离中线），y 沿堤
float lat = abs(m.x);
float n1 = vn(vec2(m.y * 0.08, 3.1));
float n2 = vn(m * 1.3 + 7.0);
float n3 = vn(m * 5.0);
// 泥路边缘：沿堤缓慢变化 ± 细碎的参差
float edge = 1.6 + 0.45 * n1 + 0.4 * (n2 - 0.5) + 0.15 * (n3 - 0.5);
float toGrass = smoothstep(edge - 0.18, edge + 0.18, lat);
// 紧挨石径、踩得最多的一带
float wornW = 1.0 - smoothstep(0.5, 1.0, lat + 0.35 * (n2 - 0.5));
vec3 dirt = texture2D(map, vMapUv).rgb;
dirt = mix(dirt, texture2D(tWorn, m / 2.0).rgb * 1.15, wornW * 0.55);
// 深浅斑块：干的地方浅、潮的地方深
dirt *= 0.82 + 0.3 * vn(m * 0.45 + 11.0);
// 泥路中间零星的草簇
float tuft = smoothstep(0.8, 0.9, vn(m * 2.2 + 3.0)) * (1.0 - wornW);
gMix = max(toGrass, tuft * 0.85);
vec3 grass = texture2D(tGrass, m / 4.0).rgb * vec3(1.0, 1.4, 0.85); // 同地形草地，反照率约 0.16
diffuseColor.rgb *= mix(dirt * vec3(0.95, 0.9, 0.85), grass, gMix);`)
      .replace('mapN.xy *= normalScale;', 'mapN.xy *= normalScale * (1.0 - 0.85 * gMix);');
  };
  mat.customProgramCacheKey = () => 'causeway-top';
  return mat;
}

/** 一块不规则的石头：二十面体细分一次，按噪声往外推，压扁一点 */
function rockGeometry(seed: number): THREE.BufferGeometry {
  let sd = seed;
  const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, 1); // 细分一次，再用平面着色出棱角
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g);
  const pos = g.getAttribute('position');
  const v = new THREE.Vector3();
  const bumps = Array.from({ length: 6 }, () => [new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(), 0.2 + rnd() * 0.35] as const);
  const uv: number[] = [];
  for (let k = 0; k < pos.count; k++) {
    v.fromBufferAttribute(pos, k).normalize();
    let r = 0.75 + rnd() * 0.25;
    for (const [d, a] of bumps) r += a * Math.max(0, v.dot(d)) ** 3;
    v.multiplyScalar(r);
    v.y *= 0.6;
    pos.setXYZ(k, v.x, v.y, v.z);
    uv.push(v.x * 0.6 + v.y * 0.3, v.z * 0.6 + v.y * 0.3);
  }
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** 水边一线的块石：大小不一，一段密一段疏、有的地方断开，一半没在水里 */
function waterlineRocks(
  line: THREE.Vector2[], dist: number[], w: number[],
  tw: (i: number) => number, bw: (i: number) => number, mat: THREE.Material,
): THREE.Group | null {
  let sd = 4242;
  const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const VARIANTS = 4;
  const lists: THREE.Matrix4[][] = Array.from({ length: VARIANTS }, () => []);
  const q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), p3 = new THREE.Vector3();
  for (let i = 0; i < line.length - 1; i++) {
    if (w[i] < 0.98) continue;
    const a = line[i], b = line[i + 1];
    const seg = a.distanceTo(b);
    const dir = b.clone().sub(a).normalize();
    const right = new THREE.Vector2(-dir.y, dir.x);
    for (let t = 0; t < seg; t += 0.7) {
      const s = dist[i] + t;
      for (const k of [-1, 1]) {
        // 疏密：十几米到几十米一段，有的地方整段没有
        const dens = Math.sin(s / 9 + k * 2.1) * Math.sin(s / 27 + k) + 0.25 * Math.sin(s / 4.3 + k * 5);
        if (dens < -0.1 || rnd() > 0.1 + 0.6 * Math.max(0, dens)) continue;
        // 一处放 1–3 块，挤在一起
        const n = 1 + (rnd() < 0.35 ? 1 : 0) + (rnd() < 0.12 ? 1 : 0);
        const base = tw(i) + 0.78 * (bw(i) - tw(i)) + (rnd() - 0.45) * 0.9;
        for (let m = 0; m < n; m++) {
          const lat = base + (rnd() - 0.5) * 0.6;
          const c = a.clone().lerp(b, Math.min(1, (t + (rnd() - 0.5) * 0.6) / seg)).addScaledVector(right, k * lat);
          // 大小悬殊：多数小块，少数一米左右的大块
          const size = 0.15 + rnd() ** 3 * 0.85;
          e.set((rnd() - 0.5) * 0.8, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.8);
          // 越往坡上越高（偶尔有一块在坡上）
          const y = -0.15 + Math.max(0, (bw(i) - lat) / (bw(i) - tw(i)) - 0.22) * 0.9 + rnd() * 0.1;
          lists[Math.floor(rnd() * VARIANTS)].push(new THREE.Matrix4().compose(
            p3.set(c.x, y, c.y), q.setFromEuler(e),
            sc.set(size * (0.7 + rnd() * 0.8), size * (0.45 + rnd() * 0.45), size * (0.7 + rnd() * 0.8)),
          ));
        }
      }
    }
  }
  const group = new THREE.Group();
  const rockMat = (mat as THREE.MeshStandardMaterial).clone();
  rockMat.flatShading = true; // 有棱角的乱石，不是鹅卵石
  lists.forEach((ms, vi) => {
    if (!ms.length) return;
    const mesh = new THREE.InstancedMesh(rockGeometry(101 + vi * 37), rockMat, ms.length);
    ms.forEach((m, j) => mesh.setMatrixAt(j, m));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  });
  return group.children.length ? group : null;
}

/** 沿中线逐块铺条石 */
function slabPath(line: THREE.Vector2[], dist: number[], H: number): THREE.BufferGeometry {
  let seed = 97;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const total = dist[dist.length - 1] - dist[0];
  const at = (d: number) => {
    let i = 1;
    while (i < dist.length - 1 && dist[i] - dist[0] < d) i++;
    const t = (d - (dist[i - 1] - dist[0])) / (dist[i] - dist[i - 1] || 1);
    return { p: line[i - 1].clone().lerp(line[i], t), dir: line[i].clone().sub(line[i - 1]).normalize() };
  };
  const parts: THREE.BufferGeometry[] = [];
  for (let d = 0.2; d < total - 0.6; ) {
    const len = 0.9 + rnd() * 0.5;
    const { p, dir } = at(d + len / 2);
    const g = new THREE.BoxGeometry(len - 0.03, 0.1, 0.7 - rnd() * 0.06);
    // UV 换成米（顶面），贴图里的石纹就是这块石头的大小
    const uv = g.getAttribute('uv');
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * len + rnd() * 3, uv.getY(k) * 0.7);
    g.rotateZ((rnd() - 0.5) * 0.02);
    g.rotateX((rnd() - 0.5) * 0.02);
    g.rotateY(-Math.atan2(dir.y, dir.x));
    g.translate(p.x, H + 0.01 + rnd() * 0.025, p.y);
    parts.push(g);
    d += len;
  }
  return mergeGeometries(parts);
}

/**
 * 沿折线放样一条断面（[横向偏移, 高度]，从左到右），断面可以逐点变化。
 * UV 以米为单位：u = 横向（或斜面）位置，v = 沿中线的距离。uOrigin 让石板贴图从路的左边缘开始。
 */
function loft(
  line: THREE.Vector2[],
  dist: number[],
  profileAt: (i: number) => [number, number][],
  uOrigin = 0,
  /** UV 的 u 用水平偏移（而不是沿断面的长度），堤面着色器靠它算离中线多远 */
  uHorizontal = false,
): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const m = profileAt(0).length;
  for (let i = 0; i < line.length; i++) {
    const profile = profileAt(i);
    // 断面上的累计长度
    const along = [0];
    for (let k = 1; k < m; k++) {
      along.push(along[k - 1] + Math.hypot(profile[k][0] - profile[k - 1][0], profile[k][1] - profile[k - 1][1]));
    }
    const prev = line[Math.max(i - 1, 0)], next = line[Math.min(i + 1, line.length - 1)];
    const dir = next.clone().sub(prev).normalize();
    const right = new THREE.Vector2(-dir.y, dir.x);
    profile.forEach(([off, y], k) => {
      pos.push(line[i].x + right.x * off, y, line[i].y + right.y * off);
      uv.push(uHorizontal ? off - uOrigin : profile[0][0] - uOrigin + along[k], dist[i]);
    });
    if (i > 0) {
      for (let k = 0; k < m - 1; k++) {
        const a = (i - 1) * m + k, b = a + 1, c = i * m + k, d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}
