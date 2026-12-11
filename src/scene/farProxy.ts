import * as THREE from 'three';

/**
 * 远处的景点画简单版（2026-12-10 手机精简 3D 和加载 Part VI 第 2 节第 2 项，只给手机精简版 ?lite 用）。
 *
 * 为什么：手机上 CPU 卡在发画命令。孤山公园一处 113 块网格、103 种材质，前面已经按材质合过，剩下每块颜色或贴图都不一样，合不下去，
 * 从断桥看过去它在几百米外，每帧还要画 230 次。
 *
 * 做法：每处景点（场景的一个直接子物件）生成完以后，把里面的房子、墙、亭子、石头等合成一块“远看版”：
 * - 每种材质换成一个颜色：材质颜色 × 贴图的平均色（× 顶点色），写在顶点上。远处看不出贴图的纹理。
 * - 顶点按 0.6 米的格子聚成一个（格子里的点取平均），缩成一点的三角形丢掉。300 米外一个像素约 0.4 米，看不出来，顶点和三角形少很多。
 * - 不存法线，材质用平面着色（按三角形算明暗）。
 * - 局部地面（主地形材质）、水面、透明的、实例化的（树、草）、自己写着色器的，都不进远看版，照原样画。
 * 镜头离这处景点（包围球表面）超过 FAR 米，藏起进了远看版的那些网格、露出远看版。回到 FAR − 30 米以内换回来（两个门槛，免得在边上来回跳）。
 * 一处景点远了只画 1 次（阴影里也是 1 次）。远看版不参与点选、落点（raycast 空）。
 */
const CELL = 0.6, FAR = 300, NEAR = FAR - 30;

type Unit = { name: string; center: THREE.Vector3; radius: number; detail: THREE.Object3D[]; far: THREE.Mesh; isFar: boolean };

const texAvg = new Map<string, THREE.Color>();
function avgColorOf(tex: THREE.Texture | null | undefined): THREE.Color | null {
  if (!tex) return null;
  const key = tex.source?.uuid ?? tex.uuid;
  const hit = texAvg.get(key); if (hit) return hit;
  const img = tex.image as (CanvasImageSource & { width?: number; height?: number; data?: ArrayLike<number> }) | undefined;
  let c: THREE.Color | null = null;
  try {
    if (img && (img as { data?: unknown }).data && (img as { width?: number }).width) { // DataTexture
      const d = (img as { data: ArrayLike<number> }).data, n = d.length / 4; let r = 0, g = 0, b = 0; const step = Math.max(1, Math.floor(n / 4096));
      let k = 0; for (let i = 0; i < n; i += step, k++) { r += d[4 * i]; g += d[4 * i + 1]; b += d[4 * i + 2]; }
      const s = d instanceof Float32Array ? 1 : 255; c = new THREE.Color(r / k / s, g / k / s, b / k / s);
      if (tex.colorSpace === THREE.SRGBColorSpace) c.convertSRGBToLinear();
    } else if (img) {
      // 64×64 个点按最近点取（不平滑）再平均（12-10：原来缩到 8×8 让浏览器平滑，偶尔差 1 级，远看版颜色和几何指纹跟着变）
      const S = 64, cv = document.createElement('canvas'); cv.width = cv.height = S; const x = cv.getContext('2d', { willReadFrequently: true })!;
      x.imageSmoothingEnabled = false; x.drawImage(img, 0, 0, S, S); const d = x.getImageData(0, 0, S, S).data; let r = 0, g = 0, b = 0;
      for (let i = 0; i < S * S; i++) { r += d[4 * i]; g += d[4 * i + 1]; b += d[4 * i + 2]; }
      c = new THREE.Color(r / (S * S) / 255, g / (S * S) / 255, b / (S * S) / 255);
      if (tex.colorSpace === THREE.SRGBColorSpace) c.convertSRGBToLinear();
    }
  } catch { c = null; }
  if (c) texAvg.set(key, c);
  return c;
}

