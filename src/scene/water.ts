import * as THREE from 'three';
import { Water as ThreeWater } from 'three/addons/objects/Water.js';

export interface Water {
  mesh: ThreeWater;
  update(time: number): void;
  /** 城里的河用的静水材质：和西湖同一套算法、借西湖的倒影图（不多画一遍场景），没有波浪（2026-12-03 用户） */
  calmMaterial(): THREE.ShaderMaterial;
}

/**
 * 湖面：three.js 的 Water（实时反射 + 法线贴图细浪 + 太阳高光 + 菲涅耳）。
 * 西湖是平静的内湖，不是海：浪要细、扰动要小，水色偏灰绿。
 */
export function createWater(opts: {
  width: number;
  depth: number;
  normals: THREE.Texture;
  sunDir: THREE.Vector3;
  waterColor: THREE.Color;
}): Water {
  opts.normals.wrapS = opts.normals.wrapT = THREE.RepeatWrapping;
  const mesh = new ThreeWater(new THREE.PlaneGeometry(opts.width, opts.depth), {
    textureWidth: 1024,
    textureHeight: 1024,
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
  const u = mat.uniforms;
  u.size.value = 6; // 浪纹尺度：越大越细
  // 城里的河要倒影：湖面网格平时被视锥裁掉时不更新倒影图，城里的河就没倒影了——一律更新（湖大部分时候本来就在画面里）
  mesh.frustumCulled = false;
  let calm: THREE.ShaderMaterial | null = null;
  // 画西湖倒影的那一下把城里的河藏起来：河面在读这张倒影图，倒影里再画河就是边读边写（WebGL 反馈回路）
  const origBefore = mesh.onBeforeRender;
  mesh.onBeforeRender = function (...args: Parameters<typeof origBefore>) {
    if (calm) calm.visible = false;
    origBefore.apply(this, args);
    if (calm) calm.visible = true;
  };
  return {
    mesh,
    update(time: number) {
      u.time.value = time / 2;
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
      calm = new THREE.ShaderMaterial({ vertexShader: mat.vertexShader, fragmentShader: fs, uniforms: own, lights: true, fog: true, side: THREE.DoubleSide });
      return calm;
    },
  };
}
