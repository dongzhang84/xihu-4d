import * as THREE from 'three';
import { trackTerrainNormals } from './terrainNormals';

export interface TerrainMeta {
  nx: number;
  nz: number;
  x0: number;
  z0: number;
  cell: number;
  unit: number;
}

export interface Terrain {
  mesh: THREE.Mesh;
  meta: TerrainMeta;
  /** 本地坐标 (x, z) 处的地面高度（米，相对湖面），双线性插值 */
  heightAt(x: number, z: number): number;
}

/** 四种地面：草地（低地）、林地（山坡）、岩石（陡坡）、泥滩（水边） */
export interface GroundTextures {
  grass: THREE.Texture;
  forest: THREE.Texture;
  rock: THREE.Texture;
  mud: THREE.Texture;
}

/** 地形数据的两个文件同时下载（12-03 加载优化）；main.ts 一开始就调它，不等贴图 */
export function fetchTerrainData(base: string): Promise<[TerrainMeta, ArrayBuffer]> {
  return Promise.all([
    fetch(`${base}data/terrain.json?v=${__DATA_VERSION__}`).then((r) => r.json() as Promise<TerrainMeta>),
    fetch(`${base}data/terrain.bin?v=${__DATA_VERSION__}`).then((r) => r.arrayBuffer()),
  ]);
}

export async function loadTerrain(base: string, tex: GroundTextures, pre?: Promise<[TerrainMeta, ArrayBuffer]>): Promise<Terrain> {
  const [meta, buf] = await (pre ?? fetchTerrainData(base));
  const raw = new Int16Array(buf);
  const { nx, nz, x0, z0, cell, unit } = meta;
  const h = new Float32Array(raw.length);
  for (let i = 0; i < raw.length; i++) h[i] = raw[i] * unit;

  const pos = new Float32Array(nx * nz * 3);
  const col = new Float32Array(nx * nz * 3);
  const splat = new Float32Array(nx * nz * 4);
  const ss = THREE.MathUtils.smoothstep;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      const y = h[k];
      pos[3 * k] = x0 + i * cell;
      pos[3 * k + 1] = y;
      pos[3 * k + 2] = z0 + j * cell;
      const hx = h[j * nx + Math.min(i + 1, nx - 1)] - h[j * nx + Math.max(i - 1, 0)];
      const hz = h[Math.min(j + 1, nz - 1) * nx + i] - h[Math.max(j - 1, 0) * nx + i];
      const slope = Math.hypot(hx, hz) / (2 * cell);
      // 权重：水边泥滩 → 低地草 → 山坡林地，陡处露岩
      const mud = 1 - ss(y, 0.4, 1.1);
      const rock = ss(slope, 0.45, 0.85) * (1 - mud);
      const forest = ss(y, 6, 18) * (1 - rock) * (1 - mud);
      const grass = Math.max(0, 1 - mud - rock - forest);
      splat.set([grass, forest, rock, mud], 4 * k);
      // 宏观明暗：几十米到几百米尺度的斑块，打破贴图的重复感
      const n = 0.82 + 0.18 * valueNoise(pos[3 * k] / 180, pos[3 * k + 2] / 180)
        + 0.1 * (valueNoise(pos[3 * k] / 40, pos[3 * k + 2] / 40) - 0.5);
      col[3 * k] = n;
      col[3 * k + 1] = n;
      col[3 * k + 2] = n;
    }
  }
  const index = new Uint32Array((nx - 1) * (nz - 1) * 6);
  let t = 0;
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, d = a + nx, e = d + 1;
      index[t++] = a; index[t++] = d; index[t++] = b;
      index[t++] = b; index[t++] = d; index[t++] = e;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('splat', new THREE.BufferAttribute(splat, 4));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.computeVertexNormals();
  trackTerrainNormals(geo, nx, nz); // 以后改地形只重算改动处（terrainNormals.ts，加载第二轮）
  const mesh = new THREE.Mesh(geo, createSplatMaterial(tex));

  function heightAt(x: number, z: number): number {
    const fx = THREE.MathUtils.clamp((x - x0) / cell, 0, nx - 1.001);
    const fz = THREE.MathUtils.clamp((z - z0) / cell, 0, nz - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz);
    const u = fx - i, v = fz - j;
    const k = j * nx + i;
    return h[k] * (1 - u) * (1 - v) + h[k + 1] * u * (1 - v) + h[k + nx] * (1 - u) * v + h[k + nx + 1] * u * v;
  }

  return { mesh, meta, heightAt };
}

