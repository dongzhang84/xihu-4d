import * as THREE from 'three';
import { Water as ThreeWater } from 'three/addons/objects/Water.js';

/**
 * 倒影里不画天空的太阳圆盘（12-03 用户截图：湖面上一个硬边白圆盘）。天空 Sky 的太阳圆盘边缘只有万分之二的过渡，
 * 静水镜面把它照成一个边缘生硬、带锯齿的白点；太阳的倒影改由水面自己的高光画（sunGlint：柔光 + 碎闪）。
 * 所有水面（西湖、城里的河、池塘）画倒影那一下都先关掉圆盘、画完恢复。main.ts 里传天空材质进来
 */
let reflectionSky: THREE.ShaderMaterial | null = null;
/** 水面自己画的太阳倒影：按平静水面算一圈柔光（没有硬边），靠近中心按放大三倍的细浪法线算碎闪（一粒粒亮点，随浪动）。加在原版高光后面 */
function addSunGlint(fs: string, glow = 1): string {
  return fs.replace('sunLight( surfaceNormal, eyeDirection, 100.0, 2.0, 0.5, diffuseLight, specularLight );', `sunLight( surfaceNormal, eyeDirection, 100.0, 2.0, 0.5, diffuseLight, specularLight );
          {
            float c0 = max( dot( eyeDirection, reflect( -sunDirection, vec3( 0.0, 1.0, 0.0 ) ) ), 0.0 );
            specularLight += sunColor * ( pow( c0, 400.0 ) * 60.0 + pow( c0, 60.0 ) * 6.0 + pow( c0, 6.0 ) * 0.4 ) * ${glow.toFixed(2)};
            vec3 nS = normalize( noise.xzy * vec3( 3.0, 1.0, 3.0 ) );
            float cs = max( dot( eyeDirection, reflect( -sunDirection, nS ) ), 0.0 );
            specularLight += sunColor * pow( cs, 900.0 ) * 250.0 * smoothstep( 0.975, 0.999, c0 ) * ${glow.toFixed(2)}; // 碎闪只在柔光中心附近（0.93 起撒满半个湖，像雪点）
          }`);
}
export function setReflectionSky(m: THREE.ShaderMaterial) { reflectionSky = m; }
function withoutSunDisc<T>(fn: () => T): T {
  const u = reflectionSky?.uniforms.showSunDisc;
  const v0 = u?.value;
  if (u) u.value = 0;
  try { return fn(); } finally { if (u) u.value = v0; }
}

export interface Water {
  mesh: ThreeWater;
  update(time: number): void;
  /** 护城河用的静水材质：和西湖同一套算法、借西湖的倒影图（不多画一遍场景），没有波浪（2026-12-03 用户） */
  calmMaterial(): THREE.ShaderMaterial;
  /** 画西湖倒影时要藏起来的物件（城里的河自己是一面镜子，倒影里再画它就是嵌套） */
  hideInReflection: THREE.Object3D[];
  /** 每帧跟着西湖一起更新时间的别的水面（钱塘江的浪，12-03） */
  extraUpdate: ((time: number) => void)[];
}

/**
 * 湖面：three.js 的 Water（实时反射 + 法线贴图细浪 + 太阳高光 + 菲涅耳）。
 * 西湖是平静的内湖，不是海：浪要细、扰动要小，水色偏灰绿。
 */
/**
 * 所有水面倒影的统一开关（2026-12-04 按需渲染，docs/proposals/proposal-gpu-2026-12-04.md）：paused 时各水面不重画倒影图，用上一次的。
 * 镜头没动时倒影图、镜像矩阵、相机位置都还对；水波靠 time uniform，照样动。
 */
export const reflections = { paused: false };
/** 西湖倒影里画哪些图层（2026-12-08 Part IX，中档、低档的 D：倒影里不画杭州城和远处小东西）。null = 和主相机一样（原来的做法） */
export const lakeReflLayers: { mask: number | null } = { mask: null };

/**
 * 先画倒影、再画主画面（12-11 手机第 5 步）。three.js 原来的做法是画主画面画到湖面那一下，在湖面的 onBeforeRender 里嵌套画倒影。
 * 嵌套的那一遍用另一套灯光状态，两套的版本号各数各的，主画面和倒影一切换就对不上，每个材质两遍都要重查一次着色器
 * （模拟 S20 从俞楼拖动：每帧 810 次绘制里 362 次重查，占一帧 CPU 约四分之一）。改成在最外层先把这一帧要画的倒影都画好，
 * 主画面里湖面那一下不再画。倒影用的相机、图层、藏起来的东西都和原来一样，只是先后次序变了。
 * 场景矩阵在最前面算一次，两遍都不再算（原来主画面、倒影各算一遍）。
 */
