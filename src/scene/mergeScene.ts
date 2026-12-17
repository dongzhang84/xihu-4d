import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PERF_LAYER_BITS } from './perfTier';

/**
 * 主地图生成完以后，把各景点的静态网格按材质合并（2026-12-06，docs/performance/性能诊断和优化-2026-12-06.md 第 10 节第 2 步）。
 *
 * 为什么：12-04 以后新景点每处几百个零散网格（墙、瓦、柱、窗、栏杆各一个），全场 1.5 万个，每帧 5–6 万次绘制调用，CPU 跟不上。
 *
 * 怎么合：
 * - 范围（scope）：scene 的每个直接子物件各自一个范围，导航拾取用的物件（pickables）也各自一个范围。网格归最近的那个范围，合并后的网格挂回这个范围的根，拾取照常。
 * - 分组键：材质“长得一样”（参数相同，不按对象；各构件各自 new 的同色墙、瓦合成一种）、图层、投影受影设置、渲染顺序、顶点属性（名字、分量、类型）、有没有索引，再加约 50 米一格的空间分块（整块合并会让视锥剔除失效）。
 * - 同一个几何体对象、同一种材质出现 4 次以上的（柱子、立柱这类共用几何体的），转成实例化，不复制几何体。
 * - 镜像放置（世界矩阵行列式 < 0）的网格，烘焙到合并网格里时把三角形顶点顺序反过来（three.js 原来是按物体翻正反面的）。
 * - 一组里只有一个的不动。
 * 不动的：实例化网格、多材质网格、透明的（要按物体排序）、有变形目标的、自带 onBeforeRender 的（水面倒影）、隐藏的、交错存储的顶点属性、
 *   ShaderMaterial、带 userData.noMerge 的，以及调用方给的 exclude（主地形、植被组、天空、云）。
 * 合完后各房子的 userData.kind、名字没了：主地图上的自查（check.mjs、__xihu.coplanar、eaveCorners）要用 ?nomerge。
 */
export type MergeStats = { scopes: number; before: number; after: number; merged: number; instanced: number; flipped: number; skip: Record<string, number>; single: number };

const keyCache = new WeakMap<THREE.Material, string>();
/** 材质 userData 里代码会读到的项（2026-12-06 全库 grep：envScale 接天光，roof、vege 调试显示，其余是生成时用的）；别的项不影响任何东西，不进分组键。
 *  材质名字也不进：各景点给同一种墙起不同名字，按名字分就合不到一起 */
const UD_KEYS = ['envScale', 'roof', 'vege', 'revet', 'stoneBase', 'overlay', 'door', 'kind', 'noCastShadow', 'noReceiveShadow', 'noMerge'];
// 对象值（地形材质的 overlay 存着叠加贴图）按对象身份比，不 JSON.stringify：贴图转 JSON 会把整张图编码一遍，
// 普通电脑模拟上第一次合并光这一项就 0.6 秒（2026-12-08 Part XI 剖析）。用到对象值的只有地形材质（吴山等局部地面共用同一个），按身份和按内容分组一样
const objId = new WeakMap<object, number>(); let objN = 0;
const udVal = (v: unknown) => (v !== null && typeof v === 'object' ? 'o#' + (objId.get(v) ?? (objId.set(v, ++objN), objN)) : JSON.stringify(v));
const udKey = (u: Record<string, unknown>) => UD_KEYS.map((k) => (k in u ? k + '=' + udVal(u[k]) : '')).join(';');
function matKey(m: THREE.Material): string {
  const hit = keyCache.get(m); if (hit) return hit;
  const q = m as THREE.MeshStandardMaterial & { [k: string]: unknown }, tex = (t: unknown) => texKey(t as THREE.Texture | null);
  const custom = q.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile || (m as THREE.ShaderMaterial).isShaderMaterial || q.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey;
  const col = (c: THREE.Color | undefined) => (c ? `${c.r}/${c.g}/${c.b}` : '-'); // 浮点原值：getHexString 会压成 8 位、大于 1 的截成 ff（西泠桥、断桥的石色都 > 1，12-06 合错过）
  const parts: unknown[] = [q.type, col(q.color), col(q.emissive), col((q as unknown as THREE.MeshPhysicalMaterial).sheenColor), col((q as unknown as THREE.MeshPhongMaterial).specular), q.emissiveIntensity, q.roughness, q.metalness, q.side, q.shadowSide, q.vertexColors, q.flatShading, q.wireframe, q.fog,
    q.polygonOffset, q.polygonOffsetFactor, q.polygonOffsetUnits, q.depthWrite, q.depthTest, q.depthFunc, q.colorWrite, q.blending, q.opacity, q.alphaTest, q.alphaToCoverage, q.premultipliedAlpha, q.dithering, q.toneMapped,
    tex(q.map), tex(q.normalMap), q.normalMapType, q.normalScale?.x, q.normalScale?.y, tex(q.roughnessMap), tex(q.metalnessMap), tex(q.bumpMap), q.bumpScale, tex(q.aoMap), q.aoMapIntensity, tex(q.alphaMap), tex(q.emissiveMap),
    tex(q.lightMap), tex(q.displacementMap), tex(q.envMap), q.envMapIntensity, q.envMapRotation ? (q.envMapRotation as THREE.Euler).toArray().join('/') : '', JSON.stringify(q.defines ?? {}), udKey(q.userData), custom ? q.uuid : ''];
  // 其余 three.js 公开属性（换了版本多出来的）也比一下，防止漏掉影响画面的参数
  const k = parts.join(',');
  keyCache.set(m, k);
  return k;
}