function hash2(i: number, j: number) {
  const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return v - Math.floor(v);
}

function valueNoise(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y);
  const u = x - i, v = y - j;
  const a = hash2(i, j), b = hash2(i + 1, j), c = hash2(i, j + 1), d = hash2(i + 1, j + 1);
  const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
  return a + (b - a) * su + (c - a) * sv + (a - b - c + d) * su * sv;
}

/**
 * 地形材质：PBR 标准材质，把贴图那一步换成四种地面按权重混合。
 * 贴图按世界坐标（米）铺，每种取两个尺度（近处细节 + 远一点的大纹理），减少重复感。
 */
/** 导出给设计页用（2026-12-04 蒋庄设计稿：地面和主场景同一套草地 / 泥地贴图） */
export function createSplatMaterial(tex: GroundTextures): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, vertexColors: true });
  const uniforms = {
    tGrass: { value: tex.grass },
    tForest: { value: tex.forest },
    tRock: { value: tex.rock },
    tMud: { value: tex.mud },
    // 近山地面颜色图（2026-12-04 宝石山"着色为主"）：一张贴图盖在 box 范围上，alpha 是盖多少（边缘、山脚渐变），见 setTerrainOverlay
    tOverlay: { value: null as THREE.Texture | null },
    overlayBox: { value: new THREE.Vector4(0, 0, 1, 1) },
    overlayOn: { value: 0 },
    // 第二张（12-05 晚吴山"着色为主"，北山占了第一张）：同样的 r 灌丛、g 裸岩、b 深浅、a 盖多少；草、岩石的色调可以另给
    tOverlay2: { value: null as THREE.Texture | null },
    overlayBox2: { value: new THREE.Vector4(0, 0, 1, 1) },
    overlayOn2: { value: 0 },
    overlayGrass2: { value: new THREE.Vector3(1.0, 1.4, 0.85) },
    overlayRock2: { value: new THREE.Vector3(0.95, 0.76, 0.62) },
    // 第三张（12-14 夕照山"着色为主"，北山、吴山占了前两张）：同样的编码，色调同北山
    tOverlay3: { value: null as THREE.Texture | null },
    overlayBox3: { value: new THREE.Vector4(0, 0, 1, 1) },
    overlayOn3: { value: 0 },
    // 第四张（12-15 灵隐、飞来峰、韬光、北高峰一带，前三张占满）：同样的编码，岩石色调可以另给（飞来峰石灰岩偏灰白）
    tOverlay4: { value: null as THREE.Texture | null },
    overlayBox4: { value: new THREE.Vector4(0, 0, 1, 1) },
    overlayOn4: { value: 0 },
    overlayRock4: { value: new THREE.Vector3(0.95, 0.76, 0.62) },
    // 第五张（12-15 三天竺一带，第四张灵隐那块再扩到上天竺太大、手机一段超 0.5 秒）：同样的编码；原地形是岩石的地方不盖（中天竺西边那面光秃坡，用户："我们渲染的话还是需要这个效果"）
    tOverlay5: { value: null as THREE.Texture | null },
    overlayBox5: { value: new THREE.Vector4(0, 0, 1, 1) },
    overlayOn5: { value: 0 },
  };
  mat.userData.overlay = uniforms;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 splat;\nvarying vec4 vSplat;\nvarying vec3 vGroundPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSplat = splat;\nvGroundPos = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D tGrass, tForest, tRock, tMud, tOverlay, tOverlay2, tOverlay3, tOverlay4, tOverlay5;
uniform vec4 overlayBox, overlayBox2, overlayBox3, overlayBox4, overlayBox5;
uniform float overlayOn, overlayOn2, overlayOn3, overlayOn4, overlayOn5;
uniform vec3 overlayGrass2, overlayRock2, overlayRock4;
varying vec4 vSplat;
varying vec3 vGroundPos;
vec3 twoScale(sampler2D t, vec2 p, float near, float far) {
  // 远尺度的贴图转一个角度，两层的格子错开
  vec2 q = mat2(0.8, -0.6, 0.6, 0.8) * p;
  return mix(texture2D(t, p / near).rgb, texture2D(t, q / far).rgb, 0.45);
}`)
      .replace('#include <map_fragment>', `