const query = new URLSearchParams(typeof location !== 'undefined' ? location.search : ''); // ?nestrefl：回到原来的嵌套画法（对照）
const mirrors: THREE.Mesh[] = [];
const preDone = new Set<THREE.Object3D>();
const _frustum = new THREE.Frustum(), _pm = new THREE.Matrix4();
function shownTo(m: THREE.Object3D, scene: THREE.Object3D, camera: THREE.Camera): boolean {
  if (!m.layers.test(camera.layers)) return false;
  let o: THREE.Object3D | null = m;
  for (; o && o !== scene; o = o.parent) if (!o.visible) return false;
  if (o !== scene || !scene.visible) return false; // 不在这个场景里
  return !m.frustumCulled || _frustum.intersectsObject(m);
}
export function renderWithMirrors(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
  if (scene.matrixWorldAutoUpdate) scene.updateMatrixWorld();
  if (camera.parent === null && camera.matrixWorldAutoUpdate) camera.updateMatrixWorld();
  const sceneAuto = scene.matrixWorldAutoUpdate, info = renderer.info, infoAuto = info.autoReset;
  if (infoAuto) info.reset(); // 绘制计数从倒影算起（原来倒影在主画面里面，也算在这一帧）
  scene.matrixWorldAutoUpdate = false; info.autoReset = false;
  try {
    if (!reflections.paused && !query.has('nestrefl')) {
      _frustum.setFromProjectionMatrix(_pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (const m of mirrors) if (shownTo(m, scene, camera)) { m.onBeforeRender(renderer, scene, camera, m.geometry, m.material as THREE.Material, null as unknown as THREE.Group); preDone.add(m); }
    }
    renderer.render(scene, camera);
  } finally { preDone.clear(); scene.matrixWorldAutoUpdate = sceneAuto; info.autoReset = infoAuto; }
}

/** 倒影画布的尺寸倍数（2026-12-07 省内存第 5 项画质分档：中、低档 0.5，main.ts 在建水面之前设） */
let REFLECT_SCALE = 1;
export function setReflectScale(k: number) { REFLECT_SCALE = k; }
export function createWater(opts: {
  width: number;
  depth: number;
  normals: THREE.Texture;
  sunDir: THREE.Vector3;
  waterColor: THREE.Color;
}): Water {
  opts.normals.wrapS = opts.normals.wrapT = THREE.RepeatWrapping;
  const mesh = new ThreeWater(new THREE.PlaneGeometry(opts.width, opts.depth), {
    textureWidth: Math.round(1024 * REFLECT_SCALE),
    textureHeight: Math.round(1024 * REFLECT_SCALE),
    waterNormals: opts.normals,
    sunDirection: opts.sunDir.clone().normalize(),
    sunColor: 0x8a8578, // 压低太阳高光，薄云天
    waterColor: opts.waterColor,
    distortionScale: 0.35,
    fog: true,
  });
  mesh.rotation.x = -Math.PI / 2;
  const mat = mesh.material as THREE.ShaderMaterial;
  // 原版法线扰动是按海面调的，西湖要平得多：把水平分量压到三分之一
  mat.fragmentShader = mat.fragmentShader.replace(
    'noise.xzy * vec3( 1.5, 1.0, 1.5 )',
    'noise.xzy * vec3( 0.45, 1.0, 0.45 )',
  );
  // 水色：反射里掺一点灰绿的水体本色，不要像海那样蓝
  mat.fragmentShader = mat.fragmentShader.replace(
    'vec3 outgoingLight = albedo;',
    'vec3 outgoingLight = mix( albedo, waterColor * 1.6, 0.35 );',
  );
  mat.fragmentShader = addSunGlint(mat.fragmentShader);
  const u = mat.uniforms;
  u.size.value = 6; // 浪纹尺度：越大越细
  // 城里的河要倒影：湖面网格平时被视锥裁掉时不更新倒影图，城里的河就没倒影了——一律更新（湖大部分时候本来就在画面里）
  mesh.frustumCulled = false;
  mirrors.push(mesh);
  let calm: THREE.ShaderMaterial | null = null;
  const hideInReflection: THREE.Object3D[] = [];
  // 画西湖倒影的那一下把城里的河藏起来：河面在读这张倒影图，倒影里再画河就是边读边写（WebGL 反馈回路）
  const origBefore = mesh.onBeforeRender;
  mesh.onBeforeRender = function (...args: Parameters<typeof origBefore>) {
    if (reflections.paused || preDone.has(this)) return; // 这一帧已经在最外层画过（renderWithMirrors）
    const [renderer, , camera] = args;
    // 镜像相机默认只看图层 0；院落、城里的树在 HOUSE_LAYER（只让最近一层阴影画它们），倒影里就没有房子和树
    // （12-03 用户："城里河水还是没有西湖那样的倒映，应该有房屋倒映"）。画倒影那一下，让镜像相机和主相机看同样的图层
    const r0 = renderer.render;
    renderer.render = function (sc: THREE.Object3D, cam: THREE.Camera) { cam.layers.mask = lakeReflLayers.mask ?? camera.layers.mask; return r0.call(renderer, sc, cam); };
    if (calm) calm.visible = false;
    const hidden = hideInReflection.filter((o) => o.visible); hidden.forEach((o) => (o.visible = false));
    try { withoutSunDisc(() => origBefore.apply(this, args)); } finally { renderer.render = r0; if (calm) calm.visible = true; hidden.forEach((o) => (o.visible = true)); }
  };
  const extraUpdate: ((time: number) => void)[] = [];
  return {
    mesh,
    hideInReflection,
    extraUpdate,
    update(time: number) {
      u.time.value = time / 2;
      for (const f of extraUpdate) f(time);
    },
    calmMaterial() {
      if (calm) return calm;
      // 同一套着色器，法线扰动再压到 1/10（静水，只留极细的微纹，不然像镜子一样假），倒影基本不扭曲。
      // 倒影图、投影矩阵、相机位置、太阳、水色、时间直接引用西湖的那几个 uniform（西湖每帧 onBeforeRender 更新它们）；
      // 灯光、雾的 uniform 各自一份（渲染时自动填）。倒影是以湖面 y = 0 为镜子算的，城里的河水面在 0 上下一两米，倒影会错开一两米（远看看不出）
      const fs = mat.fragmentShader.replace('noise.xzy * vec3( 0.45, 1.0, 0.45 )', 'noise.xzy * vec3( 0.045, 1.0, 0.045 )');
      const own = THREE.UniformsUtils.clone(u);
      for (const k of ['mirrorSampler', 'textureMatrix', 'eye', 'sunDirection', 'sunColor', 'waterColor', 'normalSampler', 'time']) own[k] = u[k];
      own.distortionScale = { value: 0.02 };
      own.size = { value: 10 };
      // 倒影位置补偿：西湖的倒影以 y = 0 为镜子画；水面在高度 h 的河，正确的倒影 ≈ 这张图里往下 2h 的位置（取 (x, −h, z) 投影到倒影图上）。
      // 不补偿时城里的河（h ≈ 1.3 米）倒影整体错下去 2.6 米，贴近镜头处取到图外被拉成竖条（12-03 用户：城里河水要有房屋倒映）
      const vs = mat.vertexShader.replace('mirrorCoord = textureMatrix * mirrorCoord;', 'mirrorCoord = textureMatrix * vec4( mirrorCoord.x, -mirrorCoord.y, mirrorCoord.z, mirrorCoord.w );');
      if (vs === mat.vertexShader) console.warn('[water] 倒影补偿没有替换上（three.js Water 着色器变了）');
      calm = new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms: own, lights: true, fog: true, side: THREE.DoubleSide });
      return calm;
    },
  };
}