function eligible(o: THREE.Object3D, terrainMat: THREE.Material): o is THREE.Mesh {
  const m = o as THREE.Mesh;
  if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || (m as unknown as { isSkinnedMesh?: boolean }).isSkinnedMesh) return false;
  if (/局部地面|水面|倒影/.test(m.name)) return false;
  const g = m.geometry as THREE.BufferGeometry;
  if (!g?.attributes?.position || g.morphAttributes?.position) return false;
  if ((g as THREE.InstancedBufferGeometry).isInstancedBufferGeometry) return false;
  const ms = Array.isArray(m.material) ? m.material : [m.material];
  for (const mt of ms) {
    if (!mt || mt === terrainMat || mt.transparent || (mt as THREE.ShaderMaterial).isShaderMaterial || !(mt as THREE.MeshStandardMaterial).color) return false;
    if ((mt as THREE.Material & { alphaTest?: number }).alphaTest > 0) return false;
  }
  let p: THREE.Object3D | null = m; while (p) { if (!p.visible) return false; p = p.parent; }
  return true;
}

/** 给一处景点做远看版。没东西可合（少于 4 块）返回 null */
// 写成生成器，每合完一块网格 yield（12-10 加载停顿：大景点一处 0.3–0.5 秒，手机速度）。段之间只动局部变量，结果和一口气跑逐位相同
function* buildUnit(root: THREE.Object3D, terrainMat: THREE.Material, farMat: THREE.Material): Generator<void, Unit | null, void> {
  const meshes: THREE.Mesh[] = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => { if (eligible(o, terrainMat)) meshes.push(o); });
  if (meshes.length < 4) return null;
  const cl = new Map<number, number>(); const sum: number[] = []; // 每个格子：x, y, z, r, g, b, n
  const tris: number[] = []; const seen = new Set<string>();
  const v = new THREE.Vector3(), col = new THREE.Color();
  const box = new THREE.Box3();
  const clusterOf = (x: number, y: number, z: number, r: number, g: number, b: number) => {
    const ix = Math.floor(x / CELL) + 16384, iy = Math.floor(y / CELL) + 16384, iz = Math.floor(z / CELL) + 16384, key = (ix * 32768 + iy) * 32768 + iz;
    let id = cl.get(key);
    if (id === undefined) { id = sum.length / 7; cl.set(key, id); sum.push(0, 0, 0, 0, 0, 0, 0); }
    const o = id * 7; sum[o] += x; sum[o + 1] += y; sum[o + 2] += z; sum[o + 3] += r; sum[o + 4] += g; sum[o + 5] += b; sum[o + 6]++;
    return id;
  };
  for (const m of meshes) {
    const g = m.geometry as THREE.BufferGeometry, pa = g.getAttribute('position') as THREE.BufferAttribute, ca = g.getAttribute('color') as THREE.BufferAttribute | undefined;
    const ms = Array.isArray(m.material) ? m.material : [m.material];
    const baseOf = ms.map((mt) => { const s = mt as THREE.MeshStandardMaterial; const c = s.color.clone(); const t = avgColorOf(s.map); if (t) c.multiply(t); return c; });
    const groups = g.groups.length && Array.isArray(m.material) ? g.groups : [{ start: 0, count: g.index ? g.index.count : pa.count, materialIndex: 0 }];
    const ix = g.index;
    const ids = new Int32Array(pa.count).fill(-1);
    for (const gr of groups) {
      const base = baseOf[gr.materialIndex ?? 0] ?? baseOf[0];
      const end = Math.min(gr.start + gr.count, ix ? ix.count : pa.count);
      for (let t = gr.start; t + 2 < end; t += 3) {
        const c3: number[] = [];
        for (let k = 0; k < 3; k++) {
          const vi = ix ? ix.getX(t + k) : t + k;
          let id = ids[vi];
          if (id < 0) {
            v.fromBufferAttribute(pa, vi).applyMatrix4(m.matrixWorld); box.expandByPoint(v);
            col.copy(base); if (ca) col.multiply(new THREE.Color(ca.getX(vi), ca.getY(vi), ca.getZ(vi)));
            id = ids[vi] = clusterOf(v.x, v.y, v.z, col.r, col.g, col.b);
          }
          c3.push(id);
        }
        if (c3[0] === c3[1] || c3[1] === c3[2] || c3[0] === c3[2]) continue;
        // 同一个三角形（同三点同朝向）只留一个
        const a = Math.min(...c3), ai = c3.indexOf(a), k3 = `${a},${c3[(ai + 1) % 3]},${c3[(ai + 2) % 3]}`;
        if (seen.has(k3)) continue; seen.add(k3);
        tris.push(c3[0], c3[1], c3[2]);
      }
    }
    yield;
  }
  if (!tris.length) return null;
  const n = sum.length / 7, P = new Float32Array(n * 3), C = new Uint8Array(n * 4);
  const lin2s = (x: number) => Math.round(255 * Math.min(1, Math.max(0, x)));
  for (let i = 0; i < n; i++) {
    const o = i * 7, w = sum[o + 6]; P[3 * i] = sum[o] / w; P[3 * i + 1] = sum[o + 1] / w; P[3 * i + 2] = sum[o + 2] / w;
    // 顶点色按线性存（three 顶点色是线性的），8 位，暗处略粗，远处看不出
    C[4 * i] = lin2s(Math.sqrt(sum[o + 3] / w)); C[4 * i + 1] = lin2s(Math.sqrt(sum[o + 4] / w)); C[4 * i + 2] = lin2s(Math.sqrt(sum[o + 5] / w)); C[4 * i + 3] = 255;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(C, 4, true));
  geo.setIndex(new THREE.BufferAttribute(n < 65536 ? new Uint16Array(tris) : new Uint32Array(tris), 1));
  geo.computeBoundingSphere(); geo.computeBoundingBox();
  const far = new THREE.Mesh(geo, farMat); far.name = `${root.name || root.type}·远看版`; far.visible = false;
  far.castShadow = true; far.receiveShadow = true; far.raycast = () => {}; far.matrixAutoUpdate = false;
  const sph = box.getBoundingSphere(new THREE.Sphere());
  return { name: root.name, center: sph.center, radius: sph.radius, detail: meshes, far, isFar: false };
}