/** 贴图的身份：内容（同一个 Source，或生成函数标的 userData.srcKey：同参数画出来逐像素相同）+ 采样参数。
 *  内容和采样都相同的两张贴图画出来一样，合并时用其中一张（2026-12-06：各景点各自生成的同一种做旧墙，原来按对象分合不到一起） */
function texKey(t: THREE.Texture | null | undefined): string {
  if (!t) return '-';
  if ((t as THREE.Texture & { isRenderTargetTexture?: boolean }).isRenderTargetTexture || (t as THREE.VideoTexture).isVideoTexture) return t.uuid;
  t.updateMatrix();
  const src = (t.userData?.srcKey as string | undefined) ?? t.source.uuid;
  return [src, t.mapping, t.channel, t.wrapS, t.wrapT, t.magFilter, t.minFilter, t.anisotropy, t.format, t.internalFormat, t.type, t.colorSpace, t.flipY, t.generateMipmaps, t.premultiplyAlpha, t.unpackAlignment, t.matrix.elements.join('/'), t.version > 0 || src.startsWith('url:') ? 'v' : ''].join(':'); // 按网址认的照片：加载完没有不影响分组（12-10，sharedTextures.ts）
}

function attrKey(g: THREE.BufferGeometry): string | null {
  const ks = Object.keys(g.attributes).sort(), out: string[] = [];
  for (const k of ks) {
    const a = g.getAttribute(k) as THREE.BufferAttribute & { isInterleavedBufferAttribute?: boolean; gpuType?: number };
    if (a.isInterleavedBufferAttribute) return null;
    out.push(`${k}:${a.itemSize}:${a.normalized}:${a.array.constructor.name}:${a.gpuType ?? ''}`);
  }
  return out.join(',') + (g.index ? '|idx' : '|flat');
}

const defaultBeforeRender = THREE.Object3D.prototype.onBeforeRender, defaultAfterRender = THREE.Object3D.prototype.onAfterRender;