/**
 * 城里的河：单独一面镜子（2026-12-03 用户："河岸是石板，直接倒映石板"——借西湖倒影图的办法镜面差一米多，紧贴驳岸的那条取错内容、显成咖啡色）。
 * - 镜面放在城里河水面高度的中位数（各条河 0.5–2 米，误差半米内），倒影准：驳岸条石从水面线起倒映，柳树、房子位置对。
 * - 和西湖同一套着色器，法线扰动压到 1/10（静水），水色同西湖。
 * - 省开销：只画"城市倒影"图层（城里的东西 + 天空，`layer`），分辨率 1024（和西湖一样）；镜头离城里 `near()` 返回 false 时不更新倒影图。
 * 几何：传进来的是世界坐标三角形（x, y, z），转成 Water 要的局部坐标（镜面在局部 XY、法线 +Z）：局部 (x, −z, y − h)，网格转 −90° 放在 y = h
 */
export interface RoughWater {
  /** 倒影扭曲（西湖 0.35，城里的河 0.02） */
  distortion: number;
  /** 浪纹尺度（越小浪越大；西湖 6，城里的河 10） */
  size: number;
  /** 法线水平分量放大（西湖 0.45，城里的河 0.045，原版海面 1.5） */
  normalXZ: number;
  /** 浪走的速度（西湖 0.5） */
  speed: number;
  /** 水本色占多少（西湖 0.35；钱塘江浑水 12-03 用户："江水有这么深蓝吗？"） */
  body?: number;
  /** 水本色按浪面朝向分明暗（浪纹清楚） */
  shade?: boolean;
  /** 反射率乘多少（浑水不像清水那样斜看时整片映天；12-03 用户："朦朦的就像起雾了一样"） */
  refl?: number;
}
function scaleReflectance(fs: string, k: number) {
  const a = 'float reflectance = rf0 + ( 1.0 - rf0 ) * pow( ( 1.0 - theta ), 5.0 );';
  if (!fs.includes(a)) throw new Error('Water 着色器里找不到 reflectance 那一句（three 升级了？）');
  return fs.replace(a, `float reflectance = ( rf0 + ( 1.0 - rf0 ) * pow( ( 1.0 - theta ), 5.0 ) ) * ${k.toFixed(2)};`);
}
export function createCanalWater(pos: number[], o: { normals: THREE.Texture; sunDir: THREE.Vector3; waterColor: THREE.Color; layer: number; near: (cam: THREE.Vector3) => boolean; rough?: RoughWater; tex?: number; hide?: THREE.Object3D[] }): ThreeWater {
  const ys: number[] = []; for (let k = 1; k < pos.length; k += 9) ys.push(pos[k]);
  ys.sort((a, b) => a - b);
  const h = ys[Math.floor(ys.length / 2)] ?? 0;
  const loc = new Float32Array(pos.length);
  for (let k = 0; k < pos.length; k += 3) { loc[k] = pos[k]; loc[k + 1] = -pos[k + 2]; loc[k + 2] = pos[k + 1] - h; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(loc, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(loc.length).map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
  g.computeBoundingSphere();
  const mesh = new ThreeWater(g, {
    textureWidth: Math.round((o.tex ?? 1024) * REFLECT_SCALE), textureHeight: Math.round((o.tex ?? 1024) * REFLECT_SCALE), waterNormals: o.normals, // 12-03 用户："城市里的河水倒映清晰度太差了"——原来 512 省帧率，倒影一块块方格；改成和西湖一样 sunDirection: o.sunDir.clone().normalize(),
    sunColor: 0x8a8578, waterColor: o.waterColor, distortionScale: o.rough?.distortion ?? 0.02, fog: true,
  });
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = h;
  const mat = mesh.material as THREE.ShaderMaterial;
  mat.side = THREE.DoubleSide;
  mat.fragmentShader = mat.fragmentShader
    .replace('noise.xzy * vec3( 1.5, 1.0, 1.5 )', `noise.xzy * vec3( ${(o.rough?.normalXZ ?? 0.045).toFixed(3)}, 1.0, ${(o.rough?.normalXZ ?? 0.045).toFixed(3)} )`)
    .replace('vec3 outgoingLight = albedo;', o.rough?.shade
      // 浑水本色按浪面朝向分明暗（迎着太阳亮、背面暗），不然一整块平的颜色把浪盖住，看着发糊（12-03 用户："朦朦的就像起雾了一样"）
      ? `vec3 outgoingLight = mix( albedo, waterColor * 1.6 * ( 0.45 + 0.9 * max( dot( normalize( noise.xzy * vec3( ${(o.rough.normalXZ).toFixed(2)}, 1.0, ${(o.rough.normalXZ).toFixed(2)} ) ), sunDirection ), 0.0 ) ), ${(o.rough.body ?? 0.35).toFixed(2)} );`
      : `vec3 outgoingLight = mix( albedo, waterColor * 1.6, ${(o.rough?.body ?? 0.35).toFixed(2)} );`);
  mat.fragmentShader = addSunGlint(mat.fragmentShader);
  if (o.rough?.refl !== undefined) mat.fragmentShader = scaleReflectance(mat.fragmentShader, o.rough.refl);
  mat.uniforms.size.value = o.rough?.size ?? 10;
  if (o.rough) { const sp = o.rough.speed; mesh.userData.update = (t: number) => { mat.uniforms.time.value = t * sp; }; }
  mesh.name = '城里的河水面';
  mirrors.push(mesh);
  const origBefore = mesh.onBeforeRender;
  mesh.onBeforeRender = function (...args: Parameters<typeof origBefore>) {
    if (reflections.paused || preDone.has(this)) return; // 这一帧已经在最外层画过（renderWithMirrors）
    const [renderer, , camera] = args;
    if (!o.near(camera.position)) return; // 镜头离城远：不更新倒影图（远看河面只有几个像素）
    const r0 = renderer.render;
    // 钱塘江（图层 0 的这面）在中档、低档跟西湖倒影一样减（2026-12-08 Part IX：断桥看过去江在 6 公里内，这面镜子每帧把整个场景再画一遍，约 2000 次）
    renderer.render = function (sc: THREE.Object3D, cam: THREE.Camera) { if (o.layer === 0 && lakeReflLayers.mask !== null) cam.layers.mask = lakeReflLayers.mask; else cam.layers.set(o.layer); return r0.call(renderer, sc, cam); };
    const hidden = (o.hide ?? []).filter((x) => x.visible); hidden.forEach((x) => (x.visible = false)); // 别的镜面水在这面镜子的倒影里不画（嵌套）
    try { withoutSunDisc(() => origBefore.apply(this, args)); } finally { renderer.render = r0; hidden.forEach((x) => (x.visible = true)); }
  };
  return mesh;
}