/**
 * 给场景里每处景点做远看版，返回每帧调用的 update(camera)。
 * skip：不做的块（主地形、树、水、天、简化的城等），按名字判断
 */
export async function createFarProxies(scene: THREE.Scene, terrainMat: THREE.Material, skip: (o: THREE.Object3D) => boolean, yieldFn: () => Promise<void>) {
  // 顶点色按 sqrt 存（近似转成接近 sRGB 的分布，8 位暗部不至于太粗），着色器里平方回来
  const farMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, metalness: 0 });
  farMat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb *= diffuseColor.rgb;'); };
  farMat.customProgramCacheKey = () => 'farProxy-sq';
  (farMat.userData as Record<string, unknown>).envScale = 0.3;
  const units: Unit[] = [];
  let tris = 0, verts = 0, merged = 0;
  for (const root of [...scene.children]) {
    if (skip(root)) continue;
    const it = buildUnit(root, terrainMat, farMat); let r = it.next();
    while (!r.done) { await yieldFn(); r = it.next(); }
    const u = r.value;
    if (u && u.radius < 450) { scene.add(u.far); units.push(u); tris += (u.far.geometry.index!.count / 3); verts += u.far.geometry.getAttribute('position').count; merged += u.detail.length; }
    await yieldFn();
  }
  const stat = { 处: units.length, 合进去的网格: merged, 顶点: verts, 三角形: tris, MB: +(units.reduce((s, u) => s + u.far.geometry.getAttribute('position').array.byteLength + u.far.geometry.getAttribute('color').array.byteLength + u.far.geometry.index!.array.byteLength, 0) / 1048576).toFixed(1) };
  const tmp = new THREE.Vector3();
  const update = (camera: THREE.Camera) => {
    camera.getWorldPosition(tmp);
    for (const u of units) {
      const d = tmp.distanceTo(u.center) - u.radius;
      const want = u.isFar ? d > NEAR : d > FAR;
      if (want === u.isFar) continue;
      u.isFar = want; u.far.visible = want;
      for (const m of u.detail) m.visible = !want;
    }
  };
  return { update, stat, units };
}