/** 烘焙：几何体变到范围根的局部坐标；行列式 < 0 时三角形顶点顺序反过来 */
function bake(src: THREE.BufferGeometry, m: THREE.Matrix4): { g: THREE.BufferGeometry; flipped: boolean } {
  const g = src.clone(); g.clearGroups(); g.morphAttributes = {};
  const dr = src.drawRange;
  if (dr.start !== 0 || (dr.count !== Infinity && dr.count < (src.index ? src.index.count : src.getAttribute('position').count))) throw new Error('drawRange');
  g.setDrawRange(0, Infinity);
  g.applyMatrix4(m);
  const flipped = m.determinant() < 0;
  if (flipped) {
    if (g.index) { const ix = g.index.array as Uint16Array | Uint32Array, n = ix.length - (ix.length % 3); for (let i = 0; i < n; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } g.index.needsUpdate = true; }
    else for (const k of Object.keys(g.attributes)) {
      const a = g.getAttribute(k) as THREE.BufferAttribute, s = a.itemSize, arr = a.array as unknown as number[], n = a.count - (a.count % 3);
      for (let v = 0; v < n; v += 3) for (let c = 0; c < s; c++) { const p = (v + 1) * s + c, q2 = (v + 2) * s + c, t = arr[p]; arr[p] = arr[q2]; arr[q2] = t; }
      a.needsUpdate = true;
    }
  }
  return { g, flipped };
}

