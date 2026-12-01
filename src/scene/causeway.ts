import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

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
}

/**
 * 白堤（1910 年代）：窄土堤。横断面从外到里：块石护坡 → 堤面两侧的草 → 中间踩出来的泥地 → 正中一条石径小道（条石逐块铺，略高出泥地）。
 * 依据：1911《白堤其一》《白堤其二》、YMCA 1913–1925 白堤近景。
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
  const revetMat = std({ map: o.tex.revetment, normalMap: o.tex.revetmentNormal, color: '#b9b4a8' });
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
    // 护坡（两侧斜面），v 方向用斜面上的长度
    group.add(new THREE.Mesh(loft(line, dist, (i) => [[-bw(i), -1.5], [-tw(i), H]]), revetMat));
    group.add(new THREE.Mesh(loft(line, dist, (i) => [[tw(i), H], [bw(i), -1.5]]), revetMat));
    // 堤面：一整片，在着色器里按离中线的距离分出泥路和草地，边缘参差
    group.add(new THREE.Mesh(loft(line, dist, (i) => [[-tw(i), H], [0, H], [tw(i), H]]), topMat));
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
vec3 grass = texture2D(tGrass, m / 4.0).rgb;
diffuseColor.rgb *= mix(dirt * vec3(0.95, 0.9, 0.85), grass, gMix);`)
      .replace('mapN.xy *= normalScale;', 'mapN.xy *= normalScale * (1.0 - 0.85 * gMix);');
  };
  mat.customProgramCacheKey = () => 'causeway-top';
  return mat;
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
      uv.push(profile[0][0] - uOrigin + along[k], dist[i]);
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