vec2 gp = vGroundPos.xz;
vec4 w = vSplat / max(vSplat.x + vSplat.y + vSplat.z + vSplat.w, 1e-3);
// 草地贴图反照率只有 0.11，色调按线性值放大到约 0.16（春天草地 0.15–0.2，2026-12-01）
vec3 ground = twoScale(tGrass, gp, 5.0, 41.0) * vec3(1.0, 1.4, 0.85) * w.x
            + twoScale(tForest, gp, 6.0, 47.0) * vec3(0.50, 0.62, 0.40) * w.y
            + twoScale(tRock, gp, 7.0, 53.0) * vec3(0.75) * w.z
            + twoScale(tMud, gp, 4.0, 29.0) * w.w;
if (overlayOn > 0.5) {
  vec2 ouv = (gp - overlayBox.xy) / (overlayBox.zw - overlayBox.xy);
  if (ouv.x >= 0.0 && ouv.x <= 1.0 && ouv.y >= 0.0 && ouv.y <= 1.0) {
    // 覆盖图（12-04 第二版）：r = 灌丛、g = 裸岩、b = 深浅、a = 盖多少。用的仍是地形的细贴图（林地、岩石、草地），
    // 近看有纹理；第一版把颜色图直接当地面颜色，1.25 米一个像素，近看一块块糊（用户："保俶塔下面的陆地分辨率太粗"）
    vec4 o = texture2D(tOverlay, vec2(ouv.x, 1.0 - ouv.y));
    float wr = o.g, ws = o.r * (1.0 - o.g), wg = (1.0 - o.r) * (1.0 - o.g);
    vec3 og = twoScale(tGrass, gp, 5.0, 41.0) * vec3(1.0, 1.4, 0.85) * wg
            + vec3(0.04, 0.082, 0.029) * (0.55 + 1.3 * dot(twoScale(tForest, gp, 6.0, 47.0), vec3(0.3, 0.59, 0.11))) * ws // 灌丛：深绿，只借林地贴图的明暗（12-04 用户："远处看像发霉了一样，搞成深绿色就好"——原来整张林地贴图压暗，偏灰褐）
            + twoScale(tRock, gp, 7.0, 53.0) * vec3(0.95, 0.76, 0.62) * wr;
    ground = mix(ground, og * (0.8 + 0.4 * o.b), o.a); // 深浅幅度收小（原来 0.5–1.5 倍，远看一块块斑） // 灌丛压得很深、岩石偏红：远看要和效果图一样有一圈深色灌丛（第一次调成 0.36 远看看不出）
  }
}
if (overlayOn2 > 0.5) {
  vec2 ouv = (gp - overlayBox2.xy) / (overlayBox2.zw - overlayBox2.xy);
  if (ouv.x >= 0.0 && ouv.x <= 1.0 && ouv.y >= 0.0 && ouv.y <= 1.0) {
    vec4 o = texture2D(tOverlay2, vec2(ouv.x, 1.0 - ouv.y));
    float wr = o.g, ws = o.r * (1.0 - o.g), wg = (1.0 - o.r) * (1.0 - o.g);
    vec3 og = twoScale(tGrass, gp, 5.0, 41.0) * overlayGrass2 * wg
            + vec3(0.04, 0.082, 0.029) * (0.55 + 1.3 * dot(twoScale(tForest, gp, 6.0, 47.0), vec3(0.3, 0.59, 0.11))) * ws
            + twoScale(tRock, gp, 7.0, 53.0) * overlayRock2 * wr;
    ground = mix(ground, og * (0.8 + 0.4 * o.b), o.a);
  }
}
if (overlayOn3 > 0.5) {
  vec2 ouv = (gp - overlayBox3.xy) / (overlayBox3.zw - overlayBox3.xy);
  if (ouv.x >= 0.0 && ouv.x <= 1.0 && ouv.y >= 0.0 && ouv.y <= 1.0) {
    vec4 o = texture2D(tOverlay3, vec2(ouv.x, 1.0 - ouv.y));
    float wr = o.g, ws = o.r * (1.0 - o.g), wg = (1.0 - o.r) * (1.0 - o.g);
    vec3 og = twoScale(tGrass, gp, 5.0, 41.0) * vec3(1.0, 1.4, 0.85) * wg
            + vec3(0.04, 0.082, 0.029) * (0.55 + 1.3 * dot(twoScale(tForest, gp, 6.0, 47.0), vec3(0.3, 0.59, 0.11))) * ws
            + twoScale(tRock, gp, 7.0, 53.0) * vec3(0.95, 0.76, 0.62) * wr;
    ground = mix(ground, og * (0.8 + 0.4 * o.b), o.a);
  }
}
if (overlayOn4 > 0.5) {
  vec2 ouv = (gp - overlayBox4.xy) / (overlayBox4.zw - overlayBox4.xy);
  if (ouv.x >= 0.0 && ouv.x <= 1.0 && ouv.y >= 0.0 && ouv.y <= 1.0) {
    vec4 o = texture2D(tOverlay4, vec2(ouv.x, 1.0 - ouv.y));
    float wr = o.g, ws = o.r * (1.0 - o.g), wg = (1.0 - o.r) * (1.0 - o.g);
    vec3 og = twoScale(tGrass, gp, 5.0, 41.0) * vec3(1.0, 1.4, 0.85) * wg
            + vec3(0.04, 0.082, 0.029) * (0.55 + 1.3 * dot(twoScale(tForest, gp, 6.0, 47.0), vec3(0.3, 0.59, 0.11))) * ws
            + twoScale(tRock, gp, 7.0, 53.0) * overlayRock4 * wr;
    ground = mix(ground, og * (0.8 + 0.4 * o.b), o.a);
  }
}
if (overlayOn5 > 0.5) {
  vec2 ouv = (gp - overlayBox5.xy) / (overlayBox5.zw - overlayBox5.xy);
  if (ouv.x >= 0.0 && ouv.x <= 1.0 && ouv.y >= 0.0 && ouv.y <= 1.0) {
    vec4 o = texture2D(tOverlay5, vec2(ouv.x, 1.0 - ouv.y));
    float wr = o.g, ws = o.r * (1.0 - o.g), wg = (1.0 - o.r) * (1.0 - o.g);
    vec3 og = twoScale(tGrass, gp, 5.0, 41.0) * vec3(1.0, 1.4, 0.85) * wg
            + vec3(0.04, 0.082, 0.029) * (0.55 + 1.3 * dot(twoScale(tForest, gp, 6.0, 47.0), vec3(0.3, 0.59, 0.11))) * ws
            + twoScale(tRock, gp, 7.0, 53.0) * vec3(0.95, 0.76, 0.62) * wr;
    ground = mix(ground, og * (0.8 + 0.4 * o.b), o.a * (1.0 - smoothstep(0.15, 0.6, w.z))); // 原地形岩石处不盖，边是软的
  }
}
diffuseColor.rgb *= ground;`);
  };
  mat.customProgramCacheKey = () => 'terrain-splat';
  return mat;
}

/** 高度场范围以外的平地，一直铺到雾里，免得看见地形的边。中间挖掉高度场那一块。 */
export function createOuterGround(meta: TerrainMeta, color: THREE.Color): THREE.Mesh {
  const W = 60000;
  const x1 = meta.x0 + meta.cell * (meta.nx - 1);
  const z1 = meta.z0 + meta.cell * (meta.nz - 1);
  const shape = new THREE.Shape([
    new THREE.Vector2(-W, -W), new THREE.Vector2(W, -W), new THREE.Vector2(W, W), new THREE.Vector2(-W, W),
  ]);
  // Shape 在 xy 平面，转到 xz 平面时 y → -z
  shape.holes.push(new THREE.Path([
    new THREE.Vector2(meta.x0, -meta.z0), new THREE.Vector2(meta.x0, -z1),
    new THREE.Vector2(x1, -z1), new THREE.Vector2(x1, -meta.z0),
  ]));
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.92, color }));
  mesh.position.y = 0.8;
  return mesh;
}

/** 给地形叠一张地面颜色图（近山着色为主，2026-12-04）：box = [x0, z0, x1, z1]（世界米），贴图第 0 行是 z0；alpha = 盖多少 */
export function setTerrainOverlay(mesh: THREE.Mesh, tex: THREE.Texture, box: [number, number, number, number], slot: 1 | 2 | 3 | 4 | 5 = 1, tint?: { grass?: [number, number, number]; rock?: [number, number, number] }): void {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const u = (mesh.material as THREE.MeshStandardMaterial).userData.overlay as Record<string, { value: any }> | undefined;
  if (!u) return;
  const k = slot === 1 ? '' : String(slot);
  u['tOverlay' + k].value = tex; (u['overlayBox' + k].value as THREE.Vector4).set(box[0], box[1], box[2], box[3]); u['overlayOn' + k].value = 1;
  if (slot === 2 && tint?.grass) (u.overlayGrass2.value as THREE.Vector3).set(...tint.grass);
  if (slot === 2 && tint?.rock) (u.overlayRock2.value as THREE.Vector3).set(...tint.rock);
  if (slot === 4 && tint?.rock) (u.overlayRock4.value as THREE.Vector3).set(...tint.rock);
}