const DEBUG: Record<string, unknown>[] | null = typeof location !== 'undefined' && location.search.includes('mergedebug') ? ((window as unknown as { __mergeSingles: Record<string, unknown>[] }).__mergeSingles = []) : null;
export function mergeScene(scene: THREE.Scene, opt: { exclude: Set<THREE.Object3D>; pickables?: THREE.Object3D[]; done?: WeakSet<THREE.Object3D>; cell?: number; coarse?: number; heavyTris?: number; minInstances?: number; label?: string }): MergeStats {
  const cell = opt.cell ?? 50, coarse = opt.coarse ?? 1500, heavyTris = opt.heavyTris ?? 30000, minInst = opt.minInstances ?? 4, done = opt.done ?? new WeakSet();
  const st: MergeStats = { scopes: 0, before: 0, after: 0, merged: 0, instanced: 0, flipped: 0, skip: {}, single: 0 };
  const why = (k: string) => { st.skip[k] = (st.skip[k] ?? 0) + 1; };
  scene.updateMatrixWorld(true);
  // 范围：导航拾取物件各自一个（合并后挂回它自己，双击拾取照常）；其余所有景点合成一个全场范围，合并后的网格挂到新的“合并网格”组
  // （按景点分开合，同一种墙、瓦散在几百个顶层物件里合不到一起：12-06 第一版 1.5 万 → 6600 个网格，跨景点合以后再降）
  const tops = scene.children.filter((ch) => !opt.exclude.has(ch) && !done.has(ch));
  const picks = new Set<THREE.Object3D>();
  for (const p of opt.pickables ?? []) { let top: THREE.Object3D | null = p; while (top && top.parent !== scene) top = top.parent; if (top && tops.includes(top)) picks.add(p); }
  const global = new THREE.Group(); global.name = '合并网格' + (opt.label ? `（${opt.label}）` : '');
  const scopeOf = (o: THREE.Object3D): THREE.Object3D => { for (let q: THREE.Object3D | null = o; q; q = q.parent) if (picks.has(q)) return q; return global; };
  const visibleUp = (o: THREE.Object3D) => { for (let q: THREE.Object3D | null = o; q; q = q.parent) if (!q.visible) return false; return true; };
  const excluded = (o: THREE.Object3D) => { for (let q: THREE.Object3D | null = o; q; q = q.parent) if (opt.exclude.has(q)) return true; return false; };

  type Item = { o: THREE.Mesh; rel: THREE.Matrix4 };
  const byScope = new Map<THREE.Object3D, Item[]>();
  const inv = new Map<THREE.Object3D, THREE.Matrix4>([[global, new THREE.Matrix4().copy(scene.matrixWorld).invert()]]);
  for (const p of picks) inv.set(p, new THREE.Matrix4().copy(p.matrixWorld).invert());
  const box = new THREE.Box3(), ctr = new THREE.Vector3();
  for (const T of tops) T.traverse((o) => {
    if (!(o as THREE.Mesh).isMesh) return;
    const m = o as THREE.Mesh;
    st.before++;
    if ((m as THREE.InstancedMesh).isInstancedMesh) return why('实例化');
    if ((m as THREE.SkinnedMesh).isSkinnedMesh || !m.material) return why('其他');
    if (Array.isArray(m.material)) return why('多材质');
    const mat = m.material as THREE.Material;
    if (mat.transparent) return why('透明');
    if ((mat as THREE.ShaderMaterial).isShaderMaterial) return why('着色器材质');
    if (m.userData.noMerge || excluded(m)) return why('排除');
    if (!visibleUp(m)) return why('隐藏');
    if (m.onBeforeRender !== defaultBeforeRender || m.onAfterRender !== defaultAfterRender) return why('渲染钩子');
    if (m.children.length) return why('有子物件');
    if (picks.has(m)) return why('拾取根');
    const g = m.geometry as THREE.BufferGeometry;
    if (!g.getAttribute('position') || Object.keys(g.morphAttributes).length || !m.frustumCulled) return why('几何体');
    if (!attrKey(g)) return why('交错属性');
    const S = scopeOf(m);
    (byScope.get(S) ?? byScope.set(S, []).get(S)!).push({ o: m, rel: new THREE.Matrix4().multiplyMatrices(inv.get(S)!, m.matrixWorld) });
  });
  st.scopes = picks.size + 1;
  const scopeSet = new Set<THREE.Object3D>([...tops]);

  for (const [S, items] of byScope) {
    // 空间分块：网格包围盒中心落在哪个 cell × cell 的格子（世界坐标）
    const cellOf = (m: THREE.Mesh, size = cell) => {
      const g = m.geometry as THREE.BufferGeometry; if (!g.boundingBox) g.computeBoundingBox();
      box.copy(g.boundingBox!).applyMatrix4(m.matrixWorld).getCenter(ctr);
      return `${Math.floor(ctr.x / size)},${Math.floor(ctr.z / size)}`;
    };
    const flags = (m: THREE.Mesh) => [m.layers.mask & ~PERF_LAYER_BITS, m.renderOrder, m.castShadow, m.receiveShadow, !!m.userData.noCastShadow, !!m.userData.noReceiveShadow].join(',');
    // 1) 实例化：同一几何体对象 + 同一种材质 + 同一组设置，同一块里 ≥ minInst 个，且没有镜像
    const inst = new Map<string, Item[]>();
    for (const it of items) {
      if (it.rel.determinant() <= 0) continue;
      const k = (it.o.geometry as THREE.BufferGeometry).uuid + '|' + matKey(it.o.material as THREE.Material) + '|' + flags(it.o) + '|' + cellOf(it.o);
      (inst.get(k) ?? inst.set(k, []).get(k)!).push(it);
    }
    const used = new Set<THREE.Mesh>();
    for (const list of inst.values()) {
      if (list.length < minInst) continue;
      const f = list[0].o, im = new THREE.InstancedMesh(f.geometry, f.material, list.length);
      list.forEach((it, i) => { im.setMatrixAt(i, it.rel); used.add(it.o); });
      im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.computeBoundingBox();
      im.layers.mask = f.layers.mask & ~PERF_LAYER_BITS; im.renderOrder = f.renderOrder; im.castShadow = f.castShadow; im.receiveShadow = f.receiveShadow;
      im.userData = { noCastShadow: f.userData.noCastShadow, noReceiveShadow: f.userData.noReceiveShadow, merged: list.length };
      im.name = `实例（${f.name || f.type} 等 ${list.length} 个）`;
      for (const it of list) it.o.removeFromParent();
      S.add(im); st.instanced += list.length; st.after++;
    }
    // 2) 合并：其余的按材质参数 + 设置 + 顶点属性 + 分块分组
    // 分块按轻重（12-06：一律 50 米时，同一种材质散在各处、每格只剩一个，2700 个合不了）：同一种加起来三角形少于 heavyTris 的用 coarse 米的大格，
    // 多的才按 cell 米分块（大块才值得视锥剔除）
    const tris = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    const pre = new Map<string, Item[]>();
    for (const it of items) {
      if (used.has(it.o)) continue;
      const k = matKey(it.o.material as THREE.Material) + '|' + flags(it.o) + '|' + attrKey(it.o.geometry as THREE.BufferGeometry);
      (pre.get(k) ?? pre.set(k, []).get(k)!).push(it);
    }
    const bins = new Map<string, Item[]>();
    for (const [k0, list] of pre) {
      const heavy = list.reduce((n, it) => n + tris(it.o.geometry as THREE.BufferGeometry), 0) >= heavyTris;
      for (const it of list) { const k = k0 + '|' + (heavy ? cellOf(it.o) : 'c' + cellOf(it.o, coarse)); (bins.get(k) ?? bins.set(k, []).get(k)!).push(it); }
    }
    for (const list of bins.values()) {
      if (list.length < 2) { st.after++; st.single++; if (DEBUG) DEBUG.push({ name: list[0].o.name, parent: list[0].o.parent?.name, key: matKey(list[0].o.material as THREE.Material), attr: attrKey(list[0].o.geometry as THREE.BufferGeometry), tris: ((list[0].o.geometry as THREE.BufferGeometry).index?.count ?? (list[0].o.geometry as THREE.BufferGeometry).getAttribute('position').count) / 3 }); continue; }
      const geos: THREE.BufferGeometry[] = [];
      let ok = true;
      for (const it of list) { try { const b = bake(it.o.geometry as THREE.BufferGeometry, it.rel); if (b.flipped) st.flipped++; geos.push(b.g); } catch { ok = false; break; } }
      const merged = ok ? mergeGeometries(geos) : null;
      for (const g of geos) g.dispose();
      if (!merged) { st.after += list.length; continue; }
      merged.computeBoundingSphere(); merged.computeBoundingBox();
      const f = list[0].o, mesh = new THREE.Mesh(merged, f.material);
      mesh.layers.mask = f.layers.mask & ~PERF_LAYER_BITS; mesh.renderOrder = f.renderOrder; mesh.castShadow = f.castShadow; mesh.receiveShadow = f.receiveShadow;
      mesh.userData = { noCastShadow: f.userData.noCastShadow, noReceiveShadow: f.userData.noReceiveShadow, merged: list.length };
      mesh.name = `合并（${f.name || f.type} 等 ${list.length} 个）`;
      for (const it of list) it.o.removeFromParent();
      S.add(mesh); st.merged += list.length; st.after++;
    }
  }
  // 材质去重（2026-12-06）：没合并的网格（独一份、实例化、多材质）也把参数相同的材质换成同一个对象。
  // 倒影画到离屏缓冲区（色彩空间、色调映射和主画面不同），three.js 进出一次就要给每个材质对象重挑一次着色器；材质对象越少越省
  const rep = new Map<string, THREE.Material>();
  const canon = (m: THREE.Material) => { const k = matKey(m); const r = rep.get(k); if (r) return r; rep.set(k, m); return m; };
  let swapped = 0;
  for (const T of [...tops, global]) T.traverse((o) => {
    const mm = o as THREE.Mesh; if (!mm.isMesh || excluded(mm) || !mm.material) return;
    if (Array.isArray(mm.material)) { mm.material = mm.material.map((m) => { const r = canon(m); if (r !== m) swapped++; return r; }); return; }
    const r = canon(mm.material as THREE.Material); if (r !== mm.material) { mm.material = r; swapped++; }
  });
  st.skip['材质换成同一个'] = swapped;
  if (global.children.length) scene.add(global);
  for (const T of tops) done.add(T);
  done.add(global);
  // 被合掉的原网格：几何体已经没有别的网格用的就释放（杭州城边生成边画，原网格可能已经上传到显卡）
  const live = new Set<THREE.BufferGeometry>(); scene.traverse((o) => { const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined; if (g) live.add(g); });
  for (const items of byScope.values()) for (const it of items) { const g = it.o.geometry as THREE.BufferGeometry; if (!it.o.parent && !live.has(g)) { g.dispose(); live.add(g); } }
  // 之后：这些顶层物件和合并网格组里还剩多少网格
  let after = 0; for (const T of [...scopeSet, global]) T.traverse((o) => { if ((o as THREE.Mesh).isMesh) after++; });
  st.after = after;
  return st;
}
